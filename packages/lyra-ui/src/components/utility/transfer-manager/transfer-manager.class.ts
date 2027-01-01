import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { autoIsolate, bdi } from '../../../internal/bidi.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { finiteDuration, finiteInteger } from '../../../internal/numbers.js';
import { byteFormat, formatByteAmount, formatByteSize } from '../../../internal/bytes.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { holdFocus, repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';
import { chevronIcon, closeIcon, pauseIcon, playIcon, retryIcon, trashIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPreloadGate, preloadLazyChildren } from '../../../internal/preload-lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { tag } from '../../../internal/prefix.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraPaginationChangeDetail } from '../../data/pagination/pagination.class.js';
import { rowFocusTarget, safeAction, TransferRowFocusController } from './transfer-manager-focus.js';
import {
  canTransferRowAction, eligibleTransferIds, isTransferRowActionEnabled, normalizeTransfers, sampleTransfers, totalTransferMetrics,
  transferMetrics, wholeProgress, type LyraTransfer, type LyraTransferCustomAction, type LyraTransferCustomActionDetail,
  type TransferBulkAction, type TransferMetrics, type TransferSample,
} from './transfer-manager-metrics.js';
import { styles } from './transfer-manager.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel, LYRA_DEFAULT_collapse, LYRA_DEFAULT_connectorManagerStatusChanged, LYRA_DEFAULT_envListLimit, LYRA_DEFAULT_expand, LYRA_DEFAULT_pause, LYRA_DEFAULT_remove, LYRA_DEFAULT_retry, LYRA_DEFAULT_showMoreCount, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_transferManagerBytes, LYRA_DEFAULT_transferManagerCancelAll, LYRA_DEFAULT_transferManagerCancelled, LYRA_DEFAULT_transferManagerClearFinished, LYRA_DEFAULT_transferManagerCount, LYRA_DEFAULT_transferManagerEmpty, LYRA_DEFAULT_transferManagerEta, LYRA_DEFAULT_transferManagerItemAction, LYRA_DEFAULT_transferManagerLabel, LYRA_DEFAULT_transferManagerPauseAll, LYRA_DEFAULT_transferManagerPaused, LYRA_DEFAULT_transferManagerResume, LYRA_DEFAULT_transferManagerResumeAll, LYRA_DEFAULT_transferManagerRetryAll, LYRA_DEFAULT_transferManagerUnknownEta } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraTransfer, LyraTransferAction, LyraTransferAllowedAction, LyraTransferCustomAction,
  LyraTransferCustomActionDetail, LyraTransferStatus,
} from './transfer-manager-metrics.js';
export type LyraTransferPlacement = 'header' | 'floating';
export interface LyraTransferActionDetail { readonly ids: readonly string[]; }
export interface LyraTransferManagerEventMap {
  'lr-transfer-pause': CustomEvent<LyraTransferActionDetail>;
  'lr-transfer-resume': CustomEvent<LyraTransferActionDetail>;
  'lr-transfer-cancel': CustomEvent<LyraTransferActionDetail>;
  'lr-transfer-retry': CustomEvent<LyraTransferActionDetail>;
  'lr-transfer-clear': CustomEvent<LyraTransferActionDetail>;
  'lr-transfer-action': CustomEvent<LyraTransferCustomActionDetail>;
  'lr-page-change': CustomEvent<LyraPaginationChangeDetail>;
}

const ACTIONS = ['pause', 'resume', 'cancel', 'retry'] as const;
const BULK_ACTIONS = [...ACTIONS, 'clear'] as const;
const ACTION_LABEL = {
  pause: 'pause', resume: 'transferManagerResume', cancel: 'cancel', retry: 'retry', clear: 'remove',
} as const;
const BULK_LABEL = {
  pause: 'transferManagerPauseAll', resume: 'transferManagerResumeAll',
  cancel: 'transferManagerCancelAll', retry: 'transferManagerRetryAll',
  clear: 'transferManagerClearFinished',
} as const;
const STATUS_LABEL = {
  queued: 'statusPending', active: 'statusRunning', paused: 'transferManagerPaused', done: 'statusSuccess',
  error: 'statusError', cancelled: 'transferManagerCancelled',
} as const;
const ACTION_ICON = { pause: pauseIcon, resume: playIcon, cancel: closeIcon, retry: retryIcon, clear: trashIcon } as const;
const PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 1000;
const placementConverter = literalSetConverter<LyraTransferPlacement>(['header', 'floating'], 'header');

/**
 * Displays caller-controlled transfers, per-item and overall progress, throughput and remaining time.
 * Assign a new transfers snapshot when a counter or status changes. Transfer controls request an
 * action from the application, which performs the operation and supplies the next snapshot.
 * Throughput and remaining time expire after ten seconds without a new snapshot, so a stalled
 * connection reads as unknown rather than as its last speed; supply a fresh snapshot (even with
 * unchanged counters) at least that often while transfers are active. Completion and failure of
 * a transfer are announced to assistive technology, with the row's own `statusText` when it has
 * one; counter updates are not.
 *
 * The queue admits the first 10,000 entries. A notice shows how many more were left out, and
 * `omittedCount` reports that number to the application.
 *
 * When the row holding focus is removed, focus moves to the target named by `focusAfterRemoval`,
 * else to the next row, else to the previous row, else to the disclosure or the region. In a row it
 * goes to the same action when that is pause, resume or retry, and else to the row itself: moved focus
 * never lands on cancel, remove or a custom action, where another Enter could do harm.
 *
 * @customElement lr-transfer-manager
 * @slot content-<id> - Dynamic, one per transfer id (e.g. `slot="content-photo-7"`). Interactive or
 *   rich content under that transfer's row, such as a form that finishes the upload. It replaces the
 *   `renderContent` output of the same row and is shown while the row is.
 * @slot icon-<id> - Dynamic, one per transfer id (e.g. `slot="icon-photo-7"`). Decorative icon before
 *   the transfer's name, such as its file type; hidden from assistive technology.
 * @event lr-transfer-pause - Requests pausing queued or active transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-resume - Requests resuming paused transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-cancel - Requests cancelling queued, active or paused transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-retry - Requests retrying failed or cancelled transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-clear - Requests removing completed, failed or cancelled transfers from the queue. Detail contains eligible ids in input order.
 * @event lr-transfer-action - Requests a custom per-row action supplied in `transfer.actions`. Detail is `{ transferId, actionId }`.
 * @event lr-page-change - The reader opened another page of `with-pagination`. Detail is
 *   `{ page, pageSize, offset }`; `page` already has the new value.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The named transfer region.
 * @csspart header - The disclosure header.
 * @csspart disclosure - The expand or collapse button.
 * @csspart summary - Aggregate transfer metrics.
 * @csspart overall-progress - Native progress indicator for the entire queue.
 * @csspart panel - The collapsible bulk controls and transfer list.
 * @csspart bulk-actions - Available queue actions.
 * @csspart list - The ordered transfer rows.
 * @csspart item - One transfer row.
 * @csspart name - The transfer name.
 * @csspart status - The localized transfer state.
 * @csspart detail - Optional plain-text transfer context.
 * @csspart content - Wrapper of the `renderContent` output under one row.
 * @csspart metrics - The byte, rate and remaining-time values.
 * @csspart bytes - Transferred and known total bytes.
 * @csspart rate - The measured transfer rate.
 * @csspart eta - The estimated time remaining.
 * @csspart progress - A transfer's native progress indicator.
 * @csspart item-actions - Available actions for one transfer.
 * @csspart action - A transfer action or the button revealing additional rows.
 * @csspart action-icon - Decorative icon inside a row action button.
 * @csspart pagination - The page controls shown by `with-pagination` for more than one page.
 * @csspart limit - The notice counting transfers left out beyond the admission limit.
 * @csspart empty - The empty queue message.
 * @cssprop [--lr-transfer-manager-z-index=var(--lr-layer-popover)] - Stacking layer of the floating manager (`placement="floating"`).
 * @status experimental
 * @since 33.3.0
 */
export class LyraTransferManager extends LyraElement<LyraTransferManagerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    cancel: LYRA_DEFAULT_cancel,
    collapse: LYRA_DEFAULT_collapse,
    connectorManagerStatusChanged: LYRA_DEFAULT_connectorManagerStatusChanged,
    envListLimit: LYRA_DEFAULT_envListLimit,
    expand: LYRA_DEFAULT_expand,
    pause: LYRA_DEFAULT_pause,
    remove: LYRA_DEFAULT_remove,
    retry: LYRA_DEFAULT_retry,
    showMoreCount: LYRA_DEFAULT_showMoreCount,
    statusError: LYRA_DEFAULT_statusError,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    transferManagerBytes: LYRA_DEFAULT_transferManagerBytes,
    transferManagerCancelAll: LYRA_DEFAULT_transferManagerCancelAll,
    transferManagerCancelled: LYRA_DEFAULT_transferManagerCancelled,
    transferManagerClearFinished: LYRA_DEFAULT_transferManagerClearFinished,
    transferManagerCount: LYRA_DEFAULT_transferManagerCount,
    transferManagerEmpty: LYRA_DEFAULT_transferManagerEmpty,
    transferManagerEta: LYRA_DEFAULT_transferManagerEta,
    transferManagerItemAction: LYRA_DEFAULT_transferManagerItemAction,
    transferManagerLabel: LYRA_DEFAULT_transferManagerLabel,
    transferManagerPauseAll: LYRA_DEFAULT_transferManagerPauseAll,
    transferManagerPaused: LYRA_DEFAULT_transferManagerPaused,
    transferManagerResume: LYRA_DEFAULT_transferManagerResume,
    transferManagerResumeAll: LYRA_DEFAULT_transferManagerResumeAll,
    transferManagerRetryAll: LYRA_DEFAULT_transferManagerRetryAll,
    transferManagerUnknownEta: LYRA_DEFAULT_transferManagerUnknownEta,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  /** @internal A rate older than this without a new snapshot no longer measures the connection. */
  static staleRateMs = 10_000;
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-transfer-pause', 'lr-transfer-resume', 'lr-transfer-cancel', 'lr-transfer-retry', 'lr-transfer-clear',
    'lr-transfer-action', 'lr-page-change',
  ]);
  // Every ID array is freshly allocated and frozen before dispatch; retain the complete selection.
  // Keep the protected override shape compatible with subclasses that configure the original events.
  protected static override readonly identityEventDetailProperties: Readonly<{
    'lr-transfer-pause': string[];
    'lr-transfer-resume': string[];
    'lr-transfer-cancel': string[];
    'lr-transfer-retry': string[];
  }> = Object.freeze({
    'lr-transfer-pause': ['ids'], 'lr-transfer-resume': ['ids'], 'lr-transfer-cancel': ['ids'], 'lr-transfer-retry': ['ids'],
    'lr-transfer-clear': ['ids'],
  });

  private rows: readonly LyraTransfer[] = Object.freeze([]);
  private inputRef?: WeakRef<readonly LyraTransfer[]>;
  /** Immutable transfer snapshots. Invalid entries and later duplicate IDs are omitted. */
  @property({ attribute: false })
  get transfers(): readonly LyraTransfer[] { return this.rows; }
  set transfers(value: readonly LyraTransfer[]) {
    const referenceable = value !== null && typeof value === 'object';
    if (value === this.rows || (referenceable && this.inputRef?.deref() === value)) return;
    this.omitted = 0;
    this.rows = normalizeTransfers(value, count => { this.omitted = count; });
    this.inputRef = referenceable ? new WeakRef(value) : undefined;
  }

  private omitted = 0;
  /** How many entries of the last assigned `transfers` array lie beyond the first 10,000 and were
   *  left out. Keep your own array as the source: `transfers` returns only the admitted rows. */
  get omittedCount(): number { return this.omitted; }

  /** Renders optional content under a row, for content that needs no light DOM. Form controls
   *  belonging to a surrounding form go in the `content-<id>` slot instead. Called on every update
   *  for each shown row; a nullish value or `nothing` renders no wrapper. */
  @property({ attribute: false }) renderContent?: (
    transfer: LyraTransfer
  ) => TemplateResult | string | typeof nothing | null | undefined;

  /** Names the element that takes focus when the transfer holding it is removed, called with that
   *  transfer's id. Return nothing to keep the default, which is the next row. */
  @property({ attribute: false }) focusAfterRemoval?: (transferId: string) => HTMLElement | null | undefined;

  /** Show the rows only, without header, summary, bulk actions, empty message or frame, for use inside
   *  a form or another surface that provides them. `collapsed` has no effect meanwhile. */
  @property({ type: Boolean, reflect: true }) embedded = false;

  /** Hide the transfer list while keeping the summary and disclosure available. */
  @property({ type: Boolean, reflect: true }) collapsed = false;
  /** Place the manager in document flow or in the logical bottom-end corner. Unsupported values
   *  and removed attributes normalize to `'header'`. */
  @property({ reflect: true, converter: placementConverter })
  placement: LyraTransferPlacement = 'header';

  /** Show the built-in actions of a row as icons. Their label stays in the accessible name and the
   *  tooltip. Custom actions have their own `iconOnly`; the actions for the whole queue keep text. */
  @property({ type: Boolean, reflect: true, attribute: 'actions-icon-only' }) actionsIconOnly = false;

  /** Show one page of rows at a time with page controls, instead of adding rows with "Show more". The
   *  summary, the actions for the whole queue and the announcements still cover every transfer. */
  @property({ type: Boolean, reflect: true, attribute: 'with-pagination' }) withPagination = false;

  /** One-based page, capped at the last. Queue or page size updates follow the focused
   *  transfer unless you change pages. */
  @property({ converter: blankNumberConverter(1) }) page = 1;

  /** Rows on one page, and rows that "Show more" adds; from 1 to 1000. */
  @property({ converter: blankNumberConverter(PAGE_SIZE), attribute: 'page-size' }) pageSize = PAGE_SIZE;

  @state() private visibleCount = PAGE_SIZE;
  private samples: ReadonlyMap<string, TransferSample> = new Map();
  private summary = totalTransferMetrics(this.rows, this.samples);
  private bulkActions: readonly TransferBulkAction[] = [];
  private enabledBulkActions: ReadonlySet<TransferBulkAction> = new Set();
  /** Whether any row contributes to the overall progress percentage (not error/cancelled). */
  private hasMeasuredRows = false;
  /** Whether any row action names an `lr-icon`, so its registration is needed. */
  private namesIcons = false;
  /** IDs rendered on the latest list pass, shared with `TransferRowFocusController` to avoid DOM queries. */
  private renderedRowIds: readonly string[] = [];
  /** Rows render a slot only for content that exists, so a child's `slot` counts like its presence. */
  private readonly lightChildrenObserver = new OwnedMutationObserver(this, (records) => {
    this.rowFocus.noteSlotMoves(records);
    if (records.some(({ type, target }) => (type === 'childList' ? target : target.parentNode) === this)) this.requestUpdate();
  });
  @state() private rateStale = false;
  private staleTimer?: number;
  /** The window that scheduled `staleTimer`, so an adopted host clears it in the same realm. */
  private staleTimerHost?: Pick<Window, 'setTimeout' | 'clearTimeout'>;
  /** Each live row as last seen; undefined until the first observation after connecting. */
  private seen?: ReadonlyMap<string, LyraTransfer>;
  private seenOmitted = 0;
  /** The first row index a "Show more" activation revealed, for focus repair. */
  private revealedFrom = 0;
  /** Whether this update removes the page controls while they hold focus. */
  private pagerHadFocus = false;
  private readonly expandPreload = new LazyPreloadGate(this);
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });

  private readonly rowFocus: TransferRowFocusController;

  constructor() {
    super();
    // The neighbors of a vanished button may be cancel or remove, so only the targets named here are tried.
    repairControlFocusOnUpdate(this, control => {
      if (control.isConnected && !control.matches(':disabled')) return [];
      // A button in content from `renderContent` belongs to its row, which the row focus controller knows.
      if (!control.matches('[part~="action"], [part="disclosure"]')) return [];
      const id = control.dataset['transferId'];
      const disclosure = this.renderRoot.querySelector<HTMLButtonElement>('[part="disclosure"]');
      if (!this.listHidden && id !== undefined) {
        const row = this.rowFocus.renderedRows.find(item => item.dataset['id'] === id);
        // Focus leaving with its row is repaired by the row focus controller.
        return row ? [rowFocusTarget(row), disclosure] : [];
      }
      if (!this.listHidden && control.hasAttribute('data-more')) {
        const first = this.rowFocus.renderedRows[this.revealedFrom];
        return [first && rowFocusTarget(first), disclosure];
      }
      if (!this.listHidden && control.dataset['action']) {
        const bulk = this.renderRoot.querySelector('[part="bulk-actions"]');
        return [bulk && safeAction(bulk), disclosure ?? this.restingTarget];
      }
      return [disclosure ?? this.restingTarget];
    }, { siblings: false });
    this.rowFocus = new TransferRowFocusController(this, {
      has: id => this.rows.some(row => row.id === id),
      named: id => this.focusAfterRemoval?.(id),
      resting: () => this.restingTarget,
    });
  }

  /** Where focus rests when nothing nearer can take it: the disclosure, or the region without one. */
  private get restingTarget(): HTMLElement | null {
    const disclosure = this.renderRoot.querySelector<HTMLElement>('[part="disclosure"]');
    if (disclosure) return disclosure;
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    return base && holdFocus(base);
  }

  private get listHidden(): boolean { return this.collapsed && !this.embedded; }

  private get rowsPerPage(): number { return finiteInteger(this.pageSize, PAGE_SIZE, 1, MAX_PAGE_SIZE); }

  private get shownPage(): number {
    return finiteInteger(this.page, 1, 1, Math.max(1, Math.ceil(this.rows.length / this.rowsPerPage)));
  }

  private get pagerShown(): boolean {
    return this.withPagination && !this.listHidden && this.rows.length > this.rowsPerPage;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hydratingRender) this.seedFirstRenderState(() => this.requestUpdate());
    this.lightChildrenObserver.observe(this, { childList: true, subtree: true, attributeFilter: ['slot'] });
    if (this.hasUpdated) {
      this.observeRows();
      this.sample();
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    this.expandPreload.cancel();
    super.disconnectedCallback();
    this.lightChildrenObserver.clear();
    this.samples = new Map();
    this.seen = undefined;
    this.clearStaleTimer();
  }

  private clearStaleTimer(): void {
    if (this.staleTimer !== undefined) (this.staleTimerHost ?? globalThis).clearTimeout(this.staleTimer);
    this.staleTimer = undefined;
    this.staleTimerHost = undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('collapsed') || changed.has('embedded')) {
      this.expandPreload.cancel();
    }
    if (changed.has('transfers')) {
      this.sample();
      this.visibleCount = Math.max(this.rowsPerPage, Math.min(this.visibleCount, this.rows.length));
    }
    if (changed.has('pageSize') || (this.listHidden && (changed.has('collapsed') || changed.has('embedded')))) {
      this.visibleCount = this.rowsPerPage;
    }
    const follow = this.withPagination && !this.listHidden && !changed.has('page') &&
      (changed.has('transfers') || changed.has('pageSize'));
    // A queue assignment can schedule rendering ahead of the slot observer's callback.
    this.rowFocus.noteSlotMoves(this.lightChildrenObserver.takeRecords());
    const page = this.rowFocus.capture(this.renderedRowIds, this.rows, follow ? this.rowsPerPage : undefined);
    // An empty queue may still be loading, so it leaves the page the application asked for.
    if (this.withPagination && this.rows.length > 0) this.page = page ?? this.shownPage;
    this.pagerHadFocus = !this.pagerShown && this.hasUpdated && shadowFocusTarget(this)?.getAttribute('part') === 'pagination';
  }

  private needsLazyChild(name: string): boolean {
    if (typeof document === 'undefined' || typeof customElements === 'undefined' || this.ownerDocument !== document) return true;
    const root = this.renderRoot as { customElementRegistry?: CustomElementRegistry | null; customElements?: CustomElementRegistry | null };
    const registry = root.customElementRegistry ?? root.customElements;
    if (registry && registry !== customElements) return true;
    return customElements.get(tag(name)) === undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (
      (this.namesIcons && this.needsLazyChild('icon')) ||
      (this.pagerShown && this.needsLazyChild('pagination'))
    ) {
      ensureLazyChildren(this, 'transfer-manager', this.pagerShown); // a missing icon hides nothing
    }
    if (!this.isConnected) return;
    if (this.pagerHadFocus) {
      const row = this.rowFocus.renderedRows[0];
      focusFirstAvailable(row ? holdFocus(row) : this.restingTarget);
    }
    // The first observation after connecting is silent, so mounting never announces. Afterwards a
    // row entering done or error is announced, including one that arrives already finished; the
    // map holds only live rows, so a cleared id that returns is announced again.
    const previous = this.seen;
    if (previous === undefined) {
      this.observeRows();
      return;
    }
    if (!changed.has('transfers')) return;
    for (const row of this.rows) {
      if (row.announce === false) continue;
      const before = previous.get(row.id);
      // A finished row whose own status text changes or goes away reads differently, so it is announced again.
      if (before?.status === row.status && before.statusText === row.statusText) continue;
      const politeness = row.status === 'error' ? 'assertive'
        : row.status === 'done' || (row.announce && before) ? 'polite' : undefined;
      if (!politeness) continue;
      this.announcements.announce(this.localize('connectorManagerStatusChanged', undefined, {
        name: row.name, status: row.statusText ?? this.localize(STATUS_LABEL[row.status]),
      }), politeness);
    }
    if (this.omitted > 0 && this.seenOmitted === 0) this.announcements.announcePolite(this.limitText());
    this.observeRows();
  }

  private observeRows(): void {
    this.seen = new Map(this.rows.map(row => [row.id, row]));
    this.seenOmitted = this.omitted;
  }

  private limitText(): string {
    return this.localize('envListLimit', undefined, {
      count: this.formatLocaleNumber(this.rows.length), omitted: this.formatLocaleNumber(this.omitted),
    });
  }

  private sample(): void {
    const rows = this.rows;
    const now = this.ownerDocument?.defaultView?.performance.now();
    if (this.isConnected && now !== undefined) this.samples = sampleTransfers(rows, this.samples, now);
    this.rateStale = false;
    this.clearStaleTimer();
    let hasActive = false;
    let hasMeasured = false;
    let namesIcons = false;
    let canMask = 0;
    let enabledMask = 0;
    const allActionsMask = (1 << BULK_ACTIONS.length) - 1;
    // Fuse active/measured/icon/bulk-action checks into one early-exiting pass over the queue.
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex]!;
      if (!hasActive && row.status === 'active') hasActive = true;
      if (!hasMeasured && row.status !== 'error' && row.status !== 'cancelled') hasMeasured = true;
      if (!namesIcons && row.actions) {
        for (let actionIndex = 0; actionIndex < row.actions.length; actionIndex += 1) {
          if (row.actions[actionIndex]!.iconName !== undefined) {
            namesIcons = true;
            break;
          }
        }
      }
      if (canMask !== allActionsMask || enabledMask !== allActionsMask) {
        for (let i = 0; i < BULK_ACTIONS.length; i += 1) {
          const bit = 1 << i;
          if ((canMask & bit) !== 0 && (enabledMask & bit) !== 0) continue;
          const action = BULK_ACTIONS[i]!;
          if ((canMask & bit) === 0 && canTransferRowAction(row, action)) canMask |= bit;
          if ((enabledMask & bit) === 0 && isTransferRowActionEnabled(row, action)) {
            canMask |= bit;
            enabledMask |= bit;
          }
        }
      }
      if (hasActive && hasMeasured && namesIcons && canMask === allActionsMask && enabledMask === allActionsMask) {
        break;
      }
    }
    const view = this.ownerDocument?.defaultView;
    if (this.isConnected && view && hasActive) {
      const delay = finiteDuration((this.constructor as typeof LyraTransferManager).staleRateMs, 10_000);
      this.staleTimerHost = view;
      this.staleTimer = view.setTimeout(() => { this.staleTimer = undefined; this.staleTimerHost = undefined; this.rateStale = true; }, delay);
    }
    this.summary = totalTransferMetrics(rows, this.samples);
    this.hasMeasuredRows = hasMeasured;
    this.bulkActions = BULK_ACTIONS.filter((_, i) => (canMask & (1 << i)) !== 0);
    this.enabledBulkActions = new Set(BULK_ACTIONS.filter((_, i) => (enabledMask & (1 << i)) !== 0));
    this.namesIcons = namesIcons;
  }

  private requestAction(action: TransferBulkAction, id?: string): void {
    let ids: readonly string[];
    if (id === undefined) {
      ids = eligibleTransferIds(this.rows, action);
    } else {
      const row = this.rows.find(item => item.id === id);
      if (!row || !isTransferRowActionEnabled(row, action)) return;
      ids = Object.freeze([id]);
    }
    if (!ids.length) return;
    switch (action) {
      case 'pause': this.emit('lr-transfer-pause', { ids }); break;
      case 'resume': this.emit('lr-transfer-resume', { ids }); break;
      case 'cancel': this.emit('lr-transfer-cancel', { ids }); break;
      case 'retry': this.emit('lr-transfer-retry', { ids }); break;
      case 'clear': this.emit('lr-transfer-clear', { ids }); break;
    }
  }

  private requestCustomAction(transferId: string, actionId: string): void {
    const row = this.rows.find(item => item.id === transferId);
    const custom = row?.actions?.find(item => item.id === actionId);
    if (!row || !custom || custom.disabled === true) return;
    this.emit('lr-transfer-action', Object.freeze({ transferId, actionId }));
  }

  private actionButton(action: TransferBulkAction, row?: LyraTransfer): TemplateResult {
    const label = row ? this.localize(ACTION_LABEL[action]) : this.localize(BULK_LABEL[action]);
    // Not natively disabled: the action that was just activated keeps focus while its request is pending.
    const disabled = row ? !isTransferRowActionEnabled(row, action) : !this.enabledBulkActions.has(action);
    const name = row ? this.localize('transferManagerItemAction', undefined, { action: label, name: row.name }) : nothing;
    const iconOnly = row !== undefined && this.actionsIconOnly;
    return html`<button type="button" part="action" data-action=${action} data-transfer-id=${row?.id ?? nothing}
      aria-disabled=${String(disabled)}
      aria-label=${name} title=${iconOnly ? name : nothing} ?data-icon-only=${iconOnly}
      @click=${() => this.requestAction(action, row?.id)}>${
      iconOnly ? html`<span part="action-icon" aria-hidden="true">${ACTION_ICON[action]()}</span>` : label
    }</button>`;
  }

  private customActionButton(custom: LyraTransferCustomAction, row: LyraTransfer): TemplateResult {
    const icon = custom.iconName
      ? html`<lr-icon .strings=${this.strings} name=${custom.iconName} library=${ifDefined(custom.iconLibrary)}></lr-icon>`
      : custom.icon;
    const iconOnly = custom.iconOnly === true && icon !== undefined;
    const name = this.localize('transferManagerItemAction', undefined, { action: custom.label, name: row.name });
    return html`<button type="button" part="action" data-custom-action=${custom.id} data-transfer-id=${row.id}
      aria-label=${name} title=${iconOnly ? name : nothing} ?data-icon-only=${iconOnly}
      ?disabled=${custom.disabled === true}
      @click=${() => this.requestCustomAction(row.id, custom.id)}>${
      icon ? html`<span part="action-icon" aria-hidden="true">${icon}</span>` : nothing
    }${iconOnly ? nothing : custom.label}</button>`;
  }

  private rowBuiltInActions(row: LyraTransfer): readonly TransferBulkAction[] {
    const candidates: readonly TransferBulkAction[] = row.allowedActions !== undefined ? BULK_ACTIONS : ACTIONS;
    return candidates.filter(action => canTransferRowAction(row, action));
  }

  private duration(seconds: number): string {
    const unit = seconds >= 3600 ? 'hour' : seconds >= 60 ? 'minute' : 'second';
    // Hours keep one decimal so 61 minutes reads 1.1 hr, never a rounded-up 2 hr.
    const step = unit === 'hour' ? 360 : unit === 'minute' ? 60 : 1;
    const divisor = unit === 'hour' ? 3600 : step;
    // Divide before scaling so an extreme finite estimate cannot overflow to infinity.
    return getNumberFormat(this.effectiveLocale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 })
      .format(Math.ceil(seconds / step) / (divisor / step));
  }

  private rate(bytesPerSecond: number): string {
    const result = byteFormat(bytesPerSecond, 'byte', 'short', 1000, 1, 'second');
    return formatByteAmount(this.effectiveLocale, result.amount, result);
  }

  /** Amounts and the messages around them are isolated: an amount such as "1,2 Mo/s" would otherwise
   *  be reordered in a page of the other direction. */
  private metrics(value: TransferMetrics): TemplateResult {
    const locale = this.effectiveLocale;
    const done = formatByteSize(value.bytesDone, locale);
    const bytes = value.bytesTotal === undefined ? done : this.localize('transferManagerBytes', undefined, {
      done: autoIsolate(done), total: autoIsolate(formatByteSize(value.bytesTotal, locale)),
    });
    const measured = value.active && !this.rateStale;
    const rate = !measured || value.bytesPerSecond === undefined ? undefined : this.rate(value.bytesPerSecond);
    const eta = !value.active ? undefined : !measured || value.etaSeconds === undefined ? this.localize('transferManagerUnknownEta')
      : this.localize('transferManagerEta', undefined, { duration: autoIsolate(this.duration(value.etaSeconds)) });
    return html`<div part="metrics"><span part="bytes">${autoIsolate(bytes)}</span>${
      rate === undefined ? nothing : html`<span part="rate">${autoIsolate(rate)}</span>`
    }${
      eta === undefined ? nothing : html`<span part="eta">${autoIsolate(eta)}</span>`
    }</div>`;
  }

  private activeSlottedNames(): ReadonlySet<string> | undefined {
    if (this.childElementCount === 0) return undefined;
    const names = new Set<string>();
    const children = this.children;
    for (let index = 0; index < children.length; index += 1) {
      const slotName = attributeOf(children[index]!, 'slot');
      if (slotName) names.add(slotName);
    }
    return names.size > 0 ? names : undefined;
  }

  private renderRow(
    row: LyraTransfer,
    index: number,
    slottedNames: ReadonlySet<string> | undefined,
  ): TemplateResult {
    const value = transferMetrics(row, this.samples.get(row.id));
    const content = this.renderContent?.(row) ?? nothing;
    const iconSlot = `icon-${row.id}`;
    const contentSlot = `content-${row.id}`;
    // The server cannot see light children, so it renders both slots; an unused one goes after hydration.
    const hasIconSlot = this.renderSlotPresence(slottedNames?.has(iconSlot) === true);
    const hasContentSlot = this.renderSlotPresence(slottedNames?.has(contentSlot) === true);
    const fallbackContent =
      content === nothing || content === '' ? nothing : html`<div part="content">${content}</div>`;
    return html`<li part="item" data-id=${row.id} data-status=${row.status}
      aria-posinset=${index + 1} aria-setsize=${this.rows.length}
    ><div class="title">${hasIconSlot ? html`<slot name=${iconSlot} aria-hidden="true"></slot>` : nothing}<bdi part="name">${row.name}</bdi></div><span part="status" data-status-variant=${row.statusVariant ?? nothing}>${
      row.statusText === undefined ? this.localize(STATUS_LABEL[row.status]) : bdi(row.statusText)
    }</span>${
      row.detail ? html`<bdi part="detail">${row.detail}</bdi>` : nothing
    }${row.showProgress === false ? nothing : html`<progress part="progress" max="100" value=${value.progress ?? nothing} aria-label=${row.name}></progress>`}${
      row.showMetrics === false ? nothing : this.metrics(value)
    }<div part="item-actions">${repeat(this.rowBuiltInActions(row), action => action,
      action => this.actionButton(action, row))}${row.actions ? repeat(row.actions, custom => custom.id,
      custom => this.customActionButton(custom, row)) : nothing}</div>${
      hasContentSlot ? html`<slot name=${contentSlot}>${fallbackContent}</slot>` : fallbackContent
    }</li>`;
  }

  private renderList(): TemplateResult {
    const count = this.rows.length;
    const size = this.rowsPerPage;
    const start = this.withPagination ? (this.shownPage - 1) * size : 0;
    const end = this.withPagination ? start + size : this.visibleCount;
    const more = this.withPagination ? 0 : Math.min(size, count - this.visibleCount);
    const slice = count ? this.rows.slice(start, end) : [];
    this.renderedRowIds = slice.map(row => row.id);
    const slottedNames = count ? this.activeSlottedNames() : undefined;
    // Slot discovery can render again before the pager hydrates. Rewriting the same strings
    // then would look like new client data and discard its server controls.
    return html`${count ? html`<ul part="list" role="list" @focusin=${this.rowFocus.onFocusin} @focusout=${this.rowFocus.onFocusout}>${
      repeat(slice, row => row.id, (row, index) => this.renderRow(row, start + index, slottedNames))
    }</ul>` : this.embedded ? nothing : html`<p part="empty">${this.localize('transferManagerEmpty')}</p>`}${
      more > 0 ? html`<button type="button" part="action" data-more @click=${() => { this.revealedFrom = this.visibleCount; this.visibleCount += size; }}>${
        this.localize('showMoreCount', undefined, { count: this.formatLocaleNumber(more), pluralCount: more })
      }</button>` : nothing
    }${this.pagerShown ? html`<lr-pagination part="pagination" format="compact" with-summary
      .strings=${guard([this.strings], () => this.strings)}
      .page=${this.shownPage} .pageSize=${size} .total=${count} @lr-page-change=${this.onPageChange}
      @lr-before-page-change=${stopChildEvent} @lr-activate=${stopChildEvent}
      @focus=${stopChildEvent} @blur=${stopChildEvent}></lr-pagination>` : nothing}`;
  }

  private onPageChange = (event: CustomEvent<LyraPaginationChangeDetail>): void => {
    event.stopPropagation();
    const { page, pageSize, offset } = event.detail;
    this.page = page;
    this.emit('lr-page-change', Object.freeze({ page, pageSize, offset }));
  };

  private onDisclosureClick = (): void => {
    if (!this.collapsed) {
      this.expandPreload.cancel();
      this.collapsed = true;
      return;
    }
    if (this.expandPreload.active) {
      this.expandPreload.cancel();
      return;
    }
    const needed: string[] = [];
    if (this.withPagination && this.rows.length > this.rowsPerPage) needed.push('pagination');
    if (this.namesIcons) needed.push('icon');
    if (this.expandPreload.run(preloadLazyChildren(this, 'transfer-manager', needed), async () => {
      if (!this.isConnected || !this.collapsed || this.embedded) return;
      this.collapsed = false;
      await super.getUpdateComplete();
    })) return;
    this.collapsed = false;
  };

  override render(): TemplateResult {
    const label = hostAriaLabel(this) ?? this.localize('transferManagerLabel');
    const limit = this.omitted > 0 ? html`<p part="limit" role="note">${this.limitText()}</p>` : nothing;
    if (this.embedded) {
      return html`<section part="base" aria-label=${label}>${renderMissingNotice(this)}${limit}<div part="panel">${this.renderList()}</div></section>`;
    }
    const count = this.rows.length;
    const countLabel = this.localize('transferManagerCount', undefined, { count: this.formatLocaleNumber(count), pluralCount: count });
    // Failed and cancelled rows leave the aggregate, so a queue of only those has no percentage.
    const measured = this.hasMeasuredRows;
    if (this.collapsed) this.renderedRowIds = [];
    const whole = measured ? wholeProgress(this.summary) : undefined;
    const percent = whole === undefined ? undefined
      : this.formatLocaleNumber(whole / 100, { style: 'percent', maximumFractionDigits: 0 });
    const action = this.collapsed ? this.localize('expand') : this.localize('collapse');
    return html`<section part="base" aria-label=${label}><div part="header"><button part="disclosure" type="button" aria-expanded=${String(!this.collapsed)}
      aria-controls="panel" aria-description=${action}
      @click=${this.onDisclosureClick}
    ><span class="chevron" aria-hidden="true">${chevronIcon()}</span>${bdi(countLabel)}${
      // The single space keeps the count and percentage separate words in the accessible name; the
      // flex gap already separates them visually, so it never renders.
      percent === undefined ? nothing : html` <span>${bdi(percent)}</span>`
    }</button></div><div part="summary"><progress part="overall-progress" aria-label=${label} max="100" value=${this.summary.progress ?? nothing}></progress>${
      this.collapsed || !count ? nothing : this.metrics(this.summary)
    }</div>${renderMissingNotice(this)}${limit}<div part="panel" id="panel" ?hidden=${this.collapsed}>${this.collapsed ? nothing : html`<div part="bulk-actions">${
      repeat(this.bulkActions, action => action, action => this.actionButton(action))
    }</div>${this.renderList()}`}</div></section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-transfer-manager': LyraTransferManager; }
}
