import { css, type CSSResultGroup } from 'lit';
import {
  activeFill,
  focusRing,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { noticeText, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { retrievalCardChromeStyles } from '../../../internal/retrieval-card.styles.js';

export const styles: CSSResultGroup = [
  retrievalCardChromeStyles,
  css`
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"] {
      --_lr-retrieval-card-bg: var(--lr-community-card-bg);
      --_lr-retrieval-card-compact-padding: var(--lr-community-card-compact-padding);
      --_lr-retrieval-card-compact-gap: var(--lr-community-card-compact-gap);
    }
    [part='title'] button {
      display: block;
      ${wrapGuard}
      ${iconHitTarget}
      padding: 0;
      border: none;
      background: transparent;
      color: var(--lr-color-text);
      font: inherit;
      font-size: var(--lr-font-size-m);
      font-weight: var(--lr-font-weight-semibold);
      text-align: start;
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='title'] button:hover {
      text-decoration: underline;
    }
    /* The label already renders in --lr-color-text, which --lr-color-mix-partner tracks, so mixing
       the *text* would move nothing; the pressed signal is a wash mixed from the button's own
       transparent background instead. */
    [part='title'] button:active {
      text-decoration: underline;
      background: ${activeFill('transparent')};
    }
    [part='title'] button:focus-visible {
      ${focusRing}
    }
    :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='title'] button {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    [part='member-count'] {
      flex: 0 0 auto;
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-sm);
    }
    [part='members'] {
      display: flex;
      flex-wrap: wrap;
      gap: var(--lr-space-xs);
    }
    [part='member'],
    [part='overflow'] {
      ${iconHitTarget}
      max-inline-size: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: var(--lr-radius-pill);
      background: transparent;
      padding: 0;
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='member']:hover,
    [part='overflow']:hover {
      background: var(--lr-color-brand-quiet);
    }
    [part='member']:active,
    [part='overflow']:active {
      background: ${activeFill('var(--lr-color-brand-quiet)')};
    }
    [part='member']:focus-visible,
    [part='overflow']:focus-visible {
      ${focusRing}
    }
    /* Forced colors replace the hover and press fills above with the system background, so a
       system-colour outline carries both states instead; a keyboard focus ring keeps precedence. */
    @media (forced-colors: active) {
      [part='member']:hover:not(:focus-visible),
      [part='overflow']:hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
      }
      [part='member']:active:not(:focus-visible),
      [part='overflow']:active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) solid Highlight;
      }
    }
    [part='limit'] {
      ${noticeText}
    }
  `,
];
