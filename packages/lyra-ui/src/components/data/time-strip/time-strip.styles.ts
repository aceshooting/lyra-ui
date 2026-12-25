import { css } from 'lit';
import { forcedColorTextureStyles } from '../../../internal/forced-color-chart.js';
import { focusRing, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    font-family: var(--lr-font);
    color: var(--lr-color-text);
  }
  [part='base'] {
    display: grid;
    min-inline-size: 0;
    gap: var(--lr-space-2xs);
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
  }
  p { margin: 0; }
  .plot {
    display: flex;
    flex-direction: column;
    gap: var(--lr-border-width-thin);
    position: relative;
    isolation: isolate;
  }
  .primary { position: relative; }
  [part='band-lane'] { position: relative; block-size: var(--lr-time-strip-band-height, var(--lr-space-2xs)); }
  [part='band-lane']:where([data-placement='top']) { order: -1; }
  [part='band'], .band-swatch {
    background-color: var(--lr-time-strip-band-color, var(--lr-color-text));
  }
  [part='band'] { position: absolute; inset-block: 0; }
  .band-swatch {
    display: inline-block;
    vertical-align: middle;
    inline-size: var(--lr-size-0-625rem);
    block-size: var(--lr-space-2xs);
  }
  [part='mark'] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: min(var(--_lr-time-strip-mark-offset), calc(100% - 2 * var(--lr-border-width-thin)));
    border-inline-start: var(--lr-time-strip-mark-border, var(--lr-border-width-thin) solid var(--lr-color-text));
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-surface);
    pointer-events: none;
    z-index: var(--lr-layer-content);
  }
  [part='track'] {
    position: relative;
    block-size: calc(var(--lr-time-strip-height, var(--lr-size-1-5rem)) * var(--_lr-time-strip-lanes));
    background: var(--lr-time-strip-track-bg, transparent);
    border-radius: var(--lr-time-strip-track-radius, 0);
  }
  [part='segment'], .swatch {
    color: var(--_lr-time-strip-paint);
    background-color: currentColor;
    box-sizing: border-box;
    box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--_lr-time-strip-edge, var(--lr-time-strip-segment-border, transparent));
  }
  :is([part='segment'], .swatch):where([data-hatch]) {
    --_lr-time-strip-hatch-ink: var(--_lr-time-strip-hatch, var(--lr-color-text, CanvasText));
    /* Scale the stripes with the inherited type before the document theme loads. */
    --_lr-time-strip-hatch-stroke: var(--lr-border-width-thin, calc(1lh / 16));
    --_lr-time-strip-hatch-texture: repeating-linear-gradient(-45deg,
      var(--_lr-time-strip-hatch-ink) 0 var(--_lr-time-strip-hatch-stroke),
      transparent var(--_lr-time-strip-hatch-stroke) var(--lr-space-2xs, calc(1lh / 8)));
    background-image: var(--_lr-time-strip-hatch-texture);
  }
  [part='segment'], [part='annotation'] {
    position: absolute;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    --_lr-time-strip-label-inset: var(--lr-space-2xs);
  }
  [part='segment'] {
    inset-block-end: 0;
    border-radius: var(--lr-time-strip-segment-radius, 0);
    min-inline-size: var(--lr-time-strip-segment-min-inline-size, 0);
  }
  [part='segment']:where([data-adjacent]) {
    border-inline-end: var(--lr-time-strip-segment-separator, none);
  }
  [part='annotation'] {
    inset-block: 0;
    pointer-events: none;
    overflow: hidden;
  }
  [part='segment-label'], [part='annotation-text'] {
    box-sizing: border-box;
    max-inline-size: calc(100% - 2 * var(--_lr-time-strip-label-inset));
    max-block-size: calc(100% - 2 * var(--_lr-time-strip-label-inset));
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding-inline: min(2%, var(--_lr-time-strip-label-inset));
    border-radius: var(--lr-radius-pill);
    color: var(--lr-color-text);
    background-color: var(--lr-color-surface);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
  }
  [part='segment-label'] {
    margin-inline: var(--_lr-time-strip-label-inset);
    justify-self: var(--lr-time-strip-label-justify, start);
  }
  [data-style='outline'] {
    background: transparent;
    border: var(--lr-border-width-thin) solid currentColor;
  }
  [data-style='pattern'] {
    background: repeating-linear-gradient(45deg, currentColor 0 var(--lr-border-width-thin),
      transparent var(--lr-border-width-thin) var(--lr-space-2xs));
    border: var(--lr-border-width-thin) dashed currentColor;
  }
  /* no-pressed-state: a segment exposes inspection text on hover and has no click action. */
  [part='segment']:hover, [part='segment']:focus-visible {
    ${focusRing}
    z-index: var(--lr-layer-content);
  }
  [part='edge'] {
    box-sizing: border-box;
    border-block-start: var(--lr-border-width-thick) solid currentColor;
    color: var(--lr-time-strip-edge-color, inherit);
    font-size: var(--lr-font-size-xs);
  }
  .axis { position: relative; min-block-size: var(--lr-size-1-5rem); }
  .axis:empty { display: none; }
  [part='tick']::before {
    position: absolute;
    content: '';
    inset-block-start: 0;
    inset-inline-start: clamp(0%, var(--_lr-time-strip-anchor), calc(100% - var(--lr-border-width-thin)));
    block-size: var(--lr-space-2xs);
    border-inline-start: var(--lr-border-width-thin) solid currentColor;
  }
  [part='tick'], [part='mark-label'] {
    position: absolute;
    max-inline-size: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    transform: translateX(calc(0% - var(--_lr-time-strip-anchor)));
    font-size: var(--lr-font-size-xs);
  }
  [part='tick'] { padding-block-start: var(--lr-space-2xs); color: var(--lr-time-strip-tick-color, inherit); }
  :host(:dir(rtl)) :is([part='tick'], [part='mark-label']) { transform: translateX(var(--_lr-time-strip-anchor)); }
  .mark-label-row {
    position: relative;
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    min-block-size: 1lh;
  }
  [part='legend'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .swatch {
    display: inline-block;
    inline-size: var(--lr-size-0-625rem);
    block-size: var(--lr-size-0-625rem);
  }
  .legend-variant { margin-inline-start: var(--lr-space-xs); }
  summary { cursor: pointer; min-block-size: var(--lr-icon-button-size); }
  summary:hover, summary:focus-visible { text-decoration: underline; }
  /* Inset: the scrolling disclosure would clip an outer ring. */
  summary:focus-visible { ${focusRingInset} }
  summary:active { text-decoration: underline; text-decoration-thickness: var(--lr-border-width-medium); }
  details { min-inline-size: 0; overflow-x: auto; }
  table { border-collapse: collapse; inline-size: 100%; }
  td, th, caption { text-align: start; padding-inline-end: var(--lr-space-xs); }
  [part='tooltip'] {
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    position: absolute;
    inset-block-end: 100%;
    max-inline-size: 100%;
    box-sizing: border-box;
    z-index: var(--lr-layer-popover);
  }
  @media (forced-colors: active) {
    ${forcedColorTextureStyles}
    [part='track'] {
      forced-color-adjust: none;
      background: Canvas;
      border: var(--lr-border-width-thin) solid CanvasText;
      box-sizing: border-box;
    }
    [part='segment'], .swatch {
      forced-color-adjust: none;
      color: CanvasText;
      box-shadow: none;
    }
    :is([part='segment'], .swatch)[data-encoding] {
      --_lr-chart-pattern-ink: Canvas;
      --_lr-time-strip-hatch-ink: Canvas;
      background-size: auto, var(--_lr-chart-pattern-step) var(--_lr-chart-pattern-step);
      background-image: var(--_lr-time-strip-hatch-texture, none), var(--_lr-chart-pattern);
    }
    :is([part='segment'], .swatch)[data-encoding]:where([data-style='outline'], [data-style='pattern']) {
      --_lr-chart-pattern-ink: CanvasText;
    }
    :is([part='segment'], .swatch)[data-encoding]:where([data-style='pattern']) {
      --_lr-time-strip-hatch-texture: repeating-linear-gradient(45deg, CanvasText 0 var(--lr-border-width-thin),
        transparent var(--lr-border-width-thin) var(--lr-space-2xs));
    }
    [part='segment-label'], [part='annotation-text'] { color: CanvasText; background-color: Canvas; }
    [part='band'], .band-swatch { forced-color-adjust: none; background-color: CanvasText; }
    [part='mark'] { forced-color-adjust: none; border-inline-color: CanvasText Canvas; }
    /* no-pressed-state: a segment exposes inspection text on hover and has no click action. */
    [part='segment']:hover, [part='segment']:focus-visible { outline-color: Highlight; }
  }
`;
