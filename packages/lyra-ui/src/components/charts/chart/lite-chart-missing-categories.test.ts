import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

// Grouped charts import this on first use; loading it here keeps a slow host out of the waits below.
before(async () => { await import('./chart-sync.js'); });

for (const type of ['bar', 'line'] as const) {
  it(`navigates one missing ${type} category and preserves observed zeros and series gaps`, async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" .type=${type}
      null-style="gap-mark" with-data-table .labels=${['First', 'Empty', 'Zero', 'Empty']}
      .datasets=${[{ label: 'A', data: [4, null, 0, null] }, { label: 'B', data: [null, null, null, 7] }]}>
    </lr-lite-chart>`);
    const root = chart.shadowRoot!;
    const category = () => root.querySelector<SVGRectElement>('[part="category-gap"]');
    expect(category() === null).to.equal(true);
    chart.missingCategories = ['Empty', 1, 2, 3, -1, 25];
    chart.strings = { noData: 'Unobserved' };
    await chart.updateComplete;
    expect(root.querySelectorAll('[part="category-gap"]').length).to.equal(1);
    expect(category()!.getAttribute('aria-label')).to.include('Empty');
    expect(category()!.querySelector('title')?.textContent).to.include('Unobserved');
    expect(root.querySelectorAll('[part="gap-mark"][data-index="1"]').length).to.equal(0);
    expect(root.querySelectorAll('[part="gap-mark"]').length).to.equal(3);
    const row = root.querySelectorAll('tbody tr')[1]!;
    expect(row.querySelectorAll('td').length).to.equal(1);
    expect(row.querySelector('td')?.colSpan).to.equal(2);
    expect(row.querySelector('td')?.textContent).to.equal('Unobserved');
    expect(root.querySelectorAll('tbody tr')[2]!.querySelector('td')?.textContent).to.equal('0');
    let activated = 0;
    chart.addEventListener('lr-datum-activate', () => { activated++; });
    await focusByKeyboard(root.querySelector<SVGGraphicsElement>('[data-mark-index="0"]')!);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement === category());
    await sendKeys({ press: 'Enter' });
    expect(activated).to.equal(0);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement?.getAttribute('data-index') === '2');
    chart.missingCategories = [];
    await chart.updateComplete;
    expect(category() === null).to.equal(true);
    expect(root.querySelectorAll('[part="gap-mark"][data-index="1"]').length).to.equal(2);
  });
}

it('uses the prepared category ID and observation count when displaying a missing aggregate', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" with-data-table with-legend
    .formatter=${(context: { value: number; surface: string }) => context.surface === 'legend' ? String(context.value) : undefined}
    .missingCategories=${['absent', 'observed', 'Unspecified']}
    .preparedData=${{ kind: 'categories', revision: 'r', aggregation: 'host-defined',
      counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
      categories: [{ id: 'absent', label: 'Empty' }, { id: 'observed', label: 'Zero' }, { id: 'other', label: 'Unspecified' }],
      categoryCounts: [0, 1, 0], series: [{ id: 'a', label: 'Aggregate', values: [900, 0, 0] }] }}>
  </lr-lite-chart>`);
  const root = chart.shadowRoot!;
  expect([...root.querySelectorAll('[part="bar"]')].map(mark => mark.getAttribute('data-index'))).to.deep.equal(['1', '2']);
  expect(root.querySelector('[part="category-gap"]')?.getAttribute('data-index')).to.equal('0');
  expect([...root.querySelectorAll('tbody td')].map(cell => cell.textContent)).to.deep.equal(['No data', '0', '0']);
  expect(root.querySelector('[part="legend-text"]')?.textContent).to.equal('0');
  expect(chart.exportData('csv')).to.include('Empty,900');
  chart.missingCategories = [];
  await chart.updateComplete;
  expect(root.querySelector('[part="legend-text"]')?.textContent).to.equal('900');
});

it('publishes one localized missing row when a peer navigates to an explicitly absent category', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lite-chart layout="scroll" sync-group="sparse-data" .labels=${['A', 'B']}
      .datasets=${[{ label: 'Count', data: [1, 3] }]}></lr-lite-chart>
    <lr-lite-chart layout="scroll" sync-group="sparse-data" .labels=${['B', 'A']} null-style="gap-mark"
      .missingCategories=${['A']} .strings=${{ noData: 'Unobserved' }}
      .datasets=${[{ label: 'Count', data: [1, null] }, { label: 'Other', data: [0, null] }]}>
    </lr-lite-chart></div>`);
  const [owner, peer] = [...wrapper.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
  const a = owner!.shadowRoot!;
  const b = peer!.shadowRoot!;
  await waitUntil(() => !a.querySelector('[part="bar"] title') && !b.querySelector('[part="category-gap"] title'));
  await focusByKeyboard(a.querySelector<SVGGraphicsElement>('[part="bar"]')!);
  await waitUntil(() => b.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Unobserved') === true);
  expect([...b.querySelectorAll('[part="sync-tooltip"] bdi')].map(node => node.textContent)).to.deep.equal(['A', 'Unobserved']);
  expect(b.activeElement === null).to.equal(true);
});

for (const type of ['bar', 'line'] as const) {
  it(`names an explicitly missing unlabeled ${type} category by its original position`, async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" type=${type} with-data-table
      .labels=${['', 'Present']} .missingCategories=${[0]}
      .datasets=${[{ label: 'Count', data: [null, 8] }]} .strings=${{ noData: 'Unmeasured' }}></lr-lite-chart>`);
    const root = chart.shadowRoot!;
    const gap = root.querySelector<SVGRectElement>('[part="category-gap"]')!;
    expect(gap.getAttribute('aria-label')).to.include('1').and.include('Unmeasured');
    expect(root.querySelector('tbody th')?.textContent?.trim()).to.equal('1');
    expect(root.querySelector('tbody td')?.textContent?.trim()).to.equal('Unmeasured');
    await focusByKeyboard(gap);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement?.getAttribute('data-index') === '1');
  });
}
