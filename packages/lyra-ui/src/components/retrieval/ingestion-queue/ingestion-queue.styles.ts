import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
    --_lr-ingestion-queue-max-height: none;
  }
  [part="base"] {
    display: block;
    min-inline-size: 0;
  }
  /* Not the virtual list, which carries the same part and scrolls by itself. */
  div[part="list"] {
    display: flex;
    flex-direction: column;
    max-block-size: var(
      --lr-ingestion-queue-max-height,
      var(--_lr-ingestion-queue-max-height)
    );
    overflow-y: auto;
    overflow-x: clip;
  }
  /* NOT derived from --lr-ingestion-queue-max-height, whose default is the keyword 'none' -- valid
     for [part='list']'s max-block-size above, not for a length-only custom property. Chaining
     var(--lr-ingestion-queue-max-height, var(--lr-size-24rem)) would let 'none' win
     unconditionally: a var() fallback applies only when the property is unset, not when its value
     is invalid here. --lr-virtual-list-height would then be literally 'none', an invalid
     block-size resolving to 'auto' -- the one sizing lr-virtual-list's windowing math cannot
     tolerate, since viewport height would depend on rendered row height and the rows on viewport
     height, a circular layout dependency surfacing as a real "ResizeObserver loop completed with
     undelivered notifications" browser error, not test flakiness. A fixed token default,
     independent of the non-virtualized list's own cap, matches <lr-dataset-viewer>. */
  lr-virtual-list {
    display: block;
    --lr-virtual-list-height: var(--lr-size-24rem);
  }
  /* [part='item'] and its descendants below also target lr-virtual-list::part(x): above
     virtualize-at, itemTemplate() is <lr-virtual-list>'s .renderItem, so Lit commits that content
     inside virtual-list's own shadow root, not this component's, where a plain [part=] selector
     can never reach. lr-virtual-list::part(x) hops that one boundary, as
     <lr-dataset-viewer>/<lr-terminal> do for their virtualized rows. */
  [part="item"],
  lr-virtual-list::part(item) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="item-header"],
  lr-virtual-list::part(item-header) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
  }
  [part="item-name"],
  lr-virtual-list::part(item-name) {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text);
  }
  [part="item-progress"],
  lr-virtual-list::part(item-progress) {
    display: block;
  }
  [part='item-stage'],
  lr-virtual-list::part(item-stage) {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="item-meta"],
  lr-virtual-list::part(item-meta) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  /* Each meta fragment (chunk count, embedding status, attempt count) interpolates a
     locale-formatted number into fixed words, so each resolves from its own first strong character
     and the digits stay in reading order instead of bidi-reordering against the page's direction
     -- matching toast-item.styles.ts's [part="content"] rule. */
  [part="item-chunk-count"],
  lr-virtual-list::part(item-chunk-count),
  [part="item-embedding-status"],
  lr-virtual-list::part(item-embedding-status),
  [part="item-attempts"],
  lr-virtual-list::part(item-attempts) {
    unicode-bidi: plaintext;
  }
  [part="item-error"],
  lr-virtual-list::part(item-error) {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part="item-actions"],
  lr-virtual-list::part(item-actions) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
  }
  [part="source-retry"],
  [part="retry-button"],
  lr-virtual-list::part(retry-button),
  [part="cancel-button"],
  lr-virtual-list::part(cancel-button),
  [part='item-action-button'],
  lr-virtual-list::part(item-action-button) {
    /* On the parts, so that a token set with ::part() on one of them applies. */
    --_lr-ingestion-queue-action-hover: var(--lr-ingestion-queue-action-hover-color, var(--lr-color-brand));
    --_lr-ingestion-queue-cancel-hover: var(--lr-ingestion-queue-cancel-hover-color, var(--lr-color-danger));
    display: inline-flex;
    align-items: center;
    gap: var(--lr-size-0-35em);
    ${iconHitTarget}
    padding: var(--lr-size-0-25rem) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    cursor: pointer;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  [part="source-retry"]:hover:where(:not(:disabled)),
  [part="retry-button"]:hover:where(:not(:disabled)),
  lr-virtual-list::part(retry-button):hover:not(:disabled),
  [part='item-action-button']:hover:where(:not(:disabled)),
  lr-virtual-list::part(item-action-button):hover:not(:disabled) {
    border-color: var(--_lr-ingestion-queue-action-hover);
    color: var(--_lr-ingestion-queue-action-hover);
  }
  /* Pressed keeps the hover's retinted border and label and adds the fill the hover has none of --
     the button's own --lr-color-surface base mixed toward --lr-color-mix-partner. */
  [part="source-retry"]:active:where(:not(:disabled)),
  [part="retry-button"]:active:where(:not(:disabled)),
  lr-virtual-list::part(retry-button):active:not(:disabled),
  [part='item-action-button']:active:where(:not(:disabled)),
  lr-virtual-list::part(item-action-button):active:not(:disabled) {
    border-color: var(--_lr-ingestion-queue-action-hover);
    color: var(--_lr-ingestion-queue-action-hover);
    background: var(--lr-ingestion-queue-action-active-bg, ${activeFill('var(--lr-color-surface)')});
  }
  [part="cancel-button"]:hover:where(:not(:disabled)),
  lr-virtual-list::part(cancel-button):hover:not(:disabled) {
    border-color: var(--_lr-ingestion-queue-cancel-hover);
    color: var(--_lr-ingestion-queue-cancel-hover);
  }
  [part="cancel-button"]:active:where(:not(:disabled)),
  lr-virtual-list::part(cancel-button):active:not(:disabled) {
    border-color: var(--_lr-ingestion-queue-cancel-hover);
    color: var(--_lr-ingestion-queue-cancel-hover);
    background: var(--lr-ingestion-queue-cancel-active-bg, ${activeFill('var(--lr-color-surface)')});
  }
  [part="source-retry"]:focus-visible,
  [part="retry-button"]:focus-visible,
  lr-virtual-list::part(retry-button):focus-visible,
  [part="cancel-button"]:focus-visible,
  lr-virtual-list::part(cancel-button):focus-visible,
  [part='item-action-button']:focus-visible,
  lr-virtual-list::part(item-action-button):focus-visible {
    ${focusRing}
  }
  [part='retry-button']:disabled,
  [part='cancel-button']:disabled,
  [part='item-action-button']:disabled,
  lr-virtual-list::part(retry-button):disabled,
  lr-virtual-list::part(cancel-button):disabled,
  lr-virtual-list::part(item-action-button):disabled {
    ${disabledControl}
  }
  [part='source-pagination'] {
    display: block;
    margin-block-start: var(--lr-space-s);
  }
  [part='source-status'],
  [part='limit'],
  [part='item-action-limit'],
  lr-virtual-list::part(item-action-limit) {
    margin: 0;
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  ${forcedColorsInteractiveOutline(
    "[part='source-retry']:not(:disabled), [part='retry-button']:not(:disabled), lr-virtual-list::part(retry-button):not(:disabled), [part='cancel-button']:not(:disabled), lr-virtual-list::part(cancel-button):not(:disabled), [part='item-action-button']:not(:disabled), lr-virtual-list::part(item-action-button):not(:disabled)",
  )}
  @media (forced-colors: active) {
    [part='source-retry']:disabled,
    [part='retry-button']:disabled,
    [part='cancel-button']:disabled,
    [part='item-action-button']:disabled,
    lr-virtual-list::part(retry-button):disabled,
    lr-virtual-list::part(cancel-button):disabled,
    lr-virtual-list::part(item-action-button):disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;
