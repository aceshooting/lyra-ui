import type { LyraSourceRevision } from '../data-sources.js';

/** Validates logical counts without turning invalid metadata into a truncated source. */
export function sourceCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid source count');
  return value;
}

/** Source revisions are opaque stable values, not numeric coercions. */
export function sourceRevision(value: unknown): LyraSourceRevision {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new TypeError('Invalid source revision');
}
