interface ClickHost extends HTMLElement {
  readonly disabled?: boolean | undefined;
  readonly hasUpdated?: boolean | undefined;
  readonly updateComplete: Promise<unknown>;
}

/** How many `click()` calls wait for the first render of each host. */
const waiting = /* @__PURE__ */ new WeakMap<ClickHost, number>();

/**
 * Keeps a `click()` that arrives before the first render, when the control that a `click()` override
 * forwards to does not exist yet. Use it in such an override after the disabled check:
 * `if (this.disabled || deferClick(this)) return;`.
 *
 * While `host` is connected and has not rendered this returns `true`, and `click()` runs again once
 * for each call when the first update is complete, so a host that is disabled by then stays inert.
 * Removing the host before that drops the calls, and so does a host that is disabled already. After
 * the first render, or while disconnected, it returns `false`.
 */
export function deferClick(host: ClickHost): boolean {
  if (host.hasUpdated || !host.isConnected) return false;
  if (host.disabled) return true;
  const calls = waiting.get(host);
  waiting.set(host, (calls ?? 0) + 1);
  if (calls !== undefined) return true;
  const replay = (): void => {
    const count = waiting.get(host) ?? 0;
    waiting.delete(host);
    for (let call = 0; call < count && host.hasUpdated && host.isConnected; call += 1) host.click();
  };
  // A failed first update has reported its own error. A listener that throws is reported by click().
  void host.updateComplete.then(replay, () => { waiting.delete(host); });
  return true;
}
