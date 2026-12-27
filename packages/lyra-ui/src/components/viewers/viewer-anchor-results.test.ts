import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../test/frames.js';
import { loadWithMarkup } from '../../../test/docx-viewer-fixtures.js';
import { fakeBookWithFeatures, stubFetch as stubBook } from '../../../test/ebook-viewer-fixtures.js';
import { stubFetch as stubMessage, untilRendered } from '../../../test/email-viewer-fixtures.js';
import { fakeDocumentWithText, installFakeLoader, stubFetch as stubPdf, waitFor } from '../../../test/pdf-viewer-fixtures.js';
import { fakeModule, stubFetch as stubDeck } from '../../../test/pptx-viewer-fixtures.js';
import '../lr-archive-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraEbookViewer } from '../lr-ebook-viewer.js';
import type { LyraEmailViewer } from '../lr-email-viewer.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import type { LyraPptxViewer } from '../lr-pptx-viewer.js';
import type { LyraXmlViewer } from '../lr-xml-viewer.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import type { LyraAnchorTarget } from '../../internal/anchor-target.js';
import { assembleZip, zipEntry } from './archive-viewer/fixtures/zip-builder.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';
import type { PptxTextSearchResult } from './pptx-viewer/pptx-loader.js';

interface Viewer extends LyraAnchorTarget, HTMLElement {
  readonly updateComplete: Promise<boolean>;
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
}
interface Subject {
  /** A loaded viewer, in which a search for "needle" finds something. */
  mount(): Promise<HTMLElement>;
  /** `missing` names nothing, so its jump stays pending; `there` names a place in the document. */
  missing: LyraAnchor;
  there: LyraAnchor;
  /** Moves by pages, for viewers that have them. */
  pages?: Record<string, (el: Viewer) => unknown>;
}

const texts = ['alpha', 'needle', 'needle again', 'there'];
const quote = (text: string): LyraAnchor => ({ kind: 'text-quote', quote: text });
const quotes = { missing: quote('missing'), there: quote('there') };
const cells = { missing: { kind: 'cell-range', range: 'A99' }, there: { kind: 'cell-range', range: 'A5' } } as const;
const rowsReady = async (el: HTMLElement): Promise<HTMLElement> => {
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[data-row-index]'), 'rows');
  return el;
};
const page = <T,>(move: (el: T) => unknown) => (el: Viewer): unknown => move(el as unknown as T);

const subjects: Record<string, Subject> = {
  'lr-pdf-viewer': {
    ...quotes,
    async mount() {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="300px" data-lr-motion="reduce"></lr-pdf-viewer>`);
      installFakeLoader(el, fakeDocumentWithText(texts) as never);
      const restore = stubPdf();
      try {
        el.src = 'https://example.test/report.pdf';
        await waitFor(el, '[part="toolbar"]');
        return el;
      } finally { restore(); }
    },
    pages: {
      'the page property': page<LyraPdfViewer>((el) => { el.page = 3; }),
      'goToPage()': page<LyraPdfViewer>((el) => el.goToPage(3)),
      'nextPage()': page<LyraPdfViewer>((el) => { el.nextPage(); }),
    },
  },
  'lr-pptx-viewer': {
    ...quotes,
    async mount() {
      const deck = fakeModule(texts.length);
      deck.viewer.searchText = (query) => texts.flatMap((text, slideIndex) => (text.includes(query)
        ? [{ slideIndex, nodeId: 'title', text, matchStart: 0, matchEnd: text.length } as PptxTextSearchResult] : []));
      const restore = stubDeck();
      try {
        const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
        el.loadRenderer = async () => deck.module;
        const ready = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/deck.pptx';
        await ready;
        return el;
      } finally { restore(); }
    },
    there: { kind: 'page', page: 4 },
    pages: {
      'the page property': page<LyraPptxViewer>((el) => { el.page = 3; }),
      'goToSlide()': page<LyraPptxViewer>((el) => el.goToSlide(2)),
    },
  },
  'lr-docx-viewer': {
    ...quotes,
    async mount() {
      const { el, restore } = await loadWithMarkup(texts.map((text) => `<p>${text}</p>`).join(''));
      restore();
      return el;
    },
  },
  'lr-csv-viewer': {
    ...cells,
    mount: async () => rowsReady(await fixture(html`<lr-csv-viewer max-height="150px" .rows=${[['name'], ...texts.map((text) => [text])]}></lr-csv-viewer>`)),
  },
  'lr-dataset-viewer': {
    ...cells,
    mount: async () => rowsReady(await fixture(html`<lr-dataset-viewer max-height="150px" .table=${{ fields: ['name'], rows: texts.map((name) => ({ name })) }}></lr-dataset-viewer>`)),
  },
  'lr-dataset-viewer with a data source': {
    ...cells,
    async mount() {
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="150px"></lr-dataset-viewer>`);
      el.dataSource = {
        revision: 1, rowCount: texts.length, columnCount: 1,
        columnAt: () => ({ key: 'name', label: 'name' }), cellAt: (row: number) => texts[row],
        search: async () => ({ hits: [{ row: 1, column: 0 }, { row: 2, column: 0 }], total: 2, exhaustive: true }),
      } as unknown as LyraDatasetViewer['dataSource'];
      return rowsReady(el);
    },
  },
  'lr-spreadsheet-viewer': {
    ...cells,
    mount: async () => rowsReady(await fixture(html`<lr-spreadsheet-viewer max-height="150px" .workbook=${{ sheets: [{ name: 'One', rows: [['name'], ...texts.map((text) => [text])] }] }}></lr-spreadsheet-viewer>`)),
  },
  'lr-archive-viewer': {
    missing: { kind: 'fragment', id: 'missing' },
    there: { kind: 'fragment', id: 'there' },
    async mount() {
      const bytes = assembleZip(await Promise.all(texts.map((name) => zipEntry(name, 'text'))));
      const original = window.fetch;
      window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof window.fetch;
      try {
        return await rowsReady(await fixture(html`<lr-archive-viewer max-height="150px" src="https://example.test/a.zip"></lr-archive-viewer>`));
      } finally { window.fetch = original; }
    },
  },
  // Stands for every viewer that searches its own rendered text.
  'lr-email-viewer': {
    ...quotes,
    async mount() {
      const restore = stubMessage(['Subject: Hello', 'Content-Type: text/html; charset=utf-8', '', texts.map((text) => `<p>${text}</p>`).join(''), ''].join('\r\n'));
      try {
        const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/a.eml"></lr-email-viewer>`);
        await untilRendered(el, '[part="body"] p');
        return el;
      } finally { restore(); }
    },
  },
  'lr-ebook-viewer': {
    ...quotes,
    async mount() {
      const fake = fakeBookWithFeatures(Object.fromEntries(texts.map((text, index) => [`ch${index}`, text])));
      __setEpubJsForTesting(fake.factory as never);
      const restore = stubBook();
      try {
        const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
        await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
        return el;
      } finally { restore(); }
    },
    pages: {
      'the location property': page<LyraEbookViewer>((el) => { el.location = 'ch2'; }),
      'the next button': page<LyraEbookViewer>((el) => { el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click(); }),
    },
  },
  'lr-xml-viewer with a tree source': {
    missing: { kind: 'node-path', path: [9] },
    there: { kind: 'node-path', path: [3] },
    async mount() {
      const items = texts.map((name, index) => ({
        key: `[${index}]`, value: { name, path: `[${index}]`, kind: 'scalar', value: name }, parentKey: null, level: 1,
        position: index + 1, setSize: texts.length, childCount: 0, expanded: false, selected: false,
      }));
      const indexOfKey = (key: string | number): number => items.findIndex((item) => item.key === key);
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer style="display: block; height: 240px" .treeSource=${{
        revision: 1,
        project: async (request: { action: { type: string; key?: string } }) => ({
          state: 's', total: items.length,
          rows: { count: items.length, keyAt: (index: number) => items[index]!.key, indexOfKey, itemAt: (index: number) => items[index]! },
          ...(request.action.type === 'reveal' && indexOfKey(request.action.key!) >= 0 ? { focusIndex: indexOfKey(request.action.key!) } : {}),
        }),
        search: async () => ({ hits: [{ key: '[1]' }, { key: '[2]' }], total: 2, exhaustive: true }),
      } as unknown as LyraXmlViewer['treeSource']}></lr-xml-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-row"]'), 'source rows');
      return el;
    },
  },
};

describe('every jump reports one result', () => {
  afterEach(() => { __setEpubJsForTesting(undefined); });

  for (const [name, { mount, missing, there, pages = {} }] of Object.entries(subjects)) {
    describe(name, () => {
      async function start(): Promise<{ el: Viewer; seen: boolean[] }> {
        const el = await mount() as unknown as Viewer;
        const seen: boolean[] = [];
        el.addEventListener('lr-anchor-result', (event) => { seen.push((event as CustomEvent<{ found: boolean }>).detail.found); });
        return { el, seen };
      }
      /** The first jump cannot find its target; `next` starts while it is still looking. */
      async function interrupt(next: (el: Viewer) => unknown): Promise<{ answer: boolean; seen: boolean[] }> {
        const { el, seen } = await start();
        const jump = el.scrollToAnchor(missing);
        await el.updateComplete;
        await aTimeout(20); // wait-reason: the first attempt of the jump ends and its next one waits
        expect(seen).to.deep.equal([]);
        await next(el);
        const answer = await jump;
        await twoFrames();
        await aTimeout(20); // wait-reason: a second result would arrive after the first
        return { answer, seen };
      }

      const moves: Record<string, (el: Viewer) => unknown> = { 'a search': (el) => el.search('needle'), ...pages };
      for (const [move, act] of Object.entries(moves)) {
        it(`${move} takes over a pending jump`, async () => {
          expect(await interrupt(act)).to.deep.equal({ answer: false, seen: [false] });
        });
      }
      it('a newer jump replaces a pending one', async () => {
        expect(await interrupt((el) => el.scrollToAnchor(there))).to.deep.equal({ answer: false, seen: [true] });
      });
      it('a newly assigned anchor replaces a pending jump', async () => {
        expect(await interrupt(async (el) => {
          const result = oneEvent(el, 'lr-anchor-result');
          el.anchor = there;
          await result;
        })).to.deep.equal({ answer: false, seen: [true] });
      });
      it('a search in the task of an assigned anchor', async () => {
        const { el, seen } = await start();
        el.anchor = there;
        await el.search('needle');
        await waitUntil(() => seen.length > 0, 'a result');
        await twoFrames();
        expect(seen).to.have.length(1);
      });
      it('a search step from a listener of the result', async () => {
        const { el, seen } = await start();
        await el.search('needle');
        el.addEventListener('lr-anchor-result', () => { void el.searchNext(); });
        expect(await el.scrollToAnchor('no-such-highlight')).to.equal(false);
        await twoFrames();
        expect(seen).to.deep.equal([false]);
      });
    });
  }
});
