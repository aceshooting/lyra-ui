import { aTimeout, expect, fixture, html as litHtml, oneEvent, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-document-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-highlight-layer.js';
import '../lr-html-viewer.js';
import '../lr-include.js';
import '../lr-notebook-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-page-rail.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraDocumentPreview } from '../lr-document-preview.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import type { LyraHighlightLayer } from '../lr-highlight-layer.js';
import type { LyraPageRail } from '../lr-page-rail.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import type { LyraXmlViewer } from '../lr-xml-viewer.js';
import type { LyraTabularSource } from '../../data-sources.js';
import type { LyraHighlight } from '../../internal/document-anchors.js';
import { withClipboard } from '../../../test/clipboard.js';
import { BUFFER as DOCX, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import { fakeBookWithFeatures, response as epub } from '../../../test/ebook-viewer-fixtures.js';
import { buildVsdx, visioCells } from '../../../test/legacy-office-fixtures.js';
import {
  fakeDocumentWithText, fakePage, fakeTextContentStream, installFakeLoader, listShadowRoot, stubFetch, waitFor,
} from '../../../test/pdf-viewer-fixtures.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';

interface Viewer extends HTMLElement { src: string; updateComplete: Promise<boolean> }

const create = async (tag: string): Promise<Viewer> =>
  fixture<Viewer>(html`<${unsafeStatic(tag)} style="display: block; block-size: 300px"></${unsafeStatic(tag)}>`);

/** An array whose own properties cannot be read, as a proxy from other code can be. */
const unreadable = <T>(values: T[] = []): T[] => new Proxy(values, { getOwnPropertyDescriptor() { throw new Error('closed'); } });

function shownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (node instanceof HTMLStyleElement) return '';
  const inside = node instanceof Element && node.shadowRoot ? [...node.shadowRoot.childNodes] : [];
  return [...inside, ...node.childNodes].map(shownText).join('');
}

async function withFetch<T>(fetch: (url: string) => Promise<Response>, run: () => Promise<T>): Promise<T> {
  const native = window.fetch;
  window.fetch = ((url: string) => fetch(String(url))) as typeof window.fetch;
  try { return await run(); } finally { window.fetch = native; }
}

/** Hides a browser feature from the page, as an older or locked down browser does. */
async function without<T>(name: string, run: () => Promise<T>): Promise<T> {
  const native = Object.getOwnPropertyDescriptor(window, name)!;
  Object.defineProperty(window, name, { configurable: true, writable: true, value: undefined });
  try { return await run(); } finally { Object.defineProperty(window, name, native); }
}

describe('a source that fails just when it is replaced', () => {
  const files: readonly (readonly [tag: string, name: string, body: string])[] = [
    ['lr-calendar-viewer', 'a.ics', 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20240115T100000Z\r\nSUMMARY:Newer\r\nEND:VEVENT\r\nEND:VCALENDAR'],
    ['lr-contact-viewer', 'a.vcf', 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Newer\r\nEND:VCARD\r\n'],
    ['lr-html-viewer', 'a.html', '<p>Newer</p>'],
    ['lr-svg-viewer', 'a.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>Newer</text></svg>'],
    ['lr-xml-viewer', 'a.xml', '<a>Newer</a>'],
    ['lr-csv-viewer', 'a.csv', 'a,b\nNewer,1'],
    ['lr-dataset-viewer', 'a.csv', 'a,b\nNewer,1'],
    ['lr-geojson-viewer', 'a.geojson', '{"type":"Feature","geometry":{"type":"Point","coordinates":[1,2]},"properties":{"name":"Newer"}}'],
    ['lr-include', 'a.html', '<p>Newer</p>'],
    ['lr-email-viewer', 'a.eml', 'From: a@example.test\r\nSubject: Newer\r\n\r\nText\r\n'],
    ['lr-notebook-viewer', 'a.ipynb', '{"nbformat":4,"nbformat_minor":5,"metadata":{},"cells":[{"cell_type":"markdown","metadata":{},"source":["Newer"]}]}'],
    ['lr-openapi-viewer', 'a.json', '{"openapi":"3.1.0","info":{"title":"Newer","version":"1"},"paths":{"/a":{"get":{"summary":"Newer"}}}}'],
  ];
  for (const [tag, name, body] of files) {
    it(`<${tag}> shows the replacement`, async () => {
      let fail: (() => void) | undefined;
      await withFetch((url) => url.includes('older')
        ? new Promise((_resolve, reject) => { fail = () => { reject(new TypeError('offline')); }; })
        : Promise.resolve(new Response(body)), async () => {
        for (let step = 0; step < 10; step += 1) {
          const viewer = await create(tag);
          let errors = 0;
          viewer.addEventListener('lr-render-error', () => { errors += 1; });
          fail = undefined;
          viewer.src = `https://example.test/older/${name}`;
          await waitUntil(() => fail !== undefined, 'request started');
          fail!();
          for (let turn = 0; turn < step; turn += 1) await Promise.resolve();
          const reported = errors;
          viewer.src = `https://example.test/newer/${name}`;
          await waitUntil(() => shownText(viewer).includes('Newer'), `newer after ${step}`);
          expect(errors, `no late report after ${step}`).to.equal(reported);
          viewer.remove();
        }
      });
    });
  }
});

describe('PDF pages that are still being read', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });
  const texts = Array.from({ length: 40 }, (_, index) => `alpha ${index + 1} beta`);
  /** Pages from `late` on call `reached` when their text is asked for; `damaged` ones have none. */
  async function open(reached: (page: number) => void, damaged = false, late = 30): Promise<LyraPdfViewer> {
    const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
    const base = fakeDocumentWithText(texts);
    installFakeLoader(viewer, {
      ...base,
      getPage: async (page: number) => {
        const read = await base.getPage(page);
        if (page < late) return read;
        if (damaged) { reached(page); throw new Error('damaged page'); }
        return { ...read, streamTextContent: () => { reached(page); return read.streamTextContent(); } };
      },
    } as never);
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    await waitUntil(() => listShadowRoot(viewer).querySelector('[part~="text-layer"] span') !== null);
    return viewer;
  }

  const changes: readonly (readonly [name: string, change: (viewer: LyraPdfViewer) => void])[] = [
    ['the viewer is removed', (viewer) => { viewer.remove(); }],
    ['another file is assigned', (viewer) => { viewer.src = 'https://example.test/b.pdf'; }],
    ['a newer search starts', (viewer) => { void viewer.search('none here'); void viewer.scrollToAnchor({ kind: 'page', page: 1 }); }],
  ];
  for (const damaged of [false, true]) {
    for (const [name, change] of changes) {
      it(`a search ends when ${name} at a ${damaged ? 'damaged' : 'readable'} page`, async () => {
        for (const at of [30, 40]) {
          let viewer: LyraPdfViewer | undefined;
          let changed = false;
          viewer = await open((page) => {
            if (changed || !viewer || page !== at) return;
            changed = true;
            change(viewer);
          }, damaged);
          expect(await viewer.search('alpha 40'), `page ${at}`).to.equal(0);
          expect(changed).to.equal(true);
          await viewer.updateComplete;
          expect(viewer.shadowRoot!.querySelectorAll('mark').length).to.equal(0);
          viewer.remove();
        }
      });
      it(`a jump to a quote ends when ${name} at a ${damaged ? 'damaged' : 'readable'} page`, async () => {
        for (const at of [30, 40]) {
          let viewer: LyraPdfViewer | undefined;
          let changed = false;
          viewer = await open((page) => {
            if (changed || !viewer || page !== at) return;
            changed = true;
            change(viewer);
          }, damaged);
          const results: boolean[] = [];
          viewer.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
          const found = (): number => results.filter(Boolean).length;
          expect(await viewer.scrollToAnchor({ kind: 'text-quote', quote: 'alpha 40' }), `page ${at}`).to.equal(false);
          expect(changed).to.equal(true);
          // Only the newer jump, to a page, may still arrive.
          const newer = name.startsWith('a newer') ? 1 : 0;
          await waitUntil(() => found() === newer, 'the newer jump arrives');
          await aTimeout(20);
          expect(found()).to.equal(newer);
          if (newer) expect(viewer.page, 'the older jump moves no page').to.equal(1);
          viewer.remove();
        }
      });
    }
  }

  async function highlightPages(pages: string[]) {
    const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
    viewer.lang = 'en-US';
    viewer.style.blockSize = '900px';
    installFakeLoader(viewer, fakeDocumentWithText(pages));
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    await waitUntil(() => listShadowRoot(viewer).querySelectorAll('[part~="text-layer"] span:first-of-type').length === pages.length, 'all page texts are mounted');
    const painted = () => [...listShadowRoot(viewer).querySelectorAll<LyraHighlightLayer>('lr-highlight-layer')]
      .flatMap(layer => layer.items.map(item => item.id));
    const notice = () => viewer.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
    return { viewer, painted, notice };
  }

  it('counts valid PDF regions only, including after the last painted highlight', async () => {
    const { viewer, painted, notice } = await highlightPages(['First']);
    const pages = Array.from({ length: 100 }, (_, index): LyraHighlight => ({
      id: String(index), anchor: { kind: 'page', page: 1 },
    }));
    const region = (width: number): LyraHighlight => ({
      id: 'region', anchor: { kind: 'region', page: 1, rect: { x: 1, y: 1, width, height: 5 } },
    });
    viewer.highlights = [...pages, region(5)];
    await waitUntil(() => notice() === 'Showing 100 of 101 highlights.', 'one region exceeds the cap');
    expect(painted()).to.have.lengthOf(100);
    viewer.highlights = [...pages, region(-1)];
    await viewer.updateComplete;
    await viewer.updateComplete;
    expect(painted()).to.have.lengthOf(100);
    expect(notice()).to.equal(undefined);
  });

  it('reports a PDF quote that cannot fit the rectangle budget without drawing a partial quote', async () => {
    // One span per word, enough to exceed 1,000 rectangles within the quote length limit.
    const quote = Array.from({ length: 1_100 }, () => 'x').join(' ');
    const { viewer, painted, notice } = await highlightPages([`${quote} end`]);
    const end: LyraHighlight = { id: 'end', anchor: { kind: 'text-quote', page: 1, quote: 'end' } };
    viewer.highlights = [{ id: 'long', anchor: { kind: 'text-quote', page: 1, quote } }, end];
    await waitUntil(() => painted().includes('end'), 'the short quote is drawn');
    expect(painted()).to.deep.equal(['end']);
    expect(notice()).to.be.a('string').and.not.equal('');
    viewer.highlights = [end];
    await waitUntil(() => notice() === undefined, 'the remaining quote fits');
  });

  it('reports unexamined PDF quotes but stays silent when the last attempt finishes the list', async () => {
    const { viewer, painted, notice } = await highlightPages(['First', 'Second']);
    const misses = Array.from({ length: 500 }, (_, index): LyraHighlight => ({
      id: String(index), anchor: { kind: 'text-quote', quote: 'absent' },
    }));
    const first: LyraHighlight = { id: 'first', anchor: { kind: 'page', page: 1 } };
    const last: LyraHighlight = { id: 'last', anchor: { kind: 'text-quote', quote: 'Second' } };
    viewer.highlights = [first, ...misses.slice(1), last];
    await waitUntil(() => painted().includes('last'), 'the last quote matches on attempt 1,000');
    expect(painted()).to.deep.equal(['first', 'last']);
    expect(notice()).to.equal(undefined);
    viewer.highlights = [first, ...misses, last];
    await viewer.updateComplete;
    await viewer.updateComplete;
    expect(painted()).to.deep.equal(['first']);
    expect(notice()).to.be.a('string').and.not.equal('');
    viewer.highlights = [first, last];
    await waitUntil(() => painted().includes('last') && notice() === undefined, 'the last quote now fits');
  });

  it('paints as many highlights as the work limits allow and none in part', async () => {
    const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
    viewer.style.blockSize = '900px';
    const words = Array.from({ length: 1_100 }, (_, index) => `w${index}`).join(' ');
    const pages = [words, ...Array.from({ length: 40 }, (_, index) => `line ${index}`)];
    const base = fakeDocumentWithText(pages);
    installFakeLoader(viewer, {
      ...base,
      getPage: async (page: number) => ({
        ...await base.getPage(page),
        getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 12 * scale, scale }),
      }),
    } as never);
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    await waitUntil(() => listShadowRoot(viewer).querySelectorAll('[part~="text-layer"] span').length > 1_100);
    const painted = (): string[] => [...listShadowRoot(viewer).querySelectorAll<LyraHighlightLayer>('lr-highlight-layer')]
      .flatMap((layer) => layer.items.map((item) => item.id));
    viewer.highlights = [
      { id: 'whole page', anchor: { kind: 'text-quote', quote: words, page: 1 } },
      { id: 'first words', anchor: { kind: 'text-quote', quote: 'w0 w1', page: 1 } },
    ];
    await waitUntil(() => painted().length > 0);
    expect(painted()).to.deep.equal(['first words']);
    viewer.highlights = Array.from({ length: 100 }, (_, index): LyraHighlight => ({ id: `h${index}`, anchor: { kind: 'text-quote', quote: index === 0 ? 'line 0' : 'missing' } }));
    await waitUntil(() => painted().includes('h0'));
    expect(painted()).to.deep.equal(['h0']);
  });

  it('answers false for a quote that the visible page does not hold', async () => {
    const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
    const base = fakeDocumentWithText(Array.from({ length: 40 }, (_, index) => `line ${index}`));
    // The text layer of page 40 differs from the text the file reports for it.
    let reads = 0;
    installFakeLoader(viewer, {
      ...base,
      getPage: async (page: number) => page !== 40 ? base.getPage(page) : {
        ...fakePage(40),
        streamTextContent: () => fakeTextContentStream([{ str: reads++ === 0 ? 'delta' : 'other' }]),
      },
    } as never);
    viewer.src = 'https://example.test/a.pdf';
    await waitFor(viewer, 'lr-virtual-list');
    const outcome = oneEvent(viewer, 'lr-anchor-result');
    void viewer.scrollToAnchor({ kind: 'text-quote', quote: 'delta' });
    expect(((await outcome) as CustomEvent<{ found: boolean }>).detail.found).to.equal(false);
    expect(viewer.page).to.equal(40);
  });
});

describe('browsers without a feature', () => {
  it('fits a PDF to its width without ResizeObserver', async () => {
    const restore = stubFetch();
    try {
      await without('ResizeObserver', async () => {
        const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
        installFakeLoader(viewer, fakeDocumentWithText(['one', 'two']) as never);
        viewer.setAttribute('fit', 'width');
        viewer.src = 'https://example.test/a.pdf';
        await waitFor(viewer, 'lr-virtual-list');
        await waitUntil(() => listShadowRoot(viewer).querySelector('canvas') !== null);
        expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      });
    } finally { restore(); }
  });

  it('includes a fragment without AbortController', async () => {
    await withFetch(() => Promise.resolve(new Response('<p>Shown</p>')), () => without('AbortController', async () => {
      const include = await create('lr-include');
      include.src = 'https://example.test/no-abort-controller.html';
      await waitUntil(() => include.textContent!.includes('Shown'));
    }));
  });

  it('reports a Visio drawing that no XML reader can open', async () => {
    const drawing = buildVsdx({ pages: [{ shapes: `<Shape ID="1">${visioCells({ PinX: 1 })}</Shape>` }] });
    await withFetch(() => Promise.resolve(new Response(drawing)), () => without('DOMParser', async () => {
      const viewer = await create('lr-svg-viewer');
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.src = 'https://example.test/a.vsdx';
      await failed;
      await viewer.updateComplete;
      expect(viewer.shadowRoot!.querySelector('[part~="error"]')!.textContent!.trim().length).to.be.greaterThan(0);
    }));
  });

  it('paints the active highlight of a book without matchMedia', async () => {
    const book = fakeBookWithFeatures({ 'ch1.xhtml': 'Word' });
    __setEpubJsForTesting(book.factory as never);
    try {
      await withFetch(() => Promise.resolve(epub()), async () => {
        const viewer = await create('lr-ebook-viewer');
        viewer.src = 'https://example.test/a.epub';
        await waitUntil(() => viewer.shadowRoot!.querySelector('[part="next-button"]') !== null);
        await without('matchMedia', async () => {
          const highlights: LyraHighlight[] = [{ id: 'a', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/2!/4/2)' } }];
          Object.assign(viewer, { highlights, activeHighlightId: 'a' });
          await waitUntil(() => book.highlightCalls.some(({ styles }) => styles['stroke'] !== undefined));
        });
        expect(book.highlightCalls.at(-1)!.styles['stroke']).not.to.equal('CanvasText');
      });
    } finally { __setEpubJsForTesting(undefined); }
  });
});

describe('lists that cannot be read', () => {
  it('refuses calendar events', async () => {
    const viewer = await create('lr-calendar-viewer');
    const failed = oneEvent(viewer, 'lr-render-error');
    Object.assign(viewer, { events: unreadable() });
    const { error } = ((await failed) as CustomEvent<{ error: Error }>).detail;
    expect(error.message.length).to.be.greaterThan(0);
  });

  it('refuses a Word conversion with unreadable messages', async () => {
    await withFetch(() => Promise.resolve(new Response(DOCX.slice(0))), async () => {
      const viewer = await create('lr-docx-viewer') as unknown as LyraDocxViewer;
      useLibrary(viewer, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Text</p>', messages: unreadable() }) },
        DOMPurify: { sanitize: (value: string) => value },
      } as never);
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.src = 'https://example.test/a.docx';
      await failed;
      expect(shownText(viewer)).not.to.include('Text');
    });
  });

  it('shows a PDF page whose links are unreadable, without links', async () => {
    const restore = stubFetch();
    try {
      const viewer = await create('lr-pdf-viewer') as unknown as LyraPdfViewer;
      const base = fakeDocumentWithText(['one']);
      let asked = 0;
      installFakeLoader(viewer, {
        ...base, getPage: async (page: number) => ({ ...await base.getPage(page), getAnnotations: async () => { asked += 1; return unreadable([{}]); } }),
      } as never);
      viewer.links = 'event';
      viewer.src = 'https://example.test/a.pdf';
      await waitFor(viewer, 'lr-virtual-list');
      await waitUntil(() => asked > 0 && listShadowRoot(viewer).querySelector('[part~="text-layer"] span') !== null);
      expect(listShadowRoot(viewer).querySelectorAll('a').length).to.equal(0);
    } finally { restore(); }
  });
});

it('shows no highlights when the list is taken away', async () => {
  const layer = await fixture<LyraHighlightLayer>(litHtml`<lr-highlight-layer .items=${[{ id: 'a', rects: [{ x: 1, y: 1, width: 5, height: 5 }] }]}></lr-highlight-layer>`);
  expect(layer.shadowRoot!.querySelectorAll('[part="rect"]').length).to.equal(1);
  layer.items = undefined as never;
  await layer.updateComplete;
  expect(layer.shadowRoot!.querySelectorAll('[part="rect"]').length).to.equal(0);
  layer.items = [{ id: 'b', rects: [{ x: 1, y: 1, width: 5, height: 5 }] }];
  await layer.updateComplete;
  expect(layer.shadowRoot!.querySelectorAll('[part="rect"]').length).to.equal(1);
});

it('reads a table source again when an application asks for an update', async () => {
  let label = 'First';
  let revision = 1;
  const source: LyraTabularSource = {
    get revision() { return revision; }, rowCount: 2, columnCount: 1,
    columnAt: () => ({ key: 'a', label: 'Column' }), cellAt: (row) => `${label} ${row}`,
  };
  const viewer = await fixture<LyraDatasetViewer>(litHtml`<lr-dataset-viewer style="block-size: 200px" .dataSource=${source}></lr-dataset-viewer>`);
  await waitUntil(() => shownText(viewer).includes('First 1'));
  label = 'Second';
  revision = 2;
  viewer.requestUpdate();
  await waitUntil(() => shownText(viewer).includes('Second 1'));
});

for (const [name, body] of [['a.csv', 'a,b\nalpha,1\nbeta,2']] as const) {
  it(`a dataset removed while it announces ${name} does not search it`, async () => {
    await withFetch(() => Promise.resolve(new Response(body)), async () => {
      const viewer = await create('lr-dataset-viewer') as unknown as LyraDatasetViewer;
      const counts: number[] = [];
      viewer.addEventListener('lr-search-change', (event) => { counts.push((event as CustomEvent<{ matchCount: number }>).detail.matchCount); });
      await viewer.search('alpha');
      const loaded = oneEvent(viewer, 'lr-load');
      const home = viewer.parentElement!;
      viewer.addEventListener('lr-load', () => { viewer.remove(); }, { once: true });
      viewer.src = `https://example.test/${name}`;
      await loaded;
      await aTimeout(0);
      expect(counts.every((count) => count === 0)).to.equal(true);
      home.append(viewer);
      await waitUntil(() => shownText(viewer).includes('alpha'), 'shown after its return');
    });
  });
}

it('answers false for a highlight beyond the ones a picture paints', async () => {
  const highlights = Array.from({ length: 150 }, (_, index): LyraHighlight => ({
    id: `h${index}`, anchor: { kind: 'region', rect: { x: index / 2, y: 1, width: 1, height: 1 } },
  }));
  await withFetch(() => Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"/>')), async () => {
    const viewer = await create('lr-svg-viewer') as Viewer & Pick<LyraDocumentPreview, 'highlights' | 'scrollToAnchor'>;
    viewer.highlights = highlights;
    const loaded = oneEvent(viewer, 'lr-load');
    viewer.src = 'https://example.test/a.svg';
    await loaded;
    expect(await viewer.scrollToAnchor(highlights[1]!.anchor)).to.equal(true);
    const last = viewer.scrollToAnchor(highlights[149]!.anchor);
    await aTimeout(20);
    viewer.remove();
    expect(await last).to.equal(false);
  });
});

it('keeps a page rail usable with a highlight that has no anchor', async () => {
  const viewer = Object.assign(new EventTarget(), { page: 1, pageCount: 2, renderPageThumbnail: () => Promise.resolve(true) });
  const rail = await fixture<LyraPageRail>(litHtml`<lr-page-rail style="block-size: 200px" .viewer=${viewer as never}
    .highlights=${[{ id: 'a', anchor: null }, { id: 'b', anchor: { kind: 'page', page: 2 } }] as never}></lr-page-rail>`);
  viewer.dispatchEvent(new CustomEvent('lr-load', { detail: { pageCount: 2 } }));
  await waitUntil(() => rail.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('button').length === 2);
});

it('copies nothing from an XML tree that has left the page', async () => {
  const viewer = await fixture<LyraXmlViewer>(litHtml`<lr-xml-viewer copyable .xml=${'<a><b>Word</b></a>'}></lr-xml-viewer>`);
  await waitUntil(() => shownText(viewer).includes('Word'));
  const copy = viewer.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]');
  const told: string[] = [], written: string[] = [];
  for (const type of ['lr-copy', 'lr-copy-error']) viewer.addEventListener(type, () => { told.push(type); });
  await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
    copy!.click();
    await waitUntil(() => told.length === 1);
    expect([told.splice(0), written.splice(0).length]).to.deep.equal([['lr-copy'], 1]);
    viewer.remove();
    copy!.click();
    await aTimeout(20);
  });
  expect([told, written]).to.deep.equal([[], []]);
});
