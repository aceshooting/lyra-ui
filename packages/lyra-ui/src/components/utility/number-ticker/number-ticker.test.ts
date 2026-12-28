import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraNumberTicker } from './number-ticker.class.js';
import '../../lr-number-ticker.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { twoFrames } from '../../../../test/frames.js';

const shownText = (el: LyraNumberTicker): string => el.shadowRoot!.querySelector('[part="value"]')!.textContent!.trim();
const srText = (el: LyraNumberTicker): string | undefined =>
  el.shadowRoot!.querySelector('.sr-only')?.textContent?.trim();

describe('<lr-number-ticker>', () => {
  it('shows the start value, counts to value, and emits lr-finish once', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="1234" duration="400"></lr-number-ticker>`);
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    await waitUntil(() => el.matches(':state(counting)') || shownText(el) === '1,234', 'started', { timeout: 2000 });
    await waitUntil(() => shownText(el) === '1,234', 'settled', { timeout: 3000 });
    // wait-reason: asserting no second lr-finish arrives after the run settles
    await aTimeout(300);
    expect(finishes).to.be.at.most(1);
    expect(el.matches(':state(counting)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('.sr-only') === null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[aria-hidden="true"]').length).to.equal(0);
  });

  it('emits exactly one lr-finish for a run', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker value="50" duration="300"></lr-number-ticker>`);
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    await waitUntil(() => finishes > 0, 'finish', { timeout: 3000 });
    // wait-reason: asserting no second lr-finish arrives after the first
    await aTimeout(600);
    expect(finishes).to.equal(1);
  });

  it('keeps the animated text out of the accessibility tree and exposes the final value while counting', async () => {
    const el = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager value="1000" duration="1500" easing="linear"></lr-number-ticker>`,
    );
    await waitUntil(() => el.matches(':state(counting)') && shownText(el) !== '1,000', 'counting', { timeout: 2000 });
    const animated = el.shadowRoot!.querySelector('[part="value"]')!;
    expect(animated.getAttribute('aria-hidden')).to.equal('true');
    expect(srText(el)).to.equal('1,000');
    expect(el.shadowRoot!.querySelector('[aria-live], [role="status"]') === null).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('waits until it is visible and counts when scrolled into view', async () => {
    const host = await fixture<HTMLDivElement>(
      html`<div><div style="block-size: 4000px"></div><lr-number-ticker value="80" duration="200"></lr-number-ticker></div>`,
    );
    const el = host.querySelector('lr-number-ticker') as LyraNumberTicker;
    // wait-reason: asserting an off-screen ticker does not start counting
    await aTimeout(300);
    expect(shownText(el)).to.equal('0');
    el.scrollIntoView();
    await oneEvent(el, 'lr-finish');
    expect(shownText(el)).to.equal('80');
  });

  it('restart() counts again from the start value', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="40" duration="200"></lr-number-ticker>`);
    await oneEvent(el, 'lr-finish');
    expect(shownText(el)).to.equal('40');
    el.restart();
    await el.updateComplete;
    expect(shownText(el)).to.equal('0');
    await oneEvent(el, 'lr-finish');
    expect(shownText(el)).to.equal('40');
  });

  it('formats with Intl options in the effective locale', async () => {
    const currency = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager type="currency" currency="EUR" lang="de" value="1234.5" duration="0"></lr-number-ticker>`,
    );
    await waitUntil(() => shownText(currency).includes('1.234,50'), 'de currency');
    expect(shownText(currency)).to.contain('€');
    const percent = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager type="percent" value="0.256" maximum-fraction-digits="1" duration="0"></lr-number-ticker>`,
    );
    await waitUntil(() => shownText(percent) === '25.6%', 'percent');
    const ungrouped = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager without-grouping value="12345" duration="0"></lr-number-ticker>`,
    );
    await waitUntil(() => shownText(ungrouped) === '12345', 'without grouping');
    const rtl = await fixture<LyraNumberTicker>(
      html`<div dir="rtl"><lr-number-ticker eager lang="ar" value="12" duration="0"></lr-number-ticker></div>`,
    );
    const arabic = rtl.querySelector('lr-number-ticker') as LyraNumberTicker;
    await waitUntil(() => shownText(arabic) !== '0' && shownText(arabic) !== '', 'arabic digits');
    expect(shownText(arabic)).to.equal(new Intl.NumberFormat('ar').format(12));
  });

  it('uses a property-only valueFormatter and survives one that throws', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="7" duration="0"></lr-number-ticker>`);
    el.valueFormatter = (n: number) => `#${Math.round(n)}`;
    await el.updateComplete;
    expect(shownText(el)).to.equal('#7');
    el.valueFormatter = () => {
      throw new Error('boom');
    };
    await el.updateComplete;
    el.requestUpdate();
    await el.updateComplete;
    expect(shownText(el)).to.equal('');
  });

  it('jumps straight to the final value under reduced motion and counts otherwise', async () => {
    let jumped = 0;
    const reduced = await fixture<HTMLDivElement>(
      html`<div data-lr-motion="reduce" @lr-finish=${() => jumped++}><lr-number-ticker eager value="900" duration="5000"></lr-number-ticker></div>`,
    );
    const jump = reduced.querySelector('lr-number-ticker') as LyraNumberTicker;
    await waitUntil(() => jumped === 1, 'instant finish', { timeout: 2000 });
    expect(shownText(jump)).to.equal('900');
    expect(jump.matches(':state(counting)')).to.equal(false);

    const full = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager value="900" duration="1500" easing="linear"></lr-number-ticker>`,
    );
    await waitUntil(() => shownText(full) !== '0' && shownText(full) !== '900', 'intermediate frame', { timeout: 2500 });
    expect(full.matches(':state(counting)')).to.equal(true);
  });

  it('stops its frame loop on disconnect and resumes an interrupted run on reconnect', async () => {
    const host = await fixture<HTMLDivElement>(
      html`<div><lr-number-ticker eager value="500" duration="800" easing="linear"></lr-number-ticker></div>`,
    );
    const el = host.querySelector('lr-number-ticker') as LyraNumberTicker;
    await waitUntil(() => el.matches(':state(counting)'), 'counting');
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    el.remove();
    // wait-reason: asserting a disconnected ticker never finishes its run
    await aTimeout(1000);
    expect(finishes).to.equal(0);
    host.append(el);
    await oneEvent(el, 'lr-finish');
    expect(shownText(el)).to.equal('500');
    // wait-reason: asserting reconnecting does not emit a second lr-finish
    await aTimeout(200);
    expect(finishes).to.equal(1);
  });

  it('counts on from the shown number when value changes after the first run', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="10" duration="150"></lr-number-ticker>`);
    await oneEvent(el, 'lr-finish');
    el.value = 20;
    await oneEvent(el, 'lr-finish');
    expect(shownText(el)).to.equal('20');
  });

  it('settles early once the shown text equals the final text', async () => {
    // This curve reaches 99% progress in well under a tenth of the duration, so "10" is shown
    // almost at once and every later frame would repaint the same text.
    const started = performance.now();
    const el = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager value="10" duration="6000" easing="cubic-bezier(0, 1, 0, 1)"></lr-number-ticker>`,
    );
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    await waitUntil(() => finishes === 1, 'early finish', { timeout: 4000 });
    expect(performance.now() - started).to.be.below(4000);
    expect(shownText(el)).to.equal('10');
    expect(el.matches(':state(counting)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('.sr-only') === null).to.equal(true);
  });

  it('keeps counting to a value changed mid-count, and settles at once when reduced motion turns on', async () => {
    const host = await fixture<HTMLDivElement>(
      html`<div><lr-number-ticker eager value="1000" duration="4000" easing="linear"></lr-number-ticker></div>`,
    );
    const el = host.querySelector('lr-number-ticker') as LyraNumberTicker;
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    await waitUntil(() => el.matches(':state(counting)') && shownText(el) !== '0', 'counting');
    el.value = 2000;
    await waitUntil(() => Number(shownText(el).replace(/\D/g, '')) > 0 && el.matches(':state(counting)'), 'still counting');
    expect(finishes).to.equal(0);
    host.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => finishes === 1, 'reduced-motion settle', { timeout: 2000 });
    expect(shownText(el)).to.equal('2,000');
    expect(el.matches(':state(counting)')).to.equal(false);
  });

  it('keeps the default for a blank numeric attribute', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker duration="" delay="" start-value=""></lr-number-ticker>`);
    expect(el.duration).to.equal(2000);
    expect(el.delay).to.equal(0);
    expect(el.startValue).to.equal(0);
  });
});

it('reports the end of a restarted count once after a synchronous reattachment', async () => {
  const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="20" duration="0"></lr-number-ticker>`);
  const parent = el.parentElement!;
  let finishes = 0;
  parent.addEventListener('lr-finish', () => finishes++);
  el.restart();
  el.remove();
  parent.append(el);
  await waitUntil(() => finishes > 0);
  await el.updateComplete;
  expect(shownText(el)).to.equal('20');
  expect(finishes).to.equal(1);
});

it('runs without an IntersectionObserver constructor', async () => {
  const prior = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  try {
    const ticker = document.createElement('lr-number-ticker');
    ticker.duration = 0;
    ticker.value = 20;
    let finished = false;
    ticker.addEventListener('lr-finish', () => { finished = true; }, { once: true });
    await fixture(html`<div>${ticker}</div>`);
    await waitUntil(() => finished, 'finishes without a visibility observer');
    expect(shownText(ticker)).to.equal('20');
  } finally {
    if (prior) Object.defineProperty(window, 'IntersectionObserver', prior);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('uses the configured delay again on restart', async () => {
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker eager value="20" duration="100" delay="100"></lr-number-ticker>
  `);
  await oneEvent(el, 'lr-finish');
  const restarted = oneEvent(el, 'lr-finish');
  el.restart();
  expect(el.getAnimations()[0]?.effect?.getTiming().delay).to.equal(100);
  await restarted;
});

it('falls back from an invalid easing and completes when the browser finishes the animation', async () => {
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker eager value="20" duration="10000" easing="not-an-easing"></lr-number-ticker>
  `);
  const finished = oneEvent(el, 'lr-finish');
  await waitUntil(() => el.getAnimations().length === 1, 'fallback animation');
  expect(shownText(el)).not.to.equal('20');
  el.getAnimations()[0]!.finish();
  await finished;
  expect(shownText(el)).to.equal('20');
  expect(el.matches(':state(counting)')).to.equal(false);
  expect(el.getAnimations().length).to.equal(0);
});

it('switches from a currency code to the default currency and display after attributes are removed', async () => {
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker eager type="currency" currency="EUR" currency-display="code"
      value="12.5" duration="0" lang="en-US"></lr-number-ticker>
  `);
  const eur = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', currencyDisplay: 'code' });
  await waitUntil(() => shownText(el) === eur.format(12.5), 'formatted with authored currency');
  el.removeAttribute('currency');
  el.removeAttribute('currency-display');
  await el.updateComplete;
  expect(shownText(el)).to.equal(new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(12.5));
});

describe('<lr-number-ticker> hardening', () => {
  it('falls back to the default duration for a non-finite one and caps huge timings', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="20" duration="0"></lr-number-ticker>`);
    await el.updateComplete;
    el.duration = Number.NaN;
    el.delay = Number.MAX_VALUE;
    el.restart();
    const timing = el.getAnimations()[0]?.effect?.getTiming();
    expect([timing?.duration, timing?.delay]).to.deep.equal([2000, 2_147_483_647]);
    el.remove();
  });

  it('settles when the fallback animation also throws and when the visibility observer cannot be built', async () => {
    const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="20" duration="0"></lr-number-ticker>`);
    await el.updateComplete;
    el.duration = 500;
    Object.defineProperty(el, 'animate', { configurable: true, value: () => { throw new Error('unsupported effect'); } });
    const finished = oneEvent(el, 'lr-finish');
    expect(() => el.restart()).to.not.throw();
    await finished;
    expect(shownText(el)).to.equal('20');

    const prior = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    class ThrowingObserver {
      constructor() { throw new Error('unavailable'); }
    }
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: ThrowingObserver });
    try {
      const ticker = document.createElement('lr-number-ticker');
      ticker.duration = 0;
      ticker.value = 7;
      const done = oneEvent(ticker, 'lr-finish');
      await fixture(html`<div>${ticker}</div>`);
      await done;
      expect(shownText(ticker)).to.equal('7');
    } finally {
      if (prior) Object.defineProperty(window, 'IntersectionObserver', prior);
      else Reflect.deleteProperty(window, 'IntersectionObserver');
    }
  });

  it('starts a pending off-screen ticker when eager is set later', async () => {
    const host = await fixture<HTMLDivElement>(
      html`<div><div style="block-size: 4000px"></div><lr-number-ticker value="30" duration="0"></lr-number-ticker></div>`,
    );
    const el = host.querySelector('lr-number-ticker') as LyraNumberTicker;
    await el.updateComplete;
    expect(shownText(el)).to.equal('0');
    const finished = oneEvent(el, 'lr-finish');
    el.eager = true;
    await finished;
    expect(shownText(el)).to.equal('30');
  });

  it('ignores a visibility callback that arrives before the first update', async () => {
    const prior = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    class ImmediateObserver {
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(): void {
        this.callback([{ intersectionRatio: 1 } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      disconnect(): void {}
    }
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: ImmediateObserver });
    const root = document.createElement('div');
    document.body.append(root);
    try {
      const ticker = document.createElement('lr-number-ticker') as LyraNumberTicker;
      ticker.duration = 0;
      ticker.value = 9;
      root.append(ticker);
      expect((ticker as unknown as { displayValue: number | null }).displayValue).to.equal(null);
      await oneEvent(ticker, 'lr-finish');
      expect(shownText(ticker)).to.equal('9');
    } finally {
      root.remove();
      if (prior) Object.defineProperty(window, 'IntersectionObserver', prior);
      else Reflect.deleteProperty(window, 'IntersectionObserver');
    }
  });

  it('orders inverted digit bounds, prints negative zero as zero and survives an overflowing span', async () => {
    const digits = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager lang="en-US" value="1.23456" duration="0"
      minimum-fraction-digits="3" maximum-fraction-digits="1"></lr-number-ticker>`);
    await waitUntil(() => shownText(digits) === '1.235', 'inverted fraction bounds format');
    digits.minimumFractionDigits = undefined;
    digits.maximumFractionDigits = undefined;
    digits.minimumSignificantDigits = 4;
    digits.maximumSignificantDigits = 2;
    await digits.updateComplete;
    expect(shownText(digits)).to.equal('1.235');

    const zero = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="-0" duration="0"></lr-number-ticker>`);
    await zero.updateComplete;
    expect(shownText(zero)).to.equal('0');

    const span = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager start-value="-1e308" value="1e308"
      duration="60000" easing="linear"></lr-number-ticker>`);
    await waitUntil(() => span.matches(':state(counting)'), 'counting across the full range');
    expect(shownText(span)).to.not.equal('');
    span.remove();
  });
});

it('waits for visibility from the current observer after reconnecting', async () => {
  const prior = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const callbacks: IntersectionObserverCallback[] = [];
  class ManualObserver {
    constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: ManualObserver });
  try {
    const host = await fixture<HTMLDivElement>(html`<div><lr-number-ticker duration="0" value="28"></lr-number-ticker></div>`);
    const el = host.querySelector('lr-number-ticker')!;
    await el.updateComplete;
    const visible = [{ intersectionRatio: 1 } as IntersectionObserverEntry];
    const native = {} as IntersectionObserver;
    const previous = callbacks.at(-1)!;
    el.remove();
    previous(visible, native);
    host.append(el);
    await el.updateComplete;
    previous(visible, native);
    const current = callbacks.at(-1)!;
    current([], native);
    await el.updateComplete;
    expect(shownText(el)).to.equal('0');
    const done = oneEvent(el, 'lr-finish');
    current(visible, native);
    await done;
    expect(shownText(el)).to.equal('28');
  } finally {
    if (prior) Object.defineProperty(window, 'IntersectionObserver', prior);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('settles the displayed count when an application cancels its native animations', async () => {
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker eager duration="60000" value="640" easing="linear"></lr-number-ticker>
  `);
  await waitUntil(() => el.matches(':state(counting)'), 'ticker starts');
  const finished = oneEvent(el, 'lr-finish');
  for (const animation of el.getAnimations()) animation.cancel();
  await finished;
  expect(shownText(el)).to.equal('640');
  expect(el.matches(':state(counting)')).to.equal(false);
});

it('drops stale startSoon microtasks when eager clears or restart runs off screen while keeping active mid-count updates', async () => {
  const prior = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  class ManualObserver {
    observe(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: ManualObserver });
  const root = document.createElement('div');
  document.body.append(root);
  try {
    const el = document.createElement('lr-number-ticker') as LyraNumberTicker;
    el.value = 50;
    el.duration = 0;
    el.eager = true;
    root.append(el);
    (el as unknown as { performUpdate(): void }).performUpdate();
    // Turning off eager before the queued startSoon microtask runs cancels the start.
    el.eager = false;
    await Promise.resolve();
    await el.updateComplete;
    expect(shownText(el)).to.equal('0');

    // A restart() off screen invalidates a queued value-change startSoon(true).
    el.duration = 5000;
    el.easing = 'linear';
    el.eager = true;
    await el.updateComplete;
    await waitUntil(() => el.matches(':state(counting)'), 'started counting');
    el.eager = false;
    await el.updateComplete;
    el.value = 100;
    (el as unknown as { performUpdate(): void }).performUpdate();
    el.restart();
    await Promise.resolve();
    await el.updateComplete;
    expect(el.matches(':state(counting)')).to.equal(false);
    expect(shownText(el)).to.equal('0');

    // A running count still picks up a mid-count value change while off screen.
    el.duration = 2000;
    el.easing = 'linear';
    el.eager = true;
    el.restart();
    await el.updateComplete;
    await waitUntil(() => el.matches(':state(counting)'), 'counting before moving off screen');
    el.eager = false;
    await el.updateComplete;
    el.duration = 100;
    const finished = oneEvent(el, 'lr-finish');
    el.value = 200;
    await finished;
    expect(shownText(el)).to.equal('200');
  } finally {
    root.remove();
    if (prior) Object.defineProperty(window, 'IntersectionObserver', prior);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('clamps overflowing overshooting interpolation and sanitizes a non-finite starting display value', async () => {
  let initialFinishes = 0;
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker
      eager
      lang="en-US"
      start-value="0"
      value="0"
      duration="0"
      @lr-finish=${() => {
        initialFinishes += 1;
      }}
    ></lr-number-ticker>
  `);
  await waitUntil(() => initialFinishes === 1, 'initial mount finish');
  let progress = 2;
  const fakeAnimate = (): Animation => ({
    currentTime: 500,
    playState: 'running',
    finished: new Promise<Animation>(() => undefined),
    cancel: () => undefined,
    effect: { getComputedTiming: () => ({ progress }) },
  } as unknown as Animation);
  Object.defineProperty(el, 'animate', { configurable: true, value: fakeAnimate });
  try {
    const settledPositive = oneEvent(el, 'lr-finish');
    el.value = 1.5e308;
    await settledPositive;
    el.duration = 2000;
    el.restart();
    await el.updateComplete;
    expect(shownText(el)).to.equal(new Intl.NumberFormat('en-US').format(Number.MAX_VALUE));

    progress = -2;
    el.duration = 0;
    el.startValue = -1e308;
    const settledNegative = oneEvent(el, 'lr-finish');
    el.value = 1e308;
    await settledNegative;
    el.duration = 2000;
    el.restart();
    await el.updateComplete;
    expect(shownText(el)).to.equal(new Intl.NumberFormat('en-US').format(-Number.MAX_VALUE));

    progress = 0.5;
    el.duration = 0;
    const settledSanitize = oneEvent(el, 'lr-finish');
    el.value = 100;
    await settledSanitize;
    el.duration = 2000;
    (el as unknown as { displayValue: number | null }).displayValue = Number.NaN;
    (el as unknown as { start(): void }).start();
    await el.updateComplete;
    expect(shownText(el)).to.equal('50');
  } finally {
    el.remove();
  }
});

it('memoizes the resolved Intl.NumberFormat and reuses tick formatted strings in render until formatting inputs change', async () => {
  let initialFinishes = 0;
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker
      eager
      lang="en-US"
      start-value="0"
      value="1000"
      duration="0"
      @lr-finish=${() => {
        initialFinishes += 1;
      }}
    ></lr-number-ticker>
  `);
  await waitUntil(() => initialFinishes === 1, 'initial settle');
  let progress = 0.25;
  const fakeAnimate = (): Animation => ({
    currentTime: 500,
    playState: 'running',
    finished: new Promise<Animation>(() => undefined),
    cancel: () => undefined,
    effect: { getComputedTiming: () => ({ progress }) },
  } as unknown as Animation);
  Object.defineProperty(el, 'animate', { configurable: true, value: fakeAnimate });
  try {
    // Custom valueFormatter: tick() formats final + shown once; render() reuses both without re-invoking.
    const calls: number[] = [];
    el.duration = 2000;
    el.valueFormatter = (n: number) => {
      calls.push(n);
      return `#${Math.round(n)}`;
    };
    el.restart();
    await el.updateComplete;
    const callsAfterRender = [...calls];
    expect(shownText(el)).to.equal('#250');
    expect(srText(el)).to.equal('#1000');
    expect(callsAfterRender).to.deep.equal([1000, 250]);

    // Explicit requestUpdate() clears the cached strings so stateful formatters recompute.
    const beforeExplicitUpdate = calls.length;
    el.requestUpdate();
    await el.updateComplete;
    expect(calls.length).to.be.greaterThan(beforeExplicitUpdate);

    // Intl.NumberFormat instance stays memoized across frames and invalidates on formatting changes.
    el.valueFormatter = undefined;
    el.duration = 0;
    const settled = oneEvent(el, 'lr-finish');
    el.value = 10000;
    await settled;
    el.duration = 2000;
    el.restart();
    await el.updateComplete;
    expect(shownText(el)).to.equal('2,500');
    expect(srText(el)).to.equal('10,000');
    const firstFormatter = (el as unknown as { numberFormatCache?: { formatter: Intl.NumberFormat | null } }).numberFormatCache?.formatter;
    expect(firstFormatter !== null && firstFormatter !== undefined).to.equal(true);

    progress = 0.5;
    (el as unknown as { start(): void }).start();
    await el.updateComplete;
    expect(shownText(el)).to.equal('6,250');
    const secondFormatter = (el as unknown as { numberFormatCache?: { formatter: Intl.NumberFormat | null } }).numberFormatCache?.formatter;
    expect(secondFormatter === firstFormatter).to.equal(true);

    el.withoutGrouping = true;
    await el.updateComplete;
    expect(shownText(el)).to.equal('6250');
    expect(srText(el)).to.equal('10000');
    const thirdFormatter = (el as unknown as { numberFormatCache?: { formatter: Intl.NumberFormat | null } }).numberFormatCache?.formatter;
    expect(thirdFormatter !== firstFormatter).to.equal(true);

    // Cached negative-zero replacement keeps rounded negative zero formatted as plain zero.
    el.withoutGrouping = false;
    el.maximumFractionDigits = 0;
    el.startValue = -0.1;
    el.duration = 0;
    const zeroSettled = oneEvent(el, 'lr-finish');
    el.value = -0.001;
    await zeroSettled;
    expect(shownText(el)).to.equal('0');
  } finally {
    el.remove();
  }
});

it('isolates formatted values in <bdi dir="auto"> with unicode-bidi: isolate under RTL', async () => {
  const el = await fixture<LyraNumberTicker>(html`
    <lr-number-ticker
      dir="rtl"
      lang="en-US"
      eager
      type="currency"
      currency="USD"
      start-value="0"
      value="-42.5"
      duration="0"
    ></lr-number-ticker>
  `);
  await el.updateComplete;
  const valuePart = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
  expect(getComputedStyle(valuePart).unicodeBidi).to.equal('isolate');
  const bdiEl = valuePart.querySelector('bdi');
  expect(bdiEl?.getAttribute('dir')).to.equal('auto');
  expect(bdiEl?.textContent).to.equal('-$42.50');

  // Mid-count animated render also wraps shown value in <bdi dir="auto">.
  el.duration = 60_000;
  el.easing = 'linear';
  el.startValue = -100;
  el.value = -42.5;
  el.restart();
  await waitUntil(() => el.matches(':state(counting)'), 'ticker counting');
  const liveValue = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
  expect(getComputedStyle(liveValue).unicodeBidi).to.equal('isolate');
  expect(liveValue.querySelector('bdi')?.getAttribute('dir')).to.equal('auto');
  el.remove();
});

it('announces the first change when nothing counted on load, and stays silent for a count on load', async () => {
  for (const duration of [0, 60]) {
    const idle = await fixture<LyraNumberTicker>(
      html`<lr-number-ticker eager start-value="70" value="70" duration=${duration}></lr-number-ticker>`);
    await twoFrames();
    expect(sinkTexts().includes('70')).to.equal(false);
    const next = 7100 + duration;
    idle.value = next;
    await oneEvent(idle, 'lr-finish');
    await waitUntil(() => sinkTexts().includes(new Intl.NumberFormat('en').format(next)), `change announced, duration ${duration}`);

    const counted = 8200 + duration;
    const loading = document.createElement('lr-number-ticker') as LyraNumberTicker;
    Object.assign(loading, { eager: true, value: counted, duration });
    idle.after(loading);
    await oneEvent(loading, 'lr-finish');
    await twoFrames();
    expect(sinkTexts().includes(new Intl.NumberFormat('en').format(counted))).to.equal(false);
  }
});

it('announces a value that changes with restart(), but not a plain replay', async () => {
  const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="9301" duration="60"></lr-number-ticker>`);
  await oneEvent(el, 'lr-finish');
  el.restart();
  await oneEvent(el, 'lr-finish');
  await twoFrames();
  expect(sinkTexts().includes('9,301')).to.equal(false);
  el.value = 9302;
  el.restart();
  await oneEvent(el, 'lr-finish');
  await waitUntil(() => sinkTexts().includes('9,302'), 'changed value announced');
});

it('starts counting after one delay however often the value changes meanwhile', async () => {
  const el = await fixture<LyraNumberTicker>(html`<lr-number-ticker eager value="1000" duration="5000" delay="400"></lr-number-ticker>`);
  const updates = setInterval(() => { el.value += 1000; }, 60);
  try {
    await waitUntil(() => el.matches(':state(counting)'), 'the count starts', { timeout: 3000 });
  } finally {
    clearInterval(updates);
  }
});
