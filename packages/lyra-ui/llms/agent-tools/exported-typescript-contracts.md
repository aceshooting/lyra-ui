## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-agent-tools-activity-feed-activity-feed-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityEntry {
    id: string;
    text: string;
    icon?: string;
    timestamp?: Date | string;
    variant?: LyraVariant;
    kind?: ActivityEntryKind;
    status?: ToolStatus;
    durationMs?: number;
    detail?: string;
    children?: readonly ActivityEntry[];
    data?: unknown;
  }`
  `data` is an opaque caller payload, never read or rendered by `<lr-activity-feed>` itself. It is
  carried through the owned `entries` snapshot and handed back to `renderText` **by reference,
  never deep-cloned** — the whole point of the field is that a consumer can look up richer
  per-entry context without re-scanning its own source array by id on every render.
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityEntryKind = 'reasoning' | 'narration' | 'tool' | 'subagent'`
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityFeedEntryToggleDetail {
    id: string;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityFeedFollowChangeDetail {
    following: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityFeedToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-agent-eval-dashboard-agent-eval-dashboard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js`.
  `AgentEvaluationDashboardRun {
    readonly id: string;
    readonly label: string;
    readonly status: AgentStatusValue;
    readonly metrics?: Readonly<Record<string, number>>;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js`.
  `AgentEvaluationMetric {
    readonly id: string;
    readonly label: string;
    readonly value: number;
    readonly format?: EvaluationMetricFormat;
  }`

- **`components-agent-tools-agent-run-agent-run-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunCancelDetail extends CancelEventDetail {
    runId: string;
    // Inherited from CancelEventDetail.
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunMetric {
    id: string;
    label: string;
    value: string | number | bigint;
    format?: Intl.NumberFormatOptions;
    variant?: BadgeVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunRetryDetail extends RetryEventDetail {
    runId: string;
    // Inherited from RetryEventDetail.
    attempt: number;
    messageId?: string;
  }`

- **`components-agent-tools-agent-status-presentation-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusKind(status: AgentStatusValue): AgentStatusKind`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusLabel(status: AgentStatusValue): string | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusMessage(status: AgentStatusValue): string | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `AgentStatusPresentation extends AgentStatus {
    label?: string;
    variant?: BadgeVariant;
    terminal?: boolean;
    active?: boolean;
    // Inherited from AgentStatus.
    kind: AgentStatusKind;
    message?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusVariant(status: AgentStatusValue, fallback: BadgeVariant): BadgeVariant`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `isAgentStatusActive(status: AgentStatusValue): boolean`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `isAgentStatusTerminal(status: AgentStatusValue): boolean`

- **`components-agent-tools-approval-queue-approval-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-queue/approval-queue.class.js`.
  `ToolApprovalRequest {
    id: string;
    toolName: string;
    args: unknown;
    status?: ApprovalRequestStatus;
  }`

- **`components-agent-tools-approval-state-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-state.js`.
  `approvalAction(decision: ApprovalDecision): ApprovalAction`
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-state.js`.
  `approvalDecision(action: ApprovalAction): ApprovalDecision`

- **`components-agent-tools-artifact-panel-artifact-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/artifact-panel/artifact-panel.class.js`.
  `ArtifactVersion {
    id: string;
    label?: string;
  }`

- **`components-agent-tools-browser-frame-browser-frame-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/browser-frame/browser-frame.class.js`.
  `BrowserPing {
    id: string;
    x: number;
    y: number;
    kind: 'click' | 'type' | 'scroll' | 'move';
  }`

- **`components-agent-tools-commit-card-commit-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/commit-card/commit-card.class.js`.
  `CommitFileChange {
    path: string;
    additions: number;
    deletions: number;
    status?: GitStatus;
  }`

- **`components-agent-tools-context-inspector-context-inspector-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js`.
  `ContextInspectorRedaction {
    start: number;
    end: number;
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js`.
  `ContextInspectorSegment {
    id: string;
    label: string;
    text: string;
    tokens: number;
    tone?: ContextMeterTone;
    citation?: Citation;
    truncated?: boolean;
    omittedTokens?: number;
    redactions?: readonly ContextInspectorRedaction[];
  }`

- **`components-agent-tools-eval-dataset-eval-dataset-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/eval-dataset/eval-dataset.class.js`.
  `EvalExample {
    id: string;
    input: string;
    expectedOutput?: string;
    tags?: readonly string[];
    metadata?: Record<string, unknown>;
  }`

- **`components-agent-tools-eval-result-eval-result-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/eval-result/eval-result.class.js`.
  `EvalRunResult {
    readonly id: string;
    readonly label: string;
    readonly model?: string;
    readonly promptVersion?: string;
    readonly output: string;
    readonly scores?: RubricValue;
    readonly review?: RubricValue;
  }`

- **`components-agent-tools-evaluation-run-evaluation-run-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalCitationSelectDetail {
    exampleId: string;
    citation: Citation;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalClaimSelectDetail {
    exampleId: string;
    claim: GroundedClaim;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalContent {
    text: string;
    format?: EvalContentFormat;
    language?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalExampleResult {
    id: string;
    label?: string;
    status: AgentStatusPresentation;
    input: EvalContent;
    output: EvalContent;
    grounding?: GroundingAssessment;
    citations?: readonly Citation[];
    toolTrace?: readonly ToolTimelineEntry[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalExampleToggleDetail {
    exampleId: string;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolActivateDetail extends ToolTimelineActivateDetail {
    exampleId: string;
    // Inherited from ToolTimelineActivateDetail.
    invocationId: string;
    sourceKey?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolApprovalDetail extends ToolTimelineApprovalDetail {
    exampleId: string;
    // Inherited from ToolTimelineApprovalDetail.
    waitUntil?: ApprovalWaitUntil;
    args?: unknown;
    sourceKey?: string;
    invocationId: string;
    approved: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolRenderErrorDetail extends ToolTimelineRenderErrorDetail {
    exampleId: string;
    // Inherited from ToolTimelineRenderErrorDetail.
    toolName: string;
    error: unknown;
    invocationId: string;
    sourceKey?: string;
  }`

- **`components-agent-tools-mcp-app-mcp-app-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppCsp {
    readonly connectDomains?: readonly string[];
    readonly resourceDomains?: readonly string[];
    readonly frameDomains?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppPermissions {
    readonly camera?: boolean;
    readonly microphone?: boolean;
    readonly geolocation?: boolean;
    readonly clipboardRead?: boolean;
    readonly clipboardWrite?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppToolCallDetail {
    requestId?: string;
    name: string;
    args: unknown;
    frameGeneration: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppHostCapabilities {
    readonly serverTools?: Readonly<Record<string, never>>;
    readonly serverResources?: Readonly<Record<string, never>>;
    readonly openLinks?: Readonly<Record<string, never>>;
    readonly logging?: Readonly<Record<string, never>>;
    readonly message?: { readonly text?: Readonly<Record<string, never>> };
    readonly updateModelContext?: {
      readonly text?: Readonly<Record<string, never>>;
      readonly structuredContent?: Readonly<Record<string, never>>;
    };
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppRequestDetail {
    requestId: McpAppRequestId;
    requestToken: string;
    method: McpAppRequestMethod;
    params: Readonly<Record<string, unknown>>;
    frameGeneration: number;
    signal: AbortSignal;
  }`

- **`components-agent-tools-policy-summary-policy-summary-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/policy-summary/policy-summary.class.js`.
  `PolicyDecision {
    id: string;
    category: PolicyDecisionCategory;
    label: string;
    state: PolicyDecisionState;
    explanation: string;
    detail?: string;
  }`

- **`components-agent-tools-prompt-studio-prompt-studio-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioMessage {
    id: string;
    role: PromptStudioRole;
    content: string;
    name?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioMessageReorderDetail {
    readonly messages: readonly PromptStudioMessage[];
    readonly messageId: string;
    readonly fromIndex: number;
    readonly toIndex: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioState {
    messages: PromptStudioMessage[];
    variables: PromptStudioVariable[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioVariable {
    name: string;
    value: string;
    description?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioVersion {
    id: string;
    label: string;
    messages: readonly PromptStudioMessage[];
    variables?: readonly PromptStudioVariable[];
    createdAt?: string;
  }`

- **`components-agent-tools-run-events-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `AgentRunActivateDetail<TRun = unknown> {
    readonly runId: string;
    readonly run?: TRun;
  }`

- **`components-agent-tools-schema-viewer-schema-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js`.
  `JsonSchemaNode {
    readonly $ref?: string;
    readonly $defs?: Readonly<Record<string, JsonSchemaNode | boolean>>;
    readonly definitions?: Readonly<Record<string, JsonSchemaNode | boolean>>;
    readonly type?: string | readonly string[];
    readonly title?: string;
    readonly description?: string;
    readonly properties?: Readonly<Record<string, JsonSchemaNode | boolean>>;
    readonly patternProperties?: Readonly<Record<string, JsonSchemaNode | boolean>>;
    readonly additionalProperties?: JsonSchemaNode | boolean;
    readonly items?: JsonSchemaNode | boolean | readonly (JsonSchemaNode | boolean)[];
    readonly required?: readonly string[];
    readonly enum?: readonly unknown[];
    readonly const?: unknown;
    readonly default?: unknown;
    readonly examples?: readonly unknown[];
    readonly multipleOf?: number;
    readonly exclusiveMinimum?: number | boolean;
    readonly exclusiveMaximum?: number | boolean;
    readonly uniqueItems?: boolean;
    readonly deprecated?: boolean;
    readonly oneOf?: readonly (JsonSchemaNode | boolean)[];
    readonly anyOf?: readonly (JsonSchemaNode | boolean)[];
    readonly allOf?: readonly (JsonSchemaNode | boolean)[];
    readonly not?: JsonSchemaNode | boolean;
    readonly if?: JsonSchemaNode | boolean;
    readonly then?: JsonSchemaNode | boolean;
    readonly else?: JsonSchemaNode | boolean;
    readonly [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js`.
  `SchemaValidationIssue {
    path: string;
    message: string;
    severity?: 'error' | 'warning' | 'info';
  }`

- **`components-agent-tools-stack-trace-stack-trace-parse-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `parseStackTrace(trace: string, options?: StackTraceParseOptions): StackTraceParseResult`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackFrame {
    functionName?: string;
    file?: string;
    line?: number;
    column?: number;
    internal: boolean;
    raw: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackGroup {
    message: string;
    frames: StackFrame[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackTraceParseOptions {
    internalPatterns?: readonly (string | RegExp)[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackTraceParseResult {
    groups: StackGroup[];
    truncated: boolean;
    source: string;
  }`

- **`components-agent-tools-subagent-panel-subagent-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/subagent-panel/subagent-panel.class.js`.
  `SubagentRun {
    readonly id: string;
    readonly parentId?: string;
    readonly label: string;
    readonly status: AgentStatusKind;
    readonly task?: string;
    readonly model?: string;
    readonly progressRatio?: number;
    readonly startedAt?: number;
    readonly endedAt?: number;
    readonly metadata?: Readonly<Record<string, unknown>>;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-subagent-panel.js`.
  `SubagentNavigationRun {
    readonly id: string;
    readonly parentId?: string;
    readonly label: string;
    readonly task?: string;
    readonly model?: string;
    readonly progressRatio?: number;
    readonly status?: AgentStatusKind;
    readonly href?: string;
    readonly target?: string;
    readonly rel?: string;
    readonly detail?: string;
  }`

- **`components-agent-tools-task-list-task-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js`.
  `TaskItem {
    id: string;
    label: string;
    status: TaskStatus;
    detail?: string;
    children?: readonly TaskItem[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js`.
  `TaskListToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-test-results-test-results-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `TestCaseResult {
    id: string;
    name: string;
    status: TestStatus;
    durationMs?: number;
    message?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `testResultDetailSlotName(suiteId: string, testId: string): string`
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `TestSuiteResult {
    id: string;
    name: string;
    tests: readonly TestCaseResult[];
  }`

- **`components-agent-tools-thinking-panel-thinking-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/thinking-panel/thinking-panel.class.js`.
  `ThinkingPanelToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-tool-call-block-tool-call-block-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js`.
  `ToolCallBlockRenderErrorDetail {
    toolName: string;
    error: unknown;
    callId: string;
    invocationId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js`.
  `ToolCallBlockToggleDetail {
    expanded: boolean;
    callId: string;
    invocationId: string;
  }`

- **`components-agent-tools-tool-call-chip-tool-call-chip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-chip/tool-call-chip.class.js`.
  `ToolChipSelectDetail {
    name: string;
    callId: string;
    invocationId: string;
  }`

- **`components-agent-tools-tool-result-view-registry-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `DirectToolRendererDefinition extends ToolRendererDefinitionBase {
    readonly render: (result: unknown, args: unknown, context?: ToolRenderContext) => unknown;
    readonly load?: never;
    // Inherited from ToolRendererDefinitionBase.
    readonly matches?: (payload: unknown) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `findToolRenderer(toolName: string, payload: unknown, registry?: ToolRendererRegistry): ToolRendererDefinition | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `getDefaultToolRendererRegistry(): ToolRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `LazyToolRendererDefinition extends ToolRendererDefinitionBase {
    readonly render?: never;
    readonly load: () => Promise<DirectToolRendererDefinition | {
      default: DirectToolRendererDefinition;
    }>;
    // Inherited from ToolRendererDefinitionBase.
    readonly matches?: (payload: unknown) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `loadToolRenderer(def: ToolRendererDefinition): Promise<DirectToolRendererDefinition>`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `registerToolRenderer(name: string, def: ToolRendererDefinition): void`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `ToolRenderContext {
    reportStatus: (status: ToolStatus) => void;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `clearToolRenderers(): void`

- **`components-agent-tools-tool-select-dialog-tool-select-dialog-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `ToolSelectDialogTool {
    id: string;
    name: string;
    description?: string;
    category?: string;
    icon?: string;
    disabled?: boolean;
    disabledReason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `ToolSelectionChangeDetail {
    readonly selectedToolIds: readonly string[];
    readonly useDefaults: boolean;
  }`

- **`components-agent-tools-tool-timeline-tool-timeline-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineActivateDetail {
    invocationId: string;
    sourceKey?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineApprovalDetail extends ToolApprovalEventDetail {
    waitUntil?: ApprovalWaitUntil;
    args?: unknown;
    sourceKey?: string;
    // Inherited from ToolApprovalEventDetail.
    invocationId: string;
    approved: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineEntry extends ToolInvocation {
    sourceKey?: string;
    icon?: string;
    startedAt?: number;
    endedAt?: number;
    retryCount?: number;
    redactedFields?: readonly string[];
    needsApproval?: boolean;
    approved?: boolean;
    // Inherited from ToolInvocation.
    id: string;
    name: string;
    displayName?: string;
    args: Record<string, unknown>;
    status: ToolStatus;
    result?: unknown;
    error?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineRenderErrorDetail extends ToolTimelineActivateDetail {
    toolName: string;
    error: unknown;
    // Inherited from ToolTimelineActivateDetail.
    invocationId: string;
    sourceKey?: string;
  }`

- **`components-agent-tools-trace-tree-span-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `LyraSpan {
    id: string;
    parentId?: string;
    name: string;
    kind: LyraSpanKind;
    startMs: number;
    endMs?: number;
    status: LyraSpanStatus;
    tokensIn?: number;
    tokensOut?: number;
    costText?: string;
    detail?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `LyraSpanProjection {
    spans: LyraSpan[];
    byId: Map<string, LyraSpan>;
    truncated: boolean;
    extentEndMs: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpanKind(value: unknown): LyraSpanKind`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpans(values: readonly unknown[], activeSpanId?: string | null, limit?: number): LyraSpanProjection`
  The optional limit defaults to 500, is normalized to `1..5000`, and falls back to 500 for
  non-finite input. Each call reads the records again and returns independent mutable `spans` and `byId` containers;
  normalized span records remain immutable. Existing two-argument calls retain the 500-row default.
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpanStatus(value: unknown): LyraSpanStatus`
