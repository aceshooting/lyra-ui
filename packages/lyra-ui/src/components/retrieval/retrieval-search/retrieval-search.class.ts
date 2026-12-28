export type {} from '../../forms/input/input.class.js';
export type {} from '../../layout/segmented/segmented.class.js';
export type {} from '../../overlays/chip/chip.class.js';
export type {} from '../../overlays/chip/chip-group.class.js';
export type {} from '../../overlays/spinner/spinner.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraSegmentedItem } from '../../layout/segmented/segmented.class.js';
import type { RetrievalQuery, CancelEventDetail } from '../../../ai/types.js';
import { styles } from './retrieval-search.styles.js';
import { contextualSizes } from '../../../internal/contextual-vocabulary.styles.js';
import {
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
  retrievalLabelOr,
} from '../retrieval-semantic-owner.js';
import { formatBoundedRetrievalValue, type BoundedRetrievalValueFormatOptions } from '../retrieval-value-format.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { announceAfterFirstPaint } from '../retrieval-announcements.js';
import { declaredDefaultConverter, literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { canonicalIdentityList, isRecord } from '../retrieval-identity.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_retrievalFiltersLabel, LYRA_DEFAULT_retrievalModeHybrid, LYRA_DEFAULT_retrievalModeKeyword, LYRA_DEFAULT_retrievalModeLabel, LYRA_DEFAULT_retrievalModeVector, LYRA_DEFAULT_retrievalSearchEmptyDescription, LYRA_DEFAULT_retrievalSearchLabel, LYRA_DEFAULT_valueTruncated } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_retrievalFilterChipLabel, LYRA_DEFAULT_search, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The three retrieval modes `RetrievalQuery.mode` supports, reused verbatim rather than
 *  redefining the union -- see `src/ai/types.ts`'s own header for why. */
export type LyraRetrievalMode = RetrievalQuery['mode'];

const RETRIEVAL_MODE = literalSetConverter<LyraRetrievalMode>(
  ['vector', 'keyword', 'hybrid'],
  'hybrid'
);

/** `detail` for `lr-filters-change` -- the complete, already-updated `filters`/`scope` state
 *  after a chip removal, mirroring `<lr-source-picker>`'s `lr-selection-change` "full next state"
 *  convention rather than a single-item delta. */
export interface RetrievalFiltersChangeDetail {
  filters: Record<string, unknown>;
  scope: string[];
}

export interface LyraRetrievalSearchEventMap {
  'lr-input': CustomEvent<{ value: string }>;
  'lr-mode-change': CustomEvent<{ mode: LyraRetrievalMode }>;
  'lr-search': CustomEvent<LyraEventDetailSnapshot<RetrievalQuery>>;
  'lr-cancel': CustomEvent<CancelEventDetail>;
  'lr-filters-change': CustomEvent<
    LyraEventDetailSnapshot<RetrievalFiltersChangeDetail>
  >;
}

/**
 * `<lr-retrieval-search>` -- the query bar for a retrieval/RAG surface: query text, an active-
 * filter/scope chip row, a vector/keyword/hybrid mode selector, and loading/error/empty status
 * feedback. Consumes `RetrievalQuery` (`src/ai/types.ts`) as the shape emitted on submit.
 *
 * Fully controlled, like every other Lyra input: `query`/`mode`/`filters`/`scope` are host-owned
 * properties. This component never performs retrieval itself -- it only emits `lr-search`; the
 * host owns the actual fetch and toggles `loading` around it. Because this component has no way
 * to know when a request resolves (only `loading`, set from outside), submitting again with Enter
 * while `loading` is already `true` is treated as **superseding** the in-flight request:
 * `lr-cancel` fires immediately before the new `lr-search`. The submit button
 * itself doubles as an explicit Cancel affordance while `loading` -- clicking it only emits
 * `lr-cancel`, without resubmitting, the same "just stop" action `<lr-chat-composer>`'s Stop
 * button offers for its own `stoppable` busy state.
 *
 * Composes `<lr-input type="search">` for the query field, `<lr-segmented>` for the mode
 * selector (the same small-closed-set-choice-in-a-toolbar role it already fills, left at the shared
 * default size so it resolves the same `--lr-form-control-height` as the query field and the submit
 * button and the row reads as one flush line), `<lr-chip>`/`<lr-chip-group>` for removable active-filter/scope
 * chips, `<lr-spinner>` for the loading state, and `<lr-empty>` (`size="s"`) for the empty state.
 * `filters`/`scope` chip removal updates this component's own copy first, then emits
 * `lr-filters-change` with the complete next state -- the same "update, then emit; reassign to
 * control" round-trip `<lr-source-picker>`'s `selectedSourceIds` already establishes. `empty` is a
 * host-driven flag (the last completed search returned zero results); this component holds no
 * results data of its own -- see `<lr-retrieval-results>` for rendering the actual chunk list.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-retrieval-search
 * @event lr-input - The user edited or cleared the query. `detail: { value }`; `query` already holds
 *   it.
 * @event lr-mode-change - The user picked a retrieval mode. `detail: { mode }`; `mode` already
 *   holds it.
 * @event lr-search - The query was submitted (Enter in the query field, or the submit button
 *   while not `loading`). `detail`: the full `RetrievalQuery` (`{ text, mode, filters, scope }`).
 * @event lr-cancel - The in-flight request should be cancelled: either the user clicked the
 *   button while `loading` (`detail: {}`), or a new submission superseded the in-flight one before
 *   it resolved (`detail: { reason: 'superseded' }`, fired immediately before the new `lr-search`).
 * @event lr-filters-change - A `filters`/`scope` chip's remove button was activated. `detail`: the
 *   complete updated `{ filters, scope }` state.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The root search shell. It owns `role="search"` and the fallback name unless a
 *   non-empty host `aria-label` makes the host the sole overall owner.
 * @csspart row - The row holding the query field, mode selector, and submit/cancel button.
 * @csspart query - The query `<lr-input type="search">`.
 * @csspart mode - The vector/keyword/hybrid `<lr-segmented>`. Omitted while `withoutMode` is set.
 * @cssprop [--lr-retrieval-search-submit-min-height=var(--lr-icon-button-size)] - Minimum height of
 *   the submit button. A `size` tier raises it to that tier's shared form-control height; the
 *   shared tappable-target minimum always stays underneath, so no tier can shrink the button past
 *   the WCAG floor.
 * @csspart submit - The submit/cancel `<button>`. Reads "Search" while idle, "Cancel" while
 *   `loading`.
 * @csspart filters - The active-filter/scope `<lr-chip-group>`. Omitted entirely when both
 *   `filters` and `scope` are empty.
 * @csspart spinner - The busy `<lr-spinner>`, shown only while `loading`.
 * @csspart error - The neutral, visible error message, shown only when `errorText` is non-empty and
 *   not `loading`. New non-empty errors are announced through a shared assertive light-DOM region;
 *   initial and reconnect content is not replayed unless `announce` is set, which reads the state
 *   present at first mount once.
 * @csspart empty - The compact `<lr-empty>`, shown only when `empty` is `true` and neither
 *   `loading` nor `errorText` is set. Later transitions into that settled state are announced
 *   through a shared polite light-DOM region; the state present at first mount is announced only
 *   when `announce` is set.
 * @status stable
 * @since 4.1.0
 */
export class LyraRetrievalSearch extends LyraElement<LyraRetrievalSearchEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    cancel: LYRA_DEFAULT_cancel,
    noMatches: LYRA_DEFAULT_noMatches,
    retrievalFilterChipLabel: LYRA_DEFAULT_retrievalFilterChipLabel,
    retrievalFiltersLabel: LYRA_DEFAULT_retrievalFiltersLabel,
    retrievalModeHybrid: LYRA_DEFAULT_retrievalModeHybrid,
    retrievalModeKeyword: LYRA_DEFAULT_retrievalModeKeyword,
    retrievalModeLabel: LYRA_DEFAULT_retrievalModeLabel,
    retrievalModeVector: LYRA_DEFAULT_retrievalModeVector,
    retrievalSearchEmptyDescription: LYRA_DEFAULT_retrievalSearchEmptyDescription,
    retrievalSearchLabel: LYRA_DEFAULT_retrievalSearchLabel,
    search: LYRA_DEFAULT_search,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
    valueTruncated: LYRA_DEFAULT_valueTruncated,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'filters',
    'scope',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, contextualSizes, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-search',
    'lr-filters-change',
  ]);

  /** The current query text. Controlled -- the internal `lr-input` updates this optimistically as
   *  the user types (mirroring every other Lyra input's controlled-value convention) and reports
   *  it through `lr-input`; a host reassignment always wins. A removed attribute or a non-string
   *  reads as the empty query.
   * @default '' */
  @property({ converter: declaredDefaultConverter(''), noAccessor: true })
  get query(): string { return this._query; }
  set query(value: string) {
    const old = this._query; this._query = typeof value === 'string' ? value : ''; this.requestUpdate('query', old);
  }
  private _query = '';

  /** Density tier for the whole query row, on the library's one size ladder, in either spelling --
   *  `2xs`/`xs`/`s`/`m`/`l`/`xl`, or Web Awesome's and Shoelace's `small`/`medium`/`large`. It is
   *  one property for all three controls on purpose: the query field, the mode selector and the
   *  submit button share the row's baseline, and sizing any one of them alone is what makes the
   *  row ragged. Forwarding is the only way to reach the first two, which resolve their tier
   *  inside their own shadow roots, and it is forwarded as a property rather than an attribute
   *  because removing an already-written `size` attribute again would leave each child's own
   *  `size` at `null` instead of back at its own default. Opt-in: with no size every control keeps
   *  its own `m` default, exactly what the row rendered before, and the submit button keeps the
   *  shared tappable-target floor at every tier. Unsupported values normalize to the omitted state
   *  and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter }) size?: LyraSize;

  private _mode: LyraRetrievalMode = 'hybrid';

  /** Retrieval mode. Defaults to `'hybrid'`, the common default for a search bar combining both
   *  vector and keyword retrieval. */
  @property({ converter: RETRIEVAL_MODE })
  get mode(): LyraRetrievalMode {
    return this._mode;
  }
  set mode(next: LyraRetrievalMode) {
    const normalized = RETRIEVAL_MODE.normalize(next);
    const old = this._mode;
    if (old === normalized) return;
    this._mode = normalized;
    this.requestUpdate('mode', old);
  }

  /** Omits the retrieval mode selector, for a plain text search or filter. `mode` still travels in
   *  the `lr-search` detail. Defaults to `false`. */
  @property({ type: Boolean, reflect: true, attribute: 'without-mode' }) withoutMode = false;

  /** Arbitrary metadata filters, rendered as removable `"{key}: {value}"` chips. Controlled --
   *  reassign to change what's shown; see the class doc's "update, then emit" round-trip. */
  @property({ attribute: false }) filters: Readonly<Record<string, unknown>> =
    {};

  /** Source-scope ids/labels this query is restricted to, rendered as removable chips alongside
   *  `filters`. Same controlled round-trip as `filters`. */
  @property({ attribute: false }) scope: readonly string[] = [];

  /** Host-driven busy flag. This component never performs retrieval itself and has no way to know
   *  when a request resolves, so the host toggles this explicitly around its own fetch -- see the
   *  class doc for the resulting submit/cancel/supersede behavior. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Host-supplied error message from the last failed search, shown verbatim (caller-owned text,
   *  not localized) in a neutral visible region. New non-empty values are announced through a
   *  shared assertive light-DOM region; initial and reconnect content is not replayed unless
   *  `announce` is set. Empty string (the default) shows nothing, and so do a removed attribute and
   *  a non-string.
   * @default '' */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter(''), noAccessor: true })
  get errorText(): string { return this._errorText; }
  set errorText(value: string) {
    const old = this._errorText; this._errorText = typeof value === 'string' ? value : ''; this.requestUpdate('errorText', old);
  }
  private _errorText = '';

  /** Host-driven flag: the last completed search returned zero results. Renders a compact
   *  `<lr-empty>` beneath the search row and politely announces later transitions into that
   *  settled state. Never inferred by this component itself -- see the class doc; it holds no
   *  results data of its own. */
  @property({ type: Boolean, reflect: true }) empty = false;

  /** Opts this search into announcing the state it is already presenting the first time it
   *  mounts: the verbatim `errorText` assertively, or, with no error and nothing loading, the
   *  localized zero-result message politely. Set it where the search is rendered in response to a
   *  query the user just ran and nothing else reports the outcome; leave it unset for a search
   *  that is part of the page a user is arriving on, whose visible error or empty state is
   *  already read in document order. Read once, when the search first mounts: a later
   *  reconnection or adoption stages the existing state again rather than replaying it, and later
   *  transitions are announced either way. A search presenting neither state announces nothing.
   *  Remove any host `role="status"`/`role="alert"` hand-added once
   *  it is set -- otherwise the initial state is announced twice, through the native role and
   *  again through the shared sink. */
  @property({ type: Boolean, reflect: true }) announce = false;

  /** Placeholder for the query field. When omitted, the localized generic "Search" placeholder
   *  is used; an explicit empty string intentionally suppresses that fallback. */
  @property({ converter: optionalStringConverter }) placeholder?: string;

  /** Accessible name for the inner search landmark when the host has no `aria-label`. Omitting it
   *  falls back to the localized default; an explicit empty string clears it. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** JS-only accessible-name override for the inner search landmark. A non-empty markup
   *  `aria-label` names the host as the sole overall owner instead. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private isMounting = true;
  private initialStateAnnounced = false;
  private connectionGeneration = 0;
  private searchGeneration = 0;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive', 'polite'] });
  private wasEmptyPresented = false;
  /** The error text the last update presented (empty while loading hides it). */
  private lastPresentedError = '';
  private chipFocusGeneration = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
    const generation = ++this.connectionGeneration;
    void announceAfterFirstPaint(
      this,
      () => generation === this.connectionGeneration,
      () => {
        if (!this.announce || this.initialStateAnnounced) return;
        this.initialStateAnnounced = true;
        this.announcePresentedState();
      }
    );
  }

  override disconnectedCallback(): void {
    this.isMounting = true;
    this.connectionGeneration += 1;
    this.searchGeneration += 1;
    this.chipFocusGeneration += 1;
    this.wasEmptyPresented = false;
    this.lastPresentedError = '';
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.chipFocusGeneration += 1;
    this.announcements.adopted();
    super.adoptedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('withoutMode') && this.withoutMode && shadowFocusTarget(this)?.matches('[part="mode"]')) {
      this.renderRoot.querySelector<HTMLElement>('[part="query"]')?.focus();
    }
  }

  private hasLazyChildrenRendered = false;

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.hasLazyChildrenRendered) ensureLazyChildren(this, 'retrieval-search', true);
    const wasMounting = this.isMounting;
    this.isMounting = false;
    // Either live branch below retires the still-pending opt-in mount announcement: without the
    // latch, a transition landing between the first update and the deferred frame would be read
    // twice. Loading hides the error, so an error is announced when it is actually presented.
    const presentedError = this.loading ? '' : this.errorText;
    if (
      !wasMounting &&
      presentedError !== '' &&
      presentedError !== this.lastPresentedError &&
      this.isConnected
    ) {
      this.initialStateAnnounced = true;
      this.announcements.announceAssertive(presentedError);
    }
    this.lastPresentedError = presentedError;
    const emptyPresented = this.empty && !this.loading && this.errorText === '';
    if (
      !wasMounting &&
      !this.wasEmptyPresented &&
      emptyPresented &&
      this.isConnected
    ) {
      this.initialStateAnnounced = true;
      this.announcements.announcePolite(this.localize('noMatches'));
    }
    this.wasEmptyPresented = emptyPresented;
  }

  /** Announce whichever state this search is presenting right now, at that state's own urgency,
   *  mirroring the render branch order: a search still `loading` has not settled on either state,
   *  so it announces nothing; otherwise `errorText` wins over the empty state. */
  private announcePresentedState(): void {
    if (this.loading) return;
    if (this.errorText !== '') {
      this.announcements.announceAssertive(this.errorText);
      return;
    }
    if (this.empty)
      this.announcements.announcePolite(this.localize('noMatches'));
  }

  private modeItemsMemo?: {
    vector: string;
    keyword: string;
    hybrid: string;
    items: LyraSegmentedItem[];
  };

  private modeItems(): LyraSegmentedItem[] {
    const vector = this.localize('retrievalModeVector');
    const keyword = this.localize('retrievalModeKeyword');
    const hybrid = this.localize('retrievalModeHybrid');
    const memo = this.modeItemsMemo;
    if (memo && memo.vector === vector && memo.keyword === keyword && memo.hybrid === hybrid) {
      return memo.items;
    }
    const items: LyraSegmentedItem[] = [
      { value: 'vector', label: vector },
      { value: 'keyword', label: keyword },
      { value: 'hybrid', label: hybrid },
    ];
    this.modeItemsMemo = { vector, keyword, hybrid, items };
    return items;
  }

  /** Locale and sentinel text for one render's filter chips, resolved once rather than per chip. */
  private filterValueFormat(): BoundedRetrievalValueFormatOptions {
    return {
      locale: this.effectiveLocale,
      invalid: this.localize('valueInvalid'),
      truncated: this.localize('valueTruncated'),
    };
  }

  private get normalizedFilters(): Readonly<Record<string, unknown>> {
    return isRecord(this.filters) ? this.filters : {};
  }

  private get normalizedScope(): readonly string[] {
    return canonicalIdentityList(this.scope);
  }

  private buildQuery(): RetrievalQuery {
    return {
      text: this.query,
      mode: this.mode,
      filters: { ...this.normalizedFilters },
      scope: [...this.normalizedScope],
    };
  }

  private submit(): void {
    if (!this.isConnected) return;
    const generation = ++this.searchGeneration;
    if (this.loading) {
      this.emit('lr-cancel', { reason: 'superseded' });
      if (generation !== this.searchGeneration) return;
    }
    this.emit('lr-search', this.buildQuery());
  }

  private cancel(): void {
    this.searchGeneration += 1;
    this.emit('lr-cancel', {});
  }

  private emitFiltersChange(): void {
    this.emit('lr-filters-change', {
      filters: { ...this.normalizedFilters },
      scope: [...this.normalizedScope],
    });
  }

  private repairFocusAfterChipRemoval(
    index: number,
    retainsFocus: (() => boolean) | undefined
  ): void {
    const generation = ++this.chipFocusGeneration;
    if (!retainsFocus) return;
    void this.updateComplete.then(() => {
      if (!retainsFocus() || generation !== this.chipFocusGeneration) return;
      const chips = this.renderRoot.querySelectorAll<HTMLElement>(
        `[part="filters"] ${tag('chip')}`
      );
      const target = chips[Math.min(index, chips.length - 1)];
      if (target) {
        target.focus();
        return;
      }
      this.renderRoot.querySelector<HTMLElement>('[part="query"]')?.focus();
    });
  }

  private removeScope(value: string, shouldRepairFocus = false): void {
    const retainsFocus = shouldRepairFocus ? captureFocusContinuity(this) : undefined;
    const scope = this.normalizedScope;
    const index = scope.indexOf(value);
    this.scope = scope.filter((s) => s !== value);
    this.emitFiltersChange();
    this.repairFocusAfterChipRemoval(Math.max(0, index), retainsFocus);
  }

  private removeFilter(key: string, shouldRepairFocus = false): void {
    const retainsFocus = shouldRepairFocus ? captureFocusContinuity(this) : undefined;
    const filters = this.normalizedFilters;
    const index =
      this.normalizedScope.length + Object.keys(filters).indexOf(key);
    const next = { ...filters };
    delete next[key];
    this.filters = next;
    this.emitFiltersChange();
    this.repairFocusAfterChipRemoval(Math.max(0, index), retainsFocus);
  }

  private onQueryInput = (e: CustomEvent<{ value: string }>): void => {
    e.stopPropagation();
    this.query = e.detail.value;
    this.emit('lr-input', { value: this.query });
  };

  private onQueryKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    e.preventDefault();
    if (!e.repeat) this.submit();
  };

  private onModeChange = (e: CustomEvent<{ value: string }>): void => {
    e.stopPropagation();
    this.mode = e.detail.value as LyraRetrievalMode;
    this.emit('lr-mode-change', { mode: this.mode });
  };

  /** The composed field and mode selector's undocumented events stay inside. */
  private stopOwnedEvent = (e: Event): void => {
    e.stopPropagation();
  };

  private onSubmitClick = (): void => {
    if (this.loading) {
      this.cancel();
      return;
    }
    this.submit();
  };

  override render(): TemplateResult {
    const label = retrievalSemanticLabel(
      this,
      // A JS-set empty label stays an explicit empty name; a whitespace-only one counts as absent.
      (this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel)) ??
        retrievalLabelOr(this.label, this.localize('retrievalSearchLabel'))
    );
    const searchRole = retrievalSemanticRole(this, 'search');
    const filters = this.normalizedFilters;
    const scope = this.normalizedScope;
    const hasFilters = Object.keys(filters).length > 0 || scope.length > 0;
    const valueFormat = hasFilters ? this.filterValueFormat() : undefined;
    this.hasLazyChildrenRendered =
      !this.withoutMode || hasFilters || this.loading || (!this.errorText && this.empty);

    return html`
      <div
        part="base"
        role=${searchRole ?? nothing}
        aria-label=${label ?? nothing}
      >
        ${renderMissingNotice(this)}<div part="row">
          <lr-input .strings=${this.strings}
            part="query"
            type="search"
            clearable
            .size=${this.size ?? 'm'}
            placeholder=${this.placeholder == null ? this.localize('search') : this.placeholder}
            .accessibleLabel=${normalizeLabel(this.placeholder) ?? this.localize('search')}
            .value=${this.query}
            @input=${this.stopOwnedEvent}
            @change=${this.stopOwnedEvent}
            @lr-change-request=${this.stopOwnedEvent}
            @lr-change=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent}
            @lr-invalid=${this.stopOwnedEvent}
            @lr-clear=${this.stopOwnedEvent}
            @lr-input=${this.onQueryInput}
            @keydown=${this.onQueryKeyDown}
          ></lr-input>
          <!-- One host size reaches all three controls, which is what keeps the row flush: the
               mode selector and the query input resolve their height from the shared
               --lr-form-control-height ladder, and the submit button's own rule tracks the same
               tier. Sizing any one of them alone is what makes the row ragged. -->
          ${this.withoutMode
            ? nothing
            : html`<lr-segmented .strings=${this.strings}
                part="mode"
                .size=${this.size ?? 'm'}
                .items=${this.modeItems()}
                .value=${this.mode}
                label=${this.localize('retrievalModeLabel')}
                @lr-change-request=${this.stopOwnedEvent}
                @lr-change=${this.onModeChange}
                @lr-activate=${this.stopOwnedEvent}
              ></lr-segmented>`}
          <button part="submit" type="button" @click=${this.onSubmitClick}>
            ${this.loading ? this.localize('cancel') : this.localize('search')}
          </button>
        </div>
        ${hasFilters
          ? html`<lr-chip-group
              part="filters"
              .strings=${this.strings}
              .accessibleLabel=${this.localize('retrievalFiltersLabel')}
            >
              ${repeat(
                scope,
                (s) => s,
                (s) => html`<lr-chip
                  .strings=${this.strings}
                  variant="brand"
                  removable
                  value=${s}
                  @lr-remove=${(event: Event) => {
                    event.stopPropagation();
                    const chip = event.currentTarget as HTMLElement;
                    this.removeScope(
                      s,
                      shadowFocusTarget(chip) !== null
                    );
                  }}
                  >${s}</lr-chip
                >`
              )}
              ${repeat(
                Object.entries(filters),
                ([k]) => k,
                ([k, v]) => html`<lr-chip
                  .strings=${this.strings}
                  removable
                  value=${k}
                  @lr-remove=${(event: Event) => {
                    event.stopPropagation();
                    const chip = event.currentTarget as HTMLElement;
                    this.removeFilter(
                      k,
                      shadowFocusTarget(chip) !== null
                    );
                  }}
                  >${this.localize('retrievalFilterChipLabel', undefined, {
                    key: k,
                    value: formatBoundedRetrievalValue(v, valueFormat!),
                  })}</lr-chip
                >`
              )}
            </lr-chip-group>`
          : nothing}
        ${this.loading
          ? html`<lr-spinner part="spinner" .strings=${this.strings}></lr-spinner>`
          : this.errorText
          ? html`<div part="error">${this.errorText}</div>`
          : this.empty
          ? html`<lr-empty
              part="empty"
              size="s"
              heading=${this.localize('noMatches')}
              description=${this.localize(
                'retrievalSearchEmptyDescription',
                undefined
              )}
            ></lr-empty>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-retrieval-search': LyraRetrievalSearch;
  }
}
