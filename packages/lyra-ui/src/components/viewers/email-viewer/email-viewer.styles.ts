import { css, type CSSResultGroup } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { viewerEmptyNoteStyles } from '../viewer-frame.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    /* Lets wide content scroll inside a narrower flex row or grid track instead of widening it. */
    min-inline-size: 0;
  }
  [part="headers"] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--lr-space-2xs) var(--lr-space-s);
    padding: var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    font-size: var(--lr-font-size-md-sm);
  }
  [part="headers"] > [part$="-label"] {
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-semibold);
    text-align: end;
  }
  /* Every header VALUE holds caller-supplied text that is routinely one unbreakable token -- an
     email address has no spaces, nor a long RFC-822 date -- so each needs overflow-wrap: anywhere
     to shrink inside a narrow host. Without it the grid's min-content floor is the widest address,
     pushing [part='base'] past its allocation however narrow the host gets: the labels column is
     auto-sized and the value column minmax(0, 1fr), so only the value's wrapping relieves it.
     Values only -- the *-label parts are short localized words in the auto-sized column. */
  [part="from"],
  [part="to"],
  [part="date"] {
    overflow-wrap: anywhere;
  }
  [part="subject"] {
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  [part="body"] {
    overflow: auto;
    max-block-size: var(--lr-email-viewer-max-height, none);
    padding: var(--lr-space-m);
  }
  [part="body-html"],
  [part="body-text"] {
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-normal);
  }
  [part="body-html"] {
    contain: paint;
    overflow-x: auto;
    overflow-wrap: anywhere;
  }
  [part="body-html"] img {
    max-inline-size: 100%;
    block-size: auto;
  }
  /* A folded quote resets margins and wraps like the body; only the plain-text forms keep their
     line breaks, since an HTML quote block holds markup whose source whitespace must collapse. */
  [part="body-text"],
  [part="quoted"] {
    margin: 0;
    overflow-wrap: anywhere;
  }
  pre[part="body-text"],
  pre[part="quoted"] {
    white-space: pre-wrap;
  }
  [part="attachments"] {
    padding: var(--lr-space-m);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="attachments-label"] {
    display: block;
    margin-block-end: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-xs);
    text-transform: uppercase;
  }
  [part="attachments-limit"] {
    margin: var(--lr-space-xs) 0 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  [part="attachment-list"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [part="attachment-item"] {
    display: flex;
    min-inline-size: 0;
  }
  /* A full-width row: the inline floor stays 0 so a long name can shrink and ellipsize, and the
     block axis keeps the shared --lr-icon-button-size hit-area floor. */
  [part="attachment-button"] {
    display: flex;
    flex: 1;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    border-radius: var(--lr-radius);
    background: var(--lr-email-viewer-action-bg, var(--lr-color-brand-quiet));
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="attachment-button"]:hover {
    background: var(--lr-email-viewer-action-hover-bg, ${hoverFill('var(--lr-email-viewer-action-bg, var(--lr-color-brand-quiet))')});
  }
  [part="attachment-button"]:active {
    background: var(--lr-email-viewer-action-active-bg, ${activeFill('var(--lr-email-viewer-action-hover-bg, var(--lr-email-viewer-action-bg, var(--lr-color-brand-quiet)))')});
  }
  [part="attachment-button"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="attachment-name"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="attachment-size"] {
    flex: none;
  }
  [part="quote-toggle"] {
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-block-start: var(--lr-space-xs);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-email-viewer-action-bg, var(--lr-color-surface));
    color: var(--lr-color-brand);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="quote-toggle"]:hover {
    background: var(--lr-email-viewer-action-hover-bg, var(--lr-color-brand-quiet));
  }
  [part="quote-toggle"]:active {
    background: var(--lr-email-viewer-action-active-bg, ${activeFill('var(--lr-email-viewer-action-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part="quote-toggle"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="quoted"] {
    margin-block-start: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
  }
  @media (forced-colors: active) {
    [part="attachment-button"] {
      border: var(--lr-border-width-thin) solid ButtonBorder;
    }
  }
  ${forcedColorsInteractiveOutline('[part="attachment-button"], [part="quote-toggle"]')}
`,
  viewerEmptyNoteStyles,
];
