import { formatScaledUnit, type LyraScaledUnitOptions } from '../src/utilities/format.js';
import type { LyraFormatNumber } from '../src/components/lr-format-number.js';

const options: LyraScaledUnitOptions = { unit: 'Wh', maxPrefix: 'M' };
const result: string | undefined = formatScaledUnit(1500000n, options);
declare const field: LyraFormatNumber;
field.scale = 'si';
field.maxPrefix = 'T';
// @ts-expect-error Binary prefixes are outside the SI ladder.
field.minPrefix = 'Ki';
formatScaledUnit('1500', { unit: 'W', locale: undefined, minPrefix: undefined,
  maxPrefix: undefined, unitSeparator: undefined, maximumFractionDigits: undefined });
void result;
