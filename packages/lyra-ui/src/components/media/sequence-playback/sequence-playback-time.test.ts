import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { emulateMedia, sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { createSimulationClock } from '../../../simulation-clock.js';
import { createTimeIndex } from '../../../time-index.js';
import { bindSequencePlayback } from '../../../sequence-time-binding.js';
import '../../lr-sequence-playback.js';
import type { LyraSequencePlayback } from './sequence-playback.class.js';

function slider(el: LyraSequencePlayback): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('[part="slider"]')!;
}
function rateSelect(el: LyraSequencePlayback): HTMLSelectElement | null {
  return el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]');
}
function timeText(el: LyraSequencePlayback): string | null {
  return el.shadowRoot!.querySelector('[part="time"]')?.textContent?.trim() ?? null;
}

it('keeps the index-mode surface unchanged while the time-mode properties stay unset', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`);
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  expect([el.durationMs, el.currentTimeMs, el.playbackRate, el.withRate]).to.deep.equal([0, 0, 1, false]);
  expect(el.rates).to.deep.equal([0.5, 1, 1.5, 2]);
  expect([slider(el).min, slider(el).max, slider(el).getAttribute('aria-valuetext')]).to.deep.equal(['1', '3', 'Step 1 of 3']);
  expect(timeText(el)).to.equal(null);
  expect(rateSelect(el) === null).to.equal(true);
  el.goTo(2);
  await el.updateComplete;
  expect(seeks).to.deep.equal([]);
  expect(el.currentTimeMs).to.equal(0);
});

it('renders a localized elapsed/total readout shared with the slider value text', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="120000" current-time-ms="30000"></lr-sequence-playback>
  `);
  const range = slider(el);
  expect([range.min, range.max, range.value]).to.deep.equal(['0', '120000', '30000']);
  expect(timeText(el)).to.equal('0:30 of 2:00');
  expect(range.getAttribute('aria-valuetext')).to.equal('0:30 of 2:00');
  expect(el.shadowRoot!.querySelector('[part="time"]')!.getAttribute('aria-hidden')).to.equal('true');
  // Time mode plays without items.
  expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!.disabled).to.equal(false);
  el.durationMs = 3_723_000;
  el.currentTimeMs = 3_723_000;
  await el.updateComplete;
  expect(timeText(el)).to.equal('1:02:03 of 1:02:03');
  el.strings = { avPlayerPosition: '{current} / {duration}' };
  await el.updateComplete;
  expect(range.getAttribute('aria-valuetext')).to.equal('1:02:03 / 1:02:03');
  await expect(el).to.be.accessible();
});

it('formats the readout digits through the effective locale', async () => {
  expectLocaleFallback('ar-EG', ['play', 'playbackPosition', 'playbackStepPosition', 'avPlayerPosition']);
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback lang="ar-EG" duration-ms="65000" current-time-ms="5000"></lr-sequence-playback>
  `);
  const expected = new Intl.NumberFormat('ar-EG', { minimumIntegerDigits: 2, useGrouping: false }).format(5);
  expect(timeText(el)).to.contain(expected);
});

it('clamps and heals nonfinite and out-of-range time inputs', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="10000" current-time-ms="25000" playback-rate=""></lr-sequence-playback>
  `);
  expect(el.currentTimeMs).to.equal(10000);
  expect(el.playbackRate).to.equal(1);
  el.currentTimeMs = Number.NaN;
  el.playbackRate = Number.POSITIVE_INFINITY;
  await el.updateComplete;
  expect(el.currentTimeMs).to.equal(0);
  expect(el.playbackRate).to.equal(1);
  el.playbackRate = 100;
  el.rates = [2, Number.NaN, -1, 2, 0.25] as number[];
  await el.updateComplete;
  expect(el.playbackRate).to.equal(16);
  expect(el.rates).to.deep.equal([2, 0.25]);
});

it('seeks by a step with arrows, honors RTL, jumps with Home and End, and pauses', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="60000" current-time-ms="20000" item-count="6"></lr-sequence-playback>
  `);
  const seeks: number[] = [];
  const steps: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  el.addEventListener('lr-sequence-step', event => steps.push(event.detail.currentIndex));
  expect(el.currentIndex).to.equal(2);
  await focusByKeyboard(slider(el));
  await sendKeys({ press: 'ArrowRight' });
  await sendKeys({ press: 'ArrowLeft' });
  await sendKeys({ press: 'ArrowLeft' });
  el.play();
  await sendKeys({ press: 'End' });
  expect(el.playing).to.equal(false);
  await sendKeys({ press: 'Home' });
  expect(seeks).to.deep.equal([25000, 20000, 15000, 60000, 0]);
  expect(steps).to.deep.equal([1, 5, 0]);
  el.dir = 'rtl';
  el.seekStepMs = 1000;
  el.seek(30000);
  await el.updateComplete;
  seeks.length = 0;
  await sendKeys({ press: 'ArrowRight' });
  await sendKeys({ press: 'ArrowUp' });
  expect(seeks).to.deep.equal([29000, 30000]);
  expect(el.currentTimeMs).to.equal(30000);
});

it('advances the position continuously at the playback rate and stops at the end without loop', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="400" item-count="4" playback-rate="2" without-loop></lr-sequence-playback>
  `);
  const steps: number[] = [];
  el.addEventListener('lr-sequence-step', event => steps.push(event.detail.currentIndex));
  const paused = oneEvent(el, 'lr-pause');
  const started = performance.now();
  el.play();
  await waitUntil(() => el.currentTimeMs > 0 && el.currentTimeMs < 400, 'time advances between ticks', { timeout: 2000 });
  await paused;
  expect(performance.now() - started).to.be.below(1500);
  expect(el.currentTimeMs).to.equal(400);
  expect(el.currentIndex).to.equal(3);
  expect(steps.at(-1)).to.equal(3);
  expect([...steps].sort()).to.deep.equal(steps);
  expect(el.playing).to.equal(false);
});

it('offers rate choices, emits lr-sequence-rate on change, and inserts an off-list rate', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback with-rate duration-ms="1000" style="--lr-icon-button-size: 44px"></lr-sequence-playback>
  `);
  const select = rateSelect(el)!;
  expect(select.getAttribute('aria-label')).to.equal('Playback speed');
  expect([...select.options].map(option => option.textContent!.trim())).to.deep.equal(['0.5×', '1×', '1.5×', '2×']);
  expect(select.value).to.equal('1');
  const box = select.getBoundingClientRect();
  expect(box.height).to.be.at.least(44);
  expect(box.width).to.be.at.least(44);
  const rated = oneEvent(el, 'lr-sequence-rate');
  select.value = '2';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect((await rated).detail).to.deep.equal({ rate: 2 });
  expect(el.playbackRate).to.equal(2);
  el.playbackRate = 0.75;
  el.strings = { avPlayerPlaybackRate: 'Speed', avPlayerRateOption: 'x{rate}' };
  await el.updateComplete;
  expect(select.getAttribute('aria-label')).to.equal('Speed');
  expect([...select.options].map(option => option.value)).to.deep.equal(['0.5', '0.75', '1', '1.5', '2']);
  expect(select.value).to.equal('0.75');
  expect(select.options[1]!.textContent!.trim()).to.equal('x0.75');
  await expect(el).to.be.accessible();
});

it('paints rate hover and focus-visible states and flattens its transition under reduced motion', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback data-lr-theme-scope with-rate item-count="3"
      style="--lr-color-surface: rgb(7, 8, 9); --lr-sequence-playback-rate-hover-bg: rgb(1, 2, 3)"></lr-sequence-playback>
  `);
  const select = rateSelect(el)!;
  expect(getComputedStyle(select).cursor).to.equal('pointer');
  await focusByKeyboard(select);
  expect(getComputedStyle(select).outlineStyle).to.not.equal('none');
  await emulateMedia({ reducedMotion: 'reduce' });
  try {
    const duration = Math.max(...getComputedStyle(select).transitionDuration.split(',').map(value => parseFloat(value)));
    expect(duration).to.be.below(0.01);
  } finally {
    await emulateMedia({ reducedMotion: 'no-preference' });
  }
});

it('follows a bound clock continuously and passes rate and seek through to it', async () => {
  let now = 0;
  let frame: (() => void) | undefined;
  const clock = createSimulationClock({ range: [1000, 61000], instant: 1000 }, { scheduler: {
    monotonicNow: () => now, epochNow: () => now,
    requestFrame: callback => { frame = callback; return callback; }, cancelFrame: () => { frame = undefined; },
  } });
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback with-rate duration-ms="5" current-time-ms="2" playback-rate="1.5"></lr-sequence-playback>
  `);
  const events: string[] = [];
  el.addEventListener('lr-sequence-seek', event => events.push(`seek:${event.detail.timeMs}`));
  el.addEventListener('lr-sequence-rate', event => events.push(`rate:${event.detail.rate}`));
  const release = bindSequencePlayback(el, clock, createTimeIndex([1000, 31000]));
  await el.updateComplete;
  expect([el.currentTimeMs, el.playbackRate, slider(el).max]).to.deep.equal([0, 1, '60000']);
  expect(timeText(el)).to.equal('0:00 of 1:00');
  expect(events).to.deep.equal([]);
  clock.setRate(2);
  expect(el.playbackRate).to.equal(2);
  clock.play();
  now = 5000;
  frame?.();
  await el.updateComplete;
  expect(el.currentTimeMs).to.equal(10000);
  expect(timeText(el)).to.equal('0:10 of 1:00');
  const select = rateSelect(el)!;
  select.value = '0.5';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(clock.snapshot.rate).to.equal(0.5);
  el.seek(40000);
  expect(clock.snapshot.instant).to.equal(41000);
  expect(clock.snapshot.playing).to.equal(false);
  expect(el.currentIndex).to.equal(1);
  expect(events).to.deep.equal(['rate:2', 'rate:0.5', 'seek:40000']);
  release();
  await el.updateComplete;
  expect([el.durationMs, el.currentTimeMs, el.playbackRate]).to.deep.equal([5, 2, 1.5]);
  clock.dispose();
});

it('keeps a bound index-mode control on its index slider while still passing rate through', async () => {
  const clock = createSimulationClock({ range: [0, 1000], instant: 500 });
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-rate></lr-sequence-playback>`);
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  const release = bindSequencePlayback(el, clock, createTimeIndex([0, 500, 1000]));
  await el.updateComplete;
  expect([slider(el).min, slider(el).max]).to.deep.equal(['1', '3']);
  expect(timeText(el)).to.equal(null);
  el.goTo(0);
  expect(seeks).to.deep.equal([]);
  const select = rateSelect(el)!;
  select.value = '1.5';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(clock.snapshot.rate).to.equal(1.5);
  release();
  clock.dispose();
});

it('seeks to frame boundaries with transport and to fractional positions with the native range', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="60000" item-count="6" current-time-ms="15000"
      seek-step-ms="1000" with-transport></lr-sequence-playback>
  `);
  const steps: number[] = [];
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-step', event => steps.push(event.detail.currentIndex));
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="last-button"]')!.click();
  expect(el.currentTimeMs).to.equal(50000);
  expect(el.currentIndex).to.equal(5);
  await el.updateComplete;

  const range = slider(el);
  range.value = '34500.5';
  range.dispatchEvent(new Event('input', { bubbles: true }));
  expect(el.currentTimeMs).to.equal(34500.5);
  expect(el.currentIndex).to.equal(3);
  await el.updateComplete;
  await focusByKeyboard(range);
  for (const key of ['PageUp', 'ArrowDown', 'PageDown']) await sendKeys({ press: key });
  expect(steps).to.deep.equal([5, 3, 4, 3]);
  expect(seeks).to.deep.equal([50000, 34500.5, 40500.5, 39500.5, 33500.5]);
  expect(range.value).to.equal('33500.5');
});

it('wraps time playback and restarts non-looping playback from its endpoint', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback duration-ms="60000" item-count="6" current-time-ms="60000"></lr-sequence-playback>
  `);
  let wrappedTime: number | undefined;
  el.addEventListener('lr-sequence-seek', event => {
    wrappedTime = event.detail.timeMs;
    el.pause();
  }, { once: true });
  el.play();
  await waitUntil(() => wrappedTime !== undefined, 'time playback wraps past its duration');
  expect(el.currentTimeMs).to.be.greaterThan(0).and.below(60000);
  expect(el.playing).to.equal(false);

  el.withoutLoop = true;
  el.seek(60000);
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  el.play();
  expect(seeks).to.deep.equal([0]);
  expect(el.currentIndex).to.equal(0);
  expect(el.playing).to.equal(true);
  el.pause();
});

for (const navigation of ['seek', 'next'] as const) {
  it(`only reports the latest seek when a ${navigation} step listener seeks again`, async () => {
    const el = await fixture<LyraSequencePlayback>(html`
      <lr-sequence-playback duration-ms="6000" item-count="6"></lr-sequence-playback>
    `);
    const seeks: number[] = [];
    el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
    el.addEventListener('lr-sequence-step', () => el.seek(3500), { once: true });
    if (navigation === 'seek') el.seek(1000);
    else el.next();
    expect(el.currentTimeMs).to.equal(3500);
    expect(el.currentIndex).to.equal(3);
    expect(seeks).to.deep.equal([3500]);
  });
}

it('leaves index playback running when a time-based seek arrives without a duration', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback
    item-count="4" current-index="2" interval-ms="60000"></lr-sequence-playback>`);
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  el.play();
  try {
    el.seek(5000);
    expect(el.playing).to.equal(true);
    expect([el.currentIndex, el.currentTimeMs]).to.deep.equal([2, 0]);
    expect(seeks).to.deep.equal([]);
  } finally { el.pause(); }
});

it('preserves the time slider for unrelated keyboard input and resets an empty sequence to its origin on goTo', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback
    duration-ms="60000" current-time-ms="30000"></lr-sequence-playback>`);
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => seeks.push(event.detail.timeMs));
  const key = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  slider(el).dispatchEvent(key);
  expect(key.defaultPrevented).to.equal(false);
  expect(el.currentTimeMs).to.equal(30000);
  expect(seeks).to.deep.equal([]);
  el.goTo(5);
  await el.updateComplete;
  expect([el.currentIndex, el.currentTimeMs]).to.deep.equal([0, 0]);
  expect(slider(el).value).to.equal('0');
  expect(seeks).to.deep.equal([0]);
});
