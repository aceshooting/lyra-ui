import { css } from 'lit';
import { iconActionStyles } from './icon-action.styles.js';

/**
 * Shared icon-button hit-target and pointer-state styling for formatting toolbar actions, plus the
 * RTL mirroring of the directional glyphs (undo, redo, quote, bulleted list).
 */
export const formatToolbarButtonStyles = css`
  ${iconActionStyles("[part~='toolbar-button']")}
  :host(:dir(rtl)) :is(
    [part~='toolbar-button-undo'],
    [part~='toolbar-button-redo'],
    [part~='toolbar-button-quote'],
    [part~='toolbar-button-bulleted-list']
  ) svg {
    transform: scaleX(-1);
  }
`;
