import { createOptionalPeerLoader } from '../../../internal/optional-peer-capabilities.js';

interface EpubNavigationItem {
  id?: string;
  href: string;
  label?: string;
  subitems?: EpubNavigationItem[];
}

interface EpubSearchResult {
  cfi: string;
  excerpt?: string;
}

interface EpubSpineItem {
  load(request?: unknown): unknown;
  find(query: string): Promise<EpubSearchResult[]> | EpubSearchResult[];
  unload(): void;
}

interface EpubContents {
  window?: Window;
}

interface EpubLocation {
  start?: { cfi?: string; href?: string };
}

interface EpubAnnotations {
  highlight(
    cfi: string,
    data: Record<string, unknown>,
    callback?: (() => void) | undefined,
    className?: string,
    styles?: Record<string, unknown>,
  ): unknown;
  remove(cfi: string, type: string): void;
}

interface EpubRendition {
  annotations: EpubAnnotations;
  display(target?: string): Promise<void>;
  prev(): Promise<void>;
  next(): Promise<void>;
  on(type: 'relocated', callback: (location: EpubLocation) => void): void;
  on(type: 'selected', callback: (cfiRange: string, contents: EpubContents) => void): void;
}

/** @internal */
export interface EpubBook {
  ready: Promise<void>;
  navigation?: { toc?: EpubNavigationItem[] };
  spine?: { spineItems?: EpubSpineItem[] };
  load(...args: unknown[]): Promise<unknown>;
  renderTo(element: Element, options?: Record<string, unknown>): EpubRendition;
  destroy(): void;
}

type EpubFactory = (data: ArrayBuffer) => EpubBook;

function isEpubFactory(value: unknown): value is EpubFactory {
  return typeof value === 'function';
}

let override: Promise<EpubFactory | null> | undefined;

const epub = /* @__PURE__ */ createOptionalPeerLoader<EpubFactory>({
  load: () => import('epubjs'),
  isCapability: isEpubFactory,
  warningKey: 'lyra-ebook-viewer-epubjs-unavailable',
  warning: '<lr-ebook-viewer> could not load its optional epubjs peer.',
});

/** @internal */
export function loadEpubJs(importEpub?: () => Promise<unknown>): Promise<EpubFactory | null> {
  return epub.loadWith(importEpub);
}

export function getEpubJs(): Promise<EpubFactory | null> {
  return override ?? epub.get();
}

/** @internal */
export function __setEpubJsForTesting(factory: EpubFactory | null | undefined): void {
  override = factory === undefined ? undefined : Promise.resolve(factory);
  epub.clear();
}
