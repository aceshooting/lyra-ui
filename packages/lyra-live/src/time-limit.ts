/** Waiting that ends on time: with the work, with its caller's signal, or after a limit, also when the work ignores its signal. */

/** Waiting ended before the work did. */
export class LiveStoppedError extends Error {
  constructor(readonly code: 'aborted' | 'timeout') {
    super(code);
    this.name = 'LiveStoppedError';
  }
}

/** Settle with `work`, or with `undefined` as soon as `signal` aborts. */
export async function orAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  // Attach a rejection sink so a promise that rejects after `signal` already aborted never escapes unhandled.
  void work.catch(() => undefined);
  let stop = (): void => undefined;
  const aborted = new Promise<undefined>(resolve => { stop = () => resolve(undefined); });
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

/**
 * Run `work` with a signal that follows `parent` and ends after `ms` milliseconds; at that moment the
 * returned promise rejects with a `LiveStoppedError`.
 */
export function withTimeLimit<T>(work: (signal: AbortSignal) => Promise<T>, parent: AbortSignal, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => stop('timeout'), ms);
    const onAbort = (): void => stop('aborted');
    const release = (): void => {
      clearTimeout(timer);
      parent.removeEventListener('abort', onAbort);
    };
    function stop(code: 'aborted' | 'timeout'): void {
      release();
      reject(new LiveStoppedError(code));
      controller.abort();
    }
    if (parent.aborted) {
      onAbort();
      return;
    }
    parent.addEventListener('abort', onAbort, { once: true });
    try {
      void Promise.resolve(work(controller.signal)).then(resolve, reject).finally(release);
    } catch (error: unknown) {
      release();
      reject(error);
    }
  });
}

/** How long a conversation store or host request hook may take to answer. */
const STORE_TIMEOUT_MS = 10_000;
/** How long a server host hook (`authorize`, `identify`, `rateLimit`, `turnOptions`, `context`) may take. */
const HOOK_TIMEOUT_MS = 10_000;
/** The same in a page: a server may take those 10 seconds, and a slow connection has to send the record first. */
export const PAGE_STORE_TIMEOUT_MS = 30_000;

/**
 * Wait for what `work` asks a conversation store. All of it together has `ms`, by default 10 seconds; a
 * store that has not answered by then counts as one that failed. Nothing else ends the wait, so a turn
 * is still saved when its reader has left. The signal aborts with the limit: `work` then asks the store
 * nothing more.
 */
export function askStore<T>(work: (signal: AbortSignal) => Promise<T>, ms = STORE_TIMEOUT_MS): Promise<T> {
  // The async function also takes a store that throws at once or returns no promise.
  return withTimeLimit(async signal => work(signal), new AbortController().signal, ms);
}

/** Wait for a host hook (`authorize`, `identify`, `rateLimit`, `turnOptions`, `context`), capped by `ms` and `parent`. */
export function askHook<T>(work: (signal: AbortSignal) => T | Promise<T>, parent: AbortSignal, ms = HOOK_TIMEOUT_MS): Promise<T> {
  return withTimeLimit(async signal => work(signal), parent, ms);
}

/** Attach a no-op rejection handler when `value` is a Promise or thenable, preventing unhandled rejections. */
export function ignoreRejection(value: unknown): void {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return;
  try {
    const then = (value as PromiseLike<unknown>).then;
    if (typeof then === 'function') void Promise.resolve(value).catch(() => undefined);
  } catch {
    // A throwing `then` getter must not disrupt the caller.
  }
}

/** Invoke a fire-and-forget host callback, swallowing both synchronous throws and rejected promises. */
export function invokeSafe(fn: () => unknown): void {
  try {
    ignoreRejection(fn());
  } catch {
    // Observability or cleanup must not affect the turn or response.
  }
}
