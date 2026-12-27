import { failure as failed } from './json-bytes.js';
import { freeze } from './catalog-core.js';
import { HARD_LIMITS, snapshotJson, validateSchema } from './schema.js';
import type { JsonValue, LyraGenLimits, LyraGenResult, LyraGenSchema } from './types.js';

// A renderer only needs the executable part of a registry entry.
interface Callable {
  readonly arguments: LyraGenSchema;
  readonly result: LyraGenSchema;
  run(value: JsonValue, locale: string): JsonValue;
}

/** The same input, locale and result validation for renderer calls and host registries. */
export function invoke(functions: ReadonlyMap<string, Callable>, input: unknown, limits?: Partial<LyraGenLimits>): LyraGenResult<JsonValue> {
  const snapshot = snapshotJson(input, limits);
  if (!snapshot.ok) return snapshot;
  const call = snapshot.value as Record<string, JsonValue>;
  if (!call || typeof call !== 'object' || Array.isArray(call) || Object.keys(call).some(key => !['name', 'arguments', 'locale'].includes(key)) || typeof call['name'] !== 'string') return failed('function.call', 'Invalid function call.');
  const definition = functions.get(call['name']);
  if (!definition) return failed('function.unknown', 'Function is not registered.');
  if (typeof call['locale'] !== 'string' || call['locale'].length > 128 || !call['locale'].length) return failed('function.locale', 'A bounded explicit locale is required.');
  let locale: string;
  try { locale = Intl.getCanonicalLocales(call['locale'])[0]!; } catch { return failed('function.locale', 'Invalid locale.'); }
  const argumentsValue = validateSchema(call['arguments'], definition.arguments, limits);
  if (!argumentsValue.ok) return argumentsValue;
  try { return validateSchema(definition.run(argumentsValue.value, locale), definition.result, limits); }
  catch { return failed('function.failure', 'The registered function failed.'); }
}

/** Locale-keyed formatter caches, bounded so arbitrary locales cannot grow them without limit. */
const MAX_CACHED_LOCALES = 32;
function cached<T>(cache: Map<string, T>, locale: string, create: () => T): T {
  let value = cache.get(locale);
  if (value === undefined) {
    value = create();
    if (cache.size >= MAX_CACHED_LOCALES) cache.delete(cache.keys().next().value!);
    cache.set(locale, value);
  }
  return value;
}
const numberFormats = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

const numberArgument: LyraGenSchema = { type: 'number' };
const numberTuple = (length: number): LyraGenSchema => ({ type: 'array', items: numberArgument, minItems: length, maxItems: length });
/** Rejects non-finite arithmetic results, including both 0/0 and any other division by zero. */
const finite = (value: number): number => {
  if (!Number.isFinite(value)) throw new RangeError('Non-finite result.');
  return value === 0 ? 0 : value;
};

/** Renderers only need the callable definitions. Public registries add the prompt descriptions. */
export function builtins(): ReadonlyMap<string, Callable> {
  const maxItems = HARD_LIMITS.maxArrayLength;
  const definitions = new Map<string, Callable>([
    ['formatNumber', { arguments: numberArgument, result: { type: 'string', maxLength: 512 }, run: (value, locale) => cached(numberFormats, locale, () => new Intl.NumberFormat(locale)).format(value as number) }],
    ['pluralCategory', { arguments: numberArgument, result: { type: 'string', enum: ['zero', 'one', 'two', 'few', 'many', 'other'] }, run: (value, locale) => cached(pluralRules, locale, () => new Intl.PluralRules(locale)).select(value as number) }],
    ['sum', { arguments: { type: 'array', items: numberArgument, maxItems }, result: numberArgument, run: value => finite((value as readonly number[]).reduce((sum, next) => sum + next, 0)) }],
    ['count', { arguments: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }, maxItems }, result: { type: 'integer', minimum: 0 }, run: value => (value as readonly JsonValue[]).length }],
    ['multiply', { arguments: { type: 'array', items: numberArgument, minItems: 1, maxItems }, result: numberArgument, run: value => finite((value as readonly number[]).reduce((product, next) => product * next, 1)) }],
    ['percentOf', { arguments: numberTuple(2), result: numberArgument, run: value => {
      const [part, whole] = value as readonly [number, number];
      return finite(part / whole * 100);
    } }],
    ['divide', { arguments: numberTuple(2), result: numberArgument, run: value => {
      const [dividend, divisor] = value as readonly [number, number];
      return finite(dividend / divisor);
    } }],
    ['round', { arguments: { type: 'array', items: numberArgument, minItems: 1, maxItems: 2 }, result: numberArgument, run: value => {
      const [number, digits = 0] = value as readonly number[];
      if (!Number.isInteger(digits) || digits! < 0 || digits! > 12) throw new RangeError('Invalid digits.');
      const factor = 10 ** digits!;
      // Fifteen significant digits absorb binary error, so 1.005 rounds half up to 1.01; a scaled
      // value of 1e15 or more has no fraction left to correct and keeps every integer digit.
      const scaled = number! * factor;
      return finite(Math.round(Math.abs(scaled) < 1e15 ? Number(scaled.toPrecision(15)) : scaled) / factor);
    } }],
    ['clamp', { arguments: numberTuple(3), result: numberArgument, run: value => {
      const [number, minimum, maximum] = value as readonly [number, number, number];
      if (minimum > maximum) throw new RangeError('Inverted bounds.');
      return finite(Math.min(Math.max(number, minimum), maximum));
    } }]
  ]);
  for (const definition of definitions.values()) freeze(definition);
  return definitions;
}
