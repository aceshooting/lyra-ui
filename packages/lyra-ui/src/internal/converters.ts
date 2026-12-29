import type { ComplexAttributeConverter, PropertyDeclaration } from 'lit';

/**
 * Declarations for public accessors that only read and write other state. Lit then also takes over
 * a value assigned before the element was defined, which would otherwise hide the accessor for
 * good, and passes it to the setter after the values of all properties declared before it.
 */
export function viewAccessors(...names: readonly string[]): Record<string, PropertyDeclaration> {
  return Object.fromEntries(names.map((name) => [name, { attribute: false, noAccessor: true }]));
}

/**
 * Repairs a reflected attribute when a direct property write normalizes to a value that disagrees
 * with the raw DOM attribute. An absent attribute stays absent (adding it is Lit's job); passing
 * `undefined` removes a stale present attribute.
 */
export function repairReflectedAttribute(
  host: Element,
  attribute: string,
  serialized: string | undefined,
): void {
  if (!host.hasAttribute(attribute)) return;
  if (serialized === undefined) {
    host.removeAttribute(attribute);
  } else if (host.getAttribute(attribute) !== serialized) {
    host.setAttribute(attribute, serialized);
  }
}

/**
 * Repairs a reflected numeric attribute when a clamped or invalid write normalizes to a number
 * that disagrees with the raw DOM attribute.
 */
export function repairReflectedNumber(
  host: Element,
  attribute: string,
  value: number,
): void {
  repairReflectedAttribute(host, attribute, String(value));
}

/** A closed-string-set converter that can also normalize direct JavaScript property writes. */
export interface LiteralSetConverter<T extends string> extends ComplexAttributeConverter<T> {
  /** Returns `value` when it belongs to the declared set, otherwise the configured fallback. */
  readonly normalize: (value: unknown) => T;
  /** Normalizes a reflected write and immediately repairs a foreign raw attribute value. */
  readonly normalizeReflected: (
    host: Element,
    attribute: string,
    value: unknown
  ) => T;
}

/**
 * Creates one fail-safe contract for a reflected closed string property.
 *
 * Lit applies converters to attribute reads and reflection, but not to direct property writes.
 * Components with a custom accessor therefore use the same object's `normalize()` method in the
 * setter, keeping markup and untyped JavaScript writes on one authoritative path.
 */
export function literalSetConverter<const T extends string>(
  values: readonly T[],
  fallback: T,
): LiteralSetConverter<T> {
  const allowed = new Set<T>(values);
  if (allowed.size !== values.length || !allowed.has(fallback)) {
    throw new TypeError('literalSetConverter requires unique values that include its fallback');
  }

  const normalize = (value: unknown): T =>
    typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;

  const normalizeReflected = (
    host: Element,
    attribute: string,
    value: unknown
  ): T => {
    const normalized = normalize(value);
    repairReflectedAttribute(host, attribute, normalized);
    return normalized;
  };

  return Object.freeze({
    fromAttribute: normalize,
    toAttribute: normalize,
    normalize,
    normalizeReflected,
  });
}

/**
 * A closed-string-set converter whose UNSET state is a real state rather than a fallback value.
 */
export interface OptionalLiteralSetConverter<T extends string>
  extends ComplexAttributeConverter<T | undefined> {
  /** Returns `value` when it belongs to the declared set, otherwise `undefined`. */
  readonly normalize: (value: unknown) => T | undefined;
  /**
   * Normalizes a reflected write and repairs a foreign raw attribute value, REMOVING the attribute
   * when the write resolves to unset. An absent attribute stays absent -- adding it is Lit's job.
   */
  readonly normalizeReflected: (
    host: Element,
    attribute: string,
    value: unknown
  ) => T | undefined;
}

/**
 * Creates one fail-safe contract for a reflected OPT-IN closed string property -- the shape a
 * component adopts when a shared vocabulary reaches it after release.
 *
 * The difference from {@linkcode literalSetConverter} is where an unsupported value lands. That one
 * is right whenever the property always resolves to a member, so a typo falls back to the declared
 * default. This one is right whenever the component has a distinct pre-vocabulary rendering it must
 * keep: snapping `size="huge"` to `m` would silently restyle markup whose author asked for nothing
 * of the sort, so an unsupported value resolves to *absent* and the stale attribute is removed with
 * it, leaving no tier selector matching.
 */
export function optionalLiteralSetConverter<const T extends string>(
  values: readonly T[]
): OptionalLiteralSetConverter<T> {
  const allowed = new Set<T>(values);
  if (allowed.size !== values.length) {
    throw new TypeError('optionalLiteralSetConverter requires unique values');
  }

  const normalize = (value: unknown): T | undefined =>
    typeof value === 'string' && allowed.has(value as T) ? (value as T) : undefined;

  const normalizeReflected = (
    host: Element,
    attribute: string,
    value: unknown
  ): T | undefined => {
    const normalized = normalize(value);
    repairReflectedAttribute(host, attribute, normalized);
    return normalized;
  };

  return Object.freeze({
    fromAttribute: normalize,
    toAttribute: (value: T | undefined): string | null => normalize(value) ?? null,
    normalize,
    normalizeReflected,
  });
}

/**
 * Field decorator that installs a normalizing prototype accessor for an optional reflected
 * closed-set property without turning its TypeScript declaration into a non-optional
 * getter/setter pair. Place directly below `@property({ reflect: true, converter, noAccessor: true })`.
 */
export function normalizedOptionalProperty<T extends string>(
  attribute: string,
  converter: OptionalLiteralSetConverter<T>,
): PropertyDecorator {
  return (prototype: object, propertyKey: string | symbol): void => {
    const storage = Symbol(String(propertyKey));
    Object.defineProperty(prototype, propertyKey, {
      configurable: true,
      enumerable: true,
      get(this: Record<symbol, T | undefined>): T | undefined {
        return this[storage];
      },
      set(
        this: Element & { requestUpdate(name?: PropertyKey, oldValue?: unknown): void } & Record<symbol, T | undefined>,
        value: T | undefined,
      ): void {
        const normalized = converter.normalizeReflected(this, attribute, value);
        const previous = this[storage];
        if (previous === normalized) return;
        this[storage] = normalized;
        this.requestUpdate(propertyKey, previous);
      },
    });
  };
}

/**
 * Number-or-CSS-length attributes (`rail-width`, `gap`, `thumb-width`): text `Number()` reads as a
 * finite number becomes that number of pixels, a removed or blank attribute yields `fallback` (the
 * declared default), and anything else (`12rem`, `Infinity`) stays the authored CSS length string.
 * An optional property passes `undefined`.
 */
export function lengthOrNumberConverter(fallback: number | undefined): ComplexAttributeConverter<number | string> {
  return {
    fromAttribute: (value) => {
      if (value === null || value.trim() === '') return fallback as number;
      const number = Number(value);
      return Number.isFinite(number) ? number : value;
    },
  };
}

const trueUnlessLiteralFalse = (value: string | null): boolean => value !== 'false';

/** ASCII lowercase, as HTML compares enumerated attribute keywords. */
const asciiLower = (value: string): string => value.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());

/** `spellcheck` is an enumerated attribute: its `false` keyword matches in any ASCII case. */
const spellcheckUnlessFalse = (value: string | null): boolean =>
  value === null || asciiLower(value) !== 'false';

/** Reflects non-empty strings while keeping the empty/default value absent from markup. */
export const omittedEmptyStringConverter: ComplexAttributeConverter<string> = {
  fromAttribute: (value) => value ?? '',
  toAttribute: (value) => value || null,
};

/**
 * An optional text property (`string | undefined`, no initial value): a removed attribute reads
 * `undefined`, as one that was never set, instead of Lit's `null`, which is outside the type.
 */
export const optionalStringConverter: ComplexAttributeConverter<string | undefined> = {
  fromAttribute: (value) => value ?? undefined,
};

/**
 * Restores a declared string/number default when an attribute is removed while preserving the
 * component's established initial reflection. Lit's `useDefault` restores removal too, but it
 * intentionally omits the initial reflected attribute and therefore changes that DOM contract.
 * A numeric default is also restored by a blank (empty or whitespace-only) attribute.
 */
export function declaredDefaultConverter<T extends string | number>(
  declaredDefault: T
): ComplexAttributeConverter<T> {
  return Object.freeze({
    fromAttribute: (value: string | null): T => {
      if (typeof declaredDefault !== 'number') return (value ?? declaredDefault) as T;
      return (value?.trim() ? Number(value) : declaredDefault) as T;
    },
    toAttribute: (value: T): string | number => value,
  });
}

/**
 * Number attribute whose blank value (absent, empty or whitespace-only) yields `fallback` -- the
 * declared default, or `null`/`undefined` for "unset" -- instead of the `0` that `Number('')`
 * produces, so a framework binding that serializes an unset value as `""` keeps the default.
 * Attribute-backed numeric properties use it in place of `type: Number` (`check:blank-numeric-attributes`).
 */
export function blankNumberConverter<T extends number | null | undefined>(
  fallback: T
): ComplexAttributeConverter<number | T> {
  return Object.freeze({
    fromAttribute: (value: string | null): number | T => (value?.trim() ? Number(value) : fallback),
    toAttribute: (value: number | T): number | T => value,
  });
}

/**
 * Converter for a reflected boolean whose default is `true`.
 *
 * The non-default `false` value is serialized explicitly so declarative markup can distinguish it
 * from the absent attribute while the default value stays absent from the DOM.
 */
export const trueDefaultBooleanConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: trueUnlessLiteralFalse,
  toAttribute: (value): string | null => (value ? null : 'false'),
};

/**
 * Reflects a true-defaulting property by hand, as {@link trueDefaultBooleanConverter} would. For a
 * deprecated name that shares its state with an inverted new one: Lit's own reflection would also
 * write the old attribute for a state the new name set, so the caller reflects written values only.
 */
export function reflectTrueDefaultBoolean(host: Element, attribute: string, value: boolean): void {
  if (trueUnlessLiteralFalse(host.getAttribute(attribute)) === value) return;
  if (value) host.removeAttribute(attribute);
  else host.setAttribute(attribute, 'false');
}

/** @internal Parse-only variant for a true-defaulting property that is not reflected. */
export const trueDefaultBooleanFromAttributeConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: trueUnlessLiteralFalse,
};

/**
 * Presence-reflecting variant retained for properties whose established reflected contract uses
 * an empty attribute for `true` and no attribute for `false`.
 */
export const presenceTrueDefaultBooleanConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: trueUnlessLiteralFalse,
  toAttribute: (value): string | null => (value ? '' : null),
};

/** Presence boolean preserving the explicit legacy spelling `="false"`. Absence is false. */
export const falseDefaultBooleanConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: (value) => value !== null && value !== 'false',
  toAttribute: (value): string | null => (value ? '' : null),
};

/** Native spellcheck serialization using the explicit `"true"` / `"false"` vocabulary. */
export const spellcheckConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: spellcheckUnlessFalse,
  toAttribute: (value): string => (value ? 'true' : 'false'),
};

/** Normalizes the combined Web Awesome boolean and Shoelace string write vocabularies. */
export const normalizeAutocorrect = (value: boolean | string | null): boolean =>
  value === null ||
  (typeof value === 'string' ? asciiLower(value) !== 'off' && asciiLower(value) !== 'false' : Boolean(value));

/** Native/Web Awesome `autocorrect` IDL parsing: the property is boolean while the HTML
 * attribute uses the enumerated `"on"`/`"off"` vocabulary. */
export const autocorrectConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: normalizeAutocorrect,
  toAttribute: (value): string => (value ? 'on' : 'off'),
};

/** Spellcheck variant that keeps the default `true` value absent and serializes only `false`. */
export const trueDefaultSpellcheckConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: spellcheckUnlessFalse,
  toAttribute: (value): string | null => (value ? null : 'false'),
};

/** Spellcheck variant that keeps the default `false` value absent and serializes only `true`. */
export const falseDefaultSpellcheckConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: (value: string | null): boolean => value !== null && asciiLower(value) !== 'false',
  toAttribute: (value): string | null => (value ? 'true' : null),
};

/** Parse-only spellcheck variant for non-reflected properties. */
export const spellcheckFromAttributeConverter: ComplexAttributeConverter<boolean> = {
  fromAttribute: spellcheckUnlessFalse,
};
