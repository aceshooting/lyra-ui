import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { parseIsoDate } from './calendar-grid.js';
import type { HeatmapCells } from './heatmap-cells.js';
import type { HeatmapLayout } from './heatmap-layout.js';
import { MAX_HEATMAP_DECORATIONS } from './heatmap-limits.js';
import type { LyraHeatmapMatrixReducer } from './heatmap-matrix-source.js';
import type { CalendarCellPos, HeatmapSelectedCell, MatrixCellPos } from './heatmap-model.js';
import type { HeatmapSourceMessages } from './heatmap-source-view.js';

/** The messages that the helpers of this component look up through its `localize`. The closed set keeps
 *  other messages out of the default strings of the component. */
export type HeatmapMessageKey =
  | 'heatmapCalendarCellLabel'
  | 'heatmapCalendarLabel'
  | 'heatmapDecorationLimit'
  | 'heatmapDefaultColLabel'
  | 'heatmapDefaultRowLabel'
  | 'heatmapInputLimit'
  | 'heatmapMatrixCellLabel'
  | 'heatmapMatrixLabel'
  | 'heatmapNoDataValue'
  | 'heatmapProjectionLimit'
  | 'heatmapSelectedCellLabel'
  | 'heatmapSelectedCount'
  | 'heatmapSourceExactWindow'
  | 'heatmapSourceKeyboardHelp'
  | 'heatmapSourceMax'
  | 'heatmapSourceMean'
  | 'heatmapSourceMin'
  | 'heatmapSourceRangeLabel'
  | 'heatmapSourceSummary';

export type HeatmapLocalizeFn = (
  key: HeatmapMessageKey,
  values?: Record<string, string | number>,
) => string;

/** Properties whose change requires repaints (or selective focus/selection repaints). */
export const HEATMAP_REDRAW_PROPERTIES: readonly string[] = [
  'data',
  'maxCells',
  'cellSize',
  'rowHeight',
  'cellGapX',
  'cellGapY',
  'cellRadius',
  'colLabelInterval',
  'maxCellSize',
  'minCellSize',
  'valueLabel',
  'scale',
  'domain',
  'midpoint',
  'fitToWidth',
  'fitCalendarWindow',
  'rowLabelWidth',
  'colLabelHeight',
  'colLabelRotation',
  'bucketCount',
  'annotations',
  'focusedCell',
  'colorSteps',
  'cellColor',
  'selectedCell',
  'selectedCells',
  'multiple',
  'axisSelection',
  'selectionPreview',
  'legendStops',
  // Both can move the canvas into another wrapper, which renders a new, blank one.
  'legendPlacement',
  'withoutLegend',
  'accessibleCells',
  'locale',
  'stickyLabels',
  'fill',
  'fitBlock',
];

export function exportHeatmapCanvasPng(
  ownerDocument: Document,
  canvas: HTMLCanvasElement,
  rowBand: HTMLCanvasElement | null,
  colBand: HTMLCanvasElement | null,
): string {
  if (canvas.width <= 0 || canvas.height <= 0) return '';
  try {
    if (!rowBand && !colBand) return canvas.toDataURL('image/png');
    const composite = ownerDocument.createElement('canvas');
    composite.width = canvas.width;
    composite.height = canvas.height;
    const context = composite.getContext('2d');
    if (!context) return '';
    context.drawImage(canvas, 0, 0);
    if (rowBand && rowBand.width > 0 && rowBand.height > 0) context.drawImage(rowBand, 0, 0);
    if (colBand && colBand.width > 0 && colBand.height > 0) context.drawImage(colBand, 0, 0);
    return composite.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** Syncs the custom legend gradient variable onto the host from bounded `colorSteps`. */
export function syncHeatmapColorStepsGradient(
  host: HTMLElement,
  withoutLegend: boolean,
  rawColorSteps: readonly string[],
): void {
  const colorSteps = withoutLegend ? [] : rawColorSteps.map(sanitizeCssColor);
  if (colorSteps.length >= 2 && colorSteps.every((color): color is string => color !== undefined)) {
    host.style.setProperty('--lr-heatmap-color-steps-gradient', `linear-gradient(to right, ${colorSteps.join(', ')})`);
  } else {
    host.style.removeProperty('--lr-heatmap-color-steps-gradient');
  }
}

export function formatHeatmapMatrixCellText(
  cells: HeatmapCells,
  pos: MatrixCellPos,
  localize: HeatmapLocalizeFn,
  formatLocaleNumber: (value: number) => string,
  formatNumericValue: (value: number) => string,
): string {
  const rowLabel =
    cells.matrix.rowLabels[pos.row] ??
    localize('heatmapDefaultRowLabel', { n: formatLocaleNumber(pos.row + 1) });
  const colLabel =
    cells.matrix.colLabels[pos.col] ??
    localize('heatmapDefaultColLabel', { n: formatLocaleNumber(pos.col + 1) });
  const v = cells.matrix.values[pos.row]?.[pos.col];
  const valueText =
    v == null || cells.isNoData(v)
      ? localize('heatmapNoDataValue')
      : formatNumericValue(v);
  return localize('heatmapMatrixCellLabel', { row: rowLabel, col: colLabel, value: valueText });
}

export function formatHeatmapCalendarCellText(
  cells: HeatmapCells,
  pos: CalendarCellPos,
  locale: string,
  localize: HeatmapLocalizeFn,
  formatNumericValue: (value: number) => string,
): string {
  const { date, value } = cells.calendarCellAt(pos);
  const label = getDateTimeFormat(locale || undefined, {
    month: 'short',
    day: 'numeric',
    calendar: 'gregory',
    timeZone: 'UTC',
  }).format(parseIsoDate(date));
  const valueText = cells.isNoData(value)
    ? localize('heatmapNoDataValue')
    : formatNumericValue(value);
  return localize('heatmapCalendarCellLabel', { date: label, value: valueText });
}

export function buildHeatmapProjectionDescription(
  cells: HeatmapCells,
  localize: HeatmapLocalizeFn,
  formatLocaleNumber: (value: number) => string,
): string {
  const messages: string[] = [];
  if (cells.cellProjectionTruncated) {
    messages.push(
      localize('heatmapProjectionLimit', { count: formatLocaleNumber(cells.projectedCellCount()) }),
    );
  }
  if (cells.decorationProjectionTruncated) {
    messages.push(
      localize('heatmapDecorationLimit', { count: formatLocaleNumber(MAX_HEATMAP_DECORATIONS) }),
    );
  }
  if (cells.ownedInputTruncated) messages.push(localize('heatmapInputLimit'));
  return messages.join(' ');
}

export function buildHeatmapSelectedCellDescription(params: {
  readonly multiple: boolean;
  readonly selectedCount: number;
  readonly selectedCell: HeatmapSelectedCell | null;
  readonly cells: HeatmapCells;
  readonly localize: HeatmapLocalizeFn;
  readonly formatLocaleNumber: (value: number) => string;
  readonly calendarCellText: (pos: CalendarCellPos) => string;
  readonly matrixCellText: (pos: MatrixCellPos) => string;
}): string {
  const { multiple, selectedCount, selectedCell, cells, localize, formatLocaleNumber } = params;
  if (multiple) {
    return selectedCount
      ? localize('heatmapSelectedCount', { count: formatLocaleNumber(selectedCount) })
      : '';
  }
  if (!selectedCell) return '';
  if (cells.mode === 'calendar') {
    if (selectedCell.date == null) return '';
    const match = cells.byDate.get(selectedCell.date);
    if (!match) return '';
    return localize('heatmapSelectedCellLabel', {
      cell: params.calendarCellText({ week: match.week, weekday: match.weekday, date: match.date }),
    });
  }
  const position = cells.selectedMatrixPosition();
  if (!position) return '';
  return localize('heatmapSelectedCellLabel', { cell: params.matrixCellText(position) });
}

export function computeHeatmapHostSemantics(params: {
  readonly cells: HeatmapCells;
  readonly label: string | null;
  readonly description: string | null;
  readonly valueLabel: string;
  readonly selectedText: string;
  readonly projectionDescription: string;
  readonly localize: HeatmapLocalizeFn;
  readonly formatLocaleNumber: (value: number) => string;
  readonly formatNumericValue: (value: number) => string;
}): { readonly generatedAriaLabel: string; readonly accessibleDescription: string } {
  const { cells, valueLabel, localize, formatLocaleNumber, formatNumericValue } = params;
  const bounds = cells.range;
  const range = bounds
    ? `${formatNumericValue(bounds[0])}–${formatNumericValue(bounds[1])}`
    : localize('heatmapNoDataValue');
  let summary: string;
  if (cells.mode === 'calendar') {
    summary = localize('heatmapCalendarLabel', {
      days: formatLocaleNumber(cells.calendar.cells.length),
      label: valueLabel,
      range,
    });
  } else {
    summary = localize('heatmapMatrixLabel', {
      rows: formatLocaleNumber(cells.matrix.rowLabels.length),
      cols: formatLocaleNumber(cells.matrix.colLabels.length),
      label: valueLabel,
      range,
    });
  }
  const authoredLabel = normalizeLabel(params.label);
  const accessibleDescription = normalizeLabel(params.description) ?? (authoredLabel ? summary : '');
  const generatedAriaLabel = [authoredLabel ?? summary, params.selectedText, params.projectionDescription]
    .filter(Boolean)
    .join(' ');
  return { generatedAriaLabel, accessibleDescription };
}

export function computeDeferredFitContained(
  deferred: boolean,
  fitToWidth: boolean,
  clientWidth: number,
  cells: HeatmapCells,
  layout: HeatmapLayout,
): boolean {
  if (!deferred || !fitToWidth || clientWidth <= 0) return false;
  const width = cells.mode === 'calendar'
    ? layout.columnXFor(Math.max(1, cells.calendar.weekCount))
    : layout.matrixPadLeft + cells.matrix.colLabels.length * layout.matrixCellSize(cells.matrix.colLabels.length);
  return width <= clientWidth;
}

export function measureHeatmapTooltipBox(
  tooltip: HTMLElement | null,
  view: Window | null,
): { readonly inline: number; readonly block: number } | undefined {
  if (!tooltip || tooltip.hidden) return undefined;
  const gap = view
    ? Math.abs(finiteNumber(Number.parseFloat(view.getComputedStyle(tooltip).marginBlockStart), 0))
    : 0;
  return { inline: tooltip.offsetWidth, block: tooltip.offsetHeight + gap };
}

export function createHeatmapSourceMessages(
  localize: HeatmapLocalizeFn,
  getReducer: () => LyraHeatmapMatrixReducer,
): HeatmapSourceMessages {
  return {
    reducerLabel: () => {
      const reducer = getReducer();
      return localize(
        reducer === 'min'
          ? 'heatmapSourceMin'
          : reducer === 'max'
            ? 'heatmapSourceMax'
            : 'heatmapSourceMean',
      );
    },
    rangeLabel: values => localize('heatmapSourceRangeLabel', values),
    summary: values => localize('heatmapSourceSummary', values),
    exactWindow: values => localize('heatmapSourceExactWindow', values),
    keyboardHelp: () => localize('heatmapSourceKeyboardHelp'),
  };
}
