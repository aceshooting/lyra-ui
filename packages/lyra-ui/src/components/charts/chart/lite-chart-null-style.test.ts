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
