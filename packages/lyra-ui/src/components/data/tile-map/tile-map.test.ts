import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tile-map.js';
import type { LyraTileMap } from '../../lr-tile-map.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

it('renders equal squares, negative values and a localized ranked table without a renderer', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map label="Regional change" value-label="Change"
    .regions=${[{ code: 'fr', value: -7 }, { code: 'LU', value: -2 }]}>
  </lr-tile-map>`);
  const root = map.shadowRoot!;
  const min = root.querySelector<SVGRectElement>('[data-code="FR"]')!;
  const max = root.querySelector<SVGRectElement>('[data-code="LU"]')!;
  expect(min.width.baseVal.value).to.equal(max.height.baseVal.value);
  expect(getComputedStyle(min).fill).not.to.equal(getComputedStyle(max).fill);
  expect(root.querySelector('thead')!.textContent).to.contain('Change');
  expect(root.querySelector('tbody th')!.textContent).to.equal('Luxembourg');
  expect(getComputedStyle(root.querySelector('table')!.parentElement!).position).to.equal('absolute');
  map.withDataTable = true;
  map.valueFormatter = value => `${value} units`;
  await map.updateComplete;
  expect(getComputedStyle(root.querySelector('table')!.parentElement!).position).not.to.equal('absolute');
  expect(root.querySelector('tbody td')!.textContent).to.equal('-2 units');
  expect(root.querySelector('[part="legend"]')!.textContent).to.contain('-7 units');
  await expect(map).to.be.accessible();
});

it('supports world, state and caller-defined positions and preserves rows without a tile', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map layout="world" label="Counts"
    .regions=${[{ code: 'JP', value: 5 }]}>
  </lr-tile-map>`);
  const root = map.shadowRoot!;
  expect(root.querySelector('tbody th')!.textContent).to.equal('Japan');
  map.layout = 'us-states';
  map.regions = [{ code: 'CA', value: 5 }];
  await map.updateComplete;
  expect(root.querySelector('tbody th')!.textContent).to.equal('California');
  map.tiles = { A: [1, 0], B: [1, 0], C: [64, 0] };
  map.regions = [{ code: 'A', label: 'First region', value: 4 }, { code: 'B', value: 3 }, { code: 'C', value: 2 }, { code: 'a', value: 90 }];
  await map.updateComplete;
  expect(root.querySelectorAll('[part="tile"]').length).to.equal(1);
  expect(root.querySelectorAll('tbody tr').length).to.equal(3);
  expect(root.querySelector('tbody th')!.textContent).to.equal('First region');
  expect(root.querySelector('[part="legend"]')!.textContent).not.to.contain('90');
});

it('localizes a region name through the effective locale and preserves a caller name', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map locale="de" label="Bestellungen" value-label="Anzahl"
    .strings=${{ chartTableName: 'Name', noData: 'Keine Daten', chartValueLabel: '{label}: {value}' }}
    .regions=${[{ code: 'DE', value: 12 }, { code: 'LU', value: 3, label: 'Grand-Duché' }]}>
  </lr-tile-map>`);
  const names = [...map.shadowRoot!.querySelectorAll('tbody th')].map(cell => cell.textContent);
  expect(names).to.deep.equal(['Deutschland', 'Grand-Duché']);
});

it('keeps the numeric alternative visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    const map = await fixture<LyraTileMap>(html`<lr-tile-map .regions=${[{ code: 'FR', value: 3 }]}></lr-tile-map>`);
    const table = map.shadowRoot!.querySelector('table')!;
    expect(getComputedStyle(table.parentElement!).position).not.to.equal('absolute');
    expect(table.getBoundingClientRect().width).to.be.greaterThan(1);
  } finally {
    await setForcedColors('none');
  }
});

it('uses the localized empty message, including a host override', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map></lr-tile-map>`);
  expect(map.shadowRoot!.querySelector('p')!.textContent).to.equal('No data');
  map.strings = { noData: 'No regions recorded' };
  await map.updateComplete;
  expect(map.shadowRoot!.querySelector('p')!.textContent).to.equal('No regions recorded');
  await expect(map).to.be.accessible();
});
