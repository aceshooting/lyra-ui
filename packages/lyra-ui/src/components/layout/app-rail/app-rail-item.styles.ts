import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { forcedColorsInsetFocus, forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, disclosureChevron, focusRing, focusRingInset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';
import { minimumPointerTarget } from '../../../internal/minimum-pointer-target.styles.js';

export const styles = css`
  :host {
    /* A column of [.row, [part="children"]] rather than a single row, so a disclosed child list
       stacks BELOW the item's own control instead of squeezing into its row. [part="children"]
       does not exist at all while nothing is slotted into children (see the class doc), and a
       flex container creates no gap around an absent child, so an item with no nested items
       lays out exactly as it did before this feature existed -- gap only ever applies between
       .row and a REAL [part="children"]. */
    display: flex;
    flex-direction: column;
    gap: var(--lr-app-rail-item-children-gap, var(--_lr-ari-gap));
    inline-size: 100%;
    min-inline-size: 0;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="row"],
  [part~="base"],
  [part~="toggle"],
  [part~="children"] {
    --_lr-ari-gap: var(--lr-app-rail-item-gap, var(--lr-space-s));
    --_lr-ari-radius: var(--lr-app-rail-item-radius, var(--lr-radius));
    --_lr-ari-brand-text: var(--_lr-glass-brand-text, var(--lr-color-brand));
    --_lr-ari-hover-bg: var(--lr-app-rail-item-hover-bg, var(--lr-color-brand-quiet));
    --_lr-ari-hover-color: var(--lr-app-rail-item-hover-color, var(--_lr-ari-brand-text));
    --_lr-ari-active-bg: var(--lr-app-rail-item-active-bg, ${activeFill('var(--_lr-ari-hover-bg)')});
    --_lr-ari-active-color: var(--lr-app-rail-item-active-color, var(--lr-color-brand-on-quiet));
    --_lr-ari-current-bg: var(--lr-app-rail-item-current-bg, var(--lr-color-brand-quiet));
    --_lr-ari-current-hover-bg: var(--lr-app-rail-item-current-hover-bg, ${hoverFill('var(--_lr-ari-current-bg)')});
    /* Text follows the fill it is painted on: a hovered current row mixes from the current fill, so
       the current colour leads; a pressed one takes the pressed fill first, so the pressed colour does. */
    --_lr-ari-current-hover-color: var(
      --lr-app-rail-item-current-color,
      var(--lr-app-rail-item-hover-color, var(--lr-color-brand-on-quiet))
    );
    --_lr-ari-current-active-bg: var(--lr-app-rail-item-active-bg, ${activeFill('var(--_lr-ari-current-bg)')});
    --_lr-ari-current-active-color: var(
      --lr-app-rail-item-active-color,
      var(--lr-app-rail-item-current-color, var(--lr-color-brand-on-quiet))
    );
  }
  /* Everything this item rendered before it could own children: the link/button and its
     meta/end/toggle adornments. Carries the exact flex/gap/alignment :host itself used to declare
     -- moved here, not changed, so this row's own children measure identically either way. */
  .row {
    display: flex;
    align-items: center;
    gap: var(--_lr-ari-gap);
    inline-size: 100%;
    min-inline-size: 0;
  }
  [part="base"] {
    /* Anchors the absolutely-positioned [part="current-indicator"] below. */
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--_lr-ari-gap);
    /* Grows to the whole row on its own and absorbs every bit of shrinkage once an adornment is
       slotted, so the trailing wrappers keep their intrinsic width instead of squeezing. */
    flex: 1 1 auto;
    min-inline-size: 0;
    inline-size: 100%;
    min-block-size: max(
      ${minimumPointerTarget},
      var(--lr-icon-button-size),
      var(--lr-app-rail-item-min-block-size, var(--lr-icon-button-size))
    );
    padding-inline-start: var(--lr-app-rail-item-padding-inline-start, revert-layer);
    padding-inline-end: var(--lr-app-rail-item-padding-inline-end, revert-layer);
    border: 0;
    border-radius: var(--_lr-ari-radius);
    background: transparent;
    color: var(--lr-app-rail-item-color, var(--lr-color-text));
    font: inherit;
    /* After the "font" shorthand, which would otherwise reset font-size back to the inherited
       one -- mirrors lr-button's own --lr-button-font-size ordering. */
    font-size: var(--lr-app-rail-item-font-size, inherit);
    font-weight: var(--lr-app-rail-item-font-weight, inherit);
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    ${interactiveTransition}
  }
  /* Layered, so an unset per-edge padding above falls back to this shorthand. */
  @layer app-rail-item-padding {
    [part="base"] {
      padding: var(--lr-app-rail-item-padding, var(--lr-space-s));
    }
    :host([stacked]:not([icon-only])) [part="base"] {
      padding: var(--lr-app-rail-item-padding, var(--lr-space-2xs));
    }
  }
  /* Keep larger row targets on devices with touch input or without a hovering fine pointer. */
  @media (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
    :host(:not([icon-only])) [part="base"] {
      min-block-size: max(
        ${minimumPointerTarget},
        var(--lr-app-rail-item-min-block-size, var(--lr-icon-button-size))
      );
    }
  }
  [part="base"]:not([aria-disabled="true"]):hover {
    background: var(--_lr-ari-hover-bg);
    color: var(--_lr-ari-hover-color);
    ${tintedQuietText}
  }
  /* The current row paints the same brand-quiet fill hover does, so hover steps one mix tier past
     the current fill instead of repainting it unchanged. Mixing toward the theme partner narrows
     contrast with the loud brand color, so the foreground switches to brand-on-quiet unless an
     explicit current or hover color override is set. */
  [part="base"][aria-current="page"]:not([aria-disabled="true"]):hover:not(:active) {
    background: var(--_lr-ari-current-hover-bg);
    color: var(--_lr-ari-current-hover-color);
  }
  /* Pressed travels further along hover's own axis: the same brand-quiet fill mixed toward
     --lr-color-mix-partner, which follows the text colour, so it deepens on a light theme and
     lightens on a dark one rather than depending on a brightness multiplier's direction. */
  [part="base"]:not([aria-disabled="true"]):active {
    background: var(--_lr-ari-active-bg);
    color: var(--_lr-ari-active-color);
    ${tintedQuietText}
  }
  /* A pressed current item travels from the current fill, so a retinted current row presses from
     its own colour instead of jumping back to the brand tint. */
  [part="base"][aria-current="page"]:not([aria-disabled="true"]):active {
    background: var(--_lr-ari-current-active-bg);
    color: var(--_lr-ari-current-active-color);
  }
  [part="base"]:focus-visible {
    ${focusRing}
  }
  [part="base"][aria-disabled="true"] {
    ${disabledControl}
  }
  /* Inline var() fallbacks rather than :host-declared properties, so a consumer can set them on any
     ancestor and no :host declaration shadows that. ::part(base)[aria-current='page'] is invalid
     CSS -- an attribute selector cannot follow ::part -- so hijacking the shared
     --lr-color-brand-quiet/--lr-color-brand tokens was previously the only route, repainting every
     other element reading them. Unset, each falls back to the token used before. */
  [part="base"][aria-current="page"] {
    background: var(--_lr-ari-current-bg);
    color: var(--lr-app-rail-item-current-color, var(--_lr-ari-brand-text));
    ${tintedQuietText}
    font-weight: var(
      --lr-app-rail-item-current-font-weight,
      var(--lr-font-weight-semibold)
    );
    /* Inert (none) by default here -- full presentation already conveys current state through the
       indicator bar below plus the font-weight above. :host([icon-only]) re-declares this same
       custom property with a visible fallback, so an unset token still leaves full presentation
       byte-identical while icon-only gets a ring automatically (see that rule for why). */
    box-shadow: var(--lr-app-rail-item-current-ring, none);
  }
  /* Mirrors lr-conversation-item's shipped [part="active-indicator"] (same inset-inline/width/
     color token shape); rendered only while aria-current="page" (see the class doc), so it is
     absent whenever this rule would otherwise be inert. */
  [part="current-indicator"] {
    position: absolute;
    inset-block: 0;
    inset-inline: var(--lr-app-rail-item-current-indicator-inset-inline, 0 auto);
    inline-size: var(--lr-app-rail-item-current-indicator-width, var(--lr-size-2px));
    border-radius: var(--lr-radius-xs);
    background: var(--lr-app-rail-item-current-indicator-color, var(--lr-color-brand));
    pointer-events: none;
    z-index: var(--lr-layer-content);
  }
  [part="icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    /* Deliberately floors only the inline axis: [part='base']'s own min-block-size above already
       guarantees the row's tappable height, so flooring the block axis too would add nothing for
       target size while forcing every row to --lr-icon-button-size + 2x --lr-space-s. Unlike the
       row's own min-block-size hook, this one is not floor-clamped: the icon is decorative
       content, not itself a pointer target, so shrinking it never shrinks the row's own hit area. */
    inline-size: var(--lr-app-rail-item-icon-size, var(--lr-icon-button-size));
    min-inline-size: var(--lr-app-rail-item-icon-size, var(--lr-icon-button-size));
  }
  /* Nothing slotted into start: no icon column and, as a display:none flex item, no gap. */
  [part="meta"],
  [part="end"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
  }
  [part="meta"] {
    color: var(--lr-app-rail-item-meta-color, var(--lr-color-text-quiet));
    font-size: var(--lr-app-rail-item-meta-font-size, var(--lr-font-size-sm));
  }
  [part="label"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :host([icon-only]) [part="label"] {
    ${visuallyHidden}
  }
  :host([icon-only]) [part="base"] {
    justify-content: center;
    padding-inline: 0;
    /* Matches the icon-button hit-target footprint used elsewhere in this library instead of
       stretching across the rail's full icon column: flex-basis auto plus flex-grow 0 stops the
       row filling :host's own width (:host([icon-only]) below re-centers it there), and
       inline-size: auto lets aspect-ratio resolve the now-auto inline axis from the block axis
       above -- already floor-clamped to --lr-icon-button-size -- producing a square regardless of
       the floor's own value. */
    flex: 0 0 auto;
    /* var()-wrapped so an unset --lr-app-rail-item-icon-only-size still declares the exact same
       'auto' used value as before -- inline-size resolving through aspect-ratio against the row's
       own (block-size: auto, min-block-size floor-clamped) cross size. Set, both axes take the
       token directly instead, sizing the square independently of the row height; aspect-ratio
       then has nothing left to resolve, since neither axis is auto anymore. */
    inline-size: var(--lr-app-rail-item-icon-only-size, auto);
    block-size: var(--lr-app-rail-item-icon-only-size, auto);
    /* An explicit square size is independent of the labeled row height. The derived
       square retains the shared icon-button floor. Both enforce the pointer minimum. */
    min-inline-size: ${minimumPointerTarget};
    min-block-size: max(
      ${minimumPointerTarget},
      var(
        --lr-app-rail-item-icon-only-size,
        max(var(--lr-icon-button-size), var(--lr-app-rail-item-min-block-size, var(--lr-icon-button-size)))
      )
    );
    aspect-ratio: 1;
  }
  :host([icon-only]) .row {
    justify-content: center;
  }
  /* Presentation-aware: a full-height edge bar reads as a rendering glitch on the square
     icon-only tile, so it is suppressed there by default. --lr-app-rail-item-current-indicator-
     display restores it per instance. Full presentation is untouched -- [part="current-indicator"]'s
     own rule above declares no display at all, so it keeps its unconditional absolute-positioned
     bar exactly as before. */
  :host([icon-only]) [part="current-indicator"] {
    display: var(--lr-app-rail-item-current-indicator-display, none);
  }
  /* Non-color-only replacement for the bar suppressed above (WCAG 1.4.1): an inset ring, not
     merely a hue change, stays perceivable without color vision. Reuses the indicator's own color
     token so retheming one retints both. More specific than the generic
     [part="base"][aria-current="page"] rule above (which shares this same custom property with a
     'none' fallback), so this wins whenever icon-only applies -- a consumer setting the token on
     an ancestor overrides both rules identically. */
  :host([icon-only]) [part="base"][aria-current="page"] {
    box-shadow: var(
      --lr-app-rail-item-current-ring,
      inset 0 0 0 var(--lr-border-width-thin)
        var(--lr-app-rail-item-current-indicator-color, var(--lr-color-brand))
    );
  }
  /* Secondary text follows the label: clipped out of the narrow rail's layout while staying in the
     accessibility tree. clip-path (rather than [part="label"]'s position:absolute + clip) keeps the
     wrapper a flex item with no containing-block dependency of its own -- this element has no
     positioned ancestor inside the item. [part="end"] deliberately does NOT collapse: a badge or
     overflow trigger is the reason a consumer reaches for that slot at all. */
  :host([icon-only]) [part="meta"] {
    inline-size: var(--lr-size-1px);
    block-size: var(--lr-size-1px);
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  :host([icon-only][overlay-meta]) .row:has(> [part="meta"]:not([hidden])) {
    position: relative;
    display: grid;
    grid-auto-columns: max-content;
  }
  :host([icon-only][overlay-meta]) [part="base"] {
    grid-area: 1 / 1;
  }
  :host([icon-only][overlay-meta]) [part="end"] {
    grid-area: 1 / 2;
  }
  :host([icon-only][overlay-meta]) [part="meta"] {
    /* Keep the same sibling slot and anchor its overlay to the base control's grid area. */
    position: absolute;
    grid-area: 1 / 1 / 2 / 2;
    inset-block-start: 0;
    inset-inline-end: 0;
    inline-size: auto;
    block-size: auto;
    max-inline-size: 100%;
    overflow: visible;
    clip-path: none;
    pointer-events: none;
  }
  /* A sibling of [part="base"], never nested inside it (see the class doc). Always a fixed
     icon-button-sized square in BOTH presentations -- unlike [part="base"], it never carries a
     label to shrink around, so it needs no separate icon-only rule of its own. */
  [part="toggle"] {
    display: flex;
    flex: 0 0 auto;
    /* The square follows the token, but its used size never drops below the minimum pointer
       target, however small the requested value. */
    --_lr-ari-toggle-size: var(--lr-app-rail-item-toggle-size, var(--lr-icon-button-size));
    inline-size: max(${minimumPointerTarget}, var(--_lr-ari-toggle-size));
    block-size: max(${minimumPointerTarget}, var(--_lr-ari-toggle-size));
    min-inline-size: var(--lr-app-rail-item-toggle-size, var(--lr-icon-button-size));
    min-block-size: var(--lr-app-rail-item-toggle-size, var(--lr-icon-button-size));
    padding: 0;
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    /* Reuses [part="base"]'s own hover/active/focus tokens rather than introducing a second,
       disclosure-only set -- both controls belong to the same item and one retheme should recolor
       both consistently. */
    ${interactiveTransition}
    ${iconCentring}
  }
  [part="toggle"]:not(:disabled):hover {
    background: var(--_lr-ari-hover-bg);
    color: var(--_lr-ari-hover-color);
  }
  [part="toggle"]:not(:disabled):active {
    background: var(--_lr-ari-active-bg);
    color: var(--_lr-ari-active-color);
  }
  [part="toggle"]:focus-visible {
    ${focusRing}
  }
  [part="toggle"]:disabled {
    ${disabledControl}
  }
  /* icons.ts ships one right-pointing chevron and asks callers to transform the WRAPPING element.
     Open points down (the content below it), closed points along the reading direction --
     mirrors <lr-app-rail-group>'s own [part="toggle-icon"] exactly. */
  ${disclosureChevron({
    glyph: '[part="toggle-icon"]',
    expanded: '[part="toggle"][aria-expanded="true"] [part="toggle-icon"]',
    collapsedRtl: ':host(:dir(rtl)) [part="toggle"][aria-expanded="false"] [part="toggle-icon"]',
  })}
  /* A column stack of the slotted nested items, indented one step from this item's own row.
     Rendered only alongside [part="toggle"] (see the class doc); [hidden] while collapsed. */
  [part="children"] {
    display: flex;
    flex-direction: column;
    gap: var(--_lr-ari-gap);
    padding-inline-start: var(--lr-app-rail-item-indent, var(--lr-space-l));
    inline-size: 100%;
    min-inline-size: 0;
  }
  [part="tooltip"] {
    position: fixed;
    z-index: var(--lr-layer-dropdown);
    padding: var(--lr-size-0-25rem) var(--lr-space-s);
    ${overlaySurface}
    color: var(--lr-color-text);
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    font-size: var(--lr-font-size-sm);
    max-inline-size: var(
      --lr-positioner-available-inline-size,
      var(--lr-popover-viewport-clamp, calc(100vw - 2 * var(--lr-space-s)))
    );
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  :host([icon-only]) [part="toggle"],
  :host([icon-only]) [part="children"] {
    display: none;
  }
  /* stacked: the icon above a one-line label. icon-only wins when both are set. */
  :host([stacked]:not([icon-only])) .row {
    position: relative;
    flex: 1 1 auto;
    align-items: stretch;
  }
  :host([stacked]:not([icon-only])) [part="base"] {
    flex-direction: column;
    justify-content: center;
    gap: var(--lr-app-rail-item-gap, var(--lr-space-2xs));
    min-block-size: max(
      var(--lr-icon-button-size),
      var(--lr-app-rail-item-min-block-size, var(--lr-size-3rem))
    );
    font-size: var(--lr-app-rail-item-font-size, var(--lr-font-size-xs));
    text-align: center;
  }
  /* Neighbouring items and the screen edge leave no room for an outer ring. */
  :host([stacked]:not([icon-only])) [part="base"]:focus-visible {
    ${focusRingInset}
  }
  /* The icon takes its size from the font, so a glyph, an SVG and an icon element all follow it. */
  :host([stacked]:not([icon-only])) [part="icon"] {
    inline-size: auto;
    min-inline-size: 0;
    font-size: var(--lr-app-rail-item-icon-size, var(--lr-size-1-5rem));
    line-height: var(--lr-line-height-none);
  }
  :host([stacked]:not([icon-only])) [part="label"] {
    max-inline-size: 100%;
  }
  /* The badge starts over the icon's trailing half; a wide one moves back so it stays in the item. */
  :host([stacked]:not([icon-only])) [part="meta"] {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    font-size: var(--lr-app-rail-item-meta-font-size, var(--lr-font-size-xs));
    white-space: nowrap;
    pointer-events: none;
  }
  :host([stacked]:not([icon-only])) [part="meta"]::before {
    content: "";
    flex: 0 1 calc(50% + var(--lr-size-0-25rem));
  }
  :host([stacked]:not([icon-only])) [part="meta"] ::slotted(*) {
    flex: 0 0 auto;
    max-inline-size: 100%;
  }
  :host([stacked]:not([icon-only])) [part="current-indicator"] {
    inset-block: 0 auto;
    inset-inline: 0;
    inline-size: auto;
    block-size: var(--lr-app-rail-item-current-indicator-width, var(--lr-size-2px));
  }
  :host([stacked]:not([icon-only])) :is([part="end"], [part="toggle"], [part="children"]) {
    display: none;
  }
  /* highlight="row": the row paints the hover, press and current fills, and the base stays clear
     so the fill reads as one continuous shape behind base, meta, end and the disclosure. Each
     control keeps its own focus ring. */
  :host([highlight="row"]) [part="row"] {
    border-radius: var(--_lr-ari-radius);
    ${interactiveTransition}
  }
  :host([highlight="row"]) [part="row"] > [part="base"]:is(:hover, :active, [aria-current="page"]),
  :host([highlight="row"]:where(:not([disabled]))) [part="row"] > [part="toggle"]:where(:hover, :active) {
    background: transparent;
  }
  :host([highlight="row"]:not([disabled])) [part="row"]:hover {
    background: var(--_lr-ari-hover-bg);
    ${tintedQuietText}
  }
  /* Not while pressed, so the base's own pressed foreground wins over the row hover one. */
  :host([highlight="row"]:not([disabled])) [part="row"]:hover > [part="base"]:not(:active) {
    color: var(--_lr-ari-hover-color);
  }
  :host([highlight="row"][current]) [part="row"] {
    background: var(--_lr-ari-current-bg);
    ${tintedQuietText}
  }
  :host([highlight="row"][current]:not([disabled])) [part="row"]:hover {
    background: var(--_lr-ari-current-hover-bg);
  }
  :host([highlight="row"][current]:not([disabled])) [part="row"]:hover > [part="base"]:not(:active) {
    color: var(--_lr-ari-current-hover-color);
  }
  :host([highlight="row"]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active) {
    background: var(--_lr-ari-active-bg);
    ${tintedQuietText}
  }
  :host([highlight="row"]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active) > [part="base"] {
    color: var(--_lr-ari-active-color);
  }
  :host([highlight="row"][current]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active) {
    background: var(--_lr-ari-current-active-bg);
  }
  :host([highlight="row"][current]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active) > [part="base"] {
    color: var(--_lr-ari-current-active-color);
  }
  /* Forced colors replace every author fill with the page background, so the current item keeps
     Highlight and HighlightText through hover and press. Each selector repeats the specificity of
     the hover, press or highlight="row" rule it must outrank. */
  ${forcedColorsPart(':host(:not([highlight="row"]):not([disabled])) [part="row"] > [part="base"][aria-current="page"]:not([aria-disabled="true"])')}
  ${forcedColorsPart(
    ':host([highlight="row"][current]:not([disabled])) [part="row"], ' +
    ':host([highlight="row"][current]:not([disabled])) [part="row"]:hover, ' +
    ':host([highlight="row"][current]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active)',
  )}
  ${forcedColorsInsetFocus(':host([stacked]:not([icon-only]):not([disabled])) [part="base"][aria-current="page"]:not([aria-disabled="true"])')}
  ${forcedColorsInteractiveOutline(
    ':host(:not([highlight="row"]):not([disabled])) [part="row"] > [part="base"]:not([aria-current="page"], [aria-disabled="true"]), ' +
    ':host(:not([highlight="row"]):not([disabled])) [part="row"] > [part="toggle"]:not(:disabled)',
  )}
  @media (forced-colors: active) {
    :host([highlight="row"][current]:not([disabled])) [part="row"] > :is([part="base"], [part="meta"], [part="toggle"]),
    :host([highlight="row"][current]:not([disabled])) [part="row"]:hover > [part="base"]:not(:active),
    :host([highlight="row"][current]:not([disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active) > [part="base"] {
      color: HighlightText;
    }
    :host([highlight="row"]:not([current], [disabled])) [part="row"]:hover:not(:has(:focus-visible)) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([highlight="row"]:not([current], [disabled])) [part="row"]:active:has(> [part="base"]:active, > [part="toggle"]:active):not(:has(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host([disabled]) [part="row"],
    [part="base"][aria-disabled="true"],
    [part="toggle"]:disabled {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    :host([disabled][current]) [part="row"],
    :host(:not([highlight="row"])) [part="row"] > [part="base"][aria-current="page"][aria-disabled="true"] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
