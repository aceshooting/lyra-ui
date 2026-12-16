import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tile-map.js';
import type { LyraTileMap } from '../../lr-tile-map.js';

it('plots only regions with a readable code and a finite value', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map .regions=${[
    null, 'FR', { code: 5, value: 1 }, { code: 'FRANCE-METROPOLITAN', value: 1 }, { code: 'de', value: Number.NaN },
    { code: 'es', value: '4' }, { code: 'fr', value: 3 }, { code: 'lu', value: 2 },
  ] as unknown as LyraTileMap['regions']}></lr-tile-map>`);
  expect([...map.shadowRoot!.querySelectorAll('[part="tile"][data-valued]')].map(tile => tile.getAttribute('data-code')).sort())
    .to.deep.equal(['FR', 'LU']);
});
