import { LyraIcon } from '../src/components/lr-icon.js';

// ---------------------------------------------------------------------------
// Icon libraries, remote `src`, and the sanitization pipeline
// ---------------------------------------------------------------------------

export const CIRCLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"></circle></svg>';

export const RECT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="8" height="8"></rect></svg>';

export function svgResponse(body: string, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? 'OK' : 'Not Found',
    text: () => Promise.resolve(body),
  } as Response;
}

/** Stubs `window.fetch`, returning the restore function every caller runs from a `finally`. */
export function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>): () => void {
  const original = window.fetch;
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

export const partCount = (el: LyraIcon, selector: string): number => el.shadowRoot!.querySelectorAll(selector).length;
