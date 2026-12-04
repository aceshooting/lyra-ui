import type { JsonValue, LyraGenBindingDefinition, LyraGenSchema } from '../types.js';
import { array, count } from './shared.js';

/**
 * Opt-in selection bindings for display roles. Elements that keep selection controlled report the
 * reader's pick only in an event; these trusted adapters turn that event into the next bound value,
 * toggling a repeated pick off. Generated content can bind the property but never supply an adapter.
 */

/** A string or safe-integer identity, as point and row keys use. */
export const selectionKey: LyraGenSchema = { anyOf: [{ type: 'string', minLength: 1, maxLength: 128 }, { type: 'integer', minimum: -9007199254740991, maximum: 9007199254740991 }] };
/** At most 50 picked keys. */
export const selectionKeys: LyraGenSchema = array(selectionKey, 50);

const detailOf = (event: Event): Record<string, unknown> | undefined => {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  return detail !== null && typeof detail === 'object' ? detail as Record<string, unknown> : undefined;
};
const index = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const key = (value: unknown): value is string | number => (typeof value === 'string' && value.length > 0) || (typeof value === 'number' && Number.isSafeInteger(value));
/** A single-item pick that clears when the reader picks the same item again. */
const toggle = (current: JsonValue | undefined, picked: string | number): JsonValue => Array.isArray(current) && current.length === 1 && current[0] === picked ? [] : [picked];

/** `lr-scatter-chart` point pick (`lr-point-activate`) into `selectedPoints`, by the point's own `id`. */
export const pointSelection: LyraGenBindingDefinition = Object.freeze({
  event: 'lr-point-activate',
  property: 'selectedPoints',
  kind: 'selection',
  fromEvent: (event: Event, current: JsonValue | undefined) => {
    const detail = detailOf(event);
    const datasets: unknown = (event.currentTarget as { datasets?: unknown } | null)?.datasets;
    if (!detail || !index(detail['datasetIndex']) || !index(detail['index']) || !Array.isArray(datasets)) return undefined;
    const series: unknown = datasets[detail['datasetIndex']];
    const points: unknown = series !== null && typeof series === 'object' ? (series as { points?: unknown }).points : undefined;
    const point: unknown = Array.isArray(points) ? points[detail['index']] : undefined;
    const id: unknown = point !== null && typeof point === 'object' ? (point as { id?: unknown }).id : undefined;
    return key(id) ? toggle(current, id) : undefined;
  },
});

/** One matrix cell, or `null` for none. */
export const selectedCell: LyraGenSchema = { anyOf: [{ type: 'object', properties: { row: count(49), col: count(49) }, required: ['row', 'col'], additionalProperties: false }, { type: 'null' }] };

/** `lr-heatmap` matrix cell pick (`lr-cell-activate`) into `selectedCell`. */
export const cellSelection: LyraGenBindingDefinition = Object.freeze({
  event: 'lr-cell-activate',
  property: 'selectedCell',
  kind: 'selection',
  fromEvent: (event: Event, current: JsonValue | undefined) => {
    const detail = detailOf(event);
    const row = detail?.['row'], col = detail?.['col'];
    if (!index(row) || !index(col)) return undefined;
    const cell = current !== null && typeof current === 'object' && !Array.isArray(current) ? current as Readonly<Record<string, JsonValue>> : undefined;
    const same = cell?.['row'] === row && cell['col'] === col;
    return same ? null : { row, col };
  },
});
