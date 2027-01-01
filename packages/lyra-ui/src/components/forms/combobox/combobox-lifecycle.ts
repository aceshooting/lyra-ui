import { noteWrite } from '../../../internal/early-property-writes.js';
import { requestFromComposite } from '../../../internal/request-commit.js';
import type { PropertyValues, ReactiveControllerHost } from 'lit';
import { nextId } from '../../../internal/a11y.js';
import type { IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import {
  literalSetConverter,
  optionalLiteralSetConverter,
  spellcheckConverter,
} from '../../../internal/converters.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isLiveDisabled } from '../../../internal/form-associated.js';
import { collectInitialSlotAssignment, futureSlotElements } from '../../../internal/initial-slot-collection.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { setNativeRangeText } from '../../../internal/native-text-control.js';
import { isOptionElement as isLyraOptionElement } from '../../../internal/option-selection.js';
import type { LyraPickerDetailValue } from '../../../internal/picker-value.js';
import { emitPopupEvent } from '../../../internal/popup-controller.js';
import type { PlaceSync } from '../../../internal/positioner.js';
import type { PositioningStrategyState } from '../../../internal/positioning-strategy.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraAppearance } from '../../../internal/variants.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { handleComboboxKeyDown, meetsComboboxMinimumQuery } from './combobox-keyboard.js';
import { ComboboxListbox } from './combobox-listbox.js';
import { ComboboxOptionCatalog } from './combobox-option-catalog.js';
import {
  ComboboxSelectionActions,
  dispatchComboboxValueEvents,
  syncComboboxFormValue,
} from './combobox-selection-actions.js';
import { ComboboxSourceController, type ComboboxSourceSnapshot } from './combobox-source-controller.js';
import { createComboboxDataSourceAdapter } from './combobox-source-rows.js';
import type {
  ComboboxDataSource,
  ComboboxSource,
  ComboboxSourceRow,
  ComboboxStaleResults,
  LyraComboboxCommit,
  LyraComboboxPlacement,
  LyraComboboxTagRenderer,
  OptionFilter,
} from './combobox-types.js';
import { ComboboxValidityController, parseComboboxRestoredState } from './combobox-validity.js';
import type { LyraOption } from './option.class.js';

export const COMBOBOX_COMMIT = literalSetConverter<LyraComboboxCommit>(['value', 'text'], 'value');
export const COMBOBOX_SYNC = optionalLiteralSetConverter<PlaceSync>(['width', 'height', 'both']);
export const COMBOBOX_PLACEMENT = literalSetConverter<LyraComboboxPlacement>(['top', 'bottom'], 'bottom');
export const COMBOBOX_APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined',
);
export const COMBOBOX_STALE_RESULTS = literalSetConverter<ComboboxStaleResults>(['keep', 'loading'], 'keep');

/** Let Lit's `useDefault` restore this component's false default on attribute removal. */
export const comboboxSpellcheckConverter = {
  ...spellcheckConverter,
  fromAttribute: (value: string | null, type?: unknown): boolean | undefined =>
    value === null ? undefined : spellcheckConverter.fromAttribute?.(value, type),
};

/** Properties whose change can alter the rendered rows or their height. */
const VISIBLE_OPTIONS_CAP_INPUTS = [
  'visibleOptions', 'open', 'query', 'options', 'asyncRows', 'maxRender', 'value', 'strings', 'lang', 'size', 'filter',
  'allowCreate', 'withUnknownOption', 'rowHtml', 'rowHtmlUnavailable', 'sourceLoading', 'sourceFailed', 'loading',
];

export interface ComboboxLifecycleHost extends HTMLElement, ReactiveControllerHost {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
  readonly hasUpdated: boolean;
  readonly isUpdatePending: boolean;
  readonly effectiveDisabled: boolean;
  readonly strings: LyraLocaleStrings;
  readonly readonly: boolean;
  readonly required: boolean;
  readonly multiple: boolean;
  readonly commit: LyraComboboxCommit;
  readonly name: string;
  readonly server: boolean;
  readonly staleResults: ComboboxStaleResults;
  readonly allowCreate: boolean;
  readonly allowCustomValue: boolean;
  readonly clearOnSelect: boolean;
  readonly withUnknownOption: boolean;
  readonly filter: OptionFilter | null;
  readonly getTag?: LyraComboboxTagRenderer;
  readonly getUnknownLabel?: (value: string) => string;
  readonly resolveSelectedLabel?: (value: string) => string | undefined;
  readonly loadingText?: string;
  readonly maxRender: number;
  readonly sourceTotal: number;
  readonly sync?: PlaceSync;
  readonly placement: LyraComboboxPlacement;
  readonly topLayer: boolean;
  readonly input: HTMLInputElement | null;
  readonly inputValue: string;
  readonly validators: unknown;
  source: ComboboxSource | null;
  loading: boolean;
  open: boolean;
  value: string | string[];
  show(): Promise<void>;
  hide(): Promise<void>;
  refresh(): void;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface ComboboxStateBridge {
  readonly internals: ElementInternals;
  readonly strategy: PositioningStrategyState;
  readonly effectiveLocale: string;
  setValidity(flags: ValidityStateFlags, message?: IntrinsicValidityMessage): void;
  syncValidityStates(): void;
  query: string;
  activeIndex: number;
  options: LyraOption[];
  optionsObserved: boolean;
  touched: boolean;
  listboxHidden: boolean;
  listboxRendered: boolean;
  listboxPositioned: boolean;
  validatorAttributeObserver?: () => void;
  readonly sourceFailed: boolean;
  readonly sourceEverSettled: boolean;
  readonly asyncRows: ComboboxSourceRow[];
  readonly rowHtml: ReadonlyMap<ComboboxSourceRow, string>;
  readonly rowHtmlUnavailable: boolean;
  readonly sourceDelay: number;
  readonly minQueryLength: number;
  bumpValidityRevision(): void;
  syncVisibleOptionsCap(): void;
  seedFirstRenderState(fn: () => void): void;
  syncSourceState(snapshot: ComboboxSourceSnapshot): void;
  localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
  emitEvent(name: string, detail?: unknown, init?: { cancelable?: boolean }): CustomEvent;
}

/** Coordinates `<lr-combobox>` catalog, validity, open/close transitions, async source, selection actions, and input/keyboard handlers. */
export class ComboboxLifecycleController {
  readonly listId = nextId('combobox-list');
  readonly inputId = nextId('combobox-input');
  readonly slotPresence: SlotPresenceController;
  readonly catalog: ComboboxOptionCatalog;
  readonly validity: ComboboxValidityController;
  readonly sourceController: ComboboxSourceController;
  readonly selectionActions: ComboboxSelectionActions;
  readonly listbox: ComboboxListbox;

  explicitInputValue = false;
  textEdited = false;
  private readonly inputWriteGuard = new VetoWriteGuard();
  rawOpen = false;
  clickRows: readonly ComboboxSourceRow[] = [];

  private dataSourceValue: ComboboxDataSource | null = null;
  private dataSourceAdapter: ComboboxSource | null = null;
  private isFirstUpdate = true;
  private openVetoed = false;
  private openGeneration = 0;
  private minimumQueryClosePending = false;
  private minimumQueryCloseUnpainted = false;
  private closeCleanupPending = false;
  #edit?: Event;
  #endEdit?: () => void;

  constructor(
    private readonly host: ComboboxLifecycleHost,
    readonly state: ComboboxStateBridge,
  ) {
    this.slotPresence = new SlotPresenceController(host, { namedOnly: true });

    this.catalog = new ComboboxOptionCatalog(host, state.localize, {
      options: () => state.options,
      readOptions: (options) => {
        if (options) state.optionsObserved = true;
        state.options = options ?? [...state.options];
      },
      observed: () => state.optionsObserved,
      rows: () => state.asyncRows,
      settled: () => state.sourceEverSettled,
      locale: () => state.effectiveLocale,
      normalizeActiveIndex: () => this.normalizeActiveIndex(),
      selectionChanged: (old, unchanged) => {
        this.syncFormValue();
        this.catalog.reflectSelected();
        this.validity.updateValidity();
        if (host.hasUpdated && !host.open && state.query === '' && unchanged()) return;
        host.requestUpdate('value', old);
      },
    });

    this.validity = new ComboboxValidityController(host, {
      internals: state.internals,
      catalog: this.catalog,
      setValidity: (flags, message) => state.setValidity(flags, message),
      syncValidityStates: () => state.syncValidityStates(),
      touched: () => state.touched,
      pending: () => this.pending,
      getValidatorObserver: () => state.validatorAttributeObserver,
      setValidatorObserver: (next) => { state.validatorAttributeObserver = next; },
      bumpValidityRevision: () => state.bumpValidityRevision(),
      localize: (key) => state.localize(key),
    });

    this.sourceController = new ComboboxSourceController(host, {
      open: () => host.open,
      server: () => host.server,
      source: () => host.source,
      staleResults: () => host.staleResults,
      sourceDelay: () => state.sourceDelay,
      getLoading: () => host.loading,
      setLoading: (next) => { host.loading = next; },
      isUpdatePending: () => host.isUpdatePending,
      queryText: () => state.query,
      meetsMinimumQuery: (query) => this.meetsMinimumQuery(query),
      enforceMinimumQuery: (preserveDraft) => this.enforceMinimumQuery(preserveDraft),
      localizeMessage: (key: 'comboboxLoadError' | 'comboboxRichContentUnavailable') => state.localize(key),
      emitOptionsRequest: (detail) => { state.emitEvent('lr-options-request', detail); },
      emitSourceError: (error, query) => {
        state.activeIndex = -1;
        state.emitEvent('lr-source-error', { error, query });
        state.emitEvent('lr-options-error', { error, request: { query } });
      },
      onSourceRowsApplied: (rows) => { this.catalog.refreshSelection(rows); },
      onSourceSettled: () => { this.normalizeActiveIndex(); },
      syncSourceState: (snapshot) => state.syncSourceState(snapshot),
    });

    this.selectionActions = new ComboboxSelectionActions(host, {
      renderRoot: () => host.renderRoot,
      catalog: this.catalog,
      multiple: () => host.multiple,
      open: () => host.open,
      source: () => host.source,
      sourceToken: () => this.sourceController.currentToken,
      interactionBarred: () => this.interactionBarred,
      allowCreate: () => host.allowCreate,
      allowCustomValue: () => host.allowCustomValue,
      clearOnSelect: () => host.clearOnSelect,
      currentValue: () => host.value,
      setTouched: (next) => { state.touched = next; },
      getQuery: () => state.query,
      setQuery: (next) => { state.query = next; },
      setExplicitInputValue: (next) => { this.explicitInputValue = next; },
      setTextEdited: (next) => { this.textEdited = next; },
      assignValue: (next) => { host.value = next as string | string[]; },
      hide: () => host.hide(),
      runSource: () => this.runSource(),
      emitChangeRequest: (detail, init) => requestFromComposite(host, detail.value) ?? state.emitEvent('lr-change-request', detail, init),
      emitInputAndChange: (detail: {
        value: LyraPickerDetailValue<boolean>;
        previousValue: LyraPickerDetailValue<boolean>;
        data: readonly unknown[];
      }) => {
        dispatchComboboxValueEvents(host, detail, (name, d) => { state.emitEvent(name, d); });
      },
      emitCreate: (inputValue) => state.emitEvent('lr-create', { inputValue }, { cancelable: true }),
      emitSelect: (row) => { state.emitEvent('lr-select', { value: row.value, row: Object.freeze({ ...row }), data: row.data }); },
      emitActivate: (value) => { state.emitEvent('lr-activate', { value }); },
      emitClear: () => { state.emitEvent('lr-clear'); },
      emitFilter: (query) => { state.emitEvent('lr-filter', { query, value: query }); },
    });

    this.listbox = new ComboboxListbox(
      host,
      state.strategy,
      () => {
        if (state.listboxPositioned) return;
        state.listboxPositioned = true;
        state.syncVisibleOptionsCap();
        this.revealActiveRow();
      },
      () => this.sourceErrorShown,
      () => {
        if (this.catalog.commitsText && this.textEdited && !this.interactionBarred) {
          const mark = this.inputWriteGuard.open();
          if (this.selectionActions.commitText(state.query)) return;
          this.textEdited = false;
          if (this.explicitInputValue && this.inputWriteGuard.touchedSince(mark)) {
            // Close without clearing the replacement text supplied by the listener.
            this.closeCleanupPending = false;
            host.open = false;
          } else if (!host.open) {
            // Escape may already have closed the popup, leaving no close update to clear the draft.
            this.finalizeCloseState();
            host.requestUpdate();
          }
        }
      },
    );
  }

  get interactionBarred(): boolean {
    return isLiveDisabled(this.host) || this.host.readonly;
  }

  get serverRequests(): boolean {
    return this.sourceController.serverRequests;
  }

  get hidesStaleSourceResults(): boolean {
    return this.sourceController.hidesStaleResults;
  }

  get sourceRowsAreStale(): boolean {
    return this.sourceController.rowsAreStale;
  }

  get sourceErrorShown(): boolean {
    return this.state.sourceFailed && this.sourceController.errorShown;
  }

  get pending(): boolean {
    return this.sourceController.pending;
  }

  get renderedRows(): { rows: readonly ComboboxSourceRow[]; overflow: number } {
    if (this.sourceErrorShown || this.sourceRowsAreStale || (!this.serverRequests && this.pending)) {
      return { rows: [], overflow: 0 };
    }
    return this.catalog.renderedRows(this.state.activeIndex);
  }

  get navigable(): readonly ComboboxSourceRow[] {
    return this.catalog.navigableRows(this.renderedRows.rows);
  }

  get displayValue(): string {
    const edit = this.#edit;
    const input = this.host.input;
    if (edit && !edit.defaultPrevented && edit.eventPhase === 0 && !this.interactionBarred && input) {
      return input.value;
    }
    if (this.host.multiple || this.host.open || this.explicitInputValue) return this.state.query;
    return this.catalog.selected[0] !== undefined ? this.catalog.labelFor(this.catalog.selected[0]) : '';
  }

  get openingQuery(): string {
    return this.catalog.commitsText && !this.textEdited && !this.explicitInputValue
      ? this.catalog.selected[0] ?? ''
      : this.state.query;
  }

  getDataSource(): ComboboxDataSource | null {
    return this.dataSourceAdapter !== null && this.host.source === this.dataSourceAdapter
      ? this.dataSourceValue
      : null;
  }

  setDataSource(next: ComboboxDataSource | null): void {
    if (typeof next !== 'function') {
      if (this.dataSourceAdapter !== null && this.host.source === this.dataSourceAdapter) this.host.source = null;
      this.dataSourceValue = null;
      this.dataSourceAdapter = null;
      return;
    }
    const adapter = createComboboxDataSourceAdapter(this.host, next);
    this.dataSourceValue = next;
    this.dataSourceAdapter = adapter;
    this.host.source = adapter;
  }

  getCurrentOption(): LyraOption | undefined {
    if (!this.host.open || this.state.activeIndex < 0 || !this.state.listboxRendered) return undefined;
    const row = this.navigable[this.state.activeIndex];
    return row && !row.createInput && row.unknownValue === undefined
      ? this.catalog.optionByRow.get(row)
      : undefined;
  }

  setCurrentOption(next: LyraOption | undefined): void {
    const navigable = this.host.open && this.state.listboxRendered && next ? this.navigable : [];
    this.state.activeIndex = navigable.findIndex((row) => this.catalog.optionByRow.get(row) === next);
  }

  setInputValue(next: string): void {
    this.#clearEdit();
    markVetoGuardWrite(this.inputWriteGuard);
    this.explicitInputValue = true;
    this.state.query = next ?? '';
    const input = this.host.input;
    if (input && input.value !== this.state.query) input.value = this.state.query;
    this.state.activeIndex = -1;
    this.runSource();
    this.host.requestUpdate();
  }

  setRangeText(replacement: string, start?: number, end?: number, selectMode?: SelectionMode): void {
    const input = this.host.input;
    if (!input) return;
    this.#clearEdit();
    setNativeRangeText(input, replacement, start, end, selectMode);
    markVetoGuardWrite(this.inputWriteGuard);
    this.explicitInputValue = true;
    this.state.query = input.value;
    this.state.activeIndex = -1;
    this.runSource();
  }

  assignValue(next: string | string[] | null | undefined): void {
    this.catalog.pendingValues = undefined;
    if (this.catalog.commitsText) {
      if (this.explicitInputValue || this.textEdited) this.host.requestUpdate('value', null);
      this.explicitInputValue = false;
      this.textEdited = false;
    }
    this.catalog.setValue(next, true);
    noteWrite(this.host, 'value', () => { this.assignValue(next); });
  }

  setOpen(next: boolean): void {
    const old = this.rawOpen;
    this.rawOpen =
      Boolean(next) &&
      !this.host.readonly &&
      !isLiveDisabled(this.host) &&
      this.meetsMinimumQuery(this.state.query);
    if (this.rawOpen === old) {
      if (next && !this.rawOpen && this.host.hasAttribute('open')) this.host.removeAttribute('open');
      return;
    }
    this.openGeneration++;
    this.host.requestUpdate('open', old);
  }

  setSelectedRows(next: readonly ComboboxSourceRow[]): void {
    if (this.catalog.setSelectedRows(next)) {
      this.sourceController.warmed = true;
      this.runSource('');
    }
  }

  formReset(): void {
    this.#clearEdit();
    this.state.touched = false;
    this.catalog.reset();
    noteWrite(this.host, 'value', () => this.catalog.reset());
    // Open, an empty query still needs its search. Closed, only a source's label lookup is worth keeping.
    const discarded = this.state.query !== '' ||
      (!this.host.open && (this.explicitInputValue || this.textEdited || this.serverRequests));
    this.state.query = '';
    this.explicitInputValue = false;
    this.textEdited = false;
    if (!discarded) return;
    // The search belongs to the discarded text: neither its rows nor its failure may still arrive.
    this.state.activeIndex = -1;
    const abort = this.sourceController.abortOnStaleClose();
    const token = this.sourceController.currentToken;
    abort?.abort();
    // An abort listener may already have started a newer search.
    if (token !== this.sourceController.currentToken) return;
    if (this.host.open) this.runSource('', true);
    else if (this.selectionNeedsSource) this.runSource('');
  }

  /** Whether selected values still wait for the rows of `source` that label them. */
  private get selectionNeedsSource(): boolean {
    return Boolean(this.host.source) && this.catalog.requested.length > 0 && this.state.asyncRows.length === 0;
  }

  formStateRestore(state: string | File | FormData | null): void {
    this.host.value = parseComboboxRestoredState(state, this.host.multiple);
    this.catalog.restored = true;
  }

  afterMultipleChange(): void {
    this.catalog.restoreFullDefault();
    this.catalog.reflectSelected();
    this.syncFormValue();
    this.validity.updateValidity();
  }

  afterInertToggle(barred: boolean): void {
    if (barred) void this.host.hide();
    this.validity.updateValidity();
  }

  meetsMinimumQuery(query: string): boolean {
    return meetsComboboxMinimumQuery(query, this.state.minQueryLength);
  }

  normalizeActiveIndex(): void {
    if (this.state.activeIndex < 0) return;
    this.state.activeIndex = Math.min(this.state.activeIndex, this.navigable.length - 1);
  }

  syncFormValue(): void {
    syncComboboxFormValue(this.state.internals, this.host.multiple, this.host.name, this.catalog.selected);
  }

  runSource(query = this.state.query, immediate = false): void {
    this.sourceController.run(query, immediate);
  }

  enforceMinimumQuery(preserveDraft: boolean): void {
    if (this.meetsMinimumQuery(this.state.query)) return;
    const { abort, token } = this.sourceController.clearForMinQuery();
    this.state.activeIndex = -1;
    abort?.abort();
    if (token !== this.sourceController.currentToken || this.meetsMinimumQuery(this.state.query)) return;
    this.closeCleanupPending = false;
    if (preserveDraft) this.explicitInputValue = true;
    this.minimumQueryClosePending ||= this.host.open;
    this.host.open = false;
    this.state.listboxHidden = true;
    this.state.listboxRendered = false;
    this.listbox.cancelTransition();
  }

  show(): Promise<void> {
    if (this.host.open || this.interactionBarred) return Promise.resolve();
    const openingQuery = this.openingQuery;
    if (this.state.query !== openingQuery) {
      this.state.query = openingQuery;
      this.runSource();
    }
    if (!this.meetsMinimumQuery(this.state.query)) return Promise.resolve();
    const settled = this.listbox.popup.wait(true);
    this.host.open = true;
    if (!this.host.open) this.listbox.popup.release('lr-after-show');
    return settled;
  }

  hide(): Promise<void> {
    if (!this.host.open) return Promise.resolve();
    const settled = this.listbox.popup.wait(false);
    this.closeCleanupPending = true;
    this.host.open = false;
    return settled;
  }

  connected(): void {
    if (this.host.hasUpdated) this.validity.syncExternalDescription();
    this.validity.updateValidity();
    if (this.host.hasUpdated) this.validity.syncValidatorAttributeObserver();
    if (this.host.hasUpdated) {
      queueMicrotask(() => {
        // Nothing reported a change of the options while they were out of the document.
        if (this.host.isConnected) {
          this.catalog.adornments.clear();
          this.catalog.refreshOptions();
        }
        if (this.host.open) this.reconnectOpenPopup();
        else if (this.selectionNeedsSource) this.runSource('');
      });
    }
  }

  firstUpdated(slot: HTMLSlotElement | undefined): void {
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => {
        if (!this.state.optionsObserved) this.state.optionsObserved = true;
        if (s.assignedElements({ flatten: true }).some(isLyraOptionElement)) {
          this.catalog.collectOptionsFromSlot(s);
        }
      });
    });
  }

  adopted(): void {
    this.#clearEdit();
    this.listbox.cancelTransition();
    this.validity.releaseExternalDescription();
    if (this.host.hasUpdated) this.validity.syncExternalDescription();
    this.state.listboxPositioned = false;
    this.listbox.invalidate();
    this.listbox.detach();
    this.sourceController.sourceDebounce.cancel();
    this.sourceController.adopted();
  }

  willUpdate(changed: PropertyValues): void {
    this.isFirstUpdate = !this.host.hasUpdated;
    this.enforceMinimumQuery(false);
    this.announceOpenTransition(changed);
    if (changed.has('loading')) this.normalizeActiveIndex();
    if (this.host.open) {
      this.state.listboxHidden = false;
      this.state.listboxRendered = true;
    } else if (changed.has('open') && this.interactionBarred) {
      this.state.listboxHidden = true;
    }
    if (changed.has('open') && !this.openVetoed) this.state.listboxPositioned = false;
    let abort: AbortController | undefined;
    if (changed.has('open') && this.openVetoed) {
      this.closeCleanupPending = false;
    } else if (changed.has('open') && !this.host.open) {
      this.listbox.captureFocusBeforeClose();
      // Every opening requests the server's options again, so none are needed for a closed list.
      // The old value is `false` for a list that opened and closed within one update.
      if ((this.hidesStaleSourceResults || this.serverRequests) && changed.get('open') !== undefined) {
        abort = this.sourceController.abortOnStaleClose();
      }
      if (this.closeCleanupPending) this.finalizeCloseState();
    }
    if (changed.has('source')) {
      abort = this.sourceController.resetForSourceChange() ?? abort;
      if (!this.host.multiple) {
        this.catalog.selectedRowsByValue.delete('');
        this.catalog.selectedLabelsByValue.delete('');
      }
      this.catalog.preferences = [];
      this.state.activeIndex = -1;
    } else if (changed.has('server') && !this.host.source && changed.get('server') !== undefined) {
      abort = this.sourceController.abortOnStaleClose() ?? abort;
    }
    const token = this.sourceController.currentToken;
    abort?.abort();
    if (changed.has('source') && this.host.source) {
      // An abort listener may already have started a search, which the label lookup must not replace.
      if (token !== this.sourceController.currentToken) this.sourceController.warmed = true;
      else if (this.host.open) this.runSource();
    }
    this.state.seedFirstRenderState(() => {
      if (this.state.optionsObserved) return;
      const options = futureSlotElements(this.host).filter(isLyraOptionElement) as LyraOption[];
      if (options.length) this.catalog.applyOptions(options);
      else this.state.optionsObserved = true;
    });
    if (
      // An empty value is selected only while an option offers it.
      (this.host.multiple ? this.catalog.requested.includes('') : this.catalog.requested[0] === '') &&
      (changed.has('options') || changed.has('asyncRows') || changed.has('source'))
    ) {
      this.syncFormValue();
      this.validity.updateValidity();
      this.state.bumpValidityRevision();
    }
    if (
      !this.sourceController.warmed &&
      this.host.source &&
      (this.catalog.requested.length > 0 || (this.catalog.pendingValues?.length ?? 0) > 0) &&
      this.state.asyncRows.length === 0
    ) {
      this.sourceController.warmed = true;
      this.runSource(this.hidesStaleSourceResults && this.host.open ? this.state.query : '');
    }
    if (changed.has('open') && !this.host.open) {
      this.listbox.clearPendingOpen();
    } else if (
      this.host.open &&
      this.host.isConnected &&
      (changed.has('open') ||
        changed.has('topLayer') ||
        changed.has('sync') ||
        changed.has('positioningStrategy') ||
        this.listbox.placementFailed)
    ) {
      this.listbox.prepareOpen(changed.has('open') && !this.openVetoed && this.host.hasUpdated);
    }
  }

  updated(changed: PropertyValues): void {
    this.validity.syncExternalDescription();
    this.validity.syncLoadingStates();
    if (VISIBLE_OPTIONS_CAP_INPUTS.some((name) => changed.has(name))) {
      this.state.syncVisibleOptionsCap();
    }
    if (changed.has('open') && !this.openVetoed) {
      if (this.host.open && this.host.isConnected) {
        this.listbox.activate();
        void this.settleTransition('lr-after-show', this.isFirstUpdate);
        if (this.sourceController.refreshQueued) {
          this.sourceController.refreshQueued = false;
          this.runSource();
        } else if (this.host.source && (this.state.asyncRows.length === 0 || !this.sourceController.resultsMatchQuery)) {
          this.runSource();
        } else if (this.serverRequests) {
          queueMicrotask(() => {
            if (this.host.open && this.serverRequests) this.runSource(this.state.query, true);
          });
        }
      } else if (!this.host.open) {
        this.listbox.close();
        if (this.isFirstUpdate || this.interactionBarred || this.minimumQueryCloseUnpainted) {
          this.listbox.cancelTransition();
        } else {
          void this.settleTransition('lr-after-hide');
        }
      } else {
        this.listbox.close(false);
      }
    } else if (changed.has('open') && this.openVetoed) {
      this.listbox.restoreFocus = true;
    }
    if (
      (changed.has('topLayer') || changed.has('sync') || this.listbox.placementFailed) &&
      (!changed.has('open') || this.openVetoed) &&
      this.host.open &&
      this.host.isConnected
    ) {
      this.listbox.invalidate();
      this.listbox.position();
    }
    if (changed.has('name')) this.syncFormValue();
    if (changed.has('validators')) {
      this.validity.updateValidity();
      this.validity.syncValidatorAttributeObserver();
    }
    this.host.toggleAttribute('data-invalid', this.validity.showsInvalid);
    if (changed.has('activeIndex')) this.revealActiveRow();
    this.listbox.clearPendingOpen();
  }

  beforeDisconnected(): void {
    this.#clearEdit();
    this.catalog.cancelWrites();
    this.state.listboxHidden = true;
    this.validity.disconnected();
    this.listbox.cancelTransition();
    this.state.listboxPositioned = false;
  }

  afterDisconnected(): void {
    this.listbox.invalidate();
    this.sourceController.disconnected();
    this.listbox.detach();
    this.host.open = false;
    // No update runs while the combobox is out of the document.
    this.validity.syncLoadingStates();
  }

  readonly removeValueAt = (index: number): void => {
    this.selectionActions.removeValueAt(index);
  };

  #clearEdit(): void {
    this.#edit = undefined;
    this.#endEdit?.();
    this.#endEdit = undefined;
  }

  /** Tracks a trusted edit between `beforeinput` and target `input` so a capture-phase update cannot wipe it via `live()`. */
  readonly onBeforeInput = (e: Event): void => {
    if (!e.isTrusted || this.interactionBarred || e.defaultPrevented) return;
    this.#clearEdit();
    this.#edit = e;
    const view = this.host.ownerDocument.defaultView ?? globalThis;
    const id = view.setTimeout(() => { this.#edit = this.#endEdit = undefined; }, 0);
    this.#endEdit = () => { view.clearTimeout(id); };
  };

  readonly onInput = (e: Event): void => {
    this.#clearEdit();
    if (this.interactionBarred) return;
    this.explicitInputValue = false;
    this.textEdited = this.catalog.commitsText;
    this.state.query = (e.target as HTMLInputElement).value;
    this.state.activeIndex = -1;
    void this.show();
    this.runSource();
    const query = this.state.query;
    this.state.emitEvent('lr-filter', { query, value: query });
  };

  readonly onInputBlur = (event: FocusEvent): void => {
    if (!isLiveDisabled(this.host)) this.state.touched = true;
    this.validity.syncCustomStates();
    this.listbox.onComboFocusOut(event);
    relayNativeEvent(this.host, event);
  };

  readonly onKeyDown = (e: KeyboardEvent): void => {
    handleComboboxKeyDown(
      this.host,
      {
        interactionBarred: this.interactionBarred,
        open: this.host.open,
        multiple: this.host.multiple,
        allowCreate: this.host.allowCreate,
        allowCustomValue: this.host.allowCustomValue,
        commitsText: this.catalog.commitsText,
        textEdited: this.textEdited,
        queryText: this.state.query,
        openingQuery: this.openingQuery,
        committed: this.catalog.committed,
        selectedCount: this.catalog.selected.length,
        overlayBlocksEscape: Boolean(this.listbox.overlay?.isActive() && !this.listbox.overlay.isTopmost()),
        activeIndex: this.state.activeIndex,
        setActiveIndex: (index) => { this.state.activeIndex = index; },
        getNavigable: () => this.navigable,
        meetsMinimumQuery: (query) => this.meetsMinimumQuery(query),
        show: () => this.show(),
        hide: () => this.hide(),
        pickRow: (row) => this.selectionActions.pickRow(row),
        commitText: (text) => this.selectionActions.commitText(text),
        createOption: (inputValue) => this.selectionActions.createOption(inputValue),
        commitCustomValue: (inputValue) => this.selectionActions.commitCustomValue(inputValue),
        removeValueAt: this.removeValueAt,
      },
      e,
    );
  };

  readonly onListboxClick = (e: MouseEvent): void => {
    if (this.hidesStaleSourceResults && (!this.host.open || this.sourceRowsAreStale || this.pending)) return;
    const origin = e.target as Node | null;
    const optionEl =
      (isElementNode(origin) ? origin : origin?.parentElement)?.closest<HTMLElement>('[part="option"]') ?? null;
    const row = this.clickRows[Number(optionEl?.dataset['index'])];
    if (row) this.selectionActions.pickRow(row);
  };

  private get mayBeOpen(): boolean {
    return this.host.isConnected && !this.interactionBarred && this.meetsMinimumQuery(this.state.query);
  }

  /** Takes back an open state without a transition. */
  private dropOpenState(): void {
    this.rawOpen = false;
    this.host.toggleAttribute('open', false);
  }

  private announceOpenTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    this.minimumQueryCloseUnpainted = false;
    const minimumClose = this.minimumQueryClosePending;
    this.minimumQueryClosePending = false;
    if (minimumClose && !this.host.open) {
      if (!this.isFirstUpdate && changed.has('open') && changed.get('open') === true && this.host.isConnected) {
        emitPopupEvent(this.host, 'lr-hide', false);
        if (!this.host.open) return;
      } else {
        this.minimumQueryCloseUnpainted = true;
        return;
      }
    }
    if (!changed.has('open') || this.isFirstUpdate) return;
    const opening = this.host.open;
    if (changed.get('open') === opening) {
      // show() and hide() in one task: nothing is announced, so nothing settles. A transition still
      // running in this direction releases the callers itself.
      this.openVetoed = true;
      if (!this.listbox.settling) this.listbox.cancelTransition();
      return;
    }
    if (!opening && this.interactionBarred) return;
    if (!this.host.isConnected) {
      if (!opening) emitPopupEvent(this.host, 'lr-hide', false);
      return;
    }
    if (!opening && this.listbox.placementFailed) {
      emitPopupEvent(this.host, 'lr-hide', false);
      return;
    }
    const generation = this.openGeneration;
    const vetoed = this.listbox.popup.announce(opening, () => {
      if (
        this.host.isConnected &&
        this.openGeneration === generation &&
        (opening || (!this.interactionBarred && this.meetsMinimumQuery(this.state.query)))
      ) {
        this.rawOpen = !opening;
        this.host.toggleAttribute('open', this.rawOpen);
      }
    });
    if (vetoed) {
      this.openVetoed = true;
      if (!opening && !this.mayBeOpen) {
        this.dropOpenState();
        this.openVetoed = false;
      }
      return;
    }
    if (opening) {
      if (this.openGeneration !== generation || !this.mayBeOpen) {
        if (this.rawOpen && !this.mayBeOpen) {
          this.dropOpenState();
        }
        this.openVetoed = true;
        this.listbox.abandonRequest('lr-after-show');
      }
    } else if (this.openGeneration !== generation) {
      if (this.rawOpen && !this.mayBeOpen) {
        this.dropOpenState();
      } else if (this.rawOpen) {
        this.openVetoed = true;
        this.listbox.abandonRequest('lr-after-hide');
      }
    }
  }

  private finalizeCloseState(): void {
    this.closeCleanupPending = false;
    this.state.activeIndex = -1;
    if (!this.host.multiple) {
      if (this.catalog.commitsText && this.textEdited) {
        this.explicitInputValue = true;
        return;
      }
      const queryChanged = this.state.query !== '';
      this.state.query = '';
      this.explicitInputValue = false;
      this.textEdited = false;
      if (this.host.source) {
        this.sourceController.clearOnClose(queryChanged);
      }
    }
  }

  private reconnectOpenPopup(): void {
    if (!this.host.isConnected || !this.host.open) return;
    this.listbox.activate();
    if (this.host.source && (this.state.asyncRows.length === 0 || !this.sourceController.resultsMatchQuery)) this.runSource();
  }

  private revealActiveRow(): void {
    const listbox = this.host.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
    const row = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
    if (listbox && row) revealRow(listbox, row);
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide', silent = false): Promise<void> {
    return this.listbox.settle(event, {
      silent,
      waitForPosition: async (stale) => {
        while (this.host.open && !this.state.listboxPositioned) {
          const readiness = this.listbox.ready;
          const positioned = await readiness;
          if (stale()) return false;
          if (positioned) break;
          if (readiness === this.listbox.ready) return false;
        }
        return true;
      },
      conceal: () => {
        this.state.listboxHidden = true;
        this.state.listboxRendered = false;
      },
    });
  }
}
