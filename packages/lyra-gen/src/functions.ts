import { freeze } from './catalog-core.js';
import { builtins, invoke } from './builtins.js';
import { HARD_LIMITS } from './schema.js';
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
    return [...this.#functions].sort(([a], [b]) => a < b ? -1 : 1)
      .map(([name, { arguments: args, result, description }]) => ({ name, arguments: args, result, ...(description === undefined ? {} : { description }) }));
  }
  call(input: LyraGenFunctionCall, limits?: Partial<LyraGenLimits>): LyraGenResult<JsonValue> {
    return invoke(this.#functions, input, limits);
  }
}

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
  const descriptions: Record<string, string> = {
    formatNumber: 'locale-formatted text of a number',
    pluralCategory: 'CLDR plural category of a number in the locale',
    sum: 'sum of numbers',
    count: 'number of items',
    multiply: `product of 1 to ${maxItems} numbers`,
    percentOf: '[part, whole] as part / whole * 100; a zero whole fails',
    divide: '[dividend, divisor]; a zero divisor fails',
    round: '[value] or [value, digits 0..12], half up',
    clamp: '[value, min, max]; min above max fails',
  };
  return new LyraGenFunctionRegistry(new Map([...builtins()].map(([name, fn]) => [name, { ...fn, description: descriptions[name]! }])));
}
