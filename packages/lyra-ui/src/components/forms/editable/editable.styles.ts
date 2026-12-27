import { css, type CSSResultGroup } from 'lit';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  formControlTextDirection,
  css`
  :host {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(
      --_lr-motion-animation,
      var(--lr-form-control-transition, border-color var(--lr-transition-fast))
    );
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="preview"],
  [part~="preview-text"],
  [part~="input"],
  [part~="textarea"] {
    --_lr-editable-pad: var(--lr-editable-padding, var(--lr-space-xs) var(--lr-space-s));
    --_lr-editable-radius: var(--lr-editable-radius, var(--lr-radius));
    --_lr-editable-placeholder: var(--lr-editable-placeholder-color, var(--lr-color-text-quiet));
    --_lr-editable-focus-border: var(--lr-editable-focus-border-color, var(--lr-color-brand));
  }

  [part='form-control'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
`,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  css`
  [part='base'] {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='preview'] {
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    flex: 1 1 auto;
    min-inline-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    margin: 0;
    padding: var(--_lr-editable-pad);
    border: var(--lr-border-width-thin) solid var(--lr-editable-preview-border-color, transparent);
    border-radius: var(--_lr-editable-radius);
    background: var(--lr-editable-preview-bg, transparent);
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-editable-font-family, inherit);
    line-height: var(--lr-line-height-normal);
    text-align: start;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='preview'][aria-readonly='true'] {
    cursor: default;
  }

  [part='preview']:where(:not(:disabled):not([aria-readonly='true'])):hover {
    background: var(--lr-editable-preview-hover-bg, var(--lr-color-surface-raised));
    border-color: var(--lr-color-border);
  }

  [part='preview']:where(:not(:disabled):not([aria-readonly='true'])):active {
    background: ${activeFill('var(--lr-editable-preview-hover-bg, var(--lr-color-surface-raised))')};
    border-color: var(--lr-color-border);
  }

  [part='preview']:focus-visible {
    ${focusRing}
  }

  [part='preview']:disabled,
  :host(:disabled) [part='preview'] {
    ${disabledControl}
  }

  [part='preview-text'] {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  :host([multiline]) [part='preview-text'] {
    white-space: pre-wrap;
  }

  [part='preview-text'][data-placeholder] {
    color: var(--_lr-editable-placeholder);
  }

  [part='input'],
  [part='textarea'] {
    display: block;
    flex: 1 1 var(--lr-size-8rem);
    min-inline-size: 0;
    inline-size: 100%;
    max-inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    margin: 0;
    padding: var(--_lr-editable-pad);
    border: var(--lr-border-width-thin) solid var(--lr-editable-input-border-color, var(--lr-color-border));
    border-radius: var(--_lr-editable-radius);
    background: var(--lr-editable-input-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-editable-font-family, inherit);
    line-height: var(--lr-line-height-normal);
    ${formControlFieldTransition}
  }

  [part='textarea'] {
    resize: vertical;
  }

  [part='input']::placeholder,
  [part='textarea']::placeholder {
    color: var(--_lr-editable-placeholder);
  }

  [part='input']:focus,
  [part='textarea']:focus {
    border-color: var(--_lr-editable-focus-border);
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }

  /* no-pressed-state: pressing inside a text surface places a caret rather than actuating an action; focus is the active state. */
  :host(:where(:not(:disabled))) [part='input']:hover:where(:not(:focus)),
  :host(:where(:not(:disabled))) [part='textarea']:hover:where(:not(:focus)) {
    border-color: var(--_lr-editable-focus-border);
  }

  [part='input']:disabled,
  [part='textarea']:disabled {
    ${disabledControl}
  }

  [part='controls'] {
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    gap: var(--lr-space-2xs);
  }

  [part='edit-button'],
  [part='submit-button'],
  [part='cancel-button'] {
    --_lr-icon-button-border-default: var(--lr-border-width-thin) solid var(--lr-color-border);
    --_lr-icon-button-background-default: var(--lr-color-surface);
    --_lr-icon-button-color-default: var(--lr-color-text);
    flex: 0 0 auto;
  }

  ${iconActionStyles("[part='edit-button']")}
  ${iconActionStyles("[part='submit-button']")}
  ${iconActionStyles("[part='cancel-button']")}
  [part='edit-button'],
  [part='submit-button'],
  [part='cancel-button'] {
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }

  ${formControlInvalidBorder(css`[part='preview']`)}
  ${formControlInvalidBorder(css`[part='input']`)}
  ${formControlInvalidBorder(css`[part='textarea']`)}
  ${formControlTouchFontFloor(css`[part='input']`, css`var(--lr-font-size-m)`)}
  ${formControlTouchFontFloor(css`[part='textarea']`, css`var(--lr-font-size-m)`)}

  ${forcedColorsInteractiveOutline("[part='preview']:where(:not(:disabled):not([aria-readonly='true']))")}

  @media (forced-colors: active) {
    [part='preview']:where(:disabled, [aria-disabled='true']) {
      color: GrayText;
      border-color: GrayText;
    }
  }
`,
];
