import { LazyPartFailures, renderLoadError } from '../../../internal/lazy-part-failures.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { SlotTextObserver } from '../../../internal/slot-text-observer.js';
import { containShadowChildEvent } from '../../../internal/child-event-containment.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { spinnerIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { formatShortDuration } from '../../../internal/duration.js';
import { finiteRange } from '../../../internal/numbers.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { AGENT_STATUS_VARIANTS } from '../../../internal/agent-status-variants.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import type { AgentRun, AgentStatusKind, AgentStep, CancelEventDetail, RetryEventDetail } from '../../../ai/types.js';
import type { BadgeVariant } from '../../overlays/badge/badge.class.js';
import type { TaskItem, TaskStatus } from '../task-list/task-list.class.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { styles } from './agent-run.styles.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { agentStatusKind, agentStatusMessage } from '../agent-status-presentation.js';
import { isSemanticVariant as isBadgeVariant } from '../../../internal/semantic-variant.js';
import { agentStatusText } from '../../../internal/agent-status-text.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentRunCurrentStepLabel, LYRA_DEFAULT_agentRunStatusAnnounce, LYRA_DEFAULT_agentRunStatusCancelled, LYRA_DEFAULT_agentRunStatusCollecting, LYRA_DEFAULT_agentRunStatusDone, LYRA_DEFAULT_agentRunStatusIdle, LYRA_DEFAULT_agentRunStatusQueued, LYRA_DEFAULT_agentRunStatusWaitingApproval } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_agentRunStatusWaitingInput, LYRA_DEFAULT_cancel, LYRA_DEFAULT_collapse, LYRA_DEFAULT_copy, LYRA_DEFAULT_date, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_navigation, LYRA_DEFAULT_noData, LYRA_DEFAULT_open, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_select, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusRunning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Statuses for which the live elapsed-time ticker (and the built-in Cancel button) apply -- a
 *  run is still genuinely "going" while waiting on the user or an approval gate, not just while
 *  actively `running`. */
const TICKING_KINDS: ReadonlySet<string> = new Set(['running', 'collecting', 'waiting-input', 'waiting-approval']);

/** Terminal statuses for which a static (not live-ticking) duration applies, and for which the
 *  built-in Retry button becomes relevant (a subset -- see `canRetry`). */
const TERMINAL_KINDS: ReadonlySet<string> = new Set(['done', 'error', 'cancelled']);

/** Coarsens the broader `AgentStatusKind` down to `<lr-task-list>`'s own narrower `TaskStatus`
 *  vocabulary, for the default tasks-slot content only (see `defaultTaskItems()`). Both
 *  `waiting-*` kinds map to `'running'` -- still in progress from the plan's point of view, even
 *  though it isn't actively executing -- and `cancelled` maps to `'incomplete'`, a stopped
 *  step that neither succeeded nor failed. */
const STEP_TO_TASK_STATUS: ReadonlyMap<string, TaskStatus> = new Map<string, TaskStatus>([
  ['idle', 'pending'],
  ['running', 'running'],
  ['collecting', 'running'],
  ['waiting-input', 'running'],
  ['waiting-approval', 'running'],
  ['done', 'success'],
  ['error', 'error'],
  ['cancelled', 'incomplete'],
]);

function toTaskItem(step: AgentStep): TaskItem {
  const kind = agentStatusKind(step.status);
  return {
    id: typeof step.id === 'string' ? step.id : '',
    label: typeof step.label === 'string' ? step.label : '',
    status: STEP_TO_TASK_STATUS.get(kind) ?? 'pending',
    detail: agentStatusMessage(step.status),
  };
}

function ownString(record: Readonly<Record<string, string>>, key: string): string | undefined {
  const value = readOwnDataValue(record, key);
  return typeof value === 'string' ? value : undefined;
}

function runSteps(run: AgentRun | null): readonly AgentStep[] {
  if (!run || !Array.isArray(run.steps)) return [];
  const steps: AgentStep[] = [];
  for (let index = 0; index < run.steps.length; index += 1) {
    const entry = run.steps[index];
    if (!isSafeNonArrayObject(entry)) continue;
    steps.push(entry as unknown as AgentStep);
  }
  return steps;
}

export interface AgentRunMetric {
  id: string;
  label: string;
  /** Strings retain their authored presentation; numbers and integer counts use the effective locale. */
  value: string | number | bigint;
  /** Intl options for a numeric value. Invalid options fall back to default number formatting. */
  format?: Intl.NumberFormatOptions;
  /** Tone of the value. `primary` renders as `brand`. */
  variant?: BadgeVariant;
}

/** Visual chrome for `<lr-agent-run>`'s root — the library's shared container-frame vocabulary. */
export type AgentRunAppearance = LyraFrame;

/** `detail` for `lr-run-cancel`. */
export interface AgentRunCancelDetail extends CancelEventDetail {
  runId: string;
}

/** `detail` for `lr-run-retry`. */
export interface AgentRunRetryDetail extends RetryEventDetail {
  runId: string;
}

export interface LyraAgentRunEventMap {
  'lr-run-cancel': CustomEvent<AgentRunCancelDetail>;
  'lr-run-retry': CustomEvent<AgentRunRetryDetail>;
}

/**
 * `<lr-agent-run>` — the top-level shell for one `AgentRun`: lifecycle-status badge, elapsed
 * time, current step, model/cost summary, and built-in Cancel/Retry controls in a header, plus
 * four named composition slots (`tasks`/`tools`/`reasoning`/`output`) for the run's actual
 * content. This is deliberately a SHELL, not a new step-rendering surface — every piece of
 * per-step or per-invocation rendering routes through an existing primitive:
 *
 * - **Elapsed time**: composes `<lr-generation-metrics>` (`status`/`started-at`, its own built-in
 *   Stop button hidden via `without-stop` since this component renders its own Cancel/Retry
 *   pair instead) for the *live, ticking* readout while the run is genuinely in progress
 *   (`running`/`collecting`/`waiting-input`/`waiting-approval`). `<lr-stream-status>` doesn't fit:
 *   its `phase` vocabulary
 *   (`idle`/`connecting`/`streaming`/`stalled`) models transport/connection health, not an agent
 *   run's nine built-in lifecycle statuses (plus application-defined extensions), and it exposes no elapsed-time readout at all — exactly the
 *   distinction `<lr-generation-metrics>`'s own class doc already draws between the two. Once the
 *   run reaches a terminal state (`done`/`error`/`cancelled`) with both a `startedAt` and an
 *   `endedAt`, this component instead renders a small locally-formatted static duration
 *   (`endedAt - startedAt`): `<lr-generation-metrics>`'s `status="complete"` semantics only
 *   ever freeze at whatever it last computed *live*, so mounting it directly against a completed
 *   run loaded from history (e.g. `startedAt` yesterday, `endedAt` five minutes later, loaded
 *   today) would either show a stale zero or the wrong multi-hour span — it has no way to render a
 *   fixed historical span on demand. That static fallback reuses the side-effect-free duration
 *   value model shared by the run/tool surfaces while retaining this component's own localized
 *   message interpolation.
 * - **Model + cost summary**: composes `<lr-usage-badge>`, fed `run.costEstimate` (formatted via
 *   `formatCost`, or a plain `Intl.NumberFormat` by default — this library never assumes a
 *   currency, see `<lr-format-number>`'s own explicit `currency` prop) as its `cost-text`.
 *   `run.model` (a plain string with no analogous `<lr-usage-badge>` property) renders alongside
 *   as plain text.
 * - **Current step**: a single-line summary of whichever `run.steps` entry currently has
 *   `status.kind === 'running'` (the last such entry, if more than one) — a plain text line, not a
 *   list, so it doesn't duplicate `<lr-task-list>`'s own per-item rendering.
 * - **Tasks slot default content**: when the host doesn't slot anything into `tasks` and
 *   `run.steps` is non-empty, this component's own `<slot>` fallback renders a `<lr-task-list>`
 *   populated by mapping every `AgentStep` to a `TaskItem` (see `toTaskItem()`) — a plain data
 *   adapter between the two existing shapes. Cancelled steps render as incomplete, with a neutral
 *   icon and a polite status-change announcement; errors remain failures.
 * - **Status badge**: composes `<lr-badge>`. **Empty state**: composes `<lr-empty>` when `run` is
 *   `null`.
 *
 * `tools`/`reasoning`/`output` are plain named slots with no default content — entirely the
 * host's own composition (typically `<lr-tool-call-chip>`/`<lr-tool-result-view>` rows,
 * reasoning/streaming text, and final output respectively). An `actions` slot adds extra header
 * controls alongside the built-in Cancel/Retry pair. The `header` and `summary` slots replace the
 * built-in lifecycle header and model/usage/metrics summary respectively. `statusLabels` and
 * `statusVariants` make application-defined lifecycle kinds first-class, while `metrics` renders
 * arbitrary labeled values such as prompt and completion token counts.
 *
 * Unless `without-cancel` is set, the built-in Cancel button renders while the run's status is one
 * of `TICKING_KINDS` (still genuinely in progress); unless `without-retry` is set, Retry renders
 * while the status is `error` or `cancelled`. Clicking either fires `lr-run-cancel`/`lr-run-retry` with
 * `CancelEventDetail`/`RetryEventDetail` from `src/ai/types.ts` — this component never cancels or
 * retries anything itself, it only requests. `RetryEventDetail.attempt` is a 1-based counter
 * local to this component, incremented on every `lr-run-retry` click and reset to `0` whenever
 * `run.id` changes (a genuinely new run replacing the old one, as opposed to the same run's status
 * merely updating in place).
 *
 * Lifecycle transitions into an attention-needing or terminal state (`waiting-input`,
 * `waiting-approval`, `done`, `error`, `cancelled`) are announced through an internal
 * `<lr-live-region>`, mirroring `<lr-stream-status>`'s own stall/recover announcements —
 * `running`/`idle` transitions are frequent and not independently actionable, so they stay
 * silent, and whatever status a freshly-assigned `run` (a new `run.id`) happens to already carry
 * is never itself treated as an eventful transition, only a later in-place change is.
 *
 * Public collection and status-map properties take bounded, clone-owned readonly snapshots.
 * Create and reassign a new array or record after changes; mutating the assigned value does not
 * update the view.
 *
 * @customElement lr-agent-run
 * @slot tasks - Task/plan content. Falls back to a `<lr-task-list>` built from `run.steps` when
 *   nothing is slotted and `run.steps` is non-empty.
 * @slot header - Replaces the built-in lifecycle header and its built-in actions.
 * @slot summary - Replaces the built-in model, usage, and metrics summary.
 * @slot tools - Tool-call content (e.g. `<lr-tool-call-chip>`/`<lr-tool-result-view>` rows). No
 *   default content.
 * @slot reasoning - Reasoning/thinking content. No default content.
 * @slot output - The run's final output content. No default content.
 * @slot actions - Extra header actions alongside the built-in Cancel/Retry buttons.
 * @event lr-run-cancel - The built-in Cancel button was activated. `detail: { runId }`.
 * @event lr-run-retry - The built-in Retry button was activated. `detail: { runId, attempt }`
 *   (`attempt` is a 1-based counter reset per `run.id`).
 * @csspart base - The root container.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart empty - The `<lr-empty>` shown when `run` is `null`.
 * @csspart header - The header row wrapping status, elapsed time, current step, summary, and actions.
 * @csspart status - Wrapper around the status badge and optional status message.
 * @csspart status-badge - The resolved `<lr-badge>` lifecycle-status pill.
 * @csspart status-message - `run.status.message`, when set.
 * @csspart elapsed - The composed `<lr-generation-metrics>`, only rendered while the run is
 *   actively ticking (see the class doc).
 * @csspart elapsed-time - Forwarded from the composed `<lr-generation-metrics>`'s own `elapsed` part.
 * @csspart elapsed-static - The static formatted duration for a terminal run with both
 *   `startedAt` and `endedAt`.
 * @csspart current-step - Wrapper around the current-step icon and label. Only rendered while a
 *   step has `status.kind === 'running'`.
 * @csspart current-step-icon - The spinning current-step icon.
 * @csspart current-step-label - The current step's `label` text.
 * @csspart summary - Wrapper around the `summary` slot or the built-in model text, composed
 *   `<lr-usage-badge>`, and `metrics`. Hidden while `run.model`, a valid `run.costEstimate`,
 *   `metrics`, and the `summary` slot are all absent.
 * @csspart model - `run.model`, when set.
 * @csspart usage - The composed `<lr-usage-badge>`.
 * @csspart cost - Forwarded from the composed `<lr-usage-badge>`'s own `cost` part.
 * @csspart metric - One arbitrary metric in the built-in summary.
 * @csspart metric-label - The metric's label.
 * @csspart metric-value - The metric's value.
 * @csspart actions - Wrapper around the `actions` slot and the built-in Cancel/Retry buttons.
 * @csspart cancel-button - The built-in Cancel button. Only rendered while cancelable (see the
 *   class doc).
 * @csspart retry-button - The built-in Retry button. Only rendered while retryable.
 * @csspart body - Wrapper around the four composition slots.
 * @csspart tasks - The `tasks` slot.
 * @csspart tools - The `tools` slot.
 * @csspart reasoning - The `reasoning` slot.
 * @csspart output - The `output` slot.
 * @cssprop [--lr-agent-run-spin=var(--lr-duration-ambient) linear] - Current-step icon spin animation.
 * @cssprop [--lr-agent-run-metric-brand-color=var(--lr-color-brand)] - Brand metric value.
 * @cssprop [--lr-agent-run-metric-danger-color=var(--lr-color-danger)] - Danger metric value.
 * @cssprop [--lr-agent-run-metric-success-color=var(--lr-color-success)] - Success metric value.
 * @cssprop [--lr-agent-run-metric-warning-color=var(--lr-color-warning)] - Warning metric value.
 * @cssprop [--lr-agent-run-compact-padding=var(--lr-space-s)] - `[part="base"]` padding while
 *   `size` is `s` or smaller.
 * @cssprop [--lr-agent-run-compact-gap=var(--lr-space-s)] - Gap between `[part="base"]`'s header
 *   and body while `size` is `s` or smaller.
 * @cssprop [--lr-agent-run-bg=var(--lr-color-surface)] - Fill of the outer card
 *   (`[part="base"]`) while `frame="card"`. `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-agent-run-border-color=var(--lr-color-border-subtle)] - Colour of the outer card's
 *   border.
 * @cssprop [--lr-agent-run-radius=var(--lr-radius)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 4.1.0
 */
export class LyraAgentRun extends LyraElement<LyraAgentRunEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    agentRunCurrentStepLabel: LYRA_DEFAULT_agentRunCurrentStepLabel,
    agentRunStatusAnnounce: LYRA_DEFAULT_agentRunStatusAnnounce,
    agentRunStatusCancelled: LYRA_DEFAULT_agentRunStatusCancelled,
    agentRunStatusCollecting: LYRA_DEFAULT_agentRunStatusCollecting,
    agentRunStatusDone: LYRA_DEFAULT_agentRunStatusDone,
    agentRunStatusIdle: LYRA_DEFAULT_agentRunStatusIdle,
    agentRunStatusQueued: LYRA_DEFAULT_agentRunStatusQueued,
    agentRunStatusWaitingApproval: LYRA_DEFAULT_agentRunStatusWaitingApproval,
    agentRunStatusWaitingInput: LYRA_DEFAULT_agentRunStatusWaitingInput,
    cancel: LYRA_DEFAULT_cancel,
    collapse: LYRA_DEFAULT_collapse,
    copy: LYRA_DEFAULT_copy,
    date: LYRA_DEFAULT_date,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    navigation: LYRA_DEFAULT_navigation,
    noData: LYRA_DEFAULT_noData,
    open: LYRA_DEFAULT_open,
    retry: LYRA_DEFAULT_retry,
    search: LYRA_DEFAULT_search,
    select: LYRA_DEFAULT_select,
    statusError: LYRA_DEFAULT_statusError,
    statusRunning: LYRA_DEFAULT_statusRunning,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'run',
    'statusLabels',
    'statusVariants',
    'metrics',
  ]);

  static override styles = [LyraElement.styles, srOnly, agentActionButtonStyles, styles];

  /** The run to display. Controlled and never mutated by this component -- pass a new object to
   *  update it. `null` renders the shared `<lr-empty>` `noData` state. A runtime summary record
   *  without `steps` renders an empty task slot, and a step without a status renders as pending. */
  @property({ attribute: false }) run: AgentRun | null = null;

  /** Overrides the default plain `Intl.NumberFormat` rendering of `run.costEstimate` fed to the
   *  composed `<lr-usage-badge>`'s `cost-text` -- e.g. to add a currency symbol/code, which this
   *  library never assumes on a host's behalf. A formatter that throws, or returns
   *  `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatCost?: (cost: number) => string;

  /** Clone-owned label overrides keyed by lifecycle kind (built-in or application-defined);
   *  omitted or empty entries fall back to Lyra's localized label. Reassign a new record after
   *  changes. */
  @property({ attribute: false }) statusLabels: Readonly<Record<string, string>> = {};

  /** Clone-owned badge variants for application-defined lifecycle kinds. Unknown kinds default to
   *  `neutral`. Reassign a new record after changes. */
  @property({ attribute: false }) statusVariants: Readonly<Record<string, BadgeVariant>> = {};

  /** Additional run metrics such as prompt/completion token counts. Empty/blank ids are omitted
   *  and duplicates normalize first-wins before summary visibility and rendering. */
  @property({ attribute: false }) metrics: readonly AgentRunMetric[] = [];

  private static readonly metricIdentity = (metric: AgentRunMetric): string => metric.id;

  private get normalizedMetrics(): readonly AgentRunMetric[] {
    return Array.isArray(this.metrics)
      ? firstByIdentityMemo(this.metrics, LyraAgentRun.metricIdentity)
      : [];
  }

  /** Suppresses the built-in Cancel button, which otherwise renders while the run's own status is
   *  cancelable (`running`/`collecting`/`waiting-input`/`waiting-approval`). Set it for a read-only
   *  viewer. */
  @property({ type: Boolean, attribute: 'without-cancel' }) withoutCancel = false;

  /** Suppresses the built-in Retry button, which otherwise renders while the run's own status is
   *  retryable (`error`/`cancelled`). */
  @property({ type: Boolean, attribute: 'without-retry' }) withoutRetry = false;

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the root padding
   * and header/body gap for dense contexts (a run rendered as a row in a list, a side panel); `m`
   * (the default) and larger keep the full card padding. Purely a density knob: the border and
   * background stay, so use `frame="plain"` instead to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled, padded box. `'plain'` removes the border, background, padding and
   *  corner radius, so a run nested inside a host container that already draws a border doesn't
   *  double it. `plain` wins over the dense `size` tier when both are set (nothing left to tighten). The
   *  built-in Cancel/Retry buttons draw their own border/background and stay visibly interactive
   *  either way.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  private get safeRun(): AgentRun | null {
    return isSafeNonArrayObject(this.run) ? (this.run as AgentRun) : null;
  }

  private retryAttempt = 0;
  @state() private hasHeaderSlot = false;
  @state() private hasSummarySlot = false;
  @state() private hasActionsSlot = false;
  @state() private hasBodySlot = false;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;

  // Both read (for this update's decisions) then overwritten (at the end of `updated()`) --
  // `willUpdate()` needs the *previous* run id to decide whether to reset `retryAttempt`, and
  // `updated()` needs both the previous id and the previous status kind to decide whether this
  // update is a genuine in-place transition worth announcing. See `handleRunChange()`.
  private previousRunId?: string;
  private previousStatusKind?: AgentStatusKind;

  private syncSlotPresence(): void {
    this.hasHeaderSlot = hasSlotContent(this, 'header');
    this.hasSummarySlot = hasSlotContent(this, 'summary');
    this.hasActionsSlot = hasSlotContent(this, 'actions');
    this.hasBodySlot = this.computeHasBodySlot();
  }

  constructor() {
    super();
    new SlotTextObserver(
      this, ['header', 'summary', 'actions', 'tasks', 'tools', 'reasoning', 'output'], () => this.syncSlotPresence(),
    );
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.seedFirstRenderState(() => {
      this.syncSlotPresence();
      this.requestUpdate();
    });
    if (changed.has('run')) {
      const run = this.safeRun;
      if (this.hasUpdated && !changed.get('run') && run) this.syncSlotPresence();
      if (run?.id !== this.previousRunId) this.retryAttempt = 0;
      this.updateTaskItems(runSteps(run));
    }
    this.focusWasInside = captureComposedFocusRepair(this, this) !== null;
  }

  private focusWasInside = false;

  private onHeaderSlotChange = (): void => {
    this.syncSlotPresence();
  };

  private onSummarySlotChange = (): void => {
    this.hasSummarySlot = hasSlotContent(this, 'summary');
  };

  private onActionsSlotChange = (): void => {
    this.hasActionsSlot = hasSlotContent(this, 'actions');
  };

  private computeHasBodySlot(): boolean {
    return hasSlotContent(this, 'tasks') ||
      hasSlotContent(this, 'tools') ||
      hasSlotContent(this, 'reasoning') ||
      hasSlotContent(this, 'output');
  }

  private onBodySlotChange = (): void => {
    this.hasBodySlot = this.computeHasBodySlot();
  };

  private readonly loadAnnouncements = new AnnouncementSinkController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.loadAnnouncements, () => this.localize('agentQuestionFormLoadFailed'));

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    void this.lazyParts.children('agent-run');
    if (this.focusWasInside) {
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[part="cancel-button"], [part="retry-button"]'));
    }
    if (changed.has('run')) this.handleRunChange();
  }

  private handleRunChange(): void {
    const runId = this.safeRun?.id;
    const kind = this.runKind;
    const isFreshRun = runId !== this.previousRunId;
    if (!isFreshRun && kind !== undefined && kind !== this.previousStatusKind && this.isAttentionKind(kind)) {
      this.announceStatus(kind);
    }
    this.previousRunId = runId;
    this.previousStatusKind = kind;
  }

  private isAttentionKind(kind: AgentStatusKind): boolean {
    return kind === 'waiting-input' || kind === 'waiting-approval' || TERMINAL_KINDS.has(kind);
  }

  private announceStatus(kind: AgentStatusKind): void {
    announceVia(
      this.liveRegion,
      this.loadAnnouncements,
      this.localize('agentRunStatusAnnounce', undefined, { status: this.statusLabel(kind) }),
      kind === 'error' || kind === 'waiting-input' || kind === 'waiting-approval' ? 'assertive' : 'polite',
    );
  }

  private statusLabel(kind: AgentStatusKind): string {
    return ownString(this.statusLabels, kind) || agentStatusText(this.localize.bind(this), kind);
  }

  private get runKind(): AgentStatusKind | undefined {
    const run = this.safeRun;
    return run ? agentStatusKind(run.status) : undefined;
  }

  private get currentStep(): AgentStep | undefined {
    const steps = runSteps(this.safeRun);
    for (let i = steps.length - 1; i >= 0; i--) {
      if (agentStatusKind(steps[i]!.status) === 'running') return steps[i];
    }
    return undefined;
  }

  private get isTicking(): boolean {
    const kind = this.runKind;
    return kind !== undefined && TICKING_KINDS.has(kind) && Number.isFinite(this.safeRun?.startedAt);
  }

  /** The static formatted duration for a terminal run with both `startedAt` and `endedAt` --
   *  `undefined` while ticking, not yet terminal, or missing either timestamp (see the class
   *  doc's "elapsed time" section for why a terminal run doesn't reuse the live ticker). */
  private get staticElapsedText(): string | undefined {
    const run = this.safeRun;
    if (!run || !TERMINAL_KINDS.has(agentStatusKind(run.status))) return undefined;
    const startedAt = run.startedAt;
    const endedAt = run.endedAt;
    if (startedAt == null || endedAt == null || !Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
      return undefined;
    }
    const elapsed = endedAt - startedAt;
    if (!Number.isFinite(elapsed)) return undefined;
    return formatShortDuration(this.localize.bind(this), this.effectiveLocale, elapsed);
  }

  private metricText({ value, format }: AgentRunMetric): string {
    if (value == null) return '';
    if (typeof value === 'number' && !Number.isFinite(value)) return this.localize('noData');
    if (typeof value !== 'bigint' && typeof value !== 'number') return String(value);
    const normalized = typeof value === 'number' ? value + 0 : value;
    if (format) {
      try { return getNumberFormat(this.effectiveLocale, format).format(normalized); }
      catch { /* Invalid caller options use the default locale format. */ }
    }
    return getNumberFormat(this.effectiveLocale).format(normalized);
  }

  private get costText(): string {
    const cost = this.safeRun?.costEstimate;
    if (cost == null || !Number.isFinite(cost)) return '';
    const value = finiteRange(cost, cost, 0);
    const locale = this.effectiveLocale;
    // Widens below 0.0001 so a real but tiny cost never reads as `0`.
    return callerFormattedText(this.formatCost, [value], () =>
      formatChartValue(value, locale, getNumberFormat(locale, { maximumFractionDigits: 4 }), 4));
  }

  private get canCancel(): boolean {
    const kind = this.runKind;
    return !this.withoutCancel && kind !== undefined && TICKING_KINDS.has(kind);
  }

  private get canRetry(): boolean {
    const kind = this.runKind;
    return !this.withoutRetry && (kind === 'error' || kind === 'cancelled');
  }

  private taskItemsCache: TaskItem[] = [];

  private updateTaskItems(steps: readonly AgentStep[]): void {
    const next = steps.map(toTaskItem);
    const previous = this.taskItemsCache;
    const same = next.length === previous.length && next.every((item, index) => {
      const old = previous[index]!;
      return item.id === old.id && item.label === old.label && item.status === old.status && item.detail === old.detail;
    });
    if (!same) this.taskItemsCache = next;
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    for (const type of ['lr-toggle', 'lr-toggle-request']) root.addEventListener(type, containShadowChildEvent);
    return root;
  }

  private onRunAction(event: Event, run: AgentRun, runId: string, retry: boolean): void {
    if (!(event.currentTarget as HTMLButtonElement).isConnected ||
      this.safeRun !== run || run.id !== runId) return;
    if (retry) {
      if (this.canRetry) this.emit('lr-run-retry', { runId, attempt: ++this.retryAttempt });
    } else if (this.canCancel) {
      this.emit('lr-run-cancel', { runId });
    }
  }

  override render(): TemplateResult {
    const run = this.safeRun;
    if (!run) {
      return html`<div part="base">${renderLoadError(this.lazyParts)}<lr-empty part="empty" tabindex="-1" heading=${this.localize('noData')}></lr-empty></div>`;
    }

    const runId = run.id;
    const kind = agentStatusKind(run.status);
    const message = agentStatusMessage(run.status);
    const step = this.currentStep;
    const ticking = this.isTicking;
    const staticElapsed = this.staticElapsedText;
    const cost = this.costText;
    const metrics = this.normalizedMetrics;
    const steps = runSteps(run);
    const hasSummary = !!run.model || cost !== '' || metrics.length > 0;
    const overrideVariant = ownString(this.statusVariants, kind);
    const statusVariant: BadgeVariant =
      (isBadgeVariant(overrideVariant) ? overrideVariant : undefined) ??
      (Object.hasOwn(AGENT_STATUS_VARIANTS, kind) ? AGENT_STATUS_VARIANTS[kind] : undefined) ??
      'neutral';

    return html`
      <div part="base">
        ${renderLoadError(this.lazyParts)}
        <div part="header">
          <slot name="header" @slotchange=${this.onHeaderSlotChange}></slot>
          ${!this.hasHeaderSlot
            ? html`
                <div part="status" tabindex="-1">
                  <lr-badge
                    part="status-badge"
                    variant=${statusVariant}
                    >${this.statusLabel(kind)}</lr-badge
                  >
                  ${message ? html`<span part="status-message">${message}</span>` : nothing}
                </div>
                ${ticking
                  ? html`<lr-generation-metrics .strings=${this.strings}
                      part="elapsed"
                      exportparts="elapsed:elapsed-time"
                      status="running"
                      .startedAt=${run.startedAt}
                      .withoutStop=${true}
                    ></lr-generation-metrics>`
                  : staticElapsed
                    ? html`<span part="elapsed-static">${staticElapsed}</span>`
                    : nothing}
                ${step
                  ? html`
                      <div part="current-step">
                        <span part="current-step-icon" aria-hidden="true">${spinnerIcon()}</span>
                        <span class="sr-only">${this.localize('agentRunCurrentStepLabel')}</span>
                        <span part="current-step-label">${step.label}</span>
                      </div>
                    `
                  : nothing}
                <div part="summary" ?hidden=${!hasSummary && !this.renderSlotPresence(this.hasSummarySlot)}>
                      <slot name="summary" @slotchange=${this.onSummarySlotChange}></slot>
                      ${!this.hasSummarySlot
                        ? html`
                            ${run.model ? html`<span part="model">${run.model}</span>` : nothing}
                            ${cost !== ''
                              ? html`<lr-usage-badge .strings=${this.strings} part="usage" exportparts="cost:cost" cost-text=${cost}></lr-usage-badge>`
                              : nothing}
                            ${metrics.map(
                              (metric) => html`<span part="metric" data-metric-id=${metric.id}>
                                <span part="metric-label">${metric.label}</span>
                                <span part="metric-value" data-variant=${metric.variant ?? nothing}>${this.metricText(metric)}</span>
                              </span>`,
                            )}
                          `
                        : nothing}
                    </div>
                <div part="actions" ?hidden=${!this.renderSlotPresence(this.hasActionsSlot) && !this.canCancel && !this.canRetry}>
                  <slot name="actions" @slotchange=${this.onActionsSlotChange}></slot>
                  ${this.canCancel
                    ? html`<button part="cancel-button" data-agent-action="neutral" type="button" @click=${(event: Event) => this.onRunAction(event, run, runId, false)}>
                        ${this.localize('cancel')}
                      </button>`
                    : nothing}
                  ${this.canRetry
                    ? html`<button part="retry-button" data-agent-action="neutral" type="button" @click=${(event: Event) => this.onRunAction(event, run, runId, true)}>
                        ${this.localize('retry')}
                      </button>`
                    : nothing}
                </div>
              `
            : nothing}
        </div>
        <div part="body" ?hidden=${steps.length === 0 && !this.renderSlotPresence(this.hasBodySlot)}>
          <slot part="tasks" name="tasks" @slotchange=${this.onBodySlotChange}
            >${steps.length > 0
              ? html`<lr-task-list .strings=${this.strings} .items=${this.taskItemsCache}></lr-task-list>`
              : nothing}</slot
          >
          <slot part="tools" name="tools" @slotchange=${this.onBodySlotChange}></slot>
          <slot part="reasoning" name="reasoning" @slotchange=${this.onBodySlotChange}></slot>
          <slot part="output" name="output" @slotchange=${this.onBodySlotChange}></slot>
        </div>
        <lr-live-region></lr-live-region>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-agent-run': LyraAgentRun;
  }
}
