export type {} from '../../overlays/badge/badge.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import type { AgentStatusKind } from '../../../ai/types.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { finiteRange } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { normalizeLabel, labelWithVisibleText } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AGENT_STATUS_VARIANTS } from '../../../internal/agent-status-variants.js';
import { firstByIdentity } from '../../../internal/collection-identity.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { agentStatusText } from '../../../internal/agent-status-text.js';
import { agentStatusKind } from '../agent-status-presentation.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { styles } from './subagent-panel.styles.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import type { AgentRunActivateDetail } from '../run-events.js';
import { optionalStringConverter } from '../../../internal/converters.js';
import { closeIcon } from '../../../internal/icons.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentRunStatusCancelled, LYRA_DEFAULT_agentRunStatusCollecting, LYRA_DEFAULT_agentRunStatusDone, LYRA_DEFAULT_agentRunStatusIdle, LYRA_DEFAULT_agentRunStatusQueued, LYRA_DEFAULT_agentRunStatusWaitingApproval, LYRA_DEFAULT_subagentPanelCancelRun, LYRA_DEFAULT_subagentPanelEmpty, LYRA_DEFAULT_subagentPanelLabel, LYRA_DEFAULT_subagentPanelLimit, LYRA_DEFAULT_subagentPanelLimitAllOmitted, LYRA_DEFAULT_subagentPanelRetry, LYRA_DEFAULT_subagentPanelRetryRun } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentRunStatusWaitingInput, LYRA_DEFAULT_progress, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusRunning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface SubagentRun {
  readonly id: string;
  readonly parentId?: string;
  readonly label: string;
  readonly status: AgentStatusKind;
  readonly task?: string;
  readonly model?: string;
  /** Completion ratio in the inclusive 0..1 range. */
  readonly progressRatio?: number;
  readonly startedAt?: number;
  readonly endedAt?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
/** A read-only hierarchy entry. A safe href makes the label a native link. */
export interface SubagentNavigationRun extends Pick<SubagentRun, 'id' | 'parentId' | 'label' | 'task' | 'model' | 'progressRatio'> {
  readonly status?: AgentStatusKind;
  readonly href?: string;
  readonly target?: string;
  readonly rel?: string;
  readonly detail?: string;
}

export interface LyraSubagentPanelEventMap {
  'lr-run-activate': CustomEvent<LyraEventDetailSnapshot<AgentRunActivateDetail<SubagentRun>>>;
  'lr-run-cancel': CustomEvent<LyraEventDetailSnapshot<{ runId: string }>>;
  'lr-run-retry': CustomEvent<LyraEventDetailSnapshot<{ runId: string; attempt?: number }>>;
}

const ACTIVE = new Set<AgentStatusKind>(['queued', 'running', 'collecting', 'waiting-input', 'waiting-approval']);
const MAX_RENDERED_RUNS = 500;
const MAX_VISUAL_INDENT_DEPTH = 12;

interface SubagentRow<T extends SubagentNavigationRun = SubagentRun> {
  run: T;
  depth: number;
  posInSet: number;
  setSize: number;
}

interface OrderedRuns<T extends SubagentNavigationRun> {
  rows: SubagentRow<T>[];
  roots: T[];
  byParent: Map<string, T[]>;
  truncated: boolean;
}

/**
 * `<lr-subagent-panel>` — a controlled hierarchy of nested agent runs with lifecycle status,
 * task/model context, progress, selection, cancellation, and retry intents. Runs with empty ids
 * are omitted and later duplicate ids are ignored before hierarchy, focus, counts, and events.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-subagent-panel
 * @event lr-run-activate - A complete subagent run was activated. `detail: { runId, run }`.
 * @event lr-run-cancel - Cancellation was requested for an active run. `detail: { runId }`.
 * @event lr-run-retry - Retry was requested for an errored/cancelled run. `detail: { runId, attempt }`.
 * @csspart base - The named subagent region.
 * @csspart list - Hierarchical run list.
 * @csspart run - One run.
 * @csspart run-selected - The selected run.
 * @csspart run-row - Run content and actions.
 * @csspart run-trigger - Run selection action.
 * @csspart run-link - Native navigation link for a read-only run.
 * @csspart detail - Caller-supplied text or rendered navigation row detail.
 * @csspart label - Run label.
 * @csspart status - Lifecycle status badge.
 * @csspart task - Caller-supplied task text.
 * @csspart model - Caller-supplied model id.
 * @csspart progress - Progress indicator.
 * @csspart actions - Run actions.
 * @csspart cancel - Cancellation action.
 * @csspart retry - Retry action.
 * @csspart limit - Resource-ceiling status shown when additional runs are omitted.
 * @csspart empty - The empty state.
 * @cssprop [--lr-subagent-panel-selected-border-color=var(--lr-color-brand)] - Selected run border; under
 *   `frame="plain"` it paints the selected row's inline-start rule instead.
 * @cssprop [--lr-subagent-panel-progress-track=var(--lr-color-border)] - Progress track.
 * @cssprop [--lr-subagent-panel-progress-fill=var(--lr-color-brand)] - Progress fill.
 * @cssprop [--lr-subagent-panel-compact-trigger-padding=var(--lr-space-2xs) var(--lr-space-s)] -
 *   `[part="run-trigger"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-subagent-panel-compact-trigger-gap=var(--lr-space-2xs)] - Gap between
 *   `[part="run-trigger"]`'s label/status/task/model/progress while `size` is `s` or smaller.
 * @cssprop [--lr-subagent-panel-compact-font-size=var(--lr-font-size-2xs)] - `[part="task"]`/
 *   `[part="model"]` font size while `size` is `s` or smaller.
 * @cssprop [--lr-subagent-panel-compact-action-padding=var(--lr-space-2xs)] - `[part="cancel"]`/
 *   `[part="retry"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-subagent-panel-bg=var(--lr-color-surface)] - Resting fill of each run
 *   row's trigger and action buttons. Hover and press follow
 *   `--lr-subagent-panel-hover-bg`, so retune both together.
 * @cssprop [--lr-subagent-panel-hover-bg=var(--lr-color-surface-raised)] - Hovered fill of
 *   each run row's trigger and action buttons. The pressed fill is this value mixed a further
 *   `--lr-color-mix-active` toward `--lr-color-mix-partner`, so retuning hover carries the press
 *   with it.
 * @cssprop [--lr-subagent-panel-border-color=var(--lr-color-border)] - Colour of each run row's
 *   border and of its action divider. A selected row still uses
 *   `--lr-subagent-panel-selected-border-color`.
 * @cssprop [--lr-subagent-panel-radius=var(--lr-radius)] - Corner radius of each run row.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 7.0.0
 */
export class LyraSubagentPanel extends LyraElement<LyraSubagentPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentRunStatusCancelled: LYRA_DEFAULT_agentRunStatusCancelled,
    agentRunStatusCollecting: LYRA_DEFAULT_agentRunStatusCollecting,
    agentRunStatusDone: LYRA_DEFAULT_agentRunStatusDone,
    agentRunStatusIdle: LYRA_DEFAULT_agentRunStatusIdle,
    agentRunStatusQueued: LYRA_DEFAULT_agentRunStatusQueued,
    agentRunStatusWaitingApproval: LYRA_DEFAULT_agentRunStatusWaitingApproval,
    agentRunStatusWaitingInput: LYRA_DEFAULT_agentRunStatusWaitingInput,
    progress: LYRA_DEFAULT_progress,
    statusError: LYRA_DEFAULT_statusError,
    statusRunning: LYRA_DEFAULT_statusRunning,
    subagentPanelCancelRun: LYRA_DEFAULT_subagentPanelCancelRun,
    subagentPanelEmpty: LYRA_DEFAULT_subagentPanelEmpty,
    subagentPanelLabel: LYRA_DEFAULT_subagentPanelLabel,
    subagentPanelLimit: LYRA_DEFAULT_subagentPanelLimit,
    subagentPanelLimitAllOmitted: LYRA_DEFAULT_subagentPanelLimitAllOmitted,
    subagentPanelRetry: LYRA_DEFAULT_subagentPanelRetry,
    subagentPanelRetryRun: LYRA_DEFAULT_subagentPanelRetryRun,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['runs', 'navigationRuns']);

  static override styles = [LyraElement.styles, styles, agentActionButtonStyles];

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-run-activate',
    'lr-run-cancel',
    'lr-run-retry',
  ]);

  /** Subagent runs shown as a tree; `parentId` links a run to its parent. */
  @property({ attribute: false }) runs: readonly SubagentRun[] = [];
  /** Read-only nested list of runs. A safe href links the run label. Null shows the interactive runs tree. */
  @property({ attribute: false }) navigationRuns: readonly SubagentNavigationRun[] | null = null;
  /** Renders the detail for a navigation row. Returning undefined uses the run's plain detail text. */
  @property({ attribute: false })
  navigationDetailRenderer?: (run: SubagentNavigationRun) => TemplateResult | undefined;
  /** Id of the selected run; `null` selects none. */
  @property({ attribute: 'selected-run-id' }) selectedRunId: string | null = null;
  /** Optional accessible-name override for the interactive tree or read-only list. Omission localizes the
   *  default; any supplied string, including `''`, is rendered verbatim. */
  @property({ converter: optionalStringConverter }) label?: string;

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens run-row
   * padding/gaps and shrinks the task/model text -- same convention as
   * `lr-task-list`/`lr-stack-trace`/`lr-thinking-panel`/`lr-terminal`'s `size`. `m` (the default)
   * and larger keep the full padding. Purely a density knob: each row's own border stays, so use
   * `frame="plain"` instead to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome for each run row, in the library's shared container-frame vocabulary. `'card'`
   *  (the default) keeps each row's own border/radius; `'plain'` drops it, for a transcript or
   *  message-bubble context that already draws its own border around a nested
   *  `<lr-subagent-panel>` and would otherwise double it. The selected run keeps an inline-start
   *  rule in `--lr-subagent-panel-selected-border-color` so the selection stays visible.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Keeps each run's label or link on one line and ends it with an ellipsis when it does not fit.
   *  The full label stays in the accessible name, and a cut label shows it as a `title` under the
   *  pointer. Off by default, so a long label wraps. */
  @property({ type: Boolean, reflect: true }) truncate = false;

  /** Roving-tabindex focus target. `null` defaults the first rendered row to `tabindex="0"`. */
  @state() private focusedId: string | null = null;
  /**
   * Cache of `ordered()`'s result, refreshed only in `willUpdate()` when `runs` or `selectedRunId` changes. Reading
   * this instead of recomputing avoids re-flattening/re-validating the whole tree on every
   * keystroke (`onKeyDown`) and every render.
   */
  private orderedRunsCache: OrderedRuns<SubagentRun> = { rows: [], roots: [], byParent: new Map(), truncated: false };
  private navigationCache?: OrderedRuns<SubagentNavigationRun>;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  /** Whether the last update rendered the limit note; only entering that state is announced. */
  private limitShown = false;
  private suppressNextLimitAnnouncement = true;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.suppressNextLimitAnnouncement = true;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.onLabelLeave();
    this.suppressNextLimitAnnouncement = true;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private readonly localizeBound = this.localize.bind(this);

  private statusLabel(status: AgentStatusKind): string {
    return agentStatusText(this.localizeBound, status);
  }

  private ordered<T extends SubagentNavigationRun>(source: readonly T[], boundaryTruncated = false): OrderedRuns<T> {
    const runs = firstByIdentity(
      source,
      (run) => run.id,
    );
    const truncated = runs.length > MAX_RENDERED_RUNS || boundaryTruncated;

    // `selectedRunId` and as much of its nearest-ancestor chain as fits reserve positions inside
    // the render cap before ordinary input-order runs fill the rest -- mirrors
    // normalizeLyraSpans()'s activeSpanId reservation (trace-tree/span.ts), so a controlled
    // selection landing outside the first MAX_RENDERED_RUNS array-order entries still renders.
    const allById = new Map<string, T>();
    for (const run of runs) allById.set(run.id, run);
    const chosenIds = new Set<string>();
    const visitedPath = new Set<string>();
    let current = this.selectedRunId ? allById.get(this.selectedRunId) : undefined;
    while (current && chosenIds.size < MAX_RENDERED_RUNS && !visitedPath.has(current.id)) {
      chosenIds.add(current.id);
      visitedPath.add(current.id);
      current = current.parentId ? allById.get(current.parentId) : undefined;
    }
    for (const run of runs) {
      if (chosenIds.size >= MAX_RENDERED_RUNS) break;
      chosenIds.add(run.id);
    }

    const normalized: T[] = [];
    const byId = new Map<string, T>();
    for (const run of runs) {
      if (!chosenIds.has(run.id)) continue;
      normalized.push(run);
      byId.set(run.id, run);
    }

    const byParent = new Map<string, T[]>();
    const roots: T[] = [];
    const cyclicMemo = new Map<string, boolean>();
    const hasCyclicParentChain = (run: T): boolean => {
      const cached = cyclicMemo.get(run.id);
      if (cached !== undefined) return cached;
      const path: string[] = [run.id];
      const visiting = new Set<string>([run.id]);
      let parentId = run.parentId;
      let cyclic = false;
      while (parentId) {
        const known = cyclicMemo.get(parentId);
        if (known !== undefined) {
          cyclic = known;
          break;
        }
        if (visiting.has(parentId)) {
          cyclic = true;
          break;
        }
        visiting.add(parentId);
        path.push(parentId);
        parentId = byId.get(parentId)?.parentId;
      }
      for (const id of path) cyclicMemo.set(id, cyclic);
      return cyclic;
    };
    for (const run of normalized) {
      const parent = run.parentId && byId.has(run.parentId) && !hasCyclicParentChain(run) ? run.parentId : '';
      let siblings = byParent.get(parent);
      if (!siblings) {
        siblings = [];
        byParent.set(parent, siblings);
      }
      siblings.push(run);
      if (!parent) roots.push(run);
    }

    const rows: SubagentRow<T>[] = [];
    const stack = [...roots]
      .reverse()
      .map((run, reverseIndex) => ({
        run,
        depth: 0,
        posInSet: roots.length - reverseIndex,
        setSize: roots.length,
      }));
    while (stack.length > 0 && rows.length < MAX_RENDERED_RUNS) {
      // Ids are unique and a cyclic run is a root, so each run is reached exactly once.
      const row = stack.pop()!;
      rows.push(row);
      const children = byParent.get(row.run.id) ?? [];
      for (let index = children.length - 1; index >= 0; index--) {
        const child = children[index];
        if (child) {
          stack.push({
            run: child,
            depth: row.depth + 1,
            posInSet: index + 1,
            setSize: children.length,
          });
        }
      }
    }
    return { rows, roots, byParent, truncated };
  }

  private focusedRunRowId: string | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.focusedRunRowId = captureComposedFocusRepair(this, this)?.activeElement.closest<HTMLElement>('[data-run-id]')?.dataset['runId'];
    if (changed.has('navigationRuns') || changed.has('selectedRunId')) {
      this.navigationCache = this.navigationRuns == null
        ? undefined
        : this.ordered(this.navigationRuns, Boolean(publicCollectionTruncation(this, 'navigationRuns')));
    }
    if (changed.has('runs') || changed.has('selectedRunId')) {
      this.orderedRunsCache = this.ordered(this.runs, Boolean(publicCollectionTruncation(this, 'runs')));
      const rows = this.orderedRunsCache.rows;
      const ids = new Set(rows.map((row) => row.run.id));
      for (const id of this.retryAttempts.keys()) if (!ids.has(id)) this.retryAttempts.delete(id);
      // Concretize focusedId to a real row (defaulting to the first) whenever it's unset or its row
      // was removed by a `runs` update -- onKeyDown indexes off it directly, so leaving it `null`
      // makes `rows.findIndex(...)` return -1 and ArrowDown/Up land back on the same row instead of
      // advancing.
      if (this.focusedId == null || !ids.has(this.focusedId)) {
        this.focusedId = rows[0]?.run.id ?? null;
      }
    }
  }

  protected override updated(_changed: PropertyValues<this>): void {
    super.updated(_changed);
    this.syncLabelTitle();
    if (this.focusedRunRowId !== undefined) {
      const row = this.runElement(this.focusedRunRowId);
      const fallback = row?.querySelector<HTMLElement>('[part="run-trigger"], [part="run-link"]') ??
        this.renderRoot.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]');
      restoreComposedFocus(this, true, fallback);
    }
    const limitText = this.renderRoot.querySelector('[part="limit"]')?.textContent?.trim() ?? '';
    if (!this.suppressNextLimitAnnouncement && limitText && !this.limitShown) {
      this.announcements.announcePolite(limitText);
    }
    this.limitShown = Boolean(limitText);
    this.suppressNextLimitAnnouncement = false;
  }

  private runElement(runId: string): HTMLElement | null {
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    if (typeof ownerCss?.escape === 'function') {
      try {
        const candidate = this.renderRoot.querySelector<HTMLElement>(
          `[data-run-id="${ownerCss.escape(runId)}"]`,
        );
        if (candidate?.getAttribute('data-run-id') === runId) return candidate;
      } catch {
        // A partial DOM can expose CSS.escape while rejecting selector construction.
      }
    }
    return (
      Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[data-run-id]')).find(
        (candidate) => candidate.getAttribute('data-run-id') === runId,
      ) ?? null
    );
  }

  private focusRow(row: SubagentRow): void {
    const focusIsCurrent = captureFocusContinuity(this);
    this.focusedId = row.run.id;
    void this.updateComplete.then(() => {
      if (!focusIsCurrent() || this.navigationRuns !== null || this.focusedId !== row.run.id) return;
      this.runElement(row.run.id)?.focus();
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if ((e.target as Element).closest('[part="cancel"], [part="retry"]')) return;
    const { rows } = this.orderedRunsCache;
    if (rows.length === 0) return;
    const currentIndex = rows.findIndex((r) => r.run.id === this.focusedId);
    const next = resolveListMove(e.key, {
      count: rows.length, current: currentIndex, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing: 'first',
    });
    if (next !== null) {
      e.preventDefault();
      // resolveListMove() returns an index within `count`.
      this.focusRow(rows[next]!);
      return;
    }
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        e.preventDefault();
        const depth = rows[currentIndex]?.depth ?? 0;
        const childKey = this.effectiveDirection === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        if (e.key === childKey) {
          const child = rows[currentIndex + 1];
          if (child && child.depth > depth) this.focusRow(child);
        } else {
          for (let index = currentIndex - 1; index >= 0; index -= 1) {
            const candidate = rows[index];
            if (candidate && candidate.depth < depth) {
              this.focusRow(candidate);
              break;
            }
          }
        }
        break;
      }
      case 'Enter':
      case ' ': {
        const target = e.target as HTMLElement;
        if (target.getAttribute('role') !== 'treeitem') return;
        const row = rows.find((candidate) => candidate.run.id === target.dataset['runId']);
        if (!row) return;
        e.preventDefault();
        if (isRepeatedActivationKey(e)) return;
        this.requestRunActivate(target, row.run, row.run.id);
        break;
      }
      default:
        return;
    }
  };

  // Native "focus" does not bubble, so it can never be caught with a single listener on the
  // list -- delegating on "focusin" (which does bubble) instead of a per-row `@focus` handler
  // keeps `focusedId` in sync no matter whether focus lands on the <li role="treeitem"> itself or
  // on one of its nested run-trigger/cancel/retry buttons.
  private onFocusIn = (e: FocusEvent): void => {
    const target = e.target as HTMLElement | null;
    const runId = target?.closest<HTMLElement>('[role="treeitem"]')?.dataset['runId'];
    if (runId) this.focusedId = runId;
  };

  private readonly retryAttempts = new Map<string, number>();

  private currentRun(
    target: Node | null,
    run: SubagentRun,
    runId: string,
  ): { runs: readonly SubagentRun[]; current: SubagentRun } | null {
    const runs = this.runs;
    if (
      !this.isConnected ||
      this.navigationRuns !== null ||
      !this.shadowRoot?.contains(target) ||
      !Array.isArray(runs)
    ) {
      return null;
    }
    const current: SubagentRun | undefined = runs.find((candidate: SubagentRun) => {
      try { return candidate?.id === runId; } catch { return false; }
    });
    return current === run && this.runs === runs ? { runs, current } : null;
  }

  private requestRunActivate(target: Node | null, run: SubagentRun, runId: string): void {
    const matched = this.currentRun(target, run, runId);
    if (!matched) return;
    this.emit('lr-run-activate', { runId, run: matched.current });
  }

  private requestRunAction(event: Event, run: SubagentRun, runId: string, retry: boolean): void {
    const matched = this.currentRun(event.currentTarget as Node | null, run, runId);
    if (!matched) return;
    const status = agentStatusKind(matched.current.status);
    if (this.runs === matched.runs && (retry ? status === 'error' || status === 'cancelled' : ACTIVE.has(status))) {
      if (retry) {
        const attempt = (this.retryAttempts.get(runId) ?? 0) + 1;
        this.retryAttempts.set(runId, attempt);
        this.emit('lr-run-retry', { runId, attempt });
      } else {
        this.emit('lr-run-cancel', { runId });
      }
    }
  }

  private renderStatus(status: AgentStatusKind): TemplateResult {
    return html`<lr-badge part="status" variant=${(Object.hasOwn(AGENT_STATUS_VARIANTS, status) ? AGENT_STATUS_VARIANTS[status] : undefined) ?? 'neutral'}>${this.statusLabel(status)}</lr-badge>`;
  }

  private renderProgress(run: SubagentNavigationRun) {
    const progress = typeof run.progressRatio === 'number' ? finiteRange(run.progressRatio, 0, 0, 1) : null;
    return progress != null
      ? html`<span
          part="progress"
          role="progressbar"
          aria-label=${normalizeLabel(run.label) ?? this.localize('progress')}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${Math.round(progress * 100)}
        ><span style=${styleMap({ inlineSize: `${progress * 100}%` })}></span></span>`
      : nothing;
  }

  /** The label under the pointer; only this one can have a `title`. */
  private hoveredLabel?: HTMLElement;
  private readonly labelSize = new OwnedResizeObserver(this, () => this.syncLabelTitle());

  private readonly onLabelMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    const label = event.currentTarget as HTMLElement;
    if (label !== this.hoveredLabel) {
      this.onLabelLeave();
      this.hoveredLabel = label;
      this.labelSize.observe(label);
    }
    this.syncLabelTitle();
  };

  private readonly onLabelLeave = (): void => {
    this.hoveredLabel?.removeAttribute('title');
    this.hoveredLabel = undefined;
    this.labelSize.clear();
  };

  private syncLabelTitle(): void {
    const label = this.hoveredLabel;
    if (!label) return;
    if (this.truncate && label.scrollWidth > label.clientWidth) label.title = label.textContent;
    else label.removeAttribute('title');
  }

  private renderNavigationRows(runs: readonly SubagentNavigationRun[], hierarchy: OrderedRuns<SubagentNavigationRun>, depth: number) {
    return repeat(runs, (run) => run.id, (run): TemplateResult => {
      const href = safeLinkHref(run.href);
      const selected = run.id === this.selectedRunId;
      const children = hierarchy.byParent.get(run.id);
      const status = run.status == null ? undefined : agentStatusKind(run.status);
      const label = normalizeLabel(run.label) ?? run.id;
      let detail: TemplateResult | string | undefined = run.detail;
      if (typeof this.navigationDetailRenderer === 'function') {
        try {
          detail = this.navigationDetailRenderer(run) ?? run.detail;
        } catch {
          detail = run.detail;
        }
      }
      const target = typeof run.target === 'string' ? run.target : undefined;
      const rel = typeof run.rel === 'string' ? run.rel : undefined;
      return html`<li aria-current=${selected && !href ? 'true' : nothing}>
        <div part=${selected ? 'run run-selected' : 'run'} data-run-id=${run.id} data-depth=${depth}
          style=${styleMap({ '--lr-subagent-depth': String(Math.min(depth, MAX_VISUAL_INDENT_DEPTH)) })}>
          <div part="run-row" class="navigation-row">
            ${href ? html`<a part="run-link" href=${href} target=${target || nothing}
              rel=${resolveGuardedRel(rel, target) ?? nothing}
              aria-current=${selected ? 'page' : nothing}><span part="label" @pointermove=${this.onLabelMove} @pointerleave=${this.onLabelLeave}>${label}</span></a>`
              : html`<span part="label" @pointermove=${this.onLabelMove} @pointerleave=${this.onLabelLeave}>${label}</span>`}
            ${status ? this.renderStatus(status) : nothing}
            ${run.task ? html`<span part="task">${run.task}</span>` : nothing}
            ${run.model ? html`<span part="model">${run.model}</span>` : nothing}
            ${detail ? html`<span part="detail">${detail}</span>` : nothing}
            ${this.renderProgress(run)}
          </div>
        </div>
        ${children ? html`<ul role="list" class="navigation-children">${this.renderNavigationRows(children, hierarchy, depth + 1)}</ul>` : nothing}
      </li>`;
    });
  }

  private renderRun = ({ run, depth, posInSet, setSize }: SubagentRow, firstId: string | undefined): TemplateResult => {
    const runId = run.id;
    const status = agentStatusKind(run.status);
    const selected = runId === this.selectedRunId;
    const runPart = selected ? 'run run-selected' : 'run';
    const tabbable = this.focusedId === run.id || (this.focusedId == null && run.id === firstId);
    const actionLabel = normalizeLabel(run.label) ?? run.id;
    const buttonTabindex = tabbable ? nothing : '-1';
    return html`
      <li
        part=${runPart}
        data-run-id=${run.id}
        data-depth=${depth}
        role="treeitem"
        tabindex=${tabbable ? '0' : '-1'}
        aria-selected=${selected ? 'true' : 'false'}
        aria-level=${depth + 1}
        aria-posinset=${posInSet}
        aria-setsize=${setSize}
        style=${styleMap({ '--lr-subagent-depth': String(Math.min(depth, MAX_VISUAL_INDENT_DEPTH)) })}
      >
        <div part="run-row">
          <button
            part="run-trigger"
            type="button"
            tabindex=${buttonTabindex}
            @click=${(event: Event) => this.requestRunActivate(event.currentTarget as Node | null, run, runId)}
          >
            <span part="label" @pointermove=${this.onLabelMove} @pointerleave=${this.onLabelLeave}>${run.label}</span>
            ${this.renderStatus(status)}
            ${run.task ? html`<span part="task">${run.task}</span>` : nothing}
            ${run.model ? html`<span part="model">${run.model}</span>` : nothing}
          </button>
          <span part="actions">
            ${ACTIVE.has(status)
              ? html`<button
                  part="cancel"
                  data-agent-action="inline"
                  type="button"
                  tabindex=${buttonTabindex}
                  aria-label=${this.localize('subagentPanelCancelRun', undefined, { name: actionLabel })}
                  @click=${(event: Event) => this.requestRunAction(event, run, runId, false)}
                >${closeIcon()}</button>`
              : nothing}
            ${status === 'error' || status === 'cancelled'
              ? html`<button
                  part="retry"
                  data-agent-action="inline"
                  type="button"
                  tabindex=${buttonTabindex}
                  aria-label=${labelWithVisibleText(this.localize('subagentPanelRetry'), actionLabel)}
                  aria-description=${this.localize('subagentPanelRetryRun', undefined, { name: actionLabel })}
                  @click=${(event: Event) => this.requestRunAction(event, run, runId, true)}
                >${this.localize('subagentPanelRetry')}</button>`
              : nothing}
          </span>
          ${this.renderProgress(run)}
        </div>
      </li>
    `;
  };

  override render(): TemplateResult {
    const label =
      hostAriaLabel(this) ??
      (this.label == null ? this.localize('subagentPanelLabel') : this.label);
    const ordered = this.navigationCache ?? this.orderedRunsCache;
    const firstId = ordered.rows[0]?.run.id;
    return html`
      <div part="base">
        ${ordered.rows.length
          ? this.navigationCache
            ? html`<ul part="list" role="list" aria-label=${label}>${this.renderNavigationRows(this.navigationCache.roots, this.navigationCache, 0)}</ul>`
            : html`<ul
              part="list"
              role="tree"
              aria-label=${label}
              @keydown=${this.onKeyDown}
              @focusin=${this.onFocusIn}
            >${repeat(this.orderedRunsCache.rows, (row) => row.run.id, (row) => this.renderRun(row, firstId))}</ul>`
          : html`<lr-empty part="empty" tabindex="-1" heading=${this.localize('subagentPanelEmpty')}></lr-empty>`}
        ${ordered.truncated
          ? html`<p part="limit" role="note">${ordered.rows.length > 0
              ? this.localize('subagentPanelLimit', undefined, {
                count: getPlainNumberFormat(this.effectiveLocale).format(ordered.rows.length),
              })
              : this.localize('subagentPanelLimitAllOmitted')}</p>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-subagent-panel': LyraSubagentPanel;
  }
}
