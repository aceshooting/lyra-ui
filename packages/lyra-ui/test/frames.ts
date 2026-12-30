/** Waits for one animation frame in the supplied document's realm. */
export function nextFrame(doc: Document = document): Promise<void> {
  const view = doc.defaultView;
  return view ? new Promise<void>((resolve) => view.requestAnimationFrame(() => resolve())) : Promise.resolve();
}

/** Polls on animation frames, returning the first value that satisfies the predicate. */
export async function waitFor<T>(read: () => T, until: (value: T) => boolean, timeoutMs = 2000): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = read();
    if (until(value)) return value;
    if (performance.now() - start > timeoutMs) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    }
    await nextFrame();
  }
}

/** Waits for two queued paint opportunities in the supplied document's realm. */
export async function twoFrames(doc: Document = document): Promise<void> {
  await nextFrame(doc);
  await nextFrame(doc);
}

/** Flushes Lit updates for a set of elements before the next frame. */
export async function settle(elements: readonly { updateComplete: Promise<unknown> }[], doc: Document = document): Promise<void> {
  await Promise.all(elements.map((element) => element.updateComplete));
  await nextFrame(doc);
}

/** Keeps every animation frame of the test window back until the returned function runs them. */
export function holdFrames(): () => void {
  const { requestAnimationFrame: request, cancelAnimationFrame: cancel } = window;
  const held = new Map<number, FrameRequestCallback>();
  let next = 0;
  window.requestAnimationFrame = (callback) => { held.set(--next, callback); return next; };
  window.cancelAnimationFrame = (handle) => { if (!held.delete(handle)) cancel.call(window, handle); };
  return () => {
    Object.assign(window, { requestAnimationFrame: request, cancelAnimationFrame: cancel });
    const due = [...held.values()];
    held.clear();
    for (const callback of due) callback(performance.now());
  };
}
