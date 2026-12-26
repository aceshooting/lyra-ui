import { expect, fixture, html } from '@open-wc/testing';
import type { LyraFormatDuration } from './format-duration.class.js';
import '../../lr-format-duration.js';

describe('<lr-format-duration> narrow allocation qualification', () => {
  it('wraps long formatted durations cleanly inside a 320px narrow layout without overflow', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-format-duration
          value="93784.5"
          display="long"
          largest-unit="day"
          smallest-unit="millisecond"
          max-units="5"
        ></lr-format-duration>
      </div>
    `);
    const el = wrap.querySelector<LyraFormatDuration>('lr-format-duration')!;
    await el.updateComplete;

    expect(el.shadowRoot!.textContent!.trim().length).to.be.greaterThan(0);
    expect(wrap.scrollWidth).to.be.at.most(320 + 1);
    expect(el.getBoundingClientRect().width).to.be.at.most(320 + 1);
  });
});
