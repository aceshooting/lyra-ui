import type { html, nothing, TemplateResult } from 'lit';

/** One on-screen keypad button: the value handed to `onKey`, its visible text and, when that
 *  text is a glyph, the localized accessible name. */
interface KeypadKey {
  readonly key: string;
  readonly text: string;
  readonly name?: string;
  readonly disabled?: boolean;
}

/** Input to {@linkcode renderKeypad}. */
export interface KeypadOptions {
  /** Accessible name of the `role="group"` wrapper, normally the field's own label. */
  readonly label: string;
  /** Keys laid out three per row. */
  readonly keys: readonly KeypadKey[];
  /** Optional second row of wide action keys (two per row). */
  readonly actions?: readonly KeypadKey[];
  /** Text of the `keypad-output` echo; omitted renders no output element. */
  readonly output?: string;
  /** Disables every key (a disabled or read-only field). */
  readonly disabled: boolean;
  readonly onKey: (key: string) => void;
}

/** Digit keys in calculator order, rows of three, ending before the bottom row. */
export const KEYPAD_DIGIT_ROWS: readonly string[] = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];

/** The `backspace` key's visible glyph. */
export const KEYPAD_BACKSPACE_GLYPH = '⌫';

function renderKey(
  key: KeypadKey,
  options: KeypadOptions,
  tpl: typeof html,
  empty: typeof nothing,
): TemplateResult {
  return tpl`<button part="keypad-key" type="button" ?disabled=${options.disabled || key.disabled === true}
    aria-label=${key.name ?? empty} @click=${() => options.onKey(key.key)}>${key.text}</button>`;
}

/**
 * The shared on-screen keypad template behind `lr-number-input`'s and `lr-input`'s `keypad`
 * property: a labelled group of real `<button>`s (tab stops, keyboard-activatable) wearing the
 * `keypad`, `keypad-output` and `keypad-key` parts styled by `keypad.styles.ts`. Receives `html`
 * and `nothing` from the caller so lazy keypad chunks stay free of a runtime `lit` import.
 */
export function renderKeypad(
  options: KeypadOptions,
  tpl: typeof html,
  empty: typeof nothing,
): TemplateResult {
  return tpl`<div part="keypad" role="group" aria-label=${options.label}>
      ${options.output === undefined ? empty : tpl`<output part="keypad-output" aria-live="off">${options.output}</output>`}
      <div class="keypad-grid">${options.keys.map((key) => renderKey(key, options, tpl, empty))}</div>
      ${options.actions?.length
        ? tpl`<div class="keypad-actions">${options.actions.map((key) => renderKey(key, options, tpl, empty))}</div>`
        : empty}
    </div>`;
}
