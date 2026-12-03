import { css } from 'lit';
import { focusRingInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host { display: block; min-inline-size: 0; position: sticky; inset-block-start: var(--lr-section-nav-inset, 0); z-index: var(--lr-layer-sticky); }
  [part='base'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); background: var(--lr-color-surface); }
  [part='base'][hidden] { display: none; }
  [part='link'] {
    display: inline-flex; align-items: center; min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size); max-inline-size: 100%; box-sizing: border-box;
    padding-inline: var(--lr-space-s); border-radius: var(--lr-radius-xs); overflow-wrap: anywhere;
    color: var(--lr-color-text); text-decoration: none;
  }
  [part='link']:where([aria-current='location']) { font-weight: var(--lr-font-weight-bold); text-decoration: underline; }
  [part='link']:hover { text-decoration: underline; background: var(--lr-color-neutral-fill-quiet); }
  [part='link']:active { color: var(--lr-color-brand); }
  [part='link']:focus-visible { ${focusRingInset} }
`;
