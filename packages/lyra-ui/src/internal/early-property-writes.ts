import type { LitElement } from 'lit';

/** The state that `LyraElement` keeps for its writes until the first update. */
interface EarlyWriteHost {
  _preWin?: 'tracking' | 'replaying';
  _preKey?: PropertyKey;
  _preVal?: unknown;
  _preWrites?: Map<PropertyKey, unknown>;
  _preHits?: Set<PropertyKey> | undefined;
}

/** Tracks a write that an element receives before its first update, when values from before the
 *  definition are still to be applied. */
export function guardPreUpdateWrite(host: EarlyWriteHost, name: PropertyKey | undefined): void {
  if (name === undefined || !(host.constructor as typeof LitElement).elementProperties.has(name)) return;
  const writes = host._preWrites;
  if (host._preWin === 'tracking') {
    if (writes) {
      // The last write goes last.
      writes.delete(name);
      writes.set(name, undefined);
    } else if (host._preKey === undefined || host._preKey === name) {
      host._preKey = name;
    } else {
      const map = new Map<PropertyKey, unknown>();
      map.set(host._preKey, undefined);
      map.set(name, undefined);
      host._preKey = undefined;
      host._preWrites = map;
    }
  } else if (host._preWin === 'replaying' && (host._preKey === name || writes?.has(name))) {
    (host._preHits ??= new Set()).add(name);
  }
}

/** A write that reading the property cannot reproduce, such as a reset. */
export class RepeatedWrite {
  constructor(readonly repeat: () => void) {}
}

/**
 * @internal Records a write of `name` that makes no update request, for example because the value
 * stays the same. A value from before the definition then does not replace it. Call it after the
 * write. `repeat` does the write again when assigning the property would not, as for a form reset.
 */
export function noteWrite(host: object, name: PropertyKey, repeat?: () => void): void {
  const element = host as EarlyWriteHost;
  if (element._preWin === undefined) return;
  guardPreUpdateWrite(element, name);
  if (repeat && element._preWin === 'tracking') {
    element._preWrites ??= new Map([[element._preKey!, undefined]]);
    element._preKey = undefined;
    element._preWrites.set(name, new RepeatedWrite(repeat));
  }
}

/** @internal Whether the values assigned before the definition are being applied. */
export function isApplyingEarlyValues(host: object): boolean {
  return (host as EarlyWriteHost)._preWin === 'replaying';
}

/** @internal Runs `write`, which applies a default. Unlike an assignment, it never replaces a live
 *  value or checkedness that the element received before its upgrade. */
export function writeDefault(host: object, write: () => void): void {
  const element = host as EarlyWriteHost;
  const tracked = element._preWin;
  element._preWin = undefined;
  try {
    write();
  } finally {
    element._preWin = tracked;
  }
}

export function endPreUpdateWindow(host: EarlyWriteHost): void {
  if (host._preWin !== 'replaying') return;
  const { _preKey: key, _preVal: value, _preWrites: writes, _preHits: hits } = host;
  host._preWin = undefined;
  host._preKey = undefined;
  host._preVal = undefined;
  host._preWrites = undefined;
  host._preHits = undefined;
  if (!hits) return;
  // Only now, so that neither a setter still running nor another early value comes after these.
  const self = host as unknown as Record<PropertyKey, unknown>;
  if (!writes) self[key!] = value;
  else for (const [name, newer] of writes) {
    if (!hits.has(name)) continue;
    if (newer instanceof RepeatedWrite) newer.repeat();
    else self[name] = newer;
  }
}
