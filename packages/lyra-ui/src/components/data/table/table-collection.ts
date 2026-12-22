import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  INERT_PRIORITY_COLUMN_CONFIG_WARNING, MAX_TABLE_COLLECTION_ENTRIES, REJECTED_ROW_ATTRIBUTE_WARNING,
  admitSnapshot, normalizeRowAttributes, type TableColumn, type TableRowAttributes
} from './table-support.js';

/** Normalizes a caller column array to a frozen first-wins sequence and key index, bounded to
 *  `MAX_TABLE_COLLECTION_ENTRIES` inspected source positions. */
export function normalizeTableColumns<T>(
  value: readonly TableColumn<T>[]
): { readonly columns: readonly TableColumn<T>[]; readonly byKey: Map<string, TableColumn<T>> } {
  const columns: TableColumn<T>[] = [];
  const byKey = new Map<string, TableColumn<T>>();
  let length = 0;
  try {
    if (Array.isArray(value)) {
      length = Math.min(readOwnArrayLength(value) ?? 0, MAX_TABLE_COLLECTION_ENTRIES);
    }
  } catch {
    length = 0;
  }
  for (let index = 0; index < length; index += 1) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch {
      continue;
    }
    if (!descriptor || !('value' in descriptor)) continue;
    const column = descriptor.value as TableColumn<T>;
    try {
      const key = column?.key;
      if (typeof key !== 'string' || key.trim().length === 0 || byKey.has(key)) continue;
      byKey.set(key, column);
      columns.push(column);
    } catch {
      // A malformed definition cannot reserve its key or suppress a later valid definition.
    }
  }
  return { columns: Object.freeze(columns), byKey };
}

/** Admits a bounded row snapshot and computes whether rows were truncated past `maxRows`.
 *  Only hitting `maxRows` can truncate admission; early exhaustion or a throw counts as complete. */
export function admitTableRows<T>(
  value: readonly T[],
  maxRows: number,
  retainedSourceLength?: number,
): { readonly rows: readonly T[]; readonly truncated: boolean; readonly rowSourceLength: number } {
  const sourceLength = retainedSourceLength === undefined ? readOwnArrayLength(value) : undefined;
  const { rows, stoppedAtLimit, more } = admitSnapshot(value, maxRows);
  const truncated =
    retainedSourceLength === undefined
      ? stoppedAtLimit && (more ?? sourceLength !== rows.length)
      : retainedSourceLength > rows.length;
  const rowSourceLength = truncated
    ? Math.max(retainedSourceLength ?? sourceLength ?? 0, rows.length + 1)
    : rows.length;
  return { rows, truncated, rowSourceLength };
}

/** Trims a mutable selection key set in insertion order so at most `limit` newest keys remain. */
export function trimKeySetToLimit(keys: Set<string | number>, limit: number): Set<string | number> {
  if (keys.size <= limit) return keys;
  for (const key of keys) {
    if (keys.size <= limit) break;
    keys.delete(key);
  }
  return keys;
}

/** Reads and validates extra row attributes from `rowAttributes(row, index)`, warning once in
 *  development when disallowed attribute names or values are dropped. */
export function readTableRowAttributeMap<T>(
  rowAttributes: ((row: T, index: number) => TableRowAttributes | undefined) | undefined,
  row: T,
  index: number,
): ReadonlyMap<string, string> | undefined {
  if (typeof rowAttributes !== 'function') return undefined;
  let value: unknown;
  try {
    value = rowAttributes(row, index);
  } catch {
    return undefined;
  }
  const { attributes, rejected } = normalizeRowAttributes(value);
  if (DEV_DIAGNOSTICS && rejected) {
    devWarnOnce(
      REJECTED_ROW_ATTRIBUTE_WARNING,
      '<lr-table>: `rowAttributes` returned an attribute that is not written. Only lowercase `data-*` names ' +
        '(not `data-row-key`, `data-stripe` or `data-lr-*`) and `aria-label`, `aria-description`, `aria-current` ' +
        'and `aria-rowindex` are allowed, with string, finite number or boolean values.'
    );
  }
  return attributes.size > 0 ? attributes : undefined;
}

/** Emits a one-time development warning when priority-column properties are set on a table whose
 *  columns declare no `priority` tier. */
export function warnInertPriorityConfig<T>(
  columns: readonly TableColumn<T>[],
  labelsInert: boolean,
  priorityVisibleExplicit: boolean,
  storageKey: string | undefined,
): void {
  const inertMembers: string[] = [];
  if (labelsInert) inertMembers.push('`revealColumnsLabel`/`columnsHideLabel`');
  if (priorityVisibleExplicit) inertMembers.push('`priorityColumnsVisible`');
  if (storageKey) inertMembers.push('`storageKey`');
  if (inertMembers.length > 0 && columns.length > 0 && !columns.some((col) => col.priority)) {
    devWarnOnce(
      INERT_PRIORITY_COLUMN_CONFIG_WARNING,
      `<lr-table>: ${inertMembers.join(', ')} ` +
        (inertMembers.length > 1 || labelsInert ? 'have' : 'has') +
        ' no effect unless at least one column declares `priority`.'
    );
  }
}

/** Groups rendered rows by group key for `groupLabel(groupKey, rows)` callbacks. */
export function collectRenderedGroupRows<T>(
  entries: readonly { readonly row: T }[],
  groupKeys: readonly (string | number)[],
): Map<string | number, T[]> {
  const map = new Map<string | number, T[]>();
  entries.forEach((entry, index) => {
    const groupKey = groupKeys[index];
    if (groupKey === undefined) return;
    const rows = map.get(groupKey);
    if (rows) rows.push(entry.row);
    else map.set(groupKey, [entry.row]);
  });
  return map;
}
