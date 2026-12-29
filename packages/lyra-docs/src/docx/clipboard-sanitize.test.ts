import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasDocxFragmentAttribute,
  sanitizeClipboardHtml,
  sanitizeClipboardHtmlSync,
  type ClipboardHtmlParser,
} from './clipboard-sanitize.js';
import { pngChunk, pngCompressed, pngEnd, pngFile, pngHeader } from '../../test/png-fixtures.js';
import { docxFixture } from '../../test/admission-fixtures.js';

interface FakeElement {
  readonly tagName: string;
  readonly attrs: Map<string, string>;
  removed: boolean;
  textContent: string;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
  remove(): void;
}

/** Minimal inert HTML parser double for Node unit tests of `clipboard-sanitize.ts`. */
function miniHtmlParser(html: string): Document {
  const elements: FakeElement[] = [];
  const tagPattern = /<([a-z][a-z0-9-]*)([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null) {
    const tagName = match[1]!.toLowerCase();
    const attrText = match[2] ?? '';
    const attrs = new Map<string, string>();
    const attrPattern = /([a-z0-9:-]+)(?:\s*=\s*(?:\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|([^\s>]+)))?/gi;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(attrText)) !== null) {
      attrs.set(attrMatch[1]!.toLowerCase(), attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '');
    }
    const element: FakeElement = {
      tagName,
      attrs,
      removed: false,
      textContent: '',
      hasAttribute: name => attrs.has(name.toLowerCase()),
      getAttribute: name => attrs.get(name.toLowerCase()) ?? null,
      removeAttribute: name => { attrs.delete(name.toLowerCase()); },
      remove() { this.removed = true; },
    };
    elements.push(element);
  }
  // Like a browser: text is decoded, and quotes stay bare when it is serialized again.
  const visibleText = html.replace(/<[^>]*>/g, '').replace(/&#101;/g, 'e').replace(/&#45;/g, '-').replace(/&quot;/g, '"');
  const serialize = () => elements
    .filter(el => !el.removed)
    .map(el => {
      const attrs = [...el.attrs.entries()].map(([k, v]) => ` ${k}="${v}"`).join('');
      return `<${el.tagName}${attrs}>`;
    })
    .join('') + visibleText;
  const matchSelector = (el: FakeElement, selector: string): boolean => {
    if (el.removed) return false;
    return selector.split(',').some(part => {
      const trimmed = part.trim();
      if (trimmed === '*') return true;
      const bracket = /^([a-z0-9-]*)?\[([^\]]+)\]$/i.exec(trimmed);
      if (bracket) {
        const tag = bracket[1]?.toLowerCase();
        const attr = bracket[2]!.toLowerCase();
        return (!tag || el.tagName === tag) && el.attrs.has(attr);
      }
      return el.tagName === trimmed.toLowerCase();
    });
  };
  const body = {
    get textContent() { return visibleText; },
    get innerHTML() { return serialize(); },
    querySelector: (selector: string) => elements.find(el => matchSelector(el, selector)) ?? null,
    querySelectorAll: (selector: string) => elements.filter(el => matchSelector(el, selector)),
  };
  return {
    head: { children: [] },
    body,
    documentElement: { get outerHTML() { return serialize(); } },
    querySelectorAll: (selector: string) => elements.filter(el => matchSelector(el, selector)),
  } as unknown as Document;
}

const parser: ClipboardHtmlParser = html => miniHtmlParser(html);

const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

function minimalValidDocx(): Uint8Array {
  return docxFixture({
    'word/document.xml': '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:body><w:p><w:r><w:t>Safe fragment</w:t></w:r></w:p></w:body></w:document>',
  });
}

function hostileSvgDocx(): Uint8Array {
  return docxFixture({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Default Extension="svg" ContentType="image/svg+xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/xss.svg"/></Relationships>',
    'word/media/xss.svg': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>',
    'word/document.xml': '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:body><w:p><w:r><w:t>Bad</w:t></w:r></w:p></w:body></w:document>',
  });
}

test('clipboard base64 decoding validates padding, alphabet, and byte ceilings before allocating', async () => {
  // Valid PNGs with 0, 1, and 2 base64 padding characters survive image admission.
  const paddings = new Set<string>();
  for (let extra = 0; extra < 3; extra++) {
    const bytes = pngFile([pngHeader(), pngChunk('IDAT', pngCompressed), pngChunk('tEXt', new Uint8Array(extra)), pngEnd()]);
    const b64 = toBase64(bytes);
    paddings.add(b64.endsWith('==') ? '==' : b64.endsWith('=') ? '=' : '');
    const html = `<img src="data:image/png;base64,${b64}">`;
    assert.equal(sanitizeClipboardHtmlSync(html, false, parser), html);
  }
  assert.deepEqual([...paddings].sort(), ['', '=', '==']);
  // Over-limit base64 payload (> 2 MiB decoded, within 4 MiB string gate) is rejected before decoding.
  const oversized = 'A'.repeat(2_800_000);
  assert.equal(sanitizeClipboardHtmlSync(`<img src="data:image/png;base64,${oversized}">`, false, parser), null);
  // Non-multiple-of-4 length, invalid characters, and empty data-URL payload are rejected.
  assert.equal(sanitizeClipboardHtmlSync('<img src="data:image/png;base64,abc">', false, parser), null);
  assert.equal(sanitizeClipboardHtmlSync('<img src="data:image/png;base64,">', false, parser), null);
  const badChars = await sanitizeClipboardHtml('<div data-docx-fragment="not!base64==">Fallback</div>', undefined, parser);
  assert.ok(badChars !== null);
  assert.equal(hasDocxFragmentAttribute(badChars), false);
});

test('sanitizeClipboardHtmlSync strips SVG, WebP, BMP, TIFF, malformed rasters and unsafe links while preserving valid PNG and safe links', () => {
  const svgB64 = toBase64(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>'));
  const webpB64 = toBase64(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]));
  const bmpB64 = toBase64(Uint8Array.from([0x42, 0x4d, 0, 0, 0, 0]));
  const validPngB64 = toBase64(pngFile());

  assert.equal(sanitizeClipboardHtmlSync(`<img src="data:image/svg+xml;base64,${svgB64}">`, false, parser), null);
  assert.equal(sanitizeClipboardHtmlSync(`<img src="data:image/webp;base64,${webpB64}">`, false, parser), null);
  assert.equal(sanitizeClipboardHtmlSync(`<img src="data:image/bmp;base64,${bmpB64}">`, false, parser), null);
  assert.equal(sanitizeClipboardHtmlSync('<svg onload="alert(1)"></svg>', false, parser), null);

  const mixed = sanitizeClipboardHtmlSync(
    `<p>Keep me</p><img src="data:image/svg+xml;base64,${svgB64}"><img src="data:image/png;base64,${validPngB64}">`,
    false,
    parser,
  );
  assert.ok(mixed !== null);
  assert.equal(mixed.includes('svg+xml'), false);
  assert.equal(mixed.includes('image/png'), true);
  assert.equal(mixed.includes('Keep me'), true);

  const credentialedHref = ['https://', 'user', ':', 'pass', '@host.test/'].join('');
  for (const unsafeHref of ['tel:123', 'ftp://files.test/a', credentialedHref, '/relative/path', 'javascript:alert(1)', '\u00a0#heading-1', '\u00a0https://example.test/']) {
    const cleaned = sanitizeClipboardHtmlSync(`<a href="${unsafeHref}">Click</a>`, false, parser);
    assert.ok(cleaned !== null);
    assert.equal(cleaned.includes('href='), false, `unsafe href stripped: ${unsafeHref}`);
    assert.equal(cleaned.includes('Click'), true, `link text preserved: ${unsafeHref}`);
  }

  for (const safeHref of ['https://example.test/doc', 'http://example.test/', 'mailto:user@example.test', '#heading-1']) {
    const html = `<a href="${safeHref}">Safe</a>`;
    assert.equal(sanitizeClipboardHtmlSync(html, false, parser), html, `safe href preserved: ${safeHref}`);
  }
});

test('reports pasted pictures and oversized HTML that do not reach the document', async () => {
  const png = `<img src="data:image/png;base64,${toBase64(pngFile())}">`;
  const admitted = `<svg></svg><p data-docx-fragment="${toBase64(minimalValidDocx())}">Text</p>`;
  for (const [name, html, expected] of [
    ['text, links and an accepted picture', `<p>Text</p><a href="tel:1">Call</a>${png}`, 0],
    ['a remote picture', '<p>Text</p><img src="https://example.test/a.png">', 1],
    ['a vector drawing alone', '<svg></svg>', 1],
    ['more HTML than the limit', 'x'.repeat(64 * 1024 * 1024 + 1), 1],
    ['a document fragment that brings its own pictures', admitted, 0],
    ['a refused document fragment', '<svg></svg><p data-docx-fragment="AAAA">Text</p>', 1],
  ] as const) {
    let reports = 0;
    await sanitizeClipboardHtml(html, undefined, parser, () => { reports++; });
    assert.equal(reports, expected, name);
  }
});

test('sanitizeClipboardHtml admits valid data-docx-fragment ZIPs and strips hostile or malformed fragments', async () => {
  const validHtml = `<div data-docx-fragment="${toBase64(minimalValidDocx())}" data-docx-fragment-end="open">Safe fragment</div>`;
  assert.equal(hasDocxFragmentAttribute(validHtml), true);
  assert.equal(await sanitizeClipboardHtml(validHtml, undefined, parser), validHtml);

  const hostileHtml = `<div data-docx-fragment="${toBase64(hostileSvgDocx())}" data-docx-cut="0123456789abcdef0123456789abcdef"></div>`;
  assert.equal(await sanitizeClipboardHtml(hostileHtml, undefined, parser), null);

  const hostileWithText = `<div data-docx-fragment="${toBase64(hostileSvgDocx())}">Fallback text</div>`;
  const cleaned = await sanitizeClipboardHtml(hostileWithText, undefined, parser);
  assert.ok(cleaned !== null);
  assert.equal(hasDocxFragmentAttribute(cleaned), false, 'rejected fragment attribute is scrubbed');
  assert.equal(cleaned.includes('Fallback text'), true);

  const corrupted = '<div data-docx-fragment="AAAA">Safe</div>';
  const cleanedCorrupted = await sanitizeClipboardHtml(corrupted, undefined, parser);
  assert.ok(cleanedCorrupted !== null);
  assert.equal(hasDocxFragmentAttribute(cleanedCorrupted), false);
});

test('a fragment that only serialization turns into a readable attribute never replaces the admitted one', async () => {
  const hostile = toBase64(hostileSvgDocx()), valid = toBase64(minimalValidDocx());
  const remote = '<img src="https://files.test/x.png">';
  /** The engine's own reader: the first double-quoted attribute text anywhere in the string. */
  const engineReads = (html: string): string | null => /data-docx-fragment=\x22([^\x22]*)\x22/u.exec(html)?.[1] ?? null;
  const escaped = `<p>data-docx-fragm&#101;nt=&quot;${hostile}&quot;</p>`;
  for (const [name, html] of [
    ['escaped text alone', `${escaped}${remote}`],
    ['two escaped texts beside an svg', `${escaped}${escaped}<svg></svg>`],
    ['escaped text before an empty one', `${escaped}<p>data-docx-fragm&#101;nt=&quot;&quot;</p>${remote}`],
    ['escaped text before a valid fragment', `<p>data-docx-fragment=&quot;${hostile}&quot;</p><div data-docx-fragment="${valid}">Safe</div>${remote}`],
    ['a bare value before a valid fragment', `<p data-docx-fragment=${hostile}>x</p><div data-docx-fragment="${valid}">Safe</div>${remote}`],
  ] as const) {
    const cleaned = await sanitizeClipboardHtml(html, undefined, parser);
    assert.ok(cleaned !== null, name);
    assert.equal(engineReads(cleaned), null, name);
    assert.equal(cleaned.includes('files.test'), false, name);
  }
  // Whatever the pieces are and however they are combined, the engine reads the admitted fragment or none.
  const pieces = [
    escaped, `<div data-docx-fragment="${valid}">Safe</div>`, `<p>data-docx-fragment=&quot;${valid}&quot;</p>`, `<p data-docx-fragment='${hostile}'>x</p>`,
    `<p data-docx-fragment = ${hostile}>x</p>`, `<p DATA-DOCX-FRAGMENT="${hostile}">x</p>`, `<p title='data-docx-fragment=&quot;${hostile}&quot;'>x</p>`,
    '<p data-docx-fragment="">x</p>', '<svg></svg>', remote,
  ];
  for (const first of pieces) for (const second of pieces) for (const third of ['', '<svg></svg>', ...pieces.slice(0, 2)]) {
    const read = engineReads(await sanitizeClipboardHtml(`<p>text</p>${first}${second}${third}`, undefined, parser) ?? '');
    assert.ok(read === null || read === '' || read === valid, `${first}${second}${third}`.slice(0, 200));
  }
  // A single admitted fragment survives the same rewrite.
  const kept = await sanitizeClipboardHtml(`<div data-docx-fragment="${valid}">Safe</div>${remote}`, undefined, parser);
  assert.equal(engineReads(kept!), valid);
});

test('prose that names the clipboard attributes keeps its words, and the engine still finds no payload in it', async () => {
  const payload = toBase64(hostileSvgDocx()), remote = '<img src="https://files.test/x.png">';
  for (const [name, html, words] of [
    ['fragment', '<p>Use data-docx-fragment here</p>', 'Use data-docx-fragment here'],
    ['every name', `<p>DATA-docx-fragment-end, data-docx-fragment-rows and data-docx-cut</p>${remote}`, 'DATA-docx-fragment-end, data-docx-fragment-rows and data-docx-cut'],
    ['cut alone', `<p>Use data-docx-cut="x"</p>${remote}`, 'Use data-docx-cut="x"'],
    ['escaped text', `<p>data-docx-fragm&#101;nt=&quot;${payload}&quot;</p>${remote}`, `data-docx-fragment="${payload}"`],
    ['beside a refused fragment', `<div data-docx-fragment="${payload}">See data-docx-fragment</div>`, 'See data-docx-fragment'],
  ] as const) {
    const cleaned = await sanitizeClipboardHtml(html, undefined, parser);
    assert.ok(cleaned !== null, name);
    assert.doesNotMatch(cleaned, /data-docx-(?:fragment|cut)/iu, name);
    assert.equal(parser(cleaned).body.textContent, words, name);
  }
});
