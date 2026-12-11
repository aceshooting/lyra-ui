import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraPivotTable } from '../../src/components/lr-pivot-table.js';

it('serves grouped totals and their headers before hydration, then collapses the same group', async () => {
  const template = html`<lr-pivot-table label="Sales" with-builder
    .data=${[
      { region: 'North', city: 'Oslo', year: 2024, sales: 3 },
      { region: 'North', city: 'Bergen', year: 2025, sales: 7 },
    ]}
    .fields=${[{ id: 'region' }, { id: 'city' }, { id: 'year' }, { id: 'sales' }]}
    .rows=${['region', 'city']} .columns=${['year']}
    .measures=${[{ id: 'revenue', field: 'sales', aggregation: 'sum', label: 'Revenue' }]}
  ></lr-pivot-table>`;
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-pivot-table')!.shadowRoot!;
  const labels = (root: ShadowRoot) => Array.from(root.querySelectorAll('tbody th'), cell => cell.textContent?.trim());
  expect(served.querySelector('table')?.getAttribute('aria-label')).to.equal('Sales');
  expect(labels(served)).to.deep.equal(['North', 'Bergen', 'Oslo', 'Grand total']);
  const totals = [...served.querySelectorAll('tr[part~="row-total"] td')];
  expect(totals.map(cell => cell.textContent?.trim())).to.deep.equal(['3', '7', '10']);
  const headers = totals[0]!.getAttribute('headers')!.split(/\s+/u);
  expect(headers.map(id => served.getElementById(id)?.textContent?.trim())).to.include.members(['Grand total', '2024', 'Revenue']);
  expect(served.querySelector('[data-zone="rows"]')?.textContent).to.include('region');
  const aggregation = served.querySelector<HTMLSelectElement>('[part="aggregation"]')!;
  expect(aggregation.value).to.equal('sum');
  expect([...aggregation.querySelectorAll<HTMLOptionElement>('option[selected]')].map(option => option.value)).to.deep.equal(['sum']);

  const pivot = await ssrFixture<LyraPivotTable>(template);
  const root = pivot.shadowRoot!;
  const control = root.querySelector<HTMLButtonElement>('[part~="toggle"]')!;
  expect(control.getAttribute('aria-expanded')).to.equal('true');
  control.click();
  await pivot.updateComplete;
  expect(control.getAttribute('aria-expanded')).to.equal('false');
  expect(labels(root)).to.deep.equal(['North', 'Grand total']);
  expect(root.querySelector('tr[part~="row-total"] td:last-child')?.textContent?.trim()).to.equal('10');
});
