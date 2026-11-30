import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { sendMouse } from '@web/test-runner-commands';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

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
