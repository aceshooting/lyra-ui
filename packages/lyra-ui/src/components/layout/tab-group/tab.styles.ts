import { activeFill, focusRingShorthandInset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  /* The group renders the real button and projects this element into it; contributing a box of its
     own would put a second layout node inside that button. display: contents removes this host's
     own box, but it is still a node in the flat tree -- a slotted element's flat-tree parent is
     the <slot> it is assigned to (here, the one inside the group's real [part="tab"] button), so
     without an explicit inherit this element is what everything the group projects into that
     button inherits color/font FROM. Left unset, LyraElement's base stylesheet (tokens.styles.ts)
     specifies color: var(--lr-color-text) directly on :host, which -- being a specified value, not
     an inherited one -- wins over whatever the real tab button computed, silently blocking
     --lr-tab-group-selected-color/--lr-tab-group-hover-color from ever reaching a tab's label
     text. color: inherit and font: inherit make this host transparent to both instead, so the
     button's own computed values (selected/hover color, font-weight, etc.) flow through to the
     projected content unchanged. */
  :host {
    display: contents;
    color: inherit;
    font: inherit;
  }

  /* A closable tab lays its label and button out in one row, so a tab with a maximum width shortens
     the label and never its button. */
  :host([closable]) {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  :host([closable]) [part~='base'] {
    display: block;
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow-x: clip;
    text-overflow: ellipsis;
  }

  /* The server's own link (static-fallback). The group styles this host like its tab button; the
     link only fills that box, also where a click lands beside the label. */
  a {
    min-inline-size: 0;
    overflow-x: clip;
    text-overflow: ellipsis;
    color: inherit;
    text-decoration: none;
    outline: none;
  }
  a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  a:focus-visible::after {
    ${focusRingShorthandInset}
  }
  /* The active tab is filled with Highlight there, the colour of the ring itself. */
  @media (forced-colors: active) {
    :host([active]) a:focus-visible::after {
      outline-color: HighlightText;
    }
  }
  /* Keeps the room of the close action, which does nothing before hydration. */
  a + [part~='close-button'] {
    visibility: hidden;
  }

  [part~='close-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconCentring}
    ${iconHitTarget}
    padding: 0;
    border: 0;
    border-radius: var(--lr-radius-pill);
    background: transparent;
    color: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }

  /* A disabled tab never emits lr-close, so its affordance shows no pointer feedback. */
  :host([disabled]) [part~='close-button'] {
    cursor: not-allowed;
  }

  :host(:not([disabled])) [part~='close-button']:where(:hover) {
    background: var(--lr-tab-close-hover-bg, ${hoverFill('transparent')});
  }

  :host(:not([disabled])) [part~='close-button']:where(:active) {
    background: var(--lr-tab-close-active-bg, ${activeFill('var(--lr-tab-close-hover-bg, transparent)')});
  }

  /* Forced colors flatten both fills to the page background; a system highlight keeps the press
     target visible under the pointer. */
  @media (forced-colors: active) {
    :host(:not([disabled])) [part~='close-button']:where(:hover, :active) {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    /* The active tab is filled with Highlight itself, so its close affordance takes the reverse. */
    :host([active]:not([disabled])) [part~='close-button']:where(:hover, :active) {
      background: HighlightText;
      color: Highlight;
    }
  }
`;
