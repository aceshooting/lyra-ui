import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { isModifiedOrComposingKey } from '../../../internal/key-guards.js';
import { clamp, finiteCount, finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** Edge of the viewport to which `<lr-sheet>` anchors. */
export type LyraSheetPlacement = 'bottom' | 'top' | 'start' | 'end';

/** Reason `<lr-sheet>` closed or was asked to close. */
export type LyraSheetCloseReason =
  | 'escape'
  | 'backdrop'
  | 'close-button'
  | 'drag'
  | 'api'
  | 'unmount'
  | (string & Record<never, never>);

/** Compatibility alias for {@linkcode LyraSheetCloseReason}. */
export type LyraSheetCloseSource = LyraSheetCloseReason;

/** Event detail emitted by `lr-close-request`, `lr-hide`, and `lr-close`. */
export interface LyraSheetCloseDetail {
  readonly reason: LyraSheetCloseReason;
}

/** Event detail emitted by `lr-hide`. */
export type LyraSheetHideDetail = LyraSheetCloseDetail;

/** Event detail emitted by cancelable `lr-close-request`. */
export interface LyraSheetRequestCloseDetail {
  readonly reason: LyraSheetCloseReason;
}

/** Event detail emitted by `lr-snap-change` when the active detent changes. */
export interface LyraSheetSnapChangeDetail {
  readonly index: number;
  readonly detent: number;
}

/** Allowed values for `placement`. */
export const SHEET_PLACEMENTS: readonly LyraSheetPlacement[] = Object.freeze([
  'bottom',
  'top',
  'start',
  'end',
]);

/** Default ascending detent fractions (`50%` and `90%` of the active viewport axis). */
export const DEFAULT_SHEET_DETENTS: readonly number[] = Object.freeze([0.5, 0.9]);

/** @internal Lowest allowed detent fraction (`5%` of the viewport axis). */
export const MIN_SHEET_DETENT = 0.05;

/** @internal Highest allowed detent fraction (`100%` of the viewport axis). */
export const MAX_SHEET_DETENT = 1;

/** @internal Defensive cap on distinct detents accepted from a single write. */
export const MAX_SHEET_DETENTS = 16;

/** Maximum array positions scanned when normalizing caller-supplied detents. */
const MAX_INSPECTED_DETENTS = 64;

/** Minimum inward/outward pointer velocity (px/ms) that biases snapping to the next detent. */
const SNAP_VELOCITY_THRESHOLD = 0.35;

/** Minimum outward pointer velocity (px/ms) that triggers drag-to-dismiss when `dismissible`. */
const DISMISS_VELOCITY_THRESHOLD = 0.6;

/** Idle time (ms) after the last move sample beyond which release velocity decays to zero. */
const DRAG_VELOCITY_IDLE_MS = 100;

/** Precision used when deduplicating normalized detent values. */
const DETENT_PRECISION = 10_000;

/** Half the smallest step between two detents: values one step apart differ by a hair less than it. */
const DETENT_TOLERANCE = 0.5 / DETENT_PRECISION;

function roundDetent(value: number): number {
  return Math.round(value * DETENT_PRECISION) / DETENT_PRECISION;
}

/** @internal Shows every digit a detent can have, so two detents never read alike. */
export const DETENT_PERCENT_FORMAT: Intl.NumberFormatOptions = Object.freeze({ style: 'percent', maximumFractionDigits: 2 });

/** @internal A detent as a percentage, without rounding noise. */
export function detentPercent(detent: number): number {
  return Math.round(detent * DETENT_PRECISION) / (DETENT_PRECISION / 100);
}

function finalizeDetents(rawValues: readonly number[]): readonly number[] {
  if (rawValues.length === 0) return DEFAULT_SHEET_DETENTS;
  const clamped = rawValues
    .map((entry) => roundDetent(finiteRange(entry, MIN_SHEET_DETENT, MIN_SHEET_DETENT, MAX_SHEET_DETENT)))
    .sort((a, b) => a - b);
  const unique: number[] = [];
  for (const entry of clamped) {
    const prev = unique[unique.length - 1];
    if (prev !== undefined && entry - prev < DETENT_TOLERANCE) continue;
    unique.push(entry);
    if (unique.length >= MAX_SHEET_DETENTS) break;
  }
  return Object.freeze(unique);
}

/**
 * Parses a comma-separated `detents` attribute (e.g. `'0.35,0.65,0.92'`) into a sorted,
 * deduplicated, frozen list of finite fractions in `[0.05, 1]`. Invalid or empty inputs fall back
 * to {@linkcode DEFAULT_SHEET_DETENTS}.
 */
export function parseDetentsAttribute(attribute: string | null): readonly number[] {
  if (typeof attribute !== 'string') return DEFAULT_SHEET_DETENTS;
  const trimmed = attribute.trim();
  if (trimmed.length === 0) return DEFAULT_SHEET_DETENTS;
  const tokens = trimmed.split(',');
  const parsed: number[] = [];
  const limit = Math.min(tokens.length, MAX_INSPECTED_DETENTS);
  for (let index = 0; index < limit; index += 1) {
    const token = tokens[index]!.trim();
    if (token.length === 0) continue;
    const numeric = Number(token);
    if (!Number.isFinite(numeric)) continue;
    parsed.push(numeric);
  }
  return finalizeDetents(parsed);
}

/**
 * Safely normalizes caller-supplied `detents` (array or comma-separated string) without invoking
 * getters on hostile objects or hanging on sparse arrays. Returns a sorted, deduplicated, frozen
 * list of finite fractions in `[0.05, 1]`, or {@linkcode DEFAULT_SHEET_DETENTS} when empty.
 */
export function normalizeDetents(input: unknown): readonly number[] {
  if (typeof input === 'string') return parseDetentsAttribute(input);
  if (!isRuntimeArray(input)) return DEFAULT_SHEET_DETENTS;
  const length = readOwnArrayLength(input);
  if (!length) return DEFAULT_SHEET_DETENTS;
  const parsed: number[] = [];
  const limit = Math.min(length, MAX_INSPECTED_DETENTS);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(input, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const value = descriptor.value;
    if (typeof value === 'number' && Number.isFinite(value)) {
      parsed.push(value);
    } else if (typeof value === 'string' && value.trim().length > 0) {
      const numeric = Number(value.trim());
      if (Number.isFinite(numeric)) parsed.push(numeric);
    }
  }
  return finalizeDetents(parsed);
}

/** Clamps a requested detent index into `[0, detents.length - 1]`. */
export function clampDetentIndex(index: number, detents: readonly number[]): number {
  const maxIndex = Math.max(0, detents.length - 1);
  return finiteInteger(index, 0, 0, maxIndex);
}

/** Returns whether `placement` sizes along the block (`bottom`/`top`) or inline (`start`/`end`) axis. */
export function sheetAxis(placement: LyraSheetPlacement): 'block' | 'inline' {
  return placement === 'bottom' || placement === 'top' ? 'block' : 'inline';
}

/**
 * Sign mapping positive screen-axis pointer movement (`+Y` for block, `+X` for inline) to sheet
 * growth (`+1` grows, `-1` shrinks). Logical `start`/`end` mirror automatically under RTL.
 */
export function dragGrowthSign(
  placement: LyraSheetPlacement,
  direction: 'ltr' | 'rtl',
): 1 | -1 {
  if (placement === 'bottom') return -1;
  if (placement === 'top') return 1;
  const isRtl = direction === 'rtl';
  if (placement === 'start') return isRtl ? -1 : 1;
  return isRtl ? 1 : -1;
}

/**
 * Computes the clamped `[0, 1]` sheet fraction for a pointer drag offset `deltaPx` from `startRatio`
 * across `viewportExtent`.
 */
export function computeDragRatio(
  startRatio: number,
  deltaPx: number,
  viewportExtent: number,
  placement: LyraSheetPlacement,
  direction: 'ltr' | 'rtl',
): number {
  const safeStart = finiteRange(startRatio, DEFAULT_SHEET_DETENTS[0]!, 0, 1);
  const safeExtent = Math.max(1, finiteNumber(viewportExtent, 1));
  const safeDelta = finiteNumber(deltaPx, 0);
  const sign = dragGrowthSign(placement, direction);
  return clamp(safeStart + (sign * safeDelta) / safeExtent, 0, 1);
}

/** Decays release velocity to zero when the pointer paused before release. */
export function effectiveReleaseVelocity(velocityPxPerMs: number, idleMs: number): number {
  const safeVelocity = finiteNumber(velocityPxPerMs, 0);
  const safeIdle = finiteCount(idleMs, 0);
  return safeIdle > DRAG_VELOCITY_IDLE_MS ? 0 : safeVelocity;
}

/** Outcome of releasing a drag gesture on `<lr-sheet>`. */
export type DragSnapOutcome =
  | { readonly action: 'dismiss' }
  | { readonly action: 'snap'; readonly index: number; readonly detent: number };

/**
 * Resolves whether releasing a drag gesture dismisses the sheet or snaps to a detent, incorporating
 * both position and signed growth velocity (`> 0` expanding, `< 0` shrinking/dismissing).
 */
export function resolveDragSnap(params: {
  readonly currentRatio: number;
  readonly startIndex: number;
  readonly detents: readonly number[];
  readonly growthVelocityPxPerMs: number;
  readonly dismissible: boolean;
}): DragSnapOutcome {
  const detents = params.detents.length > 0 ? params.detents : DEFAULT_SHEET_DETENTS;
  const current = finiteRange(params.currentRatio, detents[0]!, 0, 1);
  const startIndex = clampDetentIndex(params.startIndex, detents);
  const velocity = finiteNumber(params.growthVelocityPxPerMs, 0);
  const lowest = detents[0]!;
  const dismissThreshold = lowest * 0.5;

  if (params.dismissible) {
    if (current <= dismissThreshold) return { action: 'dismiss' };
    if (velocity <= -DISMISS_VELOCITY_THRESHOLD && (startIndex === 0 || current < lowest)) {
      return { action: 'dismiss' };
    }
  }

  if (velocity >= SNAP_VELOCITY_THRESHOLD) {
    let targetIndex = detents.length - 1;
    for (let index = 0; index < detents.length; index += 1) {
      if (detents[index]! > current + DETENT_TOLERANCE) {
        targetIndex = index;
        break;
      }
    }
    if (targetIndex <= startIndex && startIndex < detents.length - 1) {
      targetIndex = startIndex + 1;
    }
    return { action: 'snap', index: targetIndex, detent: detents[targetIndex]! };
  }

  if (velocity <= -SNAP_VELOCITY_THRESHOLD) {
    let targetIndex = 0;
    for (let index = detents.length - 1; index >= 0; index -= 1) {
      if (detents[index]! < current - DETENT_TOLERANCE) {
        targetIndex = index;
        break;
      }
    }
    if (targetIndex >= startIndex && startIndex > 0) {
      targetIndex = startIndex - 1;
    }
    return { action: 'snap', index: targetIndex, detent: detents[targetIndex]! };
  }

  let nearestIndex = 0;
  let nearestDistance = Math.abs(detents[0]! - current);
  for (let index = 1; index < detents.length; index += 1) {
    const distance = Math.abs(detents[index]! - current);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }
  return { action: 'snap', index: nearestIndex, detent: detents[nearestIndex]! };
}

/**
 * Resolves the next detent index for keyboard activation on `[part="handle"]`.
 * Supports `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` (RTL-aware for horizontal arrows),
 * `Home`/`End`, and `Space`/`Enter` (cycling detents).
 */
export function resolveHandleKeyAction(
  event: KeyboardEvent,
  currentIndex: number,
  detentCount: number,
  placement: LyraSheetPlacement,
  direction: 'ltr' | 'rtl',
): number | null {
  if (event.defaultPrevented || isModifiedOrComposingKey(event)) return null;
  const count = finiteCount(detentCount, 0);
  if (count <= 0) return null;
  const current = clamp(finiteInteger(currentIndex, 0, 0, count - 1), 0, count - 1);
  const isRtl = direction === 'rtl';

  switch (event.key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case ' ':
    case 'Enter':
      return (current + 1) % count;
    case 'ArrowUp':
      return clamp(current + 1, 0, count - 1);
    case 'ArrowDown':
      return clamp(current - 1, 0, count - 1);
    case 'ArrowRight': {
      const step = placement === 'end' ? (isRtl ? 1 : -1) : (isRtl ? -1 : 1);
      return clamp(current + step, 0, count - 1);
    }
    case 'ArrowLeft': {
      const step = placement === 'end' ? (isRtl ? -1 : 1) : (isRtl ? 1 : -1);
      return clamp(current + step, 0, count - 1);
    }
    default:
      return null;
  }
}
