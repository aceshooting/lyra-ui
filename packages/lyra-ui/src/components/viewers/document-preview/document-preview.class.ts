import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { downloadIcon, fileIcon } from '../../../internal/icons.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { safeDownloadHref, safeFetchUrlFor, safeMediaSrcFor } from '../../../internal/safe-url.js';
import {
  isResourceLimitError,
  LyraUserFacingError,
} from '../../../internal/resource-loader.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { finiteRange } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { styles } from './document-preview.styles.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { RegionHitTargetsController } from '../../../internal/region-hit-targets.js';
import { VIEWER_PAINTED_HIGHLIGHT_LIMIT } from '../viewer-search-limits.js';
import { viewerErrorStyles, viewerFrameStyles } from '../viewer-frame.js';
import {
  regionHighlightLabel,
  renderRegionHighlightActions,
  renderRegionHighlightLayer,
  sameRegionRect,
} from '../region-highlight-layer.js';
import type {
  HighlightActivateDetail,
  LyraAnchor,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import {
  sanitizeCssLength,
  sanitizePercentRect,
  type SafePercentRect,
} from '../../../internal/safe-css.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { getLocalSourceBlob, localFileName, ViewerSourceController, ViewerSourceUrlNotAllowedError } from '../../../internal/viewer-source-controller.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import {
  snapshotLyraHighlightAnchorKind,
  snapshotLyraHighlights,
} from '../../../internal/highlight-collection.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { guard } from 'lit/directives/guard.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_documentPreviewTypeImage, LYRA_DEFAULT_download, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_convertingDocument, LYRA_DEFAULT_documentPreviewAlt, LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewGenericError, LYRA_DEFAULT_documentPreviewGenericFile, LYRA_DEFAULT_documentPreviewNotAvailable, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type DocumentPreviewStatus = 'idle' | 'converting' | 'ready' | 'error';

const DOCUMENT_PREVIEW_STATUS = literalSetConverter<DocumentPreviewStatus>(
  ['idle', 'converting', 'ready', 'error'],
  'idle',
);

/** What this component can render inline. Anything not `'text'`/`'image'`
 *  dispatches to `'generic'` — the download-or-`unsupported`-slot fallback —
 *  per this component's explicit scope: a minimal built-in dispatch, not a
 *  format registry. `lr-code-block` (syntax-highlighted text) and any
 *  PDF/office-doc/video/audio renderer are deliberately out of scope; a
 *  consumer wanting one composes it via the `unsupported` slot instead. */
type PreviewFormat = 'text' | 'image' | 'generic';

/** Internal state for this component's own `fetch(src)` of a `text/*`/
 *  `application/json` document — a *different* async operation than the
 *  host-owned `status="converting"` conversion (see the class doc). */
type TextFetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; text: string }
  | { kind: 'error'; message: () => string };

/** Characters above which plain text renders in line blocks. */
const TEXT_CHUNK_THRESHOLD = 256 * 1024;
/** Lines per block; the stylesheet reserves this many lines for a block that is not laid out. */
const TEXT_CHUNK_LINES = 200;

/** Splits after every `TEXT_CHUNK_LINES`th line break; the chunks join back to the exact text. */
function textChunks(text: string): string[] {
  const chunks: string[] = [];
  let start = 0;
  let lines = 0;
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) {
    if (++lines % TEXT_CHUNK_LINES !== 0) continue;
    chunks.push(text.slice(start, index + 1));
    start = index + 1;
  }
  if (start < text.length) chunks.push(text.slice(start));
  return chunks;
}

const IDLE_TEXT_FETCH: TextFetchState = { kind: 'idle' };

function classifyFormat(mt: string): PreviewFormat {
  if (mt.startsWith('text/') || mt === 'application/json') return 'text';
  if (mt.startsWith('image/')) return 'image';
  return 'generic';
}

interface ProjectedRegionAnchor {
  readonly page?: number;
  readonly rect: SafePercentRect;
}

interface ProjectedRegionHighlight {
  readonly id: string;
  readonly label?: string;
  readonly tone?: LyraHighlight['tone'];
  readonly anchor: ProjectedRegionAnchor;
}

const EMPTY_REGION_HIGHLIGHTS: readonly ProjectedRegionHighlight[] = Object.freeze([]);

/** Projects only the safe geometry a region renderer needs; the original anchor stays opaque. */
function projectRegionAnchor(
  value: unknown,
  knownRegionKind = false,
): ProjectedRegionAnchor | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    if (!knownRegionKind) {
      const kind = getOwnDataDescriptor(value, 'kind');
      if (
        kind === MISSING_OWN_DATA_DESCRIPTOR ||
        kind === UNSAFE_OWN_DATA_DESCRIPTOR ||
        kind.value !== 'region'
      )
        return undefined;
    }
    const rectDescriptor = getOwnDataDescriptor(value, 'rect');
    if (
      rectDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      rectDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      return undefined;
    const rect = sanitizePercentRect(rectDescriptor.value);
    if (!rect) return undefined;

    const pageDescriptor = getOwnDataDescriptor(value, 'page');
    const page =
      pageDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      pageDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined
        : pageDescriptor.value;
    return Object.freeze({
      rect,
      ...(typeof page === 'number' && Number.isFinite(page) ? { page } : {}),
    });
  } catch {
    return undefined;
  }
}

export interface LyraDocumentPreviewEventMap {
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-download': CustomEvent<{ src: string; filename: string }>;
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
}
/**
 * `<lr-document-preview>` — a format-dispatching viewer for one document/
 * attachment, plus the visual state machine for an async server-side
 * conversion a host app runs in front of it.
 *
 * Format dispatch is intentionally minimal (see this family's scope
 * guidance): only `text/*`/`application/json` (plain, scrollable `<pre>` —
 * no syntax highlighting; compose `<lr-code-block>` yourself via the
 * `unsupported` slot for that) and `image/*` (a contained `<img>`) render
 * inline. Everything else — PDF, office documents, video, audio, or any
 * unrecognized MIME type — falls back to a generic "can't preview this"
 * state: a file glyph, a short message, and (when `src` is set) a native
 * `<a download>` link. This is a deliberate ceiling, not a gap: this
 * component ships a dispatch *shell*, not a format registry. The
 * `unsupported` slot is the escape hatch for every format left out of the
 * built-in three — plug in a PDF.js viewer, an office-doc renderer, a
 * `<lr-code-block>`, or anything else keyed off `mime-type` yourself.
 *
 * `status="converting"` is a second, independent axis from format dispatch.
 * This component does not know your backend's conversion API shape and
 * therefore owns none of the actual polling/fetch — a host that's converting
 * a non-natively-previewable format server-side (e.g. .docx → .pdf) polls
 * its own backend and updates `status`/`progress`/`src` here as that
 * proceeds. This component only *visualizes* that state: an indeterminate
 * spinner, or a determinate one once `progress` is supplied. Once the host
 * flips `status` to `"ready"` (typically alongside a new `src`/`mime-type`
 * pointing at the converted artifact), normal format dispatch resumes.
 *
 * The one piece of async work this component *does* own is fetching a
 * `text/*`/`application/json` `src` itself (there's no other way to get a
 * `<pre>`'s text content from a URL) — gated behind the same generation-
 * counter guard `<lr-tool-result-view>`'s `resolve()` uses, plus an
 * `AbortController`, so a `src` reassigned mid-fetch cancels the obsolete
 * request and can't have a stale response clobber a newer one. A
 * failure here (network error, non-2xx response) renders inline via
 * `[part="error"]` and fires `lr-render-error`, independently of the
 * host-owned `status` prop — mirrors `<lr-markdown>`'s identical stance
 * that a *rendering* failure and a host's own state machine are different
 * concerns.
 *
 * Every `src` is validated for the DOM/API sink that consumes it. Text
 * fetches and image sources allow relative URLs plus `http:`, `https:`,
 * `blob:`, and `data:`. Download links deliberately exclude `data:` because
 * following a `data:text/html` URL can create an active document. Unsafe or
 * malformed URLs never reach `fetch()`, an image `src`, or an anchor `href`;
 * they render a non-interactive fallback/error instead.
 *
 * Accessibility: entering an indeterminate converting/loading state is announced through the
 * pre-mounted shared document-level polite region, while its visible `[part="spinner"]` remains
 * ordinary shadow content. Once real `progress` is available, the spinner becomes a standard
 * `role="progressbar"`, self-describing via `aria-valuenow`. Error transitions use the shared
 * assertive region; `[part="error"]` remains visible ordinary text so it is still encountered in
 * reading order without relying on a shadow-root live region.
 *
 * @customElement lr-document-preview
 * @slot unsupported - Escape hatch: when populated, its content renders
 *   *instead of* the generic download fallback for any `mime-type` this
 *   component doesn't natively support (i.e. whenever format dispatch would
 *   otherwise fall through to "generic"). Ignored while `mime-type` resolves
 *   to `text`/`image` dispatch, or while `status` is `"converting"`/`"error"`.
 * @event lr-download - `detail: { src, filename }` — fired when the safe
 *   generic-download fallback link is activated. For local data, src is the temporary download URL. The browser download itself
 *   needs no JS (a plain `<a download>` handles it); this is purely for a host
 *   that wants to observe/log the download.
 * @event lr-render-error - `detail: { error }` — fired when this
 *   component rejects an unsafe text/JSON URL, when its own
 *   `text/*`/`application/json` `fetch(src)` fails, when an image preview fails to load, or when
 *   local `data` is unreadable or exceeds the 25 MiB local ceiling. Distinct from
 *   `status="error"`, which is entirely host-driven (see the class doc).
 * @event lr-highlight-activate - A region highlight was activated (image format only).
 *   `detail: { highlightId }`.
 * @csspart base - The root container.
 * @csspart header - The row above the body, holding `filename`. Hidden entirely when `filename` is unset.
 * @csspart filename - The filename text.
 * @csspart body - The wrapper around whichever content is currently showing (text/image preview, the generic fallback, the spinner, or the error message).
 * @csspart spinner - The converting/loading indicator — ordinary content while indeterminate or, once numeric progress is known, a determinate `role="progressbar"`. Used both for `status="converting"` and for this component's own in-flight text fetch.
 * @csspart error - The visible ordinary-text error region, used both for `status="error"` and for a failed text fetch, and the notice that the zoom control could not be loaded; transitions announce through the shared assertive sink.
 * @csspart download-link - The `<a download>` affordance in the generic fallback. Rendered for local data or a safe download URL.
 * @csspart frame-viewport - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart frame-content - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart frame-controls - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart frame-zoom-in - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart frame-zoom-out - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart frame-reset - Forwarded from the internal `<lr-pan-zoom>` when `zoomable` (image format only).
 * @csspart highlight-layer - The wrapper around every rendered region highlight (image format only).
 * @csspart region-highlight - One region highlight (`data-tone`, `data-active`) (image format only).
 * @csspart region-highlight-target - Transparent activation geometry around a region highlight,
 *   with a minimum pointer/focus area independent of the visual rectangle (image format only);
 *   `aria-current` is `"true"` on the `activeHighlightId` match, as on `region-highlight-action`.
 * @csspart highlight-actions - Non-overlapping actions used when multiple region highlights would
 *   otherwise create overlapping minimum hit areas (image format only).
 * @csspart region-highlight-action - One action in the non-overlapping highlight action list.
 *   ArrowDown/ArrowUp (or ArrowLeft/ArrowRight under RTL) plus Home/End move focus across this
 *   list, matching `<lr-highlight-layer>`'s roving shortcut; every action keeps its own native
 *   tabindex, so Tab still steps through each one individually.
 * @csspart limit - Localized notice shown while only the first highlights are drawn.
 * @cssprop [--lr-document-preview-max-height=none] - Maximum body block size before the preview scrolls internally.
 * @cssprop [--lr-document-preview-font=var(--lr-font-mono)] - Font used for plain-text previews.
 * @cssprop [--lr-document-preview-download-link-hover-bg=color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of the generic download link.
 * @cssprop [--lr-document-preview-download-link-active-bg=color-mix(in oklab, var(--lr-document-preview-download-link-hover-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the generic download link.
 * @cssprop [--lr-document-preview-spin-duration=var(--lr-duration-ambient) var(--lr-easing-linear)] -
 *   Timing (duration and optional easing) of one indeterminate loading-ring turn.
 * @cssprop [--lr-document-preview-progress=0] - Unitless 0-100 completion of the determinate
 *   loading ring (multiplied by `1%` in its conic gradient). Written inline by the component from
 *   the clamped `progress` value, so it is a read-out rather than a consumer knob.
 * @cssprop [--lr-document-preview-active-border-color=var(--lr-color-warning, var(--lr-color-brand))] -
 *   Border color of the `[part="region-highlight"]` matching `activeHighlightId` (image format
 *   only). Distinct from the resting highlight border.
 * @cssprop [--lr-document-preview-highlight-accent-color=var(--lr-color-brand)] - Accent highlight border and hover tint.
 * @cssprop [--lr-document-preview-highlight-success-color=var(--lr-color-success)] - Success highlight border and hover tint.
 * @cssprop [--lr-document-preview-highlight-warning-color=var(--lr-color-warning)] - Warning highlight border and hover tint.
 * @cssprop [--lr-document-preview-highlight-danger-color=var(--lr-color-danger)] - Danger highlight border and hover tint.
 * @cssprop [--lr-document-preview-highlight-neutral-color=var(--lr-color-neutral-border-normal)] - Neutral highlight border and hover tint.
 * @cssprop [--lr-document-preview-action-bg=var(--lr-color-surface)] - Resting background of
 *   the region highlight action buttons.
 * @cssprop [--lr-document-preview-action-hover-bg=var(--lr-color-surface-raised)] - Hover background
 *   of the region highlight action buttons.
 * @cssprop --lr-document-preview-action-active-bg - Pressed background of the region highlight action buttons. Defaults to
 *   the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraDocumentPreview extends LyraElement<LyraDocumentPreviewEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    convertingDocument: LYRA_DEFAULT_convertingDocument,
    documentPreviewAlt: LYRA_DEFAULT_documentPreviewAlt,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewGenericError: LYRA_DEFAULT_documentPreviewGenericError,
    documentPreviewGenericFile: LYRA_DEFAULT_documentPreviewGenericFile,
    documentPreviewNotAvailable: LYRA_DEFAULT_documentPreviewNotAvailable,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewTypeImage: LYRA_DEFAULT_documentPreviewTypeImage,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    download: LYRA_DEFAULT_download,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerErrorStyles, srOnly];

  /** URL to fetch (for `text`/`application/json`) or display (`image`, or as
   *  the generic fallback's download `href`). The value is validated against
   *  a sink-specific scheme allowlist before use. Optional — gracefully
   *  absent while, e.g., a conversion is still in progress. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Local document bytes. A Blob (including File) or ArrayBuffer takes precedence over
   * `src`; clearing the property resumes the current URL. The local byte ceiling is 25 MiB. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  /** Drives format dispatch using the case-insensitive MIME essence before parameters.
   * When omitted, a local Blob or File supplies its MIME type. Local SVG uses a binary download. */
  @property({ attribute: 'mime-type' }) mimeType: string | null = '';

  /** Shown in the header and used as the suggested download name. Defaults to a local File’s name. */
  @property({ converter: declaredDefaultConverter('') }) filename = '';

  /** Alternative text for an image preview. When omitted, `filename` (or a
   * localized generic fallback) is used. Set this explicitly to an empty
   * string when the preview image is decorative. */
  @property({ converter: optionalStringConverter }) alt?: string;

  /** Host-owned lifecycle state. `"converting"` shows the spinner regardless
   *  of `mime-type`/`src`; `"error"` shows `errorText` regardless of
   *  either. `"idle"`/`"ready"` both resume normal format dispatch — this
   *  component doesn't require a host that has no conversion step to ever
   *  set `"ready"` explicitly.
   * @default 'idle' */
  @property({ reflect: true, converter: DOCUMENT_PREVIEW_STATUS }) status: DocumentPreviewStatus = 'idle';

  /** 0-100. Only consulted while `status="converting"`. Unset (the default)
   *  renders the indeterminate spinner instead of a determinate progress bar. */
  @property({ converter: blankNumberConverter(undefined) }) progress?: number;

  /** Shown (via `[part="error"]`) while `status="error"`. Caller-supplied text, not routed through
   *  `localize()` -- app/network data, not library copy. Unset shows the localized generic error;
   *  an explicit empty string shows none. */
  @property({ attribute: 'error-text', converter: optionalStringConverter }) errorText?: string;

  /** A CSS length (e.g. `"24rem"`); once set, `[part="body"]` scrolls
   *  internally past this height instead of growing the page — same
   *  contract as `<lr-json-viewer>`'s identically-named prop. Fitting images stay centered;
   *  oversized images start inside the reachable scroll range. Invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** Wraps the rendered image (image format only) in an internal `<lr-pan-zoom>`. `false`
   *  (the default) renders no `<lr-pan-zoom>` -- an inline thumbnail (e.g. in a chat stream) must
   *  not unexpectedly grow a focusable zoom-chrome viewport; an inspection surface opts in. */
  @property({ type: Boolean, reflect: true }) zoomable = false;

  /** Omits the generic fallback's download action when a composing shell owns that action.
   * Property-only: this is a composition control rather than author-facing markup state. */
  @property({ attribute: false }) suppressDownload = false;

  // Keeps the newest assignment when reading an older one runs a computed `id`.
  private readonly highlightsStore = new SnapshotProperty<readonly LyraHighlight[]>(
    snapshotLyraHighlights([]), snapshotLyraHighlights,
  );
  private _regionHighlights: readonly ProjectedRegionHighlight[] = EMPTY_REGION_HIGHLIGHTS;
  /** Display-only region highlights over the image-format preview (see the class doc's format-
   * dispatch scope -- text/generic formats never render these). IDs are trimmed and must be
   * nonempty; the first record for an ID is retained and blank or later duplicates are ignored.
   * At most 100 region highlights paint at once: the first ones in caller order, with the
   * `activeHighlightId` match always among them. Re-assigning the same array is a no-op. */
  @property({ attribute: false })
  get highlights(): readonly LyraHighlight[] { return this.highlightsStore.read(); }
  set highlights(value: readonly LyraHighlight[]) {
    if (!this.highlightsStore.assign(this, 'highlights', value)) return;
    const highlights = this.highlights;
    const regions = this.projectRegionHighlights(highlights);
    // Reading an anchor descriptor can synchronously assign a newer collection.
    if (this.highlights === highlights) this._regionHighlights = regions;
  }
  /** Id of the region highlight drawn as active (image format only); `null` (the default) marks none. */
  @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;
  /** Highlight anchor kinds this viewer resolves; only `region` anchors. */
  readonly anchorKinds: LyraAnchor['kind'][] = ['region'];

  @state() private hasUnsupportedSlot = false;
  @state() private textFetch: TextFetchState = IDLE_TEXT_FETCH;
  /** The `src` whose image failed to load; a different `src` clears the failure. */
  @state() private imageFailedSrc: string | null = null;
  private readonly regionTargets = new RegionHitTargetsController(this, () =>
    this.paintedRegionHighlights().map(({ anchor }) => anchor.rect));
  // The scroll bodies are the preview's only named owners, so they take the host name first.
  private readonly scrollRegions = trackScrollRegions(this, () => {
    const name = resolveAccessibleName(this, this.displayName) ?? this.localize('documentPreviewGenericFile');
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[part="body"], pre.text')].map((el) => ({ el, name }));
  });

  private localBlob?: Blob;
  private localFilename = '';
  private localUrl?: { href: string; api: typeof URL };
  private localFailure?: () => string;
  private refreshSource = false;

  private get displayName(): string { return this.filename || this.localFilename; }
  private get sourceUrl(): string { return this.data == null ? this.src : this.localUrl?.href ?? ''; }
  private get mimeEssence(): string {
    return (this.mimeType?.trim() || this.localBlob?.type || '').split(';', 1)[0]!.trim().toLowerCase();
  }

  private get format(): PreviewFormat {
    // An SVG opened directly from a same-origin object URL could become an active document.
    if (this.data != null && this.mimeEssence === 'image/svg+xml') return 'generic';
    return classifyFormat(this.mimeEssence);
  }

  private releaseLocalSource(): void {
    if (this.localUrl) this.localUrl.api.revokeObjectURL(this.localUrl.href);
    this.localUrl = undefined;
    this.localBlob = undefined;
    this.localFilename = '';
    this.localFailure = undefined;
  }

  private prepareLocalSource(): void {
    this.releaseLocalSource();
    if (this.data == null || !this.isConnected || this.status === 'converting' || this.status === 'error') return;
    const view = this.ownerDocument?.defaultView;
    if (!view) return;
    try {
      const blob = getLocalSourceBlob(this.data);
      this.localBlob = blob;
      this.localFilename = localFileName(this.data);
      const format = this.format;
      if (format === 'text' || (format === 'generic' && (this.suppressDownload || this.hasUnsupportedSlot))) return;
      const mime = format === 'image' ? this.mimeEssence : 'application/octet-stream';
      this.localUrl = { api: view.URL, href: view.URL.createObjectURL(blob.slice(0, blob.size, mime)) };
    } catch (error) {
      this.localFailure = isResourceLimitError(error)
        ? () => this.localize('documentPreviewResourceTooLarge')
        : () => this.localize('documentPreviewFailedToLoad');
      const failure = this.localFailure;
      this.scheduleAfterUpdate(() => {
        if (this.localFailure === failure) this.emit('lr-render-error', { error });
      }, 'local-error');
    }
  }

  private readonly textSource = new ViewerSourceController(this, {
    load: async (response, token) => {
      const text = await this.textSource.readText(response);
      if (!this.textSource.isStale(token)) this.textFetch = { kind: 'loaded', text };
    },
    onError: (error) => {
      if (error instanceof ViewerSourceUrlNotAllowedError) {
        const message = () => this.localize('documentPreviewUrlNotAllowed');
        this.textFetch = { kind: 'error', message };
        this.emit('lr-render-error', { error: new LyraUserFacingError(message()) });
        return;
      }
      this.textFetch = {
        kind: 'error',
        message: isResourceLimitError(error)
          ? () => this.localize('documentPreviewResourceTooLarge')
          : () => this.localize('documentPreviewFailedToLoad'),
      };
      this.emit('lr-render-error', { error });
    },
  });
  private readonly announcements = new ViewerAnnouncementController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));

  private readonly detached = new DeferredTeardown(() => this.releaseDetachedPreview());

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    const moved = this.detached.cancel();
    if (this.hasUpdated && (!moved || this.textFetch.kind === 'loading')) {
      this.refreshSource = true;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    this.announcements.disconnect();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  private releaseDetachedPreview(): void {
    this.releaseLocalSource();
    this.textFetch = IDLE_TEXT_FETCH;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush(); // a move into another document reloads there
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Slot content can change while the generic fallback's slot is unmounted, and remounting an
    // empty slot fires no slotchange, so re-read the light DOM before each update.
    this.hasUnsupportedSlot = hasSlotContent(this, 'unsupported');
    const sourceChanged = this.sourceChanged(changed);
    const previousStatus = changed.get('status');
    const statusChanged = changed.has('status') && (previousStatus === 'converting' || previousStatus === 'error' ||
      this.status === 'converting' || this.status === 'error');
    const fallbackChanged = this.format === 'generic' && (changed.has('suppressDownload') || changed.has('hasUnsupportedSlot'));
    if ((sourceChanged || statusChanged || fallbackChanged) && (this.data != null || this.localBlob || this.localFailure)) {
      this.prepareLocalSource();
    }
    if (sourceChanged || statusChanged) {
      this.textSource.cancel();
      this.textFetch = IDLE_TEXT_FETCH;
      this.imageFailedSrc = null;
    }
  }

  private sourceChanged(changed: PropertyValues): boolean {
    return this.refreshSource || changed.has('data') || changed.has('mimeType') ||
      (this.data == null && changed.has('src'));
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.zoomable && this.format === 'image') {
      const pending = this.lazyParts.children('document-preview');
      if (pending) {
        trackLazyChildLoad(
          this,
          pending.then(() => {
            if (!this.isConnected) return;
            this.regionTargets.sync();
            this.scrollRegions.sync();
          }),
        );
      }
    } else this.lazyParts.forget('children');
    this.syncAnnouncementState();
    if (changed.has('highlights') || changed.has('activeHighlightId')) {
      this.regionTargets.sync();
      // Hit-target sizing runs after the controller measured, and can change the body's overflow.
      this.scrollRegions.sync();
    }

    if (this.sourceChanged(changed) || (changed.has('status') && this.textFetch.kind === 'idle')) {
      this.scheduleAfterUpdate(() => { void this.fetchText(); });
    }
    this.refreshSource = false;
  }

  /** The controller resolves `src` in the owner realm and reports a rejected URL through
   *  `onError`, so an unsafe URL is reported once per load attempt, never from `render()`. */
  private async fetchText(): Promise<void> {
    if (this.format !== 'text' || this.status === 'converting' || this.status === 'error' || this.localFailure) return;
    const src = this.data == null ? this.src : null;
    if (!this.localBlob && !src) return;
    this.textFetch = { kind: 'loading' };
    await this.textSource.begin(src, this.localBlob);
  }

  /** `safeFetchUrl()` against the owner document, which can differ after adoption; a windowless
   *  document applies only the fixed scheme allowlist, never this window's location. */
  private ownerSafeFetchUrl(url: string): string | null {
    return safeFetchUrlFor(this, url);
  }

  private syncAnnouncementState(): void {
    if (this.status === 'converting') {
      if (this.progress != null && Number.isFinite(this.progress)) {
        this.announcements.transition('preview', 'progress');
        return;
      }
      this.announcements.transition('preview', 'loading', this.localize('convertingDocument'));
      return;
    }
    if (this.status === 'error') {
      this.announcements.transition(
        'preview',
        'error',
        this.errorText ?? this.localize('documentPreviewGenericError'),
      );
      return;
    }
    if (this.localFailure) {
      this.announcements.transition('preview', 'error', this.localFailure());
      return;
    }
    if (this.format === 'image' && this.imageFailedSrc === this.sourceUrl && this.sourceUrl !== '') {
      this.announcements.transition('preview', 'error', this.localize('documentPreviewFailedToLoad'));
      return;
    }
    if (this.format !== 'text' || (this.data == null && this.src === '')) {
      this.announcements.transition('preview', 'idle');
      return;
    }
    if (this.data == null && this.ownerSafeFetchUrl(this.src) === null) {
      this.announcements.transition(
        'preview',
        'error',
        this.localize('documentPreviewUrlNotAllowed'),
      );
      return;
    }
    if (this.textFetch.kind === 'error') {
      this.announcements.transition('preview', 'error', this.textFetch.message());
      return;
    }
    if (this.textFetch.kind === 'loaded') {
      this.announcements.transition('preview', 'loaded');
      return;
    }
    this.announcements.transition('preview', 'loading', this.localize('loadingDocument'));
  }

  // Light-DOM presence: WebKit assignedElements() can be transiently empty.
  private onUnsupportedSlotChange = (): void => {
    this.hasUnsupportedSlot = hasSlotContent(this, 'unsupported');
  };

  private onDownloadClick = (): void => {
    this.emit('lr-download', { src: this.sourceUrl, filename: this.displayName });
  };

  /** Renders `[part="spinner"]` -- indeterminate ordinary content plus a
   *  visually-hidden label (the spoken transition uses the shared sink) when
   *  `progressValue` is absent, or a `role="progressbar"` once it's a finite
   *  0-100 number. Shared by the host-driven `"converting"` state and this
   *  component's own in-flight text fetch (which never has a numeric
   *  progress of its own to report). */
  private renderSpinner(label: string, progressValue?: number): TemplateResult {
    const hasProgress = progressValue != null && Number.isFinite(progressValue);
    if (hasProgress) {
      // The host-supplied `progress` property (passed in here as `progressValue`) is already
      // known finite at this point (`hasProgress` above), but an out-of-range override (e.g.
      // `progress="150"`) would otherwise render an invalid `aria-valuenow`/bar width --
      // finiteRange() clamps it into the documented 0-100 contract instead.
      const clamped = finiteRange(progressValue, 0, 0, 100);
      const rounded = Math.round(clamped);
      const formatted = getPlainNumberFormat(this.effectiveLocale, {
        style: 'percent',
        maximumFractionDigits: 0,
      }).format(clamped / 100);
      return html`
        <div
          part="spinner"
          role="progressbar"
          aria-valuenow=${rounded}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label=${label}
        >
          <span class="ring determinate" style=${styleMap({ '--lr-document-preview-progress': `${clamped}` })}></span>
          <span class="spinner-text">${formatted}</span>
        </div>
      `;
    }
    return html`
      <div part="spinner">
        <span class="ring" aria-hidden="true"></span>
        <span class="sr-only">${label}</span>
      </div>
    `;
  }

  private renderError(message: string): TemplateResult {
    return html`<div part="error">${message || this.localize('documentPreviewGenericError')}</div>`;
  }

  /** A long text renders as line blocks the browser lays out near the viewport only; one text node
   *  of several megabytes would otherwise block the page while every line is measured. */
  private renderText(text: string): TemplateResult {
    if (text.length <= TEXT_CHUNK_THRESHOLD) return html`<pre class="text" dir="auto">${text}</pre>`;
    return html`<pre class="text" dir="auto">${guard([text], () =>
      textChunks(text).map(chunk => html`<span class="text-chunk">${chunk}</span>`))}</pre>`;
  }

  private renderTextPreview(): TemplateResult {
    if (this.data == null && this.src === '')
      return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    if (this.data == null && this.ownerSafeFetchUrl(this.src) === null) {
      return this.renderError(this.localize('documentPreviewUrlNotAllowed'));
    }
    switch (this.textFetch.kind) {
      case 'loaded':
        return this.renderText(this.textFetch.text);
      case 'error':
        return this.renderError(this.textFetch.message());
      case 'loading':
      case 'idle':
      default:
        return this.renderSpinner(this.localize('loadingDocument'));
    }
  }

  private renderImagePreview(): TemplateResult {
    if (this.data == null && this.src === '')
      return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeImage') })}</p>`;
    const src = this.ownerSafeMediaSrc(this.sourceUrl);
    if (src === null) return this.renderDownloadFallback();
    if (this.imageFailedSrc === this.sourceUrl) return this.renderError(this.localize('documentPreviewFailedToLoad'));
    return this.renderZoomableWrapper(
      html`<img src=${src} alt=${this.alt ?? (this.displayName || this.localize('documentPreviewAlt'))} @error=${this.onImageError} />`,
    );
  }

  private readonly onImageError = (event: Event): void => {
    const image = event.currentTarget as HTMLImageElement;
    if (!this.isConnected || !image.isConnected || image.getAttribute('src') !== this.ownerSafeMediaSrc(this.sourceUrl) ||
        this.imageFailedSrc === this.sourceUrl) return;
    this.imageFailedSrc = this.sourceUrl;
    this.emit('lr-render-error', { error: new LyraUserFacingError(this.localize('documentPreviewFailedToLoad')) });
  };

  private ownerSafeMediaSrc(url: string): string | null {
    return safeMediaSrcFor(this, url);
  }

  private stopPanZoomEvent(event: Event): void {
    event.stopPropagation();
  }

  private renderZoomableWrapper(content: TemplateResult): TemplateResult {
    const highlights = this.paintedRegionHighlights();
    const showActions = this.regionTargets.showActions(highlights.length);
    const inner = html`<div class="zoom-content" ${ref(this.regionTargets.bind)}>
      ${content}${renderRegionHighlightLayer(highlights, this.activeHighlightId, !showActions,
        this.highlightActionLabel, this.activateHighlight)}
    </div>`;
    const frame = this.zoomable ? html`<lr-pan-zoom
      exportparts="viewport:frame-viewport, content:frame-content, controls:frame-controls, zoom-in:frame-zoom-in, zoom-out:frame-zoom-out, reset:frame-reset"
      .strings=${this.strings}
      @lr-zoom-change=${this.stopPanZoomEvent}
      @focus=${this.stopPanZoomEvent}
      @blur=${this.stopPanZoomEvent}
    >${inner}</lr-pan-zoom>` : inner;
    return html`${frame}${renderRegionHighlightActions(highlights, this.activeHighlightId, this.highlightActionLabel,
      this.renderRoot, () => this.effectiveDirection === 'rtl', this.activateHighlight, showActions)}`;
  }

  private paintedMemo?: {
    regions: readonly ProjectedRegionHighlight[];
    active: string | null;
    painted: readonly ProjectedRegionHighlight[];
  };

  /** At most `VIEWER_PAINTED_HIGHLIGHT_LIMIT` region highlights, in caller order, always including
   *  the active one; memoized per region set and active id for render and hit-target sizing. */
  private paintedRegionHighlights(): readonly ProjectedRegionHighlight[] {
    const regions = this._regionHighlights;
    const active = this.activeHighlightId;
    const memo = this.paintedMemo;
    if (memo && memo.regions === regions && memo.active === active) return memo.painted;
    let painted = regions;
    if (regions.length > VIEWER_PAINTED_HIGHLIGHT_LIMIT) {
      const activeIndex = active === null ? -1 : regions.findIndex((region) => region.id === active);
      const keepActive = activeIndex >= VIEWER_PAINTED_HIGHLIGHT_LIMIT;
      const head = regions.slice(0, VIEWER_PAINTED_HIGHLIGHT_LIMIT - (keepActive ? 1 : 0));
      painted = Object.freeze(keepActive ? [...head, regions[activeIndex]!] : head);
    }
    this.paintedMemo = { regions, active, painted };
    return painted;
  }

  private projectRegionHighlights(
    highlights: readonly LyraHighlight[],
  ): readonly ProjectedRegionHighlight[] {
    const regions: ProjectedRegionHighlight[] = [];
    for (const highlight of highlights) {
      if (snapshotLyraHighlightAnchorKind(highlight) !== 'region') continue;
      const anchor = projectRegionAnchor(highlight.anchor, true);
      if (!anchor) continue;
      regions.push(Object.freeze({
        id: highlight.id,
        ...(typeof highlight.label === 'string' ? { label: highlight.label } : {}),
        ...(highlight.tone === undefined ? {} : { tone: highlight.tone }),
        anchor,
      }));
    }
    return Object.freeze(regions);
  }

  private readonly highlightActionLabel = (
    highlight: ProjectedRegionHighlight,
    index: number,
    total: number,
  ): string => {
    return regionHighlightLabel(highlight, index, total, this.effectiveLocale,
      (key, values) => this.localize(key, undefined, values));
  };

  private readonly activateHighlight = (highlightId: string): void => {
    this.emit('lr-highlight-activate', { highlightId });
  };

  /** Scrolls a `region` highlight into view (image format only). See `<lr-svg-viewer>`'s
   *  identical method for the id/anchor-reference resolution and no-retry-loop rationale. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    const { src, data, mimeType, ownerDocument } = this;
    const regions = this._regionHighlights;
    const painted = this.paintedRegionHighlights();
    let region: ProjectedRegionHighlight | undefined;
    if (typeof target === 'string') {
      region = painted.find((highlight) => highlight.id === target);
    } else {
      const directHighlight = this.highlights.find((highlight) => highlight.anchor === target);
      if (directHighlight) {
        region = painted.find((highlight) => highlight.id === directHighlight.id);
      } else {
        const targetRegion = projectRegionAnchor(target);
        if (targetRegion) {
          region = painted.find((highlight) =>
            sameRegionRect(highlight.anchor, targetRegion),
          );
        }
      }
    }
    if (!region) return false;
    // Local data mints its object URL and MIME type during the update, so readiness is judged after it.
    await this.updateComplete;
    if (!this.isConnected || this.ownerDocument !== ownerDocument || this.src !== src || this.data !== data
      || this.mimeType !== mimeType || this._regionHighlights !== regions) return false;
    const sourceUrl = this.sourceUrl;
    if (!this.showsImage(sourceUrl)) return false;
    // A constant selector plus exact comparison works in partial/adopted DOM realms without
    // depending on the ambient `CSS.escape`, and accepts ids containing selector punctuation.
    const regionElement = [...this.renderRoot.querySelectorAll('[part~="region-highlight"][data-id]')]
      .find((candidate) => candidate.getAttribute('data-id') === region.id);
    if (!regionElement) return false;
    revealInOwnScroller(regionElement, 'center', motionScrollBehavior(this));
    return true;
  }

  private renderDownloadFallback(): TemplateResult {
    const label = this.displayName || this.localize('documentPreviewGenericFile');
    const href = safeDownloadHref(this.sourceUrl, this.ownerDocument?.defaultView?.URL ?? URL);
    return html`
      <div class="fallback">
        <span class="fallback-icon" aria-hidden="true">${fileIcon()}</span>
        <p class="fallback-text">${this.localize('documentPreviewNotAvailable', undefined, { label })}</p>
        ${href !== null && !this.suppressDownload
          ? html`
              <a
                part="download-link"
                href=${href}
                download=${this.displayName || ''}
                @click=${this.onDownloadClick}
              >
                ${downloadIcon()}<span>${this.localize('download')}</span>
              </a>
            `
          : nothing}
      </div>
    `;
  }

  /** The `<slot>` element renders unconditionally (not just while
   *  `hasUnsupportedSlot`) so a slot-assignment change is always observable
   *  via `slotchange` -- same reasoning as `<lr-chat-message>`'s
   *  always-rendered optional slots. */
  private renderGenericFallback(): TemplateResult {
    return html`
      <slot name="unsupported" @slotchange=${this.onUnsupportedSlotChange}></slot>
      ${this.hasUnsupportedSlot ? nothing : this.renderDownloadFallback()}
    `;
  }

  private renderBody(): TemplateResult {
    if (this.status === 'converting')
      return this.renderSpinner(this.localize('convertingDocument'), this.progress);
    if (this.status === 'error') return html`<div part="error">${this.errorText ?? this.localize('documentPreviewGenericError')}</div>`;

    if (this.localFailure) return this.renderError(this.localFailure());
    switch (this.format) {
      case 'text':
        return this.renderTextPreview();
      case 'image':
        return this.renderImagePreview();
      default:
        return this.renderGenericFallback();
    }
  }

  private showsImage(sourceUrl: string): boolean {
    return this.format === 'image' && this.status !== 'converting' && this.status !== 'error' && sourceUrl !== '' &&
      !this.localFailure && this.imageFailedSrc !== sourceUrl && this.ownerSafeMediaSrc(sourceUrl) !== null;
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`
      <div
        part="base"
        style=${styleMap(maxHeight ? { '--lr-document-preview-max-height': maxHeight } : {})}
      >
        <div part="header" ?hidden=${!this.displayName}>
          <span part="filename" dir="auto" title=${this.displayName}>${this.displayName}</span>
        </div>
        ${this.lazyParts.render()}<div part="body">${this.renderBody()}</div>
        ${this.showsImage(this.sourceUrl)
          ? renderHighlightLimit(this, this.paintedRegionHighlights().length, this._regionHighlights.length) : nothing}
      </div>
    `;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-document-preview': LyraDocumentPreview;
  }
}
