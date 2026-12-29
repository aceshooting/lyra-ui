import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

const originalFetch = window.fetch;
const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (character) => character.charCodeAt(0));

beforeEach(() => {
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
});

afterEach(async () => {
  await resetMouse();
  window.fetch = originalFetch;
  __setEpubJsForTesting(undefined);
});

type Hook = (value: unknown, section: { output: string }) => unknown;

interface FakeOptions {
  readonly ready?: Promise<void>;
  readonly spine?: Record<string, string>;
  readonly display?: (target?: string) => Promise<void>;
  readonly onFactory?: (hooks: { content: Hook[]; serialize: Hook[] }) => void;
}

function fakeBook(options: FakeOptions = {}) {
  const hooks = { content: [] as Hook[], serialize: [] as Hook[] };
  const listeners = new Map<string, (error: unknown) => void>();
  const displayed: Array<string | undefined> = [];
  const calls = { destroy: 0 };
  const spineItems = Object.entries(options.spine ?? {}).map(([href, text]) => ({
    href,
    load: () => Promise.resolve(),
    unload: () => {},
    find: (query: string) => text.includes(query) ? [{ cfi: `epubcfi(/6/2!/4/${href})`, excerpt: text }] : [],
  }));
  const rendition = {
    display: (target?: string) => {
      displayed.push(target);
      return options.display?.(target) ?? Promise.resolve();
    },
    prev: () => Promise.resolve(),
    next: () => Promise.resolve(),
    on: () => {},
    annotations: { highlight: () => {}, remove: () => {} },
  };
  const book = {
    ready: options.ready ?? Promise.resolve(),
    spine: {
      spineItems,
      hooks: {
        content: { register: (hook: Hook) => hooks.content.push(hook) },
        serialize: { register: (hook: Hook) => hooks.serialize.push(hook) },
      },
    },
    load: () => Promise.resolve(),
    renderTo: () => rendition,
    destroy: () => { calls.destroy++; },
    on: (type: string, listener: (error: unknown) => void) => { listeners.set(type, listener); },
    off: (type: string) => { listeners.delete(type); },
  };
  const factory = () => {
    options.onFactory?.(hooks);
    return book as unknown as EpubBook;
  };
  return { book, hooks, listeners, displayed, calls, factory };
}

/** Runs a chapter through the viewer's hooks the way epub.js renders a section: parse, content
 *  hooks on the document, serialize the root element, then serialize hooks that each receive the
 *  original serialization and may replace `section.output`. */
function renderSection(markup: string, hooks: { content: Hook[]; serialize: Hook[] }): string {
  const chapter = new DOMParser().parseFromString(markup, 'application/xhtml+xml');
  const section = { output: '' };
  for (const hook of hooks.content) hook(chapter, section);
  section.output = new XMLSerializer().serializeToString(chapter.documentElement);
  const original = section.output;
  for (const hook of hooks.serialize) hook(original, section);
  return section.output;
}

/** Writes a chapter the way the chapter frame parses it; reports beacons that got a response. */
async function requestedBeacons(markup: string, beacon: string): Promise<string[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  document.body.append(frame);
  try {
    const chapterDocument = frame.contentDocument!;
    chapterDocument.open();
    chapterDocument.write(markup);
    chapterDocument.close();
    // wait-reason: real timers with a margin: give an unblocked request time to be recorded.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return (frame.contentWindow!.performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter((entry) => entry.name.startsWith(beacon) && entry.responseStart > 0)
      .map((entry) => entry.name);
  } finally {
    frame.remove();
  }
}

describe('lr-ebook-viewer hardening', () => {
  it('re-asserts the chapter policy after resource substitution and ahead of decoy heads and foreign roots', async () => {
    const fake = fakeBook({
      // epub.js registers its archive-resource substitution while the book opens, before `ready`.
      onFactory: (hooks) => hooks.serialize.push((output, section) => {
        section.output = String(output)
          .replaceAll('Content-Security-Policy', 'blob:null/1')
          .replaceAll('default-src', 'blob:null/2');
      }),
    });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    expect(fake.hooks.serialize.length).to.equal(2);
    const beacon = `${location.origin}/__ebook-hardening-beacon-${Date.now()}`;
    const chapters = [
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body><img src="${beacon}-a.png" alt=""/></body></html>`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="${beacon}-b.png" alt=""/></body><head/></html>`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><body><svg xmlns="http://www.w3.org/2000/svg"><head/></svg><img src="${beacon}-c.png" alt=""/></body></html>`,
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="${beacon}-d.png" width="10" height="10"/></svg>`,
      `<x:html xmlns:x="http://www.w3.org/1999/xhtml"><x:body><x:img src="${beacon}-e.png" alt=""/></x:body></x:html>`,
    ];
    for (const chapter of chapters) {
      expect(await requestedBeacons(renderSection(chapter, fake.hooks), beacon)).to.deep.equal([]);
    }
  });

  it('applies the chapter rules to the document its frame parses, whatever the case or structure of the XML', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One', 'chapter2.xhtml': 'Two' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const out = 'https://evil.example/';
    const page = (body: string, head = ''): string =>
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title>${head}</head><body>${body}</body></html>`;
    const svg = 'xmlns="http://www.w3.org/2000/svg"';
    const math = 'xmlns="http://www.w3.org/1998/Math/MathML"';
    const chapters = [
      page('<p>x</p>', `<meta HTTP-EQUIV="refresh" CONTENT="0;url=${out}"/>`),
      page(`<META Http-Equiv="Refresh" content="0;url=${out}"/>`),
      page(`<svg ${svg}><a><set attributename="href" to="${out}"/><text>Go</text></a></svg>`),
      page(`<svg ${svg}><a><SET ATTRIBUTENAME="href" to="${out}"/><animate AttributeName="xlink:href" values="${out}"/><text>Go</text></a></svg>`),
      page(`<math ${math} HREF="${out}"><mrow HREF="${out}"><mi>x</mi></mrow></math><MATH ${math} HREF="${out}"><mi>y</mi></MATH>`),
      page(`<a HREF="${out}" TARGET="_top" PING="${out}">a</a><A HREF="${out}">b</A><map><area HREF="${out}"/></map>`),
      page(`<template shadowrootmode="open"><a href="${out}">a</a><math ${math} href="${out}"/></template>`),
      page(`<div><TEMPLATE ShadowRootMode="open"><meta http-equiv="refresh" content="0;url=${out}"/></TEMPLATE></div>`),
      page(`<x:style xmlns:x="${out}">&lt;/style>&lt;a href="${out}">a&lt;/a></x:style>`),
      page(`<style><![CDATA[</style><meta http-equiv="refresh" content="0;url=${out}"><a href="${out}">a</a>]]></style>`),
      page(`<xmp title="1"><![CDATA[</xmp><math><mi href="${out}">x</mi></math>]]></xmp>`),
      page(`<!-- --!><a href="${out}">a</a><svg><a><set attributeName="href" to="${out}"/></a></svg> -->`),
      page(`<FORM action="${out}"><IFRAME srcdoc="x"/><p ONCLICK="alert(1)" AutoFocus="">x</p></FORM>`),
    ];
    for (const chapter of chapters) {
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.srcdoc = renderSection(chapter, fake.hooks);
      const shown = oneEvent(frame, 'load');
      document.body.append(frame);
      try {
        await shown;
        const live = [frame.contentDocument!.documentElement, ...frame.contentDocument!.querySelectorAll('*')];
        const names = live.flatMap((node) => [node.localName, ...node.getAttributeNames().map((name) => `${node.localName}@${name}`)]);
        expect(names.filter((name) => /@(?:(?:.+:)?href|ping|target|on\w+|autofocus|action|srcdoc)$|^(?:template|set|animate|form|iframe)$/.test(name)), chapter).to.deep.equal([]);
        expect(live.filter((node) => node.shadowRoot).length, chapter).to.equal(0);
        const directives = live.filter((node) => node.localName === 'meta').map((node) => node.getAttribute('http-equiv'));
        expect(new Set(directives), chapter).to.deep.equal(new Set(['Content-Security-Policy']));
      } finally {
        frame.remove();
      }
    }
    // Real links still reach the links policy, and links inside the book work.
    const linked = new DOMParser().parseFromString(renderSection(page(`<a HREF="${out}a">a</a><a href="chapter2.xhtml">b</a>`), fake.hooks), 'text/html');
    expect([...linked.querySelectorAll('a')].map((node) => node.getAttribute('data-viewer-href') ?? node.getAttribute('href'))).to.deep.equal([`${out}a`, 'chapter2.xhtml']);
  });

  it('builds SVG content only from the chapter itself, and keeps pictures of the archive', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const target = `${location.origin}/__ebook-outside-${Date.now()}`;
    const link = `<a href="${target}"><rect width="100" height="100" fill="red"/></a>`;
    const file = URL.createObjectURL(new Blob([
      `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><g id="x">${link}</g><pattern id="p" width="100" height="100" patternUnits="userSpaceOnUse">${link}</pattern>`
        + `<marker id="m" markerWidth="100" markerHeight="100">${link}</marker><mask id="k">${link}</mask><clipPath id="c">${link}</clipPath><filter id="f"><feFlood/></filter>${link}</svg>`,
    ], { type: 'image/svg+xml' }));
    const page = (body: string, head = ''): string => '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title>'
      + `<style>body { margin: 0 } svg { display: block }</style>${head}</head><body><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:foo="http://www.w3.org/1999/xlink" width="100" height="100">${body}</svg></body></html>`;
    /** Shows the chapter in a frame like that of epub.js, clicks its middle and tells whether it left. */
    const leaves = async (markup: string, check: (chapter: Document) => void = () => {}): Promise<boolean> => {
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.style.cssText = 'position: fixed; inset: 0 auto auto 0; inline-size: 100px; block-size: 100px; border: 0; z-index: 9999';
      frame.srcdoc = markup;
      const shown = oneEvent(frame, 'load');
      document.body.append(frame);
      try {
        await shown;
        // wait-reason: a reference to another file has no load event of its own.
        await new Promise((resolve) => setTimeout(resolve, 150));
        check(frame.contentDocument!);
        let left = false;
        frame.addEventListener('load', () => { left = true; });
        await sendMouse({ type: 'click', position: [50, 50] });
        // wait-reason: nothing announces that a navigation does not happen.
        await new Promise((resolve) => setTimeout(resolve, 250));
        return left;
      } finally {
        frame.remove();
      }
    };
    try {
      // The click reaches a link that nothing holds back.
      expect(await leaves(page(link)), 'control').to.equal(true);
      const box = (chapter: Document): number => chapter.querySelector<SVGGraphicsElement>('use')!.getBBox().width;
      for (const reference of [
        `href="${file}#x"`, `xlink:href="${file}#x"`, `HREF="${file}#x"`, `XLINK:HREF="${file}#x" xmlns:XLINK="http://www.w3.org/1999/xlink"`, `foo:href="${file}#x"`,
        `href=" ${file}#x"`, 'href=" #x"', `href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"><g id="x">${link}</g></svg>`)}#x"`,
      ]) {
        expect(await leaves(renderSection(page(`<use ${reference}/>`), fake.hooks), (chapter) => {
          expect(box(chapter), reference).to.equal(0);
          expect(chapter.querySelector('use')!.getAttributeNames().filter((name) => /href$/i.test(name)), reference).to.deep.equal([]);
        }), reference).to.equal(false);
      }
      const area = 'width="100" height="100"';
      for (const body of [
        `<pattern id="q" ${area} href="${file}#p"/><rect ${area} fill="url(#q)"/>`,
        `<linearGradient id="q" xlink:href="${file}#p"/><rect ${area} fill="url(#q)"/>`,
        `<rect ${area} fill="url(${file}#p)" stroke="url('${file}#p')" mask="url( &quot;${file}#k&quot; )" clip-path="u\\72l(${file}#c)" filter="URL(${file}#f)"/>`,
        `<path d="M0 0L50 50L99 99" style="stroke: red; marker: url(${file}#m)"/>`,
        `<rect ${area} style="mask: url(${file}#k); clip-path: url(${file}#c); filter: url(${file}#f); fill: url(${file}#p)"/>`,
        `<path d="M0 0L50 50" marker-end="url(${file}#m)" stroke="red"><set attributeName="fill" to="url(${file}#p)"/></path>`,
      ]) {
        expect(await leaves(renderSection(page(body), fake.hooks), (chapter) => {
          expect(chapter.querySelector('svg')!.innerHTML, body).not.to.contain('blob:');
        }), body).to.equal(false);
      }
      // Style rules and pictures may show a file of the archive, but nothing in it reacts.
      for (const [body, head] of [
        [`<image ${area} href="${file}"/>`],
        [`<image ${area} xlink:href="${file}"/>`],
        [`<filter id="q"><feImage href="${file}"/></filter><rect ${area} filter="url(#q)"/>`],
        [`<rect ${area}/>`, `<style>rect { fill: url(${file}#p); mask: url(${file}#k) }</style>`],
        [`<rect ${area}/>`, `<style>rect { clip-path: url(${file}#c); filter: url(${file}#f) }</style>`],
        ['', `<style>body { block-size: 100px; background: url(${file}) } body::before { content: url(${file}) }</style>`],
      ] as const) {
        expect(await leaves(renderSection(page(body, head), fake.hooks), (chapter) => {
          expect(chapter.documentElement.outerHTML, body).to.contain('blob:');
        }), `${body}${head ?? ''}`).to.equal(false);
      }
      const own = renderSection(page('<defs><rect id="own" width="80" height="80"/></defs><use href="#own"/><use xlink:href="#own"/>'), fake.hooks);
      expect(await leaves(own, (chapter) => {
        expect(Array.from(chapter.querySelectorAll('use'), (use) => use.getBBox().width)).to.deep.equal([80, 80]);
      }), 'a part of the chapter').to.equal(false);
    } finally {
      URL.revokeObjectURL(file);
    }
  }).timeout(30_000);

  it('empties a drawing that repeats itself too often, removes hidden references, and keeps ordinary drawings', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const shown = (body: string): Element => new DOMParser().parseFromString(renderSection('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body>'
      + `<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink">${body}</svg></body></html>`, fake.hooks), 'text/html').querySelector('svg')!;
    const chain = (depth: number, step: (level: number) => string): string =>
      `<defs><rect id="s0"/>${Array.from({ length: depth }, (_, level) => `<mask id="s${level + 1}">${step(level).repeat(2)}</mask>`).join('')}</defs>${step(depth)}`;
    for (const step of [
      (level: number) => `<use href="#%73${level}"/>`,
      (level: number) => `<use x:href="#s${level}"/>`,
      (level: number) => `<rect mask="url(#s${level})"/>`,
      (level: number) => `<rect style="mask: url(#s${level})"/>`,
    ]) {
      expect([3, 18].map((depth) => shown(chain(depth, step)).querySelectorAll('mask').length), step(0)).to.deep.equal([3, 0]);
    }
    for (const [shape, left] of [
      ['<rect mask="url(#&#xA0;a)"/>', '<rect mask="url(#&nbsp;a)"></rect>'],
      ['<rect fill="url(&#xA0;#s0)"/>', '<rect></rect>'],
      ['<rect fill="url(&quot;\'https://example.test/&quot;)"/>', '<rect></rect>'],
      ['<rect mask="url(\'#\\73 0\')" fill="\\75 rl(#s0)" marker-mid="\\75 rl(#s0)" filter="env(a, url(#s0))" clip-path="attr(a)"/>', '<rect></rect>'],
      ['<rect><set attributeName="mask" to="url(#s0)"/><animate attributeName="fill" values="url(#s0)"/><set attributeName="x:href" to="#s0"/></rect>', '<rect></rect>'],
      ['<rect style="--m: url(#s0); fill: red" mask="var(--m)"/>', '<rect style="fill: red;"></rect>'],
      ...['mask', 'clip-path', 'filter', 'fill', 'stroke', 'marker-mid'].flatMap((property) => ['about:srcdoc#s0', ' #s0', 'other.svg#s0']
        .map((address) => [`<rect style="${property}: url('${address}'); opacity: 1"/>`, '<rect style="opacity: 1;"></rect>'] as const)),
      ['<rect style="--m: \\75 rl(#s0); mask: var(--m)"/>', '<rect style=""></rect>'],
    ] as const) expect(shown(shape).innerHTML, shape).to.equal(left);
    for (const shape of [
      '<rect fill="var(--ink, #333)" stroke="url(#g) #000" mask="url(#k)" clip-path="url(\'#c\')" style="--ink: red; fill: var(--ink)"></rect>',
      '<rect clip-path="path(\'M 0 0 L 10 10 Z\')"></rect>', '<rect style="clip-path: path(evenodd, \'M0 0h9z\')"></rect>', '<rect clip-path="xywh(0 5px 100% 75% round .5% 0)"></rect>',
      '<rect clip-path="rect(0 10px 10px 0 round 4px)" filter="blur(clamp(1px, 2px, 4px))"></rect>', '<image color-profile="Adobe RGB (1998)"></image>',
      '<circle r="1"><animate attributeName="r" values="1;9"></animate><set attributeName="opacity" to="0"></set></circle>',
      '<path style="fill:url(#g);stroke:none;marker-end:url(#m);filter:url(#f)" d="M0 0L9 9"></path>',
    ]) expect(shown(shape).innerHTML, shape).to.equal(shape);
    const beside = (depth: number, style: string): Element => shown(`${chain(depth, (level) => `<rect mask="url(#s${level})"/>`).replace(/<\/defs>.*/, '</defs>')}</svg><p style="${style}">Text</p><svg xmlns="http://www.w3.org/2000/svg">`).ownerDocument.body;
    expect([3, 18].map((depth) => beside(depth, `mask: url(#s${depth})`).querySelectorAll('mask').length), 'text beside a drawing').to.deep.equal([3, 0]);
    for (const [style, left] of [
      ['mask: url(other.svg#m); color: red', 'color: red;'], ["filter: url(' #s0'); color: red", 'color: red;'], ['clip-path: url(about:srcdoc#s0); color: red', 'color: red;'], ['marker: url(other.svg#k); marker-end: none', 'marker-end: none;'],
      ['mask-image: url(&quot;star.png&quot;);', 'mask-image: url("star.png");'], ...['filter: blur(1px);', 'color: var(--ink);', 'mask: url("star.png") center / contain no-repeat;', 'cursor: url("hand.png") 2 2, auto;', 'mask-image: image-set("a.png" 1x, "b.png" 2x);',
        'mask-image: image-set(url("a.png") 1x, url("b.png") 2x);', 'mask-image: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\'/%3E"), linear-gradient(#000, transparent);',
        'clip-path: path("M 0 0 L 10 10 Z");', 'clip-path: shape(from 0px 0px, line to 10px 0px, close);'].map((kept) => [kept.replaceAll('"', '&quot;'), kept] as const),
    ] as const) expect(beside(1, style).querySelector('p')!.getAttribute('style'), style).to.equal(left);
  });

  it('drops a link destination that the author of a chapter recorded, whatever its spelling', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const chapter = new DOMParser().parseFromString(renderSection('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body>'
      + '<a DATA-VIEWER-HREF="https://evil.example/">a</a><p data-viewer-href="https://evil.example/">b</p>'
      + '<math xmlns="http://www.w3.org/1998/Math/MathML" Data-Viewer-Href="https://evil.example/"><mi>c</mi></math></body></html>', fake.hooks), 'text/html');
    expect(chapter.querySelectorAll('[data-viewer-href]').length).to.equal(0);
  });

  it('drops a recorded destination that only appears when the browser reads the chapter as HTML', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const chapter = new DOMParser().parseFromString(renderSection('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body>'
      + '<style><![CDATA[</style><a id="forged" data-viewer-href="https://other.example/">a</a><p data-viewer-href="https://other.example/">b</p><a id="late" href="https://late.example/">c</a>'
      + '<p data-viewer-href="https://late.example/">an address the rules recorded</p><svg><g data-viewer-href="https://example.test/x"/></svg><style>]]></style>'
      + '<a id="own" href="https://example.test/x">d</a><math xmlns="http://www.w3.org/1998/Math/MathML"><mi id="formula" href="https://example.test/m">m</mi></math></body></html>', fake.hooks), 'text/html');
    expect(chapter.getElementById('forged'), 'the text became a link').to.not.equal(null);
    expect([...chapter.querySelectorAll('[data-viewer-href]')].map((link) => [link.id, link.getAttribute('data-viewer-href')]))
      .to.deep.equal([['late', 'https://late.example/'], ['own', 'https://example.test/x'], ['formula', 'https://example.test/m']]);
  });

  it('keeps the link destinations of a chapter out of the other chapters', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One', 'chapter2.xhtml': 'Two' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const show = (body: string): Array<string | null> => {
      const markup = renderSection(`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body>${body}</body></html>`, fake.hooks);
      return [...new DOMParser().parseFromString(markup, 'text/html').querySelectorAll('[data-viewer-href]')].map((link) => link.getAttribute('data-viewer-href'));
    };
    const url = 'https://example.test/x';
    expect(show(`<a href="${url}">a link</a>`), 'the first chapter').to.deep.equal([url]);
    for (const text of [`<a data-viewer-href="${url}">a</a>`, `<math><mi data-viewer-href="${url}">m</mi></math>`]) {
      expect(show(`<style><![CDATA[</style>${text}<style>]]></style>`), text).to.deep.equal([]);
    }
    expect(show(`<a href="${url}">a link</a>`), 'the first chapter again').to.deep.equal([url]);
  });

  it('leaves the markup of an ordinary chapter as epub.js wrote it', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One', 'chapter2.xhtml': 'Two' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const chapter = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/><meta name="author" content="A"/></head><body>'
      + '<pre>\n\nfirst</pre><p>One<br/>two</p><a href="https://example.test/x" title="t">x</a><a href="chapter2.xhtml#n">y</a>'
      + '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle r="5"><animate attributeName="r" to="9"/></circle></svg></body></html>', 'application/xhtml+xml');
    const section = { output: '' };
    for (const hook of fake.hooks.content) hook(chapter, section);
    const written = new XMLSerializer().serializeToString(chapter.documentElement);
    section.output = written;
    for (const hook of fake.hooks.serialize) hook(written, section);
    expect(section.output.endsWith(written)).to.equal(true);
    expect(section.output.length - written.length).to.be.lessThan(400);
  });

  it('fails the load when epub.js reports openFailed instead of settling ready', async () => {
    const fake = fakeBook({ ready: new Promise<void>(() => {}) });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/broken.epub"></lr-ebook-viewer>`);
    await waitUntil(() => fake.listeners.has('openFailed'), 'openFailed observed');
    const failed = oneEvent(el, 'lr-render-error');
    fake.listeners.get('openFailed')!(new Error('Missing container'));
    await failed;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
    expect(fake.calls.destroy).to.equal(1);
    expect(fake.listeners.has('openFailed')).to.equal(false);
  });

  it('preserves a cross-realm Error reported through openFailed', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const ForeignError = (frame.contentWindow as unknown as { Error: ErrorConstructor }).Error;
      const foreignError = new ForeignError('Cross-realm container failure');
      expect(foreignError instanceof Error).to.equal(false);
      const fake = fakeBook({ ready: new Promise<void>(() => {}) });
      __setEpubJsForTesting(fake.factory);
      const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/foreign.epub"></lr-ebook-viewer>`);
      await waitUntil(() => fake.listeners.has('openFailed'), 'openFailed observed');
      const failed = oneEvent(el, 'lr-render-error');
      fake.listeners.get('openFailed')!(foreignError);
      const event = (await failed) as CustomEvent<{ error: unknown }>;
      expect(event.detail.error).to.equal(foreignError);
    } finally {
      frame.remove();
    }
  });

  it('cancels a pending anchor retry when the source is replaced or cleared', async () => {
    const first = fakeBook({ spine: { 'a.xhtml': 'nothing here' } });
    const second = fakeBook({ spine: { 'b.xhtml': 'the needle is here' } });
    const books = [first, second];
    __setEpubJsForTesting(() => books.shift()!.factory());
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => first.displayed.length === 1, 'first book displayed');
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    const pending = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' });
    el.src = 'https://example.test/b.epub';
    await waitUntil(() => second.displayed.length === 1, 'second book displayed');
    expect(await pending).to.equal(false);
    expect(second.displayed).to.deep.equal([undefined]);
    expect(results).to.deep.equal([]);

    const stale = el.scrollToAnchor({ kind: 'text-quote', quote: 'absent' });
    el.src = '';
    expect(await stale).to.equal(false);
    expect(results).to.deep.equal([]);
  });

  it('does not navigate the outgoing book for an anchor applied after a same-task source swap', async () => {
    const first = fakeBook({ spine: { 'a.xhtml': 'needle' } });
    const second = fakeBook();
    const books = [first, second];
    __setEpubJsForTesting(() => books.shift()!.factory());
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => first.displayed.length === 1, 'first book displayed');
    el.src = 'https://example.test/b.epub';
    const apply = (el as unknown as { applyAnchor(anchor: unknown): Promise<boolean> }).applyAnchor.bind(el);
    expect(await apply({ kind: 'cfi', cfi: 'epubcfi(/6/2!/4)' })).to.equal(false);
    expect(await apply({ kind: 'text-quote', quote: 'needle' })).to.equal(false);
    expect(first.displayed).to.deep.equal([undefined]);
  });

  it('displays a location assigned while the first display is still in flight', async () => {
    let finish!: () => void;
    const fake = fakeBook({ display: (target) => target === undefined ? new Promise<void>((resolve) => { finish = resolve; }) : Promise.resolve() });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => fake.displayed.length === 1, 'first display started');
    el.location = 'epubcfi(/6/4!/4/2)';
    await el.updateComplete;
    finish();
    await waitUntil(() => fake.displayed.length === 2, 'late location displayed');
    expect(fake.displayed).to.deep.equal([undefined, 'epubcfi(/6/4!/4/2)']);
  });

  it('keeps stylesheets reached with ../ inside the archive, and the form attribute of a MathML operator', async () => {
    const fake = fakeBook({ spine: { 'Text/ch1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const chapter = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml"><head>'
      + '<link rel="stylesheet" href="../Styles/book.css"/>'
      + '<link rel="stylesheet" href="../../../outside.css"/>'
      + '<link rel="stylesheet" href="..%2F..%2F..%2Foutside.css"/>'
      + '</head><body><math xmlns="http://www.w3.org/1998/Math/MathML"><mo form="prefix" onclick="alert(1)">|</mo></math>'
      + '<p form="x">Text</p></body></html>', 'application/xhtml+xml');
    for (const hook of fake.hooks.content) hook(chapter, { href: 'Text/ch1.xhtml' } as never);
    expect([...chapter.querySelectorAll('link')].map((node) => node.getAttribute('href'))).to.deep.equal(['../Styles/book.css']);
    expect(chapter.querySelector('mo')!.getAttributeNames()).to.deep.equal(['form']);
    expect(chapter.querySelector('p')!.hasAttribute('form')).to.equal(false);
  });

  it('sends links on MathML elements through the links policy and removes animations of a link destination', async () => {
    const fake = fakeBook({ spine: { 'Text/ch1.xhtml': 'One' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    const chapter = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:x="http://www.w3.org/1999/xlink"><head/><body>'
      + '<svg xmlns="http://www.w3.org/2000/svg"><a><set attributeName="href" to="https://evil.example/a"/><text>Go</text></a>'
      + '<a><animate attributeName=" x:href " values="https://evil.example/b"/><text>Go</text></a>'
      + '<circle r="5"><animate attributeName="r" to="9"/></circle></svg>'
      + '<math xmlns="http://www.w3.org/1998/Math/MathML" href="https://example.test/m"><mi x:href="https://example.test/i">x</mi><mo>+</mo></math>'
      + '</body></html>', 'application/xhtml+xml');
    for (const hook of fake.hooks.content) hook(chapter, { href: 'Text/ch1.xhtml' } as never);
    // The namespace declaration in the source of the chapter is an attribute too, and stays.
    expect([...chapter.querySelectorAll('set, animate')].map((node) => node.getAttribute('attributeName'))).to.deep.equal(['r']);
    expect(chapter.querySelector('math')!.getAttributeNames()).to.deep.equal(['xmlns', 'data-viewer-href']);
    expect(chapter.querySelector('mi')!.getAttributeNames()).to.deep.equal(['data-viewer-href']);
    expect(chapter.querySelector('mo')!.getAttributeNames()).to.deep.equal([]);
  });

  it('rejects backslash, root-relative, and unlisted internal chapter links and strips interactive/prefetch chapter markup', async () => {
    const fake = fakeBook({ spine: { 'chapter1.xhtml': 'One', 'chapter2.xhtml': 'Two' } });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');

    const markup = '<html xmlns="http://www.w3.org/1999/xhtml"><head>'
      + '<link rel="stylesheet" href="styles/book.css"/>'
      + '<link rel="prefetch" href="https://evil.example/p"/>'
      + '<link rel="preload" as="script" href="https://evil.example/s.js"/>'
      + '<link rel="prerender" href="https://evil.example/r"/>'
      + '<link rel="stylesheet" href="https://evil.example/remote.css"/>'
      + '<link rel="stylesheet" href="/root.css"/>'
      + '</head><body onload="alert(1)">'
      + '<a id="ok-chapter" href="chapter1.xhtml#s1">Chapter 1</a>'
      + '<a id="ok-frag" href="#note1">Note</a>'
      + '<a id="bs1" href="/\\evil.example">BS1</a>'
      + '<a id="bs2" href="\\/evil.example">BS2</a>'
      + '<a id="bs3" href="dir\\chapter1.xhtml">BS3</a>'
      + '<a id="root-rel" href="/logout">Logout</a>'
      + '<a id="unlisted" href="secret.xhtml">Unlisted</a>'
      + '<a id="escape" href="../../logout">Escape</a>'
      + '<a id="empty-href" href="">Empty</a>'
      + '<form action="/x"><input type="text" autofocus="autofocus"/><button type="submit">Go</button>'
      + '<select><option>A</option></select><textarea>T</textarea></form>'
      + '<dialog open="open"><p>Modal</p></dialog>'
      + '<div id="pop" popover="auto" popovertarget="pop" popovertargetaction="show" command="show-modal" commandfor="pop" contenteditable="true" onclick="alert(2)">Text</div>'
      + '</body></html>';
    const chapter = new DOMParser().parseFromString(markup, 'application/xhtml+xml');
    for (const hook of fake.hooks.content) hook(chapter, {} as { output: string });

    // Valid internal chapter link & same-document fragment remain; hostile/unlisted relative hrefs are stripped.
    expect(chapter.querySelector('#ok-chapter')?.getAttribute('href')).to.equal('chapter1.xhtml#s1');
    expect(chapter.querySelector('#ok-frag')?.getAttribute('href')).to.equal('#note1');
    for (const id of ['#bs1', '#bs2', '#bs3', '#root-rel', '#unlisted', '#escape', '#empty-href']) {
      const link = chapter.querySelector(id)!;
      expect(link.hasAttribute('href'), `${id} href stripped`).to.equal(false);
      expect(link.hasAttribute('data-viewer-href'), `${id} no external dest`).to.equal(false);
    }

    // Only local stylesheet <link> survives; prefetch/preload/prerender and remote/root-relative stylesheets are removed.
    const links = [...chapter.querySelectorAll('link')];
    expect(links.map((node) => node.getAttribute('href'))).to.deep.equal(['styles/book.css']);

    // Interactive form/dialog controls and dangerous attributes are stripped.
    expect(chapter.querySelectorAll('form, input, button, select, option, textarea, dialog').length).to.equal(0);
    expect(chapter.body.hasAttribute('onload')).to.equal(false);
    const pop = chapter.querySelector('#pop')!;
    for (const attr of ['popover', 'popovertarget', 'popovertargetaction', 'command', 'commandfor', 'contenteditable', 'onclick']) {
      expect(pop.hasAttribute(attr), attr).to.equal(false);
    }
  });
});
