import { forcedColorsDivider, forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeTint, disabledControl, focusRingOffset, focusRingOffsetInsetOffset, hoverTint, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, unsafeCSS, type CSSResult } from 'lit';
import { raiseWhileOverlayOpen } from '../../../internal/open-overlay-raise.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

// Rows and cells are many, so they resolve these values where they use them: a token set through
// ::part() counts there without a private value declared on each of them.
const lineWidth = css`var(--border-width, var(--_lr-data-grid-border-width))`;
const line = css`${lineWidth} solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)))`;
const height = (value: CSSResult): CSSResult => css`max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), ${value})`;
const rowHeight = height(css`var(--row-height, var(--_lr-data-grid-row-height))`);
const controlBorder = css`${lineWidth} solid var(--border-color, var(--_lr-data-grid-border-color))`;
const radius = css`var(--border-radius, var(--_lr-data-grid-border-radius))`;
const surface = css`var(--background-color, var(--_lr-data-grid-background-color))`;
const ink = css`var(--text-color, var(--_lr-data-grid-text-color))`;
const accent = 'var(--accent-color, var(--_lr-data-grid-accent-color))';
const accentColor = unsafeCSS(accent);
const sortableHover = css`var(--lr-data-grid-sortable-header-hover-bg, ${hoverTint(accent)})`;
const sortableActive = css`var(--lr-data-grid-sortable-header-active-bg, ${activeTint(accent)})`;
const headerBackground = css`var(--header-background, var(--_lr-data-grid-header-background))`;
const duration = css`var(--_lr-motion-duration, var(--transition-duration, var(--lr-duration-fast)))`;
const headerHeight = height(css`var(--header-row-height, var(--_lr-data-grid-header-row-height))`);

export const styles = css`
  :where([part~="header-cell"][data-sortable]:not([data-pin]), [part="resize-handle"]) { transition: var(--_lr-motion-animation, var(--lr-transition-interactive)); }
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
    --_lr-data-grid-selected-background: var(--lr-color-brand-quiet);
    --_lr-data-grid-stripe-background: var(--lr-color-surface-raised);
    --_lr-data-grid-text-color: var(--lr-color-text);
    /* A grid inside a cell or row detail does not take the fill of the outer row. */
    --_lr-data-grid-row-fill: initial;
    /* The viewport computes the position of every virtual row from the height on the host, so these
       rows take it from here and never from a value set on one part. */
    --_lr-dg-virtual-row-h: ${rowHeight};
    display: block;
    min-inline-size: 0;
    color: var(--_lr-dg-text);
  }
  /* On these parts too, so a token set through ::part() counts there. Rows, cells and the buttons in
     them are many: they inherit the values, and read the public token themselves where it matters. */
  :host,
  [part="data-grid"],
  [part="toolbar"],
  [part="header"],
  [part="footer"],
  [part="pager"],
  [part="filter-panel"],
  [part="row-detail"],
  [part="loading-overlay"],
  [part="drag-ghost"],
  [part="search"],
  [part="search-clear"],
  [part="filter-panel-clear"],
  [part="page-size"],
  [part~="cell-editor"] {
    --_lr-dg-accent: var(--accent-color, var(--_lr-data-grid-accent-color));
    --_lr-dg-bg: var(--background-color, var(--_lr-data-grid-background-color));
    --_lr-dg-border-color: var(--border-color, var(--_lr-data-grid-border-color));
    --_lr-dg-border-w: var(--border-width, var(--_lr-data-grid-border-width));
    --_lr-dg-line: var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
    --_lr-dg-border: var(--_lr-dg-border-w) solid var(--_lr-dg-line);
    --_lr-dg-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    --_lr-dg-focus: var(--focus-ring, var(--_lr-data-grid-focus-ring));
    --_lr-dg-header-bg: var(--header-background, var(--_lr-data-grid-header-background));
    --_lr-dg-text: var(--text-color, var(--_lr-data-grid-text-color));
    --_lr-dg-row-h: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--row-height, var(--_lr-data-grid-row-height)));
    --_lr-dg-header-h: max(var(--lr-size-24px), var(--_lr-density-target-min, 0px), var(--header-row-height, var(--_lr-data-grid-header-row-height)));
  }
  /* Shared hover/press fills of the toolbar, filter, pager, editor and resize controls, on the
     controls too, so a token set through ::part() counts there. */
  :host,
  :where(button, input, select, textarea, [part="resize-handle"]) {
    --_lr-data-grid-control-hover-fill: var(--lr-data-grid-control-hover-bg, ${hoverTint(accent)});
    --_lr-data-grid-control-active-fill: var(--lr-data-grid-control-active-bg, ${activeTint(accent)});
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
    border: var(--_lr-dg-border);
    border-radius: var(--border-radius, var(--lr-radius-container));
    background: var(--_lr-dg-bg);
  }

  :host([frame="plain"]) [part="data-grid"] {
    border-color: transparent;
    border-radius: 0;
  }

  [part="load-error"] {
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-start: ${line};
  }
  [part="paste-limit"],
  [part="tree-limit"],
  [part="row-limit"] {
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-start: ${line};
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  button:focus-visible,
  [part="resize-handle"]:focus-visible,
  [role="gridcell"]:focus-visible,
  [role="columnheader"]:focus-visible {
    outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
    ${focusRingOffset}
    ${focusRingOffsetInsetOffset}
  }

  button {
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s);
    border: ${controlBorder};
    border-radius: ${radius};
    background: ${surface};
    color: ${ink};
    font: inherit;
    cursor: pointer;
    transition: var(
      --_lr-motion-animation,
      background-color ${duration} var(--lr-easing-standard),
      border-color ${duration} var(--lr-easing-standard)
    );
  }

  :where(button:not(:disabled):not([part="retry-button"])):hover {
    border-color: ${accentColor};
    background: var(--_lr-data-grid-control-hover-fill);
  }

  :where(button:not(:disabled):not([part="retry-button"])):active {
    border-color: ${accentColor};
    background: var(--_lr-data-grid-control-active-fill);
  }

  button:disabled {
    ${disabledControl}
  }

  [part~="filter-button"] {
    display: inline-flex;
    ${iconHitTarget}
    ${iconCentring}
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
    min-block-size: var(--_lr-dg-header-h);
    border-block-end: var(--_lr-dg-border);
    background: var(--_lr-dg-header-bg);
    color: var(--header-text-color, var(--_lr-data-grid-header-text-color));
  }

  [part~="header-cell"],
  [part~="cell"],
  [part~="footer-cell"] {
    display: flex;
    align-items: center;
    min-inline-size: 0;
    padding: var(--cell-padding, var(--_lr-data-grid-cell-padding));
    border-inline-end: ${line};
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
    min-block-size: ${headerHeight};
    font-weight: var(--lr-font-weight-semibold);
    cursor: default;
    user-select: none;
  }

  /* A word wider than the column is cut, not pushed over the controls behind it. */
  .header-label {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  [part~="header-cell"] > :where(button, [part^="sort-"]) {
    flex: none;
  }

  [part~="header-cell"][data-sortable] {
    cursor: pointer;
  }

  [part~="header-cell"][data-sortable]:hover {
    background: ${sortableHover};
  }

  [part~="header-cell"][data-sortable]:active {
    background: ${sortableActive};
  }

  /* A pinned header cell must stay opaque so scrolled columns do not show through: the hover and
     press tints layer over the opaque header fill instead of replacing it. */
  [part="header"] > [part~="header-cell"][data-sortable][data-pin]:hover {
    background:
      linear-gradient(${sortableHover}, ${sortableHover}),
      ${headerBackground};
  }

  [part="header"] > [part~="header-cell"][data-sortable][data-pin]:active {
    background:
      linear-gradient(${sortableActive}, ${sortableActive}),
      ${headerBackground};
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
    /* One layer for the scrolled content, so inline scrolling moves it instead of repainting it. */
    will-change: scroll-position;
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
    min-block-size: ${rowHeight};
    border-block-end: ${line};
    background: var(--background-color, var(--_lr-data-grid-background-color));
    transition: var(
      --_lr-motion-animation,
      background-color ${duration} var(--lr-easing-standard)
    );
  }

  [part~="row"],
  [part="group-row"] {
    contain: layout style paint;
  }

  :is([part~="row"], [part="group-row"])[data-virtual-pooled] {
    min-block-size: var(--_lr-dg-virtual-row-h);
  }

  [part~="row"][data-fixed-height] {
    inline-size: max(100%, var(--data-grid-min-inline-size));
    block-size: var(--_lr-dg-virtual-row-h);
  }

  /* Absolute cell layout bypasses per-row CSS Grid track resolution on fixed-width fast-pool rows.
     These rows isolate size as well, so single-cell or scroll updates cannot invalidate sibling rows.
     Rows with pinned cells do not: in Firefox a press would reach the cell scrolled under the pin. */
  [part~="row"][data-pool-abs] {
    display: block;
    contain: strict;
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

  /* Recycled cells are out of column order; automatic placement would wrap them into a second, clipped line. */
  [part~="row"][data-pool-fast] > [part~="cell"] {
    grid-row: 1;
  }

  /* Horizontally recycled fast-pool cells preserve the true trailing column divider regardless of DOM order. */
  [part~="row"][data-pool-fast] > [part~="cell"]:last-child:not([data-last-col]) {
    border-inline-end-width: ${lineWidth};
  }

  [part~="row"][data-pool-fast] > [part~="cell"][data-last-col] {
    border-inline-end-width: 0;
  }

  /* The stripe leaves out the rows in a state: its selector is stronger than theirs.
     Each body-row state writes its fill to a private variable as well as painting it, so pinned
     (sticky) cells can layer the same fill over an opaque base instead of inheriting a translucent
     one that lets horizontally scrolled cells show through. */
  :host([striped]) [part~="row"]:is([data-stripe], :nth-of-type(even):not([data-virtual-pooled], [data-in-detail-pair])):not([aria-selected="true"], :hover, :active) {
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
      ${hoverTint(accent)}
    );
    background: var(--_lr-data-grid-row-fill);
  }

  /* MUST stay after the selected-row rule above: both are (0,2,0), so source order alone decides.
     The selected row is the one a user presses to DEselect, so placing this first would leave the
     commonest press in a selectable grid with no feedback. */
  [part~="row"]:active {
    --_lr-data-grid-row-fill: var(
      --lr-data-grid-row-active-bg,
      ${activeTint(accent)}
    );
    background: var(--_lr-data-grid-row-fill);
  }

  [part~="cell"] {
    min-block-size: var(--_lr-dg-virtual-row-h);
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
    /* A row lower than its padding and text would otherwise start the text at the top padding. */
    align-content: unsafe center;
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

  /* The browser's margin would make a row with a selection control taller than one without. */
  [aria-labelledby^="select-row-label"] {
    margin-block: 0;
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

  /* Body-row pins: the row's own fill over the opaque background of the row (see the row-state rules). */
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

  /* Start pins follow the selection control, the one track before them that scrolls away: like the
     body's sticky cells they move until it is gone. */
  :is([part="header"], [part="footer-row"]) > [data-selection-cell] ~ [data-pin="left"] {
    translate: clamp(-1 * var(--lr-icon-button-size), var(--data-grid-scroll-translation, 0px), var(--lr-icon-button-size)) 0;
  }

  [part="pin-indicator"] {
    position: absolute;
    inset-block: 0;
    inline-size: ${lineWidth};
    background: ${accentColor};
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
    transition: var(
      --_lr-motion-animation,
      transform ${duration} var(--lr-easing-standard)
    );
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
    transition: var(
      --_lr-motion-animation,
      transform ${duration} var(--lr-easing-standard)
    );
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
    border-block-end: var(--_lr-dg-border);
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
    background: var(--_lr-dg-header-bg);
  }

  [part="footer-row"] {
    border-block-start: ${line};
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
    min-block-size: var(--_lr-dg-row-h);
    padding: var(--lr-space-l);
    background: var(--_lr-dg-bg);
    opacity: var(--lr-opacity-muted);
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
    border: var(--_lr-dg-border-w) solid var(--_lr-dg-accent);
    border-radius: var(--_lr-dg-radius);
    background: var(--_lr-dg-bg);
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
    'button:not(:disabled):not([part="retry-button"]), [part~="header-cell"][data-sortable]',
  )}
`;
