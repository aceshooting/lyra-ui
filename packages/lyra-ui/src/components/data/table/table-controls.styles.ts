import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disclosureChevron,
  focusRing,
  focusRingInsetOffset,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';

/**
 * Optional disclosure and footer-action styles for `<lr-table>` (row expansion, priority column
 * reveal toggle, and load-more button), adopted on demand when any of those features activates.
 */
export const tableControlsStyles = css`
  :where([part='row-expand-toggle'], [part='more-button'], [part='reveal-columns-button']) {
    transition: var(--lr-transition-interactive);
    transition-property: background-color;
  }
  @media (forced-colors: active) {
    :where([part='row-expand-toggle'], [part='more-button'], [part='reveal-columns-button']) {
      transition: none;
    }
  }
  [part='expand-toggle-cell'] {
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    text-align: center;
  }
  [part='row-expand-toggle'] {
    display: inline-flex;
    font: inherit;
    border: none;
    background: none;
    padding: var(--lr-space-xs);
    cursor: pointer;
    color: inherit;
    ${iconHitTarget}
    ${iconCentring}
  }
  [part='row-expand-toggle']:hover {
    background: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='row-expand-toggle']:active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='row-expand-toggle']:focus-visible {
    ${focusRing}
  }
  ${disclosureChevron({
    glyph: "[part='row-expand-icon']",
    expanded: "[part='row-expand-toggle'][aria-expanded='true'] [part='row-expand-icon']",
    collapsedRtl: ":host(:dir(rtl)) [part='row-expand-toggle']:not([aria-expanded='true']) [part='row-expand-icon']",
  })}
  [part='row-expand-icon'] svg {
    display: block;
  }
  [part='expanded-row'] [part='expanded-cell'] {
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-table-cell-border-color, var(--lr-color-border-subtle));
    background: var(--lr-table-expanded-cell-bg, var(--lr-table-surface, var(--lr-color-surface)));
  }
  [part='more-button'],
  [part='reveal-columns-button'] {
    display: block;
    inline-size: 100%;
    padding: var(--lr-space-s);
    border: none;
    background: none;
    color: var(--lr-color-brand);
    font: inherit;
    cursor: pointer;
    min-block-size: var(--lr-table-reveal-columns-min-size, 0);
    min-inline-size: var(--lr-table-reveal-columns-min-size, 0);
    border-block-start: var(--_lr-table-row-action-border);
  }
  [part='more-button'] {
    background: var(--lr-table-more-button-bg, none);
    --_lr-table-row-action-hover-bg: var(--lr-table-more-button-hover-bg, var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet)));
    --_lr-table-row-action-border: var(--lr-table-more-button-border, var(--lr-border-width-thin) solid var(--lr-color-border));
  }
  [part='reveal-columns-button'] {
    background: var(--lr-table-reveal-columns-bg, none);
    --_lr-table-row-action-hover-bg: var(--lr-table-reveal-columns-hover-bg, var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet)));
    --_lr-table-row-action-border: var(--lr-table-reveal-columns-border, var(--lr-border-width-thin) solid var(--lr-color-border));
  }
  [part='more-button']:hover:where(:not([aria-disabled='true'])),
  [part='reveal-columns-button']:hover {
    background: var(--_lr-table-row-action-hover-bg);
  }
  [part='more-button']:active:where(:not([aria-disabled='true'])),
  [part='reveal-columns-button']:active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--_lr-table-row-action-hover-bg)')});
  }
  [part='more-button']:focus-visible,
  [part='reveal-columns-button']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='more-button']:where([aria-disabled='true']) {
    cursor: progress;
  }
  ${forcedColorsInteractiveOutline("[part='row-expand-toggle'], [part='more-button']:not([aria-disabled='true']), [part='reveal-columns-button']")}
`;
