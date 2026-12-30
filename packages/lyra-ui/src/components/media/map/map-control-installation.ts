import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { escapeHtml } from '../../../internal/escape-html.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type { MapLibreMapCapability } from './map-loader.js';
import type {
  NormalizedMapControlOptions,
  LyraMapControlPosition,
} from './map-control-options.js';
import type { MapControlLifecyclePeer, MapControlsLifecycle } from './map-controls-lifecycle.js';
import type { MapSceneConfigurationController } from './map-scene-configuration-controller.js';
import { loadMapControlRuntime } from './map-feature-loader.js';
import type { MapLayersControl } from './map-layers-control.js';
import { loadedLayersControlModule, loadLayersControlModule } from './map-presentation.js';
import type { MapControlIssue, MapHashIssue } from './map-view-state.js';
import type { MapHost, MapServices } from './map-session-context.js';

type LayersControlModule = typeof import('./map-layers-control.js');

type SceneConfigModule = typeof import('./map-scene-configuration-controller.js');
let sceneConfigModule: SceneConfigModule | undefined;
let sceneConfigPromise: Promise<SceneConfigModule | undefined> | undefined;

type ControlOptionsModule = typeof import('./map-control-options.js');
let controlOptionsModule: ControlOptionsModule | undefined;
let controlOptionsPromise: Promise<ControlOptionsModule | undefined> | undefined;

const DEFAULT_ATTRIBUTION_OPTION: NormalizedMapControlOptions = Object.freeze({
  kind: 'attribution',
  position: 'bottom-right',
  order: 0,
  unit: undefined,
  options: Object.freeze({}),
  key: 'bottom-right:0:{}',
});

/** True when `controls` is unset, an empty plain object, or `{ attribution: false }` — cases that
 *  need no control-option normalization module. */
function isTrivialControlsInput(input: unknown): { readonly trivial: true; readonly defaultAttribution: boolean } | { readonly trivial: false } {
  if (input === undefined) return { trivial: true, defaultAttribution: true };
  if (!isSafeNonArrayObject(input)) return { trivial: false };
  try {
    const keys = Reflect.ownKeys(input);
    if (keys.length === 0) return { trivial: true, defaultAttribution: true };
    if (keys.length === 1 && keys[0] === 'attribution') {
      const desc = getOwnDataDescriptor(input, 'attribution');
      if (desc !== MISSING_OWN_DATA_DESCRIPTOR && desc !== UNSAFE_OWN_DATA_DESCRIPTOR) {
        if (desc.value === false) return { trivial: true, defaultAttribution: false };
        if (desc.value === undefined) return { trivial: true, defaultAttribution: true };
      }
    }
    return { trivial: false };
  } catch {
    return { trivial: false };
  }
}

function loadControlOptions(): Promise<ControlOptionsModule | undefined> {
  if (!controlOptionsPromise) {
    controlOptionsPromise = import('./map-control-options.js').then(
      mod => { controlOptionsModule = mod; return mod; },
      () => { controlOptionsPromise = undefined; return undefined; },
    );
  }
  return controlOptionsPromise;
}

declare module './map-session-context.js' {
  interface MapServices { readonly controls: MapControlInstallation; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'library' | 'pendingLoads' | 'styleGeneration'
  | 'styleLoaded' | 'chrome' | 'controlsReadiness' | 'engine' | 'updating' | 'pointer'
  | 'readiness' | 'trackFeatureLoad' | 'trackUiLoad' | 'view'>;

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
    const unused = !this.sceneConfiguration && host.projection === undefined && host.terrain === undefined && !this.terrainInvalid;
    if (unused || sceneConfigModule) view.lazyParts.forget('scene-configuration');
    if (unused) return;
    const apply = (mod: SceneConfigModule): void => {
      if (!host.isConnected || session.map !== map || !session.styleLoaded || view.failure) return;
      this.sceneConfiguration ??= new mod.MapSceneConfigurationController({
        changed: () => { session.readiness.check(); engine.flushMapLoad(); this.controlLifecycle?.refreshSceneControls(); },
        failed: () => { engine.failInitialization('initialization-failed'); },
      });
      const generation = session.styleGeneration, connection = session.connection, style = view.activeMapStyle, request = this.sceneRequest;
      this.sceneConfiguration.sync(map, generation,
        () => host.isConnected && session.map === map && session.styleGeneration === generation &&
          session.connection === connection && view.activeMapStyle === style && this.sceneRequest === request,
        host.projection, this.terrainInvalid ? {} : host.terrain);
    };
    if (sceneConfigModule) { apply(sceneConfigModule); return; }
    if (!sceneConfigPromise) {
      sceneConfigPromise = import('./map-scene-configuration-controller.js').then(
        mod => { sceneConfigModule = mod; return mod; },
        () => { sceneConfigPromise = undefined; return undefined; },
      );
    }
    const generation = session.styleGeneration, connection = session.connection;
    session.trackFeatureLoad(view.lazyPart('scene-configuration', sceneConfigPromise,
      () => host.projection !== undefined || host.terrain !== undefined || this.terrainInvalid).then(mod => {
      if (!mod || !host.isConnected || session.map !== map || session.styleGeneration !== generation || session.connection !== connection) return;
      apply(mod);
    }));
  }

  #pendingSceneControlIssue = false;
  setSceneControlIssue(unavailable: boolean): void {
    const { view } = this.session;
    if (this.#pendingSceneControlIssue === unavailable) return;
    this.#pendingSceneControlIssue = unavailable;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.sceneControlIssue = this.#pendingSceneControlIssue; }, 'map-scene-control-feedback');
    else view.sceneControlIssue = unavailable;
  }
  pendingControlIssue?: MapControlIssue;
  pendingControlOutlines: readonly NormalizedMapControlOptions[] = [];

  setControlOutlines(outlines: readonly NormalizedMapControlOptions[]): void {
    const { view } = this.session;
    if (outlines.length === 0 && this.pendingControlOutlines.length === 0) return;
    this.pendingControlOutlines = outlines;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.controlOutlines = this.pendingControlOutlines; }, 'map-control-outlines');
    else view.controlOutlines = outlines;
  }

  /** Outlines shown while deferred construction waits for activation or visibility. */
  placeholderOutlines(): readonly NormalizedMapControlOptions[] {
    const input = this.host.controls;
    if (isTrivialControlsInput(input).trivial) return [];
    if (controlOptionsModule) {
      return [...controlOptionsModule.normalizeMapControlOptions(input).controls.values()].sort((a, b) => a.order - b.order);
    }
    const load = this.session.view.lazyPart('controls', loadControlOptions(), () => !isTrivialControlsInput(this.host.controls).trivial).then(mod => {
      if (mod && this.host.isConnected) this.host.requestUpdate('controlOutlinesRevision', null);
    });
    this.session.trackUiLoad(load);
    return [];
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
    this.pendingControlIssue = issue;
    if (this.session.updating) view.scheduleAfterUpdate(() => { view.controlIssue = this.pendingControlIssue; }, 'map-control-feedback');
    else view.controlIssue = issue;
  }

  controlLifecycle?: MapControlsLifecycle;
  controlPeer?: { readonly map: MapLibreMapCapability; readonly adapter: MapControlLifecyclePeer };
  #layersControl?: { readonly control: MapLayersControl; readonly position: LyraMapControlPosition };
  layersConfig?: {
    readonly source: unknown;
    readonly label: string;
    readonly basemapLabel: string;
    readonly disabled: boolean;
  };

  resumeAfterMove(): void {
    this.#layersControl?.control.resumeAfterMove();
  }

  removeLayersControl(): void {
    const installed = this.#layersControl;
    this.#layersControl = undefined;
    if (!installed) return;
    try { this.session.map?.removeControl?.(installed.control); } catch { /* Still release the control's DOM. */ }
    installed.control.onRemove();
  }

  #layersSource(): unknown {
    return isSafeNonArrayObject(this.host.controls) ? readOwnDataValue(this.host.controls, 'layers') : undefined;
  }

  /** Whether the requested layers control is installed; a failed one is tried again by the next call. */
  syncLayersControl(): Promise<boolean> | boolean {
    const { view } = this.session;
    const map = this.session.map;
    const source = this.#layersSource();
    if (!map?.addControl || !map.removeControl) return !source;
    if (!source || loadedLayersControlModule()) view.lazyParts.forget('layers-control');
    if (!source && !this.#layersControl) return true;
    const apply = (mod: LayersControlModule): boolean => {
      if (!this.host.isConnected || this.session.map !== map) return true;
      const latestSource = this.#layersSource();
      if (!latestSource && !this.#layersControl) return true;
      const label = view.localize('mapLayers'), basemapLabel = view.localize('mapBasemap');
      const disabled = view.interactionBlocked;
      const previous = this.layersConfig;
      if (previous && previous.source === latestSource && previous.label === label && previous.basemapLabel === basemapLabel &&
          previous.disabled === disabled) return true;
      this.layersConfig = { source: latestSource, label, basemapLabel, disabled };
      const options = mod.projectMapLayers(latestSource, label, basemapLabel, disabled);
      if (!options || this.#layersControl?.position !== options.position) this.removeLayersControl();
      if (!options) return true;
      const installed = this.#layersControl;
      if (installed) {
        installed.control.update(options);
        return true;
      }
      const control = new mod.MapLayersControl(this.host, detail => {
        if (this.host.isConnected && !this.session.pointer.blocked() && this.session.map === map && this.#layersControl?.control === control) {
          view.emit('lr-map-layer-change', detail);
        }
      });
      control.update(options);
      this.#layersControl = { control, position: options.position };
      try { map.addControl!(control, options.position); }
      catch { this.removeLayersControl(); this.layersConfig = undefined; return false; }
      return true;
    };
    const loadedLayers = loadedLayersControlModule();
    if (loadedLayers) return apply(loadedLayers);
    const connection = this.session.connection;
    const load = this.session.view.lazyPart('layers-control', loadLayersControlModule(), () => Boolean(this.#layersSource())).then(mod => {
      if (!this.host.isConnected || this.session.map !== map || this.session.connection !== connection) return true;
      return mod ? apply(mod) : !this.#layersSource();
    });
    this.session.trackUiLoad(load);
    return load;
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
    const map = session.map;
    if (!map) return;
    const layersLoad = this.syncLayersControl();
    const input = host.controls;
    const trivial = isTrivialControlsInput(input);
    if (trivial.trivial || controlOptionsModule) session.view.lazyParts.forget('controls');
    if (!trivial.trivial && !controlOptionsModule) {
      const ready = session.controlsReadiness.begin();
      const connection = session.connection;
      const current = () => ready.isCurrent() && host.isConnected && session.map === map && host.controls === input && session.connection === connection;
      const load = session.view.lazyPart('controls', loadControlOptions(), () => !isTrivialControlsInput(this.host.controls).trivial).then(mod => {
        if (!current()) return;
        if (mod) this.#syncControlsWithProjected(map, input, connection, ready, layersLoad, mod.normalizeMapControlOptions(input));
        else ready.fail();
      });
      session.trackUiLoad(load);
      session.trackFeatureLoad(Promise.race([ready.cancelled, load]));
      return;
    }
    const ready = session.controlsReadiness.begin();
    const connection = session.connection;
    const projected = trivial.trivial
      ? { controls: new Map<NormalizedMapControlOptions['kind'], NormalizedMapControlOptions>(), diagnostics: [] as readonly { readonly kind: NormalizedMapControlOptions['kind'] }[] }
      : controlOptionsModule!.normalizeMapControlOptions(input);
    this.#syncControlsWithProjected(map, input, connection, ready, layersLoad, projected);
  }

  #syncControlsWithProjected(
    map: MapLibreMapCapability,
    input: unknown,
    connection: number,
    ready: ReturnType<Session['controlsReadiness']['begin']>,
    layersLoad: Promise<boolean> | boolean,
    projected: { readonly controls: ReadonlyMap<NormalizedMapControlOptions['kind'], NormalizedMapControlOptions>; readonly diagnostics: readonly { readonly kind: NormalizedMapControlOptions['kind'] }[] },
  ): void {
    const { host, session } = this;
    const { view, chrome } = session;
    this.setSceneControlIssue(false);
    const wanted = new Map(projected.controls);
    const attribution = isSafeNonArrayObject(input) ? getOwnDataDescriptor(input, 'attribution') : MISSING_OWN_DATA_DESCRIPTOR;
    const defaultAttribution = attribution === MISSING_OWN_DATA_DESCRIPTOR ||
      (attribution !== UNSAFE_OWN_DATA_DESCRIPTOR && attribution.value === undefined);
    if (defaultAttribution || projected.diagnostics.some(issue => issue.kind === 'attribution')) wanted.set('attribution', DEFAULT_ATTRIBUTION_OPTION);
    this.setControlIssue(projected.diagnostics.length ? 'mapControlUnavailable' : undefined);
    const current = () => ready.isCurrent() && host.isConnected && session.map === map && host.controls === input && session.connection === connection;
    const requested = [...projected.controls.values()].sort((a, b) => a.order - b.order);
    this.setControlOutlines(this.controlLifecycle ? [] : requested);
    if (projected.diagnostics.length) ready.fail();
    if (typeof map.addControl !== 'function' || typeof map.removeControl !== 'function') {
      this.setControlOutlines([]);
      if (wanted.size === 0 && layersLoad === true) ready.resolve();
      else ready.fail();
      return;
    }
    if (this.controlPeer?.map !== map) this.controlPeer = { map, adapter: {
      addControl: (control, position) => map.addControl!(control, position),
      removeControl: control => map.removeControl!(control),
      controlContainer: position => view.containerEl?.querySelector<HTMLElement>(`.maplibregl-ctrl-${position}`) ?? undefined,
    } };
    const peer = this.controlPeer.adapter;
    const run = (loaded: NonNullable<typeof loadMapControlRuntime.loaded>): Promise<void> =>
      loaded.syncInstalledControls(this, session, host, peer, wanted, requested, defaultAttribution, current, () => { ready.fail(); });
    const runtime = loadMapControlRuntime.loaded;
    const baseSync = !this.controlLifecycle && wanted.size === 0
      ? Promise.resolve()
      : runtime
        ? run(runtime)
        : new Promise<void>((resolve, reject) => {
            session.pendingLoads.observe(
              loadMapControlRuntime(),
              (loaded) => { void run(loaded).then(resolve, reject); },
              () => {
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
    const sync = Promise.all([baseSync, layersLoad]).then(([, layersInstalled]) => { if (!layersInstalled) ready.fail(); });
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
