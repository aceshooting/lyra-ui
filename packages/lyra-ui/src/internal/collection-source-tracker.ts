type TrackedSource = { objects: WeakSet<object> } | { primitive: unknown };

/** Recognizes repeated collection bindings without keeping caller-owned collections alive. */
export class CollectionSourceTracker {
  private readonly sources = new Map<string, TrackedSource>();

  /** {@link matches}, recording `value` as the source when it is new. */
  isRebind(name: string, value: unknown, current: unknown): boolean {
    if (this.matches(name, value, current)) return true;
    this.record(name, value);
    return false;
  }

  /** Whether `value` is the current snapshot or the recorded source, without recording it. A
   *  setter whose normalization can be re-entered checks with this, publishes, then records. */
  matches(name: string, value: unknown, current: unknown): boolean {
    if (value === current) return true;
    const previous = this.sources.get(name);
    if (!previous) return false;
    return (typeof value === 'object' && value !== null) || typeof value === 'function'
      ? 'objects' in previous && previous.objects.has(value)
      : 'primitive' in previous && previous.primitive === value;
  }

  /** Remembers `value` as the source of the snapshot just published for `name`. */
  record(name: string, value: unknown): void {
    this.sources.set(name, (typeof value === 'object' && value !== null) || typeof value === 'function'
      ? { objects: new WeakSet([value]) }
      : { primitive: value });
  }
}

/** The part of a reactive host {@link SnapshotProperty.assign} needs. */
export interface SnapshotPropertyHost {
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/**
 * Storage for a collection property whose setter publishes a normalized snapshot. Reassigning the
 * published snapshot or the same caller source (array identity, or an equal primitive) is a
 * no-op; a new source is normalized exactly once, published before `requestUpdate()` runs (so the
 * getter already returns it), and the former source is no longer retained.
 */
export class SnapshotProperty<T> {
  private value: T;
  private source: TrackedSource | undefined;
  private generation = 0;
  /** How many entries `normalize` kept when it cut the published source at a limit. */
  cutAt: number | undefined;

  constructor(initial: T, private readonly normalize: (input: unknown, cut: (kept: number) => void) => T) {
    this.value = initial;
  }

  /** The published snapshot. */
  read(): T {
    return this.value;
  }

  /** Drops the remembered caller source so the next assignment normalizes it again. */
  forgetSource(): void {
    this.source = undefined;
    this.generation += 1;
  }

  /** Normalizes and publishes `input` unless it is a rebind; returns whether it published. */
  assign(host: SnapshotPropertyHost, name: PropertyKey, input: unknown): boolean {
    const generation = ++this.generation;
    if (Object.is(input, this.value) || this.isSameSource(input)) return false;
    let cutAt: number | undefined;
    const next = this.normalize(input, (kept) => { cutAt = kept; });
    if (this.generation !== generation) return false;
    this.cutAt = cutAt;
    this.source = (typeof input === 'object' && input !== null) || typeof input === 'function'
      ? { objects: new WeakSet([input]) }
      : { primitive: input };
    const previous = this.value;
    this.value = next;
    host.requestUpdate(name, previous);
    return true;
  }

  private isSameSource(input: unknown): boolean {
    const source = this.source;
    if (!source) return false;
    if ((typeof input === 'object' && input !== null) || typeof input === 'function') {
      return 'objects' in source && source.objects.has(input);
    }
    return 'primitive' in source && Object.is(source.primitive, input);
  }
}

/**
 * Field decorator that installs a snapshotting prototype accessor for an optional
 * object/collection property without changing its optional TypeScript field declaration.
 * Place directly below `@property({ attribute: false, noAccessor: true })`.
 */
export function snapshotOptionalProperty<T>(
  project: (value: unknown) => T | undefined,
): PropertyDecorator {
  return (prototype: object, propertyKey: string | symbol): void => {
    const key = Symbol(String(propertyKey));
    Object.defineProperty(prototype, propertyKey, {
      configurable: true,
      enumerable: true,
      get(this: Record<symbol, SnapshotProperty<T | undefined> | undefined>): T | undefined {
        return this[key]?.read();
      },
      set(
        this: SnapshotPropertyHost & Record<symbol, SnapshotProperty<T | undefined> | undefined>,
        value: T | undefined,
      ): void {
        const property = this[key] ??= new SnapshotProperty<T | undefined>(undefined, project);
        if (value === undefined && property.read() === undefined) property.forgetSource();
        else property.assign(this, propertyKey, value);
      },
    });
  };
}
