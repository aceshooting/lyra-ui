import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlLabelDisplay, formControlLabelTypography, formControlRequiredMarker, formControlSupportingTone } from '../../../internal/form-control.styles.js';

export const groupStyles: CSSResultGroup = [
  css`
  :host {
    /* The group's own chrome rides the shared size ladder (internal/sizes.styles.ts): the row gap
       and the option gap are fractions of the tier's control height, not fixed space tokens, so
       they stay in proportion to the options beside them (same split as the checkbox group). */
    --_lr-radio-group-row-gap: calc(var(--lr-form-control-height) * 0.1);
    --_lr-radio-group-option-gap: calc(var(--lr-form-control-height) * 0.2);
    display: block;
  }
  [part="base"] {
    display: block;
  }
  [part="form-control"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-radio-group-row-gap, var(--_lr-radio-group-row-gap));
  }
  [part~="label"] {
    ${formControlLabelTypography({ size: css`var(--lr-form-control-font-size)`, color: css`var(--lr-color-text)` })}
    /* --lr-form-control-label-gap replaces the row gap under the label; unset, the margin is zero. */
    margin-block-end: calc(
      var(--lr-form-control-label-gap, var(--lr-radio-group-row-gap, var(--_lr-radio-group-row-gap))) -
        var(--lr-radio-group-row-gap, var(--_lr-radio-group-row-gap))
    );
  }
`,
  formControlLabelDisplay,
  formControlRequiredMarker,
  css`  [part~='radios'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-radio-group-option-gap, var(--_lr-radio-group-option-gap));
  }
  :host([orientation="horizontal"]) [part~="radios"] {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
  }
`,
  formControlSupportingTone,
  formControlLabelPlacement,
  css`  /* label-placement="start": the toolbar is a full-width data-form-control-row (aligned under the
     field by the shared placement sheet) that follows the options, ahead of the hint and error. */
  :host([label-placement='start']) [part='toolbar'] { order: 1; }
  :host([label-placement='start']) [part='form-control'] > :is([part~='hint'], [part='error']) { order: 2; }
  :host(:state(user-invalid)) [part~="radios"] {
    outline: var(--lr-border-width-thin) solid
      var(--lr-radio-group-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
    border-radius: var(--lr-radius);
  }
  :host(:disabled) [part~="label"],
  :host(:disabled) [part~="hint"],
  :host(:disabled) [part="error"] {
    opacity: var(--lr-opacity-disabled);
  }
  @media (forced-colors: active) {
    :host(:disabled) [part~="label"],
    :host(:disabled) [part~="hint"],
    :host(:disabled) [part="error"] {
      opacity: 1;
      color: GrayText;
    }
  }
  [part="base"],
  [part="form-control"],
  [part~="label"],
  [part="toolbar"],
  [part~="radios"],
  [part~="hint"],
  [part="error"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
`,
];
