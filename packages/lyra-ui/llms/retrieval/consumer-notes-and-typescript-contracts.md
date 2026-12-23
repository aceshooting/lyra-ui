## Consumer integration notes

- **Explorer legend:** observe `lr-hidden-types-change` on
  `lr-knowledge-graph-explorer` for an accepted visibility change. A visibility proposal can be
  vetoed through `lr-visibility-change-request` on the nested legend or on a separately owned legend.
- **Projected records:** `lr-memory-panel` and `lr-claim-evidence` capture usable display/action
  fields when their collections are assigned. Unsafe or malformed branches are omitted while valid
  siblings remain; selected/action event details retain the original record where that identity is
  part of the public contract. Reassign a new collection to update the rendered projection.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-retrieval-chunk-inspector-chunk-inspector-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/chunk-inspector/chunk-inspector.class.js`.
  `LyraChunk {
    id: string;
    text: string;
    score: number;
    sourceId: string;
    title?: string;
    page?: string | number;
    anchor?: LyraChunkAnchor;
  }`

- **`components-retrieval-citation-badge-citation-badge-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/citation-badge/citation-badge.class.js`.
  `CitationActivateDetail {
    sourceId: string;
    index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/citation-badge/citation-badge.class.js`.
  `CitationOpenDetail {
    sourceId: string;
    index: number;
    href?: string;
  }`

- **`components-retrieval-community-card-community-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/community-card/community-card.class.js`.
  `LyraCommunity {
    id: string;
    label: string;
    summary?: string;
    memberCount?: number;
  }`

- **`components-retrieval-embedding-explorer-embedding-explorer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/embedding-explorer/embedding-explorer.class.js`.
  `EmbeddingPoint {
    id: string;
    x: number;
    y: number;
    z?: number;
    label?: string;
    sourceId?: string;
    cluster?: string | number;
  }`

- **`components-retrieval-entity-card-entity-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/entity-card/entity-card.class.js`.
  `LyraEntity {
    id: string;
    label: string;
    type?: string;
    description?: string;
    properties?: Readonly<Record<string, string | number>>;
    degree?: number;
    communityId?: string;
  }`

- **`components-retrieval-entity-dossier-entity-dossier-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/entity-dossier/entity-dossier.class.js`.
  `LyraEntityDossierConfidence {
    readonly label: string;
    readonly value: string;
    readonly unit?: string;
    readonly variant?: LyraVariant;
    readonly exactValue?: string;
    readonly caption?: string;
    readonly rows?: readonly StatRow[];
  }`

- **`components-retrieval-graph-legend-graph-legend-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph-legend/graph-legend.class.js`.
  `LyraGraphLegendVisibilityDetail {
    hiddenTypes: string[];
  }`

- **`components-retrieval-graph-graph-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3DragBehavior<ElementType extends Element, Datum> {
    on(type: 'start' | 'drag' | 'end', listener: (event: {
      active: number;
      x: number;
      y: number;
      sourceEvent?: unknown;
      subject?: Datum;
      container?: ElementType;
    }) => void): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceCenter {
    initialize?(nodes: D3SimulationNodeDatum[]): void;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceCollide<Node extends D3SimulationNodeDatum> {
    radius(value: number | ((node: Node) => number)): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceLink<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>> {
    distance(value: number | ((link: Link) => number)): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceManyBody<Node extends D3SimulationNodeDatum> {
    strength(value: number | ((node: Node) => number)): this;
    theta?(value: number): this;
    distanceMax?(value: number): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Modules {
    forceSimulation<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>>(nodes: Node[]): D3Simulation<Node, Link>;
    forceLink<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>>(links: Link[]): D3ForceLink<Node, Link>;
    forceManyBody<Node extends D3SimulationNodeDatum>(): D3ForceManyBody<Node>;
    forceCenter(x?: number, y?: number): D3ForceCenter;
    forceCollide<Node extends D3SimulationNodeDatum>(): D3ForceCollide<Node>;
    drag<ElementType extends Element, Datum>(): D3DragBehavior<ElementType, Datum>;
    zoom<ElementType extends Element, Datum>(): D3ZoomBehavior<ElementType, Datum>;
    zoomIdentity: D3ZoomTransform;
    zoomTransform(node: Element): D3ZoomTransform;
    select<ElementType extends Element, Datum>(node: ElementType): D3Selection<ElementType, Datum>;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Selection<ElementType extends Element, Datum> {
    call(behavior: unknown): this;
    on?(type: string, listener: null): this;
    node?(): ElementType | null;
    datum?(): Datum;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Simulation<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>> {
    force(name: string, force: D3ForceLink<Node, Link> | D3ForceManyBody<Node> | D3ForceCollide<Node> | D3ForceCenter): this;
    on(type: 'tick', listener: (() => void) | null): this;
    alphaTarget(value: number): this;
    alphaDecay?(value: number): this;
    velocityDecay?(value: number): this;
    restart(): this;
    stop(): this;
    alpha(): number;
    alpha(value: number): this;
    alphaMin(): number;
    tick(iterations?: number): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3SimulationLinkDatum<Node extends D3SimulationNodeDatum> {
    source: Node | string | number;
    target: Node | string | number;
    index?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3SimulationNodeDatum {
    index?: number;
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    fx?: number | null;
    fy?: number | null;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ZoomBehavior<ElementType extends Element, Datum> {
    scaleExtent(extent: [number, number]): this;
    filter?(predicate: (event: { readonly type: string; readonly button?: number; readonly ctrlKey?: boolean }) => boolean): this;
    on(type: 'start' | 'end', listener: () => void): this;
    on(type: 'zoom', listener: (event: {
      transform: D3ZoomTransform;
    }) => void): this;
    transform(selection: D3Selection<ElementType, Datum>, transform: D3ZoomTransform): void;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ZoomTransform {
    readonly k: number;
    readonly x: number;
    readonly y: number;
    translate(x: number, y: number): D3ZoomTransform;
    scale(k: number): D3ZoomTransform;
    toString(): string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `loadD3(): Promise<D3Modules | null>`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `loadD3Modules(importForce?: () => Promise<unknown>, importDrag?: () => Promise<unknown>, importZoom?: () => Promise<unknown>, importSelection?: () => Promise<unknown>): Promise<D3Modules | null>`

- **`components-retrieval-graph-graph-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-graph.js`.
  `LyraGraphNodeRenderContext {
    readonly id: string;
    readonly index: number;
    readonly node?: Readonly<LyraGraphNode>;
  }`
  `LyraGraphNodeMesh {
    readonly positions: Float32Array;
    readonly normals: Float32Array;
    readonly color?: readonly [number, number, number, number];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }`
  World coordinates in graph units; supplied through `LyraGraphNode.position` for the 3D view.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: LyraGraphPosition;
  }`
  Orbit angles use radians; `distance` and `target` use graph units. Camera property assignments
  are silent; `lr-camera-change` carries a copied immutable camera after camera actions.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphCommunity {
    readonly id: string;
    readonly label?: string;
    readonly memberIds: readonly string[];
    readonly color?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphEdge {
    readonly id?: string;
    readonly source: string;
    readonly target: string;
    readonly width?: number;
    readonly curvature?: number;
    readonly label?: string;
    readonly accessibleLabel?: string;
    readonly description?: string;
    readonly directed?: boolean;
    readonly color?: string;
    readonly dash?: readonly number[];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphNode {
    readonly id: string;
    readonly x?: number;
    readonly y?: number;
    readonly position?: LyraGraphPosition;
    readonly label?: string;
    readonly accessibleLabel?: string;
    readonly description?: string;
    readonly radius?: number;
    readonly color?: string;
    readonly type?: string;
    readonly expandable?: boolean;
    readonly communityId?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraScoreThresholds {
    readonly high: number;
    readonly medium: number;
  }`

- **`components-retrieval-ingestion-queue-ingestion-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionCancelEventDetail extends CancelEventDetail {
    itemId: string;
    // Inherited from CancelEventDetail.
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueItem {
    id: string;
    document: DocumentRef;
    stage: IngestionStage;
    progress?: number;
    chunkCount?: number;
    embeddedChunkCount?: number;
    attempts?: number;
    error?: string;
    customStage?: IngestionQueueStagePresentation;
    actions?: readonly IngestionQueueAction[];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueStagePresentation {
    readonly id: string;
    readonly label: string;
    readonly variant?: LyraVariant;
    readonly showProgress?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueAction =
    | { readonly type: 'retry' | 'cancel'; readonly disabled?: boolean }
    | { readonly type: 'custom'; readonly id: string; readonly label: string; readonly disabled?: boolean }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionItemActionEventDetail {
    readonly itemId: string;
    readonly actionId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueSourceQuery {
    readonly [key: string]: never;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionRetryEventDetail extends RetryEventDetail {
    itemId: string;
    // Inherited from RetryEventDetail.
    attempt: number;
    messageId?: string;
  }`

- **`components-retrieval-knowledge-base-knowledge-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js`.
  `KnowledgeSource {
    id: string;
    name: string;
    type?: string;
    syncStatus: KnowledgeSourceSyncStatus;
    indexingHealth?: KnowledgeSourceIndexingHealth;
    permission?: KnowledgeSourcePermission;
    documentCount?: number;
    lastSyncedAt?: Date | string;
    errorMessage?: string;
  }`

- **`components-retrieval-memory-panel-memory-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryAddDetail {
    memory: LyraMemoryItem;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryExpandDetail {
    memoryId: string;
    scope: MemoryScope;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryItem {
    id: string;
    text: string;
    confidence?: number;
    provenance?: LyraProvenance;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryRemoveDetail {
    memoryId: string;
    scope: MemoryScope;
  }`

- **`components-retrieval-mind-map-mind-map-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/mind-map/mind-map.class.js`.
  `LyraTopic {
    id: string;
    label: string;
    children?: readonly LyraTopic[];
  }`

- **`components-retrieval-neighbor-list-neighbor-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/neighbor-list/neighbor-list.class.js`.
  `LyraNeighborRow {
    relation: string;
    direction: 'in' | 'out' | 'both';
    node: LyraEntity;
  }`

- **`components-retrieval-node-palette-node-palette-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/node-palette/node-palette.class.js`.
  `LyraPaletteItem {
    type: string;
    label: string;
    description?: string | undefined;
    category?: string | undefined;
    keywords?: string[] | undefined;
    icon?: unknown;
    disabled?: boolean | undefined;
  }`

- **`components-retrieval-provenance-panel-provenance-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/provenance-panel/provenance-panel.class.js`.
  `LyraProvenance {
    readonly entities?: readonly LyraEntity[];
    readonly relationships?: readonly Readonly<{
      path: readonly LyraPathElement[];
    }>[];
    readonly communities?: readonly LyraCommunity[];
    readonly chunks?: readonly LyraChunk[];
  }`

- **`components-retrieval-rag-answer-rag-answer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-answer/rag-answer.class.js`.
  `LyraRagCitationSelectDetail extends CitationSelectEventDetail {
    section: 'answer' | 'grounding';
    action: 'activate' | 'open';
    // Inherited from CitationSelectEventDetail.
    citation: Citation;
  }`

- **`components-retrieval-rag-eval-dashboard-rag-eval-dashboard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js`.
  `LyraRagEvaluationMetric {
    id: string;
    label: string;
    category: LyraRagEvaluationMetricCategory;
    format?: LyraRagEvaluationMetricFormat;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js`.
  `LyraRagEvaluationRun {
    id: string;
    label: string;
    metrics: Record<string, number>;
    slice?: string;
    timestamp?: string;
    metadata?: Record<string, unknown>;
  }`

- **`components-retrieval-retrieval-compare-retrieval-compare-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-compare/retrieval-compare.class.js`.
  `RetrievalComparisonSet {
    id: string;
    label: string;
    chunks: RetrievalChunk[];
  }`

- **`components-retrieval-retrieval-results-retrieval-results-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js`.
  `RetrievalResultsSelectDetail {
    chunkIds: string[];
    chunks: RetrievalChunk[];
  }`

- **`components-retrieval-retrieval-search-retrieval-search-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-search/retrieval-search.class.js`.
  `RetrievalFiltersChangeDetail {
    filters: Record<string, unknown>;
    scope: string[];
  }`

- **`components-retrieval-retrieval-trace-retrieval-trace-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js`.
  `RetrievalStageEvidence {
    text?: string;
    chunks?: RetrievalChunk[];
    metadata?: Record<string, unknown>;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js`.
  `RetrievalStage {
    id: string;
    kind: RetrievalStageKind;
    label?: string;
    startMs: number;
    endMs?: number;
    status: 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete' | 'unknown';
    detail?: string;
    evidence?: RetrievalStageEvidence;
  }`

- **`components-retrieval-source-card-source-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-card/source-card.class.js`.
  `SourceCardExpandDetail {
    sourceId: string;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/source-card/source-card.class.js`.
  `SourceCardOpenDetail {
    sourceId: string;
    href?: string;
  }`

- **`components-retrieval-source-list-source-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-list/source-list.class.js`.
  `SourceListToggleDetail {
    expanded: boolean;
    itemId?: string;
  }`

- **`components-retrieval-source-picker-source-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-picker/source-picker.class.js`.
  `LyraSourceEntry {
    id: string;
    label: string;
    mimeType?: string;
    name?: string;
    children?: readonly LyraSourceEntry[];
  }`

- **`optional-renderer-column-contracts`** — Shared fallback event data and immutable typed-column inputs.
  Import these interfaces with `import type` from `@aceshooting/lyra-ui`; importing types does not
  load a renderer. `LyraPointColumns` is also exported by
  `@aceshooting/lyra-ui/components/lr-embedding-explorer.js`.
  `Engine3dFallbackDetail {
    readonly from: Engine3dRenderer;
    readonly to: Engine3dRenderer;
    readonly reason: Engine3dFallbackReason;
  }`
  `Engine3dRenderer` is `'webgl' | 'builtin' | 'list'`; `Engine3dFallbackReason` is
  `'unavailable' | 'unsupported' | 'context-lost' | 'error'`.
  `LyraGraphColumns {
    readonly ids: readonly string[];
    readonly x?: Float32Array;
    readonly y?: Float32Array;
    readonly z?: Float32Array;
    readonly size?: Float32Array;
    readonly category?: Uint16Array;
    readonly categories?: readonly string[];
    readonly labels?: readonly string[];
    readonly source: Uint32Array;
    readonly target: Uint32Array;
    readonly edgeCategory?: Uint16Array;
    readonly edgeCurvature?: Float32Array;
  }`
  `LyraPointColumns {
    readonly ids: readonly string[];
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly z?: Float32Array;
    readonly cluster?: Uint16Array;
    readonly clusters?: readonly string[];
    readonly labels?: readonly string[];
  }`
  Publish column changes by assigning a new immutable column object. Row-aligned columns share
  identities; graph source/target columns index node rows. SharedArrayBuffer-backed columns are
  unsupported by the optional WebGL engines. Input admission limits do not promise rendering throughput.
