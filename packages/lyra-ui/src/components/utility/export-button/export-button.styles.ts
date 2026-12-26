import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { anchoredPopupOpen, anchoredPopupReveal, overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: inline-block;
    position: relative;
    --_lr-export-button-background: var(--lr-color-surface);
    --_lr-export-button-color: var(--lr-color-text);
    --_lr-export-button-border: var(--lr-color-border);
    --_lr-export-button-hover-background: var(--lr-color-surface);
    --_lr-export-button-hover-color: var(--lr-color-text);
    --_lr-export-button-hover-border: var(--lr-color-brand);
    --_lr-export-button-active-background: ${activeFill('var(--lr-export-button-hover-bg, var(--lr-color-surface))')};
    --_lr-export-button-active-color: var(--lr-color-text);
    --_lr-export-button-active-border: var(--lr-color-brand);
  }
  :host([appearance='outlined']) {
    --_lr-export-button-background: transparent;
    --_lr-export-button-color: var(--lr-color-brand);
    --_lr-export-button-border: var(--lr-color-border-strong);
    --_lr-export-button-hover-background: var(--lr-color-brand-quiet);
    --_lr-export-button-hover-color: var(--lr-color-brand);
    --_lr-export-button-hover-border: var(--lr-color-brand);
    --_lr-export-button-active-background: ${activeFill('var(--lr-export-button-hover-bg, var(--lr-color-brand-quiet))')};
    --_lr-export-button-active-color: var(--lr-color-brand);
    --_lr-export-button-active-border: var(--lr-color-brand);
  }
  :host([appearance='quiet']) {
    --_lr-export-button-background: transparent;
    --_lr-export-button-color: var(--lr-color-text-quiet);
    --_lr-export-button-border: var(--lr-color-border);
    --_lr-export-button-hover-background: var(--lr-color-brand-quiet);
    --_lr-export-button-hover-color: var(--lr-color-text-quiet);
    --_lr-export-button-hover-border: var(--lr-color-brand);
    --_lr-export-button-active-background: ${activeFill('var(--lr-export-button-hover-bg, var(--lr-color-brand-quiet))')};
    --_lr-export-button-active-color: var(--lr-color-text-quiet);
    --_lr-export-button-active-border: var(--lr-color-brand);
  }
  :host([appearance='plain']) {
    --_lr-export-button-background: transparent;
    --_lr-export-button-border: transparent;
    --_lr-export-button-hover-background: var(--lr-color-brand-quiet);
    --_lr-export-button-hover-border: transparent;
    --_lr-export-button-active-background: ${activeFill('var(--lr-export-button-hover-bg, var(--lr-color-brand-quiet))')};
    --_lr-export-button-active-border: transparent;
  }
  [part~='trigger'] {
    --_lr-export-button-icon-size: var(--lr-icon-button-size);
    /* Trigger-only typography and inline padding: read here and by the size tiers below, which the
       menu rows share, so the tokens never reach a menu row. */
    --_lr-export-button-font-size: var(--lr-export-button-font-size);
    --_lr-export-button-padding-inline: var(--lr-export-button-padding-inline);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-export-button-gap, var(--lr-space-xs));
    padding: var(--lr-space-xs) var(--_lr-export-button-padding-inline, var(--lr-space-m));
    border: var(--lr-border-width-thin) solid
      var(--lr-export-button-border, var(--_lr-export-button-border));
    border-radius: var(--lr-export-button-radius, var(--lr-radius));
    background: var(
      --lr-export-button-bg,
      var(--_lr-export-button-background)
    );
    color: var(--lr-export-button-color, var(--_lr-export-button-color));
    font: inherit;
    font-size: var(--_lr-export-button-font-size, inherit);
    font-weight: var(--lr-export-button-font-weight, inherit);
    text-transform: var(--lr-export-button-text-transform, none);
    letter-spacing: var(--lr-export-button-letter-spacing, normal);
    ${iconHitTarget}
    cursor: pointer;
    ${interactiveTransition}
  }
  /* Present alongside 'trigger' after a built-in CSV/JSON export fails, until the next attempt --
     see the matching 'lr-export-error' JSDoc. Paired with a live-region announcement of the same
     failure, since color alone is not an accessible signal. Placed after the resting rule it
     overrides but before the equal-specificity hover and press rules, so a failed trigger still
     shows pointer feedback. */
  [part~='trigger-error'] {
    border-color: var(--lr-color-danger);
    color: var(--lr-color-danger);
  }
  /* :where() zeroes the wrapped selectors' specificity, leaving :hover alone at (0,1,0). Unwrapped,
     [part='trigger']:hover:not(:disabled) is (0,3,0) and out-ranks the source-later :active rule
     below, swallowing the pressed state. */
  :where([part~='trigger']):hover:where(:not(:disabled)) {
    background: var(
      --lr-export-button-hover-bg,
      var(--_lr-export-button-hover-background)
    );
    color: var(--lr-export-button-hover-color, var(--_lr-export-button-hover-color));
    border-color: var(--lr-export-button-hover-border-color, var(--_lr-export-button-hover-border));
  }
  /* Same :where() shape as the hover rule above, so the two tie at (0,1,0) and source order hands
     this one the press. */
  :where([part~='trigger']):active:where(:not(:disabled)) {
    background: var(
      --lr-export-button-active-bg,
      var(--_lr-export-button-active-background)
    );
    color: var(--lr-export-button-active-color, var(--_lr-export-button-active-color));
    border-color: var(--lr-export-button-active-border-color, var(--_lr-export-button-active-border));
  }
  :host([size='2xs']) [part~='trigger'],
  :host([size='xs']) [part~='trigger'],
  :host([size='s']) [part~='trigger'],
  :host([size='small']) [part~='trigger'],
  :host([size='m']) [part~='trigger'],
  :host([size='medium']) [part~='trigger'],
  :host([size='l']) [part~='trigger'],
  :host([size='large']) [part~='trigger'],
  :host([size='xl']) [part~='trigger'],
  :host([size='2xs']) [part='menu-item'],
  :host([size='xs']) [part='menu-item'],
  :host([size='s']) [part='menu-item'],
  :host([size='small']) [part='menu-item'],
  :host([size='m']) [part='menu-item'],
  :host([size='medium']) [part='menu-item'],
  :host([size='l']) [part='menu-item'],
  :host([size='large']) [part='menu-item'],
  :host([size='xl']) [part='menu-item'] {
    --_lr-export-button-icon-size: max(var(--lr-icon-button-size), var(--lr-form-control-height));
    font-size: var(--_lr-export-button-font-size, var(--lr-form-control-font-size));
    padding-block: var(--lr-form-control-padding-block);
    padding-inline: var(--_lr-export-button-padding-inline, var(--lr-form-control-padding-inline));
    min-block-size: max(var(--lr-icon-button-size), var(--lr-form-control-height));
  }
  .trigger-icon {
    display: contents;
  }
  :host([icon-only]) [part~='trigger'] {
    box-sizing: border-box;
    inline-size: var(--_lr-export-button-icon-size);
    block-size: var(--_lr-export-button-icon-size);
    padding: 0;
  }
  [part~='trigger']:disabled {
    ${disabledControl}
  }
  [part~='trigger']:focus-visible {
    ${focusRing}
  }
  /* Settled closed (no exit transition playing, gated by JS clearing 'hidden' only once the
     opacity/transform fade has actually finished -- see settleMenuHidden()): out of layout
     entirely, so a stale placed box can no longer inflate whatever ancestor establishes this
     menu's CSS containing block. Matches lr-select's/lr-combobox's own [part='listbox']
     handling. */
  [part='menu'][hidden] {
    display: none;
  }
  [part='menu'] {
    /* Closed state: invisible and slightly raised. visibility, not display:none, so opacity and
       transform can transition; hit-testing and a11y exposure stay off. visibility is
       deliberately untransitioned: a transitioned property only settles at its target after the
       UA runs a style-change/rendering pass, which lags a same-tick attribute write -- updated()
       focusing the first menu item straight after flipping open would find it still
       visibility: hidden and silently fail. Untransitioned, it applies in the same synchronous
       style pass as the open attribute write. The settled-closed [hidden] rule above is orthogonal
       -- it only ever lands after the fade settles, never during it. */
    ${anchoredPopupReveal}
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    inline-size: max-content;
    min-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-size-8rem),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-size-20rem),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-block-size: var(--lr-positioner-available-block-size, 100vh);
    overflow: auto;
    padding: var(--lr-space-xs);
    /* The shared overlay-surface family (internal/overlay-surface.styles.ts): a floating surface
       retints with every other popup, not with the page behind it. */
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    ${overlaySurface}
    /* Anchored overlay: a positioner-placed menu floating over page content, not a modal layer. */
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    transition-property: opacity, transform;
  }
  /* 'visibility' alone, unconditional on 'open' -- updated() focuses the first menu item
     synchronously right after 'open' flips, which needs 'visibility: visible' already true in
     that same synchronous pass (see the comment above). 'opacity'/'transform' wait one more
     render, for [data-positioned] (set once placement actually lands), so a menu that was just
     unhidden from [hidden] gets a real "closed" frame to transition away from instead of
     snapping straight to open -- the same reason data-positioned exists on every other anchored
     surface in this library. */
  :host([open]) [part='menu'] {
    visibility: visible;
  }
  :host([open]) [part='menu'][data-positioned] {
    ${anchoredPopupOpen}
    transform: none;
  }
  @media (prefers-reduced-motion: reduce) {
    [part='menu'] {
      transition: none;
    }
  }
  [part='menu-item'] {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--lr-size-1px);
    box-sizing: border-box;
    inline-size: 100%;
    ${iconHitTarget}
    text-align: center;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
    border-radius: var(--lr-radius);
  }
  /* :where() zeroes the wrapped selectors' specificity contribution -- see the [part='trigger']
     hover rule above for the full rationale. */
  :where([part='menu-item']):hover:where(:not(:disabled)) {
    background: var(--lr-export-button-menu-item-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-export-button-menu-item-hover-color, inherit);
  }
  :where([part='menu-item']):active:where(:not(:disabled)) {
    background: var(--lr-export-button-menu-item-active-bg, ${activeFill('var(--lr-export-button-menu-item-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-export-button-menu-item-active-color, inherit);
  }
  [part='menu-item']:focus-visible {
    ${focusRing}
  }
  [part='menu-item']:disabled {
    ${disabledControl}
  }
  [part='format-description'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='format-label'],
  [part='format-description'] {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceFor('[part="menu"]', true), css`
  ${forcedColorsPart('[part~="trigger"]:not(:disabled):is(:hover, :active), [part="menu-item"]:not(:disabled):is(:hover, :active)')}
  @media (forced-colors: active) {
    [part~='trigger']:not(:disabled):active:not(:focus-visible),
    [part='menu-item']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='menu-item']:not(:disabled):is(:hover, :active) [part='format-description'] {
      color: inherit;
    }
    [part~='trigger']:disabled,
    [part='menu-item']:disabled {
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    [part='menu-item']:disabled [part='format-description'] {
      color: inherit;
    }
  }
`];
