import type { LyraGenSchema } from '../types.js';
import { numberFormatUnits } from './number-format.js';
import { choice, count, object } from './shared.js';

/** Canonical field names keep table rows closed while converters preserve caller column keys. */
export const tableFields = Object.freeze(Array.from({ length: 16 }, (_, i) => `c${i}`));
const format: LyraGenSchema = { anyOf: [
  object({
    kind: choice('number'),
    style: choice('decimal', 'currency', 'percent', 'unit'),
    currency: { type: 'string', minLength: 3, maxLength: 3 },
    currencyKey: choice(...tableFields),
    currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'),
    unit: choice(...numberFormatUnits),
    unitDisplay: choice('short', 'long', 'narrow'),
    notation: choice('standard', 'compact'),
    minimumFractionDigits: count(20),
    maximumFractionDigits: count(20),
    // A BCP 47 tag (validated with Intl.getCanonicalLocales when the table is prepared).
    locale: { type: 'string', minLength: 1, maxLength: 35 },
  }, ['kind']),
  object({ kind: choice('date', 'datetime'), timeZone: choice('UTC') }, ['kind', 'timeZone']),
] };
/** The bounded column `format`, shared by the table and data-grid roles. */
export const columnFormat: LyraGenSchema = format;
