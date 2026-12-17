import { waitUntil } from '@open-wc/testing';
import type { LyraPdfViewer } from '../src/components/lr-pdf-viewer.js';

export function response(ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as Response;
}

export function stubFetch(): () => void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(response())) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

export const PAGE_TEXTS: Record<number, string> = {
  1: "Overall revenue grew 12% year over year, driven by strong demand.",
  2: "This page has entirely unrelated content about operating costs.",
  3: "A closing summary page with nothing quotable in it.",
};

// `textContentSource` is opaque as far as pdf-viewer.class.ts is concerned -- it's only ever handed
// straight through to `new pdfjsLib.TextLayer({ textContentSource, ... })` -- so the fake tags it with
// the source page number instead of a real ReadableStream. That lets `FakeTextLayer.render()` read the
// page number directly off its own constructor options. A shared `static currentPage` set by a
// wrapping `getPage()` was tried first, but it races: `getPageText()` (used by the text-quote anchor
// scan) also calls `doc.getPage()` for pages it never renders, so a concurrent scan could overwrite the
// static between a real page's `getPage()` call and its `TextLayer.render()` actually running.
export class FakeTextLayer {
  static lastContainer: HTMLElement | null = null;
  constructor(
    private options: {
      container: HTMLElement;
      textContentSource?: unknown;
    }
  ) {
    FakeTextLayer.lastContainer = options.container;
  }
  async render(): Promise<void> {
    const chunks: string[] = [];
    const source = this.options.textContentSource;
    if (source && typeof source === 'object' && 'getReader' in source && typeof source.getReader === 'function') {
      const reader = (source as ReadableStream<unknown>).getReader();
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        const value = result.value as { items?: Array<{ str?: unknown; hasEOL?: unknown }> };
        for (const item of value.items ?? []) {
          if (typeof item.str === 'string') chunks.push(item.str);
          chunks.push(item.hasEOL === true ? '\n' : ' ');
        }
      }
    }
    const text = chunks.join('').trim();
    const doc = this.options.container.ownerDocument;
    for (const word of text.split(" ")) {
      const span = doc.createElement("span");
      span.textContent = word;
      this.options.container.appendChild(span);
      this.options.container.appendChild(doc.createTextNode(" "));
    }
  }
  cancel(): void {}
}

export function fakeTextContentStream(
  items: readonly { str?: string; hasEOL?: boolean; fontName?: string }[],
): ReadableStream<unknown> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue({ items, styles: {}, lang: 'en' });
      controller.close();
    },
  });
}

export function fakePage(pageNumber: number) {
  const items = (PAGE_TEXTS[pageNumber] ?? '')
    .split(' ')
    .map((str) => ({ str, hasEOL: false }));
  return {
    pageNumber,
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
      width: 200 * scale,
      height: 300 * scale,
      scale,
    }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    streamTextContent: () => fakeTextContentStream(items),
    getTextContent: () =>
      Promise.resolve({
        items,
      }),
  };
}

export function fakeDocument(numPages: number) {
  return {
    numPages,
    getPage: (pageNumber: number) => Promise.resolve(fakePage(pageNumber)),
  };
}

export function installFakeLoader(
  el: LyraPdfViewer,
  doc: ReturnType<typeof fakeDocument> | null,
  reject = false
): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
    Promise.resolve({
      getDocument: () => ({
        promise: reject
          ? Promise.reject(new Error("bad PDF"))
          : Promise.resolve(doc),
      }),
      GlobalWorkerOptions: { workerSrc: "" },
      TextLayer: FakeTextLayer,
    });
}

export async function waitFor(el: LyraPdfViewer, selector: string): Promise<void> {
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null);
  await el.updateComplete;
}

// `[part="page"]`/`[part="text-layer"]` render inside `<lr-virtual-list>`'s own nested shadow root
// (see the pre-existing "virtualizes pages" test above) -- painted search marks live there too, not
// directly in `el.shadowRoot`.
export function listShadowRoot(el: LyraPdfViewer): ShadowRoot {
  return el.shadowRoot!.querySelector("lr-virtual-list")!.shadowRoot!;
}

export function fakeDocumentWithText(
  pages: string[],
  outline: unknown[] | null = null
) {
  return {
    numPages: pages.length,
    getPage: (pageNumber: number) => {
      const items = (pages[pageNumber - 1] ?? '').split(' ').map(str => ({ str, hasEOL: false }));
      return Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => fakeTextContentStream(items),
        getTextContent: () => Promise.resolve({ items }),
      });
    },
    getOutline: () => Promise.resolve(outline),
    getDestination: (name: string) =>
      Promise.resolve([{ num: Number(name.replace("dest", "")), gen: 0 }]),
    getPageIndex: (ref: { num: number }) => Promise.resolve(ref.num),
  };
}

/** A promise plus its externally-callable resolve/reject, for precisely timing a stale in-flight
 *  `load()` against a later superseding `src` change. */
export function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
