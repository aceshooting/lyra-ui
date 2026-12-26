import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { ownerDocumentOf } from './safe-dom-read.js';
import { highestReachableWindow } from './a11y.js';

export function resolveIdReferencesIn(root: Node, value: string | null): Element[] {
  if (!value || !('getElementById' in root)) return [];
  const getElementById = (root as Document | ShadowRoot).getElementById.bind(root);
  const references: Element[] = [];
  const seen = new Set<Element>();
  for (const id of asciiWhitespaceTokens(value)) {
    const target = getElementById(id);
    if (!target || seen.has(target)) continue;
    seen.add(target);
    references.push(target);
  }
  return references;
}

/**
 * The elements a host's own `aria-describedby` names: its IDREF list resolved in the host's root,
 * or, where the platform reflects element references, the `ariaDescribedByElements` an author set
 * on the host. Setting that array leaves the attribute empty, and its references may sit in an
 * enclosing shadow-including tree an IDREF cannot reach.
 */
export function hostDescriptionReferences(host: HTMLElement): Element[] {
  const value = host.getAttribute('aria-describedby');
  if (value !== '' || !('ariaDescribedByElements' in host)) return resolveIdReferencesIn(host.getRootNode(), value);
  return [...new Set((host as HTMLElement & { ariaDescribedByElements: readonly Element[] | null }).ariaDescribedByElements ?? [])];
}

/** The host's authored `aria-labelledby` references, including element references set through
 *  `ariaLabelledByElements` (which leave an empty attribute). */
export function hostLabelReferences(host: HTMLElement): Element[] {
  const value = host.getAttribute('aria-labelledby');
  if (value !== '' || !('ariaLabelledByElements' in host)) return resolveIdReferencesIn(host.getRootNode(), value);
  return [...new Set((host as HTMLElement & { ariaLabelledByElements: readonly Element[] | null }).ariaLabelledByElements ?? [])];
}

function resolveIdReferences(host: HTMLElement, value: string | null): Element[] {
  return resolveIdReferencesIn(host.getRootNode(), value);
}

type DescriptionBaselineUpdater = (target: HTMLElement, update: () => void) => void;
const DESCRIPTION_BASELINE_UPDATER = Symbol.for(
  '@aceshooting/lyra-ui.aria-description-baseline-updater.v1',
);
type DescriptionBaselineUpdaterHost = typeof globalThis & {
  [DESCRIPTION_BASELINE_UPDATER]?: DescriptionBaselineUpdater;
};
let fallbackUpdater: DescriptionBaselineUpdater | undefined;

function updaterHost(ownerWindow: Window | null): DescriptionBaselineUpdaterHost {
  const resolvedWindow = ownerWindow ?? (typeof window === 'undefined' ? null : window);
  return (resolvedWindow ? highestReachableWindow(resolvedWindow) : globalThis) as DescriptionBaselineUpdaterHost;
}

/** @internal Installs ownership-aware coordination only when description leases are in the graph. */
export function registerDescriptionBaselineUpdater(updater: DescriptionBaselineUpdater): void {
  fallbackUpdater = updater;
  const ownerWindow = typeof window === 'undefined' ? null : window;
  try {
    updaterHost(ownerWindow)[DESCRIPTION_BASELINE_UPDATER] = updater;
  } catch {
    // Keep the module-local fallback when the shared realm host rejects writes.
  }
}

/** @internal Coordinates component-owned native description writes with transient owners. */
export function updateDescriptionBaseline(target: HTMLElement, update: () => void): void {
  let updater: DescriptionBaselineUpdater | undefined;
  try {
    updater = updaterHost(ownerDocumentOf(target)!.defaultView)[DESCRIPTION_BASELINE_UPDATER];
  } catch {
    updater = undefined;
  }
  updater ??= fallbackUpdater;
  if (updater) updater(target, update);
  else update();
}

/** Reflects a host's `aria-controls` relationship onto its shadow semantic control. */
export function syncAriaControlsElements(
  host: HTMLElement,
  control: HTMLElement | undefined,
  controls: string | null,
): void {
  if (!control || !('ariaControlsElements' in control)) return;
  const reflected = control as HTMLElement & { ariaControlsElements: Element[] | null };
  // A truthy `controls` that currently resolves to nothing (id removed, renamed, or not yet
  // rendered) must still clear a previously reflected relationship -- otherwise the internal
  // control keeps pointing at a stale target that no longer matches the host's own attribute.
  // Clearing assigns null: an empty array would write an empty `aria-controls` attribute.
  const targets = controls === '' && host.getAttribute('aria-controls') === '' && 'ariaControlsElements' in host
    ? [...new Set((host as HTMLElement & { ariaControlsElements: readonly Element[] | null }).ariaControlsElements ?? [])]
    : controls
      ? resolveIdReferences(host, controls)
      : [];
  if (targets.length > 0) reflected.ariaControlsElements = targets;
  else if (control.hasAttribute('aria-controls')) reflected.ariaControlsElements = null;
}

/** @internal Reflects a host's `aria-describedby` relationship onto its shadow semantic control. */
export function syncAriaDescribedByElements(
  host: HTMLElement,
  control: HTMLElement | undefined,
  describedBy: string | null,
): boolean {
  if (!control || !('ariaDescribedByElements' in control)) return false;
  const targets = describedBy === '' && host.getAttribute('aria-describedby') === ''
    ? hostDescriptionReferences(host)
    : resolveIdReferences(host, describedBy);
  const reflected = control as HTMLElement & { ariaDescribedByElements: Element[] | null };
  updateDescriptionBaseline(control, () => {
    // A truthy `describedBy` that currently resolves to nothing must clear the relationship the
    // same way a falsy one does -- otherwise it leaves the previously reflected elements in
    // place, pointing at a target the host's own aria-describedby no longer names.
    reflected.ariaDescribedByElements = targets.length > 0 ? targets : null;
  });
  return targets.length > 0;
}
