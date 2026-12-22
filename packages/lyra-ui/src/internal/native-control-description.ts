import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { hostDescriptionReferences, resolveIdReferencesIn, updateDescriptionBaseline } from './aria-reflection.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { idReferenceRecordsMatter } from './id-reference-records.js';
import { subscribeInheritedAttributes, type InheritedAttributeRelease } from './inherited-attribute-hub.js';
import { SEED_FIRST_RENDER_STATE } from './lyra-element.js';

function isReactiveDescribedByHost(host: HTMLElement): host is HTMLElement & ReactiveControllerHost {
  const candidate = host as unknown as Partial<Record<symbol, unknown> & ReactiveControllerHost>;
  return (
    typeof candidate[SEED_FIRST_RENDER_STATE] === 'function' &&
    typeof candidate.addController === 'function' &&
    typeof candidate.removeController === 'function'
  );
}

/** A component-owned description projection onto its current native semantic control. */
export interface NativeControlDescriptionLease {
  update(target: HTMLElement | null): void;
  release(): void;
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
  let hostReactiveController: ReactiveController | undefined;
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

  const detachReactiveHost = (): void => {
    const controller = hostReactiveController;
    if (!controller) return;
    hostReactiveController = undefined;
    if (isReactiveDescribedByHost(host)) {
      try { host.removeController(controller); } catch { /* Best-effort teardown. */ }
    }
  };

  const disconnectHost = (): void => {
    detachReactiveHost();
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
    const nextIds = describedBy ? new Set(asciiWhitespaceTokens(describedBy)) : new Set<string>();
    observedIds = nextIds;
    if (target) {
      const ids = localDescriptionIds();
      const external = describedBy === null ? [] : hostDescriptionReferences(host);
      const local = ids ? resolveIdReferencesIn(target.getRootNode(), ids) : [];
      observedExternal = new Set(external);
      if (
        !projected &&
        ids === '' &&
        external.length === 0 &&
        target.getAttribute('aria-describedby') === null &&
        !describedElements(target)?.length
      ) {
        localIds = '';
        projected = {
          target,
          ids: '',
          external,
          local,
          attribute: null,
          elements: describedElements(target),
        };
      } else if (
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
    // LyraElement already observes `aria-describedby` (including element-reference writes) and
    // triggers a Lit update, so skip allocating a per-instance MutationObserver while absent.
    if (describedBy === null && isReactiveDescribedByHost(host)) {
      disconnectRoot();
      if (hostObserver) {
        const previous = hostObserver;
        hostObserver = undefined;
        hostObserverDocument = undefined;
        try { previous.disconnect(); } catch { /* Best-effort release. */ }
      }
      if (!hostReactiveController) {
        const controller: ReactiveController = {
          hostUpdated() {
            if (active && hostReactiveController === controller) refresh();
          },
        };
        hostReactiveController = controller;
        host.addController(controller);
      }
      return;
    }
    detachReactiveHost();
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
        if (idReferenceRecordsMatter(records, observedIds, observedExternal, observedRoot)) refresh();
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
