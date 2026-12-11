import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-gauge.js';
import type { LyraGauge, LyraGaugeThreshold } from '../../lr-gauge.js';

describe('lr-gauge hostile threshold length', () => {
  it('applies no thresholds from a list whose length cannot be read, then recovers with a readable list', async () => {
    const unreadable = new Proxy([{ at: 10, variant: 'danger' }], {
      get(target, key, receiver) {
        if (key === 'length') throw new Error('length unavailable');
        return Reflect.get(target, key, receiver);
      },
    }) as LyraGaugeThreshold[];
    const gauge = await fixture<LyraGauge>(html`<lr-gauge shape="linear" show-thresholds value="50" .thresholds=${unreadable}></lr-gauge>`);
    await gauge.updateComplete;
    expect(gauge.getAttribute('data-effective-variant')).to.equal('brand');
    expect(gauge.shadowRoot!.querySelectorAll('[part="threshold"]').length).to.equal(0);
    gauge.thresholds = [{ at: 10, variant: 'danger' }];
    await gauge.updateComplete;
    expect(gauge.getAttribute('data-effective-variant')).to.equal('danger');
  });
});
