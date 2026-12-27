import { declaredDefaultConverter } from '../../../internal/converters.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { isInertInComposedTree } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { resolveEngineStyle, watchEngineStyle, type EngineStyle } from '../../../internal/engine-style.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeDownloadHref } from '../../../internal/safe-url.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { readDocumentObjectUrl } from '../../../internal/document-object-url.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { isResourceLimitError, resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
import { engine3dFailureReason, type Engine3dFallbackDetail, type Engine3dFallbackReason } from '../../../internal/engine-3d.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { modelEngineEnvironment, modelEngineLoader, supportsAsyncModelData } from './model-viewer-loader.js';
import { MODEL_SOURCE_MAX_BYTES, DEFAULT_MODEL_CAMERA, readModelSource, resolveModelFormat, snapshotModelCamera, type LyraModelCamera, type LyraModelFormat, type LyraModelFormatPreference } from './model-viewer-source.js';
import { styles } from './model-viewer.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_download, LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_retry, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_modelViewerAlternative, LYRA_DEFAULT_modelViewerEmpty, LYRA_DEFAULT_modelViewerFit, LYRA_DEFAULT_modelViewerInstructions, LYRA_DEFAULT_modelViewerInvalid, LYRA_DEFAULT_modelViewerLabel, LYRA_DEFAULT_modelViewerProgress, LYRA_DEFAULT_modelViewerReady, LYRA_DEFAULT_modelViewerRotateDown, LYRA_DEFAULT_modelViewerRotateLeft, LYRA_DEFAULT_modelViewerRotateRight, LYRA_DEFAULT_modelViewerRotateUp, LYRA_DEFAULT_modelViewerUnsupportedFormat, LYRA_DEFAULT_modelViewerViewport } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraModelCamera, LyraModelFormat, LyraModelFormatPreference } from './model-viewer-source.js';

interface ModelEngineInstance extends Engine3dInstance {
  mount(container: HTMLElement, host: Engine3dHost, options?: { readonly fitOnLoad?: boolean }): Promise<void>;
}

type ModelStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error' | 'context-lost';

/** What a failed or degraded model says; `statusText()` maps each to its localized message. */
type ModelMessage = 'tooLarge' | 'urlNotAllowed' | 'unsupportedFormat' | 'invalid' | 'engineUnsupported' | 'engineUnavailable' | 'contextLost';

/** Camera actions, in toolbar order. */
type ModelAction = 'left' | 'right' | 'up' | 'down' | 'in' | 'out' | 'fit';

/** Keyboard model of the camera surface; `+` and `=` share a key on most layouts. */
const KEY_ACTIONS: Readonly<Record<string, ModelAction>> = Object.freeze({
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', Home: 'fit',
});

/**
 * Bounded static 3D model and point-cloud viewer with a persistent text alternative.
 * Loads the optional `@aceshooting/lyra-3d` model engine only for a nonempty, supported source.
 * Supports conservative embedded subsets of glTF, GLB, STL, OBJ, PLY, XYZ and PCD; external
 * resource references reject. Sources are limited to 64 MiB before the engine applies its
 * decoded, geometry and texture ceilings.
 *
 * @customElement lr-model-viewer
 * @slot - Additional descriptive content, displayed after the text alternative.
 * @csspart base - The named viewer region.
 * @csspart viewport - The keyboard camera surface containing the decorative engine canvas.
 * @csspart toolbar - The native camera controls.
 * @csspart control - One camera or retry button.
 * @csspart instructions - The keyboard instructions that describe the camera surface.
 * @csspart alternative - The persistent text alternative.
 * @csspart status - Visible localized loading, progress or completion text.
 * @csspart error - Visible localized failure text.
 * @csspart footer - The wrapper around the download link and the retry button.
 * @csspart download - The guarded source download link.
 * @cssprop --lr-model-viewer-action-bg - Resting background of viewer actions.
 * @cssprop --lr-model-viewer-action-hover-bg - Hover background of viewer actions.
 * @cssprop --lr-model-viewer-action-active-bg - Pressed background of viewer actions.
 * @cssprop [--lr-model-viewer-height=var(--lr-size-20rem)] - Block size of the camera surface. Ignored while `fill` is set.
 * @event lr-load - The current model finished parsing, including a valid model with no visible geometry. `detail: { format }`.
 * @event lr-render-error - The source or the engine failed. `detail: { error }`.
 * @event lr-camera-change - The user moved the camera with a pointer, key or toolbar button. Assigning `camera` is silent. `detail: { camera }`.
 * @event lr-engine-fallback - The model could not render and the text alternative remains. `detail: { from, to, reason }`.
 * @status stable
 * @since 30.0.0
 */
export class LyraModelViewer extends LyraElement<LyraModelViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    download: LYRA_DEFAULT_download,
    engine3dContextLost: LYRA_DEFAULT_engine3dContextLost,
    engine3dSoftwareRendering: LYRA_DEFAULT_engine3dSoftwareRendering,
    engine3dUnavailable: LYRA_DEFAULT_engine3dUnavailable,
    engine3dUnsupported: LYRA_DEFAULT_engine3dUnsupported,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    modelViewerAlternative: LYRA_DEFAULT_modelViewerAlternative,
    modelViewerEmpty: LYRA_DEFAULT_modelViewerEmpty,
    modelViewerFit: LYRA_DEFAULT_modelViewerFit,
    modelViewerInstructions: LYRA_DEFAULT_modelViewerInstructions,
    modelViewerInvalid: LYRA_DEFAULT_modelViewerInvalid,
    modelViewerLabel: LYRA_DEFAULT_modelViewerLabel,
    modelViewerProgress: LYRA_DEFAULT_modelViewerProgress,
    modelViewerReady: LYRA_DEFAULT_modelViewerReady,
    modelViewerRotateDown: LYRA_DEFAULT_modelViewerRotateDown,
    modelViewerRotateLeft: LYRA_DEFAULT_modelViewerRotateLeft,
    modelViewerRotateRight: LYRA_DEFAULT_modelViewerRotateRight,
    modelViewerRotateUp: LYRA_DEFAULT_modelViewerRotateUp,
    modelViewerUnsupportedFormat: LYRA_DEFAULT_modelViewerUnsupportedFormat,
    modelViewerViewport: LYRA_DEFAULT_modelViewerViewport,
    retry: LYRA_DEFAULT_retry,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _src = '';
  private _name = '';
  private _mimeType = '';
  private _format: LyraModelFormatPreference = 'auto';
  private _camera?: LyraModelCamera;
  /** The camera last assigned through the property; it carries over to a replaced source, while
   *  the automatic fit and user movement belong to the model they were made for. */
  private assignedCamera?: LyraModelCamera;
  private authoredCamera = false;
  private formatChangedByName = false;

  /**
   * URL of the model file. Fetched through the shared URL policy with a fixed 64 MiB ceiling; no parser may fetch dependencies.
   * @default ''
   */
  @property({ noAccessor: true }) get src(): string { return this._src; }
  set src(value: string) {
    const next = typeof value === 'string' ? value : '';
    const old = this._src;
    if (next === old) return;
    this.retire(true);
    this._src = next;
    this.requestUpdate('src', old);
  }

  /**
   * File name used for format detection, the download name and the region name when no host `aria-label` is present.
   * @default ''
   */
  @property({ noAccessor: true }) get name(): string { return this._name; }
  set name(value: string) {
    const next = typeof value === 'string' ? value : '';
    const old = this._name;
    if (next === old) return;
    // A label-only rename keeps the loaded model; only a name that changes the detected format reloads.
    if (this.nameChangesFormat(old, next)) {
      this.formatChangedByName = true;
      this.retire(true);
    }
    this._name = next;
    this.requestUpdate('name', old);
  }

  /**
   * MIME type used before extension detection when `format` is `auto`.
   * @default ''
   */
  @property({ attribute: 'mime-type', noAccessor: true }) get mimeType(): string { return this._mimeType; }
  set mimeType(value: string) {
    const next = typeof value === 'string' ? value : '';
    const old = this._mimeType;
    if (next === old) return;
    this.retire(true);
    this._mimeType = next;
    this.requestUpdate('mimeType', old);
  }

  /**
   * Explicit parser format, or `auto` to use the MIME type, then the file name, then the source extension. An unknown value fails closed.
   * @default 'auto'
   */
  @property({ noAccessor: true }) get format(): LyraModelFormatPreference { return this._format; }
  set format(value: LyraModelFormatPreference) {
    const next = value ?? 'auto';
    const old = this._format;
    if (next === old) return;
    this.retire(true);
    this._format = next;
    this.requestUpdate('format', old);
  }

  /** Text alternative rendered in every loading, ready and failure state. A built-in sentence is used when empty. */
  @property({ converter: declaredDefaultConverter('') }) alt = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and the camera
   * `[part="viewport"]` takes the rest, replacing `--lr-model-viewer-height` while set. Needs a
   * definite parent height: like any percentage, `block-size: 100%` resolves to `auto` against an
   * auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Browsing context of the download link. A nonempty target always adds `noopener noreferrer`. */
  @property({ converter: declaredDefaultConverter('_blank') }) target = '_blank';

  /** Additional link relationships for the download link; `opener` is always removed. */
  @property({ converter: declaredDefaultConverter('') }) rel = '';

  /** Omits the viewer's download action when a composing shell owns that action.
   *  Property-only: this is a composition control rather than author-facing markup state. */
  @property({ attribute: false }) suppressDownload = false;

  /** Orbit camera copied on assignment. Assigning a camera is silent; assigning null or undefined returns to automatic fit. User camera changes emit `lr-camera-change`. An assigned camera carries over to a replaced source; the automatic fit and user movement are reset with it. */
  @property({ attribute: false, noAccessor: true }) get camera(): LyraModelCamera | undefined { return this._camera; }
  set camera(value: LyraModelCamera | null | undefined) {
    const next = value === undefined || value === null ? undefined : snapshotModelCamera(value);
    const old = this._camera;
    this._camera = next;
    this.assignedCamera = next;
    this.authoredCamera = next !== undefined;
    const generation = this.generation;
    try {
      if (next) this.engine?.setCamera(next);
      else if (this.status === 'ready') this.fit();
    } catch (error) {
      if (generation === this.generation) this.fail('invalid', 'error', error);
    }
    this.requestUpdate('camera', old);
  }

  @state() private status: ModelStatus = 'idle';
  @state() private message: ModelMessage | '' = '';
  @state() private software = false;
  @state() private loaded = 0;
  @state() private total: number | null = null;

  private generation = 0;
  private readonly detached = new DeferredTeardown(() => this.retire());
  private controller?: AbortController;
  private engine?: Engine3dInstance;
  private readonly resizeObserver = new OwnedResizeObserver(this, () => {
    if (this.isConnected && this.engine) this.scheduleRefresh(false);
  });
  private mediaCleanup: Array<() => void> = [];
  private readonly refreshFrame = new OwnedFrame(this);
  private pendingRestyle = false;
  private lastStyle?: EngineStyle;
  private lastViewportWidth = -1;
  private lastViewportHeight = -1;
  private readonly announcements = new ViewerAnnouncementController(this);
  private readonly descriptions = new HostDescriptionController(this, () => this.viewport, () => {
    return [...this.renderRoot.querySelectorAll('[part="instructions"]')];
  });

  private get viewport(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    if (this.detached.cancel() && this.engine) {
      const generation = this.generation;
      this.lastViewportWidth = -1;
      this.lastViewportHeight = -1;
      this.watchEnvironment(() => this.isConnected && generation === this.generation);
      this.refreshEngine(true);
    } else if (this.hasUpdated) this.scheduleAfterUpdate(() => { void this.load(); });
  }

  override disconnectedCallback(): void {
    if (this.status === 'ready' || this.status === 'context-lost') {
      this.stopWatchingEnvironment();
      this.detached.schedule();
    } else this.retire();
    this.announcements.disconnect();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush();
    this.announcements.adopted();
    this.descriptions.adopted();
  }

  private repairFocus = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.repairFocus = changed.has('status') && Boolean(shadowFocusTarget(this));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.repairFocus) {
      const fallback = this.renderRoot.querySelector<HTMLElement>('[part="footer"] button, [part="footer"] a')
        ?? this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      restoreComposedFocus(this, true, fallback);
    }
    this.announcements.transition(
      'model',
      this.status,
      this.statusText(),
      this.status === 'error'
        ? 'assertive'
        : this.status === 'ready' || this.status === 'empty' || this.status === 'loading' || this.status === 'context-lost' ? 'polite' : undefined,
    );
    // A format-changing write retires synchronously, even if a later write in this update
    // restores the original filename. Reload based on that retirement, not the batched endpoints.
    if (this.formatChangedByName || changed.has('src') || changed.has('mimeType') || changed.has('format')) {
      this.formatChangedByName = false;
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
  }

  /** Whether swapping the display name changes the format the source would be parsed as. */
  private nameChangesFormat(before: string, after: string): boolean {
    return resolveModelFormat(this.format, before, this.mimeType, this.src) !== resolveModelFormat(this.format, after, this.mimeType, this.src);
  }

  private disposeEngine(engine: Engine3dInstance | null | undefined): void {
    try { engine?.dispose(); } catch { /* The engine attempts all owned resource releases. */ }
  }

  /** Invalidates the current generation synchronously and releases every resource it owned. A
   *  source change (`resetCamera`) also drops the fit and user movement of the retired model. */
  private retire(resetCamera = false): void {
    this.generation++;
    this.controller?.abort();
    this.controller = undefined;
    this.stopWatchingEnvironment();
    const engine = this.engine;
    this.engine = undefined;
    this.disposeEngine(engine);
    this.viewport?.replaceChildren();
    if (resetCamera) {
      if (this._camera !== this.assignedCamera) {
        const old = this._camera;
        this._camera = this.assignedCamera;
        this.requestUpdate('camera', old);
      }
      this.authoredCamera = this.assignedCamera !== undefined;
    }
    this.status = 'idle';
    this.message = '';
    this.software = false;
    this.loaded = 0;
    this.total = null;
    this.lastViewportWidth = -1;
    this.lastViewportHeight = -1;
  }

  private fail(message: ModelMessage, reason: Engine3dFallbackReason, error?: unknown): void {
    this.retire();
    this.status = 'error';
    this.message = message;
    const { generation, src, name, mimeType, format } = this;
    this.emit('lr-engine-fallback', { from: 'webgl', to: 'list', reason });
    if (this.isConnected && generation === this.generation && src === this.src && name === this.name
      && mimeType === this.mimeType && format === this.format) {
      this.emit('lr-render-error', { error: error ?? new Error('Model engine unavailable') });
    }
  }

  private async load(): Promise<void> {
    this.retire(true);
    if (!this.src || !this.isConnected) return;
    const owner = this.ownerDocument;
    const view = owner.defaultView;
    const container = this.viewport;
    if (!view || !container) return;
    if (typeof view.AbortController !== 'function') { this.fail('engineUnsupported', 'unsupported'); return; }
    const generation = this.generation;
    const controller = new view.AbortController();
    this.controller = controller;
    const current = () => generation === this.generation && !controller.signal.aborted && this.isConnected && this.ownerDocument === owner;
    if (this.src.length > MODEL_SOURCE_MAX_BYTES) { this.fail('tooLarge', 'error'); return; }
    const format = resolveModelFormat(this.format, this.name, this.mimeType, this.src);
    if (!format) { this.fail('unsupportedFormat', 'unsupported'); return; }
    if (!readDocumentObjectUrl(view, this.src) && !resolveOwnerFetchTarget(this, this.src)) { this.fail('urlNotAllowed', 'error'); return; }
    if (!modelEngineEnvironment.available(owner)) { this.fail('engineUnsupported', 'unsupported'); return; }
    this.status = 'loading';
    // Start importing/constructing the optional 3D engine alongside the source download while
    // keeping source-load error precedence and retiring the engine if the load fails or cancels.
    const enginePromise = modelEngineLoader.create().then(
      (engine) => ({ ok: true as const, engine }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    const disposeCandidate = (): void => {
      void enginePromise.then((result) => {
        if (result.ok) this.disposeEngine(result.engine);
      });
    };
    let candidate: Engine3dInstance | null = null;
    try {
      const bytes = await readModelSource(this, this.src, controller.signal, current, (loaded, total) => {
        if (current() && (total !== this.total || loaded === total || loaded - this.loaded >= 1024 * 1024)) { this.loaded = loaded; this.total = total; }
      });
      if (!current()) { disposeCandidate(); return; }
      const engineResult = await enginePromise;
      if (!current()) {
        if (engineResult.ok) this.disposeEngine(engineResult.engine);
        return;
      }
      if (!engineResult.ok) throw engineResult.error;
      candidate = engineResult.engine;
      if (!candidate) { this.fail('engineUnavailable', 'unavailable'); return; }
      const engine: ModelEngineInstance = candidate;
      this.engine = engine;
      if (typeof engine.fit !== 'function') { this.fail('engineUnavailable', 'unavailable'); return; }
      this.lastStyle = undefined;
      this.applyEngineStyle(engine);
      if (!current()) return;
      let parsed = false;
      let contextLost = false;
      const publishParsedView = () => {
        if (!current() || contextLost || !parsed) return;
        const empty = engine.positionOf?.(0) === null;
        if (!current() || contextLost) return;
        this.status = empty ? 'empty' : 'ready';
        this.message = '';
        if (this.status === 'ready' && !this.authoredCamera) this.fit();
      };
      await engine.mount(container, {
        hover: () => {},
        pick: () => {},
        camera: value => { if (current() && this.status === 'ready') this.acceptCamera(value, true); },
        progress: (loaded, total) => {
          if (!current() || parsed || !Number.isFinite(loaded) || !Number.isFinite(total) || total < 0 || loaded < total) return;
          try {
            parsed = true;
            publishParsedView();
            if (current()) this.emit('lr-load', { format });
          } catch (error) {
            if (current()) this.fail('invalid', 'error', error);
          }
        },
        lost: reason => {
          if (!current()) return;
          if (reason === 'context-lost') {
            if (contextLost) return;
            contextLost = true;
            this.status = 'context-lost';
            this.message = 'contextLost';
            this.emit('lr-engine-fallback', { from: 'webgl', to: 'list', reason });
          } else this.fail('invalid', 'error');
        },
        rendering: info => { if (current()) this.software = info.software; },
        restored: () => {
          if (!current() || !contextLost) return;
          try {
            contextLost = false;
            this.message = '';
            if (parsed) publishParsedView(); else this.status = 'loading';
            this.lastStyle = undefined;
            this.lastViewportWidth = -1;
            this.lastViewportHeight = -1;
            if (current()) this.refreshEngine(true);
          } catch (error) {
            if (current()) this.fail('invalid', 'error', error);
          }
        },
      }, { fitOnLoad: false });
      if (!current()) {
        if (this.engine === engine) { this.engine = undefined; engine.dispose(); }
        return;
      }
      // The canvas is decorative and must stay unfocusable: a tabindex would let a pointer press move
      // focus onto it, where the camera surface's key handler never sees the key.
      container.querySelectorAll('canvas').forEach(canvas => { canvas.setAttribute('aria-hidden', 'true'); canvas.removeAttribute('tabindex'); });
      if (this.authoredCamera && this.camera) engine.setCamera(this.camera);
      if (!current()) return;
      this.watchEnvironment(current);
      this.refreshEngine(true);
      if (!current()) return;
      if (supportsAsyncModelData(engine)) {
        await engine.setDataAsync({ bytes, format }, generation, { signal: controller.signal });
        if (!current()) return;
      } else engine.setData({ bytes, format }, generation);
    } catch (error) {
      if (!candidate) disposeCandidate();
      if (!current()) return;
      const reason = engine3dFailureReason(error);
      this.fail(isResourceLimitError(error) ? 'tooLarge' : reason === 'unsupported' ? 'engineUnsupported' : 'invalid', reason, error);
    }
  }

  private applyEngineStyle(engine: Engine3dInstance): void {
    const style = resolveEngineStyle(this, { palette: ['--lr-color-brand'] });
    if (style === this.lastStyle) return;
    this.lastStyle = style;
    engine.setStyle(style);
  }

  private scheduleRefresh(restyle: boolean): void {
    this.pendingRestyle ||= restyle;
    if (this.refreshFrame.pending) return;
    this.refreshFrame.schedule(() => {
      const shouldRestyle = this.pendingRestyle;
      this.pendingRestyle = false;
      this.refreshEngine(shouldRestyle);
    });
  }

  private refreshEngine(restyle: boolean): void {
    const engine = this.engine;
    const generation = this.generation;
    if (!engine || !this.isConnected) return;
    try {
      if (restyle) this.applyEngineStyle(engine);
      if (generation !== this.generation) return;
      const box = this.viewport?.getBoundingClientRect();
      if (box) {
        const width = Math.max(1, box.width);
        const height = Math.max(1, box.height);
        if (width !== this.lastViewportWidth || height !== this.lastViewportHeight) {
          this.lastViewportWidth = width;
          this.lastViewportHeight = height;
          engine.resize(width, height);
        }
      }
    } catch (error) {
      if (generation === this.generation) this.fail('invalid', 'error', error);
    }
  }

  private stopWatchingEnvironment(): void {
    this.refreshFrame.cancel();
    this.pendingRestyle = false;
    this.resizeObserver.clear();
    for (const cleanup of this.mediaCleanup) cleanup();
    this.mediaCleanup = [];
  }

  private watchEnvironment(current: () => boolean): void {
    const viewport = this.viewport;
    if (!viewport) return;
    const refresh = () => { if (current()) this.scheduleRefresh(true); };
    this.resizeObserver.observe(viewport);
    // Theme attributes and the style media queries only, never every ancestor attribute.
    this.mediaCleanup.push(watchEngineStyle(this, refresh));
  }

  private acceptCamera(value: unknown, emit: boolean): void {
    let next: LyraModelCamera;
    try { next = snapshotModelCamera(value); } catch { return; }
    const old = this._camera;
    this._camera = next;
    this.requestUpdate('camera', old);
    if (emit) {
      this.authoredCamera = true;
      this.emit('lr-camera-change', { camera: next });
    }
  }

  /** Fits the current model without emitting a camera change. Does nothing until a model is ready. */
  fit(): void {
    if (this.engine && this.status === 'ready') {
      const generation = this.generation;
      try {
        const camera = this.engine.fit?.();
        if (generation === this.generation && this.status === 'ready') this.acceptCamera(camera, false);
      } catch (error) {
        if (generation === this.generation) this.fail('invalid', 'error', error);
      }
    }
  }

  /** Retries the current source, and the optional companion, after a failure. */
  retry(): void {
    this.retire();
    this.scheduleAfterUpdate(() => { void this.load(); });
  }

  private move(action: ModelAction): void {
    if (!this.engine || this.status !== 'ready') return;
    if (action === 'fit') {
      const generation = this.generation;
      this.fit();
      if (generation === this.generation && this.status === 'ready' && this.camera) this.emit('lr-camera-change', { camera: this.camera });
      return;
    }
    const current = this.camera ?? DEFAULT_MODEL_CAMERA;
    const horizontal = this.effectiveDirection === 'rtl' ? -1 : 1;
    const next = snapshotModelCamera({
      ...current,
      yaw: current.yaw + (action === 'left' ? -0.1 * horizontal : action === 'right' ? 0.1 * horizontal : 0),
      pitch: current.pitch + (action === 'up' ? 0.1 : action === 'down' ? -0.1 : 0),
      distance: current.distance * (action === 'in' ? 0.8 : action === 'out' ? 1.25 : 1),
    });
    const generation = this.generation;
    try {
      this.engine.setCamera(next);
      if (generation === this.generation && this.status === 'ready') this.acceptCamera(next, true);
    } catch (error) {
      if (generation === this.generation) this.fail('invalid', 'error', error);
    }
  }

  private keydown(event: KeyboardEvent): void {
    if (shouldIgnoreNavigationKey(event) || event.currentTarget !== event.target || isInertInComposedTree(this)) return;
    const action = Object.hasOwn(KEY_ACTIONS, event.key) ? KEY_ACTIONS[event.key] : undefined;
    if (!action || this.status !== 'ready') return;
    event.preventDefault();
    this.move(action);
  }

  private statusText(): string {
    switch (this.message) {
      case 'tooLarge': return this.localize('documentPreviewResourceTooLarge');
      case 'urlNotAllowed': return this.localize('documentPreviewUrlNotAllowed');
      case 'unsupportedFormat': return this.localize('modelViewerUnsupportedFormat');
      case 'invalid': return this.localize('modelViewerInvalid');
      case 'engineUnsupported': return this.localize('engine3dUnsupported');
      case 'engineUnavailable': return this.localize('engine3dUnavailable');
      case 'contextLost': return this.localize('engine3dContextLost');
      default: break;
    }
    if (this.status === 'ready') return this.localize('modelViewerReady');
    if (this.status === 'empty') return this.localize('modelViewerEmpty');
    if (this.status === 'loading') {
      if (this.total === null) return this.localize('loadingDocument');
      const number = getPlainNumberFormat(this.effectiveLocale);
      return this.localize('modelViewerProgress', undefined, { loaded: number.format(this.loaded), total: number.format(this.total) });
    }
    return this.localize('documentPreviewEmpty', undefined, { type: this.localize('modelViewerLabel') });
  }

  override render() {
    const label = viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('modelViewerLabel'));
    const role = viewerSemanticRole(this, 'region');
    const ready = this.status === 'ready';
    const href = !this.suppressDownload && this.src.length <= MODEL_SOURCE_MAX_BYTES ? safeDownloadHref(this.src, this.ownerDocument?.defaultView?.URL ?? URL) : null;
    const controls: ReadonlyArray<readonly [ModelAction, string]> = [
      ['left', this.localize('modelViewerRotateLeft')],
      ['right', this.localize('modelViewerRotateRight')],
      ['up', this.localize('modelViewerRotateUp')],
      ['down', this.localize('modelViewerRotateDown')],
      ['in', this.localize('zoomIn')],
      ['out', this.localize('zoomOut')],
      ['fit', this.localize('modelViewerFit')],
    ];
    return html`<section part="base" tabindex="-1" role=${role ?? nothing} aria-label=${label ?? nothing}>
      <div part="viewport" role="group" aria-label=${this.localize('modelViewerViewport')} aria-busy=${String(this.status === 'loading')} tabindex=${ready ? '0' : '-1'} ?data-ready=${ready} ?hidden=${this.status === 'idle' || this.status === 'empty' || this.status === 'error'} @keydown=${this.keydown}></div>
      <div part="toolbar">${controls.map(([action, label]) => html`<button part="control" type="button" ?disabled=${!ready} @click=${() => this.move(action)}>${label}</button>`)}</div>
      <p part="instructions">${this.localize('modelViewerInstructions')}</p>
      <p part="alternative">${normalizeLabel(this.alt) ?? this.localize('modelViewerAlternative')}</p><slot></slot>
      ${this.status === 'error' || this.status === 'context-lost' ? html`<p part="error">${this.statusText()}</p>` : html`<p part="status">${this.statusText()}</p>`}
      ${this.software ? html`<p part="status">${this.localize('engine3dSoftwareRendering')}</p>` : nothing}
      <div part="footer" ?hidden=${!href && this.status !== 'error'}>${href ? html`<a part="download" href=${href} download=${this.name} target=${ifDefined(this.target || undefined)} rel=${ifDefined(resolveGuardedRel(this.rel, this.target))}>${this.localize('download')}</a>` : nothing}${this.status === 'error' ? html`<button part="control" type="button" @click=${this.retry}>${this.localize('retry')}</button>` : nothing}</div>
    </section>`;
  }
}

export interface LyraModelViewerEventMap {
  'lr-load': CustomEvent<{ readonly format: LyraModelFormat }>;
  'lr-render-error': CustomEvent<{ readonly error: unknown }>;
  'lr-camera-change': CustomEvent<{ readonly camera: LyraModelCamera }>;
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
}

declare global { interface HTMLElementTagNameMap { 'lr-model-viewer': LyraModelViewer } }
