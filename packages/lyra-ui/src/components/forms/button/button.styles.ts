import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, activeFillDoubled, disabledControl, focusRing, hoverFill, hoverFillDoubled, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';

export const styles = css`
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
    /* Active tier min-height floor; :host([size=...]) rules below retune this so the per-tier
       --lr-button-size-* override points stay live while defaulting to --lr-form-control-height. */
    --_lr-button-radius: var(--lr-radius-button);
    /* Neutral (default) uses body text for chrome-less appearances so plain/outlined/link stay
       legible; chromatic variants override --_lr-button-accent to their loud fill below. */
    --_lr-button-accent: var(--lr-color-text);
    /* Private resolved paint slots default to the default "accent" appearance, so [part~="base"]
       and pointer states read one unified set of vars without duplicating appearance matrices. */
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-m, var(--lr-form-control-height));
    --_lr-button-resolved-accent: var(--lr-button-accent, var(--_lr-button-accent));
    --_lr-button-quiet-fill: var(--lr-button-fill, var(--lr-color-fill-quiet));
    --_lr-button-quiet-on-fill: var(--lr-button-on-fill, var(--lr-color-on-quiet));
    --_lr-button-outlined-border: var(--lr-button-outlined-border, var(--lr-color-border-strong));
    --_lr-button-accent-fill: var(--lr-button-accent-fill, var(--lr-color-fill-loud));
    --_lr-button-bg: var(--_lr-button-accent-fill);
    --_lr-button-resolved-color: var(--lr-button-accent-on-fill, var(--lr-color-on-loud));
    --_lr-button-resolved-border: var(--_lr-button-accent-fill);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"] {
    --_lr-button-pad-block: var(--lr-button-padding-block, var(--lr-form-control-padding-block));
  }
  /* Chromatic variants use their loud fill as chrome-less foreground (qualified on glass). */
  :host(:where([variant='brand'], [variant='primary'], [variant='success'], [variant='warning'], [variant='danger'])) {
    --_lr-button-glass-accent: color-mix(in srgb, var(--lr-color-fill-loud), var(--lr-color-text) var(--_lr-glass-foreground-weight));
    --_lr-button-accent: var(--_lr-button-glass-chromatic, var(--_lr-button-glass-accent, var(--lr-color-fill-loud)));
  }
  :host([appearance='filled']),
  :host([appearance='filled']) [part~='base'] {
    --_lr-button-bg: var(--_lr-button-quiet-fill);
    --_lr-button-resolved-color: var(--_lr-button-quiet-on-fill);
    --_lr-button-resolved-border: var(--lr-button-border, var(--lr-color-border-normal));
  }
  /* Shoelace's boolean outline surface is an additive alias ordered before filled-outlined,
     plain, and quiet so tie-breaking matches appearance precedence without rewriting appearance. */
  :host([appearance='outlined']),
  :host([outline]),
  :host([appearance='outlined']) [part~='base'],
  :host([outline]) [part~='base'] {
    --_lr-button-bg: var(--lr-button-outlined-fill, transparent);
    --_lr-button-resolved-color: var(--_lr-button-resolved-accent);
    --_lr-button-resolved-border: var(--_lr-button-outlined-border);
    --_lr-button-hover-base: var(--lr-color-surface);
  }
  :host([appearance='filled-outlined']),
  :host([appearance='filled-outlined']) [part~='base'] {
    --_lr-button-bg: var(--_lr-button-quiet-fill);
    --_lr-button-resolved-color: var(--_lr-button-quiet-on-fill);
    --_lr-button-resolved-border: var(--_lr-button-outlined-border);
    --_lr-button-hover-base: var(--_lr-button-quiet-fill);
  }
  :host([appearance='plain']),
  :host([appearance='plain']) [part~='base'] {
    --_lr-button-bg: var(--lr-button-plain-bg, transparent);
    --_lr-button-resolved-color: var(--_lr-button-resolved-accent);
    --_lr-button-resolved-border: transparent;
    --_lr-button-hover-base: var(--lr-color-surface);
  }
  :host([appearance='quiet']),
  :host([appearance='quiet']) [part~='base'] {
    --_lr-button-bg: transparent;
    --_lr-button-resolved-color: var(--lr-button-quiet-color, var(--lr-color-text-quiet));
    --_lr-button-resolved-border: var(--lr-button-quiet-border, var(--lr-color-border));
    --_lr-button-hover-base: var(--lr-color-surface);
  }
  /* Quiet and chromatic plain text move toward body text faster than their pointer fill,
     preserving contrast. Neutral plain already uses body text. */
  :host([appearance='quiet']),
  :host([appearance='plain']:where([variant='brand'], [variant='primary'], [variant='success'], [variant='warning'], [variant='danger'])),
  :host([appearance='quiet']) [part~='base'],
  :host([appearance='plain']:where([variant='brand'], [variant='primary'], [variant='success'], [variant='warning'], [variant='danger'])) [part~='base'] {
    --_lr-button-hover-color: ${hoverFillDoubled('var(--_lr-button-resolved-color)')};
    --_lr-button-active-color: ${activeFillDoubled('var(--_lr-button-resolved-color)')};
  }
  :host([pill]),
  :host([circle]) {
    --_lr-button-radius: var(--lr-radius-pill);
  }
  [part~='base'] {
    /* Resolved here, so a height token set through ::part(base) changes both sizes. */
    --_lr-button-resolved-height: var(--lr-button-height, var(--lr-button-min-height, var(--_lr-button-min-height)));
    display: inline-flex;
    position: relative;
    inline-size: var(--lr-button-width, 100%);
    min-inline-size: var(--lr-button-min-inline-size, var(--lr-size-1-5rem));
    max-inline-size: 100%;
    min-block-size: var(--_lr-button-resolved-height);
    block-size: var(--lr-button-height, auto);
    align-items: center;
    justify-content: var(--lr-button-justify, center);
    gap: var(--lr-button-gap, var(--lr-form-control-gap));
    padding-inline: var(--lr-button-padding-inline, var(--lr-form-control-padding-inline));
    padding-block: var(--_lr-button-pad-block);
    border-radius: var(--lr-button-radius, var(--_lr-button-radius));
    border: var(--lr-button-border-width, var(--lr-border-width-thin)) solid var(--_lr-button-resolved-border);
    background: var(--_lr-button-bg);
    color: var(--_lr-button-resolved-color);
    font: inherit;
    font-family: var(--lr-button-font-family, inherit);
    font-weight: var(--lr-button-font-weight, var(--lr-font-weight-semibold));
    font-size: var(--lr-button-font-size, var(--_lr-button-font-size, var(--lr-form-control-font-size)));
    line-height: var(--lr-button-line-height, inherit);
    text-decoration: none;
    cursor: pointer;
    box-shadow: var(--lr-button-shadow, none);
  }
  [part~='base']:disabled,
  [part~='base'][aria-disabled='true'] {
    ${disabledControl}
  }
  [part~='base']:not(:disabled, [aria-disabled='true']) {
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive), transform var(--lr-transition-fast));
  }
  [part~='base']:not(:disabled, [aria-disabled='true']):hover {
    background: var(--lr-button-hover-bg, ${hoverFill('var(--lr-button-hover-base, var(--_lr-button-hover-base, var(--_lr-button-bg)))')});
    color: var(--lr-button-hover-color, var(--_lr-button-hover-color, var(--_lr-button-resolved-color)));
    border-color: var(--lr-button-hover-border-color, var(--_lr-button-resolved-border));
  }
  [part~='base']:not(:disabled, [aria-disabled='true']):active {
    background: var(
      --lr-button-active-bg,
      var(--lr-button-pressed-bg, ${activeFill('var(--lr-button-hover-bg, var(--lr-button-hover-base, var(--_lr-button-hover-base, var(--_lr-button-bg))))')})
    );
    color: var(--lr-button-hover-color, var(--_lr-button-active-color, var(--_lr-button-resolved-color)));
    transform: var(--_lr-motion-transform, scale(var(--lr-button-active-scale, 0.9875)));
  }
  [part~='base']:focus-visible {
    ${focusRing}
  }
  [part~='start'],
  [part~='end'] {
    display: inline-flex;
    flex: 0 0 auto;
    min-inline-size: 0;
    max-inline-size: 40%;
    align-items: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part~='start']:where([data-graphic]),
  [part~='end']:where([data-graphic]) {
    max-inline-size: 100%;
  }
  [part~='start'] ::slotted(*),
  [part~='end'] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='label'] {
    flex: var(--lr-button-label-grow, 0) 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-align: start;
    text-overflow: ellipsis;
    white-space: var(--lr-button-label-wrap, nowrap);
    overflow-wrap: anywhere;
  }
  [part~='base'][data-grow-label] [part='label'] {
    flex-grow: var(--lr-button-label-grow, 1);
  }
  :host([wrap]) [part='label'] {
    overflow: visible;
    text-overflow: clip;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  :host([circle]) [part~='base'],
  [part~='base'][data-icon-button] {
    inline-size: var(--_lr-button-resolved-height);
    ${iconHitTarget}
    aspect-ratio: 1;
    padding-inline: var(--_lr-button-pad-block);
  }
  [part~='base'][data-icon-button] [part='label'] {
    overflow: visible;
    display: inline-flex;
    ${iconCentring}
  }
  [part='caret'] {
    display: var(--lr-button-caret-display, inline-flex);
    flex: 0 0 auto;
    align-items: center;
    font-size: var(--lr-button-caret-size, var(--lr-size-0-75em));
  }
  [part='caret'] svg {
    transform: rotate(90deg);
  }
  :host([size='2xs']),
  :host([size='2xs']) [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-2xs, var(--lr-form-control-height));
  }
  :host([size='xs']),
  :host([size='xs']) [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-xs, var(--lr-form-control-height));
  }
  :host([size='s']),
  :host([size='small']),
  :host([size='s']) [part~='base'],
  :host([size='small']) [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-s, var(--lr-form-control-height));
  }
  :host([size='l']),
  :host([size='large']),
  :host([size='l']) [part~='base'],
  :host([size='large']) [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-l, var(--lr-form-control-height));
  }
  :host([size='xl']),
  :host([size='xl']) [part~='base'] {
    --_lr-button-min-height: var(--lr-button-size-xl, var(--lr-form-control-height));
  }
  :host([appearance='link']) [part~='base'] {
    inline-size: var(--lr-button-width, auto);
    padding: 0;
    border: 0;
    min-inline-size: var(--lr-button-min-inline-size, 0);
    min-block-size: var(--lr-button-link-min-height, 0);
    block-size: auto;
    border-radius: 0;
    background: transparent;
    color: var(--_lr-button-resolved-accent);
    font: inherit;
    font-family: var(--lr-button-font-family, inherit);
    line-height: var(--lr-button-line-height, inherit);
    text-decoration: var(--lr-button-link-text-decoration, underline);
    text-underline-offset: var(--lr-button-link-underline-offset, var(--lr-size-0-15rem));
    box-shadow: none;
  }
  :host([appearance='link']) [part~='base']:not(:disabled, [aria-disabled='true']):hover {
    background: transparent;
    color: var(--lr-button-link-hover-color, ${hoverFill('var(--_lr-button-resolved-accent)')});
    text-decoration: var(--lr-button-link-hover-text-decoration, underline);
  }
  :host([appearance='link']) [part~='base']:not(:disabled, [aria-disabled='true']):active {
    background: transparent;
    color: var(--lr-button-link-active-color, ${activeFill('var(--_lr-button-resolved-accent)')});
  }
  [part='spinner'] {
    display: inline-flex;
    position: absolute;
    inset: 0;
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    margin: auto;
    align-items: center;
    justify-content: center;
    animation: var(--_lr-motion-animation, lr-button-spin
      var(--lr-button-spinner-duration, var(--lr-duration-ambient) var(--lr-easing-linear)) infinite);
  }
  :host([loading]) [part~='start'],
  :host([loading]) [part='label'],
  :host([loading]) [part~='end'],
  :host([loading]) [part='caret'] {
    opacity: 0;
  }
  @keyframes lr-button-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part='spinner'] {
      animation-duration: var(--_lr-motion-duration, 0.001ms);
      animation-iteration-count: 1;
    }
  }

  @media (hover: none), (pointer: coarse) {
    :host(:where(:not([appearance='link'], [circle]))) [part~='base']:where(:not([data-icon-button])) {
      min-inline-size: var(--lr-button-min-inline-size, var(--_lr-touch-target-min));
    }
  }

  /* forcedColorsPart opts the hovered Highlight-painted base out of forced-color backplate
     adjustment so [part="label"] inherits HighlightText without a Canvas backplate hiding it.
     Keep border and shadow in system paint while opted out. */
  ${forcedColorsPart('[part~="base"]:not(:disabled, [aria-disabled="true"]):hover:not(:focus-visible)')}
  @media (forced-colors: active) {
    [part~='base']:not(:disabled, [aria-disabled='true']):hover:not(:focus-visible) {
      border-color: CanvasText;
      box-shadow: none;
    }
    :host([appearance='link']) [part~='base']:not(:disabled, [aria-disabled='true']):hover,
    :host([appearance='link']) [part~='base']:not(:disabled, [aria-disabled='true']):active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    [part~='base']:not(:disabled, [aria-disabled='true']):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: 0;
    }
    [part~='base']:not(:disabled, [aria-disabled='true']):hover:active:not(:focus-visible),
    :host([appearance='link']) [part~='base']:not(:disabled, [aria-disabled='true']):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  @supports (color: oklch(from red l c h)) {
    :host(:where([variant='brand'], [variant='primary'], [variant='success'], [variant='warning'], [variant='danger'])) {
      --_lr-button-glass-chromatic: color-mix(
        in srgb,
        var(--lr-color-fill-loud),
        var(--_lr-dark-on, oklch(from var(--lr-color-fill-loud) min(l, var(--_lr-glass-chromatic-light-l)) calc(c * var(--_lr-glass-chromatic-light-c)) h))
        var(--_lr-light-on, oklch(from var(--lr-color-fill-loud) max(l, var(--_lr-glass-chromatic-dark-l)) calc(c * var(--_lr-glass-chromatic-dark-c)) h))
        calc(var(--_lr-glass-active) * 100%)
      );
    }
  }
`;
