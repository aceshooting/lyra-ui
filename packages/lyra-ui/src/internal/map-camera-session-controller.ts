import { simulationClockLifetime, type ClockSnapshot, type SimulationClock } from '../simulation-clock.js';
import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from './data-descriptors.js';
import { admitMapCameraTour, admitMapViewpoint, sameMapViewpoint, sampleMapCameraTour, type AdmittedMapCameraTour, type MapViewpoint } from './map-camera-session-data.js';
import { mapCameraSessionAttachment, type MapCameraPreparedCommand, type MapCameraSessionLease } from './map-camera-session.js';
import { admitMapCameraFollowOptions, type MapCameraFollowOptions as AdmittedFollowOptions } from './map-camera-follow-data.js';
import { prepareMapCameraFollow, startMapCameraFollow, type MapCameraFollowPlan, type MapCameraFollowRunner,
  type MapCameraFollowSnapshot } from './map-camera-follow-controller.js';
import { resolveGroundFollowScene } from './map-scene-session-registry.js';

export type { MapViewpoint } from './map-camera-session-data.js';
/** Why a camera-session call failed. Every failure leaves the previous action unchanged. */
export type MapCameraSessionErrorCode = 'invalid-options' | 'invalid-viewpoint' | 'invalid-tour' | 'invalid-follow' | 'invalid-clock' | 'unsupported-map' | 'inactive-map' | 'already-bound' | 'unavailable' | 'disposed';
/** Thrown synchronously by `createMapCameraSession()` and the session methods; read `code`. */
export class MapCameraSessionError extends Error {
  constructor(readonly code: MapCameraSessionErrorCode) { super(code); this.name = 'MapCameraSessionError'; }
}
/** Why the session snapshot last changed. */
export type MapCameraSessionReason = 'initial' | 'start' | 'complete' | 'stop' | 'user' | 'external' | 'style' | 'disconnect' | 'engine' | 'disposed';
type Reason = MapCameraSessionReason;
/** The camera action a session currently owns, or `idle`. */
export type MapCameraSessionMode = 'idle' | 'viewpoint' | 'tour' | 'follow';
/** Tracking progress of a follow action. Ground following reports `pending`, `ground`, `missing` or `unavailable`. */
export type MapCameraTrackingStatus = MapCameraFollowSnapshot['status'];
/** Why tracking is unavailable: `kind` for an unfollowable path or arc, `engine` for a refused camera command. */
export type MapCameraTrackingIssue = NonNullable<MapCameraFollowSnapshot['reason']>;
interface SnapshotBase {
  /** `true` while the session owns a running or tracking camera action. */
  readonly active: boolean;
  readonly reason: MapCameraSessionReason;
}
/** Immutable session state delivered to `subscribe()` listeners and read from `snapshot`. */
export type MapCameraSessionSnapshot = SnapshotBase & (
  { readonly mode: 'idle' | 'viewpoint' | 'tour' } |
  { readonly mode: 'follow'; readonly objectId: string; readonly followMode: MapCameraFollowOptions['mode'];
    readonly trackingStatus: MapCameraTrackingStatus; readonly corrections: number;
    readonly unavailableReason?: MapCameraTrackingIssue }
);
/** How `restore()` moves the camera. Under reduced motion every transition is a jump. */
export interface MapCameraTransition {
  /** `'jump'` (default) moves at once; `'ease'` and `'fly'` animate. */
  readonly kind?: 'jump' | 'ease' | 'fly' | undefined;
  /** Animation length in milliseconds; finite and at least 0. The engine default applies when omitted. */
  readonly duration?: number | undefined;
}
/** One tour keyframe. The gap to the next keyframe's `instant` is that segment's duration. */
export interface MapCameraKeyframe {
  /** Clock instant in epoch milliseconds; keyframes must strictly increase. */
  readonly instant: number;
  readonly view: MapViewpoint;
  /** `'linear'` (default) interpolates toward the next keyframe; `'hold'` keeps this view until it. */
  readonly interpolation?: 'linear' | 'hold' | undefined;
}
/** An ordered camera tour of 1 to 1,024 keyframes, sampled from a shared simulation clock. */
export interface MapCameraTour { readonly keyframes: readonly MapCameraKeyframe[]; }
/** Follows one accepted `lr-map` scene marker or model by its exact `id`. */
export interface MapCameraFollowOptions {
  readonly objectId: string;
  /** Moves the map centre to the object's accepted geographic position. */
  readonly mode: 'ground';
  /** Fixed zoom while following; omitted axes keep the camera's value when following starts. */
  readonly zoom?: number | undefined;
  readonly bearing?: number | undefined;
  /** Degrees in `[0, 85]`. */
  readonly pitch?: number | undefined;
}
/** Options for `createMapCameraSession()`. Aborting the signal disposes the session. */
export interface MapCameraSessionOptions { readonly signal?: AbortSignal | undefined; }
/** One application's ownership of an `lr-map` camera. Methods throw `MapCameraSessionError`. */
export interface MapCameraSession {
  readonly snapshot: MapCameraSessionSnapshot;
  /** Returns the current camera as a detached, frozen viewpoint. */
  capture(): MapViewpoint;
  /** Moves to a saved viewpoint, replacing any running tour or follow. */
  restore(viewpoint: MapViewpoint, transition?: MapCameraTransition): void;
  /** Drives the camera from `clock`'s delivered instants until stopped or interrupted. */
  tour(clock: SimulationClock, tour: MapCameraTour): void;
  /** Keeps the camera on a scene object as the application updates its position. */
  follow(options: MapCameraFollowOptions): void;
  /** Ends the current action; the camera stays where it is. */
  stop(): void;
  /** Calls `listener` now and on every snapshot change; returns its release function. */
  subscribe(listener: (snapshot: MapCameraSessionSnapshot) => void, options?: MapCameraSessionOptions): () => void;
  /** Releases the camera permanently. Idempotent. */
  dispose(): void;
}
interface Transition { readonly kind: 'jump' | 'ease' | 'fly'; readonly duration?: number; }
interface Subscription { active: boolean; readonly listener: (snapshot: MapCameraSessionSnapshot) => void; release(): void; }
interface ActionBase {
  readonly token: object;
  readonly view?: MapViewpoint;
  readonly tour?: AdmittedMapCameraTour;
  readonly cleanups: Set<() => void>;
  animating: boolean;
  delivered?: ClockSnapshot;
  applied?: MapViewpoint;
}
interface FollowState {
  readonly options: AdmittedFollowOptions & MapCameraFollowOptions;
  runner?: MapCameraFollowRunner;
  restricted: boolean;
  snapshot: MapCameraFollowSnapshot;
}
type Action = ActionBase & ({ readonly mode: 'viewpoint' | 'tour' } | { readonly mode: 'follow'; readonly follow: FollowState });
const fail = (code: MapCameraSessionErrorCode): never => { throw new MapCameraSessionError(code); };
function report(error: unknown): void {
  try { if (typeof globalThis.reportError === 'function') globalThis.reportError(error); } catch { /* Reporting cannot interrupt ownership cleanup. */ }
}
function data(input: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!isPlainDataRecord(input)) return fail('invalid-options');
  let keys: readonly PropertyKey[];
  try { keys = Reflect.ownKeys(input); } catch { return fail('invalid-options'); }
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !allowed.includes(key)) return fail('invalid-options');
    const descriptor = getOwnDataDescriptor(input, key);
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return fail('invalid-options');
    result[key] = descriptor.value;
  }
  return result;
}
function signalOption(input: unknown): AbortSignal | undefined {
  const signal = data(input === undefined ? {} : input, ['signal'])['signal'] as AbortSignal | undefined;
  try {
    if (signal !== undefined && (!signal || typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')) return fail('invalid-options');
  } catch { return fail('invalid-options'); }
  return signal;
}
function transitionOption(input: unknown): Transition {
  const record = data(input === undefined ? {} : input, ['kind', 'duration']);
  const kind = record['kind'] === undefined ? 'jump' : record['kind'];
  const duration = record['duration'];
  if (kind !== 'jump' && kind !== 'ease' && kind !== 'fly') return fail('invalid-options');
  if (duration !== undefined && (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0)) return fail('invalid-options');
  return Object.freeze({ kind, ...(duration === undefined ? {} : { duration }) });
}

function isHostConnected(host: HTMLElement): boolean | undefined {
  try {
    return typeof host.isConnected === 'boolean' ? host.isConnected : undefined;
  } catch {
    return undefined;
  }
}

/** Internal saved-view and shared-clock owner. Native attachment and clock instances remain opaque. */
export function createMapCameraSessionController(host: HTMLElement, options?: MapCameraSessionOptions) {
  const signal = signalOption(options);
  let disposed = false, generation = 0;
  let lease: MapCameraSessionLease | undefined;
  let action: Action | undefined;
  let startingFollow: { readonly action: Action; readonly generation: number } | undefined;
  let snapshot: MapCameraSessionSnapshot = Object.freeze({ mode: 'idle', active: false, reason: 'initial' });
  const subscriptions = new Set<Subscription>();
  const active = (): void => { if (disposed) fail('disposed'); };
  const current = (candidate: Action): boolean => !disposed && action === candidate && lease?.current() === true;
  const publish = (next: MapCameraSessionSnapshot): void => {
    if (snapshot.mode === next.mode && snapshot.active === next.active && snapshot.reason === next.reason &&
      (snapshot.mode !== 'follow' || (next.mode === 'follow' && snapshot.objectId === next.objectId &&
        snapshot.followMode === next.followMode && snapshot.trackingStatus === next.trackingStatus &&
        snapshot.corrections === next.corrections && snapshot.unavailableReason === next.unavailableReason))) return;
    snapshot = Object.freeze(next);
    const delivered = snapshot;
    for (const subscription of [...subscriptions]) {
      if (snapshot !== delivered) break;
      if (subscription.active) { try { subscription.listener(delivered); } catch (error) { report(error); } }
    }
  };
  const actionSnapshot = (candidate: Action, reason: Reason, active: boolean): MapCameraSessionSnapshot => {
    if (candidate.mode !== 'follow') return { mode: candidate.mode, active, reason };
    const tracking = candidate.follow.snapshot;
    return { mode: 'follow', active: active && (tracking.status === 'ground' || tracking.status === 'centering' || tracking.status === 'centered'),
      reason, objectId: candidate.follow.options.objectId, followMode: candidate.follow.options.mode,
      trackingStatus: tracking.status, corrections: tracking.corrections,
      ...(tracking.reason === undefined ? {} : { unavailableReason: tracking.reason }) };
  };
  const cleanup = (candidate: Action, stopAnimation: boolean): void => {
    for (const release of [...candidate.cleanups]) { candidate.cleanups.delete(release); try { release(); } catch (error) { report(error); } }
    try { lease?.retire(candidate.token, stopAnimation && candidate.animating); } catch (error) { report(error); }
    candidate.animating = false;
  };
  const prepare = (token: object, target: MapViewpoint, transition: Transition): MapCameraPreparedCommand => {
    if (!lease?.current()) return fail('unavailable');
    try { return lease.prepare(token, target, transition); } catch { return fail('unavailable'); }
  };
  const replace = (next: Action): boolean => {
    const intent = ++generation, previous = action;
    action = undefined;
    if (previous) cleanup(previous, true);
    if (disposed || generation !== intent) return false;
    let started = false;
    const pending = next.mode === 'follow' ? { action: next, generation: intent } : undefined;
    if (pending) startingFollow = pending;
    try { started = lease?.current() === true && lease.start(next.token); } catch { /* A stale attachment cannot acquire an action. */ }
    finally { if (pending && startingFollow === pending) startingFollow = undefined; }
    if (disposed || generation !== intent) { if (started) lease?.retire(next.token, false); return false; }
    if (!started) {
      if (next.mode === 'follow') next.follow.snapshot = { status: 'unavailable', reason: 'engine', corrections: 0 };
      publish(actionSnapshot(next, 'engine', false));
      return fail('unavailable');
    }
    action = next;
    publish(actionSnapshot(next, 'start', true));
    return current(next);
  };
  const unavailable = (candidate: Action): void => {
    if (action !== candidate || disposed) return;
    if (candidate.mode === 'follow') candidate.follow.snapshot = { status: 'unavailable', reason: 'engine',
      corrections: candidate.follow.snapshot.corrections };
    const intent = ++generation; action = undefined;
    cleanup(candidate, true);
    if (!disposed && generation === intent) publish(actionSnapshot(candidate, 'engine', false));
  };
  const commit = (candidate: Action, command: MapCameraPreparedCommand): boolean => {
    if (!current(candidate)) return false;
    let accepted = false;
    try { accepted = lease!.commit(command); } catch { /* A failed native command is unavailable. */ }
    if (!accepted) { unavailable(candidate); return false; }
    if (current(candidate)) candidate.applied = command.view;
    return true;
  };
  const retire = (reason: Reason, stopAnimation: boolean): void => {
    const intent = ++generation, previous = action; action = undefined;
    if (previous) cleanup(previous, stopAnimation);
    if (!disposed && generation === intent) publish({ mode: 'idle', active: false, reason });
  };
  const dispose = (reason: 'disposed' | 'disconnect' = 'disposed'): void => {
    if (disposed) return;
    disposed = true; generation++;
    const previous = action; action = undefined;
    if (previous) cleanup(previous, true);
    signal?.removeEventListener('abort', abort);
    lease?.release();
    publish({ mode: 'idle', active: false, reason });
    for (const subscription of [...subscriptions]) subscription.release();
  };
  const abort = (): void => { dispose(); };
  const sample = (candidate: Action, delivered: ClockSnapshot, resample = false): void => {
    if (!current(candidate) || !candidate.tour) return;
    if (!resample && candidate.delivered && delivered.revision <= candidate.delivered.revision) return;
    candidate.delivered = delivered;
    try {
      const target = sampleMapCameraTour(candidate.tour, delivered.instant, { reducedMotion: lease!.reducedMotion() });
      if (!current(candidate)) return;
      const command = prepare(candidate.token, target, { kind: 'jump' });
      if (!current(candidate) || sameMapViewpoint(candidate.applied, command.view)) return;
      commit(candidate, command);
    } catch { unavailable(candidate); }
  };
  const restore = (input: unknown, transition?: { readonly kind?: 'jump' | 'ease' | 'fly'; readonly duration?: number }): void => {
    active(); const intent = generation;
    let target: MapViewpoint;
    try { target = admitMapViewpoint(input); } catch { return fail('invalid-viewpoint'); }
    const accepted = transitionOption(transition), token = Object.freeze({});
    const command = prepare(token, target, accepted);
    if (disposed || generation !== intent) return;
    const next: Action = { token, mode: 'viewpoint', view: command.view, cleanups: new Set(), animating: command.kind !== 'jump' };
    if (!replace(next)) return;
    if (!commit(next, command) && !disposed && action === undefined && snapshot.reason === 'engine') fail('unavailable');
  };
  const follow = (input: unknown): void => {
    active(); const intent = generation;
    let accepted: AdmittedFollowOptions;
    try { accepted = admitMapCameraFollowOptions(input); } catch { return fail('invalid-follow'); }
    if (accepted.mode !== 'ground') return fail('unavailable');
    const scene = resolveGroundFollowScene(host, accepted.objectId);
    if (!scene) return fail('unavailable');
    const preflightCurrent = (): boolean => lease?.current() === true && !disposed && generation === intent;
    let unsupported: boolean;
    try { unsupported = scene.target(accepted.objectId).kind === 'unsupported'; } catch { return fail('unavailable'); }
    if (!preflightCurrent()) return;
    if (unsupported) return fail('invalid-follow');
    const capture: { view?: MapViewpoint } = {};
    let plan: MapCameraFollowPlan;
    try {
      plan = prepareMapCameraFollow(accepted, { current: preflightCurrent, scene,
        capture() { capture.view = admitMapViewpoint(lease!.capture()); return capture.view; },
        reducedMotion: () => lease!.reducedMotion() });
    } catch { return fail('unavailable'); }
    const captured = capture.view;
    if (!captured || !preflightCurrent()) return;
    const token = Object.freeze({});
    prepare(token, { center: captured.center, zoom: accepted.zoom ?? captured.zoom,
      bearing: accepted.bearing ?? captured.bearing, pitch: accepted.pitch ?? captured.pitch }, { kind: 'jump' });
    if (!preflightCurrent()) return;
    const next: Action = { token, mode: 'follow', cleanups: new Set(), animating: false,
      follow: { options: { ...accepted, mode: 'ground' }, restricted: false, snapshot: { status: 'pending', corrections: 0 } } };
    if (!replace(next)) return;
    const commands = new WeakMap<object, MapCameraPreparedCommand>();
    try {
      const runner = startMapCameraFollow(plan, {
        current: () => current(next),
        ready(value) {
          if (!current(next)) { value.dispose(); return; }
          next.follow.runner = value; next.cleanups.add(() => value.dispose());
          if (next.follow.restricted) value.refreshMotion(true);
        },
        prepareGround(target) {
          const command = prepare(next.token, target, { kind: 'jump' }); commands.set(command, command); return command;
        },
        commitGround(receipt) {
          const command = commands.get(receipt); commands.delete(receipt);
          return !!command && current(next) && lease!.commit(command);
        },
        preparePan() { return fail('unavailable'); },
        commitPan() { return false; },
        publish(tracking) {
          if (!current(next)) return;
          next.follow.snapshot = tracking;
          if (tracking.status === 'unavailable' && tracking.reason === 'engine') unavailable(next);
          else publish(actionSnapshot(next, 'start', true));
        },
      });
      if (!current(next)) runner.dispose();
      if (!disposed && action === undefined && snapshot.reason === 'engine') fail('unavailable');
    } catch { unavailable(next); return fail('unavailable'); }
  };
  if (signal?.aborted) { disposed = true; snapshot = Object.freeze({ mode: 'idle', active: false, reason: 'disposed' }); }
  else {
    if (typeof host !== 'object' || host === null) return fail('unsupported-map');
    const attachment = mapCameraSessionAttachment(host);
    if (!attachment) return fail(isHostConnected(host) === false ? 'inactive-map' : 'unsupported-map');
    let acquired: MapCameraSessionLease;
    try {
      acquired = attachment.acquire({
        complete(token) {
          const completed = action;
          if (!completed || completed.token !== token || !current(completed) || completed.mode !== 'viewpoint') return;
          completed.animating = false;
          publish({ mode: 'viewpoint', active: false, reason: 'complete' });
        },
        interrupt(reason) {
          if (disposed) return false;
          if (reason === 'disconnect') { dispose('disconnect'); return false; }
          const retired = action !== undefined;
          retire(reason, false);
          return retired;
        },
        motion(reduced) {
          const pending = startingFollow;
          if (pending && pending.generation === generation && !disposed && pending.action.mode === 'follow') {
            pending.action.follow.restricted ||= reduced; return;
          }
          const previous = action;
          if (!previous || !current(previous)) return;
          if (previous.mode === 'follow') {
            previous.follow.restricted ||= reduced; previous.follow.runner?.refreshMotion(reduced);
          } else if (previous.mode === 'tour') { if (previous.delivered) sample(previous, previous.delivered, true); }
          else if (reduced && previous.animating && previous.view) {
            try { restore(previous.view, { kind: 'jump' }); } catch { if (current(previous)) unavailable(previous); }
          }
        },
      });
    } catch (error) {
      let code: unknown;
      try { code = (error as { readonly code?: unknown } | null)?.code; } catch { /* Hostile error code falls back to connection status. */ }
      return fail(code === 'already-bound' ? 'already-bound' : isHostConnected(host) === false ? 'inactive-map' : 'unavailable');
    }
    lease = acquired;
    if (disposed) lease.release();
    else {
      try { signal?.addEventListener('abort', abort, { once: true }); } catch { lease.release(); return fail('invalid-options'); }
      if (signal?.aborted) dispose();
    }
  }
  return {
    get snapshot(): MapCameraSessionSnapshot { return snapshot; },
    capture(): MapViewpoint {
      active();
      if (!lease?.current()) return fail('unavailable');
      try { return admitMapViewpoint(lease.capture()); } catch { return fail('unavailable'); }
    },
    restore,
    follow,
    tour(clock: SimulationClock, input: unknown): void {
      active(); const intent = generation;
      let admitted: AdmittedMapCameraTour;
      try { admitted = admitMapCameraTour(input); } catch { return fail('invalid-tour'); }
      const lifetime = simulationClockLifetime(clock);
      if (!lifetime || lifetime.disposed()) return fail('invalid-clock');
      const token = Object.freeze({});
      prepare(token, sampleMapCameraTour(admitted, clock.snapshot.instant), { kind: 'jump' });
      if (lifetime.disposed()) return fail('invalid-clock');
      if (disposed || generation !== intent) return;
      const next: Action = { token, mode: 'tour', tour: admitted, cleanups: new Set(), animating: false };
      if (!replace(next)) return;
      const addCleanup = (release: () => void): void => { if (current(next)) next.cleanups.add(release); else release(); };
      try {
        addCleanup(lifetime.onDispose(() => { if (current(next)) retire('engine', false); }));
        if (!current(next)) return;
        // subscribe delivers accepted snapshots, and defers initial delivery during dispatch.
        // Never substitute sampled currentInstant or a pending desired clock command.
        const release = clock.subscribe(delivered => { sample(next, delivered); });
        addCleanup(release);
        if (!disposed && action === undefined && snapshot.reason === 'engine') fail('unavailable');
      } catch {
        unavailable(next);
        return fail('unavailable');
      }
    },
    stop(): void { active(); retire('stop', true); },
    subscribe(listener: (state: MapCameraSessionSnapshot) => void, options?: { readonly signal?: AbortSignal }): () => void {
      active();
      if (typeof listener !== 'function') return fail('invalid-options');
      const signal = signalOption(options);
      if (signal?.aborted) return () => undefined;
      const subscription: Subscription = { active: true, listener, release() {
        if (!subscription.active) return;
        subscription.active = false; subscriptions.delete(subscription); signal?.removeEventListener('abort', subscription.release);
      } };
      try { signal?.addEventListener('abort', subscription.release, { once: true }); }
      catch { return fail('invalid-options'); }
      if (disposed || signal?.aborted) { subscription.release(); return subscription.release; }
      subscriptions.add(subscription);
      try { listener(snapshot); } catch (error) { report(error); }
      return subscription.release;
    },
    dispose(): void { dispose(); },
  };
}
