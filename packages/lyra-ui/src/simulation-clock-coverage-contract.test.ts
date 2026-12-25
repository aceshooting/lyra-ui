import { expect } from '@open-wc/testing';
import { createSimulationClock, SimulationClockError, simulationClockLifetime, type ClockScheduler } from './simulation-clock.js';

function scheduler() {
  let next = 0;
  const jobs = new Map<number, () => void>();
  const api: ClockScheduler = {
    monotonicNow: () => 0, epochNow: () => 1000,
    requestFrame: callback => { const id = ++next; jobs.set(id, callback); return id; },
    cancelFrame: handle => { jobs.delete(handle as number); },
  };
  return { api, jobs };
}

describe('simulation clock command contract', () => {
  it('rejects an unknown mode and a non-function listener without changing state', () => {
    const time = scheduler(), clock = createSimulationClock({ range: [0, 1000], instant: 10 }, { scheduler: time.api });
    try {
      const before = clock.snapshot;
      expect(() => clock.setMode('paused' as never)).to.throw(SimulationClockError, 'invalid-options');
      expect(() => clock.subscribe(42 as never)).to.throw(SimulationClockError, 'invalid-listener');
      expect(clock.snapshot).to.equal(before);
      expect(time.jobs.size).to.equal(0);
    } finally { clock.dispose(); }
  });

  it('keeps the snapshot for an identical range and moves it when only the end changes', () => {
    const time = scheduler(), clock = createSimulationClock({ range: [0, 1000], instant: 10 }, { scheduler: time.api });
    try {
      const before = clock.snapshot;
      clock.setRange([0, 1000]);
      expect(clock.snapshot).to.equal(before);
      clock.setRange([0, 2000]);
      expect(clock.snapshot.range).to.deep.equal([0, 2000]);
      expect(clock.snapshot.instant).to.equal(10);
    } finally { clock.dispose(); }
  });

  it('releases a subscription whose abort signal refuses the listener, and rethrows', () => {
    const time = scheduler(), clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: time.api });
    const refusal = new Error('listener refused');
    let deliveries = 0;
    const signal = {
      aborted: false,
      addEventListener() { throw refusal; },
      removeEventListener() {},
    } as unknown as AbortSignal;
    try {
      let thrown: unknown;
      try { clock.subscribe(() => deliveries++, { signal }); } catch (error) { thrown = error; }
      expect(thrown).to.equal(refusal);
      clock.seek(20);
      expect(deliveries).to.equal(0);
      expect(time.jobs.size).to.equal(0);
    } finally { clock.dispose(); }
  });

  it('reads the owner wall clock for live mode under the default capabilities', () => {
    const clock = createSimulationClock({ range: [0, 4_102_444_800_000], instant: 0 });
    try {
      const before = Date.now();
      clock.setMode('live');
      const after = Date.now();
      expect(clock.snapshot.mode).to.equal('live');
      expect(clock.snapshot.instant).to.be.within(before, after);
    } finally { clock.dispose(); }
  });
});

describe('simulation clock lifetime', () => {
  it('knows only its own clocks and answers a late dispose hook at once', () => {
    const time = scheduler(), clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: time.api });
    for (const value of [5, null, undefined, {}]) expect(simulationClockLifetime(value)).to.equal(undefined);
    const lifetime = simulationClockLifetime(clock)!, calls: string[] = [];
    const remove = lifetime.onDispose(() => calls.push('removed'));
    remove();
    lifetime.onDispose(() => calls.push('early'));
    clock.dispose();
    lifetime.onDispose(() => calls.push('late'))();
    expect(calls).to.deep.equal(['early', 'late']);
  });

  it('skips delivery hooks removed or disposed by an earlier one', () => {
    for (const ending of ['remove', 'dispose'] as const) {
      const time = scheduler(), clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: time.api });
      const lifetime = simulationClockLifetime(clock)!, calls: string[] = [];
      let removeSecond = (): void => {};
      lifetime.onDelivery(() => { calls.push('first'); if (ending === 'remove') removeSecond(); else clock.dispose(); });
      removeSecond = lifetime.onDelivery(() => { calls.push('second'); });
      clock.subscribe(() => {});
      clock.seek(10);
      clock.play();
      for (const job of [...time.jobs.values()]) job();
      expect(calls, ending).to.deep.equal(['first']);
      clock.dispose();
    }
  });
});

it('reports a failing lifetime hook and still runs the others', () => {
  const time = scheduler(), errors: string[] = [], calls: string[] = [];
  const clock = createSimulationClock({ range: [0, 1000], instant: 0 }, { scheduler: time.api, onSubscriberError: error => { errors.push((error as Error).message); } });
  const lifetime = simulationClockLifetime(clock)!;
  lifetime.onDelivery(() => { throw new Error('delivery'); });
  lifetime.onDelivery(() => { calls.push('delivery'); });
  lifetime.onDispose(() => { throw new Error('dispose'); });
  lifetime.onDispose(() => { calls.push('dispose'); });
  clock.subscribe(() => {});
  clock.play();
  for (const job of [...time.jobs.values()]) job();
  clock.dispose();
  expect(calls).to.deep.equal(['delivery', 'dispose']);
  expect(errors).to.deep.equal(['delivery', 'dispose']);
});
