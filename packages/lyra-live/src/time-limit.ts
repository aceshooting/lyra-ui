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
    void work(controller.signal).then(resolve, reject).finally(release);
  });
}
