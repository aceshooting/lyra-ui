import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { strToU8, zipSync } from 'fflate';
import JSZip from 'jszip';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';

async function listingFast(names: readonly string[]): Promise<LyraArchiveViewer> {
  const files: Record<string, Uint8Array> = {};
  const body = strToU8('x');
  for (const name of names) files[name] = body;
  const bytes = zipSync(files, { level: 0 }).slice().buffer;
  const original = window.fetch;
  window.fetch = async () => new Response(bytes.slice(0));
  try {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer style="display: block; block-size: 200px"></lr-archive-viewer>`);
    const loaded = oneEvent(el, 'lr-load');
    el.src = '/listing-fast.zip';
    await loaded;
    await el.updateComplete;
    Object.assign(el, { anchorTimeoutMs: 30, anchorRetryIntervalMs: 5 });
    return el;
  } finally { window.fetch = original; }
}

async function listing(names: readonly string[]): Promise<LyraArchiveViewer> {
  const zip = new JSZip();
  for (const name of names) zip.file(name, 'x', { createFolders: false });
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  const original = window.fetch;
  window.fetch = async () => new Response(bytes.slice(0));
  try {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const loaded = oneEvent(el, 'lr-load');
    el.src = '/listing.zip';
    await loaded;
    await el.updateComplete;
    // An unmatched quote retries until this deadline.
    Object.assign(el, { anchorTimeoutMs: 30, anchorRetryIntervalMs: 5 });
    return el;
  } finally { window.fetch = original; }
}

describe('archive viewer quote anchors', () => {
  it('matches a quote with its context, and refuses oversized, unreadable or absent ones', async () => {
    const el = await listing(['docs/a.txt', 'docs/b.txt', 'src/b.txt']);
    const quote = (anchor: object): Promise<boolean> => el.scrollToAnchor({ kind: 'text-quote', ...anchor } as never);
    expect(await quote({ quote: 'b.txt', prefix: 'src/', suffix: '' })).to.equal(true);
    expect(await quote({ quote: 'docs', prefix: null, suffix: '/a.txt' })).to.equal(true);
    expect(await quote({ quote: 'missing.txt' })).to.equal(false);
    const long = 'x'.repeat(2_000_000);
    expect(await quote({ quote: long })).to.equal(false);
    expect(await quote({ quote: 'b.txt', prefix: long })).to.equal(false);
    expect(await quote({ quote: 'b.txt', suffix: long })).to.equal(false);
    expect(await quote({ quote: '   ' })).to.equal(false);
  });

  it('stops matching a quote candidate when anchorCost exceeds remaining work budget and marks budget-truncated non-ASCII searches inexact', async function () {
    this.timeout(20_000);
    const filler = 'a'.repeat(39_990);
    const quoteAnchor = {
      kind: 'text-quote' as const,
      quote: 'hit-target.txt',
      prefix: ' '.repeat(100),
    };
    // Positive control: the exact same quote+prefix resolves when remaining work budget covers anchorCost (114).
    const withinBudgetNames = [
      ...Array.from({ length: 99 }, (_, i) => `${filler}/${String(i).padStart(4, '0')}.txt`),
      'hit-target.txt',
    ];
    const elWithin = await listingFast(withinBudgetNames);
    expect(await elWithin.scrollToAnchor(quoteAnchor)).to.equal(true);
    elWithin.remove();

    // 100 entries of 39,999 chars (= 3,999,900) leaves 100 code units;
    // 'hit-target.txt' takes 14 leaving 86, so anchorCost = 14 + 100 = 114 > 86 stops before probing.
    const overBudgetNames = [
      ...Array.from({ length: 100 }, (_, i) => `${filler}/${String(i).padStart(4, '0')}.txt`),
      'hit-target.txt',
    ];
    const elOver = await listingFast(overBudgetNames);
    expect(await elOver.scrollToAnchor(quoteAnchor)).to.equal(false);
    elOver.remove();

    // Non-ASCII entry names bypass the ASCII fast path; a single entry stays exact while 135 exhaust the 4M budget.
    const nonAsciiPad = `\u00e9${'a'.repeat(29_994)}`;
    const elNonAsciiSmall = await listingFast([`${nonAsciiPad}0000`]);
    const exactChange = oneEvent(elNonAsciiSmall, 'lr-search-change');
    expect(await elNonAsciiSmall.search('zzz-no-match')).to.equal(0);
    expect((await exactChange).detail.matchCountExact).to.equal(true);
    elNonAsciiSmall.remove();

    const nonAsciiNames = Array.from({ length: 135 }, (_, i) => `${nonAsciiPad}${String(i).padStart(4, '0')}`);
    const elNonAscii = await listingFast(nonAsciiNames);
    const change = oneEvent(elNonAscii, 'lr-search-change');
    expect(await elNonAscii.search('zzz-no-match')).to.equal(0);
    expect((await change).detail.matchCountExact).to.equal(false);
    elNonAscii.remove();
  });

  it('aborts an archive anchor jump if superseded before scrollToIndex or after waitForArchiveRow', async () => {
    const names = Array.from({ length: 300 }, (_, i) => `entry-${String(i).padStart(3, '0')}.txt`);
    const el = await listingFast(names);
    Object.assign(el, { anchorTimeoutMs: 500, anchorRetryIntervalMs: 10 });
    const list = el.shadowRoot!.querySelector<HTMLElement & {
      scrollToIndex(index: number, options?: unknown): void;
    }>('lr-virtual-list')!;
    const origScrollToIndex = list.scrollToIndex.bind(list);
    const origRequestUpdate = el.requestUpdate.bind(el);
    const scrolledIndices: number[] = [];
    let armPostWaitSupersede = false;
    let supersededAfterWait = false;
    let supersedeSearch: Promise<number> | undefined;
    let postSupersedeRevealCalls = 0;
    let watchedEntryFound = false;
    let restoreWatchedEntry: (() => void) | undefined;

    list.scrollToIndex = (index: number, options?: unknown) => {
      scrolledIndices.push(index);
      if (index === 260) armPostWaitSupersede = true;
      origScrollToIndex(index, options);
    };
    el.requestUpdate = function (name?: PropertyKey, oldValue?: unknown, options?: unknown) {
      if (armPostWaitSupersede && !supersededAfterWait && list.shadowRoot?.querySelector('[data-row-index="260"]')) {
        armPostWaitSupersede = false;
        supersededAfterWait = true;
        const entryName = list.shadowRoot.querySelector<HTMLElement>('[data-row-index="260"] [part~="entry-name"]');
        if (entryName) {
          watchedEntryFound = true;
          const origRect = entryName.getBoundingClientRect.bind(entryName);
          const origScroll = entryName.scrollIntoView.bind(entryName);
          entryName.getBoundingClientRect = () => {
            postSupersedeRevealCalls += 1;
            return origRect();
          };
          entryName.scrollIntoView = (arg?: boolean | ScrollIntoViewOptions) => {
            postSupersedeRevealCalls += 1;
            origScroll(arg);
          };
          restoreWatchedEntry = () => {
            entryName.getBoundingClientRect = origRect;
            entryName.scrollIntoView = origScroll;
          };
        }
        supersedeSearch = el.search('entry-260.txt');
      }
      return origRequestUpdate(name, oldValue, options as never);
    };

    try {
      // 1. A pending anchor assignment arriving during quote lookup prevents scrollToIndex(5) at pre-claim.
      let assignedDuringLookup = false;
      const preClaimAnchor = {
        kind: 'text-quote' as const,
        get quote() {
          if (!assignedDuringLookup) {
            assignedDuringLookup = true;
            el.anchor = { kind: 'fragment', id: 'entry-001.txt' };
          }
          return 'entry-005.txt';
        },
      };
      expect(await el.scrollToAnchor(preClaimAnchor)).to.equal(false);
      await el.updateComplete;
      expect(assignedDuringLookup).to.equal(true);
      expect(scrolledIndices).to.not.include(5);

      // 2. Observe entry into scrollToIndex(260) and mounted row 260, then supersede before applyAnchor reveals it.
      const offscreenJump = el.scrollToAnchor({ kind: 'fragment', id: 'entry-260.txt' });
      expect(await offscreenJump).to.equal(false);
      expect(scrolledIndices).to.include(260);
      expect(supersededAfterWait).to.equal(true);
      expect(watchedEntryFound).to.equal(true);
      expect(supersedeSearch !== undefined).to.equal(true);
      expect(await supersedeSearch!).to.equal(1);
      expect(postSupersedeRevealCalls).to.equal(0);
    } finally {
      list.scrollToIndex = origScrollToIndex;
      el.requestUpdate = origRequestUpdate;
      restoreWatchedEntry?.();
    }
  });
});
