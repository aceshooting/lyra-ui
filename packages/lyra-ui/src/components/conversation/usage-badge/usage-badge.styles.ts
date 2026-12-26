import { focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsHoverOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';

export const styles = css`
  :host {
    display: inline-flex;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='base']:where([tabindex]) {
    cursor: help;
    ${interactiveTransition}
  }
  /* no-pressed-state: with a tabindex, [part='base'] is a focusable role="group" that reveals a
     tooltip -- not activatable, no click handler, nothing on mousedown -- so a pressed tint would
     promise an action the badge does not perform. */
  :where([part='base'][tabindex]):hover {
    background: var(--lr-usage-badge-hover-bg, var(--lr-color-surface-raised));
  }
  [part='base'] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
    /* The hover tint and focus ring sit off the figures; the equal negative margin keeps the
       badge's layout footprint unchanged. */
    box-sizing: border-box;
    padding-inline: var(--lr-space-2xs);
    margin-inline: calc(-1 * var(--lr-space-2xs));
    border-radius: var(--lr-radius);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  :where([part='base'][tabindex]):focus-visible {
    ${focusRing}
  }
  [part='summary'][hidden] {
    display: none;
  }
  [part='base'] > :is([part='tokens-in'], [part='tokens-out'], [part='cost'], [part='latency']):has(+ :is([part='tokens-out'], [part='cost'], [part='latency']))::after {
    content: '·' / '';
    margin-inline-start: var(--lr-size-0-4em);
    opacity: 0.6;
  }
  [part='tokens-in'],
  [part='tokens-out'],
  [part='cost'],
  [part='latency'] {
    unicode-bidi: isolate;
  }
  [part='cost'] {
    color: var(--lr-color-text);
  }
  [part='base'] > span {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part='tooltip'] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    max-inline-size: min(var(--lr-popover-viewport-clamp), var(--lr-size-24rem));
    min-inline-size: 0;
    padding: var(--lr-space-s) var(--lr-space-m);
    /* Anchored overlay: a positioner-placed panel floating over page content, on the shared
       overlay-surface family (internal/overlay-surface.styles.ts) so it retints with every other
       popup rather than with the page behind it. */
    ${overlaySurface}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-1-4);
    color: var(--lr-color-text);
  }
  [part='tooltip'][hidden] {
    display: none;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    justify-content: space-between;
    gap: var(--lr-space-m);
  }
  .row:not(:last-child) {
    margin-block-end: var(--lr-space-2xs);
  }
  .row > span:first-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
  }
  .row > span:last-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
    font-weight: var(--lr-font-weight-semibold);
    unicode-bidi: isolate;
  }
  ${forcedColorsHoverOutline(":where([part='base'][tabindex])")}
`;
