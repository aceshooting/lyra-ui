import type { PptxTextSearchResult, PptxViewerApi } from '../src/components/viewers/pptx-viewer/pptx-loader.js';

export function zipWithDeclaredSize(uncompressedBytes = 1): ArrayBuffer {
  const localSize = 32;
  const directorySize = 47;
  const source = new ArrayBuffer(localSize + directorySize + 22);
  const view = new DataView(source);
  view.setUint32(0, 0x04034b50, true);
  view.setUint32(18, 1, true);
  view.setUint32(22, uncompressedBytes, true);
  view.setUint16(26, 1, true);
  view.setUint8(30, 0x61);
  view.setUint8(31, 0);
  view.setUint32(localSize, 0x02014b50, true);
  view.setUint32(localSize + 20, 1, true);
  view.setUint32(localSize + 24, uncompressedBytes, true);
  view.setUint16(localSize + 28, 1, true);
  view.setUint32(localSize + 42, 0, true);
  view.setUint8(localSize + 46, 0x61);
  const endOffset = localSize + directorySize;
  view.setUint32(endOffset, 0x06054b50, true);
  view.setUint16(endOffset + 8, 1, true);
  view.setUint16(endOffset + 10, 1, true);
  view.setUint32(endOffset + 12, directorySize, true);
  view.setUint32(endOffset + 16, localSize, true);
  return source;
}

export function response(ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(zipWithDeclaredSize()),
  } as unknown as Response;
}

/** A promise plus its externally-callable resolve/reject, for precisely timing a stale in-flight
 *  `mount()` against a later superseding `src` change. */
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

export function fakeModule(
  slideCount = 2,
  searchResults: PptxTextSearchResult[] = []
) {
  const calls = {
    open: 0,
    openOptions: undefined as Record<string, unknown> | undefined,
    goToSlide: 0,
    destroy: 0,
    searchText: 0,
    highlightSearchResult: 0,
    clearSearchHighlights: 0,
    renderThumbnail: 0,
    disposeThumbnail: 0,
    highlighted: [] as PptxTextSearchResult[],
  };
  const viewer = new EventTarget() as PptxViewerApi;
  viewer.slideCount = slideCount;
  viewer.currentSlideIndex = 0;
  viewer.goToSlide = async (index: number) => {
    calls.goToSlide++;
    viewer.currentSlideIndex = index;
    viewer.dispatchEvent(new CustomEvent("slidechange", { detail: { index } }));
  };
  viewer.searchText = () => {
    calls.searchText++;
    return searchResults;
  };
  viewer.highlightSearchResult = async (result) => {
    calls.highlightSearchResult++;
    calls.highlighted.push(result);
    return { dispose() {} };
  };
  viewer.renderThumbnailToContainer = (index, container, options) => {
    calls.renderThumbnail++;
    const preview = document.createElement("div");
    preview.dataset["slideIndex"] = String(index);
    preview.dataset["width"] = String(options?.width);
    container.append(preview);
    return {
      ready: Promise.resolve(),
      dispose() {
        calls.disposeThumbnail++;
        preview.remove();
      },
    };
  };
  viewer.clearSearchHighlights = () => {
    calls.clearSearchHighlights++;
  };
  viewer.destroy = () => {
    calls.destroy++;
  };
  return {
    calls,
    viewer,
    module: {
      PptxViewer: {
        open: async (_input: ArrayBuffer, _container: HTMLElement, options?: Record<string, unknown>) => {
          calls.openOptions = options;
          calls.open++;
          return viewer;
        },
      },
      RECOMMENDED_ZIP_LIMITS: {},
    } as never,
  };
}

export function stubFetch(ok = true): () => void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(response(ok))) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}
