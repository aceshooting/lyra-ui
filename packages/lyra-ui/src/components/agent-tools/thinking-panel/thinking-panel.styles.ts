import { css } from 'lit';
import { disclosurePanelChromeStyles } from '../../../internal/disclosure-panel.styles.js';
import {
  disclosureChevron,
  focusRingOffsetFrom,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { composeStyleGroup } from '../../../internal/layout-fragments.styles.js';

export const styles = composeStyleGroup(
  disclosurePanelChromeStyles,
  disclosureChevron({
    glyph: "[part='toggle']",
    expanded: ":host([expanded]) [part='toggle']",
    collapsedRtl: ":host(:not([expanded]):dir(rtl)) [part='toggle']",
  }),
  css`
    :host {
      /* Consumer-overridable cap on transcript height before it scrolls internally. */
      --_lr-thinking-panel-max-block-size: var(--lr-size-16rem);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"],
    [part~="header"],
    [part~="body"] {
      --_lr-panel-border-color: var(--lr-thinking-panel-border-color);
      --_lr-panel-radius: var(--lr-thinking-panel-radius);
      --_lr-panel-bg: var(--lr-thinking-panel-bg);
      --_lr-panel-compact-header-padding: var(--lr-thinking-panel-compact-header-padding);
      --_lr-panel-compact-header-gap: var(--lr-thinking-panel-compact-header-gap);
      --_lr-panel-compact-header-font-size: var(
        --lr-thinking-panel-compact-header-font-size,
        var(--lr-font-size-sm)
      );
      --_lr-panel-header-hover-bg: var(--lr-thinking-panel-header-hover-bg);
      --_lr-panel-header-active-bg: var(--lr-thinking-panel-header-active-bg);
    }
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='body'] {
      padding: var(--lr-thinking-panel-compact-body-padding, var(--lr-space-s));
      font-size: var(--lr-thinking-panel-compact-body-font-size, var(--lr-font-size-sm));
    }
    [part='header'] {
      flex-wrap: wrap;
      ${iconHitTarget}
      font-weight: var(--lr-font-weight-semibold);
      font-size: var(--lr-font-size-md-sm);
    }
    [part='label'] {
      flex: 1 1 auto;
      min-inline-size: var(--lr-size-6ch);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    [part='duration'] {
      display: inline-flex;
      align-items: center;
      gap: var(--lr-size-0-35em);
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      text-align: end;
      font-weight: var(--lr-font-weight-normal);
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    /* Streaming with no duration yet: full-opacity brand label plus separate decorative pulse dot. */
    [part='duration'][data-pending] {
      color: var(--lr-thinking-panel-pending-color, var(--lr-color-brand));
    }
    .pending-dot {
      inline-size: var(--lr-size-0-375rem);
      block-size: var(--lr-size-0-375rem);
      border-radius: 50%;
      background: currentColor;
      animation: var(--_lr-motion-animation, lr-thinking-panel-pulse var(--lr-transition-ambient) infinite);
    }
    @keyframes lr-thinking-panel-pulse {
      0%,
      100% {
        opacity: 0.4;
        transform: scale(0.85);
      }
      50% {
        opacity: 1;
        transform: scale(1);
      }
    }
    [part='body'] {
      max-block-size: var(
        --lr-thinking-panel-max-block-size,
        var(--_lr-thinking-panel-max-block-size)
      );
      overflow-x: hidden;
      overflow-y: auto;
      overflow-wrap: anywhere;
      overscroll-behavior: contain;
      padding: var(--lr-space-m);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-md-sm);
      line-height: var(--lr-line-height-normal);
    }
    /* no-pressed-state: this is a scroll port, not an activation target -- pressing it activates
       nothing, and :active would match on any press landing inside the transcript text. */
    [part='body']:hover:not(:focus-visible) {
      outline-width: var(
        --lr-thinking-panel-body-hover-outline-width,
        var(--lr-theme-scroll-region-hover-outline-width, var(--lr-focus-ring-width))
      );
      outline-style: var(--lr-thinking-panel-body-hover-outline-style, solid);
      outline-color: var(
        --lr-thinking-panel-body-hover-outline-color,
        var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))
      );
      ${focusRingOffsetFrom('--lr-thinking-panel-body-hover-outline-offset', 'inward')}
    }
    @media (forced-colors: active) {
      /* no-pressed-state: this is a scroll port, not an activation target. */
      [part='body']:hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
    }
  `
);
