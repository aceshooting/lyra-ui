/** Nodes read per mutation batch before refreshing instead: re-resolving a few ids is cheaper. */
const MAX_SCANNED_NODES = 512;

/**
 * Whether mutation `records` can change what an ID reference list (`aria-labelledby`,
 * `aria-describedby`) resolves to: an element with one of `ids` added, removed or renamed, a
 * `referenced` element removed or edited (alone or inside a removed subtree), or, given the observed `root`, a referenced element that
 * left that root. A large added subtree is not scanned past a fixed budget; it counts as a change.
 */
export function idReferenceRecordsMatter(
  records: readonly MutationRecord[],
  ids: ReadonlySet<string>,
  referenced: ReadonlySet<Element>,
  root?: Node,
): boolean {
  let visited = 0;
  const affects = (node: Node): boolean => {
    if (node.nodeType !== 1) return false;
    if (++visited > MAX_SCANNED_NODES) return true;
    const element = node as Element;
    if (referenced.has(element) || ids.has(element.id)) return true;
    for (const reference of referenced) if (element.contains(reference)) return true;
    if (element.childElementCount === 0) return false;
    const descendants = element.ownerDocument.createTreeWalker(element, 1);
    while (descendants.nextNode()) {
      if (++visited > MAX_SCANNED_NODES || ids.has((descendants.currentNode as Element).id)) return true;
    }
    return false;
  };
  return records.some((record) => {
    if (record.type === 'attributes') {
      const target = record.target as Element;
      return referenced.has(target) || ids.has(target.id);
    }
    if (record.removedNodes.length > 0 && root !== undefined) {
      for (const reference of referenced) {
        if (reference.getRootNode() !== root) return true;
      }
    }
    // A removed subtree matters like an added one: it can take a referenced element, or an element
    // carrying one of the ids, out of the tree.
    for (const node of record.addedNodes) if (affects(node)) return true;
    for (const node of record.removedNodes) if (affects(node)) return true;
    return false;
  });
}

