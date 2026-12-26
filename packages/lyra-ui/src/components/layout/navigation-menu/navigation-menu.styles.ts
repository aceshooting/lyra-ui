import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';

export const styles: CSSResultGroup = [css`
  /* A flex-row header allocates the menu its remaining space instead of its content size: a
     content-sized collapsed menu shrinks to its toggle and can never measure wider than the
     breakpoint again. Outside a flex parent the declaration is inert. */
  :host {
    display: block;
    flex: 1 1 0%;
    min-inline-size: 0;
  }

  [part='base'] {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    min-inline-size: 0;
    --_lr-glass-surface-fill: var(--lr-color-surface);
    --_lr-glass-surface-resting-fill: transparent;
  }

  [part='base']:where([data-actions]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'items actions';
    align-items: center;
    column-gap: var(--lr-navigation-menu-gap, var(--lr-space-xs));
  }
  [part='base']:where([data-collapsed]) {
    display: flex;
    flex-flow: row wrap;
    align-items: center;
    justify-content: var(--lr-navigation-menu-collapsed-justify, space-between);
    column-gap: var(--lr-navigation-menu-gap, var(--lr-space-xs));
  }
  [part='base']:where([data-collapsed]) > [part~='list']:where(:not([hidden], [data-measure])) {
    order: 1;
    flex: none;
    inline-size: 100%;
  }
  [part='actions'] {
    grid-area: actions;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    justify-self: end;
    margin-inline-start: auto;
    gap: var(--lr-navigation-menu-gap, var(--lr-space-xs));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='base']:where([data-actions][data-collapsed]) > [part='actions']:where(:not([data-measure])) {
    margin-inline-start: 0;
    inline-size: var(--lr-navigation-menu-collapsed-actions-inline-size, auto);
  }
  [part='actions'][hidden] { display: none; }
  [part='actions'][data-measure] {
    position: absolute;
    grid-area: auto;
    /* Read the inter-group gap as a used length against the full inline allocation. */
    inset-inline-start: var(--lr-navigation-menu-gap, var(--lr-space-xs));
    inline-size: max-content;
    max-inline-size: none;
    flex-wrap: nowrap;
  }

  [part~='list'] {
    grid-area: items;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: var(--lr-navigation-menu-gap, var(--lr-space-xs));
    min-inline-size: 0;
    margin: 0;
    padding: 0;
  }

  [part~='list']:where([data-layout='stacked']) {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    gap: var(--lr-navigation-menu-collapsed-gap, var(--lr-navigation-menu-gap, var(--lr-space-xs)));
    padding: var(--lr-navigation-menu-collapsed-padding, 0);
    background: var(--lr-navigation-menu-collapsed-bg, transparent);
    border: var(--lr-navigation-menu-collapsed-border, none);
    border-radius: var(--lr-navigation-menu-collapsed-radius, 0);
  }

  [part~='list'][hidden] {
    display: none;
  }

  /* An automatic breakpoint keeps the hidden collapsed list laid out as an invisible one-row probe,
     so a later change to the items' natural size (a stylesheet, token or icon that settles after
     the first measurement) still resizes the observed items. Anchored to the end edges, its
     overflow runs toward the start edges, which never become scrollable. */
  [part~='list'][hidden][data-auto] {
    position: absolute;
    inset-block-end: 0;
    inset-inline-end: 0;
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    inline-size: max-content;
    max-inline-size: none;
    visibility: hidden;
    pointer-events: none;
  }

  /* One synchronous measurement of the one-row natural size for an automatic breakpoint, removed
     before paint. The margin carries the expand hysteresis so the token resolves live. */
  [part~='list'][data-measure] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    inline-size: max-content;
    max-inline-size: none;
    margin-inline-end: var(--lr-navigation-menu-auto-collapse-margin, var(--lr-space-m));
    visibility: hidden;
    pointer-events: none;
  }

  [part='toggle'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    align-self: flex-start;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    ${iconHitTarget}
    margin: 0;
    padding-block: var(--lr-navigation-menu-toggle-padding-block, 0);
    padding-inline: var(--lr-navigation-menu-toggle-padding-inline, var(--lr-space-m));
    border: var(--lr-navigation-menu-toggle-border, 0);
    border-radius: var(--lr-navigation-menu-toggle-radius, var(--lr-radius));
    background: var(--lr-navigation-menu-toggle-bg, transparent);
    color: var(--lr-navigation-menu-toggle-color, var(--lr-color-text));
    font: inherit;
    font-size: var(--lr-navigation-menu-toggle-font-size, inherit);
    font-weight: var(--lr-navigation-menu-toggle-font-weight, var(--lr-font-weight-medium));
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='toggle']:where(:hover) {
    background: var(--lr-navigation-menu-toggle-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-navigation-menu-toggle-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }

  [part='toggle']:where(:active) {
    background: var(--lr-navigation-menu-toggle-active-bg, ${activeFill('var(--lr-navigation-menu-toggle-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-navigation-menu-toggle-active-color, var(--lr-color-text));
  }

  [part='toggle']:where(:focus-visible) {
    ${focusRingShorthand}
  }

  [part='toggle-icon'] {
    display: inline-flex;
    align-items: center;
    flex: none;
  }

  /* Decorative. Geometry comes from the open trigger's measured rect through private properties
     written on the element itself. */
  [part='indicator'] {
    position: absolute;
    inset-inline-start: var(--_lr-navigation-menu-indicator-start, 0);
    inset-block-start: var(--_lr-navigation-menu-indicator-top, 100%);
    inline-size: var(--_lr-navigation-menu-indicator-size, 0);
    block-size: var(--lr-navigation-menu-indicator-size, var(--lr-size-0-375rem));
    display: flex;
    align-items: flex-end;
    justify-content: center;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
    z-index: var(--lr-layer-dropdown);
    transition:
      inset-inline-start var(--lr-transition-base),
      inline-size var(--lr-transition-base),
      opacity var(--lr-transition-base);
  }

  [part='indicator']:where([data-visible]) {
    opacity: 1;
  }

  [part='indicator-arrow'] {
    position: relative;
    inset-block-start: 60%;
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    rotate: 45deg;
    border-start-start-radius: var(--lr-radius);
    background: var(
      --lr-navigation-menu-indicator-color,
      var(--lr-overlay-border, var(--lr-color-border-subtle))
    );
    box-shadow: var(--lr-shadow-s);
  }

  /* The rotation is physical while the rounded corner is logical: mirror the turn so the rounded
     start-start corner still becomes the visible tip under right-to-left text. */
  :host(:dir(rtl)) [part='indicator-arrow'] {
    rotate: -45deg;
  }

  @media (forced-colors: active) {
    [part='indicator-arrow'] {
      background: CanvasText;
    }
  }
  ${forcedColorsInteractiveOutline('[part="toggle"]')}
`, ...glassSurfaceSheet];
