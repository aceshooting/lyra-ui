import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';

const label = (el: LyraSparkline) => el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label');

it('bounds the scan of a sparse array with a huge declared length', async () => {
  const values: number[] = [];
  values[0] = 1; values[7] = 5; values[4_000_000] = 2;
  values.length = 2 ** 32 - 1;
  let reads = 0;
  const counted = new Proxy(values, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/u.test(key) && ++reads > 10_000) throw new Error('unbounded read');
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${counted}></lr-sparkline>`);
  expect(label(el)).to.equal('Trend of 3 values, last 2');
  expect(el.shadowRoot!.querySelector('[part="line"]')).to.exist;
});
