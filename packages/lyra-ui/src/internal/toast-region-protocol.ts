import { literalSetConverter } from './converters.js';

export type LyraToastPlacement =
  | 'top-start'
  | 'top-center'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-center'
  | 'bottom-end';

/** @internal The one placement vocabulary: an unrecognized value resolves to `top-end`, for the
 * region attribute, the imperative helper's per-placement region lookup and `create()` alike. */
export const TOAST_PLACEMENT = literalSetConverter<LyraToastPlacement>(
  ['top-start', 'top-center', 'top-end', 'bottom-start', 'bottom-center', 'bottom-end'],
  'top-end',
);

/** @internal Structural view of a mounted `<lr-toast>` region so `toast-region.ts` stays free of component imports. */
export interface ToastRegionElement extends HTMLElement {
  placement: LyraToastPlacement;
}

/** @internal Shared protocol between a toast region and the different element types it can own. */
export const TOAST_REGION_ENQUEUE: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/toast-region/enqueue/v1',
) as never;
/** @internal */
export const TOAST_REGION_SET_ACTIVE: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/toast-region/set-active/v1',
) as never;
/** @internal */
export const TOAST_REGION_REJECT: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/toast-region/reject/v1',
) as never;
/** @internal */
export const TOAST_REGION_EVICT: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/toast-region/evict/v1',
) as never;

/** @internal */
export type ToastRegionEvictionReason = 'overflow' | 'rejected';

/** @internal */
export interface ToastRegionEntry extends HTMLElement {
  [TOAST_REGION_SET_ACTIVE](owner: ToastRegionController, active: boolean): void;
  [TOAST_REGION_EVICT](owner: ToastRegionController, reason: ToastRegionEvictionReason): void;
}

/** @internal */
export interface ToastRegionController extends HTMLElement {
  [TOAST_REGION_ENQUEUE](entry: ToastRegionEntry): void;
  [TOAST_REGION_REJECT](entry: ToastRegionEntry): void;
}

/** @internal */
export function isToastRegionEntry(value: Element): value is ToastRegionEntry {
  return typeof (value as Partial<ToastRegionEntry>)[TOAST_REGION_SET_ACTIVE] === 'function' &&
    typeof (value as Partial<ToastRegionEntry>)[TOAST_REGION_EVICT] === 'function';
}

/** @internal */
export function toastRegionControllerFor(value: Element): ToastRegionController | undefined {
  const parent = value.parentElement as Partial<ToastRegionController> | null;
  return parent && typeof parent[TOAST_REGION_ENQUEUE] === 'function' &&
      typeof parent[TOAST_REGION_REJECT] === 'function'
    ? parent as ToastRegionController
    : undefined;
}

/** Origin of a notification dismissal. */
export type NotificationDismissReason = 'programmatic' | 'close-button' | 'timeout';

/** @internal Visibility-paused auto-dismiss timer shared by `lr-alert` and `lr-toast-item`. */
export class AutoDismissTimerController {
  private timerId?: number;
  private timerOwner?: Window;
  private visibilityDocument?: Document;
  private startedAt = 0;
  private elapsed = 0;
  private started = false;
  private generation = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly options: {
      readonly canRun: () => boolean;
      readonly getDuration: () => number;
      readonly zeroTriggersTimeout?: boolean;
      readonly onTimeout: () => void;
      readonly onPause?: () => void;
      readonly onResume?: (remaining: number) => void;
      readonly onVisibilityVisible?: (started: boolean) => void;
    },
  ) {}

  get elapsedMs(): number {
    return this.elapsed;
  }

  get isStarted(): boolean {
    return this.started;
  }

  attachVisibility(): void {
    const doc = this.host.ownerDocument;
    if (this.visibilityDocument === doc) return;
    this.detachVisibility();
    doc.addEventListener('visibilitychange', this.onVisibilityChange);
    this.visibilityDocument = doc;
  }

  detachVisibility(): void {
    this.visibilityDocument?.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.visibilityDocument = undefined;
  }

  private cancelPending(): void {
    if (this.timerId !== undefined) {
      this.timerOwner?.clearTimeout(this.timerId);
      this.timerId = undefined;
      this.timerOwner = undefined;
    }
  }

  clear(): void {
    this.generation += 1;
    this.cancelPending();
    this.elapsed = 0;
    this.startedAt = 0;
    this.started = false;
  }

  resetElapsed(): void {
    this.generation += 1;
    this.cancelPending();
    this.elapsed = 0;
    this.startedAt = 0;
  }

  start(): void {
    this.generation += 1;
    this.cancelPending();
    this.elapsed = 0;
    this.startedAt = 0;
    this.started = true;
    this.resume();
  }

  pause(): void {
    if (this.timerId !== undefined) {
      const owner = this.timerOwner;
      this.cancelPending();
      if (owner) {
        this.elapsed += Math.max(0, owner.performance.now() - this.startedAt);
      }
      this.options.onPause?.();
    }
  }

  resume(): void {
    this.cancelPending();
    const doc = this.host.ownerDocument;
    const owner = doc.defaultView;
    if (!this.started || !owner || !this.host.isConnected || doc.hidden || !this.options.canRun()) return;
    const duration = this.options.getDuration();
    if (!Number.isFinite(duration)) return;
    if (!this.options.zeroTriggersTimeout && duration <= 0) return;
    const remaining = duration - this.elapsed;
    if (remaining <= 0) {
      const gen = ++this.generation;
      if (this.options.zeroTriggersTimeout) {
        owner.queueMicrotask(() => {
          if (gen !== this.generation || !this.started) return;
          if (doc.hidden) return;
          this.started = false;
          this.options.onTimeout();
        });
      } else {
        this.options.onTimeout();
      }
      return;
    }
    this.startedAt = owner.performance.now();
    this.timerOwner = owner;
    const gen = ++this.generation;
    const id = owner.setTimeout(() => {
      if (gen !== this.generation || this.timerId !== id || this.timerOwner !== owner) return;
      if (doc.hidden) {
        this.elapsed += Math.max(0, owner.performance.now() - this.startedAt);
        this.timerId = undefined;
        this.timerOwner = undefined;
        this.options.onPause?.();
        return;
      }
      this.timerId = undefined;
      this.timerOwner = undefined;
      this.options.onTimeout();
    }, remaining);
    this.timerId = id;
    this.options.onResume?.(remaining);
  }

  private readonly onVisibilityChange = (): void => {
    if (this.host.ownerDocument.hidden) {
      this.pause();
    } else {
      this.options.onVisibilityVisible?.(this.started);
      this.resume();
    }
  };
}
