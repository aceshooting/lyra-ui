import { writeNormalizedOwnedCollection } from './collection-snapshot.js';
import type { LyraElement } from './lyra-element.js';
import { isRuntimeArray } from './object-guards.js';

/** Reconcile a controlled selection with its local rows before rendering. Only a change of
 *  rows reports removed ids. A listener can supply a second set of rows or take control of
 *  selection during that report. Lit folds both writes into the update already in progress. */
export function pruneOwnedSelection<Key extends string>(
  host: LyraElement & Record<Key, readonly string[]>,
  key: Key,
  { normalize, rows, report }: {
    normalize: () => string[];
    /** A stable snapshot for each set of rows, or undefined outside local mode. */
    rows: () => readonly unknown[] | undefined;
    report: ((ids: string[]) => void) | undefined;
  },
): void {
  const fields: Record<Key, readonly string[]> = host;
  const prune = () => {
    const current = fields[key];
    const next = normalize();
    if (isRuntimeArray(current) && current.length === next.length &&
        next.every((id, index) => id === current[index])) return;
    writeNormalizedOwnedCollection(host, key, () => { fields[key] = next; });
    return next;
  };

  const first = prune();
  if (!first || !report) return;
  const before = rows();
  const selected = fields[key];
  report(first);
  const replacement = rows();
  const controlled = selected !== fields[key];
  if (!replacement || (replacement === before && !controlled)) return;

  const further = prune();
  if (!further || controlled) return;
  // Let every subscriber finish the first report before sending the new selection.
  const after = fields[key];
  queueMicrotask(() => {
    if (!host.isConnected || fields[key] !== after) return;
    const current = rows();
    // Normalization only removes ids. A refresh that retains them all will not
    // report again on the next update, so deliver this change with current rows.
    if (current && (current === replacement || normalize().length === further.length)) report(further);
  });
}
