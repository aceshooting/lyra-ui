import { hostDescriptionReferences, resolveIdReferencesIn, updateDescriptionBaseline } from './aria-reflection.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { subscribeInheritedAttributes, type InheritedAttributeRelease } from './inherited-attribute-hub.js';

/** A component-owned description projection onto its current native semantic control. */
export interface NativeControlDescriptionLease {
  update(target: HTMLElement | null): void;
  release(): void;
}

/** Nodes read per mutation batch before refreshing instead: re-resolving a few ids is cheaper. */
const MAX_SCANNED_NODES = 512;

function descriptionRecordsMatter(
  records: readonly MutationRecord[],
  ids: ReadonlySet<string>,
  referenced: ReadonlySet<Element>,
  root: Node | undefined,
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
    for (const node of record.addedNodes) if (affects(node)) return true;
    for (const node of record.removedNodes) {
      if (node.nodeType !== 1) continue;
      const element = node as Element;
      if (referenced.has(element)) return true;
      for (const reference of referenced) if (element.contains(reference)) return true;
    }
    return false;
  });
}

/**
 * Projects host references before the local description IDs authored by a native-control wrapper.
 * Transient description owners remain coordinated through the shared baseline updater.
 */
export function acquireNativeControlDescription(
  host: HTMLElement,
  initialTarget: HTMLElement | null,
  localDescriptionIds: () => string,
): NativeControlDescriptionLease {
  let target: HTMLElement | null = null;
  let localIds = '';
  let active = true;
  let refreshGeneration = 0;
  let hostObserver: MutationObserver | undefined;
  let hostObserverDocument: Document | undefined;
  let stopRootObservation: InheritedAttributeRelease | undefined;
  let rootObserverDocument: Document | undefined;
  let observedRoot: Node | undefined;
  let observedIds = new Set<string>();
  let observedExternal = new Set<Element>();
  // What the last projection wrote and resolved, so an unchanged refresh (one per owner render)
  // neither rewrites the relationship nor wakes its coordinated description owners. The target's
  // own state is re-read too: an owner template can re-commit its own `aria-describedby` onto it.
  let projected: {
    target: HTMLElement;
    ids: string;
    external: readonly Element[];
    local: readonly Element[];
    attribute: string | null;
    elements: readonly Element[] | null;
  } | undefined;

  const describedElements = (control: HTMLElement): readonly Element[] | null =>
    'ariaDescribedByElements' in control ? [...(control.ariaDescribedByElements ?? [])] : null;
  const sameElements = (first: readonly Element[] | null, second: readonly Element[] | null): boolean =>
    first === null || second === null
      ? first === second
      : first.length === second.length && first.every((element, index) => element === second[index]);

  const project = (control: HTMLElement, ids: string, external: readonly Element[]): void => {
    updateDescriptionBaseline(control, () => {
      if ('ariaDescribedByElements' in control) {
        if (external.length) {
          control.ariaDescribedByElements = [...new Set([
            ...external,
            ...resolveIdReferencesIn(control.getRootNode(), ids),
          ])];
          return;
        }
        control.ariaDescribedByElements = null;
      }
      if (ids) control.setAttribute('aria-describedby', ids);
      else control.removeAttribute('aria-describedby');
    });
  };

  const disconnectHost = (): void => {
    const previous = hostObserver;
    hostObserver = undefined;
    hostObserverDocument = undefined;
    try { previous?.disconnect(); } catch { /* The previous realm no longer owns this projection. */ }
  };

  const disconnectRoot = (): void => {
    const release = stopRootObservation;
    stopRootObservation = undefined;
    rootObserverDocument = undefined;
    observedRoot = undefined;
    try { release?.(); } catch { /* The previous realm no longer owns this projection. */ }
  };

  const disconnect = (): void => {
    disconnectRoot();
    disconnectHost();
  };

  const refresh = (): void => {
    if (!active) return;
    const generation = ++refreshGeneration;
    const nextRoot = host.getRootNode();
    const describedBy = host.getAttribute('aria-describedby');
    const nextIds = new Set(asciiWhitespaceTokens(describedBy));
    observedIds = nextIds;
    if (target) {
      const ids = localDescriptionIds();
      const external = hostDescriptionReferences(host);
      const local = resolveIdReferencesIn(target.getRootNode(), ids);
      observedExternal = new Set(external);
      if (
        !projected || projected.target !== target || projected.ids !== ids ||
        !sameElements(projected.external, external) || !sameElements(projected.local, local) ||
        target.getAttribute('aria-describedby') !== projected.attribute ||
        !sameElements(describedElements(target), projected.elements)
      ) {
        localIds = ids;
        project(target, ids, external);
        projected = {
          target,
          ids,
          external,
          local,
          attribute: target.getAttribute('aria-describedby'),
          elements: describedElements(target),
        };
      }
    } else {
      observedExternal = new Set();
    }
    const nextDocument = host.ownerDocument;
    const nextWatchesRoot = nextRoot !== host && nextIds.size > 0;
    let Observer: typeof MutationObserver | undefined;
    try {
      Observer = nextDocument.defaultView?.MutationObserver;
    } catch {
      disconnect();
      return;
    }
    if (!Observer) {
      disconnect();
      return;
    }
    if (!hostObserver || hostObserverDocument !== nextDocument) {
      disconnectHost();
      try {
        const nextObserver = new Observer(() => {
          if (active && hostObserver === nextObserver) refresh();
        });
        hostObserver = nextObserver;
        hostObserverDocument = nextDocument;
        nextObserver.observe(host, { attributes: true, attributeFilter: ['aria-describedby'] });
      } catch {
        disconnect();
        return;
      }
    }
    if (!nextWatchesRoot) {
      disconnectRoot();
      return;
    }
    if (stopRootObservation && rootObserverDocument === nextDocument && observedRoot === nextRoot) return;
    disconnectRoot();
    // Releasing the old root delivers its pending records to other subscribers, which can release
    // or refresh this lease; that newer state already owns the observation.
    if (!active || generation !== refreshGeneration) return;
    const release = subscribeInheritedAttributes(nextRoot, Observer, {
      attributes: ['id'],
      childList: true,
      changed: (records) => {
        if (!active || stopRootObservation !== release) return;
        if (descriptionRecordsMatter(records, observedIds, observedExternal, observedRoot)) refresh();
      },
    });
    if (!release) return;
    stopRootObservation = release;
    rootObserverDocument = nextDocument;
    observedRoot = nextRoot;
  };

  const update = (nextTarget: HTMLElement | null): void => {
    if (!active) return;
    if (target && target !== nextTarget) {
      project(target, localIds, []);
      projected = undefined;
    }
    target = nextTarget;
    refresh();
  };
  update(initialTarget);
  return {
    update,
    release() {
      if (!active) return;
      active = false;
      disconnect();
      if (target) project(target, localIds, []);
      projected = undefined;
      target = null;
    },
  };
}
