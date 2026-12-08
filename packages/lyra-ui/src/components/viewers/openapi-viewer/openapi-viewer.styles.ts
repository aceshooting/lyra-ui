import { css } from 'lit';
import { activeFill, disabledControl, focusRingShorthand, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host { display: block; min-inline-size: 0; color: var(--lr-color-text); }
  [part='base'] { display: grid; gap: var(--lr-space-s); overflow-wrap: anywhere; }
  [part='error'] { color: var(--lr-color-danger); }
  article { padding-inline-start: var(--lr-space-m); min-inline-size: 0; }
  h2, h3, p { margin-block: var(--lr-space-xs); }
  code { direction: ltr; unicode-bidi: isolate; }
  form, form label { display: grid; gap: var(--lr-space-xs); }
  form { margin-block: var(--lr-space-s); }
  textarea { resize: vertical; }
  input, textarea, button { font: inherit; color: inherit; background: var(--lr-color-surface); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); min-block-size: var(--lr-icon-button-size); max-inline-size: 100%; box-sizing: border-box; padding-inline: var(--lr-space-s); ${interactiveTransition} }
  button { text-align: start; min-inline-size: var(--lr-icon-button-size); cursor: pointer; }
  button:hover:not(:disabled), input:hover, textarea:hover { border-color: var(--lr-color-brand); }
  button:active:not(:disabled) { background: ${activeFill('var(--lr-color-surface)')}; }
  button:disabled { ${disabledControl} }
  button:focus-visible, input:focus-visible, textarea:focus-visible { ${focusRingShorthand} }
`;
