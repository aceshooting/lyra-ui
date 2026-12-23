type AnyFunction = (...args: unknown[]) => unknown;

/**
 * Reads `prop` from `target`, binding class methods to it. Own data properties are returned as they
 * are: d3 behaviors and forces are callable objects whose methods a bound copy would not carry.
 * Bound methods are cached so repeated reads keep one identity and allocate nothing.
 */
function readBound(target: object, prop: PropertyKey, bound: WeakMap<AnyFunction, AnyFunction>): unknown {
  const value = Reflect.get(target, prop, target) as unknown;
  if (typeof value !== 'function' || Object.hasOwn(target, prop) || isAccessor(target, prop)) return value;
  const method = value as AnyFunction;
  let result = bound.get(method);
  if (!result) bound.set(method, (result = method.bind(target) as AnyFunction));
  return result;
}

function isAccessor(target: object, prop: PropertyKey): boolean {
  for (let owner: object | null = target; owner; owner = Object.getPrototypeOf(owner) as object | null) {
    const descriptor = Reflect.getOwnPropertyDescriptor(owner, prop);
    if (descriptor) return descriptor.get !== undefined;
  }
  return false;
}

/**
 * Transparently forwards property reads, writes, method calls, and test spies (`Object.defineProperty` /
 * `countCalls`) from a lightweight eager facade to its lazily-loaded runtime module.
 * Writes made before the runtime loads are buffered and replayed onto the runtime once constructed.
 */
export function createLazySurfaceProxy<TFacade extends object, TRuntime extends object>(
  facade: TFacade,
  getRuntime: () => TRuntime | undefined,
  ownKeys: ReadonlySet<PropertyKey>,
  fallbackMethods: ReadonlySet<PropertyKey>,
): { readonly proxy: TFacade; readonly applyPendingOverrides: (runtime: TRuntime) => void } {
  const pending = new Map<PropertyKey, PropertyDescriptor>();
  const facadeMethods = new WeakMap<AnyFunction, AnyFunction>();
  const runtimeMethods = new WeakMap<AnyFunction, AnyFunction>();
  const noop = (): undefined => undefined;
  const proxy = new Proxy(facade, {
    get(target, prop, receiver) {
      if (ownKeys.has(prop)) {
        return readBound(target, prop, facadeMethods);
      }
      const runtime = getRuntime();
      if (runtime) {
        return readBound(runtime, prop, runtimeMethods);
      }
      const buffered = pending.get(prop);
      if (buffered) {
        return 'value' in buffered ? buffered.value : buffered.get?.call(receiver);
      }
      if (Reflect.has(target, prop)) {
        return readBound(target, prop, facadeMethods);
      }
      return fallbackMethods.has(prop) ? noop : undefined;
    },
    set(target, prop, value) {
      if (ownKeys.has(prop)) return Reflect.set(target, prop, value, target);
      const runtime = getRuntime();
      if (runtime) return Reflect.set(runtime, prop, value, runtime);
      pending.set(prop, { value, writable: true, enumerable: true, configurable: true });
      return true;
    },
    getOwnPropertyDescriptor(target, prop) {
      if (ownKeys.has(prop)) return Reflect.getOwnPropertyDescriptor(target, prop);
      const runtime = getRuntime();
      if (runtime) return Reflect.getOwnPropertyDescriptor(runtime, prop);
      return pending.get(prop) ?? Reflect.getOwnPropertyDescriptor(target, prop);
    },
    defineProperty(target, prop, descriptor) {
      if (ownKeys.has(prop)) return Reflect.defineProperty(target, prop, descriptor);
      const runtime = getRuntime();
      if (runtime) return Reflect.defineProperty(runtime, prop, descriptor);
      pending.set(prop, descriptor);
      return true;
    },
    deleteProperty(target, prop) {
      if (ownKeys.has(prop)) return Reflect.deleteProperty(target, prop);
      const runtime = getRuntime();
      if (runtime) return Reflect.deleteProperty(runtime, prop);
      pending.delete(prop);
      return Reflect.deleteProperty(target, prop);
    },
  });
  return {
    proxy,
    applyPendingOverrides(runtime: TRuntime) {
      for (const [prop, desc] of pending) {
        if ('value' in desc && desc.writable && desc.configurable && !desc.get && !desc.set) {
          Reflect.set(runtime, prop, desc.value, runtime);
        } else {
          Object.defineProperty(runtime, prop, desc);
        }
      }
      pending.clear();
    },
  };
}
