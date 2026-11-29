import { expect, fixture, html, waitUntil } from '@open-wc/testing';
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
