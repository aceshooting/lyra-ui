import { activeFill, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  [part='panorama-engine'] { inline-size: 100%; block-size: 100%; }
  [part='panorama'] { position: absolute; inset: 0; min-block-size: 0; }
  [part~='video']:where([data-panorama]) { opacity: 0; }

  :host {
    display: block;
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
    max-inline-size: 100%;
    ${inlineSizeContainer}
    container-name: lr-video;
  }

  .sizing-stage, .media-allocation { display: contents; }

  .sizing-stage, [part~='video-wrapper'], [part~='video'] {
    --_lr-video-ratio: var(
      --_lr-video-source-ratio,
      var(--lr-video-aspect-ratio, var(--aspect-ratio, 16 / 9))
    );
  }

  :host(:where([fit='contain'])) {
    block-size: 100%;
    /* Stretch takes the positioned host's insets out of the available block size. */
    block-size: -webkit-fill-available;
    block-size: stretch;
    min-block-size: 0;
  }

  :host(:where([fit='contain'])) .sizing-stage {
    display: grid;
    container-type: size;
    place-items: center;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    inline-size: 100%;
    block-size: 100%;
    aspect-ratio: var(--_lr-video-ratio);
  }

  :host(:where([fit='contain'])) [part~='video-wrapper'] {
    inline-size: min(100%, calc(100cqb * (var(--_lr-video-ratio))));
  }

  [part~='video-wrapper'] {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    inline-size: 100%;
    aspect-ratio: var(--_lr-video-ratio);
    border-radius: var(--lr-video-radius, var(--lr-radius));
    box-shadow: var(--lr-video-shadow, none);
    background: var(--lr-color-overlay-strong);
  }

  [part~='video'] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    background: var(--lr-color-overlay-strong);
  }

  [part='poster-overlay'],
  [part='caption-overlay'],
  [part='controls-overlay'],
  [part='video-title-overlay'] {
    position: absolute;
    inset-inline: 0;
    pointer-events: none;
  }

  [part='poster-overlay'] {
    inset-block: 0;
    z-index: var(--lr-layer-content);
    display: grid;
    place-items: center;
    background: var(--lr-color-overlay-strong);
  }

  [part='error'] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-content);
    display: grid;
    place-items: center;
    padding: var(--lr-space-m);
    background: var(--lr-color-overlay-strong);
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
    text-align: center;
  }

  /* When the poster stays mounted as a retry affordance (e.g. a refused play), keep the notice
     visibly above the poster without obstructing the centred retry play button. */
  [part='error']:where([data-with-poster]) {
    inset-block-start: auto;
    inset-block-end: calc(var(--lr-icon-button-size) + var(--lr-space-l));
    inset-inline: var(--lr-space-m);
    inline-size: fit-content;
    max-inline-size: calc(100% - 2 * var(--lr-space-m));
    margin-inline: auto;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius-xs);
    font-size: var(--lr-font-size-sm);
  }

  :host([controls='none']) [part='error']:where([data-with-poster]) {
    inset-block-end: var(--lr-space-m);
  }

  [part='poster-overlay'] img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }

  .icon-button-stack {
    position: relative;
    display: inline-grid;
    place-items: center;
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
  }

  /* Behind an active poster the controls bar hides its own play button, leaving only the poster's
     big one. The display: inline-grid above is author origin and so beats the UA's
     "[hidden] { display: none }" at any specificity, which left a duplicate play button painted
     over the poster and, inline-grid keeping a box, still Tab reachable. */
  .icon-button-stack[hidden] {
    display: none;
  }

  .icon-button-stack > button,
  .icon-button-stack > .control-icon-layer {
    grid-area: 1 / 1;
  }

  .control-icon-layer {
    z-index: var(--lr-layer-content);
    display: inline-grid;
    place-items: center;
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }

  [part='poster-overlay'] .icon-button-stack,
  [part='poster-play-button'] {
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-text)));
  }

  [part='poster-play-button'] {
    position: relative;
    ${iconHitTarget}
    display: inline-grid;
    place-items: center;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(
      --lr-video-poster-play-button-bg,
      var(--poster-play-button-background, var(--lr-color-surface-overlay))
    );
    box-shadow: var(--lr-shadow-m);
    cursor: pointer;
    pointer-events: auto;
    ${interactiveTransition}
  }

  [part='poster-play-button']:hover {
    border-color: var(
      --lr-video-poster-play-button-hover-border-color,
      var(--lr-color-brand)
    );
    background: var(
      --lr-video-poster-play-button-hover-bg,
      ${hoverFill('var(--lr-video-poster-play-button-bg, var(--poster-play-button-background, var(--lr-color-surface-overlay)))')}
    );
  }

  /* Pressed mixes one step further from the hover fill, so retuning the hover token retints the
     press too; its own token opts out. */
  [part='poster-play-button']:active {
    background: var(
      --lr-video-poster-play-button-active-bg,
      ${activeFill('var(--lr-video-poster-play-button-hover-bg, var(--lr-video-poster-play-button-bg, var(--poster-play-button-background, var(--lr-color-surface-overlay))))')}
    );
  }

  [part='poster-play-button']:focus-visible,
  [part='controls'] button:focus-visible,
  [part='controls'] select:focus-visible,
  [data-control='volume']:focus-visible {
    ${focusRingShorthand}
  }

  [part='progress']:focus-visible ~ [part='timeline-track'] {
    ${focusRingShorthand}
  }

  [part='video-title-overlay'] {
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
    padding: var(--lr-space-m);
    overflow: hidden;
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: linear-gradient(
      to bottom,
      var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong))),
      transparent
    );
  }

  /* Keep dir='auto' title overlays anchored to the host's inline-start corner in RTL. */
  :host(:dir(ltr)) [part='video-title-overlay'] {
    text-align: left;
  }

  :host(:dir(rtl)) [part='video-title-overlay'] {
    text-align: right;
  }

  [part='caption-overlay'] {
    inset-block-end: calc(var(--lr-icon-button-size) + var(--lr-space-l) + var(--lr-space-m));
    z-index: var(--lr-layer-content);
    display: flex;
    justify-content: center;
    padding-inline: var(--lr-space-l);
  }

  :host([controls='none']) [part='caption-overlay'] {
    inset-block-end: var(--lr-space-l);
  }

  [part='caption'] {
    max-inline-size: min(90%, var(--lr-size-36rem));
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong)));
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-1-4);
    text-align: center;
    white-space: pre-line;
  }

  [part='controls-overlay'] {
    inset-block-end: 0;
    z-index: var(--lr-layer-content);
    padding: var(--lr-space-s);
    background: linear-gradient(
      to top,
      var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong))),
      transparent
    );
    pointer-events: auto;
  }

  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
  }

  [part='controls'] button,
  [part='controls'] select {
    ${iconHitTarget}
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: inherit;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }

  [part='controls'] button {
    display: inline-grid;
    place-items: center;
  }

  .select-control {
    position: relative;
    display: inline-grid;
    align-items: center;
  }

  /* Rate labels such as '1×' combine digits with a neutral multiplication sign; pinning the rate
     control to LTR prevents RTL bidi from flipping '1×' to '×1' across all engines while keeping
     the trailing chevron aligned with padding-inline-end. */
  .select-control-rate {
    direction: ltr;
  }

  .select-control > select {
    appearance: none;
    field-sizing: content;
    font: inherit;
    padding-inline-start: var(--lr-space-s);
    padding-inline-end: var(--lr-space-l);
  }

  /* Keep short rate values like '1×' tight beside the trailing chevron even when a browser does
     not shrink the select with field-sizing or when the hit-target floor exceeds the text width. */
  .select-control-rate > select {
    text-align: end;
  }

  .select-control-icon {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    inline-size: var(--lr-font-size-sm);
    block-size: var(--lr-font-size-sm);
    pointer-events: none;
  }

  .select-control > select option {
    background: var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong)));
    color: var(--lr-video-controls-color, var(--controls-color, var(--lr-color-on-strong-overlay)));
  }

  [data-control='volume'] {
    min-block-size: var(--lr-icon-button-size);
    accent-color: var(--lr-color-brand);
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }

  [part='controls'] button:hover,
  [part='controls'] select:hover,
  [data-control='volume']:hover {
    border-color: var(--lr-video-controls-hover-border-color, var(--lr-color-border-strong));
    background: var(--lr-video-controls-hover-bg, ${hoverFill('var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong)))')});
  }

  [part='controls'] button:active,
  [part='controls'] select:active,
  [data-control='volume']:active {
    background: var(--lr-video-controls-active-bg, ${activeFill('var(--lr-video-controls-hover-bg, var(--lr-video-controls-bg, var(--controls-background, var(--lr-color-overlay-strong))))')});
  }

  [part='timeline'] {
    position: relative;
    flex: 1 1 var(--lr-size-10rem);
    min-inline-size: var(--lr-size-5rem);
    min-block-size: var(--lr-icon-button-size);
    display: flex;
    align-items: center;
    /* Elapsed time is a physical media axis, rather than reading-direction navigation: native
       ArrowRight therefore advances and ArrowLeft rewinds in both LTR and RTL. */
    direction: ltr;
  }

  [part='timeline-track'] {
    position: absolute;
    inset-inline: 0;
    block-size: var(--lr-size-0-25rem);
    overflow: hidden;
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-border-strong);
    pointer-events: none;
  }

  [part='timeline-indicator'] {
    display: block;
    inline-size: 0%;
    block-size: 100%;
    background: var(--lr-color-brand);
  }

  [part='timeline-thumb'] {
    position: absolute;
    inset-inline-start: 0%;
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-brand);
    transform: translateX(-50%);
    pointer-events: none;
  }

  [part='progress'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    opacity: 0.001;
    cursor: pointer;
  }

  [part='progress']:disabled {
    cursor: not-allowed;
  }

  [part='progress']:hover:where(:not(:disabled)) ~ [part='timeline-track'],
  [part='progress']:focus-visible ~ [part='timeline-track'] {
    background: ${hoverFill('var(--lr-color-border-strong)')};
  }

  [part='progress']:active:where(:not(:disabled)) ~ [part='timeline-track'] {
    background: ${activeFill('var(--lr-color-border-strong)')};
  }

  [part='thumbnail'] {
    position: absolute;
    inset-block-end: calc(100% + var(--lr-space-xs));
    inset-inline-start: 50%;
    z-index: var(--lr-layer-popover);
    overflow: hidden;
    max-inline-size: min(var(--_lr-video-thumbnail-available-inline-size, var(--lr-size-16rem)), var(--lr-size-16rem));
    border: var(--lr-border-width-thin) solid var(--lr-color-border-strong);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-overlay-strong);
    box-shadow: var(--lr-shadow-m);
    transform: translateX(-50%);
    pointer-events: none;
  }

  [part='thumbnail'] img {
    display: block;
    max-inline-size: 100%;
    block-size: auto;
  }

  [part='thumbnail'][data-sprite] img {
    max-inline-size: none;
    /* The thumbnail timeline uses physical LTR coordinates in both directions. */
    transform-origin: top left;
  }

  [data-time] {
    min-inline-size: var(--lr-size-6ch);
    color: inherit;
    font-variant-numeric: tabular-nums;
    font-size: var(--lr-font-size-xs);
    text-align: center;
  }

  lr-icon {
    pointer-events: none;
  }

  /* The full toolbar can wrap well before the compact threshold. Put those controls below the
     media at the medium allocation so wrapped rows never cover active captions. */
  @container lr-video ${mediumContainerQuery} {
    :host(:not([controls='none'])) [part~='video-wrapper'] {
      aspect-ratio: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'media'
        'controls';
    }

    :host(:not([controls='none'])) [part~='video'] {
      grid-area: media;
      block-size: auto;
      aspect-ratio: var(--_lr-video-ratio);
    }

    :host(:not([controls='none'])) :is([part='poster-overlay'], [part='panorama'], [part='error']) {
      position: relative;
      inset: auto;
      grid-area: media;
    }

    :host(:not([controls='none'])) [part='error']:where([data-with-poster]) {
      align-self: end;
      justify-self: center;
      margin-block-end: var(--lr-space-xs);
    }

    :host(:not([controls='none'])) [part='caption-overlay'] {
      position: relative;
      inset: auto;
      grid-area: media;
      align-self: end;
      margin-block-end: var(--lr-space-m);
    }

    :host(:not([controls='none'])) [part='controls-overlay'] {
      position: relative;
      inset: auto;
      grid-area: controls;
    }

    :host([fit='contain']:not([controls='none'])) [part~='video-wrapper'] {
      inline-size: 100%;
      block-size: 100%;
      grid-template-rows: minmax(0, 1fr) auto;
    }

    /* The media row, not the whole stage, carries the ratio, so an unbounded host keeps full width. */
    :host([fit='contain']:not([controls='none'])) .sizing-stage {
      container-type: normal;
      aspect-ratio: auto;
    }

    :host([fit='contain']:not([controls='none'])) .media-allocation {
      grid-area: media;
      inline-size: 100%;
      block-size: 100%;
      aspect-ratio: var(--_lr-video-ratio);
      display: grid;
      container-type: size;
      place-items: center;
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    }

    :host([fit='contain']:not([controls='none'])) [part~='video'] {
      grid-area: 1 / 1;
      inline-size: min(100%, calc(100cqb * (var(--_lr-video-ratio))));
    }

    :host([fit='contain']) [part='poster-overlay'] img { object-fit: contain; }

    [part='controls-overlay'] {
      padding: var(--lr-space-xs);
    }

    [part='timeline'] {
      order: -1;
      flex-basis: 100%;
    }

    [part='controls'] select {
      max-inline-size: var(--lr-size-8rem);
    }
  }

  @media (forced-colors: active) {
    [part='progress']:hover:where(:not(:disabled, :focus-visible)) ~ [part='timeline-track'],
    [part='progress']:active:where(:not(:disabled, :focus-visible)) ~ [part='timeline-track'] {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part='poster-play-button']:where(:not(:disabled):not(:focus-visible)):hover,
    [part='controls'] button:where(:not(:disabled):not(:focus-visible)):hover,
    [part='controls'] select:where(:not(:disabled):not(:focus-visible)):hover,
    [data-control='volume']:where(:not(:disabled):not(:focus-visible)):hover {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='poster-play-button']:where(:not(:disabled):not(:focus-visible)):active,
    [part='controls'] button:where(:not(:disabled):not(:focus-visible)):active,
    [part='controls'] select:where(:not(:disabled):not(:focus-visible)):active,
    [data-control='volume']:where(:not(:disabled):not(:focus-visible)):active {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='poster-play-button'],
    [part='controls'] button,
    [part='controls'] select,
    [data-control='volume'] {
      transition: none;
    }
  }
`;
