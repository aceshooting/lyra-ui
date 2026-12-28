import { activeFill, focusRingShorthand, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    max-inline-size: 100%;
    vertical-align: middle;
    --_lr-avatar-group-avatar-size: var(--lr-size-3rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-6px);
    --_lr-avatar-group-ring-color: var(--lr-color-surface);
    --_lr-avatar-group-ring-width: var(--lr-border-width-medium);
    /* A fill role, not the border token, matching lr-avatar's neutral disc. */
    --_lr-avatar-group-badge-bg: var(--lr-color-neutral-fill-quiet);
    --_lr-avatar-group-badge-color: var(--lr-color-text);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-m);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="overflow-badge"],
  [part~="overflow-badge-visual"] {
    --_lr-ag-size: var(--lr-avatar-group-avatar-size, var(--_lr-avatar-group-avatar-size));
    --_lr-ag-overlap: var(--lr-avatar-group-overlap, var(--_lr-avatar-group-overlap));
    --_lr-ag-ring-color: var(--lr-avatar-group-ring-color, var(--_lr-avatar-group-ring-color));
    --_lr-ag-ring-width: var(--lr-avatar-group-ring-width, var(--_lr-avatar-group-ring-width));
    --_lr-ag-badge-bg: var(--lr-avatar-group-badge-bg, var(--_lr-avatar-group-badge-bg));
    --_lr-ag-hover-ring: var(--lr-avatar-group-badge-hover-ring-color, var(--lr-color-brand));
  }

  :host([size='2xs']) {
    --_lr-avatar-group-avatar-size: var(--lr-size-1-5rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-4px);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-xs);
  }
  :host([size='xs']) {
    --_lr-avatar-group-avatar-size: var(--lr-size-2rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-4px);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-sm);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-avatar-group-avatar-size: var(--lr-size-2-5rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-4px);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-md-sm);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-avatar-group-avatar-size: var(--lr-size-4rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-8px);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-lg);
  }
  :host([size='xl']) {
    --_lr-avatar-group-avatar-size: var(--lr-size-5rem);
    --_lr-avatar-group-overlap: var(--lr-size-neg-8px);
    --_lr-avatar-group-badge-font-size: var(--lr-font-size-xl);
  }

  :host([variant='brand']) {
    --_lr-avatar-group-badge-bg: var(--lr-color-brand-quiet);
    --_lr-avatar-group-badge-color: var(--lr-color-brand);
  }
  :host([variant='success']) {
    --_lr-avatar-group-badge-bg: var(--lr-color-success-quiet);
    --_lr-avatar-group-badge-color: var(--lr-color-success);
  }
  :host([variant='warning']) {
    --_lr-avatar-group-badge-bg: var(--lr-color-warning-quiet);
    --_lr-avatar-group-badge-color: var(--lr-color-warning);
  }
  :host([variant='danger']) {
    --_lr-avatar-group-badge-bg: var(--lr-color-danger-quiet);
    --_lr-avatar-group-badge-color: var(--lr-color-danger);
  }

  [part='base'] {
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  ::slotted(lr-avatar) {
    margin-inline-start: var(--_lr-ag-overlap);
    border-radius: var(--lr-avatar-group-radius, var(--lr-radius-pill));
    box-shadow: 0 0 0
      var(--_lr-ag-ring-width)
      var(--_lr-ag-ring-color);
  }
  ::slotted(lr-avatar[data-lr-avatar-group-first]) {
    margin-inline-start: 0;
  }
  ::slotted(lr-avatar[data-lr-avatar-group-hidden]) {
    display: none !important;
  }
  ::slotted(lr-avatar[shape='square']) {
    border-radius: var(--lr-avatar-group-radius, 0);
  }
  ::slotted(lr-avatar[shape='rounded']) {
    border-radius: var(--lr-avatar-group-radius, var(--lr-radius));
  }

  [part='overflow-badge'] {
    display: inline-flex;
    /* auto, not a fixed basis: the box must float up to contain overflow-badge-visual when
       --lr-avatar-group-avatar-size exceeds --lr-icon-button-size (tier 's' and up) --
       min-inline-size/min-block-size below are the WCAG 2.5.8 floor, never a cap. */
    flex: 0 0 auto;
    align-items: center;
    justify-content: flex-start;
    ${iconHitTarget}
    /* On the button, not the disc, so the focus ring encloses the whole disc. */
    margin: 0;
    margin-inline-start: var(--_lr-ag-overlap);
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: outline-color var(--lr-transition-fast);
  }
  [part='overflow-badge-visual'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    inline-size: var(--_lr-ag-size);
    block-size: var(--_lr-ag-size);
    border-radius: var(--lr-avatar-group-radius, var(--lr-radius-pill));
    box-shadow: 0 0 0
      var(--_lr-ag-ring-width)
      var(--_lr-ag-ring-color);
    background: var(--_lr-ag-badge-bg);
    color: var(--lr-avatar-group-badge-color, var(--_lr-avatar-group-badge-color));
    font-size: var(--lr-avatar-group-badge-font-size, var(--_lr-avatar-group-badge-font-size));
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-snug);
    transition:
      background-color var(--lr-transition-fast),
      box-shadow var(--lr-transition-fast);
  }
  [part='overflow-badge'][data-first-visible] {
    margin-inline-start: 0;
  }
  :host([shape='square']) [part='overflow-badge-visual'] {
    border-radius: var(--lr-avatar-group-radius, 0);
  }
  :host([shape='rounded']) [part='overflow-badge-visual'] {
    border-radius: var(--lr-avatar-group-radius, var(--lr-radius));
  }
  [part='overflow-badge']:hover [part='overflow-badge-visual'] {
    box-shadow: 0 0 0
      var(--_lr-ag-ring-width)
      var(--_lr-ag-hover-ring);
  }
  [part='overflow-badge']:active [part='overflow-badge-visual'] {
    box-shadow: 0 0 0
      var(--_lr-ag-ring-width)
      var(--_lr-ag-hover-ring);
    background: ${activeFill('var(--_lr-ag-badge-bg)')};
  }
  [part='overflow-badge']:focus-visible {
    ${focusRingShorthand}
  }

  /* Forced colors drops box-shadow, so the ring is not restated here: the outline separates
     overlapping avatars and the border bounds the badge. */
  @media (forced-colors: active) {
    ::slotted(lr-avatar) {
      outline: var(--lr-border-width-medium) solid Canvas;
    }
    [part='overflow-badge-visual'] {
      border: var(--lr-border-width-medium) solid CanvasText;
      background: Canvas;
      color: CanvasText;
      forced-color-adjust: auto;
    }
    [part='overflow-badge']:hover [part='overflow-badge-visual'] {
      border-color: Highlight;
    }
    /* The pressed fill is a forced-away author colour, so pressing fills with the system highlight. */
    [part='overflow-badge']:active [part='overflow-badge-visual'] {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
    }
    [part='overflow-badge']:focus-visible {
      outline-color: Highlight;
    }
  }
`;
