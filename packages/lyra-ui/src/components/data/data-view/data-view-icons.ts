import { svg, type SVGTemplateResult } from 'lit';
import { iconFrame } from '../../../internal/icons.js';

/** A framed grid of cells: the table view. */
export function tableIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M3 9.5h18 M3 15h18 M9.5 9.5V20"></path>`);
}

/** Three upright bars on a baseline: the bar chart view. */
export function barChartIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M4 20h16 M7 17v-6 M12 17V5 M17 17v-9"></path>`);
}

/** A circle cut into sectors: the pie chart view. */
export function pieChartIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><path d="M12 3v9l6.4 6.4"></path>`);
}
