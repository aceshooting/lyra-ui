import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraLiteChart } from './lite-chart.class.js';

for (const type of ['bar', 'line']) {
  it(`distinguishes missing ${type} values from zero in the plot and accessible data`, async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" .type=${type}
      skip-zero with-data-table .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Sales', data: [0, null, 2] }]}></lr-lite-chart>`);
    const root = chart.shadowRoot!;
    const gaps = () => root.querySelectorAll<SVGRectElement>('[part="gap-mark"]');
    await waitUntil(() => !!root.querySelector('[part="bar"],[part="point"]'));
    expect(gaps().length).equal(0);
    chart.nullStyle = 'gap-mark';
    chart.style.setProperty('--lr-lite-chart-gap-color', 'rgb(24, 48, 72)');
    await chart.updateComplete;
    expect(gaps().length).equal(1);
    const gap = gaps()[0]!;
    expect(gap.dataset['index']).equal('1');
    expect(gap.getBBox().height).greaterThan(0);
    expect(getComputedStyle(gap).fill).equal('rgb(24, 48, 72)');
    expect(gap.getAttribute('aria-label')).contains('No data');
    try {
      await hoverUntilMatched(gap, 'hover the missing observation');
      expect(gap.querySelector('title')?.textContent).contains('Feb');
    } finally {
      await resetMouse();
    }
    expect(gap.hasAttribute('tabindex')).equal(false);
    expect([...root.querySelectorAll('tbody td')].map(td => td.textContent?.trim())).deep.equal(['0', 'No data', '2']);
    chart.strings = { noData: 'Missing observation' };
    await chart.updateComplete;
    expect(gaps()[0]!.querySelector('title')?.textContent).contains('Missing observation');
    expect(root.querySelectorAll('tbody td')[1]?.textContent).contains('Missing observation');
  });
}

it('shows the synchronized tooltip over an all-null category and honors series overrides', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" sync-group="missing-values"
    null-style="gap-mark" .labels=${['February']}
    .datasets=${[{ label: 'Sales', data: [null] }, { label: 'Orders', data: [null], nullStyle: 'skip' }]}
  ></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => !!root.querySelector('[part="gap-mark"]') && !root.querySelector('[part="gap-mark"] title'));
  const gaps = root.querySelectorAll<SVGRectElement>('[part="gap-mark"]');
  expect(gaps.length).equal(1);
  let activations = 0;
  chart.addEventListener('lr-datum-activate', () => { activations++; });
  try {
    await hoverUntilMatched(gaps[0]!, 'hover the all-null category');
    await waitUntil(() => root.querySelector('[part="sync-tooltip"]')?.textContent?.includes('No data') === true);
    gaps[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(activations).equal(0);
  } finally {
    await resetMouse();
  }
});

it('includes the peer’s missing series and band context when synchronizing a measured category', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lite-chart layout="scroll" sync-group="mixed-observations"
      .labels=${['Mar', 'Feb']} .datasets=${[{ label: 'Weekly', data: [1, 2] }]}></lr-lite-chart>
    <lr-lite-chart layout="scroll" sync-group="mixed-observations" null-style="gap-mark"
      .labels=${['Feb', 'Mar']} .datasets=${[{ label: '', data: [null, 8] }, { label: 'Confirmation', data: [9, 10] }]}
      .categoryBands=${[{ start: 0, end: 0, label: 'Manual audit' }]}
      .strings=${{ noData: 'Unmeasured', chartSeriesLabel: 'Unnamed records' }}></lr-lite-chart>
  </div>`);
  const [owner, recipient] = wrapper.querySelectorAll<LyraLiteChart>('lr-lite-chart');
  const source = owner!.shadowRoot!;
  const target = recipient!.shadowRoot!;
  await waitUntil(() => source.querySelectorAll('[part="bar"]').length === 2 &&
    source.querySelectorAll('[part="bar"] title').length === 0 &&
    target.querySelectorAll('[part="gap-mark"]').length === 1 &&
    target.querySelectorAll('[part="bar"] title').length === 0);
  try {
    await hoverUntilMatched(source.querySelector<SVGRectElement>('[part="bar"][data-index="1"]')!, 'hover the February observation');
    const tooltip = () => target.querySelector('[part="sync-tooltip"]')?.textContent ?? '';
    await waitUntil(() => tooltip().includes('Manual audit'));
    expect(tooltip()).to.include('Confirmation');
    expect(tooltip()).to.include('9');
    expect(tooltip()).to.include('Unnamed records');
    expect(tooltip()).to.include('Unmeasured');
    expect(target.querySelectorAll('[part="sync-crosshair"]')).to.have.length(1);
    recipient!.withoutTooltip = true;
    await waitUntil(() => !tooltip() && target.querySelectorAll('[part="sync-crosshair"]').length === 1);
  } finally {
    await resetMouse();
  }
});

it('matches a peer to its first duplicate category even when that observation is missing', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lite-chart layout="scroll" sync-group="duplicate-observation"
      .labels=${['Mar', 'Feb']} .datasets=${[{ label: 'Weekly', data: [1, 2] }]}></lr-lite-chart>
    <lr-lite-chart layout="scroll" sync-group="duplicate-observation" null-style="gap-mark"
      .labels=${['Feb', 'Mar', 'Feb']} .datasets=${[{ label: 'Peer', data: [null, 8, 99] }]}
      .strings=${{ noData: 'Unmeasured' }}></lr-lite-chart>
  </div>`);
  const [owner, recipient] = wrapper.querySelectorAll<LyraLiteChart>('lr-lite-chart');
  const source = owner!.shadowRoot!;
  const target = recipient!.shadowRoot!;
  const tooltip = () => target.querySelector('[part="sync-tooltip"]')?.textContent ?? '';
  await waitUntil(() => source.querySelectorAll('[part="bar"]').length === 2 &&
    source.querySelectorAll('[part="bar"] title').length === 0 &&
    target.querySelectorAll('[part="gap-mark"]').length === 1);
  try {
    await hoverUntilMatched(source.querySelector<SVGRectElement>('[part="bar"][data-index="1"]')!, 'hover the duplicate peer label');
    await waitUntil(() => tooltip().includes('Unmeasured'));
    expect(tooltip()).not.to.include('99');
    recipient!.datasets = [{ label: 'Peer', data: [42, 8, 99] }];
    await waitUntil(() => tooltip().includes('42'));
    expect(tooltip()).not.to.include('Unmeasured');
    expect(tooltip()).not.to.include('99');
  } finally {
    await resetMouse();
  }
});
