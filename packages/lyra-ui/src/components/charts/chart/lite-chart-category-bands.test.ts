import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

it('aligns an inclusive category strip with its bars and names a patterned background range', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart style="width: 480px"
    .labels=${['Winter', 'Spring', 'Summer']} .datasets=${[{ label: 'Days', data: [3, 4, 5] }]}
    .barGapRatio=${0}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  chart.style.setProperty('--lr-chart-category-band-fill', 'rgb(21, 42, 63)');
  await waitUntil(() => !!root.querySelector('[part="bar"]'));
  expect(root.querySelectorAll('[part="category-band"]').length).to.equal(0);
  chart.categoryBands = [
    { start: 'Spring', end: 2, placement: 'strip', label: 'Open' },
    { start: 0, end: 0, label: 'Closed', accessibleLabel: 'Closed in winter', pattern: 'diagonal', fill: 'var(--lr-color-brand)' },
    { start: 'Absent', end: 2, label: 'Invalid' },
  ];
  await chart.updateComplete;
  const bands = root.querySelectorAll('[part="category-band"]');
  expect(bands.length).to.equal(2);
  expect(bands[1]!.getAttribute('aria-label')).to.equal('Closed in winter');
  expect(bands[1]!.querySelector('[part="category-band-label"]')?.textContent).to.equal('Closed');
  const fills = root.querySelectorAll<SVGRectElement>('[part="category-band-fill"]');
  const bars = root.querySelectorAll<SVGRectElement>('[part="bar"]');
  expect(fills[0]!.getBBox().x).to.be.closeTo(bars[1]!.getBBox().x, 0.01);
  expect(fills[0]!.getBBox().width).to.be.closeTo(bars[1]!.getBBox().width * 2, 0.01);
  expect(fills[0]!.getBBox().y + fills[0]!.getBBox().height).to.be.at.most(fills[1]!.getBBox().y);
  expect(fills[1]!.getAttribute('fill')).to.match(/^url\(#/);
  expect(getComputedStyle(fills[0]!).fill).to.equal('rgb(21, 42, 63)');
  chart.categoryBands = [];
  await chart.updateComplete;
  expect(root.querySelectorAll('[part="category-band"]').length).to.equal(0);
});

it('aligns line bands with the plotted category lane after a direction or alignment change', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" dir="rtl" style="width: 400px"
    .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Days', data: [2, 1, 3] }]}
    .categoryBands=${[{ start: 1, end: 1, label: 'Middle' }]}></lr-lite-chart>`);
  await waitUntil(() => !!chart.shadowRoot!.querySelector('[part="point"]'));
  for (const alignment of ['edge', 'band'] as const) {
    chart.categoryAlignment = alignment;
    chart.dir = alignment === 'edge' ? 'rtl' : 'ltr';
    await chart.updateComplete;
    const box = chart.shadowRoot!.querySelector<SVGRectElement>('[part="category-band-fill"]')!.getBBox();
    const points = chart.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]');
    const xs = Array.from(points, point => point.cx.baseVal.value);
    expect(box.x).to.be.closeTo((xs[0]! + xs[1]!) / 2, 0.01);
    expect(box.x + box.width).to.be.closeTo((xs[1]! + xs[2]!) / 2, 0.01);
  }
});

it('exposes boundary-only bands and their descriptions in pointer and keyboard readouts', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" .labels=${['A', 'B']}
    .datasets=${[{ label: 'Visits', data: [2, 3] }]} .categoryBands=${[
      { start: 0, end: 0, label: 'Source', accessibleLabel: 'Manual count', labelVisible: false, fill: 'none', edge: 'dashed' },
      { start: 0, end: 1, label: 'Survey period', labelVisible: false, edge: 'dotted' },
      { start: 1, end: 1, label: 'Recorded', edge: 'solid' },
      { start: 0, end: 0, labelVisible: false },
    ]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const bands = root.querySelectorAll('[part="category-band"]');
  expect(bands.length).to.equal(3);
  expect(bands[0]!.getAttribute('aria-label')).to.equal('Manual count');
  expect(bands[0]!.querySelectorAll('[part="category-band-label"]').length).to.equal(0);
  expect(bands[1]!.querySelectorAll('[part="category-band-label"]').length).to.equal(0);
  expect(getComputedStyle(bands[0]!.querySelector('[part="category-band-fill"]')!).fill).to.equal('none');
  for (const [index, dash] of ['4, 3', '1, 3', 'none'].entries()) {
    const edge = bands[index]!.querySelector('[part="category-band-edge"]')!;
    expect(getComputedStyle(edge).strokeDasharray.replaceAll('px', '')).to.equal(dash);
  }
  const bar = root.querySelector<SVGGraphicsElement>('[part="bar"]')!;
  expect(bar.querySelector('title')?.textContent).to.include('Manual count');
  expect(bar.getAttribute('aria-label')).to.include('Survey period');
  expect(bar.getAttribute('aria-label')).not.to.include('Recorded');
  expect(bands[0]!.querySelector('title')?.textContent).to.equal('Manual count');
  let clicks = 0;
  chart.addEventListener('lr-datum-activate', () => { clicks++; });
  bar.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(clicks).to.equal(1);
  chart.syncGroup = 'category-band-keyboard';
  await waitUntil(() => !bar.querySelector('title'));
  expect(root.querySelectorAll('[part="category-band"] > title').length).to.equal(0);
  await focusByKeyboard(bar);
  await waitUntil(() => root.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Manual count') === true);
});

it('synchronizes from a boundary-only strip over a category without data and keeps the peer mark clickable', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lite-chart layout="scroll" sync-group="source-periods" .labels=${['Winter', 'Spring']}
      .datasets=${[{ label: 'First', data: [null, 4] }]}
      .categoryBands=${[{ start: 0, end: 0, label: 'Manual readings', labelVisible: false, placement: 'strip', edge: 'dotted', fill: 'none' }]}>
    </lr-lite-chart>
    <lr-lite-chart layout="scroll" sync-group="source-periods" .labels=${['Spring', 'Winter']}
      .datasets=${[{ label: 'Second', data: [3, 9] }]}
      .categoryBands=${[{ start: 1, end: 1, label: 'Peer source', labelVisible: false, edge: 'dashed', fill: 'none' }]}>
    </lr-lite-chart></div>`);
  const [owner, peer] = [...wrapper.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
  const a = owner!.shadowRoot!;
  const b = peer!.shadowRoot!;
  await waitUntil(() => !a.querySelector('[part="bar"] title') && !b.querySelector('[part="bar"] title'));
  const strip = a.querySelector('[part="category-band-fill"]')!;
  try {
    await hoverUntilMatched(strip, 'hover the unpainted strip interior');
    await waitUntil(() => a.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Manual readings') === true);
    await waitUntil(() => b.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Peer source') === true);
    expect(b.querySelector('[part="sync-tooltip"]')?.textContent).to.include('9');
    const bar = b.querySelector<SVGGraphicsElement>('[part="bar"][data-index="1"]')!;
    await hoverUntilMatched(bar, 'the bar receives the pointer through the boundary overlay');
    let selected = -1;
    peer!.addEventListener('lr-point-activate', event => { selected = event.detail.index; });
    const box = bar.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)] });
    expect(selected).to.equal(1);
  } finally {
    await resetMouse();
  }
});

for (const dir of ['ltr', 'rtl']) {
  it(`keeps first and last category labels intact inside the plot in ${dir}`, async () => {
    const labels = Array.from({ length: 12 }, (_, index) => String(index + 1));
    const firstLabel = dir === 'rtl' ? 'قياس الشهور' : '計測期間';
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart dir=${dir} style="inline-size: 240px"
      .labels=${labels} .datasets=${[{ label: 'Visits', data: labels.map(Number) }]}
      .categoryBands=${[
        { start: 0, end: 0, label: firstLabel, placement: 'strip' },
        { start: 11, end: 11, label: 'en cours' },
      ]}></lr-lite-chart>`);
    const root = chart.shadowRoot!;
    await waitUntil(() => root.querySelectorAll('[part="category-band-label"]').length === 2);
    const fills = [...root.querySelectorAll<SVGRectElement>('[part="category-band-fill"]')];
    const left = Math.min(...fills.map(fill => fill.x.baseVal.value));
    const right = Math.max(...fills.map(fill => fill.x.baseVal.value + fill.width.baseVal.value));
    const texts = [...root.querySelectorAll<SVGTextElement>('[part="category-band-label"]')];
    expect(texts.map(text => text.textContent)).to.deep.equal([firstLabel, 'en cours']);
    for (const [index, text] of texts.entries()) {
      const { x, width } = text.getBBox();
      expect(width).to.be.greaterThan(fills[index]!.width.baseVal.value);
      expect(x).to.be.at.least(left - 0.1);
      expect(x + width).to.be.at.most(right + 0.1);
      expect(getComputedStyle(text).clipPath).to.equal('none');
    }
    await expect(chart).to.be.accessible();
  });
}

it('ellipsizes a label wider than the plot and restores it when the chart grows', async () => {
  const full = '👩🏽‍💻'.repeat(16);
  const border = { start: 0, end: 0, label: 'Border', labelVisible: false };
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart dir="rtl" style="inline-size: 150px; --lr-chart-tick-font-size: 16px"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Visits', data: [1, 2] }]}
    .categoryBands=${[border, { start: 1, end: 1, label: full, placement: 'strip' }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const label = () => root.querySelector<SVGTextElement>('[part="category-band-label"]');
  await waitUntil(() => label()?.textContent?.endsWith('…') === true);
  expect(label()!.textContent).to.match(/^(?:👩🏽‍💻)+…$/u);
  expect(label()!.parentElement?.getAttribute('aria-label')).to.equal(full);
  expect(label()!.parentElement?.querySelector('title')?.textContent).to.equal(full);
  const visible = label()!.getBBox();
  const fills = [...root.querySelectorAll<SVGRectElement>('[part="category-band-fill"]')];
  const left = Math.min(...fills.map(fill => fill.x.baseVal.value));
  const right = Math.max(...fills.map(fill => fill.x.baseVal.value + fill.width.baseVal.value));
  expect(visible.x).to.be.at.least(left - 0.1);
  expect(visible.x + visible.width).to.be.at.most(right + 0.1);
  chart.style.inlineSize = '960px';
  await waitUntil(() => label()?.textContent === full);
  chart.style.setProperty('--lr-chart-tick-font-size', '80px');
  await waitUntil(() => label()?.textContent?.endsWith('…') === true);
  chart.style.setProperty('--lr-chart-tick-font-size', '16px');
  await waitUntil(() => label()?.textContent === full);
  expect(root.querySelectorAll('[part="category-band-label"]').length).to.equal(1);
});

it('keeps complete emoji when fitting a category-band label without a segmenter', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')!;
  const label = '🙂'.repeat(48);
  Object.defineProperty(Intl, 'Segmenter', { ...descriptor, value: undefined });
  try {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size:200px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'Visits', data: [1, 2] }]}
      .categoryBands=${[{ start: 0, end: 1, label }]}></lr-lite-chart>`);
    const root = chart.shadowRoot!;
    const text = () => root.querySelector('[part="category-band-label"]')?.textContent;
    await waitUntil(() => text()?.endsWith('…') === true);
    expect(text()).to.match(/^(?:🙂)+…$/u);
    expect(root.querySelector('[part="category-band"]')?.getAttribute('aria-label')).to.equal(label);
  } finally {
    Object.defineProperty(Intl, 'Segmenter', descriptor);
  }
});

it('hides an unpaintable band label while preserving its name and restores it when the plot grows', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" bar-width="4"
    style="--lr-chart-tick-font-size: 32px" .labels=${['A', 'B']} .datasets=${[{ label: 'Visits', data: [1, 2] }]}
    .categoryBands=${[{ start: 0, end: 1, label: 'Audit' }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const label = () => root.querySelector<SVGTextElement>('[part="category-band-label"]');
  await waitUntil(() => label()?.getAttribute('visibility') === 'hidden');
  expect(label()!.parentElement?.getAttribute('aria-label')).to.equal('Audit');
  expect(label()!.parentElement?.querySelector('title')?.textContent).to.equal('Audit');

  chart.barWidth = 100;
  await waitUntil(() => label()?.textContent === 'Audit' && !label()?.hasAttribute('visibility'));
  expect(label()!.getBBox().width).to.be.greaterThan(0);
});
