import { css } from 'lit';
import { focusRing } from '../../../internal/interactive-control.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host { display: block; color: var(--lr-color-text); font-family: var(--lr-font); }
  [part='base'] {
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
  }
  [part='summary'], [part='action'] {
    box-sizing: border-box;
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size);
    padding: var(--lr-space-xs);
    color: inherit;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
    overflow-wrap: anywhere;
  }
  [part='summary']:hover, [part='action']:hover { background: var(--lr-color-neutral-fill-quiet); }
  [part='summary']:active, [part='action']:active { background: var(--lr-color-neutral-fill-normal); }
  @media (prefers-reduced-motion: reduce) {
    [part='summary'], [part='action'] { transition: none; }
  }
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
  @container ${compactContainerQuery} {
    [part='text'] { white-space: normal; overflow-wrap: anywhere; }
  }
  [part='severity'], [part='count'] { font-size: var(--lr-font-size-sm); }
  [part='row']:where([data-severity='urgent']) [part='severity'] {
    background: var(--lr-color-danger-fill-quiet);
    color: var(--lr-color-danger-on-quiet);
  }
  [part='empty'] { padding: var(--lr-space-xs); }
`;
