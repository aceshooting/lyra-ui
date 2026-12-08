import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';
import {
  automaticCategoryLabelIndexes,
  categoryLabelGrowth,
  hasCategoryLabelText,
  sparseCategoryLabelExtent,
  visibleCategoryLabelIndexes,
  widestEstimatedCategoryLabel,
  type CategoryLabelMax,
  type CategoryLabelSelectionBounds,
} from './lite-chart-axis-layout.js';

const SELECTION_BOUNDS: CategoryLabelSelectionBounds = {
  characterWidth: 7,
  laneInset: 10,
  maxContentWidth: 1_000_000,
  maxRenderedRecords: 1_000,
};

const LABELS = ['Jan', 'Feb', 'Mar', 'Apr'];
const DATASETS = [{ label: 'Revenue', data: [1, 2, 3, 4] }];
// Two series so the built-in accessible TABLE renders; one series renders the `data-list` instead.
const PAIR = [
  { label: 'Revenue', data: [1, 2, 3, 4] },
  { label: 'Cost', data: [2, 3, 4, 5] },
];

async function mount(tpl: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = (await fixture(tpl)) as LyraLiteChart;
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return (
      !el.ownerDocument.defaultView?.ResizeObserver ||
      (chart.plotWidth > 0 && chart.plotHeight > 0)
    );
  });
  await el.updateComplete;
  return el;
}
/** Category ticks only — the value-axis ticks are the ones carrying `dominant-baseline`. */
function categoryTicks(el: LyraLiteChart): SVGTextElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"]'),
  ].filter((label) => !label.hasAttribute('dominant-baseline'));
}
function tickTexts(el: LyraLiteChart): (string | null)[] {
  return categoryTicks(el).map((tick) => tick.textContent);
}
function tableRowHeaders(el: LyraLiteChart): (string | undefined)[] {
  return [...el.shadowRoot!.querySelectorAll('table tbody th')].map(
    (cell) => cell.textContent?.trim(),
  );
}

for (const direction of ['ltr', 'rtl']) {
  it(`keeps supplementary Unicode characters intact when fitting axis titles in ${direction}`, async () => {
    const fullTitle = '😀𐐀'.repeat(100);
    const el = await mount(html`<lr-lite-chart dir=${direction} height="16rem"
      x-label=${fullTitle} y-label=${fullTitle} style="inline-size:192px"
      .labels=${LABELS} .datasets=${DATASETS}></lr-lite-chart>`);
    let previousExtent: string | null | undefined;
    for (const width of [192, 240, 320]) {
      el.style.inlineSize = `${width}px`;
      const titles = () => [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-title"]')];
      await waitUntil(() => titles().length === 2 && titles()[1]!.getAttribute('data-title-extent') !== previousExtent && titles().every(title =>
        title.textContent!.endsWith('…') && title.getComputedTextLength() <= Number(title.getAttribute('data-title-extent')) + 0.5));
      previousExtent = titles()[1]!.getAttribute('data-title-extent');
      for (const title of titles()) {
        const visible = title.textContent!.slice(0, -1);
        expect(visible.length, 'a title retains complete code points before its ellipsis').to.be.greaterThan(0);
        expect(visible.length % 2).to.equal(0);
        expect(fullTitle.startsWith(visible)).to.equal(true);
        expect(title.getAttribute('aria-label')).to.equal(fullTitle);
      }
    }
    el.xLabel = '😀';
    el.yLabel = '𐐀';
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="axis-title"]')].map(title => title.textContent)).to.deep.equal(['𐐀', '😀']);
  });
}

it('backs up to a complete Unicode character when an axis title fits only half of the next pair', async () => {
  const fullTitle = '𝐀'.repeat(100);
  const prefix = '𝐀'.repeat(6);
  // Original geometric glyphs give the replacement character 500 units and U+1D400 2000 units.
  // System fallback fonts do not guarantee that a surrogate half is narrower.
  const url = new URL('../../../../test/fixtures/unicode-title.ttf', import.meta.url);
  const font = await new FontFace('Lyra Unicode Test', `url("${url.href}")`).load();
  document.fonts.add(font);
  let el: LyraLiteChart | undefined;
  try {
    el = await mount(html`<lr-lite-chart x-label=${fullTitle} style="inline-size:320px;--lr-font:'Lyra Unicode Test'"
      .labels=${LABELS} .datasets=${DATASETS}></lr-lite-chart>`);
    const title = el.shadowRoot!.querySelector<SVGTextElement>('[part="axis-title"]')!;
    expect(getComputedStyle(title).fontFamily).to.include('Lyra Unicode Test');
    const measure = title.cloneNode(true) as SVGTextElement;
    title.parentNode!.appendChild(measure);
    let partialWidth: number, completeWidth: number;
    try {
      measure.textContent = `${prefix}\ud835…`;
      partialWidth = measure.getComputedTextLength();
      measure.textContent = `${prefix}𝐀…`;
      completeWidth = measure.getComputedTextLength();
    } finally { measure.remove(); }
    expect(partialWidth).to.be.lessThan(completeWidth);
    const extent = (partialWidth + completeWidth) / 2;
    const outsideTitle = el.getBoundingClientRect().width - Number(title.getAttribute('data-title-extent'));
    el.style.inlineSize = `${outsideTitle + extent}px`;
    await waitUntil(() => Math.abs(Number(title.getAttribute('data-title-extent')) - extent) < 0.5);
    expect(title.textContent).to.equal(`${prefix}…`);
    expect(title.getComputedTextLength()).to.be.at.most(extent + 0.5);
    expect(title.getAttribute('aria-label')).to.equal(fullTitle);
  } finally {
    el?.remove();
    document.fonts.delete(font);
  }
});

describe('lr-lite-chart axisLabelText', () => {
  it('renders every source label as its own tick when unset', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      with-data-table
      .labels=${LABELS}
      .datasets=${DATASETS}
    ></lr-lite-chart>`);
    expect(el.axisLabelText, 'the callback is opt-in').to.equal(undefined);
    expect(tickTexts(el), 'every category renders its own tick').to.deep.equal(LABELS);
  });

  it('overrides the rendered tick text without touching the data source', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      with-data-table
      .labels=${LABELS}
      .datasets=${PAIR}
      .axisLabelText=${(label: string, index: number) => `${index}:${label}`}
    ></lr-lite-chart>`);

    expect(tickTexts(el), 'the callback owns the tick text').to.deep.equal([
      '0:Jan',
      '1:Feb',
      '2:Mar',
      '3:Apr',
    ]);
    expect(el.labels, 'the labels array is untouched').to.deep.equal(LABELS);
    expect(tableRowHeaders(el), 'the accessible table keeps the real labels').to.deep.equal(
      LABELS,
    );
  });

  it('renders no tick at all for a category the callback blanks with null', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      with-data-table
      .labels=${LABELS}
      .datasets=${PAIR}
      .axisLabelText=${(label: string, index: number) => (index % 2 === 0 ? label : null)}
    ></lr-lite-chart>`);

    expect(tickTexts(el), 'only the kept categories render ticks').to.deep.equal(['Jan', 'Mar']);
    expect(
      el.shadowRoot!.querySelectorAll('[part="bar"]').length,
      'every bar still renders',
    ).to.equal(8);
    expect(tableRowHeaders(el), 'the accessible table keeps every label').to.deep.equal(LABELS);
  });

  it('falls back to the source label when the callback returns a non-string', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .labels=${LABELS}
      .datasets=${DATASETS}
      .axisLabelText=${(() => 42) as unknown as (label: string, index: number) => string | null}
    ></lr-lite-chart>`);
    expect(tickTexts(el), 'a hostile return value never reaches the DOM').to.deep.equal(LABELS);
  });

  it('clips an overlong override the same way a source label is clipped', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 240px"
      .labels=${LABELS}
      .datasets=${DATASETS}
      .axisLabelText=${() => 'an extremely long replacement tick label'}
    ></lr-lite-chart>`);
    const first = categoryTicks(el)[0]!;
    expect(
      (first.textContent ?? '').length < 'an extremely long replacement tick label'.length,
      'the override is ellipsized to its own slot',
    ).to.equal(true);
    expect(
      first.getAttribute('aria-label'),
      'the clipped tick still exposes its full text',
    ).to.equal('an extremely long replacement tick label');
  });

  it('applies under dir="rtl" without changing category order', async () => {
    const wrapper = await fixture(html`<div dir="rtl">
      <lr-lite-chart
        type="bar"
        .labels=${LABELS}
        .datasets=${DATASETS}
        .axisLabelText=${(label: string) => label.toUpperCase()}
      ></lr-lite-chart>
    </div>`);
    const el = wrapper.querySelector('lr-lite-chart') as LyraLiteChart;
    await waitUntil(() => {
      const chart = el as unknown as { plotWidth: number; plotHeight: number };
      return (
        !el.ownerDocument.defaultView?.ResizeObserver ||
        (chart.plotWidth > 0 && chart.plotHeight > 0)
      );
    });
    await el.updateComplete;
    expect(
      (el as unknown as { readonly effectiveDirection: string }).effectiveDirection,
      'the chart resolves RTL',
    ).to.equal('rtl');
    expect(tickTexts(el), 'the override applies in source order').to.deep.equal([
      'JAN',
      'FEB',
      'MAR',
      'APR',
    ]);
  });

  it('restores the source labels when the callback is unset again', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .labels=${LABELS}
      .datasets=${DATASETS}
      .axisLabelText=${() => null}
    ></lr-lite-chart>`);
    expect(tickTexts(el), 'every tick starts blanked').to.deep.equal([]);
    el.axisLabelText = undefined;
    await el.updateComplete;
    expect(tickTexts(el), 'unsetting the callback restores every tick').to.deep.equal(LABELS);
  });

  it('stays accessible with a populated chart and blanked ticks', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      label="Revenue by month"
      .labels=${LABELS}
      .datasets=${DATASETS}
      .axisLabelText=${(label: string, index: number) => (index === 0 ? label : null)}
    ></lr-lite-chart>`);
    await expect(el).to.be.accessible();
  });
});

describe('pure category-axis layout math', () => {
  it('scans sampled labels once and skips tick coordinates for empty labels', () => {
    const chart = document.createElement('lr-lite-chart') as LyraLiteChart;
    const select = chart as unknown as {
      visibleLabelIndexes(
        count: number,
        plotWidth: number,
        renderedIndexes: readonly number[],
        tickX: (index: number) => number,
      ): Set<number> | undefined;
    };
    const indexes = [0, 1, 2, 3, 4, 5];
    let labelReads = 0;
    const trackedLabels = (label: string) => new Proxy(indexes.map(() => label), {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) labelReads += 1;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    // Instrument the class's private selector after the public collection setter snapshots input.
    Object.defineProperty(chart, 'labels', {
      configurable: true,
      writable: true,
      value: trackedLabels('Long label'),
    });
    chart.maxLabels = 'auto';
    let coordinateReads = 0;
    const monotonic = (index: number) => { coordinateReads += 1; return index * 200; };
    expect(select.visibleLabelIndexes(6, 100, indexes, monotonic)).to.equal(undefined);
    expect(labelReads, 'monotonic automatic selection reads each label once').to.equal(6);
    expect(coordinateReads).to.equal(6);

    labelReads = 0;
    coordinateReads = 0;
    const reordered = [0, 200, 100, 300, 400, 500];
    expect(select.visibleLabelIndexes(6, 100, indexes, (index) => {
      coordinateReads += 1;
      return reordered[index]!;
    })).to.deep.equal(new Set([0, 5]));
    expect(labelReads, 'width-only fallback reuses the same estimate').to.equal(6);
    expect(coordinateReads).to.equal(6);

    chart.labels = trackedLabels('');
    labelReads = 0;
    coordinateReads = 0;
    expect(select.visibleLabelIndexes(6, 100, indexes, monotonic)).to.equal(undefined);
    expect(labelReads).to.equal(6);
    expect(coordinateReads, 'empty labels never generate tick coordinates').to.equal(0);

    chart.maxLabels = 2;
    labelReads = 0;
    expect(select.visibleLabelIndexes(6, 100, indexes, monotonic)).to.deep.equal(new Set([0, 5]));
    expect(labelReads, 'explicit caps never estimate label widths').to.equal(0);
    expect(coordinateReads).to.equal(0);
  });

  it('keeps empty and single-category selections uncapped', () => {
    expect(visibleCategoryLabelIndexes(0, 0, [], [], 'auto', [], SELECTION_BOUNDS)).to.equal(undefined);
    expect(visibleCategoryLabelIndexes(1, 4, [0], ['solo'], 0, undefined, SELECTION_BOUNDS))
      .to.deep.equal(new Set([0]));
    expect(categoryLabelGrowth(0, 1)).to.equal('middle');
  });

  it('selects no label when a capped domain has no rendered category, and one for a single survivor', () => {
    const labels = ['A', 'B', 'C', 'D', 'E'];
    expect(visibleCategoryLabelIndexes(5, 100, [], labels, 2, undefined, SELECTION_BOUNDS)).to.deep.equal(new Set());
    expect(visibleCategoryLabelIndexes(5, 100, [3], labels, 2, undefined, SELECTION_BOUNDS)).to.deep.equal(new Set([3]));
    expect(visibleCategoryLabelIndexes(5, 100, [0, 2, 4], labels, 2, undefined, { ...SELECTION_BOUNDS, maxRenderedRecords: 1 }))
      .to.deep.equal(new Set([0]));
  });

  it('preserves first and last sampled categories when a narrow plot requests two labels', () => {
    const labels = Array.from({ length: 10 }, () => 'Category');
    const indexes = Array.from({ length: labels.length }, (_, index) => index);
    expect(visibleCategoryLabelIndexes(10, 48, indexes, labels, 'auto', undefined, SELECTION_BOUNDS))
      .to.deep.equal(new Set([0, 9]));
    expect(visibleCategoryLabelIndexes(10, 400, indexes, labels, 1, undefined, SELECTION_BOUNDS))
      .to.deep.equal(new Set([0, 9]));
  });

  it('falls back to width-only selection for reordered ticks and retains source order', () => {
    const indexes = [0, 1, 2, 3, 4, 5];
    const labels = indexes.map(() => 'Long label');
    const positions = [0, 80, 40, 120, 200, 280];
    expect(automaticCategoryLabelIndexes(6, indexes, positions, labels, SELECTION_BOUNDS)).to.equal(null);
    expect(visibleCategoryLabelIndexes(6, 100, indexes, labels, 'auto', positions, SELECTION_BOUNDS))
      .to.deep.equal(new Set([0, 5]));
  });

  it('lets a sparse boundary label grow only through empty neighboring slots', () => {
    expect(sparseCategoryLabelExtent(
      ['month', '', '', 'next'], [0, 20, 40, 60], 0, categoryLabelGrowth(0, 4), 20, 10, 4, 1_000_000,
    )).to.equal(26);
  });

  it('treats a missing, null or blank category text as unpainted', () => {
    expect(hasCategoryLabelText(undefined)).to.equal(false);
    expect(hasCategoryLabelText(null)).to.equal(false);
    expect(hasCategoryLabelText('   ')).to.equal(false);
    expect(hasCategoryLabelText(' Q1 ')).to.equal(true);
  });

  it('estimates the widest label from rendered indexes only, counting an absent label as empty', () => {
    expect(widestEstimatedCategoryLabel(['ab', 'abcd'], [0, 1], 7)).to.equal(28);
    expect(widestEstimatedCategoryLabel(['ab', 'abcd'], [0], 7)).to.equal(14);
    expect(widestEstimatedCategoryLabel(['ab'], [0, 5], 7)).to.equal(14);
    expect(widestEstimatedCategoryLabel([], [3], 7)).to.equal(0);
  });

  it('keeps every label when a cap is unset or is neither a count nor automatic', () => {
    const indexes = [0, 1, 2, 3, 4];
    const labels = indexes.map((index) => `Category ${index}`);
    expect(visibleCategoryLabelIndexes(5, 100, indexes, labels, undefined, undefined, SELECTION_BOUNDS))
      .to.equal(undefined);
    expect(visibleCategoryLabelIndexes(5, 100, indexes, labels, null, undefined, SELECTION_BOUNDS))
      .to.equal(undefined);
    expect(visibleCategoryLabelIndexes(5, 100, indexes, labels, 'widest' as CategoryLabelMax, undefined, SELECTION_BOUNDS))
      .to.equal(undefined);
    expect(visibleCategoryLabelIndexes(5, 100, indexes, labels, 2, undefined, SELECTION_BOUNDS))
      .to.deep.equal(new Set([0, 4]));
  });

  it('declines anchored selection with a single category, no painted text or fewer than three ticks', () => {
    expect(automaticCategoryLabelIndexes(1, [0], [0], ['solo'], SELECTION_BOUNDS)).to.equal(undefined);
    expect(automaticCategoryLabelIndexes(3, [0, 1, 2], [0, 40, 80], ['', '', ''], SELECTION_BOUNDS))
      .to.equal(undefined);
    expect(automaticCategoryLabelIndexes(3, [0, 1, 2], [0, 40], ['alpha', 'beta', 'gamma'], SELECTION_BOUNDS))
      .to.equal(undefined);
  });

  it('gives a label the width of its own slot when no neighbor limits it toward the plot edge', () => {
    const labels = ['', '', 'last'];
    const xs = [0, 20, 40];
    // A middle-anchored label on the final slot has nothing after it: only the leading blanks bound it.
    expect(sparseCategoryLabelExtent(labels, xs, 2, 'middle', 20, 10, 4, 1_000_000)).to.equal(96);
    // Growing toward an edge with no slot beyond it keeps the label's own width.
    expect(sparseCategoryLabelExtent(['first', '', ''], xs, 0, 'left', 20, 10, 4, 1_000_000)).to.equal(10);
  });
});

describe('lr-lite-chart sparse category ticks', () => {
  // Sixteen weekly categories with one short month name every four weeks: at a 240px host the
  // derived slot is ~12px, far too narrow for a three-letter month on its own.
  const WEEKS = Array.from({ length: 16 }, (_, index) => `Week ${index + 1}`);
  const WEEK_DATA = [{ label: 'Visits', data: WEEKS.map((_, index) => index + 1) }];
  const MONTH_AT: Readonly<Record<number, string>> = { 1: 'Oct', 5: 'Nov', 9: 'Dec', 13: 'Jan' };
  const MONTHS = ['Oct', 'Nov', 'Dec', 'Jan'];

  function labelledTicks(el: LyraLiteChart): SVGTextElement[] {
    return categoryTicks(el).filter((tick) => (tick.getAttribute('data-full-label') ?? '') !== '');
  }
  /** Client-space horizontal geometry box (not Gecko's padded ink rect) of a tick. */
  function horizontalBox(tick: SVGTextElement): { left: number; right: number } {
    const box = tick.getBBox();
    const ctm = tick.getScreenCTM()!;
    return { left: ctm.a * box.x + ctm.e, right: ctm.a * (box.x + box.width) + ctm.e };
  }
  function expectNoOverlap(ticks: SVGTextElement[]): void {
    const boxes = ticks.map(horizontalBox).sort((a, b) => a.left - b.left);
    for (let index = 1; index < boxes.length; index++) {
      expect(boxes[index]!.left, `tick ${index} starts after its neighbor ends`).to.be.at.least(
        boxes[index - 1]!.right - 0.01,
      );
    }
  }

  for (const layout of ['fit', 'scroll'] as const) {
    it(`lets a lone label use its empty neighbors' slots in layout="${layout}"`, async () => {
      const el = await mount(html`<lr-lite-chart
        type="bar"
        layout=${layout}
        bar-width="12"
        style="inline-size: 240px"
        .labels=${WEEKS}
        .datasets=${WEEK_DATA}
        .axisLabelText=${(_label: string, index: number) => MONTH_AT[index] ?? ''}
      ></lr-lite-chart>`);
      const ticks = labelledTicks(el);
      expect(ticks.map((tick) => tick.textContent), 'no month name is ellipsized').to.deep.equal(MONTHS);
      expect(
        ticks.every((tick) => !tick.hasAttribute('aria-label')),
        'an unclipped tick carries no duplicate accessible name',
      ).to.equal(true);
      expectNoOverlap(ticks);
    });
  }

  it('treats an empty source label like an empty override', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 240px"
      .labels=${WEEKS.map((_, index) => MONTH_AT[index] ?? '')}
      .datasets=${WEEK_DATA}
    ></lr-lite-chart>`);
    expect(labelledTicks(el).map((tick) => tick.textContent)).to.deep.equal(MONTHS);
  });

  it('sizes the pre-layout estimate from the empty neighbors too', async () => {
    // A hidden scroll chart renders without layout, so only the character-count estimate applies.
    const wrapper = await fixture(html`<div style="display: none">
      <lr-lite-chart
        type="bar"
        layout="scroll"
        bar-width="12"
        .labels=${WEEKS}
        .datasets=${WEEK_DATA}
        .axisLabelText=${(_label: string, index: number) => MONTH_AT[index] ?? ''}
      ></lr-lite-chart>
    </div>`);
    const el = wrapper.querySelector('lr-lite-chart') as LyraLiteChart;
    await el.updateComplete;
    const ticks = labelledTicks(el);
    expect(ticks.map((tick) => tick.textContent)).to.deep.equal(MONTHS);
    // Half the four-slot gap to each labelled neighbor, both sides, minus the 4px margin.
    expect(Number(ticks[1]!.getAttribute('data-label-extent'))).to.be.closeTo(4 * 12 - 4, 0.001);
  });

  it('never grows a lone label into a labelled neighbor slot and leaves labelled neighbors unchanged', async () => {
    const LONG = Array.from({ length: 12 }, (_, index) => `Category ${index + 1}`);
    const data = [{ label: 'S', data: LONG.map((_, index) => index + 1) }];
    const full = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 360px"
      .labels=${LONG}
      .datasets=${data}
    ></lr-lite-chart>`);
    const sparse = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 360px"
      .labels=${LONG}
      .datasets=${data}
      .axisLabelText=${(label: string, index: number) => (index === 7 || index === 9 ? '' : label)}
    ></lr-lite-chart>`);
    const fullTicks = categoryTicks(full);
    const sparseTicks = categoryTicks(sparse);
    const snapshot = (tick: SVGTextElement) =>
      [tick.textContent, tick.getAttribute('data-label-extent'), tick.getAttribute('aria-label')].join('|');
    // Ticks 0..5 and 11 have only labelled neighbors; 6 and 10 each have a labelled neighbor on
    // one side, so their symmetric extent is still bounded by that side -- all ellipsized exactly
    // as before.
    for (const index of [0, 1, 2, 3, 4, 5, 11]) {
      expect(snapshot(sparseTicks[index]!), `tick ${index}`).to.equal(snapshot(fullTicks[index]!));
    }
    // The one-sided ticks resolve the same bound from a differently-summed gap, so only
    // floating-point noise may differ in the extent; the painted text must not.
    const textOf = (tick: SVGTextElement) => [tick.textContent, tick.getAttribute('aria-label')].join('|');
    for (const index of [6, 10]) {
      expect(textOf(sparseTicks[index]!), `tick ${index}`).to.equal(textOf(fullTicks[index]!));
      expect(Number(sparseTicks[index]!.getAttribute('data-label-extent')), `tick ${index} extent`).to.be.closeTo(
        Number(fullTicks[index]!.getAttribute('data-label-extent')),
        1e-9,
      );
    }
    // Tick 8 sits between two empty ticks and gains their room on both sides.
    expect(Number(sparseTicks[8]!.getAttribute('data-label-extent'))).to.be.greaterThan(
      Number(fullTicks[8]!.getAttribute('data-label-extent')) * 1.5,
    );
    expect((sparseTicks[8]!.textContent ?? '').length).to.be.greaterThan(
      (fullTicks[8]!.textContent ?? '').length,
    );
    expectNoOverlap(sparseTicks.filter((tick) => tick.textContent !== ''));
  });

  it('prevents RTL boundary category labels from overlapping interior ticks', async () => {
    const rtlLabels = ['Very Long Leftmost Boundary Label', 'Middle Alpha', 'Middle Beta', 'Very Long Rightmost Boundary Label'];
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      style="inline-size: 320px"
      .labels=${rtlLabels}
      .datasets=${[{ label: 'S', data: [1, 2, 3, 4] }]}
    ></lr-lite-chart>`);
    const ticks = categoryTicks(el).filter((tick) => tick.textContent !== '');
    expect(ticks.length).to.be.at.least(2);
    expectNoOverlap(ticks);
  });

  it('computes zoomed automatic category label boundaries relative to the zoom offset', () => {
    const allLabels = Array.from({ length: 10 }, (_, i) => `Day ${i}`);
    const unzoomed = automaticCategoryLabelIndexes(4, [0, 1, 2, 3], [0, 40, 80, 120], allLabels, SELECTION_BOUNDS, 32, 0);
    const zoomed = automaticCategoryLabelIndexes(4, [4, 5, 6, 7], [0, 40, 80, 120], allLabels, SELECTION_BOUNDS, 32, 4);
    expect(unzoomed && [...unzoomed]).to.deep.equal(zoomed && [...zoomed].map((index) => index - 4));
  });

  it('catches throwing barX/axisLabelText callbacks and ignores non-positive font-size tokens', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      x-label="Categories"
      y-label="Values"
      style="inline-size: 320px; --lr-chart-tick-font-size: 0px; --lr-font-size-xs: 0px"
      .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'S', data: [10, 20, 30] }]}
      .barX=${() => { throw new Error('barX failed'); }}
      .axisLabelText=${() => { throw new Error('axisLabelText failed'); }}
    ></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);
    expect(categoryTicks(el).map((tick) => tick.textContent?.trim())).to.deep.equal(['A', 'B', 'C']);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`centers every bar X-axis label beneath its bar in ${dir} (linear and logarithmic)`, async () => {
      for (const scenario of [
        { scale: 'linear' as const, labels: ['Q1', 'Q2', 'Q3', 'Q4'], data: [12, 19, 14, 22] },
        { scale: 'logarithmic' as const, labels: ['1 ms', '10 ms', '100 ms', '1,000 ms'], data: [1, 10, 100, 1000] },
      ]) {
        const el = await mount(html`<lr-lite-chart
          dir=${dir}
          type="bar"
          scale=${scenario.scale}
          style="inline-size: 22rem"
          .labels=${scenario.labels}
          .datasets=${[{ label: 'Latency', data: scenario.data }]}
        ></lr-lite-chart>`);
        const svg = el.shadowRoot!.querySelector('svg')!;
        const svgRect = svg.getBoundingClientRect();
        const bars = [...el.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"]')];
        const ticks = categoryTicks(el);
        expect(ticks.length).to.equal(bars.length);
        for (let index = 0; index < bars.length; index++) {
          const tick = ticks[index]!;
          const barRect = bars[index]!.getBoundingClientRect();
          const labelBox = horizontalBox(tick);
          expect(tick.getAttribute('text-anchor'), `${dir} ${scenario.scale} tick ${index}`).to.equal('middle');
          expect(
            (labelBox.left + labelBox.right) / 2,
            `${dir} ${scenario.scale} label ${scenario.labels[index]} centers under its bar`,
          ).to.be.closeTo(barRect.left + barRect.width / 2, 1.5);
          expect(labelBox.left).to.be.at.least(svgRect.left - 0.5);
          expect(labelBox.right).to.be.at.most(svgRect.right + 0.5);
        }
      }
    });
  }
});
