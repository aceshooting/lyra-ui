import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { plainFrameSurface } from '../../../internal/layout-fragments.styles.js';
import { activeFill, disclosureChevron, focusRingInsetOffset } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
    :host {
      display: block;
      --_lr-task-list-spin: var(--lr-duration-ambient) var(--lr-easing-linear);
    }
    .source-task { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--lr-space-2xs) var(--lr-space-xs); min-inline-size: 0; }
    .source-task [part="item-detail"], .source-task slot { grid-column: 2; }
    [part="source-label"] { flex: 1; min-inline-size: 0; }
    /* Card chrome behind inline var() fallbacks, same convention as the dense size tier below:
       each fallback is the pre-existing token, so an unset list paints exactly as before while a
       transcript can retune the nested card without a ::part(base) override. */
    [part="base"] {
      border: var(--lr-border-width-thin) solid
        var(--lr-task-list-border-color, var(--lr-color-border));
      border-radius: var(--lr-task-list-radius, var(--lr-radius));
      background: var(--lr-task-list-bg, var(--lr-color-surface));
      overflow: hidden;
    }
    /* Density escape -- same convention as lr-agent-run/lr-source-card's dense tier. Values sit behind
       inline var() fallbacks, not :host declarations that every instance re-declares and so shadows
       an ancestor value, so a transcript can retune every embedded list at once. Header and body
       carry their own padding, unlike agent-run/source-card's single [part='base'] padding, since
       that is where this component puts it. */
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="header"] {
      padding: var(
        --lr-task-list-compact-header-padding,
        var(--lr-space-2xs) var(--lr-space-s)
      );
      gap: var(--lr-task-list-compact-header-gap, var(--lr-space-2xs));
      font-size: var(
        --lr-task-list-compact-header-font-size,
        var(--lr-font-size-sm)
      );
    }
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="body"] {
      gap: var(--lr-task-list-compact-gap, var(--lr-space-2xs));
      padding: var(
        --lr-task-list-compact-body-padding,
        var(--lr-space-2xs) var(--lr-space-s) var(--lr-space-s)
      );
    }
    /* Chrome escape -- same convention as lr-agent-run/lr-source-card's frame="plain": drops the
       outer border/background/radius so a list nested in a container that already draws a border
       (an agent-run panel, a message bubble) doesn't double it. The header/body divider and padding
       are layout, not outer chrome, so they stay -- as agent-run's plain rule leaves its own
       Cancel/Retry button chrome alone. */
    :host([frame="plain"]) [part="base"] {
    ${plainFrameSurface}
  }
    [part="header"] {
      display: flex;
      align-items: center;
      gap: var(--lr-space-xs);
      inline-size: 100%;
      box-sizing: border-box;
      padding: var(--lr-space-s) var(--lr-space-m);
      border: none;
      background: none;
      color: var(--lr-color-text);
      font: inherit;
      font-weight: var(--lr-font-weight-semibold);
      font-size: var(--lr-font-size-md-sm);
      text-align: start;
    }
    button[part="header"] {
      cursor: pointer;
      transition: var(--lr-transition-interactive);
    }
    /* Pointer hover and press remain separate from the resting header treatment. */
    :where(button[part="header"]):hover {
      background: var(--lr-task-list-header-hover-bg, var(--lr-color-brand-quiet));
      color: var(--lr-color-brand);
    }
    /* Pressed is the hover tint pushed a further --lr-color-mix-active toward
       --lr-color-mix-partner, which follows the text colour, so it reads as a distinctly deeper
       step than hover in both light and dark themes rather than repeating it. */
    :where(button[part="header"]):active {
      background: var(--lr-task-list-header-active-bg, ${activeFill('var(--lr-task-list-header-hover-bg, var(--lr-color-brand-quiet))')});
      color: var(--lr-color-text);
    }
    /* The quiet summary count fails contrast on the hover tint and on the deeper pressed mix, so it
       follows the header's own colour in both states: brand on hover, the body colour while
       pressed. Same treatment as lr-tool-call-block's header. */
    :where(button[part="header"]):hover [part="summary"],
    :where(button[part="header"]):active [part="summary"] {
      color: inherit;
    }
    button[part="header"]:focus-visible {
      ${focusRingInsetOffset}
    }
    ${disclosureChevron({
      glyph: '[part="toggle"]',
      expanded: ':host(:not([collapsed])) [part="toggle"]',
      collapsedRtl: ':host([collapsed]:dir(rtl)) [part="toggle"]',
    })}
    [part="label"] {
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    [part="summary"] {
      flex: 0 0 auto;
      font-weight: var(--lr-font-weight-normal);
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    [part="body"] {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      max-inline-size: 100%;
      gap: var(--lr-space-s);
      padding: var(--lr-space-xs) var(--lr-space-m) var(--lr-space-m);
      /* The header/body divider is the same chrome the outer border is, and frame="plain" keeps
         it, so it follows the same hook rather than stranding a mismatched rule in a retuned
         card. */
      border-block-start: var(--lr-border-width-thin) solid
        var(--lr-task-list-border-color, var(--lr-color-border));
    }
    [part="body"][hidden] {
      display: none;
    }
    [part="item"] {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--lr-space-xs);
    }
    [part="item"][tabindex] {
      border-radius: var(--lr-radius);
      transition: var(--lr-transition-interactive);
    }
    :where([part="item"][tabindex]):hover {
      background: var(--lr-task-list-item-hover-bg, var(--lr-color-brand-quiet));
    }
    :where([part="item"][tabindex]):active {
      background: var(--lr-task-list-item-active-bg, ${activeFill('var(--lr-task-list-item-hover-bg, var(--lr-color-brand-quiet))')});
    }
    [part="item"][tabindex]:focus-visible {
      ${focusRingInsetOffset}
    }
    [part="item"][data-depth="1"] {
      margin-inline-start: var(--lr-space-l);
    }
    [part="item-children"] {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-s);
      flex-basis: 100%;
      margin-block-start: var(--lr-space-xs);
    }
    [part="status-icon"] {
      display: inline-flex;
      flex: 0 0 auto;
      color: var(--lr-task-list-pending-color, var(--lr-color-text-quiet));
    }
    [part="status-icon"] svg {
      display: block;
    }
    :is([part="item"], .source-task)[data-status="running"] [part="status-icon"] {
      color: var(--lr-task-list-running-color, var(--lr-color-brand));
    }
    :is([part="item"], .source-task)[data-status="running"] [part="status-icon"] svg {
      animation: var(--_lr-motion-animation, lr-task-list-spin
        var(--lr-task-list-spin, var(--_lr-task-list-spin)) infinite);
    }
    :is([part="item"], .source-task)[data-status="success"] [part="status-icon"] {
      color: var(--lr-task-list-success-color, var(--lr-color-success));
    }
    :is([part="item"], .source-task)[data-status="incomplete"] [part="status-icon"] {
      color: var(--lr-task-list-incomplete-color, var(--lr-color-text-quiet));
    }
    :is([part="item"], .source-task)[data-status="error"] [part="status-icon"] {
      color: var(--lr-task-list-error-color, var(--lr-color-danger));
    }
    [part="item-label"] {
      flex: 1 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }
    [part="item-detail"] {
      flex-basis: 100%;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    [part="limit"] { margin: var(--lr-space-s); color: var(--lr-color-text-quiet); }
    .virtual-spacer {
      flex: 0 0 auto;
      pointer-events: none;
    }
    @keyframes lr-task-list-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      [part="toggle"],
      button[part="header"],
      [part="item"][tabindex] {
        transition: none !important;
      }
      :is([part="item"], .source-task)[data-status="running"] [part="status-icon"] svg {
        animation: none !important;
      }
    }
    /* Provider rows answer the same item hover and press tokens as the built-in items. */
    [part~='source-row'] {
      --_source-row-hover-fill: var(--lr-task-list-item-hover-bg);
      --_source-row-active-fill: var(--lr-task-list-item-active-bg, ${activeFill('var(--lr-task-list-item-hover-bg)')});
    }
    ${forcedColorsInteractiveOutline('button[part="header"]:not(:disabled), [part="item"][tabindex]')}
  `;
