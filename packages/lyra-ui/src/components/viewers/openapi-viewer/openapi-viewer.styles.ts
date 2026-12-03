import { css } from 'lit';

export const styles = css`
  :host { display: block; min-inline-size: 0; color: var(--lr-color-text); }
  [part='base'] { display: grid; gap: var(--lr-space-s); overflow-wrap: anywhere; }
  article { padding-inline-start: var(--lr-space-m); min-inline-size: 0; }
  h2, h3, p { margin-block: var(--lr-space-xs); }
  form, form label { display: grid; gap: var(--lr-space-xs); }
  form { margin-block: var(--lr-space-s); }
  textarea { resize: vertical; }
  input, textarea, button { font: inherit; color: inherit; background: var(--lr-color-surface); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); min-block-size: var(--lr-icon-button-size); max-inline-size: 100%; box-sizing: border-box; }
  button { text-align: start; padding-inline: var(--lr-space-s); cursor: pointer; }
  button:hover, input:hover, textarea:hover { border-color: var(--lr-color-brand); }
  button:focus-visible, input:focus-visible, textarea:focus-visible { outline: var(--lr-border-width-thick) solid var(--lr-color-brand); }
`;
