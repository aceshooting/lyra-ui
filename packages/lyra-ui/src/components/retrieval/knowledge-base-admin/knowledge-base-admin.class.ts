import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove, isRovingTargetAvailable } from '../../../internal/list-navigation.js';
import { collectionSupport, publicCollectionTruncation, snapshotEventDetail } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { ref } from 'lit/directives/ref.js';
import { setSourcePageScope } from '../../../internal/source-page-scope.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { CancelEventDetail, RetryEventDetail } from '../../../ai/types.js';
import type { KnowledgeBaseSource, KnowledgeSource, LyraKnowledgeBase } from '../knowledge-base/knowledge-base.class.js';
export type { KnowledgeSource } from '../knowledge-base/knowledge-base.class.js';
import type { IngestionQueueSource, IngestionQueueItem, LyraIngestionQueue } from '../ingestion-queue/ingestion-queue.class.js';
export type { IngestionQueueItem } from '../ingestion-queue/ingestion-queue.class.js';
import { styles } from './knowledge-base-admin.styles.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_knowledgeBaseAdminIngestionTab, LYRA_DEFAULT_knowledgeBaseAdminLabel, LYRA_DEFAULT_knowledgeBaseAdminSourcesTab } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_knowledgeBaseAdminInputLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type KnowledgeBaseAdminTab = 'sources' | 'ingestion';

const KNOWLEDGE_BASE_ADMIN_TAB = literalSetConverter<KnowledgeBaseAdminTab>(
  ['sources', 'ingestion'],
  'sources',
);
const EMPTY_ROWS = Object.freeze([]);

export interface LyraKnowledgeBaseAdminEventMap {
  'lr-tab-change': CustomEvent<{
    value: KnowledgeBaseAdminTab;
    /** @deprecated Use `value`. */
    activeTab: KnowledgeBaseAdminTab;
  }>;
  'lr-activate': CustomEvent<{ value: KnowledgeBaseAdminTab }>;
  'lr-source-create': CustomEvent<null>;
  'lr-source-sync': CustomEvent<{ sourceId: string }>;
  'lr-source-pause': CustomEvent<{ sourceId: string }>;
  'lr-source-delete': CustomEvent<{ sourceId: string }>;
  'lr-ingestion-retry': CustomEvent<RetryEventDetail & { itemId: string }>;
  'lr-ingestion-cancel': CustomEvent<CancelEventDetail & { itemId: string }>;
  'lr-ingestion-item-action': CustomEvent<{ itemId: string; actionId: string }>;
}

/**
 * `<lr-knowledge-base-admin>` — a responsive operations shell composing the existing controlled
 * source inventory and ingestion queue into one tabbed knowledge-base view. It forwards every
 * source/ingestion action under a namespaced event and never creates connectors, uploads files, or
 * changes indexing configuration itself. Put configuration controls in the `settings` slot.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Original input omissions are disclosed in input-limit before forwarding the retained collection.
 *
 * Optional dataSource and ingestionSource are opaque provider identities. Only the active child
 * receives its provider; changing tabs remounts that child at its default page. Same-reference
 * provider assignment and requestUpdate() refresh only the active child. Undefined restores the
 * corresponding legacy collection and its admission-loss notice. Provider rows and totals remain
 * owned by the children; the shell neither queries nor caches them. `.strings` overrides reach
 * both composed children.
 *
 * @customElement lr-knowledge-base-admin
 * @slot settings - Optional host-owned ingestion, chunking, embedding, or permissions controls.
 * @event lr-tab-change - The active operations tab changed. `detail: { value, activeTab }`,
 *   where `activeTab` is a deprecated second spelling of `value`.
 * @event lr-activate - Fired on every user activation of an available tab -- a click, or an
 *   Arrow/Home/End key -- whether or not `activeTab` actually moved. `detail: { value }` carries
 *   the activated tab, the same identity `lr-tab-change` reports. Bubbling and composed, so a host
 *   outside the shadow tree receives it. Not cancelable: it is a notification that the user picked
 *   a tab, not a veto point, and nothing in this component branches on it. Re-picking the active
 *   tab is the case `lr-tab-change` deliberately stays silent for -- "refresh that queue" is a real
 *   intent -- and from the keyboard it is otherwise unobservable, because Home on an already-first
 *   active tab (or End on an already-last one) activates a tab and produces no click at all. When
 *   an activation does move the tab, `lr-tab-change` is emitted first. The normalization that
 *   moves an invalid or newly-hidden tab back to Sources is not a user activation and fires only
 *   `lr-tab-change`.
 * @event lr-source-create - Forwarded source creation request.
 * @event lr-source-sync - Forwarded source sync request. `detail: { sourceId }`.
 * @event lr-source-pause - Forwarded source pause request. `detail: { sourceId }`.
 * @event lr-source-delete - Forwarded source deletion request. `detail: { sourceId }`.
 * @event lr-ingestion-retry - Forwarded ingestion retry request.
 * @event lr-ingestion-cancel - Forwarded ingestion cancel request.
 * @event lr-ingestion-item-action - Forwarded activation of a custom action of an ingestion item. `detail: { itemId, actionId }`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart input-limit - Original collection admission-loss notice.
 * @csspart base - The root admin wrapper.
 * @csspart heading - The visible heading.
 * @csspart tabs - The tablist.
 * @csspart tab - One tab button.
 * @csspart panel - The active panel.
 * @csspart settings - The settings slot wrapper.
 * @cssprop [--lr-knowledge-base-admin-tab-selected-border-color=var(--lr-color-brand)] - Bottom border
 *   color of the selected `[part="tab"]`.
 * @cssprop [--lr-knowledge-base-admin-tab-selected-color=var(--lr-color-text)] - Text color of the
 *   selected `[part="tab"]`. `::part(tab)[aria-selected='true']` is invalid CSS, so this pair is
 *   the only way to restyle the active tab without re-pointing the shared brand/text tokens.
 * @status stable
 * @since 6.2.0
 */
export class LyraKnowledgeBaseAdmin extends LyraElement<LyraKnowledgeBaseAdminEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    knowledgeBaseAdminIngestionTab: LYRA_DEFAULT_knowledgeBaseAdminIngestionTab,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    knowledgeBaseAdminLabel: LYRA_DEFAULT_knowledgeBaseAdminLabel,
    knowledgeBaseAdminSourcesTab: LYRA_DEFAULT_knowledgeBaseAdminSourcesTab,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['sources', 'ingestionItems']);

  protected static override readonly identityCollectionObjectProperties = Object.freeze(['dataSource', 'ingestionSource']);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  private _dataSource?: KnowledgeBaseSource;
  private _ingestionSource?: IngestionQueueSource;
  private forwardGeneration = 0;
  private readonly bindSourcePageScope = (child: Element | undefined): void => {
    if (isHtmlElement(child)) setSourcePageScope(child, this);
  };

  /** Opaque inventory provider, forwarded only while Sources is active. Undefined restores sources.
   * Same-reference assignment refreshes the active child once. */
  @property({ attribute: false, hasChanged: () => true })
  get dataSource(): KnowledgeBaseSource | undefined { return this._dataSource; }
  set dataSource(value: KnowledgeBaseSource | undefined) {
    const old = this._dataSource; this._dataSource = value;
    if (this.activeView === 'sources') {
      this.forwardGeneration = (this.forwardGeneration ?? 0) + 1;
      const child = this.activeChild() as LyraKnowledgeBase | undefined;
      if (child) child.dataSource = value;
    }
    this.requestUpdate('dataSource', old);
  }

  /** Opaque queue provider, forwarded only while Ingestion is active. Undefined restores ingestionItems.
   * Same-reference assignment refreshes the active child once. */
  @property({ attribute: false, hasChanged: () => true })
  get ingestionSource(): IngestionQueueSource | undefined { return this._ingestionSource; }
  set ingestionSource(value: IngestionQueueSource | undefined) {
    const old = this._ingestionSource; this._ingestionSource = value;
    if (this.activeView === 'ingestion') {
      this.forwardGeneration = (this.forwardGeneration ?? 0) + 1;
      const child = this.activeChild() as LyraIngestionQueue | undefined;
      if (child) child.dataSource = value;
    }
    this.requestUpdate('ingestionSource', old);
  }

  private get activeView(): KnowledgeBaseAdminTab {
    return this.activeTab === 'ingestion' && !this.withoutIngestion ? 'ingestion' : 'sources';
  }
  private activeChild(): LyraKnowledgeBase | LyraIngestionQueue | undefined {
    if (!this.isConnected) return undefined;
    return this.shadowRoot?.querySelector<LyraKnowledgeBase | LyraIngestionQueue>(tag(this.activeView === 'sources' ? 'knowledge-base' : 'ingestion-queue')) ?? undefined;
  }
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) {
      this.forwardGeneration = (this.forwardGeneration ?? 0) + 1;
      this.activeChild()?.requestUpdate?.();
    } else if ((args[0] === 'activeTab' && this.activeTab !== args[1]) || (args[0] === 'withoutIngestion' && this.withoutIngestion !== args[1])) {
      this.forwardGeneration = (this.forwardGeneration ?? 0) + 1;
    }
    super.requestUpdate(...args);
  }

  /** Knowledge-base source connectors. */
  @property({ attribute: false }) sources: readonly KnowledgeSource[] = [];
  /** Documents currently moving through ingestion. */
  @property({ attribute: false }) ingestionItems: readonly IngestionQueueItem[] = [];
  private _activeTab: KnowledgeBaseAdminTab = 'sources';
  private pendingInvalidTabCorrection = false;
  /** Active tab. Controlled by the host after `lr-tab-change` if desired. An invalid value, or an
   * ingestion tab that becomes unavailable, normalizes to `'sources'` through the same event
   * contract.
   * @default 'sources' */
  @property({ attribute: 'active-tab', reflect: true, converter: KNOWLEDGE_BASE_ADMIN_TAB })
  get activeTab(): KnowledgeBaseAdminTab { return this._activeTab; }
  set activeTab(next: KnowledgeBaseAdminTab) {
    const invalid = next !== 'sources' && next !== 'ingestion';
    const normalized = KNOWLEDGE_BASE_ADMIN_TAB.normalizeReflected(this, 'active-tab', next);
    const old = this._activeTab;
    this._activeTab = normalized;
    // Every assignment decides anew: a valid one takes back the correction of an invalid one before it.
    this.pendingInvalidTabCorrection = invalid;
    if (invalid) {
      this.requestUpdate('activeTab', next);
      return;
    }
    if (old === normalized) return;
    this.requestUpdate('activeTab', old);
  }
  /** Accessible name and visible heading. Omitted falls back to a localized default; an
   *  explicitly empty `label` empties the visible heading, and the tablist keeps the localized name. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Semantic level of the heading, with the nested source inventory's heading one level below it;
   *  `none` removes heading semantics from both. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';
  /** Hides the ingestion tab and queue. An active ingestion tab moves to Sources, and focus on the
   *  ingestion tab or inside its queue moves to the Sources tab. */
  @property({ type: Boolean, attribute: 'without-ingestion' }) withoutIngestion =
    false;

  private readonly idPrefix = nextId('knowledge-base-admin');
  private readonly slotPresence = new SlotPresenceController(this);
  /** Whether the active tab may still take the focus of what this update unmounts. */
  private focusTabAfterUpdate?: () => boolean;

  private tabId(tab: KnowledgeBaseAdminTab): string {
    return `${this.idPrefix}-${tab}-tab`;
  }

  private panelId(tab: KnowledgeBaseAdminTab): string {
    return `${this.idPrefix}-${tab}-panel`;
  }

  private setTab(tab: KnowledgeBaseAdminTab): void {
    if (tab === 'ingestion' && this.withoutIngestion) return;
    if (tab !== this.activeTab) {
      this.activeTab = tab;
      this.emit('lr-tab-change', { value: tab, activeTab: tab });
    }
    // Every activation of an available tab reports, including the re-pick of the active tab that
    // `lr-tab-change` is defined to stay silent for. See the class doc's `lr-activate` entry.
    this.emit('lr-activate', { value: tab });
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    const invalidTab =
      this.pendingInvalidTabCorrection ||
      (this.activeTab !== 'sources' && this.activeTab !== 'ingestion');
    this.pendingInvalidTabCorrection = false;
    const unavailableIngestion =
      this.withoutIngestion && this.activeTab === 'ingestion';
    const focused = shadowFocusTarget(this);
    const focusedPanel = focused?.closest('[role="tabpanel"]');
    // Hiding ingestion also unmounts its tab, and another tab unmounts the shown panel.
    if ((this.withoutIngestion && focused?.id === this.tabId('ingestion')) ||
      (focusedPanel && focusedPanel.id !== this.panelId(this.activeView)) ||
      ((invalidTab || unavailableIngestion) && focused?.matches('[role="tab"]'))) this.focusTabAfterUpdate = captureFocusContinuity(this);
    if (!invalidTab && !unavailableIngestion) return;
    this.activeTab = 'sources';
    this.scheduleAfterUpdate(() => {
      if (this.activeTab === 'sources') this.emit('lr-tab-change', { value: 'sources', activeTab: 'sources' });
    }, 'tab-correction');
  }

  private lastInputNotice = '';
  private inputNoticeMounted = false;
  private readonly inputAnnouncements = new AnnouncementSinkController(this);
  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) super.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.forwardGeneration++;
    super.disconnectedCallback();
    this.inputNoticeMounted = false;
  }
  override adoptedCallback(): void {
    this.forwardGeneration++;
    super.adoptedCallback();
    this.inputAnnouncements.adopted();
  }
  private inputLimitMessage(): string {
    const property = this.activeView === 'ingestion' ? 'ingestionItems' : 'sources';
    if (property === 'sources' ? this.dataSource !== undefined : this.ingestionSource !== undefined) return '';
    const loss = publicCollectionTruncation(this, property);
    if (!loss) return '';
    const format = getNumberFormat(this.effectiveLocale);
    return this.localize('knowledgeBaseAdminInputLimit', undefined, {
      collection: this.localize(property === 'sources' ? 'knowledgeBaseAdminSourcesTab' : 'knowledgeBaseAdminIngestionTab'),
      count: format.format(loss.retained), total: format.format(loss.source),
    });
  }

  /** The notice the latest render showed, announced from updated() without recomputing it. */
  private renderedInputNotice = '';

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    ensureLazyChildren(this, 'knowledge-base-admin', true);
    const notice = this.renderedInputNotice;
    if (this.inputNoticeMounted && notice && notice !== this.lastInputNotice) this.inputAnnouncements.announcePolite(notice);
    this.lastInputNotice = notice;
    this.inputNoticeMounted = true;
    const mayFocus = this.focusTabAfterUpdate;
    this.focusTabAfterUpdate = undefined;
    if (!mayFocus?.()) return;
    this.shadowRoot
      ?.querySelector<HTMLButtonElement>(`#${this.tabId(this.activeView)}`)
      ?.focus();
  }

  private handleTabKeydown(
    event: KeyboardEvent,
    current: KnowledgeBaseAdminTab
  ): void {
    if (event.defaultPrevented) return;
    const tabs: KnowledgeBaseAdminTab[] = this.withoutIngestion
      ? ['sources']
      : ['sources', 'ingestion'];
    const nextIndex = resolveListMove(event, {
      count: tabs.length,
      current: tabs.indexOf(current),
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      isAvailable: (index) => {
        const target = this.shadowRoot?.getElementById(this.tabId(tabs[index]!));
        return Boolean(target && isRovingTargetAvailable(target));
      },
    });
    if (nextIndex === null) return;

    event.preventDefault();
    const next = tabs[nextIndex]!;
    const origin = shadowFocusTarget(this);
    this.setTab(next);
    if (!origin) return;
    // The shell's own update renders both tab buttons; a lazily registered panel child must not
    // hold the roving focus back while its module loads.
    void super.getUpdateComplete().then(() => {
      if (this.activeTab !== next || shadowFocusTarget(this) !== origin) return;
      this.shadowRoot?.querySelector<HTMLButtonElement>(`#${this.tabId(next)}`)?.focus();
    });
  }

  private forward(
    event: Event,
    name: keyof LyraKnowledgeBaseAdminEventMap,
    current: () => boolean,
    readDetail: () => unknown,
  ): void {
    event.stopPropagation();
    if (!current()) return;
    const detail = readDetail();
    if (!current()) return;
    const snapshot = snapshotEventDetail(detail, this.ownerDocument.defaultView);
    if (current()) this.emit(name as never, snapshot as never);
  }

  /** Child events this component does not declare stay inside it. */
  private readonly containChildEvent = (event: Event): void => {
    event.stopPropagation();
  };

  override render(): TemplateResult {
    const visibleLabel =
      this.label === '' ? '' : (normalizeLabel(this.label) ?? this.localize('knowledgeBaseAdminLabel'));
    // A host aria-label wins over the internal tablist's computed accessible name; the visible
    // heading keeps showing `visibleLabel`, and the tablist is never left unnamed.
    const tablistLabel =
      hostAriaLabel(this) ??
      (visibleLabel || this.localize('knowledgeBaseAdminLabel'));
    const tab: KnowledgeBaseAdminTab =
      this.activeTab === 'ingestion' && !this.withoutIngestion
        ? 'ingestion'
        : 'sources';
    const generation = this.forwardGeneration; const owner = this.ownerDocument;
    const current = (event: Event) => () => this.isConnected && this.ownerDocument === owner && this.forwardGeneration === generation && this.activeView === tab && event.currentTarget === this.activeChild();
    const notice = this.inputLimitMessage();
    this.renderedInputNotice = notice;
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const childLevel = level ? (String(Math.min(6, +level + 1)) as LyraHeadingLevel) : 'none';
    return html`<section part="base">
      <div part="heading" ?hidden=${!visibleLabel} role=${level && visibleLabel ? 'heading' : nothing} aria-level=${level && visibleLabel ? level : nothing}>${visibleLabel}</div>
      ${notice ? html`<p part="input-limit" role="note">${notice}</p>` : nothing}
      ${renderMissingNotice(this)}<div part="tabs" role="tablist" aria-label=${tablistLabel}>
        <button
          part="tab"
          id=${this.tabId('sources')}
          type="button"
          role="tab"
          aria-controls=${this.panelId('sources')}
          aria-selected=${tab === 'sources' ? 'true' : 'false'}
          data-label=${this.localize('knowledgeBaseAdminSourcesTab')}
          tabindex=${tab === 'sources' ? '0' : '-1'}
          @click=${() => this.setTab('sources')}
          @keydown=${(event: KeyboardEvent) =>
            this.handleTabKeydown(event, 'sources')}
        >
          ${this.localize('knowledgeBaseAdminSourcesTab')}
        </button>
        ${this.withoutIngestion
          ? nothing
          : html`<button
              part="tab"
              id=${this.tabId('ingestion')}
              type="button"
              role="tab"
              aria-controls=${this.panelId('ingestion')}
              aria-selected=${tab === 'ingestion' ? 'true' : 'false'}
          data-label=${this.localize('knowledgeBaseAdminIngestionTab')}
              tabindex=${tab === 'ingestion' ? '0' : '-1'}
              @click=${() => this.setTab('ingestion')}
              @keydown=${(event: KeyboardEvent) =>
                this.handleTabKeydown(event, 'ingestion')}
            >
              ${this.localize('knowledgeBaseAdminIngestionTab')}
            </button>`}
      </div>
      <div
        part="panel"
        id=${this.panelId('sources')}
        role="tabpanel"
        aria-labelledby=${this.tabId('sources')}
        ?hidden=${tab !== 'sources'}
      >
        ${tab === 'sources'
          ? html`<lr-knowledge-base
              ${ref(this.bindSourcePageScope)}
              .dataSource=${live(this.dataSource)}
              .sources=${this.dataSource === undefined ? this.sources : EMPTY_ROWS}
              .headingLevel=${childLevel}
              .strings=${this.strings}
              @lr-source-create=${(event: Event) =>
                this.forward(event, 'lr-source-create', current(event), () => undefined)}
              @lr-source-sync=${(event: CustomEvent<{ sourceId: string }>) =>
                this.forward(event, 'lr-source-sync', current(event), () => event.detail)}
              @lr-source-pause=${(event: CustomEvent<{ sourceId: string }>) =>
                this.forward(event, 'lr-source-pause', current(event), () => event.detail)}
              @lr-source-delete=${(event: CustomEvent<{ sourceId: string }>) =>
                this.forward(event, 'lr-source-delete', current(event), () => event.detail)}
              @lr-sort-request=${this.containChildEvent}
              @lr-sort=${this.containChildEvent}
              @lr-retry-request=${this.containChildEvent}
              @lr-page-change=${this.containChildEvent}
            ></lr-knowledge-base>`
          : nothing}
      </div>
      ${this.withoutIngestion
        ? nothing
        : html`<div
            part="panel"
            id=${this.panelId('ingestion')}
            role="tabpanel"
            aria-labelledby=${this.tabId('ingestion')}
            ?hidden=${tab !== 'ingestion'}
          >
            ${tab === 'ingestion'
              ? html`<lr-ingestion-queue
                  ${ref(this.bindSourcePageScope)}
                  .dataSource=${live(this.ingestionSource)}
                  .items=${this.ingestionSource === undefined ? this.ingestionItems : EMPTY_ROWS}
                  .strings=${this.strings}
                  @lr-retry=${(
                    event: CustomEvent<RetryEventDetail & { itemId: string }>
                  ) => this.forward(event, 'lr-ingestion-retry', current(event), () => event.detail)}
                  @lr-cancel=${(
                    event: CustomEvent<CancelEventDetail & { itemId: string }>
                  ) => this.forward(event, 'lr-ingestion-cancel', current(event), () => event.detail)}
                  @lr-item-action=${(event: CustomEvent<{ itemId: string; actionId: string }>) =>
                    this.forward(event, 'lr-ingestion-item-action', current(event), () => event.detail)}
                ></lr-ingestion-queue>`
              : nothing}
          </div>`}
      <div part="settings" ?hidden=${!this.slotPresence.has('settings')}><slot name="settings"></slot></div>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-knowledge-base-admin': LyraKnowledgeBaseAdmin;
  }
}
