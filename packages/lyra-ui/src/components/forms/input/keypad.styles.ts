/**
 * The on-screen keypad CSS rendered by `renderKeypad()` (`keypad.ts`). Self-contained with shared
 * `--lr-*` tokens so lazy keypad runtimes can adopt the text without pulling `lit`,
 * `forced-colors.styles.ts`, or `interactive-control.styles.ts` into shared split chunks. Each key
 * keeps the library's `--lr-icon-button-size` hit-area floor in both axes, which the token raises
 * under a coarse pointer, so the pad grows to touch size without a component rule.
 */
const KEYPAD_CSS_TEMPLATE = `
  [part='keypad'] {
    display: grid;
    gap: var(--lr-space-xs);
    margin-block-start: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part='keypad-output'] { text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .keypad-grid, .keypad-actions { display: grid; gap: var(--lr-space-xs); }
  .keypad-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .keypad-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  [part='keypad-key'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--lr-keypad-key-min-size, var(--lr-icon-button-size));
    min-block-size: var(--lr-keypad-key-min-size, var(--lr-icon-button-size));
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    padding: var(--lr-space-xs);
    color: var(--lr-color-text);
    background-color: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  [part='keypad-key']:where(:disabled) { opacity: var(--lr-opacity-disabled); cursor: not-allowed; }
  [part='keypad-key']:where(:not(:disabled)):hover {
    background-color: color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover));
  }
  [part='keypad-key']:where(:not(:disabled)):active {
    background-color: color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active));
  }
  [part='keypad-key']:focus-visible {
    /* __LR_KEYPAD_FOCUS_RING__ */
  }
  @media (forced-colors: active) {
    [part='keypad-key']:not(:disabled):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='keypad-key']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='keypad-key']:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;

export function buildKeypadCssText(focusRingDeclarations: string): string {
  return KEYPAD_CSS_TEMPLATE.replace('/* __LR_KEYPAD_FOCUS_RING__ */', focusRingDeclarations);
}
