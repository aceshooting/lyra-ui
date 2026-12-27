import { createElementFor } from '../../../internal/definition-registry.js';
import { isCatalogOptionAvailable } from '../../../internal/list-navigation.js';
import { tag } from '../../../internal/prefix.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import type { LyraPickerDetailValue } from '../../../internal/picker-value.js';
import type { ComboboxOccurrence, ComboboxOptionCatalog } from './combobox-option-catalog.js';
import type { ComboboxSource, ComboboxSourceRow } from './combobox-types.js';
import type { LyraOption } from './option.class.js';

export interface ComboboxSelectionBindings {
  readonly renderRoot: () => HTMLElement | DocumentFragment;
  readonly catalog: ComboboxOptionCatalog;
  readonly multiple: () => boolean;
  readonly open: () => boolean;
  readonly source: () => ComboboxSource | null;
  readonly sourceToken: () => number;
  readonly interactionBarred: () => boolean;
  readonly allowCreate: () => boolean;
  readonly allowCustomValue: () => boolean;
  readonly clearOnSelect: () => boolean;
  readonly currentValue: () => string | string[];
  readonly setTouched: (next: boolean) => void;
  readonly getQuery: () => string;
  readonly setQuery: (next: string) => void;
  readonly setExplicitInputValue: (next: boolean) => void;
  readonly setTextEdited: (next: boolean) => void;
  readonly assignValue: (next: string | string[] | null | undefined) => void;
  readonly hide: () => Promise<void>;
  readonly runSource: () => void;
  readonly emitChangeRequest: (
    detail: { value: string | string[]; previousValue: string | string[]; data: readonly unknown[] },
    init: { cancelable: true },
  ) => CustomEvent;
  readonly emitInputAndChange: (detail: {
    value: LyraPickerDetailValue<boolean>;
    previousValue: LyraPickerDetailValue<boolean>;
    data: readonly unknown[];
  }) => void;
  readonly emitCreate: (inputValue: string) => CustomEvent;
  readonly emitSelect: (row: ComboboxSourceRow) => void;
  readonly emitActivate: (value: string) => void;
  readonly emitClear: () => void;
  readonly emitFilter: (query: string) => void;
}

/** Coordinates cancelable selection requests, row picks, text/custom commits, tag removal, and clear actions. */
export class ComboboxSelectionActions {
  private requestingSelection = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly bindings: ComboboxSelectionBindings,
  ) {}

  emitValueEvents(rowData?: readonly unknown[], action?: { value: string; previousValue: string }): void {
    const data = rowData ? [...rowData] : this.bindings.catalog.rowSlots().map((row) => row?.data);
    const previousValue = (
      this.bindings.multiple()
        ? [...this.bindings.catalog.previousSelection]
        : this.bindings.catalog.previousSelection[0] ?? ''
    ) as LyraPickerDetailValue<boolean>;
    const detail = {
      value: (action?.value ?? this.bindings.currentValue()) as LyraPickerDetailValue<boolean>,
      previousValue: (action?.previousValue ?? previousValue) as LyraPickerDetailValue<boolean>,
      data,
    };
    this.bindings.emitInputAndChange(detail);
  }

  acceptsSelection(
    values: string[],
    row?: ComboboxSourceRow,
    occurrences?: readonly (ComboboxOccurrence | undefined)[],
  ): boolean {
    if (this.requestingSelection) return false;
    const { catalog } = this.bindings;
    const multiple = this.bindings.multiple();
    const open = this.bindings.open();
    const source = this.bindings.source();
    const sourceToken = this.bindings.sourceToken();
    const clearOnSelect = this.bindings.clearOnSelect();
    const { commitsText } = catalog;
    const proposedRows = occurrences
      ? occurrences.map((occurrence, index) => catalog.rowForOccurrence(occurrence, values[index]!))
      : catalog.rowSlots(values, row);
    const data = proposedRows.map((option) => option?.data);
    const option = row && catalog.optionByRow.get(row);
    let accepted = false;
    this.requestingSelection = true;
    try {
      requestThenCommit({
        requestDetail: {
          value: multiple ? values : values[0] ?? '',
          previousValue: this.bindings.currentValue(),
          data,
        },
        emitRequest: (detail, init: { cancelable: true }) => this.bindings.emitChangeRequest(detail, init),
        guard: catalog.guard,
        commit: () => {
          if (
            this.bindings.interactionBarred() ||
            this.bindings.multiple() !== multiple ||
            this.bindings.open() !== open ||
            this.bindings.source() !== source ||
            this.bindings.sourceToken() !== sourceToken ||
            catalog.commitsText !== commitsText ||
            this.bindings.clearOnSelect() !== clearOnSelect
          ) return;
          if (
            option &&
            (
              !this.bindings.renderRoot()
                .querySelector<HTMLSlotElement>('slot:not([name])')
                ?.assignedElements({ flatten: true })
                .includes(option) ||
              !isCatalogOptionAvailable(option, this.host) ||
              option.value !== row?.value ||
              !Object.is(option.data, row?.data)
            )
          ) return;
          accepted = true;
        },
      });
    } finally {
      this.requestingSelection = false;
    }
    return accepted;
  }

  createOption(inputValue: string): void {
    if (this.bindings.interactionBarred()) return;
    const event = this.bindings.emitCreate(inputValue);
    if (event.defaultPrevented || this.bindings.interactionBarred() || !this.bindings.allowCreate()) return;
    const option = createElementFor(this.host, tag('option')) as LyraOption;
    option.setAttribute('value', inputValue);
    option.textContent = inputValue;
    this.pickRow({ value: inputValue, label: inputValue }, option);
  }

  commitCustomValue(inputValue: string): void {
    if (this.bindings.interactionBarred() || this.bindings.multiple() || !inputValue) return;
    const selectionChanged = this.bindings.catalog.selected[0] !== inputValue;
    if (selectionChanged && (!this.acceptsSelection([inputValue]) || !this.bindings.allowCustomValue())) return;
    this.bindings.setTouched(true);
    this.bindings.catalog.selectedLabelsByValue.set(inputValue, inputValue);
    this.bindings.assignValue(inputValue);
    this.bindings.setQuery('');
    this.bindings.setExplicitInputValue(false);
    void this.bindings.hide();
    if (selectionChanged) this.emitValueEvents();
  }

  commitText(text: string, row?: ComboboxSourceRow, createdOption?: LyraOption): boolean {
    const changed = (this.bindings.catalog.selected[0] ?? '') !== text;
    const values = text ? [text] : [];
    if (changed && !this.acceptsSelection(values, row, row && [row])) return false;
    if (createdOption) {
      if (!this.bindings.allowCreate()) return false;
      this.bindings.catalog.appendCreated(createdOption);
    }
    this.bindings.setTouched(true);
    this.bindings.assignValue(values);
    this.bindings.setQuery('');
    this.bindings.setExplicitInputValue(false);
    this.bindings.setTextEdited(false);
    void this.bindings.hide();
    if (changed) this.emitValueEvents(row && [row.data]);
    return true;
  }

  pickRow(row: ComboboxSourceRow, createdOption?: LyraOption): void {
    const { catalog } = this.bindings;
    const sourceOption = catalog.optionByRow.get(row);
    if (this.bindings.interactionBarred() || row.disabled || (sourceOption && !isCatalogOptionAvailable(sourceOption, this.host))) {
      return;
    }
    if (row.createInput !== undefined) {
      this.createOption(row.createInput);
      return;
    }
    if (this.bindings.clearOnSelect() && !this.bindings.multiple()) {
      const value = catalog.commitsText ? row.label : row.value;
      const previousValue = catalog.selected[0] ?? '';
      if (!this.acceptsSelection([value], row, [row])) return;
      if (createdOption) {
        if (!this.bindings.allowCreate()) return;
        this.bindings.catalog.appendCreated(createdOption);
      }
      this.bindings.setTouched(true);
      catalog.setValue([], true);
      this.bindings.setQuery('');
      this.bindings.setExplicitInputValue(false);
      this.bindings.setTextEdited(false);
      void this.bindings.hide();
      this.bindings.runSource();
      this.emitValueEvents([row.data], { value, previousValue });
      this.bindings.emitSelect(row);
      this.bindings.emitActivate(row.value);
      return;
    }
    if (catalog.commitsText) {
      if (this.commitText(row.label, row, createdOption)) this.bindings.emitActivate(row.value);
      return;
    }
    let values: string[];
    let occurrences: (ComboboxOccurrence | undefined)[] | undefined;
    let removed = false;
    const multiple = this.bindings.multiple();
    if (multiple) {
      const selected = catalog.occurrences;
      const byValue = new Map<string, ComboboxOccurrence | undefined>();
      for (const [index, value] of catalog.selected.entries()) {
        if (!byValue.has(value)) byValue.set(value, selected[index]);
      }
      removed = byValue.delete(row.value);
      if (!removed) byValue.set(row.value, sourceOption ?? row);
      values = [...byValue.keys()];
      occurrences = [...byValue.values()];
    } else {
      values = [row.value];
    }
    const changed = multiple || catalog.selected[0] !== row.value;
    if (changed && !this.acceptsSelection(values, row, occurrences)) return;
    if (createdOption) {
      if (!this.bindings.allowCreate()) return;
      this.bindings.catalog.appendCreated(createdOption);
      if (occurrences) occurrences[occurrences.length - 1] = createdOption;
    }
    this.bindings.setTouched(true);
    if (removed) catalog.selectedRowsByValue.delete(row.value);
    else if (row.unknownValue === undefined) {
      catalog.selectedLabelsByValue.set(row.value, row.label);
      if (!multiple) catalog.selectedRowsByValue.clear();
      catalog.selectedRowsByValue.set(row.value, row);
    }
    catalog.setValue(
      values,
      true,
      sourceOption,
      occurrences,
      !removed && row.unknownValue === undefined ? row : undefined,
    );
    this.bindings.setQuery('');
    this.bindings.setExplicitInputValue(false);
    if (!multiple) void this.bindings.hide();
    this.bindings.runSource();
    if (changed) this.emitValueEvents();
    this.bindings.emitActivate(row.value);
  }

  removeValueAt(index: number): void {
    if (this.bindings.interactionBarred()) return;
    const { catalog } = this.bindings;
    if (index < 0 || index >= catalog.selected.length) return;
    const next = catalog.selected.filter((_, i) => i !== index);
    const occurrences = catalog.occurrences.filter((_, i) => i !== index);
    if (!this.acceptsSelection(next, undefined, occurrences)) return;
    this.bindings.setTouched(true);
    catalog.setValue(next, true, undefined, occurrences);
    this.emitValueEvents();
  }

  clear(): boolean {
    if (this.bindings.interactionBarred()) return false;
    const hadSelection = this.bindings.catalog.selected.length > 0;
    const queryChanged = this.bindings.getQuery() !== '';
    if (!hadSelection && !queryChanged) return false;
    if (hadSelection && !this.acceptsSelection([])) return false;
    if (hadSelection) {
      this.bindings.setTouched(true);
      this.bindings.assignValue([]);
    }
    this.bindings.setQuery('');
    this.bindings.setExplicitInputValue(false);
    this.bindings.setTextEdited(false);
    this.bindings.runSource();
    if (hadSelection) {
      this.emitValueEvents();
      this.bindings.emitClear();
    }
    if (queryChanged) this.bindings.emitFilter(this.bindings.getQuery());
    return true;
  }
}

export function syncComboboxFormValue(
  internals: ElementInternals,
  multiple: boolean,
  name: string,
  selected: readonly string[],
): void {
  const state = JSON.stringify(selected);
  if (multiple) {
    if (!name) {
      internals.setFormValue(null, state);
      return;
    }
    const fd = new FormData();
    for (const v of selected) fd.append(name, v);
    internals.setFormValue(fd, state);
  } else {
    internals.setFormValue(selected[0] ?? '', state);
  }
}

export function dispatchComboboxValueEvents<T extends HTMLElement>(
  host: T,
  detail: { value: LyraPickerDetailValue<boolean>; previousValue: LyraPickerDetailValue<boolean>; data: readonly unknown[] },
  emitPrefixed: (name: 'lr-input' | 'lr-change', d: typeof detail) => void,
): void {
  emitValueEvents(host, 'input', detail, (d) => emitPrefixed('lr-input', d));
  emitValueEvents(host, 'change', detail, (d) => emitPrefixed('lr-change', d));
}
