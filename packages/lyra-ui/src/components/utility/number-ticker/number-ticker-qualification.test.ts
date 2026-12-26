import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraNumberTicker } from './number-ticker.class.js';
import '../../lr-number-ticker.js';

const shownText = (el: LyraNumberTicker): string => el.shadowRoot!.querySelector('[part="value"]')!.textContent!.trim();

describe('<lr-number-ticker> reduced motion and narrow allocation qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('animates counting by default and settles immediately under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const animated = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager value="5000" duration="1500"></lr-number-ticker>`,
    );
    await waitUntil(() => animated.matches(':state(counting)'), 'counting begins', { timeout: 2000 });
    expect(animated.matches(':state(counting)')).to.equal(true);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);

    const instant = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager value="5000" duration="1500"></lr-number-ticker>`,
    );
    await waitUntil(() => shownText(instant) === '5,000', 'settled immediately', { timeout: 1000 });
    expect(instant.matches(':state(counting)')).to.equal(false);
    expect(shownText(instant)).to.equal('5,000');
  });

  it('fits formatted values cleanly inside a 320px narrow layout without overflow', async () => {
    await setReducedMotion('reduce');
    await nextFrame();

    const wrap = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-number-ticker eager value="1234567890" duration="0"></lr-number-ticker>
      </div>
    `);
    const el = wrap.querySelector<LyraNumberTicker>('lr-number-ticker')!;
    await waitUntil(() => shownText(el).length > 0, 'rendered value');
    expect(wrap.scrollWidth).to.be.at.most(320 + 1);
    expect(el.getBoundingClientRect().width).to.be.at.most(320 + 1);
  });
});
