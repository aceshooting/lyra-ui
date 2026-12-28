import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-sequence-playback.js';
import { probeTimers, skewPerformanceClock } from '../../../../test/timer-probe.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { createSimulationClock } from '../../../simulation-clock.js';
import { createTimeIndex } from '../../../time-index.js';
import { bindSequencePlayback } from '../../../sequence-time-binding.js';
import type { LyraSequencePlayback } from './sequence-playback.class.js';

it('keeps an unavailable play button at rest under hover and press, retaining enabled feedback', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-sequence-playback']>(html`<lr-sequence-playback data-lr-theme-scope style="--lr-transition-fast: 0s;"></lr-sequence-playback>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!;
  const read = (): string[] => { const style = getComputedStyle(button); return [style.backgroundColor, style.borderColor]; };
  await resetMouse();
  const resting = read();
  expect(button.disabled).to.equal(true);
  try {
    // The two "must not move" reads get settlePointer() -- an already-dispatched press that the
    // browser has not processed yet is indistinguishable from a correctly inert one, so they
    // cannot poll. The "must move" read polls instead: a fixed two-frame wait can sample before
    // the hover repaint lands and report working feedback as missing.
    await hoverUntilMatched(button, 'disabled play should receive hover');
    await settlePointer();
    expect(read()).to.deep.equal(resting);
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(read()).to.deep.equal(resting);
    await resetMouse();
    el.itemCount = 3;
    await el.updateComplete;
    expect(button.disabled).to.equal(false);
    const enabledRest = read();
    await hoverUntilMatched(button, 'enabled play should receive hover');
    await waitUntil(
      () => read().join('|') !== enabledRest.join('|'),
      'the enabled play button never repainted under the pointer',
    );
    expect(read()).to.not.deep.equal(enabledRest);
  } finally { await resetMouse(); }
});

for (const duration of [0, 1]) {
  it(`keeps a new run started by the terminal step at duration ${duration}`, async () => {
    const el = await fixture<LyraSequencePlayback>(html`
      <lr-sequence-playback item-count="2" .durationMs=${duration} interval-ms="20" without-loop></lr-sequence-playback>
    `);
    let terminalSteps = 0;
    let playingAfterTick: boolean | undefined;
    el.addEventListener('lr-sequence-step', () => {
      if (el.currentIndex !== 1 || ++terminalSteps !== (duration ? 1 : 2)) return;
      el.pause();
      el.play();
      queueMicrotask(() => {
        playingAfterTick = el.playing;
        el.pause();
      });
    });
    el.play();
    await waitUntil(() => playingAfterTick !== undefined, 'terminal step did not restart playback');
    expect(playingAfterTick).to.equal(true);
    expect(el.currentIndex).to.equal(0);
  });
}

it('changes timer cadence and starts a fresh time baseline across live mode switches', async () => {
  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback item-count="2" duration-ms="60000" interval-ms="9876"></lr-sequence-playback>
  `);
  const probe = probeTimers(delay => delay === 9876);
  let restore: (() => void) | undefined;
  try {
    el.play();
    el.durationMs = 0;
    await el.updateComplete;
    expect(probe.pending()).to.deep.equal([9876]);
    restore = skewPerformanceClock(10000);
    el.durationMs = 60000;
    await el.updateComplete;
    expect(probe.pending()).to.deep.equal([]);
    await waitUntil(() => el.currentTimeMs > 0, 'time playback did not resume');
    expect(el.currentTimeMs).to.be.lessThan(10000);
  } finally {
    el.pause();
    restore?.();
    probe.restore();
  }
});

it('installs a time-mode restart before lr-play and keeps a seek made by an lr-play listener', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback duration-ms="4000" item-count="4" current-time-ms="4000" without-loop></lr-sequence-playback>`);
  const events: string[] = [];
  el.addEventListener('lr-play', () => events.push(`play:${el.currentTimeMs}/${el.currentIndex}`), { once: true });
  el.addEventListener('lr-sequence-step', event => events.push(`step:${event.detail.currentIndex}`));
  el.addEventListener('lr-sequence-seek', event => events.push(`seek:${event.detail.timeMs}`));
  el.play();
  el.pause();
  expect(events).to.deep.equal(['play:0/0', 'step:0', 'seek:0']);

  events.length = 0;
  el.currentTimeMs = 4000;
  await el.updateComplete;
  el.addEventListener('lr-play', () => { el.currentTimeMs = 2500; }, { once: true });
  el.play();
  expect(el.currentTimeMs).to.equal(2500);
  expect(events).to.deep.equal([]);
  el.pause();
});

it('stops playback started while detached when adopted into another document', async () => {
  const el = document.createElement('lr-sequence-playback') as LyraSequencePlayback;
  el.itemCount = 4;
  el.intervalMs = 20;
  el.play();
  expect(el.playing).to.equal(true);
  document.implementation.createHTMLDocument('').adoptNode(el);
  expect(el.playing).to.equal(false);
  // wait-reason: several 20 ms intervals pass, so a surviving old-document timer would have stepped
  await new Promise(resolve => setTimeout(resolve, 80));
  expect(el.currentIndex).to.equal(0);
});

it('agrees with the element on index mode for an infinite duration when bound to a clock', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  el.durationMs = Infinity;
  await el.updateComplete;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 });
  const release = bindSequencePlayback(el, clock, createTimeIndex([0]));
  try {
    el.play();
    expect(clock.snapshot.playing).to.equal(false);
  } finally {
    release();
    clock.dispose();
  }
});

it('leaves a slider key an earlier listener already handled', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" current-index="1"></lr-sequence-playback>`);
  const slider = el.shadowRoot!.querySelector<HTMLInputElement>('[part="slider"]')!;
  el.addEventListener('keydown', event => { event.preventDefault(); }, { capture: true, once: true });
  slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  expect(el.currentIndex).to.equal(1);
  slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  expect(el.currentIndex).to.equal(2);
});

it('outlines hovered transport and play buttons under forced colors', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback data-lr-theme-scope item-count="4" with-transport style="--lr-transition-fast: 0s"></lr-sequence-playback>`);
  const play = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
  const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
  await resetMouse();
  await setForcedColors('active');
  try {
    for (const button of [play, next]) {
      expect(getComputedStyle(button).outlineStyle).to.equal('none');
      await hoverUntilMatched(button, 'button receives hover');
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'solid', 'forced-colors hover outline');
    }
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});

it('puts the native slider back when a step listener reverts the index', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5"></lr-sequence-playback>`);
  el.addEventListener('lr-sequence-step', () => { el.currentIndex = 0; });
  const slider = el.shadowRoot!.querySelector<HTMLInputElement>('[part="slider"]')!;
  expect(slider.value).to.equal('1');
  slider.value = '4';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.currentIndex).to.equal(0);
  expect(slider.value).to.equal('1');
});

it('puts the native rate choice back when a rate listener reverts the rate', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5" with-rate></lr-sequence-playback>`);
  el.addEventListener('lr-sequence-rate', () => { el.playbackRate = 1; });
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;
  expect(select.value).to.equal('1');
  select.value = '2';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(el.playbackRate).to.equal(1);
  expect(select.value).to.equal('1');
});

it('snapshots hostile rate lists without throwing', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  const throwingLength = new Proxy([2, 3], {
    get(target, key, receiver) {
      if (key === 'length' || key === 'slice') throw new Error('hostile');
      return Reflect.get(target, key, receiver) as unknown;
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('hostile');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(() => { el.rates = throwingLength; }).to.not.throw();
  expect(el.rates).to.deep.equal([0.5, 1, 1.5, 2]);
  const throwingIndex = new Proxy([2, 3, 0.25], {
    get(target, key, receiver) {
      if (key === '1') throw new Error('hostile');
      return Reflect.get(target, key, receiver) as unknown;
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === '1') throw new Error('hostile');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(() => { el.rates = throwingIndex; }).to.not.throw();
  expect(el.rates).to.deep.equal([2, 0.25]);
  const getter = [2] as number[];
  Object.defineProperty(getter, 1, { get: () => { throw new Error('hostile'); }, enumerable: true });
  expect(() => { el.rates = getter; }).to.not.throw();
  expect(el.rates).to.deep.equal([2]);
  const sparse = [2, , 3] as number[];
  const proto = Array.prototype as unknown as Record<string, unknown>;
  proto['1'] = 4;
  try {
    el.rates = sparse;
    expect(el.rates).to.deep.equal([2, 3]);
  } finally { delete proto['1']; }
});

it('does not start playback while hidden', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5" interval-ms="20" hidden></lr-sequence-playback>`);
  let plays = 0;
  el.addEventListener('lr-play', () => { plays++; });
  el.play();
  el.toggle();
  expect(el.playing).to.equal(false);
  expect(plays).to.equal(0);
  el.hidden = false;
  await el.updateComplete;
  el.play();
  expect(el.playing).to.equal(true);
  el.pause();
});

it('suppresses spurious host blur and focus events when moving focus between internal playback controls', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-sequence-playback item-count="5" current-index="2" with-rate with-transport></lr-sequence-playback>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<LyraSequencePlayback>('lr-sequence-playback')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await el.updateComplete;

  let hostFocus = 0;
  let hostBlur = 0;
  el.addEventListener('focus', () => { hostFocus += 1; });
  el.addEventListener('blur', () => { hostBlur += 1; });

  const playBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!;
  const prev = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
  const slider = el.shadowRoot!.querySelector<HTMLInputElement>('[part="slider"]')!;
  const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;

  playBtn.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  prev.focus();
  slider.focus();
  rate.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  outside.focus();
  expect(hostBlur).to.equal(1);
});
