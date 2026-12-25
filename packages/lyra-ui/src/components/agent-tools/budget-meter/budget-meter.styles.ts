import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }

  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] { padding: var(--lr-space-xs); }

  :host([frame='plain']) [part='base'] {
    padding: 0;
    border: 0;
    border-radius: 0;
  }

  [part='base'] {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-budget-meter-border-color, var(--lr-color-border));
    border-radius: var(--lr-budget-meter-radius, var(--lr-radius-xs));
  }

  [part='label'] {
    margin-block: 0 var(--lr-space-s);
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }

  [part='meter'] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='track'] {
    ${blockHost}
    block-size: var(--lr-size-0-75rem);
    overflow: hidden;
    border-radius: var(--lr-budget-meter-radius, var(--lr-radius-xs));
    background: var(--lr-budget-meter-track-bg, var(--lr-color-surface-raised));
  }

  [part='fill'] {
    box-sizing: border-box;
    display: block;
    max-inline-size: 100%;
    block-size: 100%;
    border-radius: inherit;
    background: var(--lr-budget-meter-fill, var(--lr-color-brand));
  }

  [part='fill']:where([data-warning]) {
    background: var(--lr-budget-meter-warning-color, var(--lr-color-warning));
  }

  [part='fill']:where([data-reached]) {
    background: var(--lr-budget-meter-reached-color, var(--lr-color-warning));
  }

  [part='fill']:where([data-exceeded]) {
    background: var(--lr-budget-meter-exceeded-fill, var(--lr-color-danger));
  }

  [part='percent'],
  [part='value'],
  [part='unavailable'],
  [part='warning'],
  [part='reached'],
  [part='exceeded'] {
    display: block;
    max-inline-size: 100%;
    margin-block: var(--lr-space-xs) 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  [part='value'] {
    color: var(--lr-budget-meter-value-color, var(--lr-color-text-quiet));
  }

  [part='warning'] {
    color: var(--lr-budget-meter-warning-color, var(--lr-color-warning));
  }

  [part='reached'] {
    color: var(--lr-budget-meter-reached-color, var(--lr-color-warning));
  }

  [part='exceeded'] {
    color: var(--lr-color-danger);
  }

  @media (forced-colors: active) {
    [part='track'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='fill'] {
      forced-color-adjust: none;
      background-color: Highlight;
    }
  }
`;
