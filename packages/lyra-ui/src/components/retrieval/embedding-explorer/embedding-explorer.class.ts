import { guard } from 'lit/directives/guard.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ENGINE_3D_PREFERENCE, ENGINE_3D_REASON_MESSAGE, ENGINE_3D_SHOWING_MESSAGE, type Engine3dPreference, type Engine3dFallbackDetail } from '../../../internal/engine-3d.js';
import { LARGE_DATA_PAGE_SIZE, largeDataPage, validatePointColumns, typedColumnIssueMessage, type LyraPointColumns, type TypedColumnIssue } from '../../../internal/typed-columns.js';
import { EmbeddingRows, type EmbeddingPoint } from './embedding-explorer-data.js';
import { EmbeddingEngineController } from './embedding-explorer-engine.js';
export type { LyraPointColumns } from '../../../internal/typed-columns.js';
import { SpatialSourceController, spatialContains, type SpatialPoint } from '../../../internal/spatial-source-controller.js';
import type { LyraSpatialBounds, LyraSpatialPoint, LyraSpatialPointSource, LyraSpatialBin, LyraSpatialBinSelectDetail } from '../../../utilities/data-spatial.js';
export type { LyraSpatialBounds, LyraSpatialPointSource, LyraSpatialPoint, LyraSpatialBin, LyraSpatialQuery, LyraSpatialBinSelectDetail } from '../../../utilities/data-spatial.js';
import {
  snapshotPublicCollection,
  warnRejectedEntries,
  type CollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import { isPlainDataRecord, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import {
  html,
  nothing,
  svg,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { firstByRetrievalIdentity } from '../retrieval-identity.js';
import { extent, finiteCount } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { styles } from './embedding-explorer.styles.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_embeddingExplorerEmpty, LYRA_DEFAULT_embeddingExplorerLabel, LYRA_DEFAULT_embeddingExplorerPoint, LYRA_DEFAULT_embeddingExplorerPointLimit, LYRA_DEFAULT_embeddingExplorerSpatialBin, LYRA_DEFAULT_embeddingExplorerSpatialBounds, LYRA_DEFAULT_embeddingExplorerSpatialError, LYRA_DEFAULT_embeddingExplorerSpatialLoading, LYRA_DEFAULT_embeddingExplorerSpatialSummary } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_engine3dContextLost, LYRA_DEFAULT_engine3dError, LYRA_DEFAULT_engine3dLoading, LYRA_DEFAULT_engine3dShowingBuiltin, LYRA_DEFAULT_engine3dShowingList, LYRA_DEFAULT_engine3dSoftwareRendering, LYRA_DEFAULT_engine3dUnavailable, LYRA_DEFAULT_engine3dUnsupported, LYRA_DEFAULT_largeDataInvalid, LYRA_DEFAULT_largeDataLimit, LYRA_DEFAULT_next, LYRA_DEFAULT_paginationApplied, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const WIDTH = 640;
const HEIGHT = 360;
const PAD = 24;
/** Default `maxRenderedPoints`: the render-scale ceiling for `points`. Above it, `decimatePoints()` selects an evenly spaced
 *  subset spanning the whole input rather than rendering everything, keeping DOM node count and
 *  listener count bounded while spanning source order. Index sampling does not guarantee
 *  preservation of spatial extrema or every cluster. */
const MAX_RENDERED_POINTS = 1_000;
const PALETTE = [
  'var(--lr-color-chart-1)',
  'var(--lr-color-chart-2)',
  'var(--lr-color-chart-3)',
  'var(--lr-color-chart-4)',
  'var(--lr-color-chart-5)',
  'var(--lr-color-chart-6)',
  'var(--lr-color-chart-7)',
  'var(--lr-color-chart-8)',
];

/**
 * Deterministically selects at most `max` items from `items`, evenly spaced across the whole
 * array (always including the first and last item when decimating) rather than truncating to a
 * leading run. This samples source order rather than a spatial density or extremum model.
 */
function decimatePoints<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max || max <= 0) return [...items];
  if (max === 1) return [items[0]!];
  // `step` exceeds 1 here, so consecutive rounded positions never repeat.
  const step = (items.length - 1) / (max - 1);
  const result: T[] = [];
  for (let i = 0; i < max; i++) result.push(items[Math.min(items.length - 1, Math.round(i * step))]!);
  return result;
}

interface PointScan {
  readonly source: readonly unknown[];
  readonly length: number;
  readonly candidates: Set<string>;
  readonly winners: Map<string, EmbeddingPoint>;
  cursor: number;
}

function validPointId(point: unknown): string | undefined {
  if (!isPlainDataRecord(point)) return undefined;
  const id = readOwnDataValue(point, 'id');
  return typeof id === 'string' && id.trim() &&
    Number.isFinite(readOwnDataValue(point, 'x')) && Number.isFinite(readOwnDataValue(point, 'y')) &&
    (readOwnDataValue(point, 'z') === undefined || Number.isFinite(readOwnDataValue(point, 'z')))
    ? id : undefined;
}

/** Visible point name: a nonblank label, else the id. */
function pointLabel(point: EmbeddingPoint): string {
  return typeof point.label === 'string' && point.label.trim() ? point.label : point.id;
}

export type { EmbeddingPoint } from './embedding-explorer-data.js';

export interface LyraEmbeddingExplorerEventMap {
  'lr-point-select': CustomEvent<{ point: EmbeddingPoint; id: string; index: number }>;
  'lr-engine-fallback': CustomEvent<Engine3dFallbackDetail>;
  'lr-spatial-bin-select': CustomEvent<LyraSpatialBinSelectDetail>;
}

/**
 * `<lr-embedding-explorer>` — an accessible embedding projection viewer with a dependency-free
 * builtin SVG renderer and an optional WebGL point renderer. It
 * normalizes host-provided coordinates into an SVG plot, colors optional clusters, and exposes
 * click/keyboard selection. Pointer, script, and assistive-technology focus all synchronize the
 * single roving tab stop. It does not run PCA/UMAP/t-SNE, fetch chunks, or mutate points.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes, or explicitly call requestUpdate() to refresh a mutated
 * source. Oversized inputs resolve sampled identities in cancelable chunks; the last completed
 * view stays visible with aria-busy until the replacement is ready. Keep pending source arrays
 * and records unchanged, or reassign/explicitly refresh to restart their staged inspection.
 * Points with non-finite coordinates or blank ids and later valid duplicates are ignored before
 * focus, selection, rendering, or activation. The first valid point for an id wins.
 * Optional cluster membership is exposed both through the plot options' descriptions and a
 * visible text legend, so cluster meaning never depends on color alone.
 *
 * Non-null source takes precedence over pointColumns, which takes precedence over points.
 * Source mode retains its density renderer; requesting WebGL there reports an unsupported fallback.
 * Immutable pointColumns are validated once per object assignment, support up to 1,000,000 rows,
 * and use pages of 200 in the builtin and text alternatives. WebGL renders every admitted row;
 * ordinary points retain their existing bounded snapshot semantics. Assign a new columns object
 * to publish changes. Column arrays remain caller-owned and must not be mutated after assignment.
 *
 * @customElement lr-embedding-explorer
 * @event lr-point-select - A point was activated. Detail preserves point and adds id and the admitted row index (sourceIndex in source mode).
 * @event lr-engine-fallback - A renderer descended its fallback chain; detail contains from, to and reason.
 * @csspart engine - The optional WebGL canvas container.
 * @csspart engine-notice - Localized engine loading or fallback feedback.
 * @csspart rows - The paginated text alternative.
 * @csspart row - A focusable text point alternative.
 * @csspart pagination - The page controls.
 * @csspart page-button - A previous or next page action.
 * @event lr-spatial-bin-select - A density region was activated; detail contains revision, bounds and count.
 * @csspart bin - One focusable density region, distinct from representative point overlays.
 * @csspart error - Invalid or unavailable spatial source feedback.
 * @cssprop [--lr-embedding-explorer-row-selected-bg=var(--lr-color-brand-fill-quiet)] - Selected row background.
 * @cssprop [--lr-embedding-explorer-page-disabled-bg=var(--lr-color-surface)] - Disabled page button background.
 * @csspart base - The root wrapper.
 * @csspart plot - The SVG projection plot.
 * @csspart point - One focusable embedding point.
 * @csspart legend - The visible cluster-name list. Absent while `withoutLegend` is set.
 * @csspart legend-item - One cluster's legend entry.
 * @csspart legend-swatch - One cluster's decorative color swatch.
 * @csspart legend-label - One cluster's visible name.
 * @csspart limit - The "showing N of M" notice, present only once `points` exceeds the render
 *   cap. The rendered subset is a deterministic, evenly spaced sample of the full array (not the
 *   leading run). The sample spans source order; it does not guarantee spatial extrema or every
 *   cluster.
 *   In source mode it carries the spatial loading text or summary instead.
 * @csspart empty - The empty state.
 * @cssprop [--lr-embedding-explorer-selected-stroke=var(--lr-color-brand)] - Stroke color of the selected point.
 * @cssprop [--lr-embedding-explorer-height=360px] - The plot's `block-size`. When unset, the
 *   `height` property supplies it, whose default is `360px`; a `height` the browser cannot parse as
 *   a `block-size` is dropped, leaving the `viewBox`-derived aspect-ratio size. A consumer value on
 *   the host or any ancestor wins over the property. A consumer's own
 *   `::part(plot) { block-size: ... }` rule still overrides it, and the narrow-allocation
 *   `min-block-size` floor still raises it.
 * @cssprop [--lr-color-chart-1=var(--lr-theme-color-chart-1,#0e006e)] - First cluster color.
 * @cssprop [--lr-color-chart-2=var(--lr-theme-color-chart-2,#4d011a)] - Second cluster color.
 * @cssprop [--lr-color-chart-3=var(--lr-theme-color-chart-3,#862002)] - Third cluster color.
 * @cssprop [--lr-color-chart-4=var(--lr-theme-color-chart-4,#503983)] - Fourth cluster color.
 * @cssprop [--lr-color-chart-5=var(--lr-theme-color-chart-5,#315fdd)] - Fifth cluster color.
 * @cssprop [--lr-color-chart-6=var(--lr-theme-color-chart-6,#935e7c)] - Sixth cluster color.
 * @cssprop [--lr-color-chart-7=var(--lr-theme-color-chart-7,#de6906)] - Seventh cluster color.
 * @cssprop [--lr-color-chart-8=var(--lr-theme-color-chart-8,#8f81d3)] - Eighth cluster color;
 *   later clusters wrap through the same ordered palette.
 * @status stable
 * @since 6.2.0
 */
export class LyraEmbeddingExplorer extends LyraElement<LyraEmbeddingExplorerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    embeddingExplorerEmpty: LYRA_DEFAULT_embeddingExplorerEmpty,
    embeddingExplorerLabel: LYRA_DEFAULT_embeddingExplorerLabel,
    embeddingExplorerPoint: LYRA_DEFAULT_embeddingExplorerPoint,
    embeddingExplorerPointLimit: LYRA_DEFAULT_embeddingExplorerPointLimit,
    embeddingExplorerSpatialBin: LYRA_DEFAULT_embeddingExplorerSpatialBin,
    embeddingExplorerSpatialBounds: LYRA_DEFAULT_embeddingExplorerSpatialBounds,
    embeddingExplorerSpatialError: LYRA_DEFAULT_embeddingExplorerSpatialError,
    embeddingExplorerSpatialLoading: LYRA_DEFAULT_embeddingExplorerSpatialLoading,
    embeddingExplorerSpatialSummary: LYRA_DEFAULT_embeddingExplorerSpatialSummary,
    engine3dContextLost: LYRA_DEFAULT_engine3dContextLost,
    engine3dError: LYRA_DEFAULT_engine3dError,
    engine3dLoading: LYRA_DEFAULT_engine3dLoading,
    engine3dShowingBuiltin: LYRA_DEFAULT_engine3dShowingBuiltin,
    engine3dShowingList: LYRA_DEFAULT_engine3dShowingList,
    engine3dSoftwareRendering: LYRA_DEFAULT_engine3dSoftwareRendering,
    engine3dUnavailable: LYRA_DEFAULT_engine3dUnavailable,
    engine3dUnsupported: LYRA_DEFAULT_engine3dUnsupported,
    largeDataInvalid: LYRA_DEFAULT_largeDataInvalid,
    largeDataLimit: LYRA_DEFAULT_largeDataLimit,
    next: LYRA_DEFAULT_next,
    paginationApplied: LYRA_DEFAULT_paginationApplied,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    previous: LYRA_DEFAULT_previous,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, chartTokens, styles];

  private readonly announcements = new AnnouncementSinkController(this);
  private updatingRenderer = false;
  private readonly renderer = new EmbeddingEngineController(this,
    () => {
      const update = () => super.requestUpdate('engineState', undefined, { hasChanged: () => true });
      if (this.updatingRenderer) this.scheduleAfterUpdate(update, 'engine-state');
      else update();
    },
    detail => {
      this.announcements.announceAssertive(this.localize(ENGINE_3D_REASON_MESSAGE[detail.reason]));
      this.announcements.announcePolite(this.localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]));
      this.emit('lr-engine-fallback', detail);
    },
    index => {
      const point = this.rows!.point(index)!;
      this.activeIndex = index;
      this.select(point);
    },
  );
  private _engine: Engine3dPreference = 'builtin';
  /** Preferred local renderer. WebGL lazily loads the optional points companion; source mode
   * continues to use the builtin density view and reports an unsupported fallback. */
  @property({ converter: ENGINE_3D_PREFERENCE, noAccessor: true })
  get engine(): Engine3dPreference { return this._engine; }
  set engine(value: Engine3dPreference) {
    const old = this._engine;
    const normalized = ENGINE_3D_PREFERENCE.normalize(value);
    if (normalized === old) return;
    this._engine = normalized;
    this.renderer?.invalidate();
    this.requestUpdate('engine', old);
  }

  private _pointColumns: LyraPointColumns | null = null;
  private columnRows: EmbeddingRows | null = null;
  private columnIssue: TypedColumnIssue | null = null;
  private ordinaryRows: EmbeddingRows | null = null;
  /** Immutable typed columns, admitted once per new object. Non-null source wins; otherwise
   * columns replace points, including empty or invalid columns. The builtin view pages 200 rows. */
  @property({ attribute: false, noAccessor: true })
  get pointColumns(): LyraPointColumns | null { return this._pointColumns; }
  set pointColumns(value: LyraPointColumns | null) {
    const old = this._pointColumns;
    if (old === value) return;
    this._pointColumns = value;
    this.columnRows = null; this.columnIssue = null;
    if (value !== null && value !== undefined) {
      const admitted = validatePointColumns(value);
      if (admitted.ok) {
        const blank = admitted.columns.ids.findIndex(id => !id.trim());
        if (blank >= 0) this.columnIssue = { code: 'invalid-id', column: 'ids', index: blank };
        else this.columnRows = new EmbeddingRows(admitted.columns);
      } else this.columnIssue = admitted.issue;
    }
    if (!this.source) this.renderer?.invalidate();
    if (!this.source) this.activeIndex = 0;
    this.cancelPointScan();
    // Columns supersede a points scan interrupted by a disconnect; unsetting them rescans below.
    this.resumePointScan = false;
    if (value == null && !this.source) this.refreshPoints();
    this.requestUpdate('pointColumns', old);
  }

  private get rows(): EmbeddingRows | null { return this.pointColumns != null ? this.columnRows : this.ordinaryRows; }
  private get enhanced(): boolean { return !this.source && (this.pointColumns != null || this.engine === 'webgl'); }

  private spatialWaiters = new Set<() => void>();
  private spatial = new SpatialSourceController(this, () => this.spatialChanged(), () => this.effectiveLocale);
  private revealToken: object = {};
  private _source: LyraSpatialPointSource<EmbeddingPoint & LyraSpatialPoint> | null = null;
  /** Indexed spatial data takes precedence over points. Metadata and payloads are immutable
   * within a revision; assignment or keyless requestUpdate explicitly rebinds. Source mode
   * requires maxRenderedPoints >= 3 and reserves two slots within that budget for exact points.
   * Assigning `undefined` unsets it exactly like `null`. */
  @property({ attribute: false, noAccessor: true })
  get source(): LyraSpatialPointSource<EmbeddingPoint & LyraSpatialPoint> | null { return this._source; }
  set source(value: LyraSpatialPointSource<EmbeddingPoint & LyraSpatialPoint> | null) {
    // An untyped `undefined` is the same unset state as `null`, never a third mode.
    value ??= null;
    const old = this._source;
    if (value === null && old === null) return;
    this._source = value;
    if (value !== old) this.renderer?.invalidate();
    this.requestUpdate('source', old);
  }
  /** Visible coordinate bounds, or null for the full global domain. Noncollapsed global axes
   * require positive viewport spans; explicit bounds must stay inside the global domain. */
  @property({ attribute: false }) viewport: LyraSpatialBounds | null = null;

  /** Omits the built-in cluster legend. Point colors, accessible descriptions and interaction stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  private spatialChanged(): void {
    super.requestUpdate('spatial', undefined, { hasChanged: () => true });
    if (!this.spatial?.loading || this.spatial.error) {
      for (const resolve of this.spatialWaiters) resolve();
      this.spatialWaiters.clear();
    }
  }

  private invalidateReveal(): object {
    const token = this.revealToken = {};
    for (const resolve of this.spatialWaiters) resolve();
    this.spatialWaiters.clear();
    return token;
  }

  /** Resolve, reveal and focus an exact original ID without selecting or emitting an event.
   * An explicit viewport pans minimally while preserving its size; a null viewport stays global.
   * Superseded, disconnected, missing or invalid requests resolve false. */
  async revealSourcePoint(id: string): Promise<boolean> {
    const token = this.invalidateReveal();
    const epoch = this.spatial.authority.epoch;
    const current = () => this.revealToken === token && this.isConnected && this.source !== null && this.spatial.authority.epoch === epoch;
    if (!current() || this.spatial.error) return false;
    const point = await this.spatial.reveal(id);
    if (!point || !current()) return false;
    const viewport = this.spatial.panTo(point);
    if (viewport === undefined) return false;
    if (viewport !== this.viewport) this.viewport = viewport;
    await this.updateComplete;
    if (!current()) return false;
    if (this.spatial.loading) await new Promise<void>(resolve => this.spatialWaiters.add(resolve));
    if (!current() || this.spatial.error) return false;
    await this.updateComplete;
    if (!current()) return false;
    const index = this.renderedPoints.findIndex(item => item.id === id);
    if (index < 0) return false;
    this.activeIndex = index;
    await this.updateComplete;
    if (!current()) return false;
    this.renderRoot.querySelector<SVGGElement>(`[data-index="${index}"]`)?.focus();
    return shadowFocusTarget(this)?.getAttribute('data-id') === id;
  }

  private _points: readonly EmbeddingPoint[] = Object.freeze([]);
  private pointsSource: unknown = this._points;
  /** Source length of an assignment too large for one snapshot, else 0. */
  private sampledFrom = 0;
  private pointScan?: PointScan;
  private readonly pointScanTimer = new OwnedTimeout(this);
  private pointGeneration = 0;
  private resumePointScan = false;
  private validPoints: EmbeddingPoint[] = [];
  private renderedPoints: EmbeddingPoint[] = [];
  private sampledPoints: EmbeddingPoint[] = [];
  private sampledPointSet = new Set<EmbeddingPoint>();
  private pointPositions = new Map<string, { point: EmbeddingPoint; index: number }>();
  private bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  private clusterIndices = new Map<string, number>();
  private projectedClusters = new Map<string, number>();
  /** Inputs the current enhanced page or spatial overlay was projected from; an update whose
   *  inputs are unchanged keeps the same point objects and cluster map, so per-point guards hold. */
  private projection?: { readonly inputs: readonly unknown[]; readonly points: readonly EmbeddingPoint[] };
  private spatialErrorShown = false;

  /** Projected points in host order. Non-finite coordinates are omitted. An input too large for
   *  one snapshot keeps an evenly spaced sample of the whole array, resolving each sampled id to
   *  its first valid source occurrence before publishing the replacement. */
  @property({ attribute: false })
  get points(): readonly EmbeddingPoint[] {
    return this._points;
  }
  set points(value: readonly EmbeddingPoint[]) {
    if (Object.is(value, this.pointsSource) || Object.is(value, this._points)) return;
    this.pointsSource = value;
    if (this.source === null && this.pointColumns == null) this.refreshPoints();
  }

  private cancelPointScan(): void {
    this.pointGeneration++;
    this.pointScanTimer.cancel();
    this.pointScan = undefined;
  }

  private publishPoints(snapshot: readonly EmbeddingPoint[], sourceLength: number): void {
    this.renderer?.invalidate();
    const previous = this._points;
    this.sampledFrom = sourceLength;
    this._points = snapshot;
    this.requestUpdate('points', previous);
  }

  private refreshPoints(): void {
    this.cancelPointScan();
    this.resumePointScan = false;
    const generation = this.pointGeneration;
    const value = this.pointsSource;
    const view = this.ownerDocument?.defaultView;
    let truncation = undefined as CollectionTruncation | undefined;
    let rejected = false;
    const snapshot = snapshotPublicCollection(value, view, {
      onTruncate: (report) => (truncation = report),
      onReject: (report) => {
        rejected = true;
        warnRejectedEntries(this, 'points', report);
      },
    }) as readonly EmbeddingPoint[];
    if (generation !== this.pointGeneration) return;
    if (!truncation || !isRuntimeArray(value)) {
      // A point that was left out is a hole.
      this.publishPoints(rejected && isRuntimeArray(snapshot) ? Object.freeze(snapshot.filter(() => true)) : snapshot, 0);
      return;
    }
    const candidates = new Set<string>();
    const count = truncation.retained;
    for (let index = 0; index < count; index++) {
      const position = count > 1 ? Math.round(index * (truncation.source - 1) / (count - 1)) : 0;
      const id = validPointId(readOwnDataValue(value, String(position)));
      if (id !== undefined) candidates.add(id);
    }
    if (generation !== this.pointGeneration) return;
    this.pointScan = { source: value, length: truncation.source, candidates, winners: new Map(), cursor: 0 };
    // Preserve the completed view until all sampled identities have their first valid winner.
    // Only the candidate IDs are indexed; the caller continues to own the complete source array.
    this.queuePointScan();
    this.requestUpdate('pointScan');
  }

  private queuePointScan(): void {
    const scan = this.pointScan;
    if (!scan || this.pointScanTimer.pending || !this.isConnected) return;
    this.pointScanTimer.schedule(0, () => {
      if (!this.isConnected || this.pointScan !== scan) return;
      const end = Math.min(scan.length, scan.cursor + 10_000);
      for (; scan.cursor < end && scan.winners.size < scan.candidates.size; scan.cursor++) {
        const point = readOwnDataValue(scan.source, String(scan.cursor));
        const id = validPointId(point);
        if (id !== undefined && scan.candidates.has(id) && !scan.winners.has(id))
          scan.winners.set(id, point as EmbeddingPoint);
      }
      if (scan.cursor < scan.length && scan.winners.size < scan.candidates.size) this.queuePointScan();
      else {
        const snapshot = snapshotPublicCollection([...scan.winners.values()], this.ownerDocument?.defaultView) as readonly EmbeddingPoint[];
        if (this.pointScan !== scan || !this.isConnected) return;
        this.pointScan = undefined;
        this.publishPoints(snapshot, scan.length);
      }
    });
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (this.spatial && (name === 'source' || name === undefined)) {
      this.invalidateReveal();
      this.cancelPointScan();
      this.spatial.bind(this.source, this.viewport, Math.max(1, finiteCount(this.maxRenderedPoints, MAX_RENDERED_POINTS, 10000)), this.selectedPointId);
      if (this.source === null && this.pointColumns == null && this.pointsSource !== undefined) this.refreshPoints();
    } else if (this.source && this.spatial) {
      if (name === 'viewport' || name === 'maxRenderedPoints') this.spatial.configure(this.viewport, Math.max(1, finiteCount(this.maxRenderedPoints, MAX_RENDERED_POINTS, 10000)));
      if (name === 'selectedPointId') this.spatial.setSelected(this.selectedPointId);
    }
    super.requestUpdate(name, oldValue, options);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Only the WebGL renderer has a released engine to remount; the builtin views keep rendering.
    if (this.engine === 'webgl') super.requestUpdate('engineReconnect', undefined, { hasChanged: () => true });
    if (this.source) this.spatial.bind(this.source, this.viewport, Math.max(1, finiteCount(this.maxRenderedPoints, MAX_RENDERED_POINTS, 10000)), this.selectedPointId);
    else if (this.resumePointScan && this.pointColumns == null) this.refreshPoints();
    else this.queuePointScan();
  }

  override disconnectedCallback(): void {
    this.renderer.disconnect();
    this.invalidateReveal();
    if (this.source) {
      this.spatial.reset();
      this.spatialChanged();
    }
    this.resumePointScan = this.pointScan !== undefined;
    this.cancelPointScan();
    super.disconnectedCallback();
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.renderer.disconnect();
    this.invalidateReveal();
    this.announcements.adopted();
    this.pointScanTimer.cancel();
    if (this.engine === 'webgl') super.requestUpdate('engineAdopted', undefined, { hasChanged: () => true });
    // Every rendered control's action guard captured the former document; re-render them all.
    super.requestUpdate('ownerDocument', undefined, { hasChanged: () => true });
    this.spatial.authority.adopted();
    if (this.source) this.spatial.bind(this.source, this.viewport, Math.max(1, finiteCount(this.maxRenderedPoints, MAX_RENDERED_POINTS, 10000)), this.selectedPointId);
  }
  /** Maximum evenly sampled points, from 1 to 10,000; invalid values use 1,000.
   *  The selected point is additionally retained when outside the sample. */
  @property({ converter: blankNumberConverter(1000), attribute: 'max-rendered-points' }) maxRenderedPoints = 1000;
  private _selectedPointId = '';
  /** The selected point id. Controlled by the host. Removing the attribute, or assigning a
   *  non-string, selects nothing (`''`).
   * @default '' */
  @property({ attribute: 'selected-point-id', converter: declaredDefaultConverter(''), noAccessor: true })
  get selectedPointId(): string { return this._selectedPointId; }
  set selectedPointId(value: string) {
    const old = this._selectedPointId;
    this._selectedPointId = typeof value === 'string' ? value : '';
    this.requestUpdate('selectedPointId', old);
  }
  /**
   * The plot's block size, as any CSS length the browser accepts for `block-size` — including
   * `auto`, which restores the aspect-ratio-preserved size derived from the `viewBox`. It is
   * the fallback of `--lr-embedding-explorer-height`, so a consumer value of that property still
   * wins; an unparseable value is dropped, so the plot falls back to `auto` rather than collapsing.
   * Removing the attribute restores the `360px` default.
   */
  @property({ converter: declaredDefaultConverter('360px') }) height = '360px';
  /** Accessible plot name. A non-blank host aria-label takes precedence; a blank value falls back to the localized default. */
  @property() label: string | null = null;
  /** Compatibility plot name used when label is absent. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  @state() private activeIndex = 0;
  private refocusAfterUpdate = false;
  private hasCompletedUpdate = false;

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    const updates: ReadonlyMap<PropertyKey, unknown> = changed;
    const focusOnly = updates.size === 1 && updates.has('activeIndex');
    if (this.source) {
      const { view, result, selected, revealed } = this.spatial;
      if (!focusOnly && this.reprojects([result, selected, revealed, view])) {
        // Positional DOM reuse would otherwise leave focus on whichever option now occupies the
        // focused slot; follow the focused point's identity, or the focused bin's offset.
        const active = shadowFocusTarget(this);
        const part = active?.getAttribute('part');
        const focusedId = part === 'point' ? active?.getAttribute('data-id') : undefined;
        const binOffset = part === 'bin' ? Number(active?.getAttribute('data-index')) - this.renderedPoints.length : -1;
        this.renderedPoints = this.spatial.points().filter(point => !view || spatialContains(view, point));
        const clusters = [...new Set(this.renderedPoints.map(point => String(point.cluster ?? '').trim()))].sort();
        this.projectedClusters = new Map(clusters.map((cluster, index) => [cluster, index]));
        this.projection = { inputs: [result, selected, revealed, view], points: this.renderedPoints };
        const pointIndex = focusedId ? this.renderedPoints.findIndex(point => point.id === focusedId) : -1;
        if (pointIndex >= 0) this.activeIndex = pointIndex;
        else if (binOffset >= 0 && binOffset < (result?.bins.length ?? 0)) this.activeIndex = this.renderedPoints.length + binOffset;
        if (part === 'point' || part === 'bin') this.refocusAfterUpdate = true;
      }
      this.activeIndex = Math.max(0, Math.min(this.activeIndex, this.renderedPoints.length + (this.spatial.result?.bins.length ?? 0) - 1));
      return;
    }
    const previousRenderedPoints = this.renderedPoints;
    if (changed.has('points')) {
      this.validPoints = firstByRetrievalIdentity(
        isRuntimeArray(this.points) ? this.points : [],
        (point) =>
          Number.isFinite(point.x) && Number.isFinite(point.y) && (point.z === undefined || Number.isFinite(point.z))
            ? point.id
            : undefined
      );
      this.ordinaryRows = new EmbeddingRows(null, this.validPoints);
      this.pointPositions = new Map(this.validPoints.map((point, index) => [point.id, { point, index }]));
      this.bounds = extent(this.validPoints, (point) => point.x, (point) => point.y) ?? {
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
      };
      const clusters = [
        ...new Set(this.validPoints.map((point) => String(point.cluster ?? '').trim())),
      ].sort();
      this.clusterIndices = new Map(clusters.map((cluster, index) => [cluster, index]));
    }
    if (this.enhanced) {
      const rows = this.rows;
      if (changed.has('pointColumns') || changed.has('points') || changed.has('engine') || changed.has('source') || (changed as Map<PropertyKey, unknown>).has('engineState')) {
        const active = shadowFocusTarget(this);
        const id = active?.getAttribute('data-id');
        const index = id ? rows?.indices.get(id) : undefined;
        if (index !== undefined) this.activeIndex = index;
        this.refocusAfterUpdate = active?.getAttribute('part') === 'point' || active?.getAttribute('part') === 'row';
      }
      this.activeIndex = Math.min(Math.max(0, this.activeIndex), Math.max(0, (rows?.count ?? 0) - 1));
      const page = largeDataPage(rows?.count ?? 0, Math.floor(this.activeIndex / LARGE_DATA_PAGE_SIZE));
      if (this.reprojects([rows, page.start, page.end])) {
        this.renderedPoints = rows ? Array.from({ length: page.end - page.start }, (_, offset) => rows.point(page.start + offset)!) : [];
        this.projectedClusters = new Map(this.renderedPoints.map((point, offset) => [
          String(point.cluster ?? '').trim(), rows!.category(page.start + offset),
        ]));
        this.projection = { inputs: [rows, page.start, page.end], points: this.renderedPoints };
      }
      return;
    }
    if (changed.has('points') || changed.has('maxRenderedPoints') || changed.has('engine') || changed.has('pointColumns') || changed.has('source')) {
      this.sampledPoints = decimatePoints(this.validPoints, Math.max(1, finiteCount(this.maxRenderedPoints, MAX_RENDERED_POINTS, 10000)));
      this.sampledPointSet = new Set(this.sampledPoints);
    }
    if (changed.has('points') || changed.has('selectedPointId') || changed.has('maxRenderedPoints') || changed.has('engine') || changed.has('pointColumns') || changed.has('source')) {
      const selected = this.pointPositions.get(this.selectedPointId);
      this.renderedPoints = this.sampledPoints;
      if (selected && !this.sampledPointSet.has(selected.point)) {
        const following = this.sampledPoints.findIndex(point => this.pointPositions.get(point.id)!.index > selected.index);
        const index = following < 0 ? this.sampledPoints.length : following;
        this.renderedPoints = [...this.sampledPoints.slice(0, index), selected.point, ...this.sampledPoints.slice(index)];
      }
    }
    if (!changed.has('points') && !changed.has('maxRenderedPoints') &&
      previousRenderedPoints === this.renderedPoints) return;
    const active = shadowFocusTarget(this) ?? null;
    const focusedId = active?.getAttribute('data-id');
    const points = this.renderedPoints;
    const matchingIndex = focusedId
      ? points.findIndex((point) => point.id === focusedId)
      : -1;
    this.activeIndex =
      matchingIndex >= 0
        ? matchingIndex
        : Math.min(this.activeIndex, Math.max(0, points.length - 1));
    this.refocusAfterUpdate = active?.getAttribute('part') === 'point';
  }

  /** Whether the rendered projection must be rebuilt: its inputs changed, or another view mode
   *  replaced the rendered points since it was built. */
  private reprojects(inputs: readonly unknown[]): boolean {
    const projection = this.projection;
    return !projection || projection.points !== this.renderedPoints || projection.inputs.length !== inputs.length ||
      projection.inputs.some((input, index) => !Object.is(input, inputs[index]));
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('height')) this.applyHeight();
    this.updatingRenderer = true;
    try {
      this.renderer.update(this.engine, this.source ? null : this.rows, this.source !== null,
        this.renderRoot.querySelector<HTMLElement>('[part="engine"]'),
        this.rows?.indices.get(this.selectedPointId) ?? -1, this.activeIndex);
    } finally {
      this.updatingRenderer = false;
    }
    if (this.hasCompletedUpdate && changed.has('pointColumns') && this.columnIssue && !this.source) this.announcements.announceAssertive(this.columnError());
    // The error paragraph is not a live region, so a spatial failure after mount is announced once.
    const spatialError = this.source !== null && this.spatial.error;
    if (this.hasCompletedUpdate && spatialError && !this.spatialErrorShown) this.announcements.announceAssertive(this.localize('embeddingExplorerSpatialError'));
    this.spatialErrorShown = spatialError;
    this.hasCompletedUpdate = true;
    if (!this.refocusAfterUpdate) return;
    this.refocusAfterUpdate = false;
    this.renderRoot
      .querySelector<SVGGElement>(`[data-index="${this.activeIndex}"]`)
      ?.focus();
  }

  /**
   * Publishes `height` as the private fallback behind `--lr-embedding-explorer-height`, which
   * `[part='plot']`'s `block-size` reads. Writing the public name inline would shadow a consumer's
   * value on the host or any ancestor.
   */
  private applyHeight(): void {
    const height = sanitizeCssLength(this.height, 'height');
    if (height)
      this.style.setProperty('--_lr-embedding-explorer-height', height);
    else this.style.removeProperty('--_lr-embedding-explorer-height');
  }

  private position(
    point: EmbeddingPoint,
    bounds: { minX: number; maxX: number; minY: number; maxY: number }
  ): { x: number; y: number } {
    const { minX, maxX, minY, maxY } = bounds;
    const collapsed = this.source || this.enhanced ? 0.5 : 0;
    const ratio = (value: number, min: number, max: number): number => {
      if (min === max) return collapsed;
      const span = max - min;
      return Number.isFinite(span) ? (value - min) / span : (value / 2 - min / 2) / (max / 2 - min / 2);
    };
    return {
      x: PAD + ratio(point.x, minX, maxX) * (WIDTH - PAD * 2),
      y: HEIGHT - PAD - ratio(point.y, minY, maxY) * (HEIGHT - PAD * 2),
    };
  }

  private announceLabel(point: EmbeddingPoint, index: number, label = pointLabel(point)): string {
    return this.localize('embeddingExplorerPoint', undefined, {
      label,
      index: getPlainNumberFormat(this.effectiveLocale).format(index + 1),
    });
  }

  private select(point: EmbeddingPoint): void {
    const row = this.source ? (point as SpatialPoint).sourceIndex : this.rows!.indices.get(point.id)!;
    this.emit('lr-point-select', { point, id: point.id, index: row });
  }

  private activatePoint(point: EmbeddingPoint, index: number): void {
    this.activeIndex = index;
    this.select(point);
  }

  private onPointKeyDown(
    event: KeyboardEvent,
    point: EmbeddingPoint,
    index: number,
    current: () => boolean = () => true
  ): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const points = this.renderedPoints;
    const total = this.enhanced ? this.rows!.count : points.length + (this.source ? this.spatial.result!.bins.length : 0);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) this.select(point);
      return;
    }
    const next = resolveListMove(event, {
      count: total, current: index, orientation: 'both', direction: this.effectiveDirection, wrap: false, clamp: true,
    });
    if (next === null) return;
    event.preventDefault();
    this.activeIndex = next;
    void this.updateComplete.then(() => {
      // A later click, focus or reveal owns the roving stop now; never pull focus back from it.
      if (!current() || this.activeIndex !== next) return;
      this.renderRoot
        .querySelector<SVGCircleElement>(`[data-index="${next}"]`)
        ?.focus();
    });
  }

  private spatialActionGuard(member: () => boolean): (event?: Event) => boolean {
    const source = this.source, model = this.spatial;
    const binding = model.binding, result = model.result, owner = this.ownerDocument;
    const epoch = model.authority.epoch;
    return (event?: Event): boolean => {
      const control = event?.currentTarget as Element | null | undefined;
      return source !== null && this.source === source && this.isConnected && this.ownerDocument === owner &&
        model.binding === binding && model.result === result && model.authority.epoch === epoch &&
        !model.loading && !model.error && member() &&
        (!event || !!control?.isConnected && control.ownerDocument === owner && control.getRootNode() === this.renderRoot);
    };
  }

  /** Point and page controls act only while their host, view mode and current data are the ones
   *  they rendered for, and only from a control still rendered in this shadow root. */
  private pointActionGuard(): (event?: Event) => boolean {
    const rows = this.rows, points = this.points, enhanced = this.enhanced, owner = this.ownerDocument;
    return (event?: Event): boolean => {
      const control = event?.currentTarget as Element | null | undefined;
      return this.isConnected && this.ownerDocument === owner && !this.source && this.enhanced === enhanced &&
        (enhanced ? rows === this.rows : points === this.points) &&
        (!event || !!control?.isConnected && control.ownerDocument === owner && control.getRootNode() === this.renderRoot);
    };
  }

  private renderPoint(
    point: EmbeddingPoint,
    index: number,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    clusterIndices: Map<string, number>
  ): TemplateResult {
    const rows = this.rows;
    const enhanced = this.enhanced;
    const current = this.source ? this.spatialActionGuard(() =>
      this.spatial.result?.points.includes(point as SpatialPoint) === true || this.spatial.selected === point || this.spatial.revealed === point
    ) : this.pointActionGuard();
    const { x, y } = this.position(point, bounds);
    const label = this.announceLabel(point, this.source ? (point as SpatialPoint).sourceIndex : index);
    const cluster = String(point.cluster ?? '').trim();
    const selected = point.id === this.selectedPointId;
    return svg`<g
      part="point"
      data-index=${index}
      data-row=${index}
      data-id=${point.id}
      data-selected=${selected ? 'true' : 'false'}
      transform="translate(${x} ${y})"
      tabindex=${index === this.activeIndex ? '0' : '-1'}
      role="option"
      aria-selected=${selected ? 'true' : 'false'}
      aria-posinset=${enhanced ? index + 1 : nothing}
      aria-setsize=${enhanced ? rows?.count : nothing}
      aria-label=${label}
      aria-description=${cluster || nothing}
      @click=${(event: MouseEvent) => { if (current(event)) this.activatePoint(point, index); }}
      @focus=${(event: FocusEvent) => {
        if (!current(event)) return;
        if (this.activeIndex !== index) this.activeIndex = index;
      }}
      @keydown=${(event: KeyboardEvent) =>
        current(event) && this.onPointKeyDown(event, point, index, current)}
    >
      <line
        class="point-hit"
        x1="-0.5"
        y1="0"
        x2="0.5"
        y2="0"
        aria-hidden="true"
        focusable="false"
        vector-effect="non-scaling-stroke"
      ></line>
      <circle class="point-marker" r="6" fill=${
        PALETTE[(!this.source && this.pointColumns != null ? rows!.category(index) : clusterIndices.get(cluster)!) % PALETTE.length]
      }></circle>
      ${nativeSvgTitle(label)}
    </g>`;
  }

  private activateBin(bin: LyraSpatialBin): void {
    const binding = this.spatial.binding!;
    this.emit('lr-spatial-bin-select', Object.freeze({ revision: binding.revision, bounds: bin.bounds, count: bin.count }));
  }

  private renderLegend(clusterIndices: ReadonlyMap<string, number>): TemplateResult | typeof nothing {
    const visibleClusters = [...clusterIndices].filter(([cluster]) => cluster.trim());
    if (!visibleClusters.length) return nothing;
    return html`<lr-graph-legend part="legend" role="list" without-interaction .strings=${this.strings}
      exportparts="item:legend-item, swatch:legend-swatch, label:legend-label"
      .types=${guard(visibleClusters.flat(), () => visibleClusters.map(([cluster, index]) =>
        ({id: cluster, label: cluster, color: PALETTE[index % PALETTE.length]})))}
    ></lr-graph-legend>`;
  }

  /** The plot's accessible name: host attribute, then `label`, then `accessibleLabel`, then the
   *  localized default. Blank values never win, so the listbox/region is always named. */
  private plotName(): string {
    return normalizeLabel(this.getAttribute('aria-label')) ?? normalizeLabel(this.label)
      ?? normalizeLabel(this.accessibleLabel) ?? this.localize('embeddingExplorerLabel');
  }

  private renderSpatial(): TemplateResult {
    const model = this.spatial, binding = model.binding, view = model.view;
    const label = this.plotName();
    const number = getPlainNumberFormat(this.effectiveLocale);
    const formatBounds = (bounds: LyraSpatialBounds | null | undefined): string => bounds ?
      this.localize('embeddingExplorerSpatialBounds', undefined, { minX: number.format(bounds.minX), maxX: number.format(bounds.maxX), minY: number.format(bounds.minY), maxY: number.format(bounds.maxY) }) : this.localize('embeddingExplorerEmpty');
    const summary = this.localize('embeddingExplorerSpatialSummary', undefined, { total: number.format(binding?.count ?? 0), matched: number.format(model.result?.matchedCount ?? 0), global: formatBounds(binding?.bounds), viewport: formatBounds(view) });
    const points = this.renderedPoints;
    const clusterIndices = this.projectedClusters;
    const scope = [binding, model.result, model.authority.epoch, this.ownerDocument, this.source, view,
      clusterIndices, this.strings, this.effectiveLocale, lyraLocaleCatalogVersion(this.renderMessageLocale)];
    const bins = model.result?.bins ?? [];
    return html`<div part="base" role=${view && model.result && !model.error ? nothing : 'region'} aria-label=${view && model.result && !model.error ? nothing : label} aria-busy=${model.loading ? 'true' : 'false'}>
      ${this.engineNotice()}
      ${model.error ? html`<p part="error">${this.localize('embeddingExplorerSpatialError')}</p>` : nothing}
      ${view && model.result && !model.error ? html`<svg part="plot" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="listbox" aria-label=${label} aria-description=${summary} aria-disabled=${model.loading ? 'true' : 'false'}>
        ${bins.map((bin, offset) => guard([...scope, bin, points.length, this.activeIndex === points.length + offset], () => {
          const a = this.position({ id: '', x: bin.bounds.minX, y: bin.bounds.maxY }, view);
          const b = this.position({ id: '', x: bin.bounds.maxX, y: bin.bounds.minY }, view);
          const index = points.length + offset;
          const current = this.spatialActionGuard(() => this.spatial.result?.bins.includes(bin) === true);
          const name = this.localize('embeddingExplorerSpatialBin', undefined, { count: number.format(bin.count), bounds: formatBounds(bin.bounds) });
          return svg`<g part="bin" role="option" aria-selected="false" aria-label=${name} tabindex=${index === this.activeIndex ? '0' : '-1'} data-index=${index}
            @focus=${(event: FocusEvent) => { if (current(event)) this.activeIndex = index; }} @click=${(event: MouseEvent) => { if (current(event)) { this.activeIndex = index; this.activateBin(bin); } }}
            @keydown=${(event: KeyboardEvent) => {
              if (!current(event) || event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (!event.repeat) this.activateBin(bin); }
              else this.onPointKeyDown(event, { id: '', x: 0, y: 0 }, index, current);
            }}>
            <rect class="bin-region" x=${a.x} y=${a.y} width=${b.x - a.x} height=${b.y - a.y} fill-opacity=${0.15 + 0.65 * bin.count / Math.max(1, model.result!.matchedCount)}></rect>
            <line class=${bin.bounds.minX === bin.bounds.maxX || bin.bounds.minY === bin.bounds.maxY ? 'bin-hit bin-axis' : 'bin-hit'} x1=${a.x === b.x && a.y === b.y ? a.x - 0.5 : a.x} y1=${a.y} x2=${a.x === b.x && a.y === b.y ? a.x + 0.5 : b.x} y2=${b.y} aria-hidden="true"></line>
            ${nativeSvgTitle(name)}
          </g>`;
        }))}
        ${points.map((point, index) => guard([...scope, point, index, this.activeIndex === index, this.selectedPointId === point.id],
          () => this.renderPoint(point, index, view, clusterIndices)))}
      </svg>
      ${this.withoutLegend ? nothing : guard([clusterIndices, this.strings], () => this.renderLegend(clusterIndices))}` : nothing}
      ${model.loading ? html`<p part="limit">${this.localize('embeddingExplorerSpatialLoading')}</p>` : html`<p part="limit">${summary}</p>`}
      ${!model.loading && !model.error && binding?.count === 0 ? html`<p part="empty">${this.localize('embeddingExplorerEmpty')}</p>` : nothing}
    </div>`;
  }

  private columnError(): string {
    const message = typedColumnIssueMessage(this.columnIssue!, 'pointColumns', value => getPlainNumberFormat(this.effectiveLocale).format(value));
    return this.localize(message.key === 'largeDataLimit' ? 'largeDataLimit' : 'largeDataInvalid', undefined, message.values);
  }

  private engineNotice(): TemplateResult | typeof nothing {
    const notice = this.renderer.notice;
    if (notice) {
      return html`<div part="engine-notice"><p>${this.localize(ENGINE_3D_REASON_MESSAGE[notice.reason])}</p><p>${this.localize(ENGINE_3D_SHOWING_MESSAGE[notice.to])}</p></div>`;
    }
    if (this.renderer.loading) return html`<p part="engine-notice">${this.localize('engine3dLoading')}</p>`;
    if (this.renderer.software) return html`<p part="engine-notice">${this.localize('engine3dSoftwareRendering')}</p>`;
    return nothing;
  }

  private async movePage(delta: number, event: Event): Promise<void> {
    const control = event.currentTarget as HTMLButtonElement;
    const ownerDocument = this.ownerDocument;
    const ownsFocus = shadowFocusTarget(this) === control;
    const page = largeDataPage(this.rows!.count, Math.floor(this.activeIndex / LARGE_DATA_PAGE_SIZE) + delta);
    this.activeIndex = page.start;
    if (!ownsFocus) return;
    await this.updateComplete;
    if (!this.isConnected || this.ownerDocument !== ownerDocument) return;
    repairUnavailableControlFocus(control, [
      ...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="page-button"]'),
      this.renderRoot.querySelector<HTMLElement>('[role="option"][tabindex="0"]'),
    ]);
  }

  private renderEnhanced(): TemplateResult {
    const rows = this.rows;
    const label = this.plotName();
    const page = largeDataPage(rows?.count ?? 0, Math.floor(this.activeIndex / LARGE_DATA_PAGE_SIZE));
    const number = getPlainNumberFormat(this.effectiveLocale);
    const clusterIndices = this.projectedClusters;
    const scope = [rows, clusterIndices, this.strings, this.effectiveLocale, lyraLocaleCatalogVersion(this.renderMessageLocale), this.ownerDocument];
    const textOnly = this.renderer.ready || this.renderer.selection.renderer === 'list';
    const current = this.pointActionGuard();
    return html`<div part="base" role=${rows?.count ? nothing : 'region'} aria-label=${rows?.count ? nothing : label} aria-busy=${this.renderer.loading || this.pointScan ? 'true' : 'false'}>
      ${this.engineNotice()}
      ${this.columnIssue ? html`<p part="error">${this.columnError()}</p>` : nothing}
      ${!this.columnIssue && !rows?.count && !this.pointScan ? html`<p part="empty">${this.localize('embeddingExplorerEmpty')}</p>` : nothing}
      ${rows?.count ? html`
        <div class="engine-viewport">
          ${this.engine === 'webgl' ? html`<div part="engine" aria-hidden="true" ?hidden=${this.renderer.notice !== null}></div>` : nothing}
          ${!textOnly ? html`<svg part="plot" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="listbox" aria-label=${label}>
            ${this.renderedPoints.map((point, offset) => guard([...scope, point, page.start, this.activeIndex === page.start + offset, this.selectedPointId === point.id],
              () => this.renderPoint(point, page.start + offset, rows.bounds, clusterIndices)))}
          </svg>` : nothing}
        </div>
        ${textOnly ? html`<div part="rows" role="listbox" aria-label=${label}>
          ${this.renderedPoints.map((point, offset) => guard([...scope, point, page.start, this.activeIndex === page.start + offset, this.selectedPointId === point.id], () => {
            const index = page.start + offset;
            const coordinates = (point.z === undefined ? [point.x, point.y] : [point.x, point.y, point.z]).map(value => number.format(value)).join(', ');
            const visibleLabel = [pointLabel(point), coordinates, point.cluster ?? ''].join(' ').trim();
            return html`<div part="row" role="option" data-index=${index} data-row=${index} data-id=${point.id}
              tabindex=${index === this.activeIndex ? '0' : '-1'} aria-selected=${point.id === this.selectedPointId ? 'true' : 'false'}
              aria-posinset=${index + 1} aria-setsize=${rows.count}
              aria-label=${this.announceLabel(point, index, visibleLabel)} aria-description=${String(point.cluster ?? '').trim() || nothing}
              @focus=${(event: FocusEvent) => { if (current(event)) this.activeIndex = index; }}
              @click=${(event: MouseEvent) => { if (current(event)) this.activatePoint(point, index); }}
              @keydown=${(event: KeyboardEvent) => { if (current(event)) this.onPointKeyDown(event, point, index, current); }}
            ><span>${pointLabel(point)}</span> <span>${coordinates}</span> <span>${point.cluster ?? ''}</span></div>`;
          }))}
        </div>` : nothing}
        ${this.pointColumns == null && rows.count < this.sampledFrom
          ? html`<p part="limit" role="note">${this.localize('embeddingExplorerPointLimit', undefined, {
              shown: number.format(rows.count),
              total: number.format(this.sampledFrom),
            })}</p>`
          : nothing}
        ${!textOnly && !this.withoutLegend ? guard([clusterIndices, this.strings], () => this.renderLegend(clusterIndices)) : nothing}
        <div part="pagination" role="group" aria-label=${this.localize('paginationLabel')}>
          <button part="page-button" type="button" ?disabled=${page.page === 0} @click=${(event: Event) => { if (current(event)) void this.movePage(-1, event); }}>${this.localize('previous')}</button>
          <span>${this.localize('paginationApplied', undefined, { page: number.format(page.page + 1), totalPages: number.format(page.pageCount) })}</span>
          <button part="page-button" type="button" ?disabled=${page.page + 1 === page.pageCount} @click=${(event: Event) => { if (current(event)) void this.movePage(1, event); }}>${this.localize('next')}</button>
        </div>` : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    if (this.source) return this.renderSpatial();
    if (this.enhanced) return this.renderEnhanced();
    const points = this.validPoints;
    const label = this.plotName();
    if (points.length === 0)
      return html`<div part="base" role="region" aria-label=${label} aria-busy=${this.pointScan ? 'true' : 'false'}>
        ${this.pointScan ? nothing : html`<p part="empty">${this.localize('embeddingExplorerEmpty')}</p>`}
      </div>`;
    const renderedPoints = this.renderedPoints;
    const bounds = this.bounds;
    const clusterIndices = this.clusterIndices;
    const locale = this.effectiveLocale;
    const localeVersion = lyraLocaleCatalogVersion(this.renderMessageLocale);
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    return html`<div part="base" aria-busy=${this.pointScan ? 'true' : 'false'}>
      <svg
        part="plot"
        viewBox="0 0 ${WIDTH} ${HEIGHT}"
        role="listbox"
        aria-label=${label}
      >
        ${renderedPoints.map((point, index) =>
          guard([point, index, bounds, clusterIndices, locale, localeVersion, this.strings,
            this.activeIndex === index, this.selectedPointId === point.id, this.ownerDocument],
            () => this.renderPoint(point, index, bounds, clusterIndices))
        )}
      </svg>
      ${renderedPoints.length < (this.sampledFrom || points.length)
        ? html`<p part="limit" role="note">${this.localize('embeddingExplorerPointLimit', undefined, {
              shown: numberFormat.format(renderedPoints.length),
              total: numberFormat.format(this.sampledFrom || points.length),
            })}</p>`
        : nothing}
      ${this.withoutLegend ? nothing : guard([clusterIndices, this.strings], () => this.renderLegend(clusterIndices))}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-embedding-explorer': LyraEmbeddingExplorer;
  }
}
