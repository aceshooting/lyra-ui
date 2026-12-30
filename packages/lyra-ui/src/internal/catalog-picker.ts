import type { ReactiveControllerHost } from 'lit';
import { activeFocusFromHost } from './active-element.js';
import { noteWrite, writeDefault } from './early-property-writes.js';
import { setNativeRangeText } from './native-text-control.js';
import { getOwnDataDescriptor, readOwnDataValue } from './data-descriptors.js';
import { CATALOG_ROW_LIMIT } from './selection-catalog.js';
import { reflectAttribute } from './form-control-controller-core.js';
import { AnchoredPopoverController } from './anchored-popover-controller.js';
import { deferredPlace, syncTopLayerRelease, topLayerPlacement } from './anchored-overlay-runtime.js';
import { foldCodeSearchText, prepareNeedle } from './search-haystack.js';
import { dispatchNativeEvent, relayNativeEvent } from './native-event-relay.js';
import { activateNonmodalOverlay, type OverlayHandle } from './nonmodal-overlay-manager.js';
import { resolveEffectivePositioningStrategy } from './positioning-strategy.js';
import { TypeAheadBuffer } from './type-ahead-buffer.js';
import { shouldIgnoreNavigationKey } from './key-guards.js';
import { resolveListMove } from './list-navigation.js';
import { emitValueEvents as emitSharedValueEvents } from './value-events.js';
import { PopupController, type PopupLifecycleEvent } from './popup-controller.js';
import { isLiveDisabled } from './form-associated.js';
import { submitOnEnter } from './submit-on-enter.js';
import { deferClick } from './deferred-click.js';

/** The common public row vocabulary for catalog-backed controls. */
export interface LyraCatalogEntry {
  id: string;
  label: string;
  /**
   * Marks this row non-actionable: it cannot be selected by pointer or keyboard, `aria-disabled`
   * replaces the row's stateful selected/active affordances, and active-descendant navigation
   * (arrow keys, Home/End) steps over it instead of landing on it. Omitted or `false` renders the
   * row normally. Does not affect any other affordance a specific
   * catalog-backed control renders on the same row (for example `<lr-voice-picker>`'s independent
   * preview control), only the row's own selection.
   */
  disabled?: boolean;
}

/**
 * A homogeneous, readonly catalog. String shorthand uses the same string for the row id and
 * label; object catalogs retain the caller's extended row type. Ids are stable occurrence
 * identities: empty ids, rows without a nonblank string label, and later duplicates are omitted,
 * with the first valid occurrence winning.
 */
export type LyraCatalog<T extends LyraCatalogEntry = LyraCatalogEntry> =
  | readonly string[]
  | readonly T[];

/** A catalog row prepared for display, flagging a synthetic committed value absent from the catalog. */
export type DisplayCatalogEntry<T extends LyraCatalogEntry> = T & { synthetic: boolean };

const normalizedCatalogs = new WeakMap<object, readonly LyraCatalogEntry[]>();

/** Retain admitted identity fields plus own enumerable data; accessors are skipped, never run. */
function ownDataCopy(entry: object, id: string, label: string): object {
  const copy: Record<string, unknown> = { id, label };
  let keys: string[] = [];
  try { keys = Object.keys(entry); } catch { /* An exotic row retains its admitted identity fields. */ }
  for (const key of keys) {
    if (key === 'id' || key === 'label') continue;
    const descriptor = getOwnDataDescriptor(entry, key);
    if (typeof descriptor !== 'symbol') Object.defineProperty(copy, key, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true,
    });
  }
  return Object.freeze(copy);
}

/**
 * The same boundary the international selectors use (`snapshotSelectionCatalog()`): at most
 * {@link CATALOG_ROW_LIMIT} source rows, read only through own data properties so a caller
 * accessor is never evaluated. Rows keep their caller (owned, frozen) record. A frozen catalog —
 * every owned-collection snapshot — is normalized once and its rows are shared.
 */
export function normalizeCatalog<T extends LyraCatalogEntry>(catalog: LyraCatalog<T> | undefined): T[] {
  let frozen: boolean;
  try {
    if (!Array.isArray(catalog)) return [];
    frozen = Object.isFrozen(catalog);
  } catch {
    return [];
  }
  const known = frozen ? normalizedCatalogs.get(catalog) : undefined;
  if (known) return known as T[];
  const normalized: T[] = [];
  const seen = new Set<string>();
  const length = readOwnDataValue(catalog, 'length');
  const count = typeof length === 'number' ? Math.min(length, CATALOG_ROW_LIMIT) : 0;
  for (let index = 0; index < count; index += 1) {
    const entry = readOwnDataValue(catalog, String(index));
    let id: unknown;
    let label: unknown;
    if (typeof entry === 'string') {
      id = label = entry;
    } else if (entry !== null && typeof entry === 'object') {
      id = readOwnDataValue(entry, 'id');
      label = readOwnDataValue(entry, 'label');
    } else {
      continue;
    }
    if (
      typeof id !== 'string' ||
      id.trim() === '' ||
      typeof label !== 'string' ||
      label.trim() === '' ||
      seen.has(id)
    ) continue;
    seen.add(id);
    normalized.push((typeof entry === 'string' ? Object.freeze({ id, label }) : ownDataCopy(entry, id, label)) as T);
  }
  if (frozen) normalizedCatalogs.set(catalog, Object.freeze(normalized));
  return normalized;
}

/**
 * Appends the committed `value` as a synthetic trailing row when no catalog row claims it, so a
 * stale id is visible and re-selectable instead of silently vanishing.
 *
 * The `value.trim() !== ''` test is a deliberate contract, not the truthiness defect
 * `<lr-select>`/`<lr-combobox>` were corrected for. There, `''` was a legitimate option value being
 * misread as "no value". Here `normalizeCatalog()` rejects a blank `id` outright, so `''` can never
 * name a row: it is this family's single "nothing committed" sentinel. Synthesizing a row for it
 * would render an unlabelled option badged "not in catalog", turning an empty field into a fake
 * stale selection.
 * @internal
 */
export function withSyntheticCatalogValue<T extends LyraCatalogEntry>(
  catalog: readonly T[],
  value: string,
): DisplayCatalogEntry<T>[] {
  const entries = catalog.map((entry) => ({ ...entry, synthetic: false }));
  if (catalog.length && value.trim() !== '' && !catalog.some((entry) => entry.id === value)) {
    entries.push({ id: value, label: value, synthetic: true } as DisplayCatalogEntry<T>);
  }
  return entries;
}

/** @internal */
export function filterCatalogEntries<T>(
  entries: readonly T[],
  query: string,
  locale: string,
  fields: (entry: T) => readonly string[],
): T[] {
  const needle = prepareNeedle(query, locale);
  if (!needle) return [...entries];
  return entries.filter((entry) => fields(entry).some((value) => foldCodeSearchText(value, locale).includes(needle)));
}

interface CatalogPickerChangeDetail {
  value: string;
  inCatalog: boolean;
}

/** The popup lifecycle a catalog picker reports: two requests and their settled outcomes. */
export type CatalogPickerPopupEvent = 'lr-show' | 'lr-hide' | PopupLifecycleEvent;

interface CatalogPickerHost extends HTMLElement, ReactiveControllerHost {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly effectiveDisabled: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly hasUpdated?: boolean;
  /** Opts the open listbox into the browser top layer. */
  readonly topLayer?: boolean;
}

interface CatalogPickerControllerOptions<T extends LyraCatalogEntry> {
  catalog: () => LyraCatalog<T> | undefined;
  allowCustom: () => boolean;
  searchableCatalog?: () => boolean;
  isReadonly: () => boolean;
  locale: () => string;
  searchableFields: (entry: T) => readonly string[];
  emitInput: (detail: CatalogPickerChangeDetail & { query?: string }) => void;
  emitChange: (detail: CatalogPickerChangeDetail) => void;
  /** Dispatches a popup lifecycle event and returns whether a listener cancelled it. When given,
   *  every connected open/close after the first render requests `lr-show`/`lr-hide` first --
   *  cancelable unless the close is forced by disabling -- and reports `lr-after-show` once the
   *  opened listbox settles and `lr-after-hide` once the closed one leaves layout. */
  emitPopup?: (name: CatalogPickerPopupEvent, cancelable: boolean) => boolean;
  /** Dispatches the cancelable request ahead of a value commit. A cancelled request, or one whose
   *  listener disabled, detached, made read-only or re-valued the host, commits nothing. */
  emitChangeRequest?: (detail: Readonly<CatalogPickerChangeDetail>, init: { cancelable: true }) => Event;
  onValueChange: (value: string, oldValue: string) => void;
  onDefaultValueChange: (value: string, oldValue: string) => void;
  onStateChange: (
    state: 'open' | 'query' | 'activeIndex' | 'listboxHidden',
    oldValue: boolean | string | number,
  ) => void;
  beforeValueChange?: (value: string, oldValue: string) => void;
  beforeActiveIndexChange?: (next: number, oldValue: number) => void;
  afterQueryChange?: (query: string, oldValue: string) => void;
  onControlFocus?: (event: FocusEvent) => void;
  onControlBlur?: (event: FocusEvent) => void;
  containsFocusTarget?: (target: EventTarget | null) => boolean;
  forwardFreeInputClick?: boolean;
}

/**
 * Shared dual-mode state machine for catalog-backed text/form controls. Rendering and
 * component-specific behavior stay on the host; catalog normalization, editing state, keyboard
 * transitions, popup ownership, commits, and native/prefixed event relays have one authority.
 */
export class CatalogPickerController<T extends LyraCatalogEntry> {
  private readonly popupPosition: AnchoredPopoverController;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  private overlay?: OverlayHandle;
  private readonly popupController: PopupController;
  private _activeIndex = -1;
  private revealPending = false;
  private _query = '';
  private queryIsDraft = false;
  private _open = false;
  private _value = '';
  private _defaultValue = '';
  private valueDirty = false;
  private settingDefaultValue = false;
  private reflectingDefaultValue = false;
  // Starts hidden: mirrors the shipped lr-select/lr-combobox `listboxHidden` remediation so a
  // settled-closed `[part="listbox"]` leaves layout instead of only losing visibility/opacity --
  // see `[part="listbox"][hidden]` in each host's own stylesheet.
  private _listboxHidden = true;
  /** A connected close whose `lr-after-hide` is owed once the listbox leaves layout. */
  private afterHidePending = false;
  /** Set while a vetoed transition puts the reflected `open` attribute back. */
  private restoringVetoedOpen = false;
  /** Set while a change request is being dispatched, so a listener cannot start another. */
  private requestingChange = false;
  /** Set while a listbox that could not be positioned closes, which no listener can veto. */
  private closingUnplaced = false;
  /** Whether listeners last heard `lr-show` rather than `lr-hide`. */
  private openAnnounced = false;
  /** The state that a dispatching `lr-show` (`true`) or `lr-hide` (`false`) asks for. */
  private announcing?: boolean;
  /** Set while an Escape dismissal closes the popup, so the overlay returns focus. */
  private closeRestoresFocus = false;
  /** Set while `handleInput()` opens the popup so the user's live draft is preserved. */
  private openingFromInput = false;

  suppressControlEvents = false;
  // Closed-mode type-ahead, matching <lr-select>: printable keystrokes accumulate and the buffer
  // resets after a quiet window.
  private readonly typeBuffer: TypeAheadBuffer;

  constructor(
    private readonly host: CatalogPickerHost,
    private readonly options: CatalogPickerControllerOptions<T>,
  ) {
    this.typeBuffer = new TypeAheadBuffer(host);
    this.popupController = new PopupController({
      host,
      popup: () => host.renderRoot.querySelector('[part="listbox"]'),
      emit: (name, cancelable) => this.emitLifecycle(name, cancelable),
      onPointer: (event) => {
        if (!event.composedPath().includes(host)) this.overlay?.dismissBackdrop();
      },
    });
    this.popupPosition = new AnchoredPopoverController((anchor, popup) =>
      deferredPlace(anchor, popup, topLayerPlacement(
        this.host.topLayer === true,
        resolveEffectivePositioningStrategy(this.host, undefined, 'fixed'),
      ), () => this.closeUnplaced()),
    );
  }

  // Hosts snapshot `catalog` on assignment, so its identity changes exactly when its rows can.
  // Rows, display rows, lowercased search keys and filter results are therefore derived once per
  // (catalog, value, locale, query) instead of on every getter read during a render or keystroke.
  private normalizedMemo?: { readonly source: LyraCatalog<T> | undefined; readonly rows: T[] };
  private pinnedSelection?: T;
  private effectiveMemo?: {
    readonly searchableCatalog: boolean;
    readonly rows: T[];
    readonly value: string;
    readonly entries: DisplayCatalogEntry<T>[];
  };
  private searchKeysMemo?: {
    readonly entries: DisplayCatalogEntry<T>[];
    readonly locale: string;
    readonly keys: readonly (readonly string[])[];
  };
  private filteredMemo?: {
    readonly entries: DisplayCatalogEntry<T>[];
    readonly query: string;
    readonly count: number;
    readonly locale: string;
    readonly result: DisplayCatalogEntry<T>[];
  };

  get normalizedCatalog(): T[] {
    const source = this.options.catalog();
    const memo = this.normalizedMemo;
    if (memo && memo.source === source) return memo.rows;
    const rows = normalizeCatalog<T>(source);
    this.normalizedMemo = { source, rows };
    return rows;
  }

  private get searchableCatalog(): boolean {
    return this.options.searchableCatalog?.() === true && !this.options.allowCustom();
  }

  get closedMode(): boolean {
    return !this.searchableCatalog && this.normalizedCatalog.length > 0 && !this.options.allowCustom();
  }

  private get isReadonly(): boolean {
    return this.options.isReadonly();
  }

  get effectiveEntries(): DisplayCatalogEntry<T>[] {
    const rows = this.normalizedCatalog;
    const memo = this.effectiveMemo;
    const searchableCatalog = this.searchableCatalog;
    if (memo && memo.rows === rows && memo.value === this._value && memo.searchableCatalog === searchableCatalog) return memo.entries;
    const entries = withSyntheticCatalogValue(rows, this._value);
    if (searchableCatalog && this._value.trim() !== '') {
      const current = rows.find(row => row.id === this._value);
      if (current) this.pinnedSelection = current;
      else if (rows.length > 0) {
        const pinned = this.pinnedSelection?.id === this._value ? this.pinnedSelection : undefined;
        const row = pinned ? { ...pinned, synthetic: false }
          : { id: this._value, label: this._value, synthetic: true } as DisplayCatalogEntry<T>;
        if (entries.at(-1)?.synthetic) entries.pop();
        entries.push(row);
      }
    } else this.pinnedSelection = undefined;
    this.effectiveMemo = { rows, value: this._value, entries, searchableCatalog };
    return entries;
  }

  get filteredEntries(): DisplayCatalogEntry<T>[] {
    const entries = this.effectiveEntries;
    const query = this._query;
    const locale = this.options.locale();
    const memo = this.filteredMemo;
    if (memo && memo.entries === entries && memo.query === query && memo.locale === locale) {
      return memo.result;
    }
    // Same rule as filterCatalogEntries(), over search keys folded once per row and locale.
    const needle = prepareNeedle(query, locale);
    let result: DisplayCatalogEntry<T>[];
    if (!needle) {
      result = [...entries];
    } else {
      let keys = this.searchKeysMemo;
      if (!keys || keys.entries !== entries || keys.locale !== locale) {
        keys = {
          entries,
          locale,
          keys: entries.map((entry) =>
            this.options.searchableFields(entry).map((value) => foldCodeSearchText(value, locale)),
          ),
        };
        this.searchKeysMemo = keys;
      }
      const rowKeys = keys.keys;
      result = entries.filter((_, index) => rowKeys[index]!.some((value) => value.includes(needle)));
    }
    let count = result.length;
    if (this.searchableCatalog && this._value) {
      const selected = this.entryFor(this._value);
      if (selected) {
        const index = result.indexOf(selected);
        if (index < 0) result.push(selected);
        else if (!this.indexesFor(this.normalizedCatalog).has(selected.id)) count--;
      }
    }
    this.filteredMemo = { entries, query, locale, result, count };
    return result;
  }

  get matchCount(): number {
    return this.filteredEntries.length && this.filteredMemo ? this.filteredMemo.count : 0;
  }

  get visibleEntries(): DisplayCatalogEntry<T>[] {
    return this.closedMode ? this.effectiveEntries : this.filteredEntries;
  }

  /** The display label for a committed id, falling back to the raw id when no row claims it.
   *  The `!id` short-circuit is behaviour-identical to letting the lookup run -- no row can carry a
   *  blank id (see `normalizeCatalog`), so the find would miss and `?? id` would return `''` too --
   *  and is kept only to skip the scan on the common empty-field path. It is therefore not an
   *  instance of the `''`-as-missing-value shape corrected in `<lr-select>`/`<lr-combobox>`. */
  private readonly rowIndexes = new WeakMap<readonly LyraCatalogEntry[], Map<string, number>>();
  private indexesFor(rows: readonly LyraCatalogEntry[]): Map<string, number> {
    let indexes = this.rowIndexes.get(rows);
    if (!indexes) {
      indexes = new Map();
      rows.forEach((entry, index) => { if (!indexes!.has(entry.id)) indexes!.set(entry.id, index); });
      this.rowIndexes.set(rows, indexes);
    }
    return indexes;
  }
  entryFor(id: string): DisplayCatalogEntry<T> | undefined {
    const rows = this.effectiveEntries;
    const index = this.indexesFor(rows).get(id);
    return index === undefined ? undefined : rows[index];
  }
  labelFor(id: string): string {
    if (!id) return '';
    return this.entryFor(id)?.label ?? id;
  }

  get activeIndex(): number {
    return this._activeIndex;
  }

  setActiveIndex(next: number): void {
    if (next === this._activeIndex) return;
    const old = this._activeIndex;
    this.options.beforeActiveIndexChange?.(next, old);
    this._activeIndex = next;
    this.revealPending = true;
    this.options.onStateChange('activeIndex', old);
  }

  /** Scrolls only the listbox so the active row is visible; never page ancestors. */
  private revealActiveRow(): void {
    const listbox = this.host.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
    const row = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
    if (!listbox || row?.offsetParent !== listbox) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < listbox.scrollTop) listbox.scrollTop = top;
    else if (bottom > listbox.scrollTop + listbox.clientHeight) listbox.scrollTop = bottom - listbox.clientHeight;
  }

  get query(): string {
    return this._query;
  }

  setQuery(next: string): void {
    this.queryIsDraft = true;
    this.updateQuery(next);
  }

  private updateQuery(next: string): void {
    if (next === this._query) return;
    const old = this._query;
    this._query = next;
    this.options.afterQueryChange?.(next, old);
    this.options.onStateChange('query', old);
  }

  get open(): boolean {
    return this._open;
  }

  /** `false` while open or mid-close-transition, so the exit animation still has a real box to
   *  animate; settles to `true` once the closed listbox's transition has visually finished (after
   *  the next frame, for reduced motion / a zero-duration override), through the same
   *  `PopupController` settle that orders `lr-select`'s close. Bound to `[part="listbox"]`'s
   *  `?hidden=` by each host -- see `catalog-picker.ts`'s own module doc and the paired
   *  `[part="listbox"][hidden] { display: none; }` rule in each host's stylesheet. */
  get listboxHidden(): boolean {
    return this._listboxHidden;
  }

  private setListboxHidden(next: boolean): void {
    if (next === this._listboxHidden) return;
    const old = this._listboxHidden;
    this._listboxHidden = next;
    this.options.onStateChange('listboxHidden', old);
  }

  /** Dispatches a lifecycle event for the shared settle; an unannounced close settles silently. */
  private emitLifecycle(name: CatalogPickerPopupEvent, cancelable: boolean): boolean {
    if (name === 'lr-after-hide') {
      if (!this.afterHidePending) return false;
      this.afterHidePending = false;
    }
    return this.options.emitPopup?.(name, cancelable) ?? false;
  }

  private resetQuery(): void {
    this.queryIsDraft = false;
    this.updateQuery(this.searchableCatalog ? '' : this.labelFor(this._value));
  }

  /** Puts a reflected `open` attribute back in step with the state a veto kept. */
  private restoreVetoedOpenAttribute(): void {
    if (this.host.hasAttribute('open') === this._open) return;
    this.restoringVetoedOpen = true;
    try {
      this.host.toggleAttribute('open', this._open);
    } finally {
      this.restoringVetoedOpen = false;
    }
  }

  setOpen(next: boolean): void {
    if (this.restoringVetoedOpen) return;
    let liveDisabled = isLiveDisabled(this.host);
    let resolved = Boolean(next) && !liveDisabled;
    if (resolved === this._open) {
      if (!resolved) this.deactivateOverlay(false);
      if (next && !resolved && this.host.hasAttribute('open')) this.host.removeAttribute('open');
      return;
    }
    // A connected transition after the first render is requested first. Closing a control that
    // has just become disabled is announced but cannot be vetoed: a disabled control must not keep
    // an interactive popup open. Neither can closing one that has no position and so stays unseen.
    const announced = Boolean(this.options.emitPopup) && this.host.isConnected && this.host.hasUpdated !== false;
    const forced = !resolved && (liveDisabled || this.closingUnplaced);
    // A listener of this very request repeated it: the request still decides. A listener that took
    // away the ground for the popup closes it at once, without a second event.
    const repeated = this.announcing === resolved;
    if (repeated && announced && !forced) return;
    if (announced && !repeated) {
      this.announcing = resolved;
      let vetoed: boolean;
      try {
        vetoed = this.options.emitPopup!(resolved ? 'lr-show' : 'lr-hide', !forced);
      } finally {
        this.announcing = undefined;
      }
      // A listener may have moved the state itself, detached the host or disabled it.
      if (vetoed && !forced) {
        this.restoreVetoedOpenAttribute();
        return;
      }
      liveDisabled = isLiveDisabled(this.host);
      resolved = Boolean(next) && !liveDisabled && this.host.isConnected;
      if (resolved === this._open) {
        this.restoreVetoedOpenAttribute();
        return;
      }
    }
    const old = this._open;
    this.afterHidePending = false;
    this.popupController.cancel();
    if (!resolved) {
      this.setActiveIndex(-1);
      const active = activeFocusFromHost(this.host);
      const restoreFocus =
        this.closeRestoresFocus &&
        !isLiveDisabled(this.host) &&
        active !== null &&
        this.containsFocusTarget(active);
      this.deactivateOverlay(restoreFocus);
    }
    this._open = resolved;
    this.openAnnounced = resolved && announced;
    if (resolved) {
      this.setListboxHidden(false);
      if (this.closedMode) {
        this.setActiveIndex(
          this.entryFor(this._value)?.disabled === true ? -1 : (this.indexesFor(this.effectiveEntries).get(this._value) ?? -1),
        );
      }
      if (announced) void this.popupController.settle('lr-after-show');
      if (!this.openingFromInput) this.resetQuery();
    } else {
      this.afterHidePending = announced;
      // The shared settle first waits for the host's next render -- the one that drops
      // `:host([open])` and starts the CSS exit transition -- and then for that transition, before
      // the listbox leaves layout and an announced close reports `lr-after-hide`.
      if (this.host.isConnected) {
        void this.popupController.settle('lr-after-hide', { conceal: () => this.setListboxHidden(true) });
      }
      this.resetQuery();
    }
    this.options.onStateChange('open', old);
  }

  private closeUnplaced(): void {
    if (!this._open) return;
    this.closingUnplaced = true;
    try {
      this.setOpen(false);
    } finally {
      this.closingUnplaced = false;
    }
  }

  show(): void {
    if (!this._open && !isLiveDisabled(this.host)) this.setOpen(true);
  }

  hide(): void {
    if (this._open) this.setOpen(false);
  }

  get value(): string {
    return this._value;
  }

  private valueWrites = 0;
  set value(next: string) {
    const normalized = next ?? '';
    const write = ++this.valueWrites;
    this.options.beforeValueChange?.(normalized, this._value);
    // A listener of what the hook reported wrote a newer value.
    if (write !== this.valueWrites) return;
    if (normalized === this._value) {
      if (!this.settingDefaultValue) this.valueDirty = true;
      noteWrite(this.host, 'value');
      return;
    }
    const old = this._value;
    if (this.searchableCatalog) this.pinnedSelection = this.normalizedCatalog.find(entry => entry.id === normalized);
    if (!this.settingDefaultValue) this.valueDirty = true;
    this._value = normalized;
    this.options.onValueChange(normalized, old);
  }

  get defaultValue(): string {
    return this._defaultValue;
  }

  set defaultValue(next: string) {
    if (this.reflectingDefaultValue) return;
    const normalized = next ?? '';
    const old = this._defaultValue;
    this._defaultValue = normalized;
    this.reflectDefaultValue();
    if (!this.valueDirty) this.restoreLiveValueFromDefault();
    this.options.onDefaultValueChange(normalized, old);
  }

  resetValue(): void {
    this.restoreLiveValueFromDefault();
    noteWrite(this.host, 'value', () => this.restoreLiveValueFromDefault());
    this.resetQuery();
  }

  restoreState(state: string | File | FormData | null): void {
    this.value = typeof state === 'string' ? state : '';
  }

  private restoreLiveValueFromDefault(): void {
    const write = this.valueWrites + 1;
    this.settingDefaultValue = true;
    try {
      writeDefault(this.host, () => { this.value = this._defaultValue; });
    } finally {
      this.settingDefaultValue = false;
    }
    this.valueDirty = write !== this.valueWrites;
  }

  private reflectDefaultValue(): void {
    this.reflectingDefaultValue = true;
    try {
      reflectAttribute(this.host, 'value', this._defaultValue || null);
    } finally {
      this.reflectingDefaultValue = false;
    }
  }

  /** `option`: the value comes from a row, which must still be there to pick after the request. */
  commitValue(next: string, option = false): void {
    if (this.isReadonly || isLiveDisabled(this.host) || this.requestingChange) return;
    if (next !== this._value && !this.admitsCatalogValue(next, this.searchableCatalog)) return;
    if (next === this._value) {
      this.hide();
      return;
    }
    if (this.options.emitChangeRequest) {
      const previous = this._value;
      const connected = this.host.isConnected;
      const ownerDocument = this.host.ownerDocument;
      const proposed = Object.freeze({ value: next, inCatalog: this.indexesFor(this.normalizedCatalog).has(next) });
      this.requestingChange = true;
      let request: Event;
      try {
        request = this.options.emitChangeRequest(proposed, { cancelable: true });
      } finally {
        this.requestingChange = false;
      }
      if (
        request.defaultPrevented || this.host.isConnected !== connected ||
        this.host.ownerDocument !== ownerDocument || this.isReadonly ||
        isLiveDisabled(this.host) || this._value !== previous
      ) return;
    }
    // Read after any request: a listener may have replaced the catalog.
    if (!this.admitsCatalogValue(next, option || this.searchableCatalog)) return;
    const inCatalog = this.indexesFor(this.normalizedCatalog).has(next);
    const write = this.valueWrites + 1;
    this.value = next;
    this.hide();
    if (write !== this.valueWrites && this._value !== next) return;
    const detail = { value: next, inCatalog };
    emitSharedValueEvents(this.host, 'input', detail, this.options.emitInput);
    emitSharedValueEvents(this.host, 'change', detail, this.options.emitChange);
  }

  /** Dispatches native `input`, the host's input event and native `change` for `detail`. Kept
   *  because subclasses reach this controller through the protected `catalogEditing` getter. */
  emitValueEvents(detail: CatalogPickerChangeDetail = { value: this._value, inCatalog: this.indexesFor(this.normalizedCatalog).has(this._value) }): void {
    dispatchNativeEvent(this.host, 'input');
    this.options.emitInput(detail);
    dispatchNativeEvent(this.host, 'change');
  }

  /** A disabled row is never committed; an id without a row only where free text is allowed. */
  private admitsCatalogValue(value: string, rowRequired: boolean): boolean {
    const rows = this.normalizedCatalog;
    const index = this.indexesFor(rows).get(value);
    return index === undefined ? !rowRequired : rows[index]?.disabled !== true;
  }

  commitFreeText(): void {
    const active = this.filteredEntries[this._activeIndex];
    const useActive = this._activeIndex >= 0 && Boolean(active) && active?.disabled !== true;
    // The label of the value is no draft, also when the catalog renames the entry while it is on screen.
    const typed = (this.queryIsDraft || this.searchableCatalog) && this._query !== this.labelFor(this._value);
    const draft = typed ? this._query.trim() : this._value;
    this.commitValue(useActive ? active!.id : draft, useActive);
  }

  /** A `disabled` row can never be committed -- by pointer or by keyboard -- and activating one
   *  emits nothing and changes no state, matching every other declared-non-actionable entry in
   *  this library. */
  selectEntry(entry: DisplayCatalogEntry<T>): void {
    if (entry.disabled === true) return;
    this.commitValue(entry.id, true);
  }

  private nearestEnabledIndex(rows: readonly LyraCatalogEntry[], target: number): number {
    if (target < 0 || rows.length === 0) return -1;
    const clamped = Math.min(target, rows.length - 1);
    if (rows[clamped]?.disabled !== true) return clamped;
    for (let distance = 1; clamped - distance >= 0 || clamped + distance < rows.length; distance += 1) {
      if (clamped + distance < rows.length && rows[clamped + distance]?.disabled !== true) return clamped + distance;
      if (clamped - distance >= 0 && rows[clamped - distance]?.disabled !== true) return clamped - distance;
    }
    return -1;
  }

  reconcileRows(activeValue: string | undefined, rebaseQuery: boolean, clampMissing = true): void {
    if (rebaseQuery || (this._open && this.options.allowCustom() && !this.queryIsDraft)) this.resetQuery();
    const rows = this.visibleEntries;
    const candidate = activeValue ? (this.indexesFor(rows).get(activeValue) ?? -1) : -1;
    const remapped = candidate >= 0 && rows[candidate]?.disabled !== true ? candidate : -1;
    this.setActiveIndex(
      remapped >= 0
        ? remapped
        : clampMissing
          ? this.nearestEnabledIndex(rows, this._activeIndex)
          : -1,
    );
  }

  /**
   * Type-ahead on the closed-catalog trigger, like `<lr-select>` and a native `<select>`: the next
   * enabled row (after the active row while open, after the committed row while closed, wrapping)
   * whose label starts with the typed text becomes active while open and is committed while closed.
   * Space joins a search already in progress; otherwise it keeps its activation meaning.
   */
  private typeAhead(event: KeyboardEvent): boolean {
    const { key } = event;
    if (!this.typeBuffer.accepts(event)) return false;
    if (key === ' ' && this.typeBuffer.text === '') return false;
    // The character belongs to this trigger, even when an editable selection remains elsewhere.
    event.preventDefault();
    const locale = this.options.locale();
    this.typeBuffer.add(key, locale);
    const rows = this.effectiveEntries;
    const current = this._open
      ? this._activeIndex
      : (this.indexesFor(rows).get(this._value) ?? -1);
    const index = this.typeBuffer.match(rows, current, row => row.label, locale, row => row.disabled !== true);
    if (index !== null) {
      const row = rows[index]!;
      if (this._open) this.setActiveIndex(index);
      else this.selectEntry(row);
    }
    return true;
  }

  private moveIndex(rows: readonly LyraCatalogEntry[], event: KeyboardEvent): number {
    return resolveListMove(event, {
      count: rows.length,
      current: this._activeIndex,
      orientation: 'vertical',
      wrap: false,
      clamp: true,
      backwardFromMissing: 'first',
      isAvailable: index => rows[index]?.disabled !== true,
    }) ?? -1;
  }

  handleTriggerKeyDown(event: KeyboardEvent): void {
    if (isLiveDisabled(this.host) || shouldIgnoreNavigationKey(event)) return;
    if (this.typeAhead(event)) return;
    const rows = this.effectiveEntries;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (!this._open) return this.show();
        this.setActiveIndex(this.moveIndex(rows, event));
        break;
      case 'Enter':
      case ' ':
        if (this._open) {
          event.preventDefault();
          const active = rows[this._activeIndex];
          if (this._activeIndex >= 0 && active) this.selectEntry(active);
          else this.hide();
        }
        break;
      case 'Home':
      case 'End':
        if (this._open) {
          event.preventDefault();
          this.setActiveIndex(this.moveIndex(rows, event));
        }
        break;
    }
  }

  handleInputKeyDown(event: KeyboardEvent): void {
    if (isLiveDisabled(this.host) || shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    const rows = this.filteredEntries;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (!this._open) return this.show();
        this.setActiveIndex(this.moveIndex(rows, event));
        break;
      case 'Enter':
        if (this._open) {
          event.preventDefault();
          this.commitFreeText();
        } else submitOnEnter(this.host, event);
        break;
      case 'Home':
      case 'End':
        if (this._open) {
          event.preventDefault();
          this.setActiveIndex(this.moveIndex(rows, event));
        }
        break;
    }
  }

  handleInput(event: Event): void {
    const input = event.currentTarget as HTMLInputElement | null;
    if (!input) return;
    if (this.isReadonly || isLiveDisabled(this.host)) {
      input.value = this._open ? this._query : this.labelFor(this._value);
      event.stopPropagation();
      return;
    }
    const query = input.value;
    const value = this._value;
    const detail = { value, inCatalog: this.indexesFor(this.normalizedCatalog).has(value), query };
    this.setQuery(query);
    this.setActiveIndex(-1);
    this.openingFromInput = true;
    try {
      this.show();
    } finally {
      this.openingFromInput = false;
    }
    relayNativeEvent(this.host, event);
    this.options.emitInput(detail);
  }

  handleInputFocus(event: FocusEvent): void {
    if (this.suppressControlEvents) {
      event.stopPropagation();
      return;
    }
    this.show();
    this.handleControlFocus(event);
  }

  handleControlFocus(event: FocusEvent): void {
    if (this.suppressControlEvents || isLiveDisabled(this.host)) {
      event.stopPropagation();
      return;
    }
    if (this.containsFocusTarget(event.relatedTarget)) {
      event.stopPropagation();
      return;
    }
    this.options.onControlFocus?.(event);
    relayNativeEvent(this.host, event);
  }

  handleControlBlur(event: FocusEvent): void {
    if (this.suppressControlEvents) {
      event.stopPropagation();
      return;
    }
    if (this.containsFocusTarget(event.relatedTarget)) {
      event.stopPropagation();
      return;
    }
    this.options.onControlBlur?.(event);
    this.hide();
    relayNativeEvent(this.host, event);
  }

  handleComboMouseDown(event: MouseEvent): void {
    if (isLiveDisabled(this.host)) return;
    // The shell owns focus redirection, but the editable input owns the browser's native caret
    // placement and Shift-selection defaults. A bubbled input mousedown must therefore remain
    // uncanceled; preventing it here leaves the caret at its previous position.
    if (event.composedPath()[0] === this.input) return;
    event.preventDefault();
    this.input?.focus();
  }

  handleListboxMouseDown(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('[part="option"]')) event.preventDefault();
  }

  handleListboxClick(event: MouseEvent): void {
    if (isLiveDisabled(this.host)) return;
    const option = (event.target as HTMLElement).closest('[part="option"]') as HTMLElement | null;
    const value = option?.dataset['value'];
    if (value === undefined) return;
    const rows = this.visibleEntries;
    const index = this.indexesFor(rows).get(value);
    const entry = index === undefined ? undefined : rows[index];
    if (entry) this.selectEntry(entry);
  }

  get input(): HTMLInputElement | null {
    return this.host.renderRoot?.querySelector<HTMLInputElement>('[part="combobox-input"]') ?? null;
  }

  click(): void {
    if (isLiveDisabled(this.host) || deferClick(this.host, this.host, true)) return;
    const trigger = this.host.renderRoot?.querySelector<HTMLButtonElement>('[part="trigger"]');
    if (trigger) {
      trigger.click();
      return;
    }
    const input = this.input;
    if (this.options.forwardFreeInputClick) input?.click();
    input?.focus();
  }

  focus(options?: FocusOptions): void {
    if (isLiveDisabled(this.host)) return;
    const control = this.host.renderRoot?.querySelector<HTMLElement>(
      '[part="trigger"], [part="combobox-input"]',
    );
    control?.focus(options);
  }

  blur(): void {
    const control = this.host.renderRoot?.querySelector<HTMLElement>(
      '[part="trigger"], [part="combobox-input"]',
    );
    control?.blur();
  }

  select(): void {
    this.input?.select();
  }

  // Spelled out rather than the ambient DOM lib `SelectionDirection` type: that global resolves
  // fine for `tsc --noEmit` against source, but a consumer's declaration check against the shipped
  // .d.ts (check:packed-consumer's framework recipes) hit `TS2304: Cannot find name
  // 'SelectionDirection'` -- an explicit literal union needs no ambient/global lookup at all.
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: 'forward' | 'backward' | 'none',
  ): void {
    this.input?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string, start?: number, end?: number, selectMode?: SelectionMode): void {
    const input = this.input;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    this.setQuery(input.value);
    this.setActiveIndex(-1);
    if (!this.searchableCatalog) this.value = input.value;
  }

  connected(hasUpdated: boolean): void {
    if (hasUpdated && this._open) queueMicrotask(() => this.syncPopup());
  }

  disconnected(): void {
    // Removal ends an opening that `lr-show` announced. Nothing can veto it.
    if (this.openAnnounced && this.announcing !== false) this.options.emitPopup?.('lr-hide', false);
    this.openAnnounced = false;
    this.afterHidePending = false;
    this.popupController.cancel();
    this.typeBuffer.clear();
    this.popupPosition.disconnect();
    this.deactivateOverlay(false);
    this.setListboxHidden(true);
    this.setOpen(false);
  }

  adopted(): void {
    // A close settle in flight belongs to the old document and is abandoned with it.
    if (!this._open) this.setListboxHidden(true);
    this.typeBuffer.clear();
    this.popupPosition.disconnect();
    this.popupController.unbindPointer();
    this.overlay?.suspend();
    if (this._open) queueMicrotask(() => this.syncPopup());
  }

  updated(reposition: boolean): void {
    const listbox = this.host.renderRoot.querySelector('[part="listbox"]');
    const activeId = this._open && this._activeIndex >= 0 ? `${listbox?.id}-opt-${this._activeIndex}` : '';
    for (const previous of this.host.renderRoot.querySelectorAll('[part="option"][data-active]')) {
      if (previous.id !== activeId) previous.removeAttribute('data-active');
    }
    if (activeId) this.host.renderRoot.querySelector(`[id="${activeId}"]`)?.setAttribute('data-active', '');
    if (reposition) this.syncPopup();
    if (this.revealPending && this._open) this.revealActiveRow();
    this.revealPending = false;
  }

  private containsFocusTarget(target: EventTarget | null): boolean {
    if (this.options.containsFocusTarget) return this.options.containsFocusTarget(target);
    if (!target || typeof (target as Node).nodeType !== 'number') return false;
    const node = target as Node;
    return this.host.renderRoot.contains(node) || this.host.contains(node);
  }

  private activatePopupOverlay(): void {
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateNonmodalOverlay({
      host: this.host,
      panel: () => this.host.renderRoot.querySelector<HTMLElement>('[part="listbox"]'),
      onEscape: () => this.dismissFromEscape(),
      onBackdrop: () => this.hide(),
      restoreFocusTo: () =>
        this.host.renderRoot.querySelector<HTMLElement>('[part="trigger"], [part="combobox-input"]'),
    });
  }

  private deactivateOverlay(restoreFocus: boolean): void {
    const overlay = this.overlay;
    this.overlay = undefined;
    overlay?.deactivate({ restoreFocus });
    this.popupController.unbindPointer();
  }

  private dismissFromEscape(): void {
    if (!this._open) return;
    // The close is requested first; a vetoed Escape keeps the popup, its overlay and the draft.
    this.closeRestoresFocus = true;
    try {
      this.setOpen(false);
    } finally {
      this.closeRestoresFocus = false;
    }
  }

  private syncPopup(): void {
    this.popupPosition.disconnect();
    if (!this._open || !this.host.isConnected) {
      this.deactivateOverlay(false);
      return;
    }
    this.activatePopupOverlay();
    this.popupController.bindPointer();
    const anchor = this.host.renderRoot.querySelector<HTMLElement>(
      this.closedMode ? '[part="trigger"]' : '[part="combobox"]',
    );
    const listbox = this.host.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
    if (!anchor || !listbox) return;
    this.placedTopLayer = syncTopLayerRelease(listbox, this.placedTopLayer, this.host.topLayer === true);
    this.popupPosition.reposition(anchor, listbox);
  }
}
