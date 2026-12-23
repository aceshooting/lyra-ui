import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { finiteCount, finiteRange } from '../../../internal/numbers.js';
import {
  MAX_RENDERED_LYRA_SPANS,
  normalizeLyraSpanKind,
  normalizeLyraSpanStatus,
  type LyraSpan,
} from './span-shared.js';

/** A source span remains an opaque identity after its admitted data fields have been copied. */
interface CanonicalLyraSpan {
  readonly source: object;
  readonly span: LyraSpan;
}

const normalizedSpanCache = new WeakMap<readonly unknown[], readonly CanonicalLyraSpan[]>();

function readSafeDescriptorValue(value: object, property: PropertyKey): { readonly unsafe: boolean; readonly value: unknown } {
  const descriptor = getOwnDataDescriptor(value, property);
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return { unsafe: true, value: undefined };
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) return { unsafe: false, value: undefined };
  return { unsafe: false, value: descriptor.value };
}

function projectLyraSpan(value: unknown): CanonicalLyraSpan | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const idField = readSafeDescriptorValue(value, 'id');
    const parentIdField = readSafeDescriptorValue(value, 'parentId');
    const nameField = readSafeDescriptorValue(value, 'name');
    const kindField = readSafeDescriptorValue(value, 'kind');
    const startField = readSafeDescriptorValue(value, 'startMs');
    const endField = readSafeDescriptorValue(value, 'endMs');
    const statusField = readSafeDescriptorValue(value, 'status');
    const tokensInField = readSafeDescriptorValue(value, 'tokensIn');
    const tokensOutField = readSafeDescriptorValue(value, 'tokensOut');
    const costTextField = readSafeDescriptorValue(value, 'costText');
    const detailField = readSafeDescriptorValue(value, 'detail');
    if (
      idField.unsafe ||
      parentIdField.unsafe ||
      nameField.unsafe ||
      kindField.unsafe ||
      startField.unsafe ||
      endField.unsafe ||
      statusField.unsafe ||
      tokensInField.unsafe ||
      tokensOutField.unsafe ||
      costTextField.unsafe ||
      detailField.unsafe
    ) {
      return undefined;
    }

    const id = idField.value;
    const start = startField.value;
    const end = endField.value;
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof start !== 'number' ||
      !Number.isFinite(start) ||
      (end != null && (typeof end !== 'number' || !Number.isFinite(end)))
    ) {
      return undefined;
    }

    const startMs = finiteRange(start, 0, 0, Number.MAX_SAFE_INTEGER);
    const endMs = end == null
      ? undefined
      : finiteRange(end, startMs, startMs, Number.MAX_SAFE_INTEGER);
    const parentId = parentIdField.value;
    const name = nameField.value;
    const tokensIn = tokensInField.value;
    const tokensOut = tokensOutField.value;
    const costText = costTextField.value;
    const detail = detailField.value;
    const span: LyraSpan = {
      id,
      name: typeof name === 'string' ? name : '',
      kind: normalizeLyraSpanKind(kindField.value),
      startMs,
      status: normalizeLyraSpanStatus(statusField.value),
    };
    if (endMs !== undefined) span.endMs = endMs;
    if (typeof parentId === 'string' && parentId.length > 0) span.parentId = parentId;
    if (typeof tokensIn === 'number') span.tokensIn = tokensIn;
    if (typeof tokensOut === 'number') span.tokensOut = tokensOut;
    if (typeof costText === 'string') span.costText = costText;
    if (typeof detail === 'string') span.detail = detail;
    Object.freeze(span);
    return Object.freeze({ source: value, span });
  } catch {
    return undefined;
  }
}

function canonicalLyraSpans(values: readonly unknown[]): readonly CanonicalLyraSpan[] {
  let cacheable = false;
  try {
    cacheable = Object.isFrozen(values);
  } catch {
    return [];
  }
  if (cacheable) {
    const cached = normalizedSpanCache.get(values);
    if (cached) return cached;
  }
  const canonical: CanonicalLyraSpan[] = [];
  const seenIds = new Set<string>();
  try {
    for (const value of values) {
      const projected = projectLyraSpan(value);
      if (!projected || seenIds.has(projected.span.id)) continue;
      seenIds.add(projected.span.id);
      canonical.push(projected);
    }
  } catch {
    return [];
  }
  const result = Object.freeze(canonical);
  if (cacheable) normalizedSpanCache.set(values, result);
  return result;
}

/** Stable component-owned projection; public callers receive independent mutable containers. @internal */
interface InternalLyraSpanProjection {
  readonly spans: readonly LyraSpan[];
  readonly byId: ReadonlyMap<string, LyraSpan>;
  readonly truncated: boolean;
  readonly extentEndMs: number;
}

function protectedSpanProjection(spans: LyraSpan[], sourceCount: number, extentEndMs: number): InternalLyraSpanProjection {
  const backing = new Map<string, LyraSpan>();
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index]!;
    backing.set(span.id, span);
  }
  const byId: ReadonlyMap<string, LyraSpan> = Object.freeze({
    get size() { return backing.size; },
    get: (key: string) => backing.get(key),
    has: (key: string) => backing.has(key),
    entries: () => backing.entries(),
    keys: () => backing.keys(),
    values: () => backing.values(),
    [Symbol.iterator]: () => backing[Symbol.iterator](),
    forEach(callback: (value: LyraSpan, key: string, map: ReadonlyMap<string, LyraSpan>) => void, thisArg?: unknown) {
      backing.forEach((value, key) => callback.call(thisArg, value, key, byId));
    },
  });
  return Object.freeze({ spans: Object.freeze(spans), byId, truncated: spans.length < sourceCount, extentEndMs });
}

interface SpanModel {
  spans: LyraSpan[];
  byId: Map<string, LyraSpan>;
  extentEndMs: number;
  projections: Map<number, InternalLyraSpanProjection>;
  reservation?: {active: string | null; limit: number; projection: InternalLyraSpanProjection};
}
const spanModels = new WeakMap<readonly CanonicalLyraSpan[], SpanModel>();

/** One bounded, runtime-safe projection shared by every agent trace view. Invalid records and
 * later duplicate ids are omitted. The default remains 500 rows; an optional limit permits
 * 1..5000 rows. A resolved active span and its nearest ancestors reserve positions, with
 * remaining positions filled in input order. @internal */
export function projectLyraSpans(
  values: readonly unknown[],
  activeSpanId: string | null = null,
  limit: number = MAX_RENDERED_LYRA_SPANS,
): InternalLyraSpanProjection {
  const canonical = canonicalLyraSpans(Array.isArray(values) ? values : []);
  let model = spanModels.get(canonical);
  if (!model) {
    const length = canonical.length;
    const spans = new Array<LyraSpan>(length);
    const byId = new Map<string, LyraSpan>();
    let extentEndMs = 0;
    for (let index = 0; index < length; index += 1) {
      const span = canonical[index]!.span;
      spans[index] = span;
      byId.set(span.id, span);
      const end = span.endMs ?? span.startMs;
      if (end > extentEndMs) extentEndMs = end;
      if (span.startMs > extentEndMs) extentEndMs = span.startMs;
    }
    model = {spans, byId, extentEndMs, projections: new Map()};
    spanModels.set(canonical, model);
  }
  const count = Math.max(1, Math.min(5000, finiteCount(limit, MAX_RENDERED_LYRA_SPANS)));
  let base = model.projections.get(count);
  if (!base) {
    const spans = model.spans.slice(0, count);
    base = protectedSpanProjection(spans, model.spans.length, model.extentEndMs);
    // Keep only the current budget rather than accumulating every possible public limit.
    model.projections.clear();
    model.projections.set(count, base);
  }
  if (model.reservation?.active === activeSpanId && model.reservation.limit === count) return model.reservation.projection;
  const chosenIds = new Set<string>();
  let current = activeSpanId ? model.byId.get(activeSpanId) : undefined;
  let contained = true;
  while (current && chosenIds.size < count && !chosenIds.has(current.id)) {
    chosenIds.add(current.id);
    contained &&= base.byId.has(current.id);
    current = current.parentId ? model.byId.get(current.parentId) : undefined;
  }
  if (contained) return base;
  for (const span of model.spans) {
    if (chosenIds.size >= count) break;
    chosenIds.add(span.id);
  }
  const spans = model.spans.filter(span => chosenIds.has(span.id));
  const projection = protectedSpanProjection(spans, model.spans.length, model.extentEndMs);
  model.reservation = {active: activeSpanId, limit: count, projection};
  return projection;
}

