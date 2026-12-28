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
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles, outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { disabledControl, focusRing } from '../../../internal/interactive-control.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [
  formControlTextDirection,
  css`  :host {
    ${containerHost}
    min-inline-size: 0;
    max-inline-size: 100%;
    --_lr-key-value-input-fill: var(--_lr-form-control-fill);
    --_lr-key-value-input-border-color: var(--_lr-form-control-border-color);
    --_lr-key-value-input-radius: var(--lr-form-control-radius);
    --_lr-key-value-input-font-size: var(--lr-form-control-font-size);
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(
      --_lr-motion-animation,
      var(--lr-form-control-transition, border-color var(--lr-transition-fast))
    );
  }
`,
  formControlAppearance,
  css`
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
  [part='form-control-label'] {
    cursor: default;
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-key-value-input-gap, var(--lr-space-xs));
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-key-value-input-padding, var(--lr-space-s));
    border: var(--lr-border-width-thin) solid
      var(--lr-key-value-input-border-color, var(--_lr-key-value-input-border-color));
    border-radius: var(--lr-key-value-input-radius, var(--_lr-key-value-input-radius));
    background: var(--lr-key-value-input-fill, var(--_lr-key-value-input-fill));
    ${formControlFieldTransition}
  }

  :host(:disabled) [part='base'] {
    ${disabledControl}
  }
  /* Dimmed once, by the frame; a control that is unavailable by itself keeps its own dimming. */
  :host(:disabled) [part='base'] :is(input, button):disabled {
    opacity: 1;
  }

  [part='rows'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-key-value-input-row-gap, var(--lr-space-xs));
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='row'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    grid-template-areas:
      'key value actions'
      'meta meta meta';
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  :host([allow-disable]) [part='row'] {
    grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto;
    grid-template-areas:
      'enable key value actions'
      'meta meta meta meta';
  }

  [part='row'][data-disabled] [part='key-input'],
  [part='row'][data-disabled] [part='value-input'] {
    background: var(--lr-color-surface-raised);
    border-style: dashed;
    text-decoration: line-through;
  }

  .enable-cell {
    grid-area: enable;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    cursor: pointer;
  }

  .enable-cell[data-disabled] {
    cursor: not-allowed;
  }

  [part='enable-checkbox'] {
    margin: 0;
    inline-size: var(--lr-size-1-1rem);
    block-size: var(--lr-size-1-1rem);
    accent-color: var(--lr-color-brand);
    cursor: pointer;
  }

  [part='enable-checkbox']:where(:not(:disabled)):hover {
    outline: var(--lr-border-width-thin) solid var(--lr-color-brand);
    outline-offset: var(--lr-size-2px);
  }

  [part='enable-checkbox']:where(:not(:disabled)):active {
    outline: var(--lr-border-width-medium) solid var(--lr-color-brand);
    outline-offset: var(--lr-size-1px);
  }

  [part='enable-checkbox']:focus-visible {
    ${focusRing}
  }

  [part='enable-checkbox']:disabled {
    ${disabledControl}
  }

  [part='key-input'] {
    grid-area: key;
  }

  [part='value-input'] {
    grid-area: value;
  }

  [part='key-input'],
  [part='value-input'] {
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-form-control-height);
    padding: var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline);
    border: var(--lr-border-width-thin) solid
      var(--lr-key-value-input-field-border-color, var(--lr-color-border));
    border-radius: var(--lr-key-value-input-field-radius, var(--lr-form-control-radius));
    background: var(--lr-key-value-input-field-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-key-value-input-font-family, var(--lr-font-mono));
    font-size: var(--lr-key-value-input-font-size, var(--_lr-key-value-input-font-size));
    line-height: var(--lr-line-height-normal);
    ${formControlFieldTransition}
  }

  [part='key-input']::placeholder,
  [part='value-input']::placeholder {
    color: var(--lr-key-value-input-placeholder-color, var(--lr-color-text-quiet));
  }

  /* no-pressed-state: pressing inside a text field places a caret rather than actuating an action. */
  :host(:where(:not(:disabled))) [part='key-input']:where(:not(:disabled):not(:focus)):hover,
  :host(:where(:not(:disabled))) [part='value-input']:where(:not(:disabled):not(:focus)):hover {
    border-color: var(--lr-key-value-input-hover-border-color, var(--lr-color-brand));
  }

  [part='key-input']:focus,
  [part='value-input']:focus {
    border-color: var(--lr-key-value-input-focus-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }

  [part='key-input']:focus-visible,
  [part='value-input']:focus-visible {
    ${focusRing}
  }

  [part='key-input']:disabled,
  [part='value-input']:disabled {
    ${disabledControl}
  }

  [part='row'][data-invalid] [part='key-input']:where(:not(:focus)) {
    border-color: var(
      --lr-key-value-input-invalid-border-color,
      var(--lr-form-control-invalid-border-color, var(--lr-color-danger))
    );
  }

  [part='row-actions'] {
    grid-area: actions;
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    flex: 0 0 auto;
  }

  .move-up-icon {
    display: inline-flex;
    transform: rotate(-90deg);
  }

  .move-down-icon {
    display: inline-flex;
    transform: rotate(90deg);
  }

  .row-meta {
    grid-area: meta;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  [part='description'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    ${formControlTextWrap}
  }

  [part='row-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-xs);
    ${formControlTextWrap}
  }

  [part='footer'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='limit'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    ${formControlTextWrap}
  }

  ${iconActionStyles("[part='secret-button']")}
  ${iconActionStyles("[part='move-up-button']")}
  ${iconActionStyles("[part='move-down-button']")}
  ${iconActionStyles("[part='remove-button']")}

  ${outlinedActionStyles("[part='add-button']", {
    extra: 'display: inline-flex; align-items: center; justify-content: center; gap: var(--lr-space-xs); font-size: var(--lr-font-size-sm); max-inline-size: 100%;',
  })}

  [part='secret-button'][aria-pressed='true'] {
    border: var(--lr-border-width-thin) solid var(--lr-color-brand);
  }

  ${forcedColorsPart("[part='secret-button'][aria-pressed='true']:not(:disabled)")}

  @media (forced-colors: active) {
    :host(:disabled) [part='base'] {
      border-color: GrayText;
      opacity: 1;
    }
    [part='base'] :is(input, button):disabled {
      color: GrayText;
      opacity: 1;
    }
    [part='secret-button'][aria-pressed='true']:where(:not(:disabled)):hover,
    [part='secret-button'][aria-pressed='true']:where(:not(:disabled)):active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    [part='secret-button']:disabled {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
    [part='secret-button'][aria-pressed='true']:where(:not(:disabled)):hover:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='secret-button'][aria-pressed='true']:where(:not(:disabled)):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='row'][data-invalid] [part='key-input'] {
      border-color: LinkText;
    }
  }

  @container (inline-size < 30rem) {
    [part='row'] {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'key'
        'value'
        'actions'
        'meta';
    }
    :host([allow-disable]) [part='row'] {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-areas:
        'enable key'
        'value value'
        'actions actions'
        'meta meta';
    }
    [part='row-actions'] {
      justify-content: flex-end;
    }
  }

  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }

  ${formControlInvalidBorder(css`[part='base']`, css`--lr-key-value-input-invalid-border-color`)}
  ${formControlTouchFontFloor(
    css`[part='key-input'], [part='value-input']`,
    css`var(--lr-key-value-input-font-size, var(--_lr-key-value-input-font-size))`,
  )}
`,
];
