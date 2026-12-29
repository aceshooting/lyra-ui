/**
 * Canvas downloads of `<lr-live-chat>`, loaded on the first export: every exportable table of the
 * view plus the live dashboard data area as one CSV (lyra-gen's `toCsvBundle`) or JSON, or the first chart's PNG.
 */
import { downloadBlob } from '@aceshooting/lyra-ui/utilities/download.js';
import { exportViewData, toCsvBundle, type DataExportTable } from '@aceshooting/lyra-gen/data-export.js';
import type { LiveExportFormat, LiveViewElement } from './live-chat-canvas.js';
import { tableFromResult, type LiveDataTable } from './live-chat-turns.js';

/** lyra-gen's hard limit; its default would leave out a large tool result. */
const MAX_CSV = 50_000_000;

type Table = Pick<DataExportTable, 'title' | 'columns' | 'rows'>;
type Chart = Element & { snapshotPng(): Promise<string> };

/** The tables to export. Throws for a dashboard or a result that cannot be written in full. */
function tables(view: LiveViewElement | null, table: LiveDataTable | undefined): Table[] {
  const out: Table[] = [];
  if (view?.acceptedView) {
    const exported = exportViewData(view);
    if (exported.ok) out.push(...exported.value.map(({ title, columns, rows }) => ({ title, columns, rows })));
    // A dashboard that shows nothing has no tables; any other one must not be missing without a word.
    else if (exported.diagnostics.some(({ code }) => code !== 'export.state')) throw new Error('dashboard cannot be exported');
  }
  if (table) {
    // The canvas shows the start of a large result; the file holds all of it.
    const full = table.limited ? tableFromResult(table.limited.result, table.title, true) : table;
    if (!full) throw new Error('tool result too large to export');
    out.push({ title: full.title, columns: full.columns, rows: full.rows });
  }
  return out;
}

/** The first element under `root`, shadow trees included, that can snapshot itself as PNG. */
function firstChart(root: ParentNode): Chart | undefined {
  for (const element of root.querySelectorAll('*')) {
    if (typeof (element as Partial<Chart>).snapshotPng === 'function') return element as Chart;
    const inner = element.shadowRoot ? firstChart(element.shadowRoot) : undefined;
    if (inner) return inner;
  }
  return undefined;
}

/** Download the canvas as `format`; false when there is nothing to export in that format, or `isCurrent` no longer holds. */
export async function exportCanvas(format: LiveExportFormat, view: LiveViewElement | null, table: LiveDataTable | undefined, locale: string, doc: Document, isCurrent: () => boolean = () => true): Promise<boolean> {
  if (format === 'png') {
    const chart = view ? firstChart(view.shadowRoot ?? view) : undefined;
    if (!chart) return false;
    const url = await chart.snapshotPng();
    if (!isCurrent()) return false;
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), char => char.charCodeAt(0));
    downloadBlob(bytes.buffer, 'dashboard.png', 'image/png', doc);
    return true;
  }
  const all = tables(view, table);
  if (!all.length) return false;
  if (format === 'json') {
    downloadBlob(JSON.stringify(all), 'dashboard.json', 'application/json', doc);
    return true;
  }
  const csv = toCsvBundle(all, { locale, bom: true, titles: all.length > 1, maxLength: MAX_CSV });
  if (!csv.ok) return false;
  downloadBlob(csv.value, 'dashboard.csv', 'text/csv;charset=utf-8', doc);
  return true;
}
