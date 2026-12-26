import { activeFill, focusRing, focusRingInwardMax, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
    :host {
      display: block;
      inline-size: 100%;
      block-size: 100%;
      position: relative;
    }
    [part='base'] {
      inline-size: 100%;
      block-size: 100%;
      overflow-x: hidden;
      overflow-y: auto;
      overflow-anchor: none;
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-xs);
      padding: var(--lr-space-s);
      box-sizing: border-box;
    }
    [part='base']:focus-visible {
      ${focusRingInwardMax}
    }
    [part='log'],
    [part='interim-area'] {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      max-inline-size: 100%;
      gap: var(--lr-space-xs);
    }
    [part='interim-area'] {
      margin-block-start: var(--lr-space-xs);
    }
    .virtual-spacer {
      flex: 0 0 auto;
      pointer-events: none;
    }
    [part~='entry'] {
      display: flex;
      flex-wrap: wrap;
      min-inline-size: 0;
      max-inline-size: 100%;
      align-items: baseline;
      gap: var(--lr-space-2xs);
      animation: var(--_lr-motion-animation, lr-transcript-fade-in var(--lr-duration-fast) var(--lr-easing-standard));
    }
    @keyframes lr-transcript-fade-in {
      from {
        opacity: 0;
        transform: translateY(var(--lr-size-4px));
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      [part~='entry'] {
        animation: none !important;
      }
    }
    [part~='entry'][data-interim] {
      color: var(--lr-color-text-quiet);
      font-style: italic;
    }
    [part='speaker'] {
      flex: 1 1 100%;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      font-weight: var(--lr-font-weight-semibold);
      color: var(--lr-color-text-quiet);
    }
    [part='text'] {
      flex: 1 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }
    [part='timestamp'] {
      flex: 0 0 auto;
      font-size: var(--lr-font-size-xs);
      color: var(--lr-color-text-quiet);
    }
    [part='empty'] {
      padding: var(--lr-space-m);
      color: var(--lr-color-text-quiet);
      text-align: center;
    }
    [part='jump-button'] {
      font: inherit;
      position: absolute;
      inset-block-end: var(--lr-space-s);
      inset-inline-end: var(--lr-space-s);
      max-inline-size: calc(100% - 2 * var(--lr-space-s));
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: var(--lr-space-2xs) var(--lr-space-s);
      ${iconHitTarget}
      border: var(--lr-transcript-feed-jump-border, var(--lr-border-width-thin) solid var(--lr-color-border));
      border-radius: var(--lr-transcript-feed-jump-radius, var(--lr-radius-pill));
      background: var(--lr-transcript-feed-jump-bg, var(--lr-color-surface));
      color: var(--lr-transcript-feed-jump-color, var(--lr-color-text));
      cursor: pointer;
      /* Overlay step, matching lr-chat-viewport's jump pill: it floats over the feed, not in it. */
      box-shadow: var(--lr-transcript-feed-jump-shadow, var(--lr-shadow-m));
      ${interactiveTransition}
    }
    [part='jump-button']:focus-visible {
      ${focusRing}
    }
    [part='jump-button']:hover {
      background: var(--lr-transcript-feed-jump-hover-bg, var(--lr-color-brand-quiet));
    }
    [part='jump-button']:active {
      background: ${activeFill('var(--lr-transcript-feed-jump-hover-bg, var(--lr-color-brand-quiet))')};
    }
    @media (forced-colors: active) {
      [part='jump-button']:hover,
      [part='jump-button']:active {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      [part='jump-button'] { transition: none; }
    }
    [part='window-notice'],
    [part='limit'] {
      margin: 0;
      padding: var(--lr-space-s);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-sm);
      overflow-wrap: anywhere;
    }
  `;
