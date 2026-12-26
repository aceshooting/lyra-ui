import { css } from 'lit';
import { forcedColorsInteractiveOutline } from './forced-colors.styles.js';
import {
  activeFill,
  focusRingInsetOffset,
  interactiveTransition,
} from './interactive-control.styles.js';
import { plainFrameSurface } from './layout-fragments.styles.js';

/**
 * Shared Constructable Stylesheet for collapsible disclosure cards (`lr-activity-feed`,
 * `lr-task-list`, `lr-thinking-panel`). Covers the outer frame, `frame="plain"` escape, compact
 * header tier, disclosure header button states, inset focus rings, and body divider.
 *
 * Adopting stylesheets map their component-scoped tokens onto `--_lr-panel-*` on `:host` without
 * declaring public token names locally.
 */
export const disclosurePanelChromeStyles = css`
  :host {
    display: block;
  }
  [part='base'] {
    border: var(--lr-border-width-thin) solid var(--_lr-panel-border-color, var(--lr-color-border));
    border-radius: var(--_lr-panel-radius, var(--lr-radius));
    background: var(--_lr-panel-bg, var(--lr-color-surface));
    overflow: hidden;
  }
  :host([frame='plain']) [part='base'] {
    ${plainFrameSurface}
  }
  [part='header'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    padding: var(--lr-space-s) var(--lr-space-m);
    border: none;
    background: none;
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='header'] {
    padding: var(--_lr-panel-compact-header-padding, var(--lr-space-2xs) var(--lr-space-s));
    gap: var(--_lr-panel-compact-header-gap, var(--lr-space-2xs));
    font-size: var(--_lr-panel-compact-header-font-size, inherit);
  }
  button[part='header'] {
    cursor: pointer;
    ${interactiveTransition}
  }
  :where(button[part='header']):hover {
    background: var(--_lr-panel-header-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  :where(button[part='header']):active {
    background: var(
      --_lr-panel-header-active-bg,
      ${activeFill('var(--_lr-panel-header-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-color-text);
  }
  button[part='header']:is(:hover, :active) :is([part='summary'], [part='duration']) {
    color: inherit;
  }
  button[part='header']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='body'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    border-block-start: var(--lr-border-width-thin) solid
      var(--_lr-panel-border-color, var(--lr-color-border));
  }
  [part='body']:focus-visible {
    ${focusRingInsetOffset}
  }
  ${forcedColorsInteractiveOutline("button[part='header']:not(:disabled)")}
`;
