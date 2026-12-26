import { accessibleName } from '../../../../test/accessible-name.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, textGeometryBox, BAR_LABELS, BAR_DATASETS } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

function categoryEllipsisWidth(tick: SVGTextElement): number {
  const measure = tick.cloneNode(false) as SVGTextElement;
  measure.removeAttribute('data-full-label');
  measure.textContent = '…';
  tick.parentNode!.appendChild(measure);
  try {
    return measure.getComputedTextLength();
  } finally {
    measure.remove();
  }
}

describe('lite-chart semantics and geometry', () => {
  it('keeps each native SVG tooltip and explicit cross-engine command name in sync', async () => {
    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const bar = bars.shadowRoot!.querySelector('[part="bar"]')!;
    expect(bar.querySelector('title')?.textContent).to.equal('Revenue, A: 1');
    expect(bar.getAttribute('aria-label')).to.equal('Revenue, A: 1');

    const lines = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const point = lines.shadowRoot!.querySelector('[part="point"]')!;
    expect(point.querySelector('title')?.textContent).to.equal('Revenue, A: 1');
    expect(point.getAttribute('aria-label')).to.equal('Revenue, A: 1');
  });

  it('announces a roving-keyboard move exactly once', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
      ></lr-lite-chart>
    `);
    const liveRegion = el.shadowRoot!.querySelector('lr-live-region') as any;
    const original = liveRegion.announce.bind(liveRegion);
    let announcements = 0;
    liveRegion.announce = (...args: unknown[]) => {
      announcements++;
      return original(...args);
    };

    const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    marks[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    await aTimeout(0);

    expect(announcements).to.equal(1);
  });

  it('clips dense pointer geometry at the midpoint so adjacent marks never overlap', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B', 'C', 'D']}
        .datasets=${[{ label: 'Revenue', data: [1, 1, 1, 1] }]}
      ></lr-lite-chart>
    `);
    (line as any).plotWidth = 60;
    (line as any).plotHeight = 120;
    await line.updateComplete;
    const pointHits = [
      ...line.shadowRoot!.querySelectorAll<SVGCircleElement>('[data-mark-hit-target="point"]'),
    ];
    for (let index = 1; index < pointHits.length; index++) {
      const previous = pointHits[index - 1]!;
      const current = pointHits[index]!;
      const distance = Number(current.getAttribute('cx')) - Number(previous.getAttribute('cx'));
      expect(Number(previous.getAttribute('r')) + Number(current.getAttribute('r'))).to.be.at.most(
        distance + 0.001,
      );
    }

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B', 'C', 'D']}
        .datasets=${[{ label: 'Revenue', data: [1, 1, 1, 1] }]}
      ></lr-lite-chart>
    `);
    (bars as any).plotWidth = 60;
    (bars as any).plotHeight = 120;
    await bars.updateComplete;
    const barHits = [
      ...bars.shadowRoot!.querySelectorAll<SVGRectElement>('[data-mark-hit-target="bar"]'),
    ];
    for (let index = 1; index < barHits.length; index++) {
      const previous = barHits[index - 1]!;
      const current = barHits[index]!;
      const previousRight =
        Number(previous.getAttribute('x')) + Number(previous.getAttribute('width'));
      expect(previousRight).to.be.at.most(Number(current.getAttribute('x')));
    }
  });

  it('arbitrates overlapping same-category line hit areas by two-dimensional distance', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'Target', 'High']}
        .datasets=${[
          { label: 'Earlier', data: [0, 40, 100] },
          { label: 'Later', data: [0, 44, 100] },
        ]}
      ></lr-lite-chart>
    `);
    const earlierPoint = line.shadowRoot!.querySelector<SVGCircleElement>(
      '[part="point"][data-dataset-index="0"][data-index="1"]',
    )!;
    const pointEvents: CustomEvent[] = [];
    line.addEventListener('lr-datum-activate', (event) => pointEvents.push(event as CustomEvent));
    const rect = earlierPoint.getBoundingClientRect();

    try {
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
    } finally {
      await resetMouse();
    }

    expect(pointEvents).to.have.length(1);
    expect(pointEvents[0]!.detail).to.deep.equal({
      kind: 'point',
      datasetIndex: 0,
      index: 1,
      label: 'Target',
      value: 40,
    });
  });

  it('keeps the actual later-painted point when coincident marks are equally near the click', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Target']}
        .datasets=${[
          { label: 'Earlier', data: [40] },
          { label: 'Later', data: [40] },
        ]}
      ></lr-lite-chart>
    `);
    const laterPoint = line.shadowRoot!.querySelector<SVGCircleElement>(
      '[part="point"][data-dataset-index="1"][data-index="0"]',
    )!;
    const pointEvents: CustomEvent[] = [];
    line.addEventListener('lr-datum-activate', (event) => pointEvents.push(event as CustomEvent));
    const rect = laterPoint.getBoundingClientRect();

    try {
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
    } finally {
      await resetMouse();
    }

    expect(pointEvents).to.have.length(1);
    expect(pointEvents[0]!.detail).to.deep.equal({
      kind: 'point',
      datasetIndex: 1,
      index: 0,
      label: 'Target',
      value: 40,
    });
  });

  it('emitNearestLinePoint falls back to the addressed dataset/index when the current target is not an SVGElement (defensive guard)', async () => {
    const el = await mount(html`<lr-lite-chart type="line" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
    const priv = (el as unknown as { plot: {
      emitNearestLinePoint: (
        event: MouseEvent,
        points: { datasetIndex: number; index: number; x: number; y: number }[],
        fallbackDatasetIndex: number,
        fallbackIndex: number,
      ) => void;
    } }).plot;
    const detailPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('lr-datum-activate', (e) => resolve(e as CustomEvent), { once: true }),
    );
    // Exercise a synthetic target outside any SVG.
    const fakeEvent = { currentTarget: document.createElement('div'), detail: 0, clientX: 0, clientY: 0 } as unknown as MouseEvent;
    priv.emitNearestLinePoint(fakeEvent, [], 3, 7);
    const detail = (await detailPromise).detail as { datasetIndex: number; index: number };
    expect(detail.datasetIndex).to.equal(3);
    expect(detail.index).to.equal(7);
  });

  it('arbitrates to the nearest supplied hit point even when the initially-addressed dataset/index matches none of them (defensive guard)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>
    `);
    const circles = [...el.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(circles).to.have.length(2);
    const target = circles[0]!;
    const linePoints = circles.map((circle, index) => ({
      datasetIndex: 0,
      index,
      x: Number(circle.getAttribute('cx')),
      y: Number(circle.getAttribute('cy')),
    }));
    const rect = target.getBoundingClientRect();
    const priv = (el as unknown as { plot: {
      emitNearestLinePoint: (
        event: MouseEvent,
        points: typeof linePoints,
        fallbackDatasetIndex: number,
        fallbackIndex: number,
      ) => void;
    } }).plot;
    const detailPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('lr-datum-activate', (e) => resolve(e as CustomEvent), { once: true }),
    );
    // Click the first point with an absent identity so distance alone determines the selection.
    const fakeEvent = {
      currentTarget: target,
      detail: 1,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    } as unknown as MouseEvent;
    priv.emitNearestLinePoint(fakeEvent, linePoints, 99, 99);
    const detail = (await detailPromise).detail as { datasetIndex: number; index: number };
    expect(detail.datasetIndex).to.equal(0);
    expect(detail.index).to.equal(0);
  });

  it('ellipsizes long narrow-axis labels, preserves their full title, and contains SVG paint', async () => {
    const labels = [
      'A deliberately long translated first category label',
      'A deliberately long translated second category label',
      'A deliberately long translated third category label',
    ];
    const el = await mount(html`
      <lr-lite-chart
        style="inline-size: 256px"
        .labels=${labels}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 256;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const axisLabels = categoryAxisLabels(el);
    expect(axisLabels[0]!.textContent).to.not.equal(labels[0]);
    expect(axisLabels[0]!.textContent).to.contain('…');
    expect(axisLabels[0]!.getAttribute('aria-label')).to.equal(labels[0]);
    expect(getComputedStyle(svg).overflow).to.equal('hidden');

    const svgRect = svg.getBoundingClientRect();
    // Empty SVG text paints no box and can report geometry at the SVG origin.
    const paintedLabels = axisLabels.filter((label) => label.getComputedTextLength() !== 0);
    expect(paintedLabels.length, 'at least two boundary labels still paint').to.be.at.least(2);
    expect(
      paintedLabels[0] === axisLabels[0] && paintedLabels[paintedLabels.length - 1] === axisLabels[axisLabels.length - 1],
      'both boundary labels remain part of the paint checks',
    ).to.equal(true);
    const labelRects = paintedLabels.map((label) => textGeometryBox(label));
    for (const rect of labelRects) {
      expect(rect.left).to.be.at.least(svgRect.left - 0.5);
      expect(rect.right).to.be.at.most(svgRect.right + 0.5);
    }
    for (let index = 1; index < labelRects.length; index++) {
      expect(labelRects[index - 1]!.right).to.be.at.most(labelRects[index]!.left + 0.5);
    }
  });

  it('keeps supplementary-plane category labels intact while fitting narrower allocations', async () => {
    const labels = ['😀'.repeat(24), `A${'🌍'.repeat(24)}`, `AB${'🚀'.repeat(24)}`];
    const el = await mount(html`
      <lr-lite-chart
        style="inline-size: 304px; block-size: 200px"
        .labels=${labels}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);

    let retainedSupplementaryPrefix = false;
    for (const width of [304, 256, 208]) {
      const previousExtent = categoryAxisLabels(el)[0]?.getAttribute('data-label-extent');
      el.style.inlineSize = `${width}px`;
      await waitUntil(() => {
        const extent = categoryAxisLabels(el)[0]?.getAttribute('data-label-extent');
        return extent !== undefined && extent !== null &&
          (width === 304 || extent !== previousExtent);
      }, 'category fitting follows the allocated width');
      await el.updateComplete;

      const ticks = categoryAxisLabels(el);
      expect(ticks.length).to.equal(labels.length);
      for (let index = 0; index < ticks.length; index++) {
        const tick = ticks[index]!;
        const display = Array.from(tick.childNodes).find(node => node.nodeType === Node.TEXT_NODE)?.textContent ?? '';
        if (display === '') {
          expect(categoryEllipsisWidth(tick), 'an empty tick is necessary only when the marker cannot fit')
            .to.be.greaterThan(Number(tick.getAttribute('data-label-extent')));
        } else {
          expect(display.endsWith('…'), 'the long label is actually truncated').to.equal(true);
          retainedSupplementaryPrefix ||= Array.from(display).some(character => character.length === 2);
        }
        expect(/[\uD800-\uDFFF]/u.test(display), 'fitting never leaves an unpaired surrogate').to.equal(false);
        expect(labels[index]!.startsWith(display.slice(0, -1))).to.equal(true);
        expect(tick.getAttribute('aria-label')).to.equal(labels[index]);
        expect(tick.getComputedTextLength()).to.be.at.most(Number(tick.getAttribute('data-label-extent')) + 0.5);
      }
    }
    expect(retainedSupplementaryPrefix, 'nonempty fitting still exercises complete supplementary characters').to.equal(true);
  });

  it('retains category names without painting an oversized marker, then restores text when lanes grow', async () => {
    const labels = ['😀😀', 'A🌍', 'AB🚀', '…'];
    const el = await mount(html`<lr-lite-chart
      style="inline-size:640px;--lr-chart-tick-font-size:32px"
      .barX=${(index: number) => 80 + index * 4}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: [1, 2, 3, 4] }]}
    ></lr-lite-chart>`);
    const ticks = categoryAxisLabels(el);
    expect(ticks.length).to.equal(labels.length);
    for (let index = 0; index < ticks.length; index++) {
      const tick = ticks[index]!;
      const extent = Number(tick.getAttribute('data-label-extent'));
      expect(Number.isFinite(extent) && extent >= 0).to.equal(true);
      expect(categoryEllipsisWidth(tick), 'the public tick positions leave no room for a marker').to.be.greaterThan(extent);
      expect(tick.textContent, 'no glyph paints outside a too-small lane').to.equal('');
      expect(tick.getComputedTextLength()).to.equal(0);
      expect(tick.getAttribute('aria-label')).to.equal(labels[index]);
      expect(tick.getAttribute('data-full-label')).to.equal(labels[index]);
    }
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length, 'fitting does not remove observations').to.equal(labels.length);
    await expect(el).to.be.accessible();
    for (let index = 0; index < ticks.length; index++) {
      expect(ticks[index]!.getAttribute('role')).to.equal('img');
      expect(accessibleName(ticks[index]!)).to.equal(labels[index]);
    }

    el.axisLabelText = () => '';
    await el.updateComplete;
    const blanked = categoryAxisLabels(el);
    expect(blanked.length).to.equal(labels.length);
    expect(blanked.every((tick, index) => tick === ticks[index]), 'the public blank override reuses the named ticks').to.equal(true);
    for (const tick of blanked) {
      expect(tick.textContent).to.equal('');
      expect(tick.getAttribute('data-full-label')).to.equal('');
      expect(tick.hasAttribute('role'), 'an intentionally blank category is not an unnamed image').to.equal(false);
      expect(tick.hasAttribute('aria-label')).to.equal(false);
    }
    await expect(el).to.be.accessible();
    expect(blanked.map(tick => accessibleName(tick))).to.deep.equal(labels.map(() => ''));

    el.axisLabelText = undefined;
    el.barX = undefined;
    await el.updateComplete;
    const restored = categoryAxisLabels(el);
    expect(restored.map(tick => tick.textContent), 'each fit restarts from the full source label').to.deep.equal(labels);
    expect(restored.every(tick => !tick.hasAttribute('aria-label')), 'full text no longer needs a separate name').to.equal(true);
    expect(restored.every(tick => !tick.hasAttribute('role')), 'full text returns to native SVG text semantics').to.equal(true);
    await expect(el).to.be.accessible();
    expect(restored.map(tick => accessibleName(tick))).to.deep.equal(labels);
    for (const tick of restored) {
      expect(tick.getComputedTextLength()).to.be.at.most(Number(tick.getAttribute('data-label-extent')) + 0.5);
      expect(/[\uD800-\uDFFF]/u.test(tick.textContent ?? ''), 'restored supplementary characters remain intact').to.equal(false);
    }
  });

  it('anchors the last category-axis tick toward the plot interior so a long trailing label is not clipped (LTR)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['S1', 'Sep 7', 'September 2026']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    expect(labels.length).to.equal(3);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('S1');
    expect(first.getAttribute('text-anchor')).to.equal('start');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);

    const last = labels[2]!;
    expect(last.textContent).to.equal('September 2026');
    expect(last.getAttribute('text-anchor')).to.equal('end');
    const lastRect = textGeometryBox(last);
    expect(lastRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(lastRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('anchors the first category-axis tick toward the plot interior so a long leading label is not clipped (LTR)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['September 2026', 'Sep 7', 'S3']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('September 2026');
    expect(first.getAttribute('text-anchor')).to.equal('start');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(firstRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('swaps the vulnerable boundary to the first tick under dir="rtl" and still keeps its label on-surface', async () => {
    const el = await mount(html`
      <lr-lite-chart
        dir="rtl"
        type="line"
        style="inline-size: 300px"
        .labels=${['September 2026', 'Sep 7', 'S3']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('September 2026');
    // SVG end anchors left in RTL. The first tick has only the small right padding after the gutter swaps sides.
    expect(first.getAttribute('text-anchor')).to.equal('end');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(firstRect.right).to.be.at.most(svgRect.right + 0.5);

    const last = labels[2]!;
    expect(last.textContent).to.equal('S3');
    expect(last.getAttribute('text-anchor')).to.equal('start');
  });

  it('keeps the last tick anchored inward under dir="rtl" too, even when its own label is long', async () => {
    const el = await mount(html`
      <lr-lite-chart
        dir="rtl"
        type="line"
        style="inline-size: 300px"
        .labels=${['S1', 'Sep 7', 'September 2026']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const last = labels[2]!;
    expect(last.textContent).to.equal('September 2026');
    expect(last.getAttribute('text-anchor')).to.equal('start');
    const lastRect = textGeometryBox(last);
    expect(lastRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(lastRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('keeps interior category-axis ticks centered while only the two boundary ticks anchor inward', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['A', 'B', 'C', 'D', 'E']}
        .datasets=${[{ label: 'Visits', data: [1, 2, 3, 4, 5] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    expect(labels.length).to.equal(5);
    expect(labels[0]!.getAttribute('text-anchor')).to.equal('start');
    expect(labels[4]!.getAttribute('text-anchor')).to.equal('end');
    for (const index of [1, 2, 3]) {
      expect(labels[index]!.getAttribute('text-anchor')).to.equal('middle');
    }

    const svgRect = svg.getBoundingClientRect();
    const middle = labels[2]!;
    const expectedCenterX = svgRect.left + Number(middle.getAttribute('x'));
    const middleRect = textGeometryBox(middle);
    const actualCenterX = (middleRect.left + middleRect.right) / 2;
    expect(Math.abs(actualCenterX - expectedCenterX)).to.be.at.most(1);
  });
});

describe('appendData', () => {
  const chart = (): Promise<LyraLiteChart> =>
    mount(html`<lr-lite-chart .labels=${[...BAR_LABELS]} .datasets=${BAR_DATASETS.map((d) => ({ ...d, data: [...d.data] }))}></lr-lite-chart>`);

  it('appends one category across every series', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Mon', 'Tue', 'Wed', 'Thu']);
    expect(el.datasets.map((s) => s.data)).to.deep.equal([[1, 2, 3, 7], [4, 5, 6, 8]]);
  });

  it('null-fills a series with no supplied value rather than shifting alignment', async () => {
    const el = await chart();
    el.appendData('Thu', [7]);
    await el.updateComplete;
    expect(el.datasets[1]!.data).to.deep.equal([4, 5, 6, null]);
  });

  it('keeps only the newest categories when maxPoints is set', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8], 2);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Wed', 'Thu']);
    expect(el.datasets.map((s) => s.data)).to.deep.equal([[3, 7], [6, 8]]);
  });

  it('treats a non-finite maxPoints as unbounded', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8], Number.NaN);
    await el.updateComplete;
    expect(el.labels).to.have.lengthOf(4);
  });
});

describe('exportData', () => {
  const chart = (): Promise<LyraLiteChart> =>
    mount(html`<lr-lite-chart .labels=${[...BAR_LABELS]} .datasets=${BAR_DATASETS.map((d) => ({ ...d, data: [...d.data] }))}></lr-lite-chart>`);

  it('emits CSV with a header row and CRLF line endings', async () => {
    const el = await chart();
    const csv = el.exportData('csv');
    expect(csv.split('\r\n')).to.deep.equal(['label,A,B', 'Mon,1,4', 'Tue,2,5', 'Wed,3,6']);
  });

  it('escapes fields that would otherwise break the CSV grid', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Q1, 2026']}
      .datasets=${[{ label: 'Say "hi"', data: [1] }]}
    ></lr-lite-chart>`);
    const csv = el.exportData('csv');
    expect(csv).to.include('"Q1, 2026"');
    expect(csv).to.include('"Say ""hi"""');
  });

  it('leaves a gap empty rather than writing undefined', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Mon', 'Tue']}
      .datasets=${[{ label: 'A', data: [1] }]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n').at(-1)).to.equal('Tue,');
  });

  it('exports data beyond the final label with an empty aligned label cell', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Only label']}
      .datasets=${[{ label: 'A', data: [1, 2] }]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n')).to.deep.equal([
      'label,A',
      'Only label,1',
      ',2',
    ]);
  });

  it('keeps ragged and malformed series cells on their canonical record rows', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Only label']}
      .datasets=${[
        { label: 'A', data: [1, Number.NaN, 3] },
        { label: 'B', data: [null, 2] },
        { label: 'C', data: [Number.POSITIVE_INFINITY, null, 30, 40] },
      ]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n')).to.deep.equal([
      'label,A,B,C',
      'Only label,1,,',
      ',,2,',
      ',3,,30',
      ',,,40',
    ]);
  });

  it('serializes the rendered SVG for the svg format', async () => {
    const el = await chart();
    const svg = el.exportData('svg');
    expect(svg.startsWith('<svg')).to.be.true;
    expect(svg).to.include('viewBox');
  });

  it('returns an empty string for the svg format when the owner realm has no XMLSerializer constructor', async () => {
    const el = await chart();
    const descriptor = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    try {
      Object.defineProperty(window, 'XMLSerializer', { configurable: true, value: undefined });
      expect(el.exportData('svg')).to.equal('');
    } finally {
      if (descriptor) Object.defineProperty(window, 'XMLSerializer', descriptor);
      else Reflect.deleteProperty(window, 'XMLSerializer');
    }
  });

  it('serializes SVG with the current owner-document realm after adoption', async () => {
    const el = await chart();
    el.remove();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow!;
    const ambientDescriptor = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    const ownerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'XMLSerializer');
    const OwnerXMLSerializer = frameWindow.XMLSerializer;
    let ambientConstructions = 0;
    let ownerConstructions = 0;

    try {
      Object.defineProperty(window, 'XMLSerializer', {
        configurable: true,
        value: class AmbientSerializerTrap {
          constructor() {
            ambientConstructions += 1;
            throw new Error('ambient serializer must not handle an adopted chart');
          }
        },
      });
      Object.defineProperty(frameWindow, 'XMLSerializer', {
        configurable: true,
        value: class OwnerSerializer extends OwnerXMLSerializer {
          constructor() {
            super();
            ownerConstructions += 1;
          }
        },
      });
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
      await el.updateComplete;

      const exported = el.exportData('svg');
      expect(exported.startsWith('<svg')).to.be.true;
      expect(exported).to.include('viewBox');
      expect(ownerConstructions).to.equal(1);
      expect(ambientConstructions).to.equal(0);
    } finally {
      el.remove();
      if (ambientDescriptor) Object.defineProperty(window, 'XMLSerializer', ambientDescriptor);
      else Reflect.deleteProperty(window, 'XMLSerializer');
      if (ownerDescriptor) Object.defineProperty(frameWindow, 'XMLSerializer', ownerDescriptor);
      else Reflect.deleteProperty(frameWindow, 'XMLSerializer');
      frame.remove();
    }
  });
});

describe('scale-type="logarithmic"', () => {
  const build = async (scale: string, type: string, data: (number | null)[]) => {
    const el = (await fixture(html`<lr-lite-chart
      type=${type}
      scale-type=${scale}
      style="inline-size: 600px; block-size: 300px"
      .labels=${data.map((_, index) => `p${index}`)}
      .datasets=${[{ label: 'series', data }]}
    ></lr-lite-chart>`)) as LyraLiteChart;
    await el.updateComplete;
    // Wait for a nonzero ResizeObserver measurement. Fixed task counts can leave zero bars under load.
    await waitUntil(() => {
      const chart = el as unknown as { plotWidth: number; plotHeight: number };
      return (
        !el.ownerDocument.defaultView?.ResizeObserver ||
        (chart.plotWidth > 0 && chart.plotHeight > 0)
      );
    }, 'lite-chart plot box measured');
    await el.updateComplete;
    return el;
  };

  const barTops = (el: LyraLiteChart) =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]')).map((bar) =>
      Number.parseFloat(bar.getAttribute('y') ?? 'NaN')
    );

  const gapsOf = (ys: number[]) => ys.slice(1).map((y, index) => ys[index]! - y);

  it('leaves the linear default crushing the low decades, as before', async () => {
    const el = await build('linear', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    expect(el.scaleType, 'unset default').to.equal('linear');
    const gaps = gapsOf(barTops(el));
    // Use the linear scale's compressed low values as the comparison for log mode.
    expect(gaps.at(-1)!, 'the top decade dominates').to.be.greaterThan(gaps[0]! * 20);
  });

  it('gives every decade the same height on a logarithmic axis', async () => {
    const el = await build('logarithmic', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    expect(el.scaleType).to.equal('logarithmic');
    const gaps = gapsOf(barTops(el));
    expect(gaps).to.have.length(3);
    for (const gap of gaps) {
      expect(gap, 'each decade occupies comparable height').to.be.closeTo(gaps[0]!, 2);
    }
  });

  it('spans the data decades rather than collapsing onto one', async () => {
    // The default linear floor is zero. Using the smallest positive datum preserves all three log decades.
    const el = await build('logarithmic', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    const ys = barTops(el);
    const distinct = new Set(ys.map((y) => Math.round(y)));
    expect(distinct.size, 'every value gets its own height').to.equal(4);
  });

  it('keeps geometry finite for non-positive values, which have no logarithm', async () => {
    const el = await build('logarithmic', 'bar', [0, -5, 10, 100]);
    await aTimeout(0);
    expect(
      barTops(el).every((y) => Number.isFinite(y)),
      'log(0)/log(-5) never reach the SVG as -Infinity'
    ).to.be.true;
  });

  it('uses finite baseline geometry when the complete logarithmic domain is non-positive', async () => {
    const el = await build('logarithmic', 'bar', [-100, -10, -1]);
    await aTimeout(0);
    const bars = Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]'));
    const geometry = bars.flatMap((bar) => [
      Number.parseFloat(bar.getAttribute('y') ?? 'NaN'),
      Number.parseFloat(bar.getAttribute('height') ?? 'NaN'),
    ]);
    expect(bars).to.have.length(3);
    expect(geometry.every(Number.isFinite)).to.be.true;
    expect(geometry.every((value) => value >= 0)).to.be.true;
  });

  it('applies to line series and their gridlines, not only bars', async () => {
    // A log axis whose lines or gridlines stayed linear would be actively misleading.
    const el = await build('logarithmic', 'line', [1, 10, 100, 1000]);
    await aTimeout(0);
    const cys = Array.from(el.shadowRoot!.querySelectorAll('[part="point"]')).map((point) =>
      Number.parseFloat(point.getAttribute('cy') ?? 'NaN')
    );
    expect(cys, 'points render').to.have.length(4);
    for (const gap of gapsOf(cys)) {
      expect(gap, 'lines follow the same decades as bars').to.be.closeTo(gapsOf(cys)[0]!, 2);
    }
    const gridYs = Array.from(el.shadowRoot!.querySelectorAll('[part="grid-line"]')).map((line) =>
      Number.parseFloat(line.getAttribute('y1') ?? 'NaN')
    );
    expect(gridYs.length, 'gridlines render').to.be.greaterThan(1);
    expect(gridYs.every((y) => Number.isFinite(y)), 'no NaN gridline geometry').to.be.true;
  });
});

describe('axis band and empty legend layout compaction', () => {
  it('collapses the left value-axis gutter when all y-axis tick labels are suppressed', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="bar"
      style="inline-size: 360px; block-size: 200px"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Sales', data: [10, 20] }]}
      .formatter=${({ axis, value }: { axis?: string; value: number }) => (axis === 'y' ? '' : String(value))}
    ></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="grid-line"]') !== null);
    const grid = el.shadowRoot!.querySelector<SVGLineElement>('[part="grid-line"]')!;
    expect(Number.parseFloat(grid.getAttribute('x1') ?? 'NaN')).to.equal(8);
  });

  it('does not reserve phantom title or tick bands for blank labels and prepared series without calendar ticks', async () => {
    const prepared = await prepareLyraSeriesData([{
      id: 's0',
      label: 'Throughput',
      input: {
        revision: 'r1',
        count: 3,
        read: () => [{ x: 0, y: 10 }, { x: 1, y: 15 }, { x: 2, y: 20 }],
      },
    }]);
    const baseline = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      style="inline-size: 360px; block-size: 200px"
      .preparedData=${prepared}
    ></lr-lite-chart>`);
    const blankTitled = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      x-label="   "
      y-label="   "
      style="inline-size: 360px; block-size: 200px"
      .preparedData=${prepared}
    ></lr-lite-chart>`);
    await waitUntil(() => baseline.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 0 && blankTitled.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 0);
    const gridBottom = (chartEl: LyraLiteChart) => Math.max(
      ...Array.from(chartEl.shadowRoot!.querySelectorAll('[part="grid-line"]'), (l) => Number.parseFloat(l.getAttribute('y1') ?? '0')),
    );
    expect(gridBottom(blankTitled)).to.equal(gridBottom(baseline));
    // Bottom band collapses to the compact 10px edge padding instead of reserving 30px for missing ticks.
    expect(200 - gridBottom(baseline)).to.be.at.most(14);
  });

  it('does not reserve title bands on scatter charts when x-label and y-label are whitespace', async () => {
    const plain = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="scatter"
      style="inline-size: 360px; block-size: 200px"
      .datasets=${[{ label: 'Pts', data: [], points: [{ x: 1, y: 2 }, { x: 4, y: 8 }] }]}
    ></lr-lite-chart>`);
    const blank = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="scatter"
      x-label="   "
      y-label="   "
      style="inline-size: 360px; block-size: 200px"
      .datasets=${[{ label: 'Pts', data: [], points: [{ x: 1, y: 2 }, { x: 4, y: 8 }] }]}
    ></lr-lite-chart>`);
    await waitUntil(() => plain.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 0 && blank.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 0);
    const plainGrid = plain.shadowRoot!.querySelector('[part="grid-line"]')!;
    const blankGrid = blank.shadowRoot!.querySelector('[part="grid-line"]')!;
    expect(blankGrid.getAttribute('x1')).to.equal(plainGrid.getAttribute('x1'));
    expect(blankGrid.getAttribute('y1')).to.equal(plainGrid.getAttribute('y1'));
  });

  it('omits [part="legend"] and data-legend-position when with-legend has zero renderable items', async () => {
    const emptyBar = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="bar"
      with-legend
      legend-position="bottom"
      .labels=${['A']}
      .datasets=${[]}
    ></lr-lite-chart>`);
    await emptyBar.updateComplete;
    expect(emptyBar.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
    expect(emptyBar.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-legend-position')).to.equal(false);

    const emptyPie = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="pie"
      with-legend
      legend-position="right"
      .labels=${[]}
      .datasets=${[{ label: 'Share', data: [] }]}
    ></lr-lite-chart>`);
    await emptyPie.updateComplete;
    expect(emptyPie.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
    expect(emptyPie.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-legend-position')).to.equal(false);
  });
});
