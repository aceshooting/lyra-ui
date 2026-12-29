import { tag } from '../../../internal/prefix.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { panoramaStyles } from '../../../internal/media-panorama.styles.js';
import { ENGINE_3D_PREFERENCE, type Engine3dPreference, type Engine3dFallbackDetail } from '../../../internal/engine-3d.js';
import { PanoramaController, PANORAMA_PROJECTION, type LyraMediaProjection, type LyraPanoramaCamera, type LyraPanoramaHotspot, type LyraPanoramaHotspotSelectDetail } from '../../../internal/media-panorama.js';
import { PanoramaPropertyState } from '../../../internal/media-panorama-host.js';
export type { LyraMediaProjection, LyraPanoramaCamera, LyraPanoramaHotspot, LyraPanoramaHotspotSelectDetail } from '../../../internal/media-panorama.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { DocumentAnchorTargetBase as DocumentAnchorTarget } from '../../../internal/anchor-target-base.js';
import type {
  LyraAnchor,
  LyraAnchorKind,
  LyraHighlight,
  HighlightActivateDetail,
  AnchorResultDetail,
} from '../../../internal/document-anchors.js';
import { safeFetchUrlFor, safeMediaSrcFor } from '../../../internal/safe-url.js';
import { readResponseArrayBuffer, resolveOwnerFetchTarget, isAbortError } from '../../../internal/resource-loader.js';
import type { ParsedTiffDocument } from './tiff-decoder.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { clamp, finiteNumber } from '../../../internal/numbers.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { normalizeImageZoom, type LyraImageFit } from '../../../internal/image-view.js';
import type { LyraPanZoom } from '../pan-zoom/pan-zoom.class.js';
import { chevronIcon, pencilIcon, rotateIcon } from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { styles } from './image-viewer.styles.js';
import { sanitizePercentRect, type SafePercentRect } from '../../../internal/safe-css.js';
import { Announcer, AnnouncementSinkController } from '../../../internal/announcer.js';
import { IMAGE_VIEWER_HIGHLIGHT_LIMIT } from './image-viewer-limits.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { blankNumberConverter, literalSetConverter, repairReflectedNumber, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { afterFrameOrHidden } from '../../../internal/owner-animation-frame.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_imageViewerAnnotate, LYRA_DEFAULT_imageViewerAnnotationAdded, LYRA_DEFAULT_imageViewerAnnotationBoxPosition, LYRA_DEFAULT_imageViewerAnnotationCancelled, LYRA_DEFAULT_imageViewerAnnotationHint, LYRA_DEFAULT_imageViewerFailedToLoad, LYRA_DEFAULT_imageViewerFitActual, LYRA_DEFAULT_imageViewerFitContain, LYRA_DEFAULT_imageViewerFitLabel, LYRA_DEFAULT_imageViewerFitWidth, LYRA_DEFAULT_imageViewerHighlightsLabel, LYRA_DEFAULT_imageViewerLabel, LYRA_DEFAULT_imageViewerRotate, LYRA_DEFAULT_imageViewerUnlabeledHighlight, LYRA_DEFAULT_panoramaHotspotsLabel, LYRA_DEFAULT_panoramaInstructions } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_documentPreviewTypeImage, LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dError, LYRA_DEFAULT_engine3dLoading, LYRA_DEFAULT_engine3dShowingBuiltin, LYRA_DEFAULT_engine3dShowingList, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_next, LYRA_DEFAULT_paginationApplied, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_previous, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraImageFit } from '../../../internal/image-view.js';

export type LyraImageRotation = 0 | 90 | 180 | 270;
/** Finite percentage coordinates. Negative widths/heights are rejected when rendered. */
export interface LyraImageRegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type AnnotationDraft = LyraImageRegionRect;

type ImageLoadState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'loaded' } | { kind: 'error' };

const MIN_REGION_PERCENT = 2;
const ARROW_STEP_PERCENT = 2;
const MAX_TIFF_FETCH_BYTES = 25 * 1024 * 1024;
export { IMAGE_VIEWER_HIGHLIGHT_LIMIT } from './image-viewer-limits.js';
const IMAGE_FIT = literalSetConverter<LyraImageFit>(['contain', 'width', 'actual'], 'contain');

function isTiffHint(safeSrc: string, name: string): boolean {
  if (/^data:image\/tiff(?:[;,]|$)/i.test(safeSrc)) return true;
  if (/\.tiff?$/i.test(name.trim())) return true;
  if (/^(?:data|blob):/i.test(safeSrc)) return false;
  const pathname = safeSrc.split(/[?#]/, 1)[0]!;
  return /\.tiff?$/i.test(pathname);
}

function isLocalMediaUrl(safeSrc: string): boolean {
  return /^(?:blob|data):/i.test(safeSrc);
}

function hasTiffHeaderBytes(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const head = new Uint8Array(buffer, 0, 4);
  return (head[0] === 0x49 && head[1] === 0x49 && head[2] === 0x2a && head[3] === 0x00)
    || (head[0] === 0x4d && head[1] === 0x4d && head[2] === 0x00 && head[3] === 0x2a);
}

function normalizeImageRotation(value: unknown): LyraImageRotation {
  const degrees = typeof value === 'number' ? finiteNumber(value, 0) : 0;
  const steps = Math.round(degrees / 90);
  return ((((steps % 4) + 4) % 4) * 90) as LyraImageRotation;
}

function normalizeImageRegionRect(value: unknown): SafePercentRect | undefined {
  const rect = sanitizePercentRect(value);
  if (
    !rect ||
    rect.x < 0 ||
    rect.y < 0 ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    rect.x + rect.width > 100 ||
    rect.y + rect.height > 100
  ) return undefined;
  return rect;
}

function normalizeHighlightTone(value: unknown): 'accent' | 'success' | 'warning' | 'danger' | 'neutral' {
  return value === 'success' || value === 'warning' || value === 'danger' || value === 'neutral'
    ? value
    : 'accent';
}

interface NormalizedRegionHighlight {
  highlight: LyraHighlight;
  rect: SafePercentRect;
}

/** Maps a percent-of-on-screen-box pointer position back to the image's natural (unrotated)
 *  coordinate space. Exact (not an approximation) because `rotation` is constrained to right
 *  angles: a 90/270 rotation of a rectangle is exactly an axis swap with a sign flip, and 180 is
 *  exactly a double sign flip. */
function screenPercentToImagePercent(px: number, py: number, rotation: LyraImageRotation): { x: number; y: number } {
  switch (rotation) {
    case 90:
      return { x: py, y: 100 - px };
    case 180:
      return { x: 100 - px, y: 100 - py };
    case 270:
      return { x: 100 - py, y: px };
    default:
      return { x: px, y: py };
  }
}

export interface LyraImageViewerEventMap {
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
  'lr-panorama-camera-change': CustomEvent<{ camera: LyraPanoramaCamera }>;
  'lr-panorama-hotspot-select': CustomEvent<LyraPanoramaHotspotSelectDetail>;
  'lr-load': CustomEvent<{ naturalWidth: number; naturalHeight: number }>;
  'lr-zoom-change': CustomEvent<{ zoom: number }>;
  'lr-rotation-change': CustomEvent<{ rotation: LyraImageRotation }>;
  'lr-fit-change': CustomEvent<{ fit: LyraImageFit }>;
  'lr-annotatable-change': CustomEvent<{ annotatable: boolean }>;
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  'lr-annotation-create': CustomEvent<LyraEventDetailSnapshot<{ anchor: LyraAnchor }>>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
}

class LyraImageViewerBase extends LyraElement<LyraImageViewerEventMap> {}

/**
 * `<lr-image-viewer>` — full pan/zoom raster-image viewer with labeled region highlights and
 * opt-in region annotation, the landing surface for `region`-anchored citations. Distinct from
 * `<lr-svg-viewer>` (rendered SVG documents) and `<lr-image-comparer>` (before/after slotted
 * surfaces) — this component owns raster grounding/citation display, not comparison or vector
 * rendering.
 *
 * Supports `anchorKinds: ['region']` for image-relative navigation and annotation.
 *
 * Region rectangles are canonical finite, positive percentages wholly inside the 0–100 image
 * space; empty/blank IDs are omitted and duplicates use first-wins uniqueness. At most
 * `IMAGE_VIEWER_HIGHLIGHT_LIMIT` buttons are
 * projected at once with one roving tab stop. An active tail item remains reachable by replacing
 * the final item in the leading window. Anchor success means the canonical rendered target was
 * scrolled into and visibly intersects the embedded viewport.
 *
 * Fit, rotation, and annotation controls become operable only after the current image loads. At
 * 90°/270° the `rotation-frame` owns an axis-swapped layout footprint so transformed media stays
 * reachable in every fit mode rather than painting outside the pan/zoom scroll geometry.
 *
 * **RTL behavior:** the raster and annotation geometry use physical image coordinates. In
 * annotation mode, ArrowLeft/ArrowRight decrease/increase a draft's x coordinate and their Shift
 * variants decrease/increase its width in both text directions; the surrounding toolbar remains
 * logical.
 *
 * Panorama rendering is opt-in through projection="equirectangular" and engine="webgl".
 * The optional companion reuses the existing native media; loading or renderer failure retains
 * the flat view. Hotspots use unique IDs and yaw/pitch radians, with 200-item text pages.
 * A ready panorama hides flat-image highlights and the fit, rotation and annotation toolbar.
 * Set projection="flat" to restore them. Explicit scrollToAnchor() region navigation restores
 * the flat view as well. A declarative anchor preserves the selected projection.
 * @event lr-engine-fallback - Renderer fallback detail contains from, to and reason.
 * @event lr-panorama-camera-change - A gesture or keyboard action changed the panorama camera; detail contains camera.
 * @event lr-panorama-hotspot-select - A hotspot was activated; detail contains hotspot, id and index.
 * @csspart panorama - Keyboard-operable spherical viewport.
 * @csspart panorama-engine - The optional renderer container.
 * @csspart panorama-notice - Localized renderer loading or fallback feedback.
 * @csspart panorama-hotspots - The paginated hotspot alternative.
 * @csspart panorama-hotspot - One hotspot activation button.
 * @csspart panorama-page - A hotspot page action.
 * @customElement lr-image-viewer
 * @event lr-load - Image finished loading. `detail: { naturalWidth, naturalHeight }`.
 * @event lr-zoom-change - `detail: { zoom }`, bubbles from the embedded pan-zoom surface.
 * @event lr-rotation-change - `detail: { rotation }`; also fires for programmatic changes.
 * @event lr-fit-change - `detail: { fit }`; also fires for programmatic changes.
 * @event lr-annotatable-change - The annotate toggle was used. `detail: { annotatable }`.
 * @event lr-highlight-activate - A highlight box was clicked/keyboard-activated.
 *   `detail: { highlightId }`.
 * @event lr-annotation-create - A drawn/keyed region was committed. `detail: { anchor }` (kind
 *   `'region'`). Never stored by the component — the host appends a `LyraHighlight`.
 * @event lr-anchor-result - Fired after `anchor` (or a `scrollToAnchor()` call) is applied.
 *   `detail: { found }`.
 * @event lr-render-error - The image failed to load. `detail: { error }`.
 * @csspart base - The root wrapper.
 * @csspart toolbar - The fit/rotate/annotate controls row.
 * @csspart fit-control - The fit-mode select.
 * @csspart rotate-button - The rotate-90-clockwise button.
 * @csspart annotate-toggle - The annotation-mode toggle button.
 * @csspart previous-page - Previous-page button for multi-page TIFF images.
 * @csspart page-count - Current page indicator for multi-page TIFF images.
 * @csspart next-page - Next-page button for multi-page TIFF images.
 * @csspart frame - The embedded `lr-pan-zoom`.
 * @csspart frame-viewport - The embedded pan-zoom's scrollable viewport.
 * @csspart frame-content - The embedded pan-zoom's transformed content wrapper.
 * @csspart frame-controls - The embedded pan-zoom's zoom controls.
 * @csspart rotation-frame - Layout footprint that axis-swaps at 90/270 degrees.
 * @csspart image-wrapper - The rotated wrapper around the image and its overlays.
 * @csspart image - The `<img>` element.
 * @csspart highlight-layer - The overlay hosting highlight boxes.
 * @csspart highlight - One highlight box (`data-tone`, `data-active`). Its box is exactly the
 *   region's percentage rectangle; the minimum pointer target is a transparent centred `::after`.
 * @csspart highlight-label - A highlight's visible label.
 * @csspart annotation-box - The in-progress draft rectangle.
 * @csspart error - Ordinary visible failure text. Fresh post-mount image/source failures append
 *   the localized message to the shared light-DOM assertive announcement sink; an already-unsafe
 *   initial `src` renders visibly without interrupting on mount.
 * @csspart limit - Localized notice shown while only the first highlights are drawn.
 * @cssprop [--lr-image-viewer-annotate-active-bg=var(--lr-color-brand-quiet)] - Background of
 *   `[part="annotate-toggle"]` while annotation mode is on. The toggle carries its own glyph in
 *   `--lr-color-text`, so keep a 4.5:1 ratio against it.
 * @cssprop [--lr-image-viewer-annotate-active-border-color=var(--lr-color-brand)] - Border color of
 *   `[part="annotate-toggle"]` while annotation mode is on.
 * @cssprop [--lr-image-viewer-highlight-active-color=var(--lr-color-brand)] - Outline color of the
 *   `[part="highlight"]` matching `activeHighlightId`, independent of the per-tone border colors.
 * @cssprop [--lr-image-viewer-highlight-active-border-width=var(--lr-border-width-thick)] - Border
 *   width of the `[part="highlight"]` matching `activeHighlightId`.
 * @cssprop [--lr-image-viewer-highlight-active-outline-width=var(--lr-focus-ring-width)] - Outline
 *   width of the `[part="highlight"]` matching `activeHighlightId`.
 * @cssprop [--lr-image-viewer-highlight-active-outline-offset=var(--lr-focus-ring-offset)] - Outline
 *   offset of the `[part="highlight"]` matching `activeHighlightId`.
 * @cssprop [--lr-image-viewer-annotation-box-border=var(--lr-color-brand)] - Border color of
 *   `[part="annotation-box"]`, the in-progress draft rectangle drawn while annotating, independent
 *   of the saved `[part="highlight"]` boxes' own tone colors.
 * @cssprop [--lr-image-viewer-annotation-box-bg=color-mix(in srgb, var(--lr-color-brand) 15%, transparent)] -
 *   Fill of `[part="annotation-box"]`.
 * @cssprop [--lr-image-viewer-highlight-border-color=var(--lr-color-brand)] - Default highlight border.
 * @cssprop [--lr-image-viewer-highlight-bg=color-mix(in srgb, var(--lr-color-brand) 20%, transparent)] - Default highlight fill.
 * @cssprop --lr-image-viewer-highlight-success-border-color - Success-tone highlight border.
 * @cssprop --lr-image-viewer-highlight-success-bg - Success-tone highlight fill.
 * @cssprop --lr-image-viewer-highlight-warning-border-color - Warning-tone highlight border.
 * @cssprop --lr-image-viewer-highlight-warning-bg - Warning-tone highlight fill.
 * @cssprop --lr-image-viewer-highlight-danger-border-color - Danger-tone highlight border.
 * @cssprop --lr-image-viewer-highlight-danger-bg - Danger-tone highlight fill.
 * @cssprop --lr-image-viewer-highlight-neutral-border-color - Neutral-tone highlight border.
 * @cssprop --lr-image-viewer-highlight-neutral-bg - Neutral-tone highlight fill.
 * @cssprop --lr-image-viewer-highlight-fill - The resting fill a `[part="highlight"]` actually
 *   renders, resolved per tone from the `--lr-image-viewer-highlight-*-bg` knobs above. Its hover
 *   and pressed states are colour mixes taken from this value, so setting it directly retints all
 *   three at once for one highlight; retint a whole tone through the `-bg` knob instead.
 * @cssprop [--lr-icon-button-bg=var(--lr-color-surface)] - Control background in the resting state.
 * @cssprop [--lr-image-viewer-control-hover-bg=var(--lr-color-brand-quiet)] - Toolbar control hover
 *   background; its active background derives from the same value.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-icon-button-hover-bg, var(--lr-image-viewer-control-hover-bg, var(--lr-color-brand-quiet))), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Control background in the pressed state.
 * @cssprop [--lr-icon-button-hover-bg=var(--lr-image-viewer-control-hover-bg, var(--lr-color-brand-quiet))] - Control background in the hover state.
 * @cssprop [--lr-icon-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Control border in the resting state.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)))] - Control border in the pressed state.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border))] - Control border in the hover state.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Control foreground color in the resting state.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] - Control foreground color in the pressed state.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-icon-button-color, inherit)] - Control foreground color in the hover state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Control corner radius.
 * @status stable
 * @since 4.0.0
 */
export class LyraImageViewer extends DocumentAnchorTarget(LyraImageViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewTypeImage: LYRA_DEFAULT_documentPreviewTypeImage,
    engine3dContextLost: LYRA_DEFAULT_engine3dContextLost,
    engine3dError: LYRA_DEFAULT_engine3dError,
    engine3dLoading: LYRA_DEFAULT_engine3dLoading,
    engine3dShowingBuiltin: LYRA_DEFAULT_engine3dShowingBuiltin,
    engine3dShowingList: LYRA_DEFAULT_engine3dShowingList,
    engine3dSoftwareRendering: LYRA_DEFAULT_engine3dSoftwareRendering,
    engine3dUnavailable: LYRA_DEFAULT_engine3dUnavailable,
    engine3dUnsupported: LYRA_DEFAULT_engine3dUnsupported,
    imageViewerAnnotate: LYRA_DEFAULT_imageViewerAnnotate,
    imageViewerAnnotationAdded: LYRA_DEFAULT_imageViewerAnnotationAdded,
    imageViewerAnnotationBoxPosition: LYRA_DEFAULT_imageViewerAnnotationBoxPosition,
    imageViewerAnnotationCancelled: LYRA_DEFAULT_imageViewerAnnotationCancelled,
    imageViewerAnnotationHint: LYRA_DEFAULT_imageViewerAnnotationHint,
    imageViewerFailedToLoad: LYRA_DEFAULT_imageViewerFailedToLoad,
    imageViewerFitActual: LYRA_DEFAULT_imageViewerFitActual,
    imageViewerFitContain: LYRA_DEFAULT_imageViewerFitContain,
    imageViewerFitLabel: LYRA_DEFAULT_imageViewerFitLabel,
    imageViewerFitWidth: LYRA_DEFAULT_imageViewerFitWidth,
    imageViewerHighlightsLabel: LYRA_DEFAULT_imageViewerHighlightsLabel,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    imageViewerLabel: LYRA_DEFAULT_imageViewerLabel,
    imageViewerRotate: LYRA_DEFAULT_imageViewerRotate,
    imageViewerUnlabeledHighlight: LYRA_DEFAULT_imageViewerUnlabeledHighlight,
    next: LYRA_DEFAULT_next,
    paginationApplied: LYRA_DEFAULT_paginationApplied,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    panoramaHotspotsLabel: LYRA_DEFAULT_panoramaHotspotsLabel,
    panoramaInstructions: LYRA_DEFAULT_panoramaInstructions,
    previous: LYRA_DEFAULT_previous,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, panoramaStyles, styles, srOnly];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="base"][role="region"]'),
  );
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-annotation-create',
  ]);

  private panoramaRevision = 0;
  private readonly panoramaProps = new PanoramaPropertyState(this, () => this.panorama?.invalidate());
  // @renderController PanoramaController
  private readonly panorama = new PanoramaController(this, {
    changed: () => this.scheduleAfterUpdate(() => super.requestUpdate('panoramaState', undefined, { hasChanged: () => true }), 'panorama-state'),
    updated: async () => { await Promise.resolve(); return this.updateComplete; },
    localize: key => this.localize(key),
    direction: () => this.effectiveDirection,
    fallback: detail => this.emit('lr-engine-fallback', detail),
    pick: detail => this.emit('lr-panorama-hotspot-select', detail),
    camera: camera => {
      this.panoramaProps.adoptCamera(camera);
      this.emit('lr-panorama-camera-change', { camera });
    },
  });

  /**
   * Flat media by default. Equirectangular rendering also requires engine="webgl".
   * @default 'flat'
   */
  @property({ converter: PANORAMA_PROJECTION, noAccessor: true })
  get projection(): LyraMediaProjection { return this.panoramaProps.projection; }
  set projection(value: LyraMediaProjection) { this.panoramaProps.setProjection(value); }

  /**
   * Preferred panorama renderer; the builtin flat view never downloads a companion.
   * @default 'builtin'
   */
  @property({ converter: ENGINE_3D_PREFERENCE, noAccessor: true })
  get engine(): Engine3dPreference { return this.panoramaProps.engine; }
  set engine(value: Engine3dPreference) { this.panoramaProps.setEngine(value); }

  /** Camera yaw/pitch in radians and vertical fieldOfView in degrees (20–100). Authored writes are silent. */
  @property({ attribute: false, noAccessor: true })
  get panoramaCamera(): LyraPanoramaCamera { return this.panoramaProps.camera; }
  set panoramaCamera(value: LyraPanoramaCamera) { this.panoramaProps.setCamera(value); }

  /** Bounded clone-owned hotspot snapshot. First valid unique ID wins; reassign after changes.
   * Angles are radians, pitch is within ±π/2, and invalid rows are omitted. */
  @property({ attribute: false, noAccessor: true })
  get hotspots(): readonly LyraPanoramaHotspot[] { return this.panoramaProps.hotspots; }
  set hotspots(value: readonly LyraPanoramaHotspot[]) { this.panoramaProps.setHotspots(value); }

  private get panoramaEnabled(): boolean { return this.panoramaProps.enabled; }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (name === 'src' && this.panorama && !Object.is(this.src, oldValue)) { this.panoramaRevision++; this.panorama.invalidate(); }
    super.requestUpdate(name, oldValue, options);
  }

  /** Image URL; validated with `safeMediaSrc` before it ever reaches the `<img>`. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Accessible name of `[part="base"]`; a host `aria-label` wins, then the localized
   *  `imageViewerLabel` fallback. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** Image alt text. Unset falls back to `name`; explicitly `""` marks the image decorative. */
  @property({ converter: optionalStringConverter }) alt?: string;
  private _fit: LyraImageFit = 'contain';
  /** Base scale at `zoom = 1`: `contain` fits the whole image in the frame, `width` fills the
   *  frame's inline size, `actual` shows the image at its natural pixel dimensions. */
  @property({ reflect: true, converter: IMAGE_FIT })
  get fit(): LyraImageFit {
    return this._fit;
  }
  set fit(value: LyraImageFit) {
    const old = this._fit;
    const hadAttribute = this.hasAttribute('fit');
    // Also repairs a foreign attribute whose value normalizes to the one already held, which Lit
    // would otherwise never reflect over.
    this._fit = IMAGE_FIT.normalizeReflected(this, 'fit', value);
    if (!hadAttribute && this.hasUpdated) this.setAttribute('fit', this._fit);
    this.requestUpdate('fit', old);
  }
  /** Multiplier over the fit-derived base scale, delegated to the embedded pan-zoom surface.
   *  Out-of-range and non-finite values are clamped into `minZoom`-`maxZoom` on update, so the
   *  property and its reflected attribute read back the scale actually shown. */
  // numeric-guard-exempt: the frame and highlight border limits both normalize it with normalizeImageZoom
  @property({ converter: blankNumberConverter(1), reflect: true }) zoom = 1;

  /** Passed through to the embedded `<lr-pan-zoom>` as `.minZoom`. Same default as
   *  `<lr-pan-zoom>` itself. Mirrors `<lr-lightbox>`'s own `minZoom` (name, default,
   *  pass-through shape) -- both wrap the exact same `<lr-pan-zoom>` surface. */
  // numeric-guard-exempt: the frame and highlight border limits both normalize it with normalizeImageZoom
  @property({ converter: blankNumberConverter(0.5), attribute: 'min-zoom' }) minZoom = 0.5;

  /** Passed through to the embedded `<lr-pan-zoom>` as `.maxZoom`. Mirrors
   *  `<lr-lightbox>`'s own `maxZoom`. */
  // numeric-guard-exempt: the frame and highlight border limits both normalize it with normalizeImageZoom
  @property({ converter: blankNumberConverter(4), attribute: 'max-zoom' }) maxZoom = 4;

  /** Passed through to the embedded `<lr-pan-zoom>` as `.zoomStep`. Mirrors
   *  `<lr-lightbox>`'s own `zoomStep`. */
  // numeric-guard-exempt: pure pass-through to <lr-pan-zoom>, which already normalizes it via its own safeZoomStep
  @property({ converter: blankNumberConverter(0.25), attribute: 'zoom-step' }) zoomStep = 0.25;
  private _rotation: LyraImageRotation = 0;
  /** Clockwise rotation in 90-degree steps. */
  // numeric-guard-exempt: the setter immediately normalizes every write with finiteNumber and a bounded four-step wrap
  @property({ converter: blankNumberConverter(0), reflect: true })
  get rotation(): LyraImageRotation {
    return this._rotation;
  }
  set rotation(value: LyraImageRotation) {
    const old = this._rotation;
    this._rotation = normalizeImageRotation(value);
    repairReflectedNumber(this, 'rotation', this._rotation);
    this.requestUpdate('rotation', old);
  }
  /** Enables region drawing via pointer or keyboard. The focused image wrapper owns drawing
   * commands and shows the shared focus ring inside its clipped viewport; descendant highlights retain activation. */
  @property({ type: Boolean, reflect: true }) annotatable = false;

  /** Resolves anchors in image-relative coordinates. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['region'];

  @state() private loadState: ImageLoadState = { kind: 'idle' };
  @state() private draft: AnnotationDraft | null = null;
  @state() private revealTarget: SafePercentRect | null = null;
  @state() private tiffPageUrl: string | null = null;
  @state() private tiffPageIndex = 0;
  @state() private tiffPageCount = 0;
  private tiffActive = false;
  private tiffGeneration = 0;
  private tiffAbort?: AbortController;
  private tiffDocument?: ParsedTiffDocument;
  private tiffObjectUrlApi?: typeof URL;
  private tiffProbedSrc = '';
  private pendingTiffSrc: string | null = null;
  /** The highlight that last held focus. Not reactive: focus landing on the button that already
   * owns the roving tab stop (focus repair during an update included) changes nothing rendered. */
  private highlightFocusId: string | null = null;
  @state() private mediaLayoutSize: { width: number; height: number } | null = null;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive', 'polite'] });
  /** Coalesces rapid draft-position updates; terminal notices pass `force`. */
  private readonly politeAnnouncer = new Announcer({ onFlush: (text) => this.announcements.announcePolite(text) });
  /** An image whose completion was observed before its own load listener ran; the native terminal
   * event still queued for it is a duplicate. */
  private settledImage?: HTMLImageElement;
  private geometryObserver?: ResizeObserver;
  private observedWrapper?: HTMLElement;
  private readonly geometryFrame = new OwnedFrame(this);

  @query(tag('pan-zoom')) private frameEl?: LyraPanZoom;
  @query('[part="image-wrapper"]') private wrapperEl?: HTMLElement;

  private get hasOperableContent(): boolean {
    return this.loadState.kind === 'loaded';
  }

  private declarativeAnchorUpdate = false;
  /** The `src` the latest navigation request was made against; `null` when none was made. */
  private anchorRequestSource: string | null = null;
  /** Suppresses initial-mount change events for declarative attribute values. */
  private connectionEventBaselinePending = true;

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing the image retires navigation that was requested against the previous one, so a
    // retry cannot land its region on the new picture. A request made after the replacement was
    // assigned (including a declarative anchor applied by the inherited hook below) survives.
    if (changed.has('src') && changed.get('src') && this.anchorRequestSource !== null && this.anchorRequestSource !== this.src) {
      this.anchorRequestSource = null;
      this.cancelPendingAnchor();
    }
    this.declarativeAnchorUpdate = true;
    try { super.willUpdate(changed); } finally { this.declarativeAnchorUpdate = false; }
    // The embedded frame bounds its own scale silently, so keep this property and its reflected
    // attribute on the same active value instead of an out-of-range or non-finite write.
    const zoom = normalizeImageZoom(this.zoom, this.minZoom, this.maxZoom);
    if (zoom !== this.zoom) this.zoom = zoom;
    this.renderedSrc = this.src;
    if (changed.has('src')) {
      this.cancelPointerDraft();
      this.resetTiffState();
      this.revealTarget = null;
      this.mediaLayoutSize = null;
      this.settledImage = undefined;
      const safeSrc = this.src ? safeMediaSrcFor(this, this.src) : null;
      this.loadState = safeSrc ? { kind: 'loading' } : this.src ? { kind: 'error' } : { kind: 'idle' };
      if (safeSrc && isTiffHint(safeSrc, this.name)) {
        this.tiffActive = true;
        this.pendingTiffSrc = safeSrc;
      }
      if (this.hasUpdated && this.src && !safeSrc) this.announceLoadError();
    }
    // A draft only lives while its flat image is drawable; a panorama taking over hides it.
    if ((this.draft || this.pointerDraftId !== null) && (!this.annotatable || !this.hasOperableContent || this.panorama.ready)) {
      this.cancelPointerDraft();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const mayEmit = this.isConnected && !this.connectionEventBaselinePending;
    if (mayEmit && changed.has('rotation') && changed.get('rotation') !== undefined && changed.get('rotation') !== this.rotation) {
      this.emit('lr-rotation-change', { rotation: this.rotation });
    }
    if (mayEmit && changed.has('fit') && changed.get('fit') !== undefined && changed.get('fit') !== this.fit) {
      this.emit('lr-fit-change', { fit: this.fit });
    }
    if (
      (changed.has('annotatable') || changed.has('loadState')) &&
      this.annotatable &&
      this.hasOperableContent &&
      !this.panorama.ready &&
      (changed.has('loadState') || changed.get('annotatable') !== undefined)
    ) {
      this.politeAnnouncer.announce(this.localize('imageViewerAnnotationHint'), { force: true });
    }
    this.syncGeometryObserver();
    this.announceHighlightLimit();
    if (this.pendingTiffSrc !== null && this.isConnected) {
      this.scheduleAfterUpdate(() => {
        const targetSrc = this.pendingTiffSrc;
        if (targetSrc === null || !this.isConnected) return;
        this.pendingTiffSrc = null;
        void this.loadTiffSource(targetSrc);
      }, 'tiff-load');
    }
    const image = this.renderRoot.querySelector<HTMLImageElement>('[part="image"]');
    this.settleCompletedImage(image);
    this.panorama.update(this.panoramaEnabled, this.hasOperableContent ? image : null, this.panoramaRevision, this.hotspots, this.panoramaCamera,
      this.renderRoot.querySelector<HTMLElement>('[part="panorama-engine"]'));
    if (this.isConnected) this.connectionEventBaselinePending = false;
  }

  /** Increases the embedded pan/zoom scale by one configured step, starting from the current
   *  `zoom` even when it was assigned in the same task. */
  zoomIn(): void {
    this.changeFrameZoom('zoomIn');
  }
  /** Decreases the embedded pan/zoom scale by one configured step. */
  zoomOut(): void {
    this.changeFrameZoom('zoomOut');
  }
  /** Restores the embedded pan/zoom scale to `1`, keeping the pan position. */
  resetZoom(): void {
    this.changeFrameZoom('resetZoom');
  }

  private changeFrameZoom(action: 'zoomIn' | 'zoomOut' | 'resetZoom'): void {
    const frame = this.frameEl;
    if (frame) {
      // The frame receives these through the next render; a zoom, bound or step assigned in the
      // same task as this call must already be the one the step starts from.
      frame.minZoom = this.minZoom;
      frame.maxZoom = this.maxZoom;
      frame.zoomStep = this.zoomStep;
      frame.zoom = this.zoom;
      frame[action]();
      this.zoom = frame.zoom;
    }
  }

  /** Rotates the image 90 degrees clockwise by advancing `rotation`, wrapping from 270 back to 0. */
  rotate(): void {
    this.rotation = ((this.rotation + 90) % 360) as LyraImageRotation;
  }

  /** Explicit region navigation reveals the flat image before resolving its rectangle.
   * Declarative anchor assignments do not change the chosen projection. */
  override scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    this.anchorRequestSource = this.src;
    if (!this.declarativeAnchorUpdate && this.targetsRegion(target)) this.projection = 'flat';
    return super.scrollToAnchor(target);
  }

  /** Caller data: an unreadable target is not a region, and the inherited method reports it. */
  private targetsRegion(target: LyraAnchor | string): boolean {
    try {
      const anchor = typeof target === 'string' ? this.highlights.find(highlight => highlight.id === target)?.anchor : target;
      return anchor?.kind === 'region';
    } catch {
      return false;
    }
  }

  /** Whether a region of `page` lies on the shown page. Only a multi-page file tells pages apart: any
   *  other image can itself be the page that a citation names. */
  private isShownPage(page: number | undefined): boolean {
    return page == null || this.tiffPageCount < 2 || page === this.tiffPageIndex + 1;
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    if (anchor.kind !== 'region' || !this.hasOperableContent) return false;
    const rect = normalizeImageRegionRect(anchor.rect);
    if (!rect) return false;
    const generation = this.anchorGeneration;
    if (!this.isShownPage(anchor.page)) {
      // The anchor is tried again once the image of its page has loaded.
      await this.selectTiffPage(anchor.page! - 1, generation);
      return false;
    }
    const ownerDocument = this.ownerDocument;
    const source = this.src;
    this.revealTarget = rect;
    await this.updateComplete;
    if (
      generation !== this.anchorMark() ||
      !this.isConnected ||
      this.ownerDocument !== ownerDocument ||
      this.src !== source ||
      this.revealTarget !== rect
    ) {
      return false;
    }
    const target = this.shadowRoot?.querySelector<HTMLElement>('[data-reveal-target]');
    const viewport = this.frameEl?.shadowRoot?.querySelector<HTMLElement>('[part="viewport"]');
    if (!target || !viewport || target.getClientRects().length === 0) return false;
    target.scrollIntoView({ block: 'center', inline: 'center' });
    await afterFrameOrHidden(this.ownerDocument);
    if (
      generation !== this.anchorMark() ||
      !this.isConnected ||
      this.ownerDocument !== ownerDocument ||
      this.src !== source ||
      this.revealTarget !== rect
    ) {
      return false;
    }
    const targetRect = target.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    return targetRect.right > viewportRect.left &&
      targetRect.left < viewportRect.right &&
      targetRect.bottom > viewportRect.top &&
      targetRect.top < viewportRect.bottom;
  }

  /** The `src` of the latest render. Until it is `src` again, the shown image is the previous one, whose
   *  events (a move to another document loads it again) say nothing about the new address. */
  private renderedSrc = '';

  private onImgLoad = (event: Event): void => {
    const img = event.target as HTMLImageElement;
    // Removed before its load event ran: the update after reconnecting settles the complete image.
    if (!this.isConnected || this.renderedSrc !== this.src) return;
    if (img !== this.shadowRoot?.querySelector('[part="image"]') || this.isSettledDuplicate(event, img)) return;
    this.imageLoaded(img);
  };

  private onImgError = (event: Event): void => {
    const img = event.target as HTMLImageElement;
    if (this.renderedSrc !== this.src || img !== this.shadowRoot?.querySelector('[part="image"]') || this.isSettledDuplicate(event, img)) return;
    const safeSrc = this.src ? safeMediaSrcFor(this, this.src) : null;
    if (!this.tiffActive && safeSrc && isLocalMediaUrl(safeSrc) && this.tiffProbedSrc !== safeSrc) {
      this.tiffProbedSrc = safeSrc;
      void this.loadTiffSource(safeSrc, true);
      return;
    }
    this.imageFailed();
  };

  private revokeTiffUrl(): void {
    if (this.tiffPageUrl && this.tiffObjectUrlApi) {
      this.tiffObjectUrlApi.revokeObjectURL(this.tiffPageUrl);
    }
    this.tiffPageUrl = null;
    this.tiffObjectUrlApi = undefined;
  }

  private resetTiffState(): void {
    this.tiffGeneration += 1;
    this.tiffAbort?.abort();
    this.tiffAbort = undefined;
    this.revokeTiffUrl();
    this.tiffDocument = undefined;
    this.tiffActive = false;
    this.tiffPageIndex = 0;
    this.tiffPageCount = 0;
    this.tiffProbedSrc = '';
    this.pendingTiffSrc = null;
  }

  private async loadTiffSource(safeSrc: string, requireMagic = false): Promise<void> {
    const generation = ++this.tiffGeneration;
    this.tiffAbort?.abort();
    const view = this.ownerDocument.defaultView;
    const controller = typeof view?.AbortController === 'function' ? new view.AbortController() : undefined;
    this.tiffAbort = controller;
    const isStale = (): boolean => generation !== this.tiffGeneration || !this.isConnected || this.ownerDocument.defaultView !== view;
    try {
      const target = resolveOwnerFetchTarget(this, safeSrc);
      if (!target || safeFetchUrlFor(this, safeSrc) === null) {
        if (!isStale()) this.imageFailed();
        return;
      }
      const response = await target.view.fetch(target.url, controller ? { signal: controller.signal } : undefined);
      if (isStale() || !response.ok) {
        void response.body?.cancel().catch(() => undefined);
        if (isStale()) return;
        throw new Error(`HTTP ${response.status}`);
      }
      const buffer = await readResponseArrayBuffer(response, MAX_TIFF_FETCH_BYTES);
      if (isStale()) return;
      if (requireMagic && !hasTiffHeaderBytes(buffer)) {
        this.imageFailed();
        return;
      }
      const { parseTiffDocument, decodeTiffPage, renderTiffPageToObjectUrl } = await import('./tiff-decoder.js');
      if (isStale()) return;
      const doc = parseTiffDocument(buffer);
      const decoded = await decodeTiffPage(doc, 0);
      if (isStale()) return;
      const url = await renderTiffPageToObjectUrl(decoded, this.ownerDocument);
      if (isStale()) {
        view?.URL.revokeObjectURL(url);
        return;
      }
      this.revokeTiffUrl();
      this.tiffActive = true;
      this.tiffDocument = doc;
      this.tiffPageCount = doc.pages.length;
      this.tiffPageIndex = 0;
      this.tiffPageUrl = url;
      this.tiffObjectUrlApi = view?.URL;
      this.loadState = { kind: 'loading' };
    } catch (error) {
      if (isStale() || isAbortError(error)) return;
      this.tiffFailed(error);
    }
  }

  private async selectTiffPage(nextIndex: number, jump?: number): Promise<void> {
    const doc = this.tiffDocument;
    if (!doc || !Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= doc.pages.length || nextIndex === this.tiffPageIndex) return;
    const generation = ++this.tiffGeneration;
    const view = this.ownerDocument.defaultView;
    // A newer jump on the displayed page supersedes this one without starting another decode.
    const isStale = (): boolean => generation !== this.tiffGeneration || !this.isConnected ||
      this.tiffDocument !== doc || (jump !== undefined && jump !== this.anchorMark());
    this.cancelPointerDraft();
    try {
      const { decodeTiffPage, renderTiffPageToObjectUrl } = await import('./tiff-decoder.js');
      if (isStale()) return;
      const decoded = await decodeTiffPage(doc, nextIndex);
      if (isStale()) return;
      const url = await renderTiffPageToObjectUrl(decoded, this.ownerDocument);
      if (isStale()) {
        view?.URL.revokeObjectURL(url);
        return;
      }
      this.revokeTiffUrl();
      this.revealTarget = null;
      this.mediaLayoutSize = null;
      this.settledImage = undefined;
      this.tiffPageIndex = nextIndex;
      this.tiffPageUrl = url;
      this.tiffObjectUrlApi = view?.URL;
      this.loadState = { kind: 'loading' };
      const formatter = getPlainNumberFormat(this.effectiveLocale);
      this.politeAnnouncer.announce(this.localize('paginationApplied', undefined, {
        page: formatter.format(nextIndex + 1),
        totalPages: formatter.format(doc.pages.length),
      }), { force: true });
    } catch (error) {
      if (isStale()) return;
      this.tiffFailed(error);
    }
  }

  private tiffFailed(error: unknown): void {
    this.panorama.invalidate();
    this.cancelPointerDraft();
    this.revokeTiffUrl();
    this.tiffDocument = undefined;
    this.tiffPageCount = 0;
    this.tiffPageIndex = 0;
    this.revealTarget = null;
    this.loadState = { kind: 'error' };
    this.announceLoadError();
    this.emit('lr-render-error', { error });
  }

  private previousTiffPage = (): void => {
    this.yieldAnchor();
    void this.selectTiffPage(this.tiffPageIndex - 1);
  };

  private nextTiffPage = (): void => {
    this.yieldAnchor();
    void this.selectTiffPage(this.tiffPageIndex + 1);
  };

  private imageLoaded(img: HTMLImageElement): void {
    this.loadState = { kind: 'loaded' };
    this.emit('lr-load', { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
  }

  private imageFailed(): void {
    this.panorama.invalidate();
    this.cancelPointerDraft();
    this.revealTarget = null;
    this.loadState = { kind: 'error' };
    this.announceLoadError();
    this.emit('lr-render-error', { error: new Error('The image failed to load.') });
  }

  /** The browser's own terminal event for an image already settled by `settleCompletedImage()`. */
  private isSettledDuplicate(event: Event, img: HTMLImageElement): boolean {
    if (!event.isTrusted || this.settledImage !== img) return false;
    this.settledImage = undefined;
    return true;
  }

  /** A server-rendered image can finish (or fail) before hydration attaches its listeners, and a
   * cached one is complete before its queued load event runs. Settle either from its state. */
  private settleCompletedImage(image: HTMLImageElement | null): void {
    if (this.loadState.kind !== 'loading' || !image?.complete) return;
    const settle = (loaded: boolean): void => {
      if (!this.isConnected || this.renderedSrc !== this.src || this.loadState.kind !== 'loading' || image !== this.shadowRoot?.querySelector('[part="image"]')) return;
      this.settledImage = image;
      if (loaded) this.imageLoaded(image);
      else this.imageFailed();
    };
    // A complete image without intrinsic width is either broken or a dimensionless vector;
    // decode() tells them apart.
    if (image.naturalWidth > 0) queueMicrotask(() => settle(true));
    else void image.decode().then(() => settle(true), () => settle(false));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.connectionEventBaselinePending = true;
    this.bindAnnouncerTimers();
    super.requestUpdate('panoramaReconnect', undefined, { hasChanged: () => true });
    // A plain DOM move schedules no update, and disconnect released the observer.
    if (this.hasUpdated) {
      this.syncGeometryObserver();
      const safeSrc = this.src ? safeMediaSrcFor(this, this.src) : null;
      if (safeSrc && isTiffHint(safeSrc, this.name) && !this.tiffPageUrl && this.loadState.kind !== 'error') {
        this.tiffActive = true;
        this.pendingTiffSrc = safeSrc;
        this.requestUpdate();
      }
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resetTiffState();
    this.panorama.adopted();
    super.requestUpdate('panoramaAdopted', undefined, { hasChanged: () => true });
    this.hostDescription.adopted();
    this.disconnectGeometryObserver();
    this.announcements.adopted();
    this.bindAnnouncerTimers();
    this.scheduleAfterUpdate(() => this.syncGeometryObserver());
  }

  private bindAnnouncerTimers(): void {
    const view = this.ownerDocument.defaultView;
    if (view) this.politeAnnouncer.setTimerHost(view);
  }

  private disconnectGeometryObserver(): void {
    this.geometryObserver?.disconnect();
    this.geometryObserver = undefined;
    this.observedWrapper = undefined;
    this.geometryFrame.cancel();
  }

  private updateMediaLayoutSize(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    if (this.mediaLayoutSize?.width === width && this.mediaLayoutSize.height === height) return;
    this.mediaLayoutSize = { width, height };
  }

  /** Callers run only while connected. */
  private scheduleMediaLayoutSize(width: number, height: number): void {
    const view = this.ownerDocument.defaultView;
    if (!view) {
      this.updateMediaLayoutSize(width, height);
      return;
    }
    this.geometryFrame.schedule(() => {
      this.updateMediaLayoutSize(Math.round(width * 100) / 100, Math.round(height * 100) / 100);
    });
  }

  private syncGeometryObserver(): void {
    if (!this.isConnected) return;
    const wrapper = this.wrapperEl;
    if (wrapper === this.observedWrapper) return;
    this.disconnectGeometryObserver();
    if (!wrapper) return;
    this.observedWrapper = wrapper;
    this.scheduleMediaLayoutSize(wrapper.offsetWidth, wrapper.offsetHeight);
    const owner = this.ownerDocument.defaultView;
    const ResizeObserverConstructor = owner?.ResizeObserver;
    if (!ResizeObserverConstructor) return;
    const observer = new ResizeObserverConstructor((entries) => {
      if (!this.isConnected || this.ownerDocument.defaultView !== owner || this.geometryObserver !== observer) return;
      const entry = entries.find((candidate) => candidate.target === this.observedWrapper);
      if (entry) this.scheduleMediaLayoutSize(entry.contentRect.width, entry.contentRect.height);
    });
    this.geometryObserver = observer;
    observer.observe(wrapper);
  }

  private announceLoadError(): void {
    this.announcements.announceAssertive(this.localize('imageViewerFailedToLoad'));
  }

  private onFrameZoomChange = (event: CustomEvent<{ zoom: number }>): void => {
    this.zoom = event.detail.zoom;
  };

  private onHighlightActivate(id: string): void {
    this.activeHighlightId = id;
    this.emit('lr-highlight-activate', { highlightId: id });
  }

  private toggleAnnotatable = (): void => {
    if (!this.hasOperableContent) return;
    this.annotatable = !this.annotatable;
    this.emit('lr-annotatable-change', { annotatable: this.annotatable });
  };

  private onFitChange = (event: Event): void => {
    this.fit = (event.target as HTMLSelectElement).value as LyraImageFit;
  };

  private announceDraftPosition(draft: AnnotationDraft): void {
    const formatter = getPlainNumberFormat(this.effectiveLocale, {
      maximumFractionDigits: 0,
      useGrouping: false,
    });
    this.politeAnnouncer.announce(
      this.localize('imageViewerAnnotationBoxPosition', undefined, {
        x: formatter.format(Math.round(draft.x)),
        y: formatter.format(Math.round(draft.y)),
        width: formatter.format(Math.round(draft.width)),
        height: formatter.format(Math.round(draft.height)),
      }),
    );
  }

  private onWrapperKeyDown = (event: KeyboardEvent): void => {
    if (event.target !== event.currentTarget || event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    if (!this.annotatable || !this.hasOperableContent || (event.key === 'Enter' && isRepeatedActivationKey(event))) return;
    if (this.pointerDraftId !== null) {
      // The pointer owns this box until it is released: only Escape reaches it.
      if (event.key !== 'Escape') return;
      event.preventDefault();
      this.cancelPointerDraft();
      this.politeAnnouncer.announce(this.localize('imageViewerAnnotationCancelled'), { force: true });
      return;
    }
    if (!this.draft) {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.draft = { x: 37.5, y: 37.5, width: 25, height: 25 };
        this.announceDraftPosition(this.draft);
      }
      return;
    }
    // Arrow movement here is deliberately physical (x/y), not reading-order: the annotation is a
    // 2-D spatial box over image content, and "left" always means toward smaller x regardless of
    // text direction.
    switch (event.key) {
      // policy-allow(rtl-arrow-keys): moves a 2-D spatial annotation box over image pixels; see above.
      case 'ArrowLeft':
        event.preventDefault();
        if (event.shiftKey) this.draft = { ...this.draft, width: clamp(this.draft.width - ARROW_STEP_PERCENT, MIN_REGION_PERCENT, 100 - this.draft.x) };
        else this.draft = { ...this.draft, x: clamp(this.draft.x - ARROW_STEP_PERCENT, 0, 100 - this.draft.width) };
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (event.shiftKey) this.draft = { ...this.draft, width: clamp(this.draft.width + ARROW_STEP_PERCENT, MIN_REGION_PERCENT, 100 - this.draft.x) };
        else this.draft = { ...this.draft, x: clamp(this.draft.x + ARROW_STEP_PERCENT, 0, 100 - this.draft.width) };
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (event.shiftKey) this.draft = { ...this.draft, height: clamp(this.draft.height - ARROW_STEP_PERCENT, MIN_REGION_PERCENT, 100 - this.draft.y) };
        else this.draft = { ...this.draft, y: clamp(this.draft.y - ARROW_STEP_PERCENT, 0, 100 - this.draft.height) };
        break;
      case 'ArrowDown':
        event.preventDefault();
        if (event.shiftKey) this.draft = { ...this.draft, height: clamp(this.draft.height + ARROW_STEP_PERCENT, MIN_REGION_PERCENT, 100 - this.draft.y) };
        else this.draft = { ...this.draft, y: clamp(this.draft.y + ARROW_STEP_PERCENT, 0, 100 - this.draft.height) };
        break;
      case 'Enter':
        event.preventDefault();
        this.commitDraft(this.draft);
        return;
      case 'Escape':
        event.preventDefault();
        this.draft = null;
        this.politeAnnouncer.announce(this.localize('imageViewerAnnotationCancelled'), { force: true });
        return;
      default:
        return;
    }
    this.announceDraftPosition(this.draft);
  };

  private commitDraft(draft: AnnotationDraft): void {
    const rect: LyraImageRegionRect = { x: draft.x, y: draft.y, width: draft.width, height: draft.height };
    this.draft = null;
    this.emit('lr-annotation-create', {
      anchor: { kind: 'region', rect, ...(this.tiffPageCount > 1 ? { page: this.tiffPageIndex + 1 } : {}) },
    });
    this.politeAnnouncer.announce(this.localize('imageViewerAnnotationAdded'), { force: true });
  }

  private pointerDraftId: number | null = null;
  private pointerOrigin: { x: number; y: number } | null = null;

  private cancelPointerDraft(pointerId = this.pointerDraftId, releaseCapture = true): void {
    // An explicit pointer event may only cancel its own active gesture. Lifecycle/property reset
    // calls use the default value; when no pointer is active they must still clear a
    // keyboard-created draft.
    if (pointerId != null && this.pointerDraftId !== pointerId) return;
    const wrapper = this.wrapperEl;
    const capturedPointerId = this.pointerDraftId;
    this.pointerDraftId = null;
    this.pointerOrigin = null;
    this.draft = null;
    if (releaseCapture && wrapper && capturedPointerId != null) releasePointer(wrapper, capturedPointerId);
  }

  private onWrapperPointerDown = (event: PointerEvent): void => {
    if (!this.annotatable || !this.hasOperableContent || !this.wrapperEl) return;
    // Only the primary button starts a drag. A secondary/middle press has to stay free for the
    // context menu and must not capture the pointer or leave a draft box behind, which it would
    // otherwise do with no matching pointerup path to clear it.
    if (!event.isPrimary || event.button !== 0 || this.pointerDraftId !== null) return;
    // A captured pointer sends its click to the wrapper, so a press on a highlight stays with it.
    if (event.target instanceof Element && event.target.closest('[part="highlight"]')) return;
    const rect = this.wrapperEl.getBoundingClientRect();
    // A collapsed wrapper has no image coordinate space to map the pointer into.
    if (!(rect.width > 0 && rect.height > 0)) return;
    const px = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
    const py = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);
    const origin = screenPercentToImagePercent(px, py, this.rotation);
    this.pointerOrigin = origin;
    this.pointerDraftId = event.pointerId;
    capturePointer(this.wrapperEl, event.pointerId);
    this.draft = { x: origin.x, y: origin.y, width: 0, height: 0 };
    event.preventDefault();
  };

  private onWrapperPointerMove = (event: PointerEvent): void => {
    if (this.pointerDraftId !== event.pointerId || !this.pointerOrigin || !this.wrapperEl) return;
    const rect = this.wrapperEl.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const px = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
    const py = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);
    const point = screenPercentToImagePercent(px, py, this.rotation);
    const x = Math.min(this.pointerOrigin.x, point.x);
    const y = Math.min(this.pointerOrigin.y, point.y);
    const width = Math.abs(point.x - this.pointerOrigin.x);
    const height = Math.abs(point.y - this.pointerOrigin.y);
    this.draft = { x, y, width, height };
  };

  private onWrapperPointerUp = (event: PointerEvent): void => {
    if (this.pointerDraftId !== event.pointerId) return;
    const draft = this.draft;
    this.cancelPointerDraft(event.pointerId);
    if (draft && draft.width >= MIN_REGION_PERCENT && draft.height >= MIN_REGION_PERCENT) this.commitDraft(draft);
  };

  private regionHighlights?: { source: readonly LyraHighlight[]; page: number; result: NormalizedRegionHighlight[] };

  private canonicalRegionHighlights(): NormalizedRegionHighlight[] {
    const source = this.highlights;
    const page = this.tiffPageCount > 1 ? this.tiffPageIndex : -1;
    if (this.regionHighlights?.source === source && this.regionHighlights.page === page) return this.regionHighlights.result;
    const ids = new Set<string>();
    const result: NormalizedRegionHighlight[] = [];
    for (const highlight of this.highlights) {
      // A record is caller data: a missing anchor or a throwing getter skips that record only.
      try {
        if (!highlight || typeof highlight.id !== 'string' || highlight.id.trim().length === 0 || ids.has(highlight.id)) continue;
        const anchor = highlight.anchor;
        if (!anchor || typeof anchor !== 'object' || anchor.kind !== 'region') continue;
        const rect = normalizeImageRegionRect(anchor.rect);
        if (!rect) continue;
        ids.add(highlight.id);
        if (!this.isShownPage(anchor.page)) continue;
        result.push({ highlight, rect });
      } catch { /* hostile record */ }
    }
    this.regionHighlights = { source, page, result };
    return result;
  }

  private boundedRegionHighlights(): {
    all: NormalizedRegionHighlight[];
    visible: NormalizedRegionHighlight[];
  } {
    const all = this.canonicalRegionHighlights();
    if (all.length <= IMAGE_VIEWER_HIGHLIGHT_LIMIT) return { all, visible: all };
    const visible = all.slice(0, IMAGE_VIEWER_HIGHLIGHT_LIMIT);
    const active = this.activeHighlightId
      ? all.find((entry) => entry.highlight.id === this.activeHighlightId)
      : undefined;
    if (active && !visible.includes(active)) visible[visible.length - 1] = active;
    return { all, visible };
  }

  private reportedHighlightTotal = 0;

  /** The number of highlights while only some of them are drawn, else 0. */
  private get limitedHighlightTotal(): number {
    // A ready panorama hides the flat highlights, so their limit is not news until they return.
    const count = this.hasOperableContent && !this.panorama.ready ? this.canonicalRegionHighlights().length : 0;
    return count > IMAGE_VIEWER_HIGHLIGHT_LIMIT ? count : 0;
  }

  private announceHighlightLimit(): void {
    const total = this.limitedHighlightTotal;
    if (total === this.reportedHighlightTotal) return;
    this.reportedHighlightTotal = total;
    if (!total) return;
    const formatter = getPlainNumberFormat(this.effectiveLocale);
    this.politeAnnouncer.announce(this.localize('imageViewerHighlightsLimited', undefined, {
      shown: formatter.format(IMAGE_VIEWER_HIGHLIGHT_LIMIT),
      total: formatter.format(total),
    }));
  }

  private onHighlightFocus(event: FocusEvent, id: string): void {
    if (this.highlightFocusId === id) return;
    this.highlightFocusId = id;
    if ((event.currentTarget as HTMLElement).tabIndex !== 0) this.requestUpdate();
  }

  private onHighlightKeyDown(event: KeyboardEvent, id: string): void {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const buttons = [...this.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight"]')];
    if (buttons.length < 2) return;
    const current = buttons.findIndex((button) => button.dataset['highlightId'] === id);
    if (current < 0) return;
    const rtl = this.effectiveDirection === 'rtl';
    let next = current;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else if (event.key === 'ArrowDown' || event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) {
      next = (current + 1) % buttons.length;
    } else if (event.key === 'ArrowUp' || event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      next = (current - 1 + buttons.length) % buttons.length;
    } else return;
    event.preventDefault();
    const target = buttons[next]!;
    this.highlightFocusId = target.dataset['highlightId']!; // every highlight button carries its id
    this.requestUpdate();
    target.focus();
  }

  private renderHighlights(): TemplateResult | typeof nothing {
    if (!this.hasOperableContent) return nothing;
    const { all: regionHighlights, visible } = this.boundedRegionHighlights();
    if (!regionHighlights.length) return nothing;
    const formatter = getPlainNumberFormat(this.effectiveLocale, {
      maximumFractionDigits: 0,
      useGrouping: false,
    });
    // Region rects are physical percent-of-image coordinates and the raster underneath never
    // mirrors, so position with physical left/top -- logical inset-inline-start would flip the
    // overlay under RTL while the image stays put. This also keeps the boxes consistent with the
    // pointer math (clientX - rect.left) and the physical-arrow keyboard model above.
    const preferredFocusId = visible.some(({ highlight }) => highlight.id === this.highlightFocusId)
      ? this.highlightFocusId
      : visible.some(({ highlight }) => highlight.id === this.activeHighlightId)
        ? this.activeHighlightId
        : visible[0]!.highlight.id; // a non-empty list always shows its first entries
    const zoom = normalizeImageZoom(this.zoom, this.minZoom, this.maxZoom);
    const layout = this.mediaLayoutSize;
    return html`<div
      part="highlight-layer"
      role="group"
      aria-label=${this.localize('imageViewerHighlightsLabel')}
      ?data-truncated=${regionHighlights.length > visible.length}
      data-total=${String(regionHighlights.length)}
    >${visible.map(
        // hit-area-exempt: the box is the data-driven percentage rectangle and must paint exactly;
        // the shared target floor is a transparent centred ::after (see styles).
        ({ highlight: h, rect }, index) => html`<button
          part="highlight"
          type="button"
          data-highlight-id=${h.id}
          data-tone=${normalizeHighlightTone(h.tone)}
          ?data-active=${this.activeHighlightId === h.id}
          tabindex=${preferredFocusId === h.id ? '0' : '-1'}
          style=${styleMap({
            left: `${rect.x}%`,
            top: `${rect.y}%`,
            width: `${rect.width}%`,
            height: `${rect.height}%`,
            '--_lr-image-viewer-label-min-inset': `${layout ? -rect.y * layout.height / 100 : 0}px`,
            '--_lr-image-viewer-highlight-w': String(rect.width),
            '--_lr-image-viewer-highlight-h': String(rect.height),
            // Floor the visible half-region to keep browser border snapping inside the rectangle.
            '--_lr-image-viewer-highlight-max-bw': layout
              ? `${Math.floor(layout.width * (rect.width / 200) * zoom) / zoom}px` : undefined,
            '--_lr-image-viewer-highlight-max-bh': layout
              ? `${Math.floor(layout.height * (rect.height / 200) * zoom) / zoom}px` : undefined,
          })}
          aria-label=${h.label?.trim() ? h.label : this.localize('imageViewerUnlabeledHighlight', undefined, {
            index: formatter.format(index + 1),
          })}
          @click=${() => this.onHighlightActivate(h.id)}
          @focus=${(event: FocusEvent) => this.onHighlightFocus(event, h.id)}
          @keydown=${(event: KeyboardEvent) => this.onHighlightKeyDown(event, h.id)}
        >${h.label?.trim() ? html`<span part="highlight-label">${h.label}</span>` : nothing}</button>`,
      )}</div>`;
  }

  private renderDraft(): TemplateResult | typeof nothing {
    if (!this.draft) return nothing;
    // Physical left/top for the same reason as renderHighlights(): the draft's x/y come from
    // physical pointer/arrow-key math over a non-mirroring raster.
    return html`<div part="annotation-box" style=${styleMap({ left: `${this.draft.x}%`, top: `${this.draft.y}%`, width: `${this.draft.width}%`, height: `${this.draft.height}%` })}></div>`;
  }

  private renderRevealTarget(): TemplateResult | typeof nothing {
    const rect = this.revealTarget;
    if (!rect) return nothing;
    return html`<span
      class="reveal-target"
      data-reveal-target
      aria-hidden="true"
      style=${styleMap({
        left: `${rect.x}%`,
        top: `${rect.y}%`,
        width: `${rect.width}%`,
        height: `${rect.height}%`,
      })}
    ></span>`;
  }

  private renderBody(): TemplateResult {
    if (this.loadState.kind === 'error') {
      return html`<div part="error">${this.localize('imageViewerFailedToLoad')}</div>`;
    }
    if (this.loadState.kind === 'idle') {
      return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeImage') })}</p>`;
    }
    const safeSrc = safeMediaSrcFor(this, this.src);
    const displaySrc = this.tiffActive ? this.tiffPageUrl : safeSrc;
    const swapped = this.rotation === 90 || this.rotation === 270;
    const layout = this.mediaLayoutSize;
    const rotationFrameStyle: StyleInfo | null = layout
      ? {
        width: `${swapped ? layout.height : layout.width}px`,
        height: `${swapped ? layout.width : layout.height}px`,
      }
      : null;
    const effectiveAnnotatable = this.annotatable && this.hasOperableContent && !this.panorama.ready;
    return html`<lr-pan-zoom
      part="frame"
      ?hidden=${this.panorama.ready}
      exportparts="viewport:frame-viewport,content:frame-content,controls:frame-controls"
      .zoom=${this.zoom}
      .minZoom=${this.minZoom}
      .maxZoom=${this.maxZoom}
      .zoomStep=${this.zoomStep}
      .strings=${this.strings}
      @lr-zoom-change=${this.onFrameZoomChange}
      @focus=${(event: Event) => event.stopPropagation()}
      @blur=${(event: Event) => event.stopPropagation()}
    ><div
        part="rotation-frame"
        data-rotation=${String(this.rotation)}
        ?data-measured=${layout !== null}
        style=${styleMap(rotationFrameStyle ? rotationFrameStyle : {})}
      ><div
          part="image-wrapper"
          tabindex=${effectiveAnnotatable ? '0' : '-1'}
          role=${effectiveAnnotatable ? 'group' : nothing}
          aria-label=${effectiveAnnotatable ? this.localize('imageViewerAnnotate') : nothing}
          aria-description=${effectiveAnnotatable ? this.localize('imageViewerAnnotationHint') : nothing}
          style=${styleMap({
            transform: layout
              ? `translate(-50%, -50%) rotate(${this.rotation}deg)`
              : `rotate(${this.rotation}deg)`,
          })}
          @keydown=${this.onWrapperKeyDown}
          @pointerdown=${this.onWrapperPointerDown}
          @pointermove=${this.onWrapperPointerMove}
          @pointerup=${this.onWrapperPointerUp}
          @pointercancel=${(event: PointerEvent) => this.cancelPointerDraft(event.pointerId)}
          @lostpointercapture=${(event: PointerEvent) => this.cancelPointerDraft(event.pointerId, false)}
        >${displaySrc
            ? keyed(displaySrc, html`<img part="image" data-fit=${this.fit} src=${displaySrc} alt=${this.alt ?? this.name} @load=${this.onImgLoad} @error=${this.onImgError} />`)
            : nothing}${this.renderHighlights()}${this.renderDraft()}${this.renderRevealTarget()}</div></div></lr-pan-zoom>`;
  }

  constructor() {
    super();
    // A panorama page button disables itself on the first or last page; focus moves to the other, then the current hotspot.
    // A removed highlight hands focus to the highlight that now owns the roving tab stop.
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[part="panorama-hotspot"][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="highlight"][tabindex="0"]'),
    ]);
  }

  override render(): TemplateResult {
    const label = hostAriaLabel(this) ?? (this.name?.trim() ? this.name : this.localize('imageViewerLabel'));
    const operable = this.hasOperableContent;
    return html`<div part="base" role="region" aria-label=${label}>
      ${this.panorama.renderNotice()}
      <div part="toolbar" ?hidden=${this.panorama.ready}>
        <span class="fit-control-wrapper">
          <select part="fit-control" aria-label=${this.localize('imageViewerFitLabel')} ?disabled=${!operable} .value=${live(this.fit)} @change=${this.onFitChange}>
            <option value="contain" ?selected=${this.fit === 'contain'}>${this.localize('imageViewerFitContain')}</option>
            <option value="width" ?selected=${this.fit === 'width'}>${this.localize('imageViewerFitWidth')}</option>
            <option value="actual" ?selected=${this.fit === 'actual'}>${this.localize('imageViewerFitActual')}</option>
          </select>
          <span class="fit-control-chevron" aria-hidden="true">${chevronIcon()}</span>
        </span>
        <button part="rotate-button" type="button" ?disabled=${!operable} aria-label=${this.localize('imageViewerRotate')} @click=${() => this.rotate()}>${rotateIcon()}</button>
        <button part="annotate-toggle" type="button" ?disabled=${!operable} aria-pressed=${this.annotatable && operable ? 'true' : 'false'} aria-label=${this.localize('imageViewerAnnotate')} @click=${this.toggleAnnotatable}>${pencilIcon()}</button>
        ${this.tiffPageCount > 1 ? html`
          <button part="previous-page" type="button" ?disabled=${!operable || this.tiffPageIndex <= 0} aria-label=${this.localize('previous')} @click=${this.previousTiffPage}><span class="page-chevron page-chevron-previous" aria-hidden="true">${chevronIcon()}</span></button>
          <span part="page-count">${this.localize('paginationApplied', undefined, {
            page: getPlainNumberFormat(this.effectiveLocale).format(this.tiffPageIndex + 1),
            totalPages: getPlainNumberFormat(this.effectiveLocale).format(this.tiffPageCount),
          })}</span>
          <button part="next-page" type="button" ?disabled=${!operable || this.tiffPageIndex >= this.tiffPageCount - 1} aria-label=${this.localize('next')} @click=${this.nextTiffPage}><span class="page-chevron page-chevron-next" aria-hidden="true">${chevronIcon()}</span></button>
        ` : nothing}
      </div>
      <div class="panorama-stack" ?data-panorama=${this.panoramaEnabled}>${this.panorama.renderViewport(label, this.panoramaEnabled)}${this.renderBody()}</div>
      ${renderHighlightLimit(this, IMAGE_VIEWER_HIGHLIGHT_LIMIT, this.limitedHighlightTotal)}
      ${this.panorama.renderHotspots(this.projection === 'equirectangular')}
      ${this.renderAnchorLiveRegion()}
    </div>`;
  }

  override disconnectedCallback(): void {
    this.connectionEventBaselinePending = true;
    this.resetTiffState();
    this.panorama.disconnect();
    this.politeAnnouncer.cancel();
    this.cancelPointerDraft();
    this.disconnectGeometryObserver();
    this.reportedHighlightTotal = 0;
    super.disconnectedCallback();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-image-viewer': LyraImageViewer;
  }
}
