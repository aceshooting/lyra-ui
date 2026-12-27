# Data, preparation and AI contracts

- **`data-sources-contracts`** — Public collection contracts from `data-sources.js`. These are type-only protocols; each component documents which source inputs it accepts. Inherited fields are repeated to show the complete effective request/row shape.

  `LyraSourceRevision = string | number`
  `LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
}`
  `LyraSourceRecord<T> {
  readonly key: string;
  readonly value: T;
  readonly order: number;
}`
  `LyraSourceSearchRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly query: string;
  readonly limit: number;
}`
  `LyraSourceSearchResult<Hit> {
  readonly hits: readonly Hit[];
  readonly total: number | null;
  readonly exhaustive: boolean;
}`
  `LyraSourceRangeRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly offset: number;
  readonly limit: number;
}`
  `LyraRangeSource<T> {
  readonly count: number;
  read(request: LyraSourceRangeRequest): Promise<readonly T[]>;
  indexOfKey?(key: string, context: LyraSourceContext): Promise<number | null>;
}`
  `LyraIndexedView<T> = LyraVirtualListIndexedSource<T> | LyraRangeSource<T>`
  `LyraHierarchyView<T> =
  | (LyraVirtualListIndexedSource<T> & {
      keyAt(index: number): string;
      indexOfKey(key: string | number): number;
    })
  | (LyraRangeSource<T> & {
      indexOfKey(key: string, context: LyraSourceContext): Promise<number | null>;
    })`
  `LyraSourceSummary<S> = [S] extends [undefined]
  ? { readonly summary?: undefined }
  : { readonly summary: S }`
  `LyraSourceCell = string | number | boolean | null | undefined`
  `LyraTabularColumn { readonly key: string; readonly label: string; }`
  `LyraTabularHit {
  readonly row: number;
  readonly column: number;
}`
  `LyraTabularReadRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly row: number;
  readonly rowCount: number;
  readonly column: number;
  readonly columnCount: number;
}`
  `LyraTabularSourceBase {
  readonly revision: LyraSourceRevision;
  readonly rowCount: number;
  readonly columnCount: number;
  columnAt(index: number): LyraTabularColumn;
  rowKeyAt?(index: number): string;
  indexOfRowKey?(key: string): number;
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<LyraTabularHit>>;
}`
  `LyraTabularSource = LyraTabularSourceBase & (
  | { cellAt(row: number, column: number): LyraSourceCell; readCells?: never }
  | { cellAt?: never; readCells(request: LyraTabularReadRequest): Promise<readonly (readonly LyraSourceCell[])[]> }
)`
  `LyraWorkbookHit extends LyraTabularHit {
  readonly row: number;
  readonly column: number;
  readonly sheetKey: string;
}`
  `LyraWorkbookSource {
  readonly revision: LyraSourceRevision;
  readonly sheets: readonly {
    readonly key: string;
    readonly name: string;
    readonly data: LyraTabularSource;
  }[];
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<LyraWorkbookHit>>;
}`
  `LyraSourceFacet {
  readonly values: readonly { readonly key: string; readonly label: string; readonly count?: number }[];
  readonly total: number;
  readonly unavailableSelected: readonly string[];
}`
  `LyraSourceGroup {
  readonly key: string;
  readonly label: string;
  readonly startIndex: number;
  readonly itemCount: number;
}`
  `LyraPageRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly pageNumber: number;
  readonly pageSize: number;
  readonly query: Q;
}`
  `LyraPageResult<T, Summary = undefined> = {
  readonly rows: readonly LyraSourceRecord<T>[];
  readonly total: number;
  readonly groups?: readonly LyraSourceGroup[];
  readonly tags?: LyraSourceFacet;
} & LyraSourceSummary<Summary>`
  `LyraPageSource<T, Q, Summary = undefined> {
  readonly revision: LyraSourceRevision;
  query(request: LyraPageRequest<Q>): Promise<LyraPageResult<T, Summary>>;
  lookup(keys: readonly string[], context: LyraSourceContext): Promise<readonly LyraSourceRecord<T>[]>;
  locate(key: string, query: Q, context: LyraSourceContext): Promise<number | null>;
}`
  `LyraHierarchyRow<T> {
  readonly key: string;
  readonly value: T;
  readonly parentKey: string | null;
  readonly level: number;
  readonly position: number;
  readonly setSize: number;
  readonly childCount: number;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly disabled?: boolean;
  readonly selectionState?: 'none' | 'partial' | 'all';
}`
  `LyraHierarchyAction =
  | { readonly type: 'reset' }
  | { readonly type: 'toggle'; readonly key: string; readonly expanded: boolean }
  | { readonly type: 'reveal'; readonly key: string }
  | { readonly type: 'select'; readonly key: string; readonly selected: boolean; readonly scope: 'item' | 'subtree' }`
  `LyraHierarchyRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly query: Q;
  readonly state: string | null;
  readonly action: LyraHierarchyAction;
}`
  `LyraHierarchyProjection<T, Summary = undefined> = {
  readonly state: string;
  readonly total: number;
  readonly rows: LyraHierarchyView<LyraHierarchyRow<T>>;
  readonly focusIndex?: number;
} & LyraSourceSummary<Summary>`
  `LyraHierarchySource<T, Q, Summary = undefined> {
  readonly revision: LyraSourceRevision;
  project(request: LyraHierarchyRequest<Q>): Promise<LyraHierarchyProjection<T, Summary>>;
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<{ readonly key: string }>>;
  copy?(request: LyraSourceContext & {
    readonly key: string | null;
    readonly scope: 'node' | 'subtree' | 'document';
    readonly maxBytes: number;
  }): Promise<string>;
}`
  `LyraInspectionNode {
  readonly name: string;
  readonly kind: 'object' | 'array' | 'scalar' | 'element' | 'attribute' | 'text' | 'comment' | 'processing-instruction';
  readonly value?: string;
  readonly path: string;
}`
  `LyraHierarchyQuery {
  readonly search: string;
  readonly hiddenKinds: readonly string[];
}`
  `LyraTraceSourceSummary { readonly startMs: number; readonly endMs: number; }`
  `LyraTaskSourceSummary { readonly total: number; readonly completed: number; }`
  `LyraSourceBounds { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }`
  `LyraGraphSourceQuery {
  readonly kind: 'nodes' | 'edges';
  readonly search: string;
  readonly centerKey: string | null;
  readonly direction: 'in' | 'out' | 'both';
  readonly nodeTypes: readonly string[];
}`
  `LyraGraphRecord<N, E> =
  | { readonly kind: 'node'; readonly value: N }
  | { readonly kind: 'edge'; readonly value: E }`
  `LyraGraphSourceSummary { readonly nodes: number; readonly edges: number; }`
  `LyraGraphSceneRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly mode: 'neighborhood' | 'viewport';
  readonly centerKey: string | null;
  readonly bounds: LyraSourceBounds | null;
  readonly nodeLimit: number;
  readonly edgeLimit: number;
  readonly includeKeys: readonly string[];
}`
  `LyraGraphScene<N, E> {
  readonly nodes: readonly { readonly key: string; readonly value: N; readonly position?: { readonly x: number; readonly y: number; readonly z?: number } }[];
  readonly edges: readonly { readonly key: string; readonly value: E; readonly source: string; readonly target: string }[];
  readonly total: LyraGraphSourceSummary;
  readonly coverage: 'complete' | 'neighborhood' | 'aggregate';
  readonly worldBounds: LyraSourceBounds | null;
}`
  `LyraGraphOverview {
  readonly bounds: LyraSourceBounds;
  readonly bins: readonly { readonly bounds: LyraSourceBounds; readonly count: number }[];
}`
  `LyraGraphSource<N, E> {
  readonly revision: LyraSourceRevision;
  readonly records: LyraPageSource<LyraGraphRecord<N, E>, LyraGraphSourceQuery, LyraGraphSourceSummary>;
  scene(request: LyraGraphSceneRequest): Promise<LyraGraphScene<N, E>>;
  overview?(request: LyraSourceContext & { readonly limit: number }): Promise<LyraGraphOverview>;
}`
  `LyraCursorRecord<T> {
  readonly key: string;
  readonly value: T;
}`
  `LyraCursorRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly scope: string;
  readonly query: Q;
  readonly cursor: string | null;
  readonly limit: number;
}`
  `LyraCursorResult<T> {
  readonly rows: readonly LyraCursorRecord<T>[];
  readonly nextCursor: string | null;
}`
  `LyraCursorSource<T, Q> {
  readonly revision: LyraSourceRevision;
  readonly scope: string;
  query(request: LyraCursorRequest<Q>): Promise<LyraCursorResult<T>>;
}`
  `LyraCursorSourceStatus = 'idle' | 'loading' | 'ready' | 'error'`
  `LyraCursorNavigationState {
  readonly status: LyraCursorSourceStatus;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly atEnd: boolean;
  readonly historyTruncated: boolean;
}`

- **`utilities-data-preparation-contracts`** — Public staged numeric helpers and result contracts from `utilities/data-preparation.js`. Preparation reads the full immutable source in bounded chunks; retained summaries are distinct from source counts. Inherited fields are repeated for reference. Defaulted options may be omitted.

  `LyraSourceValue<T> = T | PromiseLike<T>`
  `LyraSourceRequest { readonly signal: AbortSignal; }`
  `LyraIndexedInput<T> {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  read(start: number, count: number, request: LyraSourceRequest): LyraSourceValue<readonly T[]>;
}`
  `LyraPreparationOptions {
  readonly signal?: AbortSignal;
  readonly batchSize?: number;
}`
  `LyraObservationCounts {
  readonly sourceCount: number;
  readonly validCount: number;
  readonly invalidCount: number;
}`
  `LyraNumericDomain { readonly min: number; readonly max: number; }`
  `LyraSeriesObservation { readonly x: number; readonly y: number | null; }`
  `LyraSeriesSample extends LyraSeriesObservation {
  readonly x: number;
  readonly y: number | null;
  readonly sourceIndex: number;
  readonly breakBefore: boolean;
}`
  `LyraPreparedSeries {
  readonly id: string;
  readonly label: string;
  readonly counts: LyraObservationCounts;
  readonly xDomain: LyraNumericDomain | null;
  readonly yDomain: LyraNumericDomain | null;
  readonly samples: readonly LyraSeriesSample[];
}`
  `LyraSeriesRangeRequest extends LyraSourceRequest {
  readonly signal: AbortSignal;
  readonly seriesId: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly maxPoints: number;
}`
  `LyraSeriesPointRef { readonly seriesId: string; readonly sourceIndex: number; }`
  `LyraPreparedSeriesData {
  readonly kind: 'series';
  readonly revision: LyraSourceRevision;
  readonly series: readonly LyraPreparedSeries[];
  getPoint(ref: LyraSeriesPointRef, request: LyraSourceRequest): LyraSourceValue<LyraSeriesObservation | null>;
  queryRange?(request: LyraSeriesRangeRequest): LyraSourceValue<readonly LyraSeriesSample[]>;
}`
  `LyraPreparedCategoryData {
  readonly kind: 'categories';
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly categories: readonly { readonly id: string; readonly label: string }[];
  readonly categoryCounts: readonly number[];
  readonly series: readonly { readonly id: string; readonly label: string; readonly values: readonly number[] }[];
  readonly aggregation: 'count' | 'sum' | 'mean' | 'host-defined';
}`
  `LyraHistogramDistribution {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly domain: LyraNumericDomain | null;
  readonly edges: readonly number[];
  readonly binCounts: readonly number[];
  readonly belowCount: number;
  readonly aboveCount: number;
}`
  `LyraWeightedWord { readonly id: string; readonly text: string; readonly weight: number; }`
  `LyraPreparedWordCloud {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly totalWeight: number;
  readonly retainedWeight: number;
  readonly words: readonly LyraWeightedWord[];
}`
  `LyraPreparedWaveform {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly sampleCount: number;
  readonly duration: number;
  readonly buckets: readonly { readonly startIndex: number; readonly endIndex: number; readonly maxAmplitude: number }[];
  readonly firstAmplitude: number | null;
  readonly lastAmplitude: number | null;
}`
  `countPreparedSeriesEntries(data: Pick<LyraPreparedSeriesData, 'series'>): number`
  `prepareLyraSeriesData(
  series: readonly { readonly id: string; readonly label: string; readonly input: LyraIndexedInput<LyraSeriesObservation> }[],
  options: LyraPreparationOptions & { readonly maxPointsPerSeries?: number | undefined; readonly maxTotalEntries?: number | undefined } = {},
): Promise<LyraPreparedSeriesData>`
  `prepareLyraCategoryData<T>(
  input: LyraIndexedInput<T>,
  options: LyraPreparationOptions & {
    readonly categories: readonly { readonly id: string; readonly label: string }[];
    readonly seriesId: string;
    readonly seriesLabel: string;
    readonly categoryOf: (value: T, sourceIndex: number) => string | null;
    readonly otherCategoryId?: string;
  } & (
    | { readonly aggregation: 'count'; readonly valueOf?: (value: T, sourceIndex: number) => unknown }
    | { readonly aggregation: 'sum' | 'mean'; readonly valueOf: (value: T, sourceIndex: number) => number | null }
  ),
): Promise<LyraPreparedCategoryData>`
  `prepareLyraHistogram(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & ({ readonly edges: readonly number[] } | { readonly binCount: number }),
): Promise<LyraHistogramDistribution>`
  `prepareLyraWordCloud(
  input: LyraIndexedInput<LyraWeightedWord>,
  options: LyraPreparationOptions & { readonly maxWords?: number } = {},
): Promise<LyraPreparedWordCloud>`
  `prepareLyraWaveform(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & { readonly duration: number; readonly maxBuckets?: number },
): Promise<LyraPreparedWaveform>`

- **`ai-adapters-a2ui-contracts`**
  `A2UiAdapterLimits {
  maxComponents: number;
  maxDepth: number;
  maxOutputNodes: number;
  maxChildrenPerComponent: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `A2UiLikeAction {
  id: string;
  payload?: unknown;
}`
  `A2UiLikeComponent {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  text?: string;
  children?: string[];
  action?: A2UiLikeAction;
}`
  `A2UiLikeSurface {
  surfaceId?: string;
  rootId: string;
  components: A2UiLikeComponent[];
  data?: unknown;
}`
  `A2UiAdapterResult {
  readonly version: '2';
  readonly root: LyraWidgetNode;
  readonly bindingState?: unknown;
}`
  `adaptA2UiSurface(surface: unknown, typeMap: unknown, limits: LimitOverrides<A2UiAdapterLimits> = {}): A2UiAdapterResult | null`

- **`ai-adapters-ag-ui-contracts`**
  `AgUiAdapterLimits {
  maxBufferedTools: number;
  maxBufferedMessages: number;
  maxToolArgumentBytes: number;
  maxTextDeltaCharacters: number;
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `AgUiLikeEvent {
  type: string;
  eventId?: string;
  runId?: string;
  messageId?: string;
  role?: string;
  delta?: unknown;
  toolCallId?: string;
  toolCallName?: string;
  result?: unknown;
  message?: string;
  code?: string;
  snapshot?: unknown;
  messages?: unknown[];
  name?: string;
  value?: unknown;
  activityType?: string;
  content?: unknown;
  replace?: boolean;
  patch?: unknown[];
}`
  `AgUiCustomEvent {
  name: string;
  value: unknown;
}`
  `AgUiCustomEventTarget {
  messageId: string;
  partId: string;
}`
  `AgUiAdapterOptions {
  customEventTarget?: (event: AgUiCustomEvent) => AgUiCustomEventTarget | null;
}`

- **`ai-adapters-ai-sdk-contracts`**
  `adaptAiSdkMessage(message: unknown, limits?: LimitOverrides<AiSdkAdapterLimits>): ChatMessage | null`
  `AiSdkAdapterLimits {
  maxParts: number;
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `AiSdkLikeMessage {
  id: string;
  role: string;
  parts?: unknown[];
  metadata?: Record<string, unknown>;
}`

- **`ai-runtime-contracts`**
  `AgentStreamLimits {
  maxMessages: number;
  maxPartsPerMessage: number;
  maxTools: number;
  maxDeltaCharacters: number;
  maxTextCharactersPerPart: number;
  maxIdentifierCharacters: number;
  maxStatusMessageCharacters: number;
  maxPatchOperations: number;
  maxSnapshotDepth: number;
  maxSnapshotNodes: number;
  maxSnapshotBytes: number;
  maxRetainedBytes: number;
}`
  `AgentStreamState {
  generation: number;
  cursor: number;
  limits: Readonly<AgentStreamLimits>;
  runId?: string;
  interruption?: MessagePartInterruption;
  status: AgentStatus;
  messages: ChatMessage[];
  tools: ToolInvocation[];
  sharedState: unknown;
  error?: { message: string; code?: string };
}`
  `applySharedStatePatch(value: unknown, patch: readonly JsonPatchOperation[], limits: LimitOverrides<AgentStreamLimits> = {}): unknown`
  `createAgentStreamState(limits?: LimitOverrides<AgentStreamLimits>): AgentStreamState`
  `parseJsonPatch(value: unknown, limits: LimitOverrides<AgentStreamLimits> = {}): JsonPatchOperation[] | null`
  `reduceAgentStreamEvents(state: AgentStreamState, events: readonly AgentStreamEvent[]): AgentStreamState`
  `reduceAgentStream(state: AgentStreamState, event: AgentStreamEvent): AgentStreamState`

- **`ai-snapshot-contracts`**
  `LimitOverrides<Limits> = { [Key in keyof Limits]?: Limits[Key] | undefined }`. Omitted and
  undefined overrides use the default limit. Import from `@aceshooting/lyra-ui/ai`.
  `createProviderSnapshotBudget(limits: LimitOverrides<ProviderSnapshotLimits> = {}): ProviderSnapshotBudget`
  `ProviderSnapshotBudget {
  readonly limits: Readonly<ProviderSnapshotLimits>;
  bytes: number;
  nodes: number;
}`
  `ProviderSnapshotLimits {
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `resolveProviderSnapshotLimits(limits: LimitOverrides<ProviderSnapshotLimits> = {}): Readonly<ProviderSnapshotLimits>`
  `snapshotProviderValue<T = unknown>(value: unknown, budget: ProviderSnapshotBudget = createProviderSnapshotBudget()): ProviderSnapshotResult<T>`

- **`ai-types-contracts`**
  `AgentRun {
  id: string;
  status: AgentStatus;
  startedAt?: number;
  endedAt?: number;
  model?: string;
  costEstimate?: number;
  steps: readonly AgentStep[];
}`
  `AgentStatus {
  kind: AgentStatusKind;
  message?: string;
}`
  `AgentStep {
  id: string;
  kind: string;
  label: string;
  status: AgentStatus;
  startedAt?: number;
  endedAt?: number;
}`
  `AttachmentMessagePart {
  type: 'attachment';
  document: DocumentRef;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `AudioMessagePart {
  type: 'audio';
  src?: string;
  transcript?: string;
  mimeType?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `CancelEventDetail {
  reason?: string;
}`
  `ChatMessage {
  id: string;
  role: ChatMessageRole;
  status?: ChatMessageStatus;
  timestamp?: Date | string;
  text?: string;
  attachments?: readonly DocumentRef[];
  parts?: readonly MessagePart[];
  metadata?: Record<string, unknown>;
}`
  `Citation {
  id: string;
  chunkId?: string;
  sourceId?: string;
  span?: { start: number; end: number };
  label?: string;
  locator?: DocumentLocator;
  answerRange?: { start: number; end: number };
  quote?: string;
  metadata?: Record<string, unknown>;
}`
  `CitationMessagePart {
  type: 'citation';
  citation: Citation;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `CitationSelectEventDetail {
  citation: Citation;
}`
  `DataMessagePart {
  type: 'data';
  name?: string;
  data: unknown;
  widget?: never;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `DocumentRef {
  id: string;
  name: string;
  mimeType?: string;
  uri?: string;
  version?: string;
}`
  `ErrorMessagePart {
  type: 'error';
  message: string;
  code?: string;
  retryable?: boolean;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ExportEventDetail {
  format: string;
}`
  `GroundedClaim {
  id: string;
  text: string;
  status: GroundedClaimStatus;
  citationIds: readonly string[];
  answerRange?: { start: number; end: number };
  confidence?: number;
  explanation?: string;
}`
  `GroundingAssessment {
  supportedClaims: number;
  unsupportedClaims: number;
  coverage: number;
  confidence?: number;
  warnings?: readonly string[];
  claims?: readonly GroundedClaim[];
}`
  `MessagePartBase {
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ReasoningMessagePart {
  type: 'reasoning';
  text: string;
  collapsed?: boolean;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `RetrievalChunk {
  id: string;
  text: string;
  score: number;
  source: DocumentRef;
  metadata?: Record<string, unknown>;
  rank?: number;
  locator?: DocumentLocator;
  queryId?: string;
  stage?: string;
  traceId?: string;
  scores?: RetrievalScoreBreakdown;
}`
  `RetrievalProgressEventDetail {
  queryId: string;
  stage: string;
  progress?: number;
}`
  `RetrievalQuery {
  text: string;
  filters?: Record<string, unknown>;
  mode: 'vector' | 'keyword' | 'hybrid';
  scope?: string[];
}`
  `RetrievalScoreBreakdown {
  dense?: number;
  sparse?: number;
  rerank?: number;
  final: number;
}`
  `RetryEventDetail {
  attempt: number;
  messageId?: string;
}`
  `RunLifecycleEventDetail {
  runId: string;
  status: AgentStatus;
}`
  `TextMessagePart {
  type: 'text';
  text: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolApprovalEventDetail {
  invocationId: string;
  approved: boolean;
}`
  `ToolCallMessagePart {
  type: 'tool-call';
  invocation: ToolInvocation;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolInvocation {
  id: string;
  name: string;
  displayName?: string;
  args: Record<string, unknown>;
  status: ToolStatus;
  result?: unknown;
  error?: string;
  startedAt?: number;
  endedAt?: number;
  redactedFields?: readonly string[];
}`
  `ToolResultErrorMessagePart {
  error: string;
  result?: unknown;
  type: 'tool-result';
  invocationId: string;
  name?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolResultSuccessMessagePart {
  result: unknown;
  error?: never;
  type: 'tool-result';
  invocationId: string;
  name?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `WidgetMessagePart {
  type: 'data';
  name?: string;
  data?: never;
  widget: unknown;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `MessagePartInterruption {
  resumable: boolean;
  reason?: string;
}`
