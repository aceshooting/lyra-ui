import { css, type CSSResultGroup } from 'lit';
import { iconAction, iconActionActive, iconActionHover } from '../../../internal/icon-action.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { focusRing, focusRingOffsetInset, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import {
  anchoredPopupSettle,
  overlaySurface,
  overlaySurfaceFill,
} from '../../../internal/overlay-surface.styles.js';
import { hoverBridgeGeometry } from '../../../internal/hover-bridge.styles.js';

/* The clip below keeps the lower triangle of the square, which rotate: 45deg turns to point down:
   right for a popup above its anchor. Each other resolved side turns that same triangle to face
   its anchor, so the protruding tip and the two outward edges are the ones that stay visible. */
const arrowSideRotation = css`
  [part~='arrow-bottom'] { rotate: 225deg; }
  [part~='arrow-left'] { rotate: -45deg; }
  [part~='arrow-right'] { rotate: 135deg; }
`;

const overlayHostTriggerStyles = css`
  /* A flex box, not a line box: an inherited line height must not make the host taller than its
     trigger. flex-start keeps the trigger's own baseline as the baseline of the host. */
  :host { display: inline-flex; align-items: flex-start; }
  [part='trigger'] { display: inline-flex; align-items: center; }
  /* A crowded toolbar gives the host less room than its trigger asks for: the trigger gets shorter with it. */
  :host([data-compact]) [part='trigger'] { max-inline-size: 100%; }
  :host([data-compact]) [part='trigger'] > slot::slotted(*) { min-inline-size: 0; }
  :host([full-width-trigger]) { display: block; }
  :host([full-width-trigger]) [part='trigger'] { display: block; }
  :host([full-width-trigger]) [part='trigger'] > slot::slotted(*) {
    box-sizing: border-box;
    inline-size: 100%;
  }
  :host(:state(external-trigger)) { display: contents; }
  :host(:state(external-trigger)) [part='trigger'] { display: none; }
`;

/* Popover and tooltip share the arrow rules verbatim; only the size custom property differs, so
   each sheet declares its own copy against its own token name. */
export const styles: CSSResultGroup = [
  overlayHostTriggerStyles,
  css`  [part~='popup'] {
    /* Fixed from the start, not only once JS positions it on open, so the closed popup -- sized to
       its full slotted content -- never occupies a box in normal flow; otherwise it inflates its
       inline-block host to the popup's content size and that invisible but hit-testable box covers
       unrelated page content until the first click hands over to place(). Physical top/left, not
       inset-block-start/inset-inline-start: positioner.ts's place() overwrites them via
       style.left/style.top, which only cleanly overrides a same-property CSS default. Under RTL
       inset-inline-start resolves to the physical "right", leaving right:0 and the JS's left:Npx
       both active, and CSS2.1 over-constrained resolution in a direction:rtl containing block
       discards left -- pinning the popup to the viewport's right edge whatever Floating UI
       computed. */
    position: fixed;
    top: 0;
    /* policy-allow(physical-css): must stay the same physical property place() overwrites via
       style.left; inset-inline-start would leave right:0 active under RTL and over-constrained
       resolution would discard the JS-written left (see above). */
    left: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
    display: flex;
    flex-direction: column;
    /* --lr-overlay-inline-size is an assertive width (auto, shrink-to-fit, while unset). With it set
       and no explicit maximum, the cap falls back to the requested width rather than the 20rem
       default, so an assertive width is not silently clipped; the available space stays a hard
       limit either way. */
    inline-size: var(--lr-overlay-inline-size, auto);
    max-inline-size: min(var(--max-width, var(--lr-overlay-max-inline-size, var(--_lr-overlay-max-inline-size-default, var(--lr-overlay-inline-size, var(--lr-size-20rem))))), var(--lr-positioner-available-inline-size, var(--lr-size-20rem)));
    /* A floor for short content, itself capped by the available space so it never pushes the popup
       off-screen. The private arm lets a composing component (lr-context-menu) put its own
       component-scoped floor ahead of the shared one; it is only declared while that component's
       token is set. 0px is the used value of the initial auto here. */
    min-inline-size: min(
      var(--_lr-popup-min-inline-size, var(--lr-overlay-min-inline-size, 0px)),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-block-size: var(--lr-positioner-available-block-size, var(--lr-size-20rem));
    /* The outer popup frame clips rounded corners and lets [part~='content'] own scrolling so
       fractional DPR never creates phantom scrollbars on the outer shell. */
    overflow: hidden;
    /* The shared overlay-surface family (internal/overlay-surface.styles.ts), not the page-surface
       tokens this rule used to read directly: a popup is a floating surface, and an application has
       to be able to retint every popup without repainting every card and input behind them. */
    ${overlaySurface}
    color: var(--lr-overlay-color, inherit);
    /* Anchored overlay: a positioner-placed popup floating over page content, not a modal layer.
       Its own elevation tier, so a theme can raise anchored popups without touching dialogs. */
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
  }
  /* The popup lays out its own prose: a trigger inside an uppercase, nowrap, bold or end-aligned
     context (a table header, a heading, a toolbar) must not distort popup content or force it onto
     one line. */
  [part~='popup'] {
    white-space: normal;
    overflow-wrap: break-word;
    text-align: start;
    text-transform: none;
    letter-spacing: normal;
    font-weight: var(--lr-font-weight-normal);
  }
  [part~='hover-bridge'] {
    ${hoverBridgeGeometry}
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
  }
  [part~='popup'] { --_lr-popup-exit-transform: translateY(var(--lr-size-neg-0-25rem)); }
`,
  anchoredPopupSettle,
  css`  [part~='content'] {
    /* The composing component's floor is for this popup, not for one opened inside it. */
    --_lr-popup-min-inline-size: initial;
    min-block-size: 0;
    padding: var(--lr-overlay-content-padding, var(--lr-space-m));
    max-block-size: var(--lr-overlay-content-max-block-size, none);
    overflow: auto;
  }
  [part='close-button'] {
    --_lr-icon-button-color-default: var(--lr-color-text-quiet);
    --_lr-icon-button-background-hover-default: var(--lr-color-brand-quiet);
    --_lr-icon-button-color-hover-default: var(--lr-color-brand);
    --_lr-icon-button-color-active-default: var(--lr-icon-button-hover-color, var(--lr-color-brand));
    ${iconHitTarget}
    ${iconAction}
    ${iconCentring}
    align-self: flex-end;
    flex: none;
    margin: var(--lr-space-xs);
  }
  [part='close-button']:where(:not(:disabled):not([aria-disabled='true'])):hover {
    ${iconActionHover}
  }
  [part='close-button']:where(:not(:disabled):not([aria-disabled='true'])):active {
    ${iconActionActive}
  }
  [part='close-button']:focus-visible {
    ${focusRing}
    ${focusRingOffsetInset}
  }
  @media (forced-colors: active) {
    /* The inset ring lies on the Highlight fill of these states. */
    [part='close-button']:focus-visible:is(:hover, :active) { outline-color: HighlightText; }
  }
  /* An arrow protrudes past the popup's edge, so the popup opens its outer overflow for it while
     the inner content continues to own scrolling. */
  [part~='popup']:where([data-has-arrow]) { overflow: visible; }
  [part~='popup']:where([data-has-arrow]) [part~='content'] {
    --_lr-overlay-content-available: var(--lr-positioner-available-block-size, var(--lr-size-20rem));
    max-block-size: min(var(--lr-overlay-content-max-block-size, var(--_lr-overlay-content-available)), var(--_lr-overlay-content-available));
  }
  [part~='arrow'] {
    position: absolute;
    --_lr-overlay-arrow-size: calc(2 * var(--arrow-size, var(--lr-overlay-arrow-size, var(--lr-size-0-375rem))));
    inline-size: var(--_lr-overlay-arrow-size);
    block-size: var(--_lr-overlay-arrow-size);
    rotate: 45deg;
    /* Fill and edge only, never the radius arm: the arrow is a rotated square whose corners are
       already cut by the clip-path below, and rounding them would pull the tip away from the
       anchor. */
    ${overlaySurfaceFill}
    /* Only the two outward-facing edges of the rotated square read as the popup's border; the
       other two sit under the panel. */
    clip-path: polygon(100% 0, 100% 100%, 0 100%);
  }
`,
  arrowSideRotation,
];

export const tooltipStyles: CSSResultGroup = [
  overlayHostTriggerStyles,
  css`  :host([full-height-trigger]) { block-size: 100%; }
  :host([full-height-trigger]) [part='trigger'] { block-size: 100%; }
  :host([full-height-trigger]) [part='trigger'] > slot::slotted(*) {
    box-sizing: border-box;
    block-size: 100%;
  }
  /* position: absolute from the start, matching the mapped non-hoisted default. Physical top/left
     here too, for the same RTL over-constraint reason as the popover above. */
  /* policy-allow(physical-css): same physical property positioner.ts's place() writes; see above. */
  /* Intrinsic sizing must not depend on the placed inset: shrink-to-fit can rewrap on every
     shift when an absolute popup's containing block is narrower than its clipping boundary. */
  [part~='popup'] { position: absolute; top: 0; left: 0; z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover)); min-inline-size: 0; inline-size: max-content; max-inline-size: min(var(--max-width, var(--lr-tooltip-max-inline-size, var(--lr-size-20rem))), var(--lr-positioner-available-inline-size, 100vi)); max-block-size: var(--lr-positioner-available-block-size, 100vb); overflow-x: clip; overflow-y: auto; overflow-wrap: anywhere; padding: var(--lr-space-xs) var(--lr-space-s); border-radius: var(--lr-overlay-radius, var(--lr-radius-xs)); background: var(--lr-tooltip-bg, var(--lr-color-neutral)); color: var(--lr-tooltip-color, var(--lr-color-on-neutral)); font-size: var(--lr-font-size-sm); line-height: var(--lr-tooltip-line-height, var(--lr-line-height-compact)); box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)); }
  [part~='popup'] { --_lr-popup-exit-transform: none; }
  /* The bubble lays out its own prose: a trigger inside a nowrap/uppercase context (a table header,
     a toolbar) must not push the content onto one line or distort typography. */
  [part~='popup'] { white-space: normal; text-transform: none; letter-spacing: normal; }
`,
  anchoredPopupSettle,
  css`  /* Keep the arrow outside the scrolling content without allowing content past the panel. */
  [part~='popup']:where([data-has-arrow]) { overflow: visible; }
  [part~='popup']:where([data-has-arrow]) [part~='body'] {
    display: block;
    max-block-size: max(0px, calc(var(--lr-positioner-available-block-size, 100vb) - 2 * var(--lr-space-xs)));
    overflow: auto;
  }
  /* Clip non-overflowing tooltip and dialog surfaces so fractional DPR rounding never paints
     phantom scrollbars or adds an unintended focusable scroll container. */
  [part~='popup']:where([data-has-arrow]) [part~='body']:where(:not([data-overflowing])) {
    overflow: clip;
  }
  [part~='popup']:where(:not([data-has-arrow]):not([data-overflowing])) {
    overflow-y: clip;
  }
  [part~='arrow'] {
    position: absolute;
    --_lr-tooltip-arrow-size: calc(2 * var(--arrow-size, var(--lr-tooltip-arrow-size, var(--lr-size-0-375rem))));
    inline-size: var(--_lr-tooltip-arrow-size);
    block-size: var(--_lr-tooltip-arrow-size);
    rotate: 45deg;
    background: var(--lr-tooltip-bg, var(--lr-color-neutral));
  }
`,
  arrowSideRotation,
  css`  /* Forced colors repaint the bubble with the page Canvas and drop its shadow, which would leave
     it with no visible boundary over the text behind it: draw the edge, and the arrow's two
     outward edges, in CanvasText. */
  @media (forced-colors: active) {
    [part~='popup'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part~='arrow'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      clip-path: polygon(100% 0, 100% 100%, 0 100%);
    }
  }
`,
];
