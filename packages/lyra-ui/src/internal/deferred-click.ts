import type { ReactiveController, ReactiveControllerHost } from 'lit';

interface ClickHost extends HTMLElement, ReactiveControllerHost {
  readonly disabled?: boolean | undefined;
  readonly hasUpdated?: boolean | undefined;
}

/** The `click()` calls that wait for the first render of each host. */
const waiting = /* @__PURE__ */ new WeakMap<ClickHost, ReactiveController & { calls: number }>();

/**
 * Keeps a `click()` that arrives before the first render, when the control that a `click()` override
 * forwards to does not exist yet. Use it in such an override after every check that makes the
 * component ignore a click: `if (this.loading || deferClick(this)) return;`. A disabled host, also
 * one that a fieldset disables, is checked here.
 *
 * While `host` is connected and has not rendered this returns `true`, and `click()` runs again once
 * for each call when the first update is complete, so a host that is disabled by then stays inert.
 * Removing the host before that drops the calls, also when it is inserted again, and so does a host
 * that is disabled already. After the first render, or while disconnected, it returns `false`.
 *
 * `owner` is the element that renders the control, for a host that only describes it.
 */
export function deferClick(host: ClickHost, owner: Pick<ClickHost, 'hasUpdated' | 'updateComplete'> = host): boolean {
  const rendered = (): boolean => Boolean(host.hasUpdated && owner.hasUpdated);
  if (rendered() || !host.isConnected) return false;
  if (host.disabled || host.matches(':disabled')) return true;
  const queued = waiting.get(host);
  if (queued) {
    queued.calls += 1;
    return true;
  }
  const queue = {
    calls: 1,
    hostDisconnected(): void {
      queue.calls = 0;
      waiting.delete(host);
    },
  };
  waiting.set(host, queue);
  host.addController(queue);
  const replay = (): void => {
    // A removal has emptied this queue, and a new one may wait since.
    if (queue.calls > 0) waiting.delete(host);
    for (; queue.calls > 0 && rendered(); queue.calls -= 1) {
      try {
        host.click();
      } catch (error) {
        // A throwing override is reported like the error of any task, never as a stray rejection.
        if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
      }
    }
    host.removeController(queue);
  };
  // A failed first update has reported its own error, and without a render nothing is clicked.
  const ready = owner === host ? host.updateComplete : host.updateComplete.then(() => owner.updateComplete);
  void ready.then(replay, replay);
  return true;
}
