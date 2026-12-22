import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  /* The strip scrolls inside its own scroller, so it must be allowed to shrink below the width of
     its pills inside a flex or grid parent instead of widening that parent. */
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='base']:focus-visible {
    ${focusRing}
  }
  [part='node'],
  [part='relation'] {
    /* Both pill kinds share this rule and so share the minimum hit-area floor -- a terse relation
       or short node label would otherwise stay well under the 40px floor. The strip scrolls
       horizontally (<lr-scroller> in the render template), so the extra inline space scrolls
       rather than wrapping or squeezing a neighbour. Same direct-floor treatment as
       lr-code-block's/lr-json-viewer's text-bearing [part='copy-button']/[part='toggle'], not the
       split visible-label/hit-target pattern kept for pills genuinely out of horizontal room. */
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-size-2px) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    white-space: nowrap;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='relation'] {
    color: var(--lr-color-text-quiet);
    background: transparent;
    border-color: transparent;
  }
  [part='node']:focus-visible,
  [part='relation']:focus-visible {
    ${focusRing}
  }
  [part='node']:hover,
  [part='relation']:hover {
    background: var(--lr-path-strip-action-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='node']:active,
  [part='relation']:active {
    background: ${activeFill('var(--lr-path-strip-action-hover-bg, var(--lr-color-brand-quiet))')};
  }
  /* The quiet resting relation text would lose contrast on the tinted hover and press fills. */
  [part='relation']:hover,
  [part='relation']:active {
    color: var(--lr-color-text);
  }
  [part='arrow'] {
    display: inline-flex;
    align-items: center;
    margin-inline: var(--lr-size-2px);
    color: var(--lr-color-text-quiet);
  }
  [part='arrow'][data-reverse], :host(:dir(rtl)) [part='arrow'] { transform: scaleX(-1); }
  :host(:dir(rtl)) [part='arrow'][data-reverse] { transform: none; }
  .element-group {
    display: inline-flex;
    align-items: center;
  }
  [part='empty'],
  [part='limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='limit'] {
    margin: var(--lr-space-xs) 0 0;
  }
  ${forcedColorsInteractiveOutline("[part='node'], [part='relation']")}
`;
