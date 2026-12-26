import { installServerControlSupport } from '../../../internal/server-control-edits.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { OwnedIntersectionObserver, OwnedResizeObserver, readIntersecting } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { PanoramaPropertyState } from '../../../internal/media-panorama-host.js';
import { panoramaStyles } from '../../../internal/media-panorama.styles.js';
import { ENGINE_3D_PREFERENCE, type Engine3dPreference, type Engine3dFallbackDetail } from '../../../internal/engine-3d.js';
import { PanoramaController, PANORAMA_PROJECTION, type LyraMediaProjection, type LyraPanoramaCamera, type LyraPanoramaHotspot, type LyraPanoramaHotspotSelectDetail } from '../../../internal/media-panorama.js';
export type { LyraMediaProjection, LyraPanoramaCamera, LyraPanoramaHotspot, LyraPanoramaHotspotSelectDetail } from '../../../internal/media-panorama.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { getDisplayNames } from '../../../internal/intl-cache.js';
import { resolveLocalizedSlots } from '../../../internal/localization-runtime-parts.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { formatProgressPercent } from '../../../internal/progress-value.js';
import {
  MAX_NATIVE_PLAYBACK_RATE,
  MIN_NATIVE_PLAYBACK_RATE,
  NATIVE_MEDIA_RELAY_EVENTS,
  type NativeMediaPreferences,
  NativeMediaController,
  canExitFullscreen,
  canFullscreenInRealm,
  canRequestFullscreen,
  rejectNotSupported,
  canRequestPictureInPicture,
} from '../../../internal/media-controller.js';
import {
  MediaSessionController,
  type LyraMediaSessionInput,
  type MediaSessionNotifyKind,
} from '../../../internal/media-session.js';
export type {
  LyraMediaSessionArtwork,
  LyraMediaSessionConfig,
  LyraMediaSessionInput,
} from '../../../internal/media-session.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { discardBody } from '../../../internal/viewer-source-controller.js';
import { readResponseText, resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
import type { ThumbnailCue } from './video-thumbnails.js';
import { styles } from './video.styles.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerFailedToLoad, LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_panoramaHotspotsLabel, LYRA_DEFAULT_panoramaInstructions, LYRA_DEFAULT_play, LYRA_DEFAULT_playbackPosition, LYRA_DEFAULT_videoCaptions, LYRA_DEFAULT_videoCaptionsOff, LYRA_DEFAULT_videoEnterFullscreen, LYRA_DEFAULT_videoExitFullscreen, LYRA_DEFAULT_videoExitPictureInPicture, LYRA_DEFAULT_videoMute, LYRA_DEFAULT_videoPictureInPicture, LYRA_DEFAULT_videoPlayerLabel, LYRA_DEFAULT_videoTimeReadout, LYRA_DEFAULT_videoUnmute, LYRA_DEFAULT_videoVolume } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dError, LYRA_DEFAULT_engine3dLoading, LYRA_DEFAULT_engine3dShowingBuiltin, LYRA_DEFAULT_engine3dShowingList, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_next, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_pause, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraVideoControls = 'none' | 'standard' | 'full';
export type LyraVideoAspectRatio = 'fixed' | 'auto';
export type LyraVideoFit = 'default' | 'contain';
export type LyraVideoPreload = 'auto' | 'metadata' | 'none';

export interface LyraVideoState {
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
}

/** @deprecated Use {@link LyraVideoState}. */
export type VideoState = LyraVideoState;

export interface LyraVideoEventMap {
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
  'lr-panorama-camera-change': CustomEvent<{ camera: LyraPanoramaCamera }>;
  'lr-panorama-hotspot-select': CustomEvent<LyraPanoramaHotspotSelectDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  ended: Event;
  error: Event;
  loadedmetadata: Event;
  pause: Event;
  play: Event;
  timeupdate: Event;
  volumechange: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}

interface CaptionTrack {
  track: TextTrack;
  /** The track's own nonblank label; the localized fallback is derived at render time. */
  label: string | undefined;
  language: string;
}

const MAX_THUMBNAIL_BYTES = 256 * 1024;

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const VIDEO_CONTROLS = literalSetConverter<LyraVideoControls>(['none', 'standard', 'full'], 'standard');
const VIDEO_ASPECT_RATIO = literalSetConverter<LyraVideoAspectRatio>(['fixed', 'auto'], 'fixed');
const VIDEO_FIT = literalSetConverter<LyraVideoFit>(['default', 'contain'], 'default');
const VIDEO_PRELOAD = literalSetConverter<LyraVideoPreload>(['auto', 'metadata', 'none'], 'metadata');

/**
 * `<lr-video>` — a native, inline video player with three custom-control presets, selectable
 * captions, fullscreen and picture-in-picture capability gates, and bounded WebVTT thumbnail
 * previews. Its elapsed-time timeline stays on a physical left-to-right axis in either text
 * direction, so native ArrowRight advances and ArrowLeft rewinds. Mirrors the public `<wa-video>`
 * surface under the `lr-` prefix.
 * While a poster is visible, its poster-play button is the only exposed play action; the ordinary
 * control-bar play toggle stays hidden until playback begins. Decorative icon-slot subtrees remain
 * projected through inert, accessibility-hidden siblings rather than entering their native
 * buttons. A declarative host name stays on the host while the native video uses a purpose label;
 * an explicitly empty host name is preserved exactly on the native semantic owner.
 *
 * Panorama rendering is opt-in through projection="equirectangular" and engine="webgl".
 * The optional companion reuses the existing native media; loading or renderer failure retains
 * the flat view. Hotspots use unique IDs and yaw/pitch radians, with 200-item text pages.
 * @event lr-engine-fallback - Renderer fallback detail contains from, to and reason.
 * @event lr-panorama-camera-change - A gesture or keyboard action changed the panorama camera; detail contains camera.
 * @event lr-panorama-hotspot-select - A hotspot was activated; detail contains hotspot, id and index.
 * @csspart panorama - Keyboard-operable spherical viewport.
 * @csspart panorama-engine - The optional renderer container.
 * @csspart panorama-notice - Localized renderer loading or fallback feedback.
 * @csspart panorama-hotspots - The paginated hotspot alternative.
 * @csspart panorama-hotspot - One hotspot activation button.
 * @csspart panorama-page - A hotspot page action.
 * @customElement lr-video
 * @slot - Native `<source>` and `<track>` children. Consumer nodes remain in light DOM; safe
 *   allowlisted clones are inserted into the private native video.
 * @slot controls-after-play - Content immediately after the play/pause control.
 * @slot controls-start - Content at the start of the control bar.
 * @slot exit-fullscreen-icon - Decorative fullscreen-exit glyph override. Assigned content is
 *   rendered inert and accessibility-hidden beside, never inside, the named native button.
 * @slot fullscreen-icon - Decorative fullscreen-enter glyph override; rendered through the same
 *   inert sibling layer.
 * @slot mute-icon - Decorative muted-state glyph override; rendered through the same inert sibling layer.
 * @slot pause-icon - Decorative pause glyph override; rendered through the same inert sibling layer.
 * @slot play-icon - Decorative play glyph override; rendered through the same inert sibling layer.
 * @slot poster-icon - Decorative poster-play glyph override; rendered through the same inert sibling layer.
 * @slot volume-icon - Decorative audible-state glyph override; rendered through the same inert sibling layer.
 * @event {Event} ended - Relayed native video event; non-bubbling, non-composed, and non-cancelable.
 * @event {Event} error - Relayed native video event, also fired when a non-empty `src` or `<source>` set has
 *   no allowlisted URL and so never reaches the native element; non-bubbling, non-composed, and non-cancelable.
 * @event {Event} loadedmetadata - Relayed native video event; non-bubbling, non-composed, and non-cancelable.
 * @event {Event} pause - Relayed native video event; non-bubbling, non-composed, and non-cancelable.
 * @event {Event} play - Relayed native video event; non-bubbling, non-composed, and non-cancelable.
 * @event {Event} timeupdate - Relayed native video event; non-bubbling, non-composed, and
 *   non-cancelable. Scrubbing the custom timeline, or calling `seek()`, also dispatches this
 *   event immediately and exactly once -- the corresponding native follow-up event is not
 *   separately relayed.
 * @event {Event} volumechange - Relayed native video event; non-bubbling, non-composed, and
 *   non-cancelable.
 * @event lr-render-error - An internal play control's (play/pause button, poster play,
 *   `togglePlay()`) playback request was rejected. `detail: { error }` carries the native rejection;
 *   an interrupted request (`AbortError`) is not reported, and visibility-driven resumes stay silent
 *   under the autoplay policy.
 * @event {FocusEvent} focus - Relayed once from the internal play/pause control as a bubbling,
 *   composed native event.
 * @event {FocusEvent} blur - Relayed once from the internal play/pause control as a bubbling,
 *   composed native event.
 * @csspart base - Alias on the same root node as `video-wrapper`.
 * @csspart player - Alias on the same root node as `base`: the whole player surface.
 * @csspart body - Alias on the same node as `video`: the media body.
 * @csspart caption - Active native caption text.
 * @csspart caption-overlay - Caption positioning layer.
 * @csspart controls - Custom control bar.
 * @csspart controls-overlay - Bottom controls positioning layer.
 * @csspart error - Localized notice shown when the source failed to load, no source was allowlisted, or an
 *   internal play control's request was rejected.
 * @csspart poster-overlay - Poster positioning layer.
 * @csspart poster-play-button - Poster play action.
 * @csspart progress - Native range input used to scrub. When disabled, its timeline track retains resting paint.
 * @csspart thumbnail - Active WebVTT thumbnail preview.
 * @csspart timeline - Timeline wrapper.
 * @csspart timeline-indicator - Played portion of the timeline.
 * @csspart timeline-thumb - Current-time marker.
 * @csspart timeline-track - Timeline rail.
 * @csspart video - Native `<video>` element.
 * @csspart video-title-overlay - Title positioning layer.
 * @csspart video-wrapper - Alias on the same root node as `base`.
 * @cssprop [--lr-video-aspect-ratio=16 / 9] - Aspect ratio of the player surface (the media area
 *   when the toolbar is placed below it). In auto mode it supplies the fallback until native
 *   dimensions are available. Wins over legacy `--aspect-ratio`.
 * @cssprop [--aspect-ratio=16 / 9] - Compatibility alias of `--lr-video-aspect-ratio`.
 * @cssprop [--lr-video-radius=var(--lr-radius)] - Corner radius of `[part~='video-wrapper']`.
 * @cssprop [--lr-video-shadow=none] - Box shadow of `[part~='video-wrapper']`.
 * @cssprop [--lr-video-controls-bg=var(--lr-color-overlay-strong)] - Controls, captions, and title
 *   overlay background. Wins over legacy `--controls-background`.
 * @cssprop [--controls-background=var(--lr-color-overlay-strong)] - Compatibility alias of
 *   `--lr-video-controls-bg`.
 * @cssprop [--lr-video-controls-color=var(--lr-color-on-strong-overlay)] - Custom-control foreground
 *   color. The poster play action defaults to `var(--lr-color-text)` against its surface background.
 *   Wins over legacy `--controls-color`.
 * @cssprop [--controls-color=var(--lr-color-on-strong-overlay)] - Compatibility alias of
 *   `--lr-video-controls-color`.
 * @cssprop [--lr-video-poster-play-button-bg=var(--lr-color-surface-overlay)] - Poster play-button
 *   background. Wins over legacy `--poster-play-button-background`.
 * @cssprop [--poster-play-button-background=var(--lr-color-surface-overlay)] - Compatibility alias
 *   of `--lr-video-poster-play-button-bg`.
 * @cssprop [--lr-video-poster-play-button-hover-bg=color-mix(...)] - Poster play-button hover
 *   background.
 * @cssprop [--lr-video-poster-play-button-hover-border-color=var(--lr-color-brand)] - Poster
 *   play-button hover border color.
 * @cssprop --lr-video-poster-play-button-active-bg - Poster play-button pressed background.
 *   Defaults to the hover background mixed by the press step.
 * @cssprop --lr-video-controls-hover-bg - Hover background of the control-bar buttons, selects and
 *   volume. Defaults to `--lr-video-controls-bg` mixed by the hover step.
 * @cssprop [--lr-video-controls-hover-border-color=var(--lr-color-border-strong)] - Hover border
 *   color of the same controls.
 * @cssprop --lr-video-controls-active-bg - Pressed background of the same controls. Defaults to the
 *   hover background mixed by the press step.
 * @status experimental
 * @since 8.0.0
 */
export class LyraVideo extends LyraElement<LyraVideoEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    avPlayerFailedToLoad: LYRA_DEFAULT_avPlayerFailedToLoad,
    avPlayerPlaybackRate: LYRA_DEFAULT_avPlayerPlaybackRate,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerRateOption: LYRA_DEFAULT_avPlayerRateOption,
    engine3dContextLost: LYRA_DEFAULT_engine3dContextLost,
    engine3dError: LYRA_DEFAULT_engine3dError,
    engine3dLoading: LYRA_DEFAULT_engine3dLoading,
    engine3dShowingBuiltin: LYRA_DEFAULT_engine3dShowingBuiltin,
    engine3dShowingList: LYRA_DEFAULT_engine3dShowingList,
    engine3dSoftwareRendering: LYRA_DEFAULT_engine3dSoftwareRendering,
    engine3dUnavailable: LYRA_DEFAULT_engine3dUnavailable,
    engine3dUnsupported: LYRA_DEFAULT_engine3dUnsupported,
    next: LYRA_DEFAULT_next,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    panoramaHotspotsLabel: LYRA_DEFAULT_panoramaHotspotsLabel,
    panoramaInstructions: LYRA_DEFAULT_panoramaInstructions,
    pause: LYRA_DEFAULT_pause,
    play: LYRA_DEFAULT_play,
    playbackPosition: LYRA_DEFAULT_playbackPosition,
    previous: LYRA_DEFAULT_previous,
    videoCaptions: LYRA_DEFAULT_videoCaptions,
    videoCaptionsOff: LYRA_DEFAULT_videoCaptionsOff,
    videoEnterFullscreen: LYRA_DEFAULT_videoEnterFullscreen,
    videoExitFullscreen: LYRA_DEFAULT_videoExitFullscreen,
    videoExitPictureInPicture: LYRA_DEFAULT_videoExitPictureInPicture,
    videoMute: LYRA_DEFAULT_videoMute,
    videoPictureInPicture: LYRA_DEFAULT_videoPictureInPicture,
    videoPlayerLabel: LYRA_DEFAULT_videoPlayerLabel,
    videoTimeReadout: LYRA_DEFAULT_videoTimeReadout,
    videoUnmute: LYRA_DEFAULT_videoUnmute,
    videoVolume: LYRA_DEFAULT_videoVolume,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  static override styles = [LyraElement.styles, panoramaStyles, styles];

  /** `playing` is reflected output, not input. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['playing'];

  static override get observedAttributes(): string[] {
    // The pinned public manifest spells this attribute `currentTime`. HTML normalizes authored
    // attribute names to lowercase, while Lyra's earlier kebab-case spelling remains supported as
    // a compatibility alias. Lit still owns every other observed attribute normally.
    return [...new Set([...super.observedAttributes, 'currenttime', 'current-time'])];
  }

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

  private synchronizingCurrentTime = false;
  private currentTimeFromMedia = false;

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    // Lit calls requestUpdate even for same-value assignments: an author can override a
    // pending native snapshot with that exact value and still request a seek.
    if (name === 'currentTime') this.currentTimeFromMedia = this.synchronizingCurrentTime;
    if (name === 'src' && this.panorama && !Object.is(this.src, oldValue)) { this.panoramaVideoReady = false; this.panoramaRevision++; this.panorama.invalidate(); }
    super.requestUpdate(name, oldValue, options);
  }

  /** Choose the CSS aspect ratio or use the video's native display dimensions once available. */
  @property({ attribute: 'aspect-ratio', reflect: true, useDefault: true, converter: VIDEO_ASPECT_RATIO })
  aspectRatio: LyraVideoAspectRatio = 'fixed';
  /** Center the player inside the available inline and block space when set to contain. */
  @property({ reflect: true, useDefault: true, converter: VIDEO_FIT })
  fit: LyraVideoFit = 'default';
  @state() private intrinsicRatio?: number;

  private readVideoRatio = (): void => {
    const video = this.videoEl;
    const ratio = video && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 0;
    this.intrinsicRatio = this.aspectRatio === 'auto' && Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
  };

  /** Starts playback as soon as the browser's autoplay policy allows. */
  @property({ type: Boolean }) autoplay = false;
  /** Starts muted autoplay without changing the authored `muted` property. */
  @property({ type: Boolean, attribute: 'autoplay-muted' }) autoplayMuted = false;
  /** Pauses playing video outside the viewport and resumes only playback this behavior paused. */
  @property({ type: Boolean, attribute: 'autoplay-on-visible' }) autoplayOnVisible = false;
  /** Custom controls: none, standard, or standard plus rate and picture-in-picture. */
  @property({ reflect: true, converter: VIDEO_CONTROLS })
  controls: LyraVideoControls = 'standard';
  /** Current playback position in seconds. Assignments are finite and clamped to duration. */
  @property({ converter: blankNumberConverter(0), attribute: 'currentTime' }) currentTime = 0;
  /** Current finite media duration. Read-only in normal use. */
  @property({ converter: blankNumberConverter(0) }) duration = 0;
  /** Icon library handed to every control fallback `<lr-icon>`. */
  @property({ attribute: 'icon-library' }) iconLibrary = 'system';
  /** Restarts playback when the video reaches its end. */
  @property({ type: Boolean }) loop = false;
  /** Current authored mute state; reflected for state styling. */
  @property({ type: Boolean, reflect: true }) muted = false;
  private readonly semanticInternals = attachInternalsSafely(this);
  @state() private isPlaying = false;
  /** Whether the media is playing. Read-only state, reflected as the `playing` attribute; use `play()` and `pause()`. */
  get playing(): boolean {
    return this.isPlaying;
  }
  /** Poster URL. Executable schemes fail closed. */
  @property() poster = '';
  private _preload: LyraVideoPreload = 'metadata';
  /** Native preload policy. */
  @property({ converter: VIDEO_PRELOAD })
  get preload(): LyraVideoPreload { return this._preload; }
  set preload(value: LyraVideoPreload) {
    const old = this._preload;
    this._preload = VIDEO_PRELOAD.normalize(value);
    this.requestUpdate('preload', old);
  }
  /** Direct video URL. Executable schemes fail closed. */
  @property({ useDefault: true }) src = '';
  /** URL of a WebVTT thumbnail file. Reads are byte- and cue-capped. */
  @property() thumbnails = '';
  /** Video title and accessible-name context. */
  @property() override title = '';
  /** Audio volume from zero to one. */
  @property({ converter: blankNumberConverter(1) }) volume = 1;
  /** Playback-rate multiplier for the native video, clamped to the native range; removing the
   *  attribute restores `1`. Native `ratechange` and `setPlaybackRate()` update it. */
  @property({ converter: blankNumberConverter(1), attribute: 'playback-rate' }) playbackRate = 1;
  /** Opt-in Media Session API integration; `false` or `null` disables all `navigator.mediaSession` writes. */
  @property({ attribute: false }) mediaSession: LyraMediaSessionInput = null;

  @state() private posterVisible = true;
  /** The current source failed: rejected before load (unsafe or no allowlisted source), a native
   *  error, or an internal play control's rejected request. */
  @state() private sourceFailed = false;
  /** The media itself failed (a rejected source or a native error), as opposed to a refused play
   *  request. The poster then stops covering the notice, since its play action cannot recover. */
  @state() private loadFailed = false;
  private failedGeneration?: number;
  private readonly failureAnnouncements = new AnnouncementSinkController(this);
  @state() private captionText = '';
  @state() private captionTracks: CaptionTrack[] = [];
  @state() private fullscreen = false;
  @state() private pictureInPicture = false;
  @state() private thumbnailCues: ThumbnailCue[] = [];
  @state() private activeThumbnail?: ThumbnailCue;
  /** Latest scrub offset as a percentage of the timeline track; updated imperatively without
   *  re-rendering the host while the pointer stays within the same thumbnail cue. */
  private thumbnailPosition = 50;
  private pendingThumbnailClientX?: number;
  private lastThumbnailAvailable?: number;
  private thumbnailGeometry?: {
    readonly trackLeft: number;
    readonly trackWidth: number;
    readonly boundsLeft: number;
    readonly boundsRight: number;
    readonly scale: number;
    readonly half: number;
  };
  private readonly thumbnailMoveFrame = new OwnedFrame(this);
  private readonly thumbnailResizeFrame = new OwnedFrame(this);
  private posterHadFocus = false;

  @query('[part~="video-wrapper"]') private wrapperEl?: HTMLElement;

  private panoramaVideoReady = false;
  /** A flat video draws nothing from the panorama state; turning the projection on renders by itself. */
  private readonly renderPanoramaMedia = (): void => {
    if (!this.panoramaEnabled) return;
    this.scheduleAfterUpdate(() => super.requestUpdate('panoramaMedia', undefined, { hasChanged: () => true }), 'panorama-media');
  };
  private onPanoramaMediaReady = (): void => { this.panoramaVideoReady = true; this.renderPanoramaMedia(); };
  private onPanoramaMediaReset = (): void => { this.intrinsicRatio = undefined; this.panoramaVideoReady = false; this.panoramaRevision++; this.panorama.invalidate(); this.renderPanoramaMedia(); };

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const video = this.videoEl;
    this.panorama.update(this.panoramaEnabled, this.panoramaVideoReady && video && (video.readyState >= 2 || this.panorama.ready || this.panorama.notice?.reason === 'context-lost') ? video : null,
      this.panoramaRevision, this.hotspots, this.panoramaCamera, this.renderRoot.querySelector<HTMLElement>('[part="panorama-engine"]'));
    if ((changed.has('posterVisible') || changed.has('loadFailed')) && !this.posterShown && this.posterHadFocus) {
      this.posterHadFocus = false;
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[data-control="play"]'));
    }
    this.syncSelectValues();
    if (this.activeThumbnail || changed.has('activeThumbnail') || this.thumbnailResize.active) {
      this.positionThumbnail();
    }
    if (changed.has('playbackRate')) this.mediaSessionController.syncPositionState();
    if (changed.has('mediaSession')) this.mediaSessionController.syncConfig();
    else if (changed.has('title') || changed.has('poster')) this.mediaSessionController.syncMetadata();
  }

  /** Whether the poster overlay, and with it the poster play action, is rendered. */
  private get posterShown(): boolean {
    return Boolean(this.posterVisible && !this.loadFailed && safeMediaSrcFor(this, this.poster));
  }

  /** A user-chosen option is dirty, so later `selected` attribute changes no longer move the native
   *  selection; write each select's value directly once its options have rendered. */
  private syncSelectValues(): void {
    const rate = this.renderRoot.querySelector<HTMLSelectElement>('[data-control="rate"]');
    const rateValue = String(this.playbackRate);
    if (rate && rate.value !== rateValue) rate.value = rateValue;
    const captions = this.renderRoot.querySelector<HTMLSelectElement>('[data-control="captions"]');
    const captionValue = String(this.captionTracks.findIndex(({ track }) => track.mode !== 'disabled'));
    if (captions && captions.value !== captionValue) captions.value = captionValue;
  }

  /** Keeps the scrub preview inside the player: the timeline sits inset from the player edge,
   *  and the wrapper clips anything that overhangs it. Coalesced per frame so resize bursts do not
   *  thrash layout. */
  private readonly thumbnailResize = new OwnedResizeObserver(this, () => {
    this.thumbnailGeometry = undefined;
    if (!this.thumbnailResizeFrame.pending) {
      this.thumbnailResizeFrame.schedule(() => this.positionThumbnail());
    }
  });

  private onThumbnailImageLoad = (): void => {
    this.thumbnailGeometry = undefined;
    this.positionThumbnail();
  };

  private writeThumbnailOffset(
    thumbnail: HTMLElement,
    geometry: NonNullable<LyraVideo['thumbnailGeometry']>,
  ): void {
    const { trackLeft, trackWidth, boundsLeft, boundsRight, scale, half } = geometry;
    const centre = trackLeft + (this.thumbnailPosition / 100) * trackWidth;
    const clamped = Math.min(Math.max(centre, boundsLeft + half), Math.max(boundsLeft + half, boundsRight - half));
    thumbnail.style.setProperty('inset-inline-start', `${(clamped - trackLeft) / scale}px`);
  }

  private positionThumbnail = (): void => {
    const thumbnail = this.renderRoot.querySelector<HTMLElement>('[part="thumbnail"]');
    const timeline = this.renderRoot.querySelector<HTMLElement>('[part="timeline"]');
    const wrapper = this.wrapperEl;
    if (!thumbnail || !timeline || !wrapper) {
      this.thumbnailResize.clear();
      this.thumbnailGeometry = undefined;
      this.lastThumbnailAvailable = undefined;
      return;
    }
    // Phase 1 (read-only): gather all box, style, and transform measurements before any style
    // mutation so positioning never triggers intermediate forced style/layout flushes.
    const view = this.ownerDocument?.defaultView;
    if (!view) return;
    const available = wrapper.clientWidth;
    if (available <= 0) return;
    if (!this.thumbnailResize.active) this.thumbnailResize.observe(wrapper);
    const cueWidth = this.activeThumbnail?.width;
    const style = view.getComputedStyle(thumbnail);
    const parsedMax = parseFloat(style.maxInlineSize);
    let cap = parsedMax;
    if (
      this.lastThumbnailAvailable !== undefined &&
      available > this.lastThumbnailAvailable &&
      Number.isFinite(parsedMax) &&
      parsedMax <= this.lastThumbnailAvailable + 0.5
    ) {
      const tokenCap = resolveCssTokenLength(style.getPropertyValue('--lr-size-16rem').trim(), {
        host: thumbnail,
      });
      if (tokenCap !== undefined) cap = tokenCap;
    }
    const maximum = Math.min(available, finiteNumber(cap, available));
    const border =
      finiteNumber(parseFloat(style.borderInlineStartWidth), 0) +
      finiteNumber(parseFloat(style.borderInlineEndWidth), 0);
    const thumbnailScale =
      cueWidth !== undefined
        ? Math.min(1, Math.max(0, maximum - border) / cueWidth)
        : undefined;
    const width =
      thumbnailScale !== undefined && cueWidth !== undefined
        ? cueWidth * thumbnailScale + border
        : Math.min(thumbnail.offsetWidth, maximum);
    const track = timeline.getBoundingClientRect();
    const bounds = wrapper.getBoundingClientRect();
    const scale = layoutScale(timeline).x;

    // Phase 2 (write-only): apply computed custom properties and clamped inline offset together.
    const availableCss = `${available}px`;
    if (this.lastThumbnailAvailable !== available) {
      thumbnail.style.setProperty('--_lr-video-thumbnail-available-inline-size', availableCss);
      this.lastThumbnailAvailable = available;
    }
    if (thumbnailScale !== undefined) {
      const scaleCss = String(thumbnailScale);
      if (thumbnail.style.getPropertyValue('--_lr-video-thumbnail-scale') !== scaleCss) {
        thumbnail.style.setProperty('--_lr-video-thumbnail-scale', scaleCss);
      }
    }
    if (width <= 0 || track.width <= 0) return;
    // Rects are visual pixels and offsetWidth/inset are layout pixels: clamp in visual pixels,
    // then divide the offset by the ancestor scale before writing it.
    const geometry = {
      trackLeft: track.left,
      trackWidth: track.width,
      boundsLeft: bounds.left,
      boundsRight: bounds.right,
      scale,
      half: (width * scale) / 2,
    };
    this.thumbnailGeometry = geometry;
    this.writeThumbnailOffset(thumbnail, geometry);
  };

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback(); this.panorama.adopted(); super.requestUpdate('panoramaAdopted', undefined, { hasChanged: () => true });
  }

  private readonly mediaController = new NativeMediaController(this, {
    selectedTrackMode: 'hidden',
    // 'timeupdate' is deliberately excluded from the generic auto-relay: seek() fires an
    // immediate, synchronous host 'timeupdate' of its own (below), and letting the controller's
    // generic relay ALSO fire once the real native 'timeupdate' the HTML seeking algorithm queues
    // for the same seek arrives would double-fire it. onNativeMediaEvent()'s own 'timeupdate' case
    // dispatches the real-native-triggered host event instead, with the same event shape, guarded
    // by `pendingNativeEcho.timeupdate` so a genuine seek-completion echo isn't relayed twice.
    relayEvents: NATIVE_MEDIA_RELAY_EVENTS.filter((type) => type !== 'timeupdate'),
    onEvent: (event) => this.onNativeMediaEvent(event),
  });
  private readonly mediaSessionController = new MediaSessionController(this, {
    getConfig: () => this.mediaSession,
    getFallbackMetadata: () => ({ title: this.title, poster: this.poster }),
    getMedia: () => this.videoEl,
    getState: () => this.getState(),
    play: () => { void this.play().catch(() => undefined); },
    pause: () => this.pause(),
    seek: (time) => this.seek(time),
  });
  /** One-shot guard against seek()'s own native 'timeupdate' echoing back through
   *  `onNativeMediaEvent()` as if it were an externally-caused change. Armed immediately before the
   *  seek and consumed by the first arrival of that event (or cleared by 'seeked' or a new source). */
  private readonly pendingNativeEcho = { timeupdate: false };
  /** Whether autoplay-muted alone holds the media muted. A state rather than a one-shot echo guard:
   *  `load()` discards a queued 'volumechange', so a counted echo could stay armed and swallow the
   *  next genuine change. The first observed unmute, or a mute toggle, ends the hold. */
  private autoplayMuteHeld = false;
  private thumbnailGeneration = 0;
  private thumbnailAbort?: AbortController;
  private readonly visibilityObserver = new OwnedIntersectionObserver(this, (entries) => this.onVisibilityEntries(entries));
  private visibilityPaused = false;
  private captionListeners: Array<{ track: TextTrack; listener: EventListener }> = [];
  private lastSourceSignature?: string;
  private lastMediaSignature?: string;
  private listenerDocument?: Document;

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'currenttime' || name === 'current-time') {
      if (oldValue !== newValue) this.currentTime = finiteRange(Number(newValue ?? 0), 0, 0);
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  private get videoEl(): HTMLVideoElement | undefined {
    const media = this.mediaController.element;
    return media?.localName === 'video' ? media as HTMLVideoElement : undefined;
  }

  /** The one currently-visible play action: poster button first, then the control-bar toggle. */
  private get playControl(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>(
      '[part="poster-play-button"], [data-control="play"]',
    ) ?? null;
  }

  /** Focus the play/pause control. A `controls="none"` player renders none, so this is a no-op
   *  there — the bare host has no focusable area of its own. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.playControl?.focus(options);
  }

  /** Blur the play/pause control. */
  override blur(): void {
    this.playControl?.blur();
  }

  /** Activate the play/pause control, so a host-level `.click()` is not a silent no-op. */
  override click(): void {
    this.playControl?.click();
  }

  private onControlFocus = (event: FocusEvent): void => {
    const related = event.relatedTarget;
    if (isElementNode(related) && composedContains(this, related)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    const related = event.relatedTarget;
    if (isElementNode(related) && composedContains(this, related)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.detached.cancel()) return;
    super.requestUpdate('panoramaReconnect', undefined, { hasChanged: () => true });
    this.mediaController.reconnect();
    const doc = (this.listenerDocument = this.ownerDocument);
    doc.addEventListener('fullscreenchange', this.onFullscreenChange);
    if (this.hasUpdated) {
      this.scheduleAfterUpdate(() => this.bindCaptionTracks(), 'video-caption-reconnect');
      this.scheduleAfterUpdate(() => this.configureVisibilityObserver(), 'video-visibility-reconnect');
      if (this.thumbnails) {
        this.scheduleAfterUpdate(() => void this.loadThumbnails(), 'video-thumbnails-reconnect');
      }
    }
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.syncSources();
    this.configureVisibilityObserver();
    void this.loadThumbnails();
  }

  private hostDisconnecting = false;
  /** A same-task DOM move keeps playback, captions and thumbnails; a genuine disconnect releases them. */
  private readonly detached = new DeferredTeardown(() => this.releaseConnection());

  override disconnectedCallback(): void {
    // Custom element reactions run after a move's insertion, so `isConnected` cannot tell a
    // move from a removal here; flag the host-driven ref unset instead.
    this.hostDisconnecting = true;
    try { super.disconnectedCallback(); } finally { this.hostDisconnecting = false; }
    this.detached.schedule();
  }

  private releaseConnection(): void {
    this.mediaSessionController.release();
    this.thumbnailMoveFrame.cancel();
    this.thumbnailResizeFrame.cancel();
    this.thumbnailGeometry = undefined;
    this.lastThumbnailAvailable = undefined;
    this.pendingThumbnailClientX = undefined;
    this.thumbnailResize.clear();
    this.panorama.disconnect();
    this.mediaController.disconnect();
    this.thumbnailGeneration += 1;
    this.thumbnailAbort?.abort();
    this.thumbnailAbort = undefined;
    this.visibilityObserver.clear();
    this.pendingNativeEcho.timeupdate = false;
    this.unbindCaptionTracks();
    if (this.captionTracks.length) this.captionTracks = [];
    if (this.captionText) this.captionText = '';
    if (this.activeThumbnail) this.activeThumbnail = undefined;
    if (this.isPlaying) this.isPlaying = false;
    if (this.fullscreen) this.fullscreen = false;
    if (this.pictureInPicture) this.pictureInPicture = false;
    const doc = this.listenerDocument;
    doc?.removeEventListener('fullscreenchange', this.onFullscreenChange);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A host aria-label names the whole player, so the host needs a role to carry that name.
    this.semanticInternals.role = normalizeLabel(hostAriaLabel(this)) === undefined ? null : 'region';
    if (changed.has('aspectRatio')) this.readVideoRatio();

    if (changed.has('volume')) {
      const authored: number | null = this.volume;
      const next = authored === null ? 1 : finiteRange(authored, this.mediaController.volume, 0, 1);
      if (!Object.is(next, this.volume)) this.volume = next;
      this.mediaController.volume = next;
    }

    if (changed.has('playbackRate')) {
      const authored: number | null = this.playbackRate;
      const next = authored === null ? 1 : finiteRange(authored, 1, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
      if (!Object.is(next, this.playbackRate)) this.playbackRate = next;
      if (this.mediaController.playbackRate !== next) this.mediaController.playbackRate = next;
    }

    if (changed.has('isPlaying')) this.toggleAttribute('playing', this.isPlaying);
    if ((changed.has('posterVisible') || changed.has('loadFailed')) && !this.posterShown) {
      const poster = this.renderRoot?.querySelector('[part="poster-play-button"]') ?? null;
      this.posterHadFocus = poster !== null && poster === shadowFocusTarget(this);
    }
    if (changed.has('muted')) this.mediaController.muted = this.muted;
    if (changed.has('autoplayMuted') && this.autoplayMuted && !this.muted) this.forceAutoplayMuted();

    if (changed.has('currentTime') && !this.currentTimeFromMedia) {
      const max = this.mediaController.duration > 0
        ? this.mediaController.duration
        : Number.POSITIVE_INFINITY;
      const next = finiteRange(this.currentTime, 0, 0, max);
      if (!Object.is(next, this.currentTime)) this.currentTime = next;
      if (next !== this.mediaController.currentTime) {
        this.mediaController.currentTime = next;
        this.mediaSessionController.syncPositionState();
      }
    }

    if (changed.has('duration')) {
      const next = finiteRange(this.duration, 0, 0);
      if (!Object.is(next, this.duration)) this.duration = next;
    }

    if (changed.has('src')) {
      this.intrinsicRatio = undefined;
      this.visibilityPaused = false;
      this.posterVisible = true;
      if (this.hasUpdated) {
        this.isPlaying = false;
        this.duration = 0;
        this.currentTime = 0;
        this.mediaSessionController.handlePause();
        this.scheduleAfterUpdate(() => this.syncSources(), 'video-sources');
      }
    }
    if (changed.has('thumbnails') && this.hasUpdated) {
      this.scheduleAfterUpdate(() => void this.loadThumbnails(), 'video-thumbnails');
    }
    if (changed.has('autoplayOnVisible') && this.hasUpdated) {
      this.scheduleAfterUpdate(() => this.configureVisibilityObserver(), 'video-visibility');
    }
  }

  private mediaRef = (element?: Element): void => {
    // A host disconnect also unsets the ref; the deferred teardown owns that release, so a
    // same-task DOM move keeps the native element attached and playing.
    if (!element && this.hostDisconnecting) return;
    const video = element?.localName === 'video' ? element as HTMLVideoElement : undefined;
    this.mediaController.attach(video);
    if (!video) return;
    this.mediaController.volume = finiteRange(this.volume, 1, 0, 1);
    if (this.autoplayMuted && !this.muted) this.forceAutoplayMuted();
    else this.mediaController.muted = this.muted;
    this.mediaController.playbackRate = this.playbackRate;
  };

  /** Forces the native element muted while `autoplayMuted` is the sole reason (the authored
   *  `muted` property stays whatever it already was) -- without letting the native
   *  'volumechange' this triggers overwrite that authored property. See
   *  `onNativeMediaEvent()`'s 'volumechange' case, guarded by `autoplayMuteHeld`. */
  private forceAutoplayMuted(): void {
    this.autoplayMuteHeld = true;
    this.mediaController.muted = true;
  }

  private sourceSignature(kinds: readonly string[] = ['source', 'track']): string {
    const nodes = [...this.children]
      .filter((child) => kinds.includes(child.localName))
      .map((child) => ({
        tag: child.localName,
        src: child.getAttribute('src'),
        type: child.getAttribute('type'),
        media: child.getAttribute('media'),
        kind: child.getAttribute('kind'),
        srclang: child.getAttribute('srclang'),
        label: child.getAttribute('label'),
        default: child.hasAttribute('default'),
      }));
    return JSON.stringify({ src: this.src, nodes });
  }

  private syncSources(force = false): void {
    const video = this.videoEl;
    if (!video) return;
    const signature = this.sourceSignature();
    if (!force && signature === this.lastSourceSignature) return;
    this.lastSourceSignature = signature;
    this.lastMediaSignature = this.sourceSignature(['source']);
    this.onPanoramaMediaReset();
    this.visibilityPaused = false;
    // A seek echo guard belongs to the source it was armed for.
    this.pendingNativeEcho.timeupdate = false;
    this.unbindCaptionTracks();
    if (this.captionTracks.length) this.captionTracks = [];
    if (this.captionText) this.captionText = '';
    const accepted = this.mediaController.setSources({ src: this.src, nodes: this.children });
    const generation = this.mediaController.generation;
    // A non-empty request with nothing allowlisted never reaches the native element, so it would
    // fail silently; report it through the same error event, visible state and announcement.
    const rejected = !accepted &&
      (this.src.trim() !== '' || [...this.children].some((child) => child.localName === 'source'));
    // Sources sync after an update; apply the outcome after it so the state change is its own update.
    queueMicrotask(() => {
      if (!this.isConnected || !this.mediaController.isCurrentGeneration(generation, video) || this.lastSourceSignature !== signature) return;
      if (this.failedGeneration !== generation) {
        this.sourceFailed = false;
        this.loadFailed = false;
      }
      if (rejected) this.reportSourceFailure(true);
    });
    // `setSources()` intentionally starts a fresh generation; restore an authored pre-mount seek
    // as a pending currentTime so metadata can clamp/apply it instead of dropping it.
    this.mediaController.currentTime = this.currentTime;
    // load() resets the native rate to defaultPlaybackRate; the authored rate outlives sources.
    this.mediaController.playbackRate = this.playbackRate;
  }

  private onSourceSlotChange = (): void => this.syncSources();

  /** Returns the private native `<video>`, or undefined before the first render. */
  getVideoElement(): HTMLVideoElement | undefined {
    return this.videoEl;
  }

  /** Returns a fresh synchronous snapshot of the six documented live playback fields. */
  getState(): LyraVideoState {
    const video = this.videoEl;
    return {
      playing: Boolean(video && !video.paused && !video.ended),
      currentTime: this.mediaController.currentTime,
      duration: this.mediaController.duration,
      volume: this.mediaController.volume,
      muted: this.mediaController.muted,
      playbackRate: this.mediaController.playbackRate,
    };
  }

  private committingUpdate = false;

  protected override performUpdate(): void {
    this.committingUpdate = true;
    try {
      super.performUpdate();
    } finally {
      this.committingUpdate = false;
    }
  }

  private preparePlayback(): void {
    if (!this.isConnected) return;
    // Keep the browser's user activation and native promise. A synchronous media relay
    // may itself call play while Lit is committing the new controls or media properties.
    if (this.isUpdatePending && !this.committingUpdate) this.performUpdate();
    // Only a changed media resource needs loading first; caption-only edits must not restart it.
    if (this.sourceSignature(['source']) !== this.lastMediaSignature) this.syncSources();
  }

  /** Applies pending media and playback preferences before returning the exact native play promise.
   *  Resolves without playing while the player is not in a document. */
  play(): Promise<void> {
    if (!this.isConnected) return Promise.resolve();
    this.preparePlayback();
    return this.mediaController.play();
  }

  /** Pauses the private native video. */
  pause(): void {
    this.visibilityPaused = false;
    this.mediaController.pause();
  }

  /** Restarts native resource selection and invalidates old native event listeners. */
  load(): void {
    this.visibilityPaused = false;
    this.currentTime = 0;
    this.syncSources(true);
  }

  /** @internal Coordinates Media Session ownership with an enclosing playlist. */
  setMediaSessionCoordinator(coordinator: ((kind: MediaSessionNotifyKind) => void) | null): void {
    this.mediaSessionController.setExternalOwner(coordinator);
  }

  /** @internal Releases native resources through the controller's source generation. */
  unloadMedia(): void {
    const native = this.videoEl;
    if (!native || (!native.hasAttribute('src') && ![...native.children].some(
      (child) => child.localName === 'source' || child.localName === 'track',
    ))) return;
    this.visibilityPaused = false;
    this.onPanoramaMediaReset();
    this.mediaController.unload();
    this.mediaSessionController.handlePause();
    this.pendingNativeEcho.timeupdate = false;
    this.currentTime = 0;
    this.lastSourceSignature = undefined;
    this.lastMediaSignature = undefined;
    this.unbindCaptionTracks();
    this.captionTracks = [];
    this.captionText = '';
  }

  /** @internal Captures the same validated native preferences used for reconnects. */
  captureMediaPreferences(native: HTMLVideoElement | undefined = this.videoEl): NativeMediaPreferences {
    return this.mediaController.captureUserPreferences(native);
  }

  /** @internal Applies playlist preferences through the controller and synchronizes host controls. */
  applyMediaPreferences(preferences: Readonly<NativeMediaPreferences>): void {
    this.mediaController.applyUserPreferences(preferences);
    const state = this.getState();
    this.volume = state.volume;
    this.muted = state.muted;
    this.playbackRate = state.playbackRate;
    // Track modes are not reactive: refresh the overlay text and the caption selector.
    this.syncActiveCaption();
    this.requestUpdate();
  }

  /** Seeks to a finite time, clamped to the known duration. */
  seek(time: number): void {
    const max = this.mediaController.duration > 0
      ? this.mediaController.duration
      : Number.POSITIVE_INFINITY;
    const next = finiteRange(time, 0, 0, max);
    this.mediaController.currentTime = next;
    this.synchronizeCurrentTime();
    this.mediaSessionController.syncPositionState();
    if (this.videoEl && this.videoEl.readyState > 0) this.pendingNativeEcho.timeupdate = true;
    this.dispatchHostTimeupdate();
  }

  private synchronizeCurrentTime(): void {
    // Playback can advance between a native event and the reactive update. Mirroring that
    // snapshot must never write it back to the media element as a new seek.
    this.synchronizingCurrentTime = true;
    try {
      this.currentTime = this.mediaController.currentTime;
    } finally {
      this.synchronizingCurrentTime = false;
    }
  }

  private dispatchHostTimeupdate(): void {
    const EventConstructor = this.ownerDocument?.defaultView?.Event ?? Event;
    this.dispatchEvent(new EventConstructor('timeupdate'));
  }

  /** Sets a finite native playback-rate multiplier. */
  setPlaybackRate(rate: number): void {
    const next = finiteRange(rate, 1, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
    this.playbackRate = next;
    this.mediaController.playbackRate = next;
    this.mediaSessionController.syncPositionState();
  }

  private renderTimeReadout(): Array<TemplateResult | typeof nothing> {
    const times: Record<string, string> = {
      current: formatMediaTime(this.currentTime, this.effectiveLocale),
      duration: formatMediaTime(this.duration, this.effectiveLocale),
    };
    return resolveLocalizedSlots(this.localize('videoTimeReadout'), ['current', 'duration'], (markers) =>
      this.localize('videoTimeReadout', undefined, { current: markers['current']!, duration: markers['duration']! })
    ).map((part) => {
      if (typeof part !== 'string') return html`<span data-time>${times[part.slot]}</span>`;
      return part.trim() ? html`<span aria-hidden="true">${part.trim()}</span>` : nothing;
    });
  }

  private renderRateOptions(): TemplateResult[] {
    return withCurrentRate(PLAYBACK_RATES, this.playbackRate).map((rate) => html`<option value=${String(rate)} ?selected=${rate === this.playbackRate}>${
      this.localize('avPlayerRateOption', undefined, { rate: formatPlaybackRate(rate, this.effectiveLocale) })
    }</option>`);
  }

  /** Sets finite volume in the inclusive zero-to-one range. */
  setVolume(volume: number): void {
    const next = finiteRange(volume, this.mediaController.volume, 0, 1);
    this.mediaController.volume = next;
    this.volume = this.mediaController.volume;
  }

  /** Toggles the live native muted state. */
  toggleMute(): void {
    const next = !this.mediaController.muted;
    // An explicit toggle ends the autoplay-muted hold.
    this.autoplayMuteHeld = false;
    this.muted = next;
    this.mediaController.muted = next;
  }

  /** Plays when paused and pauses when playing. */
  togglePlay(): void {
    this.preparePlayback();
    if (this.videoEl?.paused ?? true) this.playFromControl();
    else this.pause();
  }

  /** Alias of `togglePlay()`, matching `lr-av-player`. */
  toggle(): void {
    this.togglePlay();
  }

  /** Requests fullscreen for the wrapper so custom overlays remain visible. */
  override requestFullscreen(): Promise<void> {
    if (!canRequestFullscreen(this.wrapperEl)) {
      return rejectNotSupported(this, 'Fullscreen is unavailable for this video.');
    }
    return this.wrapperEl!.requestFullscreen();
  }

  /** Exits document fullscreen and preserves the platform promise/rejection. */
  exitFullscreen(): Promise<void> {
    if (!canExitFullscreen(this.ownerDocument)) {
      return rejectNotSupported(this, 'Fullscreen exit is unavailable for this video.');
    }
    return this.ownerDocument.exitFullscreen();
  }

  /** Shows and announces a failed source; a pre-load rejection also emits the host `error` event
   *  a native failure would have relayed. */
  private reportSourceFailure(rejected: boolean): void {
    const generation = this.mediaController.generation;
    const alreadyFailedThisGeneration = this.sourceFailed && this.failedGeneration === generation;
    this.failedGeneration = generation;
    this.loadFailed = true;
    if (alreadyFailedThisGeneration) return;
    this.sourceFailed = true;
    // A player removed before its rejected source was reported keeps the notice but stays silent.
    if (!this.isConnected) return;
    this.failureAnnouncements.announceAssertive(this.localize('avPlayerFailedToLoad'));
    if (rejected) this.dispatchEvent(new (this.ownerDocument?.defaultView?.Event ?? Event)('error'));
  }

  private onNativeMediaEvent(event: Event): void {
    const video = this.videoEl;
    if (!video) return;
    if (event.type === 'loadedmetadata') this.readVideoRatio();
    switch (event.type) {
      case 'loadedmetadata':
      case 'durationchange':
        this.duration = this.mediaController.duration;
        this.synchronizeCurrentTime();
        this.bindCaptionTracks();
        this.mediaSessionController.syncPositionState();
        break;
      case 'play':
        this.isPlaying = true;
        this.posterVisible = false;
        this.failedGeneration = undefined;
        this.sourceFailed = false;
        this.loadFailed = false;
        this.mediaSessionController.handlePlay();
        break;
      case 'pause':
      case 'ended':
        this.isPlaying = false;
        this.mediaSessionController.handlePause();
        break;
      case 'error':
        this.isPlaying = false;
        this.duration = 0;
        this.currentTime = 0;
        this.mediaSessionController.handlePause();
        this.reportSourceFailure(false);
        break;
      case 'timeupdate':
        this.synchronizeCurrentTime();
        // Consume a pending seek()'s own echo instead of relaying this real native event too --
        // see seek()/the mediaController construction above. A 'timeupdate' arriving with nothing
        // pending is a genuine, externally-driven update and is relayed as usual.
        if (this.pendingNativeEcho.timeupdate) this.pendingNativeEcho.timeupdate = false;
        else this.dispatchHostTimeupdate();
        break;
      case 'seeked':
        this.synchronizeCurrentTime();
        // The HTML seeking algorithm always queues 'timeupdate' before 'seeked' for the same
        // completed seek, so 'seeked' arriving is this seek's final confirmation -- clear any
        // still-pending echo guard rather than leaving it armed indefinitely (e.g. a seek issued
        // before metadata loaded, where no native 'timeupdate' ever followed it).
        this.pendingNativeEcho.timeupdate = false;
        this.mediaSessionController.syncPositionState();
        break;
      case 'volumechange':
        this.volume = this.mediaController.volume;
        // While autoplay-muted alone holds the media muted, a muted report (its own echo or a
        // volume-only change) leaves the authored `muted` property alone -- see
        // forceAutoplayMuted(). Any unmute is a genuine change and ends the hold.
        if (!(this.autoplayMuteHeld && this.mediaController.muted)) {
          this.autoplayMuteHeld = false;
          this.muted = this.mediaController.muted;
        }
        // The mute control renders the effective native state, which can change while the authored
        // `muted` property stays the same (autoplay-muted), so no property change re-renders it.
        this.requestUpdate();
        break;
      case 'ratechange':
        this.playbackRate = this.mediaController.playbackRate;
        this.mediaSessionController.syncPositionState();
        break;
    }
  }

  private onTimelineInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    this.seek(Number(input.value));
    this.requestUpdate();
  };

  private onVolumeInput = (event: Event): void => {
    this.setVolume(Number((event.currentTarget as HTMLInputElement).value));
    this.requestUpdate();
  };

  private onRateChange = (event: Event): void => {
    this.setPlaybackRate(Number((event.currentTarget as HTMLSelectElement).value));
  };

  private onPosterPlay = (): void => {
    this.preparePlayback();
    this.playFromControl();
  };

  /** Plays for an internal control. Nobody else holds this promise, so a rejection for the current
   *  media is reported like a failed source; an interrupted request (`AbortError`) is not a failure. */
  private playFromControl(): void {
    if (!this.isConnected) return;
    const media = this.videoEl;
    const generation = this.mediaController.generation;
    void this.mediaController.play().catch((error: unknown) => {
      if (!this.isConnected || !this.mediaController.isCurrentGeneration(generation, media)) return;
      if ((error as { name?: unknown } | null)?.name === 'AbortError') return;
      this.failedGeneration = generation;
      this.sourceFailed = true;
      this.failureAnnouncements.announceAssertive(this.localize('avPlayerFailedToLoad'));
      this.emit('lr-render-error', { error });
    });
  }

  /** Platform capability read from this element's current owner realm, including before refs are
   * populated on first render. Public methods separately re-check their concrete live targets. */
  private canRenderFullscreen(): boolean {
    const supported = canFullscreenInRealm(this.ownerDocument);
    if (supported && this.hydratingRender) {
      this.seedFirstRenderState(() => undefined);
      return false;
    }
    return supported;
  }

  /** Picture-in-picture capability read from the current owner realm for the full preset. */
  private canRenderPictureInPicture(): boolean {
    const ownerWindow = this.ownerDocument?.defaultView;
    const documentRef = this.ownerDocument as (Document & { pictureInPictureEnabled?: boolean }) | null | undefined;
    // An active session keeps its exit control even after the page or user agent withdraws entry.
    if (this.controls === 'full' && this.pictureInPicture) return true;
    const supported = this.controls === 'full' &&
      typeof ownerWindow?.HTMLVideoElement?.prototype?.requestPictureInPicture === 'function' &&
      documentRef?.pictureInPictureEnabled !== false;
    if (supported && this.hydratingRender) {
      this.seedFirstRenderState(() => undefined);
      return false;
    }
    return supported;
  }

  private onFullscreenButton = (): void => {
    const operation = this.fullscreen ? this.exitFullscreen() : this.requestFullscreen();
    void operation.catch(() => undefined);
  };

  private onFullscreenChange = (): void => {
    this.fullscreen = !!this.wrapperEl && this.shadowRoot?.fullscreenElement === this.wrapperEl;
  };

  private get isPictureInPicture(): boolean {
    return !!this.videoEl && this.shadowRoot?.pictureInPictureElement === this.videoEl;
  }

  private onPictureInPictureChange = (): void => {
    this.pictureInPicture = this.isConnected && this.isPictureInPicture;
  };

  private togglePictureInPicture = (): void => {
    const video = this.videoEl;
    const documentRef = this.ownerDocument as (Document & {
      exitPictureInPicture?: () => Promise<void>;
    }) | null | undefined;
    if (!video) return;
    // Leaving an active session never depends on entry still being permitted: a page that sets
    // `disablePictureInPicture`, or a user agent that withdraws the feature, must not trap the
    // user in the floating window.
    if (this.isPictureInPicture) {
      void documentRef?.exitPictureInPicture?.()?.catch(() => undefined);
      return;
    }
    if (!canRequestPictureInPicture(video)) return;
    void video.requestPictureInPicture().then(() => undefined).catch(() => undefined);
  };

  private pauseForVisibility(): void {
    this.visibilityPaused = true;
    this.mediaController.pause();
  }

  private configureVisibilityObserver(): void {
    const visibilityOwnedPause = this.visibilityPaused;
    this.visibilityObserver.clear();
    if (this.autoplayOnVisible) this.visibilityObserver.observe(this);
    if (this.visibilityObserver.active) return;
    if (visibilityOwnedPause) {
      this.visibilityPaused = false;
      void this.mediaController.play().catch(() => undefined);
    }
  }

  private onVisibilityEntries(entries: readonly IntersectionObserverEntry[]): void {
    const visible = readIntersecting(entries, this);
    if (visible === undefined) return;
    const video = this.videoEl;
    if (!video) return;
    if (!visible) {
      if (!video.paused) this.pauseForVisibility();
      return;
    }
    if (this.visibilityPaused) {
      this.visibilityPaused = false;
      void this.mediaController.play().catch(() => undefined);
    }
  }

  private unbindCaptionTracks(): void {
    for (const { track, listener } of this.captionListeners) {
      track.removeEventListener('cuechange', listener);
    }
    this.captionListeners = [];
  }

  private captionLanguageName(language: string): string | undefined {
    const code = normalizeLabel(language);
    if (code === undefined) return undefined;
    try {
      return normalizeLabel(getDisplayNames(this.effectiveLocale, { type: 'language' }).of(code)) ?? code;
    } catch {
      return code;
    }
  }

  private bindCaptionTracks(): void {
    this.unbindCaptionTracks();
    const selectable = Array.from(this.videoEl?.textTracks ?? []).filter(
      (track) => track.kind === 'captions' || track.kind === 'subtitles',
    );
    for (const track of selectable) {
      if (track.mode === 'showing') track.mode = 'hidden';
    }
    this.captionTracks = selectable.map((track) => ({
      track,
      label: normalizeLabel(track.label),
      language: track.language,
    }));
    for (const track of selectable) {
      const listener = (): void => this.syncActiveCaption();
      track.addEventListener('cuechange', listener);
      this.captionListeners.push({ track, listener });
    }
    this.syncActiveCaption();
  }

  private syncActiveCaption(): void {
    const lines: string[] = [];
    for (const { track } of this.captionTracks) {
      if (track.mode !== 'hidden' || !track.activeCues) continue;
      for (let index = 0; index < track.activeCues.length; index += 1) {
        const cue = track.activeCues[index] as VTTCue | undefined;
        if (cue && typeof cue.text === 'string') lines.push(cue.text);
      }
    }
    this.captionText = lines.join('\n');
  }

  private onCaptionChange = (event: Event): void => {
    const selected = Number((event.currentTarget as HTMLSelectElement).value);
    this.captionTracks.forEach(({ track }, index) => {
      // `hidden` keeps cue activity available to the custom overlay without asking the user agent
      // to paint the same captions a second time.
      track.mode = index === selected ? 'hidden' : 'disabled';
    });
    this.syncActiveCaption();
  };

  private async loadThumbnails(): Promise<void> {
    const generation = ++this.thumbnailGeneration;
    this.thumbnailAbort?.abort();
    this.thumbnailAbort = undefined;
    if (this.thumbnailCues.length) this.thumbnailCues = [];
    if (this.activeThumbnail) this.activeThumbnail = undefined;
    const source = this.thumbnails;
    const fetchTarget = resolveOwnerFetchTarget(this, source);
    const AbortControllerCtor = fetchTarget?.view.AbortController;
    if (!fetchTarget || !AbortControllerCtor) return;
    const controller = new AbortControllerCtor();
    this.thumbnailAbort = controller;
    const isCurrent = () => generation === this.thumbnailGeneration && this.isConnected
      && this.thumbnails === source && this.ownerDocument.defaultView === fetchTarget.view;
    try {
      const response = await fetchTarget.view.fetch(fetchTarget.url, { signal: controller.signal });
      if (!isCurrent()) return;
      if (!response.ok) {
        discardBody(response);
        return;
      }
      const text = await readResponseText(response, MAX_THUMBNAIL_BYTES);
      if (!isCurrent()) return;
      const { parseThumbnailVtt } = await import('./video-thumbnails.js');
      if (!isCurrent()) return;
      this.thumbnailCues = parseThumbnailVtt(text, fetchTarget.url, fetchTarget.view.URL, fetchTarget.view.location);
    } catch {
      if (!isCurrent()) return;
      this.thumbnailCues = [];
      this.activeThumbnail = undefined;
    } finally {
      if (generation === this.thumbnailGeneration) this.thumbnailAbort = undefined;
    }
  }

  private onTimelinePointerMove = (event: PointerEvent): void => {
    // Without thumbnails or a valid duration nothing follows the pointer: skip the layout read
    // and the render.
    if (this.thumbnailCues.length === 0 || this.duration <= 0) {
      this.thumbnailMoveFrame.cancel();
      this.pendingThumbnailClientX = undefined;
      if (this.activeThumbnail) {
        this.thumbnailGeometry = undefined;
        this.activeThumbnail = undefined;
      }
      return;
    }
    this.pendingThumbnailClientX = event.clientX;
    // Entering thumbnail preview resolves immediately so the preview cue renders in the current
    // update; continuous pointer movement while a preview is open coalesces per animation frame.
    if (!this.activeThumbnail) {
      this.thumbnailMoveFrame.cancel();
      this.applyThumbnailPointerMove();
      return;
    }
    if (!this.thumbnailMoveFrame.pending) {
      this.thumbnailMoveFrame.schedule(() => this.applyThumbnailPointerMove());
    }
  };

  private applyThumbnailPointerMove(): void {
    const clientX = this.pendingThumbnailClientX;
    this.pendingThumbnailClientX = undefined;
    if (clientX === undefined || this.thumbnailCues.length === 0 || this.duration <= 0) {
      if (this.activeThumbnail) {
        this.thumbnailGeometry = undefined;
        this.activeThumbnail = undefined;
      }
      return;
    }
    const timeline = this.renderRoot.querySelector<HTMLElement>('[part="timeline"]');
    if (!timeline) return;
    const cached = this.thumbnailGeometry;
    const trackLeft = cached ? cached.trackLeft : timeline.getBoundingClientRect().left;
    const trackWidth = cached ? cached.trackWidth : timeline.getBoundingClientRect().width;
    if (trackWidth <= 0) {
      this.thumbnailGeometry = undefined;
      this.activeThumbnail = undefined;
      return;
    }
    const ratio = finiteRange((clientX - trackLeft) / trackWidth, 0, 0, 1);
    const time = ratio * this.duration;
    const nextCue = this.thumbnailCues.find((cue) => time >= cue.start && time < cue.end);
    this.thumbnailPosition = ratio * 100;
    if (nextCue !== this.activeThumbnail) {
      this.thumbnailGeometry = undefined;
      this.activeThumbnail = nextCue;
      return;
    }
    if (!nextCue) return;
    const thumbnail = this.renderRoot.querySelector<HTMLElement>('[part="thumbnail"]');
    if (!thumbnail) return;
    if (this.thumbnailGeometry) this.writeThumbnailOffset(thumbnail, this.thumbnailGeometry);
    else this.positionThumbnail();
  }

  private onTimelinePointerLeave = (): void => {
    this.thumbnailMoveFrame.cancel();
    this.pendingThumbnailClientX = undefined;
    this.thumbnailGeometry = undefined;
    this.activeThumbnail = undefined;
  };

  private renderIcon(name: string, path: string): TemplateResult {
    return html`<lr-icon library=${this.iconLibrary} name=${name} aria-hidden="true"><path d=${path}></path></lr-icon>`;
  }

  /** Keeps consumer glyph markup out of the real button's flat-tree descendants. An author may
   * accidentally provide a link, button, or other focusable node for an icon slot; the visual
   * layer remains decorative and inert while the adjacent native button owns the sole action. */
  private renderDecorativeIconLayer(content: TemplateResult): TemplateResult {
    return html`<span class="control-icon-layer" aria-hidden="true" inert>${content}</span>`;
  }

  private renderPlaySlots(): TemplateResult {
    return html`<slot name="play-icon" ?hidden=${this.playing}>${this.renderIcon('video-play', 'M8 5v14l11-7Z')}</slot><slot name="pause-icon" ?hidden=${!this.playing}>${this.renderIcon('video-pause', 'M8 5h3v14H8zM15 5h3v14h-3z')}</slot>`;
  }

  private renderVolumeSlots(): TemplateResult {
    const silent = this.mediaController.muted || this.mediaController.volume === 0;
    return html`<slot name="volume-icon" ?hidden=${silent}>${this.renderIcon('video-volume', 'M4 10v4h4l5 4V6L8 10Zm12-1a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12')}</slot><slot name="mute-icon" ?hidden=${!silent}>${this.renderIcon('video-mute', 'M4 10v4h4l5 4V6L8 10Zm12 0 5 5m0-5-5 5')}</slot>`;
  }

  private renderFullscreenSlots(): TemplateResult {
    return html`<slot name="fullscreen-icon" ?hidden=${this.fullscreen}>${this.renderIcon('video-fullscreen', 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')}</slot><slot name="exit-fullscreen-icon" ?hidden=${!this.fullscreen}>${this.renderIcon('video-exit-fullscreen', 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5')}</slot>`;
  }

  private renderThumbnail(): TemplateResult | typeof nothing {
    const cue = this.activeThumbnail;
    if (!cue) return nothing;
    const crop = cue.width !== undefined && cue.height !== undefined;
    const frameStyle = crop
      ? {
          width: `calc(${cue.width}px * var(--_lr-video-thumbnail-scale, 1))`,
          height: `calc(${cue.height}px * var(--_lr-video-thumbnail-scale, 1))`,
        }
      : {};
    const imageStyle = crop
      ? { transform: `scale(var(--_lr-video-thumbnail-scale, 1)) translate(${-cue.x!}px, ${-cue.y!}px)` }
      : {};
    return html`<div
        part="thumbnail"
        ?data-sprite=${crop}
        aria-hidden="true"
      ><div style=${styleMap(frameStyle)}><img src=${cue.src} alt="" style=${styleMap(imageStyle)} @load=${this.onThumbnailImageLoad}></div></div>`;
  }

  private renderControls(posterActive: boolean): TemplateResult | typeof nothing {
    if (this.controls === 'none') return nothing;
    // The first render happens before ref/query directives populate their targets. Gate the
    // affordances from the same platform capabilities as the public methods, then have the methods
    // re-check the concrete target before invoking it.
    const canFullscreen = this.canRenderFullscreen();
    const canPip = this.canRenderPictureInPicture();
    const max = this.duration > 0 ? this.duration : 0;
    const progress = max > 0 ? finiteRange((this.currentTime / max) * 100, 0, 0, 100) : 0;
    const positionText = this.localize('avPlayerPosition', undefined, {
      current: formatMediaTime(this.currentTime, this.effectiveLocale),
      duration: formatMediaTime(this.duration, this.effectiveLocale),
    });
    return html`<div part="controls-overlay"><div part="controls"><slot name="controls-start"></slot><span class="icon-button-stack" ?hidden=${posterActive}><button
              type="button"
              data-control="play"
              aria-label=${this.localize(this.playing ? 'pause' : 'play')}
              @click=${this.togglePlay}
              @focus=${this.onControlFocus}
              @blur=${this.onControlBlur}
            ></button>${this.renderDecorativeIconLayer(this.renderPlaySlots())}</span><slot name="controls-after-play"></slot><div
            part="timeline"
            @pointermove=${this.onTimelinePointerMove}
            @pointerleave=${this.onTimelinePointerLeave}
          ><input
              part="progress"
              type="range"
              min="0"
              max=${String(max)}
              step="any"
              .value=${live(String(this.currentTime))}
              aria-label=${this.localize('playbackPosition')}
              aria-valuetext=${positionText}
              ?disabled=${max <= 0}
              @input=${this.onTimelineInput}
              @focus=${this.onControlFocus}
              @blur=${this.onControlBlur}
            ><span part="timeline-track"><span part="timeline-indicator" style=${styleMap({ 'inline-size': `${progress}%` })}></span></span><span part="timeline-thumb" style=${styleMap({ 'inset-inline-start': `${progress}%` })}></span>${this.renderThumbnail()}</div>${this.renderTimeReadout()}<span class="icon-button-stack"><button
              type="button"
              data-control="mute"
              aria-label=${this.localize(this.mediaController.muted ? 'videoUnmute' : 'videoMute')}
              @click=${this.toggleMute}
              @focus=${this.onControlFocus}
              @blur=${this.onControlBlur}
            ></button>${this.renderDecorativeIconLayer(this.renderVolumeSlots())}</span><input
            data-control="volume"
            type="range"
            min="0"
            max="1"
            step="0.01"
            .value=${live(String(this.volume))}
            aria-label=${this.localize('videoVolume')}
            aria-valuetext=${formatProgressPercent(this.effectiveLocale, finiteRange(this.volume, 1, 0, 1) * 100)}
            @input=${this.onVolumeInput}
            @focus=${this.onControlFocus}
            @blur=${this.onControlBlur}
          >${this.captionTracks.length
            ? html`<span class="select-control"><select
                  data-control="captions"
                  aria-label=${this.localize('videoCaptions')}
                  @change=${this.onCaptionChange}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                ><option value="-1">${this.localize('videoCaptionsOff')}</option>${this.captionTracks.map(({ track, label, language }, index) => html`<option
                      value=${String(index)}
                      lang=${language || nothing}
                      ?selected=${track.mode !== 'disabled'}
                    >${label ?? this.captionLanguageName(language) ?? this.localize('videoCaptions')}</option>`)}</select><lr-icon class="select-control-icon" library=${this.iconLibrary} name="chevron-down" aria-hidden="true"><path d="m7 10 5 5 5-5"></path></lr-icon></span>`
            : nothing}${this.controls === 'full'
            ? html`<span class="select-control select-control-rate"><select
                  data-control="rate"
                  aria-label=${this.localize('avPlayerPlaybackRate')}
                  @change=${this.onRateChange}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                >${this.renderRateOptions()}</select><lr-icon class="select-control-icon" library=${this.iconLibrary} name="chevron-down" aria-hidden="true"><path d="m7 10 5 5 5-5"></path></lr-icon></span>`
            : nothing}${canPip
            ? html`<button
                type="button"
                data-control="picture-in-picture"
                aria-label=${this.localize(
                  this.pictureInPicture ? 'videoExitPictureInPicture' : 'videoPictureInPicture',
                )}
                @click=${this.togglePictureInPicture}
                @focus=${this.onControlFocus}
                @blur=${this.onControlBlur}
              >${this.renderIcon('video-picture-in-picture', 'M3 5h18v14H3Zm10 6h6v5h-6z')}</button>`
            : nothing}${canFullscreen
            ? html`<span class="icon-button-stack"><button
                  type="button"
                  data-control="fullscreen"
                  aria-label=${this.localize(
                    this.fullscreen ? 'videoExitFullscreen' : 'videoEnterFullscreen',
                  )}
                  @click=${this.onFullscreenButton}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                ></button>${this.renderDecorativeIconLayer(this.renderFullscreenSlots())}</span>`
            : nothing}</div></div>`;
  }

  constructor() {
    super();
    // A panorama page button disables itself on the first or last page; focus moves to the other, then the current hotspot.
    // Only a page button hands focus to the hotspot: the poster play button's own restore owns its handoff.
    repairControlFocusOnUpdate(this, (control) => control.getAttribute('part') === 'panorama-page'
      ? [this.renderRoot.querySelector<HTMLElement>('[part="panorama-hotspot"][tabindex="0"]')]
      : []);
  }

  override render(): TemplateResult {
    const safePoster = safeMediaSrcFor(this, this.poster);
    const explicitHostLabel = hostAriaLabel(this);
    const label = explicitHostLabel === ''
      ? ''
      : normalizeLabel(explicitHostLabel) === undefined
        ? normalizeLabel(this.title) ?? this.localize('videoPlayerLabel')
        : this.localize('videoPlayerLabel');
    const posterActive = Boolean(safePoster && this.posterVisible && !this.loadFailed);
    return html`${this.panorama.renderNotice()}<div class="sizing-stage" style=${styleMap({ '--_lr-video-source-ratio': this.intrinsicRatio?.toString() })}><div part="base video-wrapper player"><div class="media-allocation"><video
          ${ref(this.mediaRef)}
          part="video body"
          ?data-panorama=${this.panorama.ready}
          aria-hidden=${this.panorama.ready ? 'true' : nothing}
          @resize=${this.readVideoRatio}
          @loadeddata=${this.onPanoramaMediaReady}
          @emptied=${this.onPanoramaMediaReset}
          @error=${this.onPanoramaMediaReset}
          @enterpictureinpicture=${this.onPictureInPictureChange}
          @leavepictureinpicture=${this.onPictureInPictureChange}
          playsinline
          ?autoplay=${this.autoplay || (this.autoplayMuted && !prefersReducedMotion(this))}
          ?loop=${this.loop}
          .muted=${booleanProperty(this.mediaController.muted)}
          .volume=${finiteRange(this.volume, 1, 0, 1)}
          preload=${this.preload}
          poster=${safePoster ?? nothing}
          aria-label=${label}
        ></video></div>${this.panorama.renderViewport(label, this.panoramaEnabled)}${posterActive
          ? html`<div part="poster-overlay"><img src=${safePoster} alt=""><span class="icon-button-stack"><button
                  part="poster-play-button"
                  type="button"
                  aria-label=${this.localize('play')}
                  @click=${this.onPosterPlay}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                ></button>${this.renderDecorativeIconLayer(html`<slot name="poster-icon">${this.renderIcon('video-poster-play', 'M8 5v14l11-7Z')}</slot>`)}</span></div>`
          : nothing}${this.sourceFailed ? html`<div part="error" ?data-with-poster=${posterActive}>${this.localize('avPlayerFailedToLoad')}</div>` : nothing}${this.title ? html`<div part="video-title-overlay" dir="auto">${this.title}</div>` : nothing}${this.captionText
          ? html`<div part="caption-overlay"><div part="caption" dir="auto">${this.captionText}</div></div>`
          : nothing}${this.renderControls(posterActive)}<span hidden><slot @slotchange=${this.onSourceSlotChange}></slot></span></div></div>${this.panorama.renderHotspots(this.projection === 'equirectangular')}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-video': LyraVideo;
  }
}
