import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer, LyraAvCue } from '../../lr-av-player.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { MP3_SRC, hoverAndAwaitPaint, CUES, mediaEl, cueRows } from '../../../../test/av-player-fixtures.js';

expectLocaleFallback('ar-EG', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

expectLocaleFallback('tr', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

type TranscriptList = HTMLElement & {
  activeItemId: string | number | '';
  keyFunction?: (item: unknown, index: number) => string | number;
  renderItem: (item: unknown, index: number) => unknown;
  renderedRows: HTMLElement[];
  scrollToIndex(
    index: number,
    options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior },
  ): void;
  updateComplete: Promise<boolean>;
};

function transcriptList(el: LyraAvPlayer): TranscriptList {
  return el.shadowRoot!.querySelector('lr-virtual-list') as TranscriptList;
}

function renderedTranscriptRow(list: TranscriptList, index: number): HTMLElement | undefined {
  return list.renderedRows.find((row) => row.dataset['rowIndex'] === String(index));
}

describe('cues and transcript', () => {
  it('renders one transcript row per cue with speaker and text', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows.length).to.equal(3);
    expect(rows[0]!.querySelector('[part="cue-speaker"]')!.textContent).to.equal('Host');
    expect(rows[2]!.querySelector('[part="cue-text"]')!.textContent).to.equal('Thanks for having me');
  });

  it('emits lr-cue-change and marks the active cue as currentTime crosses cue boundaries', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    const eventPromise = oneEvent(el, 'lr-cue-change');
    media.dispatchEvent(new Event('timeupdate'));
    const detail = (await eventPromise).detail;
    expect(detail).to.deep.equal({ cueId: 'c2', index: 1 });
    expect(Object.isFrozen(detail)).to.equal(true);
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows[1]!.getAttribute('aria-current')).to.equal('true');
  });

  it("clicking a transcript row seeks to that cue's start", async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const rows = cueRows(el);
    rows[2]!.click();
    expect(media.currentTime).to.equal(25);
  });

  it('formats a cue timestamp with an hours component once start reaches 1 hour', async () => {
    const longCues: LyraAvCue[] = [{ cueId: 'long', start: 3661, text: 'An hour in' }];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${longCues}></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows[0]!.querySelector('[part="cue-time"]')!.textContent).to.equal('1:01:01');
  });

  it('formats cue times and playback-rate labels with the effective locale', async () => {
    const el = (await fixture(html`
      <lr-av-player
        lang="ar-EG"
        src=${MP3_SRC}
        .cues=${[{ cueId: 'c1', start: 61, text: 'Localized time' }]}
        .rates=${[1, 1.5]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const time = cueRows(el)[0]!.querySelector('[part="cue-time"]')!.textContent!;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="rate-select"] option')].map(
      (option) => option.textContent,
    );
    expect(time).to.equal('١:٠١');
    expect(labels).to.include('١٫٥×');
  });

  it('retains the first valid cue for each unique nonempty cue id', async () => {
    const cues: LyraAvCue[] = [
      { cueId: ' duplicate ', start: 0, end: 10, text: 'First' },
      { cueId: 'duplicate', start: 2, end: 10, text: 'Second' },
    ];
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;
    const list = transcriptList(el);
    await list.updateComplete;
    const rows = cueRows(el);
    expect(el.cues).to.have.length(1);
    expect(el.cues[0]!.cueId).to.equal('duplicate');
    expect(el.cues[0]!.text).to.equal('First');
    expect(rows).to.have.length(1);
    expect(Object.isFrozen(el.cues)).to.be.true;
    expect(el.cues).not.to.equal(cues);
  });

  it('ends an omitted cue at the next chronological start without mutating caller order', async () => {
    const cues: LyraAvCue[] = [
      { cueId: 'later', start: 10, end: 20, text: 'Later finite cue' },
      { cueId: 'open', start: 0, text: 'Open until later' },
    ];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 5, writable: true, configurable: true });
    const initial = oneEvent(el, 'lr-cue-change');
    media.dispatchEvent(new Event('loadedmetadata'));
    expect((await initial).detail).to.deep.equal({ cueId: 'open', index: 1 });

    const atLater = oneEvent(el, 'lr-cue-change');
    media.currentTime = 12;
    media.dispatchEvent(new Event('timeupdate'));
    expect((await atLater).detail).to.deep.equal({ cueId: 'later', index: 0 });

    const afterLater = oneEvent(el, 'lr-cue-change');
    media.currentTime = 25;
    media.dispatchEvent(new Event('timeupdate'));
    expect((await afterLater).detail).to.deep.equal({ cueId: null, index: -1 });
    expect(cues.map((cue) => cue.cueId)).to.deep.equal(['later', 'open']);
  });

  it('reconciles cue identity immediately on a paused seek and cue replacement', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 0, writable: true, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const seekChange = oneEvent(el, 'lr-cue-change');
    el.seek(12);
    expect((await seekChange).detail).to.deep.equal({ cueId: 'c2', index: 1 });

    const replacementChange = oneEvent(el, 'lr-cue-change');
    el.cues = [{ cueId: 'replacement', start: 0, end: 20, text: 'Replacement' }];
    await el.updateComplete;
    expect((await replacementChange).detail).to.deep.equal({ cueId: 'replacement', index: 0 });
    expect(cueRows(el)[0]?.getAttribute('aria-current')).to.equal('true');
  });
});

describe('transcript virtualization', () => {
  it('keeps cue keys and retained row identity stable across unrelated updates and insertion', async () => {
    const first: LyraAvCue = { cueId: 'first', start: 0, text: 'First' };
    const retained: LyraAvCue = { cueId: 'retained', start: 5, text: 'Retained' };
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${[first, retained]}></lr-av-player>
    `)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const originalKeyFunction = list.keyFunction;
    if (!originalKeyFunction) throw new Error('transcript should provide a key function');
    const originalRenderItem = list.renderItem;
    const retainedKey = originalKeyFunction(retained, 1);
    const originalRow = renderedTranscriptRow(list, 1);
    expect(originalRow !== undefined).to.be.true;

    el.playbackRate = 1.5;
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === originalKeyFunction).to.be.true;
    expect(list.renderItem === originalRenderItem).to.be.true;

    el.cues = [{ cueId: 'inserted', start: 0, text: 'Inserted' }, first, retained];
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === originalKeyFunction).to.be.true;
    expect(list.keyFunction?.(retained, 2)).to.equal(retainedKey);
    const retainedRow = renderedTranscriptRow(list, 2);
    expect(retainedRow === originalRow).to.be.true;
  });

  it('uses the unique cue id as stable row identity and ignores a duplicate replacement', async () => {
    const first: LyraAvCue = { cueId: 'duplicate', start: 0, text: 'First duplicate' };
    const duplicate: LyraAvCue = { cueId: 'duplicate', start: 5, text: 'Ignored duplicate' };
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${[first]}></lr-av-player>
    `)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const keyFunction = list.keyFunction;
    if (!keyFunction) throw new Error('transcript should provide a key function');
    const firstKey = keyFunction(first, 0);
    const firstRow = renderedTranscriptRow(list, 0);
    expect(firstRow !== undefined).to.be.true;

    el.cues = [first, duplicate];
    await el.updateComplete;
    await list.updateComplete;
    expect(keyFunction(first, 0)).to.equal(firstKey);
    expect(el.cues).to.have.length(1);
    expect(renderedTranscriptRow(list, 0) === firstRow).to.be.true;

    const replacement: LyraAvCue = { cueId: 'duplicate', start: 8, text: 'Replacement' };
    el.cues = [replacement];
    await el.updateComplete;
    await list.updateComplete;
    expect(keyFunction(replacement, 0)).to.equal(firstKey);
    expect(renderedTranscriptRow(list, 0) === firstRow).to.be.true;
  });

  it('refreshes rendered transcript cues for search state and locale changes without replacing its key function', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const keyFunction = list.keyFunction;
    const initialRenderItem = list.renderItem;

    await el.search('host');
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === initialRenderItem).to.be.false;
    expect(cueRows(el)[0]?.hasAttribute('data-active-match')).to.be.true;

    const searchedRenderItem = list.renderItem;
    expect(await el.searchNext()).to.be.true;
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === searchedRenderItem).to.be.false;
    expect(cueRows(el)[1]?.hasAttribute('data-active-match')).to.be.true;

    const beforeLocaleRenderItem = list.renderItem;
    el.lang = 'ar-EG';
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === beforeLocaleRenderItem).to.be.false;
    expect(cueRows(el)[0]?.querySelector('[part="cue-time"]')?.textContent).to.equal('٠:٠٠');
  });
});

describe('search', () => {
  it('search() matches cue text/speaker case-insensitively and returns the match count', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const listener = oneEvent(el, 'lr-search-change');
    const count = await el.search('HOST');
    expect(count).to.equal(2);
    // search() reduces over the already-loaded cues array with no ceiling -- the count is always
    // exact.
    const event = (await listener) as CustomEvent<{ matchCount: number; matchCountExact: boolean }>;
    expect(event.detail.matchCount).to.equal(2);
    expect(event.detail.matchCountExact).to.equal(true);
  });

  it('reveals each active search result in the transcript without seeking playback', async () => {
    const cues = Array.from({ length: 80 }, (_unused, index): LyraAvCue => ({
      cueId: `cue-${index}`,
      start: index,
      text: index === 21 || index === 67 ? `Needle ${index}` : `Cue ${index}`,
    }));
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>`)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    const calls: Array<{ index: number; align?: string; behavior?: ScrollBehavior }> = [];
    const originalScrollToIndex = list.scrollToIndex;
    list.scrollToIndex = (index, options) => {
      calls.push({ index, align: options?.align, behavior: options?.behavior });
    };
    try {
      expect(await el.search('needle')).to.equal(2);
      expect(calls.map((call) => call.index)).to.deep.equal([21]);
      expect(calls[0]?.align).to.equal('auto');
      expect(calls[0]?.behavior).to.equal('auto');
      expect(media.currentTime).to.equal(12);

      expect(await el.searchNext()).to.be.true;
      expect(calls.map((call) => call.index)).to.deep.equal([21, 67]);
      expect(await el.searchPrevious()).to.be.true;
      expect(calls.map((call) => call.index)).to.deep.equal([21, 67, 21]);

      expect(await el.search('not-present')).to.equal(0);
      expect(calls.length).to.equal(3);
      expect(media.currentTime).to.equal(12);
    } finally {
      list.scrollToIndex = originalScrollToIndex;
    }
  });

  it('uses locale-aware case folding for Turkish cue searches', async () => {
    const cues: LyraAvCue[] = [{ cueId: 'tr', start: 0, text: 'İSTANBUL' }];
    const el = (await fixture(html`
      <lr-av-player lang="tr" src=${MP3_SRC} .cues=${cues}></lr-av-player>
    `)) as LyraAvPlayer;
    expect(await el.search('istanbul')).to.equal(1);
  });

  it('reconciles search matches when cues are replaced instead of transferring the active index', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.search('host');
    el.searchNext();
    el.cues = [
      { cueId: 'new-1', start: 0, text: 'No match' },
      { cueId: 'new-2', start: 5, text: 'Host replacement' },
    ];
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows.filter((row) => row.hasAttribute('data-match')).length).to.equal(1);
    expect(rows[1]!.hasAttribute('data-active-match')).to.be.true;
  });

  it('retains the active search result by cue id when matching cues are reordered', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.search('host');
    await el.searchNext();

    el.cues = [CUES[1]!, CUES[0]!, CUES[2]!];
    await el.updateComplete;

    const active = cueRows(el).filter((row) => row.hasAttribute('data-active-match'));
    expect(active).to.have.lengthOf(1);
    expect(active[0]!.querySelector('[part="cue-text"]')!.textContent).to.equal(
      'Today we discuss agents',
    );
  });

  it('search() with an empty/whitespace-only query clears matches instead of matching everything', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const count = await el.search('   ');
    expect(count).to.equal(0);
  });

  it('searchNext/searchPrevious wrap and emit lr-search-change with the active index', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await eventPromise).detail).to.deep.equal({
      query: 'host',
      matchCount: 2,
      matchCountExact: true,
      activeIndex: 1,
    });
    const wrapPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await wrapPromise).detail.activeIndex).to.equal(0);
  });

  it('searchPrevious() wraps to the last match and emits lr-search-change with the active index', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host'); // 2 matches, activeIndex starts at 0
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    expect((await eventPromise).detail).to.deep.equal({
      query: 'host',
      matchCount: 2,
      matchCountExact: true,
      activeIndex: 1,
    });
    const wrapPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    expect((await wrapPromise).detail.activeIndex).to.equal(0);
  });

  it('clearSearch() resets state and emits a zero-match lr-search-change', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    expect((await eventPromise).detail).to.deep.equal({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
  });
});

describe('search highlighting', () => {
  it('reaches the DOM: data-match on every match, data-active-match only on the active one, cleared by clearSearch()', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    await el.updateComplete;
    let rows = cueRows(el);
    expect(rows[0]!.hasAttribute('data-match')).to.be.true;
    expect(rows[0]!.hasAttribute('data-active-match')).to.be.true;
    expect(rows[1]!.hasAttribute('data-match')).to.be.true;
    expect(rows[1]!.hasAttribute('data-active-match')).to.be.false;
    expect(rows[2]!.hasAttribute('data-match')).to.be.false;

    el.searchNext();
    await el.updateComplete;
    rows = cueRows(el);
    expect(rows[0]!.hasAttribute('data-active-match'), 'active match moved off row 0').to.be.false;
    expect(rows[1]!.hasAttribute('data-active-match'), 'active match moved onto row 1').to.be.true;

    el.clearSearch();
    await el.updateComplete;
    rows = cueRows(el);
    expect(rows.some((row) => row.hasAttribute('data-match'))).to.be.false;
    expect(rows.some((row) => row.hasAttribute('data-active-match'))).to.be.false;
  });
});

describe('timeline marker RTL positioning', () => {
  it('keeps a time-range marker pinned to the physical start (left) edge under a RTL ancestor', async () => {
    const el = (await fixture(
      html`<lr-av-player
        dir="rtl"
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 20 } }]}
      ></lr-av-player>`,
    )) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
    const timelineRect = timeline.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    // start=10/duration=100 -> 10% in from the physical left edge, not the right, regardless of the
    // RTL ancestor -- the timeline's own `direction: ltr` pins its logical-inset children physically.
    const distFromLeft = markerRect.left - timelineRect.left;
    const distFromRight = timelineRect.right - markerRect.right;
    expect(distFromLeft).to.be.lessThan(distFromRight);
  });
});

describe('timeline marker activation', () => {
  it('keeps the loaded timeline rendered when a highlight omits its anchor', async () => {
    const el = await fixture<LyraAvPlayer>(
      html`<lr-av-player src=${MP3_SRC}></lr-av-player>`,
    );
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));

    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraAvPlayer['highlights'];
    await el.updateComplete;

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="timeline"]').length).to.equal(1);
  });

  it('clicking a marker seeks to its start, sets activeHighlightId, and emits lr-highlight-activate', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 30 } }]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    // No `end` on this highlight -- exercises the `h.anchor.end ?? h.anchor.start` fallback used to
    // position the marker's inline-size.
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLButtonElement;
    const eventPromise = oneEvent(el, 'lr-highlight-activate');
    marker.click();
    expect((await eventPromise).detail).to.deep.equal({ highlightId: 'h1' });
    expect(media.currentTime).to.equal(30);
    expect(el.activeHighlightId).to.equal('h1');
  });

  it('retains the first unique nonempty time-range highlight id for markers and activation', async () => {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    el.highlights = [
      { id: '', label: 'Empty', anchor: { kind: 'time-range', start: 1 } },
      { id: ' chapter ', label: 'First', anchor: { kind: 'time-range', start: 5 } },
      { id: 'chapter', label: 'Duplicate', anchor: { kind: 'time-range', start: 20 } },
    ];
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const markers = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="timeline-marker"]')];
    expect(markers).to.have.length(1);
    expect(markers[0]!.getAttribute('aria-label')).to.contain('First');

    const activated = oneEvent(el, 'lr-highlight-activate');
    markers[0]!.click();
    expect((await activated).detail).to.deep.equal({ highlightId: 'chapter' });
    expect(el.activeHighlightId).to.equal('chapter');
  });

  it('keeps a very short timeline marker visually addressable with a compliant hit target', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'point', anchor: { kind: 'time-range', start: 5000 } }]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 10_000, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]')!;
    const rect = marker.getBoundingClientRect();
    expect(rect.width).to.be.greaterThan(0);
    expect(rect.width).to.be.lessThan(8);
    expect(rect.height).to.be.at.least(36);
    const centreY = rect.top + rect.height / 2;
    const centreX = rect.left + rect.width / 2;
    for (const dx of [-16, 0, 16]) {
      expect(el.shadowRoot!.elementFromPoint(centreX + dx, centreY) === marker, `hit at ${dx}px`).to.be.true;
    }
  });

  it('paints each ranged marker at its true width and keeps edge hit targets inside the timeline', async () => {
    const el = (await fixture(html`
      <lr-av-player
        style="inline-size: 400px"
        src=${MP3_SRC}
        .highlights=${[
          { id: 'range', anchor: { kind: 'time-range', start: 10, end: 20 } },
          { id: 'end', anchor: { kind: 'time-range', start: 100 } },
          { id: 'start', anchor: { kind: 'time-range', start: 0 } },
        ]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const layer = el.shadowRoot!.querySelector('.timeline-markers')!.getBoundingClientRect();
    const [range, end, start] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="timeline-marker"]')];
    const rangeRect = range!.getBoundingClientRect();
    expect(Math.abs(rangeRect.width - layer.width * 0.1) < 1).to.be.true;
    expect(Math.abs(rangeRect.left - (layer.left + layer.width * 0.1)) < 1).to.be.true;
    const endRect = end!.getBoundingClientRect();
    expect(endRect.right <= layer.right + 0.5).to.be.true;
    const y = layer.top + layer.height / 2;
    expect(el.shadowRoot!.elementFromPoint(layer.right - 30, y) === end).to.be.true;
    expect(el.shadowRoot!.elementFromPoint(layer.left + 30, y) === start).to.be.true;
    for (const marker of [range!, end!, start!]) {
      const before = getComputedStyle(marker, '::before');
      const offset = Number.parseFloat(before.left);
      expect(offset >= -0.5 && offset + Number.parseFloat(before.width) <= layer.width + 0.5).to.be.true;
    }
  });
});

describe('hover feedback for click-to-seek/clickable parts', () => {
  it('renders hover treatment on the timeline, highlight markers, and transcript cue rows', async function () {
    // Three synthesized hovers, each with its own bounded re-dispatch budget, can exceed the
    // 6000ms Mocha timeout web-test-runner.config.js sets for the whole suite.
    this.timeout(25000);
    const el = await fixture<LyraAvPlayer>(html`
      <lr-av-player data-lr-theme-scope
        src=${MP3_SRC}
        style="--lr-transition-fast: 0ms linear; --lr-color-brand: rgb(1, 2, 3); --lr-color-brand-quiet: rgb(4, 5, 6); --lr-color-mix-partner: rgb(255, 255, 255); --lr-color-mix-hover: 50%"
        .cues=${CUES}
        .highlights=${[{ id: 'chapter', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    `);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    await waitUntil(() => cueRows(el).length > 1);
    el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!
      .style.setProperty('--lr-color-brand-quiet', 'rgb(4, 5, 6)');
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-marker"]')!;
    const cue = cueRows(el)[1]!;

    try {
      await hoverAndAwaitPaint(
        timeline,
        'the timeline never registered :hover',
        () => getComputedStyle(timeline).borderTopColor === 'rgb(1, 2, 3)',
        'the timeline hover border never appeared',
        { point: (rect) => [rect.right - 5, rect.top + rect.height / 2] },
      );
    } finally {
      await resetMouse();
    }

    const restingMarker = getComputedStyle(marker).backgroundColor;
    try {
      await hoverAndAwaitPaint(
        marker,
        'the timeline marker never registered :hover',
        () => getComputedStyle(marker).backgroundColor !== restingMarker,
        'the timeline marker hover fill never appeared',
      );
    } finally {
      await resetMouse();
    }

    try {
      await hoverAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor === 'rgb(4, 5, 6)',
        'the transcript cue hover background never appeared',
      );
    } finally {
      await resetMouse();
    }
  });
});

describe('focus-visible feedback for keyboard-operable parts', () => {
  for (const direction of ['ltr', 'rtl']) for (const offset of [0, 4]) {
    it(`keeps the first transcript cue's keyboard outline inside its clipping scrollport in ${direction} with offset ${offset}`, async () => {
      const el = await fixture<LyraAvPlayer>(html`<lr-av-player data-lr-theme-scope
        dir=${direction} style="inline-size:320px;--lr-theme-focus-ring-width:5px;--lr-theme-focus-ring-offset:${offset}px"
        .cues=${CUES}
      ></lr-av-player>`);
      await waitUntil(() => cueRows(el).length > 0);
      const cue = cueRows(el)[0]!;
      await focusByKeyboard(cue);
      expect(cue.matches(':focus-visible')).to.equal(true);
      const paint = getComputedStyle(cue);
      expect(paint.outlineStyle).to.equal('solid');
      expect(paint.outlineWidth).to.equal('5px');
      expect(paint.outlineOffset).to.equal(`${-(5 + offset)}px`);
      const viewport = transcriptList(el).shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const clip = viewport.getBoundingClientRect();
      const bounds = cue.getBoundingClientRect();
      const outset = Number.parseFloat(paint.outlineWidth) + Number.parseFloat(paint.outlineOffset);
      expect(bounds.left - outset).to.be.at.least(clip.left + viewport.clientLeft);
      expect(bounds.right + outset).to.be.at.most(clip.left + viewport.clientLeft + viewport.clientWidth);
      expect(bounds.top - outset).to.be.at.least(clip.top + viewport.clientTop);
      expect(bounds.bottom + outset).to.be.at.most(clip.top + viewport.clientTop + viewport.clientHeight);
    });
  }

  it('honors the composite focus-ring shorthand on every AV keyboard target', async () => {
    const el = await fixture<LyraAvPlayer>(html`
      <lr-av-player
        src=${MP3_SRC}
        style="--lr-focus-ring: 5px dashed rgb(1, 2, 3)"
        .cues=${CUES}
        .highlights=${[{ id: 'chapter', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    `);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    await waitUntil(() => cueRows(el).length > 0);
    // The cue lives behind lr-virtual-list's own token-reset boundary. Setting the exposed
    // transcript part itself models `lr-av-player::part(transcript) { --lr-focus-ring: ... }`.
    const transcript = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
    transcript.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');

    const targets = [
      el.shadowRoot!.querySelector('[part="rate-select"]'),
      el.shadowRoot!.querySelector('[part="timeline"]'),
      el.shadowRoot!.querySelector('[part="timeline-marker"]'),
      cueRows(el)[0],
    ] as HTMLElement[];
    for (const target of targets) {
      await focusByKeyboard(target);
      expect(target.matches(':focus-visible'), target.getAttribute('part') ?? target.localName).to.equal(true);
      const computed = getComputedStyle(target);
      const label = target.getAttribute('part') ?? target.localName;
      expect(computed.outlineStyle, label).to.equal('dashed');
      expect(computed.outlineWidth, label).to.equal('5px');
      expect(computed.outlineColor, label).to.equal('rgb(1, 2, 3)');
    }
  });
});

describe('timeline click-to-seek', () => {
  it('clicking the timeline seeks proportionally to the click position', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const rect = timeline.getBoundingClientRect();
    expect(rect.width, 'the timeline needs real layout for this test to be meaningful').to.be.greaterThan(0);
    timeline.dispatchEvent(new MouseEvent('click', { clientX: rect.left + rect.width / 2, bubbles: true }));
    expect(media.currentTime).to.be.closeTo(50, 1);
  });

  it('is a no-op before duration is known', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    timeline.dispatchEvent(new MouseEvent('click', { clientX: 10, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });

  it('does not seek when the allocated timeline has no measurable width', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    Object.defineProperty(timeline, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        x: 10,
        y: 0,
        top: 0,
        right: 10,
        bottom: 10,
        left: 10,
        width: 0,
        height: 10,
        toJSON: () => ({}),
      } satisfies DOMRect),
    });

    timeline.dispatchEvent(new MouseEvent('click', { clientX: 10, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });
});

describe('timeline keyboard seeking', () => {
  it('ArrowRight/ArrowLeft seek by 5s, or 15s with Shift', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;

    for (const modifier of ['altKey', 'ctrlKey', 'metaKey'] as const) {
      const shortcut = new KeyboardEvent('keydown', { key: 'ArrowLeft', [modifier]: true, bubbles: true, cancelable: true });
      timeline.dispatchEvent(shortcut);
      expect(shortcut.defaultPrevented, modifier).to.be.false;
      expect(media.currentTime).to.equal(50);
    }

    const right = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true });
    timeline.dispatchEvent(right);
    expect(media.currentTime).to.equal(55);
    expect(right.defaultPrevented, 'a handled key calls preventDefault()').to.be.true;

    const left = new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, cancelable: true, bubbles: true });
    timeline.dispatchEvent(left);
    expect(media.currentTime).to.equal(40);
  });

  it('keeps elapsed-time ArrowRight advancing and ArrowLeft rewinding under RTL', async () => {
    const el = (await fixture(html`<lr-av-player dir="rtl" src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    expect(getComputedStyle(timeline).direction).to.equal('ltr');
    el.currentTime = 50;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(55);
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(50);
  });

  it('Home/End jump to the start/duration', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(100);
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });

  it('Space toggles playback', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    let played = false;
    Object.defineProperty(media, 'play', { value: () => { played = true; return Promise.resolve(); }, configurable: true });
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true }));
    expect(played).to.be.true;
  });

  it('an unhandled key is a no-op', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;
    const event = new KeyboardEvent('keydown', { key: 'a', cancelable: true, bubbles: true });
    timeline.dispatchEvent(event);
    expect(media.currentTime).to.equal(50);
    expect(event.defaultPrevented).to.be.false;
  });
});

describe('time-range anchors', () => {
  it('applyAnchor seeks to the anchor start once metadata is loaded', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: 'time-range', start: 25 })).to.be.true;
    expect(media.currentTime).to.equal(25);
    const anchorTiming = el as unknown as {
      anchorRetryIntervalMs: number;
      anchorTimeoutMs: number;
    };
    anchorTiming.anchorRetryIntervalMs = 0;
    anchorTiming.anchorTimeoutMs = 0;
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
  });
});
