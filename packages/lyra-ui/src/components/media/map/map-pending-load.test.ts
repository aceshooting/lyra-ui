import { expect } from '@open-wc/testing';
import { observePromise, pendingPromiseObserverCount, PendingLoadTracker } from './map-pending-load.js';

describe('map-pending-load', () => {
  it('shares one pending subscription set and clears observer count on cancel and settle', async () => {
    let resolvePending!: (value: string) => void;
    const shared = new Promise<string>((resolve) => { resolvePending = resolve; });
    const received: string[] = [];

    const cancelA = observePromise(shared, (value) => { received.push(`a:${value}`); });
    const cancelB = observePromise(shared, (value) => { received.push(`b:${value}`); });
    expect(pendingPromiseObserverCount(shared)).to.equal(2);

    cancelA();
    cancelA();
    expect(pendingPromiseObserverCount(shared)).to.equal(1);

    resolvePending('ready');
    await shared;
    await Promise.resolve();
    expect(received).to.deep.equal(['b:ready']);
    expect(pendingPromiseObserverCount(shared)).to.equal(0);

    cancelB();
    expect(pendingPromiseObserverCount(shared)).to.equal(0);
  });

  it('drops rejected subscriptions on cancel and delivers rejections to active subscribers', async () => {
    let rejectPending!: (reason: unknown) => void;
    const shared = new Promise<string>((_, reject) => { rejectPending = reject; });
    const errors: unknown[] = [];

    const cancelA = observePromise(shared, () => undefined, (reason) => { errors.push(`a:${String(reason)}`); });
    observePromise(shared, () => undefined);
    observePromise(shared, () => undefined, (reason) => { errors.push(`b:${String(reason)}`); });
    cancelA();
    expect(pendingPromiseObserverCount(shared)).to.equal(2);

    rejectPending('boom');
    await shared.catch(() => undefined);
    await Promise.resolve();
    expect(errors).to.deep.equal(['b:boom']);
    expect(pendingPromiseObserverCount(shared)).to.equal(0);
  });

  it('tracks pending observations per instance and settles observeSettled on cancel', async () => {
    const tracker = new PendingLoadTracker();
    let resolveSlow!: (value: number) => void;
    const slow = new Promise<number>((resolve) => { resolveSlow = resolve; });
    let fulfilled = 0;
    let cancelled = 0;

    const singleCancel = tracker.observe(slow, () => { fulfilled += 1; });
    singleCancel();
    singleCancel();
    expect(tracker.pendingCount).to.equal(0);

    const settled = tracker.observeSettled(
      slow,
      () => { fulfilled += 1; },
      undefined,
      () => { cancelled += 1; },
    );
    expect(tracker.pendingCount).to.equal(1);
    expect(pendingPromiseObserverCount(slow)).to.equal(1);

    tracker.cancelAll();
    await settled;
    expect(tracker.pendingCount).to.equal(0);
    expect(pendingPromiseObserverCount(slow)).to.equal(0);
    expect(cancelled).to.equal(1);

    resolveSlow(42);
    await slow;
    await Promise.resolve();
    expect(fulfilled).to.equal(0);
  });

  it('resolves observeSettled on fulfillment and rejection without leaking pending counts', async () => {
    const tracker = new PendingLoadTracker();
    const outcomes: string[] = [];

    await tracker.observeSettled(
      Promise.resolve('ok'),
      (value) => { outcomes.push(value); },
      () => { outcomes.push('unexpected'); },
    );
    await tracker.observeSettled(
      Promise.reject(new Error('nope')),
      () => { outcomes.push('unexpected'); },
      (reason) => { outcomes.push((reason as Error).message); },
    );

    expect(outcomes).to.deep.equal(['ok', 'nope']);
    expect(tracker.pendingCount).to.equal(0);
  });

  it('isolates subscriber exceptions and still notifies sibling subscribers', async () => {
    const originalReportError = globalThis.reportError;
    const reported: unknown[] = [];
    globalThis.reportError = (error: unknown) => { reported.push(error); };
    try {
      let resolvePending!: (value: string) => void;
      const shared = new Promise<string>((resolve) => { resolvePending = resolve; });
      const seen: string[] = [];

      observePromise(shared, () => { throw new Error('isolated'); });
      observePromise(shared, (value) => { seen.push(value); });
      resolvePending('ok');
      await shared;
      await Promise.resolve();

      expect(seen).to.deep.equal(['ok']);
      expect(reported.length).to.equal(1);
      expect((reported[0] as Error).message).to.equal('isolated');
    } finally {
      globalThis.reportError = originalReportError;
    }
  });
});
