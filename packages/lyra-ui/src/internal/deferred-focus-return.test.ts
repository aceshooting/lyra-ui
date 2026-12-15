import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import {
  cancelDeferredFocusReturn,
  captureFocusReturnOpener,
  scheduleDeferredFocusReturn,
} from './deferred-focus-return.js';

describe('captureFocusReturnOpener', () => {
  it('returns null when nothing focusable holds focus (body or documentElement)', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <section id="host"><button id="inside">Inside</button></section>
        <button id="outside">Outside</button>
      </div>
    `);
    const host = root.querySelector<HTMLElement>('#host')!;
    const outside = root.querySelector<HTMLButtonElement>('#outside')!;
    const inside = root.querySelector<HTMLButtonElement>('#inside')!;

    await focusByKeyboard(outside);
    expect(captureFocusReturnOpener(host)?.id ?? null).to.equal('outside');

    await focusByKeyboard(inside);
    expect(captureFocusReturnOpener(host)?.tagName ?? null).to.equal(null);

    inside.blur();
    expect(document.activeElement === document.body).to.equal(true);
    expect(captureFocusReturnOpener(host)?.tagName ?? null).to.equal(null);

    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDoc = frame.contentDocument!;
    const frameHost = frameDoc.createElement('section');
    frameDoc.body.append(frameHost);
    expect(captureFocusReturnOpener(frameHost)?.tagName ?? null).to.equal(null);

    frameDoc.documentElement.tabIndex = -1;
    frameDoc.documentElement.focus();
    expect(frameDoc.activeElement === frameDoc.documentElement).to.equal(true);
    expect(captureFocusReturnOpener(frameHost)?.tagName ?? null).to.equal(null);
  });
});

describe('DeferredFocusReturn frame cancellation', () => {
  it('cancels a queued requestAnimationFrame on cancel() and on rescheduling, and does not cancel an already-run frame', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDoc = frame.contentDocument!;
    const frameWin = frame.contentWindow!;
    const host = Object.assign(frameDoc.createElement('section'), {
      updateComplete: Promise.resolve(true),
    });
    const target = frameDoc.createElement('button');
    target.id = 'target';
    frameDoc.body.append(host, target);

    const originalRaf = frameWin.requestAnimationFrame.bind(frameWin);
    const originalCancelRaf = frameWin.cancelAnimationFrame.bind(frameWin);
    const queued = new Map<number, FrameRequestCallback>();
    const cancelled: number[] = [];
    let nextId = 100;
    let candidateCalls = 0;

    frameWin.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      const id = ++nextId;
      queued.set(id, callback);
      return id;
    };
    frameWin.cancelAnimationFrame = (id: number): void => {
      cancelled.push(id);
      queued.delete(id);
    };

    try {
      // 1. Explicit cancel() cancels the queued animation frame.
      scheduleDeferredFocusReturn({
        host,
        candidates: () => {
          candidateCalls += 1;
          return [target];
        },
      });
      await Promise.resolve();
      await Promise.resolve();
      expect([...queued.keys()]).to.deep.equal([101]);

      cancelDeferredFocusReturn(host);
      expect(cancelled).to.deep.equal([101]);
      expect(queued.size).to.equal(0);
      expect(candidateCalls).to.equal(0);

      // 2. Rescheduling cancels the previous queued animation frame.
      scheduleDeferredFocusReturn({
        host,
        candidates: () => {
          candidateCalls += 1;
          return [target];
        },
      });
      await Promise.resolve();
      await Promise.resolve();
      expect([...queued.keys()]).to.deep.equal([102]);

      scheduleDeferredFocusReturn({
        host,
        candidates: () => {
          candidateCalls += 1;
          return [target];
        },
      });
      expect(cancelled).to.deep.equal([101, 102]);
      await Promise.resolve();
      await Promise.resolve();
      expect([...queued.keys()]).to.deep.equal([103]);

      // 3. Running clears the stored disposer so a later cancel() does not cancel the spent frame.
      const callback = queued.get(103)!;
      queued.delete(103);
      callback(0);
      expect(candidateCalls).to.equal(1);
      expect(frameDoc.activeElement?.id ?? null).to.equal('target');

      cancelDeferredFocusReturn(host);
      expect(cancelled).to.deep.equal([101, 102]);
    } finally {
      cancelDeferredFocusReturn(host);
      frameWin.requestAnimationFrame = originalRaf;
      frameWin.cancelAnimationFrame = originalCancelRaf;
    }
  });

  it('cancels a queued timeout when the owner document is hidden', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDoc = frame.contentDocument!;
    const frameWin = frame.contentWindow!;
    const host = Object.assign(frameDoc.createElement('section'), {
      updateComplete: Promise.resolve(true),
    });
    const target = frameDoc.createElement('button');
    target.id = 'hidden-target';
    frameDoc.body.append(host, target);

    const hiddenDescriptor = Object.getOwnPropertyDescriptor(frameDoc, 'hidden');
    Object.defineProperty(frameDoc, 'hidden', { configurable: true, value: true });

    const originalSetTimeout = frameWin.setTimeout.bind(frameWin);
    const originalClearTimeout = frameWin.clearTimeout.bind(frameWin);
    const queuedTimers = new Map<number, () => void>();
    const clearedTimers: number[] = [];
    let nextTimer = 200;

    frameWin.setTimeout = ((handler: TimerHandler): number => {
      const id = ++nextTimer;
      if (typeof handler === 'function') queuedTimers.set(id, handler as () => void);
      return id;
    }) as typeof frameWin.setTimeout;
    frameWin.clearTimeout = ((id?: number): void => {
      if (typeof id === 'number') {
        clearedTimers.push(id);
        queuedTimers.delete(id);
      }
    }) as typeof frameWin.clearTimeout;

    try {
      scheduleDeferredFocusReturn({
        host,
        candidates: () => [target],
      });
      await Promise.resolve();
      await Promise.resolve();
      expect([...queuedTimers.keys()]).to.deep.equal([201]);

      cancelDeferredFocusReturn(host);
      expect(clearedTimers).to.deep.equal([201]);
      expect(queuedTimers.size).to.equal(0);
    } finally {
      cancelDeferredFocusReturn(host);
      frameWin.setTimeout = originalSetTimeout;
      frameWin.clearTimeout = originalClearTimeout;
      if (hiddenDescriptor) Object.defineProperty(frameDoc, 'hidden', hiddenDescriptor);
      else Reflect.deleteProperty(frameDoc, 'hidden');
    }
  });
});
