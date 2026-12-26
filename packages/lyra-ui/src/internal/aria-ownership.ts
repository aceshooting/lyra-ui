import {
  acquireAriaControls,
  acquireAriaDescription,
  acquireAriaLabel,
  type AriaControlsLease,
  type AriaDescriptionLease,
} from './aria-controls.js';
import { attributeOf, getRootNodeOf, hasAttributeOf, ownerDocumentOf } from './safe-dom-read.js';
import { sharedRealmRegistry } from './a11y.js';

type OwnedAriaAttributes = Readonly<Record<string, string | null | undefined>>;

export interface AriaOwnershipContribution {
  /** Whole-value ARIA attributes. A later owner wins; release reveals the previous owner/baseline. */
  attributes?: OwnedAriaAttributes;
  /** Elements controlled by the semantic target; relationships compose across owners. */
  controls?: readonly Element[];
  /** Elements describing the semantic target; relationships compose across owners. */
  descriptions?: readonly Element[];
  /** Elements naming the semantic target, appended to authored label references. */
  labels?: readonly Element[];
}

export interface AriaOwnershipLease {
  readonly target: HTMLElement | null;
  /** Retargets after render/replacement and replaces this owner's complete contribution. */
  update(target: HTMLElement | null, contribution: AriaOwnershipContribution): void;
  /** Restores every live target baseline. Calling more than once is harmless. */
  release(): void;
}

interface AttributeBaseline {
  had: boolean;
  value: string | null;
}

interface OwnedAttributeState {
  baseline: AttributeBaseline;
  lastApplied: AttributeBaseline;
}

interface AttributeOwnerRecord {
  values: Map<string, string>;
}

interface AttributeTargetState {
  attributes: Map<string, OwnedAttributeState>;
  leases: Map<symbol, AttributeOwnerRecord>;
  observer?: MutationObserver;
  observerDocument?: Document;
  target: HTMLElement;
}

interface FixedAttributeLease {
  update(attributes: OwnedAriaAttributes): void;
  release(): void;
}

const ATTRIBUTE_TARGETS = Symbol.for('@aceshooting/lyra-ui.aria-attribute-targets.v1');
const fallbackAttributeTargets = new WeakMap<HTMLElement, AttributeTargetState>();

const attributeTargets = sharedRealmRegistry(
  ATTRIBUTE_TARGETS,
  () => new WeakMap<HTMLElement, AttributeTargetState>(),
  fallbackAttributeTargets,
);

function attributeSnapshot(target: HTMLElement, name: string): AttributeBaseline {
  return { had: hasAttributeOf(target, name), value: attributeOf(target, name) };
}

function sameAttribute(first: AttributeBaseline, second: AttributeBaseline): boolean {
  return first.had === second.had && first.value === second.value;
}

function normalizedAttributes(attributes: OwnedAriaAttributes | undefined): Map<string, string> {
  const result = new Map<string, string>();
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (!name.toLowerCase().startsWith('aria-') || value === null || value === undefined) continue;
    result.set(name.toLowerCase(), String(value));
  }
  return result;
}

function adoptExternalAttributes(
  state: AttributeTargetState,
  forcedNames: ReadonlySet<string> = new Set(),
): boolean {
  let changed = false;
  for (const [name, owned] of state.attributes) {
    const current = attributeSnapshot(state.target, name);
    if (sameAttribute(current, owned.lastApplied) && !forcedNames.has(name)) continue;
    owned.baseline = current;
    changed = true;
  }
  return changed;
}

function clearOwnedAttributeObserver(
  state: AttributeTargetState,
  observer: MutationObserver | undefined = state.observer,
): void {
  if (state.observer === observer) {
    state.observer = undefined;
    state.observerDocument = undefined;
  }
  try {
    observer?.disconnect();
  } catch {
    // A native observer may already have been torn down by an adopted document.
  }
}

function takePendingAttributeMutations(state: AttributeTargetState): Set<string> {
  const names = new Set<string>();
  const observer = state.observer;
  if (!observer) return names;
  let records: MutationRecord[];
  try {
    records = observer.takeRecords();
  } catch {
    clearOwnedAttributeObserver(state, observer);
    return names;
  }
  for (const record of records) {
    if (record.target === state.target && record.attributeName) names.add(record.attributeName);
  }
  return names;
}

function applyOwnedAttributes(state: AttributeTargetState): void {
  // Callers have already adopted pending author writes. A custom element can release or update a
  // lease from inside the writes below, which must not read them back as author writes.
  try {
    state.observer?.disconnect();
  } catch {
    clearOwnedAttributeObserver(state);
  }
  const liveNames = new Set<string>();
  for (const lease of state.leases.values()) {
    for (const name of lease.values.keys()) liveNames.add(name);
  }
  for (const name of liveNames) {
    if (!state.attributes.has(name)) {
      const initial = attributeSnapshot(state.target, name);
      state.attributes.set(name, { baseline: initial, lastApplied: initial });
    }
  }

  for (const [name, owned] of state.attributes) {
    let generated: string | undefined;
    for (const lease of state.leases.values()) {
      const candidate = lease.values.get(name);
      if (candidate !== undefined) generated = candidate;
    }
    if (generated !== undefined) {
      owned.lastApplied = { had: true, value: generated };
      if (attributeOf(state.target, name) !== generated) state.target.setAttribute(name, generated);
      continue;
    }
    if (owned.baseline.had) {
      if (attributeOf(state.target, name) !== owned.baseline.value || !hasAttributeOf(state.target, name)) {
        // A baseline that had the attribute snapshotted its string value.
        state.target.setAttribute(name, owned.baseline.value!);
      }
    } else if (hasAttributeOf(state.target, name)) {
      state.target.removeAttribute(name);
    }
    owned.lastApplied = attributeSnapshot(state.target, name);
    state.attributes.delete(name);
  }
}

function observeOwnedAttributes(state: AttributeTargetState): void {
  if (attributeTargets.get(state.target) !== state || state.leases.size === 0) {
    clearOwnedAttributeObserver(state);
    return;
  }
  const names = [...state.attributes.keys()];
  const ownerDocument = ownerDocumentOf(state.target)!;
  let Observer: typeof MutationObserver | undefined;
  try {
    Observer = ownerDocument.defaultView?.MutationObserver;
  } catch {
    Observer = undefined;
  }
  if (!Observer || state.observerDocument !== ownerDocument) {
    clearOwnedAttributeObserver(state);
  }
  if (!Observer) return;
  if (!state.observer) {
    let observer: MutationObserver;
    try {
      observer = new Observer((records) => {
        if (state.observer !== observer || attributeTargets.get(state.target) !== state) return;
        const forcedNames = new Set(
          records
            .filter((record) => record.target === state.target && record.attributeName)
            .map((record) => record.attributeName!),
        );
        if (!adoptExternalAttributes(state, forcedNames)) return;
        applyOwnedAttributes(state);
        observeOwnedAttributes(state);
      });
    } catch {
      return;
    }
    if (attributeTargets.get(state.target) !== state || state.leases.size === 0) {
      clearOwnedAttributeObserver(state, observer);
      return;
    }
    state.observer = observer;
    state.observerDocument = ownerDocument;
  }
  const observer = state.observer;
  try {
    observer.disconnect();
    observer.observe(state.target, { attributes: true, attributeFilter: names });
  } catch {
    clearOwnedAttributeObserver(state, observer);
  }
}

function acquireFixedAttributes(
  target: HTMLElement,
  attributes: OwnedAriaAttributes | undefined,
): FixedAttributeLease {
  let state = attributeTargets.get(target);
  if (!state) {
    state = { attributes: new Map(), leases: new Map(), target };
    attributeTargets.set(target, state);
  } else {
    adoptExternalAttributes(state, takePendingAttributeMutations(state));
  }
  const token = Symbol('aria-attribute-owner');
  const record: AttributeOwnerRecord = { values: normalizedAttributes(attributes) };
  state.leases.set(token, record);
  let active = true;
  applyOwnedAttributes(state);
  observeOwnedAttributes(state);

  return {
    update(nextAttributes) {
      if (!active) return;
      adoptExternalAttributes(state!, takePendingAttributeMutations(state!));
      record.values = normalizedAttributes(nextAttributes);
      applyOwnedAttributes(state!);
      observeOwnedAttributes(state!);
    },
    release() {
      if (!active) return;
      active = false;
      adoptExternalAttributes(state!, takePendingAttributeMutations(state!));
      state!.leases.delete(token);
      applyOwnedAttributes(state!);
      if (state!.leases.size === 0) {
        clearOwnedAttributeObserver(state!);
        attributeTargets.delete(target);
      } else {
        observeOwnedAttributes(state!);
      }
    },
  };
}

/** Exposes a private controlled descendant through the nearest host visible to the owner. */
function exposedControlTarget(target: HTMLElement, control: Element): Element {
  const targetCanReference = (candidate: Element): boolean => {
    const candidateRoot = getRootNodeOf(candidate);
    let branch: Node = target;
    while (true) {
      const branchRoot = getRootNodeOf(branch);
      if (branchRoot === candidateRoot) return true;
      if (branchRoot.nodeType !== 11 || !('host' in branchRoot)) return false;
      branch = (branchRoot as ShadowRoot).host;
    }
  };
  let exposed = control;
  let root = getRootNodeOf(exposed);
  while (!targetCanReference(exposed) && root.nodeType === 11 && 'host' in root) {
    exposed = (root as ShadowRoot).host;
    root = getRootNodeOf(exposed);
  }
  return exposed;
}

/**
 * Owns the generated ARIA state of a replaceable semantic target. The controller delegates
 * description/control element relationships to composable leases and whole-value attributes to a
 * last-owner-wins stack, while treating any late external write as the baseline to restore.
 */
export function acquireAriaOwnership(
  initialTarget: HTMLElement | null,
  initialContribution: AriaOwnershipContribution,
): AriaOwnershipLease {
  let active = true;
  let target: HTMLElement | null = null;
  let targetDocument: Document | null = null;
  let attributes: FixedAttributeLease | undefined;
  let controls: AriaControlsLease | undefined;
  let descriptions: AriaDescriptionLease | undefined;

  let labels: ReturnType<typeof acquireAriaLabel> | undefined;

  const detach = (): void => {
    labels?.release();
    labels = undefined;
    descriptions?.release();
    descriptions = undefined;
    controls?.release();
    controls = undefined;
    attributes?.release();
    attributes = undefined;
    target = null;
    targetDocument = null;
  };

  const apply = (nextTarget: HTMLElement | null, contribution: AriaOwnershipContribution): void => {
    if (!active) return;
    if (target !== nextTarget) {
      detach();
      target = nextTarget;
      targetDocument = nextTarget && ownerDocumentOf(nextTarget);
    } else if (nextTarget !== null && targetDocument !== ownerDocumentOf(nextTarget)) {
      // Keep each fixed lease's insertion order across adoption. Their update paths recreate
      // owner-realm observers without turning an older whole-value owner into the newest owner.
      targetDocument = ownerDocumentOf(nextTarget);
    }
    if (!active || !nextTarget || target !== nextTarget) return;
    // An attribute write can run a custom element's callbacks, and they can release or retarget
    // this lease. That nested call owns the state from then on: stop, and give back any lease this
    // call acquired after it.
    const superseded = (): boolean => !active || target !== nextTarget;
    const keep = <L extends { release(): void }>(acquired: L): L | undefined => {
      if (!superseded()) return acquired;
      acquired.release();
      return undefined;
    };

    const nextAttributes = normalizedAttributes(contribution.attributes);
    if (nextAttributes.size > 0) {
      if (attributes) attributes.update(contribution.attributes!);
      else attributes = keep(acquireFixedAttributes(nextTarget, contribution.attributes)) ?? attributes;
    } else {
      const previous = attributes;
      attributes = undefined;
      previous?.release();
    }
    if (superseded()) return;

    const nextControls = contribution.controls ?? [];
    const exposed = () => nextControls.map(control => exposedControlTarget(nextTarget, control));
    if (nextControls.length > 0) {
      if (controls) controls.update(exposed());
      else controls = keep(acquireAriaControls(nextTarget, exposed())) ?? controls;
    } else {
      const previous = controls;
      controls = undefined;
      previous?.release();
    }
    if (superseded()) return;

    if (contribution.labels?.length) {
      if (labels) labels.update(contribution.labels);
      else labels = keep(acquireAriaLabel(nextTarget, contribution.labels)) ?? labels;
    } else {
      const previous = labels;
      labels = undefined;
      previous?.release();
    }
    if (superseded()) return;

    const nextDescriptions = contribution.descriptions ?? [];
    if (nextDescriptions.length > 0) {
      if (descriptions) descriptions.update(nextDescriptions);
      else descriptions = keep(acquireAriaDescription(nextTarget, nextDescriptions)) ?? descriptions;
    } else {
      const previous = descriptions;
      descriptions = undefined;
      previous?.release();
    }
  };

  const lease: AriaOwnershipLease = {
    get target() {
      return target;
    },
    update: apply,
    release() {
      if (!active) return;
      active = false;
      detach();
    },
  };
  apply(initialTarget, initialContribution);
  return lease;
}
