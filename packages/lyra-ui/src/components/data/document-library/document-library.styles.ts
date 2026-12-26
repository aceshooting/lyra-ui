import { activeFill, disabledControl, focusRing, hoverFill } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--lr-space-s);
  }
  [part='search'] {
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
  }
  [part='tag-filter'] {
    flex: 1 1 var(--lr-size-10rem);
    min-inline-size: 0;
  }
  [part='selection-bar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    padding-inline: var(--lr-space-s);
    padding-block: var(--lr-space-xs);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
  }
  [part='selection-count'] {
    font-size: var(--lr-font-size-sm);
  }
  [part='clear-selection'],
  [part='selection-retry'] {
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    border: 0;
    background: none;
    padding: 0;
    color: var(--lr-color-brand);
    font: inherit;
    cursor: pointer;
    /* :active below only repaints color, so that is all this needs; without it this link's text
       snaps while lr-button/lr-icon-button ease. */
    transition: color var(--lr-transition-fast);
  }
  [part='clear-selection']:hover,
  [part='selection-retry']:hover {
    text-decoration: underline;
  }
  /* Pressed deepens the link colour on top of the hovered underline: an underline cannot get more
     underlined, so the press would otherwise be indistinguishable from the hover it starts from.
     The mix follows --lr-color-mix-partner, the text colour, so it darkens a light theme and
     lightens a dark one instead of always doing one of the two. */
  [part='clear-selection']:active,
  [part='selection-retry']:active {
    color: ${activeFill('var(--lr-color-brand)')};
    text-decoration: underline;
  }
  [part='clear-selection']:focus-visible,
  [part='selection-retry']:focus-visible {
    ${focusRing}
  }
  /* After the hover rule it ties with: CSS :hover still matches a disabled button, so the
     underline that promises activation is withdrawn here rather than by a :not() gate. */
  [part='clear-selection']:disabled {
    ${disabledControl}
    text-decoration: none;
  }
  [part='selection-status'] { margin: 0; color: var(--lr-color-text-quiet); }
  [part='limit'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='cursor-navigation'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  /* no-hover-state: programmatic focus container only, not a pointer target */
  [part='cursor-navigation']:focus-visible {
    ${focusRing}
  }
  /* Each status message is its own element, so two never run together without a separator. */
  [part='cursor-status'] {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']) {
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):hover:where([aria-disabled='false']) {
    background: ${hoverFill('var(--lr-color-surface-raised)')};
  }
  :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):active:where([aria-disabled='false']) {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):focus-visible {
    ${focusRing}
  }
  :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):where([aria-disabled='true']) {
    opacity: var(--lr-opacity-disabled);
    cursor: default;
  }
  /* These stay focusable (aria-disabled, not disabled), so forced colours do not grey them on
     their own; the system disabled colour marks them the way it marks a native disabled button. */
  @media (forced-colors: active) {
    :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):where([aria-disabled='false']):hover {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
    :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):where([aria-disabled='false']):active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: HighlightText;
    }
    :where([part='cursor-previous'], [part='cursor-next'], [part='cursor-restart']):where([aria-disabled='true']) {
      background: ButtonFace;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
  }
  [part='table'] {
    min-inline-size: 0;
  }
  [part='table']::part(document-name) {
    border: 0;
    background: none;
    padding: 0;
    color: var(--lr-color-brand);
    font: inherit;
    text-align: start;
    cursor: pointer;
    /* :active below only repaints color, so that is all this needs; without it this link's text
       snaps while lr-button/lr-icon-button ease. */
    transition: color var(--lr-transition-fast);
  }
  [part='table']::part(document-name):hover {
    text-decoration: underline;
  }
  [part='table']::part(document-name):active {
    color: ${activeFill('var(--lr-color-brand)')};
    text-decoration: underline;
  }
  [part='table']::part(document-name):focus-visible {
    ${focusRing}
  }
  [part='table']::part(document-name):disabled {
    ${disabledControl}
    text-decoration: none;
  }
`;
