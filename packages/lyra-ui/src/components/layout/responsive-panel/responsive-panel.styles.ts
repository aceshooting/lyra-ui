import { css, type CSSResultGroup } from 'lit';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { focusRingInset } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    ${blockHost}
  }

  /* [part="base"] is display:none whenever the panel isn't open, in both presentations -- a docked
     (inline) panel toggles closed just like an overlay one, without needing
     backdrop/focus-trap/scroll-lock mechanics to do it. */
  [part='base'] {
    display: none;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  :host([open]) [part='base'] {
    display: block;
  }
  /* Docked: a flex column capped at the host's height, so a bounded host scrolls the body. A
     docked block size of 100% fills a sized host instead of shrinking to the content. */
  :host([open]) [part='base']:not(.overlay) {
    display: flex;
    flex-direction: column;
    block-size: var(--lr-responsive-panel-docked-block-size, auto);
    max-block-size: 100%;
  }
  :host([open]) [part='base'].overlay {
    display: flex;
    position: fixed;
    inset: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
  }
  /* Bottom-sheet anchors its panel to the block-end edge instead of stretching it full-height like
     fullscreen does. */
  :host([open]) [part='base'].overlay.bottom-sheet {
    align-items: flex-end;
  }

  [part='backdrop'] {
    position: absolute;
    inset: 0;
    background: var(--lr-responsive-panel-overlay-color, var(--lr-color-overlay));
  }

  [part='panel'] {
    position: relative;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: 0;
    background: var(--lr-responsive-panel-bg, var(--lr-color-surface));
  }

  /* Inline (docked) presentation: a normal panel in the page's layout flow, bordered like a card so
     it reads as a distinct region. */
  [part='base']:not(.overlay) [part='panel'] {
    flex: 1 1 auto;
    border: var(--lr-border-width-thin) solid var(--lr-responsive-panel-docked-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-responsive-panel-docked-radius, var(--lr-radius-container));
    overflow: auto;
  }

  /* Overlay/fullscreen (default shape): the panel fills the viewport edge-to-edge, so no backdrop
     is visible around it, but the backdrop element still renders and still carries the shared
     Escape/backdrop-click dismissal wiring described on the class. */
  [part='base'].overlay [part='panel'] {
    inline-size: 100%;
    block-size: 100%;
    padding-block-start: var(--lr-safe-area-top);
    padding-block-end: var(--lr-safe-area-bottom);
    padding-inline-start: var(--lr-safe-area-inline-start);
    padding-inline-end: var(--lr-safe-area-inline-end);
    /* Only the OVERLAY presentations repaint the panel: docked/inline is resting chrome in the
       page's own flow and keeps the page surface, while an overlay over a scrim would otherwise be
       the same near-black as the page behind it in dark mode. The bottom-sheet rule below narrows
       this selector, so it inherits both declarations. */
    /* The shared modal surface family (internal/overlay-surface.styles.ts) behind the component
       hook, so one --lr-overlay-surface retints this panel together with lr-dialog. */
    --_lr-glass-surface-fill: var(
      --lr-responsive-panel-overlay-panel-bg,
      var(--lr-overlay-surface, var(--lr-color-surface-container-highest))
    );
    /* Modal layer, lower step by default (like lr-drawer): the panel is flush with every viewport
       edge (bottom-sheet with all but one), so there is no free edge for a deeper shadow to read
       against. The shared modal elevation hook still reaches it. */
    box-shadow: var(
      --lr-responsive-panel-overlay-panel-shadow,
      var(--lr-overlay-shadow-modal, var(--lr-shadow-l))
    );
    white-space: normal;
    text-transform: none;
    letter-spacing: normal;
    overflow: auto;
  }

  /* Overlay/bottom-sheet: a partial-height sheet rounded only on the top edge, leaving the backdrop
     and whatever page content sits behind it visible above. */
  [part='base'].overlay.bottom-sheet [part='panel'] {
    block-size: auto;
    max-block-size: var(--lr-responsive-panel-sheet-max-block-size, 85vh);
    border-start-start-radius: var(--lr-radius);
    border-start-end-radius: var(--lr-radius);
  }
  /* Dynamic-viewport refinement of the clamp above, so a collapsing mobile address bar cannot leave
     the sheet taller than the visible viewport. @supports rather than a second plain declaration:
     once the value comes from a custom property, an unsupported dvh unit fails at computed-value
     time and resets max-block-size to none instead of falling back to the vh declaration. */
  @supports (max-block-size: 1dvh) {
    [part='base'].overlay.bottom-sheet [part='panel'] {
      max-block-size: var(--lr-responsive-panel-sheet-max-block-size, 85dvh);
    }
  }

  /* Overlay/start and overlay/end: a side-anchored sheet (a docked-sidebar-style drawer) instead of
     one that covers or spans the full viewport. The panel is taken out of the [part="base"] flex
     flow and anchored directly with logical inset-inline and border-radius properties, so both the
     anchored edge and the panel's rounded free edge flip together under dir="rtl" with no :dir()
     selector needed anywhere here. */
  [part='base'].overlay.start [part='panel'],
  [part='base'].overlay.end [part='panel'] {
    position: absolute;
    inset-block: 0;
    block-size: 100%;
    inline-size: var(--lr-responsive-panel-side-inline-size, var(--lr-size-20rem));
    max-inline-size: 100%;
  }
  [part='base'].overlay.start [part='panel'] {
    inset-inline-start: 0;
    border-start-end-radius: var(--lr-radius);
    border-end-end-radius: var(--lr-radius);
  }
  [part='base'].overlay.end [part='panel'] {
    inset-inline-end: 0;
    border-start-start-radius: var(--lr-radius);
    border-end-start-radius: var(--lr-radius);
  }
  /* Safe-area padding only on the viewport edges each partial shape actually touches: a bottom
     sheet stops short of the top, and a side sheet leaves its free inline edge to the scrim. */
  [part='base'].overlay.bottom-sheet [part='panel'] {
    padding-block-start: 0;
  }
  [part='base'].overlay.start [part='panel'] {
    padding-inline-end: 0;
  }
  [part='base'].overlay.end [part='panel'] {
    padding-inline-start: 0;
  }
  /* Forced colors flatten the fill and drop the shadow, so a partial sheet's free edge would merge
     with the page behind the scrim; a system-colour edge keeps it visible. */
  @media (forced-colors: active) {
    [part='base'].overlay.bottom-sheet [part='panel'] {
      border-block-start: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='base'].overlay.start [part='panel'] {
      border-inline-end: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='base'].overlay.end [part='panel'] {
      border-inline-start: var(--lr-border-width-thin) solid CanvasText;
    }
  }

  /* Overlay/popover: the positioner places the panel at its anchor. The base around it has no box,
     so the page beside the panel stays usable. */
  :host([open]) [part='base'].overlay.popover {
    display: contents;
  }
  [part='base'].overlay.popover [part='panel'] {
    position: fixed;
    top: 0;
    /* policy-allow(physical-css): the positioner overwrites this same physical property. */
    left: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
    inline-size: var(--lr-responsive-panel-popover-inline-size, var(--lr-size-20rem));
    max-inline-size: var(--lr-positioner-available-inline-size, 100vw);
    block-size: auto;
    max-block-size: var(--lr-positioner-available-block-size, 100vh);
    padding: 0;
    border: var(--lr-border-width-thin) solid var(--lr-overlay-border, var(--lr-color-border-subtle));
    border-radius: var(--lr-overlay-radius, var(--lr-radius-container));
    color: inherit;
    box-shadow: var(
      --lr-responsive-panel-overlay-panel-shadow,
      var(--lr-overlay-shadow-anchored, var(--lr-shadow-m))
    );
  }

  [part='header'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-responsive-panel-padding, var(--lr-space-m) var(--lr-space-l));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    overflow-wrap: break-word;
  }

  [part='body'] {
    flex: 1;
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: 0;
    padding: var(--lr-responsive-panel-padding, var(--lr-space-l));
    overflow-wrap: break-word;
    overflow: var(--lr-responsive-panel-body-overflow, auto);
  }
  /* no-hover-state: a scroll region is not a pointer target; the ring marks keyboard focus only. */
  [part='body']:focus-visible {
    ${focusRingInset}
  }

  [part='footer'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-responsive-panel-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-responsive-panel-padding, var(--lr-space-m) var(--lr-space-l));
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    overflow-wrap: break-word;
  }

`, glassScrollLayerStyles, css`
  [part='base']:not(.overlay) > [part='panel'] > .glass-scroll-layer {
    display: none;
  }
`, glassIndependentRootStyles, ...glassSurfaceSheet];
