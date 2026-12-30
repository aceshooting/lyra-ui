import { LitElement } from 'lit';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from './collection-policy.js';
import type { LyraElement, LyraCollectionSupport } from './lyra-element.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getInheritedPropertyDescriptor,
  getOwnDataDescriptor,
  isPlainDataRecord as isRealmNeutralPlainRecord,
  readOwnArrayLength,
} from './data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from './dev-mode-attribute-warning.js';
import { registerReadonlyDateSnapshot } from './dom-guards.js';
import { getPlainNumberFormat } from './intl-cache.js';
import { isRuntimeArray } from './object-guards.js';

/** Maximum number of plain-record properties retained across one snapshot. */
const PUBLIC_COLLECTION_NODE_LIMIT = 50_000;
/** Maximum non-rollback source positions inspected while producing one snapshot. */
const PUBLIC_COLLECTION_WORK_LIMIT = PUBLIC_COLLECTION_NODE_LIMIT * 2;
/** Maximum nesting depth traversed while detaching plain records and nested arrays. */
const PUBLIC_COLLECTION_DEPTH_LIMIT = 256;
const OMIT_COLLECTION_VALUE = Symbol('omit-public-collection-value');
const EXHAUSTED_COLLECTION_VALUE = Symbol('exhausted-public-collection-value');
const normalizedCollectionWrites = new WeakMap<LyraElement, Set<PropertyKey>>();

/** Only wrappers created here can expose their native data to another snapshot pass. Their
 * contents still cross the receiving boundary's policy, budgets and destination realm. */
const readonlySnapshotWrappers = new WeakMap<object,
  | { readonly kind: 'date'; readonly time: number; readonly dateConstructor: DateConstructor }
  | { readonly kind: 'map'; readonly backing: ReadonlyMap<unknown, unknown> }
  | { readonly kind: 'set'; readonly backing: ReadonlySet<unknown> }
>();

/** What a full copy of a frozen record or array made by this boundary spends and needs, so that
 * assigning it again (`el.items = [...el.items, next]`) can keep it. While the first copy is being
 * made, `depth` counts from the root, and `nodes` and `work` are what the budget had before it. */
interface OwnedSnapshotCost {
  keepable: boolean;
  nodes: number;
  work: number;
  /** Levels of objects below the value. */
  depth: number;
  /** Entries of the longest array. */
  entries: number;
  dateConstructor: DateConstructor | undefined;
}

/** The records and arrays made by this boundary. One holding something that a second copy would not
 * repeat exactly, such as an alias or a `Map`, has no entry, and neither has an object frozen by the
 * caller. */
const ownedSnapshotCosts = new WeakMap<object, OwnedSnapshotCost>();

/** Keep the last host-owned source when a component writes a normalized public value back through
 * the collection boundary. The write still snapshots and updates the public property; only the
 * unchanged host source remains eligible for the next declarative rebind no-op. */
export function writeNormalizedOwnedCollection(
  host: LyraElement,
  property: PropertyKey,
  write: () => void
): void {
  let active = normalizedCollectionWrites.get(host);
  if (!active) normalizedCollectionWrites.set(host, (active = new Set()));
  const alreadyActive = active.has(property);
  active.add(property);
  try {
    write();
  } finally {
    if (!alreadyActive) active.delete(property);
    if (active.size === 0) normalizedCollectionWrites.delete(host);
  }
}

type CollectionSnapshotFailure =
  | typeof OMIT_COLLECTION_VALUE
  | typeof EXHAUSTED_COLLECTION_VALUE;

function isCollectionSnapshotFailure(
  value: unknown
): value is CollectionSnapshotFailure {
  return (
    value === OMIT_COLLECTION_VALUE || value === EXHAUSTED_COLLECTION_VALUE
  );
}

/**
 * Which end of an over-limit root array the boundary keeps: the leading entries (`'oldest'`, the
 * default), or the trailing ones (`'newest'`) for append-ordered data such as logs, transcripts
 * and sample streams, whose newest entries are the ones a reader needs.
 */
type CollectionRetention = 'oldest' | 'newest';

/** What the shared boundary had to drop from the root of one assignment. */
export interface CollectionTruncation {
  /** Which end of an ordered root was kept. */
  readonly kept: CollectionRetention;
  /** Root entries the retained snapshot holds. */
  readonly retained: number;
  /** Root entries (array positions, `Map`/`Set` entries, or record keys) in the assigned source. */
  readonly source: number;
}

/** Options for {@link snapshotPublicCollection}. */
export interface PublicCollectionSnapshotOptions {
  /** Which end of an over-limit root array to keep. Defaults to `'oldest'`. */
  readonly retain?: CollectionRetention;
  /** Called once when a limit left root entries out. */
  readonly onTruncate?: (truncation: CollectionTruncation) => void;
  /** Called once instead when no limit did, but root entries have values that cannot be copied. */
  readonly onReject?: (rejection: CollectionTruncation) => void;
  /**
   * Raised maximums for a domain that documents its own memory budget (for example a zoomable
   * chart's long series). `limits` still lowers them. Values below the shared defaults are ignored.
   */
  readonly ceilings?: {
    readonly entries?: number;
    readonly nodes?: number;
  };
  /** Optional lower ceilings for a schema with a smaller accepted input shape. */
  readonly limits?: {
    readonly entries?: number;
    readonly nodes?: number;
    readonly depth?: number;
  };
  /** Keep a bounded prefix of nested arrays instead of rejecting their containing record. */
  readonly nestedArrayPrefix?: boolean;
  /** Select how an own data property crosses the boundary without reading accessors. */
  readonly recordKey?: (key: string, value: unknown, depth: number) => 'copy' | 'preserve' | 'omit';
  /** Reports any rejected or capped input independently of root-level truncation. */
  readonly onResult?: (result: Readonly<{ invalid: boolean; truncated: boolean }>) => void;
}

interface CollectionSnapshotBudget {
  remaining: number;
  remainingWork: number;
  readonly seen: WeakMap<object, unknown>;
  /** What the record or array being copied holds so far, for its {@link OwnedSnapshotCost}. */
  part: OwnedSnapshotCost;
  /** A value was kept without a look at its children or a note in `seen`. */
  kept: boolean;
  /** Spend exactly what a full copy does: keep only what has no object children, and note it. */
  readonly exact: boolean;
  /** The value, work or depth limit refused something, or was too near to keep a value. */
  limitReached: boolean;
  readonly additions: object[];
  readonly realm: SnapshotRealm;
  readonly entryLimit: number;
  readonly depthLimit: number;
  readonly nestedArrayPrefix: boolean;
  /** Set for assigned collections. Event details never share a record with component state. */
  readonly keepsOwnedRecords?: boolean;
  readonly recordKey?: PublicCollectionSnapshotOptions['recordKey'];
  invalid: boolean;
  truncated: boolean;
  /** Root-array retention; nested prefix truncation requires an explicit policy opt-in. */
  readonly retention?: CollectionRetention;
  /** What the root lost, written only by root-level code and only when it lost entries. */
  rootLoss?: CollectionTruncation;
  /** Whether a limit caused {@link rootLoss}, not only values that cannot be copied. */
  rootCut?: boolean;
}

function boundedSnapshotLimit(value: number | undefined, maximum: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? Math.min(value, maximum)
    : maximum;
}

function raisedSnapshotCeiling(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > fallback ? value : fallback;
}

function recordRootLoss(
  budget: CollectionSnapshotBudget,
  kept: CollectionRetention,
  source: number,
  retained: number,
  cut: boolean
): void {
  if (retained < source) {
    budget.rootLoss = Object.freeze({ kept, retained, source });
    budget.rootCut = cut;
  }
}

/** Hands on what a root lost, by its reason: a limit, or values that cannot be copied. */
function reportRootLoss(options: PublicCollectionSnapshotOptions, loss: CollectionTruncation, cut: boolean | undefined): void {
  (cut ? options.onTruncate : options.onReject)?.(loss);
}

function consumeSnapshotWork(budget: CollectionSnapshotBudget): boolean {
  if (budget.remainingWork <= 0) {
    budget.limitReached = true;
    return false;
  }
  budget.remainingWork -= 1;
  return true;
}

function snapshotNodesSpent(budget: CollectionSnapshotBudget): boolean {
  if (budget.remaining > 0) return false;
  budget.limitReached = true;
  return true;
}

/** Starts the cost of a record or array at `depth`; {@link finishPart} ends it. */
function startPart(budget: CollectionSnapshotBudget, depth: number, keepable: boolean): OwnedSnapshotCost {
  return (budget.part = {
    keepable: keepable && !budget.recordKey,
    nodes: budget.remaining,
    work: budget.remainingWork,
    depth,
    entries: 0,
    dateConstructor: undefined,
  });
}

/** Adds what a finished record or array holds to its container, and remembers its own cost. */
function finishPart(
  budget: CollectionSnapshotBudget,
  output: object,
  part: OwnedSnapshotCost,
  container: OwnedSnapshotCost,
  depth: number
): void {
  budget.part = container;
  if (part.depth > container.depth) container.depth = part.depth;
  if (part.entries > container.entries) container.entries = part.entries;
  container.dateConstructor ??= part.dateConstructor;
  if (!part.keepable) container.keepable = false;
  else if (budget.keepsOwnedRecords) {
    part.nodes -= budget.remaining;
    part.work -= budget.remainingWork;
    part.depth -= depth;
    ownedSnapshotCosts.set(output, part);
  }
}

interface SnapshotRealm {
  readonly Array: ArrayConstructor;
  readonly Blob?: typeof Blob | undefined;
  readonly Date: DateConstructor;
  readonly Map: MapConstructor;
  readonly Object: ObjectConstructor;
  readonly Set: SetConstructor;
}

function snapshotRealm(view?: Window | SnapshotRealm | null): SnapshotRealm {
  const candidate = view as Partial<SnapshotRealm> | undefined;
  return {
    Array: candidate?.Array ?? Array,
    Blob: candidate?.Blob ?? globalThis.Blob,
    Date: candidate?.Date ?? Date,
    Map: candidate?.Map ?? Map,
    Object: candidate?.Object ?? Object,
    Set: candidate?.Set ?? Set,
  };
}

function isNativeArrayBufferView(value: object): value is ArrayBufferView {
  return ArrayBuffer.isView(value);
}

function hasBlobBrand(value: object, constructor: typeof Blob | undefined): boolean {
  if (!constructor) return false;
  const sizeGetter = Object.getOwnPropertyDescriptor(constructor.prototype, 'size')?.get;
  if (!sizeGetter) return false;
  try {
    sizeGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

export function isImmutableBlob(value: object, ownerBlob: typeof Blob | undefined): boolean {
  // The host runtime and the owner document may implement different Blob brands.
  const globalBlob = globalThis.Blob;
  return hasBlobBrand(value, ownerBlob) || (ownerBlob !== globalBlob && hasBlobBrand(value, globalBlob));
}

const MUTATING_DATE_METHODS = new Set<PropertyKey>([
  'setDate',
  'setFullYear',
  'setHours',
  'setMilliseconds',
  'setMinutes',
  'setMonth',
  'setSeconds',
  'setTime',
  'setUTCDate',
  'setUTCFullYear',
  'setUTCHours',
  'setUTCMilliseconds',
  'setUTCMinutes',
  'setUTCMonth',
  'setUTCSeconds',
  'setYear',
]);

function nativeDateTime(value: object): number | typeof OMIT_COLLECTION_VALUE {
  const wrapper = readonlySnapshotWrappers.get(value);
  if (wrapper?.kind === 'date') return wrapper.time;
  try {
    return Date.prototype.getTime.call(value);
  } catch {
    return OMIT_COLLECTION_VALUE;
  }
}

/** Reads the epoch from a native Date or its owned snapshot without invoking caller methods. */
export function getCollectionDateTime(value: object): number | undefined {
  const time = nativeDateTime(value);
  return time === OMIT_COLLECTION_VALUE ? undefined : time;
}

/** Reads the private native backing of a readonly Map or Set snapshot created by this boundary.
 * Any other value, including a caller's own Map or Set, yields `undefined`. */
export function getCollectionSnapshotEntries(value: object):
  | { readonly kind: 'map'; readonly entries: IterableIterator<readonly [unknown, unknown]> }
  | { readonly kind: 'set'; readonly values: IterableIterator<unknown> }
  | undefined {
  const wrapper = readonlySnapshotWrappers.get(value);
  if (wrapper?.kind === 'map') return { kind: 'map', entries: wrapper.backing.entries() };
  if (wrapper?.kind === 'set') return { kind: 'set', values: wrapper.backing.values() };
  return undefined;
}

/** A Date has mutable internal slots that `Object.freeze()` cannot protect. Keep its familiar
 * read API and realm-specific `instanceof` behavior behind a proxy whose target is unreachable,
 * while rejecting both normal mutators and borrowed `Date.prototype` mutators. */
function snapshotReadonlyDate(
  source: object,
  time: number,
  budget: CollectionSnapshotBudget
): Date {
  // The snapshot lives as long as its row: it must hold neither the budget nor, through it, the
  // whole assigned collection.
  const DateConstructor = budget.realm.Date;
  const target = new DateConstructor(time);
  const boundMethods = new Map<PropertyKey, Function>();
  const rejectMutation = () => {
    throw new TypeError('Cannot mutate a readonly Date snapshot');
  };
  const snapshot = new Proxy(target, {
    get(date, key) {
      if (MUTATING_DATE_METHODS.has(key)) return rejectMutation;
      if (key === 'constructor') return DateConstructor;
      const value = Reflect.get(date, key, date) as unknown;
      if (typeof value !== 'function') return value;
      const cached = boundMethods.get(key);
      if (cached) return cached;
      const bound = value.bind(date);
      boundMethods.set(key, bound);
      return bound;
    },
  });
  readonlySnapshotWrappers.set(snapshot, { kind: 'date', time, dateConstructor: DateConstructor });
  registerReadonlyDateSnapshot(snapshot, time);
  budget.part.dateConstructor = DateConstructor;
  rememberSnapshot(budget, source, snapshot);
  return Object.freeze(snapshot);
}

function rememberSnapshot(
  budget: CollectionSnapshotBudget,
  source: object,
  snapshot: unknown
): void {
  budget.seen.set(source, snapshot);
  setRealmArrayEntry(budget.additions, budget.additions.length, source, Array.prototype);
}

function rollbackSnapshotTransaction(
  budget: CollectionSnapshotBudget,
  remaining: number,
  additions: number
): void {
  // A failed branch may return its retained-node allowance and provisional aliases, but source
  // positions already inspected remain spent so many hostile rows cannot multiply total work.
  budget.remaining = remaining;
  for (let index = budget.additions.length - 1; index >= additions; index -= 1)
    budget.seen.delete(budget.additions[index]!);
  budget.additions.length = additions;
}

function snapshotTransaction<T>(
  budget: CollectionSnapshotBudget,
  create: () => T | CollectionSnapshotFailure
): T | CollectionSnapshotFailure {
  const { remaining, part } = budget;
  const additions = budget.additions.length;
  const result = create();
  if (!isCollectionSnapshotFailure(result)) return result;
  budget.part = part;
  rollbackSnapshotTransaction(budget, remaining, additions);
  return result;
}

function emptyRealmArray(realm: SnapshotRealm): readonly unknown[] {
  return Object.freeze(new realm.Array());
}

function setRealmRecordEntry(
  output: Record<PropertyKey, unknown>,
  key: string,
  entry: unknown,
  objectPrototype: object,
): void {
  if (key === '__proto__' || key in objectPrototype) {
    Object.defineProperty(output, key, {
      value: entry,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    output[key] = entry;
  }
}

function setRealmArrayEntry(
  output: unknown[],
  index: number,
  entry: unknown,
  arrayPrototype: object,
): void {
  if (index in arrayPrototype) {
    Object.defineProperty(output, index, {
      value: entry,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    output[index] = entry;
  }
}

/** The frozen record copy, or a `CollectionSnapshotFailure` marker when an entry cannot be kept. */
function snapshotDataRecord(
  value: object,
  nullPrototype: boolean,
  budget: CollectionSnapshotBudget,
  depth: number,
  preserveRecordKeys?: ReadonlySet<PropertyKey>,
  preserveCollectionItemKeys?: ReadonlySet<PropertyKey>
): unknown {
  // Construct directly with the destination realm prototype to preserve fast-mode hidden classes;
  // fall back to defineProperty only for `__proto__` or keys present on `Object.prototype`.
  const objectPrototype = budget.realm.Object.prototype;
  const output = (
    nullPrototype
      ? budget.realm.Object.create(null)
      : budget.realm.Object === Object
        ? {}
        : new budget.realm.Object()
  ) as Record<PropertyKey, unknown>;
  rememberSnapshot(budget, value, output);
  const container = budget.part;
  const part = startPart(budget, depth, !nullPrototype);
  try {
    for (const key in value) {
      if (!consumeSnapshotWork(budget)) return EXHAUSTED_COLLECTION_VALUE;
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      ) {
        if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) budget.invalid = true;
        part.keepable = false;
        continue;
      }
      if (snapshotNodesSpent(budget)) return EXHAUSTED_COLLECTION_VALUE;
      budget.remaining -= 1;
      const disposition = budget.recordKey?.(key, descriptor.value, depth) ?? 'copy';
      if (disposition === 'omit') {
        budget.invalid = true;
        continue;
      }
      const entry = disposition === 'preserve' || preserveRecordKeys?.has(key)
        ? descriptor.value
        : preserveCollectionItemKeys?.has(key)
        ? snapshotIdentityCollection(descriptor.value, budget.realm, budget)
        : snapshotCollectionValue(
            descriptor.value, budget, depth + 1, undefined, undefined,
            budget.nestedArrayPrefix && isRuntimeArray(descriptor.value)
          );
      if (isCollectionSnapshotFailure(entry)) {
        if (entry === OMIT_COLLECTION_VALUE) budget.invalid = true;
        else budget.truncated = true;
        return entry;
      }
      if (nullPrototype) output[key] = entry;
      else setRealmRecordEntry(output, key, entry, objectPrototype);
    }
  } catch {
    return OMIT_COLLECTION_VALUE;
  }
  finishPart(budget, output, part, container, depth);
  return Object.freeze(output);
}

/**
 * Detaches the data-bearing portion of a public collection without invoking accessors or an
 * arbitrary iterable. Platform objects and functions remain identity values; arrays and plain
 * records are copied recursively, bounded, and frozen before they become observable.
 */
function snapshotCollectionValue(
  value: unknown,
  budget: CollectionSnapshotBudget,
  depth: number,
  preserveRecordKeys?: ReadonlySet<PropertyKey>,
  preserveCollectionItemKeys?: ReadonlySet<PropertyKey>,
  allowPrefixTruncation = false
): unknown {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return value;
  }
  if (typeof value === 'function') return value;
  if (budget.seen.has(value)) {
    budget.part.keepable = false;
    return budget.seen.get(value);
  }
  if (depth > budget.depthLimit) {
    budget.limitReached = true;
    return EXHAUSTED_COLLECTION_VALUE;
  }
  if (snapshotNodesSpent(budget)) return EXHAUSTED_COLLECTION_VALUE;

  // An owned value is already detached and frozen. It still spends its budget, and any policy or realm
  // that would produce a different copy takes the full path. One node stays free, so that a full copy
  // could not have been refused anything inside either. The root is always a new container.
  const cost = depth > 0 && budget.keepsOwnedRecords && !budget.recordKey && !preserveRecordKeys && !preserveCollectionItemKeys
    ? ownedSnapshotCosts.get(value)
    : undefined;
  if (cost !== undefined && (!budget.exact || cost.depth === 0)) {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (
      cost.nodes < budget.remaining && cost.work <= budget.remainingWork &&
      cost.entries <= budget.entryLimit && depth + cost.depth <= budget.depthLimit &&
      (prototype === budget.realm.Object.prototype || prototype === budget.realm.Array.prototype) &&
      (cost.dateConstructor === undefined || cost.dateConstructor === budget.realm.Date)
    ) {
      budget.remaining -= cost.nodes;
      budget.remainingWork -= cost.work;
      const { part } = budget;
      if (depth + cost.depth > part.depth) part.depth = depth + cost.depth;
      if (cost.entries > part.entries) part.entries = cost.entries;
      part.dateConstructor ??= cost.dateConstructor;
      if (budget.exact) rememberSnapshot(budget, value, value);
      else budget.kept = true;
      return value;
    }
    budget.limitReached = true;
  }
  if (depth > budget.part.depth) budget.part.depth = depth;

  if (isRuntimeArray(value)) {
    if (!consumeSnapshotWork(budget)) return EXHAUSTED_COLLECTION_VALUE;
    const sourceLength = readOwnArrayLength(value);
    if (sourceLength === undefined) {
      budget.invalid = true;
      budget.part.keepable = false;
      return allowPrefixTruncation ? emptyRealmArray(budget.realm) : OMIT_COLLECTION_VALUE;
    }
    if (
      !allowPrefixTruncation &&
      sourceLength > budget.entryLimit
    )
      return EXHAUSTED_COLLECTION_VALUE;
    const length = Math.min(sourceLength, budget.entryLimit);
    // An append-ordered root walks from its end, so either way the snapshot is the longest
    // contiguous run from the retained end that fits both the entry limit and the value budget.
    const newest = depth === 0 && allowPrefixTruncation && budget.retention === 'newest';
    const arrayPrototype = budget.realm.Array.prototype;
    const output = (budget.realm.Array === Array ? [] : new budget.realm.Array()) as unknown[];
    rememberSnapshot(budget, value, output);
    const container = budget.part;
    const part = startPart(budget, depth, true);
    // The array itself was one piece of work.
    part.work += 1;
    const kept: unknown[] | undefined = newest ? [] : undefined;
    // Positions walked (the retained run), and those skipped because their value cannot cross
    // the boundary (left as holes).
    let walked = 0;
    let dropped = 0;
    for (; walked < length; walked += 1) {
      if (snapshotNodesSpent(budget) || !consumeSnapshotWork(budget)) {
        if (!allowPrefixTruncation) return EXHAUSTED_COLLECTION_VALUE;
        break;
      }
      const index = newest ? sourceLength - 1 - walked : walked;
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) {
        part.keepable = false;
        continue;
      }
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
        budget.invalid = true;
        if (!allowPrefixTruncation) return OMIT_COLLECTION_VALUE;
        dropped += 1;
        continue;
      }
      const remaining = budget.remaining;
      const additions = budget.additions.length;
      budget.remaining -= 1;
      const entry = snapshotCollectionValue(
        descriptor.value, budget, depth + 1, undefined, undefined,
        budget.nestedArrayPrefix && isRuntimeArray(descriptor.value)
      );
      if (isCollectionSnapshotFailure(entry)) {
        rollbackSnapshotTransaction(budget, remaining, additions);
        budget.part = part;
        if (entry === OMIT_COLLECTION_VALUE) {
          budget.invalid = true;
          if (!allowPrefixTruncation) return OMIT_COLLECTION_VALUE;
          dropped += 1;
          continue;
        }
        budget.truncated = true;
        if (!allowPrefixTruncation) return EXHAUSTED_COLLECTION_VALUE;
        break;
      }
      if (kept) {
        setRealmArrayEntry(kept, kept.length, index, Array.prototype);
        setRealmArrayEntry(kept, kept.length, entry, Array.prototype);
      } else {
        setRealmArrayEntry(output, index, entry, arrayPrototype);
      }
    }
    if (kept) {
      const offset = sourceLength - walked;
      // Write in ascending target-index order so dense arrays stay packed.
      for (let index = kept.length - 2; index >= 0; index -= 2) {
        setRealmArrayEntry(output, (kept[index] as number) - offset, kept[index + 1], arrayPrototype);
      }
    }
    if (output.length !== walked) output.length = walked;
    if (walked < sourceLength) budget.truncated = true;
    if (allowPrefixTruncation && depth === 0)
      recordRootLoss(budget, newest ? 'newest' : 'oldest', sourceLength, walked - dropped, walked < sourceLength);
    if (dropped > 0 || walked < sourceLength) part.keepable = false;
    if (walked > part.entries) part.entries = walked;
    finishPart(budget, output, part, container, depth);
    return Object.freeze(output);
  }

  // Plain records dominate this hot path. Classify them before Map/Set brand probes so a normal
  // 10k-row assignment does not incur two caught TypeErrors for every row.
  // Map/Set facades deliberately have an ordinary object prototype, but their data is held in
  // a private native backing collection rather than enumerable own properties.
  const existingWrapper = readonlySnapshotWrappers.get(value);
  if (
    budget.keepsOwnedRecords &&
    existingWrapper?.kind === 'date' &&
    existingWrapper.dateConstructor === budget.realm.Date
  ) {
    budget.part.dateConstructor = budget.realm.Date;
    if (budget.exact) rememberSnapshot(budget, value, value);
    else budget.kept = true;
    return value;
  }
  if (!existingWrapper && isRealmNeutralPlainRecord(value)) {
    let prototype: object | null;
    try {
      prototype = Object.getPrototypeOf(value);
    } catch {
      return OMIT_COLLECTION_VALUE;
    }
    return snapshotDataRecord(
      value,
      prototype === null,
      budget,
      depth,
      preserveRecordKeys,
      preserveCollectionItemKeys
    );
  }

  const dateTime = nativeDateTime(value);
  if (dateTime !== OMIT_COLLECTION_VALUE)
    return snapshotReadonlyDate(value, dateTime, budget);

  // What holds a `Map`, `Set`, rectangle or blob is copied again each time.
  budget.part.keepable = false;
  const entries = nativeMapEntries(value);
  if (entries)
    return snapshotDetachedMap(
      value,
      entries,
      budget,
      depth,
      allowPrefixTruncation
    );
  const values = nativeSetValues(value);
  if (values)
    return snapshotDetachedSet(
      value,
      values,
      budget,
      depth,
      allowPrefixTruncation
    );
  // Mutable binary views have no truthful recursively-frozen same-shape representation. No
  // enrolled public property uses one; a hostile/untyped assignment fails closed here. Event
  // contracts that expose bytes must define their own detached representation.
  if (isNativeArrayBufferView(value)) {
    budget.invalid = true;
    return OMIT_COLLECTION_VALUE;
  }
  const rect = snapshotDOMRect(value, budget);
  if (rect !== OMIT_COLLECTION_VALUE) return rect;
  if (isImmutableBlob(value, budget.realm.Blob)) return value;

  // JavaScript exposes a custom-prototype record's own names only through eager reflection, while
  // `for...in` also traverses its prototype. Neither can satisfy this generic boundary's bounded,
  // prototype-independent work contract. Components that deliberately accept such records use a
  // schema-aware owned accessor with domain-specific limits instead.
  budget.invalid = true;
  return OMIT_COLLECTION_VALUE;
}

/** Counts a plain record's enumerable keys, up to the boundary's own work ceiling. */
function boundedRecordSize(value: object, limit = PUBLIC_COLLECTION_WORK_LIMIT): number | undefined {
  let size = 0;
  try {
    for (const key in value) {
      if (typeof key === 'string') size += 1;
      if (size >= limit) break;
    }
  } catch {
    return undefined;
  }
  return size;
}

/**
 * @internal Applies the shared bounded collection snapshot at a component-owned accessor.
 *
 * One assignment retains at most 10,000 entries per array and 50,000 values in total. A root array,
 * `Map` or `Set` that exceeds either keeps a contiguous run of its entries, a root record keeps
 * nothing, and a root entry holding a value that cannot cross the boundary (a class instance, a
 * typed array) is left out. `options.onTruncate` reports a cut and `options.onReject` entries left
 * out without one, so nothing is lost silently; `options.retain` chooses whether an over-limit root array keeps its leading entries
 * (the default) or its trailing, newest ones.
 */
export function snapshotPublicCollection(
  value: unknown,
  view?: Window | null,
  options: PublicCollectionSnapshotOptions = {}
): unknown {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    options.onResult?.(Object.freeze({ invalid: false, truncated: false }));
    return value;
  }
  const realm = snapshotRealm(view);
  // Both passes use one policy, including when its settings come from getters.
  const { limits, ceilings, nestedArrayPrefix = false, recordKey, retain = 'oldest' } = options;
  const nodeLimit = boundedSnapshotLimit(limits?.nodes, raisedSnapshotCeiling(ceilings?.nodes, PUBLIC_COLLECTION_NODE_LIMIT));
  const entryLimit = boundedSnapshotLimit(limits?.entries, raisedSnapshotCeiling(ceilings?.entries, PUBLIC_COLLECTION_ENTRY_LIMIT));
  const depthLimit = boundedSnapshotLimit(limits?.depth, PUBLIC_COLLECTION_DEPTH_LIMIT);
  const createBudget = (exact: boolean): CollectionSnapshotBudget => ({
    remaining: nodeLimit,
    remainingWork: nodeLimit * 2,
    seen: new WeakMap(),
    part: { keepable: false, nodes: 0, work: 0, depth: 0, entries: 0, dateConstructor: undefined },
    kept: false,
    exact,
    limitReached: false,
    additions: [],
    realm,
    entryLimit,
    depthLimit,
    nestedArrayPrefix,
    keepsOwnedRecords: true,
    recordKey,
    invalid: false,
    truncated: false,
    retention: retain,
  });
  const copy = (): unknown => snapshotTransaction(budget, () =>
    snapshotCollectionValue(value, budget, 0, undefined, undefined, true)
  );
  // A record policy must see each key only once. Account for owned dates exactly from the start
  // so even a limit immediately after a date cannot replay the callback.
  let budget = createBudget(recordKey !== undefined);
  let snapshot = copy();
  // A second reference to a kept value or to a part of it was charged again. Near a limit only an
  // exact pass tells what fits.
  if (budget.kept && budget.limitReached) {
    budget = createBudget(true);
    snapshot = copy();
  }
  if (!isCollectionSnapshotFailure(snapshot)) {
    if (budget.rootLoss) reportRootLoss(options, budget.rootLoss, budget.rootCut);
    options.onResult?.(Object.freeze({ invalid: budget.invalid, truncated: budget.truncated }));
    return snapshot;
  }
  options.onResult?.(Object.freeze({
    invalid: budget.invalid || snapshot === OMIT_COLLECTION_VALUE,
    truncated: budget.truncated || snapshot === EXHAUSTED_COLLECTION_VALUE,
  }));
  if (isRuntimeArray(value) || isNativeArrayBufferView(value as object))
    return emptyRealmArray(realm);
  if (typeof value === 'object') {
    if (nativeMapEntries(value))
      return readonlyMapFacade(new realm.Map(), realm);
    if (nativeSetValues(value))
      return readonlySetFacade(new realm.Set(), realm);
    if (isRealmNeutralPlainRecord(value)) {
      const size = boundedRecordSize(value, nodeLimit * 2);
      if (size) reportRootLoss(options, Object.freeze({ kept: 'oldest', retained: 0, source: size }), snapshot === EXHAUSTED_COLLECTION_VALUE);
      let prototype: object | null = null;
      try {
        prototype = Object.getPrototypeOf(value);
      } catch {
        return emptyRealmArray(realm);
      }
      return Object.freeze(
        realm.Object.create(
          prototype === null ? null : realm.Object.prototype
        ) as object
      );
    }
  }
  // Unclassifiable roots (including revoked/proxy-wrapped collections) never cross by identity.
  return emptyRealmArray(realm);
}

function nativeMapEntries(
  value: object
): IterableIterator<readonly [unknown, unknown]> | undefined {
  const wrapper = readonlySnapshotWrappers.get(value);
  try {
    return Map.prototype.entries.call(wrapper?.kind === 'map' ? wrapper.backing : value) as IterableIterator<
      readonly [unknown, unknown]
    >;
  } catch {
    return undefined;
  }
}

function nativeSetValues(value: object): IterableIterator<unknown> | undefined {
  const wrapper = readonlySnapshotWrappers.get(value);
  try {
    return Set.prototype.values.call(wrapper?.kind === 'set' ? wrapper.backing : value) as IterableIterator<unknown>;
  } catch {
    return undefined;
  }
}

function snapshotDOMRect(
  value: object,
  budget: CollectionSnapshotBudget
): Readonly<Record<string, number>> | typeof OMIT_COLLECTION_VALUE {
  if (typeof DOMRectReadOnly === 'undefined') return OMIT_COLLECTION_VALUE;
  const nativePrototype = DOMRectReadOnly.prototype;
  const output = budget.realm.Object.create(
    budget.realm.Object.prototype
  ) as Record<string, number>;
  for (const key of [
    'x',
    'y',
    'width',
    'height',
    'top',
    'right',
    'bottom',
    'left',
  ] as const) {
    let coordinate: unknown;
    try {
      const getter = Object.getOwnPropertyDescriptor(nativePrototype, key)?.get;
      if (!getter) return OMIT_COLLECTION_VALUE;
      coordinate = getter.call(value);
    } catch {
      return OMIT_COLLECTION_VALUE;
    }
    if (typeof coordinate !== 'number' || !Number.isFinite(coordinate))
      return OMIT_COLLECTION_VALUE;
    Object.defineProperty(output, key, {
      value: coordinate,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }
  return Object.freeze(output);
}

function readonlyMapFacade(
  backing: ReadonlyMap<unknown, unknown>,
  realm = snapshotRealm()
): ReadonlyMap<unknown, unknown> {
  let facade: ReadonlyMap<unknown, unknown>;
  facade = realm.Object.create(realm.Object.prototype) as ReadonlyMap<
    unknown,
    unknown
  >;
  Object.defineProperties(facade, {
    size: { enumerable: true, get: () => backing.size },
    entries: { value: () => backing.entries() },
    get: { value: (key: unknown) => backing.get(key) },
    has: { value: (key: unknown) => backing.has(key) },
    keys: { value: () => backing.keys() },
    values: { value: () => backing.values() },
    forEach: {
      value: (
        callback: (
          value: unknown,
          key: unknown,
          map: ReadonlyMap<unknown, unknown>
        ) => void,
        thisArg?: unknown
      ) =>
        backing.forEach((entry, key) =>
          callback.call(thisArg, entry, key, facade)
        ),
    },
    [Symbol.iterator]: { value: () => backing[Symbol.iterator]() },
  });
  readonlySnapshotWrappers.set(facade, { kind: 'map', backing });
  return Object.freeze(facade);
}

function readonlySetFacade(
  backing: ReadonlySet<unknown>,
  realm = snapshotRealm()
): ReadonlySet<unknown> {
  let facade: ReadonlySet<unknown>;
  facade = realm.Object.create(realm.Object.prototype) as ReadonlySet<unknown>;
  Object.defineProperties(facade, {
    size: { enumerable: true, get: () => backing.size },
    entries: { value: () => backing.entries() },
    has: { value: (entry: unknown) => backing.has(entry) },
    keys: { value: () => backing.keys() },
    values: { value: () => backing.values() },
    forEach: {
      value: (
        callback: (
          value: unknown,
          key: unknown,
          set: ReadonlySet<unknown>
        ) => void,
        thisArg?: unknown
      ) =>
        backing.forEach((entry) =>
          callback.call(thisArg, entry, entry, facade)
        ),
    },
    [Symbol.iterator]: { value: () => backing[Symbol.iterator]() },
  });
  readonlySnapshotWrappers.set(facade, { kind: 'set', backing });
  return Object.freeze(facade);
}

/** Creates a frozen facade whose mutating `Map` methods and mutable backing store are unreachable. */
function snapshotIdentityMap(
  entries: IterableIterator<readonly [unknown, unknown]>,
  realm: SnapshotRealm,
  budget: CollectionSnapshotBudget | undefined,
  entryLimit: number
): ReadonlyMap<unknown, unknown> | typeof EXHAUSTED_COLLECTION_VALUE {
  const backing = new realm.Map<unknown, unknown>();
  for (let count = 0; count < entryLimit; count += 1) {
    const next = entries.next();
    if (next.done) break;
    if (budget && !consumeSnapshotWork(budget))
      return EXHAUSTED_COLLECTION_VALUE;
    backing.set(next.value[0], next.value[1]);
  }
  return readonlyMapFacade(backing, realm);
}

/** Creates a frozen facade whose mutating `Set` methods and mutable backing store are unreachable. */
function snapshotIdentitySet(
  values: IterableIterator<unknown>,
  realm: SnapshotRealm,
  budget: CollectionSnapshotBudget | undefined,
  entryLimit: number
): ReadonlySet<unknown> | typeof EXHAUSTED_COLLECTION_VALUE {
  const backing = new realm.Set<unknown>();
  for (let count = 0; count < entryLimit; count += 1) {
    const next = values.next();
    if (next.done) break;
    if (budget && !consumeSnapshotWork(budget))
      return EXHAUSTED_COLLECTION_VALUE;
    backing.add(next.value);
  }
  return readonlySetFacade(backing, realm);
}

/** A native `Map`/`Set` size read through the platform getter, never through the object itself. */
function nativeCollectionSize(source: object, kind: 'map' | 'set'): number | undefined {
  const wrapper = readonlySnapshotWrappers.get(source);
  try {
    const size = Object.getOwnPropertyDescriptor(kind === 'map' ? Map.prototype : Set.prototype, 'size')
      ?.get?.call(wrapper?.kind === kind ? wrapper.backing : source) as unknown;
    return typeof size === 'number' ? size : undefined;
  } catch {
    return undefined;
  }
}

/** Records what a `Map`/`Set` lost. Like in an array, an entry omitted as invalid is `invalid` only;
 *  `truncated` is a real cut (the entry limit, or an iterator that stopped early) leaving entries
 *  never visited. */
function recordNativeCollectionLoss(
  budget: CollectionSnapshotBudget,
  source: object,
  kind: 'map' | 'set',
  retained: number,
  visited: number,
  root: boolean
): void {
  const size = nativeCollectionSize(source, kind) ?? 0;
  if (visited < size) budget.truncated = true;
  if (root) recordRootLoss(budget, 'oldest', size, retained, visited < size);
}

function snapshotDetachedMap(
  source: object,
  entries: IterableIterator<readonly [unknown, unknown]>,
  budget: CollectionSnapshotBudget,
  depth: number,
  allowPrefixTruncation: boolean
): ReadonlyMap<unknown, unknown> | typeof EXHAUSTED_COLLECTION_VALUE {
  const backing = new budget.realm.Map<unknown, unknown>();
  let visited = 0;
  const facade = readonlyMapFacade(backing, budget.realm);
  rememberSnapshot(budget, source, facade);
  const settle = (): ReadonlyMap<unknown, unknown> => {
    recordNativeCollectionLoss(budget, source, 'map', backing.size, visited, allowPrefixTruncation);
    return facade;
  };
  for (let count = 0; count < budget.entryLimit; count += 1) {
    let next: IteratorResult<readonly [unknown, unknown]>;
    try {
      next = entries.next();
    } catch {
      break;
    }
    if (next.done) break;
    if (snapshotNodesSpent(budget) || !consumeSnapshotWork(budget))
      return allowPrefixTruncation
        ? settle()
        : EXHAUSTED_COLLECTION_VALUE;
    const pair = snapshotTransaction<readonly [unknown, unknown]>(budget, () => {
      budget.remaining -= 1;
      const key = snapshotCollectionValue(next.value[0], budget, depth + 1);
      if (isCollectionSnapshotFailure(key)) return key;
      const entry = snapshotCollectionValue(next.value[1], budget, depth + 1);
      return isCollectionSnapshotFailure(entry)
        ? entry
        : ([key, entry] as const);
    });
    if (pair === EXHAUSTED_COLLECTION_VALUE) {
      budget.truncated = true;
      return allowPrefixTruncation
        ? settle()
        : EXHAUSTED_COLLECTION_VALUE;
    }
    visited += 1;
    if (pair === OMIT_COLLECTION_VALUE) budget.invalid = true;
    else backing.set(pair[0], pair[1]);
  }
  return settle();
}

function snapshotDetachedSet(
  source: object,
  values: IterableIterator<unknown>,
  budget: CollectionSnapshotBudget,
  depth: number,
  allowPrefixTruncation: boolean
): ReadonlySet<unknown> | typeof EXHAUSTED_COLLECTION_VALUE {
  const backing = new budget.realm.Set<unknown>();
  let visited = 0;
  const facade = readonlySetFacade(backing, budget.realm);
  rememberSnapshot(budget, source, facade);
  const settle = (): ReadonlySet<unknown> => {
    recordNativeCollectionLoss(budget, source, 'set', backing.size, visited, allowPrefixTruncation);
    return facade;
  };
  for (let count = 0; count < budget.entryLimit; count += 1) {
    let next: IteratorResult<unknown>;
    try {
      next = values.next();
    } catch {
      break;
    }
    if (next.done) break;
    if (snapshotNodesSpent(budget) || !consumeSnapshotWork(budget))
      return allowPrefixTruncation
        ? settle()
        : EXHAUSTED_COLLECTION_VALUE;
    const entry = snapshotTransaction(budget, () => {
      budget.remaining -= 1;
      return snapshotCollectionValue(next.value, budget, depth + 1);
    });
    if (entry === EXHAUSTED_COLLECTION_VALUE) {
      budget.truncated = true;
      return allowPrefixTruncation
        ? settle()
        : EXHAUSTED_COLLECTION_VALUE;
    }
    visited += 1;
    if (entry === OMIT_COLLECTION_VALUE) budget.invalid = true;
    else backing.add(entry);
  }
  return settle();
}

/**
 * @param root - Only for a root assignment (never with `budget`): which end of an over-limit array
 *   to keep, and where to report entries the 10,000-entry limit cut off.
 * @returns The detached collection, or a `CollectionSnapshotFailure` marker.
 */
function snapshotIdentityCollection(
  value: unknown,
  view?: Window | SnapshotRealm | null,
  budget?: CollectionSnapshotBudget,
  root?: PublicCollectionSnapshotOptions
): unknown {
  const realm = snapshotRealm(view);
  if (
    budget &&
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    budget.seen.has(value)
  )
    return budget.seen.get(value);
  if (isRuntimeArray(value)) {
    if (budget && !consumeSnapshotWork(budget))
      return EXHAUSTED_COLLECTION_VALUE;
    const sourceLength = readOwnArrayLength(value) ?? 0;
    const length = Math.min(sourceLength, boundedSnapshotLimit(root?.limits?.entries, budget?.entryLimit ?? PUBLIC_COLLECTION_ENTRY_LIMIT));
    const kept: CollectionRetention = root?.retain ?? 'oldest';
    const offset = kept === 'newest' ? sourceLength - length : 0;
    const arrayPrototype = realm.Array.prototype;
    const output = (realm.Array === Array ? [] : new realm.Array()) as unknown[];
    if (budget) rememberSnapshot(budget, value, output);
    for (let index = 0; index < length; index += 1) {
      if (budget && !consumeSnapshotWork(budget))
        return EXHAUSTED_COLLECTION_VALUE;
      const descriptor = getOwnDataDescriptor(value, String(offset + index));
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
      )
        continue;
      setRealmArrayEntry(output, index, descriptor.value, arrayPrototype);
    }
    if (output.length !== length) output.length = length;
    if (length < sourceLength)
      root?.onTruncate?.(Object.freeze({ kept, retained: length, source: sourceLength }));
    return Object.freeze(output);
  }
  if (value === null || typeof value !== 'object') return value;
  const mapEntries = nativeMapEntries(value);
  if (mapEntries) {
    const output = snapshotIdentityMap(mapEntries, realm, budget, boundedSnapshotLimit(root?.limits?.entries, budget?.entryLimit ?? PUBLIC_COLLECTION_ENTRY_LIMIT));
    if (output === EXHAUSTED_COLLECTION_VALUE) return output;
    if (budget) rememberSnapshot(budget, value, output);
    reportIdentityCollectionLoss(root, value, 'map', output.size);
    return output;
  }
  const setValues = nativeSetValues(value);
  if (setValues) {
    const output = snapshotIdentitySet(setValues, realm, budget, boundedSnapshotLimit(root?.limits?.entries, budget?.entryLimit ?? PUBLIC_COLLECTION_ENTRY_LIMIT));
    if (output === EXHAUSTED_COLLECTION_VALUE) return output;
    if (budget) rememberSnapshot(budget, value, output);
    reportIdentityCollectionLoss(root, value, 'set', output.size);
    return output;
  }
  return emptyRealmArray(realm);
}

function reportIdentityCollectionLoss(
  root: PublicCollectionSnapshotOptions | undefined,
  source: object,
  kind: 'map' | 'set',
  retained: number
): void {
  if (!root?.onTruncate) return;
  const size = nativeCollectionSize(source, kind);
  if (size !== undefined && retained < size)
    root.onTruncate(Object.freeze({ kept: 'oldest', retained, source: size }));
}

/** @internal Detaches one complete event detail under the shared event snapshot budget. */
export function snapshotEventDetail(
  value: unknown,
  view: Window | null | undefined,
  preserveRootKeys: ReadonlySet<PropertyKey> = new Set<PropertyKey>(),
  preserveCollectionItemKeys: ReadonlySet<PropertyKey> = new Set<PropertyKey>()
): unknown {
  if (value === undefined || value === null) return value;
  const budget: CollectionSnapshotBudget = {
    remaining: PUBLIC_COLLECTION_NODE_LIMIT,
    remainingWork: PUBLIC_COLLECTION_WORK_LIMIT,
    seen: new WeakMap(),
    part: { keepable: false, nodes: 0, work: 0, depth: 0, entries: 0, dateConstructor: undefined },
    kept: false,
    exact: false,
    limitReached: false,
    additions: [],
    realm: snapshotRealm(view),
    entryLimit: PUBLIC_COLLECTION_ENTRY_LIMIT,
    depthLimit: PUBLIC_COLLECTION_DEPTH_LIMIT,
    nestedArrayPrefix: false,
    invalid: false,
    truncated: false,
  };
  const snapshot = snapshotTransaction(budget, () =>
    snapshotCollectionValue(
      value,
      budget,
      0,
      preserveRootKeys,
      preserveCollectionItemKeys
    )
  );
  return isCollectionSnapshotFailure(snapshot) ? null : snapshot;
}

function trustedLyraConstructorChain(
  instance: object
): readonly (typeof LyraElement)[] {
  const constructors: (typeof LyraElement)[] = [];
  let prototype: object | null = Object.getPrototypeOf(instance);
  while (prototype && prototype !== LitElement.prototype) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    if (typeof descriptor?.value === 'function')
      constructors.push(descriptor.value as typeof LyraElement);
    prototype = Object.getPrototypeOf(prototype);
  }
  return constructors;
}

interface CollectionPropertyPolicy {
  /** Nearest declaring class supplies the property's optional lower admission ceilings. */
  readonly limits?: PublicCollectionSnapshotOptions['limits'];
  readonly owns: boolean;
  readonly preservesItemIdentity: boolean;
  readonly preservesObjectIdentity: boolean;
  /** Enrolled in `appendOrderedCollectionProperties`: an over-limit root keeps its newest entries. */
  readonly retainsNewest: boolean;
}

/**
 * The constructors from `ctor` up to (but excluding) `LitElement` — the same set
 * {@link trustedLyraConstructorChain} derives from an instance, read from the class itself so the
 * ownership boundary can be resolved once per class rather than on every assignment.
 */
function lyraClassChain(
  ctor: typeof LyraElement
): readonly (typeof LyraElement)[] {
  const constructors: (typeof LyraElement)[] = [];
  let current: unknown = ctor;
  while (typeof current === 'function' && current !== LitElement) {
    constructors.push(current as typeof LyraElement);
    current = Object.getPrototypeOf(current);
  }
  return constructors;
}

const collectionPolicyByConstructor = new WeakMap<
  object,
  Map<PropertyKey, CollectionPropertyPolicy>
>();

function collectionPropertyPolicy(
  ctor: typeof LyraElement,
  name: PropertyKey
): CollectionPropertyPolicy {
  let policies = collectionPolicyByConstructor.get(ctor);
  if (!policies) {
    policies = new Map();
    collectionPolicyByConstructor.set(ctor, policies);
  }
  const cached = policies.get(name);
  if (cached) return cached;
  let limits: PublicCollectionSnapshotOptions['limits'];
  let owns = false;
  let preservesItemIdentity = false;
  let preservesObjectIdentity = false;
  let retainsNewest = false;
  for (const constructor of lyraClassChain(ctor)) {
    // These fields are protected static -- hidden from external consumers of the class, but this
    // bookkeeping helper is part of LyraElement's own internal machinery, just expressed as a
    // module-level function rather than a method. The `hasOwnProperty` guard above already limits
    // the cast to a constructor that actually declares its own override of the field.
    const declared = constructor as unknown as {
      ownedCollectionLimits?: Readonly<Record<PropertyKey, PublicCollectionSnapshotOptions['limits']>>;
      ownedCollectionProperties: readonly PropertyKey[];
      identityCollectionProperties: readonly PropertyKey[];
      identityCollectionObjectProperties: readonly PropertyKey[];
      appendOrderedCollectionProperties: readonly PropertyKey[];
    };
    if (!limits && Object.hasOwn(constructor, 'ownedCollectionLimits') &&
      declared.ownedCollectionLimits && Object.hasOwn(declared.ownedCollectionLimits, name))
      limits = declared.ownedCollectionLimits[name];
    if (
      Object.prototype.hasOwnProperty.call(
        constructor,
        'ownedCollectionProperties'
      ) &&
      declared.ownedCollectionProperties.includes(name)
    )
      owns = true;
    if (
      Object.prototype.hasOwnProperty.call(
        constructor,
        'identityCollectionProperties'
      ) &&
      declared.identityCollectionProperties.includes(name)
    )
      preservesItemIdentity = true;
    if (
      Object.prototype.hasOwnProperty.call(
        constructor,
        'identityCollectionObjectProperties'
      ) &&
      declared.identityCollectionObjectProperties.includes(name)
    )
      preservesObjectIdentity = true;
    if (
      Object.prototype.hasOwnProperty.call(
        constructor,
        'appendOrderedCollectionProperties'
      ) &&
      declared.appendOrderedCollectionProperties.includes(name)
    )
      retainsNewest = true;
  }
  const policy = Object.freeze({
    limits,
    owns,
    preservesItemIdentity,
    preservesObjectIdentity,
    retainsNewest,
  });
  policies.set(name, policy);
  return policy;
}

const COLLECTION_ENROLLMENT_FIELDS = [
  'ownedCollectionProperties',
  'identityCollectionProperties',
  'identityCollectionObjectProperties',
  'appendOrderedCollectionProperties',
] as const;

/**
 * Every name any enrollment list mentions, including inherited declarations. The identity and
 * append-ordered lists are only *refinements* of an owned property, so a name they alone mention
 * resolves to a policy that owns nothing and installs no boundary -- the same inert outcome it has
 * always had. Collecting them anyway keeps that decision in one place (the policy) instead of splitting it
 * across the policy and the name scan.
 */
function enrolledCollectionPropertyNames(
  ctor: typeof LyraElement
): ReadonlySet<PropertyKey> {
  const names = new Set<PropertyKey>();
  for (const constructor of lyraClassChain(ctor))
    for (const field of COLLECTION_ENROLLMENT_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(constructor, field)) continue;
      // `protected static`, so unreachable through the public class type; see the identical note
      // in `collectionPropertyPolicy()`. The guard above limits this to a declaring constructor.
      const declared = constructor as unknown as Record<
        (typeof COLLECTION_ENROLLMENT_FIELDS)[number],
        readonly PropertyKey[]
      >;
      for (const name of declared[field]) names.add(name);
    }
  return names;
}

const installedOwnershipBoundaries = new WeakSet<object>();

interface OwnershipBoundarySetter {
  readonly policy: CollectionPropertyPolicy;
  /** The unwrapped reactive setter, so re-wrapping never stacks two boundaries. */
  readonly originalSet: (this: LyraElement, value: unknown) => void;
}

/** The source an enrolled property last took, and the snapshot its getter answers with. */
interface OwnedCollectionAssignment {
  readonly source: WeakRef<object> | { readonly primitive: unknown };
  readonly retained: unknown;
  /** While the reactive setter runs: the assignment being replaced and what that one had lost, so
   *  a setter that rejects the new value can put the old one back with its provenance. */
  readonly superseded?: {
    readonly assignment: OwnedCollectionAssignment;
    readonly truncation: CollectionTruncation | undefined;
  } | undefined;
}

/** Setters installed below, keyed by the boundary each one already applies. */
const ownershipBoundarySetters = new WeakMap<object, OwnershipBoundarySetter>();

/** Per-instance observers of every write that reaches an owned collection boundary. */
const ownedCollectionWriteObservers = new WeakMap<object, Map<PropertyKey, () => void>>();

/**
 * Runs `observer` on every assignment to `host[name]` that reaches its owned-collection boundary,
 * including a repeated source or snapshot the boundary otherwise treats as a no-op. A veto guard
 * (`VetoWriteGuard`) records "a listener wrote this property" through it: a listener answering a
 * cancelable request by writing back the collection it already assigned must still suppress the
 * built-in commit, even though nothing about the value changed. The observer runs before the
 * write and must not throw or write the property itself.
 */
export function observeOwnedCollectionWrites(host: object, name: PropertyKey, observer: () => void): void {
  let observers = ownedCollectionWriteObservers.get(host);
  if (!observers) ownedCollectionWriteObservers.set(host, (observers = new Map()));
  observers.set(name, observer);
}

function samePolicy(
  a: CollectionPropertyPolicy,
  b: CollectionPropertyPolicy
): boolean {
  return (
    a.limits === b.limits &&
    a.owns === b.owns &&
    a.preservesItemIdentity === b.preservesItemIdentity &&
    a.preservesObjectIdentity === b.preservesObjectIdentity &&
    a.retainsNewest === b.retainsNewest
  );
}

/**
 * Installs the immutable-ownership boundary on `ctor`'s enrolled collection properties by wrapping
 * the reactive accessor Lit already defined for each of them.
 *
 * This used to be an override of `ReactiveElement.getPropertyDescriptor()`. Lit deprecated that
 * hook and **does not call it for standard decorators**, so the clone/freeze step would have
 * silently disappeared -- no error, no warning, no failing test -- the day this package or a
 * consumer's build switched decorator flavors, taking the documented "clone-owned, bounded,
 * frozen" guarantee of `colorSteps`, `legendStops`, `annotations` and ~180 sibling properties with
 * it. Wrapping the finished accessor instead is decorator-agnostic: legacy decorators, standard
 * `accessor` decorators, a `static properties` block and a hand-written `@property` getter/setter
 * pair all end in a prototype accessor by the time a class is finalized, which is what this walks.
 *
 * Invoked from `observedAttributes`, which is where `ReactiveElement.finalize()` itself runs and
 * which `customElements.define()` (and `@lit-labs/ssr`'s registry shim, deliberately) always
 * reads. Registration is therefore the guaranteed install point, and it strictly precedes every
 * instance: constructing an unregistered custom element throws before any assignment can reach an
 * unwrapped setter.
 */
function installOwnedCollectionAccessors(ctor: typeof LyraElement): void {
  if (installedOwnershipBoundaries.has(ctor)) return;
  installedOwnershipBoundaries.add(ctor);
  const prototype = ctor.prototype as object;
  for (const name of enrolledCollectionPropertyNames(ctor)) {
    const policy = collectionPropertyPolicy(ctor, name);
    if (!policy.owns) continue;
    // Only a reactive property whose accessor Lit generated ever crossed the boundary: a
    // `noAccessor` declaration, and a name that is not a reactive property at all, never did.
    const declaration = ctor.elementProperties.get(name);
    if (!declaration || declaration.noAccessor) continue;
    const descriptor = getInheritedPropertyDescriptor(prototype, name);
    const inheritedSet = descriptor?.set;
    if (!inheritedSet) continue;
    // A subclass may enroll an inherited property more strictly than its base did (adding an
    // item-identity or object-identity exception). Re-wrap the base's *unwrapped* setter with this
    // class's own policy rather than stacking a second snapshot on top of the base's boundary --
    // and leave the base's boundary alone when the two policies already agree.
    const installed = ownershipBoundarySetters.get(inheritedSet);
    if (installed && samePolicy(installed.policy, policy)) continue;
    const originalSet = installed?.originalSet ?? inheritedSet;
    const lastAssignments = new WeakMap<LyraElement, OwnedCollectionAssignment>();
    const set = function (this: LyraElement, value: unknown): void {
      ownedCollectionWriteObservers.get(this)?.get(name)?.();
      const previous = lastAssignments.get(this);
      // Declarative renderers commonly rebind stable inputs on every parent render. Once the
      // boundary owns a source, repeating that exact source or round-tripping the getter's snapshot
      // is a no-op unless the property deliberately supplied a domain-specific change detector.
      // Identity-preserving collections follow the same rule: the contract is that a change is
      // published by assigning a new array, so mutating and reassigning the same array is not a
      // render request. Opaque object sources keep their own rule below.
      if (
        previous &&
        declaration.hasChanged === undefined &&
        !policy.preservesObjectIdentity &&
        (('primitive' in previous.source
          ? Object.is(value, previous.source.primitive)
          : value !== undefined && Object.is(value, previous.source.deref())) ||
          Object.is(value, previous.retained))
      ) {
        return;
      }
      const previousTruncation = publicCollectionTruncation(this, name);
      // A setter that rejects the value being assigned can roll back to the snapshot it replaced.
      let restored = previous?.superseded;
      while (restored && !Object.is(value, restored.assignment.retained)) {
        restored = restored.assignment.superseded;
      }
      const retainedLoss = !previous || policy.preservesObjectIdentity
        ? undefined
        : Object.is(value, previous.retained)
          ? previousTruncation
          : restored?.truncation;
      const ownerView = (this as unknown as { ownerDocument?: Document })
        .ownerDocument?.defaultView;
      let truncation: CollectionTruncation | undefined;
      let rejection: CollectionTruncation | undefined;
      const options: PublicCollectionSnapshotOptions = {
        limits: policy.limits,
        retain: policy.retainsNewest ? 'newest' : 'oldest',
        onTruncate: (report) => {
          truncation = report;
        },
        onReject: (report) => {
          rejection = report;
        },
      };
      const snapshot =
        policy.preservesObjectIdentity &&
        value !== null &&
        typeof value === 'object' &&
        !isRuntimeArray(value)
          ? value
          : policy.preservesItemIdentity
          ? snapshotIdentityCollection(value, ownerView, undefined, options)
          : snapshotPublicCollection(value, ownerView, options);
      if (retainedLoss) {
        // Refresh live identity rows while retaining the provenance of this exact owned snapshot.
        // A fresh caller array, including a former mutable source, supplies its own provenance.
        // Deep snapshots can retain rejected holes, so their length is not a retained-row count.
        const retained = (truncation ?? rejection)?.retained ?? (policy.preservesItemIdentity
          ? isRuntimeArray(snapshot)
            ? readOwnArrayLength(snapshot)
            : snapshot !== null && typeof snapshot === 'object'
              ? nativeCollectionSize(snapshot, 'map') ?? nativeCollectionSize(snapshot, 'set')
              : undefined
          : undefined) ?? retainedLoss.retained;
        truncation = Object.freeze({
          kept: truncation?.kept ?? retainedLoss.kept,
          retained,
          source: retainedLoss.source,
        });
      }
      // A reactive source can publish a replacement while its property descriptors are copied.
      // Keep that newer assignment, including its source identity and truncation report.
      if (lastAssignments.get(this) !== previous) return;
      recordCollectionTruncation(this, name, truncation, policy.limits);
      if (rejection) warnRejectedEntries(this, name, rejection);
      const source = normalizedCollectionWrites.get(this)?.has(name) && previous
        ? previous.source
        : restored
          ? restored.assignment.source
          : ((typeof value === 'object' && value !== null) || typeof value === 'function')
            ? new WeakRef(value as object)
            : { primitive: value };
      // Recorded before the setter runs, so an assignment it makes re-entrantly is compared with
      // this one: putting the previous value back is then a change, not an unchanged rebind.
      const pending: OwnedCollectionAssignment = {
        source,
        retained: snapshot,
        superseded: previous && { assignment: previous, truncation: previousTruncation },
      };
      lastAssignments.set(this, pending);
      try {
        originalSet.call(this, snapshot);
      } catch (error) {
        if (lastAssignments.get(this) === pending) {
          if (previous) lastAssignments.set(this, previous);
          else lastAssignments.delete(this);
          recordCollectionTruncation(this, name, previousTruncation, policy.limits);
        }
        throw error;
      }
      if (lastAssignments.get(this) !== pending) return;
      lastAssignments.set(this, {
        source,
        // The getter's own answer, even `null`/`undefined`, is what a round-trip assigns back.
        retained: descriptor.get ? descriptor.get.call(this) : snapshot,
      });
    };
    ownershipBoundarySetters.set(set, { policy, originalSet });
    Object.defineProperty(prototype, name, { ...descriptor, set });
  }
}


const collectionTruncations = new WeakMap<object, Map<PropertyKey, CollectionTruncation>>();

/** The page-wide development-warning key for one truncated property, so a test that assigns past
 *  the limits on purpose can seed or capture exactly that diagnostic. */
export function collectionTruncationWarningKey(tagName: string, property: PropertyKey): string {
  return `lyra-collection-truncated:${tagName}:${String(property)}`;
}

/** @internal Tells a developer, once per page per property, that entries were left out because their
 *  values cannot be copied. That is a mistake of the application, so users see no notice of it. */
export function warnRejectedEntries(host: Pick<Element, 'localName'>, property: PropertyKey, { retained, source }: CollectionTruncation): void {
  if (!DEV_DIAGNOSTICS) return;
  const tagName = host.localName;
  devWarnOnce(
    collectionTruncationWarningKey(tagName, property),
    `<${tagName}>: '${String(property)}' left out ${source - retained} of ${source} entries, because they hold values ` +
      'that cannot be copied, such as class instances or typed arrays.'
  );
}

/** Remembers (or clears) what the latest assignment of an enrolled property lost, and tells a
 *  developer once per page per property; the message is a diagnostic, never shown to users. */
function recordCollectionTruncation(
  host: LyraElement,
  name: PropertyKey,
  truncation: CollectionTruncation | undefined,
  limits?: PublicCollectionSnapshotOptions['limits']
): void {
  let byName = collectionTruncations.get(host);
  if (!truncation) {
    byName?.delete(name);
    return;
  }
  if (!byName) {
    byName = new Map();
    collectionTruncations.set(host, byName);
  }
  byName.set(name, truncation);
  if (DEV_DIAGNOSTICS) {
    const tagName = host.localName;
    const property = String(name);
    devWarnOnce(
      collectionTruncationWarningKey(tagName, property),
      `<${tagName}>: '${property}' kept ${truncation.retained} of ${truncation.source} entries, the ` +
        `${truncation.kept}; an assignment keeps at most ` +
        `${boundedSnapshotLimit(limits?.entries, PUBLIC_COLLECTION_ENTRY_LIMIT)} per array and ` +
        `${boundedSnapshotLimit(limits?.nodes, PUBLIC_COLLECTION_NODE_LIMIT)} values, and drops values it cannot copy.`
    );
  }
}

/**
 * @internal What the latest assignment of an enrolled collection property on `host` lost to the
 * shared boundary's limits, or `undefined` when no limit cut it. A component reads this to
 * disclose the loss, for example in a localized limit notice built from the source size.
 */
export function publicCollectionTruncation(
  host: object,
  property: PropertyKey
): CollectionTruncation | undefined {
  return collectionTruncations.get(host)?.get(property);
}

/** Values for a localized notice about an owned collection; `undefined` while nothing was cut. */
export function inputLimitCounts(host: object, property: string): { count: string; total: string } | undefined {
  const loss = publicCollectionTruncation(host, property);
  if (!loss) return undefined;
  const number = getPlainNumberFormat((host as { readonly effectiveLocale: string }).effectiveLocale);
  return { count: number.format(loss.retained), total: number.format(loss.source) };
}

/** Snapshots an emitted detail when the emitting class enrolls the event as immutable. */
function snapshotEnrolledEventDetail(host: LyraElement<any>, name: string, detail: unknown): unknown {
  let snapshotsDetail = false;
  const identityDetailKeys = new Set<PropertyKey>();
  const identityCollectionItemKeys = new Set<PropertyKey>();
  for (const candidate of trustedLyraConstructorChain(host)) {
    const constructor = candidate as unknown as {
      immutableEventDetails: readonly string[];
      identityEventDetailProperties: Readonly<Record<string, readonly PropertyKey[]>>;
      identityEventDetailCollectionItems: Readonly<Record<string, readonly PropertyKey[]>>;
    };
    if (
      Object.prototype.hasOwnProperty.call(
        constructor,
        'immutableEventDetails'
      ) &&
      constructor.immutableEventDetails.includes(name)
    )
      snapshotsDetail = true;
    if (
      Object.hasOwn(constructor, 'identityEventDetailProperties') &&
      constructor.identityEventDetailProperties &&
      Object.hasOwn(constructor.identityEventDetailProperties, name)
    )
      for (const key of constructor.identityEventDetailProperties[name] ?? [])
        identityDetailKeys.add(key);
    if (
      Object.hasOwn(constructor, 'identityEventDetailCollectionItems') &&
      constructor.identityEventDetailCollectionItems &&
      Object.hasOwn(constructor.identityEventDetailCollectionItems, name)
    )
      for (const key of
        constructor.identityEventDetailCollectionItems[name] ?? [])
        identityCollectionItemKeys.add(key);
  }
  return snapshotsDetail ? snapshotEventDetail(
    detail, host.ownerDocument?.defaultView, identityDetailKeys, identityCollectionItemKeys
  ) : detail;
}

/** Whether `ctor` or an ancestor declares a non-empty `ownedCollectionProperties` list. */
function declaresOwnedCollections(ctor: typeof LyraElement): boolean {
  for (const constructor of lyraClassChain(ctor)) {
    if (!Object.prototype.hasOwnProperty.call(constructor, 'ownedCollectionProperties')) continue;
    const owned = (constructor as unknown as { ownedCollectionProperties: readonly PropertyKey[] })
      .ownedCollectionProperties;
    if (owned.length > 0) return true;
  }
  return false;
}

/** Explicit support for components that own collections or immutable event details. */
export const collectionSupport: LyraCollectionSupport = /* @__PURE__ */ Object.freeze({
  installProperties: installOwnedCollectionAccessors,
  snapshotEvent: snapshotEnrolledEventDetail,
});

/**
 * Event-detail-only support, for a class that lists `immutableEventDetails` but owns no collection
 * property: the same detail snapshots without the accessor installer and its policy code, which
 * then stay out of that class's bundle. A class -- or a subclass -- that enrolls
 * `ownedCollectionProperties` must declare {@link collectionSupport} instead; with this object its
 * properties would not cross the boundary, which a development build reports.
 */
export const eventCollectionSupport: LyraCollectionSupport = /* @__PURE__ */ Object.freeze({
  installProperties(ctor: typeof LyraElement): void {
    if (!DEV_DIAGNOSTICS || !declaresOwnedCollections(ctor)) return;
    devWarnOnce(
      `lyra-event-collection-support:${ctor.name}`,
      `${ctor.name} enrolls ownedCollectionProperties but declares eventCollectionSupport; ` +
        'declare collectionSupport so those properties cross the immutable collection boundary.'
    );
  },
  snapshotEvent: snapshotEnrolledEventDetail,
});
