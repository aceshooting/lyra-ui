import { css } from 'lit';
import { focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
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
  }
  [part='summary'], [part='action'] {
    box-sizing: border-box;
    ${iconHitTarget}
    padding: var(--lr-space-xs);
    color: inherit;
    cursor: pointer;
    ${interactiveTransition}
    overflow-wrap: anywhere;
  }
  /* The summary keeps its list-item disclosure marker; its text centres in the target block. */
  [part='summary'] { align-content: center; }
  [part='summary']:hover, [part='action']:hover { background: var(--lr-color-neutral-fill-quiet); }
  [part='summary']:active, [part='action']:active { background: var(--lr-color-neutral-fill-normal); }
  [part='summary']:focus-visible, [part='action']:focus-visible {
    ${focusRing}
  }
  [part='list'] { list-style: none; margin: 0; padding: 0; }
  [part='action'], .item {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    text-align: start;
    font: inherit;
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
  [part='row']:where([data-severity='urgent']) [part='severity'] {
    background: var(--lr-color-danger-fill-quiet);
    color: var(--lr-color-danger-on-quiet);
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
