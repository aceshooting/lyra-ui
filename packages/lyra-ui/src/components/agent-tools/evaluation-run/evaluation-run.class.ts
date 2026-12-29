import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { AnnouncementSinkController, type AnnouncementPoliteness } from '../../../internal/announcer.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { repeat } from 'lit/directives/repeat.js';
import { forwardApprovalRequests } from '../../../internal/approval-request-scope.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { registerForRoot, scopeOf } from '../../../internal/definition-registry.js';
import { finiteCount } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { AGENT_STATUS_VARIANTS } from '../../../internal/agent-status-variants.js';
import type { AgentStatusKind, Citation, GroundedClaim, GroundingAssessment } from '../../../ai/types.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import type { BadgeVariant } from '../../overlays/badge/badge.class.js';
import type { LyraDetailsEventMap } from '../../layout/details/details.class.js';
import type { LyraGroundingSummaryEventMap } from '../../retrieval/grounding-summary/grounding-summary.class.js';
import type {
  LyraToolTimeline,
  ToolTimelineActivateDetail,
  ToolTimelineEntry,
  ToolTimelineApprovalDetail,
  ToolTimelineRenderErrorDetail,
  LyraToolTimelineEventMap,
} from '../tool-timeline/tool-timeline.class.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { styles } from './evaluation-run.styles.js';
import {
  agentStatusKind,
  agentStatusLabel,
  agentStatusMessage,
  agentStatusVariant,
  isAgentStatusTerminal,
  type AgentStatusPresentation,
} from '../agent-status-presentation.js';
import { agentStatusText } from '../../../internal/agent-status-text.js';
import { overallSemanticLabel, overallSemanticRole } from '../semantic-owner.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentRunStatusCancelled, LYRA_DEFAULT_agentRunStatusCollecting, LYRA_DEFAULT_agentRunStatusDone, LYRA_DEFAULT_agentRunStatusIdle, LYRA_DEFAULT_agentRunStatusQueued, LYRA_DEFAULT_agentRunStatusWaitingApproval, LYRA_DEFAULT_evaluationRunDetailsLoadError, LYRA_DEFAULT_evaluationRunExampleCancelledAnnounce, LYRA_DEFAULT_evaluationRunExampleCompletedAnnounce, LYRA_DEFAULT_evaluationRunExampleFailedAnnounce, LYRA_DEFAULT_evaluationRunExampleLabel, LYRA_DEFAULT_evaluationRunExampleLimit, LYRA_DEFAULT_evaluationRunExampleStartedAnnounce, LYRA_DEFAULT_evaluationRunExampleWaitingApprovalAnnounce, LYRA_DEFAULT_evaluationRunExampleWaitingInputAnnounce, LYRA_DEFAULT_evaluationRunFailedCount, LYRA_DEFAULT_evaluationRunGroundingHeading, LYRA_DEFAULT_evaluationRunInputHeading, LYRA_DEFAULT_evaluationRunLabel, LYRA_DEFAULT_evaluationRunOutputHeading, LYRA_DEFAULT_evaluationRunProgressLabel, LYRA_DEFAULT_evaluationRunProgressSummary, LYRA_DEFAULT_evaluationRunRunningCount, LYRA_DEFAULT_evaluationRunToolTraceHeading, LYRA_DEFAULT_taskListStepIncompleteAnnounce } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_agentRunStatusWaitingInput, LYRA_DEFAULT_noData, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusRunning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** How evaluation content is rendered -- `'markdown'` (the default) through `<lr-markdown>`, or
 *  `'code'` through `<lr-code-block>`. */
export type EvalContentFormat = 'markdown' | 'code';

/** One self-contained input/output payload in an evaluation example. */
export interface EvalContent {
  text: string;
  /** `'markdown'` is used when unset. */
  format?: EvalContentFormat;
  /** A shiki-recognized language id, consulted only when `format` is `'code'`. */
  language?: string;
}

/**
 * One example's result within an evaluation batch. `status` reuses the shared `AgentStatus`
 * contract from `src/ai/types.ts` -- the same run-lifecycle vocabulary an agent step already
 * uses -- rather than inventing a parallel pass/fail enum; rubric-driven scoring (did the output
 * actually pass) is a separate concern owned by the sibling result-review component, not this
 * one's batch-progress/trace-display job. `grounding`/`citations` compose directly into
 * `<lr-grounding-summary>` (`assessment`/`citations`) and `toolTrace` directly into
 * `<lr-tool-timeline>` (`entries`) with no adapters -- this component owns no grounding-scoring or
 * tool-call rendering logic of its own.
 */
export interface EvalExampleResult {
  id: string;
  /** Falls back to a localized "Example {index}" (1-based, in array order) when unset. */
  label?: string;
  status: AgentStatusPresentation;
  input: EvalContent;
  output: EvalContent;
  /** This example's grounding/citation-support assessment, when the run computed one. Omitted
   *  entirely means no grounding section renders for this example. */
  grounding?: GroundingAssessment;
  /** Evidence citations backing `grounding`, forwarded verbatim to `<lr-grounding-summary>`'s own
   *  `citations`. Only consulted while `grounding` is also set. */
  citations?: readonly Citation[];
  /** This example's own tool-call trace. Omitted or empty means no tool-trace section renders for
   *  this example. */
  toolTrace?: readonly ToolTimelineEntry[];
}

/** `detail` for `lr-example-toggle`, and for the cancelable `lr-toggle-request` before it. */
export interface EvalExampleToggleDetail {
  exampleId: string;
  expanded: boolean;
}

/** `detail` for `lr-example-citation-select` -- the nested per-example `<lr-grounding-summary>`'s
 *  own `lr-citation-select` detail (`{ citation }`), correlated with the example it came from so a
 *  host doesn't need to walk the DOM to find out which example's evidence was activated. */
export interface EvalCitationSelectDetail {
  exampleId: string;
  citation: Citation;
}

/** `detail` for `lr-approval-decision-request` -- the decision of the nested per-example
 *  `<lr-tool-timeline>` (`ToolTimelineApprovalDetail`), correlated with the example it came from. */
export interface EvalToolApprovalDetail extends ToolTimelineApprovalDetail {
  exampleId: string;
}

export interface EvalToolActivateDetail extends ToolTimelineActivateDetail {
  exampleId: string;
}

export interface EvalToolRenderErrorDetail extends ToolTimelineRenderErrorDetail {
  exampleId: string;
}

export interface EvalClaimSelectDetail {
  exampleId: string;
  claim: GroundedClaim;
}

export interface LyraEvalRunEventMap {
  'lr-toggle-request': CustomEvent<EvalExampleToggleDetail>;
  'lr-example-toggle': CustomEvent<EvalExampleToggleDetail>;
  'lr-example-citation-select': CustomEvent<LyraEventDetailSnapshot<EvalCitationSelectDetail>>;
  'lr-example-citation-open': CustomEvent<LyraEventDetailSnapshot<EvalCitationSelectDetail>>;
  'lr-example-claim-select': CustomEvent<LyraEventDetailSnapshot<EvalClaimSelectDetail>>;
  'lr-approval-decision-request': CustomEvent<EvalToolApprovalDetail>;
  'lr-example-tool-activate': CustomEvent<EvalToolActivateDetail>;
  'lr-example-tool-render-error': CustomEvent<EvalToolRenderErrorDetail>;
}

const RUNNING_ERROR_KINDS = ['running', 'error'] as const;
type CountKind = (typeof RUNNING_ERROR_KINDS)[number];

/** Ceiling on example rows actually mounted into the DOM, matching this family's established
 *  `MAX_RENDERED_*` convention (`trace-tree`/`span-waterfall`'s `MAX_RENDERED_LYRA_SPANS`,
 *  `subagent-panel`'s `MAX_RENDERED_RUNS`, `tool-timeline`'s `MAX_RENDERED_ENTRIES` -- the latter
 *  already caps each example's own nested tool trace). The batch progress bar, counts, and status
 *  announcements still derive from every example in `examples`, not just the rendered subset --
 *  only the example row DOM is capped. */
const MAX_RENDERED_EXAMPLES = 500;
const EMPTY_CITATIONS: readonly Citation[] = Object.freeze([]);

const expandedContentLoaders = {
  markdown: () => import('../../lr-markdown.js'),
  code: () => import('../../lr-code-block.js'),
  grounding: () => import('../../lr-grounding-summary.js'),
  toolTrace: () => import('../../lr-tool-timeline.js'),
};
type ExpandedContentBranch = keyof typeof expandedContentLoaders;
const EXPANDED_CONTENT_TAGS = { markdown: 'markdown', code: 'code-block', grounding: 'grounding-summary', toolTrace: 'tool-timeline' } as const;

function readSafeProperty(target: unknown, key: PropertyKey): unknown {
  if (target === null || (typeof target !== 'object' && typeof target !== 'function')) return undefined;
  try {
    return (target as Record<PropertyKey, unknown>)[key];
  } catch {
    return undefined;
  }
}

function readSafeExampleId(example: EvalExampleResult): string | undefined {
  const id = readSafeProperty(example, 'id');
  return typeof id === 'string' && id.trim().length > 0 ? id : undefined;
}

function readSafeExampleStatus(example: EvalExampleResult): AgentStatusPresentation {
  const raw = readSafeProperty(example, 'status');
  if (typeof raw === 'string') return { kind: raw as AgentStatusKind };
  if (raw === null || typeof raw !== 'object') return { kind: 'idle' };
  const kind = readSafeProperty(raw, 'kind');
  const label = readSafeProperty(raw, 'label');
  const message = readSafeProperty(raw, 'message');
  const variant = readSafeProperty(raw, 'variant');
  const terminal = readSafeProperty(raw, 'terminal');
  const active = readSafeProperty(raw, 'active');
  return {
    kind: typeof kind === 'string' ? (kind as AgentStatusKind) : 'idle',
    ...(typeof label === 'string' ? { label } : {}),
    ...(typeof message === 'string' ? { message } : {}),
    ...(typeof variant === 'string' ? { variant: variant as BadgeVariant } : {}),
    ...(typeof terminal === 'boolean' ? { terminal } : {}),
    ...(typeof active === 'boolean' ? { active } : {}),
  };
}

function readSafeContent(example: EvalExampleResult, key: 'input' | 'output'): EvalContent {
  const raw = readSafeProperty(example, key);
  const text = readSafeProperty(raw, 'text');
  const format = readSafeProperty(raw, 'format');
  const language = readSafeProperty(raw, 'language');
  return {
    text: typeof text === 'string' ? text : '',
    ...(format === 'code' || format === 'markdown' ? { format } : {}),
    ...(typeof language === 'string' ? { language } : {}),
  };
}

function readSafeGrounding(example: EvalExampleResult): GroundingAssessment | undefined {
  const grounding = readSafeProperty(example, 'grounding');
  return isSafeNonArrayObject(grounding) ? (grounding as unknown as GroundingAssessment) : undefined;
}

function readSafeCitations(example: EvalExampleResult): readonly Citation[] {
  const citations = readSafeProperty(example, 'citations');
  return isRuntimeArray(citations) ? (citations as readonly Citation[]) : EMPTY_CITATIONS;
}

function readSafeToolTrace(example: EvalExampleResult): readonly ToolTimelineEntry[] | undefined {
  const trace = readSafeProperty(example, 'toolTrace');
  if (!isRuntimeArray(trace)) return undefined;
  let length: number;
  try {
    length = trace.length;
  } catch {
    return undefined;
  }
  return length > 0 ? (trace as readonly ToolTimelineEntry[]) : undefined;
}

function exampleBranchesFrom(
  input: EvalContent,
  output: EvalContent,
  grounding: GroundingAssessment | undefined,
  toolTrace: readonly ToolTimelineEntry[] | undefined,
): readonly ExpandedContentBranch[] {
  const branches = new Set<ExpandedContentBranch>([
    input.format === 'code' ? 'code' : 'markdown',
    output.format === 'code' ? 'code' : 'markdown',
  ]);
  if (grounding) branches.add('grounding');
  if (toolTrace && toolTrace.length > 0) branches.add('toolTrace');
  return [...branches];
}

function exampleBranches(example: EvalExampleResult): readonly ExpandedContentBranch[] {
  return exampleBranchesFrom(
    readSafeContent(example, 'input'),
    readSafeContent(example, 'output'),
    readSafeGrounding(example),
    readSafeToolTrace(example),
  );
}

const exampleId = (example: EvalExampleResult): unknown => readSafeExampleId(example);

/**
 * `<lr-eval-run>` — an evaluation batch's live progress: an overall `<lr-progress-bar>`
 * counting terminal (done/error/cancelled) examples against the batch total, plus one
 * `<lr-details>` disclosure per example showing its input/output (`<lr-markdown>` or
 * `<lr-code-block>`, per each payload's `format`), a `<lr-grounding-summary>` when the
 * example carries a `GroundingAssessment`, and a `<lr-tool-timeline>` when it carries
 * `toolTrace` entries. Controlled: `examples` mirrors this package's other data-driven
 * components' own convention (a plain prop the host replaces wholesale to update, never mutated
 * in place).
 *
 * Nested-component events that need per-example correlation are intercepted and re-emitted under
 * this component's own name with the originating example's `id` folded into `detail` (matching
 * `<lr-tool-timeline>`'s own precedent of extending a shared `*EventDetail` type from
 * `src/ai/types.ts` rather than inventing a divergent shape) -- a host listening at this
 * component's boundary never needs to walk the DOM to find out which example a nested selection
 * or approval decision came from. `lr-approval-decision-request` keeps the name every approval
 * surface uses and adds `exampleId`; the nested timeline's own request never leaves this component,
 * so one decision is one request at every ancestor.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * After the first render, a change of an example's status is announced politely (assertively for
 * `error`) through the shared live region: `running`, `done`, `error`, `cancelled`, `waiting-input`
 * and `waiting-approval` have their own sentences, `queued`, `collecting` and application-defined
 * statuses announce "{label}: {status}" with the status's localized name or its `label`, and `idle`
 * is silent.
 *
 * @customElement lr-eval-run
 * @event lr-toggle-request - A user activation of an example's summary is about to expand or
 *   collapse it; `detail: { exampleId, expanded }` carries the proposed state. Cancelable: calling
 *   `preventDefault()` keeps the example as is and no `lr-example-toggle` fires.
 * @event lr-example-toggle - An example's disclosure was expanded or collapsed. `detail: { exampleId,
 *   expanded }`.
 * @event lr-example-citation-select - An evidence citation in a nested `<lr-grounding-summary>`
 *   was activated. `detail: { exampleId, citation }`.
 * @event lr-example-citation-open - A nested evidence citation's full-preview affordance was
 *   triggered. `detail: { exampleId, citation }`.
 * @event lr-approval-decision-request - A pending tool call in a nested `<lr-tool-timeline>`
 *   was approved or denied. `detail: { exampleId, invocationId, sourceKey?, approved, args?, waitUntil? }`. Cancelable:
 *   preventing this correlated event vetoes the nested decision and preserves its pending dialog.
 * @event lr-example-claim-select - A grounded claim was activated. `detail: { exampleId, claim }`.
 * @event lr-example-tool-activate - A nested tool entry was activated. `detail: { exampleId,
 *   invocationId, sourceKey? }`.
 * @event lr-example-tool-render-error - A nested tool renderer failed. `detail: { exampleId,
 *   invocationId, sourceKey?, toolName, error }`.
 * @csspart base - The root wrapper.
 * @csspart header - The batch-progress header row.
 * @csspart header-label - The run's label, defaulting to a localized "Evaluation run".
 * @csspart progress - The batch `<lr-progress-bar>`.
 * @csspart summary - The "Examples complete: N of M" text.
 * @csspart counts - Wrapper around the running/failed count badges.
 * @csspart count - One count badge; carries `data-kind="running"|"error"`.
 * @csspart examples - Wrapper around the per-example `<lr-details>` rows.
 * @csspart example - One example's `<lr-details>` row; carries `data-status` (the example's
 *   `status.kind`).
 * @csspart example-summary - The wrapper around an example's label and status badge, in the
 *   `<lr-details>` `summary` slot.
 * @csspart example-label - An example's label text.
 * @csspart example-status - An example's status badge.
 * @csspart example-status-message - Optional caller-supplied detail for an example status.
 * @csspart input-section - Wrapper around an example's input heading + rendered content.
 * @csspart output-section - Wrapper around an example's output heading + rendered content.
 * @csspart grounding-section - Wrapper around an example's `<lr-grounding-summary>`, only
 *   rendered when the example carries a `grounding` assessment.
 * @csspart tool-trace-section - Wrapper around an example's `<lr-tool-timeline>`, only rendered
 *   when the example carries non-empty `toolTrace` entries.
 * @csspart section-heading - The heading text inside any of the four sections above.
 * @csspart input - The rendered `<lr-markdown>`/`<lr-code-block>` for an example's input.
 * @csspart output - The rendered `<lr-markdown>`/`<lr-code-block>` for an example's output.
 * @csspart grounding-summary - The nested `<lr-grounding-summary>` for an example's grounding
 *   assessment.
 * @csspart tool-trace - The nested `<lr-tool-timeline>` for an example's tool calls.
 * @csspart empty - The empty-state message shown when `examples` is empty.
 * @csspart limit - Localized notice shown when `examples` exceeds the 500-row render ceiling.
 * @csspart load-error - Localized notice above the examples, or in an expanded example, for views that failed to load.
 * @csspart live-region - The internal status-announcement live region.
 * @status stable
 * @since 9.0.0
 */
export class LyraEvalRun extends LyraElement<LyraEvalRunEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    agentRunStatusCancelled: LYRA_DEFAULT_agentRunStatusCancelled,
    agentRunStatusCollecting: LYRA_DEFAULT_agentRunStatusCollecting,
    agentRunStatusDone: LYRA_DEFAULT_agentRunStatusDone,
    agentRunStatusIdle: LYRA_DEFAULT_agentRunStatusIdle,
    agentRunStatusQueued: LYRA_DEFAULT_agentRunStatusQueued,
    agentRunStatusWaitingApproval: LYRA_DEFAULT_agentRunStatusWaitingApproval,
    agentRunStatusWaitingInput: LYRA_DEFAULT_agentRunStatusWaitingInput,
    evaluationRunDetailsLoadError: LYRA_DEFAULT_evaluationRunDetailsLoadError,
    evaluationRunExampleCancelledAnnounce: LYRA_DEFAULT_evaluationRunExampleCancelledAnnounce,
    evaluationRunExampleCompletedAnnounce: LYRA_DEFAULT_evaluationRunExampleCompletedAnnounce,
    evaluationRunExampleFailedAnnounce: LYRA_DEFAULT_evaluationRunExampleFailedAnnounce,
    evaluationRunExampleLabel: LYRA_DEFAULT_evaluationRunExampleLabel,
    evaluationRunExampleLimit: LYRA_DEFAULT_evaluationRunExampleLimit,
    evaluationRunExampleStartedAnnounce: LYRA_DEFAULT_evaluationRunExampleStartedAnnounce,
    evaluationRunExampleWaitingApprovalAnnounce: LYRA_DEFAULT_evaluationRunExampleWaitingApprovalAnnounce,
    evaluationRunExampleWaitingInputAnnounce: LYRA_DEFAULT_evaluationRunExampleWaitingInputAnnounce,
    evaluationRunFailedCount: LYRA_DEFAULT_evaluationRunFailedCount,
    evaluationRunGroundingHeading: LYRA_DEFAULT_evaluationRunGroundingHeading,
    evaluationRunInputHeading: LYRA_DEFAULT_evaluationRunInputHeading,
    evaluationRunLabel: LYRA_DEFAULT_evaluationRunLabel,
    evaluationRunOutputHeading: LYRA_DEFAULT_evaluationRunOutputHeading,
    evaluationRunProgressLabel: LYRA_DEFAULT_evaluationRunProgressLabel,
    evaluationRunProgressSummary: LYRA_DEFAULT_evaluationRunProgressSummary,
    evaluationRunRunningCount: LYRA_DEFAULT_evaluationRunRunningCount,
    evaluationRunToolTraceHeading: LYRA_DEFAULT_evaluationRunToolTraceHeading,
    noData: LYRA_DEFAULT_noData,
    statusError: LYRA_DEFAULT_statusError,
    statusRunning: LYRA_DEFAULT_statusRunning,
    taskListStepIncompleteAnnounce: LYRA_DEFAULT_taskListStepIncompleteAnnounce,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private emitApprovalDecisionRequest(detail: LyraEvalRunEventMap['lr-approval-decision-request']['detail']): CustomEvent {
    const request = this.emit('lr-approval-decision-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['examples']);
  /** Example payloads (tool args/results, grounding) are opaque host data kept by identity. */
  protected static override readonly identityCollectionProperties = Object.freeze(['examples']);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-example-citation-select',
    'lr-example-citation-open',
    'lr-example-claim-select',
  ]);

  /** The batch's examples so far. Controlled -- never mutated by this component; pass a new array
   *  to update it (e.g. as each example finishes, or as the whole batch streams in). Empty/blank ids
   *  are omitted and duplicates normalize first-wins before expansion, counts, announcements,
   *  rendering, and events. A valid-id partial streaming row keeps rendering with idle status and
   *  empty Markdown content until its status/input/output payloads arrive. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) examples: readonly EvalExampleResult[] = [];

  /** The batch's expected total example count. `null` (the default) derives it from
   *  `examples.length` instead -- the common case once every result has already arrived; set this
   *  explicitly while a batch is still streaming in and the eventual total is already known ahead
   *  of every example actually completing. An explicit value below the current observed count is
   *  raised to `examples.length`, so progress never reports an impossible total. */
  @property({ converter: blankNumberConverter(null) }) total: number | null = null;

  /** Header label and accessible-name source. Omission localizes "Evaluation run"; any supplied
   *  string, including `''`, is rendered verbatim. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Level of each example's section headings (input, output, grounding, tool trace): `'1'`-`'6'`,
   *  or `'none'` for no heading semantics. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('4') }) headingLevel: LyraHeadingLevel = '4';

  @state() private expandedIds = new Set<string>();
  @state() private failedBranches: ReadonlySet<ExpandedContentBranch> = new Set();
  private readonly observedBranches = new Set<ExpandedContentBranch>();

  /** @internal Loads just the requested branch. */
  static expandedContentLoader = (branch: ExpandedContentBranch): Promise<unknown> => expandedContentLoaders[branch]();
  /** @internal Shares in-flight and successful branch registrations across instances. */
  static expandedContentRegistrations = new Map<ExpandedContentBranch, Promise<unknown>>();

  private loadExpandedContent(branch: ExpandedContentBranch): void {
    if (this.observedBranches.has(branch)) return;
    if (this.failedBranches.has(branch)) {
      // A class added to the scope after the failure ends it.
      if (!scopeOf(this.renderRoot)?.get(tag(EXPANDED_CONTENT_TAGS[branch]))) return;
      this.failedBranches = new Set([...this.failedBranches].filter((failed) => failed !== branch));
    }
    const registrations = LyraEvalRun.expandedContentRegistrations;
    // A scope brings its own definitions, so the page's shared registration is not for it.
    let request = scopeOf(this.renderRoot)
      ? registerForRoot(this.renderRoot, [tag(EXPANDED_CONTENT_TAGS[branch])], expandedContentLoaders[branch])
      : registrations.get(branch);
    if (!request) {
      request = Promise.resolve().then(() => LyraEvalRun.expandedContentLoader(branch));
      registrations.set(branch, request);
    }
    this.observedBranches.add(branch);
    const attempt = request;
    void attempt.then(
      () => undefined,
      () => {
        if (registrations.get(branch) === attempt) registrations.delete(branch);
        this.observedBranches.delete(branch);
        this.failedBranches = new Set([...this.failedBranches, branch]);
        if (this.isConnected && this.expandedExamples().some((example) => exampleBranches(example).includes(branch))) {
          this.announce(this.localize('evaluationRunDetailsLoadError'), 'assertive');
        }
      },
    );
  }

  private expandedExamples(): EvalExampleResult[] {
    if (this.expandedIds.size === 0) return [];
    return this.normalizedExamples
      .slice(0, MAX_RENDERED_EXAMPLES)
      .filter((example) => {
        const id = readSafeExampleId(example);
        return id !== undefined && this.expandedIds.has(id);
      });
  }

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private announce(message: string, politeness: AnnouncementPoliteness): void {
    if (!this.isConnected || !message) return;
    if (politeness === 'assertive') this.announcements.announceAssertive(message);
    else this.announcements.announcePolite(message);
    const mirror = this.liveRegion?.shadowRoot?.querySelector('[part="region"]');
    if (mirror) mirror.textContent = message;
  }

  /** `true` until the first completed update -- gates the status-change announcements below so a
   *  freshly-mounted run never announces whatever statuses its very first `examples` happens to
   *  carry (mirrors `<lr-task-list>`'s identical `isMounting` gate). */
  private isMounting = true;

  /** Last-seen `status.kind` per example id, diffed against the incoming `examples` on every
   *  update to decide what to announce. */
  private previousStatusById = new Map<string, AgentStatusKind>();

  private get normalizedExamples(): readonly EvalExampleResult[] {
    return firstByIdentityMemo(isRuntimeArray(this.examples) ? this.examples : [], exampleId);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('examples')) {
      const ids = new Set<string>();
      for (const example of this.normalizedExamples) {
        const id = readSafeExampleId(example);
        if (id !== undefined) ids.add(id);
      }
      const retained = new Set([...this.expandedIds].filter((id) => ids.has(id)));
      if (retained.size !== this.expandedIds.size) this.expandedIds = retained;
    }
    if (!changed.has('examples') && !changed.has('expandedIds')) return;
    for (const example of this.expandedExamples()) {
      for (const branch of exampleBranches(example)) this.loadExpandedContent(branch);
    }
  }

  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  private loadNotice(): TemplateResult | typeof nothing {
    return this.lazyParts.any ? html`<p part="load-error">${this.localize('agentQuestionFormLoadFailed')}</p>` : nothing;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    void this.lazyParts.children('eval-run');
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (changed.has('examples')) this.diffAndAnnounce(wasMounting);
    if (!wasMounting && this.currentlyTruncated && !this.previouslyTruncated) {
      this.announce(this.limitText(), 'polite');
    }
    this.previouslyTruncated = this.currentlyTruncated;
  }

  private currentlyTruncated = false;
  private previouslyTruncated = false;

  private limitText(number: Intl.NumberFormat = getNumberFormat(this.effectiveLocale)): string {
    return this.localize('evaluationRunExampleLimit', undefined, {
      count: number.format(MAX_RENDERED_EXAMPLES),
    });
  }

  private exampleLabel(
    example: EvalExampleResult,
    index: number,
    number: Intl.NumberFormat = getNumberFormat(this.effectiveLocale),
  ): string {
    const label = readSafeProperty(example, 'label');
    return typeof label === 'string' && label.length > 0
      ? label
      : this.localize('evaluationRunExampleLabel', undefined, {
          index: number.format(index + 1),
        });
  }

  private readonly localizeBound = this.localize.bind(this);

  private statusText(status: AgentStatusPresentation): string {
    const override = agentStatusLabel(status);
    if (override !== undefined) return override;
    return agentStatusText(this.localizeBound, agentStatusKind(status));
  }

  private diffAndAnnounce(firstSight: boolean): void {
    const number = getNumberFormat(this.effectiveLocale);
    const nextStatusById = new Map<string, AgentStatusKind>();
    let validIndex = 0;
    for (const example of this.normalizedExamples) {
      const id = readSafeExampleId(example);
      if (id === undefined) continue;
      const index = validIndex++;
      const status = readSafeExampleStatus(example);
      const kind = agentStatusKind(status);
      nextStatusById.set(id, kind);
      if (firstSight) continue;
      const previous = this.previousStatusById.get(id);
      if (previous === undefined || previous === kind) continue;
      const label = this.exampleLabel(example, index, number);
      // Flush discrete lifecycle transitions immediately.
      switch (kind) {
        case 'running':
          this.announce(this.localize('evaluationRunExampleStartedAnnounce', undefined, { label }), 'polite');
          break;
        case 'done':
          this.announce(this.localize('evaluationRunExampleCompletedAnnounce', undefined, { label }), 'polite');
          break;
        case 'error':
          this.announce(this.localize('evaluationRunExampleFailedAnnounce', undefined, { label }), 'assertive');
          break;
        case 'cancelled':
          this.announce(this.localize('evaluationRunExampleCancelledAnnounce', undefined, { label }), 'polite');
          break;
        case 'waiting-input':
          this.announce(this.localize('evaluationRunExampleWaitingInputAnnounce', undefined, { label }), 'polite');
          break;
        case 'waiting-approval':
          this.announce(this.localize('evaluationRunExampleWaitingApprovalAnnounce', undefined, { label }), 'polite');
          break;
        case 'idle':
          break; // Not a meaningful transition to announce -- mirrors task-list's own silence here.
        case 'queued':
        case 'collecting':
        default:
          this.announce(
            this.localize('taskListStepIncompleteAnnounce', undefined, { label, status: this.statusText(status) }),
            'polite',
          );
      }
    }
    this.previousStatusById = nextStatusById;
  }

  /** `null` too while the timeline's class is missing: it has no methods to call yet. */
  private exampleTimeline(exampleId: string): LyraToolTimeline | null {
    return this.renderRoot?.querySelector<LyraToolTimeline>(`[part="tool-trace"][data-example-id="${CSS.escape(exampleId)}"]:defined`) ?? null;
  }

  /** Closes the vetoed tool approval of example `exampleId` after the host persisted the decision;
   *  no-op while that example is collapsed or has none pending. */
  finalizePendingApproval(exampleId: string): void {
    this.exampleTimeline(exampleId)?.finalizePendingApproval();
  }

  /** Releases the vetoed tool approval of example `exampleId` after persistence failed, keeping its
   *  dialog open for a retry; no-op while that example is collapsed or has none pending. */
  revertPendingApproval(exampleId: string): void {
    this.exampleTimeline(exampleId)?.revertPendingApproval();
  }

  /** Turns the row's own cancelable `lr-show`/`lr-hide` into this host's `lr-toggle-request`,
   *  vetoing the row's transition when that request is vetoed. A transition that only re-syncs the
   *  row to the already-recorded state (the `.open` binding) is not a user proposal. */
  private onExampleToggleRequest(id: string, expanded: boolean, event: Event): void {
    event.stopPropagation();
    // A disclosure nested in the row's content shares the event names; only the row proposes.
    if (event.target !== event.currentTarget || this.expandedIds.has(id) === expanded) return;
    // The row itself is the commit: vetoing its own request keeps it, and `expandedIds`, as is.
    if (this.emit('lr-toggle-request', { exampleId: id, expanded }, { cancelable: true }).defaultPrevented) {
      event.preventDefault();
    }
  }

  private onExampleToggle(id: string, event: CustomEvent<LyraDetailsEventMap['lr-toggle']['detail']>): void {
    event.stopPropagation();
    if (event.target !== event.currentTarget) return;
    const { expanded } = event.detail;
    if (expanded && !this.expandedIds.has(id) && this.failedBranches.size > 0) {
      const example = this.normalizedExamples.find((candidate) => readSafeExampleId(candidate) === id);
      if (example) {
        const requested = new Set(exampleBranches(example));
        this.failedBranches = new Set([...this.failedBranches].filter((branch) => !requested.has(branch)));
      }
    }
    const next = new Set(this.expandedIds);
    if (expanded) next.add(id);
    else next.delete(id);
    this.expandedIds = next;
    this.emit('lr-example-toggle', { exampleId: id, expanded });
  }

  private onCitationSelect(exampleId: string, event: CustomEvent<LyraGroundingSummaryEventMap['lr-citation-select']['detail']>): void {
    event.stopPropagation();
    this.emit('lr-example-citation-select', { exampleId, citation: event.detail.citation });
  }

  private onCitationOpen(exampleId: string, event: CustomEvent<LyraGroundingSummaryEventMap['lr-citation-open']['detail']>): void {
    event.stopPropagation();
    this.emit('lr-example-citation-open', { exampleId, citation: event.detail.citation });
  }

  private onClaimSelect(exampleId: string, event: CustomEvent<LyraGroundingSummaryEventMap['lr-claim-select']['detail']>): void {
    event.stopPropagation();
    this.emit('lr-example-claim-select', { exampleId, claim: event.detail.claim });
  }

  private decisionDispatching = false;
  private onToolApprovalDecide(exampleId: string, event: CustomEvent<LyraToolTimelineEventMap['lr-approval-decision-request']['detail']>): void {
    event.stopPropagation();
    if (this.decisionDispatching) {
      event.preventDefault();
      return;
    }
    this.decisionDispatching = true;
    try {
      const correlatedEvent = this.emitApprovalDecisionRequest({ exampleId, ...event.detail });
      if (correlatedEvent.defaultPrevented) event.preventDefault();
    } finally {
      this.decisionDispatching = false;
    }
  }

  private onToolActivate(exampleId: string, event: CustomEvent<ToolTimelineActivateDetail>): void {
    event.stopPropagation();
    this.emit('lr-example-tool-activate', { exampleId, ...event.detail });
  }

  private onToolRenderError(exampleId: string, event: CustomEvent<ToolTimelineRenderErrorDetail>): void {
    event.stopPropagation();
    this.emit('lr-example-tool-render-error', { exampleId, ...event.detail });
  }

  private stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  private sectionHeading(text: string): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel, '4');
    return html`<div part="section-heading" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${text}</div>`;
  }

  private renderContent(content: EvalContent, part: 'input' | 'output'): TemplateResult {
    const text = typeof content.text === 'string' ? content.text : '';
    if (content.format === 'code') {
      return html`<lr-code-block .strings=${this.strings}
        part=${part}
        code=${text}
        language=${content.language ?? ''}
        @lr-copy=${this.stopOwnedEvent}
        @lr-error=${this.stopOwnedEvent}
        @lr-copy-error=${this.stopOwnedEvent}
        @lr-load=${this.stopOwnedEvent}
        @lr-toggle-request=${this.stopOwnedEvent}
        @lr-toggle=${this.stopOwnedEvent}
        @lr-line-activate=${this.stopOwnedEvent}
        @lr-text-select=${this.stopOwnedEvent}
      ></lr-code-block>`;
    }
    return html`<lr-markdown .strings=${this.strings}
      part=${part}
      content=${text}
      @lr-render-error=${this.stopOwnedEvent}
      @lr-highlight-activate=${this.stopOwnedEvent}
      @lr-text-select=${this.stopOwnedEvent}
      @lr-anchor-result=${this.stopOwnedEvent}
      @lr-copy=${this.stopOwnedEvent}
      @lr-error=${this.stopOwnedEvent}
      @lr-copy-error=${this.stopOwnedEvent}
      @lr-link-activate=${this.stopOwnedEvent}
      @lr-content-settled=${this.stopOwnedEvent}
    ></lr-markdown>`;
  }

  private renderGrounding(id: string, example: EvalExampleResult, grounding: GroundingAssessment): TemplateResult {
    return html`
      <section part="grounding-section">
        ${this.sectionHeading(this.localize('evaluationRunGroundingHeading'))}
        <lr-grounding-summary .strings=${this.strings}
          part="grounding-summary"
          .assessment=${grounding}
          .citations=${readSafeCitations(example)}
          @lr-citation-open=${(e: CustomEvent<LyraGroundingSummaryEventMap['lr-citation-open']['detail']>) =>
            this.onCitationOpen(id, e)}
          @lr-citation-select=${(e: CustomEvent<LyraGroundingSummaryEventMap['lr-citation-select']['detail']>) =>
            this.onCitationSelect(id, e)}
          @lr-claim-select=${(e: CustomEvent<LyraGroundingSummaryEventMap['lr-claim-select']['detail']>) =>
            this.onClaimSelect(id, e)}
        ></lr-grounding-summary>
      </section>
    `;
  }

  private renderToolTrace(
    id: string,
    toolTrace: readonly ToolTimelineEntry[],
  ): TemplateResult {
    return html`
      <section part="tool-trace-section">
        ${this.sectionHeading(this.localize('evaluationRunToolTraceHeading'))}
        <lr-tool-timeline .strings=${this.strings}
          ${ref(forwardApprovalRequests)}
          part="tool-trace"
          data-example-id=${id}
          .entries=${toolTrace}
          @lr-approval-decision-request=${(e: CustomEvent<LyraToolTimelineEventMap['lr-approval-decision-request']['detail']>) =>
            this.onToolApprovalDecide(id, e)}
          @lr-tool-activate=${(e: CustomEvent<ToolTimelineActivateDetail>) => this.onToolActivate(id, e)}
          @lr-tool-render-error=${(e: CustomEvent<ToolTimelineRenderErrorDetail>) =>
            this.onToolRenderError(id, e)}
          @lr-approval-open=${this.stopOwnedEvent}
          @lr-approval-close=${this.stopOwnedEvent}
        ></lr-tool-timeline>
      </section>
    `;
  }

  private renderExample(
    example: EvalExampleResult,
    id: string,
    status: AgentStatusPresentation,
    index: number,
    number: Intl.NumberFormat,
  ): TemplateResult {
    const kind = agentStatusKind(status);
    const message = agentStatusMessage(status);
    const expanded = this.expandedIds.has(id);
    const input = expanded ? readSafeContent(example, 'input') : undefined;
    const output = expanded ? readSafeContent(example, 'output') : undefined;
    const grounding = expanded ? readSafeGrounding(example) : undefined;
    const toolTrace = expanded ? readSafeToolTrace(example) : undefined;
    const failed = expanded
      && this.failedBranches.size > 0
      && exampleBranchesFrom(input!, output!, grounding, toolTrace).some((branch) => this.failedBranches.has(branch));
    return html`
      <lr-details .strings=${this.strings}
        part="example"
        data-status=${kind}
        .open=${expanded}
        @lr-show=${(e: LyraDetailsEventMap['lr-show']) => this.onExampleToggleRequest(id, true, e)}
        @lr-after-show=${this.stopOwnedEvent}
        @lr-hide=${(e: LyraDetailsEventMap['lr-hide']) => this.onExampleToggleRequest(id, false, e)}
        @lr-after-hide=${this.stopOwnedEvent}
        @lr-toggle=${(e: LyraDetailsEventMap['lr-toggle']) => this.onExampleToggle(id, e)}
      >
        <span slot="summary" part="example-summary">
          <span part="example-label">${this.exampleLabel(example, index, number)}</span>
          <lr-badge part="example-status" variant=${agentStatusVariant(status, ((Object.prototype.hasOwnProperty.call(AGENT_STATUS_VARIANTS, kind) ? AGENT_STATUS_VARIANTS[kind] : undefined) ?? 'neutral'))}>${this.statusText(status)}</lr-badge>
          ${message !== undefined ? html`<span part="example-status-message">${message}</span>` : nothing}
        </span>
        ${failed
          ? html`<p part="load-error">${this.localize('evaluationRunDetailsLoadError')}</p>`
          : nothing}
        ${expanded
          ? html`
              <section part="input-section">
                ${this.sectionHeading(this.localize('evaluationRunInputHeading'))}
                ${this.renderContent(input!, 'input')}
              </section>
              <section part="output-section">
                ${this.sectionHeading(this.localize('evaluationRunOutputHeading'))}
                ${this.renderContent(output!, 'output')}
              </section>
              ${grounding ? this.renderGrounding(id, example, grounding) : nothing}
              ${toolTrace ? this.renderToolTrace(id, toolTrace) : nothing}
            `
          : nothing}
      </lr-details>
    `;
  }

  override render(): TemplateResult {
    const validExamples: { example: EvalExampleResult; id: string; status: AgentStatusPresentation }[] = [];
    for (const example of this.normalizedExamples) {
      const id = readSafeExampleId(example);
      if (id === undefined) continue;
      validExamples.push({ example, id, status: readSafeExampleStatus(example) });
    }
    const configuredTotal = this.total != null
      ? finiteCount(this.total, validExamples.length)
      : validExamples.length;
    const resolvedTotal = Math.max(configuredTotal, validExamples.length);
    const counts: Partial<Record<AgentStatusKind, number>> = {};
    let completed = 0;
    for (const entry of validExamples) {
      const kind = agentStatusKind(entry.status);
      counts[kind] = (counts[kind] ?? 0) + 1;
      if (isAgentStatusTerminal(entry.status)) completed += 1;
    }
    const visibleLabel = this.label ?? this.localize('evaluationRunLabel');
    const headerLabel = overallSemanticLabel(this, visibleLabel);
    const number = getNumberFormat(this.effectiveLocale);
    const truncated = validExamples.length > MAX_RENDERED_EXAMPLES;
    this.currentlyTruncated = truncated;

    return html`
      <div
        part="base"
        role=${overallSemanticRole(this, 'region') ?? nothing}
        aria-label=${headerLabel ?? nothing}
      >
        ${this.loadNotice()}
        <div part="header">
          <span part="header-label">${visibleLabel}</span>
          <lr-progress-bar
            part="progress"
            .strings=${this.strings}
            value=${completed}
            max=${Math.max(resolvedTotal, 1)}
            with-value
            aria-label=${this.localize('evaluationRunProgressLabel')}
          ></lr-progress-bar>
          <span part="summary"
            >${this.localize('evaluationRunProgressSummary', undefined, {
              completed: number.format(completed),
              total: number.format(resolvedTotal),
            })}</span
          >
          <span part="counts">
            ${RUNNING_ERROR_KINDS.map((kind: CountKind) => {
              const count = counts[kind] ?? 0;
              if (count === 0) return nothing;
              const formattedCount = number.format(count);
              const badgeVariant: BadgeVariant = kind === 'running' ? 'brand' : 'danger';
              const text =
                kind === 'running'
                  ? this.localize('evaluationRunRunningCount', undefined, { count: formattedCount })
                  : this.localize('evaluationRunFailedCount', undefined, { count: formattedCount });
              return html`<lr-badge part="count" data-kind=${kind} variant=${badgeVariant}>${text}</lr-badge>`;
            })}
          </span>
        </div>
        ${validExamples.length === 0
          ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
          : html`<div part="examples">${repeat(
              validExamples.slice(0, MAX_RENDERED_EXAMPLES),
              (entry) => entry.id,
              (entry, index) => this.renderExample(entry.example, entry.id, entry.status, index, number),
            )}</div>`}
        ${truncated
          ? html`<p part="limit" role="note">${this.limitText(number)}</p>`
          : nothing}
      </div>
      <lr-live-region part="live-region" mode="polite"></lr-live-region>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-eval-run': LyraEvalRun;
  }
}
