import { css } from 'lit';
import { focusRing } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    flex: none;
    position: relative;
    inline-size: var(--lr-transcript-minimap-inline-size, var(--lr-size-1-5rem));
    min-block-size: var(--lr-size-4rem);
  }
  @media (pointer: coarse) {
    :host(:not([show-on-touch])) {
      display: none;
    }
  }
  [part='base'] {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  [part~='tick'] {
    display: flex;
    flex: 0 1 var(--lr-size-0-75rem);
    align-items: center;
    justify-content: flex-end;
    min-block-size: 0;
    inline-size: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  :host([placement='start']) [part~='tick'] {
    justify-content: flex-start;
  }
  [part~='mark'] {
    display: block;
    inline-size: 40%;
    block-size: var(--lr-transcript-minimap-mark-size, var(--lr-border-width-medium));
    border-radius: var(--lr-radius-pill);
    background: var(--lr-transcript-minimap-mark-color, var(--lr-color-border));
    transition:
      inline-size var(--lr-transition-fast),
      background-color var(--lr-transition-fast);
  }
  [part~='mark-user'] {
    inline-size: 60%;
  }
  [part~='mark-system'] {
    inline-size: 25%;
  }
  [part~='mark-in-view'] {
    background: var(--lr-transcript-minimap-in-view-color, var(--lr-color-brand));
  }
  [part~='tick']:hover [part~='mark'],
  [part~='tick']:focus-visible [part~='mark'] {
    inline-size: var(--lr-transcript-minimap-hover-inline-size, 100%);
  }
  [part~='tick']:active [part~='mark'] {
    block-size: calc(var(--lr-transcript-minimap-mark-size, var(--lr-border-width-medium)) * 2);
  }
  [part~='tick']:focus-visible {
    ${focusRing}
  }
  @media (forced-colors: active) {
    [part~='mark'] {
      background: CanvasText;
    }
    [part~='mark-in-view'] {
      forced-color-adjust: none;
      background: Highlight;
    }
  }
  [part='preview'] {
    display: grid;
    gap: var(--lr-space-2xs);
    text-align: start;
  }
  [part='preview-title'] {
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  [part='preview-range'] {
    font-variant-numeric: tabular-nums;
  }
  [part='preview-snippet'] {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
`;
