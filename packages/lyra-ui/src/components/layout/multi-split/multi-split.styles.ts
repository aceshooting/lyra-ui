import { forcedColorsDivider } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
    /* Component-specific, not a shared token: lets a consumer retheme without a raw literal in
       the public API -- matches lr-app-rail's --lr-app-rail-overlay-color. */
    --_lr-multi-split-overlay-color: var(--lr-color-overlay);
    /* A real target gutter, not a pseudo element over the neighbors: only the centered line
       paints, the whole track takes pointer/keyboard input. */
    --_lr-multi-split-divider-target-size: max(
      var(--lr-icon-button-size),
      var(--lr-size-3px)
    );
    /* The painted hairline's own thickness, independent of the target-size track above. Only
       the ::before inset calc below reads this -- the WCAG 2.5.8 pointer target stays governed
       solely by --lr-multi-split-divider-target-size, so retuning one can never shrink the
       other. */
    --_lr-multi-split-divider-thickness: var(--lr-size-3px);
    /* The rail a per-panel collapsed panel (collapsedPanels) clamps to along the resize axis.
       Resolved on the host so panels inherit it through the flat tree. */
    --_lr-multi-split-collapsed-panel-size: var(
      --lr-multi-split-collapsed-panel-size,
      var(--lr-size-2-5rem)
    );
    --_lr-multi-split-divider-color: var(--lr-color-border);
    --_lr-multi-split-divider-hover-color: var(--lr-color-brand);
    --_lr-multi-split-divider-active-color: ${activeFill('var(--lr-color-brand)')};
  }
  .allocation {
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .allocation-reservation {
    max-block-size: 100%;
    pointer-events: none;
  }
  .allocation-reservation[hidden] {
    display: none;
  }
  [part="base"] {
    --_lr-multi-split-panel-min: 0;
    --_lr-multi-split-gutters: 0;
    display: flex;
    /* Anchor for the absolutely-positioned 'floating' overlay panel, set inline by updated(). */
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
  }
  ::slotted(*) {
    /* No-JS/first-hydration fallback; an inline flex value replaces it once child count and live
       sizes are observable. */
    flex: 1 1 0;
    min-inline-size: var(--_lr-multi-split-panel-min, 0);
    max-inline-size: 100%;
    /* Panels own their overflow. The zero block minimum lets a fixed-height split shrink flex
       items rather than let long content expand the base into following content. */
    min-block-size: 0;
    max-block-size: 100%;
    overflow: auto;
    overflow-wrap: break-word;
    /* box-sizing does not inherit across the slot boundary, so a slotted panel with its own
       padding/border would otherwise overflow the percent/flex-basis allocation computed for its
       content-box. */
    box-sizing: border-box;
  }
  /* The display above is author-origin, so it outranks the UA stylesheet's own
     '[hidden] { display: none }' -- restating it keeps a hidden panel (including the 'floating'
     drawer's closed state, applied via applyOwnedPanelHidden()) actually invisible. '!important'
     is required, not stylistic: per CSS Cascade 5's shadow-tree encapsulation-context ordering, a
     normal-weight rule in the slotted element's OWN (light-DOM) tree already outranks a
     same-specificity ::slotted() rule declared in this shadow tree, so any author 'display' rule
     targeting the panel directly would otherwise silently win and re-show it. Only '!important'
     reverses that so this (inner) tree wins. The :not([hidden='until-found' i]) carve-out
     matches every other ::slotted([hidden]) override in the library. */
  ::slotted([hidden]:not([hidden="until-found" i])) {
    display: none !important;
  }
  :host([orientation="vertical"]) [part="base"] {
    flex-direction: column;
  }
  :host([orientation="vertical"]) ::slotted(*),
  :host([data-effective-orientation="vertical"]) ::slotted(*) {
    min-inline-size: 0;
    min-block-size: var(--_lr-multi-split-panel-min, 0);
  }
  :host([data-effective-orientation="horizontal"]) ::slotted(*) {
    min-inline-size: var(--_lr-multi-split-panel-min, 0);
    min-block-size: 0;
  }
  [part="divider"] {
    position: relative;
    flex: 0 0 auto;
    inline-size: var(
      --lr-multi-split-divider-target-size,
      var(--_lr-multi-split-divider-target-size)
    );
    min-block-size: min(
      100%,
      var(
        --lr-multi-split-divider-target-size,
        var(--_lr-multi-split-divider-target-size)
      )
    );
    max-block-size: 100%;
    background: transparent;
    cursor: col-resize;
    touch-action: none;
  }
  /* Paint the narrow visual rule inside the allocated target track. */
  [part="divider"]::before {
    content: "";
    position: absolute;
    inset-block: 0;
    inset-inline: calc(
      (
          100% -
            var(
              --lr-multi-split-divider-thickness,
              var(--_lr-multi-split-divider-thickness)
            )
        ) / 2
    );
    background: var(
      --lr-multi-split-divider-color,
      var(--_lr-multi-split-divider-color)
    );
    pointer-events: none;
    ${interactiveTransition}
  }
  /* :where() drops this from (0,3,0) to (0,1,0); at (0,3,0) its cursor: row-resize out-ranks the
     (0,2,0) [part='divider'][aria-disabled='true'] rule below, and a divider beside a collapsed
     pane advertises a drag it refuses. */
  :host(:where([orientation="vertical"])) [part="divider"],
  :host(:where([data-effective-orientation="vertical"])) [part="divider"] {
    inline-size: 100%;
    min-inline-size: min(
      100%,
      var(
        --lr-multi-split-divider-target-size,
        var(--_lr-multi-split-divider-target-size)
      )
    );
    max-inline-size: 100%;
    min-block-size: 0;
    block-size: var(
      --lr-multi-split-divider-target-size,
      var(--_lr-multi-split-divider-target-size)
    );
    cursor: row-resize;
  }
  :host(:where([orientation="vertical"])) [part="divider"]::before,
  :host(:where([data-effective-orientation="vertical"])) [part="divider"]::before {
    inset-block: calc(
      (
          100% -
            var(
              --lr-multi-split-divider-thickness,
              var(--_lr-multi-split-divider-thickness)
            )
        ) / 2
    );
    inset-inline: 0;
  }
  /* orientationBreakpoint's live axis, present only when that feature is opted into (updated()).
     Equal specificity to the authored orientation rules above, so source order wins when the
     effective axis diverges. */
  :host([data-effective-orientation="vertical"]) [part="base"] {
    flex-direction: column;
  }
  :host([data-effective-orientation="horizontal"]) [part="base"] {
    flex-direction: row;
  }
  /* The effective-vertical axis shares the authored vertical rules above; the effective-horizontal
     rules below override the authored orientation by source order and must stay under the
     [part='divider'][aria-disabled='true'] cursor rule. */
  :host(:where([data-effective-orientation="horizontal"])) [part="divider"] {
    min-inline-size: 0;
    inline-size: var(
      --lr-multi-split-divider-target-size,
      var(--_lr-multi-split-divider-target-size)
    );
    min-block-size: min(
      100%,
      var(
        --lr-multi-split-divider-target-size,
        var(--_lr-multi-split-divider-target-size)
      )
    );
    max-block-size: 100%;
    block-size: auto;
    cursor: col-resize;
  }
  :host(:where([data-effective-orientation="horizontal"]))
    [part="divider"]::before {
    inset-block: 0;
    inset-inline: calc(
      (
          100% -
            var(
              --lr-multi-split-divider-thickness,
              var(--_lr-multi-split-divider-thickness)
            )
        ) / 2
    );
  }
  /* The engaged fills skip a disabled divider (beside a collapsed pane), which can still hold
     programmatic focus as the collapse-focus fallback: it keeps its focus ring but never tints like
     a resize it refuses. :where() keeps the specificity of the rules unchanged. */
  [part="divider"]:where(:not([aria-disabled="true"])):hover::before {
    background: var(
      --lr-multi-split-divider-hover-color,
      var(--_lr-multi-split-divider-hover-color)
    );
  }
  /* Keyboard focus tints the hairline like hover, matching lr-split-panel and lr-dock-panel, so
     the hover token restyles the focused divider too. Before :active, so a focused drag still
     shows the pressed mix. */
  [part="divider"]:where(:not([aria-disabled="true"])):focus-visible::before {
    background: var(
      --lr-multi-split-divider-hover-color,
      var(--_lr-multi-split-divider-hover-color)
    );
  }
  /* Pointer capture holds :active for the whole gesture, so the deeper mix persists from mousedown
     to release; a divider beside a collapsed pane never reaches it -- [aria-disabled='true'] below
     removes its pointer events. */
  [part="divider"]:where(:not([aria-disabled="true"])):active::before {
    background: var(
      --lr-multi-split-divider-active-color,
      var(--_lr-multi-split-divider-active-color)
    );
  }
  [part="divider"]:focus-visible {
    ${focusRing}
  }
  /* The divider beside a rail/floating-collapsed pane (isDividerDisabled()). The collapsing
     panel's live flex/order/inline-size are set inline by updated(); only the divider's drag/hover
     affordance and the floating panel's elevation stay stylesheet rules. Beside a 'floating' pane
     (drawer open or closed) the divider also releases its track and hairline below, so the other
     pane(s) take the full split; beside a 'rail' pane it keeps both. */
  [part="divider"][aria-disabled="true"] {
    cursor: default;
    pointer-events: none;
  }
  /* Keyed off the host's client-only data-collapse-state plus the divider's own aria-disabled, so
     the server paint (which cannot hide the pane either) keeps today's gutter. At (0,4,0) this
     must stay above every (0,2,0) orientation rule regardless of source order: never flatten any
     part of it with :where(), since out-ranking those sibling rules is the point here. A zero flex
     basis sets the main size on either axis, overriding every target-size variant, but not a
     minimum, so keep BOTH minimum resets: an authored vertical split whose effective axis is
     horizontal still carries a main-axis min-inline-size from the vertical rule. It sets no
     cursor, so it does not interact with the :where() flattening of the orientation rules. The
     divider stays focusable; its focus outline still draws around the zero-size box. */
  :host([data-collapse-state="floating"]) [part="divider"][aria-disabled="true"] {
    flex: 0 0 0;
    min-inline-size: 0;
    min-block-size: 0;
  }
  :host([data-collapse-state="floating"])
    [part="divider"][aria-disabled="true"]::before {
    content: none;
  }
  /* The 'floating' overlay card. flex and order stay inline, set by updated() from the live
     sizes[i] percent -- the value 'wide' renders at, so un-floating never jumps; retune via
     .sizes, since the live sync undoes a direct override of those two. inline-size is also set
     inline, but wrapped as a var() reading --lr-multi-split-floating-panel-inline-size with the
     live percent as its fallback -- that fallback keeps it byte-identical when unset, while the
     custom property itself is a durable seam a consumer can set (e.g. on an ancestor) to override
     the geometry at normal specificity, without !important, and without it being undone by the
     next live-sync render. position is a fixed default a consumer overrides at normal specificity
     without !important; the block insets and the inset-inline-* edge below read
     --lr-multi-split-floating-panel-inset, whose 0 fallback keeps an unset drawer flush with
     [part="base"] exactly as before, so one declaration insets the drawer on all three of its
     anchored edges instead of restating the two logical properties per direction. z-index
     above [part="backdrop"] covers the drawer's scrim. */
  ::slotted([data-collapse-state="floating"]) {
    position: absolute;
    inset-block: var(--lr-multi-split-floating-panel-inset, 0);
    z-index: var(--lr-layer-content);
    /* The shared modal surface family (internal/overlay-surface.styles.ts), like the lr-page and
       lr-app-rail drawers: one --lr-overlay-surface retints every modal panel, and the raised
       container role keeps the drawer distinct from the page behind it in dark mode. */
    background: var(--lr-overlay-surface, var(--lr-color-surface-container-highest));
    border-radius: var(--lr-radius);
    /* Modal tier: a drawer above its own scrim ([part='backdrop'] below), not an anchored popup. */
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-l));
  }
  /* Forced colors drop the drawer's fill and shadow; an outline keeps its edge against the panes
     behind it without changing the slotted panel's own box. */
  @media (forced-colors: active) {
    ::slotted([data-collapse-state="floating"]) {
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  /* The drawer's anchor edge mirrors collapse (LOGICAL 'start'/'end', per its property doc),
     already reflected on the host, so no per-panel marker is needed; collapse is never both, so
     exactly one rule matches. */
  :host([collapse="start"]) ::slotted([data-collapse-state="floating"]) {
    inset-inline-start: var(--lr-multi-split-floating-panel-inset, 0);
  }
  :host([collapse="end"]) ::slotted([data-collapse-state="floating"]) {
    inset-inline-end: var(--lr-multi-split-floating-panel-inset, 0);
  }
  /* The 'floating' drawer's scrim, rendered only while collapseState is 'floating' and open (see
     render()). Absolute against [part="base"], not viewport-fixed like lr-app-rail's mobile
     backdrop -- the floating panel is positioned against this component's box, never the page. */
  [part="backdrop"] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-base);
    background: var(
      --lr-multi-split-overlay-color,
      var(--_lr-multi-split-overlay-color)
    );
  }
  /* Safety net: rail-clamped content can overflow the fixed rail width, so clip rather than blow
     out the layout; the panel's content should adapt itself, e.g. via a container query. */
  ::slotted([data-collapse-state="rail"]),
  ::slotted([data-panel-collapsed]) {
    overflow: hidden;
  }
  ${forcedColorsDivider("[part='divider']::before", "[part='divider']:is(:hover, :focus-visible, :active):not([aria-disabled='true'])::before")}
  /* A disabled divider reads GrayText under forced colors instead of the enabled CanvasText. */
  @media (forced-colors: active) {
    [part='divider'][aria-disabled='true']::before {
      background-color: GrayText;
    }
  }
`;
