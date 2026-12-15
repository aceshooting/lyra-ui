import { css } from 'lit';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host { ${blockHost} position: sticky; inset-block-start: var(--lr-section-nav-inset, 0); z-index: var(--lr-layer-sticky); }
  [part='base'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); background: var(--lr-color-surface); }
  [part='base'][hidden] { display: none; }
  [part='link'] {
    display: inline-flex; align-items: center; min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size); max-inline-size: 100%; box-sizing: border-box;
    padding-inline: var(--lr-space-s); border-radius: var(--lr-radius-xs); overflow-wrap: anywhere;
    color: var(--lr-color-text); text-decoration: none;
    ${interactiveTransition}
  }
  [part='link']:where([aria-current='location']) { font-weight: var(--lr-font-weight-bold); text-decoration: underline; }
  [part='link']:hover { text-decoration: underline; background: var(--lr-color-neutral-fill-quiet); }
  [part='link']:active { color: var(--lr-color-brand); }
  [part='link']:focus-visible { ${focusRingInset} }
  ${forcedColorsPart('[part="link"]:where([aria-current="location"])')}
  /* The current link fills with Highlight under forced colors, the same system colour as the
     focus ring, so its inset ring switches to the fill's own text colour. */
  @media (forced-colors: active) {
    [part='link']:where([aria-current='location']):focus-visible { outline-color: HighlightText; }
  }
`;
