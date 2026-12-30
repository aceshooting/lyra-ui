import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraToolApprovalDialog, ToolApprovalDialogCloseReason } from '../tool-approval-dialog/tool-approval-dialog.class.js';
import type { ApprovalWaitUntil } from '../../../internal/approval-wait-until.js';
import { approvalRequestsAreForwarded } from '../../../internal/approval-request-scope.js';
import { collectionSupport, inputLimitCounts, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { sameApprovalArgs, sameProposal } from '../../../internal/approval-args.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { registerForRoot, scopeOf } from '../../../internal/definition-registry.js';
import { formatTimeOfDay, getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { eyeOffIcon } from '../../../internal/icons.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import type { ToolInvocation, ToolApprovalEventDetail } from '../../../ai/types.js';
import type { LyraDetailsToggleDetail } from '../../layout/details/details.class.js';
import { styles } from './tool-timeline.styles.js';
import { overallSemanticLabel } from '../semantic-owner.js';
import type { ApprovalAction } from '../approval-state.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { TOOL_CALL_STATUSES, TOOL_STATUS_LABEL_KEY, toolStatusIcon, type ToolStatus } from '../tool-status.js';
import {
  EMPTY_REDACTION_PATHS,
  projectedRedactionFields,
  redactToolDetail,
  type RedactedToolDetail,
} from '../tool-redaction.js';
import { tag } from '../../../internal/prefix.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_confirmApproved, LYRA_DEFAULT_confirmDenied, LYRA_DEFAULT_toolCall, LYRA_DEFAULT_toolCallBlockHeaderDenied, LYRA_DEFAULT_toolCallBlockHeaderError, LYRA_DEFAULT_toolCallBlockHeaderIncomplete, LYRA_DEFAULT_toolCallBlockHeaderPending, LYRA_DEFAULT_toolCallBlockHeaderRunning, LYRA_DEFAULT_toolCallBlockHeaderSuccess, LYRA_DEFAULT_toolTimelineDetailsFor, LYRA_DEFAULT_toolTimelineInputLimit, LYRA_DEFAULT_toolTimelineLimit, LYRA_DEFAULT_toolTimelineLoadError } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_envListValueHidden, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/**
 * One entry in a `<lr-tool-timeline>`. Extends `ToolInvocation` (`src/ai/types.ts`) with the
 * timeline-specific fields a bare invocation record doesn't carry on its own: when the call ran
 * (`startedAt`/`endedAt`, from which duration is derived), how many
 * times it was retried before landing on its current `status`, which of its `args`/`result`/
 * `error` fields should render masked, and a human-in-the-loop approval decision. The inherited
 * `ToolInvocation` fields still assign directly onto `<lr-tool-call-chip>`/`<lr-tool-result-view>`
 * with no adapter, exactly as `ToolInvocation` itself already does.
 */
export interface ToolTimelineEntry extends ToolInvocation {
  /** Stable identity for the owning run/source generation. Supply this when invocation ids can be
   *  reused; when an identity repeats, its first occurrence wins deterministically. */
  sourceKey?: string;
  /** Literal icon hint forwarded to the composed `<lr-tool-call-chip>`. */
  icon?: string;
  /** Epoch milliseconds the call started. Entries are ordered by this field (ascending); an entry
   *  with no `startedAt` sorts after every timed entry, keeping its relative position among any
   *  other untimed entries, and renders with no visible timestamp. */
  startedAt?: number;
  /** Epoch milliseconds the call reached a terminal state. Paired with `startedAt` to derive the
   *  duration handed to `<lr-tool-call-chip>`'s own `durationMs` -- omitted (or paired with no
   *  `startedAt`) while still pending/running, or whenever the duration isn't known. */
  endedAt?: number;
  /** Number of retry attempts before this entry's current `status` -- `2` means the call reached
   *  its current state on its third try. Omitted or `0` renders no retry indicator. */
  retryCount?: number;
  /** Dotted field paths within `args`/`result`/`error` to mask in the rendered detail view, e.g.
   *  `['args.apiKey', 'result.rows.0.ssn']`, or the bare `'args'`/`'result'`/`'error'` to mask an
   *  entire branch. A path with no matching field is a no-op, never a thrown error. Never applied
   *  to the copy of `args` handed to the approval dialog -- see the class doc's approval note. */
  redactedFields?: readonly string[];
  /** Whether this call is gated behind a human approval decision. While `true` and `approved` is
   *  still `undefined`, activating the entry's chip opens the shared approval dialog instead of
   *  merely firing the chip's own selection event. */
  needsApproval?: boolean;
  /** The approval decision, once made. `undefined` means still pending a decision. */
  approved?: boolean;
}

/**
 * `detail` for `lr-approval-decision-request` -- extends the shared `ToolApprovalEventDetail`
 * (`src/ai/types.ts`) with the (possibly host-edited) `args` the approval dialog produced,
 * present only when `approved` is `true`. A listener that only cares about the shared
 * `{ invocationId, approved }` shape can ignore `args` entirely; one driving actual tool
 * execution needs it, since the dialog's optional inline editing step can hand back different
 * arguments than the entry originally proposed.
 */
export interface ToolTimelineApprovalDetail extends ToolApprovalEventDetail {
  waitUntil?: ApprovalWaitUntil;
  args?: unknown;
  sourceKey?: string;
}

export interface ToolTimelineActivateDetail {
  invocationId: string;
  sourceKey?: string;
}

export interface ToolTimelineRenderErrorDetail extends ToolTimelineActivateDetail {
  toolName: string;
  error: unknown;
}

/** Which approval action is waiting for a host that vetoed `lr-approval-decision-request` to settle it. */
export type ToolTimelineApprovalPending = ApprovalAction | null;

/**
 * Why a review ended, as `lr-approval-close` reports it: the review dialog's own close reason, or
 * one of the timeline's. `'superseded'` means another pending entry was selected for review,
 * `'request-invalidated'` that an `entries` update removed the reviewed entry or settled its
 * approval, and `'load-error'` that the approval surface failed to load.
 */
export type ToolTimelineApprovalCloseReason =
  | ToolApprovalDialogCloseReason
  | 'superseded'
  | 'request-invalidated'
  | 'load-error';

export interface LyraToolTimelineEventMap {
  'lr-approval-decision-request': CustomEvent<ToolTimelineApprovalDetail>;
  'lr-approval-open': CustomEvent<ToolTimelineActivateDetail>;
  'lr-approval-close': CustomEvent<ToolTimelineActivateDetail & { reason: ToolTimelineApprovalCloseReason }>;
  'lr-tool-activate': CustomEvent<ToolTimelineActivateDetail>;
  'lr-tool-render-error': CustomEvent<ToolTimelineRenderErrorDetail>;
}

/** The one-read data shape used after an entry source has been admitted. `source` remains opaque
 * and exists only to retain the caller's documented identity; every render path uses these copied
 * scalar fields and the explicitly opaque payload references instead. */
interface CanonicalToolTimelineEntry {
  readonly source: ToolTimelineEntry;
  readonly id: string;
  readonly name: string;
  readonly displayName?: string;
  readonly args: unknown;
  readonly status: ToolStatus;
  readonly result?: unknown;
  readonly error?: string;
  readonly sourceKey?: string;
  readonly icon?: string;
  readonly startedAt?: number;
  readonly endedAt?: number;
  readonly retryCount?: number;
  readonly redactedFields: readonly unknown[];
  readonly needsApproval?: boolean;
  readonly approved?: boolean;
}

const SURFACE_TAGS = { result: 'tool-result-view', approval: 'tool-approval-dialog' } as const;
type ToolSurface = 'result' | 'approval';

const MAX_RENDERED_ENTRIES = 500;
const TOOL_STATUSES: ReadonlySet<ToolStatus> = new Set<ToolStatus>(TOOL_CALL_STATUSES);
const EMPTY_APPROVAL_ARGS = Object.freeze({});

const ENTRY_FIELDS = [
  'id', 'name', 'displayName', 'args', 'status', 'result', 'error', 'sourceKey', 'icon',
  'startedAt', 'endedAt', 'retryCount', 'redactedFields', 'needsApproval', 'approved',
] as const;

/** The last projection of each source record, keyed by the field values and redaction paths it was
 * built from. A newly assigned array re-reads every record and its path list, since either may have
 * changed in place, but an unchanged record keeps its canonical identity and every cache keyed on it. */
const projections = new WeakMap<object, {
  readonly values: readonly unknown[];
  readonly entry: CanonicalToolTimelineEntry;
}>();

const REDACTED_FIELDS_INDEX = ENTRY_FIELDS.indexOf('redactedFields');

function sameValues(left: readonly unknown[], right: readonly unknown[]): boolean {
  return left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
}

function projectToolTimelineEntry(value: unknown): CanonicalToolTimelineEntry | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const values: unknown[] = [];
    for (const field of ENTRY_FIELDS) {
      const descriptor = getOwnDataDescriptor(value, field);
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      values.push(descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value);
    }
    const paths = values[REDACTED_FIELDS_INDEX];
    const redactedFields = paths === undefined ? EMPTY_REDACTION_PATHS : projectedRedactionFields(paths);
    if (redactedFields === undefined) return undefined;
    const previous = projections.get(value);
    if (previous && sameValues(previous.values, values) && sameValues(previous.entry.redactedFields, redactedFields)) {
      return previous.entry;
    }
    const entry = buildToolTimelineEntry(value as ToolTimelineEntry, values, redactedFields);
    if (entry) projections.set(value, { values, entry });
    return entry;
  } catch {
    return undefined;
  }
}

function buildToolTimelineEntry(
  source: ToolTimelineEntry,
  values: readonly unknown[],
  redactedFields: readonly unknown[],
): CanonicalToolTimelineEntry | undefined {
  const [
    id, name, displayName, args, status, result, error, sourceKey, icon,
    startedAt, endedAt, retryCount, , needsApproval, approved,
  ] = values;
  if (typeof id !== 'string' || id.trim().length === 0) return undefined;
  return Object.freeze({
    source,
    id,
    name: typeof name === 'string' ? name : '',
    ...(typeof displayName === 'string' ? { displayName } : {}),
    args,
    status: TOOL_STATUSES.has(status as ToolStatus) ? status as ToolStatus : 'pending',
    ...(result === undefined ? {} : { result }),
    ...(typeof error === 'string' ? { error } : {}),
    ...(typeof sourceKey === 'string' ? { sourceKey } : {}),
    ...(typeof icon === 'string' ? { icon } : {}),
    ...(typeof startedAt === 'number' ? { startedAt } : {}),
    ...(typeof endedAt === 'number' ? { endedAt } : {}),
    ...(typeof retryCount === 'number' ? { retryCount } : {}),
    redactedFields,
    ...(typeof needsApproval === 'boolean' ? { needsApproval } : {}),
    ...(typeof approved === 'boolean' ? { approved } : {}),
  });
}

function awaitsApproval(entry: Pick<ToolTimelineEntry, 'needsApproval' | 'approved'> | undefined): boolean {
  return entry?.needsApproval === true && entry.approved === undefined;
}

function entrySourceKey(entry: CanonicalToolTimelineEntry): string | undefined {
  return entry.sourceKey?.trim() ? entry.sourceKey : undefined;
}

const entryIdentities = new WeakMap<CanonicalToolTimelineEntry, string>();
function entryIdentity(entry: CanonicalToolTimelineEntry): string {
  let key = entryIdentities.get(entry);
  if (key === undefined) {
    key = JSON.stringify([entrySourceKey(entry) ?? null, entry.id]);
    entryIdentities.set(entry, key);
  }
  return key;
}

/** Header verb per group status; the verb itself carries the state, so no extra status prefix. */
const GROUP_HEADER_KEY = {
  pending: 'toolCallBlockHeaderPending',
  running: 'toolCallBlockHeaderRunning',
  success: 'toolCallBlockHeaderSuccess',
  error: 'toolCallBlockHeaderError',
  denied: 'toolCallBlockHeaderDenied',
  incomplete: 'toolCallBlockHeaderIncomplete',
} as const satisfies Record<ToolStatus, string>;

function entryCorrelation(entry: CanonicalToolTimelineEntry): ToolTimelineActivateDetail {
  const sourceKey = entrySourceKey(entry);
  return sourceKey === undefined
    ? { invocationId: entry.id }
    : { invocationId: entry.id, sourceKey };
}

/**
 * `<lr-tool-timeline>` — a chronological list of an agent run's tool/function calls, each
 * rendered through `<lr-tool-call-chip>` (name/status/duration) and `<lr-tool-result-view>`
 * (args/result), with per-entry retry counts, sensitive-field redaction, and a shared
 * `<lr-tool-approval-dialog>` for entries gated behind a human approval decision. This component
 * owns none of the actual per-call rendering -- that is entirely those three existing
 * primitives -- its own job is ordering `entries` chronologically, computing each entry's
 * duration from `startedAt`/`endedAt`, masking `redactedFields` before handing `args`/`result` to
 * `<lr-tool-result-view>`, and opening/closing the one shared approval dialog for whichever entry
 * is currently pending a decision.
 *
 * Ordering: `entries` is sorted ascending by `startedAt`; an entry with no `startedAt` sorts after
 * every timed entry, keeping its position relative to any other untimed entries stable (input
 * order is preserved among ties) — a still-pending call with no timestamp yet naturally lands at
 * the end without needing to be pre-sorted by the host.
 * The newest 10,000 source entries are admitted; rendering keeps the newest 500 unique entries before sorting, reserving open and reviewed entries. Duplicate `(sourceKey,id)`
 * identities use a deterministic first-wins policy. Entries already open or under approval
 * review are reserved inside that budget when new history would otherwise push them past the
 * ceiling, and a localized notice exposes truncation instead of silently hiding it. Foreign
 * runtime statuses normalize once to `pending` before both row and child presentation.
 *
 * An entry's `displayName` (the application's translated tool label) is shown on its chip and in
 * its details disclosure name; `name` still selects the result renderer, is still the
 * `toolName` in `lr-tool-render-error`, and still names the tool in the approval dialog, where the
 * exact tool being authorized matters more than its friendly label.
 *
 * Redaction work is deferred until a detail row opens and memoized while its payload/path inputs
 * remain unchanged. It is bounded to 100 paths, 64 levels, and 10,000 visited nodes; exceeding a
 * ceiling masks the affected branch rather than exposing data or exhausting the page. Redaction
 * only ever affects the read-only detail view: the copy of `args` handed to the
 * approval dialog is always the entry's real, unmasked value. Approving a masked-args call must
 * let the reviewer see (and, unless `approval-readonly` is set, edit) what will actually be sent — handing the
 * dialog a placeholder string in place of a real field would silently corrupt the decision.
 *
 * Approval: activating the chip (`lr-tool-call-chip-select`) of an entry with `needsApproval` and
 * an undecided `approved` opens the shared dialog for that entry; approving or denying emits this
 * component's own `lr-approval-decision-request` and closes the dialog. This component never mutates
 * `entries` itself — a host applies the decision (and any resulting status change) and assigns a
 * new `entries` array; if the entry currently under review disappears or no longer qualifies as pending
 * (its `approved` was resolved some other way) by the time `entries` changes, the dialog closes on
 * its own rather than staying open over stale data. If a host cancels `lr-approval-decision-request` to
 * persist it asynchronously, `pendingApproval` identifies the held action. After success, update
 * the controlled entries and call `finalizePendingApproval()`; after failure, call
 * `revertPendingApproval()` to restore the same open dialog and its draft for retry. A host that
 * instead resolves the decision synchronously by reassigning `entries` from within the same
 * `preventDefault()`ed listener wins outright: the entry's live state is re-checked immediately
 * after dispatch, so the shared dialog's `pendingAction` flag is never parked on an entry the host already
 * finalized. A chip
 * belonging to an entry that isn't pending approval emits the timeline-owned, correlated
 * `lr-tool-activate`; raw child selection and disclosure lifecycle events are contained.
 *
 * Public collection properties take bounded readonly snapshots. `entries` retains each source
 * object and its opaque `args`/`result` payloads by identity only while a closed descriptor-safe
 * projection copies the fields this component uses; later rendering never re-reads an admitted
 * source record. Create a new collection and reassign it after changes; mutating the assigned
 * array does not update the view.
 *
 * @customElement lr-tool-timeline
 * @event lr-approval-decision-request - A pending entry's approval dialog was resolved.
 *   `detail: { invocationId, sourceKey?, approved, args?, waitUntil? }` — `args` (the dialog's current, possibly
 *   host-edited arguments) is present only when `approved` is `true`. Cancelable; preventing it
 *   preserves the pending dialog and its current argument edits, sets `pendingApproval`, and
 *   requires `finalizePendingApproval()` or `revertPendingApproval()` to settle the held action.
 * @event lr-approval-open - A review opened for the correlated invocation.
 * @event lr-approval-close - A review closed. `detail: { invocationId, sourceKey?, reason }`.
 *   `reason` is the review dialog's own close reason (`'approve'`, `'deny'`, `'escape'`,
 *   `'backdrop'`, `'api'`) or a timeline-originated one: `'superseded'` (another pending entry
 *   was selected for review), `'request-invalidated'` (an `entries` update removed the reviewed
 *   entry or settled its approval) or `'load-error'` (the approval surface failed to load).
 * @event lr-tool-activate - A non-approval entry was activated. `detail: { invocationId,
 *   sourceKey? }`.
 * @event lr-tool-render-error - A nested result renderer failed. `detail: { invocationId,
 *   sourceKey?, toolName, error }`.
 * @csspart base - The root `<ol>`.
 * @slot summary - Custom summary content in grouped mode. Overrides `groupSummary`; the group status stays accessible.
 * @csspart load-error - Localized fallback when a review or result view fails to load.
 * @csspart group - The plain disclosure wrapping the timeline in grouped mode.
 * @csspart group-summary - Group status glyph and summary text, with the aggregate status in `data-status`.
 * @csspart entry - One entry's `<li>`; carries `data-status` (the entry's `status`) and
 *   `data-pending-approval` (`"true"`/`"false"`).
 * @csspart entry-marker - The decorative rail dot/connector for one entry.
 * @csspart entry-body - Wrapper around one entry's header and details.
 * @csspart entry-header - Wrapper around the timestamp, chip, retry badge, and approval status.
 * @csspart entry-timestamp - The formatted `startedAt`, only rendered while it's set.
 * @csspart entry-retries - The retry-count badge, only rendered while `retryCount > 0`.
 * @csspart entry-retries-label - The localized "Retry" text within the retry badge.
 * @csspart entry-retries-count - The formatted retry count within the retry badge.
 * @csspart entry-approval-status - The "Approved"/"Denied" badge, only rendered once `approved`
 *   is set; carries `data-decision` (`"approved"`/`"denied"`).
 * @csspart entry-redacted-indicator - A decorative marker shown when `redactedFields` is
 *   non-empty for that entry; the glyph is decorative and localized hidden-state text remains in
 *   the accessibility tree.
 * @csspart entry-details - The `<lr-details>` disclosure wrapping the entry's result view.
 * @csspart entry-result - The entry's `<lr-tool-result-view>`.
 * @csspart entry-error - The entry's `error` text, only rendered when set.
 * @csspart approval-dialog - The single shared `<lr-tool-approval-dialog>` instance.
 * @csspart empty - Localized empty state shown when no entries are available.
 * @csspart limit - Localized resource-ceiling notice.
 * @cssprop [--lr-tool-timeline-gap=var(--lr-space-l)] - Vertical gap between entries.
 * @cssprop [--lr-tool-timeline-marker-size=var(--lr-size-0-625rem)] - Diameter of an entry's rail
 *   dot; also the width of the marker gutter column.
 * @cssprop [--lr-tool-timeline-denied-marker-color=var(--lr-color-warning)] - Rail-dot color for a
 *   `status="denied"` entry, decoupled from the pending-approval border below so a consumer can
 *   retint either independently.
 * @cssprop [--lr-tool-timeline-pending-marker-color=var(--lr-color-text-quiet)] - Rail-dot color
 *   for a `status="pending"` entry.
 * @cssprop [--lr-tool-timeline-incomplete-marker-color=var(--lr-color-text-quiet)] - Rail-dot color
 *   for a `status="incomplete"` entry (a call that ended without a result), independent of the
 *   pending one.
 * @cssprop [--lr-tool-timeline-pending-approval-border-color=var(--lr-color-warning)] - Color of
 *   the entry body's leading border while `data-pending-approval="true"`.
 * @cssprop [--lr-tool-timeline-running-marker-color=var(--lr-color-brand)] - Running rail dot.
 * @cssprop [--lr-tool-timeline-success-marker-color=var(--lr-color-success)] - Success rail dot.
 * @cssprop [--lr-tool-timeline-error-marker-color=var(--lr-color-danger)] - Error rail dot.
 * @cssprop [--lr-tool-timeline-approved-bg=var(--lr-color-success-quiet)] - Approved badge background.
 * @cssprop [--lr-tool-timeline-approved-color=var(--lr-color-success)] - Approved badge foreground.
 * @cssprop [--lr-tool-timeline-denied-bg=var(--lr-color-danger-quiet)] - Denied badge background.
 * @cssprop [--lr-tool-timeline-denied-color=var(--lr-color-danger)] - Denied badge foreground.
 * @cssprop [--lr-tool-timeline-error-color=var(--lr-color-danger)] - Expanded error text.
 * @status stable
 * @since 4.1.0
 */
export class LyraToolTimeline extends LyraElement<LyraToolTimelineEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    confirmApproved: LYRA_DEFAULT_confirmApproved,
    confirmDenied: LYRA_DEFAULT_confirmDenied,
    envListValueHidden: LYRA_DEFAULT_envListValueHidden,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    toolCall: LYRA_DEFAULT_toolCall,
    toolCallBlockHeaderDenied: LYRA_DEFAULT_toolCallBlockHeaderDenied,
    toolCallBlockHeaderError: LYRA_DEFAULT_toolCallBlockHeaderError,
    toolCallBlockHeaderIncomplete: LYRA_DEFAULT_toolCallBlockHeaderIncomplete,
    toolCallBlockHeaderPending: LYRA_DEFAULT_toolCallBlockHeaderPending,
    toolCallBlockHeaderRunning: LYRA_DEFAULT_toolCallBlockHeaderRunning,
    toolCallBlockHeaderSuccess: LYRA_DEFAULT_toolCallBlockHeaderSuccess,
    toolTimelineDetailsFor: LYRA_DEFAULT_toolTimelineDetailsFor,
    toolTimelineInputLimit: LYRA_DEFAULT_toolTimelineInputLimit,
    toolTimelineLimit: LYRA_DEFAULT_toolTimelineLimit,
    toolTimelineLoadError: LYRA_DEFAULT_toolTimelineLoadError,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private emitApprovalDecisionRequest(detail: LyraToolTimelineEventMap['lr-approval-decision-request']['detail']): CustomEvent {
    if (approvalRequestsAreForwarded(this)) {
      const inner = new CustomEvent('lr-approval-decision-request', {
        bubbles: true, cancelable: true, detail: Object.freeze(detail),
      });
      this.dispatchEvent(inner);
      return inner;
    }
    const request = this.emit('lr-approval-decision-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  private emitReviewClose(entry: CanonicalToolTimelineEntry, reason: ToolTimelineApprovalCloseReason): void {
    if (!approvalRequestsAreForwarded(this)) this.emit('lr-approval-close', { ...entryCorrelation(entry), reason });
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['entries']);
  /** Provider tool payloads can be opaque objects. Preserve row identity at the array boundary,
   * then admit only one descriptor-safe canonical record for every rendering path. */
  protected static override readonly identityCollectionProperties = Object.freeze(['entries']);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['entries']);

  static override styles = [LyraElement.styles, styles, srOnly];

  /** Prevents the reviewer from starting or editing a decision. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** The newest 10,000 calls are retained by identity, avoiding the shared 50,000-value deep-copy
   * budget for opaque arguments/results. The newest 500 unique calls render, with open/review
   * reservations. Replace the collection to publish source-record changes.
   * The calls to render, in any order — see the class doc's ordering note. Entries with empty
   *  invocation ids are omitted; duplicate `(sourceKey, id)` identities normalize first-wins. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) entries: readonly ToolTimelineEntry[] = [];

  /** Forwarded to the shared approval dialog's own `readonly` — withholds editing an entry's
   *  arguments before approving it. */
  @property({ type: Boolean, reflect: true, attribute: 'approval-readonly' }) approvalReadonly = false;

  /** Fold the visible entries into one initially collapsed disclosure. The first matching
   * status in error, denied, running, pending, incomplete, success order names the group. */
  @property({ type: Boolean, reflect: true }) grouped = false;

  /** Overrides the localized summary of distinct displayed tool names in grouped mode. Omitted, the
   * summary is localized; an explicit empty string shows no summary text, and the group keeps its
   * status as accessible text. */
  @property({ attribute: 'group-summary', converter: optionalStringConverter }) groupSummary?: string;

  /** Overrides the default `hour:minute` rendering of every entry's `startedAt`.
   * A formatter that throws, or returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;

  /** The `(sourceKey,id)` identity of the entry currently under review, or `undefined` while the
   *  shared dialog is closed. */
  @state() private reviewingEntryKey?: string;
  @state() private openedEntryIds = new Set<string>();
  private projectedEntriesCache: CanonicalToolTimelineEntry[] = [];
  private sortedEntriesCache: CanonicalToolTimelineEntry[] = [];
  private projectionTruncated = false;
  private canonicalSource?: readonly ToolTimelineEntry[];
  private readonly canonicalModels = new WeakMap<readonly ToolTimelineEntry[], Map<string, CanonicalToolTimelineEntry>>();
  private canonicalByKey = new Map<string, CanonicalToolTimelineEntry>();
  private inputPreviouslyTruncated = false;

  private canonicalEntries(): Map<string, CanonicalToolTimelineEntry> {
    if (this.canonicalSource !== this.entries) {
      this.canonicalSource = this.entries;
      const cached = this.canonicalModels.get(this.entries);
      if (cached) return (this.canonicalByKey = cached);
      this.canonicalByKey = new Map();
      for (const value of this.entries) {
        const entry = projectToolTimelineEntry(value);
        if (!entry) continue;
        const key = entryIdentity(entry);
        if (!this.canonicalByKey.has(key)) this.canonicalByKey.set(key, entry);
      }
      this.canonicalModels.set(this.entries, this.canonicalByKey);
    }
    return this.canonicalByKey;
  }

  private projectionLimitText(): string {
    return this.localize('toolTimelineLimit', undefined, {
      count: getNumberFormat(this.effectiveLocale).format(MAX_RENDERED_ENTRIES),
    });
  }

  private inputLimitText(): string {
    return this.localize('toolTimelineInputLimit', undefined, inputLimitCounts(this, 'entries'));
  }
  private redactionCache = new WeakMap<CanonicalToolTimelineEntry, RedactedToolDetail>();
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly slotPresence = new SlotPresenceController(this);
  private limitAnnouncementInitialized = false;
  private previouslyTruncated = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.limitAnnouncementInitialized = this.hasUpdated;
    this.previouslyTruncated = this.projectionTruncated;
    this.inputPreviouslyTruncated = publicCollectionTruncation(this, 'entries') !== undefined;
    if (this.needsSurface('approval')) this.ensureSurface('approval');
    if (this.needsSurface('result')) this.ensureSurface('result');
  }

  private needsSurface(kind: ToolSurface): boolean {
    if (kind === 'approval') {
      return this.projectedEntriesCache.some((entry) => this.entryStillNeedsApproval(entryIdentity(entry)));
    }
    // A replacement may already be visible to callers before the next render prunes old keys.
    for (const key of this.openedEntryIds) if (this.canonicalEntries().has(key)) return true;
    return false;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.reviewedArgs = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  /** The approval/denial action held after a listener vetoes `lr-approval-decision-request`, or `null`
   *  otherwise. Read-only: call `finalizePendingApproval()` after persisting the controlled entry,
   *  or `revertPendingApproval()` to release the same dialog and draft for another attempt. */
  get pendingApproval(): ToolTimelineApprovalPending {
    return this.renderRoot?.querySelector<LyraToolApprovalDialog>('[part="approval-dialog"]')?.pendingAction ?? null;
  }

  private readonly loadingSurfaces = new Map<ToolSurface, 'loading' | 'ready' | 'failed'>();
  private loadSurface(kind: ToolSurface): Promise<unknown> {
    return kind === 'result' ? import('../../lr-tool-result-view.js') : import('../../lr-tool-approval-dialog.js');
  }

  private ensureSurface(kind: ToolSurface, retry = false): void {
    if (!this.isConnected) return;
    const state = this.loadingSurfaces.get(kind);
    const name = tag(SURFACE_TAGS[kind]);
    // A class added to the scope after the failure ends it.
    if (state && !(state === 'failed' && (retry || scopeOf(this.renderRoot)?.get(name)))) return;
    this.loadingSurfaces.set(kind, 'loading');
    const load = registerForRoot(this.renderRoot, [name], () => this.loadSurface(kind)).then(() => {
      this.loadingSurfaces.set(kind, 'ready');
      if (!this.isConnected) return;
      this.requestUpdate();
    }, () => {
      if (!this.isConnected || !this.needsSurface(kind)) {
        this.loadingSurfaces.delete(kind); // the next use tries again
        return;
      }
      this.loadingSurfaces.set(kind, 'failed');
      if (kind === 'approval') {
        const previous = this.reviewingEntry;
        this.reviewingEntryKey = undefined;
        this.reviewedArgs = undefined;
        if (previous) this.emitReviewClose(previous, 'load-error');
      }
      this.announcements.announceAssertive(this.localize('toolTimelineLoadError'));
      this.requestUpdate();
    });
    this.surfaceLoads.add(load);
    void load.finally(() => this.surfaceLoads.delete(load));
  }

  private readonly surfaceLoads = new Set<Promise<void>>();

  /** Settles after any surface registration in flight and the first render of the surfaces it upgraded. */
  protected override async getUpdateComplete(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (this.surfaceLoads.size > 0) {
      await Promise.all(this.surfaceLoads);
      complete = await super.getUpdateComplete();
    }
    await Promise.all(Array.from(
      this.renderRoot.querySelectorAll(`${tag('tool-result-view')}, ${tag('tool-approval-dialog')}`),
      (child) => Promise.resolve((child as Element & { updateComplete?: Promise<unknown> }).updateComplete),
    ));
    return complete;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has('entries')) return;
    const previousReview = this.reviewingEntry;
    this.rebuildProjection();
    const projected = this.projectedEntriesCache;
    if (projected.some(awaitsApproval)) this.ensureSurface('approval');
    // A failure ends with the approvals that needed the code: the next one tries again.
    else if (this.loadingSurfaces.get('approval') === 'failed') this.loadingSurfaces.delete('approval');
    const identities = new Set(projected.map(entryIdentity));
    if (this.reviewingEntryKey !== undefined) {
      const still = projected.find((entry) => entryIdentity(entry) === this.reviewingEntryKey);
      if (!awaitsApproval(still)) {
        this.reviewingEntryKey = undefined;
        this.reviewedArgs = undefined;
        if (previousReview) this.emitReviewClose(previousReview, 'request-invalidated');
      }
    }
    const opened = new Set([...this.openedEntryIds].filter((key) => identities.has(key)));
    if (opened.size !== this.openedEntryIds.size) this.openedEntryIds = opened;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.limitAnnouncementInitialized && this.projectionTruncated && !this.previouslyTruncated) {
      this.announcements.announcePolite(this.projectionLimitText());
    }
    const inputTruncated = publicCollectionTruncation(this, 'entries') !== undefined;
    if (this.limitAnnouncementInitialized && inputTruncated && !this.inputPreviouslyTruncated) {
      this.announcements.announcePolite(this.inputLimitText());
    }
    this.inputPreviouslyTruncated = inputTruncated;
    this.limitAnnouncementInitialized = true;
    this.previouslyTruncated = this.projectionTruncated;
  }

  private rebuildProjection(): void {
    const canonical = this.canonicalEntries();
    const entries = [...canonical.values()];
    let projected = entries.slice(-MAX_RENDERED_ENTRIES);
    const projectedIndex = new Map(projected.map((entry, index) => [entryIdentity(entry), index]));
    const reservedKeys = new Set(this.openedEntryIds);
    if (this.reviewingEntryKey !== undefined) reservedKeys.add(this.reviewingEntryKey);
    const displacedReserved = new Map<string, CanonicalToolTimelineEntry>();
    for (const key of reservedKeys) {
      const entry = canonical.get(key);
      if (entry && !projectedIndex.has(key)) displacedReserved.set(key, entry);
    }
    let replacement = 0;
    for (const [key, entry] of displacedReserved) {
      while (replacement < projected.length && reservedKeys.has(entryIdentity(projected[replacement]!))) replacement++;
      if (replacement === projected.length) break;
      projectedIndex.delete(entryIdentity(projected[replacement]!));
      projected[replacement] = entry;
      projectedIndex.set(key, replacement);
      replacement++;
    }
    if (displacedReserved.size > 0) {
      // Entries with equal or no timestamps keep the input order, however they were opened.
      const kept = new Set(projected);
      projected = entries.filter((entry) => kept.has(entry));
    }
    this.projectedEntriesCache = projected;
    this.projectionTruncated = canonical.size > projected.length;
    this.sortedEntriesCache = projected
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => {
        const ak = Number.isFinite(a.entry.startedAt) ? a.entry.startedAt! : Number.POSITIVE_INFINITY;
        const bk = Number.isFinite(b.entry.startedAt) ? b.entry.startedAt! : Number.POSITIVE_INFINITY;
        return ak !== bk ? ak - bk : a.index - b.index;
      })
      .map(({ entry }) => entry);
  }

  private get sortedEntries(): CanonicalToolTimelineEntry[] {
    return this.sortedEntriesCache;
  }

  private get reviewingEntry(): CanonicalToolTimelineEntry | undefined {
    return this.reviewingEntryKey === undefined
      ? undefined
      : this.projectedEntriesCache.find((entry) => entryIdentity(entry) === this.reviewingEntryKey);
  }

  private durationFor(entry: CanonicalToolTimelineEntry): number | undefined {
    const duration = (entry.endedAt ?? NaN) - (entry.startedAt ?? NaN);
    return Number.isFinite(duration) ? duration : undefined;
  }

  private normalizedDate(ms: number | undefined): Date | undefined {
    const date = new Date(ms ?? NaN);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  private onChipSelect(entry: CanonicalToolTimelineEntry, event: Event): void {
    event.stopPropagation();
    if (awaitsApproval(entry)) {
      if (this.disabled) return;
      this.ensureSurface('approval', true);
      const key = entryIdentity(entry);
      if (key === this.reviewingEntryKey) return;
      const previous = this.reviewingEntry;
      if (previous) {
        this.reviewingEntryKey = undefined;
        this.reviewedArgs = undefined;
        this.emitReviewClose(previous, 'superseded');
        if (this.disabled || !this.isConnected || this.reviewingEntryKey !== undefined || !this.entryStillNeedsApproval(key)) {
          return;
        }
      }
      this.reviewingEntryKey = key;
      this.reviewedArgs = undefined;
      if (!approvalRequestsAreForwarded(this)) this.emit('lr-approval-open', entryCorrelation(entry));
      return;
    }
    this.emit('lr-tool-activate', entryCorrelation(entry));
  }

  /** Re-derives, directly from the live `entries` prop, whether the entry identified by `key` still
   *  needs a decision. Used right after dispatching `lr-approval-decision-request`, whose listener runs
   *  synchronously inside `emit()` -- a host resolving the decision by reassigning `entries` (rather
   *  than calling `finalizePendingApproval()`/`revertPendingApproval()`) has already done so by the
   *  time control returns, and `this.projectedEntriesCache` is not rebuilt until the next `willUpdate`
   *  pass, so it cannot be trusted here either. */
  private entryStillNeedsApproval(key: string): boolean {
    return awaitsApproval(this.canonicalEntries().get(key));
  }

  /** Whether the live `entries` still hold the proposal the dialog shows for `entry`. */
  private entryStillProposed(entry: CanonicalToolTimelineEntry): boolean {
    const key = entryIdentity(entry);
    const live = this.canonicalEntries().get(key);
    return live !== undefined && this.entryStillNeedsApproval(key)
      && sameProposal({ identity: [entry.name], args: entry.args }, { identity: [live.name], args: live.args });
  }

  private reviewedArgs?: { readonly key: string; readonly args: unknown };
  // Equivalent args keep the current proposal's draft and pending decision.
  private reviewArgs(entry: CanonicalToolTimelineEntry): unknown {
    const key = entryIdentity(entry);
    const previous = this.reviewedArgs;
    if (
      previous?.key === key &&
      (Object.is(previous.args, entry.args) || sameApprovalArgs(previous.args, entry.args))
    ) {
      return previous.args;
    }
    this.reviewedArgs = { key, args: entry.args };
    return entry.args;
  }

  private decisionDispatching = false;
  private onDialogDecision = (event: CustomEvent<{args?: unknown; waitUntil: ApprovalWaitUntil}>): void => {
    event.stopPropagation();
    const entry = this.reviewingEntry;
    if (!entry || this.decisionDispatching || this.disabled || !this.entryStillProposed(entry)) {
      event.preventDefault();
      // A guarded null write tells the dialog no host decision started. Preserve any existing pending action.
      (event.currentTarget as LyraToolApprovalDialog).pendingAction ??= null;
      return;
    }
    this.decisionDispatching = true;
    try {
      const approved = event.type === 'lr-approve-request';
      const wrapper = this.emitApprovalDecisionRequest({
        ...entryCorrelation(entry), approved, ...(approved ? {args: event.detail.args} : {}),
        ...(event.detail?.waitUntil ? {waitUntil: event.detail.waitUntil} : {}),
      });
      if (wrapper.defaultPrevented && this.entryStillNeedsApproval(entryIdentity(entry))) {
        if (!event.detail?.waitUntil) {
          (event.currentTarget as LyraToolApprovalDialog).pendingAction = approved ? 'approve' : 'deny';
        }
        event.preventDefault();
      }
    } finally {
      this.decisionDispatching = false;
    }
  };

  private onDialogClose = (event: CustomEvent<{reason: ToolApprovalDialogCloseReason}>): void => {
    if (event.composedPath()[0] !== event.currentTarget) return;
    event.stopPropagation();
    const entry = this.reviewingEntry;
    this.reviewingEntryKey = undefined;
    this.reviewedArgs = undefined;
    if (entry) this.emitReviewClose(entry, event.detail.reason);
  };

  /** Completes a vetoed approval/denial after the host has persisted the controlled entry. Closes
   *  the review dialog without changing `entries`; no-op when no approval action is pending. */
  finalizePendingApproval(): void {
    const action = this.pendingApproval;
    if (action) this.renderRoot.querySelector<LyraToolApprovalDialog>('[part="approval-dialog"]')?.close(action);
  }

  /** Releases a vetoed approval/denial after host persistence fails. Keeps the same dialog open
   *  and retains any edited arguments so the reviewer can retry; no-op when nothing is pending. */
  revertPendingApproval(): void {
    const dialog = this.renderRoot?.querySelector<LyraToolApprovalDialog>('[part="approval-dialog"]');
    if (dialog) dialog.pendingAction = null;
  }

  private onDetailsToggle(entry: CanonicalToolTimelineEntry, event: CustomEvent<LyraDetailsToggleDetail>): void {
    event.stopPropagation();
    const key = entryIdentity(entry);
    if (event.detail.expanded === this.openedEntryIds.has(key)) return;
    const next = new Set(this.openedEntryIds);
    if (event.detail.expanded) {
      this.ensureSurface('result', true);
      next.add(key);
    } else next.delete(key);
    this.openedEntryIds = next;
  }

  private stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  private onRenderError(
    entry: CanonicalToolTimelineEntry,
    event: CustomEvent<{ toolName: string; error: unknown }>,
  ): void {
    event.stopPropagation();
    this.emit('lr-tool-render-error', { ...entryCorrelation(entry), ...event.detail });
  }

  private redactedEntry(entry: CanonicalToolTimelineEntry, placeholder: string): RedactedToolDetail {
    const redacted = redactToolDetail(
      { args: entry.args, result: entry.result, error: entry.error },
      entry.redactedFields,
      placeholder,
      this.redactionCache.get(entry),
    );
    this.redactionCache.set(entry, redacted);
    return redacted;
  }

  private loadError(): TemplateResult {
    return html`<p part="load-error">${this.localize('toolTimelineLoadError')}</p>`;
  }

  private entryDisplayName(entry: CanonicalToolTimelineEntry): string {
    return normalizeLabel(entry.displayName) ?? normalizeLabel(entry.name) ?? this.localize('toolCall');
  }

  private openedDetailsTemplate(entry: CanonicalToolTimelineEntry, placeholder: string): TemplateResult {
    if (this.loadingSurfaces.get('result') === 'failed') return this.loadError();
    const redacted = this.redactedEntry(entry, placeholder);
    return html`
      <lr-tool-result-view
        part="entry-result"
        tool-name=${entry.name}
        .args=${redacted.args}
        .result=${redacted.result}
        .strings=${this.strings}
        @lr-render-error=${(event: CustomEvent<{ toolName: string; error: unknown }>) =>
          this.onRenderError(entry, event)}
      ></lr-tool-result-view>
      ${redacted.error !== undefined ? html`<p part="entry-error">${redacted.error}</p>` : nothing}
    `;
  }

  private entryTemplate(entry: CanonicalToolTimelineEntry, placeholder: string): TemplateResult {
    const started = this.normalizedDate(entry.startedAt);
    const durationMs = this.durationFor(entry);
    const retryCount = finiteCount(entry.retryCount ?? 0);
    const { redactedFields } = entry;
    const pendingApproval = awaitsApproval(entry);
    const detailsOpened = this.openedEntryIds.has(entryIdentity(entry));

    return html`
      <li
        part="entry"
        role="listitem"
        data-status=${entry.status}
        data-pending-approval=${pendingApproval ? 'true' : 'false'}
      >
        <span part="entry-marker" aria-hidden="true"></span>
        <div part="entry-body">
          <div part="entry-header">
            ${started
              ? html`<time part="entry-timestamp" datetime=${started.toISOString()}>${callerFormattedText(this.formatTimestamp, [started], () => formatTimeOfDay(started, this.effectiveLocale))}</time>`
              : nothing}
            <lr-tool-call-chip
              .name=${entry.name}
              .displayName=${entry.displayName}
              .status=${entry.status}
              .durationMs=${durationMs}
              .icon=${entry.icon ?? ''}
              .strings=${this.strings}
              call-id=${entry.id}
              @lr-tool-call-chip-select=${(event: Event) => this.onChipSelect(entry, event)}
            ></lr-tool-call-chip>
            ${retryCount > 0
              ? html`<span part="entry-retries">
                  <span part="entry-retries-label">${this.localize('retry')}</span>
                  <span part="entry-retries-count">${getNumberFormat(this.effectiveLocale).format(retryCount)}</span>
                </span>`
              : nothing}
            ${entry.approved === true || entry.approved === false
              ? html`<span part="entry-approval-status" data-decision=${entry.approved ? 'approved' : 'denied'}
                  >${this.localize(entry.approved ? 'confirmApproved' : 'confirmDenied')}</span
                >`
              : nothing}
            ${redactedFields.length > 0
              ? html`<span part="entry-redacted-indicator">
                  <span aria-hidden="true">${eyeOffIcon()}</span>
                  <span class="sr-only">${this.localize('envListValueHidden')}</span>
                </span>`
              : nothing}
          </div>
          <lr-details
            part="entry-details"
            .summary=${this.localize('toolTimelineDetailsFor', undefined, { name: this.entryDisplayName(entry) })}
            .open=${live(detailsOpened)}
            .strings=${this.strings}
            @lr-show=${this.stopOwnedEvent}
            @lr-after-show=${this.stopOwnedEvent}
            @lr-hide=${this.stopOwnedEvent}
            @lr-after-hide=${this.stopOwnedEvent}
            @lr-toggle=${(event: CustomEvent<LyraDetailsToggleDetail>) => this.onDetailsToggle(entry, event)}
          >
            ${detailsOpened ? this.openedDetailsTemplate(entry, placeholder) : nothing}
          </lr-details>
        </div>
      </li>
    `;
  }

  private groupTemplate(entries: readonly CanonicalToolTimelineEntry[], list: TemplateResult): TemplateResult {
    const statuses = new Set(entries.map((entry) => entry.status));
    const priority: readonly ToolStatus[] = ['error', 'denied', 'running', 'pending', 'incomplete'];
    const status = priority.find((candidate) => statuses.has(candidate)) ?? 'success';
    const names = new Set(entries.map((entry) => this.entryDisplayName(entry)));
    // The header verb carries the group state as text, as it does on a single tool call block.
    const label = this.groupSummary ?? this.localize(GROUP_HEADER_KEY[status], undefined, {
      name: getListFormat(this.effectiveLocale).format(names),
    });
    return html`<lr-details part="group" appearance="plain" .strings=${this.strings}
      @lr-show=${this.stopOwnedEvent} @lr-after-show=${this.stopOwnedEvent}
      @lr-hide=${this.stopOwnedEvent} @lr-after-hide=${this.stopOwnedEvent}
      @lr-toggle=${this.stopOwnedEvent}
    ><span slot="summary" part="group-summary" data-status=${status}
      >${toolStatusIcon(status)}${this.groupSummary != null || this.slotPresence.hasResolved('summary')
        ? html`<span class="sr-only">${this.localize(TOOL_STATUS_LABEL_KEY[status])} </span>`
        : nothing}<slot name="summary">${label}</slot></span
    >${list}</lr-details>`;
  }

  override render(): TemplateResult {
    const entries = this.sortedEntries;
    const reviewing = this.reviewingEntry;
    const placeholder = this.localize('envListValueHidden');

    const list = html`<ol part="base" role="list" aria-label=${overallSemanticLabel(this) ?? nothing}>
      ${repeat(entries, entryIdentity, (entry) => this.entryTemplate(entry, placeholder))}
    </ol>`;
    return html`
      ${entries.length === 0
        ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
        : this.grouped ? this.groupTemplate(entries, list) : list}
      ${publicCollectionTruncation(this, 'entries')
        ? html`<p part="limit" role="note">${this.inputLimitText()}</p>` : nothing}
      ${this.projectionTruncated
        ? html`<p part="limit" role="note">${this.projectionLimitText()}</p>`
        : nothing}
      ${this.loadingSurfaces.get('approval') === 'failed' && entries.some(awaitsApproval)
        ? this.loadError() : nothing}
      <lr-tool-approval-dialog
        part="approval-dialog"
        tool-name=${reviewing?.name ?? ''}
        .proposalKey=${reviewing === undefined ? '' : entryIdentity(reviewing)}
        .args=${reviewing ? this.reviewArgs(reviewing) : EMPTY_APPROVAL_ARGS}
        .readonly=${this.approvalReadonly}
        .disabled=${this.disabled}
        .strings=${this.strings}
        .open=${live(reviewing !== undefined)}
        @focus=${this.stopOwnedEvent}
        @blur=${this.stopOwnedEvent}
        @lr-approve-request=${this.onDialogDecision}
        @lr-deny-request=${this.onDialogDecision}
        @lr-close-request=${this.stopOwnedEvent}
        @lr-close=${this.onDialogClose}
        @lr-decision-settled=${this.stopOwnedEvent}
      ></lr-tool-approval-dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-timeline': LyraToolTimeline;
  }
}
