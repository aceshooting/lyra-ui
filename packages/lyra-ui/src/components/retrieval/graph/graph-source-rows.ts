import type { LyraGraphRecord, LyraSourceRecord } from '../../../data-sources.js';
import { sourceCount } from '../../../internal/source-request-controller.js';
import { requireOwnDataValue } from '../../../internal/data-descriptors.js';
import { type LyraGraphEdge, type LyraGraphNode } from './graph-model.js';

// Reads validated node and edge rows out of a graph source page.

export type GraphSourceValue = LyraGraphRecord<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;

export type GraphSourceRecord = LyraSourceRecord<GraphSourceValue>;

export function graphSourceField(value: unknown, key: PropertyKey): unknown {
  if (value === null || typeof value !== 'object') throw new TypeError('Invalid graph record');
  return requireOwnDataValue(value, key, 'Accessor graph record');
}

export function graphSourceRows(raw: unknown, limit: number): readonly GraphSourceRecord[] {
  if (!Array.isArray(raw)) throw new TypeError('Invalid graph records');
  const length = sourceCount(graphSourceField(raw, 'length'));
  if (length > limit) throw new RangeError('Graph record limit exceeded');
  let units = 0;
  const text = (value: unknown, required = false): string | undefined => {
    if (value === undefined && !required) return undefined;
    if (typeof value !== 'string' || (required && !value.length) || value.length > 65_536 || (units += value.length) > 2_000_000) throw new TypeError('Invalid graph record text');
    return value;
  };
  const rows: GraphSourceRecord[] = [];
  for (let index = 0; index < length; index++) {
    const entry = graphSourceField(raw, index);
    const key = text(graphSourceField(entry, 'key'), true)!;
    const order = sourceCount(graphSourceField(entry, 'order'));
    const record = graphSourceField(entry, 'value');
    const kind = graphSourceField(record, 'kind');
    if (kind !== 'node' && kind !== 'edge') throw new TypeError('Invalid graph record kind');
    const rawValue = graphSourceField(record, 'value');
    const id = text(graphSourceField(rawValue, 'id'), true)!;
    if (key !== `${kind}:${id}`) throw new TypeError('Invalid graph record identity');
    const label = text(graphSourceField(rawValue, 'label'));
    const accessibleLabel = text(graphSourceField(rawValue, 'accessibleLabel'));
    const description = text(graphSourceField(rawValue, 'description'));
    const fields = { id, ...(label === undefined ? {} : { label }), ...(accessibleLabel === undefined ? {} : { accessibleLabel }), ...(description === undefined ? {} : { description }) };
    const value: GraphSourceValue = kind === 'node' ? Object.freeze({ kind, value: Object.freeze({ ...fields,
      type: text(graphSourceField(rawValue, 'type')), communityId: text(graphSourceField(rawValue, 'communityId')),
    }) }) : Object.freeze({ kind, value: Object.freeze({ ...fields,
      source: text(graphSourceField(rawValue, 'source'), true)!, target: text(graphSourceField(rawValue, 'target'), true)!,
    }) });
    rows.push(Object.freeze({ key, order, value }));
  }
  return Object.freeze(rows);
}
