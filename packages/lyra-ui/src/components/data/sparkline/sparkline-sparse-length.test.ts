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

it('shows no trend when enumerating a huge sparse array fails', async () => {
  const values: number[] = [];
  values[0] = 1; values[4_000_000] = 2;
  values.length = 2 ** 32 - 1;
  const hostile = new Proxy(values, { ownKeys() { throw new Error('enumeration refused'); } });
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${hostile}></lr-sparkline>`);
  const empty = await fixture<LyraSparkline>(html`<lr-sparkline .values=${[]}></lr-sparkline>`);
  expect(label(el)).to.equal(label(empty));
  const lines = (node: LyraSparkline) => node.shadowRoot!.querySelectorAll('[part="line"]').length;
  expect(lines(el)).to.equal(lines(empty));
});

it('leaves out a value that the list refuses to describe', async () => {
  const guarded = new Proxy([1, 9, 3], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1') throw new Error('value refused');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${guarded}></lr-sparkline>`);
  const gap = await fixture<LyraSparkline>(html`<lr-sparkline .values=${[1, Number.NaN, 3]}></lr-sparkline>`);
  expect(label(el)).to.equal(label(gap));
});
