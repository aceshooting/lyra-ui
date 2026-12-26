/** One mutation observer per root, with each subscriber receiving only its requested signals. */
export interface InheritedAttributeSubscription {
  readonly attributes: readonly string[];
  readonly childList?: boolean;
  readonly characterData?: boolean;
  /** Returning `false` states that the subscriber only read the DOM, so the next one may reuse
   *  what it read ({@link readOnlyDelivery}). */
  readonly changed: (records: MutationRecord[]) => unknown;
}

/** Callable teardown with an explicit pending-record delivery boundary. */
export interface InheritedAttributeRelease {
  (): void;
  flush(): void;
}

interface SubscriptionSignals {
  readonly attributes: ReadonlySet<string>;
  readonly childList: boolean;
  readonly characterData: boolean;
}

interface RootHub {
  readonly observer: MutationObserver;
  readonly subscribers: Map<InheritedAttributeSubscription, SubscriptionSignals>;
  readonly attributeSubscribers: Map<string, Set<InheritedAttributeSubscription>>;
  readonly childListSubscribers: Set<InheritedAttributeSubscription>;
  readonly characterDataSubscribers: Set<InheritedAttributeSubscription>;
  readonly target: Node;
}

const hubs = /* @__PURE__ */ new WeakMap<Node, RootHub>();

/** Filters `records` in one pass with zero per-subscriber closures, returning `records` uncopied
 *  when every record matches. */
function filterRelevantRecords(
  records: MutationRecord[],
  signals: SubscriptionSignals,
): MutationRecord[] {
  let filtered: MutationRecord[] | undefined;
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    const matches =
      record.type === 'attributes'
        ? signals.attributes.has(record.attributeName!)
        : record.type === 'childList'
          ? signals.childList
          : signals.characterData;
    if (matches) {
      if (filtered) filtered.push(record);
    } else if (!filtered) {
      filtered = index === 0 ? [] : records.slice(0, index);
    }
  }
  return filtered ?? records;
}

function addBucketSubscribers(
  target: Set<InheritedAttributeSubscription>,
  bucket: ReadonlySet<InheritedAttributeSubscription> | undefined,
): void {
  if (!bucket) return;
  for (const subscriber of bucket) target.add(subscriber);
}

let delivery: object | undefined;

/** Identifies the running delivery since the last subscriber that did more than read the DOM;
 *  `undefined` outside a delivery. Readings kept under it can be shared between subscribers. */
export function readOnlyDelivery(): object | undefined {
  return delivery;
}

function notify(subscriber: InheritedAttributeSubscription, records: MutationRecord[], errors: unknown[]): void {
  delivery ??= {};
  let readOnly = false;
  try {
    readOnly = subscriber.changed(records) === false;
  } catch (error) {
    errors.push(error);
  }
  if (!readOnly) delivery = undefined;
}

/** Every subscriber receives its records even when another throws; the first failure is rethrown
 * once all have run (several as an `AggregateError`). */
function deliver(hub: RootHub, records: MutationRecord[]): void {
  if (!records.length || !hub.subscribers.size) return;

  let firstAttr: string | undefined;
  let touchedAttrs: Set<string> | undefined;
  let hasChildList = false;
  let hasCharacterData = false;
  let hasOtherRecord = false;
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    const type = record.type;
    if (type === 'attributes') {
      const name = record.attributeName;
      if (name === null) {
        hasOtherRecord = true;
        continue;
      }
      if (firstAttr === undefined) {
        firstAttr = name;
      } else if (name !== firstAttr) {
        if (!touchedAttrs) {
          touchedAttrs = new Set();
          touchedAttrs.add(firstAttr);
        }
        touchedAttrs.add(name);
      }
    } else if (type === 'childList') {
      hasChildList = true;
    } else if (type === 'characterData') {
      hasCharacterData = true;
    } else {
      hasOtherRecord = true;
    }
  }

  // Fast path: when every record in the batch belongs to one signal bucket, every subscriber in
  // that bucket wants the whole batch uncopied and every other subscriber is skipped in O(1).
  if (!hasOtherRecord && !touchedAttrs) {
    let singleBucket: ReadonlySet<InheritedAttributeSubscription> | undefined;
    if (firstAttr !== undefined && !hasChildList && !hasCharacterData) {
      singleBucket = hub.attributeSubscribers.get(firstAttr);
    } else if (hasChildList && firstAttr === undefined && !hasCharacterData) {
      singleBucket = hub.childListSubscribers;
    } else if (hasCharacterData && firstAttr === undefined && !hasChildList) {
      singleBucket = hub.characterDataSubscribers;
    }
    if (singleBucket !== undefined) {
      if (!singleBucket.size) return;
      const errors: unknown[] = [];
      for (const subscriber of [...singleBucket]) {
        if (!hub.subscribers.has(subscriber)) continue;
        notify(subscriber, records, errors);
      }
      delivery = undefined;
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Inherited attribute subscribers failed');
      return;
    }
    if (firstAttr === undefined && !hasChildList && !hasCharacterData) return;
  }

  const affected = new Set<InheritedAttributeSubscription>();
  if (touchedAttrs) {
    for (const attribute of touchedAttrs) {
      addBucketSubscribers(affected, hub.attributeSubscribers.get(attribute));
    }
  } else if (firstAttr !== undefined) {
    addBucketSubscribers(affected, hub.attributeSubscribers.get(firstAttr));
  }
  if (hasChildList) addBucketSubscribers(affected, hub.childListSubscribers);
  if (hasCharacterData || hasOtherRecord) addBucketSubscribers(affected, hub.characterDataSubscribers);
  if (!affected.size) return;

  const errors: unknown[] = [];
  for (const subscriber of affected) {
    const signals = hub.subscribers.get(subscriber);
    if (!signals) continue;
    const relevant = filterRelevantRecords(records, signals);
    if (!relevant.length) continue;
    notify(subscriber, relevant, errors);
  }
  delivery = undefined;
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Inherited attribute subscribers failed');
}

/** Only changes to the effective signal union require a native observer reconfiguration. */
function updateSignals(
  hub: RootHub,
  subscriber: InheritedAttributeSubscription,
  signals: SubscriptionSignals,
  delta: 1 | -1,
): boolean {
  let changed = false;
  if (delta === 1) {
    for (const attribute of signals.attributes) {
      let bucket = hub.attributeSubscribers.get(attribute);
      if (!bucket) {
        bucket = new Set();
        hub.attributeSubscribers.set(attribute, bucket);
        changed = true;
      }
      bucket.add(subscriber);
    }
    if (signals.childList) {
      if (hub.childListSubscribers.size === 0) changed = true;
      hub.childListSubscribers.add(subscriber);
    }
    if (signals.characterData) {
      if (hub.characterDataSubscribers.size === 0) changed = true;
      hub.characterDataSubscribers.add(subscriber);
    }
  } else {
    for (const attribute of signals.attributes) {
      const bucket = hub.attributeSubscribers.get(attribute);
      if (!bucket) continue;
      bucket.delete(subscriber);
      if (bucket.size === 0) {
        hub.attributeSubscribers.delete(attribute);
        changed = true;
      }
    }
    if (
      signals.childList &&
      hub.childListSubscribers.delete(subscriber) &&
      hub.childListSubscribers.size === 0
    ) {
      changed = true;
    }
    if (
      signals.characterData &&
      hub.characterDataSubscribers.delete(subscriber) &&
      hub.characterDataSubscribers.size === 0
    ) {
      changed = true;
    }
  }
  return changed;
}

function configure(hub: RootHub): void {
  if (!hub.subscribers.size) return;
  const attributes = [...hub.attributeSubscribers.keys()];
  hub.observer.observe(hub.target, {
    subtree: true,
    attributes: attributes.length > 0,
    ...(attributes.length ? { attributeFilter: attributes } : {}),
    childList: hub.childListSubscribers.size > 0,
    characterData: hub.characterDataSubscribers.size > 0,
  });
}

/** A hostile or torn-down owner realm may throw from any observer call; teardown must still finish. */
function safely(run: () => void): void {
  try {
    run();
  } catch {
    // The hub is being discarded or the realm is gone; there is nothing left to release.
  }
}

/** Returns undefined when the root has no live owner realm or cannot be observed. */
export function subscribeInheritedAttributes(
  root: Node,
  Observer: typeof MutationObserver | undefined,
  subscription: InheritedAttributeSubscription,
): InheritedAttributeRelease | undefined {
  if (!Observer) return undefined;
  const target = root.nodeType === 9 ? (root as Document).documentElement : root;
  if (!target) return undefined;
  let hub = hubs.get(root);
  if (!hub) {
    let created: RootHub | undefined;
    let observer: MutationObserver;
    try {
      observer = new Observer((records) => {
        if (created) deliver(created, records);
      });
    } catch {
      return undefined;
    }
    created = {
      subscribers: new Map(),
      attributeSubscribers: new Map(),
      childListSubscribers: new Set(),
      characterDataSubscribers: new Set(),
      target,
      observer,
    };
    hub = created;
    hubs.set(root, hub);
  }
  let signals = hub.subscribers.get(subscription);
  const wasEmpty = hub.subscribers.size === 0;
  let added = false;
  try {
    let changed = false;
    if (!signals) {
      signals = {
        attributes: new Set(subscription.attributes),
        childList: Boolean(subscription.childList),
        characterData: Boolean(subscription.characterData),
      };
      hub.subscribers.set(subscription, signals);
      added = true;
      changed = updateSignals(hub, subscription, signals, 1);
    }
    if (changed || wasEmpty) configure(hub);
  } catch {
    if (added && signals) {
      hub.subscribers.delete(subscription);
      updateSignals(hub, subscription, signals, -1);
    }
    if (!hub.subscribers.size) {
      const failed = hub;
      safely(() => failed.observer.disconnect());
      if (hubs.get(root) === failed) hubs.delete(root);
    }
    return undefined;
  }
  const release = () => {
    const signals = hub?.subscribers.get(subscription);
    if (!hub || !signals) return;
    const owner = hub;
    owner.subscribers.delete(subscription);
    const changed = updateSignals(owner, subscription, signals, -1);
    let pending: MutationRecord[] = [];
    safely(() => { pending = owner.observer.takeRecords(); });
    try {
      if (pending.length) deliver(owner, pending);
    } finally {
      if (owner.subscribers.size) {
        if (changed) safely(() => configure(owner));
      }
      else {
        safely(() => owner.observer.disconnect());
        // Pending delivery may have retired this hub and created another one for the same root.
        if (hubs.get(root) === owner) hubs.delete(root);
      }
    }
  };
  return Object.assign(release, {
    flush(): void {
      if (!hub?.subscribers.has(subscription)) return;
      let pending: MutationRecord[] = [];
      safely(() => { pending = hub.observer.takeRecords(); });
      if (pending.length) deliver(hub, pending);
    },
  });
}

/** Indexes a subscription under each ancestor whose changes can reach its host. */
export function addAncestorSubscriber<T>(index: WeakMap<Element, Set<T>>, ancestor: Element, subscriber: T): void {
  let subscribers = index.get(ancestor);
  if (!subscribers) index.set(ancestor, (subscribers = new Set()));
  subscribers.add(subscriber);
}

export function removeAncestorSubscriber<T>(index: WeakMap<Element, Set<T>>, ancestor: Element, subscriber: T): void {
  const subscribers = index.get(ancestor);
  subscribers?.delete(subscriber);
  if (subscribers?.size === 0) index.delete(ancestor);
}
