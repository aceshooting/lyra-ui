import { nothing, svg, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraChartAnnotation } from './chart-types.js';
import { categoryBandLabelPrefix, categoryBandLabelX } from './lite-chart-category-bands.js';

type AxisProjection = {
  min: number;
  max: number;
  position(value: number): number;
  /** Half a category slot. Ranges on a band-centered axis cover whole categories, so a range
   *  `from: 2, to: 2` spans category 2 instead of collapsing to a zero-width rect. */
  band?: number;
};

/** Where one x-axis annotation label sits: its reserved row and the horizontal lane it owns. */
export interface LiteChartAnnotationLabelPlacement {
  readonly row: number;
  readonly left: number;
  readonly right: number;
  readonly center: number;
}

export interface LiteChartAnnotationLabelPlan {
  /** Label rows to reserve above the plot. Zero when no labelled x annotation is visible. */
  readonly rows: number;
  readonly placements: ReadonlyMap<LyraChartAnnotation, LiteChartAnnotationLabelPlacement>;
}

interface AnnotationProjection {
  x: AxisProjection | undefined;
  y: AxisProjection;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  locale: string | undefined;
  /** Rows reserved above the plot for x labels; `top` is the first row's top edge. */
  labelRows?: { top: number; height: number; plan: LiteChartAnnotationLabelPlan } | undefined;
}

/** Horizontal room kept between two labels that share a row. */
const LABEL_GAP = 4;

/** A pre-layout width estimate (about 0.6em per glyph, 1em for wide CJK-range glyphs). The browser
 *  refits every label against its rendered font after layout, so this only sizes rows and the
 *  server-rendered text. */
export function estimateAnnotationLabelWidth(label: string, fontSize: number): number {
  let width = 0;
  for (const glyph of label) width += (glyph.codePointAt(0)! >= 0x2e80 ? 1 : 0.6) * fontSize;
  return width;
}

/** The longest estimated prefix (with an ellipsis) that fits `available`, or the whole label. */
function estimatedVisibleLabel(label: string, available: number, fontSize: number, locale: string | undefined): string {
  if (estimateAnnotationLabelWidth(label, fontSize) <= available) return label;
  const budget = available - estimateAnnotationLabelWidth('…', fontSize);
  let used = 0;
  let end = 0;
  for (const glyph of label) {
    const next = used + estimateAnnotationLabelWidth(glyph, fontSize);
    if (next > budget) break;
    used = next;
    end += glyph.length;
  }
  return `${categoryBandLabelPrefix(label, end, locale)}…`;
}

function annotationSpan(
  annotation: LyraChartAnnotation, axis: AxisProjection | undefined, horizontal: boolean,
  bounds: readonly [number, number],
): { first: number; last: number; start: number; length: number } | undefined {
  if (!axis || axis.min > axis.max) return undefined;
  const lower = annotation.value ?? annotation.from;
  const upper = annotation.value ?? annotation.to;
  if (lower === undefined || upper === undefined || lower > axis.max || upper < axis.min) return undefined;
  let first = axis.position(Math.max(axis.min, lower));
  let last = axis.position(Math.min(axis.max, upper));
  if (!horizontal && annotation.value === undefined && axis.band && axis.band > 0) {
    const low = Math.min(first, last);
    const high = Math.max(first, last);
    first = Math.max(bounds[0], low - axis.band);
    last = Math.min(bounds[1], high + axis.band);
  }
  return { first, last, start: Math.min(first, last), length: Math.abs(last - first) };
}

/**
 * Assigns every labelled x-axis annotation a row above the plot and a lane within that row, so
 * labels neither paint over the marks nor over one another. Labels are placed greedily in
 * center order into the first row with room; once `maxRows` are in use, a label joins the row
 * whose last label ends earliest. Lanes split the space between row neighbours in proportion to
 * their estimated widths, so they never overlap even after the browser refits the text.
 */
export function planLiteChartAnnotationLabels(
  annotations: readonly LyraChartAnnotation[],
  plot: { x: AxisProjection | undefined; left: number; width: number; fontSize: number },
  maxRows: number,
): LiteChartAnnotationLabelPlan {
  const placements = new Map<LyraChartAnnotation, LiteChartAnnotationLabelPlacement>();
  const inset = Math.min(plot.width / 2, 2);
  const laneLeft = plot.left + inset;
  const laneRight = plot.left + plot.width - inset;
  const available = Math.max(0, laneRight - laneLeft);
  const bounds = [plot.left, plot.left + plot.width] as const;
  const labels: { annotation: LyraChartAnnotation; center: number; width: number }[] = [];
  for (const annotation of annotations) {
    if (annotation.axis !== 'x') continue;
    const label = normalizeLabel(annotation.label);
    if (!label) continue;
    const span = annotationSpan(annotation, plot.x, false, bounds);
    if (!span) continue;
    const width = Math.min(available, estimateAnnotationLabelWidth(label, plot.fontSize));
    labels.push({ annotation, center: span.start + span.length / 2, width });
  }
  if (!labels.length || maxRows < 1) return { rows: 0, placements };
  labels.sort((a, b) => a.center - b.center);
  const rows: (typeof labels)[] = [];
  const rowEnds: number[] = [];
  for (const label of labels) {
    const left = Math.max(laneLeft, Math.min(label.center - label.width / 2, laneRight - label.width));
    let row = rowEnds.findIndex(end => end + LABEL_GAP <= left);
    if (row < 0 && rows.length < maxRows) row = rows.push([]) - 1;
    if (row < 0) row = rowEnds.indexOf(Math.min(...rowEnds));
    rows[row]!.push(label);
    rowEnds[row] = Math.max(rowEnds[row] ?? -Infinity, left + label.width);
  }
  rows.forEach((members, row) => {
    let left = laneLeft;
    members.forEach((member, index) => {
      const next = members[index + 1];
      let right = laneRight;
      if (next) {
        const total = member.width + next.width;
        const share = total > 0 ? member.width / total : 0.5;
        right = Math.max(left, member.center + (next.center - member.center) * share - LABEL_GAP / 2);
      }
      placements.set(member.annotation, { row, left, right, center: member.center });
      left = Math.min(laneRight, right + LABEL_GAP);
    });
  });
  return { rows: rows.length, placements };
}

export function renderLiteChartAnnotations(
  annotations: readonly LyraChartAnnotation[],
  plot: AnnotationProjection,
): TemplateResult[] {
  const right = plot.left + plot.width;
  const bottom = plot.top + plot.height;
  const bounds = [plot.left, right] as const;
  const inset = Math.min(plot.width / 2, 2);
  // Labels of horizontal (value-axis) annotations whose rows would overlap share the plot width
  // in lanes instead of painting on top of one another.
  const horizontalLanes = new Map<LyraChartAnnotation, { left: number; right: number; center: number; y: number }>();
  const horizontal: { annotation: LyraChartAnnotation; y: number }[] = [];
  for (const annotation of annotations) {
    if (annotation.axis === 'x' || !normalizeLabel(annotation.label)) continue;
    const span = annotationSpan(annotation, plot.y, true, bounds);
    if (span) horizontal.push({ annotation, y: Math.max(plot.top + 3, span.start - plot.fontSize - 3) });
  }
  horizontal.sort((a, b) => a.y - b.y);
  const rowHeight = plot.fontSize + 2;
  for (let first = 0; first < horizontal.length;) {
    let end = first + 1;
    while (end < horizontal.length && horizontal[end]!.y < horizontal[end - 1]!.y + rowHeight) end++;
    const count = end - first;
    const laneWidth = (plot.width - 2 * inset) / count;
    for (let index = first; index < end; index++) {
      const left = plot.left + inset + (index - first) * laneWidth;
      const laneRight = count === 1 ? right - inset : left + laneWidth - (index < end - 1 ? LABEL_GAP : 0);
      horizontalLanes.set(horizontal[index]!.annotation, {
        left, right: Math.max(left, laneRight),
        center: count === 1 ? plot.left + plot.width / 2 : (left + Math.max(left, laneRight)) / 2,
        y: horizontal[index]!.y,
      });
    }
    first = end;
  }
  return annotations.flatMap(annotation => {
    const isHorizontal = annotation.axis !== 'x';
    const span = annotationSpan(annotation, isHorizontal ? plot.y : plot.x, isHorizontal, bounds);
    if (!span) return [];
    const { first, start, length } = span;
    const label = normalizeLabel(annotation.label);
    const placement = isHorizontal ? undefined : plot.labelRows?.plan.placements.get(annotation);
    const lane = isHorizontal ? horizontalLanes.get(annotation) : placement;
    const labelLeft = lane?.left ?? plot.left + inset;
    const labelRight = lane?.right ?? right - inset;
    const available = Math.max(0, labelRight - labelLeft);
    const center = lane?.center ?? (isHorizontal ? plot.left + plot.width / 2 : start + length / 2);
    const visibleLabel = label ? estimatedVisibleLabel(label, available, plot.fontSize, plot.locale) : label;
    // Nothing but the ellipsis fits and even that overflows: keep the name, paint no glyph.
    const hidden = !!visibleLabel && visibleLabel !== label &&
      estimateAnnotationLabelWidth(visibleLabel, plot.fontSize) > available;
    const labelX = categoryBandLabelX(center, labelLeft, labelRight,
      Math.min(available, estimateAnnotationLabelWidth(visibleLabel ?? '', plot.fontSize)));
    const labelY = isHorizontal
      ? horizontalLanes.get(annotation)?.y ?? Math.max(plot.top + 3, start - plot.fontSize - 3)
      : placement && plot.labelRows
        ? plot.labelRows.top + placement.row * plot.labelRows.height + 1
        : plot.top + 3;
    return [svg`<g part="annotation" role=${label ? 'img' : nothing} aria-label=${label ?? nothing}
      aria-hidden=${label ? nothing : 'true'}
      style=${styleMap({ '--_lr-lite-chart-annotation-ink': `var(--lr-color-${annotation.tone ?? 'neutral'})` })}>
      ${annotation.value !== undefined
        ? svg`<line x1=${isHorizontal ? plot.left : first} x2=${isHorizontal ? right : first}
            y1=${isHorizontal ? first : plot.top} y2=${isHorizontal ? first : bottom}></line>`
        : svg`<rect x=${isHorizontal ? plot.left : start} y=${isHorizontal ? start : plot.top}
            width=${isHorizontal ? plot.width : length} height=${isHorizontal ? length : plot.height}></rect>`}
      ${label ? svg`<text x=${labelX} y=${labelY} text-anchor="middle" dominant-baseline="hanging"
        aria-hidden="true" visibility=${hidden ? 'hidden' : nothing}
        data-full-label=${label} data-label-center=${center}
        data-label-left=${labelLeft} data-label-right=${labelRight}>${visibleLabel}</text>` : nothing}
    </g>`];
  });
}
