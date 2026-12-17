

export const SIMPLE_XML = '<root><item id="1">First</item><item id="2">Second</item></root>';

export const RSS_XML = '<rss><channel><title>Feed</title><item><link href="https://a.test">A</link></item></channel></rss>';

/** Stubs `window.fetch` for the duration of one test, restoring the original afterward --
 *  mirrors `document-preview.test.ts`'s helper of the same name. */
export function stubFetch(impl: (url: string, init?: RequestInit) => Promise<Response>): () => void {
  const original = window.fetch;
  window.fetch = ((url: string, init?: RequestInit) => impl(url, init)) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

export function textResponse(body: string, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: ok ? 'OK' : 'Not Found',
    headers: { get: () => null },
    text: () => Promise.resolve(body),
  } as unknown as Response;
}
