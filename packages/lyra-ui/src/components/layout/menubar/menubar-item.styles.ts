import { css } from 'lit';
import { activeFill, disabledControl, focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    outline: none;
    border-radius: var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius)));
  }
  [part='base'] {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    min-inline-size: var(--lr-size-24px);
    min-block-size: max(
      calc(
        var(--lr-form-control-height, var(--lr-icon-button-size))
          - 2 * var(--lr-form-control-padding-block, var(--lr-space-xs))
          - 2 * var(--lr-border-width-thin)
      ),
      var(--lr-size-24px)
    );
    padding-block: 0;
    padding-inline: var(--lr-form-control-padding-inline, var(--lr-space-m));
    border-radius: var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius)));
    font-size: var(--lr-form-control-font-size, var(--lr-theme-form-control-font-size, var(--lr-font-size-m)));
    font-weight: var(--lr-font-weight-medium);
    line-height: var(--lr-line-height-none);
    color: var(--lr-color-text);
    cursor: pointer;
    user-select: none;
    white-space: nowrap;
    ${interactiveTransition}
  }
  @media (hover: none), (pointer: coarse) {
    [part='base'] {
      min-inline-size: var(--_lr-touch-target-min, var(--lr-icon-button-size));
      min-block-size: max(
        calc(
          var(--lr-form-control-height, var(--lr-icon-button-size))
            - 2 * var(--lr-form-control-padding-block, var(--lr-space-xs))
            - 2 * var(--lr-border-width-thin)
        ),
        var(--_lr-touch-target-min, var(--lr-icon-button-size))
      );
    }
  }
  [part='label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  :host(:where(:hover:not([disabled]))) [part='base'],
  :host(:where(:focus-visible:not([disabled]))) [part='base'],
  :host(:where([aria-expanded='true'])) [part='base'] {
    background: var(--lr-menubar-item-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-menubar-item-hover-color, var(--lr-color-text));
  }
  :host(:where(:active:not([disabled]))) [part='base'] {
    background: var(--lr-menubar-item-active-bg, ${activeFill('var(--lr-menubar-item-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-menubar-item-active-color, var(--lr-color-text));
  }
  :host(:focus-visible) [part='base'] {
    ${focusRingInset}
  }
  :host([disabled]) [part='base'] {
    ${disabledControl}
  }
  .menu { display: contents; }
  .menu[hidden] { display: none; }
  @media (forced-colors: active) {
    :host(:not([disabled]):not([aria-expanded='true']):not(:focus-visible):hover) [part='base'] {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:not([disabled]):not([aria-expanded='true']):not(:focus-visible):active) [part='base'] {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    /* An open title keeps its outline only while unfocused: a focused one keeps the focus ring. */
    :host([aria-expanded='true']:not(:focus-visible)) [part='base'] {
      outline: var(--lr-border-width-medium) solid currentColor;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
