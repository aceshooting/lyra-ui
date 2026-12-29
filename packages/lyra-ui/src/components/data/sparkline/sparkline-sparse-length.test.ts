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

it('keeps already-read samples when a short array has a gap and refuses repeated reads', async () => {
  const seen = new Set<PropertyKey>();
  const values = [1, 2, 3];
  let getterCalls = 0;
  Object.defineProperty(values, 1, { get() { getterCalls++; return 2; } });
  const once = new Proxy(values, {
    getOwnPropertyDescriptor(target, key) {
      if (seen.has(key)) throw new Error('Already read');
      seen.add(key);
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${once}></lr-sparkline>`);
  expect(getterCalls).to.equal(0);
  expect(label(el)).to.equal('Trend of 2 values, last 3');
  const reference = await fixture<LyraSparkline>(html`<lr-sparkline data="1 3"></lr-sparkline>`);
  const path = (host: LyraSparkline) => host.shadowRoot!.querySelector('[part="line"]')?.getAttribute('d');
  expect(path(el)).to.equal(path(reference));
});

it('checks every sample descriptor once on each moving window without invoking getters', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  const expected = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  let getterCalls = 0;
  for (const [tick, length] of [96, 96, 96, 96, 600].entries()) {
    const readings = Array.from({ length }, (_, i) => (i + tick) % 17);
    const samples = readings.slice();
    if (tick === 2) {
      Object.defineProperty(samples, '57', { get() { getterCalls++; return 200; } });
      readings.splice(57, 1);
    }
    const seen: string[] = [];
    const mark = tick % 2 ? 'bar' : 'line';
    el.mark = mark;
    expected.mark = mark;
    el.values = new Proxy(samples, {
      getOwnPropertyDescriptor(target, key) {
        if (typeof key === 'string' && /^\d+$/u.test(key)) seen.push(key);
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expected.values = readings;
    await Promise.all([el.updateComplete, expected.updateComplete]);
    expect(seen).to.deep.equal(Array.from({ length }, (_, i) => String(i)));
    expect(getterCalls).to.equal(0);
    const paths = (chart: LyraSparkline) =>
      Array.from(chart.shadowRoot!.querySelectorAll('path'), path => path.getAttribute('d'));
    expect(paths(el)).to.deep.equal(paths(expected));
  }
});
