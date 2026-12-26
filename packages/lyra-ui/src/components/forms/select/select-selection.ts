import { captureFocusContinuity } from '../../../internal/active-element.js';
import { sameNodes } from '../../../internal/composed-tree.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import { isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import type { FormControlController } from '../../../internal/form-control-controller.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import {
  capIndexedOptionWindow,
  isCatalogOptionAvailable,
  isCatalogOptionAvailableWithinOwner,
  isCatalogOwnerInertOrHidden,
  syncReflectedOptionSelection,
} from '../../../internal/list-navigation.js';
import { dispatchNativeEvent, dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import {
  OptionAdornmentCache,
  OptionCatalogMemo,
  SelectedWriteQueue,
  resolveMultipleSelectedWrites,
  resolveOccurrences,
  resolveSingleSelectedWrite,
} from '../../../internal/option-catalog-host.js';
import {
  authoredDefaultOptions,
  isOptionElement as isLyraOptionElement,
  isOptionSelectedWrite,
  normalizeSelectionValues,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
  wasOptionInitiallySelected,
} from '../../../internal/option-selection.js';
import type { LyraPickerDetailValue } from '../../../internal/picker-value.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { TypeAheadBuffer, type TypeAheadMemo } from '../../../internal/type-ahead-buffer.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { LyraOption } from '../combobox/option.class.js';
import {
  buildSelectOptionIndex,
  computeAddedCatalogSelection,
  computeInitialCatalogDecision,
  extractCandidateOptions,
  filterLiveSelectedOptions,
  parseRestoredMultipleState,
  projectVirtualSelectEntries,
  reconcileSelectActiveIndex,
  resolveSelectOccurrenceSlots,
  resolveSelectOccurrences,
  syncSelectUnknownOptionCache,
  type SelectOptionIndex,
  type VirtualSelectProjection,
} from './select-catalog.js';
import { NO_CUSTOM_TAG } from './select-types.js';

export interface SelectSelectionHost extends HTMLElement {
  readonly renderRoot: ParentNode;
  readonly name: string;
  readonly disabled: boolean;
  readonly effectiveDisabled: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly loading: boolean;
  readonly open: boolean;
  readonly virtualize: boolean;
  readonly maxRender: number;
  readonly withUnknownOption: boolean;
  readonly autoCommitSingleOption: boolean;
  readonly strings: unknown;
  readonly hasUpdated: boolean;
  readonly getUnknownLabel?: (value: string) => string;
  readonly getTag?: (option: LyraOption, index: number) => unknown;
  readonly updateComplete: Promise<boolean>;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  hide(): Promise<void>;
}

export interface SelectSelectionBindings {
  readonly internals: ElementInternals;
  readonly validityController: FormControlController;
  triggerElement(): HTMLButtonElement | undefined;
  effectiveLocale(): string;
  options(): LyraOption[];
  setOptions(next: LyraOption[]): void;
  optionsObserved(): boolean;
  setOptionsObserved(next: boolean): void;
  setTouched(next: boolean): void;
  activeIndex(): number;
  setActiveIndex(next: number): void;
  setSelection(next: string[], preferred?: Array<LyraOption | undefined>): void;
  localize(key: 'loading' | 'selectValueMissing'): string;
  emitEvent(name: string, detail?: unknown, init?: { cancelable?: boolean }): CustomEvent;
}

/** Stateful selection, catalog, unknown-value, type-ahead, and form-value controller for `<lr-select>`. */
export class SelectSelectionController {
  readonly memo = new OptionCatalogMemo();
  readonly adornments = new OptionAdornmentCache<LyraOption>();
  readonly selectionWriteGuard = new VetoWriteGuard();
  readonly optionsTouchedByWrite = new Set<LyraOption>();
  readonly unknownOptionCache = new Map<string, LyraOption>();
  readonly typeBuffer: TypeAheadBuffer;
  readonly typeAheadMemo: TypeAheadMemo = new WeakMap();
  readonly selectedWrites: SelectedWriteQueue<LyraOption>;

  activeOption?: LyraOption;
  callbackRefreshEpoch = 0;
  hasInteracted = false;
  previousValue: string | string[] = '';
  selected: string[] = [];
  selectedOptions: LyraOption[] = [];
  selectedValuesByOption = new Map<LyraOption, string>();
  defaultSelected: string[] = [];
  defaultSelectedOptions: LyraOption[] = [];
  defaultCaptured = false;
  valueDirty = false;
  restoredStateActive = false;
  defaultValueDirty = false;
  pendingInitialValue?: string | string[] | null;
  pendingInitialSelectedOptions?: LyraOption[];
  pendingInitialDefaultValue?: string | string[] | null;
  resolvingPendingInitialSelection = false;
  reflectedCatalog?: readonly LyraOption[];
  optionRefreshPending = false;
  optionRefreshDeferred = false;
  selectionRequestDispatching = false;

  constructor(
    private readonly host: SelectSelectionHost,
    private readonly bind: SelectSelectionBindings,
  ) {
    this.typeBuffer = new TypeAheadBuffer(host, foldSearchText);
    this.selectedWrites = new SelectedWriteQueue<LyraOption>((writes) => this.flushSelectedWrites(writes));
  }

  get optionIndex(): SelectOptionIndex {
    const options = this.bind.options();
    return this.memo.get('index', [options], () => buildSelectOptionIndex(options));
  }

  get selectedSlots(): ReadonlyArray<LyraOption | undefined> {
    const options = this.bind.options();
    return this.memo.get('selectedSlots', [this.selected, this.selectedOptions, options], () =>
      resolveSelectOccurrenceSlots(this.selected, options, this.selectedOptions));
  }

  get selectedIndex(): { readonly values: Map<string, LyraOption>; readonly members: Set<LyraOption> } {
    return this.memo.get('selectedIndex', [this.selectedOptions, this.bind.options()], () => {
      const values = new Map<string, LyraOption>();
      for (const option of this.selectedOptions) if (!values.has(option.value)) values.set(option.value, option);
      return { values, members: new Set(this.selectedOptions) };
    });
  }

  get selectedLabels(): string {
    const locale = this.bind.effectiveLocale();
    return this.memo.get(
      'selectedLabels',
      [
        this.selected, this.bind.options(), this.selectedOptions, this.bind.optionsObserved(),
        this.host.getUnknownLabel, this.host.loading, locale,
        this.host.strings, this.callbackRefreshEpoch,
      ],
      () => getListFormat(locale, { type: 'unit' }).format(
        this.selectionEntries().map(({ value, index }) => this.labelFor(value, index))),
    );
  }

  get unknownOptions(): LyraOption[] {
    const unknownValues = this.host.withUnknownOption
      ? [...new Set(this.selected.filter((value, index) => this.isUnknownValue(value, index)))]
      : [];
    return syncSelectUnknownOptionCache(
      this.unknownOptionCache,
      unknownValues,
      this.host.ownerDocument,
      (value) => this.labelFor(value),
    );
  }

  get optionWindow(): { rows: readonly LyraOption[]; overflow: number } {
    const options = this.bind.options();
    return this.memo.get(
      'window',
      [
        this.callbackRefreshEpoch, options, this.selected, this.selectedOptions,
        this.host.virtualize ? undefined : this.activeOption, this.host.maxRender, this.host.virtualize,
        this.host.withUnknownOption, this.host.loading, this.bind.optionsObserved(),
        this.host.getUnknownLabel, this.bind.effectiveLocale(), this.host.strings,
      ],
      () => {
        const unknown = this.unknownOptions;
        if (this.host.virtualize) {
          return { rows: unknown.length ? [...options, ...unknown] : options, overflow: 0 };
        }
        return capIndexedOptionWindow(
          options,
          unknown,
          this.optionIndex.positions,
          this.host.maxRender,
          [...(this.activeOption ? [this.activeOption] : []), ...this.selectedOptions, ...unknown],
        );
      },
    );
  }

  get virtualProjection(): VirtualSelectProjection {
    return this.memo.get('virtualProjection', [this.listboxOptions], () =>
      projectVirtualSelectEntries(this.listboxOptions));
  }

  get listboxOptions(): readonly LyraOption[] {
    return this.optionWindow.rows;
  }

  get effectiveSelected(): readonly string[] {
    if (!this.selected.includes('') || this.resolvedLabelFor('', 0) !== undefined) return this.selected;
    return this.selected.filter((value) => value !== '');
  }

  get publicValue(): string | string[] {
    const selected = this.effectiveSelected;
    return this.host.multiple ? [...selected] : selected[0] ?? '';
  }

  get publicDefaultValue(): string | string[] {
    return this.host.multiple ? [...this.defaultSelected] : this.defaultSelected[0] ?? '';
  }

  get selectedData(): readonly unknown[] {
    const slots = resolveSelectOccurrenceSlots(this.selected, this.bind.options(), this.selectedOptions);
    return this.selectionEntries().map(({ index }) => slots[index]?.data);
  }

  get onlyOption(): LyraOption | undefined {
    if (!this.host.autoCommitSingleOption || isCatalogOwnerInertOrHidden(this.host)) return undefined;
    let only: LyraOption | undefined;
    for (const option of this.bind.options()) {
      if (!isCatalogOptionAvailableWithinOwner(option, this.host)) continue;
      if (only) return undefined;
      only = option;
    }
    return only;
  }

  selectionEntries(values: readonly string[] = this.selected): Array<{ value: string; index: number }> {
    const keepEmpty = !values.includes('') || this.resolvedLabelFor('', 0) !== undefined;
    const entries: Array<{ value: string; index: number }> = [];
    values.forEach((value, index) => {
      if (keepEmpty || value !== '') entries.push({ value, index });
    });
    return entries;
  }

  navigableOptions(options: readonly LyraOption[] = this.listboxOptions): LyraOption[] {
    if (options.length === 0 || isCatalogOwnerInertOrHidden(this.host)) return [];
    return options.filter((option) => isCatalogOptionAvailableWithinOwner(option, this.host));
  }

  setActiveIndex(next: number, navigable: LyraOption[] = this.navigableOptions()): void {
    if (next < 0 || navigable.length === 0) {
      this.bind.setActiveIndex(-1);
      this.activeOption = undefined;
      return;
    }
    const index = Math.min(next, navigable.length - 1);
    this.bind.setActiveIndex(index);
    this.activeOption = navigable[index];
  }

  reconcileActiveOption(previousActive: LyraOption | undefined, previousRawIndex: number): void {
    if (!previousActive && this.bind.activeIndex() < 0) return;
    const navigable = this.navigableOptions();
    this.setActiveIndex(
      reconcileSelectActiveIndex(previousActive, previousRawIndex, this.listboxOptions, navigable),
      navigable,
    );
  }

  resolvedLabelFor(value: string, occurrenceIndex = 0): string | undefined {
    const slot = this.selectedSlots[occurrenceIndex];
    const option =
      (slot?.value === value ? slot : undefined) ??
      this.selectedIndex.values.get(value) ??
      this.optionIndex.values.get(value);
    return option && (option.label || option.value);
  }

  labelFor(value: string, occurrenceIndex = 0): string {
    const resolved = this.resolvedLabelFor(value, occurrenceIndex);
    if (resolved !== undefined) return resolved;
    if (this.host.loading) return this.bind.localize('loading');
    const override = this.bind.optionsObserved() ? this.unknownLabelOverride(value) : undefined;
    return override !== undefined && override.trim().length > 0 ? override : value;
  }

  private unknownLabelOverride(value: string): string | undefined {
    const hook: unknown = this.host.getUnknownLabel;
    if (typeof hook !== 'function') return undefined;
    try {
      const label: unknown = hook.call(this.host, value);
      return typeof label === 'string' ? label : undefined;
    } catch {
      return undefined;
    }
  }

  customTag(option: LyraOption, position: number): unknown {
    const renderer: unknown = this.host.getTag;
    if (typeof renderer !== 'function') return NO_CUSTOM_TAG;
    try {
      return renderer.call(this.host, option, position);
    } catch {
      return NO_CUSTOM_TAG;
    }
  }

  isUnknownValue(value: string, occurrenceIndex = 0): boolean {
    if (!this.bind.optionsObserved() || this.host.loading || value === '') return false;
    return this.resolvedLabelFor(value, occurrenceIndex) === undefined;
  }

  /** Whether observing an empty option slot would change rendered unknown-value output. */
  hasUnresolvedSelection(): boolean {
    if (this.host.loading) return false;
    return this.effectiveSelected.some(
      (value, index) => value !== '' && this.resolvedLabelFor(value, index) === undefined,
    );
  }

  assignValue(next: string | string[] | null | undefined): void {
    if (!this.resolvingPendingInitialSelection) {
      this.pendingInitialSelectedOptions = undefined;
      if (!this.host.hasUpdated) this.pendingInitialValue = next;
    }
    this.restoredStateActive = false;
    this.valueDirty = true;
    this.bind.setSelection(normalizeSelectionValues(next));
  }

  assignDefaultValue(next: string | string[] | null | undefined): void {
    if (!this.host.hasUpdated && !this.resolvingPendingInitialSelection) this.pendingInitialDefaultValue = next;
    this.defaultValueDirty = true;
    const old = this.publicDefaultValue;
    const values = normalizeSelectionValues(next);
    this.defaultSelected = this.host.multiple ? [...values] : values.slice(0, 1);
    this.defaultSelectedOptions = resolveSelectOccurrences(this.defaultSelected, this.bind.options());
    if (!this.valueDirty && !this.restoredStateActive) {
      this.bind.setSelection([...this.defaultSelected], [...this.defaultSelectedOptions]);
    }
    this.host.requestUpdate('defaultValue', old);
  }

  assignSelectedOptions(next: LyraOption[]): void {
    const candidates = extractCandidateOptions(next);
    if (!this.resolvingPendingInitialSelection) {
      this.pendingInitialValue = undefined;
      this.pendingInitialSelectedOptions = !this.host.hasUpdated
        ? candidates.filter((option) => this.host.contains(option))
        : undefined;
    }
    this.restoredStateActive = false;
    this.valueDirty = true;
    const selected = filterLiveSelectedOptions(candidates, this.host, this.bind.options(), this.host.multiple);
    this.bind.setSelection(selected.map((option) => option.value), selected);
  }

  onMultipleChanged(): void {
    markVetoGuardWrite(this.selectionWriteGuard);
    if (!this.host.multiple && this.selected.length > 1) {
      const first = this.bind.optionsObserved() ? this.selectionEntries()[0] : undefined;
      const index = first?.index ?? 0;
      this.bind.setSelection(this.selected.slice(index, index + 1), [this.selectedSlots[index]]);
    } else {
      this.syncFormValue();
    }
  }

  setSelection(next: string[], preferred: Array<LyraOption | undefined> = []): void {
    this.selectedWrites.clear();
    markVetoGuardWrite(this.selectionWriteGuard);
    const values = this.host.multiple ? [...next] : next.slice(0, 1);
    const previousValues = this.selected;
    const previousOptions = this.selectedOptions;
    const old = this.host.multiple ? [...this.effectiveSelected] : previousValues[0] ?? '';
    this.previousValue = old;
    this.selected = values;
    this.selectedOptions = resolveSelectOccurrences(values, this.bind.options(), preferred);
    this.syncFormValue();
    this.reflectSelected();
    this.updateValidity();
    this.host.requestUpdate('value', old);
    const sameValues =
      previousValues.length === values.length && previousValues.every((value, i) => value === values[i]);
    const sameOptions =
      previousOptions.length === this.selectedOptions.length &&
      previousOptions.every((option, i) => option === this.selectedOptions[i]);
    if (sameValues && !sameOptions) this.host.requestUpdate();
  }

  reflectValidityStates(): void {
    syncValidityStates(this.bind.internals, {
      required: this.host.required,
      hasInteracted: this.hasInteracted,
      barred: isBarredFromValidation(this.host, this.bind.internals),
    });
    setCustomState(this.bind.internals, 'blank', this.effectiveSelected.length === 0);
  }

  updateValidity(): void {
    if (isBarredFromValidation(this.host, this.bind.internals)) {
      this.bind.validityController.setValidity({});
    } else if (this.host.required && this.effectiveSelected.length === 0) {
      this.bind.validityController.setValidity({ valueMissing: true }, () =>
        this.bind.localize('selectValueMissing'),
      );
    } else {
      this.bind.validityController.setValidity({});
    }
    this.reflectValidityStates();
  }

  syncFormValue(): void {
    const selected = this.effectiveSelected;
    if (!this.host.multiple) {
      this.bind.internals.setFormValue(selected[0] ?? '', selected[0] ?? null);
      return;
    }
    const state = JSON.stringify(selected);
    if (!this.host.name) {
      this.bind.internals.setFormValue(null, state);
      return;
    }
    const data = new FormData();
    for (const value of selected) data.append(this.host.name, value);
    this.bind.internals.setFormValue(data, state);
  }

  formReset(): void {
    this.pendingInitialValue = undefined;
    this.pendingInitialSelectedOptions = undefined;
    this.bind.setTouched(false);
    this.hasInteracted = false;
    this.restoredStateActive = false;
    this.valueDirty = false;
    const options = this.bind.options();
    const explicitDefault = this.defaultValueDirty || this.host.hasAttribute('default-value');
    const resetOptions =
      this.defaultSelectedOptions.length > 0 || explicitDefault
        ? this.defaultSelectedOptions
        : options.filter((option) => wasOptionInitiallySelected(option));
    if (this.defaultSelectedOptions.length === 0 && resetOptions.length > 0) {
      this.defaultSelectedOptions = [...resetOptions];
      this.defaultSelected = resetOptions.map((option) => option.value);
    }
    const defaults = new Set(resetOptions);
    for (const option of options) {
      option[RESET_OPTION_SELECTED_FROM_OWNER](defaults.has(option));
    }
    this.bind.setSelection([...this.defaultSelected], [...this.defaultSelectedOptions]);
  }

  formStateRestore(state: string | File | FormData | null): void {
    if (!this.host.multiple) this.assignValue(typeof state === 'string' ? state : undefined);
    else this.assignValue(parseRestoredMultipleState(state));
    this.restoredStateActive = true;
    this.valueDirty = true;
  }

  applyOptions(options: LyraOption[]): void {
    this.bind.setOptionsObserved(true);
    this.adornments.clear();
    const current = this.bind.options();
    if (this.defaultCaptured && sameNodes(options, current)) {
      this.reflectSelected();
      return;
    }
    const previous = new Set(current);
    const previousActive = this.activeOption;
    const previousActiveRawIndex = previousActive ? current.indexOf(previousActive) : this.bind.activeIndex();
    this.bind.setOptions(options);
    this.reconcileActiveOption(previousActive, previousActiveRawIndex);
    if (!this.defaultCaptured) {
      this.defaultCaptured = true;
      const decision = computeInitialCatalogDecision({
        options,
        multiple: this.host.multiple,
        explicitDefault: this.host.hasAttribute('default-value') || this.defaultValueDirty,
        currentDefaultSelected: this.defaultSelected,
        valueDirty: this.valueDirty,
        restoredStateActive: this.restoredStateActive,
      });
      this.defaultSelected = decision.defaultSelected;
      this.defaultSelectedOptions = decision.defaultSelectedOptions;
      if (decision.markValueDirty) this.valueDirty = true;
      if (decision.applySelection) {
        this.bind.setSelection(decision.applySelection.values, decision.applySelection.preferred);
        return;
      }
    } else {
      const addition = computeAddedCatalogSelection({
        options,
        previous,
        currentSelectedOptions: this.selectedOptions,
        multiple: this.host.multiple,
        valueDirty: this.valueDirty,
        restoredStateActive: this.restoredStateActive,
      });
      this.refreshOptionDefaults();
      if (addition) {
        if (addition.markValueDirty) this.valueDirty = true;
        this.bind.setSelection(addition.values, addition.occurrences);
        return;
      }
    }
    if (this.pendingInitialSelectedOptions !== undefined) {
      const pending = this.pendingInitialSelectedOptions;
      this.pendingInitialSelectedOptions = undefined;
      const resolving = this.resolvingPendingInitialSelection;
      this.resolvingPendingInitialSelection = true;
      try {
        this.assignSelectedOptions(pending);
      } finally {
        this.resolvingPendingInitialSelection = resolving;
      }
      return;
    }
    this.reflectSelected();
    this.syncFormValue();
    this.updateValidity();
  }

  refreshOptionDefaults(): void {
    if (this.host.hasAttribute('default-value') || this.defaultValueDirty) return;
    const defaults = authoredDefaultOptions(this.bind.options(), this.host.multiple);
    this.defaultSelected = defaults.map((option) => option.value);
    this.defaultSelectedOptions = [...defaults];
    if (!this.valueDirty && !this.restoredStateActive) {
      this.bind.setSelection([...this.defaultSelected], [...this.defaultSelectedOptions]);
    }
  }

  reflectSelected(): void {
    const options = this.bind.options();
    const previous = this.selectedValuesByOption;
    this.selectedOptions = resolveSelectOccurrences(this.selected, options, this.selectedOptions);
    this.selectedValuesByOption = new Map(this.selectedOptions.map((o) => [o, o.value]));
    const sameCatalog = this.reflectedCatalog === options;
    this.reflectedCatalog = options;
    syncReflectedOptionSelection(
      options,
      previous,
      this.selectedValuesByOption,
      this.optionsTouchedByWrite,
      sameCatalog,
      (option, selected) => option[SET_OPTION_SELECTED_FROM_OWNER](selected),
    );
  }

  private flushSelectedWrites(writes: ReadonlyArray<readonly [LyraOption, { selected: boolean; value: string }]>): void {
    if (!this.host.isConnected) return;
    const members = this.optionIndex.members;
    if (!this.host.multiple) {
      const { value, option } = resolveSingleSelectedWrite(
        { value: this.selected[0], option: this.selectedOptions[0] },
        writes,
        (candidate) => members.has(candidate),
      );
      this.bind.setSelection(value === undefined ? [] : [value], option ? [option] : []);
      return;
    }
    const committed = this.selectedValuesByOption;
    const occurrences = resolveOccurrences(this.selected, committed.keys(), (option) => committed.get(option)!);
    const next = resolveMultipleSelectedWrites(this.selected, occurrences, writes, (option) => members.has(option));
    this.bind.setSelection(next.values, next.occurrences);
  }

  flushOptionRefresh(): void {
    const options = this.bind.options();
    const previousActive = this.activeOption;
    const previousActiveRawIndex = previousActive ? options.indexOf(previousActive) : this.bind.activeIndex();
    this.refreshOptionDefaults();
    this.reflectSelected();
    this.bind.setOptions([...options]);
    this.reconcileActiveOption(previousActive, previousActiveRawIndex);
  }

  readonly onOptionChange = (e: Event): void => {
    e.stopPropagation();
    const option = isLyraOptionElement(e.target) ? e.target : e.composedPath().find(isLyraOptionElement);
    if (isOptionSelectedWrite(e) && isLyraOptionElement(option) && this.optionIndex.members.has(option)) {
      markVetoGuardWrite(this.selectionWriteGuard);
      this.valueDirty = true;
      this.restoredStateActive = false;
      this.optionsTouchedByWrite.add(option);
      this.selectedWrites.record(option, { selected: option.selected, value: option.value });
      return;
    }
    if (isLyraOptionElement(option)) this.adornments.refresh(option);
    if (this.optionRefreshPending) return;
    this.optionRefreshPending = true;
    queueMicrotask(() => {
      this.optionRefreshPending = false;
      if (!this.host.isConnected) {
        this.optionRefreshDeferred = true;
        return;
      }
      this.flushOptionRefresh();
    });
  };

  private emitValueEvents(): void {
    const data = this.selectedData;
    const value = this.publicValue as LyraPickerDetailValue<boolean>;
    const previousValue = this.previousValue as LyraPickerDetailValue<boolean>;
    dispatchNativeInputEvent(this.host);
    this.bind.emitEvent('lr-input', { value, previousValue, data });
    dispatchNativeEvent(this.host, 'change');
    this.bind.emitEvent('lr-change', { value, previousValue, data });
  }

  private requestSelection(
    values: string[],
    preferred: Array<LyraOption | undefined>,
    afterCommit: () => void,
    available: (liveOptions: ReadonlySet<Element>) => boolean = () => true,
  ): boolean {
    if (this.selectionRequestDispatching || isLiveDisabled(this.host)) return false;
    const multiple = this.host.multiple;
    const document = this.host.ownerDocument;
    const connected = this.host.isConnected;
    const open = this.host.open;
    const slots = resolveSelectOccurrenceSlots(values, this.bind.options(), preferred);
    const data = slots.map((option) => option?.data);
    const visible = this.selectionEntries(values);
    const value = multiple ? visible.map((entry) => entry.value) : visible[0]?.value ?? '';
    const requestData = visible.map((entry) => data[entry.index]);
    const previousValue = this.publicValue;
    let committed = false;
    this.selectionRequestDispatching = true;
    try {
      requestThenCommit({
        requestDetail: { value, previousValue, data: requestData },
        guard: this.selectionWriteGuard,
        emitRequest: (detail, init: { cancelable: true }) => this.bind.emitEvent('lr-change-request', detail, init),
        commit: () => {
          const liveOptions = new Set(
            this.host.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])')?.assignedElements({ flatten: true }) ?? [],
          );
          if (
            isLiveDisabled(this.host) ||
            this.host.multiple !== multiple ||
            this.host.ownerDocument !== document ||
            this.host.isConnected !== connected ||
            this.host.open !== open ||
            !available(liveOptions)
          ) {
            return;
          }
          if (
            slots.some(
              (option, index) =>
                option &&
                (!liveOptions.has(option) ||
                  option.value !== values[index] ||
                  !Object.is(option.data, data[index])),
            )
          ) {
            return;
          }
          this.hasInteracted = true;
          this.restoredStateActive = false;
          this.valueDirty = true;
          this.bind.setSelection(values, preferred);
          committed = true;
          afterCommit();
        },
      });
    } finally {
      this.selectionRequestDispatching = false;
    }
    return committed;
  }

  private selectUnknownValue(value: string): void {
    if (this.selectionRequestDispatching || isLiveDisabled(this.host)) return;
    if (this.host.multiple) {
      const index = this.selected.indexOf(value);
      const values = index >= 0 ? this.selected.filter((_, pos) => pos !== index) : [...this.selected, value];
      this.requestSelection(values, resolveSelectOccurrenceSlots(values, this.bind.options(), this.selectedOptions), () => {
        this.emitValueEvents();
        this.bind.emitEvent('lr-activate', { value });
      });
      return;
    }
    void this.host.hide();
    this.bind.emitEvent('lr-activate', { value });
  }

  selectOption(option: LyraOption): void {
    if (
      this.selectionRequestDispatching ||
      isLiveDisabled(this.host) ||
      !isCatalogOptionAvailable(option, this.host)
    ) {
      return;
    }
    if (this.unknownOptionCache.get(option.value) === option) {
      this.selectUnknownValue(option.value);
      return;
    }
    const value = option.value;
    const available = (liveOptions: ReadonlySet<Element>) =>
      liveOptions.has(option) && option.value === value && isCatalogOptionAvailable(option, this.host);
    if (this.host.multiple) {
      const currentSlots = resolveSelectOccurrenceSlots(this.selected, this.bind.options(), this.selectedOptions);
      const selectedIndex = currentSlots.indexOf(option);
      const selected = selectedIndex >= 0;
      const occurrences = selected
        ? currentSlots.filter((_, index) => index !== selectedIndex)
        : [...currentSlots, option];
      const values = selected
        ? this.selected.filter((_, index) => index !== selectedIndex)
        : [...this.selected, value];
      this.requestSelection(values, occurrences, () => {
        this.emitValueEvents();
        this.bind.emitEvent('lr-activate', { value });
      }, available);
      return;
    }
    const changed = option !== this.selectedOptions[0] || value !== this.selected[0];
    if (!changed) {
      void this.host.hide();
      this.bind.emitEvent('lr-activate', { value });
      return;
    }
    this.requestSelection([value], [option], () => {
      void this.host.hide();
      this.emitValueEvents();
      this.bind.emitEvent('lr-activate', { value });
    }, available);
  }

  removeValueAt(index: number): boolean {
    if (isLiveDisabled(this.host) || index < 0 || index >= this.selected.length) return false;
    return this.requestSelection(
      this.selected.filter((_, candidateIndex) => candidateIndex !== index),
      resolveSelectOccurrenceSlots(this.selected, this.bind.options(), this.selectedOptions).filter(
        (_, candidateIndex) => candidateIndex !== index,
      ),
      () => this.emitValueEvents(),
    );
  }

  clear(button?: HTMLElement): void {
    if (isLiveDisabled(this.host) || this.effectiveSelected.length === 0) return;
    this.requestSelection([], [], () => {
      this.emitValueEvents();
      this.bind.emitEvent('lr-clear');
      if (!this.selected.length && !isLiveDisabled(this.host) && button?.matches(':focus')) {
        this.bind.triggerElement()?.focus();
      }
    });
  }

  removeTag(value: string, index: number, position: number, event: Event): void {
    event.stopPropagation();
    if (this.selected[index] !== value) return;
    const retainsFocus = captureFocusContinuity(this.host);
    if (!this.removeValueAt(index)) return;
    void this.host.updateComplete.then(() => {
      if (!retainsFocus()) return;
      const buttons = [...this.host.renderRoot.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]')];
      (buttons[Math.min(position, buttons.length - 1)] ?? this.bind.triggerElement())?.focus();
    });
  }

  typeAhead(char: string): void {
    const locale = this.bind.effectiveLocale();
    this.typeBuffer.add(char, locale);
    const navigable = this.navigableOptions();
    if (!navigable.length) return;
    const currentOption = this.host.open
      ? (this.activeOption ?? navigable[this.bind.activeIndex()])
      : this.selectedOptions[this.selectedOptions.length - 1];
    const currentIndex = navigable.indexOf(currentOption as LyraOption);
    const labels = this.memo.get(
      'typeAheadLabels',
      [this.listboxOptions, locale],
      () => new Map(this.listboxOptions.map((option) => [option, option.label])),
    );
    const match = this.typeBuffer.match(
      navigable,
      currentIndex,
      (option) => labels.get(option) ?? option.label,
      locale,
      (option) => this.host.open || !this.host.multiple || !this.selectedIndex.members.has(option),
      this.typeAheadMemo,
    );
    if (match === null) return;
    const candidate = navigable[match]!;
    if (this.host.open) this.setActiveIndex(match, navigable);
    else this.selectOption(candidate);
  }
}
