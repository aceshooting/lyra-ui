import { css } from 'lit';
import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { blockHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    color: var(--lr-color-text);
    font-family: var(--lr-font);
  }
  [part='base'] {
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
    background: var(--lr-todo-list-bg, transparent);
    border: var(--lr-todo-list-border, none);
    border-radius: var(--lr-todo-list-radius, 0);
    padding: var(--lr-todo-list-padding, 0);
  }
  [part='summary'], [part='action'] {
    box-sizing: border-box;
    ${iconHitTarget}
    color: inherit;
    cursor: pointer;
    ${interactiveTransition}
    overflow-wrap: anywhere;
  }
  /* The summary keeps its list-item disclosure marker; its text centres in the target block. */
  [part='summary'] {
    align-content: center;
    padding: var(--lr-todo-list-summary-padding, var(--lr-space-xs));
    color: var(--lr-todo-list-summary-color, inherit);
    font-weight: var(--lr-todo-list-summary-font-weight, inherit);
  }
  [part='summary']:hover { background: var(--lr-todo-list-summary-hover-bg, var(--lr-color-neutral-fill-quiet)); }
  [part='summary']:active {
    background: var(
      --lr-todo-list-summary-active-bg,
      ${activeFill('var(--lr-todo-list-summary-hover-bg, var(--lr-color-neutral-fill-quiet))')}
    );
  }
  [part='action'] {
    padding: var(--lr-todo-list-action-padding, var(--lr-space-xs));
    border-radius: var(--lr-todo-list-action-radius, 0);
  }
  [part='action']:hover { background: var(--lr-todo-list-action-hover-bg, var(--lr-color-neutral-fill-quiet)); }
  [part='action']:active {
    background: var(
      --lr-todo-list-action-active-bg,
      ${activeFill('var(--lr-todo-list-action-hover-bg, var(--lr-color-neutral-fill-quiet))')}
    );
  }
  [part='summary']:focus-visible, [part='action']:focus-visible {
    ${focusRing}
  }
  [part='list'] {
    display: block;
    columns: var(--lr-todo-list-list-columns, auto);
    column-gap: var(--lr-todo-list-list-column-gap, var(--lr-space-m));
    row-gap: var(--lr-todo-list-list-gap, 0);
    list-style: none;
    margin: 0;
    padding: var(--lr-todo-list-list-padding, 0);
  }
  [part='row'] {
    break-inside: avoid;
  }
  [part='row'] + [part='row'] {
    margin-block-start: var(--lr-todo-list-list-gap, 0);
  }
  [part='action'], .item {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    text-align: start;
    font: inherit;
  }
  [part='action'] {
    font-size: var(--lr-todo-list-action-font-size, inherit);
  }
  button { background: transparent; border: none; }
  .item { padding: var(--lr-space-xs); box-sizing: border-box; }
  [part='text'] {
    flex: 1 1 var(--lr-size-8rem);
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Keep <bdi> text aligned with the row's inline-start edge (beside its icon) in RTL. */
  :host(:dir(ltr)) [part='text'] { text-align: left; }
  :host(:dir(rtl)) [part='text'] { text-align: right; }
  @container ${compactContainerQuery} {
    [part='text'] { white-space: normal; overflow-wrap: anywhere; }
  }
  [part='severity'], [part='count'] { font-size: var(--lr-font-size-sm); }
  [part='severity'] {
    --_lr-todo-list-severity-bg: var(--lr-todo-list-normal-bg, transparent);
    --_lr-todo-list-severity-color: var(--lr-todo-list-normal-color, inherit);
    padding: var(--lr-todo-list-severity-padding, 0);
    border-radius: var(--lr-todo-list-severity-radius, 0);
    font-weight: var(--lr-todo-list-severity-font-weight, inherit);
    background: var(--_lr-todo-list-severity-bg);
    color: var(--_lr-todo-list-severity-color);
  }
  [part='row']:where([data-severity='urgent']) [part='severity'] {
    --_lr-todo-list-severity-bg: var(--lr-todo-list-urgent-bg, var(--lr-color-danger-fill-quiet));
    --_lr-todo-list-severity-color: var(--lr-todo-list-urgent-color, var(--lr-color-danger-on-quiet));
  }
  [part='row']:where([data-severity='info']) [part='severity'] {
    --_lr-todo-list-severity-bg: var(--lr-todo-list-info-bg, transparent);
    --_lr-todo-list-severity-color: var(--lr-todo-list-info-color, inherit);
  }
  [part='empty'] { padding: var(--lr-space-xs); }
  [part='limit'] {
    ${noticeText}
    padding-inline: var(--lr-space-xs);
  }
  @media (forced-colors: active) {
    /* Fills are replaced by the system palette, so hover, active and the urgent badge draw system-colour edges. */
    :is([part='summary'], [part='action']):is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :is([part='summary'], [part='action']):active:not(:focus-visible) {
      outline-style: solid;
    }
    [part='row']:where([data-severity='urgent']) [part='severity'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
