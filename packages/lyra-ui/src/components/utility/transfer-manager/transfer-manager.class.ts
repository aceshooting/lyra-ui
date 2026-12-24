import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { byteFormat, formatByteAmount, formatByteSize } from '../../../internal/bytes.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { staticFocusTarget, TransferRowFocusController } from './transfer-manager-focus.js';
import {
  canTransferRowAction, eligibleTransferIds, isTransferRowActionEnabled, normalizeTransfers, sampleTransfers, totalTransferMetrics,
  transferMetrics, type LyraTransfer, type LyraTransferCustomAction, type LyraTransferCustomActionDetail,
  type TransferBulkAction, type TransferMetrics, type TransferSample,
} from './transfer-manager-metrics.js';
import { styles } from './transfer-manager.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_envListLimit } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_collapse, LYRA_DEFAULT_connectorManagerStatusChanged, LYRA_DEFAULT_expand, LYRA_DEFAULT_pause, LYRA_DEFAULT_remove, LYRA_DEFAULT_retry, LYRA_DEFAULT_showMoreCount, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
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
const ENABLED_BUTTON = 'button:not(:disabled):not([aria-disabled="true"])';
const PAGE_SIZE = 100;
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
 * else to the next row (the same action there, or the row itself), else to the previous row, else to
 * the disclosure or the region.
 *
 * @customElement lr-transfer-manager
 * @slot content-<id> - Dynamic, one per transfer id (e.g. `slot="content-photo-7"`). Interactive or
 *   rich content under that transfer's row, such as a form that finishes the upload. It replaces the
 *   `renderContent` output of the same row and is shown while the row is.
 * @event lr-transfer-pause - Requests pausing queued or active transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-resume - Requests resuming paused transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-cancel - Requests cancelling queued, active or paused transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-retry - Requests retrying failed or cancelled transfers. Detail contains eligible ids in input order.
 * @event lr-transfer-clear - Requests removing completed, failed or cancelled transfers from the queue. Detail contains eligible ids in input order.
 * @event lr-transfer-action - Requests a custom per-row action supplied in `transfer.actions`. Detail is `{ transferId, actionId }`.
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
 * @csspart action-icon - Optional decorative leading icon inside a custom row action button.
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

  static override styles = [LyraElement.styles, styles];
  /** @internal A rate older than this without a new snapshot no longer measures the connection. */
  static staleRateMs = 10_000;
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-transfer-pause', 'lr-transfer-resume', 'lr-transfer-cancel', 'lr-transfer-retry', 'lr-transfer-clear',
    'lr-transfer-action',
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
  private _placement: LyraTransferPlacement = 'header';

  /** Place the manager in document flow or in the logical bottom-end corner. Unsupported values
   *  and removed attributes normalize to `'header'`. */
  @property({ reflect: true, converter: placementConverter })
  get placement(): LyraTransferPlacement {
    return this._placement;
  }
  set placement(next: LyraTransferPlacement) {
    const normalized = placementConverter.normalizeReflected(this, 'placement', next);
    const old = this._placement;
    if (old === normalized) return;
    this._placement = normalized;
    this.requestUpdate('placement', old);
  }

  @state() private visibleCount = PAGE_SIZE;
  private samples: ReadonlyMap<string, TransferSample> = new Map();
  private summary = totalTransferMetrics(this.rows, this.samples);
  private bulkActions: readonly TransferBulkAction[] = [];
  private enabledBulkActions: ReadonlySet<TransferBulkAction> = new Set();
  /** Whether any row action names an `lr-icon`, so its registration is needed. */
  private namesIcons = false;
  @state() private rateStale = false;
  private staleTimer?: number;
  /** The window that scheduled `staleTimer`, so an adopted host clears it in the same realm. */
  private staleTimerHost?: Pick<Window, 'setTimeout' | 'clearTimeout'>;
  /** Each live row as last seen; undefined until the first observation after connecting. */
  private seen?: ReadonlyMap<string, LyraTransfer>;
  private seenOmitted = 0;
  /** The first row index a "Show more" activation revealed, for focus repair. */
  private revealedFrom = 0;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });

  private readonly rowFocus: TransferRowFocusController;

  constructor() {
    super();
    repairControlFocusOnUpdate(this, control => {
      const id = control.dataset['transferId'];
      const disclosure = this.renderRoot.querySelector<HTMLButtonElement>('[part="disclosure"]');
      const firstAction = (row?: HTMLElement): HTMLButtonElement | null | undefined => row?.querySelector<HTMLButtonElement>(ENABLED_BUTTON);
      if (!this.listHidden && id !== undefined) {
        const row = [...this.renderRoot.querySelectorAll<HTMLElement>('[part="item"]')].find(item => item.dataset['id'] === id);
        // Focus leaving with its row is repaired by the row focus controller.
        return row ? [firstAction(row), disclosure] : [];
      }
      if (!this.listHidden && control.hasAttribute('data-more')) {
        const revealed = [...this.renderRoot.querySelectorAll<HTMLElement>('[part="item"]')].slice(this.revealedFrom);
        const actions = revealed.map(firstAction);
        const [first] = revealed;
        return [...actions, first && !actions.some(Boolean) ? staticFocusTarget(first) : undefined, disclosure];
      }
      if (!this.listHidden && control.dataset['action']) {
        return [this.renderRoot.querySelector<HTMLButtonElement>(`[part="bulk-actions"] ${ENABLED_BUTTON}`), disclosure ?? this.restingTarget];
      }
      return [disclosure ?? this.restingTarget];
    });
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
    return base && staticFocusTarget(base);
  }

  private get listHidden(): boolean { return this.collapsed && !this.embedded; }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.observeRows();
      this.sample();
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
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
    if (changed.has('transfers')) {
      this.sample();
      this.visibleCount = Math.max(PAGE_SIZE, Math.min(this.visibleCount, this.rows.length));
    }
    if (this.listHidden && (changed.has('collapsed') || changed.has('embedded'))) this.visibleCount = PAGE_SIZE;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.namesIcons) ensureLazyChildren(this, 'transfer-manager');
    if (!this.isConnected) return;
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
      const before = previous.get(row.id);
      // A finished row whose own status text changes reads differently, so it is announced again.
      if (before?.status === row.status && (row.statusText === undefined || before.statusText === row.statusText)) continue;
      const politeness = row.status === 'done' ? 'polite' : row.status === 'error' ? 'assertive' : undefined;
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
    const now = this.ownerDocument?.defaultView?.performance.now();
    if (this.isConnected && now !== undefined) this.samples = sampleTransfers(this.rows, this.samples, now);
    this.rateStale = false;
    this.clearStaleTimer();
    const view = this.ownerDocument?.defaultView;
    if (this.isConnected && view && this.rows.some(row => row.status === 'active')) {
      const delay = finiteDuration((this.constructor as typeof LyraTransferManager).staleRateMs, 10_000);
      this.staleTimerHost = view;
      this.staleTimer = view.setTimeout(() => { this.staleTimer = undefined; this.staleTimerHost = undefined; this.rateStale = true; }, delay);
    }
    this.summary = totalTransferMetrics(this.rows, this.samples);
    this.bulkActions = BULK_ACTIONS.filter(action => this.rows.some(row => canTransferRowAction(row, action)));
    this.enabledBulkActions = new Set(this.bulkActions.filter(action => this.rows.some(row => isTransferRowActionEnabled(row, action))));
    this.namesIcons = this.rows.some(row => row.actions?.some(action => action.iconName !== undefined));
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
    return html`<button type="button" part="action" data-action=${action} data-transfer-id=${row?.id ?? nothing}
      aria-disabled=${String(disabled)}
      aria-label=${row ? this.localize('transferManagerItemAction', undefined, { action: label, name: row.name }) : nothing}
      @click=${() => this.requestAction(action, row?.id)}>${label}</button>`;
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

  private metrics(value: TransferMetrics): TemplateResult {
    const locale = this.effectiveLocale;
    const done = formatByteSize(value.bytesDone, locale);
    const bytes = value.bytesTotal === undefined ? done : this.localize('transferManagerBytes', undefined, {
      done, total: formatByteSize(value.bytesTotal, locale),
    });
    const measured = value.active && !this.rateStale;
    const rate = !measured || value.bytesPerSecond === undefined ? undefined : this.rate(value.bytesPerSecond);
    const eta = !value.active ? undefined : !measured || value.etaSeconds === undefined ? this.localize('transferManagerUnknownEta')
      : this.localize('transferManagerEta', undefined, { duration: this.duration(value.etaSeconds) });
    return html`<div part="metrics"><span part="bytes">${bytes}</span>${
      rate === undefined ? nothing : html`<span part="rate">${rate}</span>`
    }${
      eta === undefined ? nothing : html`<span part="eta">${eta}</span>`
    }</div>`;
  }

  private renderRow(row: LyraTransfer, index: number): TemplateResult {
    const value = transferMetrics(row, this.samples.get(row.id));
    const content = this.renderContent?.(row) ?? nothing;
    return html`<li part="item" data-id=${row.id} data-status=${row.status}
      aria-posinset=${index + 1} aria-setsize=${this.rows.length}
    ><bdi part="name">${row.name}</bdi><span part="status" data-status-variant=${row.statusVariant ?? nothing}>${
      row.statusText === undefined ? this.localize(STATUS_LABEL[row.status]) : bdi(row.statusText)
    }</span>${
      row.detail ? html`<bdi part="detail">${row.detail}</bdi>` : nothing
    }${row.showProgress === false ? nothing : html`<progress part="progress" max="100" value=${value.progress ?? nothing} aria-label=${row.name}></progress>`}${
      row.showMetrics === false ? nothing : this.metrics(value)
    }<div part="item-actions">${repeat(this.rowBuiltInActions(row), action => action,
      action => this.actionButton(action, row))}${row.actions ? repeat(row.actions, custom => custom.id,
      custom => this.customActionButton(custom, row)) : nothing}</div><slot name=${`content-${row.id}`}>${
      content === nothing || content === '' ? nothing : html`<div part="content">${content}</div>`
    }</slot></li>`;
  }

  private renderList(): TemplateResult {
    const count = this.rows.length;
    const more = Math.min(PAGE_SIZE, count - this.visibleCount);
    return html`${count ? html`<ul part="list" role="list" @focusin=${this.rowFocus.onFocusin} @focusout=${this.rowFocus.onFocusout}>${
      repeat(this.rows.slice(0, this.visibleCount), row => row.id, (row, index) => this.renderRow(row, index))
    }</ul>` : this.embedded ? nothing : html`<p part="empty">${this.localize('transferManagerEmpty')}</p>`}${
      more > 0 ? html`<button type="button" part="action" data-more @click=${() => { this.revealedFrom = this.visibleCount; this.visibleCount += PAGE_SIZE; }}>${
        this.localize('showMoreCount', undefined, { count: this.formatLocaleNumber(more), pluralCount: more })
      }</button>` : nothing
    }`;
  }

  override render(): TemplateResult {
    const label = hostAriaLabel(this) ?? this.localize('transferManagerLabel');
    const limit = this.omitted > 0 ? html`<p part="limit" role="note">${this.limitText()}</p>` : nothing;
    if (this.embedded) {
      return html`<section part="base" aria-label=${label}>${limit}<div part="panel">${this.renderList()}</div></section>`;
    }
    const count = this.rows.length;
    const countLabel = this.localize('transferManagerCount', undefined, { count: this.formatLocaleNumber(count), pluralCount: count });
    // Failed and cancelled rows leave the aggregate, so a queue of only those has no percentage.
    const measured = this.rows.some(row => row.status !== 'error' && row.status !== 'cancelled');
    const percent = this.summary.progress === undefined || !measured ? undefined
      // Round down so an unfinished queue never reads 100 %.
      : this.formatLocaleNumber(Math.floor(this.summary.progress) / 100, { style: 'percent', maximumFractionDigits: 0 });
    const action = this.collapsed ? this.localize('expand') : this.localize('collapse');
    return html`<section part="base" aria-label=${label}><div part="header"><button part="disclosure" type="button" aria-expanded=${String(!this.collapsed)}
      aria-controls="panel" aria-description=${action}
      @click=${() => { this.collapsed = !this.collapsed; }}
    ><span aria-hidden="true">${this.collapsed ? '▾' : '▴'}</span>${countLabel}${
      // The single space keeps the count and percentage separate words in the accessible name; the
      // flex gap already separates them visually, so it never renders.
      percent === undefined ? nothing : html` <span>${percent}</span>`
    }</button></div><div part="summary"><progress part="overall-progress" aria-label=${label} max="100" value=${this.summary.progress ?? nothing}></progress>${
      this.collapsed || !count ? nothing : this.metrics(this.summary)
    }</div>${limit}<div part="panel" id="panel" ?hidden=${this.collapsed}>${this.collapsed ? nothing : html`<div part="bulk-actions">${
      repeat(this.bulkActions, action => action, action => this.actionButton(action))
    }</div>${this.renderList()}`}</div></section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-transfer-manager': LyraTransferManager; }
}
