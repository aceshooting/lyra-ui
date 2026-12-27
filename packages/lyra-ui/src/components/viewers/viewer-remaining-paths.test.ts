import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { strToU8, zipSync } from 'fflate';
import '../lr-csv-viewer.js';
import '../lr-archive-viewer.js';
import '../lr-diagram-viewer.js';
import '../lr-document-compare.js';
import '../lr-document-viewer.js';
import '../lr-include.js';
import '../lr-openapi-viewer.js';
import '../lr-page-rail.js';
import '../lr-pdf-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraArchiveViewer } from '../lr-archive-viewer.js';
import type { LyraDiagramViewer } from '../lr-diagram-viewer.js';
import type { LyraDocumentCompare } from '../lr-document-compare.js';
import type { LyraDocumentViewer } from '../lr-document-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';
import { buildVsdx, visioCells } from '../../../test/legacy-office-fixtures.js';
import { TEXT_QUOTE_LIMITS } from '../../internal/text-selection.js';
import { __setDompurifyImporterForTesting } from '../../internal/dompurify-loader.js';
import { createDiagramFenceRenderer } from './diagram-viewer/diagram-fence.js';
import { SCHEMA_PART_NODES, schemaPart } from './openapi-viewer/openapi-schema-pages.js';
import { parseVsdx } from './svg-viewer/vsdx-parser.js';
import type { LyraInclude } from '../lr-include.js';
import type { LyraOpenapiViewer } from '../lr-openapi-viewer.js';
import type { LyraPageRail } from '../lr-page-rail.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';
import { fakeDocumentWithText, fakePage, fakeTextContentStream, installFakeLoader, listShadowRoot, stubFetch, waitFor } from '../../../test/pdf-viewer-fixtures.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { createDocumentRendererRegistry } from './document-viewer/registry.js';
import { __clearIncludeResourceCacheForTesting } from './include/include-resource.js';
import { readPptxSpeakerNotes } from './pptx-viewer/pptx-notes.js';

const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;
async function withFetch<T>(body: () => BodyInit, run: () => Promise<T>): Promise<T> {
  const native = window.fetch;
  window.fetch = (() => Promise.resolve(new Response(body()))) as typeof window.fetch;
  try { return await run(); } finally { window.fetch = native; }
}

describe('PDF pages with unusual text and no visible size', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });
  async function open(doc: object, configure: (viewer: LyraPdfViewer) => void = () => {}): Promise<LyraPdfViewer> {
    const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="display: block; block-size: 300px"></lr-pdf-viewer>`);
    configure(viewer);
    installFakeLoader(viewer, doc as never);
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    await waitUntil(() => listShadowRoot(viewer).querySelector('[part~="text-layer"] span') !== null);
    return viewer;
  }

  it('shows the words of a page whose text also holds structure marks', async () => {
    const viewer = await open({ numPages: 1, getPage: async () => ({
      ...fakePage(1), streamTextContent: () => fakeTextContentStream([{ type: 'beginMarkedContent' } as never, { str: 'visible' }, { type: 'endMarkedContent' } as never]),
    }) });
    expect(listShadowRoot(viewer).querySelector('[part~="text-layer"]')!.textContent.trim()).to.equal('visible');
    expect(await viewer.search('visible')).to.equal(1);
  });

  it('activates nothing on a page that has no size', async () => {
    const viewer = await open(fakeDocumentWithText(['alpha beta']), (element) => {
      element.highlights = [{ id: 'h', anchor: { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 100, height: 100 } } }];
      element.annotations = [{ id: 'n', kind: 'note', page: 1, point: [40, 60], text: 'Check' }];
    });
    const activated: string[] = [];
    for (const type of ['lr-highlight-activate', 'lr-annotation-activate']) viewer.addEventListener(type, () => activated.push(type));
    const canvas = listShadowRoot(viewer).querySelector('canvas')!;
    canvas.style.display = 'none';
    canvas.click();
    expect(activated).to.deep.equal([]);
  });

  it('answers a search in a page with more text than it reads', async () => {
    // One long run: WebKit takes seconds to lay out thousands of runs with text between them.
    const long = `${'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits)} needle`;
    const viewer = await open(fakeDocumentWithText(['first', long]));
    expect(await viewer.search('first')).to.equal(1);
    expect(await viewer.search('needle'), 'past the text it reads').to.equal(0);
    expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('answers a search or a jump only for the file it began in, wherever a new file interrupts it', async () => {
    // Files with three and with two matches take turns, and only the first kind holds the quote.
    const files = [['alpha one', 'alpha two', 'alpha three'], ['alpha one', 'alpha two', 'beta three']];
    const viewer = await open(fakeDocumentWithText(files[0]!));
    const anchor = { kind: 'text-quote', quote: 'alpha three' } as const;
    const ready = (name: string): Promise<void> => waitUntil(() => listShadowRoot(viewer)?.textContent?.includes(name) === true, name);
    let interrupted = 0;
    for (let steps = 0; steps < 40; steps++) {
      const file = Math.floor(steps / 2) % 2, searches = steps % 2 === 0;
      const work: Promise<number | boolean> = searches ? viewer.search('alpha') : viewer.scrollToAnchor(anchor);
      for (let step = 0; step < steps; step++) await Promise.resolve();
      const next = Math.floor((steps + 1) / 2) % 2;
      installFakeLoader(viewer, fakeDocumentWithText(files[next]!) as never);
      const loaded = oneEvent(viewer, 'lr-load');
      viewer.src = `https://example.test/${steps}.pdf`;
      const answer = await work;
      const [complete, none] = searches ? [3 - file, 0] : [file === 0, false];
      expect([complete, none], `step ${steps}`).to.include(answer);
      if (answer !== complete) interrupted++;
      await loaded;
      await ready('alpha one');
    }
    expect(interrupted).to.be.greaterThan(0);
    expect(await viewer.search('alpha')).to.equal(3);
  });

  it('ignores a form value that cannot be read', async () => {
    const unreadable = new Proxy(['a'], { get() { throw new Error('closed'); }, getOwnPropertyDescriptor() { throw new Error('closed'); } });
    const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    viewer.formValues = { choice: unreadable, name: 'Ada' };
    expect({ ...viewer.formValues }).to.deep.equal({ choice: [], name: 'Ada' });
  });
});

it('moves one row on Page Down while a page rail has no height', async () => {
  const rail = await fixture<LyraPageRail>(html`<lr-page-rail page-count="30" style="display: block; block-size: 300px"></lr-page-rail>`);
  const list = rail.shadowRoot!.querySelector('lr-virtual-list')!;
  const row = (page: number): HTMLElement | null | undefined => list.shadowRoot!.querySelector<HTMLElement>(`[data-row-index="${page - 1}"] button`);
  await waitUntil(() => row(1));
  await focusByKeyboard(row(1)!);
  list.style.blockSize = list.style.minBlockSize = '0px';
  list.style.setProperty('height', '0px', 'important');
  row(1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true, cancelable: true }));
  list.removeAttribute('style');
  await waitUntil(() => list.shadowRoot!.activeElement === row(2));
});

it('stops a jump in an archive at its work limit', async () => {
  const files = Object.fromEntries(Array.from({ length: 4_900 }, (_, index) => [`${'n'.repeat(900)}-${index}.txt`, strToU8('')]));
  const archive = buffer(zipSync(files, { level: 0 }));
  await withFetch(() => archive, async () => {
    const viewer = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer style="display: block; block-size: 200px"></lr-archive-viewer>`);
    viewer.src = 'https://example.test/a.zip';
    await waitUntil(() => viewer.shadowRoot!.querySelector('lr-virtual-list, [part="error"]') !== null);
    expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    const results: boolean[] = [];
    viewer.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
    expect(await viewer.scrollToAnchor({ kind: 'text-quote', quote: '-1.txt' }), 'an entry before the limit').to.equal(true);
    // A jump keeps trying for five seconds, in case more of the document arrives.
    Object.assign(viewer, { anchorRetryIntervalMs: 10, anchorTimeoutMs: 100 });
    expect(await viewer.scrollToAnchor({ kind: 'text-quote', quote: '-4899.txt' }), 'an entry after it').to.equal(false);
    expect(results).to.deep.equal([true, false]);
    viewer.remove();
  });
});

it('leaves the zoom keys alone while a diagram shows its source', async () => {
  const viewer = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer with-source .code=${'graph TD; A-->B'}></lr-diagram-viewer>`);
  const zoom = viewer.zoom;
  const event = new KeyboardEvent('keydown', { key: '+', bubbles: true, composed: true, cancelable: true });
  viewer.shadowRoot!.querySelector('[part~="base"]')!.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(viewer.zoom).to.equal(zoom);
});

it('reports no jump for a comparison removed while its panes start', async () => {
  const compare = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"></lr-document-compare>`);
  const results: unknown[] = [];
  compare.addEventListener('lr-anchor-result', (event) => { results.push(event); });
  const jump = compare.scrollToAnchor({ kind: 'page', page: 1 });
  await compare.updateComplete;
  compare.remove();
  expect(await jump).to.equal(false);
  expect(results.length).to.equal(0);
});

it('reports a jump only for the document that is still shown', async () => {
  const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline open></lr-document-viewer>`);
  const results: unknown[] = [];
  let failures = 0;
  viewer.addEventListener('lr-anchor-result', (event) => { results.push(event); });
  viewer.addEventListener('lr-render-error', () => { failures += 1; viewer.remove(); });
  viewer.registry = createDocumentRendererRegistry([['text/plain', { matches: () => { throw new Error('broken'); }, render: () => { throw new Error('broken'); } }]] as never);
  Object.assign(viewer, { name: 'a.txt', mimeType: 'text/plain', anchor: { kind: 'page', page: 1 }, src: 'https://example.test/a.txt' });
  await waitUntil(() => failures > 0);
  await viewer.updateComplete;
  await nextFrame();
  expect(results.length).to.equal(0);
});

it('includes a fragment without AbortController, also when it is removed first', async () => {
  const native = window.AbortController;
  __clearIncludeResourceCacheForTesting();
  window.AbortController = undefined as never;
  try {
    let requests = 0;
    await withFetch(() => { requests += 1; return '<p>Included</p>'; }, async () => {
      const removed = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      removed.src = '/removed.html';
      await removed.updateComplete;
      removed.remove();
      const include = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      include.src = '/fragment.html';
      await waitUntil(() => include.textContent.includes('Included'));
      expect(removed.textContent).to.equal('');
      expect(requests).to.be.at.least(1);
    });
  } finally {
    window.AbortController = native;
    __clearIncludeResourceCacheForTesting();
  }
});

describe('API requests', () => {
  const document = (type: string) => ({
    openapi: '3.1.0', info: { title: 'Files', version: '1' },
    paths: { '/files': { post: { operationId: 'upload', requestBody: { required: true, content: { [type]: { schema: { type: 'string', format: 'binary' } } } }, responses: { 204: { description: 'Stored' } } } } },
  });
  for (const [type, accept] of [['application/octet-stream', null], ['image/png', 'image/png']] as const) {
    it(`offers a file for ${type} and sends it for a document read from an address`, async () => {
      await withFetch(() => JSON.stringify(document(type)), async () => {
        const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer></lr-openapi-viewer>`);
        let sent = 0;
        viewer.operationFetcher = () => { sent += 1; return Promise.resolve(new Response(null, { status: 204 })); };
        viewer.src = 'https://example.test/api.json';
        await waitUntil(() => viewer.shadowRoot!.querySelector('button[aria-expanded]') !== null);
        viewer.shadowRoot!.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
        await viewer.updateComplete;
        const form = viewer.shadowRoot!.querySelector('form')!;
        const input = form.querySelector<HTMLInputElement>('input[type="file"]')!;
        expect(input.getAttribute('accept')).to.equal(accept);
        const files = new DataTransfer();
        files.items.add(new File(['x'], 'x.bin', { type }));
        input.files = files.files;
        form.requestSubmit();
        await waitUntil(() => form.textContent.includes('204'));
        expect(sent).to.equal(1);
      });
    });
  }
});

it('names an unnamed workbook and fills the viewer only in its own scroller', async () => {
  const sheet = (text: string) => ({
    revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label: 'A' }),
    readCells: () => [[text]],
  });
  const source = { revision: 1, sheets: [{ key: 'one', name: ' ', data: sheet('A') }, { key: 'two', name: 'Two', data: sheet('B') }] };
  const viewer = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer fill .dataSource=${source}></lr-spreadsheet-viewer>`);
  const tabs = () => viewer.shadowRoot!.querySelector<HTMLElement & { fillBody: boolean }>('lr-tab-group');
  await waitUntil(() => tabs() !== null && viewer.shadowRoot!.querySelector('[role="table"]') !== null);
  expect(viewer.shadowRoot!.querySelector('[role="table"]')!.getAttribute('aria-label')).to.equal('Spreadsheet');
  expect(tabs()!.fillBody).to.equal(true);
  viewer.scrollMode = 'page';
  await viewer.updateComplete;
  expect(tabs()!.fillBody).to.equal(false);
});

it('finds no speaker notes where no XML reader exists', async () => {
  const deck = buffer(zipSync({
    'ppt/presentation.xml': strToU8('<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'),
  }));
  const native = globalThis.DOMParser;
  globalThis.DOMParser = undefined as never;
  try { expect((await readPptxSpeakerNotes(deck)).order.length).to.equal(0); } finally { globalThis.DOMParser = native; }
});

it('shows a deep branch only in the schema part that holds it', () => {
  let deep: Record<string, unknown> = { type: 'string', description: 'deepest' };
  for (let level = 0; level < 24; level++) deep = { type: 'object', properties: { next: deep } };
  const wide = Object.fromEntries(Array.from({ length: SCHEMA_PART_NODES + 40 }, (_, index) => [`field${index}`, { type: 'string' }]));
  const schema = { type: 'object', properties: { deep, ...wide } };
  const names = (part: number): string[] => Object.keys((schemaPart({}, schema, part).schema as { properties: object }).properties);
  expect(names(0)).to.include('deep');
  expect(names(1)).to.not.include('deep');
  expect(names(1)).to.include(`field${SCHEMA_PART_NODES + 39}`);
});

it('leaves a diagram fence as code where the sanitizer is missing', async () => {
  __setDompurifyImporterForTesting(async () => { throw new Error('missing'); });
  try {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    await captureConsoleWarnings(async () => {
      expect(await createDiagramFenceRenderer()({ source: 'graph TD; A-->B', closed: true, host } as never) === null).to.equal(true);
    });
  } finally { __setDompurifyImporterForTesting(); }
});

it('draws a Visio page whose master has no list of parts, or a shape without a number', async () => {
  const cells = visioCells({ PinX: 1, PinY: 1, Width: 1, Height: 1 });
  const pages = [{ shapes: `<Shape ID="1" Master="0">${cells}<Text>Kept</Text></Shape>` }];
  const variants: Record<string, string>[] = [{}, { 'visio/masters/_rels/masters.xml.rels': '<broken' }];
  for (const parts of variants) {
    const svg = await parseVsdx(buildVsdx({ pages, masters: [`<Shape>${cells}</Shape>`], parts }), document);
    expect(svg.textContent).to.include('Kept');
  }
});

it('keeps marking highlighted rows after many rows were shown', async () => {
  const csv = `name\n${Array.from({ length: 600 }, (_, index) => `row ${index}`).join('\n')}`;
  await withFetch(() => csv, async () => {
    const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer style="display: block; block-size: 240px"
      .highlights=${[{ id: 'first', anchor: { kind: 'cell-range', range: 'A2' }, label: 'First' }]}></lr-csv-viewer>`);
    viewer.src = 'https://example.test/rows.csv';
    const marked = (): boolean => (viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot ?? viewer.shadowRoot!)
      .querySelector('[part~="cell-highlight"], [part~="highlight"], [data-highlight-id]') !== null;
    await waitUntil(() => viewer.shadowRoot!.querySelector('lr-virtual-list') !== null);
    await waitUntil(marked, 'first mark');
    const list = viewer.shadowRoot!.querySelector('lr-virtual-list')!;
    for (const index of [...Array.from({ length: 60 }, (_, step) => step * 10), 0]) {
      list.scrollToIndex(index, { align: 'start', behavior: 'auto' });
      await nextFrame();
    }
    await waitUntil(marked, 'mark after scrolling');
  });
});
