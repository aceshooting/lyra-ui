/** Exact point lookup and refinement over a prepared model. Rendering a prepared chart needs none of it. */
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { SourceRequestController } from '../../../internal/source-request-controller.js';
import { array, field, sample } from '../../../internal/chart-prepared-series.js';
import { finishPreparedModel, prepareChartModel, type PreparedChartModel } from './chart-prepared-data.js';
import type {
  LyraPreparedSeriesData,
  LyraSeriesObservation,
  LyraSeriesPointRef,
  LyraSeriesRangeRequest,
  LyraSeriesSample,
  LyraSourceValue,
} from '../../../utilities/data-preparation.js';

/** @internal Overlays one exact observation without reconnecting an omitted path segment. */
export function withPreparedPoint(model: PreparedChartModel, ref: LyraSeriesPointRef, point: LyraSeriesObservation): PreparedChartModel {
  if (model.kind !== 'series') throw new TypeError('Exact points require prepared series');
  const index = model.series.findIndex(entry => entry.id === ref.seriesId);
  const entry = model.series[index];
  if (!entry) throw new RangeError('Unknown prepared series');
  const value = sample({ x: field(point, 'x'), y: field(point, 'y'), sourceIndex: ref.sourceIndex, breakBefore: true }, entry.counts, entry.xDomain, entry.yDomain);
  if (entry.samples.some(sample => sample?.sourceIndex === ref.sourceIndex)) return model;
  const series = [...model.series];
  series[index] = Object.freeze({ ...entry, samples: Object.freeze([...entry.samples, ...(entry.samples.length ? [null] : []), value]) });
  return finishPreparedModel({ ...model, series });
}

/** @internal Resolves promptly on cancellation even when a host reader ignores its signal. */
export async function preparedResponse<T>(response: LyraSourceValue<T>, signal: AbortSignal): Promise<T> {
  let abort: (() => void) | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      Promise.resolve(response).then(resolve, reject);
      if (signal.aborted) abort();
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
  }
}

type PreparedPointRevealResult =
  | { readonly status: 'ready'; readonly model: PreparedChartModel }
  | { readonly status: 'absent' | 'stale' };

/** @internal Resolves one exact point and optional bounded refinement without owning renderer effects. */
export async function revealPreparedSourcePoint(
  model: PreparedChartModel,
  ref: LyraSeriesPointRef,
  signal: AbortSignal,
  isCurrent: () => boolean,
): Promise<PreparedPointRevealResult> {
  const series = model.series.find(series => series.id === ref.seriesId);
  if (!series) throw new RangeError('Unknown prepared series');
  const source = model.source;
  if (source.kind !== 'series' || source.revision !== model.revision) throw new Error('Prepared source revision changed');
  const response = source.getPoint(ref, { signal });
  const point = await preparedResponse(response, signal);
  if (!isCurrent() || source.revision !== model.revision) return { status: 'stale' };
  if (point === null) return { status: 'absent' };
  let next = model;
  const refinement = Object.getOwnPropertyDescriptor(source, 'queryRange');
  if (refinement) {
    if (!('value' in refinement) || typeof refinement.value !== 'function') throw new TypeError('Invalid indexed refinement');
    const otherEntries = model.peerCount - series.samples.length;
    // Reserve separators and the isolated overlay within both peer and rectangular table budgets.
    // Without a table-cell budget, a series' fair share of the entry capacity still bounds the
    // refinement, so one reveal cannot crowd every other series out of later reveals.
    const share = Number.isFinite(model.tableCells) ? model.tableCells : model.limit;
    const entryBudget = Math.min(model.limit - otherEntries, Math.floor(share / model.series.length));
    const maxPoints = Math.max(1, Math.floor((entryBudget - 1) / 2));
    const startIndex = Math.max(0, ref.sourceIndex - maxPoints);
    const endIndex = Math.min(series.counts.sourceCount, ref.sourceIndex + Math.min(maxPoints + 1, series.counts.sourceCount - ref.sourceIndex));
    const request = { seriesId: ref.seriesId, startIndex, endIndex, maxPoints, signal };
    const points = await preparedResponse(source.queryRange!(request), signal);
    if (!isCurrent() || source.revision !== model.revision) return { status: 'stale' };
    next = withPreparedRange(model, request, points);
  }
  const overlay = withPreparedPoint(next, ref, point);
  if (!isCurrent() || source.revision !== model.revision) return { status: 'stale' };
  return { status: 'ready', model: overlay };
}

/** @internal Validates a bounded indexed refinement while preserving the snapshot's full domains/counts. */
export function withPreparedRange(model: PreparedChartModel, request: LyraSeriesRangeRequest, values: readonly LyraSeriesSample[]): PreparedChartModel {
  if (model.kind !== 'series' || model.source.kind !== 'series') throw new TypeError('Refinement requires prepared series');
  const index = model.series.findIndex(series => series.id === request.seriesId);
  const entry = model.series[index];
  if (!entry) throw new RangeError('Unknown prepared series');
  const points = array(values, request.maxPoints).map(value => sample(value, entry.counts, entry.xDomain, entry.yDomain));
  for (const point of points) if (point.sourceIndex < request.startIndex || point.sourceIndex >= request.endIndex) throw new RangeError('Refinement outside requested range');
  const source: LyraPreparedSeriesData = {
    kind: 'series', revision: model.revision, getPoint: model.source.getPoint,
    series: model.series.map((series, position) => ({ id: series.id, label: series.label, counts: series.counts, xDomain: series.xDomain, yDomain: series.yDomain, samples: position === index ? points : series.samples.filter((point): point is LyraSeriesSample => point !== null) })),
  };
  const refined = prepareChartModel(source, model.type, model.limit, { tableCells: model.tableCells });
  return Object.freeze({ ...refined, source: model.source });
}

interface SeriesProjection {
  view: { locale(): string };
  baseModel?: PreparedChartModel;
  prepared?: PreparedChartModel;
  dirty: boolean;
  changed: boolean;
  pending: boolean;
  failed: boolean;
}

/** Resolve against the base summary, never against a previous reveal or a sampled visual index. */
export async function revealSeriesPoint(
  host: Pick<LyraElement, 'isConnected' | 'updateComplete' | 'requestUpdate'>,
  state: SeriesProjection,
  requests: SourceRequestController<'point'>,
  ref: LyraSeriesPointRef,
  invalidate: () => void,
  unavailable: () => void,
): Promise<boolean> {
  if (!host.isConnected || !ref || typeof ref.seriesId !== 'string') return false;
  ref = Object.freeze({ seriesId: ref.seriesId, sourceIndex: ref.sourceIndex });
  if (state.dirty) await host.updateComplete;
  const model = state.baseModel;
  if (!model || model.kind !== 'series') return false;
  const series = model.series.find(series => series.id === ref.seriesId);
  if (!series || !Number.isSafeInteger(ref.sourceIndex) || ref.sourceIndex < 0 || ref.sourceIndex >= series.counts.sourceCount) return false;
  const lease = requests.begin('point', state.view.locale());
  if (!lease) return false;
  state.pending = true;
  state.failed = false;
  host.requestUpdate('preparedView', null);
  try {
    const current = () => lease.isCurrent() && state.baseModel === model;
    const result = await revealPreparedSourcePoint(model, ref, lease.context.signal, current);
    if (result.status !== 'ready' || !current() || model.source.revision !== model.revision) return false;
    state.prepared = result.model;
    state.changed = true;
    invalidate();
    return true;
  } catch {
    if (lease.isCurrent()) {
      state.failed = true;
      unavailable();
    }
    return false;
  } finally {
    if (lease.isCurrent()) {
      state.pending = false;
      host.requestUpdate('preparedView', null);
    }
  }
}
