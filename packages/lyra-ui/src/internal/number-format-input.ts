const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const INTEGER = /^[+-]?\d+$/;

/** Preserve exact decimal text and the numeric converter's radix-prefixed integer spellings. */
export function numberFormatAttribute(raw: string | null): number | bigint | string {
  const value = raw?.trim();
  if (!value) return 0;
  if (/^(?:0x[0-9a-f]+|0b[01]+|0o[0-7]+)$/i.test(value)) {
    const integer = BigInt(value);
    return integer <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(integer) : integer;
  }
  if (/^[+-]?\d{1,15}$/.test(value)) return Number(value);
  return value;
}

/** Intl accepts arbitrarily large bigint values; its decimal-string overload has a finite exponent range. */
export function intlIntegerInput(value: number | bigint | string): number | bigint | string {
  if (typeof value !== 'string' || value.length < 309) return value;
  const source = value.trim();
  if (!INTEGER.test(source)) return value;
  const integer = BigInt(source);
  return integer === 0n && source.startsWith('-') ? -0 : integer;
}

/** Resolve a finite decimal input before handing its exact digits to Intl or SI scaling. */
export function numberFormatInput(
  value: number | bigint | string,
  minorUnits: number,
): number | bigint | string | undefined {
  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) return undefined;
  if (typeof value === 'string') {
    value = value.trim() || '0';
    if (!DECIMAL.test(value)) return undefined;
  } else if (typeof value !== 'bigint' && !Number.isFinite(value)) {
    return undefined;
  }
  if (minorUnits === 0) return value;
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) return undefined;
    value = Object.is(value, -0) ? '-0' : BigInt(value);
  } else if (typeof value === 'string' && !INTEGER.test(value)) {
    return undefined;
  }
  const digits = String(value);
  // A scaled integer can still exceed the decimal-string overload's exponent range.
  if (digits.length - minorUnits >= 309 && /^0+$/.test(digits.slice(-minorUnits))) {
    return intlIntegerInput(digits.slice(0, -minorUnits));
  }
  return `${digits}e-${minorUnits}`;
}
