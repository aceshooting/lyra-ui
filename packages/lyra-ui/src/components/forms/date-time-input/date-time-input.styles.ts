import { css } from 'lit';
import { formControlChrome } from '../../../internal/form-control/chrome.styles.js';
import { formControlRequiredMarker, formControlTextWrap } from '../../../internal/form-control.styles.js';

export const styles = css`
  :host { display: block; min-inline-size: 0; }
  [part='form-control'] { margin: 0; padding: 0; border: 0; min-inline-size: 0; }
  [part='form-control-label'] { ${formControlTextWrap} }
  [part='base'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-s); align-items: start; }
  [part='date'], [part='time'] { flex: 1 1 var(--lr-size-12rem); min-inline-size: 0; }
  ${formControlChrome}
  ${formControlRequiredMarker}
`;
