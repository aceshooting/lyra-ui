import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tile-map.js';
import type { LyraTileMap } from '../../lr-tile-map.js';

describe('lr-tile-map hostile custom tiles', () => {
  it('places no squares from a revoked custom grid and recovers once a readable grid arrives', async () => {
    const { proxy, revoke } = Proxy.revocable({ A: [0, 0] }, {});
    revoke();
    const map = await fixture<LyraTileMap>(html`<lr-tile-map with-data-table .regions=${[{ code: 'A', label: 'Alpha', value: 3 }]}></lr-tile-map>`);
    expect(() => { map.tiles = proxy as never; }).not.to.throw();
    await map.updateComplete;
    expect(map.shadowRoot!.querySelectorAll('[part="tile"]').length).to.equal(0);
    map.tiles = { A: [0, 0], B: [1, 0] };
    await map.updateComplete;
    expect(map.shadowRoot!.querySelectorAll('[part="tile"]').length).to.equal(2);
  });
});
