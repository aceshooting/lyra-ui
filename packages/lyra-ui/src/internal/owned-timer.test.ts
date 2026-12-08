import { expect, waitUntil } from '@open-wc/testing';
import { OwnedFrame, OwnedInterval, OwnedTimeout } from './owned-timer.js';

describe('realm-owned schedules', () => {
  it('clears the owner window and rejects callbacks from cancelled generations', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const originalSet = window.setTimeout;
    const originalClear = window.clearTimeout;
    const callbacks: Array<() => void> = [];
    const cleared: number[] = [];
    window.setTimeout = ((callback: TimerHandler) => {
      callbacks.push(callback as () => void);
      return callbacks.length;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) cleared.push(handle);
    }) as typeof window.clearTimeout;
    try {
      const timer = new OwnedTimeout(host);
      let calls = 0;
      timer.schedule(10, () => { calls += 1; });
      timer.schedule(10, () => { calls += 10; });
      expect(cleared).to.deep.equal([1]);
      callbacks[0]?.();
      expect(calls).to.equal(0);
      callbacks[1]?.();
      expect(calls).to.equal(10);
      expect(timer.pending).to.be.false;
      timer.schedule(10, () => { calls += 100; });
      host.remove();
      callbacks[2]?.();
      expect(calls).to.equal(10);
      timer.cancel();
      expect(cleared).to.deep.equal([1, 3]);
    } finally {
      host.remove();
      window.setTimeout = originalSet;
      window.clearTimeout = originalClear;
    }
  });

  it('keeps recurring intervals and frames separately cancellable', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const originalInterval = window.setInterval;
    const originalClearInterval = window.clearInterval;
    const originalFrame = window.requestAnimationFrame;
    const originalCancelFrame = window.cancelAnimationFrame;
    let intervalCallback: (() => void) | undefined;
    let frameCallback: FrameRequestCallback | undefined;
    const cleared: string[] = [];
    window.setInterval = ((callback: TimerHandler) => {
      intervalCallback = callback as () => void;
      return 41;
    }) as typeof window.setInterval;
    window.clearInterval = ((handle?: number) => { cleared.push(`interval:${handle}`); }) as typeof window.clearInterval;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      frameCallback = callback;
      return 42;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((handle: number) => { cleared.push(`frame:${handle}`); }) as typeof window.cancelAnimationFrame;
    try {
      const interval = new OwnedInterval(host);
      const frame = new OwnedFrame(host);
      let ticks = 0;
      interval.schedule(100, () => { ticks += 1; });
      frame.schedule(() => { ticks += 10; });
      intervalCallback?.();
      intervalCallback?.();
      frameCallback?.(100);
      expect(ticks).to.equal(12);
      expect(frame.pending).to.be.false;
      interval.cancel();
      frame.schedule(() => { ticks += 100; });
      frame.cancel();
      intervalCallback?.();
      frameCallback?.(200);
      expect(ticks).to.equal(12);
      expect(cleared).to.deep.equal(['interval:41', 'frame:42']);
    } finally {
      host.remove();
      window.setInterval = originalInterval;
      window.clearInterval = originalClearInterval;
      window.requestAnimationFrame = originalFrame;
      window.cancelAnimationFrame = originalCancelFrame;
    }
  });
});

describe('realm-owned schedules without a usable owner', () => {
  it('schedules nothing for a disconnected host or a document without a browsing context', async () => {
    const detached = document.createElement('div');
    const ownerless = document.implementation.createHTMLDocument('ownerless');
    const inert = ownerless.body.appendChild(ownerless.createElement('div'));
    const connected = document.body.appendChild(document.createElement('div'));
    let ran = 0;
    try {
      for (const host of [detached, inert]) {
        const timeout = new OwnedTimeout(host);
        const interval = new OwnedInterval(host);
        const frame = new OwnedFrame(host);
        timeout.schedule(0, () => { ran += 1; });
        interval.schedule(1, () => { ran += 1; });
        frame.schedule(() => { ran += 1; });
        expect([timeout.pending, interval.pending, frame.pending], host.isConnected ? 'ownerless document' : 'disconnected').to.deep.equal([false, false, false]);
      }

      const timeout = new OwnedTimeout(connected);
      const interval = new OwnedInterval(connected);
      const frame = new OwnedFrame(connected);
      timeout.schedule(0, () => { ran += 100; });
      interval.schedule(1_000_000, () => {});
      frame.schedule(() => {});
      expect([timeout.pending, interval.pending, frame.pending], 'a connected host schedules').to.deep.equal([true, true, true]);
      await waitUntil(() => ran >= 100);
      interval.cancel();
      frame.cancel();
      await new Promise<void>((resolve) => { window.setTimeout(resolve, 30); });
      expect(ran, 'nothing scheduled for the unusable hosts ever ran').to.equal(100);
    } finally {
      connected.remove();
    }
  });
});

describe('realm-owned schedules whose host left before they fired', () => {
  it('stop reporting pending, and a stale interval stops firing', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const originals = [window.setTimeout, window.setInterval, window.clearInterval, window.requestAnimationFrame] as const;
    const fire: Array<() => void> = [];
    const cleared: number[] = [];
    window.setTimeout = ((callback: TimerHandler) => fire.push(callback as () => void)) as typeof window.setTimeout;
    window.setInterval = ((callback: TimerHandler) => fire.push(callback as () => void)) as typeof window.setInterval;
    window.clearInterval = ((handle?: number) => { if (handle !== undefined) cleared.push(handle); }) as typeof window.clearInterval;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => fire.push(() => callback(0))) as typeof window.requestAnimationFrame;
    try {
      const timeout = new OwnedTimeout(host);
      const interval = new OwnedInterval(host);
      const frame = new OwnedFrame(host);
      let calls = 0;
      timeout.schedule(10, () => { calls++; });
      interval.schedule(10, () => { calls++; });
      frame.schedule(() => { calls++; });
      host.remove();
      for (const callback of fire) callback();
      expect([calls, timeout.pending, interval.pending, frame.pending, cleared]).to.deep.equal([0, false, false, false, [2]]);
    } finally {
      [window.setTimeout, window.setInterval, window.clearInterval, window.requestAnimationFrame] = originals;
      host.remove();
    }
  });
});
