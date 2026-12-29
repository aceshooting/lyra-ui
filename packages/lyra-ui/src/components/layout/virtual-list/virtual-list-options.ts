import { literalSetConverter } from '../../../internal/converters.js';
import { finiteInteger } from '../../../internal/numbers.js';
import type {
  LyraVirtualListItemRole, LyraVirtualListRowHeight, LyraVirtualListRowProjection,
} from './virtual-list-types.js';

// Normalizes the values of the list's public properties.

/** Largest accepted overscan on either side of the visible range. */
export const MAX_OVERSCAN_ROWS = 100;
export const DEFAULT_OVERSCAN_ROWS = 6;

export function normalizeOverscan(value: string | number | null): number {
  // A blank attribute restores the default.
  if (value === null || (typeof value === 'string' && value.trim() === '')) return DEFAULT_OVERSCAN_ROWS;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_OVERSCAN_ROWS;
  return Math.min(MAX_OVERSCAN_ROWS, Math.max(0, Math.floor(numeric)));
}

export const overscanConverter = {
  fromAttribute(value: string | null): number {
    return normalizeOverscan(value);
  },
};

export const ITEM_ROLE = literalSetConverter<LyraVirtualListItemRole>(['listitem', 'row'], 'listitem');

export const ROW_PROJECTION = literalSetConverter<LyraVirtualListRowProjection>(
  ['shadow', 'light'],
  'shadow',
);

export function normalizeRowHeight(value: unknown): LyraVirtualListRowHeight {
  if (value === 'auto') return 'auto';
  const numeric = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 'auto';
}

export const rowHeightConverter = {
  fromAttribute(value: string | null): LyraVirtualListRowHeight {
    return value === null ? 'auto' : normalizeRowHeight(value);
  },
};

export const MAX_COLUMNS = 64;
export const columnsConverter = {
  fromAttribute(value: string | null): number | 'auto' {
    return value === 'auto' ? value : finiteInteger(Number(value), 1, 1, MAX_COLUMNS);
  },
};
