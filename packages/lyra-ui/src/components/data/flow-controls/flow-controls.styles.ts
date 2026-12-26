import { iconAction, iconActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { plainFrameBase } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='base'] {
    box-sizing: border-box;
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-2xs);
    padding: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    box-shadow: var(--lr-shadow-m);
  }
  :host([orientation='vertical']) [part='base'] {
    flex-direction: column;
    flex-wrap: nowrap;
  }
  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
    box-shadow: none;
  }
  ${iconActionStyles(":is([part='zoom-in'], [part='zoom-out'], [part='fit'], [part='lock'])", {
    color: 'var(--lr-color-text)',
    hoverColor: 'var(--lr-color-text)',
    activeColor: 'var(--lr-color-text)',
    hoverBackground: 'var(--lr-flow-controls-hover-bg, var(--lr-color-neutral-fill-quiet))',
    activeBackground: `var(--lr-flow-controls-active-bg, ${activeFill('var(--lr-flow-controls-hover-bg, var(--lr-color-neutral-fill-quiet))').cssText})`,
  })}
  ::slotted(button) {
    --_lr-icon-button-color-default: var(--lr-color-text);
    --_lr-flow-controls-hover-bg: var(--lr-flow-controls-hover-bg, var(--lr-color-neutral-fill-quiet));
    --_lr-flow-controls-active-bg: var(--lr-flow-controls-active-bg, ${activeFill('var(--lr-flow-controls-hover-bg, var(--lr-color-neutral-fill-quiet))')});
    ${iconHitTarget}
    ${iconAction}
    ${interactiveTransition}
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* The pressed lock paints from its own token, so a resting --lr-icon-button-color never hides
     the locked state; the pressed qualifier stays in :where() so the shared hover and press rules
     still outrank it and the pointer tokens apply on top of it. */
  [part='lock']:where([aria-pressed='true']) {
    --_lr-flow-controls-lock-color: var(--lr-flow-controls-lock-active-color, var(--lr-color-brand));
    --_lr-icon-button-color-hover-default: var(--_lr-flow-controls-lock-color);
    --_lr-icon-button-color-active-default: var(--_lr-flow-controls-lock-color);
    color: var(--_lr-flow-controls-lock-color);
  }
  ::slotted([hidden]:not([hidden='until-found' i])) {
    display: none;
  }
  ::slotted(button:hover:not(:disabled)) {
    background: var(--_lr-flow-controls-hover-bg);
    @media (forced-colors: active) { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  }
  ::slotted(button:active:not(:disabled)) {
    background: var(--_lr-flow-controls-active-bg);
    @media (forced-colors: active) { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  }
  ::slotted(button:disabled) {
    ${disabledControl}
  }
  ::slotted(button:focus-visible) {
    ${focusRing}
  }
`;
