import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-sequence-strip.js';
import type { LyraSequenceStrip, SequenceStripItem } from '../../lr-sequence-strip.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import type { LyraSequenceRangeSummary, LyraSequenceSource } from './sequence-strip-source.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-sequence-strip', 'orientation');

const categories = [
  { id: 'text', color: '#4f46e5', label: 'Text' },
  { id: 'tool', color: '#16a34a', label: 'Tool' },
];

const items = [
  { id: '1', categoryId: 'text' },
  { id: '2', categoryId: 'tool', marker: true },
  { id: '3', categoryId: 'text' },
];

expectLocaleFallback('ar', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

expectLocaleFallback('fa-IR', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

expectLocaleFallback('ja', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

describe('disabled items', () => {
  const cellAt = (el: LyraSequenceStrip, index: number) =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="cell"][data-index="${index}"]`)!;

  const withDisabled = async (): Promise<LyraSequenceStrip> => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .categories=${categories}></lr-sequence-strip>`);
    el.items = [
      { id: 'a', categoryId: 'text' },
      { id: 'b', categoryId: 'tool', disabled: true },
      { id: 'c', categoryId: 'text' },
    ];
    await el.updateComplete;
    return el;
  };

  it('renders aria-disabled on a disabled cell and leaves an ordinary one unset (unset-regression)', async () => {
    const el = await withDisabled();
    expect(cellAt(el, 0).getAttribute('aria-disabled')).to.equal(null);
    expect(cellAt(el, 1).getAttribute('aria-disabled')).to.equal('true');
    expect(cellAt(el, 2).getAttribute('aria-disabled')).to.equal(null);
  });

  it('uses the shared disabled-opacity theme token when no component override is set', async () => {
    const el = await fixture<LyraSequenceStrip>(
      html`<lr-sequence-strip data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.37"></lr-sequence-strip>`,
    );
    el.items = [{ id: 'disabled', categoryId: 'text', disabled: true }];
    await el.updateComplete;

    expect(getComputedStyle(cellAt(el, 0)).opacity).to.equal('0.37');
  });

  it('starts the roving tab stop on the first enabled cell when the first cell is disabled', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .categories=${categories}></lr-sequence-strip>`);
    el.items = [
      { id: 'a', categoryId: 'text', disabled: true },
      { id: 'b', categoryId: 'tool' },
    ];
    await el.updateComplete;
    expect(cellAt(el, 0).getAttribute('tabindex'), 'a disabled cell is never the resting tab stop').to.equal('-1');
    expect(cellAt(el, 1).getAttribute('tabindex')).to.equal('0');
  });

  it('a click on a disabled cell emits no lr-item-activate', async () => {
    const el = await withDisabled();
    let fired = false;
    el.addEventListener('lr-item-activate', () => (fired = true));
    cellAt(el, 1).click();
    expect(fired).to.equal(false);
  });

  it('Enter/Space on a disabled cell emits nothing', async () => {
    const el = await withDisabled();
    let fired = false;
    el.addEventListener('lr-item-activate', () => (fired = true));
    cellAt(el, 1).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }),
    );
    expect(fired).to.equal(false);
  });

  it('ArrowRight/ArrowLeft step over a disabled cell instead of landing on it', async () => {
    const el = await withDisabled();
    cellAt(el, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(cellAt(el, 2).getAttribute('tabindex'), 'skips disabled b straight to c').to.equal('0');
    expect(cellAt(el, 1).getAttribute('tabindex')).to.equal('-1');

    cellAt(el, 2).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(cellAt(el, 0).getAttribute('tabindex'), 'skips disabled b straight back to a').to.equal('0');
  });

  it('Home/End land on the nearest enabled boundary cell', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .categories=${categories}></lr-sequence-strip>`);
    el.items = [
      { id: 'a', categoryId: 'text', disabled: true },
      { id: 'b', categoryId: 'tool' },
      { id: 'c', categoryId: 'text' },
      { id: 'd', categoryId: 'tool', disabled: true },
    ];
    await el.updateComplete;
    cellAt(el, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(cellAt(el, 2).getAttribute('tabindex'), 'End skips disabled d, landing on c').to.equal('0');

    cellAt(el, 2).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(cellAt(el, 1).getAttribute('tabindex'), 'Home skips disabled a, landing on b').to.equal('0');
  });

  it('is accessible with a mix of enabled and disabled cells', async () => {
    const el = await withDisabled();
    await expect(el).to.be.accessible();
  });
});

describe('selection-ring cssprop indirection', () => {
  it('lets an ancestor retheme the selection ring color via --lr-sequence-strip-selected-color, without touching the shared --lr-color-text token', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-sequence-strip-selected-color: rgb(10, 20, 30);">
        <lr-sequence-strip></lr-sequence-strip>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    el.selectedIndex = 1;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="1"]')!;
    expect(getComputedStyle(selected).outlineColor).to.equal('rgb(10, 20, 30)');
  });

  it('lets an ancestor retheme the focused selection ring color via --lr-sequence-strip-selected-focus-color, without touching the shared --lr-focus-ring-color token', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-sequence-strip-selected-focus-color: rgb(40, 50, 60);">
        <lr-sequence-strip></lr-sequence-strip>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    el.selectedIndex = 1;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="1"]')!;
    await focusByKeyboard(selected);
    expect(getComputedStyle(selected).outlineColor).to.equal('rgb(40, 50, 60)');
  });

  it('renders the selection ring byte-identically to the pre-indirection shared tokens when the new cssprops are unset', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    el.selectedIndex = 1;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="1"]')!;
    const probe = document.createElement('span');
    probe.style.outlineColor = 'var(--lr-color-text)';
    el.shadowRoot!.append(probe);
    const expectedRest = getComputedStyle(probe).outlineColor;
    probe.style.outlineColor = 'var(--lr-focus-ring-color)';
    const expectedFocus = getComputedStyle(probe).outlineColor;
    probe.remove();
    expect(getComputedStyle(selected).outlineColor).to.equal(expectedRest);
    await focusByKeyboard(selected);
    expect(getComputedStyle(selected).outlineColor).to.equal(expectedFocus);
  });
});

describe('.strings overrides (every localize() key)', () => {
  // Every key `<lr-sequence-strip>` localizes, in both the `items` and the `source` modes, each
  // proven to reach the rendered DOM through a `.strings` override. Markers are distinctive (not
  // the production English) so a dropped override fails.
  const strings = {
    sequenceStripEmpty: 'EMPTY-MARKER',
    sequenceStripUnnamedCategory: 'UNNAMED-MARKER',
    sequenceStripCategoryCount: 'COUNT-MARKER {label}={count}',
    sequenceStripBucketSummary: 'BUCKETS-MARKER {items}/{ranges}',
    sequenceStripItemCount: { one: 'ITEM-COUNT-MARKER {count}', other: 'ITEMS-COUNT-MARKER {count}' },
    sequenceStripRangeCount: { one: 'RANGE-COUNT-MARKER {count}', other: 'RANGES-COUNT-MARKER {count}' },
    sequenceStripBucketLabel: 'BUCKET-MARKER {label} {start}-{end}',
    sequenceStripCellKeyboardHelp: 'CELL-HELP-MARKER',
    sequenceStripSourceKeyboardHelp: 'SOURCE-HELP-MARKER',
    sequenceStripSourceRangeDetails: 'RANGE-MARKER {label} {start}-{end} {enabled}/{total} {markers}',
    sequenceStripSourceItemLabel: 'ITEM-MARKER {label} {index}/{total}',
    sequenceStripSourceItemUnavailable: 'UNAVAILABLE-MARKER',
    sequenceStripSourceError: 'ERROR-MARKER',
    loading: 'LOADING-MARKER',
    retry: 'RETRY-MARKER',
  };
  const root = (el: LyraSequenceStrip) => el.shadowRoot!;
  const text = (el: LyraSequenceStrip, selector: string) => root(el).querySelector(selector)?.textContent?.trim() ?? '';
  const attr = (el: LyraSequenceStrip, selector: string, name: string) => root(el).querySelector(selector)?.getAttribute(name) ?? '';
  const summaries: LyraSequenceRangeSummary[] = [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 1, enabledCount: 2 }];
  const source = (overrides: Partial<LyraSequenceSource<SequenceStripItem>> = {}): LyraSequenceSource<SequenceStripItem> => ({
    revision: 1, length: 3, getItem: (index) => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}` }),
    findIndex: (id) => Number(id.slice(3)), summarize: () => summaries, ...overrides,
  });

  it('routes the items-mode summary, bucket, unnamed-category, help and empty keys to the DOM', async () => {
    const items = Array.from({ length: 250 }, (_, index): SequenceStripItem => ({ id: `i${index}`, categoryId: 'x', marker: index === 0 }));
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip marker-label="M" .strings=${strings} .items=${items}></lr-sequence-strip>`);
    const label = attr(el, '[part="base"]', 'aria-label');
    for (const clause of ['COUNT-MARKER UNNAMED-MARKER=250', 'COUNT-MARKER M=1', 'BUCKETS-MARKER ITEMS-COUNT-MARKER 250/RANGES-COUNT-MARKER ']) expect(label).to.contain(clause);
    expect(text(el, '[part="bucket-summary"]')).to.match(/^BUCKETS-MARKER ITEMS-COUNT-MARKER 250\/RANGES-COUNT-MARKER \d+$/);
    const cellLabels = [...root(el).querySelectorAll('[part="cell"]')].map((cell) => cell.getAttribute('aria-label') ?? '');
    expect(cellLabels.some((name) => /^BUCKET-MARKER UNNAMED-MARKER \d+-\d+$/.test(name))).to.equal(true);
    expect(text(el, '#sequence-strip-help')).to.equal('CELL-HELP-MARKER');
    el.items = [];
    await el.updateComplete;
    expect(text(el, '[part="empty"]')).to.equal('EMPTY-MARKER');
    expect(attr(el, '[part="base"]', 'aria-label')).to.equal('EMPTY-MARKER');
  });

  it('routes the source-mode range, exact-item, help and unavailable keys to the DOM', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .strings=${strings}
      .source=${source({ getItem: (index) => (index === 2 ? null : { id: `id-${index}`, categoryId: 'a', label: `Exact ${index}` }) })}></lr-sequence-strip>`);
    await waitUntil(() => !!root(el).querySelector('[part="source-exact"]'), 'source never resolved');
    expect(attr(el, '[part="cell"]', 'aria-label')).to.equal('RANGE-MARKER UNNAMED-MARKER 1-3 2/3 1');
    expect(attr(el, '[part="source-exact"]', 'title')).to.equal('SOURCE-HELP-MARKER');
    expect(text(el, '#sequence-strip-help')).to.equal('CELL-HELP-MARKER');
    expect(await el.revealSourceItem(0)).to.equal(true);
    await el.updateComplete;
    expect(text(el, '[part="source-exact"]')).to.equal('ITEM-MARKER Exact 0 1/3');
    expect(await el.revealSourceItem(2)).to.equal(false);
    await el.updateComplete;
    expect(text(el, '[part="source-exact"]')).to.contain('UNAVAILABLE-MARKER');
  });

  it('routes the source-mode loading, error and retry keys to the DOM', async () => {
    let release!: (value: readonly LyraSequenceRangeSummary[]) => void;
    const pending = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .strings=${strings}
      .source=${source({ summarize: () => new Promise((resolve) => { release = resolve; }) })}></lr-sequence-strip>`);
    await waitUntil(() => !!release, 'summary never requested');
    await pending.updateComplete;
    expect(text(pending, '[part="source-status"]')).to.equal('LOADING-MARKER');
    release(summaries);
    const failed = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .strings=${strings}
      .source=${source({ summarize: () => { throw new Error('unavailable'); } })}></lr-sequence-strip>`);
    await waitUntil(() => !!root(failed).querySelector('[part="source-retry"]'), 'error state never rendered');
    expect(text(failed, '[part="source-status"]')).to.equal('ERROR-MARKER');
    expect(text(failed, '[part="source-retry"]')).to.equal('RETRY-MARKER');
  });
});
