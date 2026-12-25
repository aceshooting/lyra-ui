import { scheduleFrameOrHidden } from './owner-animation-frame.js';

/** Reads geometry or computed style and returns the write to apply, if any. */
export type LayoutRead = () => (() => void) | undefined;

const passes = new WeakMap<Document, Map<object, LayoutRead>>();

/**
 * Runs `read` before the next paint, together with every other read requested for the document, and
 * only then the writes they returned. Elements that measure themselves after an update therefore
 * share one layout, where each reading on its own would force one between its neighbours' writes.
 * One read is kept per `key`: requesting again before the pass replaces it. A pass can outlive its
 * requester, so `read` and the write it returns check that they still apply.
 */
export function requestLayoutPass(doc: Document, key: object, read: LayoutRead): void {
  const pending = passes.get(doc);
  if (pending) {
    pending.set(key, read);
    return;
  }
  const reads = new Map([[key, read]]);
  passes.set(doc, reads);
  scheduleFrameOrHidden(doc, () => {
    // A write may request a read again: that one belongs to the next pass.
    passes.delete(doc);
    const writes = [...reads.values()].map(guarded);
    for (const write of writes) if (write) guarded(write);
  });
}

/** One failing component must not cost the others their pass; its error is still reported. */
function guarded<Result>(step: () => Result): Result | undefined {
  try {
    return step();
  } catch (error) {
    queueMicrotask(() => { throw error; });
    return undefined;
  }
}
