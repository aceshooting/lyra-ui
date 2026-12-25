import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, textGeometryBox } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

describe('lite chart family-contract regressions', () => {
  it('drops dataset entries without array data while retaining a valid rendered sibling', async () => {
    const datasets = [
      null,
      undefined,
      { label: 'Missing data' },
      { label: 'Null data', data: null },
      { label: 'Revenue', data: [7] },
    ] as unknown as LyraLiteChart['datasets'];
    const el = await mount(html`<lr-lite-chart
      with-data-table
      .labels=${['North']}
      .datasets=${datasets}
    ></lr-lite-chart>`);

    expect(el.datasets.map((series) => series.label)).to.deep.equal(['Revenue']);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(1);
    expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Revenue');
    await expect(el).to.be.accessible();
  });

  it('falls back to bar rendering for an invalid direct type write', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['A']}
      .datasets=${[{ label: 'S', data: [1] }]}
    ></lr-lite-chart>`);
    (el as unknown as { type: string }).type = 'radar';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(1);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]')).to.have.length(0);
  });

  it('does not connect a sampled line across a null hidden between retained endpoints', async () => {
    const values = Array.from({ length: 2_000 }, (_, index) => index as number | null);
    values[1] = null;
    const el = await mount(html`<lr-lite-chart
      type="line"
      .labels=${values.map((_, index) => `L${index}`)}
      .datasets=${[{ label: 'S', data: values }]}
    ></lr-lite-chart>`);
    const path = el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d') ?? '';
    expect(path.match(/M/g)?.length ?? 0).to.be.at.least(2);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.be.at.most(1_000);
  });

  it('aligns sparse streamed series before appending the next category', async () => {
    const el = await mount(html`<lr-lite-chart></lr-lite-chart>`);
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'full', data: [1, 2] }, { label: 'sparse', data: [] }];
    el.appendData('C', [3, 4]);
    expect(el.datasets[1]!.data).to.deep.equal([null, null, 4]);
  });

  it('routes values through the unified formatter and emits both activation contracts', async () => {
    const surfaces = new Set<string>();
    const el = await mount(html`<lr-lite-chart
      with-legend
      .labels=${['A']}
      .datasets=${[{ label: 'S', data: [2] }]}
    ></lr-lite-chart>`);
    el.formatter = ({ value, surface }) => {
      surfaces.add(surface);
      return `${surface}:${value}`;
    };
    await el.updateComplete;
    el.exportData('csv');
    const events: string[] = [];
    el.addEventListener('lr-datum-activate', () => events.push('datum'));
    el.addEventListener('lr-point-activate', () => events.push('point'));
    el.shadowRoot!.querySelector('[part="bar"]')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true }),
    );
    expect([...surfaces]).to.include.members(['visual', 'spoken', 'legend', 'export']);
    expect(events).to.deep.equal(['datum', 'point']);
  });
});

describe('maxLabels="auto" with inward-anchored boundary labels', () => {
  // A day of 10-minute readings: 144 chronological HH:mm categories, 00:00 through 23:50.
  const DAY_LABELS = Array.from({ length: 144 }, (_, index) => {
    const minutes = index * 10;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });
  const DAY_DATASETS = [
    { label: 'Load', data: DAY_LABELS.map((_, index) => 40 + 20 * Math.sin(index / 12)) },
    { label: 'Solar', data: DAY_LABELS.map((_, index) => Math.max(0, 60 * Math.sin((index - 36) / 23))) },
    { label: 'Grid', data: DAY_LABELS.map((_, index) => 25 + (index % 7)) },
  ];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // The documented automatic-density model (llms/charts.md, `maxLabels`): a 7px-per-character
  // width estimate plus 10px of breathing room between adjacent labels.
  const ESTIMATED_CHARACTER_WIDTH = 7;
  const BREATHING_ROOM = 10;

  async function mountAuto(
    dir: 'ltr' | 'rtl',
    type: 'line' | 'bar',
    width: number,
    labels: readonly string[],
    datasets: readonly { label: string; data: number[] }[],
  ): Promise<LyraLiteChart> {
    const el = await mount(html`<lr-lite-chart
      dir=${dir}
      type=${type}
      max-labels="auto"
      value-axis-gutter="auto"
      style="inline-size: ${width}px"
      .labels=${labels}
      .datasets=${datasets}
    ></lr-lite-chart>`);
    await waitUntil(
      () => Math.abs((el as unknown as { plotWidth: number }).plotWidth - width) < 1,
      `the ${width}px chart never resolved its plot width`,
    );
    await el.updateComplete;
    return el;
  }

  /** Asserts the automatic-density contract on the rendered category row: both endpoints, source
   *  order, full (unellipsized) text, and the breathing room between every adjacent pair -- both
   *  as painted and under the deterministic estimate the selection is documented to use. */
  function expectSpacedAutoLabels(el: LyraLiteChart, source: readonly string[], context: string): void {
    const rtl = el.getAttribute('dir') === 'rtl';
    const labels = categoryAxisLabels(el);
    expect(labels.length, `${context}: auto density still decimates`).to.be.within(3, source.length - 1);
    const texts = labels.map((label) => label.getAttribute('data-full-label') ?? '');
    expect(texts[0], `${context}: first label`).to.equal(source[0]);
    expect(texts.at(-1), `${context}: last label`).to.equal(source.at(-1));
    const order = texts.map((text) => source.indexOf(text));
    expect(order, `${context}: chronological order`).to.deep.equal([...order].sort((a, b) => a - b));
    expect(new Set(order).size, `${context}: no duplicate label`).to.equal(order.length);

    const estimatedLeft = (label: SVGTextElement, text: string): number => {
      const x = Number(label.getAttribute('x'));
      const width = text.length * ESTIMATED_CHARACTER_WIDTH;
      const anchor = label.getAttribute('text-anchor');
      if (anchor === 'middle') return x - width / 2;
      // `start`/`end` are direction-relative: the visual side they grow toward swaps under RTL.
      return (anchor === 'start') !== rtl ? x : x - width;
    };
    const boxes = labels.map(textGeometryBox);
    for (let index = 0; index < labels.length; index++) {
      // Density must make room for the real label, not ellipsize it into space it lacks.
      expect(labels[index]!.textContent, `${context}: ${texts[index]} is not ellipsized`).to.equal(texts[index]);
      if (index === 0) continue;
      const pair = `${context}: ${texts[index - 1]} and ${texts[index]}`;
      const painted = boxes[index]!.left - boxes[index - 1]!.right;
      expect(painted, `${pair} paint only ${painted.toFixed(1)}px apart`).to.be.at.least(BREATHING_ROOM);
      const estimated = estimatedLeft(labels[index]!, texts[index]!) -
        (estimatedLeft(labels[index - 1]!, texts[index - 1]!) + texts[index - 1]!.length * ESTIMATED_CHARACTER_WIDTH);
      expect(estimated, `${pair} are only ${estimated.toFixed(1)}px apart by the estimate`)
        .to.be.at.least(BREATHING_ROOM - 1e-6);
    }
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`keeps the breathing room beside an inward-anchored first and last label (${dir})`, async () => {
      for (const width of [1180, 1100, 960, 820, 640, 480]) {
        const el = await mountAuto(dir, 'line', width, DAY_LABELS, DAY_DATASETS);
        expectSpacedAutoLabels(el, DAY_LABELS, `${dir} ${width}px`);
        el.remove();
      }
    });

    it(`keeps the breathing room between coarse categories that cannot sit evenly (${dir})`, async () => {
      // Twelve categories over a narrow plot: the old even-index rounding placed Mar and Apr (and
      // Jun/Jul, Sep/Oct) a single category apart, 2px under the estimate.
      for (const type of ['line', 'bar'] as const) {
        for (const width of [300, 400]) {
          const el = await mountAuto(dir, type, width, MONTHS, [
            { label: 'Output', data: MONTHS.map((_, index) => index * 3 + 5) },
          ]);
          expectSpacedAutoLabels(el, MONTHS, `${dir} ${type} ${width}px`);
          el.remove();
        }
      }
    });
  }

  it('keeps every label when all of them already fit, even beside the anchored endpoints', async () => {
    const el = await mountAuto('ltr', 'line', 600, MONTHS, [
      { label: 'Output', data: MONTHS.map((_, index) => index + 1) },
    ]);
    expect(categoryAxisLabels(el).map((label) => label.textContent)).to.deep.equal(MONTHS);
  });

  it('still keeps the first and last label when a reordering barX leaves no source-order neighbors', async () => {
    const labels = Array.from({ length: 40 }, (_, index) => `Week ${index + 1}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      max-labels="auto"
      style="inline-size: 400px"
      .labels=${labels}
      .datasets=${[{ label: 'Hours', data: labels.map((_, index) => index + 1) }]}
      .barX=${(index: number) => 36 + (39 - index) * 8}
    ></lr-lite-chart>`);
    const texts = categoryAxisLabels(el).map((label) => label.getAttribute('data-full-label'));
    expect(texts.length).to.be.within(2, labels.length - 1);
    expect(texts).to.include('Week 1');
    expect(texts).to.include('Week 40');
  });
});

// --- barSlotWidth fixed category pitch -----------------------------------------

describe('barSlotWidth', () => {
  const SLOT_LABELS = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
  const SLOT_DATA = [{ label: 'S', data: [1, 2, 3, 4, 5, 6] }];

  function viewBoxWidth(el: LyraLiteChart): number {
    return Number(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2]);
  }
  function barBoxes(el: LyraLiteChart): { x: number; width: number }[] {
    return [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')].map((bar) => ({
      x: Number(bar.getAttribute('x')),
      width: Number(bar.getAttribute('width')),
    }));
  }
  /** Serializes every geometry- and text-bearing attribute of the rendered marks and ticks. */
  function geometrySnapshot(el: LyraLiteChart): string {
    const nodes = el.shadowRoot!.querySelectorAll('[part="bar"], [part="axis-label"], [part="grid-line"]');
    return [...nodes]
      .map((node) =>
        [
          node.getAttribute('part'),
          ...['x', 'y', 'width', 'height', 'x1', 'x2', 'text-anchor', 'data-label-extent', 'aria-label']
            .map((name) => node.getAttribute(name)),
          node.textContent,
        ].join('|'),
      )
      .join('\n');
  }

  it('is unset by default and leaves fit geometry on the derived plotW / n slot (unset regression)', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.barSlotWidth, 'the property reads undefined while unset').to.equal(undefined);
    expect(el.hasAttribute('bar-slot-width'), 'nothing reflects').to.equal(false);
    const w = viewBoxWidth(el);
    const slot = (w - 36 - 8) / SLOT_LABELS.length;
    const bars = barBoxes(el);
    expect(bars.length).to.equal(SLOT_LABELS.length);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(36 + i * slot + slot * 0.1, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(slot * 0.8, 0.001);
    });
    expect(categoryAxisLabels(el).map((label) => label.textContent)).to.deep.equal(SLOT_LABELS);
    const unset = geometrySnapshot(el);

    // Every invalid value falls back to exactly the same derived geometry.
    for (const invalid of [Number.NaN, 0, -12, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      el.barSlotWidth = invalid;
      await el.updateComplete;
      expect(geometrySnapshot(el), `barSlotWidth=${invalid}`).to.equal(unset);
    }
    el.barSlotWidth = undefined;
    await el.updateComplete;
    expect(geometrySnapshot(el), 'unsetting restores the derived slot').to.equal(unset);
  });

  it('falls back to the derived slot for an unparsable bar-slot-width attribute', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      bar-slot-width="wide"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const slot = (viewBoxWidth(el) - 36 - 8) / SLOT_LABELS.length;
    expect(barBoxes(el)[1]!.x).to.be.closeTo(36 + slot + slot * 0.1, 0.001);
  });

  it('replaces the derived fit slot with a fixed pitch without overflowing the host', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      bar-slot-width="20"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.barSlotWidth).to.equal(20);
    const bars = barBoxes(el);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(36 + i * 20 + 2, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(16, 0.001);
    });
    const ticks = categoryAxisLabels(el);
    ticks.forEach((tick, i) => {
      expect(Number(tick.getAttribute('x')), `tick ${i} x`).to.be.closeTo(36 + i * 20 + 10, 0.001);
    });
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const svgEl = el.shadowRoot!.querySelector('svg')!;
    expect(viewBoxWidth(el), 'fit keeps the measured width').to.be.closeTo(svgEl.getBoundingClientRect().width, 1);
    expect(svgEl.getAttribute('style') ?? '', 'fit never sizes the svg explicitly').to.not.contain('inline-size');
    expect(base.scrollWidth, 'the fit plot never overflows').to.be.at.most(base.clientWidth);
  });

  it('derives the bar group width from the fixed slot and barGapRatio', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${30}
      .barGapRatio=${0.5}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const bars = barBoxes(el);
    expect(bars[2]!.x).to.be.closeTo(36 + 2 * 30 + 7.5, 0.001);
    expect(bars[2]!.width).to.be.closeTo(15, 0.001);
  });

  it('keeps barX authoritative for the x-origin while the fixed slot sets the width', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${14}
      .barX=${(index: number) => 50 + index * 14}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const bars = barBoxes(el);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(50 + i * 14 + 1.4, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(11.2, 0.001);
    });
    expect(Number(categoryAxisLabels(el)[3]!.getAttribute('x'))).to.be.closeTo(50 + 3 * 14 + 7, 0.001);
  });

  it('keeps the same physical left-to-right placement under dir="rtl" with no scroll shift', async () => {
    const mountIn = async (dir: 'ltr' | 'rtl') => {
      const wrapper = await fixture(html`<div dir=${dir} style="inline-size: 400px">
        <lr-lite-chart
          type="bar"
          .barSlotWidth=${20}
          .labels=${SLOT_LABELS}
          .datasets=${SLOT_DATA}
        ></lr-lite-chart>
        <lr-lite-chart
          type="bar"
          .barSlotWidth=${20}
          .barX=${(index: number) => 100 + index * 20}
          .labels=${SLOT_LABELS}
          .datasets=${SLOT_DATA}
        ></lr-lite-chart>
      </div>`);
      const [plain, aligned] = [...wrapper.querySelectorAll('lr-lite-chart')] as LyraLiteChart[];
      for (const chart of [plain!, aligned!]) {
        await waitUntil(() => (chart as unknown as { plotWidth: number }).plotWidth > 0);
        await chart.updateComplete;
      }
      return { plain: plain!, aligned: aligned! };
    };
    const ltr = await mountIn('ltr');
    const rtl = await mountIn('rtl');
    expect(
      (rtl.plain as unknown as { readonly effectiveDirection: string }).effectiveDirection,
    ).to.equal('rtl');

    // Default origins keep category order physical and move only plotX, exactly like the
    // derived slot: the value-axis gutter sits on the right, so the plot starts at PAD_RIGHT.
    barBoxes(rtl.plain).forEach((bar, i) => {
      expect(bar.x, `rtl bar ${i} x`).to.be.closeTo(8 + i * 20 + 2, 0.001);
      expect(bar.width).to.be.closeTo(16, 0.001);
    });
    // barX is never mirrored: the same callback yields the same coordinates in either direction.
    expect(barBoxes(rtl.aligned)).to.deep.equal(barBoxes(ltr.aligned));

    for (const chart of [rtl.plain, rtl.aligned]) {
      const base = chart.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const svgEl = chart.shadowRoot!.querySelector('svg')!;
      expect(base.scrollWidth, 'no rtl overflow to scroll').to.be.at.most(base.clientWidth);
      // Rendered pixels match the SVG coordinates 1:1 -- no PAD_RIGHT-sized scroll shift.
      const svgLeft = svgEl.getBoundingClientRect().left;
      const bars = [...chart.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
      bars.forEach((bar) => {
        expect(bar.getBoundingClientRect().left - svgLeft).to.be.closeTo(Number(bar.getAttribute('x')), 0.5);
      });
    }
  });

  it('is ignored by layout="scroll", where barWidth keeps setting the pitch', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      layout="scroll"
      bar-width="40"
      bar-slot-width="10"
      style="inline-size: 120px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(viewBoxWidth(el)).to.be.closeTo(36 + 6 * 40 + 8, 0.001);
    expect(barBoxes(el)[1]!.x).to.be.closeTo(36 + 40 + 4, 0.001);
  });

  it('caps an extreme fixed slot before it reaches SVG geometry', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${Number.MAX_VALUE}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const cap = 1_000_000 / SLOT_LABELS.length;
    expect(barBoxes(el)[0]!.width).to.be.closeTo(cap * 0.8, 0.001);
    expect(geometrySnapshot(el)).to.not.match(/(?:NaN|Infinity|e\+)/);
  });

  it('has no effect on type="line"', async () => {
    const el = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const before = geometrySnapshot(el) + el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d');
    el.barSlotWidth = 12;
    await el.updateComplete;
    const after = geometrySnapshot(el) + el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d');
    expect(after).to.equal(before);
  });

  it('stays accessible with a fixed pitch', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      label="Weekly totals"
      .barSlotWidth=${18}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(6);
    await expect(el).to.be.accessible();
  });
});

// --- minBarHeight -----------------------------------------------------------------

describe('minBarHeight', () => {
  it('floors a tiny nonzero stacked segment to at least minBarHeight px', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        min-bar-height="4"
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(2);
    const tinyHeight = Number(bars[1]!.getAttribute('height'));
    expect(tinyHeight).to.be.at.least(4);
  });

  it('leaves bar height untouched when minBarHeight is unset', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const tinyHeight = Number(bars[1]!.getAttribute('height'));
    expect(tinyHeight).to.be.lessThan(4);
  });

  it('treats a non-finite or negative minBarHeight as a no-op floor instead of corrupting bar geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);

    for (const invalid of [Number.NaN, -5, Number.POSITIVE_INFINITY]) {
      el.minBarHeight = invalid;
      await el.updateComplete;
      await aTimeout(0);
      const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
      expect(bars).to.have.length(2);
      for (const bar of bars) {
        const height = bar.getAttribute('height')!;
        expect(height).to.not.contain('NaN');
        expect(Number(height)).to.be.at.least(0);
      }
    }
  });

  it('caps an enormous finite minBarHeight before stacked cursors can overflow SVG geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'first', data: [1] },
          { label: 'second', data: [1] },
          { label: 'third', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.minBarHeight = Number.MAX_VALUE;
    await el.updateComplete;

    const geometry = [...el.shadowRoot!.querySelectorAll('[x], [y], [width], [height], [d]')]
      .flatMap((node) =>
        ['x', 'y', 'width', 'height', 'd']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('does not let a floored tiny segment get overdrawn by the next stacked segment (z-order/gap check)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        min-bar-height="4"
        .labels=${['a']}
        .datasets=${[
          { label: 'tiny', data: [1] },
          { label: 'big', data: [1000] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(2);
    const tinyTop = Number(bars[0]!.getAttribute('y'));
    const tinyHeight = Number(bars[0]!.getAttribute('height'));
    const bigTop = Number(bars[1]!.getAttribute('y'));
    const bigHeight = Number(bars[1]!.getAttribute('height'));
    const bigBottom = bigTop + bigHeight;
    // The floored "tiny" segment (drawn first, bottom of the stack) must occupy a real,
    // unoccluded pixel span -- "big" (painted after/on top) must start no earlier than
    // where "tiny" ends, not overlap into "tiny"'s own floored area.
    expect(tinyHeight).to.be.at.least(4);
    expect(bigBottom).to.be.closeTo(tinyTop, 0.5);
    expect(bigTop).to.be.lessThan(bigBottom);
  });
});

// --- scale-type="sqrt" stacked proportionality -----------------------------------------

describe('scale-type="sqrt" stacked proportionality', () => {
  it('sqrt-compresses the bar total, then splits it linearly by each segment share of that bar', async () => {
    // With three categories, one stacked bar, and values 10/10/80 (domain max 100), segment
    // heights must be 10%/10%/80% of the sqrt-compressed bar height, not
    // 31.6%/13.1%/55.3% from applying sqrt to each segment position.
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale-type="sqrt"
        .labels=${['only']}
        .datasets=${[
          { label: 'A', data: [10] },
          { label: 'B', data: [10] },
          { label: 'C', data: [80] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(3);
    const heights = Array.from(bars).map((b) => Number(b.getAttribute('height')));
    const total = heights.reduce((a, b) => a + b, 0);
    const shares = heights.map((h) => h / total);
    expect(shares[0]).to.be.closeTo(0.1, 0.01);
    expect(shares[1]).to.be.closeTo(0.1, 0.01);
    expect(shares[2]).to.be.closeTo(0.8, 0.01);
  });

  it('anchors a negative segment at the zero line, not the plot bottom edge', async () => {
    // A single positive series pinned at the domain max and a single negative series pinned at the
    // domain min is a degenerate/saturating case: each segment occupies its entire available side of
    // the zero line, so scale-type="sqrt" must render byte-for-byte the same geometry as scale-type="linear" --
    // any divergence means the sqrt branch is anchoring from the wrong reference point (the plot's
    // bottom edge instead of the real zero line), which pushes the negative segment off the bottom of
    // the plot and the positive segment down into the negative segment's own region.
    const labels = ['only'];
    const datasets = [
      { label: 'A', data: [80] },
      { label: 'B', data: [-20] },
    ];
    const linearEl = (await fixture(html`
      <lr-lite-chart type="bar" stacked scale-type="linear" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    `)) as LyraLiteChart;
    (linearEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
    (linearEl as unknown as { plotHeight: number }).plotHeight = 150;
    await linearEl.updateComplete;
    const sqrtEl = (await fixture(html`
      <lr-lite-chart type="bar" stacked scale-type="sqrt" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    `)) as LyraLiteChart;
    (sqrtEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
    (sqrtEl as unknown as { plotHeight: number }).plotHeight = 150;
    await sqrtEl.updateComplete;

    const linearBars = linearEl.shadowRoot!.querySelectorAll('[part="bar"]');
    const sqrtBars = sqrtEl.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(linearBars).to.have.length(2);
    expect(sqrtBars).to.have.length(2);

    for (let i = 0; i < 2; i++) {
      const linearY = Number(linearBars[i]!.getAttribute('y'));
      const linearH = Number(linearBars[i]!.getAttribute('height'));
      const sqrtY = Number(sqrtBars[i]!.getAttribute('y'));
      const sqrtH = Number(sqrtBars[i]!.getAttribute('height'));
      expect(sqrtY).to.be.closeTo(linearY, 0.5);
      expect(sqrtH).to.be.closeTo(linearH, 0.5);
    }

    // The negative bar must not extend past the plot's own bottom edge -- both segments' plot-area
    // bottom edge is the same (the domain's own lo boundary), so the negative segment's rendered
    // bottom edge should match between scale modes too, not overshoot further down under "sqrt".
    const linearBottom = Number(linearBars[1]!.getAttribute('y')) + Number(linearBars[1]!.getAttribute('height'));
    const sqrtBottom = Number(sqrtBars[1]!.getAttribute('y')) + Number(sqrtBars[1]!.getAttribute('height'));
    expect(sqrtBottom).to.be.closeTo(linearBottom, 0.5);
  });

  it('non-stacked scale-type="sqrt" is unaffected (already proportional, single segment per bar)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        scale-type="sqrt"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 'A', data: [10, 90] }]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const h0 = Number(bars[0]!.getAttribute('height'));
    const h1 = Number(bars[1]!.getAttribute('height'));
    // sqrt(10/90) ≈ 0.333 of h1's height, preserving the established scale formula.
    expect(h0 / h1).to.be.closeTo(Math.sqrt(10 / 90), 0.02);
  });

  it('pushes subsequent stacked segments along the signed pixel cursor when minBarHeight floors a tiny sqrt segment', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale-type="sqrt"
        min-bar-height="8"
        height="300px"
        .labels=${['a']}
        .datasets=${[
          { label: 'tinyPos', data: [1] },
          { label: 'bigPos', data: [10000] },
          { label: 'tinyNeg', data: [-1] },
          { label: 'bigNeg', data: [-10000] },
        ]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars).to.have.length(4);
    const yOf = (bar: Element) => Number(bar.getAttribute('y'));
    const hOf = (bar: Element) => Number(bar.getAttribute('height'));

    const tinyPosTop = yOf(bars[0]!);
    const tinyPosH = hOf(bars[0]!);
    const bigPosBottom = yOf(bars[1]!) + hOf(bars[1]!);
    expect(tinyPosH).to.be.at.least(8);
    expect(bigPosBottom).to.be.closeTo(tinyPosTop, 0.5);
    expect(hOf(bars[1]!)).to.be.greaterThan(0);

    const tinyNegBottom = yOf(bars[2]!) + hOf(bars[2]!);
    const tinyNegH = hOf(bars[2]!);
    const bigNegTop = yOf(bars[3]!);
    expect(tinyNegH).to.be.at.least(8);
    expect(bigNegTop).to.be.closeTo(tinyNegBottom, 0.5);
    expect(hOf(bars[3]!)).to.be.greaterThan(0);
  });

  it('splits saturated MAX_VALUE stacked sqrt totals evenly across equal segments on both sides of zero', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale-type="sqrt"
        height="300px"
        .labels=${['x']}
        .datasets=${[
          { label: 'p1', data: [Number.MAX_VALUE] },
          { label: 'p2', data: [Number.MAX_VALUE] },
          { label: 'n1', data: [-Number.MAX_VALUE] },
          { label: 'n2', data: [-Number.MAX_VALUE] },
        ]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars).to.have.length(4);
    const heights = bars.map((bar) => Number(bar.getAttribute('height')));
    for (const h of heights) {
      expect(Number.isFinite(h) && h > 10).to.equal(true);
    }
    expect(heights[0]).to.be.closeTo(heights[1]!, 0.5);
    expect(heights[2]).to.be.closeTo(heights[3]!, 0.5);
    expect(Number(bars[1]!.getAttribute('y')) + heights[1]!).to.be.closeTo(Number(bars[0]!.getAttribute('y')), 0.5);
    expect(Number(bars[3]!.getAttribute('y'))).to.be.closeTo(Number(bars[2]!.getAttribute('y')) + heights[2]!, 0.5);
  });
});

// --- accessibleLabel and the host aria-label ----------------------------------------------

describe('accessibleLabel', () => {
  it('overrides the auto-derived <svg> aria-label when set', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        aria-label="Custom chart description"
        .labels=${['a']}
        .datasets=${[{ label: 'A', data: [1] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Custom chart description');
  });

  it('falls back to the auto-derived label (joined dataset labels, or "Chart") when unset', async () => {
    const el = (await fixture(html`
      <lr-lite-chart .labels=${['a']} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('A');
  });

  it('lets a host aria-label win and forwards it to the semantic SVG without duplicating the group role', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        aria-label="Quarterly revenue"
        aria-label="Legacy chart label"
        .labels=${['a']}
        .datasets=${[{ label: 'A', data: [1] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('aria-label')).to.equal('Quarterly revenue');
    expect(svg.getAttribute('role')).to.equal('group');
    expect(el.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('svg[role]')).to.have.length(1);
  });
});
