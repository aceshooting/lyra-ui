import { css, type CSSResultGroup } from 'lit';
import { disclosurePanelChromeStyles } from '../../../internal/disclosure-panel.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  disclosureChevron,
  focusRingInsetOffset,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  disclosurePanelChromeStyles,
  disclosureChevron({
    glyph: "[part='toggle']",
    expanded: ":host(:not([collapsed])) [part='toggle']",
    collapsedRtl: ":host([collapsed]:dir(rtl)) [part='toggle']",
  }),
  css`
    :host {
      --_lr-task-list-spin: var(--lr-duration-ambient) var(--lr-easing-linear);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"],
    [part~="header"],
    [part~="body"] {
      --_lr-panel-border-color: var(--lr-task-list-border-color);
      --_lr-panel-radius: var(--lr-task-list-radius);
      --_lr-panel-bg: var(--lr-task-list-bg);
      --_lr-panel-compact-header-padding: var(--lr-task-list-compact-header-padding);
      --_lr-panel-compact-header-gap: var(--lr-task-list-compact-header-gap);
      --_lr-panel-compact-header-font-size: var(
        --lr-task-list-compact-header-font-size,
        var(--lr-font-size-sm)
      );
      --_lr-panel-header-hover-bg: var(--lr-task-list-header-hover-bg);
      --_lr-panel-header-active-bg: var(--lr-task-list-header-active-bg);
    }
    .source-task {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--lr-space-2xs) var(--lr-space-xs);
      min-inline-size: 0;
    }
    .source-task [part='item-detail'],
    .source-task slot {
      grid-column: 2;
    }
    [part='source-label'] {
      flex: 1;
      min-inline-size: 0;
    }
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='body'] {
      gap: var(--lr-task-list-compact-gap, var(--lr-space-2xs));
      padding: var(
        --lr-task-list-compact-body-padding,
        var(--lr-space-2xs) var(--lr-space-s) var(--lr-space-s)
      );
    }
    [part='header'] {
      font-weight: var(--lr-font-weight-semibold);
      font-size: var(--lr-font-size-md-sm);
    }
    [part='label'] {
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    [part='summary'] {
      flex: 0 0 auto;
      font-weight: var(--lr-font-weight-normal);
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    [part='body'] {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-s);
      padding: var(--lr-space-xs) var(--lr-space-m) var(--lr-space-m);
    }
    [part='item'] {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--lr-space-xs);
    }
    [part='item'][tabindex] {
      border-radius: var(--lr-radius);
      ${interactiveTransition}
    }
    :where([part='item'][tabindex]):hover {
      background: var(--lr-task-list-item-hover-bg, var(--lr-color-brand-quiet));
    }
    :where([part='item'][tabindex]):active {
      background: var(
        --lr-task-list-item-active-bg,
        ${activeFill('var(--lr-task-list-item-hover-bg, var(--lr-color-brand-quiet))')}
      );
    }
    [part='item'][tabindex]:focus-visible {
      ${focusRingInsetOffset}
    }
    [part='item'][data-depth='1'] {
      margin-inline-start: var(--lr-space-l);
    }
    [part='item-children'] {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-s);
      flex-basis: 100%;
      margin-block-start: var(--lr-space-xs);
    }
    [part='status-icon'] {
      display: inline-flex;
      flex: 0 0 auto;
      color: var(--lr-task-list-pending-color, var(--lr-color-text-quiet));
    }
    [part='status-icon'] svg {
      display: block;
    }
    :is([part='item'], .source-task)[data-status='running'] > [part='status-icon'] {
      color: var(--lr-task-list-running-color, var(--lr-color-brand));
    }
    :is([part='item'], .source-task)[data-status='running'] > [part='status-icon'] svg {
      animation: var(
        --_lr-motion-animation,
        lr-task-list-spin var(--lr-task-list-spin, var(--_lr-task-list-spin)) infinite
      );
    }
    :is([part='item'], .source-task)[data-status='success'] > [part='status-icon'] {
      color: var(--lr-task-list-success-color, var(--lr-color-success));
    }
    :is([part='item'], .source-task)[data-status='incomplete'] > [part='status-icon'] {
      color: var(--lr-task-list-incomplete-color, var(--lr-color-text-quiet));
    }
    :is([part='item'], .source-task)[data-status='error'] > [part='status-icon'] {
      color: var(--lr-task-list-error-color, var(--lr-color-danger));
    }
    [part='item-label'] {
      flex: 1 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }
    [part='item-detail'] {
      flex-basis: 100%;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    [part='limit'] {
      margin: var(--lr-space-s);
      color: var(--lr-color-text-quiet);
    }
    /* The list keeps the rows in view in place itself. */
    [part~="base"]:has(.virtual-spacer) { overflow-anchor: none; }
    .virtual-spacer {
      flex: 0 0 auto;
      pointer-events: none;
    }
    @keyframes lr-task-list-spin {
      to {
        transform: rotate(360deg);
      }
    }
    /* Provider rows answer the same item hover and press tokens as the built-in items. */
    [part~='source-row'] {
      --_source-row-hover-fill: var(--lr-task-list-item-hover-bg);
      --_source-row-active-fill: var(
        --lr-task-list-item-active-bg,
        ${activeFill('var(--lr-task-list-item-hover-bg)')}
      );
    }
  `,
  forcedColorsInteractiveOutline("[part='item'][tabindex]"),
];
