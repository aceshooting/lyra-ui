// Renders the `axisSelection` label buttons, placed over the labels the last draw painted.
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraHeatmapAxisSelection, LyraHeatmapMatrixGeometryChangeDetail } from './heatmap-model.js';

export type AxisTargetTemplates = { readonly rows: TemplateResult | typeof nothing; readonly cols: TemplateResult | typeof nothing };

/** Selected and interactive cell counts per row and column. */
export interface AxisSelectionCounts {
  readonly rowTotal: number[];
  readonly rowSelected: number[];
  readonly colTotal: number[];
  readonly colSelected: number[];
}

export interface AxisTargetsInput {
  readonly mode: Exclude<LyraHeatmapAxisSelection, 'none'>;
  readonly geometry: Readonly<LyraHeatmapMatrixGeometryChangeDetail>;
  readonly rowCount: number;
  readonly colCount: number;
  readonly counts: AxisSelectionCounts;
  /** The label that last held focus on each axis. */
  readonly focus: { readonly row: number; readonly col: number };
  readonly frozenRows: boolean;
  readonly frozenCols: boolean;
  readonly label: (axis: 'row' | 'col', index: number) => string;
  readonly onClick: (event: MouseEvent) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
}

export function renderHeatmapAxisTargets(input: AxisTargetsInput): AxisTargetTemplates {
  const { mode, geometry, rowCount, colCount, counts } = input;
  const { padLeft, padTop, cellSize } = geometry;
  const rowHeight = geometry.rowHeight ?? cellSize;
  // The roving tab stop: the last focused label while it is still enabled, else the first enabled
  // label, so a disabled leading label or a data shrink never leaves an axis with no tab stop.
  const tabStop = (axis: 'row' | 'col', count: number): number => {
    const totals = axis === 'row' ? counts.rowTotal : counts.colTotal;
    const focused = input.focus[axis];
    if (focused < count && (totals[focused] ?? 0) > 0) return focused;
    return Array.from({ length: count }, (_v, index) => index).find((index) => (totals[index] ?? 0) > 0) ?? -1;
  };
  const stops = { row: tabStop('row', rowCount), col: tabStop('col', colCount) };
  const button = (axis: 'row' | 'col', index: number, style: Record<string, string>) => {
    const total = (axis === 'row' ? counts.rowTotal : counts.colTotal)[index] ?? 0;
    const pressed = total > 0 && (axis === 'row' ? counts.rowSelected : counts.colSelected)[index] === total;
    return html`<button
      part=${axis === 'row'
        ? (pressed ? 'row-label row-label-pressed' : 'row-label')
        : (pressed ? 'col-label col-label-pressed' : 'col-label')}
      class="axis-target"
      type="button"
      data-axis=${axis}
      data-axis-index=${index}
      aria-label=${input.label(axis, index)}
      aria-pressed=${pressed ? 'true' : 'false'}
      ?disabled=${total === 0}
      tabindex=${stops[axis] === index ? '0' : '-1'}
      style=${styleMap(style)}
      @click=${input.onClick}
      @keydown=${input.onKeyDown}
    ></button>`;
  };
  const rows = mode === 'rows' || mode === 'both';
  const cols = mode === 'cols' || mode === 'both';
  return {
    rows: rows
    ? html`<div class="axis-targets" ?data-frozen-rows=${input.frozenRows}
        style=${styleMap({ inlineSize: `${padLeft}px`, blockSize: `${padTop + rowCount * rowHeight}px` })}
        >${Array.from({ length: rowCount }, (_v, i) => button('row', i, {
          insetInlineStart: '0px', insetBlockStart: `${padTop + i * rowHeight}px`, inlineSize: `${padLeft}px`, blockSize: `${rowHeight}px`,
        }))}</div>`
    : nothing,
    cols: cols
    ? html`<div class="axis-targets" ?data-frozen-cols=${input.frozenCols}
        style=${styleMap({ inlineSize: `${padLeft + colCount * cellSize}px`, blockSize: `${padTop}px` })}
        >${Array.from({ length: colCount }, (_v, i) => button('col', i, {
          insetInlineStart: `${padLeft + i * cellSize}px`, insetBlockStart: '0px', inlineSize: `${cellSize}px`, blockSize: `${padTop}px`,
        }))}</div>`
    : nothing,
  };
}
