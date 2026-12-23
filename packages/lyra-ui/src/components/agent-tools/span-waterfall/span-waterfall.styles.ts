import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  .source-waterfall { min-inline-size: 0; }
  [part~="source-row"] {
    display: grid; padding-inline: 0;
    grid-template-columns: var(--lr-icon-button-size)
      max(0px, calc(var(--lr-span-waterfall-name-width, var(--_lr-span-waterfall-name-width)) - var(--lr-icon-button-size) - var(--lr-space-xs))) 1fr var(--_lr-span-waterfall-meta-width);
  }
  [part~="source-label"], .source-span { display: contents; }
  .source-span [part="name"] { grid-column: 2; padding-inline-start: min(calc(var(--source-depth) * var(--lr-space-m)), var(--lr-size-3rem)); }
  .source-span [part="bar-track"] { grid-column: 3; min-inline-size: 0; }
  .source-span [part="meta"] { grid-column: 4; }
  [part~="source-row"]:where([data-active]) {
    --_source-row-fill: var(--lr-span-waterfall-row-active-bg, var(--lr-color-brand-quiet));
  }
  [part~="source-row"]:where([data-active]) :is([part="status-text"], [part="duration"]) {
    color: var(--lr-span-waterfall-row-active-color, var(--lr-color-text));
  }

  :host {
    ${containerHost}
    --_lr-span-waterfall-name-width: var(--lr-size-8rem);
    --_lr-span-waterfall-meta-width: var(--lr-size-8rem);
  }

  :host([frame='card']) :is([part='base'], .source-waterfall) {
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
  }

  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='row'] { min-block-size: var(--lr-size-1-25rem); padding-block: 0; }

  [part="base"] {
    display: flex;
    flex-direction: column;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
  /* Replaced rows would otherwise move the native scroll anchor, and the view, to the end. */
  [part="base"]:has(> .virtual-spacer) { overflow-anchor: none; }
  .virtual-spacer {
    flex: 0 0 auto;
    pointer-events: none;
  }

  [part="axis"] {
    position: relative;
    block-size: var(--lr-size-1-25rem);
    margin-inline-start: calc(
      var(--lr-span-waterfall-name-width, var(--_lr-span-waterfall-name-width)) +
        var(--lr-space-xs)
    );
    margin-inline-end: calc(var(--_lr-span-waterfall-meta-width) + var(--lr-space-xs));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    overflow: hidden;
  }
  [part="tick"] {
    position: absolute;
    inset-block-start: 0;
    inset-block-end: 0;
    border-inline-start: var(--lr-border-width-thin) solid
      var(--lr-color-border);
  }
  [part="tick-label"] {
    position: absolute;
    inset-inline-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-2xs);
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }
  [part="tick"][data-edge="end"] [part="tick-label"],
  [part="tick"][data-fit="end"] [part="tick-label"] {
    inset-inline-start: auto;
    inset-inline-end: var(--lr-space-xs);
  }

  [part="tick-label"][data-collapsed] {
    visibility: hidden;
  }

  [part="row"] {
    display: grid;
    grid-template-columns:
      var(--lr-span-waterfall-name-width, var(--_lr-span-waterfall-name-width))
      1fr var(--_lr-span-waterfall-meta-width);
    align-items: center;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-2xs);
    min-block-size: var(--lr-size-1-75rem);
  }
  [part="row"][data-active] {
    background: var(
      --lr-span-waterfall-row-active-bg,
      var(--lr-color-brand-quiet)
    );
  }

  [part="row"][data-active] :is([part="status-text"], [part="duration"]) {
    color: var(--lr-span-waterfall-row-active-color, var(--lr-color-text));
  }

  [part="name"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part="bar-track"] {
    position: relative;
    block-size: var(--lr-icon-button-size);
  }
  [part="bar"] {
    --_lr-span-waterfall-paint-width: max(var(--lr-border-width-thin), var(--_lr-span-waterfall-width));
    --_lr-span-waterfall-paint-start: min(var(--_lr-span-waterfall-start), calc(100% - var(--_lr-span-waterfall-paint-width)));
    display: block;
    box-sizing: border-box;
    inline-size: var(--_lr-span-waterfall-paint-width);
    block-size: 100%;
    margin-inline-start: var(--_lr-span-waterfall-paint-start);
    border: none;
    border-radius: var(--lr-radius-xs);
    padding: 0;
  }
  button[part="bar"] {
    cursor: pointer;
  }
  /* Position the hit area against the track so it can extend past the painted span. */
  button[part="bar"]::before {
    content: "";
    position: absolute;
    inset-block: 0;
    ${iconHitTarget}
    min-inline-size: min(100%, var(--lr-icon-button-size));
    --_lr-span-waterfall-target-width: min(100%, max(var(--lr-icon-button-size), var(--_lr-span-waterfall-width)));
    inline-size: var(--_lr-span-waterfall-target-width);
    inset-inline-start: min(var(--_lr-span-waterfall-start), calc(100% - var(--_lr-span-waterfall-target-width)));
  }
  [part="bar"][hidden] {
    display: none;
  }
  button[part="bar"]::after {
    content: "";
    position: absolute;
    inset-block: 0;
    inset-inline-start: var(--_lr-span-waterfall-paint-start);
    inline-size: var(--_lr-span-waterfall-paint-width);
    border-radius: inherit;
    pointer-events: none;
    background: transparent;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part="bar"]:hover::after {
    background: ${hoverFill('transparent')};
  }
  [part="bar"]:active::after {
    background: ${activeFill('transparent')};
  }
  button[part='bar']:where(:focus-visible) {
    outline: none;
  }
  button[part="bar"]:focus-visible::before {
    ${focusRing}
  }
  [part="bar"][data-tone="success"] {
    background: var(--lr-span-waterfall-success-color, var(--lr-color-success));
  }
  [part="bar"][data-tone="danger"] {
    background: var(--lr-span-waterfall-error-color, var(--lr-color-danger));
  }
  [part="bar"][data-tone="warning"] {
    background: var(--lr-span-waterfall-denied-color, var(--lr-color-warning));
  }
  [part="bar"][data-tone="accent"] {
    --_lr-span-waterfall-running-fill: var(--lr-span-waterfall-running-color, var(--lr-color-brand));
    --_lr-span-waterfall-running-stripe: var(--lr-span-waterfall-running-stripe-color, var(--lr-color-brand-quiet));
    background-image: repeating-linear-gradient(
      45deg,
      var(--_lr-span-waterfall-running-fill) 0 var(--lr-size-6px),
      var(--_lr-span-waterfall-running-stripe) var(--lr-size-6px) calc(var(--lr-size-6px) * 2)
    );
    background-size: 200% 100%;
    animation: var(--_lr-motion-animation, lr-span-waterfall-stripe
      var(--lr-span-waterfall-stripe-speed, var(--lr-duration-ambient)) linear
      infinite);
  }
  [part="bar"][data-tone="neutral"] {
    background: transparent;
    border: var(--lr-border-width-thin) dashed
      var(
        --lr-span-waterfall-pending-border-color,
        var(--lr-color-border-strong)
      );
  }
  /* background-position is physical, so the stripe crawl does not mirror under RTL; play the same
     keyframes backwards there. animation-direction rather than a second animation-name keeps the
     reduced-motion 'animation: none' override below effective -- this rule's higher specificity
     would otherwise win the animation-name longhand back. */
  :host(:dir(rtl)) [part="bar"][data-tone="accent"] {
    animation-direction: reverse;
  }
  @media (prefers-reduced-motion: reduce) {
    [part="bar"][data-tone="accent"] {
      animation: none;
    }
  }
  @keyframes lr-span-waterfall-stripe {
    to {
      background-position: calc(var(--lr-size-24px) * -1) 0;
    }
  }

  [part="meta"] {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--lr-space-s);
    min-inline-size: 0;
  }

  [part="status-text"] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  [part="duration"] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }

  [part="empty"] {
    padding: var(--lr-space-l);
  }

  [part="limit"] {
    margin: var(--lr-space-s) 0 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  @container ${mediumContainerQuery} {
    [part~="source-row"] { grid-template-columns: var(--lr-icon-button-size) minmax(0, 1fr); }
    .source-span [part="bar-track"], .source-span [part="meta"] { grid-column: 1 / -1; }
    [part="axis"] {
      margin-inline: 0;
    }
    [part="row"] {
      grid-template-columns: 1fr;
    }
  }

  ${forcedColorsPart("[part~='row'][data-active], [part~='source-row'][data-active]")}
  @media (forced-colors: active) {
    :is([part~='row'], [part~='source-row'])[data-active]
      :is([part='name'], [part='status-text'], [part='duration']) {
      color: HighlightText;
    }
    [part='bar'][data-tone] {
      forced-color-adjust: none;
      background-color: Highlight;
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='bar'][data-tone='accent'] {
      --_lr-span-waterfall-running-fill: CanvasText;
      --_lr-span-waterfall-running-stripe: Canvas;
    }
    [part='bar'][data-tone='neutral'] {
      background-color: transparent;
      border-color: CanvasText;
      outline: none;
    }
  }
`;
