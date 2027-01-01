import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import type { ComboboxSourceRow } from './combobox-types.js';

export function meetsComboboxMinimumQuery(query: string, minimum: number): boolean {
  if (minimum === 0) return true;
  const trimmed = query.trim();
  let count = 0;
  for (let index = 0; index < trimmed.length; index += trimmed.codePointAt(index)! > 0xffff ? 2 : 1) {
    if (++count >= minimum) return true;
  }
  return false;
}

/** The messages that a text property of the combobox can replace. */
export type ComboboxStatusKey = 'comboboxOverflow' | 'loading' | 'noMatches';

export function resolveComboboxStatusText(
  localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string,
  key: ComboboxStatusKey,
  override: string | undefined,
  values?: Record<string, string | number>,
): string {
  if (override == null) return localize(key, undefined, values);
  if (values === undefined) return override;
  return override.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : match;
  });
}

export interface ComboboxKeyboardBindings {
  readonly interactionBarred: boolean;
  readonly open: boolean;
  readonly multiple: boolean;
  readonly allowCreate: boolean;
  readonly allowCustomValue: boolean;
  readonly commitsText: boolean;
  readonly textEdited: boolean;
  readonly queryText: string;
  readonly openingQuery: string;
  readonly committed: readonly string[];
  readonly selectedCount: number;
  readonly overlayBlocksEscape: boolean;
  readonly activeIndex: number;
  readonly setActiveIndex: (index: number) => void;
  readonly getNavigable: () => readonly ComboboxSourceRow[];
  readonly meetsMinimumQuery: (query: string) => boolean;
  readonly show: () => Promise<void>;
  readonly hide: () => Promise<void>;
  readonly pickRow: (row: ComboboxSourceRow) => void;
  readonly commitText: (text: string) => boolean;
  readonly createOption: (inputValue: string) => void;
  readonly commitCustomValue: (inputValue: string) => void;
  readonly removeValueAt: (index: number) => void;
}

export function handleComboboxKeyDown(
  host: HTMLElement,
  bindings: ComboboxKeyboardBindings,
  e: KeyboardEvent,
): void {
  if (shouldIgnoreNavigationKey(e) || bindings.interactionBarred) return;
  // The press that chose an option can repeat after the popup has closed.
  if (e.key === 'Enter' && isRepeatedActivationKey(e)) {
    e.preventDefault();
    return;
  }
  // Shift+Arrow/Home/End extend the text selection of the filter input; they are not listbox moves.
  if (e.shiftKey && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const navigable = ['ArrowDown', 'ArrowUp', 'Enter', 'Home', 'End'].includes(e.key)
    ? bindings.getNavigable()
    : [];
  switch (e.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      if (!bindings.meetsMinimumQuery(bindings.open ? bindings.queryText : bindings.openingQuery)) return;
      e.preventDefault();
      if (!bindings.open) {
        // Open first because free-text mode restores its committed query.
        void bindings.show();
        const opened = bindings.getNavigable();
        const selected = new Set(bindings.committed);
        // Free-text mode commits a label, not an option value.
        bindings.setActiveIndex(opened.findIndex((row) => selected.has(bindings.commitsText ? row.label : row.value)));
        return;
      }
      if (e.key === 'ArrowDown') {
        bindings.setActiveIndex(Math.min(navigable.length - 1, bindings.activeIndex + 1));
        break;
      }
      bindings.setActiveIndex(navigable.length ? Math.max(0, bindings.activeIndex - 1) : -1);
      break;
    case 'Enter': {
      const activeRow = navigable[bindings.activeIndex];
      if (bindings.open && activeRow) {
        e.preventDefault();
        bindings.pickRow(activeRow);
        break;
      }
      if (bindings.commitsText && bindings.textEdited) {
        const wasOpen = bindings.open;
        if (!bindings.commitText(bindings.queryText) || wasOpen) {
          e.preventDefault();
          break;
        }
      }
      const create = bindings.open && bindings.allowCreate && navigable.find((row) => row.createInput)?.createInput;
      if (create) {
        e.preventDefault();
        bindings.createOption(create);
        break;
      }
      if (
        bindings.open &&
        bindings.allowCustomValue &&
        !bindings.multiple &&
        bindings.queryText.trim()
      ) {
        e.preventDefault();
        bindings.commitCustomValue(bindings.queryText.trim());
        break;
      }
      // The shadow input has no form owner, so forward implicit submission explicitly.
      submitOnEnter(host, e);
      break;
    }
    case 'Escape':
      if (bindings.open && !bindings.overlayBlocksEscape) {
        e.preventDefault();
        void bindings.hide();
      }
      break;
    case 'Home':
    case 'End':
      if (bindings.open) {
        e.preventDefault();
        bindings.setActiveIndex(e.key === 'Home' && navigable.length ? 0 : navigable.length - 1);
      }
      break;
    case 'Backspace':
      if (bindings.multiple && !bindings.queryText && bindings.selectedCount) {
        bindings.removeValueAt(bindings.selectedCount - 1);
      }
      break;
  }
}
