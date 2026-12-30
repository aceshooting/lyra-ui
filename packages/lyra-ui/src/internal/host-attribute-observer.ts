import { LyraElement, REACTIVE_HOST_ATTRIBUTES, registerHostAttributeObservers } from './lyra-element.js';

let describedByObservers: WeakMap<LyraElement<any>, (() => void) | Set<() => void>> | undefined;
let labelledByObservers: WeakMap<LyraElement<any>, (() => void) | Set<() => void>> | undefined;
let otherHostAttributeObservers: WeakMap<LyraElement<any>, Map<string, Set<() => void>>> | undefined;

function observeSingleSlotHostAttribute(
  map: WeakMap<LyraElement<any>, (() => void) | Set<() => void>>,
  host: LyraElement<any>,
  callback: () => void,
): () => void {
  const existing = map.get(host);
  if (!existing) {
    map.set(host, callback);
  } else if (typeof existing === 'function') {
    if (existing !== callback) map.set(host, new Set([existing, callback]));
  } else {
    existing.add(callback);
  }
  return () => {
    const current = map.get(host);
    if (!current) return;
    if (current === callback) {
      map.delete(host);
      return;
    }
    if (typeof current !== 'function') {
      current.delete(callback);
      if (current.size === 1) map.set(host, current.values().next().value!);
    }
  };
}

function notifyHostAttributeCallbacks(
  callbacks: (() => void) | Set<() => void> | undefined,
): void {
  if (!callbacks) return;
  if (typeof callbacks === 'function') {
    callbacks();
    return;
  }
  const errors: unknown[] = [];
  for (const callback of [...callbacks]) {
    try {
      callback();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Host attribute observers failed');
}

function dispatchHostAttributeObservers(host: LyraElement<any>, name: string): void {
  if (name === 'aria-describedby') {
    notifyHostAttributeCallbacks(describedByObservers?.get(host));
  } else if (name === 'aria-labelledby') {
    notifyHostAttributeCallbacks(labelledByObservers?.get(host));
  } else {
    notifyHostAttributeCallbacks(otherHostAttributeObservers?.get(host)?.get(name));
  }
}

/**
 * @internal Subscribes to `attributeChangedCallback` notifications on a {@link LyraElement} host
 * for an attribute `LyraElement.observedAttributes` already observes (such as `'aria-describedby'`
 * or `'aria-labelledby'`), avoiding a per-instance `MutationObserver`. Returns a release callback,
 * or `undefined` when `host` is not a `LyraElement` or `attribute` is not centrally observed.
 */
export function observeLyraHostAttribute(
  host: Element,
  attribute: string,
  callback: () => void,
): (() => void) | undefined {
  if (!(host instanceof LyraElement) || !REACTIVE_HOST_ATTRIBUTES.has(attribute)) return undefined;
  registerHostAttributeObservers(dispatchHostAttributeObservers);
  if (attribute === 'aria-describedby') {
    return observeSingleSlotHostAttribute((describedByObservers ??= new WeakMap()), host, callback);
  }
  if (attribute === 'aria-labelledby') {
    return observeSingleSlotHostAttribute((labelledByObservers ??= new WeakMap()), host, callback);
  }
  const other = (otherHostAttributeObservers ??= new WeakMap());
  let byAttribute = other.get(host);
  if (!byAttribute) other.set(host, (byAttribute = new Map()));
  let callbacks = byAttribute.get(attribute);
  if (!callbacks) byAttribute.set(attribute, (callbacks = new Set()));
  callbacks.add(callback);
  return () => {
    const currentByAttribute = other.get(host);
    const currentCallbacks = currentByAttribute?.get(attribute);
    if (!currentCallbacks) return;
    currentCallbacks.delete(callback);
    if (currentCallbacks.size === 0) currentByAttribute!.delete(attribute);
    if (currentByAttribute!.size === 0) other.delete(host);
  };
}
