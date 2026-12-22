import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { escapeHtml } from '../../../internal/escape-html.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { loadMapControl, type MapLibreMapCapability } from './map-loader.js';
import {
  normalizeMapControlOptions,
  type NormalizedMapControlOptions,
  type LyraMapControlPosition,
} from './map-control-options.js';
import type { MapControlLifecyclePeer, MapControlsLifecycle } from './map-controls-lifecycle.js';
import { MapSceneConfigurationController } from './map-scene-configuration-controller.js';
import { loadMapControlRuntime } from './map-feature-loader.js';
import { MapLayersControl, projectMapLayers } from './map-layers-control.js';
import type { LyraMapGeolocateDetail, LyraMapProjectionChangeDetail, LyraMapTerrainChangeDetail } from './map-types.js';
import type { MapControlIssue, MapHashIssue } from './map-view-state.js';
import type { MapHost, MapServices } from './map-session-context.js';

declare module './map-session-context.js' {
  interface MapServices { readonly controls: MapControlInstallation; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'library' | 'pendingLoads' | 'styleGeneration'
  | 'styleLoaded' | 'chrome' | 'controlsReadiness' | 'engine' | 'updating' | 'pointer'
  | 'readiness' | 'trackFeatureLoad' | 'view'>;

export class MapControlInstallation {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  readonly projectionGuard = new VetoWriteGuard();
  readonly terrainGuard = new VetoWriteGuard();
  terrainInvalid = false;

  sceneConfiguration?: MapSceneConfigurationController;
  sceneRequest = 0;
  sceneControlsRequestPending = false;
  syncSceneConfiguration(): void {
    const { host, session } = this;
    const { view, engine } = session;
    const map = session.map;
    if (!map || !session.styleLoaded || view.failure) return;
    if (!this.sceneConfiguration && host.projection === undefined && host.terrain === undefined && !this.terrainInvalid) return;
    this.sceneConfiguration ??= new MapSceneConfigurationController({
      changed: () => { session.readiness.check(); engine.flushMapLoad(); this.controlLifecycle?.refreshSceneControls(); },
      failed: () => { engine.failInitialization('initialization-failed'); },
    });
    const generation = session.styleGeneration, connection = session.connection, style = view.activeMapStyle, request = this.sceneRequest;
    this.sceneConfiguration.sync(map, generation,
      () => host.isConnected && session.map === map && session.styleGeneration === generation &&
        session.connection === connection && view.activeMapStyle === style && this.sceneRequest === request,
      host.projection, this.terrainInvalid ? {} : host.terrain);
  }
  #pendingSceneControlIssue = false;
  setSceneControlIssue(unavailable: boolean): void {
    const { view } = this.session;
    if (this.#pendingSceneControlIssue === unavailable) return;
    this.#pendingSceneControlIssue = unavailable;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.sceneControlIssue = this.#pendingSceneControlIssue; }, 'map-scene-control-feedback');
    else view.sceneControlIssue = unavailable;
  }
  #pendingControlIssue?: MapControlIssue;
  #pendingControlOutlines: readonly NormalizedMapControlOptions[] = [];

  setControlOutlines(outlines: readonly NormalizedMapControlOptions[]): void {
    const { view } = this.session;
    if (outlines.length === 0 && this.#pendingControlOutlines.length === 0) return;
    this.#pendingControlOutlines = outlines;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.controlOutlines = this.#pendingControlOutlines; }, 'map-control-outlines');
    else view.controlOutlines = outlines;
  }

  configurationMessage(issue: MapControlIssue | MapHashIssue): string {
    const { view } = this.session;
    switch (issue) {
      case 'mapHashConflict': return view.localize('mapHashConflict');
      case 'mapHashInvalid': return view.localize('mapHashInvalid');
      case 'mapControlUnavailable': return view.localize('mapControlUnavailable');
      case 'mapGeolocatePermissionDenied': return view.localize('mapGeolocatePermissionDenied');
      case 'mapGeolocatePositionUnavailable': return view.localize('mapGeolocatePositionUnavailable');
      case 'mapGeolocateTimeout': return view.localize('mapGeolocateTimeout');
      case 'mapGeolocateError': return view.localize('mapGeolocateError');
      case 'mapGeolocateOutOfBounds': return view.localize('mapGeolocateOutOfBounds');
    }
  }

  setControlIssue(issue: MapControlIssue | undefined): void {
    const { view } = this.session;
    this.#pendingControlIssue = issue;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.controlIssue = this.#pendingControlIssue; }, 'map-control-feedback');
    else view.controlIssue = issue;
  }

  /** Native control ownership, loaded once the engine first needs a control (attribution by default). */
  controlLifecycle?: MapControlsLifecycle;
  controlPeer?: { readonly map: MapLibreMapCapability; readonly adapter: MapControlLifecyclePeer };
  #layersControl?: { readonly control: MapLayersControl; readonly position: LyraMapControlPosition };
  layersConfig?: {
    readonly source: unknown;
    readonly label: string;
    readonly basemapLabel: string;
    readonly disabled: boolean;
  };

  removeLayersControl(): void {
    const installed = this.#layersControl;
    this.#layersControl = undefined;
    if (!installed) return;
    try { this.session.map?.removeControl?.(installed.control); } catch { /* Still release the control's DOM. */ }
    installed.control.onRemove();
  }

  syncLayersControl(): void {
    const { view } = this.session;
    const map = this.session.map;
    if (!map?.addControl || !map.removeControl) return;
    const source = isSafeNonArrayObject(this.host.controls)
      ? readOwnDataValue(this.host.controls, 'layers')
      : undefined;
    if (!source && !this.#layersControl) return;
    const label = view.localize('mapLayers'), basemapLabel = view.localize('mapBasemap');
    const disabled = view.interactionBlocked;
    const previous = this.layersConfig;
    if (previous && previous.source === source && previous.label === label && previous.basemapLabel === basemapLabel &&
        previous.disabled === disabled) return;
    this.layersConfig = { source, label, basemapLabel, disabled };
    const options = projectMapLayers(source, label, basemapLabel, disabled);
    if (!options || this.#layersControl?.position !== options.position) this.removeLayersControl();
    if (!options) return;
    const installed = this.#layersControl;
    if (installed) {
      installed.control.update(options);
      return;
    }
    const control = view.createLayersControl(detail => {
      if (this.host.isConnected && !this.session.pointer.blocked() && this.session.map === map && this.#layersControl?.control === control) {
        view.emit('lr-map-layer-change', detail);
      }
    });
    control.update(options);
    this.#layersControl = { control, position: options.position };
    try { map.addControl(control, options.position); }
    catch { this.removeLayersControl(); }
  }

  readonly scaleLabels = new Map<string, 'ft' | 'm' | 'km' | 'mi' | 'nm'>();

  scaleUnits() {
    const { view } = this.session;
    return { ft: view.localize('mapScaleFeet'), m: view.localize('mapScaleMeters'), km: view.localize('mapScaleKilometers'),
      mi: view.localize('mapScaleMiles'), nm: view.localize('mapScaleNauticalMiles') };
  }

  controlLocale(): Record<string, string> {
    const { view } = this.session;
    const units = this.scaleUnits();
    for (const native of ['ft', 'm', 'km', 'mi', 'nm'] as const) {
      this.scaleLabels.set(native, native);
      this.scaleLabels.set(units[native], native);
    }
    return {
      'GeolocateControl.FindMyLocation': view.localize('mapGeolocateFindLocation'),
      'GeolocateControl.LocationNotAvailable': view.localize('mapGeolocateUnavailable'),
      'ScaleControl.Feet': escapeHtml(units.ft),
      'ScaleControl.Meters': escapeHtml(units.m),
      'ScaleControl.Kilometers': escapeHtml(units.km),
      'ScaleControl.Miles': escapeHtml(units.mi),
      'ScaleControl.NauticalMiles': escapeHtml(units.nm),
    };
  }

  /** Owns default attribution as well as explicit controls, so live configuration cannot duplicate it. */
  syncControls(): void {
    const { host, session } = this;
    const { view, pointer, chrome } = session;
    const map = session.map;
    if (!map) return;
    this.syncLayersControl();
    const ready = session.controlsReadiness.begin();
    const input = host.controls, connection = session.connection;
    const projected = normalizeMapControlOptions(input);
    this.setSceneControlIssue(false);
    const wanted = new Map(projected.controls);
    const attribution = isSafeNonArrayObject(input) ? getOwnDataDescriptor(input, 'attribution') : MISSING_OWN_DATA_DESCRIPTOR;
    const defaultAttribution = attribution === MISSING_OWN_DATA_DESCRIPTOR ||
      (attribution !== UNSAFE_OWN_DATA_DESCRIPTOR && attribution.value === undefined);
    if (defaultAttribution || projected.diagnostics.some(issue => issue.kind === 'attribution')) wanted.set('attribution', normalizeMapControlOptions({ attribution: true }).controls.get('attribution')!);
    this.setControlIssue(projected.diagnostics.length ? 'mapControlUnavailable' : undefined);
    const current = () => ready.isCurrent() && host.isConnected && session.map === map && host.controls === input && session.connection === connection;
    // Explicitly requested controls keep their decorative outlines until installation settles.
    const requested = [...projected.controls.values()].sort((a, b) => a.order - b.order);
    this.setControlOutlines(this.controlLifecycle ? [] : requested);
    if (projected.diagnostics.length) ready.fail();
    if (typeof map.addControl !== 'function' || typeof map.removeControl !== 'function') {
      this.setControlOutlines([]);
      if (wanted.size === 0) ready.resolve();
      else ready.fail();
      return;
    }
    if (this.controlPeer?.map !== map) this.controlPeer = { map, adapter: {
      addControl: (control, position) => map.addControl!(control, position),
      removeControl: control => map.removeControl!(control),
      controlContainer: position => view.containerEl?.querySelector<HTMLElement>(`.maplibregl-ctrl-${position}`) ?? undefined,
    } };
    const peer = this.controlPeer.adapter;
    const run = ({ MapControlsLifecycle }: NonNullable<typeof loadMapControlRuntime.loaded>): Promise<void> => {
      if (!current()) return Promise.resolve();
      const lifecycle = this.controlLifecycle ??= new MapControlsLifecycle(kind => loadMapControl(kind, host.engine, session.library));
      const synchronized = lifecycle.sync(peer, wanted, {
      isCurrent: current,
      attribution: { map, document: host.ownerDocument },
      scene: {
        isCurrent: current,
        state: kind => ({ ready: session.styleLoaded && !view.failure,
          busy: !session.styleLoaded || this.sceneControlsRequestPending || this.sceneConfiguration?.pending === true,
          label: view.localize(kind === 'globe' ? 'mapGlobe' : 'mapTerrain') }),
        unavailable: (kind, unavailable) => { if (current() && kind === 'terrain') this.setSceneControlIssue(unavailable); },
      },
      onEvent: event => {
        if (!current()) return;
        if (event.kind === 'scene-action') {
          if (event.action.kind === 'globe') {
            const projection = event.action.pressed === true ? 'mercator' : 'globe';
            const detail = Object.freeze({ projection, source: 'control' } satisfies LyraMapProjectionChangeDetail);
            requestThenCommit({
              guard: this.projectionGuard, requestDetail: detail,
              emitRequest: (proposal, init: { cancelable: true }) => view.emit('lr-map-projection-change-request', proposal, init),
              commit: () => {
                if (!current() || pointer.blocked()) return;
                host.projection = projection;
                view.emit('lr-map-projection-change', detail);
              },
            });
          } else {
            const terrain = event.action.pressed === true ? null : event.action.terrain;
            if (terrain === undefined) return;
            const detail = Object.freeze({ terrain, source: 'control' } satisfies LyraMapTerrainChangeDetail);
            requestThenCommit({
              guard: this.terrainGuard, requestDetail: detail,
              emitRequest: (proposal, init: { cancelable: true }) => view.emit('lr-map-terrain-change-request', proposal, init),
              commit: () => {
                if (!current() || pointer.blocked()) return;
                host.terrain = terrain;
                view.emit('lr-map-terrain-change', detail);
              },
            });
          }
          return;
        }
        if (event.kind === 'geolocate-success') {
          if (this.#pendingControlIssue !== 'mapControlUnavailable') this.setControlIssue(undefined);
          if (event.lngLat && event.accuracy !== undefined) {
            view.emit('lr-map-geolocate', { lngLat: event.lngLat, accuracy: event.accuracy } satisfies LyraMapGeolocateDetail);
          }
          return;
        }
        const issue = event.kind === 'geolocate-out-of-bounds' ? 'mapGeolocateOutOfBounds'
          : event.code === 'permission-denied' ? 'mapGeolocatePermissionDenied'
          : event.code === 'position-unavailable' ? 'mapGeolocatePositionUnavailable'
          : event.code === 'timeout' ? 'mapGeolocateTimeout' : 'mapGeolocateError';
        this.setControlIssue(issue);
        view.announcements.announceAssertive(this.configurationMessage(issue));
        if (event.kind === 'geolocate-out-of-bounds') view.emit('lr-map-geolocate-out-of-bounds', { code: event.code });
        else view.emit('lr-map-geolocate-error', { code: event.code });
      },
      onFailure: failure => {
        if (!current()) return;
        ready.fail();
        this.setControlOutlines(this.#pendingControlOutlines.filter(outline => outline.kind !== failure.kind));
        if (defaultAttribution && failure.kind === 'attribution') return;
        this.setControlIssue('mapControlUnavailable');
        view.announcements.announceAssertive(view.localize('mapControlUnavailable'));
      },
      });
      // Retention and new pending entries are settled synchronously, before the first import resolves.
      if (current()) {
        const pending = lifecycle.pendingKinds();
        this.setControlOutlines(requested.filter(outline => pending.has(outline.kind)));
      }
      return synchronized;
    };
    const runtime = loadMapControlRuntime.loaded;
    // Without a previously owned control, an empty request needs no control runtime at all.
    const sync = !this.controlLifecycle && wanted.size === 0
      ? Promise.resolve()
      : runtime
        ? run(runtime)
        : new Promise<void>((resolve, reject) => {
            session.pendingLoads.observe(
              loadMapControlRuntime(),
              (loaded) => { void run(loaded).then(resolve, reject); },
              () => {
                // Fail closed exactly like a control whose own code cannot load; default attribution stays silent.
                if (!current()) { resolve(); return; }
                ready.fail();
                if (![...wanted.keys()].some(kind => !defaultAttribution || kind !== 'attribution')) { resolve(); return; }
                this.setControlIssue('mapControlUnavailable');
                view.announcements.announceAssertive(view.localize('mapControlUnavailable'));
                resolve();
              },
              () => { resolve(); },
            );
          });
    session.trackFeatureLoad(Promise.race([ready.cancelled, sync.then(() => {
      if (!current()) return;
      chrome.syncPeerChromeParts();
      if (!current()) return;
      this.setControlOutlines([]);
      chrome.syncAttributionState();
      this.controlLifecycle?.refreshSceneControls();
      if (current()) ready.resolve();
    }).catch(() => { if (current()) { this.setControlOutlines([]); ready.fail(); } })]));
  }
}
