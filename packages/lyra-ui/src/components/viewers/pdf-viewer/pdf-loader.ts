import { createOptionalPeerLoader, hasPeerMethods } from '../../../internal/optional-peer-capabilities.js';
import { isObjectLike as isPeerObject } from '../../../internal/object-guards.js';
import { isFetchableProtocolUrl, optionLocation, type SafeUrlDocumentLocation } from '../../../internal/safe-url.js';

const PDF_JS_WARNING_KEY = 'lyra-pdf-viewer-pdfjs-unavailable';
const PDF_JS_WARNING = '<lr-pdf-viewer> could not load its optional pdfjs-dist peer.';
const PDF_WORKER_SRC_MISSING = 'No "GlobalWorkerOptions.workerSrc" specified.';

export class PdfWorkerConfigurationError extends Error {
  constructor(cause: unknown) {
    super('PDF.js requires a configured worker.', { cause });
  }
}

/** PDF.js reports this as a plain Error (possibly from another realm) and wraps it when fake worker setup fails. */
export function pdfWorkerConfigurationFailure(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return error;
  const message = (error as { message?: unknown }).message;
  return message === PDF_WORKER_SRC_MISSING
    || message === `Setting up fake worker failed: "${PDF_WORKER_SRC_MISSING}".`
    ? new PdfWorkerConfigurationError(error)
    : error;
}

interface PdfRenderTaskApi {
  promise: Promise<void>;
  cancel(): void;
}

export interface PdfViewportApi {
  width: number;
  height: number;
  /** Scale the viewport was created at. */
  scale?: number;
  /** The page's own clockwise rotation in degrees. */
  rotation?: number;
  /** Size of the page's user space unit in points; `scale` does not include it. */
  userUnit?: number;
  /** Affine `[a, b, c, d, e, f]` from PDF user space to viewport pixels, including the page's rotation. */
  transform?: unknown;
}

export interface PdfPageApi {
  getViewport(options: { scale: number }): PdfViewportApi;
  getTextContent(): Promise<{ items: unknown[] }>;
  streamTextContent?(): unknown;
  render(options: Record<string, unknown>): PdfRenderTaskApi;
  /** Annotation data, including AcroForm widget fields; read only while `forms` is enabled. */
  getAnnotations?(options?: { intent?: string }): Promise<unknown>;
}

export interface PdfOutlineEntryApi {
  title?: string;
  dest?: unknown;
  items?: PdfOutlineEntryApi[];
}

export interface PdfDocumentApi {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageApi>;
  getOutline?(): Promise<PdfOutlineEntryApi[] | null>;
  getDestination(name: string): Promise<unknown>;
  getPageIndex(reference: unknown): Promise<number>;
  destroy?(): Promise<void> | void;
}

interface PdfTextLayerApi {
  render(): Promise<void>;
  cancel(): void;
}

/** Structural pdfjs-dist capability kept optional for core-package consumers. */
export interface PdfLoadingTaskApi {
  promise: Promise<PdfDocumentApi>;
  destroy?(): Promise<void> | void;
}

export interface PdfDocumentOptions {
  data: ArrayBuffer;
  cMapUrl?: string;
  cMapPacked?: boolean;
  standardFontDataUrl?: string;
  /** Pixels of the largest image that is decoded; a larger one is left out of its page. */
  maxImageSize?: number;
  /** Bytes of the largest decoded picture that is kept, at 4 for each pixel; a larger one is scaled down. */
  canvasMaxAreaInBytes?: number;
}

export interface PdfJsApi {
  getDocument(options: PdfDocumentOptions): PdfLoadingTaskApi;
  GlobalWorkerOptions: { workerSrc: string };
  TextLayer?: new (options: {
    textContentSource: unknown;
    container: HTMLElement;
    viewport: PdfViewportApi;
  }) => PdfTextLayerApi;
}

function isPdfJsApi(value: unknown): value is PdfJsApi {
  return hasPeerMethods(value, 'getDocument') && isPeerObject((value as { GlobalWorkerOptions?: unknown }).GlobalWorkerOptions);
}

const pdfjs = /* @__PURE__ */ createOptionalPeerLoader<PdfJsApi>({
  load: () => import('pdfjs-dist'),
  isCapability: isPdfJsApi,
  warningKey: PDF_JS_WARNING_KEY,
  warning: PDF_JS_WARNING,
});

type WorkerModuleResolver = (specifier: string) => string | null | undefined;

const PDF_WORKER_MODULE_SPECIFIER = 'pdfjs-dist/build/pdf.worker.min.mjs';
const ALLOWED_WORKER_PROTOCOLS = ['blob:', 'file:'];

/** Owner-document URL context used to resolve and validate PDF.js worker URLs across realms. */
export interface PdfWorkerUrlContext {
  readonly baseURI?: string | null;
  /** Vouches for a same-origin custom-scheme worker. Absent, the current document's location does;
   *  `undefined` or `null` is no location. */
  readonly documentLocation?: SafeUrlDocumentLocation | null;
  readonly URL?: typeof URL;
}

/** `http:`/`https:`, the document's own custom-scheme origin (an app served from `app://host/`
 *  ships its worker chunk there), and the `blob:`/`file:` worker URLs bundlers and local builds emit. */
function isAllowedWorkerUrl(url: URL, context?: PdfWorkerUrlContext): boolean {
  return ALLOWED_WORKER_PROTOCOLS.includes(url.protocol)
    || isFetchableProtocolUrl(url, optionLocation(context), context?.URL);
}

function defaultWorkerModuleResolver(specifier: string): string | null {
  const resolver = (import.meta as ImportMeta & {
    resolve?: (value: string) => string;
  }).resolve;
  if (!resolver) return null;
  try {
    return resolver(specifier);
  } catch {
    return null;
  }
}

function safeWorkerModuleUrl(
  value: string | null | undefined,
  context?: PdfWorkerUrlContext,
): string | null {
  if (!value) return null;
  try {
    const UrlCtor = context?.URL ?? URL;
    const url = new UrlCtor(value);
    return isAllowedWorkerUrl(url, context) ? url.href : null;
  } catch {
    return null;
  }
}

/** Resolves a worker URL written by the consuming application. Unlike the peer-module resolver's
 *  output this is routinely document-relative -- a bundler emits something like
 *  `/assets/pdf.worker-<hash>.mjs` -- so it resolves against the document base before passing
 *  through the same scheme allow-list. A bare package specifier still fails closed: it resolves
 *  against the document, which is a real (if wrong) URL rather than active content, and never
 *  reaches a `javascript:`/`data:` worker. */
function safeAuthoredWorkerUrl(
  value: string | null | undefined,
  context?: PdfWorkerUrlContext,
): string | null {
  if (!value) return null;
  try {
    const UrlCtor = context?.URL ?? URL;
    const base = context?.baseURI ?? (typeof document === 'undefined' ? undefined : document.baseURI);
    const url = new UrlCtor(value, base);
    return isAllowedWorkerUrl(url, context) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Points the consumer's PDF.js singleton at a worker, if and only if it does not already have one.
 *
 * `GlobalWorkerOptions` belongs to the consumer's singleton PDF.js module, so a worker they
 * configured themselves is never overwritten -- that check comes first, and short-circuits the
 * resolver entirely. When it is unset, an application-supplied URL wins over the peer's own worker
 * module resolved through the runtime/import-map resolver, because the former is a deliberate
 * statement about where that application actually shipped the worker chunk. Concatenating the bare
 * package specifier onto this library's own `import.meta.url` is never an option: it produces a URL
 * inside Lyra's dist tree where no worker exists.
 */
function configurePdfJsWorker(
  pdfjsLib: PdfJsApi,
  authoredWorkerSrc: string | null | undefined,
  resolveWorkerModule: WorkerModuleResolver,
  context?: PdfWorkerUrlContext,
): void {
  if (pdfjsLib.GlobalWorkerOptions.workerSrc) return;
  const workerSrc = safeAuthoredWorkerUrl(authoredWorkerSrc, context)
    ?? safeWorkerModuleUrl(resolveWorkerModule(PDF_WORKER_MODULE_SPECIFIER), context);
  if (workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
}

/** @internal */
export async function loadPdfJsDeps(
  importPdfjs?: () => Promise<unknown>,
  resolveWorkerModule: WorkerModuleResolver = defaultWorkerModuleResolver,
  workerSrc?: string | null,
  context?: PdfWorkerUrlContext,
): Promise<PdfJsApi | null> {
  const pdfjsLib = await pdfjs.loadWith(importPdfjs);
  if (pdfjsLib) configurePdfJsWorker(pdfjsLib, workerSrc, resolveWorkerModule, context);
  return pdfjsLib;
}

/**
 * Resolves the shared PDF.js module, optionally supplying the worker URL the consuming application
 * bundled for it.
 *
 * The module promise is memoized, so the first caller decides which module instance every viewer on
 * the page uses. A `workerSrc` handed to a later call is not therefore ignored: the worker
 * configuration is re-attempted against the already-resolved module, which still leaves an
 * already-configured `GlobalWorkerOptions.workerSrc` untouched. The net effect is that whichever
 * viewer loads first configures the worker for the whole page, and a later or newly-assigned
 * `workerSrc` only takes effect while the singleton is still unconfigured.
 */
export async function loadPdfJs(
  workerSrc?: string | null,
  context?: PdfWorkerUrlContext,
): Promise<PdfJsApi | null> {
  const pdfjsLib = await pdfjs.get();
  if (pdfjsLib) configurePdfJsWorker(pdfjsLib, workerSrc, defaultWorkerModuleResolver, context);
  return pdfjsLib;
}

/** @internal Test-only cache reset. */
export function clearPdfJsCache(): void {
  pdfjs.clear();
}
