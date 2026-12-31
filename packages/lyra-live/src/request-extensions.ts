/**
 * Opaque, immutable container for trusted server-side request extensions passed from HTTP
 * middleware (`handler(request, { extensions })` or `toNodeListener(handler, { extensions })`)
 * and/or `authorize` (`{ ok: true, extensions }`) to host hooks and tools.
 *
 * Entries live in a module-private `WeakMap`, `toJSON()` returns `undefined`, `toString()` and
 * Node's custom inspect symbol print `LiveRequestExtensions(..)`, and instances are frozen, so
 * principals, workspaces and tokens never leak into JSON serialization, logs or other requests.
 */

/** Key accepted by {@link LiveRequestExtensions}: a `symbol` (recommended for middleware isolation) or a `string`. */
export type LiveExtensionKey = symbol | string;

/** Input accepted when creating or passing server-side request extensions. */
export type LiveRequestExtensionsInput =
  | LiveRequestExtensions
  | ReadonlyMap<LiveExtensionKey, unknown>
  | Readonly<Record<LiveExtensionKey, unknown>>;

const EMPTY_MAP: ReadonlyMap<LiveExtensionKey, unknown> = new Map();
const slots = new WeakMap<LiveRequestExtensions, ReadonlyMap<LiveExtensionKey, unknown>>();
const attached = new WeakMap<Request, LiveRequestExtensions>();
const CONSTRUCT = Symbol('lyra-live.request-extensions');

const entriesOf = (extensions: LiveRequestExtensions): ReadonlyMap<LiveExtensionKey, unknown> =>
  slots.get(extensions) ?? EMPTY_MAP;

/** True for a plain object (`Object.prototype` or `null` prototype), never arrays or class instances. */
export function isPlainObject(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Read-only, opaque container for trusted server-side request extensions.
 *
 * Construct instances with {@link createRequestExtensions} and check them with
 * {@link isRequestExtensions}. Never serialized to JSON (`toJSON()` returns `undefined`), exposes
 * no enumerable properties, and formats opaquely in `String()` and `util.inspect()`.
 */
export class LiveRequestExtensions {
  /** @internal Use {@link createRequestExtensions}. */
  constructor(token: symbol, entries: ReadonlyMap<LiveExtensionKey, unknown>) {
    if (token !== CONSTRUCT) {
      throw new TypeError('Use createRequestExtensions() to construct LiveRequestExtensions.');
    }
    slots.set(this, entries);
    Object.freeze(this);
  }

  /** Look up a trusted server-side extension by symbol or string key. */
  get<T = unknown>(key: LiveExtensionKey): T | undefined {
    return entriesOf(this).get(key) as T | undefined;
  }

  /** Whether an extension is present under `key`. */
  has(key: LiveExtensionKey): boolean {
    return entriesOf(this).has(key);
  }

  /** Number of extensions stored in this container. */
  get size(): number {
    return entriesOf(this).size;
  }

  /** Return a new container with `key` set to `value`, leaving this instance unchanged. */
  with(key: LiveExtensionKey, value: unknown): LiveRequestExtensions {
    if (typeof key !== 'string' && typeof key !== 'symbol') {
      throw new TypeError('Extension keys must be strings or symbols.');
    }
    const next = new Map(entriesOf(this));
    next.set(key, value);
    return new LiveRequestExtensions(CONSTRUCT, next);
  }

  /** Return a new container with `overlay` entries taking precedence over this instance without mutating either. */
  merge(overlay: LiveRequestExtensions): LiveRequestExtensions {
    const base = entriesOf(this);
    const over = entriesOf(overlay);
    if (over.size === 0) return this;
    if (base.size === 0) return overlay;
    const next = new Map(base);
    for (const [key, value] of over) next.set(key, value);
    return new LiveRequestExtensions(CONSTRUCT, next);
  }

  /** Never serialize trusted server extensions to JSON. */
  toJSON(): undefined {
    return undefined;
  }

  /** Opaque string representation so logs never expose extension contents. */
  toString(): string {
    return 'LiveRequestExtensions(..)';
  }
}

Object.defineProperty(LiveRequestExtensions.prototype, Symbol.for('nodejs.util.inspect.custom'), {
  value: () => 'LiveRequestExtensions(..)',
});

const EMPTY = new LiveRequestExtensions(CONSTRUCT, EMPTY_MAP);

/** True only for real {@link LiveRequestExtensions} instances (private-brand check). */
export function isRequestExtensions(value: unknown): value is LiveRequestExtensions {
  return value instanceof LiveRequestExtensions && slots.has(value);
}

/** Create an immutable {@link LiveRequestExtensions} from a `Map`, plain object, or existing instance. */
export function createRequestExtensions(input?: LiveRequestExtensionsInput): LiveRequestExtensions {
  if (input === undefined) return EMPTY;
  const parsed = parseRequestExtensions(input);
  if (!parsed) {
    throw new TypeError('Request extensions must be a LiveRequestExtensions instance, Map with string/symbol keys, or plain object.');
  }
  return parsed;
}

/** Parse untrusted/dynamic extension input; returns `undefined` (fail-closed) for invalid shapes. */
export function parseRequestExtensions(value: unknown): LiveRequestExtensions | undefined {
  if (isRequestExtensions(value)) return value;
  if (value instanceof Map) {
    const entries = new Map<LiveExtensionKey, unknown>();
    for (const [key, entry] of value) {
      if (typeof key !== 'string' && typeof key !== 'symbol') return undefined;
      entries.set(key, entry);
    }
    return entries.size === 0 ? EMPTY : new LiveRequestExtensions(CONSTRUCT, entries);
  }
  if (isPlainObject(value)) {
    const entries = new Map<LiveExtensionKey, unknown>();
    for (const key of Reflect.ownKeys(value)) {
      if (Object.prototype.propertyIsEnumerable.call(value, key)) {
        entries.set(key, value[key]);
      }
    }
    return entries.size === 0 ? EMPTY : new LiveRequestExtensions(CONSTRUCT, entries);
  }
  return undefined;
}

/**
 * Trusted server-side extensions attached to `request` by middleware (`handler(request, { extensions })`)
 * and/or `authorize` (`{ ok: true, extensions }`), for `authorize`, `identify`, `rateLimit`,
 * `turnOptions` and `context`; `undefined` when none were attached.
 */
export function liveRequestExtensions(request: Request): LiveRequestExtensions | undefined {
  return attached.get(request);
}

/** @internal Attach or clear request extensions for `request`. */
export function attachRequestExtensions(request: Request, extensions: LiveRequestExtensions | undefined): void {
  if (extensions) attached.set(request, extensions);
  else attached.delete(request);
}
