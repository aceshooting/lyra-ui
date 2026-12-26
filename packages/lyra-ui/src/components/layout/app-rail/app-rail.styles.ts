import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsDivider, forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, unsafeCSS, type CSSResultGroup } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { minimumPointerTarget } from '../../../internal/minimum-pointer-target.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassHostStyles, glassSurfaceRules } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    /* Containing block for the SIBLING [part="resizer"], which [part="base"]'s own
       position: relative cannot anchor. Without it the absolute resizer resolves inset-block:0
       against the viewport: full viewport height, offscreen. */
    position: relative;
    /* Component-specific sizing, not shared design tokens: rethemeable without a raw literal
       leaking into the public API, like lr-dialog's --lr-dialog-overlay-color and lr-widget's
       --lr-widget-overlay-color. */
    --_lr-app-rail-width: var(--lr-size-15rem);
    --_lr-app-rail-icon-width: var(--lr-size-4rem);
    --_lr-app-rail-mobile-width: var(--lr-size-18rem);
    --_lr-app-rail-overlay-color: var(--lr-color-overlay);
  }

  [part="toggle"] {
    display: none;
    font: inherit;
    ${iconHitTarget}
    /* The size hook sets the box; the minimums above keep the pointer-target floor under it. */
    inline-size: var(--lr-app-rail-toggle-size, auto);
    block-size: var(--lr-app-rail-toggle-size, auto);
    box-sizing: border-box;
    border: var(--lr-app-rail-toggle-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-app-rail-toggle-radius, var(--lr-radius));
    background: var(--lr-app-rail-toggle-bg, var(--lr-color-surface));
    color: var(--lr-app-rail-toggle-color, var(--lr-color-text));
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  /* Collapsed placement. Static by default, so the insets below are inert until a consumer sets
     --lr-app-rail-toggle-position (fixed to float over content). Each inset is the authored
     logical offset plus the shared safe-area token for that logical edge (mirrored under RTL by
     tokens.styles.ts); an unset inset hook
     leaves its whole declaration invalid at computed-value time, which is auto. */
  :host([mode="mobile"]) [part="toggle"] {
    display: inline-flex;
    position: var(--lr-app-rail-toggle-position, static);
    z-index: var(--lr-layer-dropdown);
    inset-block-start: calc(var(--lr-app-rail-toggle-inset-block-start) + var(--lr-safe-area-top));
    inset-inline-start: calc(var(--lr-app-rail-toggle-inset-inline-start) + var(--lr-safe-area-inline-start));
  }
  :host([without-toggle][mode="mobile"]) [part="toggle"] {
    display: none;
  }
  :host([mode="mobile"][open]) [part="toggle"] {
    position: relative;
    z-index: calc(var(--lr-overlay-stack-index, var(--lr-layer-modal)) + 2);
  }
  /* Reparented into [part="panel"] (see app-rail.class.ts's placeToggle()) for exactly as long as
     the mobile overlay is open, so the shared focus trap -- scoped to the panel alone -- can reach
     it. A dedicated reserved row ahead of the header slot, never absolutely overlaid on top of it,
     so a wide/slotted header stays fully visible instead of being obscured by the close control. */
  /* In the open panel the toggle is a row of its own; the collapsed placement does not apply.
     Qualified like the placement rule so it out-specifies it. */
  :host([mode="mobile"]) [part="panel"] > [part="toggle"] {
    inset: auto;
  }
  [part="panel"] > [part="toggle"] {
    align-self: flex-end;
    flex: 0 0 auto;
    margin-block-start: var(--lr-space-s);
    margin-inline-end: var(--lr-space-s);
  }
  /* without-toggle only suppresses the OUTSIDE trigger (redundant once a consumer wires an external
     trigger via the trigger/for properties) -- once reparented inside the trapped panel it is the
     ONLY in-panel dismiss control, so it has to survive without-toggle instead of leaving the open
     panel with no in-panel close affordance at all. This selector out-specifies the hiding rule
     above by one compound (adding [part="panel"] >), so it always wins while both conditions
     hold. */
  :host([without-toggle][mode="mobile"]) [part="panel"] > [part="toggle"] {
    display: inline-flex;
  }
  /* without-close-button hides the in-panel close control for an application that renders its
     own; Escape and the backdrop still dismiss. Same specificity as the rule above and later, so
     it also wins when without-toggle is set. */
  :host([without-close-button][mode="mobile"]) [part="panel"] > [part="toggle"] {
    display: none;
  }
  [part="toggle-icon"] {
    display: inline-flex;
  }
  [part="toggle"]:hover {
    background: var(--lr-app-rail-toggle-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-app-rail-toggle-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  /* The hover fill mixed further toward --lr-color-mix-partner (the text colour), so the pressed
     step is always deeper than the hover step whichever way the theme runs. */
  [part="toggle"]:active {
    background: var(
      --lr-app-rail-toggle-active-bg,
      ${activeFill('var(--lr-app-rail-toggle-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-app-rail-toggle-active-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="toggle"]:focus-visible {
    ${focusRing}
  }

  [part="backdrop"] {
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
    transition: opacity var(--lr-transition-base), visibility var(--lr-transition-base);
    position: fixed;
    inset-block-start: var(--lr-app-rail-panel-inset-block-start, 0);
    inset-block-end: 0;
    inset-inline: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
    background: var(
      --lr-app-rail-overlay-color,
      var(--_lr-app-rail-overlay-color)
    );
  }

  [part="backdrop"]:where([data-open]) {
    opacity: 1;
    pointer-events: auto;
    visibility: visible;
  }

  /* [part="base"] and [part="panel"] are the SAME element, promoted in place for the mobile
     overlay as lr-widget's fullscreen mode does; a second element is impossible anyway, a
     light-DOM node assigning to one <slot> at a time. The part attribute switches names per
     render, so the two rulesets below are mutually exclusive. */
  [part="base"] {
    /* The resizer is anchored by :host (a sibling relationship), not by this element. */
    position: relative;
    display: flex;
    flex-direction: column;
    inline-size: var(--lr-app-rail-width, var(--_lr-app-rail-width));
    block-size: 100%;
    border-inline-end: var(
      --lr-app-rail-edge-border,
      var(--lr-border-width-thin) solid var(--lr-color-border-subtle)
    );
    background: var(
      --lr-app-rail-bg,
      var(--lr-color-surface)
    );
    --_lr-glass-surface-fill: var(--lr-app-rail-bg, var(--lr-color-surface));
    box-shadow: var(--lr-app-rail-shadow, none);
    padding-block-end: var(--lr-safe-area-bottom);
    overflow-y: auto;
    /* Pin the cross axis: with only overflow-y set, overflow-x computes from visible to auto and
       can add a spurious horizontal scrollbar when slotted header/footer content is wide. */
    overflow-x: clip;
    transition: inline-size var(--lr-transition-base);
  }
  /* The resizer-track below is transparent at rest, so while the resizer renders this edge is the
     only visible mark of that focusable separator (WCAG 2.2 SC 1.4.11) -- it stays on the
     control-grade token, like lr-split-panel's and lr-multi-split's dividers. */
  :host([resizable][mode="full"]:where(:not([frame="plain"]):not([placement="end"]))) [part="base"] {
    border-inline-end: var(
      --lr-app-rail-edge-border,
      var(--lr-border-width-thin) solid var(--lr-color-border)
    );
  }
  /* placement="end": the content-facing edge is inline-start, so the edge border moves there. */
  :host([placement="end"]) [part="base"] {
    border-inline-start: var(
      --lr-app-rail-edge-border,
      var(--lr-border-width-thin) solid var(--lr-color-border-subtle)
    );
    border-inline-end: 0;
  }
  :host([placement="end"][resizable][mode="full"]:where(:not([frame="plain"]))) [part="base"] {
    border-inline-start: var(
      --lr-app-rail-edge-border,
      var(--lr-border-width-thin) solid var(--lr-color-border)
    );
  }
  :host([mode="icon-only"]) [part="base"] {
    inline-size: var(--lr-app-rail-icon-width, var(--_lr-app-rail-icon-width));
  }
  :host([dragging]) [part="base"] {
    transition: none;
  }

  /* auto-hide: the resting strip keeps its inline footprint in the layout while the peeking rail
     paints wider over the content. The extra inline-size is taken back out of the margin box with
     a negative inline-end margin, so the host (and everything laid out beside it) never reflows.
     Both properties transition with the same timing, so their sum -- the footprint -- is constant
     at every frame of the expansion. Logical properties only: the overlay grows toward the inline
     end and mirrors under dir="rtl" with no second rule. */
  :host([auto-hide]:not([mode="mobile"])) [part="base"] {
    transition:
      inline-size var(--lr-transition-base),
      margin-inline-end var(--lr-transition-base);
  }
  :host([auto-hide][peeking]) [part="base"] {
    --_lr-app-rail-peek-full: var(
      --_lr-app-rail-peek-width,
      var(--lr-app-rail-width, var(--_lr-app-rail-width))
    );
    inline-size: var(--_lr-app-rail-peek-full);
    margin-inline-end: calc(
      var(--lr-app-rail-icon-width, var(--_lr-app-rail-icon-width)) - var(--_lr-app-rail-peek-full)
    );
    z-index: var(--lr-layer-dropdown);
    background: var(--lr-app-rail-peek-bg, var(--lr-color-surface-overlay));
    border-radius: var(--lr-app-rail-peek-radius, 0);
    box-shadow: var(--lr-app-rail-peek-shadow, var(--lr-shadow-l));
  }
  :host([auto-hide][peeking][frame="card"]) [part="base"] {
    margin-inline-end: calc(
      var(--_lr-app-rail-frame-gap) + var(--lr-app-rail-icon-width, var(--_lr-app-rail-icon-width)) -
        var(--_lr-app-rail-peek-full)
    );
    border-radius: var(--lr-app-rail-peek-radius, var(--lr-app-rail-frame-radius, var(--lr-radius)));
  }
  /* placement="end" peeks toward the content at its inline start instead. */
  :host([auto-hide][placement="end"]:not([mode="mobile"])) [part="base"] {
    transition:
      inline-size var(--lr-transition-base),
      margin-inline-start var(--lr-transition-base);
  }
  :host([auto-hide][peeking][placement="end"]) [part="base"] {
    margin-inline-start: calc(
      var(--lr-app-rail-icon-width, var(--_lr-app-rail-icon-width)) - var(--_lr-app-rail-peek-full)
    );
    margin-inline-end: 0;
  }
  :host([auto-hide][peeking][placement="end"][frame="card"]) [part="base"] {
    margin-inline-start: calc(
      var(--_lr-app-rail-frame-gap) + var(--lr-app-rail-icon-width, var(--_lr-app-rail-icon-width)) -
        var(--_lr-app-rail-peek-full)
    );
    margin-inline-end: var(--_lr-app-rail-frame-gap);
  }

  /* The hit target lies wholly OUTSIDE the rail's inline-end edge, so it never covers the rail's
     own scrollbar or the trailing edge of its items. Its width is the WCAG 2.5.8 minimum by
     default (rethemeable through --lr-app-rail-resizer-hit-area) and is floored at the shared
     --lr-icon-button-size only for coarse or hover-less pointers, below; the visible drag line
     stays a 3px bar on the separate [part='resizer-track'] child, flush with the rail edge.
     syncResizerPosition() pins the live inset to the measured edge. */
  [part="resizer"] {
    --_lr-app-rail-resizer-hit-area: var(--lr-app-rail-resizer-hit-area, ${minimumPointerTarget});
    position: absolute;
    inset-block: 0;
    inset-inline-end: calc(-1 * var(--_lr-app-rail-resizer-hit-area));
    inline-size: var(--_lr-app-rail-resizer-hit-area);
    z-index: var(--lr-app-rail-resizer-z-index, auto);
    display: flex;
    align-items: stretch;
    justify-content: flex-start;
    background: transparent;
    cursor: col-resize;
    touch-action: none;
  }
  /* placement="end": the handle lies outside the inline-start edge, its track flush with the rail. */
  :host([placement="end"]) [part="resizer"] {
    justify-content: flex-end;
  }
  [part="resizer-track"] {
    inline-size: var(--lr-size-3px);
    background: transparent;
    ${interactiveTransition}
  }
  [part="resizer"]:hover [part="resizer-track"] {
    background: var(--lr-app-rail-resizer-hover-bg, var(--lr-color-brand));
  }
  /* The drag itself: pointer capture keeps :active on the resizer for the whole gesture, so the
     track stays at the deeper mix until the pointer is released. */
  [part="resizer"]:active [part="resizer-track"] {
    background: var(
      --lr-app-rail-resizer-active-bg,
      ${activeFill('var(--lr-app-rail-resizer-hover-bg, var(--lr-color-brand))')}
    );
  }
  [part="resizer"]:focus-visible {
    ${focusRing}
  }
  @media (hover: none), (pointer: coarse) {
    [part="resizer"] {
      --_lr-app-rail-resizer-hit-area: max(
        var(--lr-icon-button-size),
        var(--lr-app-rail-resizer-hit-area, ${minimumPointerTarget})
      );
    }
  }

  /* Settled-closed mobile drawers leave layout entirely so an off-edge panel cannot expand
     scrollWidth or paint inside transformed/contained ancestors. */
  :host([mode="mobile"]) [part="panel"][hidden] {
    display: none !important;
    visibility: hidden;
    pointer-events: none;
  }
  :host([mode="mobile"]:not([open])) [part="panel"]:not([data-sliding]) {
    visibility: hidden;
    pointer-events: none;
  }
  [part="panel"] {
    position: fixed;
    /* 0 (the default) reproduces the prior flush-with-the-viewport-top edge; a nonzero override
       leaves room for a fixed app bar/status area above the drawer, matching [part="backdrop"]. */
    inset-block-start: var(--lr-app-rail-panel-inset-block-start, 0);
    inset-block-end: 0;
    inset-inline-start: 0;
    z-index: calc(var(--lr-overlay-stack-index, var(--lr-layer-modal)) + 1);
    display: flex;
    flex-direction: column;
    inline-size: min(
      var(--lr-app-rail-mobile-width, var(--_lr-app-rail-mobile-width)),
      var(--lr-app-rail-mobile-max-inline-size, 85vw)
    );
    /* 0 (the default) reproduces the flush-edged drawer described below; pairs naturally with a
       nonzero --lr-app-rail-panel-inset-block-start, which exposes the panel's top corners.
       Direction-aware per-corner overrides below: each defaults to this same uniform token, so an
       unset override reproduces today's four-equal-corner result exactly. The panel is always
       flush against its own inline-start edge (inset-inline-start: 0 below), so the
       -start-start/-end-start corners are the ones a flush drawer typically leaves square, and
       -start-end/-end-end are the ones away from that edge it typically rounds -- logical, so
       both pairs swap physical sides under dir="rtl" with no second rule. */
    border-start-start-radius: var(
      --lr-app-rail-panel-radius-start-start,
      var(--lr-app-rail-panel-radius, 0)
    );
    border-start-end-radius: var(
      --lr-app-rail-panel-radius-start-end,
      var(--lr-app-rail-panel-radius, 0)
    );
    border-end-start-radius: var(
      --lr-app-rail-panel-radius-end-start,
      var(--lr-app-rail-panel-radius, 0)
    );
    border-end-end-radius: var(
      --lr-app-rail-panel-radius-end-end,
      var(--lr-app-rail-panel-radius, 0)
    );
    /* [part="panel"] is this element's mobile OVERLAY promotion (see the [part="base"] note) -- a
       modal drawer over a scrim, hence the modal-panel surface. Docked in the page's flow,
       [part="base"] keeps --lr-color-surface: resting chrome, not an overlay. The shared modal
       surface family sits behind the component hook, like lr-drawer. */
    background: var(
      --lr-app-rail-panel-bg,
      var(--lr-overlay-surface, var(--lr-color-surface-container-highest))
    );
    --_lr-glass-surface-fill: var(
      --lr-app-rail-panel-bg,
      var(--lr-overlay-surface, var(--lr-color-surface-container-highest))
    );
    padding-block-end: var(--lr-safe-area-bottom);
    /* Both axes are tokenized together, unlike [part="base"]/[part="nav"]'s plain overflow-x:clip:
       a position: fixed descendant (a popup opened by a slotted/nav-item control, e.g. a slotted
       <lr-select>/<lr-menu>) is clipped by EITHER axis being anything other than visible,
       regardless of that descendant's own containing block -- clipping is a paint-level
       restriction on this box's whole rendered subtree, not a positioning-scheme opt-out. Per the
       CSS overflow spec, a lone visible axis paired with a non-visible one is itself computed as
       auto (still clipping) -- the same "spurious horizontal scrollbar" resolution rule
       [part="base"]'s own overflow-x:clip comment above describes for a single axis, just
       bidirectional here. An affected consumer therefore has to set BOTH tokens to visible
       together to actually stop the clipping, trading away the anti-scrollbar guarantee on the
       axis matching wide slotted content. */
    overflow-block: var(--lr-app-rail-panel-overflow-block, auto);
    overflow-inline: var(--lr-app-rail-panel-overflow-inline, clip);
    /* A one-pixel overshoot keeps fractional-width rasterized edges outside the viewport. */
    transform: translateX(calc(-100% - var(--lr-size-1px)));
  }
  [part="panel"][data-sliding] {
    transition: transform var(--lr-transition-base);
  }
  /* translateX is physical and CSS logical properties don't cover it, so RTL flips the offscreen
     direction with :dir() rather than internal/rtl.ts's JS helper -- that helper is for
     pointer/keyboard math CSS can't express at all. */
  :host(:dir(rtl)) [part="panel"] {
    transform: translateX(calc(100% + var(--lr-size-1px)));
  }
  /* placement="end" anchors the drawer at the inline-end edge and parks it past that edge. */
  :host([placement="end"]) [part="panel"] {
    inset-inline-start: auto;
    inset-inline-end: 0;
    transform: translateX(calc(100% + var(--lr-size-1px)));
  }
  :host([placement="end"]:dir(rtl)) [part="panel"] {
    transform: translateX(calc(-100% - var(--lr-size-1px)));
  }
  /* Settled open is transform: none, NOT translateX(0): any non-none transform, identity included,
     is a containing block for position: fixed descendants and would trap consumer-slotted
     dropdowns/tooltips in the open panel (lyra-ui positions popups position: fixed via Floating UI,
     with settled descendants free to use viewport positioning). The parked transform to none
     still interpolates: none is the identity. */
  :host([mode="mobile"][open]) [part="panel"] {
    transform: none;
    /* Keep the modal elevation inside the viewport only while the drawer is visible. */
    box-shadow: var(
      --lr-app-rail-panel-shadow,
      var(--lr-overlay-shadow-modal, var(--lr-shadow-l))
    );
  }

  [part="header"] {
    padding: var(--lr-app-rail-header-padding, var(--lr-space-m));
    /* auto (the default) is min-block-size's own initial value, so unset reproduces today's exact
       height -- including this flex item's own content-based automatic minimum size, which a
       literal 0 would silently discard. Set it to reserve room for header content that mounts or
       resizes asynchronously (e.g. an avatar image). Mirrors --lr-command-palette-search-min-
       height's identical auto-default shape. */
    min-block-size: var(--lr-app-rail-header-min-block-size, auto);
    border-block-end: var(
      --lr-app-rail-header-border,
      var(--lr-border-width-thin) solid var(--lr-color-border-subtle)
    );
  }
  [part="header"][hidden],
  :host([without-header]) [part="header"] {
    display: none;
  }
  /* Row layout only while the opt-in collapse control is actually rendered, so a rail without it
     keeps [part="header"]'s original block formatting byte-for-byte. A hidden header stays hidden:
     an auto-hide strip renders no collapse control and may have nothing else to show. */
  :host([collapsible]:not([mode="mobile"])) [part="header"]:not([hidden]) {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
  }
  /* Stacks the brand above the collapse control, which auto-hide replaces with the pin; the
     peeking header keeps the pinned rail's row. */
  :host([collapsible]:not([auto-hide])[mode="icon-only"]) [part="header"] {
    flex-direction: column;
  }
  [part="collapse-toggle"] {
    display: inline-flex;
    flex: 0 0 auto;
    /* Pushed to the trailing edge with an auto margin rather than justify-content, so slotted
       header content keeps whatever alignment it had. Logical, so RTL flips it. */
    margin-inline-start: auto;
    font: inherit;
    inline-size: var(--lr-app-rail-collapse-toggle-size, var(--lr-icon-button-size));
    block-size: var(--lr-app-rail-collapse-toggle-size, var(--lr-icon-button-size));
    min-inline-size: max(${minimumPointerTarget}, var(--lr-icon-button-size));
    min-block-size: max(${minimumPointerTarget}, var(--lr-icon-button-size));
    padding: 0;
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-app-rail-collapse-toggle-color, var(--lr-color-text));
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  @media (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
    [part="collapse-toggle"] {
      min-inline-size: ${minimumPointerTarget};
      min-block-size: ${minimumPointerTarget};
    }
  }
  :host([collapsible][mode="icon-only"]) [part="collapse-toggle"] {
    margin-inline-start: 0;
  }
  [part="collapse-toggle"]:hover {
    background: var(--lr-app-rail-collapse-toggle-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-app-rail-collapse-toggle-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="collapse-toggle"]:active {
    background: var(
      --lr-app-rail-collapse-toggle-active-bg,
      ${activeFill('var(--lr-app-rail-collapse-toggle-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-app-rail-collapse-toggle-active-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="collapse-toggle"]:focus-visible {
    ${focusRing}
  }
  /* icons.ts ships one right-pointing chevron and asks callers to rotate the WRAPPING element --
     never a second mirrored glyph. Expanded, the control points at the edge the rail collapses
     toward; collapsed, at the edge it expands toward; both flip under RTL. */
  [part="collapse-icon"] {
    display: inline-flex;
  }
  [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: rotate(180deg);
  }
  /* The collapsed state is read off the control's own rendered aria-expanded rather than a second
     :host() qualifier, so the four orientations stay one readable pair of rules; :where() keeps
     the state qualifier at zero specificity, as the rest of this package's state rules do. */
  [part="collapse-toggle"]:where([aria-expanded="false"]) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: none;
  }
  :host(:dir(rtl)) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: none;
  }
  :host(:dir(rtl)) [part="collapse-toggle"]:where([aria-expanded="false"]) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: rotate(180deg);
  }
  /* placement="end" collapses toward the opposite edge, so each orientation above inverts. */
  :host([placement="end"]) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: none;
  }
  :host([placement="end"]) [part="collapse-toggle"]:where([aria-expanded="false"]) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: rotate(180deg);
  }
  :host([placement="end"]:dir(rtl)) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: rotate(180deg);
  }
  :host([placement="end"]:dir(rtl)) [part="collapse-toggle"]:where([aria-expanded="false"]) [part="collapse-icon"]:where(:not([data-custom-glyph])) {
    transform: none;
  }
  /* Row layout for the header only while it can hold the pin control; the hidden resting-strip
     header (no slotted content, no pin) stays display: none. */
  :host([auto-hide]:not([mode="mobile"])) [part="header"]:not([hidden]) {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
  }
  :host([auto-hide][mode="icon-only"]:not([peeking])) [part="header"] {
    justify-content: center;
  }
  [part="pin-button"] {
    display: inline-flex;
    flex: 0 0 auto;
    margin-inline-start: auto;
    font: inherit;
    ${iconHitTarget}
    padding: 0;
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-app-rail-pin-color, var(--lr-color-text));
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  /* Pinned hover and press mix from an authored pressed fill. With none set, both privates stay
     invalid at computed-value time, so the plain hover and press fills below apply unchanged. */
  [part="pin-button"]:where([aria-pressed="true"]) {
    color: var(--lr-app-rail-pin-pressed-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
    background: var(--lr-app-rail-pin-pressed-bg, transparent);
    --_lr-app-rail-pin-hover-bg: ${hoverFill('var(--lr-app-rail-pin-pressed-bg)')};
    --_lr-app-rail-pin-active-bg: ${activeFill('var(--lr-app-rail-pin-pressed-bg)')};
  }
  [part="pin-button"]:hover {
    background: var(--_lr-app-rail-pin-hover-bg, var(--lr-app-rail-pin-hover-bg, var(--lr-color-brand-quiet)));
    color: var(--lr-app-rail-pin-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="pin-button"]:where([aria-pressed="true"]):hover {
    color: var(--lr-app-rail-pin-pressed-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="pin-button"]:active {
    background: var(--_lr-app-rail-pin-active-bg, ${activeFill('var(--lr-app-rail-pin-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-app-rail-pin-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="pin-button"]:where([aria-pressed="true"]):active {
    color: var(--lr-app-rail-pin-pressed-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }
  [part="pin-button"]:focus-visible {
    ${focusRing}
  }
  [part="pin-icon"] {
    display: inline-flex;
  }
  [part="footer"] {
    padding: var(--lr-app-rail-footer-padding, var(--lr-space-m));
    border-block-start: var(
      --lr-app-rail-footer-border,
      var(--lr-border-width-thin) solid var(--lr-color-border-subtle)
    );
  }
  [part="footer"][hidden] {
    display: none;
  }
  [part="nav"] {
    flex: 1 1 auto;
    overflow-y: auto;
    /* Pin the cross axis (see [part="base"]): overflow-y alone forces overflow-x to auto. */
    overflow-x: clip;
    /* Unset, each falls back to the same token this rule hard-coded before either property
       existed, so the rail's rest/vertical rhythm is unchanged. */
    padding: var(--lr-app-rail-nav-padding, var(--lr-space-s));
    display: flex;
    flex-direction: column;
    gap: var(--lr-app-rail-nav-gap, var(--lr-space-xs));
  }
  :host([content-only][mode="icon-only"]:not([peeking])) [part="nav"] { display: none; }
  :host([mode="icon-only"]:not([peeking])) [part="nav"] {
    align-items: center;
  }
  :host([mode="icon-only"]:not([peeking])) ::slotted(${unsafeCSS(tag('app-rail-item'))}) {
    max-inline-size: var(
      --lr-app-rail-icon-width,
      var(--_lr-app-rail-icon-width)
    );
  }

  @media (prefers-reduced-motion: reduce) {
    [part="backdrop"] { transition: none; }
    [part="base"],
    [part="panel"],
    [part="toggle"],
    [part="collapse-toggle"],
    [part="pin-button"],
    [part="resizer-track"] {
      transition: none !important;
    }
  }

  :host([frame="card"]:not([mode="mobile"])) {
    display: flow-root;
    --_lr-app-rail-frame-gap: var(--lr-app-rail-frame-gap, var(--lr-space-s));
  }
  :host([frame="card"]) [part="base"] {
    margin: var(--_lr-app-rail-frame-gap);
    block-size: calc(100% - 2 * var(--_lr-app-rail-frame-gap));
    border: var(--lr-app-rail-frame-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    border-inline-end: var(
      --lr-app-rail-edge-border,
      var(--lr-app-rail-frame-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle))
    );
    border-radius: var(--lr-app-rail-frame-radius, var(--lr-radius));
    box-shadow: var(--lr-app-rail-frame-shadow, var(--lr-shadow-s));
  }
  :host([frame="card"][placement="end"]) [part="base"] {
    border-inline-start: var(
      --lr-app-rail-edge-border,
      var(--lr-app-rail-frame-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle))
    );
    border-inline-end: var(--lr-app-rail-frame-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
  }
  :host([frame="card"]) [part="resizer"] {
    inset-block: var(--_lr-app-rail-frame-gap);
    inset-inline-end: calc(var(--_lr-app-rail-frame-gap) - var(--_lr-app-rail-resizer-hit-area));
  }
  :host([frame="plain"]) [part="base"] {
    border-inline-end: var(--lr-app-rail-edge-border, none);
    background: var(--lr-app-rail-bg, transparent);
  }
  :host([frame="plain"][placement="end"]) [part="base"] {
    border-inline-start: var(--lr-app-rail-edge-border, none);
    border-inline-end: 0;
  }
  /* Forced colors repaint every author fill with the page background and drop shadows, so the
     pinned state, the engaged resize handle and the open drawer's free edge get system colours. */
  ${forcedColorsPart('[part="pin-button"][aria-pressed="true"]')}
  ${forcedColorsInteractiveOutline('[part="toggle"], [part="collapse-toggle"], [part="pin-button"]:not([aria-pressed="true"])')}
  ${forcedColorsDivider('', '[part="resizer"]:is(:hover, :active, :focus-visible) [part="resizer-track"]')}
  @media (forced-colors: active) {
    :host([mode="mobile"][open]) [part="panel"] {
      border-inline-end: var(--lr-border-width-thin) solid CanvasText;
    }
    :host([mode="mobile"][open][placement="end"]) [part="panel"] {
      border-inline-start: var(--lr-border-width-thin) solid CanvasText;
      border-inline-end: 0;
    }
  }
  @media (forced-colors: active) {
    :host([frame="plain"]) [part="base"] {
      border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    }
    :host([frame="plain"][placement="end"]) [part="base"] {
      border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border);
      border-inline-end: 0;
    }
  }

`, glassIndependentRootStyles, glassScrollLayerStyles, glassSurfaceRules(':host(:not([frame="plain"])) [part="base"]', true), glassSurfaceRules('[part~="panel"]', true), glassHostStyles];
