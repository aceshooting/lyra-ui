import { markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { finiteRange } from '../../../internal/numbers.js';
import { DEFAULT_MAP_CENTER, snapshotCenter, sameCenterValue } from './map-camera-controller.js';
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
  LyraMapHoverReadoutDetail,
  LyraMapHoverReadoutFormatter,
  LyraMapLegendEntry,
  LyraMapLegendGradientTick,
  LyraMapLegendProjection,
  LyraMapPlaybackPaint,
  LyraMapProjection,
  LyraMapScene,
  LyraMapTerrain,
} from './map-types.js';
import {
  assignMapPlaybackPaint,
  assignMapSceneValue,
  attachMapHoverReadout,
  createMapStyleSnapshot,
  EMPTY_GRADIENT_TICKS_STATE,
  EMPTY_LEGEND_GRADIENT,
  EMPTY_LEGEND_STATE,
  type MapViewStateHost,
} from './map-view-state.js';

export type MapHostElement = HTMLElement & MapViewStateHost;

/**
 * Owns `<lr-map>` snapshot properties and setter/session synchronization helpers so the element
 * class stays focused on its public API surface.
 */
export class MapHostPropertyStore {
  hoverFormatter?: LyraMapHoverReadoutFormatter;
  hoverReadout?: MapHoverReadout<LyraMapHoverReadoutDetail>;
  projection?: LyraMapProjection;
  terrain?: LyraMapTerrain | null;
  legendOpen = true;
  trackRate = 1;
  pickMode = false;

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
    this.ensureHoverReadout();
    this.host.requestUpdate('hoverReadoutFormatter', previous);
  }

  /** Loads the readout for a formatter that has none yet, also after a load that failed. */
  ensureHoverReadout(): void {
    if (!this.hoverFormatter) this.getSession().view.lazyParts.forget('hover-readout');
    if (!this.hoverFormatter || this.hoverReadout) return;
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

  setCenter(value: readonly [number, number] | null): void {
    const { camera } = this.getSession();
    if (camera.hasAssignedCenter && sameCenterValue(value, camera.assignedCenter)) return;
    camera.hasAssignedCenter = true;
    camera.assignedCenter = snapshotCenter(value);
    // Lit passes null on removal. Keep that distinct from an assigned [0, 0] after a pan.
    camera._center = value ?? DEFAULT_MAP_CENTER;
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
}
