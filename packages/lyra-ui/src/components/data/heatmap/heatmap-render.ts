import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { styleMap } from '../../../internal/style-map.js';
import type { AxisSelectionCounts, AxisTargetTemplates } from './heatmap-axis-targets.js';
import { cellIdentity, cellKey, samePos, type HeatmapCells } from './heatmap-cells.js';
import { calendarCellRect } from './heatmap-grid-navigation.js';
import type { HeatmapLayout } from './heatmap-layout.js';
import { MAX_ACCESSIBLE_HEATMAP_CELLS } from './heatmap-limits.js';
import type { CellPos, HeatmapAnnotation, LyraHeatmapLegendPlacement } from './heatmap-model.js';
import type { HeatmapSelection } from './heatmap-selection.js';

export function computeHeatmapAxisSelectionCounts(
  cells: HeatmapCells,
  selection: HeatmapSelection,
): AxisSelectionCounts {
  const counts = {
    rowTotal: [] as number[],
    rowSelected: [] as number[],
    colTotal: [] as number[],
    colSelected: [] as number[],
  };
  const selected = selection.current;
  for (const pos of cells.positions()) {
    const { row, col } = selection.coordinates(pos);
    const on = selected.has(cellKey(pos)) ? 1 : 0;
    counts.rowTotal[row] = (counts.rowTotal[row] ?? 0) + 1;
    counts.colTotal[col] = (counts.colTotal[col] ?? 0) + 1;
    counts.rowSelected[row] = (counts.rowSelected[row] ?? 0) + on;
    counts.colSelected[col] = (counts.colSelected[col] ?? 0) + on;
  }
  return counts;
}

export function findHeatmapAxisRescueTarget(
  root: ShadowRoot,
  axis: string | undefined,
  matrixSourceActive: boolean,
  accessibleCells: boolean,
): HTMLElement | null {
  return root.querySelector<HTMLElement>(`.axis-target[data-axis="${axis}"][tabindex="0"]:enabled`) ??
    root.querySelector<HTMLElement>('.axis-target[tabindex="0"]:enabled') ??
    (matrixSourceActive
      ? root.querySelector<HTMLElement>('[data-source-entry]')
      : accessibleCells
        ? root.querySelector<HTMLElement>('[part="cell"][tabindex="0"]')
        : root.querySelector<HTMLElement>('[part="canvas"]')) ??
    root.querySelector<HTMLElement>('[part="base"]');
}

export function handleHeatmapAxisKeyDown(
  event: KeyboardEvent,
  onFocusMove: (axis: 'row' | 'col', index: number) => void,
): void {
  if (shouldIgnoreNavigationKey(event)) return;
  const target = event.currentTarget as HTMLElement;
  const axis = target.dataset['axis'] === 'row' ? 'row' : 'col';
  const buttons = Array.from(target.parentElement!.querySelectorAll<HTMLButtonElement>('.axis-target:not([disabled])'));
  const position = buttons.indexOf(target as HTMLButtonElement);
  // policy-allow(rtl-arrow-keys): matrix column axis labels keep physical LTR grid geometry under dir="rtl".
  const back = axis === 'row' ? 'ArrowUp' : 'ArrowLeft';
  const forward = axis === 'row' ? 'ArrowDown' : 'ArrowRight';
  const nextPosition = event.key === back ? position - 1 : event.key === forward ? position + 1
    : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : undefined;
  if (nextPosition === undefined) return;
  event.preventDefault();
  const next = buttons[Math.max(0, Math.min(buttons.length - 1, nextPosition))];
  if (!next || next === target) return;
  target.setAttribute('tabindex', '-1');
  next.setAttribute('tabindex', '0');
  next.focus();
  onFocusMove(axis, Number(next.dataset['axisIndex']));
}

export function renderHeatmapAccessibleCells(params: {
  readonly accessibleCells: boolean;
  readonly start: number;
  readonly cells: HeatmapCells;
  readonly layout: HeatmapLayout;
  readonly selection: HeatmapSelection;
  readonly focusedCell: CellPos | null;
  readonly internalAriaLabel: string;
  readonly multiple: boolean;
  readonly resolveCellText: (pos: CellPos) => string;
  readonly onCellFocus: (event: FocusEvent) => void;
  readonly onCellClick: (event: MouseEvent) => void;
  readonly onCellKeyDown: (event: KeyboardEvent) => void;
}): TemplateResult {
  if (!params.accessibleCells) return html``;
  const { cells, layout, selection } = params;
  const positions = cells.positions();
  const tabStop = params.focusedCell ?? positions[0] ?? null;
  const renderedPositions = positions.slice(params.start, params.start + MAX_ACCESSIBLE_HEATMAP_CELLS);
  const renderedRows = new Map<number, CellPos[]>();
  for (const pos of renderedPositions) {
    const rowIndex = 'week' in pos ? pos.weekday + 1 : pos.row + 1;
    const row = renderedRows.get(rowIndex);
    if (row) row.push(pos);
    else renderedRows.set(rowIndex, [pos]);
  }
  const rowCount = cells.mode === 'calendar' ? 7 : cells.matrix.rowLabels.length;
  const colCount = cells.mode === 'calendar' ? cells.calendar.weekCount : cells.matrix.colLabels.length;
  const calendar = cells.mode === 'calendar' ? layout.calendarGeometry() : undefined;
  return html`
    <div
      part="cells"
      role="grid"
      aria-label=${params.internalAriaLabel}
      aria-rowcount=${rowCount}
      aria-colcount=${colCount}
      aria-multiselectable=${params.multiple ? 'true' : nothing}
    >
      ${[...renderedRows].map(
        ([rowIndex, rowPositions]) => html`
          <div class="cell-row" role="row" aria-rowindex=${rowIndex}>
            ${rowPositions.map((pos) => {
              const rect = calendar && 'week' in pos
                ? calendarCellRect(pos.week, pos.weekday, calendar)
                : layout.accessibleCellRect(pos);
              const key = cellKey(pos);
              const colIndex = 'week' in pos ? pos.week + 1 : pos.col + 1;
              return html`
                <button
                  part="cell"
                  class="cell"
                  type="button"
                  role="gridcell"
                  aria-colindex=${colIndex}
                  data-cell-key=${key}
                  data-cell-identity=${cellIdentity(pos)}
                  aria-label=${params.resolveCellText(pos)}
                  aria-selected=${selection.contains(pos) ? 'true' : 'false'}
                  tabindex=${samePos(tabStop, pos) ? '0' : '-1'}
                  style=${styleMap({
                    insetInlineStart: `${rect.x}px`,
                    insetBlockStart: `${rect.y}px`,
                    inlineSize: `${rect.w}px`,
                    blockSize: `${rect.h}px`,
                  })}
                  @focus=${params.onCellFocus}
                  @click=${params.onCellClick}
                  @keydown=${params.onCellKeyDown}
                ></button>
              `;
            })}
          </div>
        `,
      )}
    </div>
  `;
}

export function renderHeatmapTooltip(params: {
  readonly pos: CellPos | null;
  readonly anchor: { readonly style: Record<string, string>; readonly below: boolean } | null;
  readonly direction: 'ltr' | 'rtl';
  readonly resolveCellText: (pos: CellPos) => string;
}): TemplateResult {
  const { pos, anchor, direction } = params;
  return html`<div
    part="tooltip"
    class=${anchor?.below ? 'tooltip-below' : nothing}
    dir=${pos ? direction : nothing}
    ?hidden=${!pos}
    style=${styleMap(anchor?.style ?? {})}
    >${pos ? params.resolveCellText(pos) : ''}</div
  >`;
}

export function renderHeatmapLegend(params: {
  readonly annotations: readonly HeatmapAnnotation[];
  readonly renderScale: () => TemplateResult;
  readonly withoutLegendCaption: boolean;
  readonly valueLabel: string;
}): TemplateResult {
  const labeledAnnotations = params.annotations.filter((a) => a.label);
  // Keep leading whitespace intact so legend markup remains stable.
  return html`<div part="legend">
          ${params.renderScale()}
          ${params.withoutLegendCaption ? nothing : html`<span part="legend-value-label">${params.valueLabel}</span>`}
          ${labeledAnnotations.map(
            (a) =>
              html`<span part="legend-annotation"
                ><span class="ring-swatch"></span>${a.label}</span
              >`,
          )}
          <slot name="legend"></slot>
        </div>`;
}

export function renderHeatmapGridSurface(params: {
  readonly accessibleCells: boolean;
  readonly internalAriaLabel: string;
  readonly overlayRevision: number;
  readonly accessibleStart: number;
  readonly freezesRowLabels: boolean;
  readonly freezesColLabels: boolean;
  readonly hasScrollport: boolean;
  readonly legendPlacement: LyraHeatmapLegendPlacement;
  readonly withoutLegend: boolean;
  readonly axisTargets: AxisTargetTemplates;
  readonly renderAccessibleCells: () => TemplateResult;
  readonly renderTooltip: () => TemplateResult;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerLeave: () => void;
  readonly onCanvasClick: (event: MouseEvent) => void;
  readonly onCanvasKeyDown: (event: KeyboardEvent) => void;
  readonly onCanvasFocusChange: (event: FocusEvent) => void;
}): TemplateResult {
  const surface = html`
    <canvas
      part="canvas"
      tabindex=${params.accessibleCells ? '-1' : '0'}
      aria-hidden=${params.accessibleCells ? 'true' : nothing}
      role=${params.accessibleCells ? nothing : 'application'}
      aria-label=${params.accessibleCells ? nothing : params.internalAriaLabel}
      @pointermove=${params.onPointerMove}
      @pointerleave=${params.onPointerLeave}
      @click=${params.onCanvasClick}
      @keydown=${params.onCanvasKeyDown}
      @focus=${params.onCanvasFocusChange}
      @blur=${params.onCanvasFocusChange}
    ></canvas>
    ${guard([params.overlayRevision, params.accessibleStart], params.renderAccessibleCells)}
    ${params.freezesRowLabels ? html`<canvas part="row-labels" aria-hidden="true"></canvas>` : nothing}
    ${params.axisTargets.rows}
    ${params.freezesColLabels ? html`<canvas part="col-labels" aria-hidden="true"></canvas>` : nothing}
    ${params.axisTargets.cols}
  `;
  if (!params.hasScrollport) {
    return params.legendPlacement === 'top' && !params.withoutLegend
      ? html`<div class="surface-frame">${surface}${params.renderTooltip()}</div>`
      : surface;
  }
  return html`<div part="grid">
    <div class="grid-stack">${surface}${params.renderTooltip()}</div>
  </div>`;
}
