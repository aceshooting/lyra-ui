import { expect, fixture, html } from '@open-wc/testing';
import type { LyraRadialBar, LyraRadialBarSegment } from './radial-bar.class.js';
import '../../lr-radial-bar.js';

const legend = (el: LyraRadialBar): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')].map((item) =>
    (item.textContent ?? '').replace(/\s+/g, ' ').trim());

describe('<lr-radial-bar> caller segment input', () => {
  it('skips malformed segments, renders the no-data state for a non-array and names unscaled values without a maximum', async () => {
    const segments = [
      null,
      ['Array', 4],
      { label: 42, value: 3 },
      { label: 'Idle', value: 0 },
      { label: 'Draining', value: -2 },
    ] as unknown as LyraRadialBarSegment[];
    const el = await fixture<LyraRadialBar>(html`<lr-radial-bar label="Queues" with-legend .segments=${segments}></lr-radial-bar>`);
    expect(legend(el)).to.deep.equal(['Idle: 0', 'Draining: -2']);
    expect(el.shadowRoot!.querySelectorAll('[part~="arc"]')).to.have.length(0);
    await expect(el).shadowDom.to.be.accessible();

    el.segments = { label: 'Not a list', value: 1 } as unknown as LyraRadialBarSegment[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.not.equal('');
    expect(legend(el)).to.deep.equal([]);
  });
});
