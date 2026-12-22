import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: fit-content(40%) minmax(0, 1fr);
    gap: var(--lr-space-xs) var(--lr-space-s);
    align-items: baseline;
    min-inline-size: 0;
    max-inline-size: 100%;
    margin: 0;
  }
  [part='base'][data-empty] {
    display: block;
  }
  [part='name'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    font-family: var(--lr-font-mono, ui-monospace, monospace);
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
    margin: 0;
  }
  [part='value-cell'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    margin: 0;
  }
  [part='value'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    font-family: var(--lr-font-mono, ui-monospace, monospace);
    overflow-wrap: anywhere;
  }
  [part='reveal-button'],
  [part='copy-button'] {
    appearance: none;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
    background: transparent;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    ${iconHitTarget}
    /* Keeps the target floor while still letting a button shrink inside a narrower cell. */
    min-inline-size: min(var(--lr-icon-button-size), 100%);
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    cursor: pointer;
    /* Hover/active below only repaint background, so that is all this needs; without it these
       buttons' fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  [part='reveal-button']:hover,
  [part='copy-button']:hover {
    background: var(--lr-env-list-button-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='reveal-button']:active {
    background: var(--lr-env-list-button-active-bg, ${activeFill('var(--lr-env-list-button-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='reveal-button']:focus-visible,
  [part='copy-button']:focus-visible {
    ${focusRing}
  }
  [part='reveal-button'][data-revealed] {
    background: var(--lr-env-list-reveal-active-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-env-list-reveal-active-border-color, var(--lr-color-brand));
  }
  /* The revealed button needs its own hover step: plain [part='reveal-button']:hover above is
     (0,2,0), exactly what [part='reveal-button'][data-revealed] scores, and the pressed rule
     wins that tie on source order -- invisibly, since both fills default to the same brand-quiet.
     :where() keeps the state qualifier out of the specificity count, so this stays (0,2,0) and the
     ordering below still hands :active the press. Mixed from the pressed fill so a retinted
     --lr-env-list-reveal-active-bg carries into the hover step; matches lr-test-results'
     filter-toggle and lr-tree-item's selected row. The unqualified pointer tokens still win in
     this state when set; unset, the default mixes from the revealed fill. */
  [part='reveal-button']:where([data-revealed]):hover {
    background: var(
      --lr-env-list-button-hover-bg,
      ${hoverFill('var(--lr-env-list-reveal-active-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* MUST stay after the [data-revealed] rule above and its hover companion: all three are
     (0,2,0), so source order alone decides, and a revealed button's toggled-on fill is the same
     brand-quiet the hover uses -- placed first, pressing it would show nothing. Only the fill is
     claimed, so the toggled border colour still reads while pressed. */
  [part='reveal-button']:where([data-revealed]):active {
    background: var(
      --lr-env-list-button-active-bg,
      ${activeFill('var(--lr-env-list-button-hover-bg, var(--lr-env-list-reveal-active-bg, var(--lr-color-brand-quiet)))')}
    );
  }
  [part='copy-button']:active {
    background: var(--lr-env-list-button-active-bg, ${activeFill('var(--lr-env-list-button-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='limit'] {
    margin: var(--lr-space-s) 0 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  ${forcedColorsPart("[part='reveal-button'][data-revealed]")}
  ${forcedColorsInteractiveOutline("[part='reveal-button']:not([data-revealed]), [part='copy-button']")}
  @media (forced-colors: active) {
    [part='reveal-button'][data-revealed]:hover,
    [part='reveal-button'][data-revealed]:active {
      background-color: Highlight;
      color: HighlightText;
    }
    [part='reveal-button'][data-revealed]:hover:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='reveal-button'][data-revealed]:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
