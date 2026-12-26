import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, hoverFill, interactiveTransition, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

/**
 * The on-screen keypad rendered by `renderKeypad()` (`keypad.ts`). Each key keeps the library's
 * `--lr-icon-button-size` hit-area floor in both axes, which the token raises under a coarse
 * pointer, so the pad grows to touch size without a component rule.
 */
export const keypadStyles = css`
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
    ${iconHitTarget}
    ${interactiveTransition}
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
  [part='keypad-key']:where(:not(:disabled)):hover { background-color: ${hoverFill('var(--lr-color-surface)')}; }
  [part='keypad-key']:where(:not(:disabled)):active { background-color: ${activeFill('var(--lr-color-surface)')}; }
  [part='keypad-key']:focus-visible { ${focusRing} }
  ${forcedColorsInteractiveOutline("[part='keypad-key']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='keypad-key']:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;
