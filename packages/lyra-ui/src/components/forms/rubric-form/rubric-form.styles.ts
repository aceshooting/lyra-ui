import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlLabelDisplay, formControlLabelTypography, formControlRequiredMarker } from '../../../internal/form-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, hoverFill } from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-l);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
  }

  [part='form-control'],
  [part~='fields'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }

  [part~='fields'] {
    gap: var(--lr-space-l);
  }

  [part~='aggregate-label'] {
    margin-block-end: var(--lr-form-control-label-gap, var(--lr-space-xs));
    ${formControlLabelTypography({ size: css`inherit`, color: css`var(--lr-color-text)` })}
  }
`,
  formControlLabelDisplay,
  css`
  [part~='aggregate-hint'],
  [part~='aggregate-error'] {
    margin-block-start: var(--lr-space-2xs);
  }

  [part~='aggregate-hint'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  [part~='aggregate-error'] {
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-xs);
  }

  [part='field'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }

  [part='label'] {
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
`,
  formControlRequiredMarker,
  css`
  [part='description'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  [part='error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-xs);
  }

  [part='scale'] {
    max-inline-size: var(--lr-size-32rem);
  }

  [part='footer'] {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-s);
    flex-wrap: wrap;
  }

  [part='submit'],
  [part='skip'] {
    --_lr-agent-action-radius: var(--lr-radius);
    --_lr-agent-action-padding-inline: var(--lr-space-m);
  }
  button[part='submit'] {
    --_lr-rubric-form-submit-fill: var(--lr-rubric-form-submit-bg, var(--lr-button-accent-fill, var(--lr-color-brand)));
    --_lr-rubric-form-submit-edge: var(--lr-rubric-form-submit-border-color, var(--lr-button-accent-fill, var(--lr-color-brand)));
    background: var(--_lr-rubric-form-submit-fill);
    border-color: var(--_lr-rubric-form-submit-edge);
    color: var(--lr-rubric-form-submit-color, var(--lr-button-accent-on-fill, var(--lr-color-on-brand)));
  }
  button[part='skip'] {
    background: var(--lr-rubric-form-skip-bg, var(--lr-button-fill, var(--lr-color-surface)));
    border-color: var(--lr-rubric-form-skip-border-color, var(--lr-color-border));
    color: var(--lr-rubric-form-skip-color, var(--lr-button-on-fill, var(--lr-color-text)));
  }
  /* A colour mix, not filter: brightness(). The filter multiplied every channel, so it moved a
     mid-brand fill but did nothing to a pure white or pure black one, and applied to the whole
     subtree, dragging the button's own label with its background. Mixing the fill toward
     --lr-color-mix-partner, which follows the text colour, always moves in the direction the
     surface needs and leaves the label alone. */
  [part='submit']:not(:disabled):hover {
    background: var(--lr-rubric-form-submit-hover-bg, ${hoverFill('var(--_lr-rubric-form-submit-fill)')});
    border-color: var(--lr-rubric-form-submit-hover-border-color, ${hoverFill('var(--_lr-rubric-form-submit-edge)')});
  }
  [part='submit']:not(:disabled):active {
    background: var(--lr-rubric-form-submit-active-bg, ${activeFill('var(--lr-rubric-form-submit-hover-bg, var(--_lr-rubric-form-submit-fill))')});
    border-color: var(--lr-rubric-form-submit-active-border-color, ${activeFill('var(--_lr-rubric-form-submit-edge)')});
  }
  [part='skip']:not(:disabled):hover {
    background: var(--lr-rubric-form-skip-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='skip']:not(:disabled):active {
    background: var(--lr-rubric-form-skip-active-bg, ${activeFill('var(--lr-rubric-form-skip-hover-bg, var(--lr-color-brand-quiet))')});
  }
  @media (forced-colors: active) {
    button[part='submit'] {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    button[part='submit']:not(:disabled):hover {
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    button[part='submit']:not(:disabled):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: var(--lr-border-width-medium);
    }
    button[part='submit']:not(:disabled):active {
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    button[part='submit']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: var(--lr-border-width-medium);
    }
    button[part='submit']:disabled {
      background-color: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
  ${forcedColorsInteractiveOutline("button[part='skip']:not(:disabled)")}
  [part='empty'] {
    color: var(--lr-color-text-quiet);
  }

  [part='limit'] {
    margin: 0;
  }

  [part='unsupported'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-xs);
  }

  .option-description {
    display: block;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  [part='base'],
  [part='field'],
  [part='scale'],
  [part~='aggregate-label'],
  [part~='aggregate-hint'],
  [part~='aggregate-error'],
  [part='limit'] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part~='aggregate-label'],
  [part~='aggregate-hint'],
  [part~='aggregate-error'],
  [part='limit'],
  [part='label'],
  [part='description'],
  [part='error'],
  [part='empty'],
  [part='unsupported'],
  .option-description {
    overflow-wrap: anywhere;
  }
`,
  formControlLabelPlacement,
];
