import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import { probeTimers } from '../../../../test/timer-probe.js';
import { sendKeys } from '@web/test-runner-commands';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-sequence-playback.js';
import { LyraSequencePlayback } from '../../lr-sequence-playback.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { captureDeprecationWarnings, expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-sequence-playback', 'index');
expectStaleAttribute('lr-sequence-playback', 'length');

// `autoplayInterval` is the deprecated second spelling of `intervalMs`.
expectDeprecatedUsage('lr-sequence-playback', 'property', 'autoplayInterval');

expectLocaleFallback('ar-EG', ['play', 'playbackPosition', 'playbackStepPosition']);

it('registers only the explicit sequence-playback identity and removes the generic v8 surface', async () => {
  expect(customElements.get('lr-sequence-playback')).to.equal(LyraSequencePlayback);
  expect(customElements.get('lr-playback')).to.equal(undefined);

  const el = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback length="8" index="4" item-count="3" current-index="1">
    </lr-sequence-playback>
  `);
  expect('length' in el).to.be.false;
  expect('index' in el).to.be.false;
  expect(el.itemCount).to.equal(3);
  expect(el.currentIndex).to.equal(1);

  let genericSteps = 0;
  el.addEventListener('lr-step', () => genericSteps += 1);
  const sequenceStep = oneEvent(el, 'lr-sequence-step');
  el.next();
  expect((await sequenceStep).detail).to.deep.equal({ currentIndex: 2 });
  expect(genericSteps).to.equal(0);
});

it('emits lr-sequence-step when a shrinking itemCount re-clamps currentIndex', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="5" current-index="4"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const sequenceStep = oneEvent(el, 'lr-sequence-step');
  el.itemCount = 2;
  expect((await sequenceStep).detail).to.deep.equal({ currentIndex: 1 });
  expect(el.currentIndex).to.equal(1);
});

it('clamps an out-of-range currentIndex assignment silently', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5"></lr-sequence-playback>`);
  let steps = 0;
  el.addEventListener('lr-sequence-step', () => { steps += 1; });
  el.currentIndex = 99;
  await el.updateComplete;
  expect(el.currentIndex).to.equal(4);
  expect(steps).to.equal(0);
});

it('does not leak an untracked duplicate timer chain when play() is called synchronously from a lr-sequence-step listener during tick()', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="1000" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  let reentered = false;
  el.addEventListener('lr-sequence-step', () => {
    // Simulate a consumer that reacts to every step by synchronously
    // restarting playback (e.g. debouncing a pause/resume toggle). This
    // fires from inside the in-flight tick()'s own setTimeout callback.
    if (!reentered) {
      reentered = true;
      el.pause();
      el.play();
    }
  });

  const probe = probeTimers((delay) => delay === 20);
  try {
    el.play();
    // Let the reentrant pause()+play() cycle above happen on the very first
    // tick, then explicitly pause from the outside.
    await waitUntil(() => reentered, 'the first lr-sequence-step never fired');
    el.pause();
    // If a second, untracked setTimeout chain leaked out of the reentrant
    // pause()+play() cycle, a 20ms timer would still be pending even though pause()
    // (and disconnectedCallback()) believe playback is fully stopped.
    expect(probe.pending()).to.deep.equal([]);
  } finally {
    probe.restore();
  }
});

it('does not schedule a tick when an lr-play listener pauses reentrantly', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="10" interval-ms="20"></lr-sequence-playback>`)) as LyraSequencePlayback;
  el.addEventListener('lr-play', () => el.pause());
  const probe = probeTimers((delay) => delay === 20);
  try {
    el.play();
    expect(probe.pending(), 'no tick is ever scheduled').to.deep.equal([]);
  } finally {
    probe.restore();
  }
  expect(el.playing).to.be.false;
  expect(el.currentIndex).to.equal(0);
});

it('advances the index on each tick and wraps by default', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  expect(el.withoutLoop).to.be.false;
  const playEvent = oneEvent(el, 'lr-play');
  el.play();
  await playEvent;
  await waitUntil(() => el.currentIndex > 0, 'the index never advanced');
  el.pause();
  expect(el.currentIndex).to.be.greaterThan(0);
});

it('holds its frame while the document is hidden and resumes when it is visible again', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const original = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  const setVisibility = (state: DocumentVisibilityState): void => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  try {
    setVisibility('hidden');
    const steps: number[] = [];
    el.addEventListener('lr-sequence-step', () => steps.push(el.currentIndex));
    el.play();
    // wait-reason: asserting no step fires across several 20 ms intervals while hidden
    await aTimeout(120);
    expect(steps, 'no step while hidden').to.deep.equal([]);
    expect(el.currentIndex).to.equal(0);
    expect(el.playing).to.equal(true);
    // A change that keeps the page hidden resumes nothing.
    setVisibility('hidden');
    setVisibility('visible');
    await waitUntil(() => steps.length > 0, 'playback resumes once visible');
    el.pause();
  } finally {
    if (original) Object.defineProperty(document, 'visibilityState', original);
    else delete (document as unknown as Record<string, unknown>)['visibilityState'];
  }
});

it('stops at the last index when withoutLoop is set and the end is reached', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="2" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  el.withoutLoop = true;
  el.play();
  await waitUntil(() => !el.playing, 'playback never stopped at the last index');
  expect(el.playing).to.be.false;
  expect(el.currentIndex).to.equal(1);
});

it('stops at the last index when the without-loop attribute is set', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="2" interval-ms="20" without-loop></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  expect(el.withoutLoop).to.be.true;
  el.play();
  await waitUntil(() => !el.playing, 'playback never stopped at the last index');
  expect(el.playing).to.be.false;
  expect(el.currentIndex).to.equal(1);
});

describe('canonical loop control', () => {
  it('keeps without-loop authoritative with the retired attribute present', async () => {
    const el = (await fixture(
      html`<lr-sequence-playback item-count="2" interval-ms="20" loop without-loop></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    expect(el.withoutLoop).to.be.true;
    const stopped = oneEvent(el, 'lr-pause');
    el.play();
    await stopped;
    expect(el.currentIndex).to.equal(1);
    expect(el.playing).to.be.false;
  });
});

it('no-ops play() when length <= 1', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="1"></lr-sequence-playback>`)) as LyraSequencePlayback;
  el.play();
  expect(el.playing).to.be.false;
});

it('keeps playing read-only: a write throws, an authored attribute starts nothing and play() reflects it', async () => {
  const probe = probeTimers((delay) => delay === 20);
  let el: LyraSequencePlayback;
  try {
    el = (await fixture(
      html`<lr-sequence-playback playing item-count="3" interval-ms="20"></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    expect(probe.pending(), 'an authored playing attribute starts no timer').to.deep.equal([]);
  } finally {
    probe.restore();
  }
  expect(el.playing).to.be.false;
  expect(() => {
    (el as unknown as { playing: boolean }).playing = true;
  }).to.throw(TypeError);
  expect(el.playing).to.be.false;
  expect(el.currentIndex).to.equal(0);

  el.play();
  expect(el.playing).to.be.true;
  expect(el.hasAttribute('playing')).to.be.true;
  el.pause();
  expect(el.playing).to.be.false;
  expect(el.hasAttribute('playing')).to.be.false;
});

it('starts nothing for an impossible request or when itemCount later grows', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="1"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;

  el.play();
  el.toggle();
  expect(el.playing).to.be.false;
  expect(el.hasAttribute('playing')).to.be.false;

  el.itemCount = 3;
  await el.updateComplete;
  expect(el.playing).to.be.false;
});

it('next()/previous()/goTo() emit lr-sequence-step without starting playback', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" current-index="2"></lr-sequence-playback>`)) as LyraSequencePlayback;
  let detail: { currentIndex: number } | undefined;
  el.addEventListener('lr-sequence-step', (e) => (detail = (e as CustomEvent).detail));
  el.next();
  expect(el.currentIndex).to.equal(3);
  expect(detail!.currentIndex).to.equal(3);
  el.previous();
  expect(el.currentIndex).to.equal(2);
  el.goTo(4);
  expect(el.currentIndex).to.equal(4);
  expect(el.playing).to.be.false;
});

it('auto-pauses on disconnect', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  el.play();
  el.remove();
  await aTimeout(0);
  expect(el.playing).to.be.false;
});

it('schedules and cancels timers in the current owner window across iframe adoption', async () => {
  const iframe = document.createElement('iframe');
  const loaded = new Promise<void>((resolve) =>
    iframe.addEventListener('load', () => resolve(), { once: true }),
  );
  document.body.append(iframe);
  await loaded;
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const originalMainSetTimeout = window.setTimeout;
  const originalMainClearTimeout = window.clearTimeout;
  const originalFrameSetTimeout = frameWindow.setTimeout;
  const originalFrameClearTimeout = frameWindow.clearTimeout;
  const mainTimerIds = new Set<number>();
  const frameTimerIds = new Set<number>();
  let mainCancellations = 0;
  let frameCancellations = 0;
  window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = originalMainSetTimeout(handler, timeout, ...args);
    if (timeout === 1000) mainTimerIds.add(id);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((id?: number) => {
    if (id !== undefined && mainTimerIds.has(id)) mainCancellations += 1;
    originalMainClearTimeout.call(window, id);
  }) as typeof window.clearTimeout;
  frameWindow.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = originalFrameSetTimeout(handler, timeout, ...args);
    if (timeout === 1000) frameTimerIds.add(id);
    return id;
  }) as typeof frameWindow.setTimeout;
  frameWindow.clearTimeout = ((id?: number) => {
    if (id !== undefined && frameTimerIds.has(id)) frameCancellations += 1;
    originalFrameClearTimeout.call(frameWindow, id);
  }) as typeof frameWindow.clearTimeout;
  let el: LyraSequencePlayback | undefined;

  try {
    el = await fixture<LyraSequencePlayback>(html`
      <lr-sequence-playback item-count="3" interval-ms="1000"></lr-sequence-playback>
    `);
    el.play();
    expect(mainTimerIds.size, 'the initial timer belongs to the main window').to.equal(1);
    frameDocument.body.append(frameDocument.adoptNode(el));
    expect(mainCancellations, 'adoption cancels the source-window timer').to.equal(1);

    el.play();
    expect(frameTimerIds.size, 'the adopted timer belongs to the iframe window').to.equal(1);
    el.remove();
    await aTimeout(0);
    expect(frameCancellations, 'disconnect cancels the iframe-window timer').to.equal(1);
  } finally {
    el?.remove();
    window.setTimeout = originalMainSetTimeout;
    window.clearTimeout = originalMainClearTimeout;
    frameWindow.setTimeout = originalFrameSetTimeout;
    frameWindow.clearTimeout = originalFrameClearTimeout;
    iframe.remove();
  }
});

it('auto-pauses when the element becomes hidden', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  el.play();
  await el.updateComplete;
  expect(el.playing).to.be.true;
  el.hidden = true;
  await el.updateComplete;
  expect(el.playing).to.be.false;
  expect(getComputedStyle(el).display).to.equal('none');
});

it('auto-pauses when length is externally reduced to <= 1 while playing', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const probe = probeTimers((delay) => delay === 20);
  try {
    el.play();
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(probe.pending()).to.deep.equal([20]);

    el.itemCount = 1;
    await el.updateComplete;

    expect(el.playing).to.be.false;
    // The play button must not be left as the only control that could stop a still-running timer:
    // the timer itself is gone, not just the `playing` flag.
    expect(probe.pending()).to.deep.equal([]);
  } finally {
    probe.restore();
  }
});

it('re-clamps index into range when length shrinks to a value still > 1', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="10" current-index="9"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  expect(el.currentIndex).to.equal(9);

  el.itemCount = 3;
  await el.updateComplete;

  expect(el.currentIndex).to.be.lessThan(3);
  expect(el.currentIndex).to.be.at.least(0);
});

it('goTo() never produces a negative index when length is at its default (0)', async () => {
  const el = (await fixture(html`<lr-sequence-playback></lr-sequence-playback>`)) as LyraSequencePlayback;
  expect(el.itemCount).to.equal(0);

  el.goTo(0);

  expect(el.currentIndex).to.be.at.least(0);
});

it('does not leak a literal "NaN" into the rendered slider max when length is non-finite, even before the next update flushes', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;

  el.itemCount = NaN;
  // goTo() reads the `maxIndex` getter synchronously, before willUpdate()
  // has had a chance to run and normalize `length` back to a finite value --
  // this isolates the getter's own guard from the willUpdate self-heal below.
  el.goTo(5);

  expect(Number.isNaN(el.currentIndex)).to.be.false;
  await el.updateComplete;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  expect(slider.max).to.not.equal('NaN');
});

it('self-heals a non-finite length back to a finite value on the next update', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;

  el.itemCount = NaN;
  await el.updateComplete;

  expect(Number.isFinite(el.itemCount)).to.be.true;
});

it('self-heals a non-finite index back to a valid value on the next update, without requiring length to also change', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" current-index="2"></lr-sequence-playback>`)) as LyraSequencePlayback;

  el.currentIndex = NaN;
  await el.updateComplete;

  // Before the fix, `next()`/`previous()` compare `index`/`length` directly
  // and stay permanently bricked once `index` is NaN (NaN comparisons are
  // always false), with nothing to ever recover them.
  expect(Number.isFinite(el.currentIndex)).to.be.true;
  el.next();
  expect(el.currentIndex).to.be.greaterThan(0);
});

it('normalizes non-finite, negative, fractional, and oversized navigation values', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3.9" current-index="2.9"></lr-sequence-playback>`)) as LyraSequencePlayback;
  expect(el.itemCount).to.equal(3);
  el.goTo(Number.NaN);
  expect(el.currentIndex).to.equal(0);

  el.itemCount = Number.POSITIVE_INFINITY;
  el.currentIndex = Number.NEGATIVE_INFINITY;
  el.goTo(Number.POSITIVE_INFINITY);
  expect(el.currentIndex).to.equal(0);
  await el.updateComplete;
  expect(el.itemCount).to.equal(0);
  expect(el.currentIndex).to.equal(0);

  el.itemCount = Number.MAX_VALUE;
  await el.updateComplete;
  expect(Number.isSafeInteger(el.itemCount)).to.be.true;
});

it('re-reads interval-ms fresh instead of baking the original value into the timer for the whole play session', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="100" interval-ms="30"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const probe = probeTimers((delay) => delay === 30 || delay === 3000);
  el.play();

  // First tick has fired (~30ms in) but not the second (~60ms in).
  await waitUntil(() => el.currentIndex === 1, 'the first tick never fired');

  // Slow playback down drastically right after the first tick. The second
  // tick was already scheduled at the old cadence, so it still lands
  // (~60ms in); the *following* reschedule is what must pick up the change.
  el.intervalMs = 3000;

  // Under the old `setInterval`-baked-at-play()-time behavior this window
  // would let several more 30ms ticks land (index climbing well past 2);
  // fixed, only the already-in-flight second tick fires and then playback
  // stalls at the new, much longer cadence.
  try {
    await waitUntil(() => el.currentIndex === 2, 'the in-flight second tick never fired');
    expect(probe.pending(), 'the reschedule picks up the new cadence').to.deep.equal([3000]);
  } finally {
    probe.restore();
    el.pause();
  }
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  await expect(el).to.be.accessible();
});

it('makes a named host the playback group while every nested playback control owns its purpose name', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" aria-label="Timeline playback"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
  const position = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;

  expect(el.getAttribute('aria-label')).to.equal('Timeline playback');
  // The host name reaches a real role owner: the host is the group, the shadow base stays bare.
  const internals = (el as unknown as { semanticInternals: ElementInternals }).semanticInternals;
  expect(internals.role).to.equal('group');
  expect(base.hasAttribute('role')).to.equal(false);
  expect(base.hasAttribute('aria-label')).to.equal(false);
  expect(button.getAttribute('aria-label')).to.equal('Play');
  expect(position.getAttribute('aria-label')).to.equal('Playback position');
  await expect(el).to.be.accessible();

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(internals.role).to.equal(null);
  expect(el.hasAttribute('aria-label')).to.equal(true);
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(base.hasAttribute('role')).to.equal(false);
  expect(base.hasAttribute('aria-label')).to.equal(false);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(base.hasAttribute('role')).to.equal(false);
  expect(base.hasAttribute('aria-label')).to.equal(false);
  expect(button.getAttribute('aria-label')).to.equal('Play');
  expect(position.getAttribute('aria-label')).to.equal('Playback position');
});

it('renders the play/pause button content as an SVG icon, not a literal glyph, and swaps it with `playing`', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = () => el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

  expect((button().querySelector('svg')) != null).to.equal(true);
  expect(button().textContent).to.not.include('▶');
  expect(button().textContent).to.not.include('❚❚');
  const playMarkup = button().innerHTML;

  el.play();
  await el.updateComplete;

  expect((button().querySelector('svg')) != null).to.equal(true);
  expect(button().innerHTML).to.not.equal(playMarkup);
});

describe('play-icon and pause-icon slots', () => {
  const shown = (node: Element): boolean => node.getBoundingClientRect().width > 0;

  it('shows the authored glyph for the current state and the built-in glyph when none is authored', async () => {
    const el = (await fixture(html`<lr-sequence-playback item-count="3">
      <b slot="play-icon">P</b><b slot="pause-icon">Q</b>
    </lr-sequence-playback>`)) as LyraSequencePlayback;
    const [play, pause] = el.querySelectorAll('b');
    const builtIn = (): boolean => shown(el.shadowRoot!.querySelector('[part="play-button"] svg')!);
    expect([shown(play!), shown(pause!), builtIn()]).to.deep.equal([true, false, false]);
    el.play();
    await el.updateComplete;
    expect([shown(play!), shown(pause!), builtIn()]).to.deep.equal([false, true, false]);
    pause!.remove();
    await el.updateComplete;
    expect([shown(play!), builtIn()]).to.deep.equal([false, true]);
  });

  it('keeps an authored interactive glyph decorative: skipped by Tab and never the click target', async () => {
    const el = (await fixture(html`<lr-sequence-playback item-count="3">
      <button slot="play-icon" type="button" aria-label="Play"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 2 10 6-10 6z" /></svg></button>
    </lr-sequence-playback>`)) as LyraSequencePlayback;
    const glyph = el.querySelector('button')!;
    let glyphClicks = 0;
    glyph.addEventListener('click', () => glyphClicks++);
    await expect(el).to.be.accessible();
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!);
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('slider');
    const rect = glyph.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      expect([el.playing, glyphClicks]).to.deep.equal([true, 0]);
    } finally {
      await resetMouse();
    }
  });
});

it('shows the disabled affordance (opacity + not-allowed cursor) on the play button when length <= 1', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="1"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

  expect(button.disabled).to.be.true;
  const style = getComputedStyle(button);
  expect(style.opacity).to.equal('0.5');
  expect(style.cursor).to.equal('not-allowed');
});

it('shows a focus ring on the play button when it receives keyboard/programmatic focus', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

  button.focus();
  await el.updateComplete;

  const style = getComputedStyle(button);
  expect(style.outlineStyle).to.equal('solid');
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineOffset).to.equal('0px');
});

it('forwards public focus and blur to the play button', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;

  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('play-button');
  el.blur();
  expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
});

it('forwards host click() to the play button', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  el.click();
  expect(el.playing).to.be.true;
  el.click();
  expect(el.playing).to.be.false;
});

it('relays one native focus/blur pair with payload and fires no prefixed alias', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  const related = document.createElement('button');
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  const sequence: string[] = [];
  el.addEventListener('focus', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('focus');
  });
  el.addEventListener('blur', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('blur');
  });
  el.addEventListener('lr-focus', () => {
    aliases.push('lr-focus');
  });
  el.addEventListener('lr-blur', () => {
    aliases.push('lr-blur');
  });

  slider.dispatchEvent(new FocusEvent('focus', {
    bubbles: true,
    composed: true,
    relatedTarget: related,
    view: window,
  }));
  slider.dispatchEvent(new FocusEvent('blur', {
    bubbles: true,
    composed: true,
    relatedTarget: related,
    view: window,
  }));

  expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
  expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
  expect(nativeEvents.every((event) => event.relatedTarget === related)).to.be.true;
  expect(sequence).to.deep.equal(['focus', 'blur']);
  expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
});

it('toggles playback when the rendered play-button is clicked', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
  const playEvent = oneEvent(el, 'lr-play');

  button.click();
  await playEvent;
  expect(el.playing).to.be.true;

  const pauseEvent = oneEvent(el, 'lr-pause');
  button.click();
  await pauseEvent;
  expect(el.playing).to.be.false;
});

it('jumps to the input value when the rendered slider fires an input event', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" current-index="0"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  const stepEvent = oneEvent(el, 'lr-sequence-step');

  // The native range exposes the same one-based ordinal announced by aria-valuetext.
  slider.value = '4';
  slider.dispatchEvent(new Event('input'));

  const { detail } = await stepEvent;
  expect(el.currentIndex).to.equal(3);
  expect(detail.currentIndex).to.equal(3);
});

it('keeps the native frame range steady through a modified arrow shortcut', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5" current-index="2"></lr-sequence-playback>`);
  const slider = el.shadowRoot!.querySelector<HTMLInputElement>('[part="slider"]')!;
  const defaults: boolean[] = [];
  let steps = 0;
  el.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') defaults.push(event.defaultPrevented);
  });
  el.addEventListener('lr-sequence-step', () => { steps++; });
  await focusByKeyboard(slider);
  await sendKeys({ press: 'Alt+ArrowLeft' });
  expect(defaults).to.deep.equal([false]);
  expect([el.currentIndex, slider.value, steps]).to.deep.equal([2, '3', 0]);
  await sendKeys({ press: 'ArrowLeft' });
  expect([el.currentIndex, slider.value, steps]).to.deep.equal([1, '2', 1]);
});

it('pins ArrowLeft/ArrowRight step direction to a fixed next/previous meaning in both LTR and RTL, independent of native engine handling', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" current-index="2"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;

  const cases: ReadonlyArray<{ direction: 'ltr' | 'rtl'; key: string; expected: number }> = [
    { direction: 'ltr', key: 'ArrowRight', expected: 3 },
    { direction: 'ltr', key: 'ArrowLeft', expected: 1 },
    { direction: 'rtl', key: 'ArrowRight', expected: 1 },
    { direction: 'rtl', key: 'ArrowLeft', expected: 3 },
  ];

  for (const testCase of cases) {
    el.setAttribute('dir', testCase.direction);
    el.currentIndex = 2;
    await el.updateComplete;

    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      const shortcut = new KeyboardEvent('keydown', { key: testCase.key, [modifier]: true, bubbles: true, cancelable: true });
      slider.dispatchEvent(shortcut);
      expect(shortcut.defaultPrevented, modifier).to.be.false;
      expect(el.currentIndex).to.equal(2);
    }

    const stepEvent = oneEvent(el, 'lr-sequence-step');
    const keydown = new KeyboardEvent('keydown', {
      key: testCase.key,
      bubbles: true,
      cancelable: true,
    });
    slider.dispatchEvent(keydown);

    const { detail } = await stepEvent;
    expect(
      keydown.defaultPrevented,
      `${testCase.direction} ${testCase.key} prevents native double handling`,
    ).to.be.true;
    expect(el.currentIndex, `${testCase.direction} ${testCase.key}`).to.equal(testCase.expected);
    expect(detail.currentIndex, `${testCase.direction} ${testCase.key} event detail`).to.equal(testCase.expected);
  }
});

it('clamps keyboard stepping at the sequence boundaries instead of wrapping or throwing', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3" current-index="0"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;

  slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.currentIndex, 'ArrowLeft at the first index stays clamped').to.equal(0);

  el.currentIndex = 2;
  await el.updateComplete;
  slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.currentIndex, 'ArrowRight at the last index stays clamped').to.equal(2);
});

it('disables the rendered slider when length <= 1', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="1"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;

  expect(slider.disabled).to.be.true;
  const style = getComputedStyle(slider);
  expect(style.opacity).to.equal('0.5');
  expect(style.cursor).to.equal('not-allowed');
});

it('shows a focus ring on the slider when it receives keyboard/programmatic focus', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;

  slider.focus();
  await el.updateComplete;

  const style = getComputedStyle(slider);
  expect(style.outlineStyle).to.equal('solid');
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineOffset).to.equal('0px');
});

it('stops the real timer when pause() is called', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" interval-ms="20"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const probe = probeTimers((delay) => delay === 20);
  try {
    el.play();
    expect(probe.pending()).to.deep.equal([20]);
    el.pause();
    expect(probe.pending(), 'pause() clears the real timer').to.deep.equal([]);
  } finally {
    probe.restore();
  }
  expect(el.currentIndex).to.equal(0);
});

it('uses one fixed development-only diagnostic for invalid intervals without exposing values', async () => {
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const originalIssuedWarnings = runtime.litIssuedWarnings;
  const originalWarn = console.warn;
  const messages: string[] = [];
  runtime.litIssuedWarnings = new Set();
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
  try {
    const el = (await fixture(html`<lr-sequence-playback item-count="1000" interval-ms="11.23456789"></lr-sequence-playback>`)) as LyraSequencePlayback;
    const probe = probeTimers();
    try {
      el.play();
      // With no clamp the delay would sit near zero; clamped, it never drops below one frame.
      expect(probe.pending()).to.deep.equal([16]);
    } finally {
      probe.restore();
    }
    el.pause();

    const small = (await fixture(
      html`<lr-sequence-playback item-count="5" interval-ms="-987654321"></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    small.play();
    small.pause();

    const invalid = (await fixture(
      html`<lr-sequence-playback item-count="5" interval-ms="9007199254740991"></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    invalid.play();
    invalid.pause();

    const huge = (await fixture(
      html`<lr-sequence-playback item-count="5" .intervalMs=${Number.NaN}></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    huge.play();
    huge.pause();

    expect(messages).to.deep.equal([
      '<lr-sequence-playback>: interval-ms is outside the supported timer range and the timer delay was clamped.',
    ]);
    expect(runtime.litIssuedWarnings!.has('lyra-sequence-playback-invalid-interval')).to.be.true;
    expect(messages.join(' ')).to.not.contain('9007199254740991');
    expect(messages.join(' ')).to.not.contain('-987654321');
    expect(messages.join(' ')).to.not.contain('NaN');

    messages.length = 0;
    delete runtime.litIssuedWarnings;
    const production = (await fixture(
      html`<lr-sequence-playback item-count="5" interval-ms="-987654320"></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    production.play();
    production.pause();
    expect(messages).to.deep.equal([]);
  } finally {
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
    console.warn = originalWarn;
  }
});

it('derives the play/pause icon size from --lr-icon-button-size via a token, not a bare literal', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

  // The glyph tracks 35% of the default 36px shared target.
  // Firefox quantizes the computed size to 1/64px (12.5938px).
  expect(Number.parseFloat(getComputedStyle(button).fontSize)).to.be.closeTo(12.6, 0.01);

  // Overriding the icon-button-size token must move the icon size with it --
  // proof the icon size is now backed by a design token instead of a bare
  // literal that can never respond to it.
  el.style.setProperty('--lr-icon-button-size', '100px');
  await el.updateComplete;
  expect(getComputedStyle(button).fontSize).to.equal('35px');
});

it('gives the play/pause button the shared minimum hit area', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLElement;

  expect(getComputedStyle(button).minInlineSize).to.equal('36px');
  expect(getComputedStyle(button).minBlockSize).to.equal('36px');
});

it('gives the enabled range slider a pointer cursor and rendered hover and pressed affordances', async () => {
  // Asserted against the rendered result rather than the stylesheet text, because a stylesheet can
  // carry a rule that never applies -- which is exactly what happened here before: the slider's ink
  // is drawn by the UA from accent-color, so nothing about the previous brightness filter could be
  // proven by matching source. Pressed is checked against hover, not against rest, so an :active
  // rule that merely duplicates :hover fails.
  const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  expect(slider.disabled, 'the fixture renders an enabled slider').to.be.false;
  expect(getComputedStyle(slider).cursor).to.equal('pointer');

  const resting = getComputedStyle(slider).accentColor;
  try {
    await hoverUntilMatched(slider, 'the range slider never reported :hover');
    await waitUntil(
      () => getComputedStyle(slider).accentColor !== resting,
      'hover moves the slider ink off its resting accent',
    );
    const hovered = getComputedStyle(slider).accentColor;

    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(slider).accentColor !== hovered,
      'pressed is a further step, not a repeat of hover',
    );
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

describe('play-button pressed paint', () => {
  async function press(button: HTMLElement): Promise<void> {
    await hoverUntilMatched(button, 'the play button never reported :hover');
    await sendMouse({ type: 'down' });
  }

  it('keeps the prior active play-button border and background defaults during a real mouse press', async () => {
    const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

    try {
      await press(button);
      const expectedBackground = resolvedInShadow(
        el,
        'background: color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
        'background-color',
      );
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === expectedBackground,
        'play button background color never reached its pressed value',
      );
      expect(getComputedStyle(button).borderTopColor).to.equal(
        resolvedInShadow(el, 'border-top-color: var(--lr-color-brand)', 'border-top-color'),
      );
    } finally {
      await resetMouse();
      el.pause();
    }
  });

  it('inherits active play-button paint from an ancestor during a real mouse press', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        style="
          --lr-sequence-playback-play-button-active-bg: rgb(7, 8, 9);
          --lr-sequence-playback-play-button-active-border-color: rgb(10, 11, 12);
        "
      >
        <lr-sequence-playback item-count="3"></lr-sequence-playback>
      </div>
    `);
    const el = wrapper.querySelector('lr-sequence-playback') as LyraSequencePlayback;
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

    try {
      await press(button);
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(7, 8, 9)',
        'play button background color never reached rgb(7, 8, 9)',
      );
      expect(getComputedStyle(button).borderTopColor).to.equal('rgb(10, 11, 12)');
    } finally {
      await resetMouse();
      el.pause();
    }
  });
});

it('chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run', async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself --
  // the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(LitElement.prototype, 'willUpdate');
  const original = (LitElement.prototype as unknown as { willUpdate?: (changed: PropertyValues) => void })
    .willUpdate;
  let called = false;
  (LitElement.prototype as unknown as { willUpdate: (changed: PropertyValues) => void }).willUpdate = function (
    this: LitElement,
    changed: PropertyValues,
  ) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate = original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown }).willUpdate;
    }
  }
});

describe('slider hover override', () => {
  it("renders a consumer's own ::part(slider):hover accent-color, with no !important", async () => {
    // Asserts the RENDERED result, not the stylesheet text: hover the slider for real and read the
    // computed accent-color back. The predecessor of this test only asserted that the internal
    // hover rule's text contained ':where(', which can never fail for the reason it claimed to
    // guard.
    //
    // What actually decides this is the cascade's encapsulation-context step (CSS Cascade 5),
    // which is sorted BEFORE specificity: between two NORMAL declarations from different shadow
    // contexts, the outer (consumer) one wins outright. Verified empirically here -- this
    // assertion still passes with the :where() removed from sequence-playback.styles.ts, i.e. the
    // internal rule cannot win this on specificity however specific it gets. What DOES break it is
    // an !important inside the shadow stylesheet, because the context ordering inverts for
    // important declarations -- and that is the regression this test discriminates against.
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-sequence-playback::part(slider):hover {
            accent-color: rgb(1, 2, 3);
          }
        </style>
        <lr-sequence-playback item-count="3"></lr-sequence-playback>
      </div>
    `);
    const el = wrapper.querySelector('lr-sequence-playback') as LyraSequencePlayback;
    const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
    expect(getComputedStyle(slider).accentColor).to.not.equal('rgb(1, 2, 3)');

    try {
      const rect = slider.getBoundingClientRect();
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      // Pointer-driven :hover settles asynchronously and at a different moment per engine.
      await waitUntil(
        () => getComputedStyle(slider).accentColor === 'rgb(1, 2, 3)',
        'the consumer ::part(slider):hover accent-color never won over the internal hover rule',
      );
    } finally {
      await resetMouse();
    }
  });
});

describe('string localization', () => {
  function playButton(el: LyraSequencePlayback): HTMLButtonElement {
    return el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
  }
  function slider(el: LyraSequencePlayback): HTMLInputElement {
    return el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  }

  it('defaults the play/pause button and slider aria-labels to English', async () => {
    const el = (await fixture(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`)) as LyraSequencePlayback;
    expect(playButton(el).getAttribute('aria-label')).to.equal('Play');
    expect(slider(el).getAttribute('aria-label')).to.equal('Playback position');

    el.play();
    await el.updateComplete;
    expect(playButton(el).getAttribute('aria-label')).to.equal('Pause');
  });

  it('announces the slider position as a localized step count rather than a bare index', async () => {
    const el = (await fixture(
      html`<lr-sequence-playback item-count="10" current-index="3" lang="ar-EG"></lr-sequence-playback>`,
    )) as LyraSequencePlayback;
    expect(slider(el).getAttribute('aria-valuetext')).to.equal('Step ٤ of ١٠');
    expect(slider(el).min).to.equal('1');
    expect(slider(el).max).to.equal('10');
    expect(slider(el).value).to.equal('4');

    el.next();
    await el.updateComplete;
    expect(slider(el).getAttribute('aria-valuetext')).to.equal('Step ٥ of ١٠');

    const translated = (await fixture(html`
      <lr-sequence-playback
        item-count="3"
        .strings=${{ playbackStepPosition: 'Étape {index} sur {total}' }}
      ></lr-sequence-playback>
    `)) as LyraSequencePlayback;
    expect(slider(translated).getAttribute('aria-valuetext')).to.equal('Étape 1 sur 3');
  });

  it('honors a strings override for play/pause/playbackPosition', async () => {
    const el = (await fixture(html`
      <lr-sequence-playback
        item-count="3"
        .strings=${{ play: 'Lire', pause: 'Pause', playbackPosition: 'Position de lecture' }}
      ></lr-sequence-playback>
    `)) as LyraSequencePlayback;
    expect(playButton(el).getAttribute('aria-label')).to.equal('Lire');
    expect(slider(el).getAttribute('aria-label')).to.equal('Position de lecture');

    el.play();
    await el.updateComplete;
    expect(playButton(el).getAttribute('aria-label')).to.equal('Pause');
  });
});

expectStaleAttribute('lr-sequence-playback', 'loop');

it('wraps from the last index back to the first on the next tick by default', async () => {
  const el = (await fixture(
    html`<lr-sequence-playback item-count="3" current-index="2" interval-ms="20"></lr-sequence-playback>`,
  )) as LyraSequencePlayback;
  const steps: number[] = [];
  el.addEventListener('lr-sequence-step', (event) => steps.push((event as CustomEvent<{ currentIndex: number }>).detail.currentIndex));
  el.play();
  await waitUntil(() => steps.length > 0, 'the looping sequence never stepped');
  el.pause();
  expect(steps[0]).to.equal(0);
  expect(el.playing).to.be.false;
});

it('leaves non-arrow slider keys to the native range input', async () => {
  const el = (await fixture(html`<lr-sequence-playback item-count="5" current-index="2"></lr-sequence-playback>`)) as LyraSequencePlayback;
  const slider = el.shadowRoot!.querySelector('[part="slider"]') as HTMLInputElement;
  const steps: number[] = [];
  el.addEventListener('lr-sequence-step', (event) => steps.push((event as CustomEvent<{ currentIndex: number }>).detail.currentIndex));
  for (const key of ['Tab', 'Enter', 'a']) {
    const keydown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    slider.dispatchEvent(keydown);
    expect(keydown.defaultPrevented, `${key} keeps its native behavior`).to.be.false;
  }
  await el.updateComplete;
  expect(el.currentIndex).to.equal(2);
  expect(steps).to.deep.equal([]);
});

describe('lr-sequence-playback remediation', () => {
  it('restores the declared tick interval when interval-ms is removed', async () => {
    const el = (await fixture(html`
      <lr-sequence-playback item-count="1000" interval-ms="50"></lr-sequence-playback>
    `)) as LyraSequencePlayback;
    const probe = probeTimers((delay) => delay === 50 || delay === 900);
    try {
      el.play();
      el.removeAttribute('interval-ms');
      await waitUntil(() => el.currentIndex === 1, 'the in-flight tick never fired');
      expect(probe.pending(), 'the next tick is scheduled at the default cadence').to.deep.equal([900]);
    } finally {
      probe.restore();
      el.pause();
    }
  });

  it('accepts autoplay-interval as a second spelling of interval-ms', async () => {
    const el = (await fixture(html`
      <lr-sequence-playback item-count="1000" autoplay-interval="40"></lr-sequence-playback>
    `)) as LyraSequencePlayback;
    expect(el.intervalMs).to.equal(40);
    expect(el.autoplayInterval).to.equal(40);
    el.autoplayInterval = 70;
    expect(el.intervalMs).to.equal(70);
    el.removeAttribute('autoplay-interval');
    expect(el.intervalMs, 'the documented default').to.equal(900);
  });

  it('shares one delay between both spellings, so the last write wins', async () => {
    const el = await fixture<LyraSequencePlayback>(html`
      <lr-sequence-playback item-count="3" autoplay-interval="40" interval-ms="60"></lr-sequence-playback>
    `);
    expect([el.intervalMs, el.autoplayInterval]).to.deep.equal([60, 60]);
    el.intervalMs = 80;
    expect(el.autoplayInterval).to.equal(80);
  });

  it('warns once for autoplay-interval and never for interval-ms', async () => {
    const usage = [{ tag: 'lr-sequence-playback', kind: 'property', name: 'autoplayInterval' }] as const;
    expect(await captureDeprecationWarnings(usage, async () => {
      await fixture(html`<lr-sequence-playback interval-ms="40"></lr-sequence-playback>`);
    })).to.have.length(0);
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback autoplay-interval="40"></lr-sequence-playback>`);
      el.autoplayInterval = 50;
    })).to.have.length(1);
  });
});

describe('play-button hover token', () => {
  it('paints the hovered play-button border from its own token', async () => {
    const el = (await fixture(html`<lr-sequence-playback data-lr-theme-scope
      item-count="3"
      style="--lr-transition-fast: 0s; --lr-sequence-playback-play-button-hover-border-color: rgb(40, 50, 60)"
    ></lr-sequence-playback>`)) as LyraSequencePlayback;
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
    try {
      await hoverUntilMatched(button, 'the play button never reported :hover');
      await waitUntil(() => getComputedStyle(button).borderTopColor === 'rgb(40, 50, 60)', 'hover border token never painted');
    } finally {
      await resetMouse();
    }
  });
});
