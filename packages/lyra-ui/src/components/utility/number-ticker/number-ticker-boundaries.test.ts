import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraNumberTicker } from './number-ticker.class.js';
import '../../lr-number-ticker.js';

const shownText = (el: LyraNumberTicker): string => el.shadowRoot!.querySelector('[part="value"]')!.textContent!.trim();

describe('lr-number-ticker boundaries', () => {
  it('counts without waiting to be seen when the visibility observer cannot observe', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver')!;
    let disconnected = 0;
    class RefusingObserver {
      observe(): void { throw new Error('observation unavailable'); }
      disconnect(): void { disconnected += 1; }
    }
    Object.defineProperty(window, 'IntersectionObserver', { ...descriptor, value: RefusingObserver });
    try {
      const host = await fixture<HTMLElement>(html`<div><div style="block-size:4000px"></div><lr-number-ticker value="70" duration="40"></lr-number-ticker></div>`);
      const el = host.querySelector<LyraNumberTicker>('lr-number-ticker')!;
      await oneEvent(el, 'lr-finish');
      expect(shownText(el)).to.equal('70');
      expect(disconnected).to.equal(1);
    } finally {
      Object.defineProperty(window, 'IntersectionObserver', descriptor);
    }
  });

  it('never formats a non-finite number when an overshooting easing leaves the number range', async () => {
    const formatted: number[] = [];
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker
      eager
      .startValue=${1e308}
      .value=${-1e308}
      duration="400"
      easing="cubic-bezier(0, 4, 0, 4)"
      .valueFormatter=${(value: number) => { formatted.push(value); return value.toExponential(3); }}
    ></lr-number-ticker>`);
    await oneEvent(el, 'lr-finish');
    expect(formatted.every(Number.isFinite)).to.equal(true);
    expect(formatted).to.include(-Number.MAX_VALUE);
    expect(shownText(el)).to.equal('-1.000e+308');
  });

  it('switches the running count to a newly assigned formatter', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="1000" duration="60000" easing="linear"></lr-number-ticker>`);
    await waitUntil(() => el.matches(':state(counting)'));
    el.valueFormatter = value => `about ${Math.round(value)}`;
    await waitUntil(() => shownText(el).startsWith('about '));
    expect(el.shadowRoot!.querySelector('.sr-only')!.textContent!.trim()).to.equal('about 1000');
    expect(el.matches(':state(counting)'), 'the count keeps running').to.equal(true);
    el.valueFormatter = undefined;
    el.lang = 'de';
    await waitUntil(() => el.shadowRoot!.querySelector('.sr-only')!.textContent!.trim() === '1.000');
    expect(el.matches(':state(counting)')).to.equal(true);
  });

  it('shows nothing for a currency that cannot be formatted and recovers with a valid one', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager type="currency" currency="not a currency" value="5" duration="0"></lr-number-ticker>`);
    await waitUntil(() => el.hasUpdated);
    expect(shownText(el)).to.equal('');
    el.currency = 'EUR';
    await el.updateComplete;
    await waitUntil(() => shownText(el).includes('5'));
    expect(shownText(el)).to.include('€');
  });
});

describe('lr-number-ticker saturation upwards and locale changes mid-run', () => {
  it('saturates at the positive limit and reformats the final text when only the locale changes', async () => {
    const formatted: number[] = [];
    const big = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager .startValue=${-1e308} .value=${1e308}
      duration="400" easing="cubic-bezier(0, 4, 0, 4)"
      .valueFormatter=${(value: number) => { formatted.push(value); return value.toExponential(3); }}></lr-number-ticker>`);
    await oneEvent(big, 'lr-finish');
    expect(formatted).to.include(Number.MAX_VALUE);

    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="1000" duration="60000" easing="linear" locale="en-US"></lr-number-ticker>`);
    await waitUntil(() => el.matches(':state(counting)'));
    el.locale = 'de-DE';
    await waitUntil(() => el.shadowRoot!.querySelector('.sr-only')!.textContent!.trim() === '1.000');
    expect(el.matches(':state(counting)')).to.equal(true);
  });
});

it('stays on a finite number while an overshooting easing passes both ends of the number range', async () => {
  const shown: number[] = [];
  const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager
    .startValue=${-Number.MAX_VALUE} .value=${Number.MAX_VALUE} duration="400" easing="cubic-bezier(0.3, -4, 0.7, 5)"
    .valueFormatter=${(value: number) => { shown.push(value); return String(value); }}></lr-number-ticker>`);
  await waitUntil(() => shownText(el) === String(Number.MAX_VALUE) && !el.matches(':state(counting)'), 'settled', { timeout: 3000 });
  expect(shown.every(Number.isFinite)).to.equal(true);
  expect(shown.filter((value) => value === -Number.MAX_VALUE).length).to.be.greaterThan(0);
});

it('switches to a formatter assigned while it counts', async () => {
  const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="1000000" duration="400"></lr-number-ticker>`);
  await waitUntil(() => shownText(el) !== '0');
  el.valueFormatter = value => `${Math.round(value)} pts`;
  await waitUntil(() => shownText(el).endsWith(' pts'));
  await waitUntil(() => shownText(el) === '1000000 pts');
});

it('reports the end once when it is moved while its last value renders', async () => {
  const box = await fixture<HTMLElement>(html`<div></div>`);
  for (let turns = 0; turns < 10; turns++) {
    const el = document.createElement('lr-number-ticker') as LyraNumberTicker;
    let finished = 0;
    el.addEventListener('lr-finish', () => { finished++; });
    Object.assign(el, { eager: true, value: 5, duration: 0 });
    box.append(el);
    for (let turn = 0; turn < turns; turn++) await Promise.resolve();
    el.remove();
    box.append(el);
    await waitUntil(() => finished > 0, `${turns} turns`);
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    expect([finished, shownText(el)], `${turns} turns`).to.deep.equal([1, '5']);
    el.remove();
  }
});
