import { css } from 'lit';
import { forcedColorTextureStyles } from '../../../internal/forced-color-chart.js';

export {
  createForcedColorPattern,
  FORCED_COLOR_ENCODINGS,
  forcedColorEncoding,
  forcedColorsActive,
  renderForcedColorPattern,
  type ForcedColorEncodingName,
} from '../../../internal/forced-color-chart.js';

/** The chart legend uses the same series textures as its plot. */
export const forcedColorLegendSwatchStyles = css`
  ${forcedColorTextureStyles}
  [part='legend-swatch'][data-encoding] {
    forced-color-adjust: none;
    border: var(--lr-border-width-thin) solid currentColor;
    background-size: var(--_lr-chart-pattern-step) var(--_lr-chart-pattern-step);
    background-image: var(--_lr-chart-pattern);
  }
`;
