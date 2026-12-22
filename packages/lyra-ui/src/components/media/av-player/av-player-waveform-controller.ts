import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import {
  OwnedIntersectionObserver,
  OwnedResizeObserver,
  readIntersecting,
  watchDevicePixelRatio,
} from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import { MAX_WAVEFORM_PEAKS, paintWaveformBars, reduceWaveformPeaks } from '../../../internal/waveform-peaks.js';
import type { LyraPreparedWaveform } from '../../../utilities/data-preparation.js';

const MAX_AV_PEAKS = MAX_WAVEFORM_PEAKS;
const MAX_CANVAS_DIMENSION = 4096;
const MAX_CANVAS_PIXELS = 8_388_608;
const OWNED_PEAK_COLLECTIONS = new WeakSet<object>();

function ownedPeaks(values: number[]): readonly number[] {
  const snapshot = Object.freeze(values);
  OWNED_PEAK_COLLECTIONS.add(snapshot);
  return snapshot;
}

export const EMPTY_AV_PEAKS = ownedPeaks([]);

/** Read authored descriptors without executing field accessors or inheriting missing positions. */
function waveformField(value: unknown, name: PropertyKey): unknown {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid waveform record');
  const field = Object.getOwnPropertyDescriptor(value, name);
  if (!field || !('value' in field)) throw new TypeError('Invalid waveform field');
  return field.value;
}

function waveformAmplitude(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError('Invalid waveform amplitude');
  }
  return value;
}

/** Admits legacy peak arrays, rejecting oversized or unreadable arrays before indexing entries. */
export function admitAvPeaks(value: unknown): { readonly peaks: readonly number[]; readonly invalid: boolean } {
  let invalid = false;
  try {
    invalid = Array.isArray(value) && sourceCount(waveformField(value, 'length')) > MAX_AV_PEAKS;
  } catch {
    invalid = true;
  }
  if (invalid) return { peaks: EMPTY_AV_PEAKS, invalid: true };
  try {
    if (!Array.isArray(value)) return { peaks: EMPTY_AV_PEAKS, invalid: false };
    if (OWNED_PEAK_COLLECTIONS.has(value)) return { peaks: value as readonly number[], invalid: false };
    const result: number[] = [];
    const length = Math.min(value.length, MAX_AV_PEAKS);
    for (let index = 0; index < length; index += 1) {
      try {
        const candidate = value[index];
        if (typeof candidate === 'number') result.push(finiteRange(candidate, 0, 0, 1));
      } catch {
        // A hostile entry does not discard earlier valid entries.
      }
    }
    return { peaks: ownedPeaks(result), invalid: false };
  } catch {
    return { peaks: EMPTY_AV_PEAKS, invalid: false };
  }
}

export function snapshotWaveform(value: unknown): LyraPreparedWaveform {
  const revision = sourceRevision(waveformField(value, 'revision'));
  const sampleCount = sourceCount(waveformField(value, 'sampleCount'));
  const duration = waveformField(value, 'duration');
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0) {
    throw new RangeError('Invalid waveform duration');
  }
  const counts = waveformField(value, 'counts');
  const source = sourceCount(waveformField(counts, 'sourceCount'));
  const valid = sourceCount(waveformField(counts, 'validCount'));
  const invalid = sourceCount(waveformField(counts, 'invalidCount'));
  if (source !== sampleCount || valid > source || invalid !== source - valid) {
    throw new RangeError('Invalid waveform counts');
  }
  const input = waveformField(value, 'buckets');
  if (!Array.isArray(input)) throw new TypeError('Invalid waveform buckets');
  const length = sourceCount(waveformField(input, 'length'));
  if (length > MAX_AV_PEAKS) throw new RangeError('Invalid waveform buckets');
  const buckets: LyraPreparedWaveform['buckets'][number][] = [];
  let next = 0;
  for (let index = 0; index < length; index += 1) {
    const bucket = waveformField(input, index);
    const startIndex = sourceCount(waveformField(bucket, 'startIndex'));
    const endIndex = sourceCount(waveformField(bucket, 'endIndex'));
    const maxAmplitude = waveformAmplitude(waveformField(bucket, 'maxAmplitude'));
    if (startIndex !== next || endIndex <= startIndex || endIndex > sampleCount || (!valid && maxAmplitude !== 0)) {
      throw new RangeError('Invalid waveform interval');
    }
    buckets.push(Object.freeze({ startIndex, endIndex, maxAmplitude }));
    next = endIndex;
  }
  if (next !== sampleCount) throw new RangeError('Incomplete waveform coverage');
  const first = waveformField(value, 'firstAmplitude');
  const last = waveformField(value, 'lastAmplitude');
  const firstAmplitude = first === null ? null : waveformAmplitude(first);
  const lastAmplitude = last === null ? null : waveformAmplitude(last);
  if (
    (!valid && (firstAmplitude !== null || lastAmplitude !== null)) ||
    (firstAmplitude !== null && firstAmplitude > buckets[0]!.maxAmplitude) ||
    (lastAmplitude !== null && lastAmplitude > buckets.at(-1)!.maxAmplitude)
  ) {
    throw new RangeError('Invalid waveform endpoints');
  }
  return Object.freeze({
    revision,
    sampleCount,
    duration,
    counts: Object.freeze({ sourceCount: source, validCount: valid, invalidCount: invalid }),
    buckets: Object.freeze(buckets),
    firstAmplitude,
    lastAmplitude,
  });
}

/** Merge interval maxima onto physical columns in one monotone walk over both partitions. */
function preparedWaveformPeaks(waveform: LyraPreparedWaveform, maxBars: number): readonly number[] {
  const barCount = Math.max(1, Math.min(MAX_CANVAS_DIMENSION, Math.floor(finiteNumber(maxBars, 1))));
  const peaks = new Array<number>(barCount).fill(0);
  let bucketIndex = 0;
  let bar = 0;
  while (bucketIndex < waveform.buckets.length && bar < barCount) {
    const bucket = waveform.buckets[bucketIndex]!;
    peaks[bar] = Math.max(peaks[bar]!, bucket.maxAmplitude);
    const bucketEnd = bucket.endIndex / waveform.sampleCount;
    const barEnd = (bar + 1) / barCount;
    if (bucketEnd <= barEnd) bucketIndex += 1;
    if (barEnd <= bucketEnd) bar += 1;
  }
  return peaks;
}

function positiveFinite(value: number): number {
  const finite = finiteNumber(value, 1);
  return finite > 0 ? finite : 1;
}

export interface AvWaveformControllerHooks {
  readonly getCanvas: () => HTMLCanvasElement | undefined;
  readonly getHasWaveform: () => boolean;
  readonly getWaveform: () => LyraPreparedWaveform | null;
  readonly getWaveformSnapshot: () => LyraPreparedWaveform | undefined;
  readonly getPeaks: () => readonly number[];
  readonly onRedraw: () => void;
  readonly onPaint: () => void;
}

/**
 * Owns waveform visibility gating, resize/DPR observation, rAF coalescing, and canvas painting for
 * `<lr-av-player>`, using shared owner-realm primitives so cross-document adoption and DPR shifts
 * stay accurate.
 */
export class AvWaveformController {
  // Wait for visibility before drawing unless the owner has no IntersectionObserver.
  visible = false;
  dirty = false;

  private readonly drawFrame: OwnedFrame;
  private readonly visibilityObserver: OwnedIntersectionObserver;
  private readonly resizeObserver: OwnedResizeObserver;
  private resizeWindow?: Window;
  private stopDprWatch?: () => void;
  private observerWindow?: Window;
  private detachedObserverWindow?: Window;
  private resizeObserverWindow?: Window;
  private resizeTarget?: HTMLCanvasElement;
  private lastAllocation?: {
    target: HTMLCanvasElement;
    width: number;
    height: number;
    dpr: number;
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: AvWaveformControllerHooks,
  ) {
    this.drawFrame = new OwnedFrame(host);
    this.visibilityObserver = new OwnedIntersectionObserver(host, (entries) => {
      const nextVisible = readIntersecting(entries, host);
      if (nextVisible === undefined || nextVisible === this.visible) return;
      this.visible = nextVisible;
      if (!this.visible) this.drawFrame.cancel();
      else if (this.dirty) this.scheduleDraw();
    });
    this.resizeObserver = new OwnedResizeObserver(host, (entries) => {
      const target = this.resizeTarget;
      const owner = host.ownerDocument.defaultView;
      if (!target || !owner || !entries.some((entry) => entry.target === target)) return;
      const width = positiveFinite(target.clientWidth);
      const height = positiveFinite(target.clientHeight);
      const dpr = positiveFinite(owner.devicePixelRatio);
      const previous = this.lastAllocation;
      if (
        previous?.target === target &&
        previous.width === width &&
        previous.height === height &&
        previous.dpr === dpr
      ) {
        return;
      }
      this.hooks.onRedraw();
    });
  }

  private readonly onWindowResize = (): void => this.hooks.onRedraw();
  private readonly onDprChange = (): void => this.hooks.onRedraw();

  bindWindow(): void {
    const nextWindow = this.host.isConnected ? this.host.ownerDocument.defaultView : null;
    if (this.resizeWindow === nextWindow) return;
    this.unbindWindow();
    this.resizeWindow = nextWindow ?? undefined;
    this.resizeWindow?.addEventListener('resize', this.onWindowResize);
    this.stopDprWatch = watchDevicePixelRatio(nextWindow, this.onDprChange);
  }

  unbindWindow(): void {
    this.resizeWindow?.removeEventListener('resize', this.onWindowResize);
    this.resizeWindow = undefined;
    this.stopDprWatch?.();
    this.stopDprWatch = undefined;
  }

  syncVisibility(): void {
    const owner = this.host.isConnected && this.hooks.getHasWaveform() ? this.host.ownerDocument.defaultView : null;
    if (this.visibilityObserver.active && this.observerWindow === owner) return;
    // Removing just the waveform also invalidates visibility while the player can still scroll.
    if (owner === null && this.observerWindow) {
      this.detachedObserverWindow = this.observerWindow;
    }

    // A move within the same realm can put the player offscreen; wait for a fresh observation.
    // Cross-document adoption and missing observers still allow eager drawing.
    const needsFreshSameRealm = owner !== null && this.detachedObserverWindow === owner;
    if (owner !== null) this.detachedObserverWindow = undefined;
    this.drawFrame.cancel();
    this.unbindVisibility();
    if (!owner) return;
    if (typeof owner.IntersectionObserver !== 'function') {
      this.visible = true;
      return;
    }
    if (needsFreshSameRealm) this.visible = false;
    this.dirty = true;
    this.observerWindow = owner;
    this.visibilityObserver.observe(this.host);
    if (!this.visibilityObserver.active) {
      this.observerWindow = undefined;
      this.visible = true;
    }
  }

  unbindVisibility(): void {
    this.visibilityObserver.clear();
    this.observerWindow = undefined;
  }

  syncResize(): void {
    const target = this.host.isConnected && this.hooks.getHasWaveform() ? this.hooks.getCanvas() : undefined;
    const owner = target?.ownerDocument.defaultView ?? null;
    if (
      target &&
      owner &&
      this.resizeObserver.active &&
      this.resizeObserverWindow === owner &&
      this.resizeTarget === target
    ) {
      return;
    }
    this.unbindResize();
    if (!target || !owner || typeof owner.ResizeObserver !== 'function') return;
    this.resizeTarget = target;
    this.resizeObserverWindow = owner;
    this.resizeObserver.observe(target);
    if (!this.resizeObserver.active) {
      this.resizeTarget = undefined;
      this.resizeObserverWindow = undefined;
    }
  }

  unbindResize(): void {
    this.resizeObserver.clear();
    this.resizeObserverWindow = undefined;
    this.resizeTarget = undefined;
    this.lastAllocation = undefined;
  }

  release(): void {
    this.unbindWindow();
    this.unbindResize();
    this.drawFrame.cancel();
    // Remember the observer's realm so a reconnect cannot reuse stale visibility.
    this.detachedObserverWindow = this.observerWindow;
    this.unbindVisibility();
    this.dirty = this.hooks.getHasWaveform();
  }

  draw(): void {
    const canvas = this.hooks.getCanvas();
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!this.hooks.getHasWaveform()) {
      this.dirty = false;
      return;
    }
    if (!this.host.isConnected || !canvas || !ownerWindow || !this.visible) {
      this.dirty = true;
      return;
    }
    this.drawFrame.cancel();
    this.dirty = false;
    this.hooks.onPaint();
  }

  private scheduleDraw(): void {
    if (this.drawFrame.pending || !this.host.isConnected) return;
    this.drawFrame.schedule(() => {
      if (this.host.isConnected) this.hooks.onRedraw();
    });
  }

  paint(): void {
    const canvas = this.hooks.getCanvas();
    if (!canvas || !this.hooks.getHasWaveform()) return;
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!ownerWindow) return;
    const dpr = positiveFinite(ownerWindow.devicePixelRatio);
    const width = positiveFinite(canvas.clientWidth);
    const height = positiveFinite(canvas.clientHeight);
    const allocation = resolveBoundedCanvasAllocation({
      cssWidth: width,
      cssHeight: height,
      desiredScale: dpr,
      maxDimension: MAX_CANVAS_DIMENSION,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    this.lastAllocation = { target: canvas, width, height, dpr };
    canvas.width = allocation.pixelWidth;
    canvas.height = allocation.pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = resolveCanvasColor(this.host, 'var(--lr-color-brand)', ownerWindow.getComputedStyle(this.host).color);
    const snapshot = this.hooks.getWaveformSnapshot();
    const peaks = this.hooks.getWaveform() !== null && snapshot
      ? preparedWaveformPeaks(snapshot, canvas.width)
      : reduceWaveformPeaks(this.hooks.getPeaks(), canvas.width);
    paintWaveformBars(ctx, peaks, width, height, allocation.scaleX);
  }
}
