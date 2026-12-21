
export const IMAGE_DATA_URI =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

/** Stubs `window.fetch` for the duration of one test, restoring the original
 *  afterward. `@sinonjs/fake-timers` is unavailable in this test environment
 *  (see `<lr-stream-status>`'s test file), but this needs no timers at
 *  all -- a plain function swap is enough to control a real fetch() call. */
export function stubFetch(
  impl: (url: string, init?: RequestInit) => Promise<Response>
): () => void {
  const original = window.fetch;
  window.fetch = ((url: string, init?: RequestInit) =>
    impl(url, init)) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

export function textResponse(body: string, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Not Found",
    text: () => Promise.resolve(body),
  } as Response;
}
