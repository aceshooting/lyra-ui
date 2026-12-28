import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraCounter } from './counter.class.js';
import { addCalendarMonths, counterTickDelay, splitDuration } from './counter-time.js';
import '../../lr-counter.js';

const texts = (el: LyraCounter, part: string): string[] =>
  [...el.shadowRoot!.querySelectorAll(`[part~="${part}"]`)].map(node => node.textContent!.trim());

/** The first visible label text per unit (the stacked label's first child, not the sizers). */
const labels = (el: LyraCounter): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="label"] .label-stack > span:first-child')].map(node => node.textContent!.trim());

describe('splitDuration', () => {
  it('rolls larger time into the largest unit and drops time below the smallest', () => {
    const from = new Date('2030-01-01T00:00:00Z');
    const to = new Date(from.getTime() + 2 * 86_400_000 + 3 * 3_600_000 + 4_500);
    expect(splitDuration(from, to, 'hours', 'seconds')).to.deep.equal({ hours: 51, minutes: 0, seconds: 4 });
    expect(splitDuration(from, to, 'days', 'hours')).to.deep.equal({ days: 2, hours: 3 });
  });

  it('treats an end before the start as zero', () => {
    const from = new Date('2030-01-01T00:00:00Z');
    expect(splitDuration(from, new Date(from.getTime() - 5000), 'days', 'seconds')).to.deep.equal({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });
  });

  it('clamps calendar months to the last day of a shorter month', () => {
    expect(addCalendarMonths(new Date(2031, 0, 31), 1).getDate()).to.equal(28);
    const from = new Date(2031, 0, 31, 12);
    const to = new Date(2031, 2, 31, 12);
    expect(splitDuration(from, to, 'years', 'days')).to.deep.include({ years: 0, months: 2, days: 0 });
  });

  it('rounds a countdown up when its smallest unit is months', () => {
    const from = new Date(2031, 0, 1);
    const to = new Date(2031, 1, 15);
    expect(splitDuration(from, to, 'months', 'months', true)).to.deep.equal({ months: 2 });
    expect(splitDuration(from, to, 'months', 'months', false)).to.deep.equal({ months: 1 });
    // Exact month boundary does not round up an extra month.
    expect(splitDuration(from, new Date(2031, 1, 1), 'months', 'months', true)).to.deep.equal({ months: 1 });
  });

  it('decrements partial calendar months, handles years-only countdown rounding, and preserves years 0-99', () => {
    // Sub-month span across a month boundary (Jan 20 -> Feb 10) triggers months-- for both directions.
    const jan20 = new Date(2031, 0, 20, 12);
    const feb10 = new Date(2031, 1, 10, 12);
    expect(splitDuration(jan20, feb10, 'months', 'days', false)).to.deep.equal({ months: 0, days: 21 });
    expect(splitDuration(jan20, feb10, 'months', 'days', true)).to.deep.equal({ months: 0, days: 21 });

    // Countdown with smallest='years' rounds partial years up to whole years (both rest===0 and rest>0).
    expect(splitDuration(new Date(2031, 0, 1), new Date(2031, 5, 1), 'years', 'years', true)).to.deep.equal({ years: 1 });
    expect(splitDuration(new Date(2031, 0, 1), new Date(2032, 0, 2), 'years', 'years', true)).to.deep.equal({ years: 2 });
    expect(splitDuration(new Date(2031, 0, 1), new Date(2032, 0, 2), 'years', 'years', false)).to.deep.equal({ years: 1 });

    // Negative calendar months clamp to shorter target months, and years 0-99 stay in century 0.
    expect(addCalendarMonths(new Date(2031, 2, 31), -1).getDate()).to.equal(28);
    const early = new Date(0);
    early.setFullYear(50, 0, 15);
    expect(addCalendarMonths(early, 1).getFullYear()).to.equal(50);
  });
});

describe('counterTickDelay', () => {
  it('computes calendar tick delays for months and years in both directions', () => {
    const day = 86_400_000;
    const target = new Date(2031, 0, 15, 12).getTime();
    const nowUpYear = new Date(2031, 6, 15, 12).getTime();
    expect(counterTickDelay(target, nowUpYear, 'years', { years: 0 }, false)).to.equal(
      new Date(2032, 0, 15, 12).getTime() - nowUpYear,
    );
    const futureTarget = new Date(2033, 0, 15, 12).getTime();
    const nowDownYear = new Date(2031, 6, 15, 12).getTime();
    expect(counterTickDelay(futureTarget, nowDownYear, 'years', { years: 2 }, true)).to.equal(
      new Date(2032, 0, 15, 12).getTime() - nowDownYear,
    );
    const nowUpMonth = new Date(2031, 0, 20, 12).getTime();
    expect(counterTickDelay(target, nowUpMonth, 'months', { months: 0 }, false)).to.equal(
      new Date(2031, 1, 15, 12).getTime() - nowUpMonth,
    );
    expect(counterTickDelay(futureTarget, nowDownYear, 'months', { years: 1, months: 6 }, true)).to.equal(
      addCalendarMonths(new Date(futureTarget), 1 - 18).getTime() - nowDownYear,
    );

    // Fixed-step countdown hits both non-zero remainder and exact step boundary (`|| step`).
    expect(counterTickDelay(target + 2_500, target, 'seconds', { seconds: 3 }, true)).to.equal(500);
    expect(counterTickDelay(target + 3_000, target, 'seconds', { seconds: 3 }, true)).to.equal(1000);

    // Fixed-step count-up with calendar units ticks at the next day or clamps to the next month boundary.
    const monthStart = new Date(2031, 0, 31, 12).getTime();
    const midFeb = new Date(2031, 1, 10, 12).getTime();
    expect(counterTickDelay(monthStart, midFeb, 'days', { months: 0, days: 10 }, false)).to.equal(day);
    // On Feb 28 at 00:00 (12 hours before the Feb 28 12:00 clamped month-1 boundary), clamp to 12 hours instead of 24h.
    const beforeClampedMonth = new Date(2031, 1, 28, 0).getTime();
    expect(counterTickDelay(monthStart, beforeClampedMonth, 'days', { years: 0, months: 0, days: 27 }, false)).to.equal(
      12 * 3_600_000,
    );
    // Pure fixed-step count-up without calendar units advances by the exact fixed step.
    expect(counterTickDelay(target, target + 1_200, 'seconds', { seconds: 1 }, false)).to.equal(800);
  });
});

describe('<lr-counter>', () => {
  it('renders the remaining units with values, long labels and a named timer', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter label="Sale ends" .date=${new Date(Date.now() + 90_000 + 60 * 60_000 * 25)}></lr-counter>`,
    );
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal('timer');
    expect(base.getAttribute('aria-label')).to.equal('Sale ends');
    
    expect(texts(el, 'value').length).to.equal(4);
    
    expect(labels(el)[0]).to.equal('day');
    expect(base.querySelector('.sr-only')!.textContent).to.match(/1 day/);
    expect(base.hasAttribute('aria-live')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[aria-live], [role="status"], [role="alert"]') === null).to.equal(true);
  });

  it('is accessible in its populated state', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter label="Launch" delimiter=":" .date=${new Date(Date.now() + 3_700_000)}></lr-counter>`,
    );
    await expect(el).to.be.accessible();
  });

  it('hides leading zero units unless without-labels keeps them all', async () => {
    const date = new Date(Date.now() + 30_000);
    const hidden = await fixture<LyraCounter>(html`<lr-counter .date=${date}></lr-counter>`);
    expect(texts(hidden, 'unit').length).to.equal(1);
    const clock = await fixture<LyraCounter>(html`<lr-counter without-labels .date=${date}></lr-counter>`);
    expect(texts(clock, 'unit').length).to.equal(4);
    expect(getComputedStyle(clock.shadowRoot!.querySelector('[part="label"]')!).display).to.equal('none');
  });

  it('applies the largest/smallest unit range and falls back when it is invalid', async () => {
    const date = new Date(Date.now() + 2 * 86_400_000 + 5_000);
    const hours = await fixture<LyraCounter>(
      html`<lr-counter largest-unit="hours" smallest-unit="minutes" without-labels .date=${date}></lr-counter>`,
    );
    expect(texts(hours, 'value')).to.deep.equal(['48', '01']);
    const bad = await fixture<LyraCounter>(
      html`<lr-counter largest-unit="seconds" smallest-unit="days" without-labels .date=${date}></lr-counter>`,
    );
    expect(texts(bad, 'value').length).to.equal(4);
  });

  it('formats labels through the effective locale and the format attribute', async () => {
    const date = new Date(Date.now() + 2 * 86_400_000 + 5_500);
    const short = await fixture<LyraCounter>(html`<lr-counter format="short" .date=${date}></lr-counter>`);
    expect(labels(short)[0]).to.match(/^days?$/i);
    expect(labels(short)[1]).to.match(/^hr/);
    const fr = await fixture<LyraCounter>(html`<lr-counter lang="fr" .date=${date}></lr-counter>`);
    expect(labels(fr)[0]).to.equal('jours');
    expect(fr.shadowRoot!.querySelector('.sr-only')!.textContent).to.contain('jours');
  });

  it('shows the delimiter between units and not before the first', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter delimiter=":" without-labels .date=${new Date(Date.now() + 90_000)}></lr-counter>`,
    );
    expect(texts(el, 'delimiter')).to.deep.equal([':', ':', ':']);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.firstElementChild!.getAttribute('part')).to.not.equal('delimiter');
  });

  it('keeps clock-style counters left to right in a right-to-left page', async () => {
    const el = await fixture<LyraCounter>(
      html`<div dir="rtl"><lr-counter without-labels .date=${new Date(Date.now() + 90_000)}></lr-counter></div>`,
    );
    const counter = el.querySelector('lr-counter') as LyraCounter;
    expect(getComputedStyle(counter.shadowRoot!.querySelector('[part="base"]')!).direction).to.equal('ltr');
  });

  it('lets slots replace unit labels and applies valueFormatter without changing the spoken phrase', async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter .date=${new Date(Date.now() + 2 * 86_400_000 + 5_500)}
      .valueFormatter=${(value: number, unit: string) => `${value}${unit[0]}`}>
      <span slot="days">DAYS</span></lr-counter>`);
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="days"]')!;
    expect(slot.assignedElements()[0]!.textContent).to.equal('DAYS');
    expect(texts(el, 'value')[0]).to.equal('2d');
    expect(el.shadowRoot!.querySelector('.sr-only')!.textContent).to.match(/^2 days/);
  });

  it('counts up from a past date and keeps running', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter direction="up" without-labels .date=${new Date(Date.now() - 65_000)}></lr-counter>`,
    );
    expect(texts(el, 'value').slice(2)).to.deep.equal(['01', '05']);
    await waitUntil(() => texts(el, 'value')[3] !== '05', 'count-up advanced', { timeout: 2500 });
  });

  it('counts down from a duration and emits lr-finish exactly once, then shows the finished slot', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter .duration=${1200}><strong slot="finished">Done</strong></lr-counter>`,
    );
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    expect(el.matches(':state(finished)')).to.equal(false);
    const event = await oneEvent(el, 'lr-finish');
    expect(event.bubbles).to.equal(true);
    expect(event.composed).to.equal(true);
    expect(el.matches(':state(finished)')).to.equal(true);
    // wait-reason: asserting no second lr-finish fires once the countdown has finished
    await aTimeout(1300);
    expect(finishes).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="base"]') === null).to.equal(true);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="finished"]')!).display).to.not.equal('none');
  });

  it('is finished without an event when the date had already passed', async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter .date=${new Date(Date.now() - 5000)}></lr-counter>`);
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    // wait-reason: asserting an already-passed date never emits lr-finish
    await aTimeout(1200);
    expect(finishes).to.equal(0);
    expect(el.matches(':state(finished)')).to.equal(true);
    expect(texts(el, 'value')).to.deep.equal(['00']);
  });

  it('stops while paused and continues from the time shown', async () => {
    const el = await fixture<LyraCounter>(
      html`<lr-counter paused without-labels .date=${new Date(Date.now() + 100_000)}></lr-counter>`,
    );
    const frozen = texts(el, 'value').join();
    // wait-reason: asserting a paused counter keeps showing the same reading across a tick
    await aTimeout(1300);
    expect(texts(el, 'value').join()).to.equal(frozen);
    el.paused = false;
    await el.updateComplete;
    // The paused span moved the target, so resuming continues from the frozen reading.
    expect(texts(el, 'value').join()).to.equal(frozen);
    await waitUntil(() => texts(el, 'value').join() !== frozen, 'resumed', { timeout: 3000 });
  });

  it('clears its timer on disconnect and resumes on reconnect without a second finish', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-counter .duration=${1500}></lr-counter></div>`);
    const el = host.querySelector('lr-counter') as LyraCounter;
    let finishes = 0;
    el.addEventListener('lr-finish', () => finishes++);
    el.remove();
    // wait-reason: asserting a disconnected counter never finishes past its duration
    await aTimeout(1700);
    expect(finishes).to.equal(0);
    host.append(el);
    await oneEvent(el, 'lr-finish');
    // wait-reason: asserting reconnecting does not emit a second lr-finish
    await aTimeout(300);
    expect(finishes).to.equal(1);
  });

  it('restarts a countdown when duration changes after finishing', async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter .duration=${1100}></lr-counter>`);
    await oneEvent(el, 'lr-finish');
    el.duration = 1300;
    await el.updateComplete;
    expect(el.matches(':state(finished)')).to.equal(false);
    await oneEvent(el, 'lr-finish');
  });

  it('shows zeros and never throws for an invalid date', async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter date="not a date" without-labels></lr-counter>`);
    expect(texts(el, 'value').every(value => value === '00')).to.equal(true);
  });
});

it('drops a finish when the final render moves the counter to another connection', async () => {
  const el = await fixture<LyraCounter>(html`<lr-counter .duration=${300}></lr-counter>`);
  const parent = el.parentElement!;
  let finishes = 0;
  let moved = false;
  parent.addEventListener('lr-finish', () => finishes++);
  el.valueFormatter = value => {
    if (!moved && el.matches(':state(finished)')) {
      moved = true;
      el.remove();
      parent.append(el);
    }
    return String(value);
  };
  await waitUntil(() => moved, 'final rendering reached the new connection');
  await el.updateComplete;
  expect(finishes).to.equal(0);
});

it('schedules coarse counters at the next visible boundary and keeps their timers during chrome updates', async () => {
  const priorClock = Date.now;
  const priorSchedule = window.setTimeout;
  const now = new Date(2031, 0, 15, 12).getTime();
  const day = 86_400_000;
  const calls = new Map<number, number | undefined>();
  Date.now = () => now;
  window.setTimeout = new Proxy(priorSchedule, {
    apply(target, receiver, args) {
      const id = Reflect.apply(target, receiver, args) as number;
      calls.set(id, args[1] as number | undefined);
      return id;
    },
  });
  try {
    const countUp = await fixture<LyraCounter>(html`
      <lr-counter direction="up" largest-unit="days" smallest-unit="days" .date=${now - day / 2}></lr-counter>
    `);
    const timerId = (counter: LyraCounter) => (counter as unknown as {timer: {handle?: number}}).timer.handle;
    const initialTimer = timerId(countUp);
    expect(initialTimer).to.be.a('number');
    expect(calls.get(initialTimer!)).to.equal(day / 2);
    countUp.label = 'Running time';
    await countUp.updateComplete;
    expect(timerId(countUp)).to.equal(initialTimer);

    const countdown = await fixture<LyraCounter>(html`
      <lr-counter largest-unit="months" smallest-unit="months" .date=${new Date(2031, 1, 28, 12)}></lr-counter>
    `);
    expect(calls.get(timerId(countdown)!)).to.equal(13 * day);
    countUp.remove();
    countdown.remove();
  } finally {
    Date.now = priorClock;
    window.setTimeout = priorSchedule;
  }
});

describe('<lr-counter> hardening', () => {
  it('renders zeros on a hydrating first render and starts counting after it', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-counter') as LyraCounter;
    el.withoutLabels = true;
    el.date = new Date(Date.now() + 2 * 86_400_000 + 5_000);
    // A shadow root that exists before the first connect is how a server-rendered one arrives.
    el.attachShadow({ mode: 'open' });
    host.append(el);
    await el.updateComplete;
    expect(texts(el, 'value')).to.deep.equal(['00', '00', '00', '00']);
    await waitUntil(() => texts(el, 'value')[0] === '02', 'the counter starts once the hydrating render completes');
  });

  it('does not treat a forwarded empty finished slot fallback as finished content', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = wrapper.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-counter') as LyraCounter;
    el.withoutLabels = true;
    el.date = new Date(Date.now() - 5_000);
    const forward = document.createElement('slot');
    forward.name = 'done';
    forward.slot = 'finished';
    forward.textContent = 'Wrapper fallback';
    el.append(forward);
    root.append(el);
    await el.updateComplete;
    await aTimeout(0);
    await el.updateComplete;
    expect(el.matches(':state(finished)')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="base"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="finished"]')!.hasAttribute('hidden')).to.equal(true);
  });

  it('reads hostile, boolean and out-of-range date sources as invalid instead of throwing or rendering NaN', async () => {
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    for (const date of [revocable.proxy, Symbol('date'), Object.create(null), false, true]) {
      const el = await fixture<LyraCounter>(html`<lr-counter direction="up" without-labels></lr-counter>`);
      el.date = date as unknown as Date;
      await el.updateComplete;
      expect(texts(el, 'value').join()).to.equal('00,00,00,00');
    }
    const huge = await fixture<LyraCounter>(html`<lr-counter without-labels .duration=${1e18}></lr-counter>`);
    expect(texts(huge, 'value').join()).to.equal('00,00,00,00');
  });

  it('names the timer from a host aria-label and never from a blank label', async () => {
    const date = new Date(Date.now() + 90_000);
    const named = await fixture<LyraCounter>(
      html`<lr-counter aria-label="Doors open" label="Unused" .date=${date}></lr-counter>`,
    );
    expect(named.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Doors open');
    const blank = await fixture<LyraCounter>(html`<lr-counter label="   " .date=${date}></lr-counter>`);
    expect(blank.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
  });

  it('wraps its units inside a narrow allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 120px">
      <lr-counter lang="de" .date=${new Date(Date.now() + 2 * 86_400_000 + 3_723_000)}></lr-counter>
    </div>`);
    const el = wrapper.querySelector('lr-counter') as LyraCounter;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).flexWrap).to.equal('wrap');
    expect(Math.round(el.getBoundingClientRect().width)).to.be.at.most(120);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  });

  it('handles blank date strings, omitted count-up dates, invalid formats/units, and throwing valueFormatter', async () => {
    const blankDate = await fixture<LyraCounter>(html`<lr-counter date="   " without-labels></lr-counter>`);
    expect(texts(blankDate, 'value')).to.deep.equal(['00', '00', '00', '00']);

    const omittedDown = await fixture<LyraCounter>(html`<lr-counter without-labels></lr-counter>`);
    expect(texts(omittedDown, 'value')).to.deep.equal(['00', '00', '00', '00']);

    const countUpFromNow = await fixture<LyraCounter>(html`<lr-counter direction="up" without-labels></lr-counter>`);
    expect(texts(countUpFromNow, 'value')).to.deep.equal(['00', '00', '00', '00']);
    await waitUntil(() => texts(countUpFromNow, 'value')[3] !== '00', 'count-up without date advances', { timeout: 2500 });

    const invalidUnitsAndFormat = await fixture<LyraCounter>(html`
      <lr-counter
        largest-unit=${'bogus' as unknown as 'days'}
        smallest-unit="seconds"
        format=${'bogus' as unknown as 'long'}
        .date=${new Date(Date.now() + 2 * 86_400_000 + 5_500)}
      ></lr-counter>
    `);
    expect(texts(invalidUnitsAndFormat, 'value').length).to.equal(4);
    expect(labels(invalidUnitsAndFormat)[0]).to.equal('days');

    invalidUnitsAndFormat.largestUnit = 'days';
    invalidUnitsAndFormat.smallestUnit = 'bogus' as unknown as 'seconds';
    invalidUnitsAndFormat.format = 'narrow';
    await invalidUnitsAndFormat.updateComplete;
    expect(texts(invalidUnitsAndFormat, 'value').length).to.equal(4);
    expect(labels(invalidUnitsAndFormat)[0]).to.match(/^d/i);

    invalidUnitsAndFormat.valueFormatter = () => {
      throw new Error('formatter failed');
    };
    await invalidUnitsAndFormat.updateComplete;
    expect(texts(invalidUnitsAndFormat, 'value').every(value => value === '')).to.equal(true);
    expect(invalidUnitsAndFormat.shadowRoot!.querySelector('.sr-only')!.textContent).to.match(/2 days/);
  });

  it('handles calendar arithmetic and tick scheduling at +/-MAX_DATE_MS boundary months without NaN or 1Hz looping', async () => {
    const maxDateMs = 8.64e15;
    const day = 86_400_000;

    expect(addCalendarMonths(new Date(maxDateMs), 0).getTime()).to.equal(maxDateMs);
    expect(addCalendarMonths(new Date(-maxDateMs), 0).getTime()).to.equal(-maxDateMs);
    expect(addCalendarMonths(new Date(2024, 0, 31), 1).getDate()).to.equal(29);
    expect(addCalendarMonths(new Date(2100, 0, 31), 1).getDate()).to.equal(28);
    expect(addCalendarMonths(new Date(2000, 0, 31), 1).getDate()).to.equal(29);

    expect(
      splitDuration(new Date(maxDateMs - 3 * day), new Date(maxDateMs), 'years', 'days', true),
    ).to.deep.equal({ years: 0, months: 0, days: 3 });
    expect(
      splitDuration(new Date(-maxDateMs), new Date(-maxDateMs + 3 * day), 'years', 'days', false),
    ).to.deep.equal({ years: 0, months: 0, days: 3 });
    expect(
      splitDuration(new Date(maxDateMs - 16 * day), new Date(maxDateMs - 2 * day), 'months', 'days', false),
    ).to.deep.equal({ months: 0, days: 14 });
    expect(
      counterTickDelay(maxDateMs - 5 * day, maxDateMs - 3 * day, 'days', { years: 0, months: 0, days: 2 }, false),
    ).to.equal(day);

    const priorClock = Date.now;
    const priorSchedule = window.setTimeout;
    const calls = new Map<number, number | undefined>();
    Date.now = () => maxDateMs - 3 * day;
    window.setTimeout = new Proxy(priorSchedule, {
      apply(target, receiver, args) {
        const id = Reflect.apply(target, receiver, args) as number;
        calls.set(id, args[1] as number | undefined);
        return id;
      },
    });
    try {
      const countUp = await fixture<LyraCounter>(html`
        <lr-counter
          direction="up"
          largest-unit="years"
          smallest-unit="days"
          .date=${new Date(maxDateMs - 5 * day)}
        ></lr-counter>
      `);
      expect(texts(countUp, 'value')).to.deep.equal(['02']);
      const timerId = (countUp as unknown as { timer: { handle?: number } }).timer.handle;
      expect(timerId).to.be.a('number');
      expect(calls.get(timerId!)).to.equal(day);
      countUp.remove();
    } finally {
      Date.now = priorClock;
      window.setTimeout = priorSchedule;
    }
  });

  it('stops ticking when the next month or year lies beyond the Date range', async () => {
    const maxDateMs = 8.64e15;
    const day = 86_400_000;
    const priorClock = Date.now;
    let now = maxDateMs - 3 * day;
    Date.now = () => now;
    try {
      for (const smallest of ['months', 'years'] as const) {
        now = maxDateMs - 3 * day;
        const target = maxDateMs - 5 * day;
        expect(counterTickDelay(target, now, smallest, { [smallest]: 0 }, false)).to.equal(Number.POSITIVE_INFINITY);
        const el = await fixture<LyraCounter>(html`
          <lr-counter direction="up" largest-unit=${smallest} smallest-unit=${smallest} .date=${new Date(target)}></lr-counter>
        `);
        const { timer } = el as unknown as { timer: { pending: boolean } };
        expect(texts(el, 'value'), smallest).to.deep.equal(['00']);
        expect(timer.pending, `${smallest}: no boundary left`).to.equal(false);
        now = maxDateMs - 795 * day;
        el.date = new Date(maxDateMs - 800 * day);
        await el.updateComplete;
        expect(timer.pending, `${smallest}: a reachable boundary still ticks`).to.equal(true);
        el.remove();
      }
    } finally {
      Date.now = priorClock;
    }
  });

  it('normalizes removed/invalid direction back to down and reads cross-realm Date instances safely', async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter direction="up" without-labels></lr-counter>`);
    expect(el.direction).to.equal('up');
    el.removeAttribute('direction');
    await el.updateComplete;
    expect(el.direction).to.equal('down');
    el.setAttribute('direction', 'sideways');
    await el.updateComplete;
    expect(el.direction).to.equal('down');

    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const FrameDate = (frame.contentWindow as unknown as { Date: DateConstructor }).Date;
      const future = new FrameDate(Date.now() + 90_000);
      el.date = future;
      await el.updateComplete;
      expect(texts(el, 'value')[2]).to.equal('01');
    } finally {
      frame.remove();
    }
  });
});

it('keeps rendering the right unit labels after more locales than the label cache holds', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-counter']>(html`<lr-counter></lr-counter>`);
  const read = (): string => el.shadowRoot!.textContent!.replace(/\s+/g, ' ').trim();
  el.locale = 'en-US';
  el.format = 'long';
  await el.updateComplete;
  const first = read();
  expect(first).to.include('second');
  for (const region of ['AU', 'BE', 'BW', 'BZ', 'CA', 'CH', 'CY', 'DE', 'DK', 'FI', 'GB', 'HK', 'IE', 'IN', 'JM', 'KE', 'MT', 'NG', 'NL', 'NZ', 'SE', 'SG', 'ZA']) {
    for (const format of ['long', 'short', 'narrow'] as const) {
      el.locale = `en-${region}`;
      el.format = format;
      await el.updateComplete;
    }
  }
  el.locale = 'en-US';
  el.format = 'long';
  await el.updateComplete;
  expect(read()).to.equal(first);
});

for (const [name, props] of [
  ['a count up', { direction: 'up' }],
  ['a paused count up', { direction: 'up', paused: true }],
  ['a fixed date', { date: '2020-01-01T00:00:00Z', direction: 'up' }],
] as const) {
  it(`leaves ${name} alone when the unused duration changes`, async () => {
    const el = await fixture<LyraCounter>(html`<lr-counter></lr-counter>`);
    Object.assign(el, props);
    await el.updateComplete;
    const clock = el as unknown as { startedAt: number; pausedAt: number | null; shift: number };
    clock.startedAt -= 30_000;
    clock.shift = 5_000;
    const { startedAt, pausedAt } = clock;
    el.duration = 60_000;
    await el.updateComplete;
    expect([clock.startedAt, clock.pausedAt, clock.shift]).to.deep.equal([startedAt, pausedAt, 5_000]);
  });
}
