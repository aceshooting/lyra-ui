import { css, type CSSResultGroup } from 'lit';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlRequiredMarker, formControlTextWrap } from '../../../internal/form-control.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host { display: block; min-inline-size: 0; }
  [part='form-control'] { margin: 0; padding: 0; border: 0; min-inline-size: 0; }
  [part='form-control-label'] { ${formControlTextWrap} }
  [part='base'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-s); align-items: start; }
  [part='date'], [part='time'] { flex: 1 1 var(--lr-size-12rem); min-inline-size: 0; }
  /* The combined value's validity belongs to neither editor alone, so both rows take the shared
     invalid border; each editor's own focus border still outranks it while it holds focus. */
  :host(:state(user-invalid)) [part='date'] {
    --lr-date-input-border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
  :host(:state(user-invalid)) [part='time'] {
    --lr-time-input-border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
`,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
];
