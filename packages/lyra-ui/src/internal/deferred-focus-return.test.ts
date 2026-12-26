import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import {
  cancelDeferredFocusReturn,
  captureFocusReturnOpener,
  recordOpenerSurroundings,
  scheduleDeferredFocusReturn,
  targetNearRemoved,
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

  it('recovers focus to a sibling when a direct body child opener is removed, and respects an explicit scope', async () => {
    const before = document.createElement('button');
    before.textContent = 'Before';
    const removed = document.createElement('button');
    removed.textContent = 'Removed';
    const after = document.createElement('button');
    after.textContent = 'After';
    const host = document.createElement('section');
    document.body.append(before, removed, after, host);
    try {
      recordOpenerSurroundings(removed);
      removed.remove();
      expect(targetNearRemoved(removed, host) === after).to.equal(true);
    } finally {
      before.remove();
      removed.remove();
      after.remove();
      host.remove();
    }

    const outer = await fixture<HTMLDivElement>(html`
      <div>
        <button id="background">Background</button>
        <section id="modal">
          <button id="first">First</button>
          <button id="opener">Opener</button>
        </section>
        <section id="closing"></section>
      </div>
    `);
    const modal = outer.querySelector<HTMLElement>('#modal')!;
    const first = outer.querySelector<HTMLButtonElement>('#first')!;
    const opener = outer.querySelector<HTMLButtonElement>('#opener')!;
    const closing = outer.querySelector<HTMLElement>('#closing')!;
    recordOpenerSurroundings(opener);
    opener.remove();
    expect(targetNearRemoved(opener, closing, modal) === first).to.equal(true);

    // When every focusable sibling inside the modal is removed, fallback stays inside the modal scope.
    const loneWrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="outside">Outside</button>
        <section id="scoped-modal" tabindex="-1"><button id="only">Only</button></section>
        <section id="unfocusable-modal"><button id="only-unfocusable">Only</button></section>
        <section id="scoped-closing"></section>
      </div>
    `);
    const scopedModal = loneWrapper.querySelector<HTMLElement>('#scoped-modal')!;
    const only = loneWrapper.querySelector<HTMLButtonElement>('#only')!;
    const unfocusableModal = loneWrapper.querySelector<HTMLElement>('#unfocusable-modal')!;
    const onlyUnfocusable = loneWrapper.querySelector<HTMLButtonElement>('#only-unfocusable')!;
    const scopedClosing = loneWrapper.querySelector<HTMLElement>('#scoped-closing')!;
    recordOpenerSurroundings(only);
    only.remove();
    expect(targetNearRemoved(only, scopedClosing, scopedModal) === scopedModal).to.equal(true);
    recordOpenerSurroundings(onlyUnfocusable);
    onlyUnfocusable.remove();
    expect(targetNearRemoved(onlyUnfocusable, scopedClosing, unfocusableModal) === null).to.equal(true);
    // An opener that lived outside the surviving scope must not hijack its panel container.
    const outsideOpener = loneWrapper.querySelector<HTMLButtonElement>('#outside')!;
    recordOpenerSurroundings(outsideOpener);
    outsideOpener.remove();
    expect(targetNearRemoved(outsideOpener, scopedClosing, scopedModal) === null).to.equal(true);
  });

  it('preserves a surviving deferred return across disconnect when requested and honors synchronous focus moves', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener">Opener</button>
        <button id="sibling">Sibling</button>
        <button id="moved">Moved</button>
        <section id="host"></section>
      </div>
    `);
    const opener = container.querySelector<HTMLButtonElement>('#opener')!;
    const sibling = container.querySelector<HTMLButtonElement>('#sibling')!;
    const moved = container.querySelector<HTMLButtonElement>('#moved')!;
    const host = Object.assign(container.querySelector<HTMLElement>('#host')!, {
      updateComplete: Promise.resolve(true),
    });

    // 1. Synchronous focus move (landedIsFallback: false) is never overwritten on the deferred frame.
    opener.focus();
    moved.focus();
    scheduleDeferredFocusReturn({
      host,
      candidates: () => [opener],
      landedIsFallback: false,
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(document.activeElement === moved).to.equal(true);

    // 2. surviveDisconnect keeps rescue alive when the dialog host removes itself on after-hide.
    opener.focus();
    recordOpenerSurroundings(opener);
    scheduleDeferredFocusReturn({
      host,
      candidates: () => [opener],
      surviveDisconnect: true,
    });
    host.remove();
    cancelDeferredFocusReturn(host, { preserveSurviving: true });
    opener.remove();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(document.activeElement === sibling).to.equal(true);
  });
});
