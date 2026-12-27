import { autoIsolate } from '../../internal/bidi.js';
import { getPlainListFormat, getPlainNumberFormat } from '../../internal/intl-cache.js';
import { finiteNumber } from '../../internal/numbers.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../internal/data-descriptors.js';

// Letters of the right-to-left scripts, their presentation forms, and the right-to-left marks.
const ANY_RIGHT_TO_LEFT =
  /[\u061c\u200f\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

export interface BoundedRetrievalValueFormatOptions {
  readonly locale: string;
  readonly invalid: string;
  readonly truncated: string;
  readonly maxDepth?: number;
  readonly maxEntries?: number;
  readonly maxValues?: number;
  readonly maxStringLength?: number;
}

/**
 * Formats consumer-supplied retrieval metadata within explicit traversal and output bounds.
 *
 * The localized sentinels are supplied by the component so this utility stays independent from a
 * particular element's string slice. The path-local seen set rejects cycles while still allowing
 * the same acyclic object to appear in two sibling positions.
 *
 * Nested keys and values are isolated from each other when right-to-left text occurs, so that the
 * signs of a value such as `C++` stay on its own side. Other text gets no invisible characters, and
 * neither do numbers, which `Intl` already marks where a locale needs it.
 */
export function formatBoundedRetrievalValue(
  value: unknown,
  options: BoundedRetrievalValueFormatOptions
): string {
  const plain = formatValue(value, options, (text) => text);
  return ANY_RIGHT_TO_LEFT.test(plain)
    ? formatValue(value, options, (text) => (text ? autoIsolate(text) : text))
    : plain;
}

function formatValue(
  value: unknown,
  options: BoundedRetrievalValueFormatOptions,
  isolate: (text: string) => string,
): string {
  const maxDepth = options.maxDepth ?? 6;
  const maxEntries = options.maxEntries ?? 32;
  const maxValues = options.maxValues ?? 128;
  const maxStringLength = options.maxStringLength ?? 256;
  const numberFormat = getPlainNumberFormat(options.locale);
  const listFormat = getPlainListFormat(options.locale, { type: 'conjunction' });
  const seen = new WeakSet<object>();
  let remaining = maxValues;

  const boundedText = (value: string): string =>
    value.length > maxStringLength
      ? `${value.slice(0, maxStringLength)}${options.truncated}`
      : value;

  const isolated = (current: unknown, depth: number): string => {
    const text = format(current, depth);
    return typeof current === 'number' || typeof current === 'bigint' ? text : isolate(text);
  };

  const format = (current: unknown, depth: number): string => {
    if (remaining-- <= 0 || depth > maxDepth) return options.truncated;
    if (typeof current === 'string') return boundedText(current);
    if (typeof current === 'number') return numberFormat.format(finiteNumber(current, 0));
    // A bigint is locale-formatted like any number and bounded like text: its digits are unbounded.
    if (typeof current === 'bigint') return boundedText(numberFormat.format(current));
    if (typeof current === 'boolean') return String(current);
    if (current == null) return '';
    if (typeof current !== 'object') return options.invalid;
    if (seen.has(current)) return options.invalid;
    seen.add(current);

    try {
      if (Array.isArray(current)) {
        const lengthDescriptor = getOwnDataDescriptor(current, 'length');
        if (lengthDescriptor === MISSING_OWN_DATA_DESCRIPTOR || lengthDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR)
          return options.invalid;
        const length = lengthDescriptor.value;
        if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return options.invalid;
        const count = Math.min(length, maxEntries);
        const items: string[] = [];
        for (let index = 0; index < count; index++) {
          const descriptor = getOwnDataDescriptor(current, String(index));
          items.push(descriptor === MISSING_OWN_DATA_DESCRIPTOR ? '' :
            descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ? options.invalid : isolated(descriptor.value, depth + 1));
        }
        if (length > count) items.push(options.truncated);
        return listFormat.format(items);
      }

      // `unsafe` marks an accessor or unreadable entry: it renders the invalid sentinel directly,
      // never as a value fed back through `format()` (which would bound, count or depth-cut it).
      const entries: Array<readonly [string, unknown, boolean]> = [];
      let truncated = false;
      let scanned = 0;
      for (const key in current as Record<string, unknown>) {
        if (scanned++ >= maxValues) { truncated = true; break; }
        const descriptor = getOwnDataDescriptor(current, key);
        if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
        if (entries.length >= maxEntries) {
          truncated = true;
          break;
        }
        entries.push(descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
          ? [boundedText(key), undefined, true]
          : [boundedText(key), descriptor.value, false]);
      }
      const parts = entries.map(
        ([key, item, unsafe]) => `${isolate(key)}: ${unsafe ? options.invalid : isolated(item, depth + 1)}`
      );
      if (truncated) parts.push(options.truncated);
      return `{${parts.join(', ')}}`;
    } catch {
      return options.invalid;
    } finally {
      seen.delete(current);
    }
  };

  return format(value, 0);
}
