import { forcedColorsDataFill, forcedColorsDivider } from '../../../internal/forced-colors.styles.js';
import { activeFill, disclosureChevron, focusRing, focusRingInset, focusRingInsetOffset, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { raiseWhileOverlayOpen } from '../../../internal/open-overlay-raise.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';
import { dataStateRetryStyles, dataStateSurfaceStyles } from '../../../internal/data-state-renderer.styles.js';

export const styles = css`
  :where([part='row']:not(:has([data-sticky])), [part='header-cell'][data-sortable], [part='row-expand-toggle'], [part='filter'], [part='cell-editor'], [part='more-button'], [part='reveal-columns-button']) { transition: var(--lr-transition-interactive); }
  /* These parts paint no resting fill under their text, so only the hover fill animates: animated
     text would trail a theme change over the table surface, which switches at once. */
  :where([part='row'], [part='row-expand-toggle'], [part='more-button'], [part='reveal-columns-button']) { transition-property: background-color; }
  @media (prefers-reduced-motion: reduce), (forced-colors: active) {
    :where([part='row']:not(:has([data-sticky])), [part='header-cell'][data-sortable], [part='row-expand-toggle'], [part='filter'], [part='cell-editor'], [part='more-button'], [part='reveal-columns-button']) { transition: none; }
  }
  :host {
    min-inline-size: 0;
    display: block;
    inline-size: 100%;
    block-size: var(--_lr-fill-block-size, auto);
    /* Public hooks stay undeclared on the host so a theme wrapper's values inherit through. The
       private defaults are consumed only as fallbacks below, and by minimumResizeWidth(). */
    --_lr-table-heat-tint-lo-default: var(--lr-color-brand-quiet);
    --_lr-table-heat-tint-hi-default: var(--lr-color-brand);
    --_lr-table-resize-min-width-default: var(--lr-size-3rem);
    --_lr-table-resize-handle-opacity-default: 0.12;
  }
  tbody:where([inert]) {
    opacity: var(--lr-opacity-disabled);
  }
  [part='base'] {
    overflow: auto;
    max-block-size: var(--_lr-fill-stretch, var(--lr-table-max-height, none));
    /* Page flow below drops both; auto restores them only while inline content really overflows. */
    border: var(--lr-table-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    border-radius: var(--lr-table-radius, var(--lr-radius-container));
    background: var(--lr-table-surface, var(--lr-color-surface));
    /* Opt-in theme-level scrollbar hooks -- each reads --lr-theme-scrollbar-* directly, with this
       scrollport's own previous literal ('auto') as the fallback, so a consumer who never sets the
       --lr-theme-* input on an ancestor sees no change. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  [part='row-limit'] {
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  /* A scroll container clips both axes, so overflow: auto makes [part='base'] the header's sticky
     containing block even when nothing scrolls -- with no --lr-table-max-height the header then
     scrolls away with the page. Opting into page scrolling makes the page the header's scrollport,
     so an uncapped table can still pin its header. */
  :host([scroll-mode='page']) [part='base'],
  :host([scroll-mode='auto']) [part='base']:not([data-scroll-overflow]) {
    overflow: visible;
    max-block-size: none;
  }
  /* While content fits, clip rather than show: paints stay inside the rounded frame without a scroll container, so the sticky header still pins to the page. A page-mode table that overflows stays visible. */
  :host([scroll-mode='page']) [part='base']:not([data-scroll-overflow]),
  :host([scroll-mode='auto']) [part='base']:not([data-scroll-overflow]) {
    overflow: clip;
  }
  /* Whenever the page (or an outer scroller) is the sticky header's scrollport, an app shell's own
     sticky bar covers its top edge, so the header and footer rows pin clear of it. A table that
     scrolls itself keeps pinning at its own scrollport's edge, which nothing outside can cover. */
  :host([scroll-mode='page']) [part='header-cell'],
  :host([scroll-mode='auto']) [part='base']:not([data-scroll-overflow]) [part='header-cell'] {
    inset-block-start: var(--lr-table-sticky-header-offset, 0);
  }
  :host([scroll-mode='page']) [part='foot'],
  :host([scroll-mode='auto']) [part='base']:not([data-scroll-overflow]) [part='foot'] {
    inset-block-end: var(--lr-table-sticky-footer-offset, 0);
  }
  /* The caption is the table's visible title; every value falls back to what the UA paints today
     (centred, inherited type and colour, no padding). */
  [part='caption'] {
    text-align: var(--lr-table-caption-text-align, revert);
    text-transform: var(--lr-table-caption-text-transform, inherit);
    letter-spacing: var(--lr-table-caption-letter-spacing, inherit);
    font-size: var(--lr-table-caption-font-size, inherit);
    font-weight: var(--lr-table-caption-font-weight, inherit);
    color: var(--lr-table-caption-color, inherit);
    padding: var(--lr-table-caption-padding, 0);
  }
  /* caption-display='hidden': the caption leaves the eye and the layout but keeps naming the grid.
     The base is its containing block, so the hidden box never extends a scrolling ancestor. */
  :host([caption-display='hidden']) [part='base'] {
    position: relative;
  }
  :host([caption-display='hidden']) [part='caption'] {
    ${visuallyHidden}
  }
  [part='filter-label'] {
    display: flex;
    /* Opt-in stacked label: --lr-table-filter-wrap: wrap with a --lr-table-filter-basis lets the
       field drop under its label text once the row is too narrow for both. */
    flex-wrap: var(--lr-table-filter-wrap, nowrap);
    align-items: center;
    gap: var(--lr-table-filter-gap, var(--lr-space-s));
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  [part='filter'] {
    min-inline-size: 0;
    flex: 1 1 var(--lr-table-filter-basis, 0%);
    min-block-size: var(--lr-table-filter-height, var(--lr-input-control-min-height, auto));
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-table-filter-font-size, inherit);
  }
  [part='filter']:focus-visible {
    ${focusRing}
  }
  :where([part='filter']):hover {
    background: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Pressing a text field is how you focus it, so it gets the same acknowledgement as every other
     control here: one step past the hovered fill toward --lr-color-mix-partner, and back on
     release. */
  :where([part='filter']):active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='filter']::placeholder {
    color: var(--lr-color-text-quiet);
    opacity: 1;
  }
  /* Matches lr-input's unconditional reset (input.styles.ts) -- without it Chrome/Safari paint
     their raw gray cancel-x once the field has text, inconsistent with this fully themed field. */
  [part='filter'][type='search']::-webkit-search-cancel-button,
  [part='filter'][type='search']::-webkit-search-decoration {
    display: none;
    appearance: none;
  }
  /* Replaces the native ::-webkit-search-cancel-button suppressed above -- same "opt-out chrome
     needs a rendered replacement" contract lr-input's own [part='clear-button'] documents. */
  [part='filter-clear'] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconHitTarget}
    border: 0;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    cursor: pointer;
    color: var(--lr-color-text-quiet);
    padding: var(--lr-space-xs);
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  [part='filter-clear']:hover {
    color: var(--lr-color-text);
  }
  [part='filter-clear']:active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part='filter-clear']:focus-visible {
    ${focusRingInset}
  }
  /* The visible spinner block, scoped away from the skeleton-appearance status node, which reuses
     [part='loading'] but is sr-only: the placeholder rows are its affordance, so it must not also
     lay out an 8rem centered block. */
  [part='loading']:not(.sr-only) {
    display: grid;
    place-items: center;
    min-block-size: var(--lr-size-8rem);
    padding: var(--lr-space-l);
  }
  [part='pagination'] {
    display: block;
    padding: var(--lr-table-pagination-padding, 0);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  /* columns[].priority hides [data-priority='low'] and ['medium'] header/cells/<col> once table.class.ts's
     ResizeObserver-driven measurement (recomputeHiddenPriorityColumns(), shared with
     syncAutoScrollMode()'s overflow check) finds the table's content actually overflows [part='base']
     -- not at any fixed container width. That measurement writes data-hide-priority-low/-medium onto
     [part='base'] itself, one tier at a time (low first). priorityColumnsVisible (from
     [part='reveal-columns-button']) must override the hide regardless of which tiers are marked, so it
     surfaces as data-force-visible on [part='base'], which both rules' :not() excludes; a stacked card
     (data-stacked) shows every field, so it is excluded the same way. Deliberately
     plain attribute selectors, not a @container query: a @container query can only ever read ancestor
     inline-size, never a measured overflow amount or component state, and per the responsive-priority
     decision behind this mechanism the two thresholds may not become themeable custom properties
     either (a @container query cannot read one). */
  [part='base'][data-hide-priority-low]:not([data-force-visible], [data-stacked]) [data-priority='low'] {
    display: none;
  }
  [part='base'][data-hide-priority-medium]:not([data-force-visible], [data-stacked]) [data-priority='medium'] {
    display: none;
  }
  [part='table'] {
    inline-size: 100%;
    border-collapse: collapse;
    font: inherit;
    /* Longhand after the shorthand above so it overrides only the size, keeping family/weight/etc.
       inherited. Default 'inherit' matches the pre-existing behavior exactly -- this only gives a
       consumer a hook to resize the table's type without touching its ancestor's own font-size. */
    font-size: var(--lr-table-font-size, inherit);
  }
  /* Resolved in table.class.ts as a floor: 'fixed' when the layout property asks, when a column
     carries a declared or resized width, or during a resize gesture. Kept off
     [data-has-column-widths], which also means the <colgroup> carries real widths. */
  [part='table'][data-layout='fixed'] {
    table-layout: fixed;
  }
  [part='row'],
  [part='head'] > tr,
  [part='footer-row'],
  [part='group-footer'] {
    /* A table-row height is a minimum: content and cell padding still grow it above the
       interactive target floor, without imposing a shared baseline on different table sizes. */
    block-size: max(
      var(--lr-size-24px),
      var(--lr-table-row-height, calc(var(--lr-table-row-min-height) * var(--_lr-density-control, 1))),
      var(--_lr-density-target-min, 0px)
    );
  }
  /* The header row stacks above body content -- sticky body cells at the content layer, their
     one-step focus raise, and positioned cell content -- that scrolls underneath it; otherwise a
     later positioned box wins the paint order and takes the header's clicks. It stays in the content
     tier, below a page's sticky bars (the sticky layer) and every overlay layer. */
  [part='header-cell'] {
    position: sticky;
    inset-block-start: 0;
    z-index: calc(var(--lr-layer-content) + 2);
    /* --_lr-table-header-bg is set only by the sorted-header rule below (mirroring the
       --_lr-table-row-bg/[part='row'] pattern for body rows) -- reading it here, instead of a plain
       background: var(--lr-color-surface), lets the sorted fill still reach a header cell even when
       the sticky-header rule further below is the one that wins the cascade for 'background'. */
    background: var(--_lr-table-header-bg, var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface))));
    text-align: start;
    font-size: var(--lr-table-header-font-size, inherit);
    font-weight: var(--lr-table-header-font-weight, var(--lr-font-weight-semibold));
    text-transform: var(--lr-table-header-text-transform, inherit);
    letter-spacing: var(--lr-table-header-letter-spacing, inherit);
    color: var(--lr-table-header-color, inherit);
    padding: var(--lr-table-header-cell-padding, var(--lr-table-cell-padding, var(--lr-space-s)));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-header-border-color, var(--lr-table-cell-border-color, var(--lr-color-border-subtle)));
    cursor: default;
    white-space: var(--lr-table-header-white-space, nowrap);
  }
  [part='header-cell'][data-resizable]::after {
    content: '';
    display: inline-block;
    inline-size: var(--lr-size-0-5rem);
  }
  [part='resize-handle'] {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    inline-size: var(--lr-size-0-5rem);
    ${iconHitTarget}
    cursor: col-resize;
    touch-action: none;
  }
  [part='resize-handle']:hover,
  [part='resize-handle']:focus-visible {
    background: var(--lr-table-resize-handle-hover-bg, var(--lr-color-brand));
    opacity: var(
      --lr-table-resize-handle-hover-opacity,
      var(--lr-table-resize-handle-opacity, var(--_lr-table-resize-handle-opacity-default))
    );
  }
  /* The handle is a drag grip, so its pressed state is its dragging state and stays applied for the
     whole gesture. The default doubles the hover opacity; the scoped active hook can decouple it.
     */
  [part='resize-handle']:active,
  [part='resize-handle'][data-resizing] {
    background: var(
      --lr-table-resize-handle-active-bg,
      var(--lr-table-resize-handle-hover-bg, var(--lr-color-brand))
    );
    opacity: var(
      --lr-table-resize-handle-active-opacity,
      calc(
        var(
            --lr-table-resize-handle-hover-opacity,
            var(--lr-table-resize-handle-opacity, var(--_lr-table-resize-handle-opacity-default))
          ) * 2
      )
    );
  }
  [part='resize-handle']:focus-visible {
    ${focusRingInsetOffset}
  }
  /* Forced colors repaint the fill as a system color, so a translucent grip would read as a faded
     Highlight bar; an engaged grip (hovered, focused, pressed or dragging) is drawn opaque. */
  @media (forced-colors: active) {
    [part='resize-handle']:is(:hover, :focus-visible, :active, [data-resizing]) {
      opacity: 1;
    }
  }
  /* :where() zeroes the attribute qualifiers to (0,1,0), matching the :hover rule below -- at
     (0,3,0) a consumer's own ::part(header-cell) cursor override ((0,1,1)) would lose without
     !important. */
  :where([part='header-cell'][aria-sort]:not([aria-sort='none'])),
  :where([part='header-cell'][data-sortable]) {
    cursor: pointer;
  }
  /* Inline var() fallbacks, not :host declarations -- as in the selected-row rule below: a :host
     declaration shadows any ancestor value, defeating the hook, and Shadow Parts forbids an
     attribute selector after ::part(), so ::part(header-cell)[aria-sort] is invalid CSS. Lets a
     consumer recolor just the sorted header without hijacking a library-wide token.
     Writes the private --_lr-table-header-bg property (read back by the base [part='header-cell']
     rule above and by the sticky header-cell rule below) instead of only declaring 'background'
     directly -- a sticky sortable column's <th> carries both [data-sticky] and [aria-sort] at once,
     and the sticky rule's own opaque 'background' declaration is (0,2,0) versus this rule's
     (0,1,0), so it would otherwise always out-specify and paint over the sorted fill regardless of
     source order. */
  [part='header-cell']:where([aria-sort]:not([aria-sort='none'])) {
    /* Surface fill, not transparent: the cell is position: sticky, so a transparent default lets
       body rows scroll visibly through the sorted column's header in a height-capped table. The
       sticky-column rules below keep it for the same reason. */
    --_lr-table-header-bg: var(--lr-table-header-sorted-bg, var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface))));
    background: var(--_lr-table-header-bg);
    color: var(--lr-table-header-sorted-color, var(--lr-table-header-color, inherit));
  }
  /* Both attribute selectors stay unwrapped at (0,3,0): they must out-rank the
     [part='header-cell'][data-sticky] rule below ((0,2,0)), which necessarily declares an opaque
     background. columns[].sticky and columns[].sortable compose, and while these arms were
     :where()-zeroed to (0,1,0) a column using both had no hover and no press. */
  [part='header-cell'][data-sortable]:hover {
    background: var(--lr-table-sortable-header-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Re-sorting a large table is the slowest thing this component does, so the press must read
     before the rows move. Same specificity as the :hover arm above and written after it, one step
     further toward --lr-color-mix-partner. */
  [part='header-cell'][data-sortable]:active {
    background: var(
      --lr-table-sortable-header-active-bg,
      ${activeFill('var(--lr-table-sortable-header-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* Not scoped to [data-sortable]: the roving-tabindex header stop (table.class.ts's focusedColKey()) can
     land on any column, so every header cell needs its own focus indicator. */
  [part='header-cell']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='header-cell'][data-align='end'] {
    text-align: end;
  }
  [part~='sort-icon'] {
    display: inline-flex;
    align-items: center;
    margin-inline-start: var(--lr-space-xs);
    vertical-align: var(--lr-table-sort-icon-vertical-align, middle);
    color: var(--lr-table-sort-icon-color, inherit);
    transition: transform var(--lr-transition-fast);
  }
  [part~='sort-icon-inactive'] {
    color: var(--lr-table-sort-icon-color, var(--lr-color-text-quiet));
  }
  @media (forced-colors: active) {
    [part~='sort-icon-inactive'] {
      color: CanvasText !important;
    }
  }
  [part~='sort-icon'] svg {
    display: block;
  }
  [part~='sort-icon'][data-dir='asc'] {
    transform: rotate(-90deg);
  }
  [part~='sort-icon'][data-dir='desc'] {
    transform: rotate(90deg);
  }
  @media (prefers-reduced-motion: reduce) {
    [part~='sort-icon'] {
      transition: none !important;
    }
  }
  /* Each row-state rule below also writes the row's effective fill to a private custom property,
     not just the visible background declaration -- [part='header-cell'][data-sticky] and
     [part='cell'][data-sticky] read it back to paint a sticky column with the same striped/
     selected/hovered/active fill as the rest of its row, instead of a flat opaque surface that
     hides the state. Custom properties inherit from [part='row'] down into its own <td>
     descendants, so no JS wiring is required; a header cell never sits inside [part='row'], so it
     is unaffected and keeps its existing plain-surface default. */
  [part='row'][data-stripe] {
    background: var(--lr-table-row-stripe-bg, transparent);
    /* Deliberately a different fallback than the background above: an unstriped row's own fill
       stays transparent by default, but its sticky cell must stay opaque (--lr-color-surface) to
       keep hiding content scrolled underneath -- so this reads the same public token with an
       opaque fallback instead of transparent. */
    --_lr-table-row-bg: var(--lr-table-row-stripe-bg, var(--lr-table-surface, var(--lr-color-surface)));
  }
  /* Inline var() fallback, not a :host declaration, which is re-declared per instance and shadows
     any ancestor value. Needed because Shadow Parts forbids an attribute selector after ::part():
     ::part(row)[aria-selected] is invalid, so recoloring the selected row would otherwise mean
     hijacking --lr-color-brand-quiet library-wide. */
  [part='row'][aria-selected='true'] {
    --_lr-table-row-bg: var(--lr-table-row-selected-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-table-row-bg);
    ${tintedQuietText}
  }
  /* MUST stay after the selected-row rule above -- both are (0,2,0), so source order alone decides,
     and the selected row is the likeliest next hover. A distinct color-mix step rather than the
     plain brand-quiet fallback used elsewhere, because the selected row's resting fill already
     resolves to that token. */
  /* Skeleton placeholders share the row part but are not rows a user can act on. */
  [part='row']:hover:where(:not([data-skeleton-row])) {
    --_lr-table-row-bg: var(--lr-table-row-hover-bg, ${hoverFill('var(--lr-color-brand-quiet)')});
    background: var(--_lr-table-row-bg);
    ${tintedQuietText}
  }
  :host([row-activation]) [part='row']:where(:not([data-skeleton-row])) {
    cursor: pointer;
  }
  :host([row-activation]) [part='row']:where(:hover, :focus-visible):not(:where(:active, [data-skeleton-row])) {
    --_lr-table-row-bg: var(--lr-table-row-activation-bg, var(--lr-table-row-hover-bg, ${hoverFill('var(--lr-color-brand-quiet)')}));
    background: var(--_lr-table-row-bg);
    ${tintedQuietText}
  }
  /* MUST stay after the selected-row rule above -- both are (0,2,0), so source order alone decides,
     and the selected row is the one a user presses to DEselect. */
  [part='row']:active:where(:not([data-skeleton-row])) {
    --_lr-table-row-bg: var(
      --lr-table-row-active-bg,
      ${activeFill('var(--lr-table-row-hover-bg, var(--lr-color-brand-quiet))')}
    );
    background: var(--_lr-table-row-bg);
    ${tintedQuietText}
  }
  @media (forced-colors: active) {
    :where([part~='row'][aria-selected='true']) {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :where([part~='row']:hover:not([aria-selected='true'], [data-skeleton-row], :focus-visible)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  [part='group-cell'] {
    /* A second, tighter hook than --lr-table-cell-padding -- group and footer cells share this
       shorthand's two-value (block/inline) shape today, and a single flattened hook would either
       lose that distinction or force every ordinary cell to adopt the tighter block spacing. */
    padding: var(--lr-table-cell-padding-compact, var(--lr-space-xs) var(--lr-space-s));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    background: var(--lr-table-group-bg, var(--lr-color-surface-raised));
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
  }
  [part='row']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='cell'] {
    padding: var(--lr-table-cell-padding, var(--lr-space-s));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    color: var(--lr-table-cell-color, inherit);
    line-height: var(--lr-table-cell-line-height, inherit);
    overflow: var(--lr-table-cell-overflow, visible);
    text-overflow: var(--lr-table-cell-text-overflow, clip);
    white-space: var(--lr-table-cell-white-space, inherit);
  }
  [part='cell'][data-truncate] {
    white-space: nowrap;
    overflow: var(--lr-table-cell-overflow, hidden);
    text-overflow: var(--lr-table-cell-text-overflow, ellipsis);
  }
  [part='cell'][data-truncate] [part~='cell-content'] {
    white-space: nowrap;
    overflow: var(--lr-table-cell-overflow, hidden);
    text-overflow: var(--lr-table-cell-text-overflow, ellipsis);
  }
  /* columns[].wrap: an explicit per-column choice for body and footer cells; unset columns keep
     the inherited wrapping. */
  [data-wrap='nowrap'] {
    white-space: nowrap;
  }
  [data-wrap='wrap'] {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* Rendered only for a column defining cellPart(row): a block box, so a consumer's line clamp,
     nowrap or ellipsis rule set through ::part() has a box to act on. */
  [part~='cell-content'] {
    display: block;
    min-inline-size: 0;
  }
  /* [data-editable] marks an editTrigger: 'double-click' column's resting (not currently open)
     cell -- the one the table gives its own tabindex=-1 roving-focus stop, reachable via
     ArrowLeft/ArrowRight from the row (see onRowLateralKeyDown in table.class.ts) and opened with
     F2/Enter/double-click. Hover mirrors the focus ring below, matching every other interactive
     part in this stylesheet. */
  [part='cell'][data-editable] {
    transition: var(--lr-transition-interactive);
    transition-property: background-color;
  }
  /* Each cell-level fill is also written to --_lr-table-cell-bg, the property the opaque sticky
     rule below reads first: a sticky cell paints its own 'background' from variables, so a bare
     'background' here would lose to it and the pinned column would show no hover or press. */
  :where([part='cell'][data-editable]):hover {
    cursor: pointer;
    --_lr-table-cell-bg: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-table-cell-bg);
  }
  :where([part='cell'][data-editable]):active {
    --_lr-table-cell-bg: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
    background: var(--_lr-table-cell-bg);
  }
  [part='cell'][data-editable]:focus-visible {
    ${focusRingInsetOffset}
  }
  :where(.lr-visually-hidden) {
    ${visuallyHidden}
  }
  /* A column's cell(row) may return any TemplateResult, rendered in this shadow root -- unreachable
     from the page's stylesheet, and ::part() cannot select past its first compound selector, so a
     returned anchor would compute to the UA default link blue. :where() keeps specificity at zero
     so an inline style still wins; --lr-table-cell-link-color: revert restores the UA default. */
  [part='cell'] a:where(:any-link) {
    color: var(--lr-table-cell-link-color, var(--lr-color-brand));
    font-weight: var(--lr-table-cell-link-font-weight, inherit);
    text-decoration: var(--lr-table-cell-link-text-decoration, revert);
  }
  [part='cell'] a:where(:any-link):hover,
  [part='cell'] a:where(:any-link):focus-visible,
  [part='cell'] a:where(:any-link):active {
    color: var(
      --lr-table-cell-link-hover-color,
      var(--lr-table-cell-link-color, var(--lr-color-brand))
    );
    font-weight: var(
      --lr-table-cell-link-hover-font-weight,
      var(--lr-table-cell-link-font-weight, inherit)
    );
    text-decoration: var(
      --lr-table-cell-link-hover-text-decoration,
      var(--lr-table-cell-link-text-decoration, revert)
    );
    text-decoration-thickness: var(--lr-border-width-medium);
  }
  /* The frame belongs to the native editors only. A localized numeric editor is an lr-number-input
     that draws its own field frame, so a second border and padding on its host would double it;
     it reads the same table editor tokens through its own field tokens below. */
  :where(input, select)[part='cell-editor'] {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
    /* Contained to the cell: a native select keeps its min-content width otherwise and spills
       over the neighbouring cell at narrow widths. */
    max-inline-size: 100%;
    text-overflow: ellipsis;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-table-cell-editor-border-color, var(--lr-color-border));
    border-radius: var(--lr-table-cell-editor-radius, var(--lr-radius-xs));
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
  }
  :where(input, select)[part='cell-editor']:focus-visible {
    border-color: var(--lr-table-cell-editor-focus-border-color, var(--lr-color-brand));
    ${focusRing}
  }
  lr-number-input[part='cell-editor'] {
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
    --lr-input-border-color: var(--lr-table-cell-editor-border-color, var(--lr-color-border));
    --lr-input-focus-border-color: var(--lr-table-cell-editor-focus-border-color, var(--lr-color-brand));
    --lr-input-radius: var(--lr-table-cell-editor-radius, var(--lr-radius-xs));
  }
  /* editInvalid: the native editor's border and its described message read the danger tone, like
     every other invalid field in the library. */
  :where(input, select)[part='cell-editor'][aria-invalid='true'] {
    border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
  lr-number-input[part='cell-editor'][aria-invalid='true'] {
    --lr-input-border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
    --lr-input-focus-border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
  .cell-editor-error {
    display: block;
    margin-block-start: var(--lr-space-2xs);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  :where(input, select):where([part='cell-editor']):hover {
    background: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  :where(input, select):where([part='cell-editor']):active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  /* The localized numeric editor paints its own frame, so the same states fill that instead of a
     square box around it. */
  lr-number-input[part='cell-editor']:hover {
    --lr-input-fill: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  lr-number-input[part='cell-editor']:active {
    --lr-input-fill: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  /* editType: 'number' renders a native type="number" editor; without this reset the browser's
     spinner buttons show as raw UA chrome in an otherwise fully re-themed field -- the same reset
     lr-input and lr-pagination apply. */
  [part='cell-editor'][type='number'] {
    appearance: textfield;
  }
  [part='cell-editor'][type='number']::-webkit-inner-spin-button,
  [part='cell-editor'][type='number']::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
  /* editType: 'select' renders a native select for cell-editor; reset its own UA chrome (the
     browser's default arrow/inset) and recolor its options explicitly, since an option list
     paints in a top-layer the shadow root's own color/background do not reach on every engine.
     The appearance reset removes the native disclosure arrow with no replacement, leaving the
     editor looking like a plain text field -- padding-inline-end reserves room for the themed one
     painted just below, on the enclosing cell, so the selected label never runs under it. */
  select[part='cell-editor'] {
    appearance: none;
    padding-inline-end: calc(var(--lr-space-s) + var(--lr-size-0-75rem));
    cursor: pointer;
  }
  /* Hidden sizer (renderEditSizer): zero height, never painted, but its widest label sets the
     column's intrinsic width. Padding mirrors select[part='cell-editor'] plus its borders. */
  [data-edit-sizer] {
    display: grid;
    block-size: 0;
    overflow: hidden;
    visibility: hidden;
    pointer-events: none;
    white-space: nowrap;
    padding-inline: var(--lr-space-s) calc(var(--lr-space-s) + var(--lr-size-0-75rem));
    border-inline: var(--lr-border-width-thin) solid transparent;
  }
  [data-edit-sizer] > span {
    grid-area: 1 / 1;
  }
  select[part='cell-editor'] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  /* Painted on a wrapper around the select, not on the select itself: a <select> is a replaced form
     control, so it renders neither ::before/::after, nor could a mask apply directly to it without
     clipping its own text instead of merely decorating a corner of it. The wrapper, not the cell,
     is the positioning box, so a sticky cell stays sticky and a stacked card's caption never moves
     the glyph off the select. This reuses the mask + 'background: currentColor' technique already
     shipped (and forced-colors-verified) for the map attribution-toggle glyph in map.styles.ts,
     painting the same chevron shape lr-select draws as a literal SVG child of its own
     [part='expand-icon'] (internal/icons.ts's chevronIcon()) -- rotated 90deg to point down exactly
     like that component's [part="expand-icon"] svg rule. inset-inline-end is a real logical
     property, so the glyph tracks the inline-end edge under RTL with no extra rule. */
  .cell-editor-select {
    position: relative;
    display: block;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
  }
  .cell-editor-select::after {
    content: '';
    position: absolute;
    inset-inline-end: var(--lr-space-s);
    inset-block-start: 50%;
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    color: var(--lr-color-text-quiet);
    background: currentColor;
    mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"%3E%3Cpolyline points="9 6 15 12 9 18"%3E%3C/polyline%3E%3C/svg%3E')
      center / contain no-repeat;
    transform: translateY(-50%) rotate(90deg);
    pointer-events: none;
  }
  .cell-editor-select > select {
    display: block;
  }
  @media (forced-colors: active) {
    .cell-editor-select::after {
      forced-color-adjust: none;
      color: ButtonText;
    }
  }
  /* A rowHeader column's cell is a th: drop the UA bold and centring so it matches its row unless
     the weight token asks otherwise. The data-align rule below still wins for end alignment. */
  th[part='cell'] {
    font-weight: var(--lr-table-row-header-font-weight, inherit);
    text-align: inherit;
  }
  [part='cell'][data-align='end'] {
    text-align: end;
    font-family: var(--lr-table-numeric-font-family, inherit);
    font-variant-numeric: var(--lr-table-numeric-variant, tabular-nums);
  }
  [part='row-total-cell'] {
    padding: var(--lr-table-cell-padding, var(--lr-space-s));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    font-weight: var(--lr-font-weight-semibold);
    text-align: end;
    font-family: var(--lr-table-numeric-font-family, inherit);
    font-variant-numeric: var(--lr-table-numeric-variant, tabular-nums);
  }
  [part='cell'][data-heat] {
    --_lr-table-cell-bg: color-mix(
      in srgb,
      var(--lr-table-heat-tint-hi, var(--_lr-table-heat-tint-hi-default)) var(--lr-table-heat-t),
      var(--lr-table-heat-tint-lo, var(--_lr-table-heat-tint-lo-default))
    );
    /* In linear sRGB, the weighted channels give WCAG relative luminance. At the crossover
       sqrt(.05 * 1.05) - .05, black and white have equal contrast against the fill. */
    --_lr-table-heat-ink: round(up, clamp(0, calc(0.1791288 - 0.2126 * r - 0.7152 * g - 0.0722 * b), 1), 1);
    color: color(from var(--_lr-table-cell-bg) srgb-linear
      var(--_lr-table-heat-ink) var(--_lr-table-heat-ink) var(--_lr-table-heat-ink) / 1);
    --lr-color-text-quiet: currentColor;
    background: var(--_lr-table-cell-bg);
  }
  /* An editable heat cell still shows its hover and press: the heat fill above out-ranks the
     zero-specificity editable rules, so they are restated here. The heat ink follows the fill. */
  [part='cell'][data-heat]:where([data-editable]):hover {
    --_lr-table-cell-bg: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='cell'][data-heat]:where([data-editable]):active {
    --_lr-table-cell-bg: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='bar-cell'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='cell'][data-align='end'] [part='bar-cell'] {
    flex-direction: row-reverse;
  }
  [part='bar-value'] {
    flex: 0 0 auto;
  }
  [part='bar'] {
    flex: 1 1 0;
    min-inline-size: var(--lr-table-bar-min-inline-size, var(--lr-space-2xl));
    block-size: var(--lr-table-bar-thickness, var(--lr-space-s));
    border-radius: var(--lr-table-bar-radius, var(--lr-radius-pill));
    background: var(--lr-table-bar-track-color, var(--lr-color-surface-container));
    overflow: hidden;
    box-sizing: border-box;
  }
  [part='bar-fill'] {
    display: block;
    block-size: 100%;
    inline-size: var(--_lr-table-bar-share, 0%);
    border-radius: inherit;
    background: var(--lr-table-bar-color, var(--lr-color-brand));
    box-sizing: border-box;
  }
  @media (forced-colors: active) {
    [part='bar'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  [part='expand-toggle-cell'] {
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    text-align: center;
  }
  [part='row-expand-toggle'] {
    display: inline-flex;
    font: inherit;
    border: none;
    background: none;
    padding: var(--lr-space-xs);
    cursor: pointer;
    color: inherit;
    ${iconHitTarget}
    ${iconCentring}
  }
  [part='row-expand-toggle']:hover {
    background: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='row-expand-toggle']:active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='row-expand-toggle']:focus-visible {
    ${focusRing}
  }
  ${disclosureChevron({
    glyph: "[part='row-expand-icon']",
    expanded: "[part='row-expand-toggle'][aria-expanded='true'] [part='row-expand-icon']",
    collapsedRtl: ":host(:dir(rtl)) [part='row-expand-toggle']:not([aria-expanded='true']) [part='row-expand-icon']",
  })}
  [part='row-expand-icon'] svg {
    display: block;
  }
  [part='expanded-row'] [part='expanded-cell'] {
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    background: var(--lr-table-expanded-cell-bg, var(--lr-table-surface, var(--lr-color-surface)));
  }
  /* columns[].sticky pins a column's header/cells to the inline-start edge during horizontal scroll
     -- the [part='header-cell'] inset-block-start pattern above, on the other axis. The box-shadow
     is the seam over content scrolled underneath. Structural rule shared by both element types;
     'background' is declared per element type just below, since a body cell and a header cell read
     different private properties for it. */
  [part='header-cell'][data-sticky],
  [part='cell'][data-sticky],
  [part='footer-cell'][data-sticky],
  [part='group-footer-cell'][data-sticky] {
    position: sticky;
    /* Set per-column by table.class.ts's stickyOffsets()/updated(), which measures each earlier sticky
       column's rendered width so several stack instead of all pinning to the same edge. Falls back
       to 0 for the first sticky column, and before the first measurement pass. */
    inset-inline-start: var(--lr-table-sticky-offset, 0);
    z-index: var(--lr-layer-content);
    box-shadow: var(--lr-size-1px) 0 0 0 var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  /* Reads --_lr-table-row-bg, written by the [part='row'] stripe/selected/hover/active rules above,
     so a sticky body cell shows the same fill as the rest of its row instead of painting a flat
     surface over the state; a cell-level hover, press or heat fill (--_lr-table-cell-bg) wins
     over the row fill. */
  [part='cell'][data-sticky] {
    background: var(--_lr-table-cell-bg, var(--_lr-table-row-bg, var(--lr-table-surface, var(--lr-color-surface))));
  }
  /* Reads --_lr-table-header-bg, written only by the sorted-header rule above -- a sticky AND
     sorted column's <th> carries both [data-sticky] and [aria-sort] at once, so without this split
     this rule's opaque background (0,2,0) always out-specified and painted over the sorted rule's
     own 'background' declaration (0,1,0), regardless of source order. A sticky header cell that is
     not sorted still falls back to the plain surface color, unchanged from before. */
  /* A pinned header cell is the corner both axes scroll under, so it rises one step above the
     rest of the header row. */
  [part='header-cell'][data-sticky] {
    z-index: calc(var(--lr-layer-content) + 3);
    background: var(--_lr-table-header-bg, var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface))));
  }
  [part='header-cell'][data-sticky='end'],
  [part='cell'][data-sticky='end'],
  [part='footer-cell'][data-sticky='end'],
  [part='group-footer-cell'][data-sticky='end'] {
    /* Mirror of the 'start' rule above: pinned to the inline-end edge, seam shadow flipped to the
       opposite physical side since content now scrolls underneath from the other direction. */
    inset-inline-start: auto;
    inset-inline-end: var(--lr-table-sticky-offset, 0);
    box-shadow: calc(-1 * var(--lr-size-1px)) 0 0 0 var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  /* box-shadow's X offset is physical, not logical, so it must flip explicitly under RTL: a
     'start'-pinned column sits on the right edge with content scrolling under from the left, so its
     seam belongs on the left (negative X). */
  :host(:dir(rtl)) [part='header-cell'][data-sticky],
  :host(:dir(rtl)) [part='cell'][data-sticky],
  :host(:dir(rtl)) [part='footer-cell'][data-sticky],
  :host(:dir(rtl)) [part='group-footer-cell'][data-sticky] {
    box-shadow: calc(-1 * var(--lr-size-1px)) 0 0 0 var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  :host(:dir(rtl)) [part='header-cell'][data-sticky='end'],
  :host(:dir(rtl)) [part='cell'][data-sticky='end'],
  :host(:dir(rtl)) [part='footer-cell'][data-sticky='end'],
  :host(:dir(rtl)) [part='group-footer-cell'][data-sticky='end'] {
    box-shadow: var(--lr-size-1px) 0 0 0 var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  /* Every sticky cell is its own stacking context (position + z-index), so an anchored overlay in
     one -- a per-row actions menu -- is confined to it, and the next row's sticky cell, painted
     later at the same z-index, would cover the open panel. The cell holding an open overlay rises
     to the popover layer where the panel itself sits; a cell with focus inside rises one step so an
     outward focus ring is not covered by the next row. After the sticky z-index above on purpose. */
  ${raiseWhileOverlayOpen("[part='cell'][data-sticky]", 'var(--lr-layer-popover)', 'calc(var(--lr-layer-content) + 1)')}
  /* Same tier as the header row, for the same body content scrolling under the pinned footer. */
  [part='foot'] {
    position: sticky;
    inset-block-end: 0;
    z-index: calc(var(--lr-layer-content) + 2);
    background: var(--lr-table-surface, var(--lr-color-surface));
  }
  [part='footer-cell'] {
    /* Same tighter hook as [part='group-cell'] -- see the comment there. */
    padding: var(--lr-table-cell-padding-compact, var(--lr-space-xs) var(--lr-space-s));
    border-block-start: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
  }
  [part='footer-cell'][data-align='end'] {
    text-align: end;
    font-family: var(--lr-table-numeric-font-family, inherit);
    font-variant-numeric: var(--lr-table-numeric-variant, tabular-nums);
  }
  /* A pinned footer cell paints the footer's own surface, so body cells scrolled under it stay hidden. */
  [part='footer-cell'][data-sticky] {
    background: var(--lr-table-surface, var(--lr-color-surface));
  }
  /* Keep the layout-specific defaults in a lower layer so an authored padding shorthand can
     override all four sides, including the tighter block padding in stacked mode. */
  @layer {
    [part='group-footer-cell'] {
      padding: var(--lr-table-cell-padding-compact, var(--lr-space-xs) var(--lr-space-s));
    }
    [part='base'][data-stacked] [part='group-footer-cell'] {
      padding-block: var(--lr-space-2xs);
    }
  }
  [part='group-footer-cell'] {
    background: var(--lr-table-group-footer-bg, transparent);
    padding: var(--lr-table-group-footer-padding, revert-layer);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
  }
  [part='group-footer-cell'][data-align='end'] {
    text-align: end;
    font-family: var(--lr-table-numeric-font-family, inherit);
    font-variant-numeric: var(--lr-table-numeric-variant, tabular-nums);
  }
  /* The transparent default would show cells scrolled under a pinned subtotal cell. */
  [part='group-footer-cell'][data-sticky] {
    background: var(--lr-table-group-footer-bg, var(--lr-table-surface, var(--lr-color-surface)));
  }
  [part='more-button'],
  [part='reveal-columns-button'] {
    display: block;
    inline-size: 100%;
    padding: var(--lr-space-s);
    border: none;
    background: none;
    color: var(--lr-color-brand);
    font: inherit;
    cursor: pointer;
    min-block-size: var(--lr-table-reveal-columns-min-size, 0);
    min-inline-size: var(--lr-table-reveal-columns-min-size, 0);
    /* The control tier, not --lr-color-border-subtle: this rule is the only edge the full-width
       button draws, and under a monochrome theme its brand-coloured label no longer sets it apart
       from the data rows above. */
    border-block-start: var(--_lr-table-row-action-border);
  }
  /* Resting fills; the hover and pressed rules below out-rank these (0,2,0 vs 0,1,0). */
  [part='more-button'] {
    background: var(--lr-table-more-button-bg, none);
    --_lr-table-row-action-hover-bg: var(--lr-table-more-button-hover-bg, var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet)));
    --_lr-table-row-action-border: var(--lr-table-more-button-border, var(--lr-border-width-thin) solid var(--lr-color-border));
  }
  [part='reveal-columns-button'] {
    background: var(--lr-table-reveal-columns-bg, none);
    --_lr-table-row-action-hover-bg: var(--lr-table-reveal-columns-hover-bg, var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet)));
    --_lr-table-row-action-border: var(--lr-table-reveal-columns-border, var(--lr-border-width-thin) solid var(--lr-color-border));
  }
  [part='more-button']:hover:where(:not([aria-disabled='true'])),
  [part='reveal-columns-button']:hover {
    background: var(--_lr-table-row-action-hover-bg);
  }
  [part='more-button']:active:where(:not([aria-disabled='true'])),
  [part='reveal-columns-button']:active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--_lr-table-row-action-hover-bg)')});
  }
  /* Inset: these full-width buttons sit flush against [part='base']'s clipping edge, where an
     outset ring would be cut off. */
  [part='more-button']:focus-visible,
  [part='reveal-columns-button']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='more-button']:where([aria-disabled='true']) {
    cursor: progress;
  }
  /* stack: resolves --lr-table-stack-breakpoint live (em/rem/px) for table.class.ts to compare
     against [part='base']'s allocation; never painted. */
  .stack-probe {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    inline-size: var(--lr-table-stack-breakpoint, var(--lr-size-36rem));
    block-size: 0;
  }
  [part='cell-label'] {
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font);
    font-variant-numeric: normal;
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  /* Stacked rows keep their explicit grid/row/gridcell roles; only the boxes change, so each row
     reads as a card of label/value pairs and the header row wraps into a strip of sort controls. */
  [part='base'][data-stacked] [part='table'],
  [part='base'][data-stacked] [part='table'] > tbody,
  [part='base'][data-stacked] [part='table'] > tfoot,
  [part='base'][data-stacked] [part='row'],
  [part='base'][data-stacked] [part='footer-row'],
  [part='base'][data-stacked] [part='expanded-row'],
  [part='base'][data-stacked] [part='group-footer'],
  [part='base'][data-stacked] [part='group-row'] {
    display: block;
    block-size: auto;
  }
  [part='base'][data-stacked] [part='table'] > colgroup {
    display: none;
  }
  [part='base'][data-stacked] [part='head'] {
    display: block;
  }
  [part='base'][data-stacked] [part='head'] > tr {
    display: flex;
    flex-wrap: wrap;
    block-size: auto;
  }
  [part='base'][data-stacked] [part='header-cell'] {
    border-block-end: 0;
    white-space: var(--lr-table-header-white-space, normal);
  }
  [part='base'][data-stacked] [part='head'] > tr {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  [part='base'][data-stacked] [part='row'],
  [part='base'][data-stacked] [part='group-footer'] {
    padding-block: var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
  }
  [part='base'][data-stacked] [part='cell'],
  [part='base'][data-stacked] [part='row-total-cell'],
  [part='base'][data-stacked] [part='expand-toggle-cell'],
  [part='base'][data-stacked] [part='footer-cell'],
  [part='base'][data-stacked] [part='expanded-cell'],
  [part='base'][data-stacked] [part='group-cell'] {
    display: block;
    padding-block: var(--lr-space-2xs);
    border-block-end: 0;
    text-align: start;
  }
  [part='base'][data-stacked] [part='group-footer-cell'] {
    display: block;
    border-block-end: 0;
    text-align: start;
  }
  :host([stack-layout='wrap']) [part='base'][data-stacked] [part='row'] {
    display: flex;
    flex-wrap: wrap;
  }
  :host([stack-layout='wrap']) [part='base'][data-stacked] [part='header-cell'],
  :host([stack-layout='wrap']) [part='base'][data-stacked] [part='row'] > * {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  :host([stack-layout='wrap']) [part='base'][data-stacked] [data-stack-full] {
    flex-basis: 100%;
  }
  /* The caption takes a fixed share of the line and the value flows after it, so text and
     element content of any mix stay on one logical line. */
  [part='base'][data-stacked] [part='cell-label'] {
    display: inline-block;
    box-sizing: border-box;
    inline-size: var(--lr-table-stack-label-inline-size, 40%);
    padding-inline-end: var(--lr-space-s);
    vertical-align: top;
  }
  /* A wrapped cell is sized by its content, so a percentage caption would shrink below its text. */
  :host([stack-layout='wrap']) [part='base'][data-stacked] [part='cell']:where(:not([data-stack-full])) [part='cell-label'] {
    inline-size: var(--lr-table-stack-label-inline-size, auto);
  }
  /* A card has no horizontal scroll, so a nowrap column wraps while stacked. */
  [part='base'][data-stacked] [data-wrap='nowrap'] {
    white-space: normal;
  }
  [part='base'][data-stacked] [part='cell'][data-truncate] {
    max-inline-size: 100%;
  }
  [part='base'][data-stacked] [data-sticky] {
    position: static;
    box-shadow: none;
  }
  /* Stacked cards have no column widths to resize (the colgroup is not rendered), and a static
     sticky header would no longer contain the absolutely positioned grip. */
  [part='base'][data-stacked] [part='resize-handle'] {
    display: none;
  }
  [part='base'][data-stacked] [part='header-cell'][data-resizable]::after {
    content: none;
  }
  /* A block-level table turns its caption into an anonymous shrink-to-fit table, which wraps the
     caption into a narrow column; as a block it spans the stacked cards. */
  [part='base'][data-stacked] [part='caption'] {
    display: block;
  }
  /* stack-header: a header left out of the strip stays in the accessibility tree (it still names
     its column's cells) and is shown again while it holds focus. The base becomes the hidden
     boxes' containing block so they never extend a scrolling ancestor. */
  [part='base'][data-stack-header] {
    position: relative;
  }
  [part='base'][data-stack-header='hidden'] [part='head']:not(:focus-within),
  [part='base'][data-stack-header='sortable'] [part='head']:not(:has([data-sortable])):not(:focus-within),
  [part='base'][data-stack-header='sortable'] [part='header-cell']:not([data-sortable]):not(:focus-within) {
    ${visuallyHidden}
  }
  [part='base'][data-stack-header='sortable'] [part='head'] > tr {
    gap: var(--lr-space-2xs);
    padding-block: var(--lr-space-2xs);
  }
  /* The zero-specificity transition reset at the top cannot outrank these parts' own transitions. */
  @media (prefers-reduced-motion: reduce), (forced-colors: active) {
    [part='filter-clear'],
    [part='cell'][data-editable] {
      transition: none;
    }
  }
  ${dataStateSurfaceStyles('error')}
  ${dataStateRetryStyles}
  ${forcedColorsDataFill}
  ${forcedColorsDivider('', "[part='resize-handle']:is(:hover, :focus-visible, :active, [data-resizing])")}
  ${formControlTouchFontFloor(css`[part='filter'], [part='cell-editor']`)}
`;
