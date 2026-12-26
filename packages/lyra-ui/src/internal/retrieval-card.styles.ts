import { css } from 'lit';
import { blockHost, plainFrameBase } from './layout-fragments.styles.js';

/**
 * Shared Constructable Stylesheet for GraphRAG retrieval cards (`lr-community-card` and
 * `lr-entity-card`). Covers the outer card surface, dense compact density tier, `frame="plain"`
 * chrome escape, header/title/actions row layout, and secondary prose styling.
 *
 * Each adopting card maps its own component-scoped background and compact spacing tokens onto
 * `--_lr-retrieval-card-bg`, `--_lr-retrieval-card-compact-padding`, and
 * `--_lr-retrieval-card-compact-gap` on `:host` without declaring public token names locally.
 */
export const retrievalCardChromeStyles = css`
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
    background: var(--_lr-retrieval-card-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    min-inline-size: 0;
    block-size: 100%;
  }
  /* Kept ahead of frame="plain" below: equal specificity, so plain wins on a compact plain card. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] {
    padding: var(--_lr-retrieval-card-compact-padding, var(--lr-space-s));
    gap: var(--_lr-retrieval-card-compact-gap, var(--lr-space-xs));
  }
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
    min-inline-size: 0;
  }
  [part='actions'] {
    flex: 0 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
  }
  [part='summary'],
  [part='description'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
`;
