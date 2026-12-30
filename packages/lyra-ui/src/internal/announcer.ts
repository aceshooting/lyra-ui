import { attributeOf, hasAttributeOf, localNameOf } from './safe-dom-read.js';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  getActiveNativeModal,
  getNativeModalMountTarget,
  isInNativeModalContext,
  modalAncestor,
  SHARED_LIVE_REGION_ATTRIBUTE,
} from './native-modal-context.js';
import { finiteDuration } from './numbers.js';
import { isAccessibilityVisible } from './accessibility-exposure.js';
import { composedParentElement } from './active-element.js';
import { isAriaTrue } from './aria-values.js';

/** Options for a single `Announcer.announce()` call. */
export interface AnnounceOptions {
  /** Bypass any in-progress throttle window and flush this text immediately. */
  force?: boolean | undefined;
}

export interface AnnouncerOptions {
  /** Throttle window in ms. Repeated `announce()` calls arriving within this
   *  window of the first call in a burst collapse to one trailing-edge flush
   *  of the latest text. Defaults to 500. */
  throttleMs?: number | undefined;
  /** Invoked with the coalesced text whenever a burst flushes (on the
   *  trailing edge, or immediately for a `{ force: true }` call). */
  onFlush: (text: string) => void;
  /** Timer host used for scheduling and cancellation. Components that can be adopted into another
   *  document should pass (or later bind) that document's `defaultView`. */
  timerHost?: AnnouncerTimerHost | undefined;
}

/** Minimal timer surface used by `Announcer`; a `Window` satisfies this contract. */
export interface AnnouncerTimerHost {
  setTimeout(handler: () => void, timeout: number): number;
  clearTimeout(handle: number): void;
}

const DEFAULT_THROTTLE_MS = 500;
const ambientTimerHost: AnnouncerTimerHost = {
  setTimeout: (handler, timeout) => globalThis.setTimeout(handler, timeout) as unknown as number,
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
};

/**
 * Trailing-edge debounce/coalesce for screen-reader announcements.
 *
 * Streaming UIs (token-by-token chat responses, progress ticks, etc.)
 * naturally produce far more candidate announcements than a screen-reader
 * user can usefully absorb — reading every incremental chunk aloud is spam,
 * not information. `Announcer` collapses a burst of `announce()` calls
 * arriving within `throttleMs` of the *first* call in that burst down to a
 * single flush of the latest text: superseded intermediate text is dropped
 * outright, never queued or concatenated. Passing `{ force: true }` always
 * flushes immediately regardless of any window in progress, so a final or
 * terminal message (e.g. "response complete") is never swallowed mid-burst.
 *
 * The class itself is pure timing/state logic with no DOM dependency — it
 * knows nothing about ARIA, elements, or Lit; `acquireAnnouncementSink()`
 * below is the DOM half that a flush writes into. `<lr-live-region>`
 * (`../components/lr-live-region.js`) is the element that
 * composes the two. Other components that need throttled announcements (a
 * stream-status indicator, a tool-call chip's status transitions, a chat
 * message's streaming state) should reuse that wrapper rather than
 * instantiating `Announcer` directly.
 */
export class Announcer {
  private _throttleMs = DEFAULT_THROTTLE_MS;

  private readonly onFlush: (text: string) => void;
  private timerHost: AnnouncerTimerHost;
  private timer?: number;
  private pending?: string;

  constructor(options: AnnouncerOptions) {
    this.throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
    this.onFlush = options.onFlush;
    this.timerHost = options.timerHost ?? ambientTimerHost;
  }

  /** Throttle window in ms. Safe to change between bursts; a flush already
   *  scheduled keeps the deadline it was scheduled with. A non-finite value (`NaN`/`Infinity`)
   *  resets it to the documented 500ms default; a negative finite value clamps to 0 (the next
   *  burst still schedules an async timer, never an inline/synchronous flush) -- mirrors
   *  `<lr-live-region>`'s own `safeThrottleMs` normalization of this same field. */
  get throttleMs(): number {
    return this._throttleMs;
  }

  set throttleMs(value: number) {
    this._throttleMs = finiteDuration(value, DEFAULT_THROTTLE_MS);
  }

  /** The latest text awaiting flush, if a burst is currently in progress. */
  get pendingText(): string | undefined {
    return this.pending;
  }

  /** Whether a flush is currently scheduled (a burst is in progress). */
  get isPending(): boolean {
    return this.timer !== undefined;
  }

  /**
   * Queue `text` for announcement. Within a single throttle window, only the
   * latest text queued survives — this call always overwrites whatever an
   * earlier call in the same burst queued.
   */
  announce(text: string, options: AnnounceOptions = {}): void {
    this.pending = text;
    if (options.force) {
      this.flush();
      return;
    }
    // Only the first call of a burst schedules the timer; later calls inside
    // the same window just overwrite `pending` above, so the flush deadline
    // stays anchored to the first call (trailing-edge debounce) instead of
    // being pushed back on every subsequent call.
    this.timer ??= this.timerHost.setTimeout(() => this.flush(), this.throttleMs);
  }

  /**
   * Rebind future timers to `timerHost`, or pass `undefined` to reset to the ambient host and
   * cancel any pending burst without rescheduling (releasing a former iframe window). When a
   * concrete host is supplied, any pending burst is canceled on the previous host and rescheduled
   * on the new one without losing its latest text.
   */
  setTimerHost(timerHost: AnnouncerTimerHost | undefined): void {
    if (timerHost === undefined) {
      this.cancel();
      this.timerHost = ambientTimerHost;
      return;
    }
    if (timerHost === this.timerHost) return;
    if (this.timer !== undefined) {
      this.timerHost.clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.timerHost = timerHost;
    if (this.pending !== undefined) {
      this.timer = this.timerHost.setTimeout(() => this.flush(), this.throttleMs);
    }
  }

  /** Cancel any pending (not yet flushed) announcement without flushing it. */
  cancel(): void {
    if (this.timer !== undefined) {
      this.timerHost.clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.pending = undefined;
  }

  private flush(): void {
    if (this.timer !== undefined) {
      this.timerHost.clearTimeout(this.timer);
      this.timer = undefined;
    }
    const text = this.pending;
    this.pending = undefined;
    if (text !== undefined) this.onFlush(text);
  }
}

/** Urgency of a shared announcement sink — mirrors native `aria-live`. */
export type AnnouncementPoliteness = 'polite' | 'assertive';

/** Options for `acquireAnnouncementSink()`. */
export interface AnnouncementSinkOptions {
  /** Document the sink is mounted in. Defaults to the ambient `document`; pass the consumer's own
   *  `ownerDocument` when it may live in an iframe or another adopted document. */
  document?: Document | undefined;
  /** Component or other semantic source whose accessibility visibility gates writes. A document
   *  sink cannot inherit `hidden`/`inert`/CSS/closed-details visibility from the source it
   *  announces for. A box-generating source also honors `content-visibility:auto` skipping;
   *  browsers cannot expose that distinction for a source whose own display is `contents`. */
  source?: Element | undefined;
  /** How long an announced node stays in the sink before it is swept, in ms. Long enough for a
   *  screen reader to have read it; short enough that focus returning to the page later never
   *  finds a pile of stale text to re-read. Defaults to 5000. */
  messageTtlMs?: number | undefined;
}

/** A ref-counted handle on the shared per-interaction-context, per-politeness live region. */
export interface AnnouncementSink {
  /** The shared light-DOM element carrying `role`/`aria-live`. */
  readonly element: HTMLElement;
  /** The politeness this handle was acquired for. */
  readonly politeness: AnnouncementPoliteness;
  /** Sweep delay for nodes this handle appends; see `AnnouncementSinkOptions.messageTtlMs`. */
  messageTtlMs: number;
  /** Append `text` as a new child node — an *addition*, which is what assistive tech is asked to
   *  read. Returns `true` when the message is accepted (appended or queued for a modal-transition
   *  mount) and `false` when dropped (empty, released, no mount target, invisible source, or
   *  suppressed behind an active native modal). A handle retains only its latest 32 pending
   *  additions, and the shared region retains only the latest 128 across all handles; older nodes
   *  have already been exposed as additions and are removed without fabricating or concatenating
   *  announcement text. All pending nodes share one batched sweep timer per document/politeness
   *  region. */
  announce(text: string): boolean;
  /** Drop this handle: its still-pending nodes are removed, their sweeps canceled, and the shared
   *  region is unmounted once the last handle releases. Idempotent. */
  release(): void;
}

/** Owns shared live-region handles for a component, including reconnect and adoption. */
export class AnnouncementSinkController implements ReactiveController {
  private readonly sinks = new Map<AnnouncementPoliteness, AnnouncementSink>();
  private readonly states = new Map<string, string>();
  private exclusiveChannel?: AnnouncementPoliteness;
  private forgetPending = false;
  /** The document the host last connected in; states observed there mean nothing in another. */
  private connectedDocument?: Document;

  constructor(
    private readonly host: HTMLElement,
    private readonly options: { register?: boolean; eager?: readonly AnnouncementPoliteness[] } = {},
  ) {
    if (options.register !== false)
      (host as HTMLElement & Partial<ReactiveControllerHost>).addController?.(this);
  }

  hostConnected(): void { this.connect(); }
  hostDisconnected(): void { this.disconnect(); }

  connect(): void {
    // A same-task DOM move keeps the host's state, so it keeps the observed states as well: the
    // next real transition still announces. A genuine (re)connection starts silent.
    const { ownerDocument } = this.host;
    const moved = this.forgetPending && ownerDocument === this.connectedDocument;
    this.connectedDocument = ownerDocument;
    this.forgetPending = false;
    if (!moved) this.states.clear();
    this.syncSinks();
    for (const politeness of this.eagerChannels()) this.sink(politeness);
  }

  disconnect(): void {
    this.releaseSinks();
    this.forgetPending = true;
    queueMicrotask(() => {
      if (!this.forgetPending) return;
      this.forgetPending = false;
      this.states.clear();
    });
  }

  /** Forgets one channel's observed state, so its next observation is silent again. For a host
   *  whose contract keeps every reconnection silent, a same-task move included. */
  forget(channel: string): void {
    this.states.delete(channel);
  }

  /** A host's adoptedCallback calls this when it moves to another document. */
  adopted(): void {
    this.forgetPending = false;
    this.states.clear();
    this.syncSinks();
  }

  /** First observation is silent; later changed states produce one announcement. With `stateOnly`,
   *  a changed `message` under an unchanged `state` (a running count) does not re-announce. */
  transition(
    channel: string,
    state: string,
    message = '',
    politeness?: AnnouncementPoliteness,
    stateOnly = false,
  ): void {
    const fingerprint = stateOnly ? state : `${state}\0${message}`;
    const previous = this.states.get(channel);
    this.states.set(channel, fingerprint);
    if (previous === undefined || previous === fingerprint) return;
    const resolved = politeness ?? (state === 'loading' ? 'polite' : state === 'error' ? 'assertive' : undefined);
    if (resolved) this.announce(message, resolved);
  }

  /** Announces `message` now through the host's shared sink for `politeness`; `false` when dropped. */
  announce(message: string, politeness: AnnouncementPoliteness = 'polite'): boolean {
    if (!message || !this.host.isConnected) return false;
    this.syncSinks();
    return this.sink(politeness).announce(message);
  }

  /**
   * Queues `message` into the document's shared microtask batch so concurrent component updates
   * validate visibility together before any light-DOM live-region write occurs.
   */
  announceBatched(
    message: string,
    politeness: AnnouncementPoliteness = 'polite',
    onResult?: (accepted: boolean) => void,
    isCurrent?: () => boolean,
  ): void {
    if (!message || !this.host.isConnected) {
      onResult?.(false);
      return;
    }
    this.syncSinks();
    const sink = this.sink(politeness);
    const batcher = batchedSinks.get(sink);
    if (!batcher) {
      onResult?.(false);
      return;
    }
    batcher(message, onResult, isCurrent);
  }

  /** Shorthand for `announce(message, 'polite')`. */
  announcePolite(message: string): boolean { return this.announce(message, 'polite'); }
  /** Shorthand for `announce(message, 'assertive')`. */
  announceAssertive(message: string): boolean { return this.announce(message, 'assertive'); }

  /** The mounted channel for components that schedule messages through a retained handle. */
  current(politeness: AnnouncementPoliteness): AnnouncementSink | undefined {
    if (!this.host.isConnected) return undefined;
    this.syncSinks();
    return this.sink(politeness);
  }

  /** Releases a lazily mounted channel when its interaction ends. */
  releaseChannel(politeness: AnnouncementPoliteness): void {
    this.sinks.get(politeness)?.release();
    this.sinks.delete(politeness);
  }

  /** Keeps exactly one pre-mounted channel for hosts with a dynamic live setting. */
  setExclusiveChannel(politeness: AnnouncementPoliteness | undefined): void {
    if (this.exclusiveChannel === politeness) return;
    this.exclusiveChannel = politeness;
    this.releaseSinks();
    if (politeness && this.host.isConnected) this.sink(politeness);
  }

  private eagerChannels(): readonly AnnouncementPoliteness[] {
    return this.exclusiveChannel ? [this.exclusiveChannel] : this.options.eager ?? [];
  }

  private sink(politeness: AnnouncementPoliteness): AnnouncementSink {
    let sink = this.sinks.get(politeness);
    if (!sink) {
      sink = acquireAnnouncementSink(politeness, { document: this.host.ownerDocument, source: this.host });
      this.sinks.set(politeness, sink);
    }
    return sink;
  }

  private syncSinks(): void {
    if (!this.host.isConnected) { this.releaseSinks(); return; }
    for (const sink of this.sinks.values()) {
      if (sink.element?.ownerDocument !== this.host.ownerDocument) {
        this.releaseSinks();
        for (const politeness of this.eagerChannels()) this.sink(politeness);
        break;
      }
    }
  }

  private releaseSinks(): void {
    for (const sink of this.sinks.values()) sink.release();
    this.sinks.clear();
  }
}

/**
 * Attribute that identifies a shared announcement sink, valued with its politeness
 * (`data-lr-live-region="polite"`). Stable and documented so a consumer's own DOM diffing,
 * snapshot testing, or `MutationObserver` can recognize (and ignore) library-owned nodes that
 * appear at the end of `<body>` or within an active native modal.
 */
export const ANNOUNCEMENT_SINK_ATTRIBUTE: string = SHARED_LIVE_REGION_ATTRIBUTE;

const DEFAULT_MESSAGE_TTL_MS = 5000;
const MAX_PENDING_MESSAGES_PER_HANDLE = 32;
const MAX_PENDING_MESSAGES_PER_SINK = 128;

// The standard visually-hidden algorithm, identical to `internal/a11y.ts`'s shared `srOnly` class.
// These are algorithm literals (a 1px clipped box), not themeable design values, and they are set
// inline because the sink lives in the *consumer's* light DOM where none of this package's
// stylesheets apply. Clipping is `clip-path: inset(50%)`, not the deprecated `clip` shorthand --
// the same spelling `srOnly` and `styles/utilities.css` use.
const SINK_HIDDEN_CSS_TEXT =
  'position:absolute;inset-block-start:0;inset-inline-start:0;width:1px;height:1px;padding:0;margin:0;overflow:hidden;' +
  'clip-path:inset(50%);white-space:nowrap;border:0;contain:strict;';

const VISIBILITY_FAST_PATH_MAX_DEPTH = 256;

/**
 * Fast visibility gate for announcement sources that avoids per-ancestor `getComputedStyle()`
 * walks in the common case: rejects disconnected, wrong-document, and author-excluded
 * (`hidden`, `inert`, `aria-hidden="true"`) sources with zero style reads, then uses native
 * `checkVisibility()` before falling back to the full `isAccessibilityVisible()` walk only for
 * `display: contents`, image maps, closed `<details>`, or runtimes without `checkVisibility()`.
 */
function isSourceAccessibilityVisible(source: Element, doc: Document): boolean {
  if (!source.isConnected || source.ownerDocument !== doc) return false;
  let needsFullWalk = false;
  let current: Element | null = source;
  let depth = 0;
  while (current) {
    if (depth > VISIBILITY_FAST_PATH_MAX_DEPTH) return false;
    if (
      hasAttributeOf(current, 'hidden') ||
      hasAttributeOf(current, 'inert') ||
      isAriaTrue(attributeOf(current, 'aria-hidden'))
    ) {
      return false;
    }
    const name = localNameOf(current);
    if (name === 'area' || name === 'map' || (name === 'details' && !hasAttributeOf(current, 'open'))) {
      needsFullWalk = true;
    }
    current = composedParentElement(current);
    depth += 1;
  }
  if (needsFullWalk) return isAccessibilityVisible(source);
  const view = doc.defaultView;
  if (!view) return isAccessibilityVisible(source);
  const candidate = source as Element & {
    checkVisibility?: (options?: {
      contentVisibilityAuto?: boolean;
      visibilityProperty?: boolean;
    }) => boolean;
  };
  if (typeof candidate.checkVisibility !== 'function') return isAccessibilityVisible(source);
  try {
    const visible = candidate.checkVisibility({
      contentVisibilityAuto: true,
      visibilityProperty: true,
    });
    const computed = view.getComputedStyle(source);
    if (visible) return computed.contentVisibility !== 'hidden';
    // `display: contents` owns no CSS box so `checkVisibility()` always reports false; fall back
    // to the full ancestor walk for that case only.
    return computed.display === 'contents' ? isAccessibilityVisible(source) : false;
  } catch {
    return isAccessibilityVisible(source);
  }
}

interface PendingAnnouncement {
  element: HTMLElement;
  owner: Set<HTMLElement>;
  deadline: number;
}

interface SinkRecord {
  parent: HTMLElement;
  element: HTMLElement;
  refs: number;
  timerHost: AnnouncerTimerHost;
  pending: Map<HTMLElement, PendingAnnouncement>;
  sweepTimer?: number;
  sweepDeadline?: number;
}

// Per interaction context so a native modal never leaves its live region in the inert background.
// Weak keys let a removed document or modal be collected after its handles release.
const sinksByParent = new WeakMap<HTMLElement, Map<AnnouncementPoliteness, SinkRecord>>();

interface BatchedAnnouncementItem {
  source: Element | undefined;
  canDeliver: (modal: HTMLDialogElement | null) => boolean;
  deliver: (modal: HTMLDialogElement | null) => boolean;
  onResult?: ((accepted: boolean) => void) | undefined;
}

const batchedSinks = new WeakMap<
  AnnouncementSink,
  (text: string, onResult?: (accepted: boolean) => void, isCurrent?: () => boolean) => void
>();
const pendingAnnouncementBatches = new WeakMap<Document, BatchedAnnouncementItem[]>();

function flushBatchedAnnouncements(doc: Document): void {
  const queue = pendingAnnouncementBatches.get(doc);
  if (!queue) return;
  pendingAnnouncementBatches.delete(doc);
  // Phase 1 (read-only): resolve active modal once and check visibility for every queued source
  // with zero light-DOM writes in between, avoiding N interleaved forced layouts.
  const owners = new Set(queue.map((entry) => modalAncestor(entry.source ?? null)));
  let modal: HTMLDialogElement | null = null;
  for (const own of owners) if (own || owners.size === 1) modal = getActiveNativeModal(doc, own);
  const eligible = queue.map((entry) => entry.canDeliver(modal));
  // Phase 2 (write-only): commit all eligible DOM additions together.
  const results = queue.map((entry, index) => (eligible[index] ? entry.deliver(modal) : false));
  // Phase 3: notify callers after all DOM writes have settled. One throwing callback is reported
  // and does not keep the others from their result.
  for (let index = 0; index < queue.length; index += 1) {
    try {
      queue[index]!.onResult?.(results[index]!);
    } catch (error) {
      if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
    }
  }
}

function enqueueBatchedAnnouncement(doc: Document, item: BatchedAnnouncementItem): void {
  const existing = pendingAnnouncementBatches.get(doc);
  if (existing) {
    existing.push(item);
    return;
  }
  const queue = [item];
  pendingAnnouncementBatches.set(doc, queue);
  queueMicrotask(() => {
    if (pendingAnnouncementBatches.get(doc) === queue) flushBatchedAnnouncements(doc);
  });
}

function removePendingAnnouncement(record: SinkRecord, pending: PendingAnnouncement): void {
  record.pending.delete(pending.element);
  pending.owner.delete(pending.element);
  pending.element.remove();
}

function scheduleSinkSweep(record: SinkRecord, addedDeadline?: number): void {
  if (
    addedDeadline !== undefined &&
    record.sweepTimer !== undefined &&
    record.sweepDeadline !== undefined &&
    addedDeadline >= record.sweepDeadline
  ) {
    return;
  }
  let earliest = Number.POSITIVE_INFINITY;
  for (const pending of record.pending.values()) {
    earliest = Math.min(earliest, pending.deadline);
  }

  if (!Number.isFinite(earliest)) {
    if (record.sweepTimer !== undefined) {
      record.timerHost.clearTimeout(record.sweepTimer);
      record.sweepTimer = undefined;
      record.sweepDeadline = undefined;
    }
    return;
  }

  // An already scheduled earlier wake-up is safe: it will perform one bounded scan and schedule
  // the next true deadline. Only a newly earlier deadline needs to replace the timer.
  if (record.sweepTimer !== undefined && record.sweepDeadline !== undefined && record.sweepDeadline <= earliest) {
    return;
  }
  if (record.sweepTimer !== undefined) {
    record.timerHost.clearTimeout(record.sweepTimer);
  }

  record.sweepDeadline = earliest;
  const scheduledDeadline = earliest;
  record.sweepTimer = record.timerHost.setTimeout(() => {
    record.sweepTimer = undefined;
    record.sweepDeadline = undefined;
    for (const pending of [...record.pending.values()]) {
      if (pending.deadline <= scheduledDeadline) {
        removePendingAnnouncement(record, pending);
      }
    }
    scheduleSinkSweep(record);
  }, Math.max(0, earliest - Date.now()));
}

function mountSink(record: SinkRecord): void {
  if (record.element.parentNode !== record.parent) record.parent.appendChild(record.element);
}

function sinkRecord(doc: Document, politeness: AnnouncementPoliteness, parent: HTMLElement): SinkRecord {
  let byPoliteness = sinksByParent.get(parent);
  if (!byPoliteness) {
    byPoliteness = new Map();
    sinksByParent.set(parent, byPoliteness);
  }
  const existing = byPoliteness.get(politeness);
  if (existing) {
    // Consumer DOM reconciliation can replace `<body>` or remove library-owned marker nodes.
    // Keep the existing object (all held handles reference it) and remount it before reuse.
    mountSink(existing);
    return existing;
  }

  const element = doc.createElement('div');
  element.setAttribute(ANNOUNCEMENT_SINK_ATTRIBUTE, politeness);
  element.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status');
  element.setAttribute('aria-live', politeness);
  // Additions only, non-atomic: each announcement is appended as its own child, so assistive tech
  // reads the node that just arrived rather than re-reading the whole region — which is also what
  // makes an identical repeat announce again instead of being a silent no-op, and what keeps the
  // sweep of an old node from being announced as a removal.
  element.setAttribute('aria-atomic', 'false');
  element.setAttribute('aria-relevant', 'additions');
  element.style.cssText = SINK_HIDDEN_CSS_TEXT;
  const ownerWindow = doc.defaultView;
  const timerHost: AnnouncerTimerHost = ownerWindow
    ? {
        setTimeout: (handler, timeout) => ownerWindow.setTimeout(handler, timeout),
        clearTimeout: (handle) => ownerWindow.clearTimeout(handle),
      }
    : ambientTimerHost;
  const record: SinkRecord = {
    parent,
    element,
    refs: 0,
    timerHost,
    pending: new Map(),
  };
  mountSink(record);
  byPoliteness.set(politeness, record);
  return record;
}

const inertSink = (politeness: AnnouncementPoliteness): AnnouncementSink => ({
  element: undefined as unknown as HTMLElement,
  politeness,
  messageTtlMs: DEFAULT_MESSAGE_TTL_MS,
  announce: () => false,
  release: () => {},
});

/**
 * Acquire the shared live region for `politeness` in `options.document`, mounting it in that
 * document's light DOM on first use and ref-counting it away when the last holder releases.
 *
 * A live region rendered inside a shadow root is not reliably announced — JAWS with Firefox
 * ignores one entirely — so every announcement this library makes has to land in the host
 * document's light DOM instead. Native modal carriers use their host's slotted light DOM; foreign
 * native dialogs receive the region within their own content. Each interaction context shares
 * one region per politeness, and a source outside the active native modal is suppressed.
 * Creating a region and filling it in the same task is also unreliable (assistive tech has to
 * have been observing the
 * region before the text arrives), so the region is mounted at acquire time, ahead of any text.
 */
export function acquireAnnouncementSink(
  politeness: AnnouncementPoliteness,
  options: AnnouncementSinkOptions = {},
): AnnouncementSink {
  const doc = options.document ?? (typeof document === 'undefined' ? undefined : document);
  // No document at all (SSR): hand back an inert handle so callers need no environment check.
  if (!doc) return inertSink(politeness);

  const mountParent = (): HTMLElement | null => {
    const modal = getActiveNativeModal(doc, modalAncestor(options.source ?? null));
    return modal ? getNativeModalMountTarget(modal) : doc.body ?? doc.documentElement;
  };
  // Finding the active modal walks the page and can force a layout. A source outside every open modal
  // needs only the page-level region: `announce()` still looks for the modal and drops its message.
  const shared = options.source && !modalAncestor(options.source) ? doc.body : null;
  const initialParent = shared && sinksByParent.get(shared)?.get(politeness)?.element.parentNode === shared
    ? shared
    : mountParent();
  // An empty document has nowhere to mount a region.
  if (!initialParent) return inertSink(politeness);
  let record = sinkRecord(doc, politeness, initialParent);
  record.refs += 1;
  const ownMessages = new Set<HTMLElement>();
  let released = false;
  let deferredTimer: number | undefined;
  let deferredMessages: Array<() => void> = [];

  const releaseRecord = (): void => {
    for (const message of [...ownMessages]) {
      const pending = record.pending.get(message);
      // Every own message has a pending record (they are added and removed together).
      if (pending) removePendingAnnouncement(record, pending);
    }
    scheduleSinkSweep(record);
    record.refs -= 1;
    if (record.refs > 0) return;
    record.pending.clear();
    record.element.remove();
    const byPoliteness = sinksByParent.get(record.parent);
    if (byPoliteness?.get(politeness) === record) byPoliteness.delete(politeness);
  };

  const canDeliver = (text: string, modal: HTMLDialogElement | null): boolean => {
    if (
      released ||
      text === '' ||
      (options.source && !isSourceAccessibilityVisible(options.source, doc))
    ) {
      return false;
    }
    if (modal && options.source && !isInNativeModalContext(options.source, modal)) return false;
    return true;
  };

  const deliver = (text: string, modal: HTMLDialogElement | null, isCurrent?: () => boolean): boolean => {
    if (released || text === '') return false;
    const parent = modal ? getNativeModalMountTarget(modal) : doc.body ?? doc.documentElement;
    if (!parent) return false;
    if (record.parent !== parent) {
      releaseRecord();
      record = sinkRecord(doc, politeness, parent);
      record.refs += 1;
      // Mount the new region before adding text in a later task, so assistive technology can
      // observe it. Keep this transition queue bounded like ordinary pending additions.
      deferredMessages = [];
      if (deferredTimer !== undefined) record.timerHost.clearTimeout(deferredTimer);
      deferredTimer = record.timerHost.setTimeout(() => {
        deferredTimer = undefined;
        const messages = deferredMessages;
        deferredMessages = [];
        for (const message of messages) message();
      }, 0);
    }
    if (deferredTimer !== undefined) {
      // The source can change between accepting the batch and mounting a new modal sink.
      deferredMessages.push(() => announce(text, isCurrent));
      if (deferredMessages.length > MAX_PENDING_MESSAGES_PER_HANDLE) deferredMessages.shift();
      return true;
    }
    // A still-held handle must recover if application-level body reconciliation detached the
    // shared marker since acquisition; otherwise every later message would land off-document.
    mountSink(record);
    const message = doc.createElement('div');
    message.textContent = text;
    record.element.appendChild(message);
    const ttl = finiteDuration(sink.messageTtlMs, DEFAULT_MESSAGE_TTL_MS);
    const pending: PendingAnnouncement = {
      element: message,
      owner: ownMessages,
      deadline: Date.now() + ttl,
    };
    ownMessages.add(message);
    record.pending.set(message, pending);

    // A live-region addition is observable when it arrives; retaining every old addition in the
    // DOM does not make it more truthful. Under a hostile burst, keep the latest bounded window
    // for this producer and then the latest bounded window across all producers. Never synthesize
    // or concatenate text: every retained node is exactly a message a caller supplied.
    let evicted = false;
    while (ownMessages.size > MAX_PENDING_MESSAGES_PER_HANDLE) {
      const oldest = ownMessages.values().next().value!;
      const entry = record.pending.get(oldest);
      if (entry) {
        removePendingAnnouncement(record, entry);
        evicted = true;
      }
    }
    while (record.pending.size > MAX_PENDING_MESSAGES_PER_SINK) {
      const oldest = record.pending.values().next().value!;
      removePendingAnnouncement(record, oldest);
      evicted = true;
    }
    scheduleSinkSweep(record, evicted ? undefined : pending.deadline);
    return true;
  };

  const announce = (text: string, isCurrent?: () => boolean): boolean => {
    if (!released && text !== '') {
      for (let pass = 0; pass < 4 && pendingAnnouncementBatches.has(doc); pass += 1) {
        flushBatchedAnnouncements(doc);
      }
    }
    if (
      released ||
      text === '' ||
      isCurrent?.() === false ||
      (options.source && !isSourceAccessibilityVisible(options.source, doc))
    ) {
      return false;
    }
    const modal = getActiveNativeModal(doc, modalAncestor(options.source ?? null));
    if (modal && options.source && !isInNativeModalContext(options.source, modal)) return false;
    return deliver(text, modal, isCurrent);
  };

  const sink: AnnouncementSink = {
    get element() { return record.element; },
    politeness,
    messageTtlMs: finiteDuration(options.messageTtlMs ?? DEFAULT_MESSAGE_TTL_MS, DEFAULT_MESSAGE_TTL_MS),
    announce: (text) => announce(text),
    release(): void {
      if (released) return;
      released = true;
      if (deferredTimer !== undefined) record.timerHost.clearTimeout(deferredTimer);
      deferredTimer = undefined;
      deferredMessages = [];
      releaseRecord();
    },
  };
  batchedSinks.set(sink, (text, onResult, isCurrent) => {
    enqueueBatchedAnnouncement(doc, {
      source: options.source,
      canDeliver: (modal) => (isCurrent ? isCurrent() : true) && canDeliver(text, modal),
      deliver: (modal) => deliver(text, modal, isCurrent),
      onResult,
    });
  });
  return sink;
}
