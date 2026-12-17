import type { LyraElement } from '../../../internal/lyra-element.js';
import type { SourceRequestController } from '../../../internal/source-request-controller.js';
import { revealPreparedSourcePoint, type PreparedChartModel } from '../../../internal/chart-prepared-data.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import type { LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesObservation, LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import type { LyraSourceRevision } from '../../../data-sources.js';

export * from '../../../internal/chart-prepared-data.js';

type NonspatialChartData = LyraPreparedSeriesData | LyraPreparedCategoryData;
export type LyraChartPreparedData = NonspatialChartData | LyraSpatialChartSource;
export interface LyraChartSourcePointSelectDetail {
  readonly revision: LyraSourceRevision;
  readonly seriesId: string;
  readonly sourceIndex: number;
  readonly point: LyraSeriesObservation;
}
export interface LyraChartSourceCategorySelectDetail {
  readonly revision: LyraSourceRevision;
  readonly seriesId: string;
  readonly categoryId: string;
  readonly value: number;
  readonly observationCount: number;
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
