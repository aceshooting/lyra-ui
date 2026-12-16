import { html, nothing, type PropertyValues, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { csvLines, csvRow, type LyraResolvedCsvTextOptions } from '../../../internal/csv.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { mayRestoreHostFocus } from '../../../internal/active-element.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { sqrtStep } from './heatmap-scale.js';
import { MAX_HEATMAP_CELLS } from './heatmap-limits.js';
import { HeatmapMatrixSourceController, type MatrixExactRecord } from './heatmap-matrix-source-controller.js';
export { HeatmapMatrixSourceController } from './heatmap-matrix-source-controller.js';
import type { LyraHeatmapMatrixReducer, LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapTile } from './heatmap-matrix-source.js';
import type { HeatmapData, HeatmapSelectedCell, HeatmapSelectionSource, MatrixCellPos, CalendarCellPos } from './heatmap-model.js';
import { FALLBACK_FOCUS_RING_COLOR, FALLBACK_NO_DATA_FILL, FALLBACK_SELECTED_COLOR, MAX_CANVAS_DIMENSION, RAMP_STEPS, ignoresGridKey } from './heatmap-config.js';

type CellCallback<R> = (pos: MatrixCellPos | CalendarCellPos, value: number) => R;

/** The heatmap members the matrix-source view drives. The heatmap passes itself; the members it
 *  keeps private are named here so the matrix-source view has one reviewed contract with its owner. */
export interface HeatmapSourceHost extends HTMLElement, ReactiveControllerHost {
  readonly matrixSource: LyraHeatmapMatrixSource | null;
  matrixViewport: LyraHeatmapMatrixViewport | null;
  readonly matrixReducer: LyraHeatmapMatrixReducer;
  readonly data: HeatmapData;
  /** The usable pinned `domain` as an ascending pair, else `null`. */
  resolvedDomain(): [number, number] | null;
  readonly cellBudget: number;
  readonly effectiveLocale: string;
  readonly renderMessageLocale: string;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly multiple: boolean;
  readonly selectedCells: readonly HeatmapSelectedCell[];
  readonly selectedCell: HeatmapSelectedCell | null;
  readonly accessibleCells: boolean;
  readonly label: string | null;
  readonly description: string | null;
  readonly cellInteractive: CellCallback<boolean> | undefined;
  readonly cellText: CellCallback<string> | undefined;
  readonly cellColor: CellCallback<string | undefined> | undefined;
  readonly scale: string;
  readonly valueLabel: string | null | undefined;
  readonly valueFormatter: ((value: number) => string) | undefined;
  readonly strings: unknown;
  readonly withoutLegend: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly announcements: { announcePolite(text: string): void };
  cachedValueRange: [number, number] | null;
  drawDirty: boolean;
  canvasHasContent: boolean;
  sourceResult: number;
  sourceTooltip: { tile: LyraHeatmapTile; x: number; y: number } | null;
  sourceNeedsConfigure: boolean;
  sourceViewportInvalid: boolean;
  sourceViewportExplicit: boolean;
  sourceRevealIntent: number;
  sourceNavigationIntent: number;
  sourceBindingGeneration: number;
  localize(key: keyof LyraLocaleStrings, fallback?: string, values?: Record<string, string | number>): string;
  emit(type: string, detail: unknown): void;
  formatNumericValue(value: number): string;
  rampBucket(value: number, lo: number, hi: number, steps: number): number;
  colorRamp(steps: number, cs: CSSStyleDeclaration): { colors: string[] };
  readToken(cs: CSSStyleDeclaration, name: string, fallback: string): string;
  sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null;
  scheduleAfterUpdate(callback: () => void, key: string): void;
  renderLegend(range: [number, number] | null): TemplateResult;
  rebuildBoundedDecorations(): void;
  matrixController: HeatmapMatrixSourceController | undefined;
  sourceFocusVersion: number;
  sourceRestoringFocus: boolean;
  sourceHasSucceeded: boolean;
  sourceFailureAnnounced: boolean;
  sourceSelectedKeys: Set<string>;
  sourceSelectionKey: string;
  sourceSelectedCellsInput: unknown;
  sourceSelectedCellsEpoch: number;
  sourceWidth: number;
  readonly tooltipSize: Readonly<{ inline: number; block: number }>;
  measureTooltip(): void;
}

/** Matrix-source mode: provider-backed tiles, exact cell windows and their interaction. The
 *  heatmap imports this module dynamically when a `matrixSource` is assigned. */
  /** The source-mode share of the heatmap's `willUpdate()`. */
export function sourceWillUpdate(h: HeatmapSourceHost, changed: PropertyValues, isMounting: boolean): void {
  const controller = h.matrixController!;
  // A moving hover tooltip changes nothing the source configuration, selection or decorations
  // read, so it skips the layout read and rebuild below.
  if (!isMounting && tooltipOnly(changed)) return;
  if (!isMounting && (changed.has('locale') || changed.has('strings'))) { h.sourceRevealIntent++; h.sourceNavigationIntent++; controller.cancelExact(); }
  if (changed.has('data') || changed.has('maxCells')) h.sourceNeedsConfigure = true;
  // The legend renders beside the error, so its stops and steps stay current without a valid query.
  if (!['mean', 'min', 'max'].includes(h.matrixReducer)) { h.rebuildBoundedDecorations(); controller.fail(); return; }
  if (changed.has('matrixReducer') && controller.error) h.sourceNeedsConfigure = true;
  configureSource(h);
  if (h.sourceSelectedCellsInput !== h.selectedCells || h.sourceSelectedCellsEpoch !== controller.requests.epoch) {
    h.sourceSelectedCellsInput = h.selectedCells; h.sourceSelectedCellsEpoch = controller.requests.epoch;
    h.sourceSelectedKeys.clear();
    for (const cell of normalizeSourceSelectedCells(h)) h.sourceSelectedKeys.add(`${cell.row}:${cell.col}`);
  }
  const domain = controller.domain;
  h.cachedValueRange = h.resolvedDomain() ?? (domain ? [domain.min, domain.max] : null);
  h.rebuildBoundedDecorations();
  const focused = shadowFocusTarget(h) as HTMLElement | null;
  if (focused?.dataset['sourceRow'] !== undefined && !controller.cells.some(cell => String(cell.row) === focused.dataset['sourceRow'] && String(cell.col) === focused.dataset['sourceCol'])) {
    h.sourceRestoringFocus = true;
    try { h.shadowRoot?.querySelector<HTMLElement>('[part="source-exact-window"]')?.focus(); }
    finally { h.sourceRestoringFocus = false; }
  }
  // Whatever still holds focus inside the exact window may be removed (accessibleCells turned
  // off) or disabled (cellInteractive changed) by this render; sourceUpdated() rescues it.
  const owner = shadowFocusTarget(h) as HTMLElement | null;
  if (owner?.closest('[part="source-exact-window"]')) sourceFocusOrigins.set(h, owner);
}

/** The exact-window control that held focus when the current update began. */
const sourceFocusOrigins = new WeakMap<HeatmapSourceHost, HTMLElement>();

function tooltipOnly(changed: PropertyValues): boolean {
  return changed.size > 0 && [...changed.keys()].every(key => key === 'sourceTooltip' || key === 'tooltipSize');
}

/** `selectedCells` as canonical, de-duplicated `{ row, col }` records inside the current source,
 *  bounded like the plain selection. A non-array, a malformed entry or a fractional or
 *  out-of-range coordinate is ignored, and caller-owned extra fields never reach an event. */
function normalizeSourceSelectedCells(h: HeatmapSourceHost): { row: number; col: number }[] {
  const controller = h.matrixController!;
  const input: unknown = h.selectedCells;
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const cells: { row: number; col: number }[] = [];
  for (let index = 0; index < Math.min(input.length, MAX_HEATMAP_CELLS); index++) {
    const cell: unknown = input[index];
    if (!cell || typeof cell !== 'object') continue;
    const row = readOwnDataValue(cell, 'row'), col = readOwnDataValue(cell, 'col');
    if (typeof row !== 'number' || typeof col !== 'number' || !controller.valid(row, col)) continue;
    const key = `${row}:${col}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cells.push({ row, col });
  }
  return cells;
}

/** Moves focus off an exact-window control this update removed or disabled, to the exact
 *  window's current tab stop, the window itself, or (with accessibleCells off) the overview. */
function rescueSourceFocus(h: HeatmapSourceHost): void {
  const origin = sourceFocusOrigins.get(h);
  sourceFocusOrigins.delete(h);
  if (!origin || (origin.isConnected && !origin.hasAttribute('disabled'))) return;
  h.scheduleAfterUpdate(() => {
    if (!h.isConnected || !mayRestoreHostFocus(h, origin)) return;
    const root = h.shadowRoot;
    const target = root?.querySelector<HTMLElement>('[part="source-exact-window"] [part="cell"][tabindex="0"]:enabled') ??
      root?.querySelector<HTMLElement>('[data-source-entry]') ??
      root?.querySelector<HTMLElement>('[part="base"]');
    h.sourceRestoringFocus = true;
    try { target?.focus(); } finally { h.sourceRestoringFocus = false; }
  }, 'heatmap-source-focus');
}

/** The source-mode share of the heatmap's `updated()`. */
export function sourceUpdated(h: HeatmapSourceHost, changed?: PropertyValues): void {
  const controller = h.matrixController!;
  if (changed && tooltipOnly(changed)) {
    if (h.sourceTooltip) h.scheduleAfterUpdate(() => h.measureTooltip(), 'heatmap-tooltip-metrics');
    return;
  }
  rescueSourceFocus(h);
  if (controller.error) {
    if (h.sourceHasSucceeded && !h.sourceFailureAnnounced) h.announcements.announcePolite(h.localize('heatmapSourceError'));
    h.sourceFailureAnnounced = true;
  } else if (!controller.loading) { h.sourceHasSucceeded = true; h.sourceFailureAnnounced = false; }
  paintSource(h);
  const selected = h.selectedCell;
  const selectionKey = `${controller.requests.epoch}:${h.multiple}:${selected?.row}:${selected?.col}`;
  if (selectionKey !== h.sourceSelectionKey) {
    h.sourceSelectionKey = selectionKey;
    controller.selected = null;
    // Multiple mode paints selectedCells; the single selectedCell needs no exact record there.
    if (!h.multiple && selected?.row !== undefined && selected.col !== undefined && controller.valid(selected.row, selected.col)) {
      const epoch = controller.requests.epoch, source = h.matrixSource;
      void controller.exact(selected.row, selected.col).then(cell => {
        if (cell && sourceCurrent(h, source, epoch) && h.sourceSelectionKey === selectionKey) {
          controller.selected = cell; h.sourceResult++;
        }
      });
    }
  }
  if (h.accessibleCells && controller.viewport && !controller.error) {
    const cursor = controller.cursor;
    void controller.ensureWindow(cursor?.row ?? controller.viewport.rowStart, cursor?.col ?? controller.viewport.columnStart);
  }
  if (h.sourceTooltip) {
    h.scheduleAfterUpdate(() => h.measureTooltip(), 'heatmap-tooltip-metrics');
  }
}

/** Focus an exact source coordinate without selecting it. Pans an explicit viewport when needed. */
export async function revealSource(h: HeatmapSourceHost, row: number, col: number): Promise<boolean> {
  const source = h.matrixSource, intent = ++h.sourceRevealIntent;
  if (!source || !h.isConnected) return false;
  const owner = h.ownerDocument, generation = h.sourceBindingGeneration;
  const currentIntent = () => intent === h.sourceRevealIntent && generation === h.sourceBindingGeneration && h.matrixSource === source && h.isConnected && h.ownerDocument === owner;
  if (!h.matrixController) {
    await h.updateComplete;
  }
  const controller = h.matrixController;
  if (!controller || !currentIntent()) return false;
  controller.retainWindowFor(row, col);
  if (!currentIntent()) return false;
  await h.updateComplete;
  if (!currentIntent()) return false;
  if (h.matrixSource !== source || !controller.valid(row, col) || controller.error) return false;
  const viewport = controller.viewport;
  if (viewport && h.matrixViewport && (row < viewport.rowStart || row >= viewport.rowEnd || col < viewport.columnStart || col >= viewport.columnEnd)) {
    const height = viewport.rowEnd - viewport.rowStart, width = viewport.columnEnd - viewport.columnStart;
    const rowStart = Math.max(0, Math.min(controller.rows - height, row)), columnStart = Math.max(0, Math.min(controller.cols - width, col));
    h.matrixViewport = Object.freeze({ rowStart, rowEnd: rowStart + height, columnStart, columnEnd: columnStart + width });
    await h.updateComplete;
    if (!currentIntent()) return false;
  }
  const focusBoundary = (): Element | null =>
    activeElementIn(h.getRootNode() as Document | ShadowRoot) ?? activeElementIn(h.ownerDocument);
  const focusBefore = focusBoundary();
  const focusVersion = h.sourceFocusVersion;
  const epoch = controller.requests.epoch;
  const current = () => currentIntent() && sourceCurrent(h, source, epoch) && focusVersion === h.sourceFocusVersion;
  const cell = await controller.exact(row, col);
  if (!cell || !current()) return false;
  const cellInteractive = h.cellInteractive;
  if (!current()) return false;
  const interactive = cellInteractive?.call(h, { row, col }, cell.value ?? Number.NaN) ?? true;
  if (!interactive || !current()) return false;
  const label = sourceCellLabel(h, cell, current);
  if (!current()) return false;
  controller.cursor = cell;
  if (h.accessibleCells && !await controller.ensureWindow(row, col)) return false;
  if (!current()) return false;
  h.sourceResult++;
  await h.updateComplete;
  if (!current()) return false;
  const control = h.shadowRoot?.querySelector<HTMLElement>(`[data-source-row="${row}"][data-source-col="${col}"]`) ?? h.shadowRoot?.querySelector<HTMLElement>('[data-source-entry]');
  if (focusBoundary() !== focusBefore) return false;
  h.sourceRestoringFocus = true;
  try { control?.focus(); } finally { h.sourceRestoringFocus = false; }
  if (current()) h.announcements.announcePolite(label);
  return Boolean(control) && current();
}
function sourceCurrent(h: HeatmapSourceHost, source: LyraHeatmapMatrixSource | null, epoch: number): boolean {
  return h.isConnected && h.matrixSource === source && h.matrixController!.requests.epoch === epoch;
}
function configureSource(h: HeatmapSourceHost): void {
  const controller = h.matrixController!;
  if (!h.matrixSource || !controller) return;
  const width = Math.floor(Math.min(MAX_CANVAS_DIMENSION, Math.max(0, h.getBoundingClientRect().width)));
  if (width <= 0) return;
  if (!h.sourceNeedsConfigure && width === h.sourceWidth) return;
  h.sourceWidth = width; h.sourceNeedsConfigure = false;
  h.sourceTooltip = null;
  const data: unknown = h.data;
  const kind = data !== null && typeof data === 'object' ? readOwnDataValue(data, 'kind') : undefined;
  if (h.sourceViewportInvalid || kind !== 'matrix' || !['mean', 'min', 'max'].includes(h.matrixReducer)) { controller.fail(); return; }
  controller.configure(h.matrixSource, h.matrixViewport, h.sourceViewportExplicit,
    Math.min(h.cellBudget, Math.max(1, width * width)));
  h.sourceViewportExplicit = false;
}
function sourceValueLabel(h: HeatmapSourceHost, value: number | null): string {
  return value === null ? h.localize('heatmapNoDataValue') : h.formatNumericValue(value);
}

export interface HeatmapSourceMessages {
  reducerLabel(): string;
  rangeLabel(values: Record<string, string | number>): string;
  summary(values: Record<string, string | number>): string;
  exactWindow(values: Record<string, string | number>): string;
  keyboardHelp(): string;
}

function sourceRangeLabel(h: HeatmapSourceHost, messages: HeatmapSourceMessages, tile: LyraHeatmapTile): string {
  const number = getNumberFormat(h.effectiveLocale);
  return messages.rangeLabel({
    rowStart: number.format(tile.rowStart + 1),
    rowEnd: number.format(tile.rowEnd),
    columnStart: number.format(tile.columnStart + 1),
    columnEnd: number.format(tile.columnEnd),
    valid: number.format(tile.validCount),
    count: number.format(tile.count),
    min: sourceValueLabel(h, tile.min),
    max: sourceValueLabel(h, tile.max),
    reducer: messages.reducerLabel(),
    value: sourceValueLabel(h, sourceTileValue(h, tile)),
  });
}
/** The viewport cell under a pointer; `null` outside the canvas or for an unsized canvas, which has
 *  no cell geometry to divide by. The far edge itself (a fraction of exactly 1) belongs to the
 *  last row/column rather than to the cell past the viewport. */
function sourcePointerCell(
  viewport: LyraHeatmapMatrixViewport,
  canvas: HTMLCanvasElement,
  event: MouseEvent,
): { row: number; col: number; fx: number; fy: number } | null {
  const bounds = canvas.getBoundingClientRect();
  if (!(bounds.width > 0) || !(bounds.height > 0)) return null;
  const fx = (event.clientX - bounds.left) / bounds.width;
  const fy = (event.clientY - bounds.top) / bounds.height;
  if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) return null;
  const row = Math.min(viewport.rowEnd - 1, viewport.rowStart + Math.floor(fy * (viewport.rowEnd - viewport.rowStart)));
  const col = Math.min(viewport.columnEnd - 1, viewport.columnStart + Math.floor(fx * (viewport.columnEnd - viewport.columnStart)));
  return { row, col, fx, fy };
}
function sourceHover(h: HeatmapSourceHost, event: MouseEvent): void {
  const controller = h.matrixController!;
  const viewport = controller.viewport;
  if (!viewport || controller.loading || controller.error) return;
  const canvas = event.currentTarget as HTMLCanvasElement;
  const point = sourcePointerCell(viewport, canvas, event);
  const tile = point ? sourceTileAt(h, point.row, point.col) : undefined;
  if (!point || !tile) {
    if (h.sourceTooltip) h.sourceTooltip = null;
    return;
  }
  // Whole CSS pixels: a sub-pixel move re-renders nothing visible, so it schedules no update.
  const x = Math.round(canvas.offsetLeft + point.fx * canvas.offsetWidth);
  const y = Math.round(canvas.offsetTop + point.fy * canvas.offsetHeight);
  const current = h.sourceTooltip;
  if (current && current.tile === tile && current.x === x && current.y === y) return;
  h.sourceTooltip = { tile, x, y };
}
function sourceTileValue(h: HeatmapSourceHost, tile: LyraHeatmapTile): number | null {
  return tile.validCount === 0 ? null : h.matrixReducer === 'mean' ? tile.sum / tile.validCount : tile[h.matrixReducer];
}
function sourceRange(h: HeatmapSourceHost, tile: LyraHeatmapTile): void {
  const controller = h.matrixController!;
  if (!h.matrixSource || controller.error || controller.loading || controller.revision === undefined) return;
  h.emit('lr-matrix-range-select', Object.freeze({ ...tile, revision: controller.revision }));
}
async function sourceActivate(h: HeatmapSourceHost, row: number, col: number, origin: HeatmapSelectionSource = 'keyboard'): Promise<void> {
  const controller = h.matrixController!;
  const source = h.matrixSource, epoch = controller.requests.epoch;
  if (!source) return;
  const cell = await controller.exact(row, col);
  if (!cell || !sourceCurrent(h, source, epoch)) return;
  const cellInteractive = h.cellInteractive;
  if (!sourceCurrent(h, source, epoch)) return;
  const interactive = cellInteractive?.call(h, { row, col }, cell.value ?? Number.NaN) ?? true;
  if (!interactive || !sourceCurrent(h, source, epoch)) return;
  controller.cursor = cell; h.sourceResult++;
  if (h.multiple) {
    const cells = normalizeSourceSelectedCells(h);
    const found = cells.some(cell => cell.row === row && cell.col === col);
    const next = found ? cells.filter(cell => cell.row !== row || cell.col !== col) : [...cells.slice(0, MAX_HEATMAP_CELLS - 1), { row, col }];
    if (!sourceCurrent(h, source, epoch)) return;
    h.emit('lr-selection-change', { selectedCells: next, source: origin });
    if (!sourceCurrent(h, source, epoch)) return;
  }
  h.emit('lr-cell-activate', Object.freeze({ row, col, value: cell.value ?? Number.NaN }));
}
function sourceTileAt(h: HeatmapSourceHost, row: number, col: number): LyraHeatmapTile | undefined {
  return h.matrixController!.tiles.find(tile => row >= tile.rowStart && row < tile.rowEnd && col >= tile.columnStart && col < tile.columnEnd);
}
function sourceClick(h: HeatmapSourceHost, event: MouseEvent): void {
  const controller = h.matrixController!, viewport = controller.viewport;
  if (!viewport || controller.loading || controller.error) return;
  const point = sourcePointerCell(viewport, event.currentTarget as HTMLCanvasElement, event);
  if (!point) return;
  const { row, col } = point;
  const tile = sourceTileAt(h, row, col);
  if (tile?.count === 1) void sourceActivate(h, row, col, 'pointer');
  else if (tile) sourceRange(h, tile);
}
const SOURCE_KEYS = new Set(['Enter', ' ', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'End']);

async function sourceKeydown(h: HeatmapSourceHost, event: KeyboardEvent): Promise<void> {
  // An unrelated key (a lone modifier, Tab, Escape) must not supersede a navigation in flight.
  if (!SOURCE_KEYS.has(event.key) || ignoresGridKey(event)) return;
  const controller = h.matrixController!, viewport = controller.viewport;
  const source = h.matrixSource, epoch = controller.requests.epoch, navigation = ++h.sourceNavigationIntent;
  if (!source || !viewport || controller.error) return;
  const cursor = controller.cursor;
  let row = cursor?.row ?? viewport.rowStart, col = cursor?.col ?? viewport.columnStart;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (isRepeatedActivationKey(event)) return;
    if (event.shiftKey) { const tile = sourceTileAt(h, row, col); if (tile) sourceRange(h, tile); }
    else await sourceActivate(h, row, col);
    return;
  }
  let dr = 0, dc = 0;
  if (event.key === 'ArrowDown') dr = 1;
  else if (event.key === 'ArrowUp') dr = -1;
  else if (event.key === 'ArrowRight') dc = 1;
  else if (event.key === 'ArrowLeft') dc = -1;
  else if (event.key === 'PageDown') dr = Math.min(20, controller.rows);
  else if (event.key === 'PageUp') dr = -Math.min(20, controller.rows);
  // Home/End start one step outside the edge and scan inward, so a non-interactive edge cell
  // yields the nearest interactive one. Control or Meta (macOS) widens them to the whole matrix.
  else if (event.key === 'Home') { col = -1; dc = 1; if (event.ctrlKey || event.metaKey) row = 0; }
  else if (event.key === 'End') { col = controller.cols; dc = -1; if (event.ctrlKey || event.metaKey) row = controller.rows - 1; }
  else return;
  event.preventDefault();
  for (let attempt = 0; attempt < 32; attempt++) {
    const nextRow = Math.max(0, Math.min(controller.rows - 1, row + dr)), nextCol = Math.max(0, Math.min(controller.cols - 1, col + dc));
    // Clamped at the matrix edge: the same coordinate already failed, so retrying it cannot help.
    if (attempt > 0 && nextRow === row && nextCol === col) return;
    row = nextRow; col = nextCol;
    const reveal = revealSource(h, row, col), intent = h.sourceRevealIntent;
    if (await reveal) return;
    if (navigation !== h.sourceNavigationIntent || intent !== h.sourceRevealIntent || !sourceCurrent(h, source, epoch)) return;
    if (!dr && !dc) return;
  }
}
function sourceCellLabel(h: HeatmapSourceHost, cell: MatrixExactRecord, current: () => boolean): string {
  const cellText = h.cellText;
  if (!current()) return '';
  return cellText?.call(h, { row: cell.row, col: cell.col }, cell.value ?? Number.NaN) ??
    h.localize('heatmapMatrixCellLabel', undefined, { row: cell.rowLabel, col: cell.columnLabel, value: sourceValueLabel(h, cell.value) });
}
export function sourceCsv(h: HeatmapSourceHost, options: Partial<LyraResolvedCsvTextOptions> = {}): string {
  const controller = h.matrixController!;
  if (controller.loading || controller.error || !controller.tiles.length) return '';
  const header = csvRow(['rowStart', 'rowEnd', 'columnStart', 'columnEnd', 'count', 'validCount', 'min', 'max', 'sum',
    'reducer', 'value'], options);
  const rows = controller.tiles.map(tile => csvRow([
    tile.rowStart, tile.rowEnd, tile.columnStart, tile.columnEnd, tile.count, tile.validCount,
    tile.min, tile.max, tile.sum, h.matrixReducer, sourceTileValue(h, tile),
  ], options));
  return csvLines([header, ...rows], options);
}
export function paintSource(h: HeatmapSourceHost): void {
  const controller = h.matrixController!;
  if (!controller) return;
  configureSource(h);
  const viewport = controller.viewport;
  const canvas = h.shadowRoot?.querySelector<HTMLCanvasElement>('canvas');
  if (!canvas || !viewport || controller.loading || controller.error) return;
  const source = h.matrixSource!, epoch = controller.requests.epoch;
  const width = h.sourceWidth, ctx = h.sizeCanvas(canvas, width, width);
  const cs = h.ownerDocument.defaultView?.getComputedStyle(h);
  if (!ctx || !cs) {
    h.scheduleAfterUpdate(() => {
      if (sourceCurrent(h, source, epoch)) controller.fail();
    }, 'heatmap-source-canvas-failure');
    return;
  }
  const ramp = h.colorRamp(RAMP_STEPS, cs).colors, noData = h.readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL);
  const lo = h.cachedValueRange?.[0] ?? 0, hi = h.cachedValueRange?.[1] ?? 1;
  ctx.clearRect(0, 0, width, width);
  for (const tile of controller.tiles) {
    const value = sourceTileValue(h, tile);
    const magnitude = Math.max(1, Math.abs(lo), Math.abs(hi), Math.abs(value ?? 0));
    const normalized = value === null || lo === hi ? 0 : (value / magnitude - lo / magnitude) / (hi / magnitude - lo / magnitude);
    ctx.fillStyle = value === null ? noData : ramp[h.scale === 'sqrt' ? Math.max(0, sqrtStep(Math.max(0, normalized), 1, ramp.length)) : h.rampBucket(value, lo, hi, ramp.length)]!;
    ctx.fillRect((tile.columnStart - viewport.columnStart) / (viewport.columnEnd - viewport.columnStart) * width,
      (tile.rowStart - viewport.rowStart) / (viewport.rowEnd - viewport.rowStart) * width,
      (tile.columnEnd - tile.columnStart) / (viewport.columnEnd - viewport.columnStart) * width,
      (tile.rowEnd - tile.rowStart) / (viewport.rowEnd - viewport.rowStart) * width);
  }
  const cursor = controller.cursor;
  if (cursor && cursor.row >= viewport.rowStart && cursor.row < viewport.rowEnd && cursor.col >= viewport.columnStart && cursor.col < viewport.columnEnd) {
    ctx.strokeStyle = h.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR);
    ctx.strokeRect((cursor.col - viewport.columnStart) / (viewport.columnEnd - viewport.columnStart) * width,
      (cursor.row - viewport.rowStart) / (viewport.rowEnd - viewport.rowStart) * width,
      Math.max(1, width / (viewport.columnEnd - viewport.columnStart)), Math.max(1, width / (viewport.rowEnd - viewport.rowStart)));
  }
  // Multiple mode marks every normalized selectedCells entry (bounded like the selection itself);
  // single mode marks selectedCell.
  const selection: { row: number; col: number }[] = [];
  if (h.multiple) {
    for (const key of h.sourceSelectedKeys) {
      const [row, col] = key.split(':').map(Number);
      selection.push({ row: row!, col: col! });
    }
  } else {
    const selected = h.selectedCell;
    if (selected?.row !== undefined && selected.col !== undefined && controller.valid(selected.row, selected.col)) selection.push({ row: selected.row, col: selected.col });
  }
  let selectedColor: string | undefined;
  for (const { row, col } of selection) {
    if (row < viewport.rowStart || row >= viewport.rowEnd || col < viewport.columnStart || col >= viewport.columnEnd) continue;
    ctx.strokeStyle = selectedColor ??= h.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR);
    ctx.strokeRect((col - viewport.columnStart) / (viewport.columnEnd - viewport.columnStart) * width,
      (row - viewport.rowStart) / (viewport.rowEnd - viewport.rowStart) * width,
      Math.max(1, width / (viewport.columnEnd - viewport.columnStart)), Math.max(1, width / (viewport.rowEnd - viewport.rowStart)));
  }
  if (!sourceCurrent(h, source, epoch)) return;
  h.drawDirty = false;
  h.canvasHasContent = true;
}
function sourceTooltipAnchor(
  h: HeatmapSourceHost,
  tip: { readonly x: number; readonly y: number },
): { style: Record<string, string>; below: boolean } {
  const frame = h.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
  if (!frame) return { style: { left: `${tip.x}px`, top: `${tip.y}px` }, below: false };
  const canvas = h.shadowRoot?.querySelector<HTMLCanvasElement>('[part="canvas"]');
  const { inline, block } = h.tooltipSize;
  const windowEnd = frame.clientWidth;
  const windowTop = canvas ? canvas.offsetTop : 0;
  const windowBottom = frame.clientHeight;
  const below = tip.y - block < windowTop && tip.y + block <= windowBottom;
  const clamped = Math.max(inline / 2, Math.min(tip.x, windowEnd - inline / 2));
  return {
    style: { left: `${clamped}px`, top: `${tip.y}px` },
    below,
  };
}
export function renderSource(h: HeatmapSourceHost, messages: HeatmapSourceMessages): TemplateResult {
  const controller = h.matrixController!;
  const cells = controller.cells;
  const source = h.matrixSource!, epoch = controller.requests.epoch;
  // The exact window's caller callbacks run once per window and presentation inputs, not on every
  // render: a hover tooltip or a status change re-renders without re-invoking them.
  const deps = [cells, source, epoch, h.cellInteractive, h.cellText, h.cellColor, h.effectiveLocale, h.valueFormatter, h.strings,
    h.valueLabel, h.renderMessageLocale, lyraLocaleCatalogVersion(h.renderMessageLocale)];
  const memo = sourcePresentationMemo.get(h);
  if (memo && memo.deps.length === deps.length && memo.deps.every((dep, index) => dep === deps[index])) return renderSourceView(h, messages, memo.presentation);
  const presentation: SourcePresentation = new Map();
  const current = () => sourceCurrent(h, source, epoch);
  for (const cell of cells) {
    const cellInteractive = h.cellInteractive;
    if (!current()) return html``;
    const interactive = cellInteractive?.call(h, { row: cell.row, col: cell.col }, cell.value ?? Number.NaN) ?? true;
    if (!current()) return html``;
    const label = sourceCellLabel(h, cell, current);
    if (!current()) return html``;
    const cellColor = h.cellColor;
    if (!current()) return html``;
    const color = cellColor?.call(h, { row: cell.row, col: cell.col }, cell.value ?? Number.NaN);
    if (!sourceCurrent(h, source, epoch)) return html``;
    presentation.set(cell, { label, interactive, color: color ? sanitizeCssColor(color) ?? undefined : undefined });
  }
  sourcePresentationMemo.set(h, { deps, presentation });
  return renderSourceView(h, messages, presentation);
}

type SourcePresentation = Map<MatrixExactRecord, { label: string; interactive: boolean; color: string | undefined }>;
const sourcePresentationMemo = new WeakMap<HeatmapSourceHost, { deps: readonly unknown[]; presentation: SourcePresentation }>();

function renderSourceView(h: HeatmapSourceHost, messages: HeatmapSourceMessages, presentation: SourcePresentation): TemplateResult {
  const controller = h.matrixController!, viewport = controller.viewport;
  const number = (value: number) => getNumberFormat(h.effectiveLocale).format(value);
  const summary = viewport ? messages.summary({ rows: number(controller.rows), cols: number(controller.cols), rowStart: number(viewport.rowStart + 1), rowEnd: number(viewport.rowEnd), columnStart: number(viewport.columnStart + 1), columnEnd: number(viewport.columnEnd), tiles: number(controller.tiles.length) }) : h.localize('noData');
  const valueLabel = h.valueLabel == null ? h.localize('heatmapValueLabel') : h.valueLabel;
  const completeSummary = h.localize('heatmapMatrixLabel', undefined, { rows: number(controller.rows), cols: number(controller.cols), label: valueLabel, range: controller.domain ? `${h.formatNumericValue(controller.domain.min)}–${h.formatNumericValue(controller.domain.max)}` : h.localize('heatmapNoDataValue') });
  const cells = controller.cells;
  // Grouped in one pass: the exact window is row-major sorted, so each row is one contiguous run.
  const rows = new Map<number, MatrixExactRecord[]>();
  for (const cell of cells) {
    const row = rows.get(cell.row);
    if (row) row.push(cell);
    else rows.set(cell.row, [cell]);
  }
  const cursor = controller.cursor;
  const source = h.matrixSource!, epoch = controller.requests.epoch;
  const entry = cells.find(cell => presentation.get(cell)?.interactive && cell.row === cursor?.row && cell.col === cursor.col) ?? cells.find(cell => presentation.get(cell)?.interactive);
  // An empty window is only "loading" while a request is in flight; a failed or empty source has
  // no window to describe.
  const windowLabel = cells.length ? messages.exactWindow({ rowStart: number(cells[0]!.row + 1), rowEnd: number(cells[cells.length - 1]!.row + 1), columnStart: number(Math.min(...cells.map(cell => cell.col)) + 1), columnEnd: number(Math.max(...cells.map(cell => cell.col)) + 1) }) : h.localize(controller.loading ? 'loading' : 'noData');
  const authoredName = normalizeLabel(h.getAttribute('aria-label')) ?? normalizeLabel(h.label);
  const description = normalizeLabel(h.description);
  const tooltipAnchor = h.sourceTooltip ? sourceTooltipAnchor(h, h.sourceTooltip) : null;
  return html`<div part="base" aria-busy=${String(controller.loading)} @focusin=${() => { if (!h.sourceRestoringFocus) h.sourceFocusVersion++; }}>
    <p part="source-summary">${h.localize('sentencePair', undefined, { first: summary, second: completeSummary })}</p>
    <p id="source-help">${messages.keyboardHelp()}</p>
    ${description ? html`<p id="description" part="description" class="sr-only">${description}</p>` : nothing}
    ${controller.error ? html`<p part="source-error">${h.localize('heatmapSourceError')}</p>` : nothing}
    ${viewport ? html`<div class="source-axes" aria-hidden="true"><span>${number(viewport.columnStart + 1)}</span><span>${number(viewport.columnStart + Math.floor((viewport.columnEnd - viewport.columnStart - 1) / 2) + 1)}</span><span>${number(viewport.columnEnd)}</span></div>` : nothing}
    <canvas part="canvas" ?data-source-entry=${!h.accessibleCells} tabindex=${h.accessibleCells ? '-1' : '0'} role=${h.accessibleCells ? nothing : 'application'}
      aria-hidden=${h.accessibleCells ? 'true' : nothing} aria-label=${h.accessibleCells ? nothing : authoredName ?? summary}
      @click=${(e: MouseEvent) => sourceClick(h, e)} @mousemove=${(e: MouseEvent) => sourceHover(h, e)} @mouseleave=${() => { h.sourceTooltip = null; }} @keydown=${(e: KeyboardEvent) => sourceKeydown(h, e)}></canvas>
    ${h.sourceTooltip && tooltipAnchor ? html`<div part="tooltip" class=${tooltipAnchor.below ? 'tooltip-below' : nothing} dir=${h.effectiveDirection} style=${styleMap(tooltipAnchor.style)}>${sourceRangeLabel(h, messages, h.sourceTooltip.tile)}</div>` : nothing}
    ${h.accessibleCells ? html`<p>${windowLabel}</p><div part="source-exact-window" role="grid" aria-label=${authoredName ?? windowLabel}
      aria-multiselectable=${h.multiple ? 'true' : 'false'} aria-rowcount=${controller.rows} aria-colcount=${controller.cols} tabindex=${entry ? '-1' : '0'} data-source-entry @keydown=${(e: KeyboardEvent) => sourceKeydown(h, e)}>
      ${guard([presentation, entry, h.multiple, h.multiple ? h.selectedCells : h.selectedCell, epoch], () => [...rows].map(([row, rowCells]) => html`<div role="row" aria-rowindex=${row + 1}>${rowCells.map(cell => html`<div role="gridcell" aria-colindex=${cell.col + 1} aria-selected=${String(h.multiple ? h.sourceSelectedKeys.has(`${cell.row}:${cell.col}`) : h.selectedCell?.row === cell.row && h.selectedCell.col === cell.col)}><button part="cell" data-source-row=${cell.row} data-source-col=${cell.col}
        ?disabled=${!presentation.get(cell)?.interactive} style=${styleMap({ backgroundColor: presentation.get(cell)?.color })}
        tabindex=${entry?.row === cell.row && entry?.col === cell.col ? '0' : '-1'}
        @focus=${() => {
          if (!sourceCurrent(h, source, epoch) || controller.cells !== cells) return;
          controller.retainWindowFor(cell.row, cell.col);
          // A restore or a focus on the cursor already in place changes nothing to re-render.
          if (h.sourceRestoringFocus || (controller.cursor?.row === cell.row && controller.cursor.col === cell.col)) return;
          controller.cursor = cell; h.sourceResult++;
        }}
        @click=${() => { if (sourceCurrent(h, source, epoch) && controller.cells === cells) void sourceActivate(h, cell.row, cell.col, 'pointer'); }}>${presentation.get(cell)?.label}</button></div>`)}</div>`))}
    </div>` : nothing}
    ${h.withoutLegend ? nothing : h.renderLegend(h.cachedValueRange)}
    <div part="source-status">${controller.loading ? h.localize('loading') : nothing}</div>
  </div>`;
}
