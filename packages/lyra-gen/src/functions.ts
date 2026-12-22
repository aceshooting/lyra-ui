import { HARD_LIMITS, snapshotJson, validateSchema } from './schema.js';
import type { JsonValue, LyraGenLimits, LyraGenResult, LyraGenSchema } from './types.js';

export interface LyraGenFunction {
  readonly arguments: LyraGenSchema;
  readonly result: LyraGenSchema;
  /** One line telling a model what the function computes; `buildCatalogPrompt({ functions })` prints it. */
  readonly description?: string;
  /** Trusted synchronous host implementation. It must be pure and terminate promptly. */
  readonly run: (argumentsValue: JsonValue, locale: string) => JsonValue;
}
/** What a prompt or schema may say about a registered function. */
export interface LyraGenFunctionDescription { readonly name: string; readonly arguments: LyraGenSchema; readonly result: LyraGenSchema; readonly description?: string }
export interface LyraGenFunctionCall { readonly name: string; readonly arguments: JsonValue; readonly locale: string }
const failed = (code: string, message: string): LyraGenResult<JsonValue> => ({ ok: false, diagnostics: [{ code, path: '', message, severity: 'error' }] });

/** A capability registry, not an expression evaluator or sandbox for untrusted callbacks. */
export class LyraGenFunctionRegistry {
  readonly #functions: ReadonlyMap<string, LyraGenFunction>;
  constructor(functions: ReadonlyMap<string, LyraGenFunction>) {
    if (functions.size > 128 || [...functions.keys()].some(name => !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u.test(name))) throw new TypeError('Invalid function registry.');
    // Deep-frozen like catalog schemas: a contract cannot change after registration.
    this.#functions = new Map([...functions].map(([name, definition]) => [name, freeze({ ...definition })]));
  }
  /** The registered functions' contracts in name order, without their implementations. */
  describe(): readonly LyraGenFunctionDescription[] {
    return [...this.#functions].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([name, { arguments: args, result, description }]) => ({ name, arguments: args, result, ...(description === undefined ? {} : { description }) }));
  }
  call(input: LyraGenFunctionCall, limits?: Partial<LyraGenLimits>): LyraGenResult<JsonValue> {
    const snapshot = snapshotJson(input, limits);
    if (!snapshot.ok) return snapshot;
    const call = snapshot.value as unknown as LyraGenFunctionCall;
    if (!call || typeof call !== 'object' || Array.isArray(call) || Object.keys(call).some(key => !['name', 'arguments', 'locale'].includes(key)) || typeof call.name !== 'string') return failed('function.call', 'Invalid function call.');
    const definition = this.#functions.get(call.name);
    if (!definition) return failed('function.unknown', 'Function is not registered.');
    if (typeof call.locale !== 'string' || call.locale.length > 128 || !call.locale.length) return failed('function.locale', 'A bounded explicit locale is required.');
    let locale: string;
    try { locale = Intl.getCanonicalLocales(call.locale)[0]!; } catch { return failed('function.locale', 'Invalid locale.'); }
    const argumentsValue = validateSchema(call.arguments, definition.arguments, limits);
    if (!argumentsValue.ok) return argumentsValue;
    try { return validateSchema(definition.run(argumentsValue.value, locale), definition.result, limits); }
    catch { return failed('function.failure', 'The registered function failed.'); }
  }
}

/** Freeze a definition and every object below it (functions stay callable); the visited set ends cycles. */
function freeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  Object.freeze(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && 'value' in descriptor) freeze(descriptor.value, seen);
  }
  return value;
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
const numberTuple = (length: number): LyraGenSchema => ({ type: 'array', items: { type: 'number' }, minItems: length, maxItems: length });
/** Returns a finite result, or throws so the call fails with `function.failure` instead of leaking NaN or Infinity. */
const finite = (value: number): number => {
  if (!Number.isFinite(value)) throw new RangeError('Non-finite result.');
  return value === 0 ? 0 : value;
};
/**
 * Built-ins have finite input/output limits and never evaluate generated expressions. Arguments are
 * finite JSON numbers; `sum` and `count` take up to 10000 items, as many as a live value may hold,
 * `multiply` takes 1 to 10000 factors, `divide` takes `[dividend, divisor]`,
 * `percentOf` takes `[part, whole]` and returns `part / whole * 100`, `round` takes `[value]` or
 * `[value, digits]` (0 to 12 decimal places, half up), and `clamp` takes `[value, min, max]`. Overflow,
 * a zero divisor or whole, invalid digits and `min > max` fail the call. A direct `call()` also holds
 * its input to the `limits` it is given, by default 2000 items per array.
 */
export function createDefaultFunctions(): LyraGenFunctionRegistry {
  const maxItems = HARD_LIMITS.maxArrayLength;
  return new LyraGenFunctionRegistry(new Map<string, LyraGenFunction>([
    ['formatNumber', { description: 'locale-formatted text of a number', arguments: numberArgument, result: { type: 'string', maxLength: 512 }, run: (value, locale) => cached(numberFormats, locale, () => new Intl.NumberFormat(locale)).format(value as number) }],
    ['pluralCategory', { description: 'CLDR plural category of a number in the locale', arguments: numberArgument, result: { type: 'string', enum: ['zero', 'one', 'two', 'few', 'many', 'other'] }, run: (value, locale) => cached(pluralRules, locale, () => new Intl.PluralRules(locale)).select(value as number) }],
    ['sum', { description: 'sum of numbers', arguments: { type: 'array', items: { type: 'number' }, maxItems }, result: numberArgument, run: value => finite((value as readonly number[]).reduce((sum, next) => sum + next, 0)) }],
    ['count', { description: 'number of items', arguments: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }, maxItems }, result: { type: 'integer', minimum: 0 }, run: value => (value as readonly JsonValue[]).length }],
    ['multiply', { description: `product of 1 to ${maxItems} numbers`, arguments: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems }, result: numberArgument, run: value => finite((value as readonly number[]).reduce((product, next) => product * next, 1)) }],
    ['percentOf', { description: '[part, whole] as part / whole * 100; a zero whole fails', arguments: numberTuple(2), result: numberArgument, run: value => {
      const [part, whole] = value as readonly [number, number];
      if (whole === 0) throw new RangeError('Zero whole.');
      return finite(part / whole * 100);
    } }],
    ['divide', { description: '[dividend, divisor]; a zero divisor fails', arguments: numberTuple(2), result: numberArgument, run: value => {
      const [dividend, divisor] = value as readonly [number, number];
      if (divisor === 0) throw new RangeError('Zero divisor.');
      return finite(dividend / divisor);
    } }],
    ['round', { description: '[value] or [value, digits 0..12], half up', arguments: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: 2 }, result: numberArgument, run: value => {
      const [number, digits = 0] = value as readonly number[];
      if (!Number.isInteger(digits) || digits! < 0 || digits! > 12) throw new RangeError('Invalid digits.');
      const factor = 10 ** digits!;
      // Fifteen significant digits absorb binary error, so 1.005 rounds half up to 1.01; a scaled
      // value of 1e15 or more has no fraction left to correct and keeps every integer digit.
      const scaled = number! * factor;
      return finite(Math.round(Math.abs(scaled) < 1e15 ? Number(scaled.toPrecision(15)) : scaled) / factor);
    } }],
    ['clamp', { description: '[value, min, max]; min above max fails', arguments: numberTuple(3), result: numberArgument, run: value => {
      const [number, minimum, maximum] = value as readonly [number, number, number];
      if (minimum > maximum) throw new RangeError('Inverted bounds.');
      return finite(Math.min(Math.max(number, minimum), maximum));
    } }]
  ]));
}
