import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTileMap } from '../../lr-tile-map.js';
import '../../lr-tile-map.js';

describe('<lr-tile-map> RTL qualification', () => {
  it('renders legend, table, and region tiles cleanly under dir="rtl"', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 480px">
        <lr-tile-map
          label="Regional change"
          value-label="Change"
          with-data-table
          .regions=${[
            { code: 'FR', value: 12 },
            { code: 'DE', value: 8 },
            { code: 'LU', value: 19 },
          ]}
        ></lr-tile-map>
      </div>
    `);
    const map = wrap.querySelector<LyraTileMap>('lr-tile-map')!;
    await map.updateComplete;

    expect(getComputedStyle(map).direction).to.equal('rtl');
    expect(map.shadowRoot!.querySelectorAll('[data-code]').length).to.be.at.least(3);
    expect(map.shadowRoot!.querySelector('[data-code="FR"]') !== null).to.equal(true);
    expect(map.shadowRoot!.querySelectorAll('tbody tr').length).to.equal(3);
    expect(map.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);
  });
});
