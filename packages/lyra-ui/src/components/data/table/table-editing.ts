import { needsLocalizedNumberField } from '../../../internal/native-number-locale.js';
import { tag } from '../../../internal/prefix.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { isHandledOrComposingKey } from '../../../internal/list-navigation.js';
import {
  BODY_CELL_SELECTOR, normalizedEditTrigger, eventInteractiveTarget, type TableColumn, type LyraTableEventMap
} from './table-support.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { TableSurface, TableView } from './table-view.js';
import type { TableNavigation } from './table-navigation.js';
import { callbackLabel, columnName } from './table-cells.js';

type Cell = { rowKey: string; columnKey: string };

interface TableEditingActions<T> {
  locale(): string;
  editorLabel(column: string, rowName?: string): string;
  editingCell(): Cell | null;
  edit(cell: Cell | null): void;
  commit(detail: LyraTableEventMap<T>['lr-cell-edit']['detail']): void;
}

/** Inline editors, their commit semantics, and focus across keyed row moves. */
export class TableEditing<T> {
  readonly #host: TableSurface<T> & { readonly autoCorrect: string; readonly strings: LyraLocaleStrings };
  readonly #view: Pick<TableView<T>, 'rowsByKey' | 'columnsByKey'>;
  readonly #navigation: Pick<TableNavigation<T>, 'cellElementForToken' | 'focusRowNear'>;
  readonly #actions: TableEditingActions<T>;

  constructor(
    host: TableSurface<T> & { readonly autoCorrect: string; readonly strings: LyraLocaleStrings },
    view: Pick<TableView<T>, 'rowsByKey' | 'columnsByKey'>,
    navigation: Pick<TableNavigation<T>, 'cellElementForToken' | 'focusRowNear'>,
    actions: TableEditingActions<T>,
  ) {
    this.#host = host;
    this.#view = view;
    this.#navigation = navigation;
    this.#actions = actions;
  }

  /** Keyed row moves preserve a persistent editor's draft but can drop focus. Tracking its cell
   * must never schedule a render. */
  #focusedEditorCell: Cell | null = null;
  /** Recheck before render because a click outside the table sends no new focusin here. */
  #editorHadFocusBeforeUpdate = false;
  /** Rendered row index of a closing editor that held focus, captured in `willUpdate()`. */
  #closingEditorRowIndex = 0;
  /** Whether a closing transient editor owned focus before render. */
  #closingEditorHadFocus = false;

  #onEditorInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    if (input.type === 'text') {
      if (input.value) input.dir = 'auto';
      else input.removeAttribute('dir');
    }
  };

  stopOwnedEvent = (event: Event): void => {
    event.stopPropagation();
  };
  relayEditorFocusEvent = (event: FocusEvent): void => {
    event.stopPropagation();
    relayNativeEvent(this.#host, event);
  };

  get #hasAlwaysOnEditors(): boolean {
    return this.#host.columns.some((col) => normalizedEditTrigger(col.editTrigger) === 'always');
  }

  #editorValue(row: T, column: TableColumn<T>): string {
    const value = column.editValue?.(row) ?? (row as Record<string, unknown>)[column.key] ?? '';
    return String(value);
  }

  /** Only transient editors can open. Persistent editors are already in the cell. */
  startEditing(rowKey: string, columnKey: string): void {
    const column = this.#view.columnsByKey.get(columnKey);
    if (normalizedEditTrigger(column?.editTrigger) !== 'double-click' || !this.#view.rowsByKey.has(rowKey)) return;
    this.#actions.edit({ rowKey, columnKey });
  }

  /** A localized number field may commit through change before the same Enter reaches us.
   * Clear the marker on the next keydown so a previous step never swallows a later Enter. */
  readonly #localizedEditorCommits = new WeakMap<EventTarget, string>();

  /** Capture has already passed this editor during commit, so this runs on the next keydown. */
  readonly #forgetLocalizedCommit = (event: Event): void => {
    if (event.currentTarget) this.#localizedEditorCommits.delete(event.currentTarget);
  };

  #commitEdit(event: Event, rowKey: string, columnKey: string): void {
    event.stopPropagation();
    const field = event.currentTarget as HTMLInputElement | HTMLSelectElement;
    const entry = this.#view.rowsByKey.get(rowKey);
    const column = this.#view.columnsByKey.get(columnKey);
    const editing = this.#actions.editingCell();
    const isTransient = editing?.rowKey === rowKey && editing.columnKey === columnKey;
    if (!entry || !column || normalizedEditTrigger(column.editTrigger) === undefined) {
      if (isTransient) this.#actions.edit(null);
      return;
    }
    if (column.editType === 'number') {
      const constrained = column.editMin != null || column.editMax != null || column.editStep != null;
      if (field.validity && (field.validity.badInput || (constrained && !field.validity.valid))) return;
    }
    const value = column.editType === 'number' && field.value !== '' ? Number(field.value) : field.value;
    // An overflowing literal such as 1e309 would serialize as null. Keep the editor open for
    // correction.
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    if (event.type === 'change' && field.localName === tag('number-input')) {
      this.#localizedEditorCommits.set(field, field.value);
      field.addEventListener('keydown', this.#forgetLocalizedCommit, { capture: true, once: true });
    }
    this.#actions.commit(Object.freeze({ row: entry.row, columnKey, value }));
    // A commit listener can open another editor.
    if (isTransient && this.#actions.editingCell() === editing) this.#actions.edit(null);
  }

  /** Hidden, inert sizer that makes an auto-layout `editType: 'select'` column at least as wide as
   *  its widest `editOptions` label (plus the editor's own padding), so entering edit mode or a
   *  longer translation does not shift the layout. Overlaid in one grid cell: width is the max. */
  renderSizer(col: TableColumn<T>) {
    if (col.editType !== 'select' || !col.editTrigger || col.reserveEditWidth === false) return nothing;
    const options = col.editOptions;
    if (!options || options.length === 0) return nothing;
    return html`<span data-edit-sizer aria-hidden="true" inert
      >${options.map((option) => html`<span>${option.label}</span>`)}</span
    >`;
  }

  /** Match encoded row and column keys without interpolating caller strings into selectors. */
  #editorElementFor(rowKey: string, columnKey: string): HTMLInputElement | HTMLSelectElement | null {
    const cell = this.#navigation.cellElementForToken(rowKey, columnKey);
    return (cell?.querySelector('[part="cell-editor"]') as HTMLInputElement | HTMLSelectElement | null) ?? null;
  }

  focusCellEditor(rowKey: string, columnKey: string): void {
    const editor = this.#editorElementFor(rowKey, columnKey);
    if (!editor) return;
    if (editor.matches(':defined')) {
      editor.focus();
      return;
    }
    // A localized editor can still be awaiting its first-use registration and native input.
    const retainsFocus = captureFocusContinuity(this.#host);
    void this.#host.updateComplete.then(() => {
      if (retainsFocus() && this.#editorElementFor(rowKey, columnKey) === editor) editor.focus();
    });
  }

  /** Track only persistent editors. Their nodes can move between renders. */
  onFocusIn = (event: FocusEvent): void => {
    const target = event.target as HTMLElement | null;
    const cell = target?.closest?.(BODY_CELL_SELECTOR) as HTMLElement | null;
    const row = target?.closest?.('[data-row-key]') as HTMLElement | null;
    const columnKey = cell?.dataset['colKey'];
    const rowKey = row?.dataset['rowKey'];
    this.#focusedEditorCell =
      target?.getAttribute('part') === 'cell-editor' &&
      columnKey !== undefined &&
      rowKey !== undefined &&
      normalizedEditTrigger(this.#view.columnsByKey.get(columnKey)?.editTrigger) === 'always'
        ? { rowKey, columnKey }
        : null;
  };

  /** If the focused editor left the rendered rows, forget it without focusing its replacement. */
  #restoreAlwaysOnEditorFocus(): void {
    const cell = this.#focusedEditorCell;
    if (cell === null) return;
    const editor = this.#editorElementFor(cell.rowKey, cell.columnKey);
    if (editor === null) {
      this.#focusedEditorCell = null;
    } else if (this.#editorHadFocusBeforeUpdate && shadowFocusTarget(this.#host) !== editor) {
      editor.focus();
    }
    this.#editorHadFocusBeforeUpdate = false;
  }

  /** Keep caret keys out of grid navigation. Enter commits both editor types. Only a transient
   * editor consumes Escape, leaving persistent editors free to dismiss an ancestor dialog. */
  #onEditorKeyDown = (event: KeyboardEvent, rowKey: string, columnKey: string): void => {
    event.stopPropagation();
    if (isHandledOrComposingKey(event)) return;
    const alwaysOn = normalizedEditTrigger(this.#view.columnsByKey.get(columnKey)?.editTrigger) === 'always';
    if (event.key === 'Enter') {
      event.preventDefault();
      const field = event.currentTarget as HTMLInputElement;
      // The localized field already committed this key. Any editor now open belongs to a newer edit.
      if (this.#localizedEditorCommits.get(field) === field.value) return;
      this.#commitEdit(event, rowKey, columnKey);
    } else if (event.key === 'Escape' && !alwaysOn) {
      event.preventDefault();
      this.#actions.edit(null);
    }
  };

  onTableDoubleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const table = event.currentTarget as HTMLElement;
    if (eventInteractiveTarget(event, table)) return;
    const cell = target.closest('[part="cell"][data-col-key]') as HTMLElement | null;
    const row = target.closest('[data-row-key]') as HTMLElement | null;
    if (cell && row?.dataset['rowKey'] && cell.dataset['colKey']) {
      this.startEditing(row.dataset['rowKey'], cell.dataset['colKey']);
    }
  };

  /** Separate templates preserve native dirty-value semantics. Persistent text and number
   * inputs bind the value attribute, updating untouched fields while protecting drafts.
   * Transient editors reassert the value property. Both select modes reassert option selection
   * because selects lack the dirty-value flag. Editors keep their native tab stops. */
  renderEditor(row: T, col: TableColumn<T>, rowKey: string, alwaysOn: boolean, errorId: string, rowName?: string): TemplateResult {
    const type = col.editType ?? 'text';
    const value = this.#editorValue(row, col);
    const column = columnName(col);
    const label = callbackLabel(() => col.editLabel?.(row)) ?? this.#actions.editorLabel(column, rowName);
    const onChange = (event: Event): void => this.#commitEdit(event, rowKey, col.key);
    const onKeyDown = (event: KeyboardEvent): void => this.#onEditorKeyDown(event, rowKey, col.key);
    if (type === 'select') {
      const options = col.editOptions ?? [];
      // Setting select.value before options render loses the value. Reassert option selection each
      // render so rejected choices revert.
      return html`<span class="cell-editor-select"><select
        part="cell-editor"
        aria-label=${label}
        @change=${onChange}
        @focus=${this.relayEditorFocusEvent}
        @blur=${this.relayEditorFocusEvent}
        @keydown=${onKeyDown}
      >${options.map(
          (option) => html`<option value=${option.value} .selected=${liveBooleanProperty(option.value === value)}>${option.label}</option>`
        )}</select></span>`;
    }
    const isText = type === 'text';
    const spellcheck = isText ? this.#host.spellcheck : nothing;
    const autocapitalize = isText ? this.#host.autocapitalize || nothing : nothing;
    const autocorrect = isText ? this.#host.autoCorrect || nothing : nothing;
    const message = isText ? undefined : callbackLabel(() => col.editInvalid?.(row));
    if (!isText && needsLocalizedNumberField(this.#actions.locale(), this.#host.ownerDocument)) {
      const editor = alwaysOn
        ? html`<lr-number-input localized without-steppers part="cell-editor" aria-label=${label} inputmode="decimal"
            @lr-input=${this.stopOwnedEvent} @lr-change=${this.stopOwnedEvent} @lr-change-request=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent} @lr-clear=${this.stopOwnedEvent} @lr-invalid=${this.stopOwnedEvent}
            .strings=${this.#host.strings} value=${value} min=${col.editMin ?? nothing} max=${col.editMax ?? nothing}
            step=${col.editStep ?? nothing} error-text=${message ?? nothing} aria-invalid=${message ? 'true' : 'false'}
            @input=${this.#onEditorInput} @change=${onChange} @focus=${this.relayEditorFocusEvent}
            @blur=${this.relayEditorFocusEvent} @keydown=${onKeyDown}></lr-number-input>`
        : html`<lr-number-input localized without-steppers part="cell-editor" aria-label=${label} inputmode="decimal"
            @lr-input=${this.stopOwnedEvent} @lr-change=${this.stopOwnedEvent} @lr-change-request=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent} @lr-clear=${this.stopOwnedEvent} @lr-invalid=${this.stopOwnedEvent}
            .strings=${this.#host.strings} .value=${value} min=${col.editMin ?? nothing} max=${col.editMax ?? nothing}
            step=${col.editStep ?? nothing} error-text=${message ?? nothing} aria-invalid=${message ? 'true' : 'false'}
            @input=${this.#onEditorInput} @change=${onChange} @focus=${this.relayEditorFocusEvent}
            @blur=${this.relayEditorFocusEvent} @keydown=${onKeyDown}></lr-number-input>`;
      return editor;
    }
    const editor = alwaysOn
      ? html`<input
          part="cell-editor"
          type=${type}
          lang=${isText ? nothing : this.#actions.locale()}
          min=${isText ? nothing : col.editMin ?? nothing}
          max=${isText ? nothing : col.editMax ?? nothing}
          step=${isText ? nothing : col.editStep ?? nothing}
          aria-invalid=${message ? 'true' : 'false'}
          aria-describedby=${message ? errorId : nothing}
          dir=${isText && value ? 'auto' : nothing}
          value=${value}
          aria-label=${label}
          spellcheck=${spellcheck}
          autocapitalize=${autocapitalize}
          autocorrect=${autocorrect}
          @input=${this.#onEditorInput}
          @change=${onChange}
          @focus=${this.relayEditorFocusEvent}
          @blur=${this.relayEditorFocusEvent}
          @keydown=${onKeyDown}
        />`
      : html`<input
          part="cell-editor"
          type=${type}
          lang=${isText ? nothing : this.#actions.locale()}
          min=${isText ? nothing : col.editMin ?? nothing}
          max=${isText ? nothing : col.editMax ?? nothing}
          step=${isText ? nothing : col.editStep ?? nothing}
          aria-invalid=${message ? 'true' : 'false'}
          aria-describedby=${message ? errorId : nothing}
          dir=${isText && value ? 'auto' : nothing}
          .value=${value}
          aria-label=${label}
          spellcheck=${spellcheck}
          autocapitalize=${autocapitalize}
          autocorrect=${autocorrect}
          @input=${this.#onEditorInput}
          @change=${onChange}
          @focus=${this.relayEditorFocusEvent}
          @blur=${this.relayEditorFocusEvent}
          @keydown=${onKeyDown}
        />`;
    return html`${editor}${message ? html`<span class="cell-editor-error" id=${errorId}>${message}</span>` : nothing}`;
  }

  beforeUpdate(changed: PropertyValues): void {
    const editing = this.#actions.editingCell();
    if (editing !== null) {
      const column = this.#view.columnsByKey.get(editing.columnKey);
      if (!this.#view.rowsByKey.has(editing.rowKey) || normalizedEditTrigger(column?.editTrigger) !== 'double-click') {
        this.#actions.edit(null);
      }
    }
    // A blur or edit listener may have chosen the next focus target. Respect that move.
    if (changed.has('editingCell') && this.#actions.editingCell() === null) {
      const previous = changed.get('editingCell') as Cell | null | undefined;
      const editor = previous ? this.#editorElementFor(previous.rowKey, previous.columnKey) : null;
      this.#closingEditorHadFocus = editor !== null && shadowFocusTarget(this.#host) === editor;
      const row = editor?.closest('tr[data-row-key]');
      this.#closingEditorRowIndex = row
        ? [...this.#host.renderRoot.querySelectorAll('tbody tr[data-row-key]')].indexOf(row)
        : 0;
    }
    // Snapshot before render so DOM moves remain distinguishable from a user leaving the editor.
    this.#editorHadFocusBeforeUpdate =
      this.#focusedEditorCell !== null &&
      shadowFocusTarget(this.#host) ===
        this.#editorElementFor(this.#focusedEditorCell.rowKey, this.#focusedEditorCell.columnKey);
  }

  afterUpdate(changed: PropertyValues): void {
    if (this.#hasAlwaysOnEditors) this.#restoreAlwaysOnEditorFocus();
    // Target the opened cell because a persistent editor may appear first.
    if (changed.has('editingCell')) {
      const editing = this.#actions.editingCell();
      if (editing) {
        const { rowKey, columnKey } = editing;
        queueMicrotask(() => this.focusCellEditor(rowKey, columnKey));
      } else {
        const previous = changed.get('editingCell') as Cell | null | undefined;
        if (previous && this.#closingEditorHadFocus) {
          const { rowKey, columnKey } = previous;
          const index = Math.max(0, this.#closingEditorRowIndex);
          queueMicrotask(() => {
            if (!mayRestoreHostFocus(this.#host, null)) return;
            // Fall back to the nearest surviving row if the cell vanished or became inert, hidden or
            // uneditable.
            const cell = this.#navigation.cellElementForToken(rowKey, columnKey);
            if (cell && cell.offsetParent !== null) {
              cell.focus();
              if (shadowFocusTarget(this.#host) === cell) return;
            }
            this.#navigation.focusRowNear(rowKey, index);
          });
        }
      }
      this.#closingEditorHadFocus = false;
    }
  }
}
