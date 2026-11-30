import { css } from 'lit';
import { focusRing } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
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
  .plot { position: relative; isolation: isolate; }
  [part='track'] {
    position: relative;
    block-size: var(--lr-time-strip-height, var(--lr-size-1-5rem));
  }
  [part='segment'], .swatch {
    color: var(--_lr-time-strip-paint);
    background-color: currentColor;
    box-sizing: border-box;
  }
  [part='segment'] {
    position: absolute;
    inset-block-end: 0;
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
  [part='tick'] {
    padding-block-start: var(--lr-space-2xs);
    position: absolute;
    max-inline-size: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    transform: translateX(calc(0% - var(--_lr-time-strip-anchor)));
    font-size: var(--lr-font-size-xs);
  }
  :host(:dir(rtl)) [part='tick'] { transform: translateX(var(--_lr-time-strip-anchor)); }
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
  summary { cursor: pointer; min-block-size: var(--lr-icon-button-size); }
  summary:hover, summary:focus-visible { text-decoration: underline; }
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
    [part='segment'], .swatch {
      forced-color-adjust: none;
      color: CanvasText;
    }
    /* no-pressed-state: a segment exposes inspection text on hover and has no click action. */
    [part='segment']:hover, [part='segment']:focus-visible { outline-color: Highlight; }
  }
`;
