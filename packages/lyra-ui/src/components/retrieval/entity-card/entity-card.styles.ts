import { css } from 'lit';
import { blockHost, limitNote, wrapGuard, plainFrameBase } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    padding: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    /* The RESTING frame's own hook, alongside the dense size tier's existing padding/gap levers --
       the default tier every dossier list actually renders was the only one with no card-specific
       override, so retinting one themed list meant a ::part(base) rule or an app-wide
       --lr-color-surface change. frame='plain' still wins below: it opts out of chrome entirely. */
    background: var(--lr-entity-card-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    min-inline-size: 0;
    /* Fill a CSS-Grid/flex-stretched host (default align-items: stretch), matching a taller
       sibling tile (e.g. lr-entity-dossier's confidence lr-stat) instead of leaving blank space
       below this card's own border. */
    block-size: 100%;
    box-sizing: border-box;
  }
  /* Density escape -- same convention as the sibling lr-community-card's dense size tier.
     Values sit behind inline var() fallbacks, not a :host declaration that every instance
     re-declares and so shadows any ancestor value; the fallbacks are the pre-existing values, so an
     unset card renders unchanged. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] {
    padding: var(--lr-entity-card-compact-padding, var(--lr-space-s));
    gap: var(--lr-entity-card-compact-gap, var(--lr-space-xs));
  }
  /* MUST stay after the dense size rule: both are :host([x]) [part='base'], equal specificity, so
     source order alone decides which padding/gap wins on a card that is both. plain is the stronger
     statement ("no chrome at all") and goes last. The header's focus button and type badge draw
     their own chrome and stay visible either way. */
  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
  }
  [part='header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  [part='title'] {
    flex: 1 1 auto;
    ${wrapGuard}
    font-size: var(--lr-font-size-m);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='description'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='properties'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
  }
  [part='limit'] {
    ${limitNote}
  }
  [part='actions'] {
    flex: 0 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
  }
  [part='actions'][hidden] {
    display: none;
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
`;
