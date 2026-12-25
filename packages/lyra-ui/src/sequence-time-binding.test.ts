import { expect, fixture, html } from '@open-wc/testing';
import './components/lr-sequence-playback.js';
import type { LyraSequencePlayback } from './components/media/sequence-playback/sequence-playback.class.js';
import { createSimulationClock, SimulationClockError } from './simulation-clock.js';
import { createTimeIndex } from './time-index.js';
import { bindSequencePlayback, SequenceTimeBindingError } from './sequence-time-binding.js';
import { registerSequencePlayback, type SequencePlaybackCommands } from './internal/sequence-playback-binding.js';

it('projects actual shared time silently and emits one synchronous manual step after pause', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="8" current-index="4"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [100, 1000], instant: 200 });
  const events: string[] = [];
  for (const name of ['lr-play', 'lr-pause', 'lr-sequence-step']) el.addEventListener(name, () => events.push(name));
  const release = bindSequencePlayback(el, clock, createTimeIndex([100, 200, 1000]));
  expect(el.itemCount).to.equal(3); expect(el.currentIndex).to.equal(1); expect(events).to.deep.equal([]);
  clock.play(); expect(el.playing).to.equal(true);
  events.length = 0; el.goTo(1);
  expect(events).to.deep.equal(['lr-pause', 'lr-sequence-step']);
  expect(el.currentIndex).to.equal(1);
  events.length = 0; el.next(); expect(el.currentIndex).to.equal(2); expect(events).to.deep.equal(['lr-sequence-step']);
  events.length = 0; el.next(); expect(events).to.deep.equal([]);
  release(); await el.updateComplete;
  expect(el.itemCount).to.equal(8); expect(el.currentIndex).to.equal(4); expect(el.playing).to.equal(false);
  expect(events).to.deep.equal([]); clock.dispose();
});

it('keeps range-clamped indices honest and releases one control without pausing another', async () => {
  const first = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  const second = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [1000, 2000], instant: 1000 });
  const index = createTimeIndex([0, 3000]);
  bindSequencePlayback(first, clock, index); bindSequencePlayback(second, clock, index);
  first.goTo(1); expect(clock.snapshot.instant).to.equal(2000); expect(first.currentIndex).to.equal(0);
  clock.seek(1000); clock.play(); expect(second.playing).to.equal(true);
  first.hidden = true; await first.updateComplete;
  expect(clock.snapshot.playing).to.equal(true); expect(second.playing).to.equal(true);
  clock.dispose(); await second.updateComplete;
  expect(second.itemCount).to.equal(0); expect(second.playing).to.equal(false);
  expect(() => second.pause()).not.to.throw();
});

it('rejects unsupported and overlapping owners without disturbing state and honors preabort', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100], instant: 0 });
  const index = createTimeIndex([0, 100]);
  expect(() => bindSequencePlayback(document.createElement('div'), clock, index)).to.throw(SequenceTimeBindingError);
  const abort = new AbortController(); abort.abort();
  bindSequencePlayback(el, clock, index, { signal: abort.signal }); expect(el.itemCount).to.equal(3);
  const release = bindSequencePlayback(el, clock, index);
  expect(() => bindSequencePlayback(el, clock, index)).to.throw(SequenceTimeBindingError);
  release(); const newer = bindSequencePlayback(el, clock, index); release();
  expect(el.itemCount).to.equal(2); newer(); clock.dispose();
});

it('restores pending standalone normalization silently without timer revival', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="8" current-index="7"></lr-sequence-playback>`);
  el.itemCount = 2;
  const clock = createSimulationClock({ range: [0, 1], instant: 0 });
  let steps = 0; el.addEventListener('lr-sequence-step', () => steps++);
  const release = bindSequencePlayback(el, clock, createTimeIndex([0, 1])); release();
  await el.updateComplete;
  expect(el.currentIndex).to.equal(1); expect(steps).to.equal(0); expect(el.playing).to.equal(false);
  clock.dispose();
});

it('defers a reentrant same-index manual action once without an immediate duplicate step', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  let frame: (() => void) | undefined;
  const clock = createSimulationClock({ range: [0, 100], instant: 0 }, { scheduler: {
    monotonicNow: () => 0, epochNow: () => 0,
    requestFrame: callback => { frame = callback; return callback; }, cancelFrame: () => { frame = undefined; },
  } });
  bindSequencePlayback(el, clock, createTimeIndex([0, 100]));
  let steps = 0; el.addEventListener('lr-sequence-step', () => steps++);
  clock.subscribe(value => { if (value.instant === 10) el.goTo(0); });
  clock.seek(10); expect(steps).to.equal(0);
  frame?.(); expect(steps).to.equal(1); expect(clock.snapshot.instant).to.equal(0);
  clock.dispose();
});

it('reports one step for a manual jump combined with other commands during a delivery', async () => {
  for (const order of [['jump', 'play'], ['play', 'jump']] as const) {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
    let frame: (() => void) | undefined;
    const clock = createSimulationClock({ range: [0, 100], instant: 0 }, { scheduler: {
      monotonicNow: () => 0, epochNow: () => 0,
      requestFrame: callback => { frame = callback; return callback; }, cancelFrame: () => { frame = undefined; },
    } });
    bindSequencePlayback(el, clock, createTimeIndex([0, 100]));
    let steps = 0; el.addEventListener('lr-sequence-step', () => steps++);
    clock.subscribe(value => {
      if (value.instant === 10) for (const command of order) if (command === 'jump') el.goTo(0); else el.play();
    });
    clock.seek(10);
    for (let turn = 0; turn < 3; turn += 1) frame?.();
    expect([steps, clock.snapshot.instant], order.join()).to.deep.equal([1, 0]);
    clock.dispose();
  }
});

it('preserves a reentrant attachment acquired during clock catch-up and revalidates host state', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="8"></lr-sequence-playback>`);
  let mono = 0;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => mono, epochNow: () => 0, requestFrame: () => 1, cancelFrame: () => undefined,
  } });
  let innerRelease: (() => void) | undefined;
  clock.subscribe(value => {
    if (value.instant === 100 && !innerRelease) innerRelease = bindSequencePlayback(el, clock, createTimeIndex([0, 100, 1000]));
  });
  clock.play(); mono = 100;
  expect(() => bindSequencePlayback(el, clock, createTimeIndex([0, 1000]))).to.throw(SequenceTimeBindingError);
  expect(el.itemCount).to.equal(3);
  expect(() => bindSequencePlayback(el, clock, createTimeIndex([0, 1000]))).to.throw(SequenceTimeBindingError);
  innerRelease?.(); expect(el.itemCount).to.equal(8); clock.dispose();

  const target = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4"></lr-sequence-playback>`);
  mono = 0;
  const other = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => mono, epochNow: () => 0, requestFrame: () => 1, cancelFrame: () => undefined,
  } });
  other.subscribe(value => { if (value.instant === 100) target.hidden = true; });
  other.play(); mono = 100;
  expect(() => bindSequencePlayback(target, other, createTimeIndex([0, 1000]))).to.throw(SequenceTimeBindingError);
  expect(target.itemCount).to.equal(4);
  // Failed outer installation must leave neither a binding marker nor a retained
  // subscription that projects into this control after it becomes available again.
  target.hidden = false;
  other.seek(200); expect(target.itemCount).to.equal(4);
  const recovered = bindSequencePlayback(target, other, createTimeIndex([0, 1000]));
  expect(target.itemCount).to.equal(2); recovered(); expect(target.itemCount).to.equal(4);
  other.dispose();
});


it('releases a subscription acquired after abort during clock catch-up without leaving scheduled frames', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5" current-index="3"></lr-sequence-playback>`);
  const abort = new AbortController(), frames = new Set<() => void>();
  let mono = 0;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => mono, epochNow: () => 0,
    requestFrame: callback => { frames.add(callback); return callback; },
    cancelFrame: handle => { frames.delete(handle as () => void); },
  } });
  const stop = clock.subscribe(snapshot => { if (snapshot.instant === 100) abort.abort(); });
  try {
    clock.play(); mono = 100;
    const release = bindSequencePlayback(el, clock, createTimeIndex([0, 100, 1000]), { signal: abort.signal });
    expect(abort.signal.aborted).to.equal(true);
    expect(el.itemCount).to.equal(5);
    expect(el.currentIndex).to.equal(3);
    expect(el.playing).to.equal(false);
    stop(); release(); release();
    expect(clock.snapshot.playing).to.equal(true);
    expect(frames.size, 'no retired binding may keep the clock scheduling frames').to.equal(0);

    const recovered = bindSequencePlayback(el, clock, createTimeIndex([0, 100, 1000]));
    expect(el.itemCount).to.equal(3); expect(el.currentIndex).to.equal(1);
    expect(el.playing).to.equal(true); expect(frames.size).to.equal(1);
    recovered();
    expect(el.itemCount).to.equal(5); expect(el.currentIndex).to.equal(3);
    expect(frames.size).to.equal(0);
  } finally { stop(); clock.dispose(); }
});

it('rejects disposal during clock catch-up without acquiring control ownership', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="5" current-index="3"></lr-sequence-playback>`);
  let mono = 0;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => mono, epochNow: () => 0, requestFrame: () => 1, cancelFrame: () => undefined,
  } });
  clock.subscribe(snapshot => { if (snapshot.instant === 100) clock.dispose(); });
  try {
    clock.play(); mono = 100;
    expect(() => bindSequencePlayback(el, clock, createTimeIndex([0, 100, 1000]))).to.throw(SimulationClockError, 'disposed');
    expect(el.itemCount).to.equal(5); expect(el.currentIndex).to.equal(3);
    expect(el.playing).to.equal(false);
    const replacement = createSimulationClock({ range: [0, 1000], instant: 1000 });
    try {
      const release = bindSequencePlayback(el, replacement, createTimeIndex([0, 1000]));
      expect(el.itemCount).to.equal(2); expect(el.currentIndex).to.equal(1);
      release(); expect(el.itemCount).to.equal(5); expect(el.currentIndex).to.equal(3);
    } finally { replacement.dispose(); }
  } finally { clock.dispose(); }
});


it('rejects malformed binding options without invoking accessors or taking ownership', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" current-index="2"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100], instant: 100 }), index = createTimeIndex([0, 100]);
  let reads = 0;
  const accessor = Object.defineProperty({}, 'signal', { get() { reads++; return new AbortController().signal; } });
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  const invalid = [null, [], () => undefined, { extra: true }, { [Symbol('extra')]: true }, accessor, revoked.proxy,
    { signal: {} }, { signal: { addEventListener() {}, removeEventListener() {}, aborted: 1 } }];
  try {
    for (const value of invalid) {
      expect(() => Reflect.apply(bindSequencePlayback, undefined, [el, clock, index, value])).to.throw(SequenceTimeBindingError, 'invalid-options');
      expect(el.itemCount).to.equal(4); expect(el.currentIndex).to.equal(2);
      expect(clock.snapshot.instant).to.equal(100);
    }
    expect(reads).to.equal(0);
    const release = bindSequencePlayback(el, clock, index, { signal: undefined });
    expect(el.itemCount).to.equal(2); expect(el.currentIndex).to.equal(1);
    release(); expect(el.itemCount).to.equal(4); expect(el.currentIndex).to.equal(2);
  } finally { clock.dispose(); }
});

it('rejects unregistered clock and index lookalikes without reserving the control', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100], instant: 0 }), index = createTimeIndex([0, 100]);
  try {
    expect(() => bindSequencePlayback(el, { ...clock }, index)).to.throw(SequenceTimeBindingError, 'invalid-clock');
    expect(() => bindSequencePlayback(el, clock, { ...index })).to.throw(SequenceTimeBindingError, 'invalid-index');
    expect(el.itemCount).to.equal(4);
    const release = bindSequencePlayback(el, clock, index);
    expect(el.itemCount).to.equal(2); release(); expect(el.itemCount).to.equal(4);
  } finally { clock.dispose(); }
});

it('rejects a disposed clock before changing standalone state', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" current-index="2"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100], instant: 0 }); clock.dispose();
  expect(() => bindSequencePlayback(el, clock, createTimeIndex([0, 100]))).to.throw(SimulationClockError, 'disposed');
  expect(el.itemCount).to.equal(4); expect(el.currentIndex).to.equal(2);
  el.previous(); expect(el.currentIndex).to.equal(1);
});

for (const state of ['hidden', 'disconnected'] as const) {
  it(`rejects a ${state} control and allows binding when it becomes active again`, async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4"></lr-sequence-playback>`);
    const parent = el.parentNode!;
    const clock = createSimulationClock({ range: [0, 100], instant: 100 }), index = createTimeIndex([0, 100]);
    try {
      if (state === 'hidden') { el.hidden = true; await el.updateComplete; } else el.remove();
      expect(() => bindSequencePlayback(el, clock, index)).to.throw(SequenceTimeBindingError, 'inactive-control');
      expect(el.itemCount).to.equal(4);
      if (state === 'hidden') el.hidden = false; else parent.appendChild(el);
      await el.updateComplete;
      const release = bindSequencePlayback(el, clock, index);
      expect(el.itemCount).to.equal(2); expect(el.currentIndex).to.equal(1);
      release(); expect(el.itemCount).to.equal(4);
    } finally { clock.dispose(); }
  });
}

for (const timestamps of [[], [50]]) {
  it(`keeps a ${timestamps.length}-item binding inert under play and boundary navigation`, async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" current-index="2"></lr-sequence-playback>`);
    const clock = createSimulationClock({ range: [0, 100], instant: 25 });
    try {
      const release = bindSequencePlayback(el, clock, createTimeIndex(timestamps));
      const revision = clock.snapshot.revision;
      el.play(); el.toggle(); el.next(); el.previous();
      expect(clock.snapshot.revision).to.equal(revision); expect(clock.snapshot.playing).to.equal(false);
      expect(el.itemCount).to.equal(timestamps.length); expect(el.currentIndex).to.equal(0); expect(el.playing).to.equal(false);
      el.goTo(10);
      expect(clock.snapshot.instant).to.equal(timestamps.length ? 50 : 25);
      expect(el.currentIndex).to.equal(0);
      release(); expect(el.itemCount).to.equal(4); expect(el.currentIndex).to.equal(2);
    } finally { clock.dispose(); }
  });
}

it('normalizes nonfinite and fractional navigation before seeking shared time', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100], instant: 50 });
  try {
    bindSequencePlayback(el, clock, createTimeIndex([0, 50, 100]));
    for (const [input, expected] of [[NaN, 0], [Infinity, 0], [-Infinity, 0], [-1, 0], [1.9, 1], [99, 2]]) {
      el.goTo(input!);
      expect(el.currentIndex).to.equal(expected); expect(clock.snapshot.instant).to.equal(expected! * 50);
    }
  } finally { clock.dispose(); }
});

it('keeps a manual step when a second command is queued during the same clock delivery', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  let frame: (() => void) | undefined;
  const clock = createSimulationClock({ range: [0, 100], instant: 0 }, { scheduler: {
    monotonicNow: () => 0, epochNow: () => 0,
    requestFrame: callback => { frame = callback; return callback; }, cancelFrame: () => { frame = undefined; },
  } });
  try {
    bindSequencePlayback(el, clock, createTimeIndex([0, 100]));
    let steps = 0; el.addEventListener('lr-sequence-step', () => steps++);
    clock.subscribe(snapshot => { if (snapshot.instant === 10) { el.goTo(0); el.pause(); } });
    clock.seek(10); expect(steps).to.equal(0);
    frame?.();
    expect(steps).to.equal(1); expect(clock.snapshot.instant).to.equal(0);
    expect(clock.snapshot.playing).to.equal(false); expect(el.currentIndex).to.equal(0);
  } finally { clock.dispose(); }
});

it('plays a continuous range without requiring indexed items', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback duration-ms="100"></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 100000], instant: 10 });
  try {
    const release = bindSequencePlayback(el, clock, createTimeIndex([]));
    el.play();
    expect(clock.snapshot.playing).to.equal(true);
    expect(el.playing).to.equal(true);
    el.toggle();
    expect(clock.snapshot.playing).to.equal(false);
    expect(el.playing).to.equal(false);
    release();
  } finally { clock.dispose(); }
});

it('does not re-emit lr-sequence-seek on no-op or reentrant non-seek commands while honoring explicit seek and goTo', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback duration-ms="1000" with-rate></lr-sequence-playback>`);
  let frame: (() => void) | undefined;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => 0, epochNow: () => 0,
    requestFrame: callback => { frame = callback; return callback; }, cancelFrame: () => { frame = undefined; },
  } });
  const seeks: number[] = [];
  el.addEventListener('lr-sequence-seek', event => { seeks.push(event.detail.timeMs); });
  try {
    const release = bindSequencePlayback(el, clock, createTimeIndex([0, 500, 1000]));
    clock.seek(500);
    expect(seeks).to.deep.equal([500]);

    // No-op pause and no-op rate selection after a seek must not re-emit lr-sequence-seek.
    seeks.length = 0;
    el.pause();
    await el.updateComplete;
    const rateSelect = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;
    rateSelect.value = '1';
    rateSelect.dispatchEvent(new Event('change'));
    expect(seeks).to.deep.equal([]);

    // No-op play/toggle at the end of the range after a seek must not re-emit lr-sequence-seek.
    clock.seek(1000);
    seeks.length = 0;
    el.play();
    el.toggle();
    el.pause();
    expect(seeks).to.deep.equal([]);

    // Explicit same-position seek() and goTo() still emit one lr-sequence-seek each.
    el.seek(1000);
    expect(seeks).to.deep.equal([1000]);
    seeks.length = 0;
    el.goTo(2);
    expect(seeks).to.deep.equal([1000]);

    // A reentrant no-op pause queued during a seek delivery must not re-emit lr-sequence-seek on the next frame.
    clock.subscribe(snapshot => { if (snapshot.instant === 500) el.pause(); });
    seeks.length = 0;
    clock.seek(500);
    expect(seeks).to.deep.equal([500]);
    frame?.();
    expect(seeks).to.deep.equal([500]);
    release();
  } finally { clock.dispose(); }
});

it('rejects falsy non-undefined signal options and skips clock subscription if aborted during listener registration', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" current-index="2"></lr-sequence-playback>`);
  let mono = 0;
  let scheduled = 0;
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: {
    monotonicNow: () => mono, epochNow: () => 0,
    requestFrame: () => ++scheduled, cancelFrame: () => undefined,
  } });
  const index = createTimeIndex([0, 1000]);
  try {
    for (const signal of [null, false, 0, ''] as const) {
      expect(() => bindSequencePlayback(el, clock, index, { signal: signal as unknown as AbortSignal }))
        .to.throw(SequenceTimeBindingError, 'invalid-options');
      expect(el.itemCount).to.equal(4);
      expect(el.currentIndex).to.equal(2);
    }

    clock.play();
    mono = 250;
    const abort = new AbortController();
    const add = abort.signal.addEventListener.bind(abort.signal);
    const remove = abort.signal.removeEventListener.bind(abort.signal);
    let removals = 0;
    Object.defineProperty(abort.signal, 'addEventListener', {
      configurable: true,
      value: (...args: Parameters<AbortSignal['addEventListener']>) => {
        abort.abort();
        add(...args);
      },
    });
    Object.defineProperty(abort.signal, 'removeEventListener', {
      configurable: true,
      value: (...args: Parameters<AbortSignal['removeEventListener']>) => {
        removals += 1;
        remove(...args);
      },
    });
    const release = bindSequencePlayback(el, clock, index, { signal: abort.signal });
    expect(clock.snapshot.instant, 'clock catch-up must not run after abort during listener setup').to.equal(0);
    expect(scheduled).to.equal(0);
    expect(el.itemCount).to.equal(4);
    expect(removals).to.equal(1);
    release();
  } finally { clock.dispose(); }
});

it('ignores commands a control still holds after its release', () => {
  const control = document.body.appendChild(document.createElement('div'));
  let commands: SequencePlaybackCommands | undefined;
  registerSequencePlayback(control, {
    available: () => true, timeMode: () => false,
    attach: value => { commands = value; return { project: () => {}, release: () => {}, current: () => true }; },
  });
  const clock = createSimulationClock({ range: [0, 200], instant: 0 });
  try {
    const release = bindSequencePlayback(control, clock, createTimeIndex([0, 100, 200]));
    commands!.goTo(1);
    expect(clock.snapshot.instant).to.equal(100);
    release();
    commands!.goTo(2);
    commands!.play();
    expect([clock.snapshot.instant, clock.snapshot.playing]).to.deep.equal([100, false]);
  } finally { clock.dispose(); control.remove(); }
});

it('steps back to the previous item, and stays on the first one', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback></lr-sequence-playback>`);
  const clock = createSimulationClock({ range: [0, 200], instant: 100 });
  const release = bindSequencePlayback(el, clock, createTimeIndex([0, 100, 200]));
  el.previous();
  expect([clock.snapshot.instant, el.currentIndex]).to.deep.equal([0, 0]);
  el.previous();
  expect([clock.snapshot.instant, el.currentIndex]).to.deep.equal([0, 0]);
  release();
  clock.dispose();
});

it('takes an unreadable seek as the start, and moves nothing after an abort during the first projection', () => {
  const control = document.body.appendChild(document.createElement('div'));
  const abort = new AbortController();
  let commands: SequencePlaybackCommands | undefined;
  let onProject = (): void => {};
  let releases = 0;
  registerSequencePlayback(control, {
    available: () => true, timeMode: () => true,
    attach: value => { commands = value; return { project: () => { onProject(); }, release: () => { releases += 1; }, current: () => true }; },
  });
  const clock = createSimulationClock({ range: [50, 200], instant: 100 });
  try {
    const release = bindSequencePlayback(control, clock, createTimeIndex([50, 200]));
    commands!.seek(20);
    expect(clock.snapshot.instant).to.equal(70);
    commands!.seek(Number.NaN);
    expect(clock.snapshot.instant).to.equal(50);
    release();
    expect(releases).to.equal(1);
    onProject = () => { abort.abort(); };
    bindSequencePlayback(control, clock, createTimeIndex([50, 200]), { signal: abort.signal });
    expect(releases, 'the aborted binding let go').to.equal(2);
    commands!.seek(100);
    expect(clock.snapshot.instant).to.equal(50);
  } finally { clock.dispose(); control.remove(); }
});
