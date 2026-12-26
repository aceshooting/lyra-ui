import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    max-inline-size: 100%;
    /* Mirrors wa-animated-image/sl-animated-image's --control-box-size and --icon-size,
       component-prefixed per this library's convention. Both chain through the existing
       --lr-icon-button-size, so the toggle reads at lr-sequence-playback's play/pause scale. */
    --_lr-animated-image-control-box-size: var(
      --control-box-size,
      var(--lr-icon-button-size)
    );
    --_lr-animated-image-icon-size: var(
      --icon-size,
      calc(var(--lr-icon-button-size) * 0.35)
    );
    /* Same purpose and default as --lr-media-card-max-height: caps the rendered media's
       block-size so one oversized animated image can't blow out a layout. */
    --_lr-animated-image-max-height: var(--lr-size-20rem);
  }

  [part="base"] {
    position: relative;
    display: grid;
    max-inline-size: 100%;
  }

  /* image/canvas overlap in one grid cell, so the crossfade below is a pure opacity swap with no
     layout shift. */
  [part="image"],
  [part="canvas"] {
    grid-area: 1 / 1;
    inline-size: 100%;
    block-size: 100%;
    max-block-size: var(
      --lr-animated-image-max-height,
      var(--_lr-animated-image-max-height)
    );
    object-fit: contain;
  }

  [part="image"] {
    opacity: 1;
    transition: opacity var(--lr-transition-fast);
  }
  [part="canvas"] {
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--lr-transition-fast);
  }
  /* [data-loaded] is a private JS-driven hook, not public contract, like this library's
     [data-invalid]: it keeps the live <img> visible while loading or after a decode failure, so the
     browser's own loading/broken-image affordance is never hidden behind an undrawn canvas. Only
     once a frame is captured does the reflected [playing] attribute decide which shows. */
  :host([data-loaded]:not([playing])) [part="image"] {
    opacity: 0;
    pointer-events: none;
  }
  :host([data-loaded]:not([playing])) [part="canvas"] {
    opacity: 1;
    pointer-events: auto;
  }

  [part="control-box"] {
    position: absolute;
    inset-block-start: var(--lr-space-s);
    inset-inline-end: var(--lr-space-s);
    inline-size: var(
      --lr-animated-image-control-box-size,
      var(--_lr-animated-image-control-box-size)
    );
    block-size: var(
      --lr-animated-image-control-box-size,
      var(--_lr-animated-image-control-box-size)
    );
    display: inline-grid;
    place-items: center;
    border-radius: 50%;
    background: var(--lr-animated-image-control-box-bg, color-mix(in srgb, var(--lr-color-surface) 78%, transparent));
  }

  [part="control-box"] > [part="play-button"],
  [part="control-box"] > .icon {
    grid-area: 1 / 1;
  }

  [part="play-button"] {
    inline-size: 100%;
    block-size: 100%;
    ${iconHitTarget}
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--lr-color-text);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(
      --lr-animated-image-icon-size,
      var(--_lr-animated-image-icon-size)
    );
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  /* Internal state qualifiers stay low-specificity so sibling rules in this sheet compose easily;
     consumer ::part() authority follows the shadow cascade, independent of this specificity. */
  :where([part="play-button"]):hover:where(:not(:disabled)) {
    background: var(--lr-animated-image-play-button-hover-bg, color-mix(in srgb, var(--lr-color-surface) 100%, transparent));
  }
  /* Pressed goes a step past hover, which only finishes opacifying the translucent scrim and so
     registers nothing once the button is fully opaque. Mixing the opaque surface toward
     --lr-color-mix-partner moves whichever way the theme's surface needs. */
  :where([part="play-button"]):active:where(:not(:disabled)) {
    background: var(
      --lr-animated-image-play-button-active-bg,
      ${activeFill('var(--lr-animated-image-play-button-hover-bg, var(--lr-color-surface))')}
    );
  }
  [part="play-button"]:focus-visible {
    ${focusRingShorthand}
  }

  .icon {
    z-index: var(--lr-layer-content);
    display: inline-grid;
    place-items: center;
    color: var(--lr-color-text);
    font-size: var(
      --lr-animated-image-icon-size,
      var(--_lr-animated-image-icon-size)
    );
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }
  /* Both play-icon/pause-icon slots render persistently (see the class doc), toggled by the native
     hidden attribute; a .icon display rule at equal specificity is not guaranteed to lose to the UA
     [hidden] rule, so the override is pinned here. */
  .icon[hidden] {
    display: none;
  }

  /* Forced colors flatten the scrim and both pointer fills to the page background: the control keeps
     a system edge over the image, and hover/press paint the system highlight. The glyph is a sibling
     layer above the button, so it follows the button's state through the sibling combinator. */
  @media (forced-colors: active) {
    [part="control-box"] {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :where([part="play-button"]):hover:where(:not(:disabled)),
    :where([part="play-button"]):active:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
    }
    :where([part="play-button"]):hover:where(:not(:disabled)) ~ .icon,
    :where([part="play-button"]):active:where(:not(:disabled)) ~ .icon {
      color: HighlightText;
    }
  }
`;
