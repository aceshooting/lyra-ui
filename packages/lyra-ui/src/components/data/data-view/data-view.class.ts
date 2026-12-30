import { cacheBounded } from '../../../internal/bounded-cache.js';
import { html, nothing, svg, type PropertyValues, type SVGTemplateResult, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { distinctNotices } from '../../../internal/distinct-notices.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { exportDelimiterConverter } from '../../../internal/export-text-converters.js';
import { buildCsv, resolveCsvTextOptions, type LyraCsvColumn } from '../../../internal/csv.js';
import { downloadUrl, downloadBlob } from '../../../internal/download.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { blankNumberConverter, declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isoDateText } from '../../../internal/dom-guards.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { iconFrame } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { LyraWidgetView } from '../../layout/widget/widget.class.js';
import type { LyraLiteChartExportOptions, LyraLiteChartSeries } from '../../charts/chart/lite-chart.class.js';
import type { LyraChartFormatter } from '../../charts/chart/chart.class.js';
import type { TableColumn } from '../table/table.class.js';
import type { LyraExportButton, LyraExportFormatDescriptor } from '../../utility/export-button/export-button.class.js';
import {
  DATA_VIEW_KINDS,
  MAX_DATA_VIEW_COLUMNS,
  dataViewBarSeries,
  dataViewPieSlices,
  dataViewValue,
  parseDataViewKinds,
  isFiniteCell,
  isPresentCell,
  resolveDataViewBaseModel,
  selectDataViewValueColumn,
  type DataViewBaseModel,
  type DataViewModel,
  type LyraDataViewColumn,
  type LyraDataViewKind,
  type LyraDataViewRow,
} from './data-view-model.js';
import { styles } from './data-view.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataViewBarChart, LYRA_DEFAULT_dataViewExportCsv, LYRA_DEFAULT_dataViewExportPng, LYRA_DEFAULT_dataViewExportSvg, LYRA_DEFAULT_dataViewExportXlsx, LYRA_DEFAULT_dataViewOthers, LYRA_DEFAULT_dataViewPieChart, LYRA_DEFAULT_dataViewTable, LYRA_DEFAULT_dataViewValueColumn, LYRA_DEFAULT_dataViewViewChanged, LYRA_DEFAULT_pivotTableZoneColumns, LYRA_DEFAULT_pivotTableZoneRows } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_download, LYRA_DEFAULT_exportFailed, LYRA_DEFAULT_knowledgeBaseAdminInputLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraDataViewColumn,
  LyraDataViewColumnType,
  LyraDataViewKind,
  LyraDataViewRow,
} from './data-view-model.js';

/** Downloads `<lr-data-view>` offers: the data as CSV or XLSX, and the active chart as SVG or PNG. */
export type LyraDataViewExportFormat = 'csv' | 'xlsx' | 'svg' | 'png';

/** Field separator of the CSV download; `'auto'` uses `';'` where the locale writes a decimal comma. */
export type LyraDataViewDelimiter = ',' | ';' | '\t' | 'auto';

export interface LyraDataViewChangeDetail {
  readonly view: LyraDataViewKind;
  readonly previousView: LyraDataViewKind;
}

export interface LyraDataViewColumnChangeDetail {
  readonly column: string;
  readonly previousColumn: string;
}

export interface LyraDataViewEventMap {
  'lr-data-view-change-request': CustomEvent<LyraDataViewChangeDetail>;
  'lr-data-view-change': CustomEvent<LyraDataViewChangeDetail>;
  'lr-data-view-column-change-request': CustomEvent<LyraDataViewColumnChangeDetail>;
  'lr-data-view-column-change': CustomEvent<LyraDataViewColumnChangeDetail>;
  'lr-export-request': CustomEvent<{ readonly format: LyraDataViewExportFormat; readonly view: LyraDataViewKind }>;
  'lr-export-complete': CustomEvent<{ readonly format: LyraDataViewExportFormat }>;
  'lr-export-error': CustomEvent<{ readonly format: LyraDataViewExportFormat; readonly error: unknown }>;
}

const VIEW_CONVERTER = literalSetConverter<LyraDataViewKind>(['table', 'bar', 'pie'], 'table');

const MAX_DATA_VIEW_KINDS = 64;

function normalizeViews(value: unknown): readonly LyraDataViewKind[] {
  if (!isRuntimeArray(value)) return DATA_VIEW_KINDS;
  const length = readOwnArrayLength(value);
  if (length === undefined) return DATA_VIEW_KINDS;
  const tokens = new Set<LyraDataViewKind>();
  const limit = Math.min(length, MAX_DATA_VIEW_KINDS);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const candidate = descriptor.value;
    if (candidate === 'table' || candidate === 'bar' || candidate === 'pie') {
      tokens.add(candidate);
      if (tokens.size === DATA_VIEW_KINDS.length) return DATA_VIEW_KINDS;
    }
  }
  return Object.freeze(DATA_VIEW_KINDS.filter((kind) => tokens.has(kind)));
}

const VIEWS_CONVERTER = {
  fromAttribute: (value: string | null): readonly LyraDataViewKind[] =>
    value === null ? DATA_VIEW_KINDS : Object.freeze(parseDataViewKinds(value)),
  toAttribute: (value: readonly LyraDataViewKind[]): string => (isRuntimeArray(value) ? value.join(' ') : ''),
};

/** Events of the composed widget, picker, table, chart and export button that stay internal. */
const CHILD_EVENTS = Object.freeze([
  'input', 'change', 'lr-input', 'lr-change', 'lr-change-request', 'lr-activate', 'lr-clear', 'lr-invalid',
  'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-toggle-request', 'lr-toggle',
  'lr-fullscreen-request', 'lr-fullscreen-change', 'lr-widget-view-change-request', 'lr-widget-view-change',
  'lr-sort-request', 'lr-sort', 'lr-row-activate', 'lr-selection-change', 'lr-before-page-change',
  'lr-page-change', 'lr-filter-change', 'lr-column-resize-request', 'lr-column-resize', 'lr-load-more',
  'lr-datum-activate', 'lr-category-activate', 'lr-legend-visibility-change-request',
  'lr-legend-visibility-change', 'lr-zoom-request', 'lr-zoom', 'lr-export-request', 'lr-export-complete', 'lr-export-error',
]);

const PNG_DATA_URL = /^data:image\/png[;,]/u;

const VIEW_NAME_KEYS = {
  table: 'dataViewTable',
  bar: 'dataViewBarChart',
  pie: 'dataViewPieChart',
} as const;

/** A framed grid of cells: the table view. */
function tableIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M3 9.5h18 M3 15h18 M9.5 9.5V20"></path>`);
}

/** Three upright bars on a baseline: the bar chart view. */
function barChartIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M4 20h16 M7 17v-6 M12 17V5 M17 17v-9"></path>`);
}

/** A circle cut into sectors: the pie chart view. */
function pieChartIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><path d="M12 3v9l6.4 6.4"></path>`);
}

const VIEW_ICONS = { table: tableIcon, bar: barChartIcon, pie: pieChartIcon } as const;

function isExportFormat(value: unknown): value is LyraDataViewExportFormat {
  return value === 'csv' || value === 'xlsx' || value === 'svg' || value === 'png';
}

/** The chart surface `exportData()` contract shared by the chart family. */
interface ChartExporter {
  readonly type: string;
  readonly isUpdatePending: boolean;
  snapshotPng?(): Promise<string>;
  readonly updateComplete: Promise<unknown>;
  exportData(format: string, options?: LyraLiteChartExportOptions): unknown;
  exportStandaloneSvg(): unknown;
}

/**
 * `<lr-data-view>` — a titled panel that shows one dataset as a table, a bar chart or a pie chart,
 * switched from icon-only header toggles, with a value-column picker and a download menu that
 * follows the active view. It composes `lr-widget` (shell and toggles), `lr-table`,
 * `lr-lite-chart` (peer-free SVG bar and pie), `lr-select` and `lr-export-button`; every child
 * except the widget registers on first use, so a panel that stays on its table never loads the
 * chart.
 *
 * `rows` are records and `columns` name the record properties to show. A column is numeric when it
 * is declared `type: 'number'`, or when at least one cell is present and all present cells are finite numbers. Null, undefined
 * and empty strings are missing; strings are never parsed. The label column is
 * `labelColumn` or the first non-numeric column; the other numeric columns are the value choices
 * (`numericColumns`). Each chart is offered only when the data suits it (`availableViews`): the
 * bar chart needs a label column and a value column with a finite value (negatives are fine); the
 * pie chart needs an additive value column (`additive` not `false`) whose finite values are all
 * non-negative with a finite positive total. Missing, `NaN` and infinite values are skipped, never drawn as
 * zero. Each chart plots `valueColumn` when it suits that chart, else its first suitable column;
 * the picker, shown in a chart view while two or more columns suit it, lists only those. Beyond
 * `maxSlices` the pie keeps the largest slices and groups the rest into one localized "Others"
 * slice.
 *
 * `view` is the requested view and is never rewritten by the component: while the data does not
 * suit it (or `views` omits it) the table shows (`activeView`), and the requested chart returns
 * when the data suits it again. A user toggle or pick is proposed through a cancelable request
 * event and committed unless vetoed; programmatic writes are silent. A committed user view change
 * is announced through the shared live region. Events of the composed children stay inside the
 * component; the documented events below are its own.
 *
 * The download menu offers the data as CSV or a native Excel workbook (XLSX, using the optional xlsx peer) in every view (the raw cell values of every column,
 * never the display `format`) and the active chart as SVG or PNG. PNG tries the chart's
 * `exportData('png')` first and awaits `snapshotPng()` when the synchronous result is empty.
 * A failed download fires `lr-export-error` and announces the error. Rows and columns are read,
 * never mutated.
 *
 * The table, chart and picker keep their own APIs out of this component's surface: compose
 * `lr-widget`, `lr-table` and `lr-lite-chart` directly for sorting, pagination controls, multiple
 * series or chart styling beyond the tokens they read.
 *
 * @customElement lr-data-view
 * @event lr-data-view-change-request - A header toggle proposes a view. Cancelable;
 *   `detail: { view, previousView }`. `preventDefault()` keeps the current view.
 * @event lr-data-view-change - A user view change was committed. `detail: { view, previousView }`.
 * @event lr-data-view-column-change-request - The picker proposes a value column. Cancelable;
 *   `detail: { column, previousColumn }`. `preventDefault()` keeps the current column.
 * @event lr-data-view-column-change - A picked value column was committed. `detail: { column, previousColumn }`.
 * @event lr-export-request - A download was chosen. Cancelable; `detail: { format, view }` with
 *   `format` `'csv'`, `'xlsx'`, `'svg'` or `'png'`. `preventDefault()` skips the built-in download.
 * @event lr-export-complete - A built-in download started. `detail: { format }`.
 * @event lr-export-error - A built-in download could not be produced. `detail: { format, error }`.
 * @slot actions - Extra header actions before the download menu.
 * @slot empty - Custom content for a table without rows.
 * @csspart empty - The custom empty state.
 * @cssprop [--lr-data-view-chart-height=var(--lr-size-16rem)] - Height of a chart when chart-height is unset.
 * @csspart base - The composed `lr-widget` panel.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart limit - Notice below the active view when `rows` or `columns` exceed their limit; one for each.
 * @csspart view - The wrapper of the active view inside the panel body.
 * @csspart table - The `lr-table` of the table view.
 * @csspart toolbar - The row above a chart holding the value-column picker.
 * @csspart column-picker - The value-column `lr-select`.
 * @csspart chart - The `lr-lite-chart` of the bar and pie views.
 * @csspart export - The download `lr-export-button` in the panel header.
 * @status experimental
 * @since 36.2.0
 */
export class LyraDataView extends LyraElement<LyraDataViewEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    dataViewBarChart: LYRA_DEFAULT_dataViewBarChart,
    dataViewExportCsv: LYRA_DEFAULT_dataViewExportCsv,
    dataViewExportPng: LYRA_DEFAULT_dataViewExportPng,
    dataViewExportSvg: LYRA_DEFAULT_dataViewExportSvg,
    dataViewExportXlsx: LYRA_DEFAULT_dataViewExportXlsx,
    dataViewOthers: LYRA_DEFAULT_dataViewOthers,
    dataViewPieChart: LYRA_DEFAULT_dataViewPieChart,
    dataViewTable: LYRA_DEFAULT_dataViewTable,
    dataViewValueColumn: LYRA_DEFAULT_dataViewValueColumn,
    dataViewViewChanged: LYRA_DEFAULT_dataViewViewChanged,
    download: LYRA_DEFAULT_download,
    exportFailed: LYRA_DEFAULT_exportFailed,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    pivotTableZoneColumns: LYRA_DEFAULT_pivotTableZoneColumns,
    pivotTableZoneRows: LYRA_DEFAULT_pivotTableZoneRows,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['rows', 'columns']);
  protected static override readonly identityCollectionProperties = Object.freeze(['rows', 'columns']);

  /** Records to show. Each column reads its own data property `id`. Read, never mutated; at most
   *  10,000 rows are kept. Assign a new array to publish a change. */
  @property({ attribute: false }) rows: readonly LyraDataViewRow[] = [];

  /** Columns in display order: `{ id, label?, type?, additive?, format? }`. Blank and repeated ids
   *  are skipped (first wins); at most 1,000 entries are read. Assign a new array to publish a change. */
  @property({ attribute: false }) columns: readonly LyraDataViewColumn[] = [];

  private readonly viewsSnapshot = new SnapshotProperty<readonly LyraDataViewKind[]>(DATA_VIEW_KINDS, normalizeViews);

  /** Views offered by the header toggles: any of `table`, `bar` and `pie` (attribute: a
   *  space-separated list). Always shown in table, bar, pie order; the table remains the fallback
   *  even when omitted. An assigned array is snapshotted once from its own data entries into a
   *  frozen, deduplicated subset (unknown entries skipped; a non-array offers every view), so later
   *  in-place mutation has no effect: assign a new array to change it.
   * @default ['table', 'bar', 'pie'] */
  @property({ converter: VIEWS_CONVERTER })
  get views(): readonly LyraDataViewKind[] {
    return this.viewsSnapshot.read();
  }
  set views(value: readonly LyraDataViewKind[]) {
    this.viewsSnapshot.assign(this, 'views', value);
  }

  private readonly viewGuard = new VetoWriteGuard();
  private readonly columnGuard = new VetoWriteGuard();
  private requestedView: LyraDataViewKind = 'table';
  private requestedColumn: string | null = null;

  /** The requested view. While the data does not suit it, or `views` omits it, the table shows;
   *  see `activeView`. An unknown value becomes `'table'` and the reflected attribute is repaired. A listener that assigns it during `lr-data-view-change-request` decides the
   *  outcome itself. */
  @property({ reflect: true, converter: VIEW_CONVERTER })
  get view(): LyraDataViewKind {
    return this.requestedView;
  }
  set view(value: LyraDataViewKind) {
    const previous = this.requestedView;
    this.requestedView = VIEW_CONVERTER.normalizeReflected(this, 'view', value);
    markVetoGuardWrite(this.viewGuard);
    this.requestUpdate('view', previous);
  }

  /** Id of the column whose values label the bars and slices. Unset, the first non-numeric column. */
  @property({ attribute: 'label-column' }) labelColumn: string | null = null;

  /** Id of the numeric column the charts plot. Unset or unsuitable for a chart, that chart plots
   *  its first suitable column. Updated by a committed picker choice; a listener that assigns it
   *  during `lr-data-view-column-change-request` decides the outcome itself. */
  @property({ attribute: 'value-column' })
  get valueColumn(): string | null {
    return this.requestedColumn;
  }
  set valueColumn(value: string | null) {
    const previous = this.requestedColumn;
    this.requestedColumn = value;
    markVetoGuardWrite(this.columnGuard);
    this.requestUpdate('valueColumn', previous);
  }

  /** Largest number of pie slices, the grouped "Others" slice included. An integer from 2 to 50;
   *  other values clamp, and a blank or non-numeric value keeps the default 6. */
  @property({ attribute: 'max-slices', converter: blankNumberConverter(6) }) maxSlices = 6;

  /** Panel title, also the start of each chart's accessible name. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Panel subtitle. */
  @property({ converter: declaredDefaultConverter('') }) sublabel = '';

  /** Heading level of the panel title: `'1'`–`'6'`, or `'none'`/unset for plain text. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel | null = null;

  /** Explicit chart height as a CSS length. Unset, the chart uses its height token. */
  @property({ attribute: 'chart-height', converter: declaredDefaultConverter('') }) chartHeight = '';

  /** Offers a panel header button that enters or leaves fullscreen. */
  @property({ type: Boolean, reflect: true }) expandable = false;

  /** Base name of downloaded files, without extension. Defaults to `data`. */
  @property({ converter: declaredDefaultConverter('data') }) filename = 'data';

  /** Field separator of the CSV download: `','` (default), `';'`, `'\t'` (attribute `tab`) or
   *  `'auto'` (`';'` where the effective locale writes a decimal comma). */
  @property({ converter: exportDelimiterConverter }) delimiter: LyraDataViewDelimiter = ',';

  /** Prepends a UTF-8 byte-order mark to the CSV download so spreadsheet apps read UTF-8. */
  @property({ type: Boolean }) bom = false;

  /** Removes the download menu. */
  @property({ type: Boolean, attribute: 'without-export', reflect: true }) withoutExport = false;

  private readonly slots = new SlotPresenceController(this, { observeLightDom: true });
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  @state() private exportFailed = false;
  private exportGeneration = 0;

  private baseModelFor?: {
    rows: unknown; columns: unknown; labelColumn: string | null; base: DataViewBaseModel;
  };

  private get baseModel(): DataViewBaseModel {
    const cached = this.baseModelFor;
    if (cached && cached.rows === this.rows && cached.columns === this.columns &&
        cached.labelColumn === this.labelColumn) return cached.base;
    const base = resolveDataViewBaseModel(this.rows, this.columns, this.labelColumn);
    this.baseModelFor = { rows: this.rows, columns: this.columns, labelColumn: this.labelColumn, base };
    return base;
  }

  private modelFor?: {
    base: DataViewBaseModel; valueColumn: string | null; model: DataViewModel;
  };

  private get model(): DataViewModel {
    const base = this.baseModel;
    const cached = this.modelFor;
    if (cached && cached.base === base && cached.valueColumn === this.valueColumn) return cached.model;
    const model = selectDataViewValueColumn(base, this.valueColumn);
    this.modelFor = { base, valueColumn: this.valueColumn, model };
    return model;
  }

  /** Views both offered by `views` and suited to the data, in table, bar, pie order. Always
   *  includes `table`. */
  get availableViews(): readonly LyraDataViewKind[] {
    const offered = this.views;
    return this.model.applicableViews.filter((kind) => kind === 'table' || offered.includes(kind));
  }

  /** The view on screen: `view` when available, else `table`. */
  get activeView(): LyraDataViewKind {
    return this.availableViews.includes(this.view) ? this.view : 'table';
  }

  /** Ids of the numeric columns, other than the label column, that a chart can plot. */
  get numericColumns(): readonly string[] {
    return this.model.numericColumns.map((column) => column.id);
  }

  /** Id of the column the active chart plots, or of the value column the charts start from while
   *  the table shows; `undefined` without a numeric column. */
  get resolvedValueColumn(): string | undefined {
    return this.chartColumn(this.activeView)?.id;
  }

  private chartColumn(view: LyraDataViewKind): LyraDataViewColumn | undefined {
    const model = this.model;
    return view === 'bar' ? model.barColumn : view === 'pie' ? model.pieColumn : model.valueColumn;
  }

  /**
   * Synchronous export. `'csv'` returns every row and column as spreadsheet-safe CSV with raw cell
   * values (`options.delimiter` default `,`, `options.lineEnding` default CRLF); `'svg'` returns the
   * active chart as a standalone SVG document with its live colors, fonts, and marks resolved, or
   * `''` while the table shows. Pass `options.standalone: false` for the raw shadow-DOM SVG markup.
   */
  exportData(format: 'csv' | 'svg', options: LyraLiteChartExportOptions = {}): string {
    if (format === 'svg') {
      const chart = this.chartElement();
      if (this.isUpdatePending || chart?.isUpdatePending) return '';
      const svg = options.standalone === false ? chart?.exportData?.('svg', { standalone: false }) : chart?.exportStandaloneSvg?.();
      return typeof svg === 'string' ? svg : '';
    }
    const model = this.model;
    const columns = this.csvColumns(model.columns);
    const csvOptions = resolveCsvTextOptions(options, this.effectiveLocale);
    return buildCsv(this.exportRows(model), columns, csvOptions);
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, CHILD_EVENTS);
    return root;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
  }

  private lastTableView?: {
    readonly ariaLabel: string | undefined;
    readonly columns: readonly TableColumn<LyraDataViewRow>[];
    readonly rows: readonly LyraDataViewRow[];
  };
  private lastChartView: Partial<Record<'bar' | 'pie', {
    readonly ariaLabel: string;
    readonly height: string;
    readonly labels: readonly string[];
    readonly datasets: readonly LyraLiteChartSeries[];
    readonly formatter: LyraChartFormatter | undefined;
  }>> = {};

  override connectedCallback(): void {
    super.connectedCallback();
    // The disconnect released the chart inputs that an export needs.
    if (this.hasUpdated) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.exportGeneration += 1;
    this.exportFailed = false;
    this.lastTableView = undefined;
    this.lastChartView = {};
    this.chartInputs.clear();
    this.chartInputsBase = undefined;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private priorViewFocus?: HTMLElement;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // policy-allow(document-focus): only a quick exit while nothing on the page has the focus.
    const docActive = this.ownerDocument?.activeElement;
    if (!docActive || docActive === this.ownerDocument?.body) {
      this.priorViewFocus = undefined;
      return;
    }
    const branch = this.renderRoot?.querySelector('[part="view"]');
    const active = branch ? activeFocusFromHost(this) : null;
    this.priorViewFocus = branch && active && composedContains(branch, active) ? active as HTMLElement : undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'data-view', true);
    for (const select of this.renderRoot.querySelectorAll<HTMLElement & { open?: boolean }>(`${tag('select')}[hidden]`)) {
      if (select.open) select.open = false;
    }
    const prior = this.priorViewFocus;
    this.priorViewFocus = undefined;
    if (prior && (!prior.isConnected || prior.closest('[hidden]') !== null)) {
      const widget = this.renderRoot.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="base"]');
      if (widget) void widget.updateComplete.then(() => {
        if (this.isConnected) repairUnavailableControlFocus(prior, [
          widget.shadowRoot?.querySelector<HTMLElement>('[part="view-toggle"][aria-pressed="true"]'),
          this.renderRoot.querySelector<HTMLElement>('[part="export"]'),
          widget.shadowRoot?.querySelector<HTMLElement>('[part="fullscreen-button"]'),
          this.renderRoot.querySelector<HTMLElement>('[part="view"]'),
        ]);
      });
    }
  }

  private viewName(view: LyraDataViewKind): string {
    return this.localize(VIEW_NAME_KEYS[view]);
  }

  private widgetViewsFor?: { key: string; views: readonly LyraWidgetView[] };

  private widgetViews(available: readonly LyraDataViewKind[]): readonly LyraWidgetView[] {
    if (available.length < 2) return [];
    const names = available.map((view) => this.viewName(view));
    const key = `${available.join(' ')}\0${names.join('\0')}`;
    if (this.widgetViewsFor?.key !== key) {
      this.widgetViewsFor = {
        key,
        views: available.map((viewId, index) => ({ viewId, icon: VIEW_ICONS[viewId](), ariaLabel: names[index] })),
      };
    }
    return this.widgetViewsFor.views;
  }

  private onWidgetViewRequest(event: CustomEvent<{ viewId: string }>): void {
    if (event.target !== event.currentTarget) return;
    // The widget's own active view is controlled from `activeView`; this component decides.
    event.preventDefault();
    event.stopPropagation();
    const next = event.detail.viewId;
    const previousView = this.activeView;
    if (!DATA_VIEW_KINDS.includes(next as LyraDataViewKind) || next === previousView) return;
    const view = next as LyraDataViewKind;
    requestThenCommit({
      requestDetail: Object.freeze({ view, previousView }),
      guard: this.viewGuard,
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-data-view-change-request', detail, init),
      commit: () => {
        if (!this.isConnected || !this.availableViews.includes(view)) return;
        this.view = view;
        this.emit('lr-data-view-change', Object.freeze({ view, previousView }));
        // A change listener may have replaced the data or the view; announce only what shows.
        if (this.isConnected && this.activeView === view) {
          this.sink.announcePolite(this.localize('dataViewViewChanged', undefined, { view: this.viewName(view) }));
        }
      },
    });
  }

  private onColumnRequest(event: CustomEvent<{ value: unknown }>): void {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    const column = event.detail.value;
    const view = this.activeView;
    if (view === 'table') {
      event.preventDefault();
      return;
    }
    const previousColumn = this.chartColumn(view)!.id;
    const choices = view === 'pie' ? this.model.pieColumns : this.model.barColumns;
    if (typeof column !== 'string' || column === previousColumn || !choices.some((choice) => choice.id === column)) {
      event.preventDefault();
      return;
    }
    const request = requestThenCommit({
      requestDetail: Object.freeze({ column, previousColumn }),
      guard: this.columnGuard,
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-data-view-column-change-request', detail, init),
      commit: () => {
        const currentChoices = view === 'pie' ? this.model.pieColumns : this.model.barColumns;
        if (!this.isConnected || this.activeView !== view || !currentChoices.some((choice) => choice.id === column)) return;
        this.valueColumn = column;
        this.emit('lr-data-view-column-change', Object.freeze({ column, previousColumn }));
      },
    });
    // The picker shows the outcome from `valueColumn`, so its own commit is never needed.
    if (request.defaultPrevented || this.valueColumn !== column) event.preventDefault();
  }

  private chartElement(): ChartExporter | null {
    const view = this.activeView;
    if (view !== 'bar' && view !== 'pie') return null;
    const chart = this.renderRoot?.querySelector(`${tag('lite-chart')}[part="chart"]`) as ChartExporter | null;
    return chart?.type === view && this.chartInputsBase === this.baseModel ? chart : null;
  }

  private exportRows = ({ rows, columns }: DataViewModel = this.model): readonly Record<string, unknown>[] => {
    return rows.map((row) => Object.fromEntries(columns.map(({ id }) => {
      const value = dataViewValue(row, id);
      return [id, typeof value === 'object' && value !== null ? isoDateText(value) ?? this.textValue(value) : value];
    })));
  };

  private textValue(value: unknown): string {
    try { return String(value); } catch { return ''; }
  }

  private csvColumnsFor?: { columns: readonly LyraDataViewColumn[]; csv: readonly LyraCsvColumn[] };

  private csvColumns(columns: DataViewModel['columns']): readonly LyraCsvColumn[] {
    if (this.csvColumnsFor?.columns !== columns) {
      this.csvColumnsFor = { columns, csv: columns.map((column) => ({ key: column.id, label: column.label ?? column.id })) };
    }
    return this.csvColumnsFor.csv;
  }

  private onExportRequest(event: CustomEvent<{ format: string }>): void {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    const format = event.detail.format;
    const view = this.activeView;
    if (!isExportFormat(format) || ((format === 'svg' || format === 'png') && view === 'table')) {
      event.preventDefault();
      return;
    }
    const model = this.model;
    const priorGeneration = this.exportGeneration;
    const request = this.emit('lr-export-request', Object.freeze({ format, view }), { cancelable: true });
    if (request.defaultPrevented || priorGeneration !== this.exportGeneration || this.withoutExport || !this.isConnected || this.activeView !== view || this.model !== model) {
      event.preventDefault();
      return;
    }
    const generation = ++this.exportGeneration;
    this.exportFailed = false;
    if (format !== 'csv') {
      void this.exportFile(format, generation);
    } else if (this.isUpdatePending) {
      // A download can start before a pending render forwards the current model and settings.
      const button = event.currentTarget as LyraExportButton;
      button.columns = this.csvColumns(model.columns);
      button.delimiter = this.delimiter;
      button.bom = this.bom;
      button.filename = typeof this.filename === 'string' && this.filename.trim() ? this.filename : 'data';
    }
  }

  private onExportComplete(event: Event): void {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    this.emit('lr-export-complete', Object.freeze({ format: 'csv' as const }));
  }

  private onExportError(event: CustomEvent<{ error: unknown }>): void {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    this.emit('lr-export-error', Object.freeze({ format: 'csv' as const, error: event.detail.error }));
  }

  private async exportFile(format: 'xlsx' | 'svg' | 'png', generation: number): Promise<void> {
    const model = this.model;
    const view = this.activeView;
    const current = () => this.isConnected && !this.withoutExport && generation === this.exportGeneration && this.model === model && this.activeView === view;
    const filename = typeof this.filename === 'string' && this.filename.trim() ? this.filename : 'data';
    try {
      if (format === 'xlsx') {
        const { workbookWriter, writeWorkbook } = await import('./data-view-workbook.js');
        if (!current()) return;
        const writer = await workbookWriter.get();
        if (!current()) return;
        if (!writer) throw new Error('The XLSX writer is unavailable.');
        const headers = model.columns.map(column => column.label ?? column.id);
        const bytes = writeWorkbook(writer, headers, model.rows.length, (row, column) =>
          dataViewValue(model.rows[row]!, model.columns[column]!.id));
        if (!current()) return;
        downloadBlob(bytes, `${filename}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', this.ownerDocument);
      } else {
        if (this.isUpdatePending) {
          await this.updateComplete;
          if (!current()) return;
        }
        const chart = this.chartElement();
        if (!chart) throw new Error('No chart is shown.');
        await chart.updateComplete;
        if (!current()) return;
        let result: unknown = format === 'svg' ? chart.exportStandaloneSvg() : await chart.exportData(format);
        if (current() && format === 'png' && result === '' && chart.snapshotPng) result = await chart.snapshotPng();
        if (!current()) return;
        if (format === 'svg') {
          if (typeof result !== 'string' || result === '') throw new Error('The chart produced no SVG.');
          downloadBlob(result, `${filename}.svg`, 'image/svg+xml;charset=utf-8', this.ownerDocument);
        } else {
          if (typeof result !== 'string' || !PNG_DATA_URL.test(result)) throw new Error('The chart produced no PNG.');
          downloadUrl(result, `${filename}.png`, this.ownerDocument);
        }
      }
      this.emit('lr-export-complete', Object.freeze({ format }));
    } catch (error) {
      if (!current()) return;
      this.exportFailed = true;
      this.sink.announcePolite(this.localize('exportFailed'));
      this.emit('lr-export-error', Object.freeze({ format, error }));
    }
  }

  private exportFormatsFor?: { key: string; formats: readonly LyraExportFormatDescriptor[] };

  private exportFormats(view: LyraDataViewKind): readonly LyraExportFormatDescriptor[] {
    const csv = this.localize('dataViewExportCsv');
    const xlsx = this.localize('dataViewExportXlsx');
    const key = view === 'table' ? [csv, xlsx].join('\0') : [csv, xlsx, this.localize('dataViewExportSvg'), this.localize('dataViewExportPng')].join('\0');
    if (this.exportFormatsFor?.key !== key) {
      const formats: LyraExportFormatDescriptor[] = [{ formatId: 'csv', label: csv }, { formatId: 'xlsx', label: xlsx }];
      if (view !== 'table') {
        formats.push(
          { formatId: 'svg', label: this.localize('dataViewExportSvg') },
          { formatId: 'png', label: this.localize('dataViewExportPng') },
        );
      }
      this.exportFormatsFor = { key, formats };
    }
    return this.exportFormatsFor.formats;
  }

  private cellText(column: LyraDataViewColumn, value: unknown, numeric: boolean): string {
    if (!isPresentCell(value)) return '';
    const formatted = callerFormatterText(column.format, value);
    if (formatted !== undefined) return formatted;
    if (numeric && isFiniteCell(value)) return this.formatLocaleNumber(value);
    if (typeof value === 'number' && !Number.isFinite(value)) return '';
    return this.textValue(value);
  }

  private labelFormatter(column: LyraDataViewColumn): (value: unknown) => string {
    const format = column.format;
    if (!format) {
      return (value: unknown): string => {
        if (!isPresentCell(value)) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'number' && !Number.isFinite(value)) return '';
        return this.textValue(value);
      };
    }
    return (value: unknown): string => this.cellText(column, value, false);
  }

  private tableColumnsFor?: { base: DataViewBaseModel; locale: string; columns: readonly TableColumn<LyraDataViewRow>[] };

  private tableColumns(model: DataViewModel): readonly TableColumn<LyraDataViewRow>[] {
    const base = this.baseModel;
    const locale = this.effectiveLocale;
    if (this.tableColumnsFor?.base !== base || this.tableColumnsFor.locale !== locale) {
      const numeric = new Set(model.allNumericColumns);
      this.tableColumnsFor = {
        base,
        locale,
        columns: model.columns.map((column) => {
          const isNumeric = numeric.has(column) && column !== model.labelColumn;
          return {
            key: column.id,
            label: column.label ?? column.id,
            ...(isNumeric ? { align: 'end' as const } : {}),
            ...(column === model.labelColumn ? { rowHeader: true } : {}),
            cell: (row: LyraDataViewRow) => this.cellText(column, dataViewValue(row, column.id), isNumeric),
          };
        }),
      };
    }
    return this.tableColumnsFor.columns;
  }

  private chartInputsBase?: DataViewBaseModel;
  private readonly chartInputs = new Map<string, { labels: readonly string[]; datasets: readonly LyraLiteChartSeries[] }>();

  private chartInput(view: 'bar' | 'pie', model: DataViewModel): { labels: readonly string[]; datasets: readonly LyraLiteChartSeries[] } {
    const base = this.baseModel;
    if (this.chartInputsBase !== base) {
      this.chartInputs.clear();
      this.chartInputsBase = base;
    }
    const column = this.chartColumn(view)!;
    const slices = view === 'pie' ? finiteInteger(this.maxSlices, 6, 2, 50) : 0;
    const others = view === 'pie' ? this.localize('dataViewOthers') : '';
    const key = `${view}\0${column.id}\0${slices}\0${others}\0${this.effectiveLocale}`;
    let cached = this.chartInputs.get(key);
    if (!cached) {
      // A chart needs a value column, and a model without a label column has none.
      const formatLabel = this.labelFormatter(model.labelColumn!);
      const series = view === 'pie'
        ? dataViewPieSlices(model.rows, model, slices, others, formatLabel)
        : dataViewBarSeries(model.rows, model, formatLabel);
      cached = {
        labels: series.labels,
        datasets: [{ label: column.label ?? column.id, data: series.values }],
      };
      cacheBounded(this.chartInputs, key, cached, 12);
    }
    return cached;
  }

  private chartFormatterFor?: { column: LyraDataViewColumn; locale: string; formatter: LyraChartFormatter | undefined };

  private chartFormatter(column: LyraDataViewColumn): LyraChartFormatter | undefined {
    const locale = this.effectiveLocale;
    if (this.chartFormatterFor?.column !== column || this.chartFormatterFor.locale !== locale) {
      const format = column.format;
      this.chartFormatterFor = {
        column,
        locale,
        formatter: format
          ? (context) => callerFormatterText(format, context.value) ?? formatChartValue(context.value, locale)
          : undefined,
      };
    }
    return this.chartFormatterFor.formatter;
  }

  private renderPicker(view: 'bar' | 'pie', active: boolean, model: DataViewModel): TemplateResult | typeof nothing {
    const choices = view === 'pie' ? model.pieColumns : model.barColumns;
    if (choices.length < 2) return nothing;
    const selected = this.chartColumn(view)?.id ?? '';
    return html`<div part=${active ? 'toolbar' : nothing} ?hidden=${!active}>
      <lr-select
        part=${active ? 'column-picker' : nothing}
        ?hidden=${!active}
        size="s"
        label-placement="start"
        .strings=${this.strings}
        .label=${this.localize('dataViewValueColumn')}
        .value=${live(selected)}
        @lr-change-request=${this.onColumnRequest}
      >${repeat(choices, (column) => column.id, (column) =>
        html`<lr-option value=${column.id}>${column.label ?? column.id}</lr-option>`)}</lr-select>
    </div>`;
  }

  private renderPreservedChart(
    kind: 'bar' | 'pie',
    activeView: LyraDataViewKind,
    model: DataViewModel,
  ): TemplateResult | typeof nothing {
    const active = activeView === kind;
    if (active) {
      const column = this.chartColumn(kind)!;
      const input = this.chartInput(kind, model);
      const name = [resolveAccessibleName(this, this.label), this.viewName(kind)]
        .filter(Boolean)
        .join(this.localize('accessibleLabelSeparator'));
      this.lastChartView[kind] = {
        ariaLabel: name,
        height: this.chartHeight || 'var(--lr-data-view-chart-height, var(--lr-size-16rem, 16rem))',
        labels: input.labels,
        datasets: input.datasets,
        formatter: this.chartFormatter(column),
      };
    }
    const snapshot = this.lastChartView[kind];
    if (!snapshot) return nothing;
    return html`<lr-lite-chart
      part=${active ? 'chart' : nothing}
      ?hidden=${!active}
      type=${kind}
      aria-label=${snapshot.ariaLabel}
      .strings=${this.strings}
      .height=${snapshot.height}
      .labels=${snapshot.labels}
      .datasets=${snapshot.datasets}
      .formatter=${snapshot.formatter}
    ></lr-lite-chart>`;
  }

  private renderLimitNotices(active: boolean): TemplateResult[] | typeof nothing {
    if (!active) return nothing;
    const notices = this.limitNotices();
    return notices.length ? notices.map((notice) => html`<p part="limit" role="note">${notice}</p>`) : nothing;
  }

  private renderTableView(active: boolean, hasViews: boolean, model: DataViewModel): TemplateResult | typeof nothing {
    const showEmptySlot = active && !model.rows.length && this.slots.hasResolved('empty');
    const tableActive = active && !showEmptySlot;
    if (tableActive) {
      this.lastTableView = {
        ariaLabel: resolveAccessibleName(this, this.label, this.viewName('table')),
        columns: this.tableColumns(model),
        rows: model.rows,
      };
    }
    const tableSnapshot = this.lastTableView;
    if (!active && !tableSnapshot) return nothing;
    return html`<div
      part=${active ? 'view' : nothing}
      tabindex="-1"
      role="group"
      aria-label=${this.viewName('table')}
      slot=${hasViews ? 'view-table' : nothing}
      ?hidden=${!active}
    >${showEmptySlot
      ? html`<slot name="empty" part="empty"></slot>`
      : nothing}${tableSnapshot
      ? html`<lr-table
          part=${tableActive ? 'table' : nothing}
          ?hidden=${!tableActive}
          aria-label=${tableSnapshot.ariaLabel}
          .strings=${this.strings}
          .columns=${tableSnapshot.columns}
          .rows=${tableSnapshot.rows}
        ></lr-table>`
      : nothing}${this.renderLimitNotices(active)}</div>`;
  }

  private renderChartView(
    kind: 'bar' | 'pie',
    activeView: LyraDataViewKind,
    model: DataViewModel,
  ): TemplateResult | typeof nothing {
    const active = activeView === kind;
    const chart = this.renderPreservedChart(kind, activeView, model);
    if (chart === nothing) return nothing;
    return html`<div
      part=${active ? 'view' : nothing}
      tabindex="-1"
      role="group"
      aria-label=${this.viewName(kind)}
      slot=${`view-${kind}`}
      ?hidden=${!active}
    >${this.renderPicker(kind, active, model)}${chart}${this.renderLimitNotices(active)}</div>`;
  }

  /** One sentence for each collection of which only the first entries are kept. */
  private limitNotices(): string[] {
    const notice = (collection: string, count: number, total: number) => (total > count
      ? [this.localize('knowledgeBaseAdminInputLimit', undefined, {
          collection, count: this.formatLocaleNumber(count), total: this.formatLocaleNumber(total),
        })]
      : []);
    const rows = publicCollectionTruncation(this, 'rows');
    const columns = publicCollectionTruncation(this, 'columns')?.source ?? (isRuntimeArray(this.columns) ? this.columns.length : 0);
    return distinctNotices([
      ...notice(this.localize('pivotTableZoneRows'), rows?.retained ?? 0, rows?.source ?? 0),
      ...notice(this.localize('pivotTableZoneColumns'), MAX_DATA_VIEW_COLUMNS, columns),
    ]);
  }

  override render(): TemplateResult {
    const model = this.model;
    const available = this.availableViews;
    const view: LyraDataViewKind = available.includes(this.view) ? this.view : 'table';
    const views = this.widgetViews(available);
    return html`${renderMissingNotice(this)}<lr-widget
      part="base"
      .strings=${this.strings}
      .label=${this.label}
      .sublabel=${this.sublabel}
      .headingLevel=${this.headingLevel}
      .expandable=${this.expandable}
      .views=${views}
      .activeViewId=${views.length ? view : ''}
      @lr-widget-view-change-request=${this.onWidgetViewRequest}
    >
      ${this.slots.hasResolved('actions') ? html`<slot name="actions" slot="actions"></slot>` : nothing}
      ${this.exportFailed && !this.withoutExport ? html`<span slot="actions">${this.localize('exportFailed')}</span>` : nothing}
      ${this.withoutExport
        ? nothing
        : html`<lr-export-button
            part="export"
            slot="actions"
            icon-only
            size="s"
            .strings=${this.strings}
            .label=${this.localize('download')}
            .filename=${typeof this.filename === 'string' && this.filename.trim() ? this.filename : 'data'}
            .delimiter=${this.delimiter}
            .bom=${this.bom}
            .formats=${this.exportFormats(view)}
            .columns=${this.csvColumns(model.columns)}
            .getRows=${this.exportRows}
            @lr-export-request=${this.onExportRequest}
            @lr-export-complete=${this.onExportComplete}
            @lr-export-error=${this.onExportError}
          ></lr-export-button>`}
      ${this.renderTableView(view === 'table', views.length > 0, model)}
      ${this.renderChartView('bar', view, model)}
      ${this.renderChartView('pie', view, model)}
    </lr-widget>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-data-view': LyraDataView;
  }
}
