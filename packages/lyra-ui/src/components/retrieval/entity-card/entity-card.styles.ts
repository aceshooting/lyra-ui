import { css, type CSSResultGroup } from 'lit';
import { limitNote, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { retrievalCardChromeStyles } from '../../../internal/retrieval-card.styles.js';

export const styles: CSSResultGroup = [
  retrievalCardChromeStyles,
  css`
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"] {
      --_lr-retrieval-card-bg: var(--lr-entity-card-bg);
      --_lr-retrieval-card-compact-padding: var(--lr-entity-card-compact-padding);
      --_lr-retrieval-card-compact-gap: var(--lr-entity-card-compact-gap);
    }
    [part='title'] {
      ${wrapGuard}
      font-size: var(--lr-font-size-m);
      font-weight: var(--lr-font-weight-semibold);
    }
    [part='properties'] {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-xs);
    }
    [part='limit'] {
      ${limitNote}
    }
    @media (forced-colors: active) {
      /* Caller category colors stay an accent in ordinary themes; under forced colors the system
         palette owns every text/background/border channel, including values that arrived as inline
         custom properties on the nested badge. */
      [part='type-badge'] {
        --lr-badge-color: var(--lr-color-text) !important;
        --lr-badge-background: var(--lr-color-surface) !important;
        --lr-badge-border: var(--lr-color-border-strong) !important;
      }
    }
  `,
];
