import { blockHost, limitNote, plainFrameSurface, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-l);
  }
  /* The root takes programmatic focus when a controlled replacement removes every row. */
  [part='base']:focus-visible {
    ${focusRing}
  }
  [part='section'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='section-header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
  }
  [part='heading'] {
    ${wrapGuard}
    margin: 0;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='section-empty'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='item'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    background: var(--lr-color-surface);
  }
  [part='item']:focus-visible {
    ${focusRing}
  }
  [part='item-row'] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part='item-text'] {
    flex: 1 1 auto;
    min-inline-size: var(--lr-size-6ch);
    margin: 0;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='confidence'] {
    flex: 0 0 auto;
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
  }
  [part='confidence'][data-tone='success'] {
    color: var(--lr-memory-panel-confidence-success-color, var(--lr-color-success));
  }
  [part='confidence'][data-tone='warning'] {
    color: var(--lr-memory-panel-confidence-warning-color, var(--lr-color-warning));
  }
  [part='confidence'][data-tone='danger'] {
    color: var(--lr-memory-panel-confidence-danger-color, var(--lr-color-danger));
  }
  [part='expand-toggle'] {
    align-self: flex-start;
    box-sizing: border-box;
    ${iconHitTarget}
    padding: 0;
    border: none;
    background: transparent;
    color: var(--lr-color-brand);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='expand-toggle']:focus-visible {
    ${focusRing}
  }
  [part='expand-toggle']:hover {
    text-decoration: underline;
    background: var(--lr-memory-panel-expand-toggle-hover-bg, transparent);
  }
  [part='expand-toggle']:active {
    text-decoration: underline;
    background: var(--lr-memory-panel-expand-toggle-active-bg, ${activeFill('var(--lr-memory-panel-expand-toggle-hover-bg, transparent)')});
  }
  [part='item-body'] {
    padding-block-start: var(--lr-space-xs);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='item-body'][hidden] {
    display: none;
  }
  [part='item-actions'] {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
  }
  [part='item-actions'] lr-confirm-bar {
    inline-size: 100%;
  }
  [part='add-button'],
  [part='remove-button'],
  [part='forget-all-button'] {
    box-sizing: border-box;
    ${iconHitTarget}
    padding-inline: var(--lr-space-s);
    padding-block: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='add-button']:focus-visible,
  [part='remove-button']:focus-visible,
  [part='forget-all-button']:focus-visible {
    ${focusRing}
  }
  [part='add-button']:hover,
  [part='remove-button']:hover,
  [part='forget-all-button']:hover {
    background: var(--lr-memory-panel-button-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='add-button']:active,
  [part='remove-button']:active,
  [part='forget-all-button']:active {
    background: var(--lr-memory-panel-button-active-bg, ${activeFill('var(--lr-memory-panel-button-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='forget-all-button'] {
    color: var(--lr-color-danger);
    border-color: var(--lr-color-danger);
  }
  [part='limit'] {
    ${limitNote}
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='item'] {
    padding: var(--lr-space-xs);
  }
  :host([frame='plain']) [part='item'] {
    ${plainFrameSurface}
  }
  /* Forced colours replace the hover and pressed fills with the system background, so pointer
     feedback on the panel's buttons becomes a system outline the focus ring still outranks. */
  @media (forced-colors: active) {
    :is([part='add-button'], [part='remove-button'], [part='forget-all-button'], [part='expand-toggle']):is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
