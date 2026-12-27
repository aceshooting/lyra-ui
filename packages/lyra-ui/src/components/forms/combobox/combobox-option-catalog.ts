import { writeDefault } from '../../../internal/lyra-element.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { MAX_SOURCE_ROWS } from './combobox-source-rows.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { foldCodeSearchText, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import {
  isCatalogOptionAvailable,
  isCatalogOptionAvailableWithinOwner,
  isCatalogOwnerInertOrHidden,
} from '../../../internal/list-navigation.js';
import { authoredDefaultOptions, capOptionRows, MAX_RENDERED_OPTION_ROWS } from '../../../internal/option-selection.js';
import { finiteCount } from '../../../internal/numbers.js';
import {
  OccurrenceQueue,
  OptionAdornmentCache,
  OptionCatalogMemo,
  SelectedWriteQueue,
  resolveMultipleSelectedWrites,
  resolveSingleSelectedWrite,
} from '../../../internal/option-catalog-host.js';
import {
  isOptionSelectedDirty,
  isOptionSelectedWrite,
  wasOptionInitiallySelected,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
  isOptionElement as isLyraOptionElement,
  normalizeSelectionValues,
} from '../../../internal/option-selection.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type {
  ComboboxSource,
  ComboboxSourceRow,
  LyraComboboxCommit,
  LyraComboboxTagRenderer,
  OptionFilter,
} from './combobox-types.js';
import type { LyraOption } from './option.class.js';

const NO_SELECTION: readonly string[] = Object.freeze([]);
export type ComboboxOccurrence = LyraOption | ComboboxSourceRow;
export const MAX_RENDER_ROWS = 1_000;

interface CatalogHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<unknown>;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly strings: LyraLocaleStrings;
  readonly source: ComboboxSource | null;
  readonly sourceTotal: number;
  readonly server: boolean;
  readonly multiple: boolean;
  readonly commit: LyraComboboxCommit;
  readonly loading: boolean;
  readonly loadingText?: string;
  readonly inputValue: string;
  readonly filter: OptionFilter | null;
  readonly allowCreate: boolean;
  readonly withUnknownOption: boolean;
  readonly getTag?: LyraComboboxTagRenderer;
  readonly getUnknownLabel?: (value: string) => string;
  readonly resolveSelectedLabel?: (value: string) => string | undefined;
  readonly maxRender: number;
  value: string | string[];
}

function sameEntries(left: readonly unknown[], right: readonly unknown[]): boolean {
  return left.length === right.length && left.every((entry, index) => entry === right[index]);
}

interface CatalogBindings {
  options(): LyraOption[];
  readOptions(options?: LyraOption[]): void;
  observed(): boolean;
  rows(): ComboboxSourceRow[];
  settled(): boolean;
  locale(): string;
  normalizeActiveIndex(): void;
  /** `unchanged` answers, once the options reflect the selection, whether the write changed nothing. */
  selectionChanged(old: readonly string[], unchanged: () => boolean): void;
}

/** Selection, defaults and memoized projections share option identity, including duplicate values.
 * The element owns the reactive inputs, form synchronization and cancelable user actions. */
export class ComboboxOptionCatalog {
  constructor(
    readonly host: CatalogHost,
    readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string,
    private readonly bindings: CatalogBindings,
  ) {}

  readonly selectedLabelsByValue = new Map<string, string>();
  readonly selectedRowsByValue = new Map<string, ComboboxSourceRow>();
  readonly preselectedOptionsByValue = new Map<string, ComboboxSourceRow>();
  selectedOptionsEpoch = 0;
  /** A structured selection assigned before local options or async rows became available. */
  pendingValues?: string[];
  requested: string[] = [];
  /** Keep an empty binding available to options arriving after the property was assigned. */
  get selected(): readonly string[] {
    if (!this.requested.includes('')) return this.requested;
    const matched = this.host.source
      ? this.#asyncIndex.has('') || this.selectedRowsByValue.has('')
      : this.optionIndex.values.has('');
    if (matched) return this.requested;
    if (!this.host.multiple) return NO_SELECTION;
    return this.requested.filter((value) => value !== '');
  }
  preferences: readonly (ComboboxOccurrence | undefined)[] = [];
  singleOption?: LyraOption;
  readonly optionByRow = new WeakMap<ComboboxSourceRow, LyraOption>();
  #dirty = false;
  // Seed reset from markup. A user’s first pick must never become the default.
  defaults: string[] = [];
  #captured = false;
  #explicitDefault = false;
  // Restored values outrank the first asynchronous slotchange until the next ordinary write.
  restored = false;
  readonly guard = new VetoWriteGuard();
  previousSelection: readonly string[] = [];
  epoch = 0;
  readonly #memo = new OptionCatalogMemo();
  readonly adornments = new OptionAdornmentCache<LyraOption>();

  /** Whether picks and typed text commit the text itself (`commit="text"`, single-select). */
  get commitsText(): boolean {
    return this.host.commit === 'text' && !this.host.multiple;
  }

  setDefault(next: string | string[] | null | undefined): void {
    this.#explicitDefault = true;
    const values = normalizeSelectionValues(next);
    this.defaults = this.host.multiple ? values : values.slice(0, 1);
    if (!this.#dirty && !this.restored) {
      writeDefault(this.host, () => this.setValue(this.defaults, false));
    }
  }

  cancelWrites(): void {
    markVetoGuardWrite(this.guard);
    this.#selectedWrites.clear();
  }

  setValue(
    next: string | string[] | null | undefined,
    dirty: boolean,
    preferred?: LyraOption,
    preferences: readonly (ComboboxOccurrence | undefined)[] = [],
    pickedRow?: ComboboxSourceRow,
  ): void {
    this.cancelWrites();
    const old = this.selected;
    const before = { requested: this.requested, preferences: this.preferences, option: this.singleOption, dirty: this.#dirty, restored: this.restored };
    this.previousSelection = old;
    this.singleOption = preferred;
    if (dirty) {
      this.restored = false;
      this.#dirty = true;
    }
    // Free-text commits clear empty strings to preserve the placeholder and required validation.
    const values = normalizeSelectionValues(next);
    const requested = this.commitsText ? values.filter((value) => value !== '') : values;
    const sameValues = sameEntries(requested, before.requested);
    // The same array keeps everything memoized from the selection.
    this.requested = sameValues ? before.requested : requested;
    this.preferences = sameEntries(preferences, before.preferences) ? before.preferences : preferences;
    const selected = new Set(this.selected);
    if (selected.size > 0) {
      const rows = this.#rowsByValue(selected);
      for (const value of selected) {
        // A picked row stays authoritative over the first row sharing its value.
        const row = pickedRow?.value === value ? pickedRow : rows.get(value);
        if (row) this.selectedRowsByValue.set(value, row);
      }
    }
    for (const value of this.selectedRowsByValue.keys()) {
      if (!selected.has(value)) this.selectedRowsByValue.delete(value);
    }
    for (const value of this.selectedLabelsByValue.keys()) {
      if (!selected.has(value)) this.selectedLabelsByValue.delete(value);
    }
    this.bindings.selectionChanged(old, () => sameValues && !pickedRow && this.preferences === before.preferences &&
      this.singleOption === before.option && this.#dirty === before.dirty && this.restored === before.restored);
  }

  reset(): void {
    this.restored = false;
    this.#dirty = false;
    // A deferred `selectedRows` write waiting for its rows is superseded by the reset selection.
    this.pendingValues = undefined;
    const resetValues =
      this.#explicitDefault || this.defaults.length > 0
        ? this.defaults
        : this.bindings.options()
            .filter((option) => wasOptionInitiallySelected(option))
            .map((option) => option.value);
    if (this.defaults.length === 0 && resetValues.length > 0)
      this.defaults = [...resetValues];
    const defaultOptions = this.#explicitDefault ? [] : this.bindings.options().filter(
      (option) => option.defaultSelected || wasOptionInitiallySelected(option),
    );
    this.setValue(
      this.host.multiple ? resetValues : resetValues.slice(0, 1),
      false,
      defaultOptions[0],
      defaultOptions,
    );
    for (const option of this.bindings.options()) {
      option[RESET_OPTION_SELECTED_FROM_OWNER](option.selected);
    }
  }

  get selectedRows(): ComboboxSourceRow[] {
    return this.rowSlots()
      .filter((row): row is ComboboxSourceRow => row != null)
      .map((row) => {
        const option = this.optionByRow.get(row);
        return { ...row, ...(option ? this.adornments.get(option) : {}) };
      });
  }

  /** Same lookup as `selectedRows`, but keeps one slot per `selected` entry -- `undefined` where
   *  nothing resolves -- so a caller needing index alignment with `value` (the `data` field of
   *  `input`/`change`/`lr-change`'s detail) never has to guess which value a dropped row
   *  belonged to. */
  rowSlots(
    values: readonly string[] = this.committed,
    proposed?: ComboboxSourceRow,
  ): Array<ComboboxSourceRow | undefined> {
    if (values === this.selected && this.host.multiple && proposed === undefined) {
      return this.occurrences.map((occurrence, index) => this.rowForOccurrence(occurrence, values[index]!));
    }
    let rows: Map<string, ComboboxSourceRow> | undefined;
    return values.map(value => {
      if (proposed?.value === value) return proposed;
      if (!this.host.source && !this.host.multiple && this.singleOption?.value === value) {
        return this.#rowForOption(this.singleOption, false);
      }
      return this.selectedRowsByValue.get(value) ?? (rows ??= this.#rowsByValue(new Set(values))).get(value);
    });
  }

  get occurrences(): readonly (ComboboxOccurrence | undefined)[] {
    const catalog = this.host.source ? this.bindings.rows() : this.bindings.options();
    return this.#memo.get('occurrences', [catalog, this.selected, this.preferences], () => {
      if (!this.selected.length) return [];
      const requested = new Set(this.selected);
      const queue = new OccurrenceQueue<ComboboxOccurrence>(catalog, row => row.value, { accept: value => requested.has(value) });
      const preferred = this.selected.map((value, index) => {
        const occurrence = this.preferences[index];
        if (occurrence?.value !== value) return undefined;
        if (queue.claim(occurrence)) return occurrence;
        if (!this.host.source || isLyraOptionElement(occurrence)) return undefined;
        const match = queue.remaining(value).find(row => row.label === occurrence.label && Object.is(row.data, occurrence.data));
        if (match) queue.claim(match);
        return match ?? occurrence;
      });
      return this.selected.map((value, index) => preferred[index] ?? queue.take(value));
    });
  }

  rowForOccurrence(
    occurrence: ComboboxOccurrence | undefined,
    value: string,
  ): ComboboxSourceRow | undefined {
    if (isLyraOptionElement(occurrence)) return this.#rowForOption(occurrence, false);
    return occurrence ?? this.selectedRowsByValue.get(value);
  }

  /** Every value in `multiple` mode, else only the first: earlier multiple history stays hidden. */
  get committed(): readonly string[] {
    return this.host.multiple ? this.selected : this.selected.slice(0, 1);
  }

  /** The first current row per value, independent of the current suggestion filter. */
  #rowsByValue(values: ReadonlySet<string>): Map<string, ComboboxSourceRow> {
    const rows = this.host.source
      ? new Map<string, ComboboxSourceRow>()
      : this.#localRowsByValue(values, this.bindings.options());
    for (const row of this.bindings.rows()) {
      if (values.has(row.value) && !rows.has(row.value)) rows.set(row.value, row);
    }
    return rows;
  }

  /** Resolve first occurrences using cheap value reads; only requested rows need full snapshots. */
  #localRowsByValue(values: ReadonlySet<string>, options: readonly LyraOption[]): Map<string, ComboboxSourceRow> {
    const rows = new Map<string, ComboboxSourceRow>();
    if (values.size === 0) return rows;
    let ownerUnavailable: boolean | undefined;
    for (const option of options) {
      const value = option.value;
      if (values.has(value) && !rows.has(value)) {
        ownerUnavailable ??= isCatalogOwnerInertOrHidden(this.host);
        rows.set(value, this.#rowForOption(option, false, ownerUnavailable));
        if (rows.size === values.size) break;
      }
    }
    return rows;
  }

  get selectedOptions(): ComboboxSourceRow[] {
    const resolved = new Map<string, ComboboxSourceRow>();
    for (const row of this.selectedRows) {
      if (!resolved.has(row.value)) resolved.set(row.value, row);
    }
    const rows: ComboboxSourceRow[] = [];
    for (const value of this.committed) {
      const matched = resolved.get(value) ?? this.preselectedOptionsByValue.get(value);
      if (matched) rows.push({ ...matched });
    }
    return rows;
  }

  /** Seeds pre-selected row snapshots (e.g. for async `source` controls) using bounded own-descriptor reads. */
  setSelectedOptions(next: readonly ComboboxSourceRow[] | null | undefined): void {
    this.preselectedOptionsByValue.clear();
    if (isRuntimeArray(next)) {
      const length = readOwnArrayLength(next);
      if (length !== undefined) {
        const limit = Math.min(length, MAX_SOURCE_ROWS);
        for (let index = 0; index < limit; index += 1) {
          const slot = getOwnDataDescriptor(next, String(index));
          if (slot === MISSING_OWN_DATA_DESCRIPTOR || slot === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
          const candidate = slot.value;
          if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
          const valueDesc = getOwnDataDescriptor(candidate, 'value');
          const labelDesc = getOwnDataDescriptor(candidate, 'label');
          if (
            valueDesc === MISSING_OWN_DATA_DESCRIPTOR ||
            valueDesc === UNSAFE_OWN_DATA_DESCRIPTOR ||
            typeof valueDesc.value !== 'string'
          ) continue;
          const value = valueDesc.value;
          if (this.preselectedOptionsByValue.has(value)) continue;
          const label = labelDesc !== MISSING_OWN_DATA_DESCRIPTOR &&
            labelDesc !== UNSAFE_OWN_DATA_DESCRIPTOR &&
            typeof labelDesc.value === 'string' &&
            labelDesc.value.trim().length > 0
            ? labelDesc.value
            : value;
          const subDesc = getOwnDataDescriptor(candidate, 'sub');
          const dataDesc = getOwnDataDescriptor(candidate, 'data');
          const row: ComboboxSourceRow = Object.freeze({
            value,
            label,
            ...(subDesc !== MISSING_OWN_DATA_DESCRIPTOR && subDesc !== UNSAFE_OWN_DATA_DESCRIPTOR && typeof subDesc.value === 'string'
              ? { sub: subDesc.value }
              : {}),
            ...(dataDesc !== MISSING_OWN_DATA_DESCRIPTOR && dataDesc !== UNSAFE_OWN_DATA_DESCRIPTOR
              ? { data: dataDesc.value }
              : {}),
          });
          this.preselectedOptionsByValue.set(value, row);
        }
      }
    }
    this.selectedOptionsEpoch += 1;
  }

  /** Returns true when the assignment needs a source warm-up. */
  setSelectedRows(next: readonly ComboboxSourceRow[]): boolean {
    markVetoGuardWrite(this.guard);
    const values: string[] = [];
    const seen = new Set<string>();
    if (isRuntimeArray(next)) {
      const length = readOwnArrayLength(next);
      if (length !== undefined) {
        const limit = Math.min(length, MAX_SOURCE_ROWS);
        for (let index = 0; index < limit; index += 1) {
          const slot = getOwnDataDescriptor(next, String(index));
          if (slot === MISSING_OWN_DATA_DESCRIPTOR || slot === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
          const candidate = slot.value as { value?: unknown } | null | undefined;
          let value: unknown;
          try {
            value = candidate?.value;
          } catch {
            continue;
          }
          if (typeof value !== 'string' || seen.has(value)) continue;
          seen.add(value);
          values.push(value);
        }
      }
    }
    if (values.length > 0 && !this.#hasSelectionSourceRows) {
      this.pendingValues = values;
      return Boolean(this.host.source && this.host.isConnected);
    }
    this.pendingValues = undefined;
    this.#applySelectedRowValues(values);
    return false;
  }

  get #hasSelectionSourceRows(): boolean {
    return (this.host.source ? this.bindings.rows().length : this.bindings.options().length) > 0;
  }

  #applySelectedRowValues(values: readonly string[]): void {
    const requested = new Set(values);
    const rowsByValue = this.host.source
      ? this.#rowsByValue(requested)
      : this.#localRowsByValue(requested, this.bindings.options());
    const rows = values
      .map((value) => rowsByValue.get(value))
      .filter((row): row is ComboboxSourceRow => row !== undefined);
    // Mapping keeps no match distinct from a match on the empty string.
    const limited = this.host.multiple ? rows : rows.slice(0, 1);
    this.host.value = limited.map((row) => row.value);
    for (const row of limited) this.selectedRowsByValue.set(row.value, row);
  }

  #applyPendingSelectedRows(acceptEmptySource = false): boolean {
    if (
      this.pendingValues === undefined ||
      (!acceptEmptySource && !this.#hasSelectionSourceRows)
    ) {
      return false;
    }
    const values = this.pendingValues;
    this.pendingValues = undefined;
    this.#applySelectedRowValues(values);
    return true;
  }

  refreshSelection(rows: readonly ComboboxSourceRow[]): void {
    this.#applyPendingSelectedRows(true);
    const selected = new Set(this.selected);
    // For duplicate values, prefer the cached label and data match over the first row.
    const prior = new Map(this.selectedRowsByValue);
    const refreshed = new Set<string>();
    for (const row of rows) {
      if (!selected.has(row.value)) continue;
      const cached = prior.get(row.value);
      if (refreshed.has(row.value) &&
          !(cached && cached.label === row.label && Object.is(cached.data, row.data))) continue;
      this.selectedRowsByValue.set(row.value, row);
      refreshed.add(row.value);
    }
  }

  readonly #created = new Set<LyraOption>();

  /** Appends the option made for an accepted `lr-create`. */
  appendCreated(option: LyraOption): void {
    this.#created.add(option);
    this.host.append(option);
  }

  /** Removes appended options whose value the application now lists itself, handing their place in
   *  the selection to its option. Returns whether any was removed. */
  #dropSupersededCreations(): boolean {
    let dropped = false;
    const options = this.#created.size ? this.bindings.options() : [];
    for (const created of this.#created) {
      // Membership, not connection: a combobox that is off the page still owns its options.
      if (created.parentNode !== this.host) {
        this.#created.delete(created);
        continue;
      }
      if (!options.includes(created)) continue;
      const own = options.find((option) => option.value === created.value && !this.#created.has(option));
      if (!own) continue;
      this.#created.delete(created);
      this.preferences = this.preferences.map((entry) => (entry === created ? own : entry));
      if (this.singleOption === created) this.singleOption = own;
      created.remove();
      dropped = true;
    }
    return dropped;
  }

  collectOptions = (e: Event): void => {
    // A slot inside an option, or one that forwards options, bubbles its own change to here.
    this.collectOptionsFromSlot(e.currentTarget as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned `<lr-option>` elements and applies them --
   * wired as the `slotchange` handler (via `collectOptions`) for every later mutation, and called
   * once more from `firstUpdated()` (see `collectInitialSlotAssignment`) to cover an environment,
   * or a real-browser timing race, where the slot's initial assignment never fires `slotchange`.
   * Idempotent over an unchanged assigned-element set: `previous` below is an identity set of the
   * options already applied, so a second call that reads back the same elements finds nothing new
   * to seed and falls through to the harmless `reflectSelected()` re-sync at the end.
   */
  collectOptionsFromSlot(slot: HTMLSlotElement): void {
    const read = () => slot.assignedElements({ flatten: true }).filter(isLyraOptionElement);
    const options = read();
    if (this.#captured && !this.#created.size && this.pendingValues === undefined && sameEntries(options, this.bindings.options())) {
      this.adornments.clear();
      this.reflectSelected();
      return;
    }
    this.applyOptions(options, read);
  }

  applyOptions(options: LyraOption[], read: () => LyraOption[] = () => options): void {
    const previous = new Set(this.bindings.options());
    this.bindings.readOptions(options);
    if (this.#dropSupersededCreations()) this.bindings.readOptions(read());
    this.adornments.clear();
    this.bindings.normalizeActiveIndex();
    this.#applyPendingSelectedRows();
    if (this.#explicitDefault) {
      this.reflectSelected();
      return;
    }
    if (!this.#captured) {
      this.#captured = true;
      const options = this.bindings.options();
      const allLive: LyraOption[] = [];
      const defaults: LyraOption[] = [];
      const initialLive: LyraOption[] = [];
      let optionDirty = false;
      let lastDirtySelected: LyraOption | undefined;
      for (let index = 0; index < options.length; index += 1) {
        const option = options[index]!;
        if (option.defaultSelected && (this.host.multiple || defaults.length === 0)) defaults.push(option);
        const selected = option.selected;
        if (selected) allLive.push(option);
        if (wasOptionInitiallySelected(option)) initialLive.push(option);
        if (isOptionSelectedDirty(option)) {
          optionDirty = true;
          if (selected) lastDirtySelected = option;
        }
      }
      const live = this.host.multiple ? allLive : allLive.slice(0, 1);
      this.defaults = (defaults.length > 0
        ? defaults
        : initialLive.length > 0 ? initialLive : live).map((option) => option.value);
      const fromDefaults = defaults.length > 0;
      const initial = optionDirty
        ? this.host.multiple
          ? allLive
          : lastDirtySelected
          ? [lastDirtySelected]
          : live
        : fromDefaults
        ? defaults
        : live;
      if (initial.length && !this.restored && !this.#dirty) {
        this.setValue(initial.map((option) => option.value), !fromDefaults || optionDirty, initial[0], initial);
        return;
      }
      if (optionDirty) this.#dirty = true;
    } else {
      // Apply newly slotted selections before reflectSelected() can strip their attributes.
      const options = this.bindings.options();
      const newDefaults: LyraOption[] = [];
      const newLive: LyraOption[] = [];
      for (let index = 0; index < options.length; index += 1) {
        const option = options[index]!;
        if (previous.has(option)) continue;
        if (option.defaultSelected) newDefaults.push(option);
        else if (option.selected) newLive.push(option);
      }
      this.#refreshOptionDefaults();
      const eligible = this.restored ? [] : [
        ...(!this.#dirty ? newDefaults : []),
        ...newLive,
      ];
      if (eligible.length) {
        if (this.host.multiple) {
          const occurrences = this.occurrences;
          const selected = new Set(occurrences);
          const additions = eligible.filter((option) => !selected.has(option));
          this.setValue(
            [...this.selected, ...additions.map((option) => option.value)],
            newLive.length > 0,
            undefined,
            [...occurrences, ...additions],
          );
        } else {
          const newest = eligible[eligible.length - 1]!;
          this.setValue(newest.value, newLive.length > 0, newest);
        }
        return;
      }
    }
    this.reflectSelected();
  }

  #refreshOptionDefaults(): void {
    if (this.#explicitDefault) return;
    const defaults = authoredDefaultOptions(this.bindings.options(), this.host.multiple);
    this.defaults = defaults.map((option) => option.value);
    if (!this.#dirty && !this.restored) {
      this.setValue(this.defaults, false, defaults[0], defaults);
    }
  }

  readonly #selectedWrites = new SelectedWriteQueue<LyraOption>(writes => {
    if (!this.host.isConnected) return;
    const members: ReadonlySet<ComboboxOccurrence> = this.optionIndex.members;
    if (this.host.multiple) {
      const next = resolveMultipleSelectedWrites(this.selected, this.occurrences, writes, option => members.has(option));
      this.setValue(next.values, true, undefined, next.occurrences);
    } else {
      const { value, option } = resolveSingleSelectedWrite(
        { value: this.selected[0], option: this.singleOption }, writes, candidate => members.has(candidate),
      );
      this.setValue(value === undefined ? [] : value, true, option);
    }
  });

  #optionRefreshPending = false;
  #reflectedCatalog?: readonly LyraOption[];
  #reflectedSelected = new Set<LyraOption>();
  #optionsTouchedByWrite = new Set<LyraOption>();

  onOptionChange = (e: Event): void => {
    e.stopPropagation();
    const option = isLyraOptionElement(e.target) ? e.target : e.composedPath().find(isLyraOptionElement);
    if (isOptionSelectedWrite(e) && isLyraOptionElement(option) && this.optionIndex.members.has(option)) {
      this.#dirty = true; this.restored = false;
      this.#optionsTouchedByWrite.add(option);
      markVetoGuardWrite(this.guard);
      this.#selectedWrites.record(option, { selected: option.selected, value: option.value });
      return;
    }
    if (isLyraOptionElement(option)) this.adornments.refresh(option);
    // Batch metadata updates per microtask, separately from live selection writes.
    if (this.#optionRefreshPending) return;
    this.#optionRefreshPending = true;
    queueMicrotask(() => {
      this.#optionRefreshPending = false;
      this.refreshOptions();
    });
  };

  /** Reads the options again after a change of their content or metadata. */
  refreshOptions(): void {
    this.bindings.readOptions();
    this.#dropSupersededCreations();
    this.#refreshOptionDefaults();
    this.reflectSelected();
    this.bindings.normalizeActiveIndex();
  }

  reflectSelected(): void {
    const options = this.bindings.options();
    const value = this.selected[0];
    const first = this.preferences[0];
    if (!this.host.multiple && isLyraOptionElement(first) && first.value === value && this.optionIndex.members.has(first)) {
      this.singleOption = first;
    }
    if (!this.singleOption || !this.optionIndex.members.has(this.singleOption) || this.singleOption.value !== value) {
      this.singleOption = value === undefined ? undefined : this.optionIndex.values.get(value);
    }
    if (this.#reflectedCatalog === options && !this.host.multiple) {
      const next = this.singleOption;
      for (const option of this.#reflectedSelected) {
        if (option !== next) option[SET_OPTION_SELECTED_FROM_OWNER](false);
      }
      for (const option of this.#optionsTouchedByWrite) {
        option[SET_OPTION_SELECTED_FROM_OWNER](option === next);
      }
      this.#optionsTouchedByWrite.clear();
      this.#reflectedSelected.clear();
      if (next) {
        next[SET_OPTION_SELECTED_FROM_OWNER](true);
        this.#reflectedSelected.add(next);
      }
      return;
    }
    const selected = this.host.multiple ? new Set(this.selected) : undefined;
    this.#reflectedCatalog = options;
    this.#reflectedSelected.clear();
    this.#optionsTouchedByWrite.clear();
    for (const option of options) {
      const isSelected = selected ? selected.has(option.value) : option === this.singleOption;
      if (isSelected) this.#reflectedSelected.add(option);
      option[SET_OPTION_SELECTED_FROM_OWNER](isSelected);
    }
  }

  private get effectiveLocale(): string { return this.bindings.locale(); }

  get selectedLabels(): string {
    return this.#memo.get('selectedLabels', [
      this.selected, this.bindings.options(), this.bindings.rows(), this.host.source, this.bindings.settled(), this.bindings.observed(),
      this.host.getUnknownLabel, this.host.resolveSelectedLabel, this.selectedOptionsEpoch, this.host.loading, this.effectiveLocale, this.host.strings, this.epoch,
    ], () => getListFormat(this.effectiveLocale, { type: 'unit' }).format(this.selected.map((value, index) => this.labelFor(value, index))));
  }

  get optionIndex() {
    return this.#memo.get('index', [this.bindings.options()], () => {
      const options = this.bindings.options();
      const values = new Map<string, LyraOption>();
      const positions = new Map<LyraOption, number>();
      for (let index = 0; index < options.length; index += 1) {
        const option = options[index]!;
        positions.set(option, index);
        if (!values.has(option.value)) values.set(option.value, option);
      }
      return { values, positions, members: new Set(options) };
    });
  }
  get #asyncIndex() {
    return this.#memo.get('asyncIndex', [this.bindings.rows()], () => {
      const values = new Map<string, ComboboxSourceRow>();
      for (const row of this.bindings.rows()) if (!values.has(row.value)) values.set(row.value, row);
      return values;
    });
  }
  get #searchCorpus() {
    // Option text is read defensively: a script write of `null` must not break filtering.
    const text = (candidate: unknown): string => (typeof candidate === 'string' ? candidate : '');
    const locale = this.effectiveLocale;
    return this.#memo.get('corpus', [this.bindings.options(), locale], () => this.bindings.options().map(option => ({
      label: foldSearchText(text(option.label), locale),
      search: foldCodeSearchText(text(option.searchText), locale),
      value: foldSearchText(text(option.value), locale),
    })));
  }

  private resolvedSelectedLabel(value: string): string | undefined {
    const nonBlank = (label: string | undefined): string | undefined =>
      label !== undefined && label.trim().length > 0 ? label : undefined;
    if (typeof this.host.resolveSelectedLabel === 'function') {
      try {
        const candidate = this.host.resolveSelectedLabel(value);
        if (typeof candidate === 'string') {
          const resolved = nonBlank(candidate);
          if (resolved !== undefined) return resolved;
        }
      } catch {
        /* Fall through to preselectedOptions or default lookup. */
      }
    }
    return nonBlank(this.preselectedOptionsByValue.get(value)?.label);
  }

  labelFor(value: string, occurrenceIndex?: number): string {
    // Free-text mode commits the text itself, so the value is its own label.
    if (this.commitsText) return value;
    // Skip blank labels to avoid empty announcements.
    const nonBlank = (label: string | undefined): string | undefined =>
      label !== undefined && label.trim().length > 0 ? label : undefined;
    // An unmatched value has no real option for getTag. Consult its label hook before the cache
    // and keep synthetic picks out of that cache.
    if (this.host.getUnknownLabel && this.isUnknownValue(value)) {
      // Caller code: a throwing hook or a non-string return falls back like a blank one.
      let candidate: unknown;
      try {
        candidate = this.host.getUnknownLabel(value);
      } catch {
        candidate = undefined;
      }
      const override = typeof candidate === 'string' ? nonBlank(candidate) : undefined;
      if (override !== undefined) return override;
    }
    // Hide raw identifiers and unknown badges until the first provider call settles.
    return (
      (occurrenceIndex === undefined ? undefined : nonBlank(this.occurrences[occurrenceIndex]?.label)) ??
      (!this.host.source && !this.host.multiple && this.singleOption?.value === value ? nonBlank(this.singleOption.label) : undefined) ??
      nonBlank(this.selectedLabelsByValue.get(value)) ??
      nonBlank(this.optionIndex.values.get(value)?.label) ??
      nonBlank(this.#asyncIndex.get(value)?.label) ??
      (!this.host.multiple && value === '' && this.host.source ? nonBlank(this.selectedRowsByValue.get(value)?.label) : undefined) ??
      this.resolvedSelectedLabel(value) ??
      (this.host.loading || (this.host.source && !this.bindings.settled())
        ? this.host.loadingText ?? this.localize('loading')
        : undefined) ??
      value
    );
  }

  /**
   * Whether a committed value matches no currently-known row -- a stale value from before its
   * option/row disappeared, or a programmatic `value` assignment that never matched anything.
   * Drives the dashed/italic "not in catalog" presentation in `render()`, so a genuinely
   * unresolved value never leaks its raw string with no explanation, while `labelFor()` keeps the
   * raw value itself fully reachable.
   *
   * Suppressed entirely until a `source` combobox's async fetch has settled at least once (see
   * `sourceEverSettled`): from mount through the debounce delay and the in-flight call itself,
   * simply hasn't had a chance to populate `asyncRows` yet, which is "not yet known", not
   * "genuinely unknown" -- the private `sourceLoading` flag alone would miss the debounce-delay
   * span before the request even starts, which is exactly the window `labelFor()`'s own
   * loading-placeholder fallback needs this to agree with. Also suppressed while the public
   * `loading` property is `true`, for a consumer mounting `<lr-option>` children asynchronously
   * itself with no `source` involved -- see `loading`.
   *
   * Checked against the same four sources as `labelFor()`, but as a plain existence test rather
   * than a label lookup, so a real match with a deliberately blank label is never misreported as
   * unknown. `selectedLabelsByValue` also covers `allowCustomValue`'s committed text (cached against
   * itself in `commitCustomValue()`) -- a sanctioned "not from the option list" value, not a stale
   * one, so it must never show this badge.
   */
  isUnknownValue(value: string): boolean {
    if (this.commitsText || value === '' || (!this.host.source && !this.bindings.observed())) return false;
    if (this.host.loading || (this.host.source && !this.bindings.settled())) return false;
    if (this.resolvedSelectedLabel(value) !== undefined) return false;
    return !(
      (!this.host.source && !this.host.multiple && this.singleOption?.value === value) ||
      this.selectedLabelsByValue.has(value) ||
      this.optionIndex.values.has(value) ||
      this.#asyncIndex.has(value)
    );
  }

  #rowForOption(option: LyraOption, withAdornments = true, ownerUnavailable?: boolean): ComboboxSourceRow {
    const adornments = withAdornments ? this.adornments.get(option) : {};
    const disabled = ownerUnavailable === undefined
      ? !isCatalogOptionAvailable(option, this.host)
      : ownerUnavailable || !isCatalogOptionAvailableWithinOwner(option, this.host);
    const row: ComboboxSourceRow = {
      value: option.value,
      label: option.label || option.value,
      sub: option.sub || undefined,
      dotColor: option.dotColor || undefined,
      title: option.title || undefined,
      group: option.group || undefined,
      disabled,
      // Keep opaque option data by reference, as with async rows.
      data: option.data,
      ...(adornments.start === undefined ? {} : { start: adornments.start }),
      ...(adornments.end === undefined ? {} : { end: adornments.end }),
    };
    this.optionByRow.set(row, option);
    return row;
  }

  /**
   * Derive synthetic rows from current unmatched selections so real matches replace them
   * immediately. Apply the default substring filter to preserve the no-matches state. Custom
   * filters require a real option.
   */
  get #unknownRows(): ComboboxSourceRow[] {
    if (!this.host.withUnknownOption) return [];
    const locale = this.effectiveLocale;
    const query = prepareNeedle(this.host.inputValue, locale);
    return this.committed
      .flatMap((value) => {
        if (!this.isUnknownValue(value)) return [];
        const row = {
          value,
          label: this.labelFor(value),
          badge: this.localize('notInCatalog'),
          unknownValue: value,
        };
        return [row];
      })
      .filter(
        (row) =>
          !query ||
          foldSearchText(row.label, locale).includes(query) ||
          foldSearchText(row.value, locale).includes(query)
      );
  }

  /** Synthetic action shown only when the current nonempty query has no exact label/value match. */
  get #createRow(): ComboboxSourceRow | undefined {
    if (!this.host.allowCreate) return undefined;
    const inputValue = this.host.inputValue.trim();
    if (!inputValue) return undefined;
    const locale = this.effectiveLocale;
    const folded = foldSearchText(inputValue, locale);
    const exact = this.host.source
      ? this.#memo.get('asyncExact', [this.bindings.rows(), locale], () => new Set(this.bindings.rows().flatMap(row => [foldSearchText(row.value, locale), foldSearchText(row.label, locale)]))).has(folded)
      : this.#searchCorpus.some(row => row.value === folded || row.label === folded);
    if (exact) return undefined;
    return {
      value: inputValue,
      label: this.localize('comboboxCreate', undefined, { value: inputValue }),
      createInput: inputValue,
    };
  }

  /** Cap source identities before projecting local option data and cloning adornments. */
  #capRows<T extends ComboboxOccurrence>(
    all: readonly T[],
    activeValue?: string,
  ): { rows: readonly T[]; overflow: number; activeOutsidePrefix: boolean } {
    const occurrences = this.host.multiple ? this.occurrences : undefined;
    return this.#memo.get('capRows', [all, this.host.maxRender, this.selected, occurrences, activeValue], () => {
      const limit = finiteCount(this.host.maxRender, 200, MAX_RENDERED_OPTION_ROWS);
      if (all.length <= limit) return { rows: all, overflow: 0, activeOutsidePrefix: false };
      const committed = this.committed;
      if (committed.length === 0 && activeValue === undefined) {
        return { rows: all.slice(0, limit), overflow: all.length - limit, activeOutsidePrefix: false };
      }
      const selected = new Set(committed);
      const selectedOccurrences = occurrences ? new Set(occurrences) : undefined;
      const retained = committed.length === 0
        ? []
        : selectedOccurrences
        ? all.filter((row) => selectedOccurrences.has(row))
        : all.filter((row) => selected.has(row.value));
      const activeIndex = activeValue === undefined ? -1 : all.findIndex((row) => row.value === activeValue);
      const active = activeIndex >= 0 ? all[activeIndex] : undefined;
      const activeOutsidePrefix = activeIndex >= limit && (active === undefined || !retained.includes(active));
      if (!activeOutsidePrefix && retained.length === 0) {
        return { rows: all.slice(0, limit), overflow: all.length - limit, activeOutsidePrefix: false };
      }
      const capped = capOptionRows(all, this.host.maxRender, active ? [active, ...retained] : retained);
      return { rows: capped.rows, overflow: capped.overflow, activeOutsidePrefix };
    });
  }

  navigableRows(rows: readonly ComboboxSourceRow[]): readonly ComboboxSourceRow[] {
    return this.#memo.get('navigableRows', [rows], () => rows.filter(row => !row.disabled));
  }

  /** Filtered suggestions capped to `maxRender`, keeping the current selection visible. */
  #lastRenderedRows: readonly ComboboxSourceRow[] = [];
  #lastHadOutOfPrefixActive = false;
  renderedRows(activeIndex: number): { rows: readonly ComboboxSourceRow[]; overflow: number } {
    const active = this.navigableRows(this.#lastRenderedRows)[activeIndex]?.value;
    const activeKey = this.#lastHadOutOfPrefixActive ? active : undefined;
    const result = this.#memo.get('renderedRows', [this.epoch, this.bindings.options(), this.bindings.rows(), this.host.source, this.host.inputValue,
      this.selected, this.host.multiple, this.preferences, this.host.maxRender, this.host.sourceTotal, this.host.withUnknownOption,
      this.host.allowCreate, this.host.filter, this.host.server, this.host.getUnknownLabel, this.host.resolveSelectedLabel, this.selectedOptionsEpoch, this.host.loading, this.bindings.settled(),
      this.effectiveLocale, this.host.strings, activeKey], () => this.#computeRenderedRows(active));
    this.#lastRenderedRows = result.rows;
    this.#lastHadOutOfPrefixActive = result.activeOutsidePrefix;
    return result;
  }

  #computeRenderedRows(active?: string): { rows: readonly ComboboxSourceRow[]; overflow: number; activeOutsidePrefix: boolean } {
    let rows: ComboboxSourceRow[];
    let overflow: number;
    let activeOutsidePrefix = false;
    if (this.host.source) {
      const capped = this.#capRows(this.bindings.rows(), active);
      rows = [...capped.rows]; overflow = capped.overflow;
      activeOutsidePrefix = capped.activeOutsidePrefix;
      overflow += Math.max(0, this.host.sourceTotal - this.bindings.rows().length);
    } else {
      const capped = this.#capRows(this.filtered, active);
      const ownerUnavailable = capped.rows.length > 0 && isCatalogOwnerInertOrHidden(this.host);
      rows = capped.rows.map((option) => this.#rowForOption(option, true, ownerUnavailable));
      overflow = capped.overflow;
      activeOutsidePrefix = capped.activeOutsidePrefix;
    }
    const create = this.#createRow;
    // Synthetic committed values and the create action do not consume the suggestion cap.
    rows.push(...this.#unknownRows);
    if (create) rows.push(create);
    const selected = new Set(this.committed);
    const retained = rows.filter(row => selected.has(row.value));
    const activeRow = rows.find(row => row.value === active);
    const bounded = capOptionRows(rows, MAX_RENDER_ROWS, activeRow ? [activeRow, ...retained] : retained);
    return { rows: bounded.rows, overflow: overflow + bounded.overflow, activeOutsidePrefix };
  }

  private get filtered(): LyraOption[] {
    // Server mode: the host already filtered the options it mounted for the current query.
    if (this.host.server) return this.bindings.options();
    const locale = this.effectiveLocale;
    const q = this.host.filter ? this.host.inputValue.trim().toLocaleLowerCase(locale) : prepareNeedle(this.host.inputValue, locale);
    const selectedLabel = !this.host.multiple && this.selected[0] !== undefined
      ? this.labelFor(this.selected[0])
      : '';
    const foldedLabel = this.host.filter ? selectedLabel.toLocaleLowerCase(locale) : foldSearchText(selectedLabel, locale);
    const effective = q === foldedLabel ? '' : q;
    if (!effective) return this.bindings.options();
    return this.#memo.get('filtered', [this.bindings.options(), this.host.filter, effective, locale, this.epoch], () => {
      const filter = this.host.filter;
      if (filter) return this.bindings.options().filter(option => filter(option, effective));
      const corpus = this.#searchCorpus;
      return this.bindings.options().filter((_option, index) => corpus[index]!.label.includes(effective) || corpus[index]!.search.includes(effective));
    });
  }
}
