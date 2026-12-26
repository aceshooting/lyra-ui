import { aTimeout, expect, fixture, html as litHtml, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-diagram-viewer.js';
import '../lr-document-compare.js';
import '../lr-docx-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-model-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-page-rail.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraDiagramViewer } from '../lr-diagram-viewer.js';
import type { LyraDocumentCompare } from '../lr-document-compare.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import type { LyraGeoJsonViewer } from '../lr-geojson-viewer.js';
import type { LyraModelViewer } from '../lr-model-viewer.js';
import type { LyraOpenapiViewer } from '../lr-openapi-viewer.js';
import type { LyraPageRail } from '../lr-page-rail.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import type { LyraPptxViewer } from '../lr-pptx-viewer.js';
import { BUFFER as DOCX } from '../../../test/docx-viewer-fixtures.js';
import { fakeDocumentWithText, installFakeLoader, listShadowRoot, stubFetch, waitFor } from '../../../test/pdf-viewer-fixtures.js';
import { deferred, fakeModule, response as deck } from '../../../test/pptx-viewer-fixtures.js';
import { buffer as workbook } from '../../../test/spreadsheet-viewer-fixtures.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import type { Engine3dHost, Engine3dInstance } from '../../internal/engine-3d-loader.js';
import { modelEngineEnvironment, modelEngineLoader } from './model-viewer/model-viewer-loader.js';
import { registerDiagramRenderer, unregisterDiagramRenderer } from './diagram-viewer/diagram-renderer.js';
import { readDiagramTheme } from './diagram-viewer/diagram-theme.js';

interface Viewer extends HTMLElement { src: string; updateComplete: Promise<boolean> }

const create = async <T = Viewer>(tag: string, style = 'display: block; block-size: 300px'): Promise<T> =>
  fixture(html`<${unsafeStatic(tag)} style=${style}></${unsafeStatic(tag)}>`) as Promise<T>;
const microtasks = async (count: number): Promise<void> => { for (let turn = 0; turn < count; turn += 1) await Promise.resolve(); };

function shownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (node instanceof HTMLStyleElement) return '';
  const inside = node instanceof Element && node.shadowRoot ? [...node.shadowRoot.childNodes] : [];
  return [...inside, ...node.childNodes].map(shownText).join('');
}

async function withFetch<T>(fetch: () => Response, run: () => Promise<T>): Promise<T> {
  const native = window.fetch;
  window.fetch = (() => Promise.resolve(fetch())) as typeof window.fetch;
  try { return await run(); } finally { window.fetch = native; }
}

describe('a table that is searched while it loads', () => {
  for (const tag of ['lr-csv-viewer', 'lr-dataset-viewer']) {
    it(`<${tag}> ends the search when it is removed as it opens`, async () => {
      await withFetch(() => new Response('a,b\nalpha,1\nbeta,2'), async () => {
        const viewer = await create<LyraCsvViewer | LyraDatasetViewer>(tag);
        const home = viewer.parentElement!;
        const counts: number[] = [];
        viewer.addEventListener('lr-search-change', (event) => { counts.push((event as CustomEvent<{ matchCount: number }>).detail.matchCount); });
        viewer.addEventListener('lr-load', () => { viewer.remove(); }, { once: true });
        const loaded = oneEvent(viewer, 'lr-load');
        viewer.src = 'https://example.test/a.csv';
        await viewer.updateComplete;
        void viewer.search('alpha');
        await loaded;
        await aTimeout(0);
        expect(counts.every((count) => count === 0)).to.equal(true);
        home.append(viewer);
        await waitUntil(() => shownText(viewer).includes('alpha'), 'shown after its return');
      });
    });

    it(`<${tag}> scrolled with the page keeps its cells while the scrolling owner changes`, async () => {
      const names = Array.from({ length: 80 }, (_, index) => `c${index + 1}`);
      const origin = { left: window.scrollX, top: window.scrollY, behavior: 'instant' } as const;
      await withFetch(() => new Response(`${names.join(',')}\n${names.join(',')}`), async () => {
        const viewer = await create<LyraCsvViewer>(tag, 'display: block; inline-size: 260px');
        const header = (column: number): boolean => viewer.shadowRoot!.querySelector(`[part="header-row"] [aria-colindex="${column}"]`) !== null;
        const home = viewer.parentElement!;
        try {
          viewer.scrollMode = 'page';
          viewer.src = 'https://example.test/a.csv';
          await waitUntil(() => header(1), 'first columns');
          window.scrollTo({ left: 1_400, behavior: 'instant' });
          await waitUntil(() => window.scrollX > 1_000 && !header(1), 'later columns');
          viewer.style.marginInlineStart = '40px';
          window.dispatchEvent(new Event('scroll'));
          await nextFrame();
          window.dispatchEvent(new Event('scroll'));
          viewer.scrollMode = 'self';
          await waitUntil(() => header(1), 'first columns in its own scroller');
          viewer.scrollMode = 'page';
          await viewer.updateComplete;
          window.scrollTo({ left: 0, behavior: 'instant' });
          window.dispatchEvent(new Event('scroll'));
          const inert = document.implementation.createHTMLDocument('');
          inert.body.append(inert.adoptNode(viewer));
          await nextFrame();
          home.append(document.adoptNode(viewer));
          await waitUntil(() => header(1), 'first columns after its return');
        } finally { window.scrollTo(origin); }
      });
    });
  }

  it('moves the active row with the header and clears it for the header row itself', async () => {
    await withFetch(() => new Response('a,b\nalpha,1\nbeta,2'), async () => {
      const viewer = await create<LyraCsvViewer>('lr-csv-viewer');
      viewer.withoutHeaderRow = true;
      viewer.src = 'https://example.test/a.csv';
      await waitUntil(() => shownText(viewer).includes('alpha'));
      const active = (): unknown => viewer.shadowRoot!.querySelector<HTMLElement & { activeItemId: unknown }>('lr-virtual-list')!.activeItemId;
      for (const [range, row, below] of [['A2', 1, 0], ['A1', 0, '']] as const) {
        viewer.withoutHeaderRow = true;
        await viewer.updateComplete;
        expect(await viewer.scrollToAnchor({ kind: 'cell-range', range })).to.equal(true);
        await viewer.updateComplete;
        expect(active(), range).to.equal(row);
        viewer.withoutHeaderRow = false;
        await viewer.updateComplete;
        expect(active(), `${range} under a header`).to.equal(below);
      }
      expect(viewer.shadowRoot!.querySelectorAll('[part~="header-cell"], [role="columnheader"]').length).to.equal(2);
    });
  });
});

describe('API links that change while the page settles', () => {
  const spec = { openapi: '3.1.0', info: { title: 'API', version: '1' }, paths: { '/a': { get: { summary: 'First' } }, '/b': { get: { summary: 'Second' } } } };
  const before = location.href;
  afterEach(() => { history.replaceState(null, '', before); });

  it('follows the last link, ignores an unknown one and stops when removed', async () => {
    const viewer = await fixture<LyraOpenapiViewer>(litHtml`<lr-openapi-viewer hash-prefix="api" .spec=${spec}></lr-openapi-viewer>`);
    await waitUntil(() => shownText(viewer).includes('Second'));
    const links: string[] = [];
    for (const button of viewer.shadowRoot!.querySelectorAll<HTMLElement>('.entry button')) {
      button.click();
      await viewer.updateComplete;
      if (location.hash) links.push(location.hash);
    }
    const operations = [...new Set(links)].filter((link) => link !== '#api');
    expect(operations.length).to.be.greaterThan(1);
    const open = (): number => viewer.shadowRoot!.querySelectorAll('.entry [aria-expanded="true"]').length;
    for (let round = 0; round < 3; round += 1) {
      history.replaceState(null, '', operations[round % 2]!);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      viewer.spec = { ...spec };
      await microtasks(round);
      history.replaceState(null, '', operations[(round + 1) % 2]!);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await viewer.updateComplete;
      await waitUntil(() => open() === 1, `one open operation in round ${round}`);
    }
    history.replaceState(null, '', `${operations[0]!}-unknown`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await viewer.updateComplete;
    expect(open()).to.equal(0);
    const native = Element.prototype.scrollIntoView;
    let late = 0, placed = (): void => {};
    Element.prototype.scrollIntoView = function (this: Element, ...args) { if (!this.isConnected) late += 1; native.apply(this, args); placed(); };
    const intents = new Set(['wheel', 'touchmove', 'keydown', 'pointerdown']), waiting: unknown[] = [];
    const { addEventListener: add, removeEventListener: remove } = window;
    window.addEventListener = ((...args: Parameters<typeof add>) => { if (intents.has(args[0]) && (args[2] === true || (args[2] as AddEventListenerOptions | undefined)?.capture)) waiting.push(args[1]); add.apply(window, args); }) as typeof add;
    window.removeEventListener = ((...args: Parameters<typeof remove>) => { const at = waiting.indexOf(args[1]); if (intents.has(args[0]) && at >= 0) waiting.splice(at, 1); remove.apply(window, args); }) as typeof remove;
    let settling = 0;
    try { for (let step = 0; step < 8; step += 1) {
      history.replaceState(null, '', operations[0]!);
      const next = await fixture<LyraOpenapiViewer>(litHtml`<lr-openapi-viewer hash-prefix="api"></lr-openapi-viewer>`);
      placed = () => { placed = () => {}; void microtasks(step).then(() => { settling = Math.max(settling, waiting.length); next.remove(); }); };
      next.spec = { ...spec };
      await next.updateComplete;
      await aTimeout(0);
      next.remove();
      await nextFrame();
      await nextFrame();
      expect([late, waiting.length], `step ${step}`).to.deep.equal([0, 0]);
    } } finally {
      Element.prototype.scrollIntoView = native;
      window.addEventListener = add;
      window.removeEventListener = remove;
    }
    expect(settling, 'one was removed while it settled').to.be.greaterThan(0);
  });
});

describe('presentations that are left while they open or move', () => {
  const load = (viewer: LyraPptxViewer, module: unknown): void => {
    viewer.loadRenderer = () => Promise.resolve(module as never);
  };

  it('releases a renderer that opened too late', async () => {
    await withFetch(() => deck(), async () => {
      for (let step = 0; step < 8; step += 1) {
        const viewer = await create<LyraPptxViewer>('lr-pptx-viewer');
        const fake = fakeModule();
        const opened = deferred<unknown>();
        let asked = false;
        load(viewer, { ...(fake.module as object), PptxViewer: { open: () => { asked = true; return opened.promise; } } });
        viewer.src = 'https://example.test/a.pptx';
        await waitUntil(() => asked, 'opening');
        opened.resolve(fake.viewer);
        await microtasks(step);
        viewer.remove();
        await waitUntil(() => fake.calls.destroy === 1, `released after ${step}`);
      }
    });
  });

  it('answers a jump with false when removed during the slide change', async () => {
    await withFetch(() => deck(), async () => {
      for (let step = 0; step < 12; step += 1) {
        const viewer = await create<LyraPptxViewer>('lr-pptx-viewer');
        const fake = fakeModule(4, [{ slideIndex: 2, text: 'quoted', nodeId: 'n', matchStart: 0, matchEnd: 6 } as never]);
        load(viewer, fake.module);
        let loaded = false;
        viewer.addEventListener('lr-load', () => { loaded = true; });
        viewer.src = 'https://example.test/a.pptx';
        await waitUntil(() => loaded, 'open');
        await viewer.updateComplete;
        const { goToSlide } = fake.viewer;
        fake.viewer.goToSlide = async (index: number) => {
          await goToSlide(index);
          void microtasks(step).then(() => { viewer.remove(); });
        };
        const answer = viewer.scrollToAnchor({ kind: 'text-quote', quote: 'quoted' });
        await waitUntil(() => !viewer.isConnected && fake.calls.destroy === 1, `released after ${step}`);
        expect(await answer, `step ${step}`).to.equal(false);
      }
    });
  });
});

it('a page rail left while it looks for a far page takes no focus', async () => {
  const pages = Object.assign(new EventTarget(), { page: 1, pageCount: 900, renderPageThumbnail: () => Promise.resolve(true) });
  for (let step = 0; step < 5; step += 1) {
    const rail = await fixture<LyraPageRail>(litHtml`<lr-page-rail style="display: block; block-size: 300px" .viewer=${pages as never}></lr-page-rail>`);
    pages.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 900 } }));
    const buttons = (): NodeListOf<HTMLElement> | undefined => rail.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('button');
    await waitUntil(() => (buttons()?.length ?? 0) > 1);
    await focusByKeyboard(buttons()![0]!);
    buttons()![0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    for (let frame = 0; frame < step; frame += 1) await nextFrame();
    const home = rail.parentElement!;
    const inert = document.implementation.createHTMLDocument('');
    inert.body.append(inert.adoptNode(rail));
    await aTimeout(0);
    expect(document.activeElement === rail).to.equal(false);
    home.append(document.adoptNode(rail));
    pages.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 900 } }));
    await waitUntil(() => (buttons()?.length ?? 0) > 1, 'usable again');
    rail.remove();
  }
});

describe('hostile packages', () => {
  it('refuses a Word document that ends inside a character', async () => {
    const parts = unzipSync(new Uint8Array(DOCX.slice(0)));
    const xml = parts['word/document.xml']!;
    parts['word/document.xml'] = new Uint8Array([...xml, 0xe2, 0x82]);
    await withFetch(() => new Response(zipSync(parts).slice().buffer), async () => {
      const viewer = await create<LyraDocxViewer>('lr-docx-viewer');
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.src = 'https://example.test/a.docx';
      await failed;
      await viewer.updateComplete;
      expect(viewer.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    });
  });

  it('opens a workbook whose number format has no number', async () => {
    const parts = unzipSync(new Uint8Array(workbook({ One: [['Word', 1.5]] })));
    const name = 'xl/styles.xml';
    const styles = new TextDecoder().decode(parts[name]);
    parts[name] = strToU8(styles.replace(/(<styleSheet[^>]*>)/, '$1<numFmts count="1"><numFmt formatCode="0.00"/></numFmts>'));
    await withFetch(() => new Response(zipSync(parts).slice().buffer), async () => {
      const viewer = await create('lr-spreadsheet-viewer');
      viewer.src = 'https://example.test/a.xlsx';
      await waitUntil(() => shownText(viewer).includes('Word') && shownText(viewer).includes('1.5'));
    });
  });
});

describe('diagrams', () => {
  it('uses the light palette when a colour cannot be measured', async () => {
    const box = await fixture<HTMLElement>(litHtml`<div data-lr-theme-scope style="--lr-color-surface: #000"></div>`);
    const native = HTMLCanvasElement.prototype.getContext;
    const offscreen = Object.getOwnPropertyDescriptor(window, 'OffscreenCanvas');
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    try { expect(readDiagramTheme(box).mode).to.equal('light'); } finally {
      HTMLCanvasElement.prototype.getContext = native;
      if (offscreen) Object.defineProperty(window, 'OffscreenCanvas', offscreen);
    }
  });

  it('shows nothing of a diagram that was replaced or removed while it was drawn', async () => {
    registerDiagramRenderer('mermaid', ((code: string) => Promise.resolve(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>${code}</text></svg>`)) as never);
    try {
      for (let step = 0; step < 16; step += 1) {
        const viewer = await create<LyraDiagramViewer>('lr-diagram-viewer');
        viewer.format = 'mermaid';
        viewer.code = 'older';
        await microtasks(step);
        const home = viewer.parentElement!;
        viewer.remove();
        viewer.code = 'newer';
        home.append(viewer);
        await waitUntil(() => shownText(viewer).includes('newer'), `step ${step}`);
        viewer.remove();
      }
    } finally { unregisterDiagramRenderer('mermaid'); }
  });
});

it('compares documents with more languages than it reads, and settles only the last jump', async () => {
  const compare = await create<LyraDocumentCompare>('lr-document-compare');
  compare.languages = Object.fromEntries(Array.from({ length: 10_050 }, (_, index) => [`language-${index}`, 'text'])) as never;
  Object.assign(compare, { oldVersion: { id: 'old', name: 'a.txt', text: 'one\ntwo' }, newVersion: { id: 'new', name: 'a.txt', text: 'one\nthree' } });
  await compare.updateComplete;
  expect(Object.keys(compare.languages!).length).to.equal(10_000);
  for (const view of ['diff', 'side-by-side'] as const) {
    compare.view = view;
    await compare.updateComplete;
    if (view === 'diff') {
      const line = { kind: 'line-range', start: 1, end: 1 } as const;
      await waitUntil(async () => compare.scrollToAnchor(line), 'the difference is shown');
      expect(await Promise.all([compare.scrollToAnchor(line), compare.scrollToAnchor(line)])).to.deep.equal([false, true]);
    }
    const older = compare.scrollToAnchor({ kind: 'page', page: 1 });
    const newer = compare.scrollToAnchor('none');
    compare.remove();
    expect(await Promise.all([older, newer]), view).to.deep.equal([false, false]);
    document.body.append(compare);
  }
  compare.remove();
});

describe('PDF pages of unusual size', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  it('keeps its zoom for a page without a size', async () => {
    const viewer = await create<LyraPdfViewer>('lr-pdf-viewer');
    const base = fakeDocumentWithText(['one', 'two']);
    installFakeLoader(viewer, { ...base, getPage: async (page: number) => ({ ...await base.getPage(page), getViewport: () => ({ width: 0, height: 0, scale: 1 }) }) } as never);
    viewer.setAttribute('fit', 'width');
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    await waitUntil(() => listShadowRoot(viewer).querySelector('canvas') !== null);
    await nextFrame();
    expect(Number.isFinite(viewer.zoom)).to.equal(true);
  });

  it('comes back to its page after being hidden, also when it is removed on the way', async () => {
    for (let step = -1; step < 5; step += 1) {
      const viewer = await create<LyraPdfViewer>('lr-pdf-viewer');
      installFakeLoader(viewer, fakeDocumentWithText(Array.from({ length: 12 }, (_, index) => `page ${index}`)) as never);
      viewer.src = 'https://example.test/a.pdf';
      await waitFor(viewer, 'lr-virtual-list');
      viewer.page = 6;
      await viewer.updateComplete;
      viewer.style.display = 'none';
      await nextFrame();
      await nextFrame();
      viewer.style.display = 'block';
      if (step < 0) {
        await waitUntil(() => {
          const row = listShadowRoot(viewer).querySelector('[data-row-index="5"]')?.getBoundingClientRect(), box = viewer.getBoundingClientRect();
          return row !== undefined && row.height > 0 && row.top < box.bottom && row.bottom > box.top;
        }, 'page 6 is in view again');
        expect(viewer.page).to.equal(6);
        viewer.remove();
        continue;
      }
      for (let frame = 0; frame < step; frame += 1) await nextFrame();
      if (step % 2 === 0) viewer.remove();
      else viewer.src = 'https://example.test/b.pdf';
      await nextFrame();
      await nextFrame();
      expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      viewer.remove();
    }
  });
});

it('draws GeoJSON once for the same object and nothing for data dropped at once', async () => {
  const data = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Word' } };
  const viewer = await create<LyraGeoJsonViewer>('lr-geojson-viewer');
  let loads = 0;
  let errors = 0;
  viewer.addEventListener('lr-load', () => { loads += 1; });
  viewer.addEventListener('lr-render-error', () => { errors += 1; });
  viewer.data = data as never;
  await waitUntil(() => loads === 1, 'the shape is drawn', { timeout: 5000 });
  viewer.data = data as never;
  await viewer.updateComplete;
  expect(loads).to.equal(1);
  for (let step = 0; step < 8; step += 1) {
    const before = errors;
    viewer.data = { type: 'Unknown' } as never;
    await microtasks(step);
    const reported = errors;
    viewer.data = undefined as never;
    await viewer.updateComplete;
    await aTimeout(0);
    expect(errors, `step ${step}`).to.equal(reported);
    expect(reported - before).to.be.at.most(1);
  }
});

describe('a 3D model that is left while it opens', () => {
  const { available } = modelEngineEnvironment;
  const source = 'data:text/plain,v%200%200%200%0Av%201%200%200%0Av%200%201%200%0Af%201%202%203';
  let made = 0;
  let disposed = 0;
  beforeEach(() => {
    made = disposed = 0;
    modelEngineEnvironment.available = () => true;
    modelEngineLoader.override(async () => ({ createEngine: (): Engine3dInstance => {
      let host: Engine3dHost;
      made += 1;
      return {
        contract: 1,
        async mount(_container, value) { host = value; },
        setStyle() {}, resize() {}, setCamera() {}, positionOf: () => ({ x: 0, y: 0, z: 0 }),
        fit: () => ({ yaw: 0, pitch: 0, distance: 10, target: { x: 0, y: 0, z: 0 } }),
        setData() { queueMicrotask(() => host.progress?.(36, 36)); },
        dispose() { disposed += 1; },
      };
    } }));
  });
  afterEach(() => { modelEngineEnvironment.available = available; modelEngineLoader.override(undefined); });

  for (const leave of ['removed', 'emptied'] as const) {
    it(`releases every engine when ${leave}`, async function () {
      this.timeout(10_000);
      const native = window.fetch;
      window.fetch = (() => Promise.resolve(new Response('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3'))) as typeof window.fetch;
      try {
        for (const src of [source, 'https://example.test/a.obj']) {
          for (let step = 0; step < 30; step += 1) {
            const viewer = await create<LyraModelViewer>('lr-model-viewer');
            viewer.format = 'obj';
            viewer.src = src;
            await viewer.updateComplete;
            await microtasks(step);
            if (leave === 'removed') viewer.remove(); else viewer.src = '';
            await aTimeout(0);
            await waitUntil(() => made === disposed, `${src.slice(0, 5)} step ${step}`);
            viewer.remove();
          }
        }
      } finally { window.fetch = native; }
    });
  }
});
