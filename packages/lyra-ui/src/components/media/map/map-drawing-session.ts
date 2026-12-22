import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { Announcer } from '../../../internal/announcer.js';
import type {
  MapDrawingError,
  LyraMapDrawingSnapshot,
  LyraMapDrawingCancelReason,
  LyraMapDrawingCancelDetail,
} from './map-drawing.js';
import type { MapDrawingController, MapDrawingHost } from './map-drawing-controller.js';
import { loadMapDrawingRuntime } from './map-feature-loader.js';
import { resolvedLayerColor } from './map-paint-color.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { DRAWING_COLOR_TOKEN } from './map-layer-paint.js';

/** The settled temporary-resource work of an element whose drawing runtime is not loaded. */
const NO_DRAWING_WORK: Promise<void> = Promise.resolve();

declare module './map-session-context.js' {
  interface MapServices { readonly drawing: MapDrawingSession; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'updating' | 'model' | 'paint' | 'pointer' | 'readiness' | 'resources' | 'trackFeatureLoad'
  | 'view'>;

export class MapDrawingSession {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Coalesced polite progress for the drawing controls: the vertex count and the measured total
   *  are separate messages, so each keeps its own throttle window while a vertex is dragged. */
  readonly announcers = [0, 1].map(() => new Announcer({
    onFlush: (text) => { this.session.view.announcements.announcePolite(text); },
  }));

  private get ownerDocument(): Document {
    return this.host.ownerDocument;
  }

  /** Binds the drawing announcers' timers to the host's current owner window, or releases any
   *  retained window when adopted into a viewless document. */
  bindTimerHost(): void {
    const timerHost = this.ownerDocument.defaultView ?? undefined;
    for (const announcer of this.announcers) announcer.setTimerHost(timerHost);
  }

  /** Cancels pending progress announcements and releases any retained owner window. */
  releaseTimerHost(): void {
    for (const announcer of this.announcers) announcer.setTimerHost(undefined);
  }
  /** Last observed vertex count and vertex signature; `undefined` while no drawing controls render.
   *  State, not text, so a strings or locale change alone never re-announces. */
  progressState: [string | undefined, string | undefined] = [undefined, undefined];
  /** Sessions, editing and temporary resources, once the drawing runtime has loaded. */
  controller?: MapDrawingController;
  /** `loading` while the drawing runtime imports; `failed` until drawing is requested again. */
  load?: 'loading' | 'failed';
  suppressDrawingClick = false;
  resetting = false;
  /** Advances when a drawing or armed mode ends; an image export in progress is tied to it. */
  epoch = 0;
  get pending(): boolean { return this.controller?.pending === true; }
  get pendingWork(): Promise<void> { return this.controller?.work ?? NO_DRAWING_WORK; }

  /** Speaks vertex-count and measured-total changes after the drawing controls first render; the
   *  first observation of a session is silent. */
  announceProgress(): void {
    const { view } = this.session;
    const drawing = this.controller;
    const shown = (this.host.drawMode === 'line' || this.host.drawMode === 'polygon' || drawing?.editing === true)
      && !this.host.pickMode && !view.failure && !view.loading;
    const vertices = drawing?.snapshot?.vertices ?? [];
    const next: [string | undefined, string | undefined] = shown
      ? [String(vertices.length), JSON.stringify(vertices)]
      : [undefined, undefined];
    const [count, signature] = this.progressState;
    this.progressState = next;
    if (!shown) {
      // A trailing debounced count or total must not speak after the session it described ended.
      if (count !== undefined) for (const announcer of this.announcers) announcer.cancel();
      return;
    }
    if (count !== undefined && count !== next[0]) {
      this.announcers[0]!.announce(view.localize('mapDrawingVertices', undefined, {
        count: view.formatLocaleNumber(vertices.length),
      }));
    }
    const summary = this.host.drawingMeasurements ? this.summary(drawing?.snapshot) : undefined;
    if (summary && signature !== undefined && signature !== next[1]) this.announcers[1]!.announce(summary);
  }

  configRevision = 0;
  configApplying = 0;
  configApplied = 0;

  #actionAllowed(): boolean {
    return this.host.isConnected && !!this.session.map && this.session.styleLoaded && !this.session.resources.preparingFeatures &&
      this.configRevision === this.configApplied && !this.session.pointer.blocked();
  }

  cancel(reason: LyraMapDrawingCancelReason, keepMode = false, armedMode = this.host.drawMode): boolean {
    const { view } = this.session;
    const drawing = this.controller;
    if (drawing) return drawing.cancel(reason, keepMode, armedMode);
    // Before the runtime loads, an armed mode has no session, gesture lease or resources to retire.
    if (armedMode !== 'line' && armedMode !== 'polygon') return false;
    view.drawingIssue = undefined;
    if (!keepMode && !(reason === 'cancel' && this.host.drawingSticky)) this.#resetMode();
    this.epoch++; this.session.pointer.syncCursor();
    view.emit('lr-map-draw-cancel', Object.freeze({ mode: armedMode, phase: 'cancelled', vertices: Object.freeze([]), reason } satisfies LyraMapDrawingCancelDetail));
    return true;
  }

  #resetMode(): void {
    this.resetting = true;
    try { this.host.drawMode = 'none'; } finally { this.resetting = false; }
  }

  sync(): void {
    if (this.session.updating) {
      this.session.view.scheduleAfterUpdate(() => this.sync(), 'map-sync-drawing');
      return;
    }
    const drawing = this.controller;
    if (drawing) { drawing.sync(); return; }
    if (this.host.pickMode) { this.cancel('pick-mode'); return; }
    if (this.session.pointer.blocked()) { this.cancel('disabled'); return; }
    if (this.host.drawMode === 'line' || this.host.drawMode === 'polygon') this.runtime()?.sync();
  }

  /** The drawing controller. Without its runtime, starts loading it once and returns undefined;
   * a failed load is retried only when drawing is requested again. */
  runtime(): MapDrawingController | undefined {
    if (this.controller) return this.controller;
    const runtime = loadMapDrawingRuntime.loaded;
    if (runtime) return this.controller = new runtime.MapDrawingController(this.#drawingHost());
    if (this.load) return undefined;
    this.load = 'loading';
    this.session.trackFeatureLoad(this.session.pendingLoads.observeSettled(
      loadMapDrawingRuntime(),
      () => {
        this.load = undefined;
        if (this.host.isConnected) this.sync();
      },
      () => {
        this.load = 'failed';
        if (this.host.isConnected) this.showError();
      },
      () => { if (this.load === 'loading') this.load = undefined; },
    ));
    return undefined;
  }

  #drawingHost(): MapDrawingHost {
    const session = this.session;
    const { view, pointer, readiness, paint } = session;
    return {
      element: this.host,
      basemap: () => view.activeMapStyle,
      map: () => session.map,
      styleLoaded: () => session.styleLoaded,
      generations: () => [session.styleGeneration, session.connection],
      usable: () => !view.loading && !view.failure,
      epoch: () => this.epoch,
      advanceEpoch: () => { this.epoch++; },
      actionAllowed: () => this.#actionAllowed(),
      interactionAllowed: () => pointer.allowed(),
      interactionBlocked: () => pointer.blocked(),
      updateActive: () => session.updating,
      afterUpdate: (callback, key) => { view.scheduleAfterUpdate(callback, key); },
      emit: (type: 'lr-map-draw-start' | 'lr-map-draw-change' | 'lr-map-draw-complete', state) => { view.emit(type, state); },
      emitCancel: detail => { view.emit('lr-map-draw-cancel', detail); },
      emitVertexEnd: detail => { view.emit('lr-map-draw-vertex-end', detail); },
      showError: error => { this.showError(error); },
      clearError: () => { view.drawingIssue = undefined; },
      resetMode: () => { this.#resetMode(); },
      overlays: () => session.model.ownedOverlayInput().overlays,
      rearm: mode => {
        this.resetting = true;
        try { this.host.drawMode = mode; } finally { this.resetting = false; }
      },
      suppressClick: () => { this.suppressDrawingClick = true; },
      syncCursor: () => { pointer.syncCursor(); },
      changed: () => { this.host.requestUpdate('drawingRevision', null); },
      invalidate: () => { readiness.invalidate(); },
      check: () => { readiness.check(); },
      fail: () => { readiness.fail(); },
      accentColor: () => resolvedLayerColor(this.host, `var(${DRAWING_COLOR_TOKEN})`, 'accent'),
      resolve: (value, property) => paint.drawingPaint[property] ?? paint.resolveStyleOverride(value, property),
    };
  }

  private showError(error?: MapDrawingError): void {
    const { view } = this.session;
    view.drawingIssue = error ?? 'inactive';
    view.announcements.announceAssertive(this.errorMessage());
  }

  errorMessage(): string {
    const { view } = this.session;
    switch (view.drawingIssue) {
      case 'invalid-coordinate': return view.localize('mapDrawingInvalidCoordinate');
      case 'duplicate-vertex': return view.localize('mapDrawingDuplicateVertex');
      case 'vertex-limit': return view.localize('mapDrawingVertexLimit', undefined, { count: view.formatLocaleNumber(512) });
      case 'empty':
      case 'too-few-vertices': return view.localize('mapDrawingTooFewVertices', undefined, {
        count: view.formatLocaleNumber((this.controller?.snapshot?.mode ?? this.host.drawMode) === 'polygon' ? 3 : 2),
      });
      case 'inactive': return view.localize('mapDrawingUnavailable');
      default: return view.localize('mapDrawingInvalidGeometry');
    }
  }

  drawMapCenter = (): void => { this.controller?.addCenter(); };

  /** A metric distance in the component locale: metres below 1 km, kilometres above. Below one
   *  metre, two significant digits keep a short non-zero segment from reading as `0 m`. */
  #formatDistance(metres: number): string {
    const { view } = this.session;
    return metres < 1000
      ? getNumberFormat(view.effectiveLocale, { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: chartValueFractionDigits(metres, 0, 2) }).format(metres)
      : getNumberFormat(view.effectiveLocale, { style: 'unit', unit: 'kilometer', unitDisplay: 'short', maximumFractionDigits: metres < 10_000 ? 2 : 1 }).format(metres / 1000);
  }

  /** A metric area in the component locale: square metres below 1 km², square kilometres above;
   *  below one square metre, two significant digits keep a small area from reading as `0`. */
  #formatArea(squareMetres: number): string {
    const { view } = this.session;
    return squareMetres < 1_000_000
      ? view.localize('mapSquareMeters', undefined, { value: getNumberFormat(view.effectiveLocale, { maximumFractionDigits: chartValueFractionDigits(squareMetres, 0, 2) }).format(squareMetres) })
      : view.localize('mapSquareKilometers', undefined, { value: getNumberFormat(view.effectiveLocale, { maximumFractionDigits: 2 }).format(squareMetres / 1_000_000) });
  }

  summary(snapshot: LyraMapDrawingSnapshot | undefined): string | undefined {
    const { view } = this.session;
    if (!snapshot || snapshot.vertices.length < 2) return undefined;
    const metrics = loadMapDrawingRuntime.loaded?.measureDrawing(snapshot.mode, snapshot.vertices);
    if (!metrics) return undefined;
    if (snapshot.mode === 'line') return view.localize('mapDrawingLength', undefined, { value: this.#formatDistance(metrics.length) });
    return metrics.area === undefined ? undefined : view.localize('mapDrawingArea', undefined, { value: this.#formatArea(metrics.area) });
  }

  labelText(kind: 'segment' | 'closing' | 'area' | 'length', value: number): string {
    const { view } = this.session;
    return kind === 'area' ? view.localize('mapDrawingArea', undefined, { value: this.#formatArea(value) })
      : kind === 'length' ? view.localize('mapDrawingLength', undefined, { value: this.#formatDistance(value) })
        : this.#formatDistance(value);
  }
}
