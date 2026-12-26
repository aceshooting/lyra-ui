import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { boundedTicks, niceStep } from '../../../internal/chart-ticks.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteAdd, finiteNumber } from '../../../internal/numbers.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';

/** Semantic role of a single step in a waterfall bridge chart. */
export type LyraWaterfallStepKind = 'delta' | 'subtotal' | 'total';

/** Layout axis orientation of `<lr-waterfall-chart>`. */
export type LyraWaterfallOrientation = 'vertical' | 'horizontal';

/** One ordered step in a waterfall bridge series. */
export interface LyraWaterfallStep {
  readonly id?: string;
  readonly label: string;
  readonly value: number;
  readonly kind?: LyraWaterfallStepKind;
  readonly color?: string;
  readonly note?: string;
}

/** Detail payload emitted by `lr-step-select`. */
export interface LyraWaterfallStepEventDetail {
  readonly id: string;
  readonly index: number;
  readonly step: LyraWaterfallStep;
  readonly kind: LyraWaterfallStepKind;
  readonly start: number;
  readonly end: number;
  readonly delta: number;
  readonly runningTotal: number;
}

/** Detail payload emitted by `lr-step-hover`. Fields are `null` when inspection clears. */
export interface LyraWaterfallHoverEventDetail {
  readonly id: string | null;
  readonly index: number | null;
  readonly step: LyraWaterfallStep | null;
  readonly kind: LyraWaterfallStepKind | null;
  readonly start: number | null;
  readonly end: number | null;
  readonly delta: number | null;
  readonly runningTotal: number | null;
}

/** Typed custom events emitted by `<lr-waterfall-chart>`. */
export interface LyraWaterfallChartEventMap {
  'lr-step-select': CustomEvent<LyraWaterfallStepEventDetail>;
  'lr-step-hover': CustomEvent<LyraWaterfallHoverEventDetail>;
}

/** Visual classification for bar fill and SVG hatch pattern encoding. */
export type WaterfallPolarity = 'positive' | 'negative' | 'neutral' | 'subtotal' | 'total';

/** Normalized step with bridge coordinates and running total computed. */
export interface ResolvedWaterfallStep {
  readonly id: string;
  readonly index: number;
  readonly step: LyraWaterfallStep;
  readonly label: string;
  readonly kind: LyraWaterfallStepKind;
  readonly polarity: WaterfallPolarity;
  readonly start: number;
  readonly end: number;
  readonly delta: number;
  readonly runningTotal: number;
  readonly color?: string;
  readonly note?: string;
}

/** Complete normalized data domain for rendering a waterfall chart. */
export interface WaterfallModel {
  readonly steps: readonly ResolvedWaterfallStep[];
  readonly minValue: number;
  readonly maxValue: number;
  readonly axisMin: number;
  readonly axisMax: number;
  readonly ticks: readonly number[];
  readonly truncated: boolean;
}

const MAX_RENDERED_STEPS = 200;
const MAX_SCANNED_STEPS = 10_000;
const TARGET_AXIS_TICKS = 5;
const MAX_AXIS_TICKS = 12;

/** Frozen cleared payload emitted when hover/focus leaves all bars. */
export const EMPTY_HOVER_DETAIL: LyraWaterfallHoverEventDetail = Object.freeze({
  id: null,
  index: null,
  step: null,
  kind: null,
  start: null,
  end: null,
  delta: null,
  runningTotal: null,
});

/** Builds a frozen event detail object for a resolved step. */
export function waterfallStepDetail(resolved: ResolvedWaterfallStep): LyraWaterfallStepEventDetail {
  return Object.freeze({
    id: resolved.id,
    index: resolved.index,
    step: resolved.step,
    kind: resolved.kind,
    start: resolved.start,
    end: resolved.end,
    delta: resolved.delta,
    runningTotal: resolved.runningTotal,
  });
}

function normalizeSignedZero(value: number): number {
  return value === 0 ? 0 : value;
}

function resolveStepKind(raw: unknown): LyraWaterfallStepKind {
  if (raw === 'subtotal' || raw === 'total') return raw;
  return 'delta';
}

function allocateStepId(rawId: unknown, index: number, seen: Set<string>): string {
  const base = typeof rawId === 'string' && rawId.trim().length > 0 ? rawId.trim() : `step-${index}`;
  if (!seen.has(base)) {
    seen.add(base);
    return base;
  }
  let suffix = index;
  let candidate = `${base}-${suffix}`;
  while (seen.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  seen.add(candidate);
  return candidate;
}

function computeAxisDomain(minValue: number, maxValue: number): {
  readonly axisMin: number;
  readonly axisMax: number;
  readonly ticks: readonly number[];
} {
  if (minValue === maxValue) {
    return { axisMin: 0, axisMax: 1, ticks: Object.freeze([0, 1]) };
  }
  const span = maxValue - minValue;
  if (!Number.isFinite(span)) {
    return { axisMin: minValue, axisMax: maxValue, ticks: Object.freeze([minValue, 0, maxValue]) };
  }
  const stepSize = niceStep(span, TARGET_AXIS_TICKS);
  const rawAxisMin = Math.floor(minValue / stepSize) * stepSize + 0;
  const rawAxisMax = Math.ceil(maxValue / stepSize) * stepSize + 0;
  const axisMin = Number.isFinite(rawAxisMin) ? rawAxisMin : minValue;
  const axisMax = Number.isFinite(rawAxisMax) && rawAxisMax > axisMin ? rawAxisMax : maxValue;
  const ticks = boundedTicks(axisMin, axisMax, stepSize, MAX_AXIS_TICKS);
  return { axisMin, axisMax, ticks: Object.freeze(ticks) };
}

/**
 * Normalizes caller-supplied steps into a bounded, finite waterfall bridge model.
 * Malformed entries (non-objects, accessor-only fields, missing/blank labels) are omitted safely
 * without breaking valid neighbors.
 */
export function buildWaterfallModel(rawSteps: unknown): WaterfallModel {
  if (!isRuntimeArray(rawSteps)) {
    return Object.freeze({
      steps: Object.freeze([]),
      minValue: 0,
      maxValue: 0,
      axisMin: 0,
      axisMax: 1,
      ticks: Object.freeze([0, 1]),
      truncated: false,
    });
  }

  const length = readOwnArrayLength(rawSteps) ?? 0;
  const scanLimit = Math.min(length, MAX_SCANNED_STEPS);
  const resolved: ResolvedWaterfallStep[] = [];
  const seenIds = new Set<string>();
  let runningTotal = 0;
  let minValue = 0;
  let maxValue = 0;
  let truncated = length > MAX_SCANNED_STEPS;

  for (let rawIndex = 0; rawIndex < scanLimit; rawIndex += 1) {
    const descriptor = getOwnDataDescriptor(rawSteps, String(rawIndex));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const entry = descriptor.value;
    if (!isSafeNonArrayObject(entry)) continue;

    const rawLabel = readOwnDataValue(entry, 'label');
    if (typeof rawLabel !== 'string' || rawLabel.trim().length === 0) continue;

    if (resolved.length >= MAX_RENDERED_STEPS) {
      truncated = true;
      break;
    }

    const index = resolved.length;
    const label = rawLabel;
    const kind = resolveStepKind(readOwnDataValue(entry, 'kind'));
    const rawValue = readOwnDataValue(entry, 'value');
    const hasFiniteValue = typeof rawValue === 'number' && Number.isFinite(rawValue);
    const id = allocateStepId(readOwnDataValue(entry, 'id'), index, seenIds);
    const color = sanitizeCssColor(readOwnDataValue(entry, 'color'));
    const rawNote = readOwnDataValue(entry, 'note');
    const note = typeof rawNote === 'string' && rawNote.trim().length > 0 ? rawNote.trim() : undefined;

    let start: number;
    let end: number;
    let delta: number;
    let polarity: WaterfallPolarity;

    if (kind === 'delta') {
      delta = normalizeSignedZero(hasFiniteValue ? finiteNumber(rawValue, 0) : 0);
      start = runningTotal;
      end = normalizeSignedZero(finiteAdd(runningTotal, delta));
      runningTotal = end;
      polarity = delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'neutral';
    } else {
      const target = normalizeSignedZero(hasFiniteValue ? finiteNumber(rawValue, runningTotal) : runningTotal);
      start = 0;
      end = target;
      delta = normalizeSignedZero(finiteAdd(target, -runningTotal));
      runningTotal = end;
      polarity = kind;
    }

    minValue = Math.min(minValue, start, end);
    maxValue = Math.max(maxValue, start, end);

    const stepRecord: LyraWaterfallStep = Object.freeze({
      id,
      label,
      value: kind === 'delta' ? delta : end,
      kind,
      ...(color === undefined ? {} : { color }),
      ...(note === undefined ? {} : { note }),
    });

    resolved.push(
      Object.freeze({
        id,
        index,
        step: stepRecord,
        label,
        kind,
        polarity,
        start,
        end,
        delta,
        runningTotal,
        ...(color === undefined ? {} : { color }),
        ...(note === undefined ? {} : { note }),
      }),
    );
  }

  const { axisMin, axisMax, ticks } = computeAxisDomain(minValue, maxValue);
  return Object.freeze({
    steps: Object.freeze(resolved),
    minValue,
    maxValue,
    axisMin,
    axisMax,
    ticks,
    truncated,
  });
}

/**
 * Formats a numeric waterfall value using a caller formatter (guarded against throws/nullish)
 * or `Intl.NumberFormat(locale)` with explicit `+`/`-` signs for non-zero deltas.
 */
export function formatWaterfallValue(
  value: number,
  locale: string,
  options: {
    readonly explicitSign?: boolean;
    readonly step?: LyraWaterfallStep;
    readonly formatter?: (value: number, step?: LyraWaterfallStep) => string;
  } = {},
): string {
  const safe = normalizeSignedZero(finiteNumber(value, 0));
  const custom = callerFormatterText(options.formatter, safe, options.step);
  if (custom !== undefined) return custom;

  const signDisplay = options.explicitSign ? 'exceptZero' : 'auto';
  const magnitude = Math.abs(safe);
  if (magnitude > 0 && magnitude < 1e-18) {
    return getNumberFormat(locale, {
      notation: 'scientific',
      maximumSignificantDigits: 3,
      signDisplay,
    }).format(safe);
  }
  const maxDigits = chartValueFractionDigits(safe, 2);
  return getNumberFormat(locale, {
    maximumFractionDigits: maxDigits,
    signDisplay,
  }).format(safe);
}
