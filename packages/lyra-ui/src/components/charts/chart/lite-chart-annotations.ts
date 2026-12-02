import { nothing, svg, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraChartAnnotation } from './chart-types.js';

type AxisProjection = {
  min: number;
  max: number;
  position(value: number): number;
};

interface AnnotationProjection {
  x: AxisProjection | undefined;
  y: AxisProjection;
  left: number;
  top: number;
  width: number;
  height: number;
}

export function renderLiteChartAnnotations(
  annotations: readonly LyraChartAnnotation[],
  plot: AnnotationProjection,
): TemplateResult[] {
  return annotations.flatMap(annotation => {
    const horizontal = annotation.axis !== 'x';
    const axis = horizontal ? plot.y : plot.x;
    if (!axis || axis.min > axis.max) return [];
    const lower = annotation.value ?? annotation.from;
    const upper = annotation.value ?? annotation.to;
    if (lower === undefined || upper === undefined || lower > axis.max || upper < axis.min) return [];
    const first = axis.position(Math.max(axis.min, lower));
    const last = axis.position(Math.min(axis.max, upper));
    const start = Math.min(first, last);
    const length = Math.abs(last - first);
    const right = plot.left + plot.width;
    const bottom = plot.top + plot.height;
    const label = normalizeLabel(annotation.label);
    return [svg`<g part="annotation" role=${label ? 'img' : nothing} aria-label=${label ?? nothing}
      aria-hidden=${label ? nothing : 'true'}
      style=${styleMap({ '--_lr-lite-chart-annotation-ink': `var(--lr-color-${annotation.tone ?? 'neutral'})` })}>
      ${annotation.value !== undefined
        ? svg`<line x1=${horizontal ? plot.left : first} x2=${horizontal ? right : first}
            y1=${horizontal ? first : plot.top} y2=${horizontal ? first : bottom}></line>`
        : svg`<rect x=${horizontal ? plot.left : start} y=${horizontal ? start : plot.top}
            width=${horizontal ? plot.width : length} height=${horizontal ? length : plot.height}></rect>`}
      ${label ? svg`<text x=${horizontal ? plot.left + plot.width / 2 : start + length / 2}
        y=${horizontal ? Math.max(plot.top, start - 3) : plot.top + 3} text-anchor="middle"
        dominant-baseline=${horizontal ? 'auto' : 'hanging'}>${label}</text>` : nothing}
    </g>`];
  });
}
