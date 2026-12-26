import { markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { finiteRange } from '../../../internal/numbers.js';
import { snapshotCenter, sameCenterValue } from './map-camera-controller.js';
import { isRuntimeArray, normalizeMapLegendGradient } from './map-descriptor-values.js';
import type { LyraMapStyleSpecification } from './map-empty-style.js';
import type { MapSession } from './map-engine-session.js';
import type { MapHoverReadout } from './map-hover-readout.js';
import {
  EMPTY_HIDDEN_CATEGORIES,
  normalizeMapHiddenCategories,
  normalizeMapLegend,
  normalizeMapLegendGradientTicks,
} from './map-legend-model.js';
import { admitMapTerrain, normalizeMapProjection } from './map-readers.js';
import { projectTrackPlaybackPaint } from './map-track-playback.js';
import type {
  LyraMapAnchorCloseAppearance,
  LyraMapDrawingCompleteBehavior,
  LyraMapDrawingFinishBehavior,
  LyraMapHoverReadoutDetail,
  LyraMapHoverReadoutFormatter,
  LyraMapLegendClearance,
  LyraMapLegendControlRole,
  LyraMapLegendEntry,
  LyraMapLegendFlow,
  LyraMapLegendGradientTick,
  LyraMapLegendPlacement,
  LyraMapLegendProjection,
  LyraMapPlaybackPaint,
  LyraMapProjection,
  LyraMapScene,
  LyraMapTerrain,
} from './map-types.js';
import {
  ANCHOR_CLOSE_APPEARANCE,
  applyReflectedMapProperty,
  assignMapPlaybackPaint,
  assignMapSceneValue,
  attachMapHoverReadout,
  createMapStyleSnapshot,
  DRAWING_COMPLETE_BEHAVIOR,
  DRAWING_FINISH_BEHAVIOR,
  EMPTY_GRADIENT_TICKS_STATE,
  EMPTY_LEGEND_GRADIENT,
  EMPTY_LEGEND_STATE,
  LEGEND_CLEARANCE,
  LEGEND_CONTROL_ROLE,
  LEGEND_FLOW,
  LEGEND_PLACEMENT,
  type MapViewStateHost,
} from './map-view-state.js';

export type MapHostElement = HTMLElement & MapViewStateHost;

/**
 * Owns `<lr-map>` snapshot properties, reflected enum backing fields, and setter/session
 * synchronization helpers so the element class stays focused on its public API surface.
 */
export class MapHostPropertyStore {
  hoverFormatter?: LyraMapHoverReadoutFormatter;
  hoverReadout?: MapHoverReadout<LyraMapHoverReadoutDetail>;
  projection?: LyraMapProjection;
  terrain?: LyraMapTerrain | null;
  anchorCloseAppearance: LyraMapAnchorCloseAppearance = 'text';
  legendControlRole: LyraMapLegendControlRole = 'button';
  legendPlacement: LyraMapLegendPlacement = 'bottom-start';
  legendClearance: LyraMapLegendClearance = 'row';
  legendFlow: LyraMapLegendFlow = 'row';
  legendOpen = true;
  trackRate = 1;
  pickMode = false;
  drawingCompleteBehavior: LyraMapDrawingCompleteBehavior = 'clear';
  drawingFinishBehavior: LyraMapDrawingFinishBehavior = 'clear';

  readonly #mapStyle: ReturnType<typeof createMapStyleSnapshot>;
  readonly #mapStyleDark: ReturnType<typeof createMapStyleSnapshot>;
  readonly #legend = new SnapshotProperty(EMPTY_LEGEND_STATE, (value) => normalizeMapLegend(value));
  readonly #legendGradient = new SnapshotProperty(EMPTY_LEGEND_GRADIENT, (value) =>
    normalizeMapLegendGradient(value),
  );
  readonly #legendGradientTicks = new SnapshotProperty(EMPTY_GRADIENT_TICKS_STATE, (value) => ({
    ticks: normalizeMapLegendGradientTicks(value),
    assigned: isRuntimeArray(value),
  }));
  readonly #hiddenCategories = new SnapshotProperty(EMPTY_HIDDEN_CATEGORIES, (value) =>
    normalizeMapHiddenCategories(value),
  );

  constructor(
    private readonly host: MapHostElement,
    private readonly getSession: () => MapSession,
    private readonly bumpHoverReadoutRevision: () => void,
  ) {
    this.#mapStyle = createMapStyleSnapshot(host);
    this.#mapStyleDark = createMapStyleSnapshot(host);
  }

  setScene(value: LyraMapScene | undefined): void {
    assignMapSceneValue(this.host, this.getSession().scene, value);
  }

  setHoverReadoutFormatter(value: LyraMapHoverReadoutFormatter | undefined): void {
    const previous = this.hoverFormatter;
    const formatter = typeof value === 'function' ? value : undefined;
    if (previous === formatter) return;
    this.hoverFormatter = formatter;
    this.hoverReadout?.clear();
    if (formatter) {
      attachMapHoverReadout(
        this.host,
        this.getSession(),
        () => Boolean(this.hoverFormatter),
        () => this.hoverReadout,
        (readout) => {
          this.hoverReadout = readout;
        },
        this.bumpHoverReadoutRevision,
      );
    }
    this.host.requestUpdate('hoverReadoutFormatter', previous);
  }

  setProjection(value: LyraMapProjection | undefined): void {
    markVetoGuardWrite(this.getSession().controls.projectionGuard);
    const old = this.projection;
    this.projection = normalizeMapProjection(value);
    this.host.requestUpdate('projection', old);
  }

  setTerrain(value: LyraMapTerrain | null | undefined): void {
    const { controls } = this.getSession();
    markVetoGuardWrite(controls.terrainGuard);
    const old = this.terrain;
    try {
      this.terrain = admitMapTerrain(value);
      controls.terrainInvalid = false;
    } catch {
      this.terrain = undefined;
      controls.terrainInvalid = true;
    }
    this.host.requestUpdate('terrain', old);
  }

  setCenter(value: readonly [number, number]): void {
    const { camera } = this.getSession();
    if (camera.hasAssignedCenter && sameCenterValue(value, camera.assignedCenter)) return;
    camera.hasAssignedCenter = true;
    camera.assignedCenter = snapshotCenter(value);
    camera._center = value;
  }

  setAnchorCloseAppearance(next: LyraMapAnchorCloseAppearance): void {
    applyReflectedMapProperty(
      this.host,
      ANCHOR_CLOSE_APPEARANCE,
      'anchor-close-appearance',
      'anchorCloseAppearance',
      this.anchorCloseAppearance,
      next,
      (v) => {
        this.anchorCloseAppearance = v;
      },
    );
  }

  get mapStyle(): Readonly<LyraMapStyleSpecification> | string | undefined {
    return this.#mapStyle.read();
  }
  setMapStyle(value: Readonly<LyraMapStyleSpecification> | string | undefined): void {
    if (this.#mapStyle.assign(this.host, 'mapStyle', value)) this.getSession().engine.selectBasemap();
  }

  get mapStyleDark(): Readonly<LyraMapStyleSpecification> | string | undefined {
    return this.#mapStyleDark.read();
  }
  setMapStyleDark(value: Readonly<LyraMapStyleSpecification> | string | undefined): void {
    if (this.#mapStyleDark.assign(this.host, 'mapStyleDark', value)) {
      this.getSession().engine.selectBasemap();
    }
  }

  get legend(): readonly LyraMapLegendEntry[] {
    return this.#legend.read().entries;
  }
  setLegend(value: readonly LyraMapLegendEntry[]): void {
    if (value === this.#legend.read().entries) {
      this.#legend.assign(this.host, 'legend', this.#legend.read());
      return;
    }
    if (this.#legend.assign(this.host, 'legend', value)) {
      this.getSession().legend.grouped = this.#legend.read().grouped;
    }
  }

  get legendProjection(): LyraMapLegendProjection {
    return this.#legend.read().projection;
  }

  get legendGradient(): readonly (readonly [number, string])[] {
    return this.#legendGradient.read();
  }
  setLegendGradient(value: readonly (readonly [number, string])[]): void {
    this.#legendGradient.assign(this.host, 'legendGradient', value);
  }

  get legendGradientTicks(): readonly LyraMapLegendGradientTick[] {
    return this.#legendGradientTicks.read().ticks;
  }
  setLegendGradientTicks(value: readonly (number | LyraMapLegendGradientTick)[]): void {
    if (this.#legendGradientTicks.assign(this.host, 'legendGradientTicks', value)) {
      this.getSession().view._legendGradientTicksAssigned = this.#legendGradientTicks.read().assigned;
    }
  }

  setLegendControlRole(next: LyraMapLegendControlRole): void {
    applyReflectedMapProperty(
      this.host,
      LEGEND_CONTROL_ROLE,
      'legend-control-role',
      'legendControlRole',
      this.legendControlRole,
      next,
      (v) => {
        this.legendControlRole = v;
      },
    );
  }

  setLegendPlacement(next: LyraMapLegendPlacement): void {
    applyReflectedMapProperty(
      this.host,
      LEGEND_PLACEMENT,
      'legend-placement',
      'legendPlacement',
      this.legendPlacement,
      next,
      (v) => {
        this.legendPlacement = v;
      },
    );
  }

  setLegendClearance(next: LyraMapLegendClearance): void {
    applyReflectedMapProperty(
      this.host,
      LEGEND_CLEARANCE,
      'legend-clearance',
      'legendClearance',
      this.legendClearance,
      next,
      (v) => {
        this.legendClearance = v;
      },
    );
  }

  setLegendFlow(next: LyraMapLegendFlow): void {
    applyReflectedMapProperty(
      this.host,
      LEGEND_FLOW,
      'legend-flow',
      'legendFlow',
      this.legendFlow,
      next,
      (v) => {
        this.legendFlow = v;
      },
    );
  }

  setLegendOpen(value: boolean): void {
    markVetoGuardWrite(this.getSession().legend.openGuard);
    const previous = this.legendOpen;
    this.legendOpen = value;
    this.host.requestUpdate('legendOpen', previous);
  }

  get hiddenCategories(): readonly string[] {
    return this.#hiddenCategories.read();
  }
  setHiddenCategories(value: readonly string[]): void {
    markVetoGuardWrite(this.getSession().legend.categoriesGuard);
    this.#hiddenCategories.assign(this.host, 'hiddenCategories', value);
  }

  setPlaybackSpeed(value: number): void {
    const previous = this.trackRate;
    this.trackRate = finiteRange(value, 1, 1 / 16, 64);
    this.getSession().playback.player?.setRate(this.trackRate);
    this.host.requestUpdate('playbackSpeed', previous);
  }

  setPlaybackPaint(value: LyraMapPlaybackPaint | undefined): void {
    assignMapPlaybackPaint(this.host, this.getSession().playback, projectTrackPlaybackPaint, value);
  }

  setPickMode(value: boolean): void {
    markVetoGuardWrite(this.getSession().pointer.pickGuard);
    const previous = this.pickMode;
    this.pickMode = value;
    this.host.requestUpdate('pickMode', previous);
  }

  setDrawingCompleteBehavior(next: LyraMapDrawingCompleteBehavior): void {
    applyReflectedMapProperty(
      this.host,
      DRAWING_COMPLETE_BEHAVIOR,
      'drawing-complete-behavior',
      'drawingCompleteBehavior',
      this.drawingCompleteBehavior,
      next,
      (v) => {
        this.drawingCompleteBehavior = v;
      },
    );
  }

  setDrawingFinishBehavior(next: LyraMapDrawingFinishBehavior): void {
    applyReflectedMapProperty(
      this.host,
      DRAWING_FINISH_BEHAVIOR,
      'drawing-finish-behavior',
      'drawingFinishBehavior',
      this.drawingFinishBehavior,
      next,
      (v) => {
        this.drawingFinishBehavior = v;
      },
    );
  }
}
