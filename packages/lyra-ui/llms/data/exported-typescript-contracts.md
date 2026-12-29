## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-data-calendar-calendar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/calendar/calendar.class.js`.
  `CalendarEvent {
    readonly id?: string;
    readonly date: string | number | Date;
    readonly title: string;
    readonly color?: string;
    readonly textColor?: string;
    readonly data?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/calendar/calendar.class.js`.
  `LyraCalendarDayContext {
    readonly date: string;
    readonly outside: boolean;
    readonly today: boolean;
    readonly selected: boolean;
    readonly events: readonly CalendarEvent[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar.js`.
  `LyraCalendarMonthContext {
    readonly date: string;
    readonly today: boolean;
    readonly selected: boolean;
    readonly events: readonly CalendarEvent[];
  }`

- **`components-data-condition-builder-condition-builder-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderCondition {
    readonly id: string;
    readonly field: string;
    readonly operator: ConditionBuilderOperator | '';
    readonly value?: string | number | boolean | readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderField {
    readonly name: string;
    readonly label?: string;
    readonly type: ConditionBuilderFieldType;
    readonly options?: readonly ConditionBuilderFieldOption[];
    readonly operators?: readonly ConditionBuilderOperator[];
    readonly placeholder?: string;
    readonly min?: number | string;
    readonly max?: number | string;
    readonly step?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderFieldOption {
    readonly value: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderGroup {
    readonly id: string;
    readonly combinator: ConditionBuilderCombinator;
    readonly conditions: readonly ConditionBuilderCondition[];
    readonly groups?: readonly ConditionBuilderGroup[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderValidationIssue {
    readonly conditionId: string;
    readonly code: ConditionBuilderValidationIssueCode;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderValue {
    readonly combinator: ConditionBuilderCombinator;
    readonly conditions: readonly ConditionBuilderCondition[];
    readonly groups?: readonly ConditionBuilderGroup[];
  }`

- **`components-data-context-meter-context-meter-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`.
  `ContextMeterSegment {
    label: string;
    value: number;
    tone?: ContextMeterTone;
    color?: string;
    disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`.
  `LyraContextMeterSegmentActivateDetail {
    readonly index: number;
    readonly label: string;
    readonly value: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`.
  `LyraContextMeterThreshold {
    readonly at: number;
    readonly variant: ContextMeterTone;
  }`

- **`components-data-data-grid-data-grid-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellAddress {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellChange<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly columnKey: string;
    readonly row: Row;
    readonly previousValue: unknown;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellContextMenuDetail<Row = Record<string, unknown>> extends DataGridCellDetail<Row> {
    readonly originalEvent: MouseEvent | KeyboardEvent;
    // Inherited from DataGridCellDetail<Row>.
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly column: DataGridColumn<Row>;
    readonly value: unknown;
    readonly row: Row;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellDetail<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly column: DataGridColumn<Row>;
    readonly value: unknown;
    readonly row: Row;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditDetail<Row = Record<string, unknown>> {
    readonly source: DataGridEditSource;
    readonly changes: readonly DataGridCommittedCellChange<Row>[];
    readonly data: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditInvalidDetail {
    readonly source: DataGridEditSource;
    readonly rejected: readonly DataGridRejectedCellValue[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditRequestDetail<Row = Record<string, unknown>> {
    readonly source: DataGridEditSource;
    readonly changes: readonly DataGridCellChange<Row>[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellRange {
    readonly anchor: DataGridCellAddress;
    readonly focus: DataGridCellAddress;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumn<Row = Record<string, unknown>> {
    readonly id?: string;
    readonly field?: string;
    readonly label?: string;
    readonly align?: 'left' | 'center' | 'right' | 'start' | 'end';
    readonly cellAlign?: (row: Row) => DataGridColumn<Row>['align'];
    readonly width?: number;
    readonly minWidth?: number;
    readonly maxWidth?: number;
    readonly flex?: number;
    readonly formatter?: (value: unknown, row: Row) => string | TemplateResult | Node | unknown;
    readonly cellTitle?: (row: Row) => string | undefined;
    readonly value?: (row: Row) => unknown;
    readonly sortable?: boolean;
    readonly sortFn?: DataGridSortAlgorithm;
    readonly comparator?: (left: unknown, right: unknown, leftRow: Row, rightRow: Row) => number;
    readonly sortDescFirst?: boolean;
    readonly sortUndefined?: 'first' | 'last' | 1 | -1;
    readonly searchable?: boolean;
    readonly filterable?: boolean;
    readonly filterType?: DataGridFilterType;
    readonly filterFn?: (value: unknown, filter: unknown, row: Row) => boolean;
    readonly hidden?: boolean;
    readonly hideable?: boolean;
    readonly resizable?: boolean;
    readonly movable?: boolean;
    readonly pinnable?: boolean;
    readonly pinned?: DataGridPinSide;
    readonly footer?: string | ((rows: readonly Row[]) => unknown);
    readonly aggregation?: DataGridAggregation<Row>;
    readonly aggregatedFormatter?: (value: unknown, rows: readonly Row[]) => string | TemplateResult | Node | unknown;
    readonly editable?: boolean | ((row: Row) => boolean) | undefined;
    readonly editor?: DataGridEditorType | undefined;
    readonly editorOptions?: readonly DataGridEditorOption[] | undefined;
    readonly parseValue?: ((text: string, row: Row) => unknown) | undefined;
    readonly valueSetter?: ((row: Row, value: unknown) => Row) | undefined;
    readonly validate?: ((value: unknown, row: Row) => boolean | string | null | undefined) | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnMoveDetail {
    readonly columnOrder: readonly string[];
    readonly columnId: string;
    readonly finished: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnPinDetail {
    readonly columnId: string;
    readonly side: DataGridPinSide;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnResizeDetail {
    readonly columnId: string;
    readonly columnKey: string;
    readonly width: number;
    readonly finished: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnState {
    readonly order?: readonly string[];
    readonly widths?: Readonly<Record<string, number>>;
    readonly visibility?: Readonly<Record<string, boolean>>;
    readonly pinning?: Readonly<Record<string, DataGridPinSide>>;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnVisibilityDetail {
    readonly columnId: string;
    readonly visible: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCommittedCellChange<Row = Record<string, unknown>> extends DataGridCellChange<Row> {
    readonly nextRow: Row;
    // Inherited from DataGridCellChange<Row>.
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly columnKey: string;
    readonly row: Row;
    readonly previousValue: unknown;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCopyOptions {
    readonly columnIds?: readonly string[];
    readonly includeHeaders?: boolean;
    readonly format?: 'tsv' | 'csv';
    readonly escapeFormulas?: boolean;
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCsvOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly includeHeaders?: boolean;
    readonly columnIds?: readonly string[];
    readonly escapeFormulas?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridDataErrorDetail {
    readonly error: unknown;
    readonly request: DataGridRequest;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridEditorOption {
    readonly value: string | number | boolean | null;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridExportOptions extends DataGridCsvOptions {
    readonly fileName?: string;
    // Inherited from DataGridCsvOptions.
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly includeHeaders?: boolean;
    readonly columnIds?: readonly string[];
    readonly escapeFormulas?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridFacets {
    readonly uniqueValues: ReadonlyMap<unknown, number>;
    readonly minMax?: readonly [number, number];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridFilter {
    readonly id: string;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridGroupDetail<Row = Record<string, unknown>> {
    readonly key: string;
    readonly columnId: string;
    readonly value: unknown;
    readonly rows: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridPageDetail {
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRejectedCellValue {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly value: unknown;
    readonly message: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRequest {
    readonly sort: DataGridSortingState;
    readonly filters: readonly DataGridFilter[];
    readonly query: string;
    readonly search: string;
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
    readonly signal: AbortSignal | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridResponse<Row = Record<string, unknown>> {
    readonly rows: readonly Row[];
    readonly total: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRowDetail<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly key: DataGridKey;
    readonly row: Row;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridScrollOptions {
    readonly align?: 'start' | 'center' | 'end';
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridSelectionDetail<Row = Record<string, unknown>> {
    readonly selectedRowKeys: readonly DataGridKey[];
    readonly selectedKeys: readonly DataGridKey[];
    readonly selectedRows: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridSort {
    readonly id: string;
    readonly desc: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridStateFilter {
    readonly id: string;
    readonly value: DataGridJsonValue;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridState extends DataGridColumnState {
    readonly formatVersion?: number;
    readonly sort?: DataGridSortingState;
    readonly filters?: readonly DataGridStateFilter[];
    readonly query?: string;
    readonly search?: string;
    readonly selectedRowKeys?: readonly DataGridKey[];
    readonly expandedRowKeys?: readonly DataGridKey[];
    readonly selectedKeys?: readonly DataGridKey[];
    readonly expandedKeys?: readonly DataGridKey[];
    readonly page?: number;
    readonly pageSize?: number;
    // Inherited from DataGridColumnState.
    readonly order?: readonly string[];
    readonly widths?: Readonly<Record<string, number>>;
    readonly visibility?: Readonly<Record<string, boolean>>;
    readonly pinning?: Readonly<Record<string, DataGridPinSide>>;
  }`

- **`components-data-document-library-document-library-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibraryFilterChangeDetail {
    readonly query: string;
    readonly searchTerm: string;
    readonly tags: readonly string[];
    readonly matchCount: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibraryOpenDetail {
    readonly documentId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySelectionChangeDetail {
    readonly selectedRowKeys?: readonly string[];
    readonly documentIds: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySortCommitDetail {
    readonly phase: 'commit';
    readonly sortKey: LibraryDocumentSortKey;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySortRequestDetail {
    readonly phase: 'request';
    readonly sortKey: LibraryDocumentSortKey;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `LibraryDocument extends DocumentRef {
    tags?: readonly string[];
    owner?: string;
    updatedAt?: Date | string;
    freshness?: LibraryDocumentFreshness;
    // Inherited from DocumentRef.
    id: string;
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`

- **`components-data-env-list-env-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/env-list/env-list.class.js`.
  `EnvEntry {
    readonly name: string;
    readonly value: string;
    readonly secret?: boolean;
  }`

- **`components-data-file-tree-file-tree-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/file-tree/file-tree.class.js`.
  `FileTreeNode {
    readonly path: string;
    readonly name?: string;
    readonly kind?: 'file' | 'directory';
    readonly mimeType?: string;
    readonly gitStatus?: GitStatus;
    readonly additions?: number;
    readonly deletions?: number;
    readonly children?: readonly FileTreeNode[];
    readonly hasChildren?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/file-tree/file-tree.class.js`.
  `type FileTreeSource = LyraHierarchySource<FileTreeNode, LyraHierarchyQuery>`

- **`components-data-flow-canvas-flow-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowEdge {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly sourceHandle?: string;
    readonly targetHandle?: string;
    readonly label?: string;
    readonly tone?: LyraVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowHandle {
    readonly id: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowLayoutChangeDetail {
    readonly positions: Readonly<Record<string, Readonly<{
      x: number;
      y: number;
    }>>>;
    readonly truncated: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowListEntry {
    readonly node: FlowNode;
    readonly startsLayer: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowNode {
    readonly id: string;
    readonly type?: string;
    readonly position?: Readonly<{
      x: number;
      y: number;
    }>;
    readonly data?: Readonly<Record<string, unknown>>;
    readonly accessibleLabel?: string;
    readonly inputs?: readonly FlowHandle[];
    readonly outputs?: readonly FlowHandle[];
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowRunDecoration {
    readonly status: LyraToolStatus;
    readonly progress?: number;
    readonly durationMs?: number;
    readonly detail?: string;
    readonly statusVariant?: string;
    readonly statusLabel?: string;
  }`
  `statusVariant` is an optional host-defined key refining `status` (lowercase, 1-64 characters of
  `a-z`, `0-9` and `-`, starting with a letter; an invalid key is dropped) painted from
  `--lr-flow-status-<variant>-color` with the `status` color as fallback; `statusLabel` is a
  caller-supplied localized name replacing the built-in status name (whitespace-only text is
  dropped).
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureEdgeSnapshot {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly status?: LyraToolStatus;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureNodeSnapshot {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly status?: LyraToolStatus;
    readonly statusVariant?: string;
  }`
  `statusVariant` mirrors the node decoration's host-defined variant, when it has one.
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureSnapshot {
    readonly source?: Readonly<{
      coverage: 'complete' | 'neighborhood' | 'aggregate';
      total: LyraGraphSourceSummary;
      worldBounds: LyraSourceBounds;
      overview: LyraGraphOverview | null;
    }>;
    readonly nodes: readonly FlowStructureNodeSnapshot[];
    readonly edges: readonly FlowStructureEdgeSnapshot[];
    readonly viewport: FlowViewportSnapshot;
    readonly locked: boolean;
    readonly orientation: LyraOrientation;
    readonly layerGap: number;
    readonly nodeGap: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowViewportSnapshot {
    readonly x: number;
    readonly y: number;
    readonly zoom: number;
    readonly width: number;
    readonly height: number;
    readonly minZoom: number;
    readonly maxZoom: number;
  }`

- **`components-data-data-view-data-view-contracts`** — The previous and proposed selections carried by data view events.
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewChangeDetail {
    readonly view: LyraDataViewKind;
    readonly previousView: LyraDataViewKind;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewColumnChangeDetail {
    readonly column: string;
    readonly previousColumn: string;
  }`

- **`components-data-data-view-data-view-model-contracts`** — Column identity, display formatting and chart applicability.
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewColumn {
    readonly id: string;
    readonly label?: string | undefined;
    readonly type?: LyraDataViewColumnType | undefined;
    readonly additive?: boolean | undefined;
    readonly format?: ((value: unknown) => string) | undefined;
  }`

- **`components-data-funnel-funnel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/funnel/funnel.class.js`.
  `LyraFunnelStage {
    readonly label: string;
    readonly value: number;
    readonly color?: string;
  }`

- **`components-data-graph-query-builder-graph-query-builder-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryDeleteDetail {
    readonly queryId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuery {
    readonly startId: string;
    readonly endId: string;
    readonly relationshipTypes: readonly string[];
    readonly nodeTypes: readonly string[];
    readonly direction: GraphQueryDirection;
    readonly minHops: number;
    readonly maxHops: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryLoadDetail {
    readonly queryId: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryRunDetail {
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuerySaveDetail {
    readonly name: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuerySavedItem {
    readonly id: string;
    readonly name: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryTypeOption {
    readonly value: string;
    readonly label?: string;
  }`

- **`components-data-heatmap-calendar-grid-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `CalendarDay {
    date: string;
    value: number;
  }`

- **`components-data-heatmap-heatmap-scale-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `linearAlpha(value: number, lo: number, hi: number): number`
  Import: `@aceshooting/lyra-ui`.
  `sqrtStep(count: number, max: number, steps: number): number`

- **`components-data-heatmap-heatmap-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `CalendarCellPos {
    week: number;
    weekday: number;
    date: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapAnnotation {
    row?: number;
    col?: number;
    date?: string;
    label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapCalendarData {
    readonly kind: 'calendar';
    readonly days: readonly CalendarDay[];
    readonly firstDayOfWeek?: number;
    readonly columnX?: (index: number) => number;
    readonly rowY?: (weekday: number) => number;
    readonly weekdayLabelWidth?: number | 'auto';
    readonly weekdayLabelText?: (jsWeekday: number) => string | undefined;
    readonly monthLabelText?: (jsMonth: number, year: number) => string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapLegendStop {
    value: number;
    color?: string;
    label?: string;
    partOfRamp?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapMatrixData {
    readonly kind: 'matrix';
    readonly rowLabels: readonly string[];
    readonly colLabels: readonly string[];
    readonly values: readonly (readonly number[])[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapSelectedCell {
    row?: number;
    col?: number;
    date?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapSelectionChangeDetail {
    readonly selectedCells: readonly Readonly<HeatmapSelectedCell>[];
    readonly source: HeatmapSelectionSource;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `hexToRgb(hex: string): [number, number, number, number] | null`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `MatrixCellPos {
    row: number;
    col: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `normalizeBucketCount(bucketCount: number): number`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `resolveRgb(color: string, fallbackHex: string, ownerDocument?: Document): [number, number, number, number]`

- **`components-data-pagination-pagination-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pagination/pagination.class.js`.
  `LyraPaginationChangeDetail {
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
  }`

- **`components-data-pivot-table-pivot-table-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotConfigDetail {
    readonly rows: readonly string[];
    readonly columns: readonly string[];
    readonly measures: readonly LyraPivotMeasure[];
    readonly field: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotSortDetail {
    readonly sort: LyraPivotSort | null;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotToggleDetail {
    readonly key: string;
    readonly path: readonly unknown[];
    readonly expanded: boolean;
  }`

- **`components-data-pivot-table-pivot-table-model-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotField<R = any> {
    readonly id: string;
    readonly label?: string;
    readonly type?: LyraPivotFieldType;
    readonly timeZone?: string;
    readonly accessor?: (record: R) => unknown;
    readonly format?: (value: unknown) => string;
    readonly order?: LyraPivotMemberOrder;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotMeasure {
    readonly id: string;
    readonly aggregation: LyraPivotAggregation;
    readonly field?: string;
    readonly label?: string;
    readonly format?: Intl.NumberFormatOptions;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotSort {
    readonly measure: string;
    readonly direction: LyraPivotSortDirection;
  }`

- **`components-data-sequence-strip-sequence-strip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `LyraSequenceStripActivateDetail {
    readonly index: number;
    readonly id: string;
    readonly item: SequenceStripItem;
  }`
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `SequenceStripCategory {
    readonly id: string;
    readonly color: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `SequenceStripItem {
    readonly id: string;
    readonly categoryId: string;
    readonly marker?: boolean;
    readonly label?: string;
    readonly disabled?: boolean;
  }`

- **`components-data-stat-stat-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/stat/stat.class.js`.
  `StatRow {
    readonly label: string;
    readonly value: string;
    readonly exactValue?: string;
  }`

- **`components-data-table-table-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableColumn<T> {
    key: string;
    label: string;
    ariaLabel?: string;
    headerCell?: (column: TableColumn<T>) => unknown;
    width?: string;
    minWidth?: string;
    maxWidth?: string;
    resizable?: boolean;
    sortable?: boolean;
    rowHeader?: boolean;
    wrap?: TableColumnWrap;
    truncate?: boolean;
    stackSpan?: 'full' | 'inline';
    stackLabel?: boolean;
    sortValue?: (row: T) => string | number | null | undefined;
    defaultSortDir?: TableSortDirection;
    align?: TableEdgeAlign;
    priority?: 'medium' | 'low';
    sticky?: TableEdgeAlign;
    footer?(rows: readonly T[]): unknown;
    cellStyle?(row: T): Record<string, string> | undefined;
    cellTitle?(row: T): string | undefined;
    cellPart?(row: T): string | undefined;
    href?(row: T): string | undefined;
    target?: string;
    rel?: string;
    heatValue?(row: T): number | null | undefined;
    barValue?(row: T): number | null | undefined;
    editTrigger?: TableColumnEditTrigger;
    editValue?: (row: T) => string | number;
    editLabel?: (row: T) => string;
    editType?: 'text' | 'number' | 'select';
    editMin?: number;
    editMax?: number;
    editStep?: number | 'any';
    editInvalid?: (row: T) => string | null | undefined;
    editOptions?: TableColumnEditOption[];
    reserveEditWidth?: boolean;
    cell: (row: T) => unknown; // optional with editTrigger: 'always'
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableColumnEditOption {
    value: string;
    label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableCellInputDetail<T = unknown> {
    readonly row: T;
    readonly columnKey: string;
    readonly rawValue: string;
    readonly value: string | number | null;
    readonly valid: boolean;
    readonly badInput: boolean;
    readonly rangeUnderflow: boolean;
    readonly rangeOverflow: boolean;
    readonly stepMismatch: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableMoreFocusContext<T = unknown, K extends string | number = string | number> {
    readonly addedRowKeys: readonly K[];
    readonly table: HTMLElement;
    readonly addedRows: readonly T[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableSortCommitDetail {
    readonly phase: 'commit';
    readonly sortKey: string;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableSortRequestDetail {
    readonly phase: 'request';
    readonly sortKey: string;
    readonly sortDir: TableSortDirection;
  }`

- **`components-data-tree-tree-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `LyraTreeNodeData {
    readonly id: string;
    readonly label: string;
    readonly selected?: boolean;
    readonly expanded?: boolean;
    readonly disabled?: boolean;
    readonly lazy?: boolean;
    readonly children?: readonly LyraTreeNodeData[];
    readonly badges?: readonly TreeBadge[];
    readonly icon?: unknown;
    readonly description?: string;
    readonly accessibleLabel?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `LyraTreePointerReorderDetail {
    readonly nodeId: string;
    readonly fromParentNodeId: string | null;
    readonly fromIndex: number;
    readonly toParentNodeId: string | null;
    readonly toIndex: number;
    readonly targetNodeId: string;
    readonly position: 'before' | 'after';
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `TreeBadge {
    readonly text: string;
    readonly tone?: LyraVariant;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `type TreeSource = LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>`

- **`components-data-word-cloud-word-cloud-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js`.
  `WordCloudWord {
    readonly text: string;
    readonly weight: number;
    readonly color?: string;
    readonly group?: string;
  }`

- **`components-data-word-cloud-word-cloud-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js`.
  `WordCloudLegendItem {
    readonly label: string;
    readonly color: string;
  }`

`lr-data-grid` publishes each server-data request through both `request` and `lr-request`.
Both events carry equivalent frozen `DataGridRequest` details with the same abort signal identity.
Listen to either name to handle each request once.
