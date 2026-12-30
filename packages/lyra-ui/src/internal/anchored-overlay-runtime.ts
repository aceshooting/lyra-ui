import { animationFinishes } from './css-motion-time.js';
import { afterFrameOrHidden } from './owner-animation-frame.js';
import type {
  AnchoredSurfaceOptions,
  AnchoredSurfaceSession,
  PlaceStrategy,
  VirtualAnchor,
  releaseTopLayer,
  trackRect,
} from './positioner.js';

type AnchoredSurfacePlacement = (
  anchor: Element | VirtualAnchor,
  popup: HTMLElement,
  opts?: AnchoredSurfaceOptions,
) => () => void;

type AnchoredSurfaceSessionPlacement = (
  anchor: Element | VirtualAnchor,
  popup: HTMLElement,
  opts?: AnchoredSurfaceOptions,
) => AnchoredSurfaceSession;

/** The positioning capability loaded on the first anchored surface open. */
export interface AnchoredOverlayRuntime {
  /** `placeAnchoredSurface()` in the default runtime: `place()` plus the top-layer escape. */
  place: AnchoredSurfacePlacement;
  /** Retained geometry updates; optional for injected runtimes implementing only `place()`. */
  placeSession?: AnchoredSurfaceSessionPlacement;
  trackRect: typeof trackRect;
  /** Releases a top-layer promotion explicitly, for a surface that stops being an overlay without
   *  settling through `[hidden]`. Optional so injected test runtimes stay valid. */
  releaseTopLayer?: typeof releaseTopLayer;
}

type AnchoredOverlayRuntimeLoader = () => Promise<AnchoredOverlayRuntime>;
export type DeferredOperationHandle = (() => void) & { ready: Promise<boolean> };
export type DeferredPlacementSession = DeferredOperationHandle & Pick<AnchoredSurfaceSession, 'invalidate' | 'update' | 'isActive'>;

export interface DeferredPlaceReadyOptions extends AnchoredSurfaceOptions {
  /** Skip the temporary `visibility: hidden !important` conceal when the built-in positioner is
   *  already loaded in memory, since placement resolves in the same turn's microtask queue before
   *  any frame paints and skipping inherited `visibility` toggles avoids dirtying popup descendants. */
  concealWhenLoaded?: boolean | undefined;
}

const defaultRuntimeLoader: AnchoredOverlayRuntimeLoader = () =>
  import('./positioner.js').then((runtime) => ({
    place: runtime.placeAnchoredSurface,
    placeSession: runtime.placeAnchoredSurfaceSession,
    trackRect: runtime.trackRect,
    releaseTopLayer: runtime.releaseTopLayer,
  }));
let runtimeLoader = defaultRuntimeLoader;
let runtimePromise: Promise<AnchoredOverlayRuntime> | undefined;
let resolvedRuntime: AnchoredOverlayRuntime | undefined;

const topLayerReleaseGeneration = new WeakMap<HTMLElement, number>();

function bumpTopLayerReleaseGeneration(popup: HTMLElement): number {
  const next = (topLayerReleaseGeneration.get(popup) ?? 0) + 1;
  topLayerReleaseGeneration.set(popup, next);
  return next;
}

/** Whether the built-in positioning runtime is already loaded in memory, so placement settles
 *  within the current turn's microtask queue before any paint or input event can occur. */
export function isAnchoredOverlayRuntimeReady(): boolean {
  return runtimeLoader === defaultRuntimeLoader && resolvedRuntime !== undefined;
}

/** Loads and caches the positioning runtime shared by every deferred anchored surface. */
export function loadAnchoredOverlayRuntime(): Promise<AnchoredOverlayRuntime> {
  if (runtimePromise) return runtimePromise;
  const pending: Promise<AnchoredOverlayRuntime> = runtimeLoader().then(
    (runtime) => {
      if (runtimePromise === pending) resolvedRuntime = runtime;
      return runtime;
    },
    (error: unknown) => {
      if (runtimePromise === pending) {
        runtimePromise = undefined;
        resolvedRuntime = undefined;
      }
      throw error;
    },
  );
  return (runtimePromise = pending);
}

type PendingVisibility = readonly [value: string, priority: string];

const activePlacementByPopup = new WeakMap<HTMLElement, () => void>();

function claimPendingStrategy(popup: HTMLElement, strategy: PlaceStrategy | undefined): void {
  activePlacementByPopup.get(popup)?.();
  // The runtime chunk loads asynchronously, so until the first placement pass writes it the popup
  // would sit at its stylesheet `position: absolute` baseline, laid out at an unresolved origin
  // inside whichever ancestor scroller it lives in -- widening that scroller for the frames before
  // placement, or for the whole fade when the surface closes before placement ran. Claim the
  // resolved strategy now, exactly as place() will, and never revert it on dispose.
  const nextStrategy = strategy ?? 'fixed';
  if (popup.style.position !== nextStrategy) popup.style.position = nextStrategy;
}

function concealPendingPopup(popup: HTMLElement, strategy: PlaceStrategy | undefined): PendingVisibility {
  claimPendingStrategy(popup, strategy);
  const pending: PendingVisibility = [
    popup.style.visibility,
    popup.style.getPropertyPriority('visibility'),
  ];
  popup.style.setProperty('visibility', 'hidden', 'important');
  return pending;
}

/** Lifts this operation's conceal at most once, so a later conceal by another owner survives. */
function pendingConcealRelease(popup: HTMLElement, pending: PendingVisibility): () => void {
  let concealed = true;
  return () => {
    if (!concealed) return;
    concealed = false;
    releasePendingPopup(popup, pending);
  };
}

function releasePendingPopup(popup: HTMLElement, pending: PendingVisibility): void {
  const [value, priority] = pending;
  if (
    popup.style.visibility !== 'hidden' ||
    popup.style.getPropertyPriority('visibility') !== 'important'
  ) {
    return;
  }
  popup.style.setProperty('visibility', value, priority);
}

/**
 * Starts positioning after the shared runtime chunk resolves and remains synchronously disposable.
 * `onUnavailable` runs when this placement cannot start, because the runtime could not be loaded or
 * its setup failed. The surface stays concealed then, so the caller has to close it instead of
 * leaving it open unseen; the next opening tries again.
 */
export function deferredPlace(
  anchor: Element | VirtualAnchor,
  popup: HTMLElement,
  options: AnchoredSurfaceOptions | undefined,
  onUnavailable: () => void,
): () => void {
  return deferredPlaceReady(anchor, popup, options, onUnavailable);
}

/** Adds first-placement readiness for callers whose open lifecycle must wait for real geometry. */
export function deferredPlaceReady(
  anchor: Element | VirtualAnchor,
  popup: HTMLElement,
  options: DeferredPlaceReadyOptions = {},
  onUnavailable?: () => void,
): DeferredOperationHandle {
  const { concealWhenLoaded, ...placeOptions } = options;
  if (placeOptions.topLayer) bumpTopLayerReleaseGeneration(popup);
  const shouldConceal = concealWhenLoaded !== false || !isAnchoredOverlayRuntimeReady();
  const release = shouldConceal
    ? pendingConcealRelease(popup, concealPendingPopup(popup, placeOptions.strategy))
    : (claimPendingStrategy(popup, placeOptions.strategy), () => {});
  let active = true;
  let cleanup: (() => void) | undefined;
  let settle: ((value: boolean) => void) | undefined;
  const ready = new Promise<boolean>((resolve) => {
    settle = resolve;
  });

  const dispose = (() => {
    if (!active) return;
    active = false;
    activePlacementByPopup.delete(popup);
    // Release before cleanup: a placement started re-entrantly from cleanup conceals afresh, and
    // that newer conceal is not this operation's to lift.
    release();
    cleanup?.();
    settle?.(false);
  }) as DeferredOperationHandle;
  activePlacementByPopup.set(popup, dispose);
  const fail = (): void => {
    if (!settle || !active) return;
    settle(false);
    settle = undefined;
    onUnavailable?.();
  };

  void loadAnchoredOverlayRuntime()
    .then((runtime) => {
      if (!active) return;
      try {
        const next = runtime.place(anchor, popup, {
          ...placeOptions,
          onPlaced: (result) => {
            if (!active) return;
            if (settle) {
              release();
              settle(true);
              settle = undefined;
            }
            placeOptions.onPlaced?.(result);
          },
          onFailed: fail,
        });
        if (active) cleanup = next;
        else next();
      } catch {
        fail();
      }
    }, fail);

  dispose.ready = ready;
  return dispose;
}

/** Defers one retained placement session, including invalidation while its runtime is loading. */
export function deferredPlaceSession(
  ...args: Parameters<AnchoredSurfacePlacement>
): DeferredPlacementSession {
  const [anchor, popup, options = {}] = args;
  if (options.topLayer) bumpTopLayerReleaseGeneration(popup);
  const release = pendingConcealRelease(popup, concealPendingPopup(popup, options.strategy));
  let active = true, suspended = false, starting = false, failed = false;
  let generation = 0;
  let runtime: AnchoredOverlayRuntime | undefined;
  let cleanup: (() => void) | undefined;
  let retained: AnchoredSurfaceSession | undefined;
  let settle: ((value: boolean) => void) | undefined;
  const ready = new Promise<boolean>(resolve => { settle = resolve; });
  const finish = (value: boolean): void => { settle?.(value); settle = undefined; };

  const dispose = (): void => {
    if (!active) return;
    active = false;
    if (activePlacementByPopup.get(popup) === dispose) activePlacementByPopup.delete(popup);
    const stop = cleanup; cleanup = undefined; retained = undefined;
    release();
    stop?.();
    finish(false);
  };
  activePlacementByPopup.set(popup, dispose);

  const start = (propagateFailure = false): void => {
    if (!active || suspended || starting || failed || cleanup || !runtime) return;
    const installed = generation, capability = runtime.placeSession;
    starting = true;
    try {
      const placementOptions: AnchoredSurfaceOptions = {
        ...options,
        onPlaced: result => {
          if (!active || suspended || !capability && installed !== generation) return;
          if (settle) { release(); finish(true); }
          options.onPlaced?.(result);
        },
        onFailed: () => finish(false),
      };
      const next = capability ? capability.call(runtime, anchor, popup, placementOptions) : runtime.place(anchor, popup, placementOptions);
      if (!active) { next(); return; }
      cleanup = next;
      retained = capability ? next as AnchoredSurfaceSession : undefined;
      // An injected runtime may publish synchronously and let that callback replace the request.
      if (suspended || installed !== generation) {
        if (retained) retained.invalidate();
        else { cleanup = undefined; next(); }
      }
    } catch (error) {
      failed = true; finish(false);
      if (propagateFailure) throw error;
    } finally { starting = false; }
    if (active && !suspended && installed !== generation) {
      if (retained) retained.update();
      else start(propagateFailure);
    }
  };

  const operation: DeferredPlacementSession = Object.assign(dispose, {
    ready,
    // A retained runtime may fail closed after its first successful publication. Read its live
    // lifetime rather than treating first-placement readiness as a permanent health signal.
    isActive(): boolean { return active && !failed && (retained?.isActive() ?? true); },
    invalidate(): void {
      if (!active) return;
      suspended = true; generation++;
      if (retained) retained.invalidate();
      else { const stop = cleanup; cleanup = undefined; stop?.(); }
    },
    update(): void {
      if (!active) return;
      suspended = false;
      if (retained) retained.update();
      else start(true);
    },
  });
  void loadAnchoredOverlayRuntime().then(value => { runtime = value; start(); }, () => { failed = true; finish(false); });
  return operation;
}

/** Waits for the current placement generation; a replacement supersedes a cancelled handle. */
export async function waitForDeferredPlacement(
  current: () => DeferredOperationHandle | undefined,
): Promise<boolean> {
  let operation: DeferredOperationHandle | undefined;
  while ((operation = current())) {
    const positioned = await operation.ready;
    // A superseded placement cannot satisfy a newer open, even when its first onPlaced callback
    // settled successfully before the waiting transition resumed.
    if (operation !== current()) continue;
    if (positioned) return true;
    return false;
  }
  return true;
}

/** @internal Waits for the next paint and the popup's current animations without settling a superseded open. */
export async function awaitPopupAnimations(
  host: HTMLElement,
  popup: () => Element | null,
  isCurrent: () => boolean,
): Promise<boolean> {
  const ownerDocument = host.ownerDocument;
  if (!isCurrent()) return false;
  if (!host.isConnected) return true;
  if (ownerDocument.defaultView) await afterFrameOrHidden(ownerDocument);
  if (host.ownerDocument !== ownerDocument || !isCurrent()) return false;
  const element = popup();
  const animations = (typeof element?.getAnimations === 'function' ? element.getAnimations({ subtree: true }) : undefined) ?? [];
  await Promise.all(animations.filter(animationFinishes).map(animation => animation.finished.catch(() => undefined)));
  return host.ownerDocument === ownerDocument && isCurrent();
}

/** Shared show/hide ordering; hosts keep their own veto, placement-failure and event policies. */
export async function settlePopupTransition(options: {
  host: { readonly updateComplete: Promise<unknown>; readonly ownerDocument?: Document };
  /** The element whose animations a settle waits for; ignored when `animate` is given. */
  popup?: () => Element | null;
  isCurrent: () => boolean;
  waitForPosition?: () => Promise<boolean>;
  /** Replaces the wait for the popup's running animations with the host's own motion. */
  animate?: () => Promise<void>;
  conceal?: () => void;
  onSettled: () => void;
}): Promise<void> {
  const { host, isCurrent } = options;
  const ownerDocument = host.ownerDocument;
  const current = (): boolean => host.ownerDocument === ownerDocument && isCurrent();
  await host.updateComplete;
  if (!current()) return;
  if (options.waitForPosition) {
    if (!await options.waitForPosition() || !current()) return;
    await host.updateComplete;
    if (!current()) return;
  }
  if (options.animate) {
    await options.animate();
    if (!current()) return;
  } else if (!await awaitPopupAnimations(host as unknown as HTMLElement, options.popup ?? (() => null), current)) return;
  if (options.conceal) {
    options.conceal();
    await host.updateComplete;
    if (!current()) return;
  }
  options.onSettled();
}

/** Resolves superseded show/hide callers without emitting a stale lifecycle event. */
export class PopupTransitionWaiters<EventName extends string> {
  readonly #waiters = new Map<EventName, Set<() => void>>();

  wait(event: EventName): Promise<void> {
    return new Promise<void>(resolve => {
      const waiters = this.#waiters.get(event) ?? new Set<() => void>();
      waiters.add(resolve);
      this.#waiters.set(event, waiters);
    });
  }

  resolve(event: EventName): void {
    const waiters = this.#waiters.get(event);
    if (!waiters) return;
    this.#waiters.delete(event);
    for (const resolve of waiters) resolve();
  }
}

/** Starts raw-rect tracking after the shared runtime chunk resolves and remains disposable. */
export function deferredTrackRect(...args: Parameters<typeof trackRect>): () => void {
  let active = true;
  let cleanup: (() => void) | undefined;
  void loadAnchoredOverlayRuntime()
    .then((runtime) => {
      if (!active) return;
      const next = runtime.trackRect(...args);
      if (active) cleanup = next;
      else next();
    })
    .catch(() => undefined);
  return () => {
    if (!active) return;
    active = false;
    cleanup?.();
    cleanup = undefined;
  };
}

/** @internal Replaces and clears the cached loader for deterministic deferred-runtime tests. */
export function __setAnchoredOverlayRuntimeLoaderForTesting(
  loader: AnchoredOverlayRuntimeLoader | undefined,
): void {
  runtimeLoader = loader ?? defaultRuntimeLoader;
  runtimePromise = undefined;
  resolvedRuntime = undefined;
}

/**
 * The placement options of an opt-in `top-layer` surface: a top-layer popup lays out against the
 * viewport, so it is always placed `fixed`, whatever strategy the surface otherwise resolves to.
 */
export function topLayerPlacement(
  topLayer: boolean,
  strategy: PlaceStrategy,
): { strategy: PlaceStrategy; topLayer: boolean } {
  return { strategy: topLayer ? 'fixed' : strategy, topLayer };
}

/** Removes the inline styles a placement leaves behind, for a panel that stays visible unplaced. */
export function clearPlacementStyles(popup: HTMLElement): void {
  for (const property of [
    'position',
    'margin',
    'left',
    'top',
    '--lr-positioner-available-inline-size',
    '--lr-positioner-available-block-size',
  ]) popup.style.removeProperty(property);
}

/**
 * Placement never demotes on its own, so a surface whose `topLayer` was just switched off calls
 * this before re-placing to release the forced promotion; the next run promotes again only if an
 * ancestor traps the popup. A caller placing synchronously with an already loaded runtime must
 * pass it here, so the release precedes that placement. Returns the flag for the next call.
 */
export function syncTopLayerRelease(
  popup: HTMLElement,
  wasPromoted: boolean | undefined,
  topLayer: boolean,
  runtime?: AnchoredOverlayRuntime,
): boolean {
  const token = bumpTopLayerReleaseGeneration(popup);
  if (wasPromoted && !topLayer) {
    const activeRuntime = runtime ?? resolvedRuntime;
    if (activeRuntime) {
      activeRuntime.releaseTopLayer?.(popup);
      return topLayer;
    }
    void loadAnchoredOverlayRuntime().then(
      (loaded) => {
        if (topLayerReleaseGeneration.get(popup) === token) {
          loaded.releaseTopLayer?.(popup);
        }
      },
      () => undefined,
    );
  }
  return topLayer;
}
