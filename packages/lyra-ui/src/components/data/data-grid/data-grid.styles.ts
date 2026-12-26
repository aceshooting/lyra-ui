import { forcedColorsDivider, forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeTint, disabledControl, focusRingInset, focusRingOffset, focusRingOffsetInsetOffset, hoverTint, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { raiseWhileOverlayOpen } from '../../../internal/open-overlay-raise.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :where([part="search"], [part="filter-panel"] input[type="search"], [part~="header-cell"][data-sortable]:not([data-pin]), [part="resize-handle"], [part="page-size"]) { transition: var(--lr-transition-interactive); }
  @media (prefers-reduced-motion: reduce) {
    :where([part="search"], [part="filter-panel"] input[type="search"], [part~="header-cell"][data-sortable]:not([data-pin]), [part="resize-handle"], [part="page-size"]) { transition: none; }
  }
  :host {
    --_lr-data-grid-accent-color: var(--lr-color-brand);
    --_lr-data-grid-background-color: var(--lr-color-surface);
    --_lr-data-grid-border-color: var(--lr-color-border);
    /* Grid lines (the outer table edge, header/row/cell/footer separators and the toolbar/pager
       rules) are decorative, so they default to the subtle tier. Control boundaries (search,
       buttons, page-size) keep --border-color on the control tier. A --border-color override
       still recolours both unless --lr-data-grid-line-color is set. */
    --_lr-data-grid-line-color: var(--lr-color-border-subtle);
    --_lr-data-grid-border-radius: var(--lr-radius);
    --_lr-data-grid-border-width: var(--lr-border-width-thin);
    --_lr-data-grid-cell-padding: var(--lr-space-m);
    --_lr-data-grid-focus-ring: var(--lr-focus-ring-width) solid
      var(--lr-focus-ring-color);
    --_lr-data-grid-header-background: var(--lr-color-surface-raised);
    --_lr-data-grid-header-row-height: var(--_lr-data-grid-row-height);
    --_lr-data-grid-header-text-color: var(--lr-color-text);
    --_lr-data-grid-indent-size: var(--lr-size-1-25rem);
    --_lr-data-grid-max-height: var(--lr-size-30rem);
    --_lr-data-grid-row-size: var(--lr-size-3-5rem);
    --_lr-data-grid-row-height: max(
      var(--_lr-density-target-min, 0px),
      calc(max(var(--lr-table-row-min-height), var(--_lr-data-grid-row-size)) * var(--_lr-density-control, 1))
    );
    --_lr-data-grid-row-hover-background: ${hoverTint('var(--accent-color, var(--_lr-data-grid-accent-color))')};
    --_lr-data-grid-selected-background: var(--lr-color-brand-quiet);
    /* Shared hover/press fills of the toolbar, filter, pager and resize controls. */
    --_lr-data-grid-control-hover-fill: var(
      --lr-data-grid-control-hover-bg,
      ${hoverTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
    --_lr-data-grid-control-active-fill: var(
      --lr-data-grid-control-active-bg,
      ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
    --_lr-data-grid-stripe-background: var(--lr-color-surface-raised);
    --_lr-data-grid-text-color: var(--lr-color-text);
    --_lr-data-grid-transition-duration: var(--_lr-motion-duration, var(--transition-duration, var(--lr-duration-fast)));
    display: block;
    min-inline-size: 0;
    color: var(--text-color, var(--_lr-data-grid-text-color));
  }

  /* Wires the size density ladder into the values above; "m" is the :host block's own default and
     intentionally absent, so these rules override only the non-default tiers.

     Deliberately NOT the shared sizes stylesheet's --lr-form-control-height and
     --lr-form-control-padding-* tokens: tuned for single-line form controls, its "m" (2.5rem) sits
     BELOW this component's own "m" row-height (3.5rem), so borrowing it would make "l" (3rem)
     render shorter than the default row, inverting the ladder. Each tier below scales this
     component's own row-height/cell-padding baseline. */
  :host([size="xs"]) {
    --_lr-data-grid-cell-padding: var(--lr-space-xs);
    --_lr-data-grid-row-size: var(--lr-size-2rem);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-data-grid-cell-padding: var(--lr-space-s);
    --_lr-data-grid-row-size: var(--lr-size-2-5rem);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-data-grid-cell-padding: var(--lr-space-l);
    --_lr-data-grid-row-size: var(--lr-size-4rem);
  }
  :host([size="xl"]) {
    --_lr-data-grid-cell-padding: var(--lr-space-2xl);
    --_lr-data-grid-row-size: var(--lr-size-5rem);
  }

  [part="data-grid"] {
    position: relative;
    isolation: isolate;
    ${inlineSizeContainer}
    overflow: hidden;
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    border-radius: var(--border-radius, var(--lr-radius-container));
    background: var(--background-color, var(--_lr-data-grid-background-color));
  }

  :host([appearance="plain"]) [part="data-grid"] {
    border-color: transparent;
    border-radius: 0;
  }

  [part="toolbar"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    border-block-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
  }

  [part="tree-limit"],
  [part="row-limit"] {
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-start: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  [part="search-wrapper"] {
    display: flex;
    align-items: stretch;
    min-inline-size: min(var(--lr-size-20rem), 100%);
    flex: 1 1 var(--lr-size-12rem);
    gap: var(--lr-space-2xs);
  }

  [part="search"],
  [part="filter-panel"] input[type="search"] {
    box-sizing: border-box;
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--border-color, var(--_lr-data-grid-border-color));
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: var(--background-color, var(--_lr-data-grid-background-color));
    color: var(--text-color, var(--_lr-data-grid-text-color));
    font: inherit;
  }

  [part="search"]::placeholder,
  [part="filter-panel"] input[type="search"]::placeholder {
    color: var(--lr-color-text-quiet);
  }

  /* Search decorations are WebKit native chrome; reset unconditionally in both entry points so the
     component owns the control palette on Safari as well as Chromium. */
  [part="search"]::-webkit-search-cancel-button,
  [part="search"]::-webkit-search-decoration,
  [part="filter-panel"] input[type="search"]::-webkit-search-cancel-button,
  [part="filter-panel"] input[type="search"]::-webkit-search-decoration {
    appearance: none;
    -webkit-appearance: none;
    display: none;
  }

  /* Replaces the native ::-webkit-search-cancel-button suppressed above -- same "opt-out chrome
     needs a rendered replacement" contract lr-input's own [part='clear-button'] documents. */
  [part="search-clear"],
  [part="filter-panel-clear"] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconHitTarget}
    border: 0;
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: transparent;
    cursor: pointer;
    color: var(--text-color, var(--_lr-data-grid-text-color));
    padding: var(--lr-space-xs);
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  [part="search-clear"]:hover,
  [part="filter-panel-clear"]:hover {
    background: var(--_lr-data-grid-control-hover-fill);
  }
  /* Pressed-fill counterpart to the :hover rule above, reusing the same
     --lr-data-grid-control-active-bg/accent-color-mix pattern [part="search"]:active and
     the generic button:active rule below already establish in this file. */
  [part="search-clear"]:active,
  [part="filter-panel-clear"]:active {
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="search-clear"]:focus-visible,
  [part="filter-panel-clear"]:focus-visible {
    ${focusRingInset}
  }

  [part="search"]:hover,
  [part="filter-panel"] input[type="search"]:hover {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-hover-fill);
  }

  [part="search"]:active,
  [part="filter-panel"] input[type="search"]:active {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-active-fill);
  }

  [part="search"]:focus-visible,
  [part="filter-panel"] input[type="search"]:focus-visible,
  button:focus-visible,
  [part="resize-handle"]:focus-visible,
  [role="gridcell"]:focus-visible,
  [role="columnheader"]:focus-visible {
    outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
    ${focusRingOffset}
  }
  button:focus-visible,
  [part="resize-handle"]:focus-visible,
  [role="gridcell"]:focus-visible,
  [role="columnheader"]:focus-visible {
    ${focusRingOffsetInsetOffset}
  }

  button {
    box-sizing: border-box;
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s);
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--border-color, var(--_lr-data-grid-border-color));
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: var(--background-color, var(--_lr-data-grid-background-color));
    color: var(--text-color, var(--_lr-data-grid-text-color));
    font: inherit;
    cursor: pointer;
    transition: background-color
        var(--_lr-data-grid-transition-duration)
        var(--lr-easing-standard),
      border-color
        var(--_lr-data-grid-transition-duration)
        var(--lr-easing-standard);
  }

  :where(button:not(:disabled):not([part="retry-button"])):hover {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-hover-fill);
  }

  :where(button:not(:disabled):not([part="retry-button"])):active {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-active-fill);
  }

  button:disabled {
    ${disabledControl}
  }

  [part="column-menu"],
  [part="filter-panel"] {
    display: flex;
    flex: 1 1 100%;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part="filter-panel"] input[type="search"] {
    flex: 1 1 0;
    min-inline-size: 0;
  }
  /* The tracks do not grow for an open filter, so it takes a line of its own inside the cell. */
  :where([part~="header-cell"][data-filter-open]) {
    flex-wrap: wrap;
  }

  [part~="column-menu-button"],
  [part~="filter-button"] {
    ${iconHitTarget}
  }

  [part="table"] {
    display: block;
    min-inline-size: 100%;
  }

  [part="header"] {
    position: sticky;
    inset-block-start: 0;
    z-index: var(--lr-layer-dropdown);
    display: grid;
    grid-template-columns: var(--data-grid-columns);
    min-inline-size: var(--data-grid-min-inline-size);
    min-block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--header-row-height, var(--_lr-data-grid-header-row-height)));
    border-block-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    background: var(
      --header-background,
      var(--_lr-data-grid-header-background)
    );
    color: var(--header-text-color, var(--_lr-data-grid-header-text-color));
  }

  [part~="header-cell"],
  [part~="cell"],
  [part~="footer-cell"] {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    min-inline-size: 0;
    padding: var(--cell-padding, var(--_lr-data-grid-cell-padding));
    border-inline-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    overflow: hidden;
    text-align: start;
  }
  /* The frame draws the grid's inline-end edge, so the last column's divider would double it. */
  :where([part~="header-cell"], [part~="cell"], [part~="footer-cell"]):last-child {
    border-inline-end-width: 0;
  }

  [part~="header-cell"] {
    position: relative;
    gap: var(--lr-space-xs);
    min-block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--header-row-height, var(--_lr-data-grid-header-row-height)));
    font-weight: var(--lr-font-weight-semibold);
    cursor: default;
    user-select: none;
  }

  [part~="header-cell"][data-sortable] {
    cursor: pointer;
  }

  [part~="header-cell"][data-sortable]:hover {
    background: var(
      --lr-data-grid-sortable-header-hover-bg,
      ${hoverTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
  }

  [part~="header-cell"][data-sortable]:active {
    background: var(
      --lr-data-grid-sortable-header-active-bg,
      ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
  }

  /* A pinned header cell must stay opaque so scrolled columns do not show through: the hover and
     press tints layer over the opaque header fill instead of replacing it. */
  [part="header"] > [part~="header-cell"][data-sortable][data-pin]:hover {
    background:
      linear-gradient(var(
          --lr-data-grid-sortable-header-hover-bg,
          ${hoverTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
        ), var(
          --lr-data-grid-sortable-header-hover-bg,
          ${hoverTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
        )),
      var(--header-background, var(--_lr-data-grid-header-background));
  }

  [part="header"] > [part~="header-cell"][data-sortable][data-pin]:active {
    background:
      linear-gradient(var(
          --lr-data-grid-sortable-header-active-bg,
          ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
        ), var(
          --lr-data-grid-sortable-header-active-bg,
          ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
        )),
      var(--header-background, var(--_lr-data-grid-header-background));
  }

  [part="body"] {
    position: relative;
    ${iconHitTarget}
    max-block-size: var(--max-height, var(--_lr-data-grid-max-height));
    overflow: auto;
    /* Stable row keys own scroll anchoring while virtual spacers change. Native anchoring
       otherwise adjusts the same offset again and can oscillate at row boundaries. */
    overflow-anchor: none;
    overscroll-behavior: contain;
  }

  /* Keep the full column extent while keyed rows leave and enter the window. Without a
     persistent box, removing the old rows can clamp the native inline scroll offset to zero. */
  [part="body"]:where(.column-windowed)::before {
    content: '';
    display: grid;
    grid-template-columns: var(--data-grid-columns);
    min-inline-size: var(--data-grid-min-inline-size);
    block-size: 0;
  }

  .virtual-pool-layer {
    display: contents;
  }

  .virtual-sizer {
    display: grid;
    grid-template-columns: var(--data-grid-columns);
    min-inline-size: var(--data-grid-min-inline-size);
    inline-size: 100%;
    pointer-events: none;
  }

  [part~="row"][data-virtual-pooled],
  [part="group-row"][data-virtual-pooled],
  .virtual-detail-pair {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    min-inline-size: max(100%, var(--data-grid-min-inline-size));
  }

  .virtual-detail-pair > [part~="row"] {
    min-inline-size: max(100%, var(--data-grid-min-inline-size));
  }

  [part~="row"],
  [part="group-row"],
  [part="footer-row"] {
    display: grid;
    grid-template-columns: var(--data-grid-columns);
    min-inline-size: var(--data-grid-min-inline-size);
    min-block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--row-height, var(--_lr-data-grid-row-height)));
    border-block-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    background: var(--background-color, var(--_lr-data-grid-background-color));
    transition: background-color
      var(--_lr-data-grid-transition-duration)
      var(--lr-easing-standard);
  }

  [part~="row"],
  [part="group-row"] {
    contain: layout style paint;
  }

  /* Fixed-height virtualized rows without expanded detail isolate size as well so single-cell or
     scroll updates cannot invalidate sibling rows. */
  [part~="row"][data-fixed-height] {
    inline-size: max(100%, var(--data-grid-min-inline-size));
    block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--row-height, var(--_lr-data-grid-row-height)));
    contain: strict;
  }

  /* Absolute cell layout bypasses per-row CSS Grid track resolution on fixed-width fast-pool rows. */
  [part~="row"][data-pool-abs] {
    display: block;
  }

  [part~="row"][data-pool-abs] > [part~="cell"] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    min-block-size: 0;
  }

  [part~="row"][data-pool-abs][data-has-selection] > [part~="cell"]:not([data-selection-cell]) {
    inset-inline-start: var(--lr-icon-button-size);
  }

  [part~="row"][data-pool-abs] > [part~="cell"][data-selection-cell] {
    inline-size: var(--lr-icon-button-size);
  }

  /* Horizontally recycled fast-pool cells preserve the true trailing column divider regardless of DOM order. */
  [part~="row"][data-pool-fast] > [part~="cell"]:last-child:not([data-last-col]) {
    border-inline-end-width: var(--border-width, var(--_lr-data-grid-border-width));
  }

  [part~="row"][data-pool-fast] > [part~="cell"][data-last-col] {
    border-inline-end-width: 0;
  }

  /* Each body-row state writes its fill to a private variable as well as painting it, so pinned
     (sticky) cells can layer the same fill over an opaque base instead of inheriting a translucent
     one that lets horizontally scrolled cells show through. */
  :host([striped]) [part~="row"]:not([data-virtual-pooled]):not([data-in-detail-pair]):nth-of-type(even),
  :host([striped]) [part~="row"][data-stripe] {
    --_lr-data-grid-row-fill: var(
      --stripe-background,
      var(--_lr-data-grid-stripe-background)
    );
    background: var(--_lr-data-grid-row-fill);
  }

  [part~="row"][aria-selected="true"] {
    --_lr-data-grid-row-fill: var(
      --selected-background,
      var(--_lr-data-grid-selected-background)
    );
    background: var(--_lr-data-grid-row-fill);
  }

  /* MUST stay after the selected-row rule above: both are (0,2,0), so source order alone decides.
     The selected row is the one a user is most likely to hover next, so placing this first would
     leave the commonest hover in a selectable grid with no feedback. */
  [part~="row"]:hover {
    --_lr-data-grid-row-fill: var(
      --row-hover-background,
      var(--_lr-data-grid-row-hover-background)
    );
    background: var(--_lr-data-grid-row-fill);
  }

  /* MUST stay after the selected-row rule above: both are (0,2,0), so source order alone decides.
     The selected row is the one a user presses to DEselect, so placing this first would leave the
     commonest press in a selectable grid with no feedback. */
  [part~="row"]:active {
    --_lr-data-grid-row-fill: var(
      --lr-data-grid-row-active-bg,
      ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
    background: var(--_lr-data-grid-row-fill);
  }

  [part~="cell"] {
    min-block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--row-height, var(--_lr-data-grid-row-height)));
    color: var(--lr-data-grid-cell-color, inherit);
    contain: layout style paint;
  }

  /* The row has the height, its divider included; the cells fill it. */
  [part~="row"]:not([data-fixed-height]) > [part~="cell"] {
    min-block-size: 0;
  }

  [part~="row"][data-fixed-height] > [part~="cell"] {
    contain: strict;
  }

  [part~="row"][data-fixed-height] > [part~="cell"]:not([data-selection-cell]):not([data-pin]) {
    display: block;
    align-content: center;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Open overlays inside a row or cell relax paint containment so popovers are not clipped. */
  [part~="row"]:not([data-fixed-height]):has([open]),
  [part~="row"]:not([data-fixed-height]) > [part~="cell"]:has([open]) {
    contain: layout style;
  }

  /* Names the row's selection control; generates no box of its own. */
  .row-label {
    display: contents;
  }

  /* Formatter and row-detail content renders inside this shadow root, where page styles and
     ::part() cannot reach a nested anchor. :where() keeps the nested selector low-specificity so
     a formatter's inline colour still wins. */
  [part~="cell"] a:where(:any-link),
  [part="row-detail"] a:where(:any-link) {
    color: var(--lr-data-grid-cell-link-color, var(--lr-color-brand));
  }

  [part~="cell"] a:where(:any-link):hover,
  [part~="cell"] a:where(:any-link):focus-visible,
  [part~="cell"] a:where(:any-link):active,
  [part="row-detail"] a:where(:any-link):hover,
  [part="row-detail"] a:where(:any-link):focus-visible,
  [part="row-detail"] a:where(:any-link):active {
    color: var(
      --lr-data-grid-cell-link-hover-color,
      var(--lr-data-grid-cell-link-color, var(--lr-color-brand))
    );
    text-decoration-thickness: var(--lr-border-width-medium);
  }

  [part~="cell"][data-align="center"],
  [part~="header-cell"][data-align="center"],
  [part~="footer-cell"][data-align="center"] {
    justify-content: center;
    text-align: center;
  }

  [part~="cell"][data-align="start"],
  [part~="header-cell"][data-align="start"],
  [part~="footer-cell"][data-align="start"] {
    justify-content: flex-start;
    text-align: start;
  }

  [part~="cell"][data-align="end"],
  [part~="header-cell"][data-align="end"],
  [part~="footer-cell"][data-align="end"] {
    justify-content: flex-end;
    text-align: end;
  }

  [part~="cell"][data-align="left"],
  [part~="header-cell"][data-align="left"],
  [part~="footer-cell"][data-align="left"] {
    justify-content: flex-start;
    /* policy-allow(physical-css): data-align="left" is an explicit physical alignment that stays left under RTL. */
    text-align: left;
  }

  [part~="cell"][data-align="right"],
  [part~="header-cell"][data-align="right"],
  [part~="footer-cell"][data-align="right"] {
    justify-content: flex-end;
    /* policy-allow(physical-css): data-align="right" is an explicit physical alignment that stays right under RTL. */
    text-align: right;
  }

  /* Physical sides remain physical in RTL, countering flex-row reversal. */
  :host(:dir(rtl)) [part~="cell"][data-align="left"],
  :host(:dir(rtl)) [part~="header-cell"][data-align="left"],
  :host(:dir(rtl)) [part~="footer-cell"][data-align="left"] {
    justify-content: flex-end;
  }

  :host(:dir(rtl)) [part~="cell"][data-align="right"],
  :host(:dir(rtl)) [part~="header-cell"][data-align="right"],
  :host(:dir(rtl)) [part~="footer-cell"][data-align="right"] {
    justify-content: flex-start;
  }

  /* Resolve logical start/end against the grid's direction, even for text that sets its own dir. */
  :host(:dir(ltr)) [part~="cell"][data-align="start"],
  :host(:dir(ltr)) [part~="header-cell"][data-align="start"],
  :host(:dir(ltr)) [part~="footer-cell"][data-align="start"] {
    text-align: left;
  }

  :host(:dir(ltr)) [part~="cell"][data-align="end"],
  :host(:dir(ltr)) [part~="header-cell"][data-align="end"],
  :host(:dir(ltr)) [part~="footer-cell"][data-align="end"] {
    text-align: right;
  }

  :host(:dir(rtl)) [part~="cell"][data-align="start"],
  :host(:dir(rtl)) [part~="header-cell"][data-align="start"],
  :host(:dir(rtl)) [part~="footer-cell"][data-align="start"] {
    text-align: right;
  }

  :host(:dir(rtl)) [part~="cell"][data-align="end"],
  :host(:dir(rtl)) [part~="header-cell"][data-align="end"],
  :host(:dir(rtl)) [part~="footer-cell"][data-align="end"] {
    text-align: left;
  }

  [data-pin="left"] {
    position: sticky;
    inset-inline-start: var(--pin-offset, 0);
    z-index: var(--lr-layer-content);
    background: inherit;
  }

  [data-pin="right"] {
    position: sticky;
    inset-inline-end: var(--pin-offset, 0);
    z-index: var(--lr-layer-content);
    background: inherit;
  }

  /* A sticky cell is its own stacking context, so a row-level overlay inside one (a per-row actions
     menu) would be covered by the next row's pinned cell; the cell holding an open overlay rises to
     the popover layer, and one with focus inside rises a step. After the pin z-index on purpose. */
  ${raiseWhileOverlayOpen('[data-pin]', 'var(--lr-layer-popover)', 'calc(var(--lr-layer-content) + 1)')}

  /* Body-row pins: the row's own fill over the opaque grid background (see the row-state rules). */
  [part~="row"] > [data-pin] {
    background:
      linear-gradient(var(--_lr-data-grid-row-fill, transparent), var(--_lr-data-grid-row-fill, transparent)),
      var(--background-color, var(--_lr-data-grid-background-color));
  }

  /* The body is the only scrollport. A vertical scrollbar reduces its logical inline-end edge,
     while header/footer pins otherwise resolve against the clipped outer grid. Mirror that gutter
     only for those outer end pins so start pins and body pins retain their native sticky edge. */
  [part="header"] > [data-pin="right"],
  [part="footer-row"] > [data-pin="right"] {
    inset-inline-end: calc(
      var(--pin-offset, 0px) + var(--data-grid-body-inline-end-gutter, 0px)
    );
  }

  /* Header/footer live outside the sole scrollport. Only ordinary tracks mirror its physical
     offset; pinned tracks keep their sticky logical inset against the clipped grid viewport. */
  [part="header"] > :not([data-pin]),
  [part="footer-row"] > :not([data-pin]) {
    translate: var(--data-grid-scroll-translation, 0) 0;
  }

  [part="pin-indicator"] {
    position: absolute;
    inset-block: 0;
    inline-size: var(--border-width, var(--_lr-data-grid-border-width));
    background: var(--accent-color, var(--_lr-data-grid-accent-color));
    pointer-events: none;
  }

  [data-pin="left"] [part="pin-indicator"] {
    inset-inline-end: 0;
  }

  [data-pin="right"] [part="pin-indicator"] {
    inset-inline-start: 0;
  }

  [part="resize-handle"] {
    position: absolute;
    inset-block: 0;
    inset-inline-end: calc(var(--lr-space-xs) * -1);
    inline-size: var(--lr-space-l);
    ${iconHitTarget}
    cursor: col-resize;
    touch-action: none;
  }

  [part="resize-handle"]:hover:not(:where([data-resizing])) {
    background: var(--_lr-data-grid-control-hover-fill);
  }

  [part="resize-handle"]:active,
  [part="resize-handle"]:where([data-resizing]) {
    background: var(--_lr-data-grid-control-active-fill);
  }

  [part="sort-indicator"],
  [part="sort-number"],
  [part="group-count"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  [part="sort-indicator"] {
    display: inline-flex;
    transition: transform
      var(--_lr-data-grid-transition-duration)
      var(--lr-easing-standard);
  }

  [part="sort-indicator"][data-direction="ascending"] {
    transform: rotate(-90deg);
  }

  [part="sort-indicator"][data-direction="descending"] {
    transform: rotate(90deg);
  }

  [part="expand-button"] {
    display: inline-flex;
    margin-inline-start: calc(
      var(--depth, 0) * var(--indent-size, var(--_lr-data-grid-indent-size))
    );
    ${iconCentring}
  }

  [part="expand-button"] > span {
    display: inline-flex;
    transform: rotate(0deg);
    transition: transform
      var(--_lr-data-grid-transition-duration)
      var(--lr-easing-standard);
  }

  [part="expand-button"] > span[data-expanded="true"] {
    transform: rotate(90deg);
  }

  :host(:dir(rtl)) [part="expand-button"] > span {
    transform: rotate(180deg);
  }

  :host(:dir(rtl)) [part="expand-button"] > span[data-expanded="true"] {
    transform: rotate(90deg);
  }

  [part="row-detail"] {
    padding: var(--cell-padding, var(--_lr-data-grid-cell-padding));
    border-block-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    background: var(--lr-color-surface-raised);
  }

  [part="group-row"] {
    font-weight: var(--lr-font-weight-semibold);
  }

  [part="group-value"] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-s);
    grid-column: 1 / -1;
    padding: var(--cell-padding, var(--_lr-data-grid-cell-padding));
  }

  [part="footer"] {
    position: sticky;
    inset-block-end: 0;
    z-index: var(--lr-layer-dropdown);
    background: var(
      --header-background,
      var(--_lr-data-grid-header-background)
    );
  }

  [part="footer-row"] {
    border-block-start: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    border-block-end: 0;
    font-weight: var(--lr-font-weight-semibold);
  }

  [part="empty"],
  [part="no-results"] {
    padding: var(--lr-space-2xl);
    text-align: center;
    color: var(--lr-color-text-quiet);
  }

  [part="loading-overlay"] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-popover);
    display: grid;
    place-items: center;
    min-block-size: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--row-height, var(--_lr-data-grid-row-height)));
    padding: var(--lr-space-l);
    background: var(--background-color, var(--_lr-data-grid-background-color));
    opacity: var(--lr-opacity-muted);
  }

  [part="pager"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s);
    border-block-start: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
  }

  .page-size-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  [part="page-size"] {
    min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--border-color, var(--_lr-data-grid-border-color));
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: var(--background-color, var(--_lr-data-grid-background-color));
    color: var(--text-color, var(--_lr-data-grid-text-color));
    font: inherit;
    appearance: none;
    -webkit-appearance: none;
    cursor: pointer;
  }

  [part="page-size"] option {
    background: var(--background-color, var(--_lr-data-grid-background-color));
    color: var(--text-color, var(--_lr-data-grid-text-color));
  }

  [part="page-size"]:hover {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-hover-fill);
  }

  [part="page-size"]:active {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(
      --lr-data-grid-page-size-active-bg,
      ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
    );
  }

  [part="page-size"]:focus-visible {
    outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
    ${focusRingOffset}
  }

  .page-size-chevron {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    display: inline-flex;
    color: var(--lr-color-text-quiet);
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }

  .page-size-chevron svg {
    transform: rotate(90deg);
  }

  /* Pointer coordinates are physical, so the preview is anchored to the physical top-left corner
     and moved with a translate computed from them, under either direction. */
  [part="drag-ghost"] {
    position: absolute;
    inset: 0 auto auto 0;
    z-index: var(--lr-layer-toast);
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    padding: var(--lr-space-s);
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--accent-color, var(--_lr-data-grid-accent-color));
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: var(--background-color, var(--_lr-data-grid-background-color));
  }

  @container ${compactContainerQuery} {
    [part="toolbar"] {
      align-items: stretch;
      flex-direction: column;
    }

    /* The stacked toolbar is a column, so the wrapper's row-direction flex basis would become its
       height; the input keeps filling the wrapper's inline axis beside its clear button. */
    [part="search-wrapper"] {
      flex: 0 1 auto;
      min-inline-size: 0;
    }

    [part="pager"] {
      justify-content: center;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button,
    [part~="row"],
    [part="group-row"],
    [part="footer-row"],
    [part="sort-indicator"],
    [part="expand-button"] > span {
      transition: none !important;
    }
  }
  @media (forced-colors: active) {
    [part="pin-indicator"] { border-inline-start: var(--lr-border-width-thin) solid ButtonText; }
    [part~="row"][aria-selected="true"] {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  ${forcedColorsDivider('', "[part='resize-handle']:is(:hover, :focus-visible, :active, [data-resizing])")}
  ${forcedColorsInteractiveOutline(
    'button:not(:disabled):not([part="retry-button"]), [part="search-clear"], [part="filter-panel-clear"], [part~="header-cell"][data-sortable], [part="page-size"]',
  )}
  ${formControlTouchFontFloor(css`[part="search"], [part="filter-panel"] input[type="search"], [part="page-size"]`)}
`;
