import { GRAPH_COLUMN_LIMITS, largeDataPage, validateGraphColumns, type LyraGraphColumns, type TypedColumnIssue } from '../../../internal/typed-columns.js';

/** Structural engine data: optional companion declarations never enter the UI type graph. */
export interface GraphEngineColumnData {
  readonly nodeCount: number;
  readonly positions?: Float32Array;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly sizes?: Float32Array;
  readonly categories?: Uint16Array;
  readonly labels?: readonly string[];
  readonly edgeCurvature?: Float32Array;
}
export type GraphEngineColumnItem =
  | { readonly kind: 'node'; readonly row: number; readonly id: string; readonly label: string }
  | { readonly kind: 'edge'; readonly row: number; readonly source: string; readonly target: string };
export interface GraphEngineColumns {
  readonly columns: LyraGraphColumns;
  readonly data: GraphEngineColumnData;
  row(id: string): number | undefined;
  item(index: number): GraphEngineColumnItem | undefined;
  page(page: number): { readonly page: number; readonly pageCount: number; readonly rows: readonly GraphEngineColumnItem[] };
}
const GRAPH_COLUMN_KEYS = ['ids', 'x', 'y', 'z', 'size', 'category', 'categories', 'labels', 'source', 'target', 'edgeCategory', 'edgeCurvature'] as const;
const STRING_COLUMN_KEYS: ReadonlySet<string> = new Set(['ids', 'categories', 'labels']);
/** No string column validation accepts is longer than the node ceiling. */
const MAX_STRING_COLUMN_ROWS = Math.max(GRAPH_COLUMN_LIMITS.nodes, 0x10000);
const MAX_LABEL_CHARACTERS = 4 * 1024 * 1024;

/** Own data columns, with each string column copied by index exactly once (its length read once and
 *  bounded) before validation: the admitted strings are the validated strings, whatever a proxy,
 *  getter or iterator would answer on a later read. Typed arrays stay borrowed, as documented. */
function snapshotGraphColumns(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
  const copy: Record<string, unknown> = {};
  for (const key of GRAPH_COLUMN_KEYS) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    let value: unknown = descriptor && 'value' in descriptor ? descriptor.value : undefined;
    if (STRING_COLUMN_KEYS.has(key) && Array.isArray(value)) {
      const length: unknown = value.length;
      if (typeof length === 'number' && Number.isSafeInteger(length) && length >= 0 && length <= MAX_STRING_COLUMN_ROWS) {
        const strings: unknown[] = new Array(length);
        let characters = 0;
        for (let index = 0; index < length; index++) {
          const entry: unknown = (value as unknown[])[index];
          if (key === 'labels' && typeof entry === 'string' && (characters += entry.length) > MAX_LABEL_CHARACTERS) throw new LabelBudgetError();
          strings[index] = entry;
        }
        value = Object.freeze(strings);
      }
    }
    copy[key] = value;
  }
  return copy;
}
class LabelBudgetError extends Error {}

/** Admits immutable columns once; only a requested fallback page becomes row objects. A hostile
 *  column (a throwing proxy or descriptor read, an over-budget label column) fails closed. */
export function admitGraphEngineColumns(input: unknown): { readonly ok: true; readonly value: GraphEngineColumns } | { readonly ok: false; readonly issue: TypedColumnIssue } {
  try { return admitSnapshot(snapshotGraphColumns(input)); }
  catch (error) {
    return error instanceof LabelBudgetError
      ? { ok: false, issue: { code: 'too-many', column: 'labels', limit: MAX_LABEL_CHARACTERS } }
      : { ok: false, issue: { code: 'wrong-type', column: '' } };
  }
}

function admitSnapshot(input: unknown): { readonly ok: true; readonly value: GraphEngineColumns } | { readonly ok: false; readonly issue: TypedColumnIssue } {
  const result = validateGraphColumns(input); if (!result.ok) return result;
  const columns = result.columns, count = result.count;
  for (const axis of ['x', 'y', 'z'] as const) {
    const values = columns[axis]; if (!values) continue;
    for (let index = 0; index < count; index++) if (Math.abs(values[index]!) > 1e7) return { ok: false, issue: { code: 'out-of-range', column: axis, index } };
  }
  if (columns.size) for (let index = 0; index < count; index++) if (columns.size[index]! > 20_000_000) return { ok: false, issue: { code: 'out-of-range', column: 'size', index } };
  // The label budget is already enforced on the indexed copy (an own iterator cannot hide labels).
  const positions = columns.x || columns.y || columns.z ? new Float32Array(count * 3) : undefined;
  if (positions) for (let row = 0; row < count; row++) { positions[row * 3] = columns.x?.[row] ?? 0; positions[row * 3 + 1] = columns.y?.[row] ?? 0; positions[row * 3 + 2] = columns.z?.[row] ?? 0; }
  const indices = new Map<string, number>();
  for (let row = 0; row < count; row++) indices.set(columns.ids[row]!, row);
  const item = (index: number): GraphEngineColumnItem | undefined => {
    if (!Number.isInteger(index) || index < 0 || index >= count + columns.source.length) return undefined;
    if (index < count) return { kind: 'node', row: index, id: columns.ids[index]!, label: columns.labels?.[index] ?? columns.ids[index]! };
    const row = index - count;
    return { kind: 'edge', row, source: columns.ids[columns.source[row]!]!, target: columns.ids[columns.target[row]!]! };
  };
  return { ok: true, value: {
    columns, data: { nodeCount: count, positions, source: columns.source, target: columns.target, sizes: columns.size, categories: columns.category, labels: columns.labels, edgeCurvature: columns.edgeCurvature },
    row: (id) => indices.get(id), item,
    page(requested) { const page = largeDataPage(count + columns.source.length, requested); const rows: GraphEngineColumnItem[] = [];
      for (let index = page.start; index < page.end; index++) rows.push(item(index)!);
      return { page: page.page, pageCount: page.pageCount, rows };
    },
  } };
}
