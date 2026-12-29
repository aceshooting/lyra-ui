import { activeFill, focusRing, formControlIconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { formControlRowActionFill } from '../../../internal/form-control.styles.js';
import { css } from 'lit';

const rowActionFill = formControlRowActionFill(css`--lr-input-control-height`);

/** `<lr-input>`'s password reveal button. Only `lr-input` has a password type, so the number, time
 *  and recurrence fields sharing `input.styles.ts` never load it. Painted like the clear action. */
export const styles = css`
  [part='password-toggle'] {
    flex: 0 0 auto;
    display: inline-flex;
    border: none;
    border-radius: var(--lr-radius);
    background: none;
    cursor: pointer;
    color: var(--lr-input-action-color, var(--lr-color-text-quiet));
    padding: var(--lr-space-xs);
    ${formControlIconHitTarget}
    ${rowActionFill}
    line-height: var(--lr-line-height-none);
    font-size: var(--lr-font-size-m);
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='password-toggle']:not(:disabled):hover {
    color: var(--lr-input-action-hover-color, var(--lr-color-text));
  }
  [part='password-toggle']:not(:disabled):active {
    color: var(--lr-input-action-active-color, var(--lr-input-action-hover-color, var(--lr-color-text)));
    background: var(
      --lr-input-action-active-bg,
      ${activeFill('var(--lr-color-surface)')}
    );
  }
  [part='password-toggle']:focus-visible {
    ${focusRing}
  }
  [part='password-toggle']:disabled {
    cursor: not-allowed;
  }
  ${forcedColorsInteractiveOutline("[part='password-toggle']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='password-toggle']:disabled {
      opacity: 1;
      color: GrayText;
    }
  }
`;
