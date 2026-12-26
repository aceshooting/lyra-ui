import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  [part='description'], [part='preview'], [part='presets'] {
    margin-block: var(--lr-space-xs);
    overflow-wrap: anywhere;
  }
  [part='preview'] { padding-inline-start: var(--lr-space-xl); }
  [part='presets'] {
    ${iconHitTarget}
    max-inline-size: 100%;
    font: inherit;
    color: var(--lr-color-text);
    background-color: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    cursor: pointer;
    ${interactiveTransition}
  }
  ${nativeSelectOption("[part='presets']")}
  /* The selector sits outside the control row, so the row's disabled dimming never reaches it. */
  [part='presets']:disabled { ${disabledControl} }
  [part='presets']:where(:hover:not(:disabled)) { border-color: var(--lr-color-text); }
  [part='presets']:where(:active:not(:disabled)) {
    background-color: ${activeFill('var(--lr-color-surface)')};
  }
  [part='presets']:focus-visible { ${focusRing} }
  ${forcedColorsInteractiveOutline("[part='presets']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='presets']:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }
`;
