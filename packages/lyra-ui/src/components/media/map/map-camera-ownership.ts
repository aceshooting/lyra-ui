import { finiteRange } from '../../../internal/numbers.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { admitMapViewpoint, type MapViewpoint } from '../../../internal/map-camera-session-data.js';
import type {
  CameraOwnerReason,
  MapCameraPreparedCommand,
  MapCameraSessionCallbacks,
  MapCameraSessionLease,
} from '../../../internal/map-camera-session.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { readPeerCamera } from './map-fit.js';
import type { LyraMapCameraInterruptDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

export const SESSION_COMMAND_EVENT_KEY = 'lyraMapCameraSession';

interface MapCameraSessionOwner {
  readonly map: MapLibreMapCapability;
  readonly callbacks: MapCameraSessionCallbacks;
  readonly connection: number;
  readonly markers: WeakSet<object>;
  revision: number;
  released: boolean;
  interrupted: boolean;
  contextLost?: boolean;
  pendingAction?: object;
  active?: { readonly action: object; readonly marker: object; readonly animated: boolean; invoking: boolean; completionPending: boolean };
  stopping?: object;
  lease?: MapCameraSessionLease;
  stopMotion(): void;
  stopContext(): void;
}

function cameraSessionFailure(code: 'already-bound' | 'unavailable'): Error & { readonly code: string } {
  return Object.assign(new Error(code), { code });
}

declare module './map-session-context.js' {
  interface MapServices { readonly lease: MapCameraOwnership; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'camera' | 'controls' | 'updating' | 'readiness' | 'resources' | 'view'>;

export class MapCameraOwnership {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  configurationRevision = 0;
  configurationApplied = 0;
  configurationApplying = 0;
  owner?: MapCameraSessionOwner;
  unregister?: () => void;

  release(reason: 'engine' | 'disconnect'): void {
    this.interrupt(reason, false);
    const owner = this.owner;
    if (!owner) return;
    owner.released = true;
    if (reason === 'disconnect') owner.active = undefined;
    owner.stopMotion();
    owner.stopContext();
    this.owner = undefined;
  }

  acquire(callbacks: MapCameraSessionCallbacks): MapCameraSessionLease {
    const { host, session } = this;
    if (this.owner) throw cameraSessionFailure('already-bound');
    const map = session.map;
    if (!map || !this.cameraSessionReady() || typeof map.getBearing !== 'function' || typeof map.getPitch !== 'function') {
      throw cameraSessionFailure('unavailable');
    }
    const owner: MapCameraSessionOwner = { map, callbacks, connection: session.connection, revision: 0,
      released: false, interrupted: false, markers: new WeakSet(), stopMotion: () => {}, stopContext: () => {} };
    const current = (): boolean => this.owner === owner && !owner.released && host.isConnected &&
      session.map === map && session.connection === owner.connection;
    const prepared = new WeakMap<MapCameraPreparedCommand, { revision: number; style: number; reduced: boolean }>();
    const capture = (): MapViewpoint => {
      if (!current() || typeof map.getBearing !== 'function' || typeof map.getPitch !== 'function') throw cameraSessionFailure('unavailable');
      try {
        const camera = readPeerCamera(map);
        if (!camera) throw cameraSessionFailure('unavailable');
        const result = admitMapViewpoint({ ...camera, bearing: map.getBearing(), pitch: map.getPitch() });
        if (!current()) throw cameraSessionFailure('unavailable');
        return result;
      } catch { throw cameraSessionFailure('unavailable'); }
    };
    const retire = (action: object, stopAnimation: boolean): void => {
      if (!current()) return;
      if (owner.pendingAction === action) { owner.pendingAction = undefined; owner.interrupted = true; }
      const active = owner.active;
      if (active?.action !== action) return;
      owner.active = undefined;
      if (stopAnimation && active.animated && typeof map.stop === 'function') {
        owner.stopping = active.marker;
        try { map.stop(); } finally { if (owner.stopping === active.marker) owner.stopping = undefined; }
      }
    };
    const lease: MapCameraSessionLease = {
      current, capture, reducedMotion: () => prefersReducedMotion(host),
      start: action => {
        if (!current() || !this.cameraSessionReady() || owner.contextLost || owner.active ||
          (owner.pendingAction !== undefined && owner.pendingAction !== action)) return false;
        owner.pendingAction = action; owner.interrupted = false;
        return true;
      },
      prepare: (action, input, transition) => {
        if (!current() || !this.cameraSessionReady() || owner.contextLost) throw cameraSessionFailure('unavailable');
        const revision = owner.revision, style = session.styleGeneration, pending = owner.pendingAction;
        const valid = (): boolean => current() && this.cameraSessionReady() && !owner.contextLost &&
          owner.revision === revision && session.styleGeneration === style && owner.pendingAction === pending;
        const accepted = admitMapViewpoint(input), reduced = prefersReducedMotion(host);
        const kind = reduced ? 'jump' : transition.kind;
        const method = kind === 'jump' ? 'jumpTo' : kind === 'ease' ? 'easeTo' : 'flyTo';
        const readMoving = map.isMoving;
        if (typeof readMoving !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        const moving = readMoving.call(map);
        if (typeof moving !== 'boolean' || !valid()) throw cameraSessionFailure('unavailable');
        const move = map[method];
        if (typeof move !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        if (moving || kind !== 'jump') {
          const stop = map.stop;
          if (typeof stop !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        }
        const command: MapCameraPreparedCommand = Object.freeze({ action,
          view: Object.freeze({ ...accepted, zoom: finiteRange(accepted.zoom, 2, ...session.view.zoomLimits) }), kind,
          ...(transition.duration === undefined ? {} : { duration: transition.duration }) });
        prepared.set(command, { revision: owner.revision, style: session.styleGeneration, reduced });
        return command;
      },
      commit: command => {
        const admission = prepared.get(command);
        if (!admission) return false;
        const pending = owner.pendingAction;
        if (pending !== undefined && pending !== command.action) return false;
        const valid = (): boolean => current() && this.cameraSessionReady() && !owner.contextLost && admission.revision === owner.revision &&
          admission.style === session.styleGeneration && admission.reduced === prefersReducedMotion(host) &&
          owner.pendingAction === pending;
        if (!valid()) return false;
        prepared.delete(command);
        const method = command.kind === 'jump' ? 'jumpTo' : command.kind === 'ease' ? 'easeTo' : 'flyTo';
        let move: MapLibreMapCapability[typeof method];
        try {
          let readMoving = map.isMoving;
          if (typeof readMoving !== 'function' || !valid()) return false;
          const moving = readMoving.call(map);
          if (typeof moving !== 'boolean' || !valid()) return false;
          if (moving || command.kind !== 'jump') {
            const stop = map.stop;
            if (typeof stop !== 'function' || !valid()) return false;
            if (moving) {
              // Native camera commands stop their previous animation before writing. Perform
              // that implied replacement first so a newer action from its event wins.
              stop.call(map);
              if (!valid()) return false;
              readMoving = map.isMoving;
              if (typeof readMoving !== 'function' || !valid()) return false;
              if (readMoving.call(map) !== false || !valid()) return false;
            }
          }
          move = map[method];
          if (typeof move !== 'function' || !valid()) return false;
        } catch { return false; }
        owner.pendingAction = undefined; owner.revision += 1; owner.interrupted = false;
        const marker = {}; owner.markers.add(marker);
        const active = { action: command.action, marker, animated: command.kind !== 'jump', invoking: true, completionPending: false };
        owner.active = active;
        session.camera.pendingCommand = undefined; session.camera.pendingFit = undefined; session.camera.clusterZoomToken += 1;
        session.readiness.invalidate();
        try {
          move.call(map, { ...command.view, center: [...command.view.center],
            ...(command.kind !== 'jump' && command.duration !== undefined ? { duration: command.duration } : {}) },
          { [SESSION_COMMAND_EVENT_KEY]: marker });
        } catch { if (owner.active === active) owner.active = undefined; return false; }
        finally { active.invoking = false; }
        if (current() && owner.active === active && active.completionPending) {
          owner.active = undefined; callbacks.complete(active.action);
        }
        return true;
      },
      retire,
      release: () => {
        if (!current()) return;
        owner.pendingAction = undefined;
        const active = owner.active;
        if (active) retire(active.action, true);
        // stop() may synchronously release/reacquire through a reflected camera callback.
        if (!current()) return;
        owner.released = true; owner.stopMotion(); owner.stopContext(); this.owner = undefined;
      },
    };
    owner.lease = lease; this.owner = owner;
    try { capture(); } catch (error) { lease.release(); throw error; }
    try {
      owner.stopMotion = observeReducedMotion(host, reduced => { if (current()) callbacks.motion(reduced); });
      const canvas = map.getCanvas();
      if (!current()) throw cameraSessionFailure('unavailable');
      if (!canvas || typeof canvas.addEventListener !== 'function' || typeof canvas.removeEventListener !== 'function') throw cameraSessionFailure('unavailable');
      const lost = (): void => { owner.contextLost = true; if (current()) this.interrupt('engine', false); };
      const restored = (): void => { owner.contextLost = false; };
      owner.stopContext = () => { canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored); };
      canvas.addEventListener('webglcontextlost', lost);
      if (!current()) throw cameraSessionFailure('unavailable');
      canvas.addEventListener('webglcontextrestored', restored);
      if (!current()) throw cameraSessionFailure('unavailable');
      return lease;
    } catch {
      // Installation can reenter disconnect. Clean this attempt even after its lease is stale;
      // never clear a replacement owner that a callback acquired in the meantime.
      owner.stopMotion(); owner.stopContext(); owner.released = true;
      if (this.owner === owner) this.owner = undefined;
      throw cameraSessionFailure('unavailable');
    }
  }

  private cameraSessionReady(): boolean {
    const session = this.session;
    const { camera, controls } = session;
    return this.host.isConnected && !!session.map && session.styleLoaded && !session.view.failure && !session.resources.preparingFeatures &&
      !session.updating && !camera.updatePending && camera.deferredWork.length === 0 &&
      this.configurationRevision === this.configurationApplied &&
      !controls.sceneControlsRequestPending && controls.sceneConfiguration?.pending !== true;
  }

  interrupt(reason: CameraOwnerReason, stopAnimation: boolean): boolean {
    const owner = this.owner;
    if (!owner || owner.released) return true;
    const revision = ++owner.revision;
    owner.pendingAction = undefined;
    // One action may produce several start events or property notifications. They all retire
    // the same ownership once; a later committed action opens a new interruption lifetime.
    if (owner.interrupted && reason !== 'disconnect' && reason !== 'engine') return true;
    owner.interrupted = true;
    const active = owner.active;
    // Retire both owners before stop can synchronously deliver a reflected event. A callback
    // that starts a newer action wins and must not have its animation stopped by this one.
    owner.active = undefined;
    const retired = owner.callbacks.interrupt(reason) === true;
    if (this.owner === owner && !owner.released && owner.revision === revision && !owner.active && owner.pendingAction === undefined &&
      stopAnimation && active?.animated && typeof owner.map.stop === 'function') {
      owner.stopping = active.marker;
      try { owner.map.stop(); } finally { if (owner.stopping === active.marker) owner.stopping = undefined; }
    }
    // A listener can start a newer action or disconnect the map.
    if (retired && reason !== 'disconnect' && this.host.isConnected) {
      this.session.view.emit('lr-map-camera-interrupt', Object.freeze({ reason }) satisfies LyraMapCameraInterruptDetail);
    }
    return this.host.isConnected && (!this.owner || (this.owner === owner && owner.revision === revision && owner.pendingAction === undefined));
  }

  movement(event: Readonly<Record<string, unknown>> | undefined): void {
    const owner = this.owner;
    if (!owner || this.session.camera.writing) return;
    const marker = event?.[SESSION_COMMAND_EVENT_KEY];
    if (typeof marker === 'object' && marker !== null && owner.markers.has(marker)) return;
    this.interrupt(event?.['originalEvent'] ? 'user' : 'external', false);
  }
}
