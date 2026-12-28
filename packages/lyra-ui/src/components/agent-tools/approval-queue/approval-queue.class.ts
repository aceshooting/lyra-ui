import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, loadLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { ApprovalWaitUntil } from '../../../internal/approval-wait-until.js';
import { ltrIsolate } from '../../../internal/bidi.js';
import { labelWithVisibleText, normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { ToolApprovalEventDetail } from '../../../ai/types.js';
import type {
  LyraToolApprovalDialog,
  ToolApprovalDialogCloseReason,
} from '../tool-approval-dialog/tool-approval-dialog.class.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';
import { styles } from './approval-queue.styles.js';
import { overallSemanticLabel } from '../semantic-owner.js';
import type { ApprovalAction, ApprovalDecision } from '../approval-state.js';
import { sameApprovalArgs } from '../../../internal/approval-args.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_approvalQueueEmpty, LYRA_DEFAULT_approvalQueueLabel, LYRA_DEFAULT_approvalQueueLimit, LYRA_DEFAULT_approvalQueueOpen, LYRA_DEFAULT_approvalQueuePending, LYRA_DEFAULT_approvalQueuePendingCount, LYRA_DEFAULT_confirmApproved, LYRA_DEFAULT_confirmDenied, LYRA_DEFAULT_toolTimelineLoadError } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_statusUnknown } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type ApprovalRequestStatus = 'pending' | ApprovalDecision;

/** Ceiling on request rows actually mounted into the DOM, matching this family's established
 *  `MAX_RENDERED_*` convention (`trace-tree`/`span-waterfall`'s `MAX_RENDERED_LYRA_SPANS`,
 *  `subagent-panel`'s `MAX_RENDERED_RUNS`, `tool-timeline`'s `MAX_RENDERED_ENTRIES`). The pending
 *  count in the heading row still derives from every request in `requests`, not just the rendered
 *  subset -- only the request row DOM is capped, and `selectedRequest` lookup still searches the
 *  full normalized list so a selection beyond the render ceiling still opens its dialog. */
const MAX_RENDERED_REQUESTS = 500;

/** A host-owned tool call waiting for or carrying a human approval decision. */
export interface ToolApprovalRequest {
  id: string;
  toolName: string;
  args: unknown;
  status?: ApprovalRequestStatus;
}

function admittedId(row: ToolApprovalRequest): string | undefined {
  return row.id;
}

export interface LyraApprovalQueueEventMap {
  'lr-approval-open': CustomEvent<{ invocationId: string }>;
  'lr-approval-select': CustomEvent<{ invocationId: string }>;
  'lr-approval-decision-request': CustomEvent<ToolApprovalEventDetail & { args?: unknown; waitUntil?: ApprovalWaitUntil }>;
  'lr-approval-close': CustomEvent<{ invocationId: string; reason: ToolApprovalDialogCloseReason }>;
}

/**
 * `<lr-approval-queue>` — a controlled queue of tool calls that need human approval, with a
 * keyboard-accessible request list and a single reused `<lr-tool-approval-dialog>`. It never
 * executes tools, applies permissions, or persists decisions; the host owns those operations.
 * Empty request ids are omitted and duplicate ids normalize before counts, selection, rendering,
 * and events; the first valid occurrence wins.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Equivalent JSON arguments keep an open draft and pending decision across new arrays, including
 * reordered object keys. A comparison exceeding 50,000 entries and containers or 256 nested levels
 * starts a fresh draft. A resolved decision is announced once, and focus lost with it moves to the next pending row.
 * A held decision whose `waitUntil()` promise rejected, or whose review was reverted, closed or
 * deselected by the host, is not announced when the request resolves later.
 * Newly arriving pending requests (after the first render) announce the updated pending count politely.
 *
 * @customElement lr-approval-queue
 * @event lr-approval-open - A review was opened, with detail.invocationId.
 * @event lr-approval-select - A request was selected. `detail: { invocationId }`.
 * @event lr-approval-decision-request - Cancelable approval or denial proposal. `detail: { invocationId,
 *   approved, args?, waitUntil }`. Call `waitUntil(promise)` during dispatch to defer settlement.
 *   Preventing the event keeps the nested dialog pending until the host
 *   resolves the request or calls `finalizePendingApproval()`/`revertPendingApproval()`.
 * @event lr-approval-close - The nested decision dialog closed, or controlled requests invalidated
 *   its formerly pending selection. `detail: { invocationId, reason }`; invalidation uses
 *   `reason: 'request-invalidated'` after selection and open state are cleared, and a dialog that
 *   could not be loaded uses `reason: 'load-failed'`. Non-cancelable.
 * @csspart base - The root queue wrapper.
 * @csspart heading-row - The heading and pending-count row.
 * @csspart heading - The visible queue heading.
 * @csspart count - The pending-count text; takes focus (`tabindex="-1"`) when no pending row is left.
 * @csspart list - The request list.
 * @csspart request - One selectable request row.
 * @csspart request-info - Request name and id wrapper.
 * @csspart tool-name - The proposed tool name.
 * @csspart request-id - The stable request id.
 * @csspart status - The request status badge.
 * @csspart empty - The empty state.
 * @csspart load-error - Notice that the review dialog could not be loaded; open the request again to retry.
 * @csspart limit - Localized notice shown when `requests` exceeds the 500-row render ceiling or the collection limits.
 * @cssprop [--lr-approval-queue-selected-border-color=var(--lr-color-brand)] - Selected request border.
 * @cssprop [--lr-approval-queue-row-hover-bg=var(--lr-color-surface-raised)] - Hover background of a `[part="request"]` row.
 * @cssprop --lr-approval-queue-row-active-bg - Pressed background of a request row. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 6.2.0
 */
export class LyraApprovalQueue extends LyraElement<LyraApprovalQueueEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    approvalQueueEmpty: LYRA_DEFAULT_approvalQueueEmpty,
    approvalQueueLabel: LYRA_DEFAULT_approvalQueueLabel,
    approvalQueueLimit: LYRA_DEFAULT_approvalQueueLimit,
    approvalQueueOpen: LYRA_DEFAULT_approvalQueueOpen,
    approvalQueuePending: LYRA_DEFAULT_approvalQueuePending,
    approvalQueuePendingCount: LYRA_DEFAULT_approvalQueuePendingCount,
    confirmApproved: LYRA_DEFAULT_confirmApproved,
    confirmDenied: LYRA_DEFAULT_confirmDenied,
    statusUnknown: LYRA_DEFAULT_statusUnknown,
    toolTimelineLoadError: LYRA_DEFAULT_toolTimelineLoadError,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private emitApprovalDecisionRequest(detail: LyraApprovalQueueEventMap['lr-approval-decision-request']['detail']): CustomEvent {
    const request = this.emit('lr-approval-decision-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['requests']);

  static override styles = [LyraElement.styles, styles];

  /** Outline level of the title. `none` preserves its text without a heading role. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';

  /** Prevents the reviewer from starting or editing a decision. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Requests in display order. Controlled and never mutated by this component. Empty ids are
   *  omitted and duplicate ids normalize first-wins before counts, selection, dialog lookup, and
   *  events. */
  @property({ attribute: false }) requests: readonly ToolApprovalRequest[] = [];
  /** Stable invocation identity of the request currently shown in the dialog, or `null` when none
   *  is selected. */
  @property({ attribute: 'selected-invocation-id' }) selectedInvocationId: string | null = null;
  /** Whether the decision dialog is open. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** Withholds argument editing in the nested approval dialog. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** Accessible name and visible heading. Optional. Omitting it localizes the default
   *  `approvalQueueLabel` message; an explicit empty string omits the visible heading text and
   *  heading semantics while keeping the localized accessible name unless overridden on the host. */
  @property({ converter: optionalStringConverter }) label?: string;

  // A nested dialog close may accompany a host request replacement in the
  // same update. Its existing close event is the sole close notification for
  // that turn; a later independent invalidation remains observable.
  private nestedCloseInvocationId: string | null = null;

  @query(tag('tool-approval-dialog')) private dialogEl?: LyraToolApprovalDialog;
  @query('[part="count"]') private countEl?: HTMLElement;

  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly lazyParts = new LazyPartFailures(this, () => this.sink, () => this.localize('toolTimelineLoadError'));
  /** Decisions awaiting the host's resolved request: the dialog proposing one, then `'committed'`
   *  once that dialog closed with it. */
  private readonly decisions = new Map<string, LyraToolApprovalDialog | 'committed'>();
  private settledAnnouncements: string[] = [];
  private focusAnchorId: string | null = null;
  private focusAnchorIndex = -1;

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.decisions.clear();
    this.settledAnnouncements = [];
    this.dialogArgs = undefined;
    this.focusAnchorId = null;
    this.focusAnchorIndex = -1;
  }

  /** The decision a vetoed `lr-approval-decision-request` holds in the open dialog, or `null`. */
  get pendingApproval(): ApprovalAction | null {
    return this.dialogEl?.pendingAction ?? null;
  }

  /** Closes the dialog with the held decision once the host has persisted it. */
  finalizePendingApproval(): void {
    const pending = this.pendingApproval;
    if (pending) this.dialogEl?.close(pending);
  }

  /** Releases the held decision after a failed save, keeping the dialog and its edits for a retry. */
  revertPendingApproval(): void {
    if (this.dialogEl) this.dialogEl.pendingAction = null;
  }

  private normalizedRequestsFor(value: readonly ToolApprovalRequest[]): readonly ToolApprovalRequest[] {
    return firstByIdentityMemo(value, admittedId);
  }

  private dialogArgs?: { readonly request: ToolApprovalRequest; readonly args: unknown };

  /** Re-cloned but equal arguments keep their identity, so the dialog keeps its draft. */
  private stableDialogArgs(request: ToolApprovalRequest): unknown {
    const previous = this.dialogArgs;
    if (previous?.request === request) return previous.args;
    const args = previous?.request.id === request.id && sameApprovalArgs(previous.args, request.args)
      ? previous.args
      : request.args;
    this.dialogArgs = { request, args };
    return args;
  }

  private get normalizedRequests(): readonly ToolApprovalRequest[] {
    return this.normalizedRequestsFor(this.requests);
  }

  private get selectedRequest(): ToolApprovalRequest | undefined {
    return this.normalizedRequests.find((request) => request.id === this.selectedInvocationId);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('requests') && this.hasUpdated) {
      this.prepareRequestsUpdate();
      this.queueArrivalAnnouncement(changed.get('requests') as readonly ToolApprovalRequest[] | undefined);
    }
    if (!changed.has('requests') && !changed.has('selectedInvocationId')) return;
    const selectedInvocationId = this.selectedInvocationId;
    const selected = this.selectedRequest;
    if (selected && this.normalizedStatus(selected.status) === 'pending') return;
    const previousSelected = selectedInvocationId !== null && changed.has('requests')
      ? this.normalizedRequestsFor(changed.get('requests')).find(
          (request) => request.id === selectedInvocationId,
        )
      : undefined;
    const invalidated =
      this.hasUpdated &&
      !changed.has('selectedInvocationId') &&
      selectedInvocationId !== null &&
      previousSelected !== undefined &&
      this.normalizedStatus(previousSelected.status) === 'pending';
    const nestedCloseInSameCycle =
      this.nestedCloseInvocationId === selectedInvocationId;
    this.selectedInvocationId = null;
    this.open = false;
    if (invalidated && !nestedCloseInSameCycle) {
      this.emit('lr-approval-close', {
        invocationId: selectedInvocationId,
        reason: 'request-invalidated',
      });
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.loadDialog();
    this.nestedCloseInvocationId = null;
    const anchorId = this.focusAnchorId;
    const anchorIndex = this.focusAnchorIndex;
    this.focusAnchorId = null;
    this.focusAnchorIndex = -1;
    const active = activeFocusFromHost(this);
    if (
      anchorId !== null &&
      (!active || active === this.ownerDocument.body || active === this.ownerDocument.documentElement || active.matches(':disabled'))
    ) {
      const rows = [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="request"]')];
      const currentIndex = rows.findIndex((row) => row.dataset['requestId'] === anchorId);
      const startAfter = currentIndex >= 0
        ? currentIndex + 1
        : Math.min(Math.max(anchorIndex, 0), rows.length);
      const beforeCount = currentIndex >= 0 ? currentIndex : startAfter;
      focusFirstAvailable([...rows.slice(startAfter), ...rows.slice(0, beforeCount).reverse(), this.countEl]);
    }
    const limit = this.limitText();
    this.sink.transition('limit', limit ? 'limited' : 'complete', limit, 'polite');
    for (const text of this.settledAnnouncements.splice(0)) this.sink.announcePolite(text);
  }

  /** Registers the dialog for an open review. A failed load closes the review again, so that the
   *  next activation of the request is a new attempt. */
  private loadDialog(): void {
    const request = this.open ? this.selectedRequest : undefined;
    if (!request) {
      if (this.selectedInvocationId === null) this.lazyParts.forget('dialog');
      return;
    }
    const work = loadLazyChildren('approval-queue', this.renderRoot);
    if (!work) {
      this.lazyParts.forget('dialog');
      return;
    }
    trackLazyChildLoad(this, work.then((loaded) => {
      if (loaded) this.lazyParts.forget('dialog');
      if (loaded || !this.isConnected || !this.open || this.selectedInvocationId !== request.id) return;
      // Closed before the notice requests its update: an open review would load again at once.
      this.open = false;
      this.lazyParts.settle('dialog', false, true);
      this.emit('lr-approval-close', { invocationId: request.id, reason: 'load-failed' });
    }));
  }

  /** Remembers the focused request (or the dialog's) and queues decided requests this update resolves. */
  private prepareRequestsUpdate(): void {
    const active = shadowFocusTarget(this) as HTMLElement | null | undefined;
    this.focusAnchorId = active && active === this.dialogEl ? this.selectedInvocationId : active?.dataset['requestId'] ?? null;
    if (this.focusAnchorId !== null) {
      const currentRows = [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="request"]')];
      this.focusAnchorIndex = currentRows.findIndex((row) => row.dataset['requestId'] === this.focusAnchorId);
    } else {
      this.focusAnchorIndex = -1;
    }
    if (this.decisions.size === 0) return;
    const requests = new Map(this.normalizedRequests.map((request) => [request.id, request]));
    for (const [id, decision] of this.decisions) {
      const request = requests.get(id);
      const status = request ? this.normalizedStatus(request.status) : undefined;
      if (status === 'pending') continue;
      this.decisions.delete(id);
      if ((status === 'approved' || status === 'denied') && this.decisionStands(decision)) {
        this.settledAnnouncements.push(this.statusLabel(status));
      }
    }
  }

  /** Whether a proposed decision is committed or still held by its open dialog. A rejected
   *  `waitUntil()` and a revert clear the dialog's pending action; a host that closes or deselects
   *  the review closes or removes the dialog. */
  private decisionStands(decision: LyraToolApprovalDialog | 'committed'): boolean {
    return decision === 'committed' || (decision.isConnected && decision.open && decision.pendingAction !== null);
  }

  /** A host-driven arrival of new pending requests speaks the updated pending count once. */
  private queueArrivalAnnouncement(previous: readonly ToolApprovalRequest[] | undefined): void {
    const known = new Set(this.normalizedRequestsFor(previous ?? []).map((request) => request.id));
    const arrived = this.normalizedRequests.some(
      (request) => !known.has(request.id) && this.normalizedStatus(request.status) === 'pending',
    );
    if (!arrived) return;
    this.settledAnnouncements.push(this.pendingCountText());
  }

  /** Names the rows on show when the render ceiling or the collection boundary left some out. */
  private limitText(): string {
    const { length } = this.normalizedRequests;
    return length > MAX_RENDERED_REQUESTS || publicCollectionTruncation(this, 'requests')
      ? this.localize('approvalQueueLimit', undefined, {
          count: this.formatLocaleNumber(Math.min(length, MAX_RENDERED_REQUESTS)),
        })
      : '';
  }

  private pendingCountText(): string {
    const pluralCount = this.pendingCount();
    // Requests that were left out may be pending, so their absence is no zero.
    if (pluralCount === 0 && publicCollectionTruncation(this, 'requests')) return '';
    return this.localize('approvalQueuePendingCount', undefined, {
      count: this.formatLocaleNumber(pluralCount),
      pluralCount,
    });
  }

  private normalizedStatus(status: ToolApprovalRequest['status']): ApprovalRequestStatus | 'unknown' {
    if (status == null || status === 'pending') return 'pending';
    if (status === 'approved' || status === 'denied') return status;
    return 'unknown';
  }

  private pendingCount(): number {
    return this.normalizedRequests.filter((request) => this.normalizedStatus(request.status) === 'pending').length;
  }

  private statusLabel(status: ApprovalRequestStatus | 'unknown'): string {
    if (status === 'approved') return this.localize('confirmApproved');
    if (status === 'denied') return this.localize('confirmDenied');
    if (status === 'pending') return this.localize('approvalQueuePending');
    return this.localize('statusUnknown');
  }

  private statusVariant(status: ApprovalRequestStatus | 'unknown'): string {
    return status === 'approved' ? 'success' : status === 'denied' ? 'danger' : status === 'pending' ? 'warning' : 'neutral';
  }

  private select(request: ToolApprovalRequest): void {
    const current = this.normalizedRequests.find(item => item.id === request.id);
    if (this.disabled || !current || this.normalizedStatus(current.status) !== 'pending') return;
    this.selectedInvocationId = request.id;
    this.open = true;
    this.emit('lr-approval-open', { invocationId: request.id });
    this.emit('lr-approval-select', { invocationId: request.id });
  }

  private decisionDispatching = false;
  private onDecision(request: ToolApprovalRequest, event: CustomEvent<{ args?: unknown; waitUntil?: ApprovalWaitUntil } | null>): void {
    event.stopPropagation();
    if (this.decisionDispatching) return;
    const current = this.selectedRequest;
    if (this.disabled || !this.open || !current || current.id !== request.id || this.normalizedStatus(current.status) !== 'pending' ||
        current.toolName !== request.toolName || (current !== request && !sameApprovalArgs(current.args, request.args))) {
      event.preventDefault();
      // A guarded null write tells the dialog no host decision started. Preserve any existing pending action.
      (event.currentTarget as LyraToolApprovalDialog).pendingAction ??= null;
      return;
    }
    this.decisionDispatching = true;
    try {
      this.decisions.set(request.id, event.currentTarget as LyraToolApprovalDialog);
      const detail = event.type === 'lr-approve-request'
        ? { invocationId: request.id, approved: true, args: event.detail?.args }
        : { invocationId: request.id, approved: false };
      const waitUntil = event.detail?.waitUntil;
      const decision = this.emitApprovalDecisionRequest({ ...detail, ...(waitUntil ? { waitUntil } : {}) });
      if (decision.defaultPrevented) event.preventDefault();
    } finally {
      this.decisionDispatching = false;
    }
  }

  private stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  private onClose(request: ToolApprovalRequest, event: CustomEvent<{ reason: ToolApprovalDialogCloseReason }>): void {
    if (event.composedPath()[0] !== event.currentTarget) return;
    event.stopPropagation();
    if (event.detail.reason !== 'approve' && event.detail.reason !== 'deny') {
      this.decisions.delete(request.id);
    } else if (this.decisions.has(request.id)) {
      // An already announced decision is no longer tracked, so a late close never repeats it.
      this.decisions.set(request.id, 'committed');
    }
    this.nestedCloseInvocationId = request.id;
    if (request.id === this.selectedInvocationId) {
      const wasOpen = this.open;
      this.open = false;
      // A closed child produces no reactive property write, but its one-cycle close marker must
      // still clear even when a host does not replace requests from this event.
      if (!wasOpen) this.requestUpdate();
    } else {
      // A decision listener can synchronously select a replacement before the old dialog closes.
      // Keep that replacement open, while still scheduling the stale close marker's cleanup.
      this.requestUpdate();
    }
    this.emit('lr-approval-close', { invocationId: request.id, reason: event.detail.reason });
  }

  private renderRequest(request: ToolApprovalRequest, index: number): TemplateResult {
    const status = this.normalizedStatus(request.status);
    // The badge is the only place the resolved decision (approved/denied) is rendered, but the
    // button already carries an explicit `aria-label`, which -- per the accessible-name
    // computation -- excludes the badge's own text from the name. `aria-describedby` back onto
    // the badge keeps that decision reachable to assistive tech without touching the localized
    // `approvalQueueOpen` message itself.
    const statusId = `approval-queue-status-${index}`;
    return html`<div role="listitem"><button
      part="request"
      type="button"
      data-request-id=${request.id}
      data-selected=${request.id === this.selectedInvocationId ? 'true' : 'false'}
      aria-current=${request.id === this.selectedInvocationId ? 'true' : 'false'}
      aria-label=${labelWithVisibleText(this.localize('approvalQueueOpen', undefined, { tool: request.toolName }), ltrIsolate(request.id))}
      aria-describedby=${statusId}
      ?disabled=${this.disabled || status !== 'pending'}
      @click=${() => this.select(request)}
    >
      <span part="request-info"><span part="tool-name" dir="auto">${request.toolName}</span><span part="request-id" dir="ltr">${request.id}</span></span>
      <lr-badge id=${statusId} part="status" variant=${this.statusVariant(status)}>${this.statusLabel(status)}</lr-badge>
    </button></div>`;
  }

  override render(): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const label = this.label == null ? this.localize('approvalQueueLabel') : this.label;
    const request = this.selectedRequest;
    const requests = this.normalizedRequests;
    const limit = this.limitText();
    return html`<section part="base" aria-label=${overallSemanticLabel(this, normalizeLabel(label) ?? this.localize('approvalQueueLabel')) ?? nothing}>
      <div part="heading-row">
        <div role=${level && label.trim() ? 'heading' : nothing} aria-level=${label.trim() ? level ?? nothing : nothing} part="heading">${label}</div>
        <span part="count" tabindex="-1">${this.pendingCountText()}</span>
      </div>
      ${requests.length > 0
        ? html`<div part="list" role="list">${repeat(requests.slice(0, MAX_RENDERED_REQUESTS), (item) => item.id, (item, index) => this.renderRequest(item, index))}</div>`
        : limit ? nothing : html`<p part="empty">${this.localize('approvalQueueEmpty')}</p>`}
      ${this.lazyParts.any ? html`<p part="load-error">${this.localize('toolTimelineLoadError')}</p>` : nothing}
      ${limit ? html`<p part="limit">${limit}</p>` : nothing}
      ${request
        ? keyed(
            request.id,
            html`<lr-tool-approval-dialog
              .open=${this.open}
              .toolName=${request.toolName}
              .args=${this.stableDialogArgs(request)}
              .readonly=${this.readonly}
              .disabled=${this.disabled}
              .strings=${this.strings}
              @lr-approve-request=${(event: CustomEvent<{ args: unknown; waitUntil: ApprovalWaitUntil }>) => this.onDecision(request, event)}
              @lr-deny-request=${(event: CustomEvent<{ waitUntil: ApprovalWaitUntil }>) => this.onDecision(request, event)}
              @lr-close-request=${this.stopOwnedEvent}
              @lr-close=${(event: CustomEvent<{ reason: ToolApprovalDialogCloseReason }>) => this.onClose(request, event)}
              @lr-decision-settled=${this.stopOwnedEvent}
            ></lr-tool-approval-dialog>`,
          )
        : nothing}
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-approval-queue': LyraApprovalQueue;
  }
}
