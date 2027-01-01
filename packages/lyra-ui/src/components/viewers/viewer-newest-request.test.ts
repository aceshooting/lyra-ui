import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../test/frames.js';
import { fakeBookWithFeatures, stubFetch as stubBook } from '../../../test/ebook-viewer-fixtures.js';
import { stubFetch as stubMessage, untilRendered } from '../../../test/email-viewer-fixtures.js';
import { deferred, fakeModule, stubFetch as stubDeck } from '../../../test/pptx-viewer-fixtures.js';
import '../lr-archive-viewer.js';
import '../lr-calendar-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraArchiveViewer } from '../lr-archive-viewer.js';
import type { LyraCalendarViewer } from '../lr-calendar-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraEbookViewer } from '../lr-ebook-viewer.js';
import type { LyraEmailViewer } from '../lr-email-viewer.js';
import type { LyraPptxViewer } from '../lr-pptx-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import { assembleZip, zipEntry } from './archive-viewer/fixtures/zip-builder.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';
import type { PptxTextSearchResult } from './pptx-viewer/pptx-loader.js';

type Viewer = LyraArchiveViewer | LyraCsvViewer | LyraSpreadsheetViewer | LyraDatasetViewer | LyraEbookViewer | LyraEmailViewer | LyraPptxViewer;
interface Shown {
  el: Viewer;
  /** The place on screen. */
  place(): string;
  /** Puts what the anchor `late` names into the document. */
  arrive?(): Promise<void>;
}
interface Subject {
  mount(): Promise<Shown>;
  /** `jump`, `other`: anchors of two places; `late`: one that cannot be found yet. The search for "needle" finds `match`. */
  anchors: { jump: LyraAnchor; other: LyraAnchor; late?: LyraAnchor };
  places: { jump: string; other: string; match: string };
}
const quick = { anchorRetryIntervalMs: 20, anchorTimeoutMs: 400 };
const slides = ['alpha', 'needle', 'beta', 'gamma', 'delta', 'other', 'jump'];

const paragraphs = (...texts: string[]): string => texts.flatMap((text) => {
  const filler = Array.from({ length: 20 }, () => 'text');
  return [...filler, text, ...filler];
}).map((text) => `<p>${text}</p>`).join('');
const message = (body: string): string =>
  ['From: Ada <ada@example.test>', 'Subject: Hello', 'Content-Type: text/html; charset=utf-8', '', body, ''].join('\r\n');

const table = (count = 300, match = 'needle') => ({ fields: ['name'], rows: Array.from({ length: count }, (_, row) => ({ name: row === 100 ? match : `r${row}` })) });

const grid = (count = 300, match = 'needle'): string[][] => [['name'], ...table(count, match).rows.map(({ name }) => [name])];

/** The known row that is on screen, else all the rows that are. */
function shownRow(el: Viewer, selector: string): string {
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  const box = list.getBoundingClientRect();
  const frame = el.getBoundingClientRect();
  const names = [...list.shadowRoot!.querySelectorAll(selector)].filter((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return bottom > Math.max(box.top, frame.top) && top < Math.min(box.bottom, frame.bottom);
  }).map((row) => row.textContent.trim());
  return ['needle', 'r200', 'r280', 'r350'].find((name) => names.some((text) => text.split(/\W/).includes(name))) ?? names.join();
}

/** The known word that is on screen. */
function shownWord(body: HTMLElement): string {
  const box = body.getBoundingClientRect();
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const word of ['alpha', 'needle', 'other', 'jump', 'later']) {
      const at = node.data.indexOf(word);
      if (at < 0) continue;
      range.setStart(node, at); range.setEnd(node, at + word.length);
      const { top, bottom } = range.getBoundingClientRect();
      if (bottom > box.top && top < box.bottom) return word;
    }
  }
  return 'none';
}

function cells(create: () => Promise<{ el: LyraCsvViewer | LyraDatasetViewer | LyraSpreadsheetViewer; more: () => void }>): Subject {
  const at = (row: number): LyraAnchor => ({ kind: 'cell-range', range: `A${row + 2}` });
  return {
    async mount() {
      const { el, more } = await create();
      // Until the list measures its rows, estimated offsets leave gaps that change
      // which rows appear on screen even when the scroll position stays put.
      await waitUntil(() => {
        const rows = el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[data-row-index]');
        const first = rows?.[0]?.getBoundingClientRect();
        const second = rows?.[1]?.getBoundingClientRect();
        return first && second && first.height > 0 && Math.abs(first.bottom - second.top) < 1;
      }, 'measured table rows');
      return { el, place: () => shownRow(el, '[data-row-index]'), arrive: async () => { more(); await el.updateComplete; } };
    },
    anchors: { jump: at(280), other: at(200), late: at(350) },
    places: { jump: 'r280', other: 'r200', match: 'needle' },
  };
}

const subjects: Record<string, Subject> = {
  'lr-email-viewer': {
    async mount() {
      const restore = stubMessage(message(paragraphs('alpha', 'needle', 'other', 'jump')));
      try {
        const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer max-height="150px" data-lr-motion="reduce" src="https://example.test/a.eml"></lr-email-viewer>`);
        await untilRendered(el, '[part="body"] p');
        const body = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
        return {
          el,
          place: () => shownWord(body()),
        };
      } finally { restore(); }
    },
    anchors: { jump: { kind: 'text-quote', quote: 'jump' }, other: { kind: 'text-quote', quote: 'other' } },
    places: { jump: 'jump', other: 'other', match: 'needle' },
  },
  'lr-csv-viewer': cells(async () => {
    const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer max-height="150px" data-lr-motion="reduce" .rows=${grid()}></lr-csv-viewer>`);
    return { el, more: () => { el.rows = grid(400); } };
  }),
  'lr-dataset-viewer': cells(async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="150px" data-lr-motion="reduce" .table=${table()}></lr-dataset-viewer>`);
    return { el, more: () => { el.table = table(400); } };
  }),
  'lr-spreadsheet-viewer': cells(async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-height="150px" data-lr-motion="reduce" .workbook=${{ sheets: [{ name: 'One', rows: grid() }] }}></lr-spreadsheet-viewer>`);
    return { el, more: () => { el.workbook = { sheets: [{ name: 'One', rows: grid(400) }] }; } };
  }),
  'lr-archive-viewer': {
    async mount() {
      const bytes = assembleZip(await Promise.all(Array.from({ length: 300 }, (_, row) => zipEntry(row === 100 ? 'needle' : `r${row}`, 'text'))));
      const original = window.fetch;
      window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof window.fetch;
      try {
        const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer max-height="150px" data-lr-motion="reduce" src="https://example.test/a.zip"></lr-archive-viewer>`);
        await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[data-row-index]'), 'entries', { timeout: 5000 });
        return { el, place: () => shownRow(el, '[part~="entry-name"]') };
      } finally { window.fetch = original; }
    },
    anchors: { jump: { kind: 'fragment', id: 'r280' }, other: { kind: 'fragment', id: 'r200' } },
    places: { jump: 'r280', other: 'r200', match: 'needle' },
  },
  'lr-ebook-viewer': {
    async mount() {
      const fake = fakeBookWithFeatures(Object.fromEntries(slides.map((text, index) => [`ch${index}`, text])));
      fake.rendition.next = () => { fake.displayedCfis.push('next'); return Promise.resolve(); };
      __setEpubJsForTesting(fake.factory as never);
      const restore = stubBook();
      try {
        const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
        await waitUntil(() => (el as unknown as { rendition?: unknown }).rendition !== undefined);
        return {
          el,
          place: () => fake.displayedCfis.at(-1) ?? 'none',
          arrive: async () => {
            const { spineItems } = fake.book.spine;
            spineItems.push({ ...spineItems[0]!, href: 'late', find: (query: string) => (query === 'late' ? [{ cfi: 'late', excerpt: 'late' }] : []) });
          },
        };
      } finally { restore(); }
    },
    anchors: { jump: { kind: 'text-quote', quote: 'jump' }, other: { kind: 'text-quote', quote: 'other' }, late: { kind: 'text-quote', quote: 'late' } },
    places: { jump: 'epubcfi(/6/2!/4/ch6)', other: 'epubcfi(/6/2!/4/ch5)', match: 'epubcfi(/6/2!/4/ch1)' },
  },
  'lr-pptx-viewer': {
    async mount() {
      const deck = fakeModule(7);
      deck.viewer.searchText = (query) => slides.flatMap((text, slideIndex) => (text === query
        ? [{ slideIndex, nodeId: 'title', text, matchStart: 0, matchEnd: text.length } as PptxTextSearchResult] : []));
      deck.viewer.goToSlide = async (index: number) => {
        await aTimeout(0);
        deck.viewer.currentSlideIndex = index;
        deck.viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
      };
      const restore = stubDeck();
      try {
        const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
        el.loadRenderer = async () => deck.module;
        const ready = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/deck.pptx';
        await ready;
        return { el, place: () => slides[deck.viewer.currentSlideIndex]! };
      } finally { restore(); }
    },
    anchors: { jump: { kind: 'page', page: 7 }, other: { kind: 'page', page: 6 } },
    places: { jump: 'jump', other: 'other', match: 'needle' },
  },
};

describe('the newest request decides the place in a viewer', () => {
  afterEach(() => { __setEpubJsForTesting(undefined); });
  for (const [tag, { mount, anchors: { jump, other, late }, places }] of Object.entries(subjects)) {
    describe(tag, () => {
      async function run(act: (shown: Shown) => unknown, expected: string): Promise<void> {
        const shown = await mount();
        Object.assign(shown.el, quick);
        await aTimeout(50);
        const start = shown.place();
        await act(shown);
        await aTimeout(120); // wait-reason: a jump that was not found is tried again in the meantime
        await twoFrames();
        expect(shown.place()).to.equal(expected === 'start' ? start : expected);
      }
      it('a search after a jump', () => run(({ el }) => { void el.scrollToAnchor(jump); void el.search('needle'); }, places.match));
      it('a jump after a search', () => run(({ el }) => { void el.search('needle'); void el.scrollToAnchor(jump); }, places.jump));
      it('a jump after a jump', () => run(({ el }) => { void el.scrollToAnchor(jump); void el.scrollToAnchor(other); }, places.other));
      it('a search after an assigned anchor', () => run(({ el }) => { el.anchor = jump; void el.search('needle'); }, places.match));
      it('an assigned anchor after a search', () => run(({ el }) => { void el.search('needle'); el.anchor = jump; }, places.jump));
      it('a jump after an assigned anchor', () => run(({ el }) => { el.anchor = jump; void el.scrollToAnchor(other); }, places.other));
      it('a jump after a cleared anchor', () => run(async ({ el }) => {
        el.anchor = jump;
        await oneEvent(el, 'lr-anchor-result');
        el.anchor = null;
        void el.scrollToAnchor(other);
      }, places.other));
      it('a search without a match keeps the jump before it', () => run(({ el }) => { void el.scrollToAnchor(jump); void el.search('nothing'); }, places.jump));
      it('a search without a match ends the search before it', () => run(({ el }) => { void el.search('needle'); void el.search('nothing'); }, 'start'));
      it('a cleared search', () => run(({ el }) => { void el.search('needle'); el.clearSearch(); }, 'start'));
      it('a jump from a listener of a search', () => run(({ el }) => {
        el.addEventListener('lr-search-change', () => { void el.scrollToAnchor(jump); }, { once: true });
        void el.search('needle');
      }, places.jump));
      it('an anchor that is cleared while its jump runs', () => run(async ({ el }) => {
        el.anchor = jump;
        await el.updateComplete;
        el.anchor = null;
      }, 'start'));
      if (late) {
        it('a search after a jump that waits for its target', () => run(async ({ el, arrive }) => {
          void el.scrollToAnchor(late);
          await aTimeout(5);
          const found = el.search('needle');
          await found;
          await arrive!();
        }, places.match));
      }
    });
  }

  it('a search or jump in lr-email-viewer that starts while an older search unfolds a quote', async () => {
    const restore = stubMessage(message(`${paragraphs('alpha', 'jump')}<div class="gmail_quote">${paragraphs('needle')}</div>`));
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes max-height="150px" data-lr-motion="reduce" src="https://example.test/a.eml"></lr-email-viewer>`);
      await untilRendered(el, '[part="body"] p');
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await el.scrollToAnchor({ kind: 'text-quote', quote: 'jump' });
      const top = body.scrollTop;
      body.scrollTop = 0;
      const older = el.search('needle');
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'jump' })).to.equal(true);
      expect(await older).to.equal(1);
      await twoFrames();
      expect(body.scrollTop).to.equal(top);
    } finally { restore(); }
  });

  for (const [name, act, expected] of [
    ['the next chapter button', (el: LyraEbookViewer) => { el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click(); }, 'next'],
    ['an assigned location', (el: LyraEbookViewer) => { el.location = 'chosen'; }, 'chosen'],
  ] as const) {
    for (const older of ['a search', 'a jump'] as const) {
      it(`${name} after ${older} in lr-ebook-viewer`, async () => {
        const { el, place } = await subjects['lr-ebook-viewer']!.mount() as Shown & { el: LyraEbookViewer };
        if (older === 'a search') void el.search('jump'); else void el.scrollToAnchor({ kind: 'text-quote', quote: 'jump' });
        act(el);
        await aTimeout(50);
        expect(place()).to.equal(expected);
      });
    }
  }

  for (const newer of ['an unknown target', 'a cleared anchor'] as const) {
    it(`a quote jump in lr-pptx-viewer that ${newer} ended does not scroll inside the slide`, async () => {
      const { el } = await subjects['lr-pptx-viewer']!.mount() as Shown & { el: LyraPptxViewer };
      const seam = el as unknown as { ensureTextRuntime(requested?: boolean): Promise<unknown>; textRuntime?: unknown };
      let applied = 0;
      const gate = deferred<void>();
      const own = seam.ensureTextRuntime.bind(el);
      seam.ensureTextRuntime = async (requested) => {
        const runtime = await own(requested) as { applyMountedAnchor(...args: unknown[]): boolean };
        runtime.applyMountedAnchor = () => { applied++; return true; };
        return runtime;
      };
      el.addEventListener('lr-slide-change', () => { gate.resolve(); }, { once: true });
      el.anchor = { kind: 'text-quote', quote: 'jump' };
      await gate.promise;
      if (newer === 'a cleared anchor') { el.anchor = null; await el.updateComplete; } else void el.scrollToAnchor('unknown');
      await aTimeout(50);
      expect(applied).to.equal(0);
    });
  }

  it('a search after an assigned location, and an anchor assigned with one, in lr-ebook-viewer', async () => {
    const { el, place } = await subjects['lr-ebook-viewer']!.mount() as Shown & { el: LyraEbookViewer };
    el.location = 'chosen';
    void el.search('needle');
    await aTimeout(50);
    expect(place()).to.equal(subjects['lr-ebook-viewer']!.places.match);
    el.location = 'chosen again';
    el.anchor = { kind: 'text-quote', quote: 'jump' };
    await aTimeout(50);
    expect(place()).to.equal(subjects['lr-ebook-viewer']!.places.jump);
  });

  it('an anchor assigned with a page in lr-pptx-viewer', async () => {
    const { el, place } = await subjects['lr-pptx-viewer']!.mount() as Shown & { el: LyraPptxViewer };
    void el.scrollToAnchor({ kind: 'page', page: 6 });
    el.page = 3;
    el.anchor = { kind: 'page', page: 7 };
    await aTimeout(50);
    expect(place()).to.equal('jump');
  });

  it('the same id again after clearing, right behind a jump', async () => {
    const { el, place } = await subjects['lr-dataset-viewer']!.mount();
    el.highlights = [{ id: 'one', anchor: { kind: 'cell-range', range: 'A282' } }];
    el.anchor = 'one';
    await oneEvent(el, 'lr-anchor-result');
    void el.scrollToAnchor({ kind: 'cell-range', range: 'A202' });
    el.anchor = null;
    el.anchor = 'one';
    await aTimeout(50);
    await twoFrames();
    expect(place()).to.equal('r280');
  });

  for (const assigned of [true, false]) {
    it(`a query that waits for its document, ${assigned ? 'before' : 'without'} an anchor assigned after it`, async () => {
      const original = window.fetch;
      window.fetch = (() => Promise.resolve(new Response(grid(400).join('\n')))) as typeof window.fetch;
      try {
        const { el, place } = await subjects['lr-csv-viewer']!.mount() as Shown & { el: LyraCsvViewer };
        await el.scrollToAnchor({ kind: 'cell-range', range: 'A202' });
        const loaded = oneEvent(el, 'lr-load');
        el.rows = undefined;
        el.src = 'https://example.test/next.csv';
        await el.updateComplete;
        void el.search('needle'); // runs again once the document is there
        if (assigned) el.anchor = { kind: 'cell-range', range: 'A352' };
        await loaded;
        await aTimeout(400); // wait-reason: a jump that was not found is tried again after 250 ms
        await twoFrames();
        expect(place()).to.equal(assigned ? 'r350' : 'needle');
      } finally { window.fetch = original; }
    });
  }

  const contents: Record<string, (el: Viewer, match: string) => void> = {
    'lr-csv-viewer': (el, match) => { (el as LyraCsvViewer).rows = grid(400, match); },
    'lr-dataset-viewer': (el, match) => { (el as LyraDatasetViewer).table = table(400, match); },
    'lr-spreadsheet-viewer': (el, match) => { (el as LyraSpreadsheetViewer).workbook = { sheets: [{ name: 'One', rows: grid(400, match) }] }; },
  };
  const anchored = (el: Viewer): void => { el.anchor = { kind: 'cell-range', range: 'A352' }; };
  for (const [tag, load] of Object.entries(contents)) {
    for (const match of ['needle', 'other']) {
      const orders: Record<string, (el: Viewer) => unknown> = {
        'content, anchor, search': (el) => { load(el, match); anchored(el); void el.search('needle'); },
        'anchor, search, content': (el) => { anchored(el); void el.search('needle'); load(el, match); },
        'content, jump, search': (el) => { load(el, match); void el.scrollToAnchor({ kind: 'cell-range', range: 'A352' }); void el.search('needle'); },
        'content, anchor, search step': async (el) => { await el.search('needle'); load(el, match); anchored(el); void el.searchNext(); },
        'content, search, anchor': (el) => { load(el, match); void el.search('needle'); anchored(el); },
      };
      for (const [order, act] of Object.entries(orders)) {
        const searchLast = match === 'needle' && order !== 'content, search, anchor';
        it(`${order} in one task in ${tag}, ${match === 'needle' ? 'with' : 'without'} a match in the new content`, async () => {
          const { el, place } = await subjects[tag]!.mount();
          Object.assign(el, quick);
          const results: boolean[] = [];
          el.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
          await act(el);
          await aTimeout(200); // wait-reason: a jump that was not found is tried again in the meantime
          await twoFrames();
          expect({ place: place(), results }).to.deep.equal(searchLast ? { place: 'needle', results: [false] } : { place: 'r350', results: [true] });
        });
      }
    }
  }

  for (const last of ['search', 'anchor']) {
    it(`new events, an anchor and a search in one task in lr-calendar-viewer, with the ${last} last`, async () => {
      const events = (...words: string[]) => words.flatMap((word) => [...Array.from({ length: 20 }, () => 'text'), word])
        .map((title, minute) => ({ title, start: new Date(Date.UTC(2026, 6, 14, 8, minute)).toISOString() }));
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer max-height="150px" data-lr-motion="reduce" .events=${events('alpha')}></lr-calendar-viewer>`);
      Object.assign(el, quick);
      let results = 0;
      el.addEventListener('lr-anchor-result', () => { results++; });
      const quote: LyraAnchor = { kind: 'text-quote', quote: 'jump' };
      const former = el.scrollToAnchor(quote);
      await aTimeout(5);
      el.events = events('alpha', 'needle', 'other', 'jump', 'later');
      if (last === 'search') el.anchor = quote;
      const found = el.search('needle');
      if (last === 'anchor') el.anchor = quote;
      expect(await former, 'the former jump').to.equal(false);
      expect(await found).to.equal(1);
      await aTimeout(200); // wait-reason: a jump that was not found is tried again in the meantime
      await twoFrames();
      expect(shownWord(el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!)).to.equal(last === 'search' ? 'needle' : 'jump');
      expect(results, 'only the anchor reports').to.equal(1);
    });
  }

  for (const match of ['needle', 'other']) {
    it(`a new source, an anchor and a search in one task in lr-csv-viewer, ${match === 'needle' ? 'with' : 'without'} a match`, async () => {
      const original = window.fetch;
      const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer max-height="150px" data-lr-motion="reduce"></lr-csv-viewer>`);
      Object.assign(el, quick);
      let rows = grid();
      window.fetch = (() => Promise.resolve(new Response(rows.join('\n')))) as typeof window.fetch;
      try {
        for (const name of ['a', 'b']) {
          const loaded = oneEvent(el, 'lr-load');
          el.src = `https://example.test/${name}.csv`;
          if (name === 'b') { anchored(el); void el.search('needle'); }
          await loaded;
          rows = grid(400, match);
        }
        await aTimeout(200); // wait-reason: a jump that was not found is tried again in the meantime
        await twoFrames();
        expect(shownRow(el, '[data-row-index]')).to.equal(match === 'needle' ? 'needle' : 'r350');
      } finally { window.fetch = original; }
    });
  }

  it('an anchor that replaces another one after a search, and a later content without a search', async () => {
    const { el, place } = await subjects['lr-csv-viewer']!.mount();
    Object.assign(el, quick);
    anchored(el);
    void el.search('needle');
    el.anchor = { kind: 'cell-range', range: 'A202' };
    await aTimeout(100); // wait-reason: a jump that was not found is tried again in the meantime
    await twoFrames();
    expect(place()).to.equal('r200');
    const changed = oneEvent(el, 'lr-search-change');
    contents['lr-csv-viewer']!(el, 'needle');
    expect((await changed).detail.query).to.equal('');
  });

  it('a jump right after a search in a new lr-dataset-viewer with a slow source', async () => {
    const gate = deferred<void>();
    const home = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-dataset-viewer') as LyraDatasetViewer;
    el.maxHeight = '150px';
    el.dataSource = {
      revision: 1, rowCount: 300, columnCount: 1,
      columnAt: () => ({ key: 'name', label: 'name' }), cellAt: (row: number) => `r${row}`,
      search: async () => { await gate.promise; return { hits: [{ row: 100, column: 0 }], total: 1, exhaustive: true }; },
    } as unknown as LyraDatasetViewer['dataSource'];
    home.append(el);
    const count = el.search('needle');
    expect(await el.scrollToAnchor({ kind: 'cell-range', range: 'A202' })).to.equal(true);
    gate.resolve();
    await count;
    await twoFrames();
    const active = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector('[aria-current="true"]');
    expect(active?.getAttribute('data-row-index')).to.equal('200');
  });

  for (const newer of ['a jump', 'an assigned anchor', 'a cleared anchor'] as const) {
    it(`${newer} while a slow source answers a search`, async () => {
      const gate = deferred<void>();
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="150px" data-lr-motion="reduce"></lr-dataset-viewer>`);
      el.dataSource = {
        revision: 1, rowCount: 300, columnCount: 1,
        columnAt: () => ({ key: 'name', label: 'name' }), cellAt: (row: number) => `r${row}`,
        search: async () => { await gate.promise; return { hits: [{ row: 100, column: 0 }], total: 1, exhaustive: true }; },
      } as unknown as LyraDatasetViewer['dataSource'];
      await el.updateComplete;
      if (newer === 'a cleared anchor') { el.anchor = { kind: 'cell-range', range: 'A202' }; await el.updateComplete; }
      const count = el.search('needle');
      if (newer === 'a jump') await el.scrollToAnchor({ kind: 'cell-range', range: 'A202' });
      else {
        el.anchor = newer === 'a cleared anchor' ? null : { kind: 'cell-range', range: 'A202' };
        await aTimeout(50);
      }
      gate.resolve();
      expect(await count).to.equal(1);
      await twoFrames();
      const active = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector('[aria-current="true"]');
      expect(active?.getAttribute('data-row-index')).to.equal(newer === 'a cleared anchor' ? '100' : '200');
    });
  }
});
