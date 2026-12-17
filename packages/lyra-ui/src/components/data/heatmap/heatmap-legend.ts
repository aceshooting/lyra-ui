// Renders the heatmap legend's color key.
import { html, nothing, type TemplateResult } from 'lit';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import type { HeatmapLegendStop } from './heatmap-model.js';

/**
 * The legend's color description: the discrete `legendStops` key when one is supplied, the
 * original `--lr-heatmap-scale-lo`/`-hi` gradient bar and its endpoint labels otherwise. An
 * unset (or empty) `legendStops` therefore reproduces the pre-`legendStops` markup exactly.
 */
export function renderHeatmapLegendScale(
  stops: readonly HeatmapLegendStop[],
  range: [number, number] | null,
  formatValue: (value: number) => string,
): TemplateResult {
    if (stops.length > 0) {
      return html`${stops.map((stop) => {
        const color = sanitizeCssColor(stop.color);
        const swatchOnly = color !== undefined && stop.label === '';
        return html`
          <span part="legend-stop">
            ${
              // A template guard, deliberately not just `styleMap({ background: stop.color })` with
              // an optional `color`: styleMap skips a nullish value silently, which is a legal
              // no-op that would still leave the swatch's own 0.6rem box sitting in the row. A
              // caption-only stop has to omit the element itself.
              color
                ? html`<span
                    part="legend-swatch"
                    role=${swatchOnly ? 'img' : nothing}
                    aria-label=${swatchOnly ? formatValue(stop.value) : nothing}
                    style=${styleMap({ background: color })}
                  ></span>`
                : nothing
            }
            ${swatchOnly ? nothing : html`<span part="legend-stop-label">${stop.label ?? formatValue(stop.value)}</span>`}
          </span>
        `;
      })}`;
    }
    // The indentation here, and the `<div part="legend">`-hugging interpolation in render(),
    // are deliberate: together they reproduce this branch's markup — whitespace included —
    // exactly as it was emitted inline before `legendStops` introduced the branch.
    return html`<span part="legend-lo"
        >${range ? formatValue(range[0]) : ''}</span
      >
          <span class="bar"></span>
          <span part="legend-hi"
        >${range ? formatValue(range[1]) : ''}</span
      >`;
}
