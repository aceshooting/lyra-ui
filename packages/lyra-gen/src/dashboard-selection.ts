import type { LyraTable } from '@aceshooting/lyra-ui/components/lr-table.js';
import type { LyraLiteChart } from '@aceshooting/lyra-ui/components/lr-lite-chart.js';
import type { DashboardSharedSnapshot, SharedDashboardState } from './dashboard.js';

export interface DashboardSelectionBindingOptions<T> {
  readonly table: LyraTable<T, string>;
  readonly chart: LyraLiteChart;
  readonly shared: SharedDashboardState;
  readonly scope: string;
  readonly rowId: (row: T) => string;
  /** Chart category index to stable record id; update after host pagination/filter changes.
   * setKeys preserves off-page selection unless a complete availableIds set is supplied. */
  readonly keys: readonly string[];
  readonly onSelection?: (snapshot: DashboardSharedSnapshot) => void;
}
/** Uses the canonical chart event once; programmatic selection writes do not republish events. */
export function bindDashboardSelection<T>(options: DashboardSelectionBindingOptions<T>): { readonly setKeys: (keys: readonly string[], availableIds?: ReadonlySet<string>) => void; readonly dispose: () => void } {
  let keys = [...options.keys];
  let disposed = false;
  options.table.rowKey = options.rowId;
  options.table.selectionMode = 'single';
  const apply = (snapshot: DashboardSharedSnapshot) => { options.table.selectedRowKeys = new Set(snapshot.selection); options.onSelection?.(snapshot); };
  // Only the bound table's and chart's own events select; a nested component's bubbling events do not.
  const table = (event: Event) => {
    if (event.target !== options.table || disposed) return;
    const selected = (event as CustomEvent<{ readonly selectedRowKeys?: ReadonlySet<string> } | null>).detail?.selectedRowKeys;
    if (selected === null || typeof selected !== 'object' || typeof (selected as Partial<Iterable<string>>)[Symbol.iterator] !== 'function') return;
    // Only a selection that changed shared state is reported to the host.
    if (options.shared.update(options.scope, 'table', { selection: [...selected] })) options.onSelection?.(options.shared.snapshot(options.scope));
  };
  const chart = (event: Event) => {
    if (event.target !== options.chart || disposed) return;
    const index = (event as CustomEvent<{ readonly index?: number } | null>).detail?.index;
    const id = typeof index === 'number' && Number.isSafeInteger(index) ? keys[index] : undefined;
    if (id !== undefined) options.shared.update(options.scope, 'chart', { selection: [id] });
  };
  const off = options.shared.subscribe(options.scope, 'table', event => apply(event.snapshot));
  options.table.addEventListener('lr-selection-change', table);
  options.chart.addEventListener('lr-datum-activate', chart);
  apply(options.shared.snapshot(options.scope));
  return {
    setKeys(next, availableIds) { if (disposed) return; keys = [...next]; if (availableIds) options.shared.clearDangling(options.scope, availableIds); },
    dispose() { if (disposed) return; disposed = true; off(); options.table.removeEventListener('lr-selection-change', table); options.chart.removeEventListener('lr-datum-activate', chart); },
  };
}
