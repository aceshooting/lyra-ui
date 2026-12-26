import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import '../lr-docx-viewer.js';
import '../lr-document-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-html-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraDocumentViewer } from '../lr-document-viewer.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import type { LyraEmailViewer } from '../lr-email-viewer.js';
import type { LyraGeoJsonViewer } from '../lr-geojson-viewer.js';
import type { LyraOpenapiViewer } from '../lr-openapi-viewer.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import type { LyraXmlViewer } from '../lr-xml-viewer.js';
import type { LyraViewerLinks } from '../../internal/viewer-links.js';
import { BUFFER as DOCX, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import { buildCfbf, encodeUtf16Le } from '../../../test/cfbf-fixture.js';
import { fakeDocumentWithText, installFakeLoader, stubFetch, waitFor } from '../../../test/pdf-viewer-fixtures.js';
import { buildDocContent } from './docx-viewer/doc-content.js';
import { resolveNestedSchema } from './openapi-viewer/openapi-reference.js';
import '../lr-csv-viewer.js';
import '../lr-diagram-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import { buffer as workbook } from '../../../test/spreadsheet-viewer-fixtures.js';
import { createDocumentRendererRegistry } from './document-viewer/registry.js';
import './csv-viewer/csv-viewer-register.js';
import './spreadsheet-viewer/spreadsheet-viewer-register.js';
import '../../translations/tr/shared.js';
import '../../translations/tr/viewers.js';
import { createPageNumberSource } from '../../internal/page-viewer-snapshot.js';
import { parseVCards } from './contact-viewer/vcard.js';
import { flattenXmlRowsIfLarge } from './xml-viewer/xml-legacy-rows.js';
import { validateDocumentComplexity } from './xml-viewer/xml-document-parser.js';
import { loadPptxRenderer } from './pptx-viewer/pptx-loader.js';
import { createDiagramFenceRenderer } from './diagram-viewer/diagram-fence.js';
import { LyraDiagramViewer } from './diagram-viewer/diagram-viewer.class.js';

interface LinkViewer extends HTMLElement { src: string; links: LyraViewerLinks; updateComplete: Promise<boolean> }

async function withFetch<T>(fetch: () => Response, run: () => Promise<T>): Promise<T> {
  const native = window.fetch;
  window.fetch = (() => Promise.resolve(fetch())) as typeof window.fetch;
  try { return await run(); } finally { window.fetch = native; }
}

expectDevWarning('lyra-pptx-viewer-renderer-unavailable');

describe('viewers whose links are turned on after loading', () => {
  for (const [tag, body] of [
    ['lr-docx-viewer', DOCX],
    ['lr-email-viewer', 'From: a@example.test\r\nSubject: Mail\r\nContent-Type: text/html\r\n\r\n<p><a href="https://example.test/">Link</a></p>'],
    ['lr-html-viewer', '<p><a href="https://example.test/">Link</a></p>'],
  ] as const) {
    it(`<${tag}> reads its source again for event and native links, not for off`, async () => {
      let requests = 0;
      await withFetch(() => { requests += 1; return new Response(typeof body === 'string' ? body : body.slice(0)); }, async () => {
        const viewer = await fixture<LinkViewer>(staticHtml`<${unsafeStatic(tag)} links="off"></${unsafeStatic(tag)}>`);
        if (tag === 'lr-docx-viewer') {
          useLibrary(viewer as unknown as LyraDocxViewer, {
            mammoth: { convertToHtml: () => Promise.resolve({ value: '<p><a href="https://example.test/">Link</a></p>', messages: [] }) },
            DOMPurify: { sanitize: (value: string) => value },
          });
        }
        const load = async (change: () => void): Promise<void> => {
          const before = requests;
          change();
          await waitUntil(() => requests > before && viewer.shadowRoot!.textContent?.includes('Link'), 'source shown');
        };
        for (const links of ['event', 'native'] as const) {
          viewer.links = 'off';
          await load(() => { viewer.src = `https://example.test/${links}`; });
          const before = requests;
          await load(() => { viewer.links = links; });
          expect(requests - before, links).to.equal(1);
        }
        const before = requests;
        viewer.links = 'off';
        await viewer.updateComplete;
        expect(requests).to.equal(before);
      });
    });
  }
});

it('recognizes an Outlook message by its display name or by the type of its data URL', async () => {
  const bytes = buildCfbf([{ name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('Status report') }]);
  const base64 = btoa(Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join(''));
  await withFetch(() => new Response(bytes), async () => {
    for (const [name, src] of [[' Report.MSG ', 'https://example.test/download?id=1'], ['', `data:application/vnd.ms-outlook;base64,${base64}`]] as const) {
      const viewer = await fixture<LyraEmailViewer>(html`<lr-email-viewer .name=${name}></lr-email-viewer>`);
      const loaded = oneEvent(viewer, 'lr-load');
      viewer.src = src;
      await loaded;
      await viewer.updateComplete;
      expect(viewer.shadowRoot!.textContent).to.include('Status report');
    }
  });
});

it('keeps the current highlights when an application assigns the same list again', async () => {
  const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer></lr-document-viewer>`);
  const list = [{ id: 'a', anchor: { kind: 'page' as const, page: 1 } }];
  viewer.highlights = list;
  const snapshot = viewer.highlights;
  await viewer.updateComplete;
  viewer.highlights = list;
  viewer.highlights = snapshot;
  expect(viewer.highlights === snapshot).to.equal(true);
  expect(viewer.isUpdatePending).to.equal(false);
});

describe('GeoJSON beyond the limits', () => {
  let nested: unknown = { type: 'Point', coordinates: [0, 0] };
  for (let depth = 0; depth < 70; depth += 1) nested = { type: 'GeometryCollection', geometries: [nested] };
  // Short as sent, but over the size limit once it is formatted for reading.
  const wide = { type: 'MultiPoint', coordinates: Array.from({ length: 90_000 }, () => [1, 1]) };
  for (const [label, value] of [['nested collections', nested], ['formatted text', wide]] as const) {
    it(`refuses ${label}`, async () => {
      const viewer = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.data = value as never;
      await failed;
      await viewer.updateComplete;
      expect(viewer.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
      expect(viewer.shadowRoot!.querySelector('[part="metadata"]') === null).to.equal(true);
    });
  }
});

it('shows an API reference with incomplete or malformed members', async () => {
  const spec = {
    openapi: '3.1.0', info: { title: 'Partial', version: '1' },
    tags: Array.from({ length: 202 }, (_, index) => ({ name: `tag${index}`, description: `**About** ${index}` })),
    components: {
      securitySchemes: { login: { type: 'oauth2', flows: {} } },
    },
    paths: {
      '/items': {
        get: {
          tags: ['tag0'], security: [{ login: 'read' }],
          parameters: [{ $ref: 'other.json#/x' }],
          responses: { 200: { description: 'Done', headers: { 'X-Limit': { $ref: 'other.json#/Limit' }, 'X-Plain': { schema: { type: 'string' } } } } },
        },
      },
      ...Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`/t${index + 1}`, { get: { tags: [`tag${index + 1}`], summary: `Read ${index + 1}` } }])),
    },
  };
  const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer with-navigation .spec=${spec}></lr-openapi-viewer>`);
  await viewer.updateComplete;
  const descriptions = [...viewer.shadowRoot!.querySelectorAll('[part="tag-description"]')];
  expect(descriptions).to.have.length(202);
  expect(descriptions[0]!.querySelector('lr-markdown-core, lr-markdown')).not.to.equal(null);
  expect(descriptions[201]!.textContent, 'plain text after the limit').to.include('**About** 201');
  viewer.shadowRoot!.querySelector<HTMLButtonElement>('[data-operation="GET /items"] button')!.click();
  await viewer.updateComplete;
  const detail = viewer.shadowRoot!.querySelector('[data-operation="GET /items"]')!;
  expect(detail.textContent).to.include('X-Limit');
  expect(detail.textContent).to.include('other.json#/Limit');
  expect(detail.textContent).to.include('login');
});

it('keeps an API schema reference that is external or too long as it is written', () => {
  for (const ref of ['other.json#/Pet', `#/${'a'.repeat(5000)}`]) {
    expect(resolveNestedSchema({}, { type: 'object', properties: { pet: { $ref: ref } } }))
      .to.deep.equal({ type: 'object', properties: { pet: { $ref: ref } } });
  }
});

describe('a quote in a PDF whose pages cannot all be read', () => {
  const quote = { kind: 'text-quote' as const, quote: 'needle phrase' };
  async function open(doc: unknown): Promise<LyraPdfViewer> {
    const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="height: 400px"></lr-pdf-viewer>`);
    installFakeLoader(viewer, doc as never);
    viewer.src = 'https://example.test/book.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    return viewer;
  }
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  it('skips an unreadable page and finds the quote on a later one', async () => {
    const doc = fakeDocumentWithText(Array.from({ length: 40 }, (_, index) => (index === 39 ? 'the needle phrase here' : 'words')));
    const getPage = doc.getPage;
    doc.getPage = (page: number) => (page === 30 ? Promise.reject(new Error('damaged page')) : getPage(page));
    const viewer = await open(doc);
    expect(await viewer.scrollToAnchor(quote)).to.equal(true);
    expect(viewer.page).to.equal(40);
  });

  it('reports a quote that the page text has and its rendered text does not', async () => {
    const pages = Array.from({ length: 40 }, () => 'words');
    const [doc, other] = [[...pages.slice(1), 'the needle phrase'], pages].map((text) => fakeDocumentWithText(text));
    const getPage = doc!.getPage;
    let reads = 0;
    doc!.getPage = async (page: number) => {
      const read = await getPage(page);
      if (page !== 40) return read;
      const changed = await other!.getPage(page);
      return { ...read, streamTextContent: () => (++reads > 1 ? changed : read).streamTextContent() };
    };
    const viewer = await open(doc);
    expect(await viewer.scrollToAnchor(quote)).to.equal(false);
    expect(reads).to.be.above(1);
  });
});

it('writes superscript and subscript text of an old Word document', () => {
  const run = (text: string, position: 0 | 1 | 2) => ({ text, format: { position } });
  const content = buildDocContent(document, [{ kind: 'paragraph', listLevel: -1, runs: [run('x', 1), run('y', 2)] }] as never);
  const holder = document.createElement('div');
  holder.append(content);
  expect([holder.querySelector('sup')?.textContent, holder.querySelector('sub')?.textContent]).to.deep.equal(['x', 'y']);
});

it('refuses contact text in an unknown or wrong character set', () => {
  for (const line of ['FN;ENCODING=QUOTED-PRINTABLE;CHARSET=no-such-set:=41', 'FN;ENCODING=QUOTED-PRINTABLE:=FF=FE']) {
    expect(() => parseVCards(`BEGIN:VCARD\r\nVERSION:2.1\r\nN:A\r\n${line}\r\nEND:VCARD`), line).to.throw();
  }
});

it('lays out a small XML tree directly and refuses one with too many nodes', () => {
  const { documentElement: root } = new DOMParser().parseFromString('<a><b/><b/><b/></a>', 'application/xml');
  expect(flattenXmlRowsIfLarge(root, 10, new WeakMap(), () => true, 10)).to.equal(null);
  expect(flattenXmlRowsIfLarge(root, 10, new WeakMap(), () => true, 0)!.rows).to.have.length(1);
  expect(() => validateDocumentComplexity(root, 3)).to.throw();
  expect(validateDocumentComplexity(root, 4).get(root)).to.equal(3);
});

it('numbers the pages of a viewer from one, and knows no named page', () => {
  const pages = createPageNumberSource(3);
  expect([pages.keyAt!(0), pages.indexOfKey!(3), pages.indexOfKey!('3')]).to.deep.equal([1, 2, -1]);
});

it('searches XML text in languages with their own letter case', async () => {
  for (const [lang, text, query, count] of [['en', '<a>Été</a>', 'été', 1], ['tr', '<a>IŞIK</a>', 'ışık', 1], ['tr-TR', '<a>I</a>', 'i', 0], ['en', '<a>é</a>', 'e', 0]] as const) {
    const viewer = await fixture<LyraXmlViewer>(html`<lr-xml-viewer lang=${lang} .xml=${text}></lr-xml-viewer>`);
    expect(await viewer.search(query), `${lang} ${query}`).to.equal(count);
  }
});

const allText = (node: Node): string => (node instanceof Element && node.shadowRoot ? allText(node.shadowRoot) : '') +
  (node.nodeType === Node.TEXT_NODE ? node.nodeValue : [...node.childNodes].map(allText).join(''));

it('opens a table file in a document viewer with and without a place to show', async () => {
  await withFetch(() => new Response('a,b\nfirst,1\n'), async () => {
    for (const anchor of [undefined, { kind: 'cell-range' as const, range: 'A2' }]) {
      const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open src="https://example.test/a.csv" name="a.csv" .anchor=${anchor ?? null}></lr-document-viewer>`);
      await waitUntil(() => allText(viewer).includes('first'), 'table shown');
    }
  });
});

it('opens a workbook in a document viewer without a place to show', async () => {
  await withFetch(() => new Response(workbook({ One: [['first']] })), async () => {
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open src="https://example.test/a.xlsx" name="a.xlsx"></lr-document-viewer>`);
    await waitUntil(() => allText(viewer).includes('first'), 'sheet shown', { timeout: 5000 });
  });
});

it('finds no cell for a range that is not one', async () => {
  await withFetch(() => new Response('a,b\nfirst,1\n'), async () => {
    const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer src="https://example.test/a.csv"></lr-csv-viewer>`);
    await waitUntil(() => allText(viewer).includes('first'), 'table shown');
    expect(await viewer.scrollToAnchor({ kind: 'cell-range', range: 'not a range' })).to.equal(false);
  });
});

it('opens no page for a link when its listener turns links off', async () => {
  const registry = createDocumentRendererRegistry([['text/x-links', { render: () => html`<a class="web" href="https://example.test/guide">Guide</a>` }]]);
  const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline links="native" name="a" mime-type="text/x-links" src="https://example.test/a" .registry=${registry}></lr-document-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('.web'), 'document shown');
  const nativeOpen = window.open;
  const opened: string[] = [];
  window.open = ((url: string) => { opened.push(url); return null; }) as typeof window.open;
  try {
    const click = (): void => { viewer.shadowRoot!.querySelector<HTMLElement>('.web')!.click(); };
    click();
    viewer.addEventListener('lr-link-activate', () => { viewer.links = 'off'; });
    click();
  } finally { window.open = nativeOpen; }
  expect(opened).to.deep.equal(['https://example.test/guide']);
});

it('reads a diagram from its text and elements, not from comments', async () => {
  const viewer = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
  const error = oneEvent(viewer, 'lr-render-error').then(() => 'error');
  const line = document.createElement('span');
  line.textContent = 'not a diagram';
  viewer.append(document.createComment('flowchart TD'), line);
  expect(await error).to.equal('error');
  const commented = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
  const outcome = Promise.race(['lr-render-error', 'lr-load'].map((type) => oneEvent(commented, type).then(() => type)));
  const source = document.createElement('span');
  source.textContent = 'flowchart TD\nA-->B';
  commented.append(document.createComment('not a diagram'), source);
  expect(await outcome).to.equal('lr-load');
});

it('treats a PowerPoint peer of the wrong shape as missing', async () => {
  for (const peer of [5, null, { PptxViewer: 'no' }]) expect(await loadPptxRenderer(() => Promise.resolve(peer))).to.equal(null);
});

it('gives a diagram fence its toolbar unless it is turned off', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const source = 'flowchart TD\n  A[Start] --> B(End)';
  const hidden: boolean[] = [];
  for (const options of [{}, { showToolbar: true }, { showToolbar: false }]) {
    const viewer = await createDiagramFenceRenderer(options)({ language: 'mermaid', source, closed: true, host } as never);
    hidden.push((viewer as unknown as LyraDiagramViewer).withoutToolbar);
  }
  expect(hidden).to.deep.equal([false, false, true]);
});
