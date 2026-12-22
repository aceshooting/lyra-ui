import type { ReactiveControllerHost } from 'lit';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';

// Sentinel bounds let CSS `clamp()` handle one-sided constraints.
const NO_MIN_PX = 0;
const NO_MAX_PX = 1_000_000;

/** A fixed-pixel-range constraint for one panel; index-aligned with `sizes`/`panelConstraints`. */
export interface LyraMultiSplitPanelConstraint {
  readonly minPx?: number;
  readonly maxPx?: number;
  readonly minPercent?: number;
  readonly maxPercent?: number;
}

export type LyraMultiSplitConstraintIssueReason =
  | 'minimum-total'
  | 'maximum-total'
  | 'minimum-exceeds-maximum';

export interface LyraMultiSplitConstraintIssueDetail {
  readonly reason: LyraMultiSplitConstraintIssueReason;
  readonly panelCount: number;
  readonly minimumTotal: number;
  readonly maximumTotal: number | null;
  readonly containerSize: number;
}

export interface ConstraintResolution {
  bounds: Array<{ min: number; max: number }>;
  usePanelConstraints: boolean;
  issue?: LyraMultiSplitConstraintIssueDetail;
}

function validBound(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function percentBound(
  pixels: number | undefined,
  percent: number | undefined,
  containerSize: number,
  fallback: number,
  stricter: (left: number, right: number) => number,
): number {
  if (validBound(pixels) && containerSize > 0) {
    const converted = (pixels / containerSize) * 100;
    return validBound(percent) ? stricter(converted, percent) : converted;
  }
  return validBound(percent) ? percent : fallback;
}

export function cssBound(
  pixels: number | undefined,
  percent: number | undefined,
  side: 'min' | 'max',
): string {
  if (!validBound(pixels)) {
    if (validBound(percent)) return `${percent}%`;
    return `${side === 'min' ? NO_MIN_PX : NO_MAX_PX}px`;
  }
  if (!validBound(percent)) return `${pixels}px`;
  return side === 'min' ? `max(${pixels}px, ${percent}%)` : `min(${pixels}px, ${percent}%)`;
}

export function hasClampConstraint(
  constraint: LyraMultiSplitPanelConstraint | null | undefined,
): boolean {
  return (
    !!constraint &&
    (constraint.minPx != null ||
      constraint.maxPx != null ||
      constraint.minPercent != null ||
      constraint.maxPercent != null)
  );
}

export function hasMinPxConstraint(
  constraints: readonly (LyraMultiSplitPanelConstraint | null | undefined)[],
): boolean {
  return constraints.some((constraint) => finiteRange(constraint?.minPx ?? 0, 0, 0) > 0);
}

export function hasPixelConstraint(
  constraints: readonly (LyraMultiSplitPanelConstraint | null | undefined)[],
): boolean {
  return constraints.some(
    (constraint) => finiteRange(constraint?.minPx ?? 0, 0, 0) > 0 || validBound(constraint?.maxPx),
  );
}

export function resolveMultiSplitConstraintBounds(
  panelCount: number,
  panelConstraints: readonly (LyraMultiSplitPanelConstraint | null | undefined)[],
  safeMin: number,
  normalizedDefaultMin: number,
  containerSize: number,
  collapsed: ReadonlySet<number>,
): ConstraintResolution {
  const fallback = Array.from({ length: panelCount }, (_, index) =>
    collapsed.has(index) ? { min: 0, max: 0 } : { min: normalizedDefaultMin, max: Infinity },
  );
  if (panelCount <= 0) return { bounds: [], usePanelConstraints: true };

  const bounds: Array<{ min: number; max: number }> = [];
  let minimumTotal = 0;
  let maximumTotal = 0;
  let hasUnboundedMaximum = false;
  let issueReason: LyraMultiSplitConstraintIssueReason | undefined;

  for (let index = 0; index < panelCount; index++) {
    if (collapsed.has(index)) {
      bounds.push({ min: 0, max: 0 });
      continue;
    }
    const { minPx, maxPx, minPercent, maxPercent } = panelConstraints[index] ?? {};
    const min = percentBound(minPx, minPercent, containerSize, safeMin, Math.max);
    const max = percentBound(maxPx, maxPercent, containerSize, Infinity, Math.min);
    if ([minPx, maxPx, minPercent, maxPercent].some((value) => value != null && !validBound(value))) {
      issueReason ??= 'minimum-exceeds-maximum';
    }
    if (min > max) issueReason ??= 'minimum-exceeds-maximum';
    bounds.push({ min, max });
    minimumTotal += min;
    if (Number.isFinite(max)) maximumTotal += max;
    else hasUnboundedMaximum = true;
  }

  if (issueReason == null && minimumTotal > 100 + 1e-9) issueReason = 'minimum-total';
  if (issueReason == null && !hasUnboundedMaximum && maximumTotal < 100 - 1e-9) {
    issueReason = 'maximum-total';
  }
  if (issueReason == null) return { bounds, usePanelConstraints: true };

  return {
    bounds: fallback,
    usePanelConstraints: false,
    issue: {
      reason: issueReason,
      panelCount,
      minimumTotal,
      maximumTotal: hasUnboundedMaximum ? null : maximumTotal,
      containerSize,
    },
  };
}

export function clampMultiSplitPair(
  sizes: readonly number[],
  bounds: readonly { min: number; max: number }[],
  i: number,
  j: number,
  delta: number,
): number[] {
  const next = [...sizes];
  const currentA = next[i];
  const currentB = next[j];
  if (currentA === undefined || currentB === undefined) return next;
  const pairTotal = currentA + currentB;
  const a = bounds[i] ?? { min: 0, max: Infinity };
  const b = bounds[j] ?? { min: 0, max: Infinity };
  const loRaw = Math.max(a.min, pairTotal - b.max);
  const hiRaw = Math.min(a.max, pairTotal - b.min);
  const lo = Math.min(loRaw, pairTotal);
  const hi = Math.max(hiRaw, lo);
  const clampedA = Math.min(Math.max(currentA + delta, lo), hi);
  next[i] = clampedA;
  next[j] = pairTotal - clampedA;
  return next;
}

export function computeDividerValueRange(
  sizes: readonly number[],
  bounds: readonly { min: number; max: number }[],
  index: number,
  pair: [number, number] | null,
): { min: number; max: number } {
  const [leadingIndex, trailingIndex] = pair ?? [index, index + 1];
  const pairTotal = (sizes[leadingIndex] ?? 0) + (sizes[trailingIndex] ?? 0);
  const leading = bounds[leadingIndex]!;
  const trailing = bounds[trailingIndex]!;
  const min = Math.max(leading.min, pairTotal - trailing.max);
  return {
    min,
    max: Math.max(min, Math.min(leading.max, pairTotal - trailing.min)),
  };
}

export interface MultiSplitGutterDeps {
  readonly baseEl: () => HTMLElement | undefined;
  readonly effectiveOrientation: () => LyraOrientation;
  readonly getContainerSize: () => number;
}

/**
 * Observes `[part="base"]` (for both `minPx` and `maxPx` constraint re-evaluation) and divider
 * extents (when `minPx` constraints need `--_lr-multi-split-gutters`).
 */
export class MultiSplitGutterObserver {
  private readonly host: HTMLElement & ReactiveControllerHost;
  private readonly deps: MultiSplitGutterDeps;
  private readonly resizeObserver: OwnedResizeObserver;
  private readonly frame: OwnedFrame;
  private observerDocument?: Document;
  private observedDividers: HTMLElement[] = [];
  private readonly gutterExtents = new Map<Element, number>();
  private orientation?: LyraOrientation;
  private observedContainerSize = 0;
  private observingDividers = false;

  constructor(host: HTMLElement & ReactiveControllerHost, deps: MultiSplitGutterDeps) {
    this.host = host;
    this.deps = deps;
    this.resizeObserver = new OwnedResizeObserver(host, (entries) => this.onResize(entries));
    this.frame = new OwnedFrame(host);
  }

  reset(): void {
    this.frame.cancel();
    this.resizeObserver.clear();
    this.observerDocument = undefined;
    this.observedDividers = [];
    this.gutterExtents.clear();
    this.orientation = undefined;
    this.observingDividers = false;
    this.deps.baseEl()?.style.removeProperty('--_lr-multi-split-gutters');
  }

  private updateGutterBudget(changed: readonly Element[] = this.observedDividers): void {
    const view = this.host.ownerDocument.defaultView;
    const base = this.deps.baseEl();
    if (!view || !base) return;
    if (!this.observingDividers) {
      base.style.removeProperty('--_lr-multi-split-gutters');
      return;
    }
    const vertical = this.orientation === 'vertical';
    for (const divider of changed) {
      if (divider === base) continue;
      const style = view.getComputedStyle(divider);
      const properties = vertical
        ? ['height', 'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width']
        : ['width', 'padding-left', 'padding-right', 'border-left-width', 'border-right-width'];
      const boxProperties = style.boxSizing === 'border-box' ? properties.slice(0, 1) : properties;
      this.gutterExtents.set(
        divider,
        boxProperties.reduce(
          (size, property) => size + finiteRange(parseFloat(style.getPropertyValue(property)), 0, 0),
          0,
        ),
      );
    }
    let gutters = 0;
    for (const size of this.gutterExtents.values()) gutters += size;
    const value = `${gutters}px`;
    if (base.style.getPropertyValue('--_lr-multi-split-gutters') !== value) {
      base.style.setProperty('--_lr-multi-split-gutters', value);
    }
  }

  sync(enabled: boolean, observeDividers: boolean): void {
    const base = this.deps.baseEl();
    if (!enabled || !this.host.isConnected || !base) {
      this.reset();
      return;
    }
    const ownerDocument = this.host.ownerDocument;
    const dividers = observeDividers
      ? [...base.querySelectorAll<HTMLElement>('[part="divider"]')]
      : [];
    const currentOrientation = this.deps.effectiveOrientation();
    if (
      (this.resizeObserver.active || this.frame.pending) &&
      this.observerDocument === ownerDocument &&
      this.orientation === currentOrientation &&
      this.observingDividers === observeDividers &&
      dividers.length === this.observedDividers.length &&
      dividers.every((divider, index) => divider === this.observedDividers[index])
    ) {
      return;
    }
    this.reset();
    this.orientation = currentOrientation;
    this.observingDividers = observeDividers;
    this.observedDividers = dividers;
    this.observerDocument = ownerDocument;
    this.observedContainerSize = this.deps.getContainerSize();
    this.updateGutterBudget();
    this.frame.schedule(() => {
      if (this.deps.baseEl() !== base) return;
      this.resizeObserver.observe(base, { box: 'border-box' });
      for (const divider of dividers) this.resizeObserver.observe(divider, { box: 'border-box' });
    });
  }

  private onResize(entries: readonly ResizeObserverEntry[]): void {
    if (this.observingDividers) this.updateGutterBudget(entries.map((entry) => entry.target));
    const size = this.deps.getContainerSize();
    if (size !== this.observedContainerSize) {
      this.observedContainerSize = size;
      this.host.requestUpdate();
    }
  }
}
