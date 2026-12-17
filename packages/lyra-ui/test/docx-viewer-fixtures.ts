import { fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraDocxViewer } from '../src/components/lr-docx-viewer.js';
import { supportsCustomHighlights } from '../src/internal/text-highlights.js';
import { MINIMAL_DOCX_BASE64 } from '../src/components/viewers/docx-viewer/fixtures/minimal-docx-fixture.js';

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

export function stubFetch(
  buffer: ArrayBuffer,
  ok = true,
  view: Window = window,
): () => void {
  const original = view.fetch;
  view.fetch = (() => Promise.resolve({ ok, status: ok ? 200 : 500, statusText: ok ? 'OK' : 'Server Error', arrayBuffer: () => Promise.resolve(buffer) } as Response)) as typeof view.fetch;
  return () => { view.fetch = original; };
}

export function useLibrary(el: LyraDocxViewer, deps: unknown): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(deps);
}

export const BUFFER = base64ToArrayBuffer(MINIMAL_DOCX_BASE64);

/** Fixtures a `<lr-docx-viewer>`, stubs `mammoth.convertToHtml` to resolve `markup` verbatim and
 *  `DOMPurify.sanitize` to the identity function, then sets `src` and awaits the loaded
 *  `[part="content"]` region. Mirrors the `useLibrary`/`stubFetch` primitives every other test in
 *  this file already uses -- just packaged as one helper for the anchor/search tests below, which
 *  don't otherwise care about the conversion/sanitization pipeline itself. */
export async function loadWithMarkup(markup: string): Promise<{ el: LyraDocxViewer; restore: () => void }> {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, {
    mammoth: { convertToHtml: () => Promise.resolve({ value: markup, messages: [] }) },
    DOMPurify: { sanitize: (value: string) => value },
  });
  const restore = stubFetch(BUFFER);
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  return { el, restore };
}

/** Whether a `text-quote` highlight painted with `tone` is currently visible, via whichever paint
 *  path this browser uses -- the CSS Custom Highlight API registers ranges with no DOM element to
 *  query, so this checks the shared `CSS.highlights` registry directly there, and falls back to the
 *  `<mark data-lr-highlight-tone>` element the fallback path creates otherwise. Mirrors
 *  `<lr-markdown>`'s own equivalent test helper. */
export function highlightPainted(el: LyraDocxViewer, tone = 'accent'): boolean {
  if (supportsCustomHighlights()) {
    const registry = (globalThis as unknown as { CSS: { highlights: Map<string, { size: number }> } }).CSS.highlights;
    return (registry.get(`lr-highlight-${tone}`)?.size ?? 0) > 0;
  }
  return el.shadowRoot!.querySelector(`[part="content"] mark[data-lr-highlight-tone="${tone}"]`) !== null;
}
