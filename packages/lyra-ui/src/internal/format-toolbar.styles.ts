import { css } from 'lit';
import { iconActionStyles } from './icon-action.styles.js';

/** Shared icon-button hit-target and pointer-state styling for formatting toolbar actions. */
export const formatToolbarButtonStyles = css`
  ${iconActionStyles("[part~='toolbar-button']")}
`;
