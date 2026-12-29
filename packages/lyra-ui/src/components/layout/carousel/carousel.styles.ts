import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, disabledControl, focusRing, focusRingOffsetFrom, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    ${inlineSizeContainer}
  }

  [part~="base"] {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    gap: var(--lr-carousel-gap, var(--lr-space-s));
    min-inline-size: 0;
    block-size: 100%;
  }

  [part~="scroll-container"] {
    position: relative;
    min-inline-size: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: inline mandatory;
    scroll-padding-inline: var(--scroll-hint, 0);
    scroll-behavior: var(--_lr-motion-scroll, smooth);
    overscroll-behavior-inline: contain;
    outline: none;
    /* Opt-in theme-level scrollbar hooks (see internal/tokens.styles.ts) -- each reads
       --lr-theme-scrollbar-* directly, with this scroll-container's own previous literal as the
       fallback, so nothing changes for a consumer who never sets the theme input. Note the
       ::-webkit-scrollbar rule below still force-hides in Chromium/Safari regardless of
       --lr-theme-scrollbar-width, since those engines ignore the standard property for any element
       a page also styles through the legacy -webkit- pseudo-element. */
    scrollbar-width: var(--lr-theme-scrollbar-width, none);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    aspect-ratio: var(--aspect-ratio, 16 / 9);
  }

  [part~="scroll-container"]::-webkit-scrollbar {
    display: none;
  }

  [data-orientation="vertical"] [part~="scroll-container"] {
    min-block-size: 0;
    block-size: 100%;
    overflow-x: hidden;
    overflow-y: auto;
    scroll-snap-type: block mandatory;
    scroll-padding-inline: 0;
    scroll-padding-block: var(--scroll-hint, 0);
    overscroll-behavior-inline: auto;
    overscroll-behavior-block: contain;
    aspect-ratio: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    [part~="scroll-container"] {
      scroll-behavior: var(--_lr-motion-scroll, auto);
    }
  }

  [part~="scroll-container"]:focus-visible,
  [part~="autoplay-button"]:focus-visible,
  [part~="navigation-button"]:focus-visible,
  [part~="pagination-item"]:focus-visible {
    ${focusRing}
  }

  /* no-pressed-state: no action. */
  [part~="scroll-container"]:hover:not(:focus-visible) {
    outline-width: var(
      --lr-carousel-scroll-container-hover-outline-width,
      var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))
    );
    outline-style: var(
      --lr-carousel-scroll-container-hover-outline-style,
      solid
    );
    outline-color: var(
      --lr-carousel-scroll-container-hover-outline-color,
      var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))
    );
    ${focusRingOffsetFrom('--lr-carousel-scroll-container-hover-outline-offset')}
  }

  [data-mouse-dragging] [part~="scroll-container"]:hover {
    cursor: grab;
    user-select: none;
  }

  [data-mouse-dragging] [part~="scroll-container"]:active {
    cursor: grabbing;
  }

  [data-mouse-dragging] [part~="scroll-container"][data-dragging] {
    cursor: grabbing;
    scroll-snap-type: none;
  }

  [part~="scroll-container"][data-placing] {
    scroll-snap-type: none;
  }

  .scroll-hint-probe {
    position: absolute;
    inline-size: var(--scroll-hint, 0);
    block-size: 0;
    visibility: hidden;
    pointer-events: none;
  }

  [data-orientation="vertical"] .scroll-hint-probe {
    inline-size: 0;
    block-size: var(--scroll-hint, 0);
  }

  [part="track"] {
    display: flex;
    flex-direction: row;
    gap: var(--slide-gap, var(--lr-space-m));
    inline-size: 100%;
    min-inline-size: 100%;
    padding-inline: var(--scroll-hint, 0);
  }

  [data-orientation="vertical"] [part="track"] {
    flex-direction: column;
    inline-size: auto;
    min-inline-size: 0;
    min-block-size: 100%;
    block-size: 100%;
    padding-inline: 0;
    padding-block: var(--scroll-hint, 0);
  }

  .loop-clones {
    display: contents;
  }

  /* The slides overflow the track's end padding. Place a zero-width item flush with
     the last slide, then resolve its extension against the scroll container so a
     percentage hint uses the same dimensions as the snap padding. */
  .track-end {
    flex: none;
    margin-inline-start: calc(-1 * var(--slide-gap, var(--lr-space-m)));
    visibility: hidden;
  }

  .track-end::after {
    content: '';
    position: absolute;
    inset-block: 0;
    inline-size: var(--scroll-hint, 0);
  }

  [data-orientation="vertical"] .track-end {
    margin-inline-start: 0;
    margin-block-start: calc(-1 * var(--slide-gap, var(--lr-space-m)));
  }

  [data-orientation="vertical"] .track-end::after {
    inset-block: auto;
    inset-inline: 0;
    inline-size: auto;
    block-size: var(--scroll-hint, 0);
  }

  /* A looping page that runs past the last slide shows the first slides themselves, one round
     further along the track, and their copies stand in their own place. The exchange itself is
     never animated, whatever transition the slide has. */
  .loop-clones > *,
  [part="track"] > ::slotted([data-carousel-placing]) {
    transition: none !important;
  }

  [part="track"] > ::slotted([data-carousel-wrapped]) {
    translate: calc(var(--_lr-carousel-round) * (100% + var(--slide-gap, var(--lr-space-m))));
  }

  [data-orientation="vertical"] [part="track"] > ::slotted([data-carousel-wrapped]) {
    translate: 0 calc(var(--_lr-carousel-round) * (100% + var(--slide-gap, var(--lr-space-m))));
  }

  .loop-clones > [data-copy-state="exchanged"] {
    translate: calc(var(--_lr-carousel-round) * (-100% - var(--slide-gap, var(--lr-space-m))));
  }

  [data-orientation="vertical"] .loop-clones > [data-copy-state="exchanged"] {
    translate: 0 calc(var(--_lr-carousel-round) * (-100% - var(--slide-gap, var(--lr-space-m))));
  }

  .loop-clones > [data-copy-state="hidden"] {
    visibility: hidden;
  }

  [part="track"] > ::slotted(*),
  .loop-clones > * {
    flex: 0 0
      var(
        --lr-carousel-slide-basis,
        var(--_lr-carousel-computed-slide-basis, 100%)
      );
    min-inline-size: 0;
    scroll-snap-align: start;
    aspect-ratio: var(--aspect-ratio, 16 / 9);
    /* Read only by lr-carousel-item; initial keeps a nested horizontal slide on --aspect-ratio. */
    --_lr-carousel-item-aspect-ratio: initial;
    /* box-sizing does not inherit across the slot boundary. The basis above is definite and the
       slide cannot shrink (flex: 0 0), so a padded or bordered slide would otherwise resolve it as
       its CONTENT box, overrun the track and land its scroll-snap edge past the next slide. The
       cloned loop slides live in this shadow tree and are already border-box through the shared
       reset, so this also keeps a clone the same width as the slide it copies. */
    box-sizing: border-box;
  }

  [data-orientation="vertical"] [part="track"] > ::slotted(*),
  [data-orientation="vertical"] .loop-clones > * {
    min-block-size: 0;
    aspect-ratio: auto;
    --_lr-carousel-item-aspect-ratio: auto;
  }

  [part="controls"] {
    display: grid;
    gap: var(--lr-carousel-controls-gap, var(--lr-space-s));
    min-inline-size: 0;
  }

  [part~="navigation"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-carousel-controls-gap, var(--lr-space-s));
  }

  [part~="autoplay-button"],
  [part~="navigation-button"],
  [part~="pagination-item"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    border-radius: var(--lr-radius-pill);
    cursor: pointer;
  }

  /* The glyph-only navigation buttons take the shared centring rule; the autoplay button carries
     a text label and keeps its line box. */
  [part~="navigation-button"] {
    ${iconCentring}
  }

  /* The text-labelled pill pads its label from the rounded ends instead of relying on UA padding. */
  [part~="autoplay-button"] {
    justify-self: start;
    padding-block: 0;
    padding-inline: var(--lr-space-s);
  }

  [part~="autoplay-button"],
  [part~="navigation-button"] {
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    ${interactiveTransition}
  }

  [part~="autoplay-button"]:not(:disabled):hover,
  [part~="navigation-button"]:not(:disabled):hover {
    background: var(--lr-carousel-navigation-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-carousel-navigation-hover-border-color, var(--lr-color-brand));
  }

  [part~="autoplay-button"]:not(:disabled):active,
  [part~="navigation-button"]:not(:disabled):active {
    background: var(
      --lr-carousel-navigation-active-bg,
      ${activeFill('var(--lr-carousel-navigation-hover-bg, var(--lr-color-brand-quiet))')}
    );
    border-color: var(--lr-carousel-navigation-active-border-color, var(--lr-color-brand));
  }

  [part~="navigation-button"]:disabled {
    ${disabledControl}
  }

  [part~="pagination"] {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--lr-carousel-controls-gap, var(--lr-space-xs));
  }

  [data-orientation="vertical"] [part~="pagination"] {
    flex-direction: column;
    align-items: center;
  }

  @container ${compactContainerQuery} {
    [part="controls"],
    [part~="navigation"] {
      gap: var(--lr-carousel-controls-gap, var(--lr-space-xs));
    }

    [part~="pagination"] {
      min-inline-size: 0;
    }
  }

  [part~="pagination-item"] {
    padding: 0;
    border: none;
    background: transparent;
  }

  /* Each state resolves its own pointer paints (public tokens folded in) and the pointer rules
     read them bare. The current dot keeps its paint under hover (so it never reads as
     deselected) and deepens from its own fill when pressed. */
  [part="indicator-dot"] {
    display: block;
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface);
    --_lr-carousel-dot-hover-bg: var(--lr-carousel-pagination-hover-bg, var(--lr-color-brand-quiet));
    --_lr-carousel-dot-hover-border: var(--lr-carousel-pagination-hover-border-color, var(--lr-color-brand));
    --_lr-carousel-dot-active-bg: var(
      --lr-carousel-pagination-active-bg,
      ${activeFill('var(--lr-carousel-pagination-hover-bg, var(--lr-color-brand-quiet))')}
    );
    --_lr-carousel-dot-active-border: var(--lr-carousel-pagination-active-border-color, var(--lr-color-brand));
    ${interactiveTransition}
  }

  [part~="pagination-item"][part~="pagination-item-active"] [part="indicator-dot"] {
    --_lr-carousel-dot-current-bg: var(--lr-carousel-indicator-current-bg, var(--lr-color-brand-quiet));
    --_lr-carousel-dot-current-border: var(--lr-carousel-indicator-current-border-color, var(--lr-color-brand));
    border-width: var(--lr-carousel-indicator-current-border-width, var(--lr-border-width-thick));
    background: var(--_lr-carousel-dot-current-bg);
    border-color: var(--_lr-carousel-dot-current-border);
    --_lr-carousel-dot-hover-bg: var(--_lr-carousel-dot-current-bg);
    --_lr-carousel-dot-hover-border: var(--_lr-carousel-dot-current-border);
    --_lr-carousel-dot-active-bg: ${activeFill('var(--_lr-carousel-dot-current-bg)')};
    --_lr-carousel-dot-active-border: var(--_lr-carousel-dot-current-border);
  }

  /* MUST stay after the current-dot rule: both are (0,3,0), so source order lets a pointer state
     paint over the current one. */
  [part~="pagination-item"]:hover [part="indicator-dot"] {
    background: var(--_lr-carousel-dot-hover-bg);
    border-color: var(--_lr-carousel-dot-hover-border);
  }

  [part~="pagination-item"]:active [part="indicator-dot"] {
    background: var(--_lr-carousel-dot-active-bg);
    border-color: var(--_lr-carousel-dot-active-border);
  }

  [part="previous-glyph"],
  [part="next-glyph"],
  .start-chevron {
    display: inline-flex;
  }

  /* The default icon is one right-pointing chevron; the fallback wrapper points it back for
     previous, and the part mirrors either icon (default or slotted) under RTL. */
  .start-chevron,
  :host(:dir(rtl)) [part="previous-glyph"],
  :host(:dir(rtl)) [part="next-glyph"] {
    transform: scaleX(-1);
  }

  ${forcedColorsPart('[part~="pagination-item"][part~="pagination-item-active"] [part="indicator-dot"]')}
  ${forcedColorsInteractiveOutline('[part~="autoplay-button"]:not(:disabled), [part~="navigation-button"]:not(:disabled)')}
  @media (forced-colors: active) {
    [part~="pagination-item"]:not([part~="pagination-item-active"]):not(:focus-visible):hover [part="indicator-dot"] {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: 0;
    }
    [part~="pagination-item"]:not([part~="pagination-item-active"]):not(:focus-visible):active [part="indicator-dot"] {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: 0;
    }
  }
`;
