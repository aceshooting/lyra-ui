import { Announcer } from '../../../internal/announcer.js';
import type {
  MapDrawingError,
  LyraMapDrawingSnapshot,
  LyraMapDrawingCancelReason,
  LyraMapDrawingCancelDetail,
} from './map-drawing.js';
import { loadMapDrawingRuntime } from './map-feature-loader.js';
import type { MapHost, MapServices } from './map-session-context.js';

type MapDrawingController = InstanceType<NonNullable<typeof loadMapDrawingRuntime.loaded>['MapDrawingController']>;

const NO_DRAWING_WORK: Promise<void> = Promise.resolve();

declare module './map-session-context.js' {
  interface MapServices { readonly drawing: MapDrawingSession; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'updating' | 'drawing' | 'model' | 'paint' | 'pointer' | 'readiness' | 'resources' | 'trackFeatureLoad'
  | 'view'>;

export class MapDrawingSession {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  readonly announcers: Announcer[] = [0, 1].map(() => new Announcer({
    onFlush: (text) => { this.session.view.announcements.announcePolite(text); },
  }));

  private get ownerDocument(): Document {
    return this.host.ownerDocument;
  }

  bindTimerHost(): void {
    const timerHost = this.ownerDocument.defaultView ?? undefined;
    for (const announcer of this.announcers) announcer.setTimerHost(timerHost);
  }

  releaseTimerHost(): void {
    for (const announcer of this.announcers) announcer.setTimerHost(undefined);
  }

  progressState: [string | undefined, string | undefined] = [undefined, undefined];
  controller?: MapDrawingController;
  load?: 'loading' | 'failed';
  /** `editDrawing()` waits for the code; it needs no armed mode. */
  editRequested = false;
  suppressDrawingClick = false;
  resetting = false;
  epoch = 0;
  get pending(): boolean { return this.controller?.pending === true; }
  get pendingWork(): Promise<void> { return this.controller?.work ?? NO_DRAWING_WORK; }

  announceProgress(): void {
    const runtime = loadMapDrawingRuntime.loaded;
    if (runtime) {
      runtime.announceDrawingProgress(this, this.session, this.host);
      return;
    }
    if (this.progressState[0] !== undefined) {
      this.progressState = [undefined, undefined];
      for (const announcer of this.announcers) announcer.cancel();
    }
  }

  configRevision = 0;
  configApplying = 0;
  configApplied = 0;

  actionAllowed(): boolean {
    return this.host.isConnected && !!this.session.map && this.session.styleLoaded && !this.session.resources.preparingFeatures &&
      this.configRevision === this.configApplied && !this.session.pointer.blocked();
  }

  cancel(reason: LyraMapDrawingCancelReason, keepMode = false, armedMode = this.host.drawMode): boolean {
    this.editRequested = false;
    const { view } = this.session;
    const drawing = this.controller;
    if (drawing) return drawing.cancel(reason, keepMode, armedMode);
    if (!this.modeArmed(armedMode)) return false;
    view.drawingIssue = undefined;
    if (!keepMode && !(reason === 'cancel' && this.host.drawingSticky)) this.resetMode();
    this.epoch++; this.session.pointer.syncCursor();
    view.emit('lr-map-draw-cancel', Object.freeze({ mode: armedMode, phase: 'cancelled', vertices: Object.freeze([]), reason } satisfies LyraMapDrawingCancelDetail));
    return true;
  }

  private modeArmed(mode = this.host.drawMode): mode is 'line' | 'polygon' {
    return mode === 'line' || mode === 'polygon';
  }

  resetMode(): void {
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
    if (this.modeArmed()) this.runtime()?.sync();
  }

  runtime(): MapDrawingController | undefined {
    if (this.controller) return this.controller;
    const runtime = loadMapDrawingRuntime.loaded;
    if (runtime) return this.controller = runtime.createDrawingController(this, this.session, this.host);
    if (this.load) return undefined;
    this.load = 'loading';
    this.session.trackFeatureLoad(this.session.pendingLoads.observeSettled(
      loadMapDrawingRuntime(),
      () => {
        this.load = undefined;
        if (this.host.isConnected) this.sync();
      },
      () => {
        const wanted = this.host.isConnected && !this.host.pickMode && !this.session.pointer.blocked() && (this.editRequested || this.modeArmed());
        this.editRequested = false;
        // A failure that nobody waits for is tried again by the next use.
        this.load = wanted ? 'failed' : undefined;
        if (wanted) this.showError();
      },
      () => { if (this.load === 'loading') this.load = undefined; },
    ));
    return undefined;
  }

  showError(error?: MapDrawingError): void {
    const { view } = this.session;
    view.drawingIssue = error ?? 'inactive';
    view.announcements.announceAssertive(this.errorMessage());
  }

  errorMessage(): string {
    const runtime = loadMapDrawingRuntime.loaded;
    if (runtime) return runtime.drawingErrorMessage(this.session, this.host, this.controller);
    return this.session.view.localize(this.session.view.drawingIssue === 'inactive' ? 'mapDrawingUnavailable' : 'mapDrawingInvalidGeometry');
  }

  drawMapCenter = (): void => { this.controller?.addCenter(); };

  summary(snapshot: LyraMapDrawingSnapshot | undefined): string | undefined {
    return loadMapDrawingRuntime.loaded?.drawingSummary(this.session, snapshot);
  }

  labelText(kind: 'segment' | 'closing' | 'area' | 'length', value: number): string {
    return loadMapDrawingRuntime.loaded?.drawingLabelText(this.session, kind, value) ?? '';
  }
}
