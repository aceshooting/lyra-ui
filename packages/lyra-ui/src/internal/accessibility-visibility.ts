import type { CustomElementUpgradeObserver } from './custom-element-upgrade-observer.js';
import { composedParentElement } from './active-element.js';
import { assignedSlotOf } from './composed-tree.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import {
  cachedImageMapImageFor,
  consumeBoundedNodeWork as consumeNodeWork,
  DEFAULT_IMAGE_MAP_LOOKUP_MAX_NODES,
  isClosedDetailsBranchBounded,
  isShadowRoot,
} from './dom-guards.js';
import {
  accessibilityElementState,
  ancestorsAreRendered,
  DEFAULT_ACCESSIBILITY_TEXT_MAX_DEPTH,
  finiteTextLimit,
  hasAuthoredExclusion,
  type AccessibilityElementState,
} from './accessibility-exposure.js';
import { readOnlyDelivery, subscribeInheritedAttributes, type InheritedAttributeRelease } from './inherited-attribute-hub.js';
import { idReferenceRecordsMatter } from './id-reference-records.js';

import { attributeOf, childNodesOf, childrenOf, flattenedAssignedNodesOf, getRootNodeOf, hasAttributeOf, isConnectedOf, localNameOf, matchesOf, nextSiblingOf, nodeTypeOf, ownerDocumentOf, parentElementOf, parentNodeOf, safeNodeType, shadowRootOf, textDataOf } from './safe-dom-read.js';
export type { AccessibilityElementState } from './accessibility-exposure.js';
export { isHostLayoutRendered } from './accessibility-exposure.js';

const NON_CONTENT_ELEMENTS = new Set(['script', 'style', 'template']);
const DEFAULT_ACCESSIBILITY_TEXT_MAX_CHARACTERS = 4_096;
const DEFAULT_ACCESSIBILITY_TEXT_MAX_NODES = 4_096;

type AccessibilityTextTruncationReason = 'ancestors' | 'characters' | 'depth' | 'nodes';

export interface ComposedAccessibilityTextOptions {
  /** Supplied roots are explicit label targets and contribute text even while hidden. */
  referencedRoots?: boolean;
  /** Whether a top-level Text node starts visible. Element visibility is resolved from CSS. */
  inheritedTextVisible?: boolean;
  /** Total UTF-16 code-unit ceiling shared by every supplied root. */
  maxCharacters?: number;
  /** Maximum composed descendant depth. */
  maxDepth?: number;
  /** Total node-work ceiling shared by every supplied root and ARIA reference. */
  maxNodes?: number;
  /** Additional consumer-specific pruning, such as excluding actions from a toast message. */
  shouldPrune?: (element: Element) => boolean;
  /** Additional pruning that can also reject externally assigned Text nodes. */
  shouldPruneNode?: (node: Node) => boolean;
  /** Observes each element/ancestor visibility snapshot read by this walk. Does not change traversal. */
  onElementState?: (element: Element, state: Readonly<AccessibilityElementState>) => void;
  /** Replaces the ordinary own-subtree exclusion predicate for presentation-owned fences. `excluded`
   *  is the ordinary verdict from the state this walk already read. */
  isSubtreeExcluded?: (element: Element, excluded: boolean) => boolean;
  /** An element known to pass `checkVisibility()`: ancestors above it need no computed style. Walks
   *  without a boundary or a state callback find such an element themselves. */
  renderedElement?: Element;
  /** Stops initial composed-ancestor validation after this boundary is validated. */
  ancestorBoundary?: Element | null;
  /** Whether connected candidates must participate in rendered layout. Defaults to true. */
  requireRendered?: boolean;
  /** Skips composed-ancestor validation for supplied roots; their own authored state still applies.
   *  This also implies `ignoreInheritedVisibility`, since a walk that ignores its ancestors entirely
   *  cannot meaningfully honor visibility inherited from them. Prefer `ignoreInheritedVisibility`
   *  alone when authored ancestor exclusion (`aria-hidden`, `inert`, `hidden`) must still prune. */
  skipRootAncestorValidation?: boolean;
  /** Computes a name that does not depend on where the roots currently sit. `visibility: hidden`
   *  inherited from outside the walk -- a closed overlay popup, an inactive slide -- stops
   *  suppressing text, for the roots and their descendants alike. Inherited and locally declared
   *  `hidden` are indistinguishable from computed style once a container is hidden, and an absent
   *  accessible name is the worse of the two failures. Unlike `skipRootAncestorValidation` this
   *  keeps full composed-ancestor validation, so `aria-hidden`, `inert`, `hidden` and
   *  `display: none` still prune. */
  ignoreInheritedVisibility?: boolean;
}

export interface ComposedAccessibilityTextResult {
  labelReferenceRoots: ReadonlySet<Document | ShadowRoot>;
  labelReferenceIds: ReadonlySet<string>;
  referencedElements: ReadonlySet<Element>;
  text: string;
  /** Open roots actually entered by the bounded walk, suitable for live-text observation. */
  traversedShadowRoots: ReadonlySet<ShadowRoot>;
  truncated: boolean;
  truncationReasons: readonly AccessibilityTextTruncationReason[];
  visitedNodes: number;
}

/** Attributes on a content node that can change the accessible text it contributes. */
const CONTENT_NODE_ATTRIBUTES = [
  'alt',
  'aria-hidden',
  'aria-label',
  'aria-labelledby',
  'class',
  'hidden',
  'id',
  'inert',
  'open',
  'style',
];
/** The subset of the above that matters on a composed *ancestor*: an ancestor cannot lend the
 *  subtree its own `aria-label`, it can only hide or reveal it. */
const ANCESTOR_ATTRIBUTES = ['aria-hidden', 'class', 'hidden', 'inert', 'open', 'style'];

/** Only `observe` is called, so an owner-realm wrapper such as `OwnedMutationObserver` fits too. */
type AccessibleTextObserveTarget = Pick<MutationObserver, 'observe'>;

function observeAccessibleTextNode(
  observer: AccessibleTextObserveTarget,
  node: Node,
  extraAttributes: readonly string[],
): void {
  if (node.nodeType === 3) {
    observer.observe(node, { characterData: true });
    return;
  }
  observer.observe(node, {
    attributes: true,
    attributeFilter: [...new Set([...CONTENT_NODE_ATTRIBUTES, ...extraAttributes])],
    childList: true,
    characterData: true,
    subtree: true,
  });
}

/** Observers whose callbacks filter their batches through {@link accessibleTextRecordsMatter}. */
const filteringObservers = new WeakSet<MutationObserver>();
interface AncestorVisibilityBaseline {
  visibility: string;
  presentation: string;
  /** The host rendered at the last bind, so `visibility` holds the authored state only. */
  authoredOnly: boolean;
}
/** Hosts that rendered at the last bind, with the visibility their content inherits. */
const renderedHosts = new WeakMap<MutationObserver, { host: Element; hidden: boolean }>();
/** The visibility last seen on an ancestor when it differs from what the host inherited. */
const ancestorVisibilities = new WeakMap<MutationObserver, WeakMap<Element, boolean>>();
/** Readings shared by the observers one mutation delivery reaches before any of them reacts. */
const deliveryStates = new WeakMap<object, Map<Element, AccessibilityElementState>>();
/** Composed-ancestor state and bounded content visibility as of the last bind. */
const ancestorVisibilityBaselines = new WeakMap<MutationObserver, Map<Element, AncestorVisibilityBaseline>>();
interface ContentVisibilityBaseline {
  elements: Map<Element, string>;
  incomplete: boolean;
}
const contentVisibilityBaselines = new WeakMap<MutationObserver, ContentVisibilityBaseline>();

function visibilityKey(element: Element, state = accessibilityElementState(element)): string {
  return [state.subtreeExcluded, state.visibilityHidden, state.display, hasAttributeOf(element, 'open')].join('|');
}

function authoredVisibilityKey(element: Element): string {
  return `${hasAuthoredExclusion(element)}|${hasAttributeOf(element, 'open')}`;
}

function ancestorPresentationKey(element: Element): string {
  const style = (element as HTMLElement).style;
  if (!style?.length) return attributeOf(element, 'class') ?? '';
  const customProperties = Array.from(style).filter((name) => name.startsWith('--')).sort()
    .map((name) => `${name}:${style.getPropertyValue(name)}!${style.getPropertyPriority(name)}`);
  return [attributeOf(element, 'class') ?? '', ...customProperties].join('|');
}

/** `state` reuses a reading the same synchronous bind already took; image-map elements resolve
 *  their own state, since the text walk may have looked their image up under a node budget. */
function ancestorVisibilityBaseline(
  element: Element,
  state: AccessibilityElementState | undefined,
  authoredOnly: boolean,
): AncestorVisibilityBaseline {
  if (authoredOnly) {
    return { visibility: authoredVisibilityKey(element), presentation: ancestorPresentationKey(element), authoredOnly };
  }
  const reusable = state && localNameOf(element) !== 'area' && localNameOf(element) !== 'map';
  return {
    visibility: reusable ? visibilityKey(element, state) : visibilityKey(element),
    presentation: ancestorPresentationKey(element),
    authoredOnly,
  };
}

/**
 * Whether a batch delivered to an observer bound by {@link bindAccessibleTextObserver} can change
 * the accessible text it watches. A content record always can. A record about a composed ancestor
 * -- whose `style` or `class` a positioner rewrites on every scroll, or a scroll lock or overlay
 * stack writes when any modal opens -- matters only when that ancestor's visibility-relevant state
 * differs from the last bind. The first batch always matters; it opts the observer in, so its
 * next bind records the baseline. A callback that gets `false` can skip rebinding and recomputing.
 */
export function accessibleTextRecordsMatter(
  observer: MutationObserver,
  records: readonly MutationRecord[],
): boolean {
  const baseline = ancestorVisibilityBaselines.get(observer);
  if (!filteringObservers.has(observer) || !baseline) {
    filteringObservers.add(observer);
    return true;
  }
  // A batch is delivered synchronously, so one computed-style reading per element answers every
  // record in it: a positioner or scroll lock often rewrites the same ancestor many times a batch.
  // Observers that one delivery reaches share the readings until one of them reacts.
  const delivery = readOnlyDelivery();
  let states = delivery && deliveryStates.get(delivery);
  if (!states) {
    states = new Map<Element, AccessibilityElementState>();
    if (delivery) deliveryStates.set(delivery, states);
  }
  const currentState = (element: Element): AccessibilityElementState => {
    let state = states.get(element);
    if (state === undefined) states.set(element, (state = accessibilityElementState(element)));
    return state;
  };
  const currentKey = (element: Element): string => visibilityKey(element, currentState(element));
  const rendered = renderedHosts.get(observer);
  let hostChecked = false;
  const authoredAncestorChanged = (target: Element, previous: AncestorVisibilityBaseline): boolean => {
    if (authoredVisibilityKey(target) !== previous.visibility) return true;
    if (!hostChecked) {
      hostChecked = true;
      if (!ancestorsAreRendered(rendered!.host) || currentState(rendered!.host).visibilityHidden !== rendered!.hidden) return true;
    }
    // A transition can delay what the host inherits, so the ancestor's own change counts as well.
    const hidden = currentState(target).visibilityHidden;
    let seen = ancestorVisibilities.get(observer);
    if ((seen?.get(target) ?? rendered!.hidden) === hidden) return false;
    if (!seen) ancestorVisibilities.set(observer, (seen = new WeakMap()));
    seen.set(target, hidden);
    return true;
  };
  let contentChecked = false;
  for (const record of records) {
    const target = record.target as Element;
    if (record.type !== 'attributes' || !baseline.has(target)) return true;
    const previous = baseline.get(target)!;
    if (previous.authoredOnly
      ? authoredAncestorChanged(target, previous)
      : currentKey(target) !== previous.visibility) return true;
    const presentation = ancestorPresentationKey(target);
    if (presentation !== previous.presentation) {
      // Selectors and inherited variables can affect a forwarded descendant without changing its
      // ancestor. A complete snapshot can rule out changes to the bounded content's visibility.
      const content = contentVisibilityBaselines.get(observer);
      // A derived hidden wrapper can prevent both traversal and reliable computed styles for its
      // descendants. A presentation change must get a fresh semantic probe in that case.
      if (content?.incomplete) return true;
      // The content snapshot does not change within the batch; one unchanged pass covers it.
      if (!contentChecked) {
        for (const [element, visibility] of content?.elements ?? []) {
          if (currentKey(element) !== visibility) return true;
        }
        contentChecked = true;
      }
      previous.presentation = presentation;
    }
  }
  return false;
}

/** Whether the records only edit or replace text, so that no element or shadow root comes or goes. */
export function onlyTextChanged(records: readonly MutationRecord[]): boolean {
  return records.length > 0 && records.every((record) => record.type === 'characterData' || (record.type === 'childList' &&
    ![...record.addedNodes, ...record.removedNodes].some((node) => nodeTypeOf(node) === 1)));
}

/** Shared ancestor subscriptions owned by an accessible-text controller. */
export interface AccessibleTextAncestors {
  readonly releases: InheritedAttributeRelease[];
  readonly enabled: boolean;
  readonly changed: (records: MutationRecord[]) => void;
}

export function releaseAccessibleTextAncestors(ancestors: AccessibleTextAncestors): void {
  for (const release of ancestors.releases.splice(0)) release();
}

/** Opt-in tracking of `aria-labelledby` targets: their releases and the change callback. */
export interface AccessibleTextReferences {
  readonly releases: Array<() => void>;
  readonly changed: () => void;
  /** The targets observed since the last bind. */
  elements?: ReadonlySet<Element>;
}

export function releaseAccessibleTextReferences(references: AccessibleTextReferences): void {
  for (const release of references.releases.splice(0)) release();
}

/** `idReferenceRecordsMatter()` under the name the label projections use. */
export const labelReferenceRecordsMatter = idReferenceRecordsMatter;

/**
 * Observes a host's label content, assigned nodes, and composed ancestors for accessible text.
 *
 * `extraAttributes` widens the *content-node* filter only (never the ancestor filter, which cannot
 * lend a subtree its own name and only hides or reveals it). A component whose label text is drawn
 * from one specific slot -- `<lr-chip>` and `<lr-tag>` both read the default slot and deliberately
 * exclude the decorative `icon`/`start`/`end` ones -- passes `'slot'`, so a light-DOM child's own
 * slot reassignment is a second, independent trigger alongside the `slotchange` those components
 * also listen for. Components whose accessible text does not depend on slot assignment pass nothing
 * and keep the narrower filter, so widening it here changes nothing for them.
 *
 * `prune` leaves out child nodes of the host that are not part of its text, such as the nested items
 * of a tree item: they are not walked, so their shadow roots, visibility and pending upgrades stay
 * unwatched. Mutations in their light DOM still arrive, as the host's whole subtree is observed. A
 * name that `aria-labelledby` takes from elsewhere can come from such a node, so nothing is left out then.
 */
export function bindAccessibleTextObserver(
  observer: MutationObserver | undefined,
  host: Element,
  extraAttributes: readonly string[] = [],
  upgrades?: CustomElementUpgradeObserver,
  references?: AccessibleTextReferences,
  ancestors?: AccessibleTextAncestors,
  prune?: (child: Node) => boolean,
): void {
  if (!observer) return;
  observer.disconnect();
  if (ancestors) releaseAccessibleTextAncestors(ancestors);
  if (references) releaseAccessibleTextReferences(references);
  observeAccessibleTextNode(observer, host, extraAttributes);
  const baseline = filteringObservers.has(observer) ? new Map<Element, AncestorVisibilityBaseline>() : undefined;
  // Baselines are read after the text walk below, which validates the same composed ancestors and
  // reports each state it reads; reusing those readings halves the computed-style work per bind.
  // Nothing between here and there mutates the DOM, so the readings are the ones taken here.
  const baselineElements: Element[] = [];
  const ancestorElements = new Set<Element>();
  const observeAncestor = (ancestor: Element): void => {
    if (ancestors && !ancestors.enabled) return;
    if (ancestorElements.has(ancestor)) return;
    ancestorElements.add(ancestor);
    if (!ancestors) observer.observe(ancestor, { attributes: true, attributeFilter: ANCESTOR_ATTRIBUTES });
    if (baseline) baselineElements.push(ancestor);
  };
  let ancestor = composedParentElement(host);
  // While the host renders, only authored state and inherited visibility can change what its
  // ancestors expose, so their computed styles are neither read nor compared one by one.
  const hostRendered = baseline !== undefined && ancestorsAreRendered(host);
  const hostAncestors = new Set<Element>();
  while (ancestor && (!ancestors || ancestors.enabled)) {
    hostAncestors.add(ancestor);
    observeAncestor(ancestor);
    ancestor = composedParentElement(ancestor);
  }
  let hasElementChild = false;
  for (let child = host.firstChild; child; child = nextSiblingOf(child)) {
    if (nodeTypeOf(child) === 1) {
      hasElementChild = true;
      break;
    }
  }
  if (hasElementChild) {
    for (const slot of host.querySelectorAll<HTMLSlotElement>('slot')) {
      // An SVG `<slot>` in the light tree has no assignment.
      for (const assigned of flattenedAssignedNodesOf(slot) ?? []) {
        observeAccessibleTextNode(observer, assigned, extraAttributes);
        // A forwarding slot can assign content from outside the host's own subtree. Its composed
        // ancestors can change that content's visibility without mutating the assigned node.
        let ancestor = nodeTypeOf(assigned) === 1
          ? composedParentElement(assigned as Element)
          : parentElementOf(assigned);
        while (ancestor) {
          if (ancestor !== host && !host.contains(ancestor) && getRootNodeOf(ancestor) !== host.shadowRoot) {
            observeAncestor(ancestor);
          }
          ancestor = composedParentElement(ancestor);
        }
      }
    }
  }
  if (ancestors?.enabled) {
    const roots = new Map<Node, Set<Element>>();
    for (const ancestor of ancestorElements) {
      const root = getRootNodeOf(ancestor);
      let elements = roots.get(root); if (!elements) roots.set(root, elements = new Set());
      elements.add(ancestor);
    }
    const Observer = host.ownerDocument.defaultView?.MutationObserver;
    for (const [root, elements] of roots) {
      const release = subscribeInheritedAttributes(root, Observer, {
        attributes: ANCESTOR_ATTRIBUTES,
        changed: records => {
          const relevant = records.filter(record => elements.has(record.target as Element));
          if (!relevant.length || !accessibleTextRecordsMatter(observer, relevant)) return false;
          ancestors.changed(relevant);
          return undefined;
        },
      });
      if (release) ancestors.releases.push(release);
    }
  }
  const pruned = prune && !hasAttributeOf(host, 'aria-labelledby') && !host.querySelector('[aria-labelledby]');
  const content = pruned ? Array.from(host.childNodes).filter(child => !prune(child)) : host.childNodes;
  if (!baseline) {
    // Plain-text light DOM cannot contain nested shadow roots, custom elements, or aria-labelledby
    // references; avoid any computed-style or tree walk on initial mount.
    if (!hasElementChild) return;
    // Before mutation filtering opts into visibility baselines, discover shadow roots, custom
    // elements, and aria-labelledby targets structurally without forcing getComputedStyle().
    const structural = collectStructuralObservationTargets(host, content, upgrades, Boolean(references));
    for (const root of structural.traversedShadowRoots) {
      if (root !== host.shadowRoot) observeAccessibleTextNode(observer, root, extraAttributes);
    }
    if (references) observeAccessibleTextReferences(observer, host, structural, references, extraAttributes);
    return;
  }
  // Walk only consumer content. Entering the owner's own shadow root would observe its rendered
  // labels and feed their updates back into the callback that produced them.
  const contentBaseline: ContentVisibilityBaseline = { elements: new Map(), incomplete: false };
  const observationExclusions = new Map<Element, boolean>();
  const walkStates = new Map<Element, AccessibilityElementState>();
  const result = accessibleTextFromRoots(content, {
    requireRendered: false,
    isSubtreeExcluded: (element, excluded) => observationExclusions.get(element) ?? excluded,
    renderedElement: hostRendered ? host : undefined,
    onElementState: (element, state) => {
      walkStates.set(element, state);
      const ownedWrapper = getRootNodeOf(element) === host.shadowRoot;
      // An owner may suppress duplicate accessibility exposure with an inert/ARIA-hidden wrapper
      // while still deriving its name from these visible descendants. Observe through that fence;
      // consumer-authored fences and actual rendering exclusions keep their normal meaning.
      const excluded = ownedWrapper && state.subtreeExcluded
        ? accessibilityElementState(element, undefined, true).subtreeExcluded
        : state.subtreeExcluded;
      observationExclusions.set(element, excluded);
      contentBaseline.elements.set(element, visibilityKey(element, state));
      // Ancestor validation can encounter the owner's own hidden presentation wrapper even though
      // the walk starts at consumer roots. Do not treat its pruned descendants as fully observed.
      if (excluded && ownedWrapper) {
        contentBaseline.incomplete = true;
      }
    },
    shouldPrune: (element) => {
      upgrades?.observeElement(element);
      return false;
    },
  });
  for (const element of baselineElements) {
    baseline.set(element, ancestorVisibilityBaseline(element, walkStates.get(element), hostRendered && hostAncestors.has(element)));
  }
  if (hostRendered) {
    const state = walkStates.get(host) ?? accessibilityElementState(host);
    renderedHosts.set(observer, { host, hidden: state.visibilityHidden });
  } else renderedHosts.delete(observer);
  ancestorVisibilityBaselines.set(observer, baseline);
  contentBaseline.incomplete ||= result.truncated;
  contentVisibilityBaselines.set(observer, contentBaseline);
  for (const root of result.traversedShadowRoots) {
    if (root !== host.shadowRoot) observeAccessibleTextNode(observer, root, extraAttributes);
  }
  if (references) observeAccessibleTextReferences(observer, host, result, references, extraAttributes);
}

/**
 * Pure structural traversal for initial accessible-text observation: discovers open consumer
 * shadow roots, custom elements pending upgrade, and `aria-labelledby` targets without calling
 * `getComputedStyle()`. Observing a currently-hidden consumer branch is a conservative superset
 * that avoids forced style recalculation on mount and catches later visibility changes.
 */
function collectStructuralObservationTargets(
  host: Element,
  content: ArrayLike<Node>,
  upgrades: CustomElementUpgradeObserver | undefined,
  trackReferences: boolean,
): ComposedAccessibilityTextResult {
  const traversedShadowRoots = new Set<ShadowRoot>();
  const referencedElements = new Set<Element>();
  const labelReferenceIds = new Set<string>();
  const labelReferenceRoots = new Set<Document | ShadowRoot>();
  const visited = new Set<Node>();
  let workUnits = 0;
  const maxNodes = DEFAULT_ACCESSIBILITY_TEXT_MAX_NODES;
  const maxDepth = DEFAULT_ACCESSIBILITY_TEXT_MAX_DEPTH;
  const stack: Array<{ node: Node; depth: number }> = [];
  const pushChildren = (nodes: ArrayLike<Node>, depth: number): void => {
    if (depth > maxDepth) return;
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const child = nodes[index];
      if (child && nodeTypeOf(child) === 1) stack.push({ node: child, depth });
    }
  };
  const addRefRoot = (node: Node): void => {
    const root = getRootNodeOf(node);
    if (root.nodeType === 9 || (root.nodeType === 11 && 'host' in root)) {
      labelReferenceRoots.add(root as Document | ShadowRoot);
    }
  };

  pushChildren(content, 0);
  while (stack.length > 0 && workUnits < maxNodes) {
    const { node, depth } = stack.pop()!;
    if (visited.has(node)) continue;
    visited.add(node);
    workUnits += 1;
    // Only elements are ever queued.
    const element = node as Element;
    if (NON_CONTENT_ELEMENTS.has(localNameOf(element))) continue;
    upgrades?.observeElement(element);
    if (trackReferences) {
      const raw = attributeOf(element, 'aria-labelledby');
      if (raw !== null) {
        addRefRoot(element);
        const root = getRootNodeOf(element) as Document | ShadowRoot;
        const canResolve = typeof root.getElementById === 'function';
        let sawToken = false;
        for (const id of asciiWhitespaceTokens(raw, () => ++workUnits <= maxNodes)) {
          sawToken = true;
          labelReferenceIds.add(id);
          if (workUnits >= maxNodes) break;
          const refTarget = canResolve ? root.getElementById(id) : null;
          if (refTarget) {
            referencedElements.add(refTarget);
            if (!visited.has(refTarget) && depth + 1 <= maxDepth) {
              stack.push({ node: refTarget, depth: depth + 1 });
            }
          }
        }
        if (!sawToken && workUnits < maxNodes) {
          try {
            const ElementCtor = ownerDocumentOf(element)?.defaultView?.Element;
            const descriptor = ElementCtor
              ? Object.getOwnPropertyDescriptor(ElementCtor.prototype, 'ariaLabelledByElements')
              : undefined;
            const reflected = typeof descriptor?.get === 'function'
              ? descriptor.get.call(element) as readonly Element[] | null | undefined
              : undefined;
            if (reflected?.length) {
              for (let index = 0; index < reflected.length && workUnits < maxNodes; index += 1) {
                workUnits += 1;
                const refTarget = reflected[index];
                if (!refTarget || nodeTypeOf(refTarget) !== 1) continue;
                referencedElements.add(refTarget);
                addRefRoot(refTarget);
                if (!visited.has(refTarget) && depth + 1 <= maxDepth) {
                  stack.push({ node: refTarget, depth: depth + 1 });
                }
              }
            }
          } catch {
            // Consumer-overridden reflected getter fails closed.
          }
        }
      }
    }
    if (localNameOf(element) === 'slot') {
      const slot = element as HTMLSlotElement;
      const assigned = typeof slot.assignedNodes === 'function' ? slot.assignedNodes() : [];
      pushChildren(assigned.length > 0 ? assigned : childNodesOf(slot), depth + 1);
      continue;
    }
    const shadow = shadowRootOf(element);
    if (shadow && shadow !== host.shadowRoot) {
      if (shadow.childNodes.length === 0 || depth + 1 <= maxDepth) traversedShadowRoots.add(shadow);
      pushChildren(shadow.childNodes, depth + 1);
      continue;
    }
    pushChildren(childNodesOf(element), depth + 1);
  }

  return {
    labelReferenceRoots,
    labelReferenceIds,
    referencedElements,
    text: '',
    traversedShadowRoots,
    truncated: workUnits >= maxNodes,
    truncationReasons: workUnits >= maxNodes ? ['nodes'] : [],
    visitedNodes: visited.size,
  };
}

/** @internal Tracks the resolved and unresolved labels used by a particular text projection. */
export function observeAccessibleTextReferences(
  observer: AccessibleTextObserveTarget,
  host: Element,
  result: ComposedAccessibilityTextResult,
  references: AccessibleTextReferences,
  extraAttributes: readonly string[] = [],
): void {
  references.elements = result.referencedElements;
  for (const reference of result.referencedElements) observeAccessibleTextNode(observer, reference, extraAttributes);
  if (!result.labelReferenceIds.size) return;
  const Observer = host.ownerDocument.defaultView?.MutationObserver;
  for (const root of result.labelReferenceRoots) {
    const release = subscribeInheritedAttributes(root, Observer, {
      attributes: ['id'],
      childList: true,
      changed: (records) => {
        if (idReferenceRecordsMatter(records, result.labelReferenceIds, result.referencedElements, result.labelReferenceRoots)) references.changed();
      },
    });
    if (release) references.releases.push(release);
  }
}

function isNodeValue(value: unknown): value is Node {
  // `childNodes` is the usual list. The native `nodeType` read throws for it, which is slow.
  try {
    if (value instanceof NodeList) return false;
  } catch {
    // No DOM, or a value that cannot be inspected: the read below decides.
  }
  // A form is iterable, so one that hides its `nodeType` must not pass as a list of nodes.
  return safeNodeType(value) !== undefined;
}

/** How a walk reached a node through an ID reference. A hidden target lends all of its text, its
 *  hidden descendants included. Only a shown target inside the naming boundary shares the
 *  boundary's exemption for a closed popup. */
type Referenced = false | 'external' | 'local' | 'hidden';

type TextWork =
  | { kind: 'text'; value: string }
  | {
      available: boolean;
      depth: number;
      index: number;
      inheritedTextVisible: boolean;
      kind: 'nodes';
      nodes: ArrayLike<Node>;
      referenced: Referenced;
      /** The nodes are ID reference targets, each of which is shown or hidden by itself. */
      targets?: boolean;
    }
  | {
      available: boolean;
      depth: number;
      inheritedTextVisible: boolean;
      kind: 'node';
      node: Node;
      referenced: Referenced;
      workCharged?: boolean;
    };

interface AccessibilityTextContext {
  ancestorBoundary: Element | null;
  elementStates: Map<Element, AccessibilityElementState>;
  onElementState?: (element: Element, state: Readonly<AccessibilityElementState>) => void;
  excludedElements: Map<Element, boolean>;
  /** Cached verdict for {@link isAncestorBoundaryExternallyUnrendered}. Lazily computed since it
   *  costs a native `checkVisibility()` call and does not vary per descendant node. */
  externallyUnrenderedBoundary?: boolean;
  isSubtreeExcluded?: (element: Element, excluded: boolean) => boolean;
  renderedElement?: Element;
  /** Verdicts of {@link ancestorsAreRendered} for elements this walk started from or passed. */
  renderedAncestors: Map<Element, boolean>;
  imageMapImages: Map<Element, HTMLImageElement | null>;
  /** Whether ancestor-inherited state outside the walk must not suppress the content being named.
   *  Mirrors the resolved `ignoreInheritedVisibility`/`skipRootAncestorValidation` option; read by
   *  the bounded external-render check below, which only bypasses `requireRendered` under this. */
  ignoreInheritedVisibility: boolean;
  labelReferenceRoots: Set<Document | ShadowRoot>;
  labelReferenceIds: Set<string>;
  maxCharacters: number;
  maxDepth: number;
  maxNodes: number;
  output: string[];
  outputLength: number;
  reasons: Set<AccessibilityTextTruncationReason>;
  referencedElements: Set<Element>;
  requireRendered: boolean;
  shouldPrune?: (element: Element) => boolean;
  shouldPruneNode?: (node: Node) => boolean;
  stack: TextWork[];
  traversedShadowRoots: Set<ShadowRoot>;
  /** Whether the current root already inherits `visibility: hidden` from outside the walk. Only
   *  ever true under `ignoreInheritedVisibility` (which `skipRootAncestorValidation` implies). */
  visibilityBaselineHidden: boolean;
  visited: Set<Node>;
  visitedNodes: number;
  workUnits: number;
}

function cachedElementState(
  context: AccessibilityTextContext,
  element: Element,
): AccessibilityElementState {
  let state = context.elementStates.get(element);
  if (!state) {
    state = accessibilityElementState(element, cachedImageMapImage(context, element));
    context.elementStates.set(element, state);
    context.onElementState?.(element, state);
  }
  return state;
}

/** The image-map association scan walks the map's whole root, not the content being projected, so
 *  it charges the shared text budget one unit per scan (cached per map, so a map and its areas scan
 *  once) and bounds its own document walk separately. Charging every node of that root would let
 *  an unrelated large document exhaust the content walk before it reaches the map's areas. */
function cachedImageMapImage(context: AccessibilityTextContext, element: Element): HTMLImageElement | null {
  let charged = false;
  let localWork = 0;
  return cachedImageMapImageFor(context.imageMapImages, element, () => {
    if (!charged) {
      charged = true;
      if (!consumeNodeWork(context)) return false;
    }
    if (localWork >= DEFAULT_IMAGE_MAP_LOOKUP_MAX_NODES) return false;
    localWork += 1;
    return true;
  });
}

function cachedSubtreeExcluded(context: AccessibilityTextContext, element: Element): boolean {
  if (context.excludedElements.has(element)) return context.excludedElements.get(element)!;
  const ordinary = cachedElementState(context, element).subtreeExcluded;
  const excluded = context.isSubtreeExcluded ? context.isSubtreeExcluded(element, ordinary) : ordinary;
  context.excludedElements.set(element, excluded);
  return excluded;
}

function addLabelReferenceRoot(context: AccessibilityTextContext, node: Node): void {
  const root = getRootNodeOf(node);
  if (root.nodeType === 9 || (root.nodeType === 11 && 'host' in root)) {
    context.labelReferenceRoots.add(root as Document | ShadowRoot);
  }
}

function appendBoundedText(context: AccessibilityTextContext, value: string): void {
  if (value === '') return;
  if (context.outputLength >= context.maxCharacters) {
    context.reasons.add('characters');
    context.stack.length = 0;
    return;
  }
  const remaining = context.maxCharacters - context.outputLength;
  if (value.length > remaining) {
    context.output.push(value.slice(0, remaining));
    context.outputLength += remaining;
    context.reasons.add('characters');
    context.stack.length = 0;
    return;
  }
  context.output.push(value);
  context.outputLength += value.length;
}

interface ComposedAncestorState {
  available: boolean;
  inheritedTextVisible: boolean;
  reachedBoundary?: boolean;
}

function composedParentOfNode(node: Node): Element | null {
  if (nodeTypeOf(node) === 1) return composedParentElement(node as Element);
  if (isShadowRoot(node)) return node.host;
  const assigned = assignedSlotOf(node);
  if (assigned) return assigned;
  const parent = parentNodeOf(node);
  if (parent && nodeTypeOf(parent) === 1) return parent as Element;
  return isShadowRoot(parent) ? parent.host : null;
}

function provesAncestorsRendered(context: AccessibilityTextContext, element: Element): boolean {
  if (context.renderedElement) return element === context.renderedElement;
  // A bounded walk is short, and a caller that watches or replaces states needs each of them.
  if (context.ancestorBoundary || context.onElementState || context.isSubtreeExcluded) return false;
  let rendered = context.renderedAncestors.get(element);
  if (rendered === undefined) context.renderedAncestors.set(element, (rendered = ancestorsAreRendered(element)));
  return rendered;
}

function composedAncestorState(
  context: AccessibilityTextContext,
  node: Node,
): ComposedAncestorState {
  let ancestor = composedParentOfNode(node);
  let branch: Element | null = nodeTypeOf(node) === 1 ? node as Element : ancestor;
  let depth = 0;
  let inheritedTextVisible = true;
  // Elements resolve their own computed visibility (which inherits CSS `visibility`), so only
  // non-element roots need the nearest ancestor's computed style for `inheritedTextVisible`.
  let needsInheritedVisibility = nodeTypeOf(node) !== 1;
  let rendered = !needsInheritedVisibility && provesAncestorsRendered(context, node as Element);
  while (ancestor) {
    if (!consumeNodeWork(context)) return { available: false, inheritedTextVisible };
    let excluded: boolean;
    if (rendered && !needsInheritedVisibility) excluded = hasAuthoredExclusion(ancestor);
    else {
      if (needsInheritedVisibility) inheritedTextVisible = !cachedElementState(context, ancestor).visibilityHidden;
      excluded = cachedSubtreeExcluded(context, ancestor);
      rendered ||= !excluded && provesAncestorsRendered(context, ancestor);
      needsInheritedVisibility = false;
    }
    if (excluded || isClosedDetailsBranchBounded(ancestor, branch, () => consumeNodeWork(context))) {
      return { available: false, inheritedTextVisible };
    }
    if (ancestor === context.ancestorBoundary) return { available: true, inheritedTextVisible, reachedBoundary: true };
    depth += 1;
    if (depth > context.maxDepth) {
      context.reasons.add('ancestors');
      return { available: false, inheritedTextVisible };
    }
    branch = ancestor;
    ancestor = composedParentElement(ancestor);
  }
  return { available: true, inheritedTextVisible };
}

/** The visibility a root inherits from its composed parent, before the walk considers the root's
 *  own state. Used only to decide whether a descendant's `visibility: hidden` is its own or merely
 *  inherited from a hidden container. This reads one already-cached ancestor's computed style
 *  rather than traversing, so it deliberately does not spend node budget: charging it would take a
 *  unit away from the walk itself and shorten every bounded projection by one node. */
function inheritedVisibilityHidden(
  context: AccessibilityTextContext,
  node: Node,
): boolean {
  const ancestor = composedParentOfNode(node);
  if (!ancestor) return false;
  return cachedElementState(context, ancestor).visibilityHidden;
}

function scheduleNode(
  context: AccessibilityTextContext,
  node: Node,
  depth: number,
  inheritedTextVisible: boolean,
  referenced: Referenced,
  available: boolean,
  workCharged = false,
): boolean {
  if (depth > context.maxDepth) {
    context.reasons.add('depth');
    return false;
  }
  context.stack.push({
    available,
    depth,
    inheritedTextVisible,
    kind: 'node',
    node,
    referenced,
    workCharged,
  });
  return true;
}

function scheduleNodeList(
  context: AccessibilityTextContext,
  nodes: ArrayLike<Node>,
  depth: number,
  inheritedTextVisible: boolean,
  referenced: Referenced,
  available: boolean,
): void {
  if (nodes.length === 0) return;
  if (depth > context.maxDepth) {
    context.reasons.add('depth');
    return;
  }
  // A lazy sibling cursor preserves composed pre-order under a tight budget. Eagerly reserving one
  // node for every sibling can otherwise starve the first sibling's text descendants and return an
  // empty/non-prefix projection from a wide label.
  context.stack.push({
    available,
    depth,
    index: 0,
    inheritedTextVisible,
    kind: 'nodes',
    nodes,
    referenced,
  });
}

function scheduleRenderedChildNodes(
  context: AccessibilityTextContext,
  element: Element,
  depth: number,
  inheritedTextVisible: boolean,
  referenced: Referenced,
  available: boolean,
): void {
  if (localNameOf(element) === 'slot') {
    const slot = element as HTMLSlotElement;
    if (context.workUnits >= context.maxNodes) {
      const root = getRootNodeOf(slot);
      if (childNodesOf(slot).length > 0 || (isShadowRoot(root) && childNodesOf(root.host).length > 0)) context.reasons.add('nodes');
      return;
    }
    // Asked of the slot: a node does not name its slot when that is in a closed root.
    const assigned = typeof slot.assignedNodes === 'function' ? slot.assignedNodes() : [];
    scheduleNodeList(
      context,
      assigned.length > 0 ? assigned : childNodesOf(slot),
      depth,
      inheritedTextVisible,
      referenced,
      available,
    );
    return;
  }
  if (localNameOf(element) === 'details' && !hasAttributeOf(element, 'open')) {
    for (const child of childrenOf(element)) {
      if (!consumeNodeWork(context)) return;
      if (localNameOf(child) === 'summary') {
        scheduleNode(
          context,
          child,
          depth,
          inheritedTextVisible,
          referenced,
          available,
          true,
        );
        return;
      }
    }
    return;
  }
  const shadowRoot = shadowRootOf(element);
  const childNodes = shadowRoot?.childNodes ?? childNodesOf(element);
  // Empty open roots still need observation so later inserted accessible text is detected. A
  // non-empty root beyond the depth ceiling was not entered and must not broaden observation.
  if (shadowRoot && (childNodes.length === 0 || depth <= context.maxDepth)) {
    context.traversedShadowRoots.add(shadowRoot);
  }
  scheduleNodeList(
    context,
    childNodes,
    depth,
    inheritedTextVisible,
    referenced,
    available,
  );
}

interface LabelledByResult {
  authoritative: boolean;
  elements: Element[];
}

function labelledByElements(
  context: AccessibilityTextContext,
  element: Element,
): LabelledByResult {
  const value = attributeOf(element, 'aria-labelledby');
  if (value === null) return { authoritative: false, elements: [] };
  addLabelReferenceRoot(context, element);
  const root = getRootNodeOf(element) as Document | ShadowRoot;
  const canResolveSerialized = typeof root.getElementById === 'function';

  const serializedReferences: Element[] = [];
  let sawSerializedToken = false;
  for (const id of asciiWhitespaceTokens(value, () => consumeNodeWork(context))) {
    sawSerializedToken = true;
    context.labelReferenceIds.add(id);
    if (!consumeNodeWork(context)) return { authoritative: true, elements: serializedReferences };
    const reference = canResolveSerialized ? root.getElementById(id) : null;
    if (reference) serializedReferences.push(reference);
  }
  // A non-empty serialized relationship is resolved token-by-token so the browser's reflected
  // getter cannot first allocate every referenced element outside the caller's remaining budget.
  if (sawSerializedToken) {
    return { authoritative: serializedReferences.length > 0, elements: serializedReferences };
  }

  // An assigned element-reference relationship serializes as an empty attribute. Do not invoke its
  // potentially materializing getter after the caller has exhausted the shared work ceiling.
  if (context.workUnits >= context.maxNodes || !consumeNodeWork(context)) {
    context.reasons.add('nodes');
    return { authoritative: true, elements: [] };
  }
  // Leave at least one unit for the first returned relationship before invoking a getter whose
  // native FrozenArray result is necessarily created as one value.
  if (context.workUnits >= context.maxNodes) {
    context.reasons.add('nodes');
    return { authoritative: true, elements: [] };
  }
  try {
    const ElementConstructor = ownerDocumentOf(element)?.defaultView?.Element;
    const descriptor = ElementConstructor
      ? Object.getOwnPropertyDescriptor(ElementConstructor.prototype, 'ariaLabelledByElements')
      : undefined;
    const reflected = typeof descriptor?.get === 'function'
      ? descriptor.get.call(element) as readonly Element[] | null | undefined
      : undefined;
    if (reflected?.length) {
      const result: Element[] = [];
      for (let index = 0; index < reflected.length; index += 1) {
        if (!consumeNodeWork(context)) break;
        const reference = reflected[index];
        if (!reference || nodeTypeOf(reference) !== 1) continue;
        result.push(reference);
        addLabelReferenceRoot(context, reference);
      }
      return { authoritative: true, elements: result };
    }
  } catch {
    // An overridden reflected getter is consumer code. An empty serialized relationship has no
    // usable fallback references.
  }
  return { authoritative: false, elements: [] };
}

/** Matches every settled-closed-collapse marker Lyra's own overlay/menu surfaces use: the public
 *  `[part~="popup"]` popover/tooltip/dropdown/popup panel, and `<lr-menu>`'s private
 *  `.submenu-surface` (menu.class.ts/menu.styles.ts), which is the same "own floating surface"
 *  concept but deliberately carries no public part of its own. Both pair with `[hidden]` to
 *  `display: none` once their exit transition has fully settled. */
const OWNED_CLOSED_POPUP_SELECTOR = '[part~="popup"], .submenu-surface';

/**
 * Whether some composed ancestor above `node` is one of Lyra's own settled-closed overlay popups
 * -- see {@link OWNED_CLOSED_POPUP_SELECTOR}. Scoping to those precise markers means an author's
 * own `hidden`/`display: none` ancestor is never treated as "just" a collapsed popup: only the
 * framework's own closed-panel optimization is. Unbounded, like the ancestor walks
 * `bindAccessibleTextObserver` already performs: the owning popup can sit arbitrarily many
 * composed ancestors above a light-DOM item projected several components up (e.g. a dropdown item
 * relative to its owning `<lr-dropdown>`'s shadow-DOM popup, or a nested `<lr-menu-item>` relative
 * to its owning `<lr-menu>`'s private submenu surface).
 */
function hasOwnedClosedPopupAncestor(node: Element): boolean {
  let current = composedParentElement(node);
  while (current) {
    if ((current as HTMLElement).hidden && matchesOf(current, OWNED_CLOSED_POPUP_SELECTOR)) return true;
    current = composedParentElement(current);
  }
  return false;
}

/**
 * Whether `context.ancestorBoundary` (when set) is itself unrendered purely because it sits
 * inside one of Lyra's own settled-closed overlay popups. `checkVisibility()` walks the *whole*
 * real ancestor chain with no boundary concept of its own, so it fails for every descendant of a
 * closed popup even once the bounded ancestor walk above has already proven nothing WITHIN the
 * boundary excludes the content. Requiring {@link hasOwnedClosedPopupAncestor} (rather than
 * trusting any unexplained `checkVisibility()` failure) keeps a genuine author `hidden`/
 * `display: none` ancestor fully exclusionary -- only the framework's own closed-panel
 * optimization is bypassed. Also requires the boundary to pass its own local exclusion check (own
 * `hidden`/`inert`/`aria-hidden`/`display: none`/`content-visibility: hidden`); a boundary that
 * fails on its own merits is not "externally" unrendered. Cached on the context because it does
 * not vary per descendant node.
 */
function isAncestorBoundaryExternallyUnrendered(context: AccessibilityTextContext): boolean {
  if (context.externallyUnrenderedBoundary !== undefined) return context.externallyUnrenderedBoundary;
  const boundary = context.ancestorBoundary;
  let result = false;
  if (boundary && !cachedSubtreeExcluded(context, boundary)) {
    const candidate = boundary as Element & {
      checkVisibility?: (options?: { contentVisibilityAuto?: boolean }) => boolean;
    };
    if (typeof candidate.checkVisibility === 'function') {
      try {
        result = !candidate.checkVisibility({ contentVisibilityAuto: true }) && hasOwnedClosedPopupAncestor(boundary);
      } catch {
        result = false;
      }
    }
  }
  context.externallyUnrenderedBoundary = result;
  return result;
}

function isRenderedAccessibilityBranch(
  context: AccessibilityTextContext,
  element: Element,
  display: string | undefined,
  referenced: Referenced,
): boolean {
  const imageMapImage = cachedImageMapImage(context, element);
  if (imageMapImage) {
    return isRenderedAccessibilityBranch(
      context,
      imageMapImage,
      cachedElementState(context, imageMapImage).display,
      referenced,
    );
  }
  if (!isConnectedOf(element) || display === 'contents') return true;
  const candidate = element as Element & {
    checkVisibility?: (options?: { contentVisibilityAuto?: boolean }) => boolean;
  };
  if (typeof candidate.checkVisibility !== 'function') return true;
  try {
    if (candidate.checkVisibility({ contentVisibilityAuto: true })) return true;
    // A row's name comes from its own content, not from whether an outer overlay happens to be
    // open right now (the same contract `ignoreInheritedVisibility` already states for
    // `visibility: hidden`). Extend it to a closed popup's `display: none`: a native check that
    // fails only because of the boundary's own external ancestry is not a locally unrendered
    // branch.
    return referenced !== 'external' && context.ignoreInheritedVisibility && isAncestorBoundaryExternallyUnrendered(context);
  } catch {
    return false;
  }
}

function referenceKind(context: AccessibilityTextContext, target: Element): Referenced {
  if (cachedSubtreeExcluded(context, target)) return 'hidden';
  const ancestors = target === context.ancestorBoundary
    ? { available: true, reachedBoundary: true }
    : composedAncestorState(context, target);
  if (!ancestors.available) return 'hidden';
  const state = cachedElementState(context, target);
  const kind = ancestors.reachedBoundary ? 'local' : 'external';
  if (state.visibilityHidden && !(kind === 'local' && context.visibilityBaselineHidden)) return 'hidden';
  return context.requireRendered && !isRenderedAccessibilityBranch(context, target, state.display, kind) ? 'hidden' : kind;
}

function processAccessibilityTextWork(context: AccessibilityTextContext): void {
  while (context.stack.length > 0) {
    const work = context.stack.pop()!;
    if (work.kind === 'text') {
      appendBoundedText(context, work.value);
      continue;
    }
    if (work.kind === 'nodes') {
      if (work.index >= work.nodes.length) continue;
      const node = work.nodes[work.index];
      if (!node) continue;
      context.stack.push({ ...work, index: work.index + 1 });
      scheduleNode(
        context,
        node,
        work.depth,
        work.inheritedTextVisible,
        work.targets ? referenceKind(context, node as Element) : work.referenced,
        work.available,
      );
      const previous = work.nodes[work.index - 1];
      if (previous && !continuesTextRun(previous, node)) context.stack.push({ kind: 'text', value: ' ' });
      continue;
    }
    if (context.visited.has(work.node)) continue;
    if (!work.workCharged && !consumeNodeWork(context)) {
      context.stack.length = 0;
      break;
    }
    context.visited.add(work.node);
    context.visitedNodes += 1;
    if (!work.referenced && context.shouldPruneNode?.(work.node)) continue;

    if (nodeTypeOf(work.node) === 3) {
      if (work.referenced === 'hidden' || (work.available && work.inheritedTextVisible)) {
        appendBoundedText(context, textDataOf(work.node));
      }
      continue;
    }
    if (nodeTypeOf(work.node) === 11) {
      if (work.referenced !== 'hidden' && !work.available) continue;
      if ('host' in work.node) context.traversedShadowRoots.add(work.node as ShadowRoot);
      scheduleNodeList(
        context,
        childNodesOf(work.node),
        work.depth + 1,
        work.inheritedTextVisible,
        work.referenced,
        work.available,
      );
      continue;
    }
    if (nodeTypeOf(work.node) !== 1) continue;

    const element = work.node as Element;
    if (NON_CONTENT_ELEMENTS.has(localNameOf(element)) || context.shouldPrune?.(element)) continue;
    const state = cachedElementState(context, element);
    const excluded = cachedSubtreeExcluded(context, element);
    const hiddenTarget = work.referenced === 'hidden';
    const available = hiddenTarget || (work.available && !excluded);
    if (!available) continue;
    if (
      !hiddenTarget &&
      context.requireRendered &&
      !isRenderedAccessibilityBranch(context, element, state.display, work.referenced)
    ) continue;
    const ownTextVisible =
      hiddenTarget || !state.visibilityHidden || (work.referenced !== 'external' && context.visibilityBaselineHidden);

    const labelledBy = ownTextVisible
      ? labelledByElements(context, element)
      : { authoritative: false, elements: [] };
    if (labelledBy.elements.length > 0) {
      for (const reference of labelledBy.elements) context.referencedElements.add(reference);
      if (work.depth + 1 > context.maxDepth) context.reasons.add('depth');
      else {
        context.stack.push({
          available: true, depth: work.depth + 1, index: 0, inheritedTextVisible: true, kind: 'nodes',
          nodes: labelledBy.elements, referenced: false, targets: true,
        });
      }
      continue;
    }
    if (labelledBy.authoritative) continue;

    const ariaLabel = ownTextVisible ? attributeOf(element, 'aria-label') : null;
    if (ariaLabel?.trim()) {
      appendBoundedText(context, ariaLabel.trim());
      continue;
    }
    if (ownTextVisible && (localNameOf(element) === 'img' || localNameOf(element) === 'area')) {
      const alt = attributeOf(element, 'alt');
      if (alt?.trim()) {
        appendBoundedText(context, alt.trim());
        continue;
      }
    }

    scheduleRenderedChildNodes(
      context,
      element,
      work.depth + 1,
      ownTextVisible,
      work.referenced,
      available,
    );
  }
}

function normalizedTextOptions(
  options: boolean | ComposedAccessibilityTextOptions | undefined,
): Required<Pick<ComposedAccessibilityTextOptions, 'inheritedTextVisible' | 'maxCharacters' | 'maxDepth' | 'maxNodes'>> &
  Omit<ComposedAccessibilityTextOptions, 'inheritedTextVisible' | 'maxCharacters' | 'maxDepth' | 'maxNodes'> {
  const resolved = typeof options === 'boolean' ? { inheritedTextVisible: options } : options ?? {};
  return {
    ...resolved,
    inheritedTextVisible: resolved.inheritedTextVisible ?? true,
    maxCharacters: finiteTextLimit(resolved.maxCharacters, DEFAULT_ACCESSIBILITY_TEXT_MAX_CHARACTERS),
    maxDepth: finiteTextLimit(resolved.maxDepth, DEFAULT_ACCESSIBILITY_TEXT_MAX_DEPTH),
    maxNodes: finiteTextLimit(resolved.maxNodes, DEFAULT_ACCESSIBILITY_TEXT_MAX_NODES),
  };
}

/**
 * Whether two neighbouring nodes are one run of text that a template split: a template literal
 * renders `${number}. ${title}` as sibling text nodes with comment markers between them, and a
 * separator there would put a space into the name that the page does not show.
 */
export function continuesTextRun(previous: Node, next: Node): boolean {
  if (nodeTypeOf(previous) === 1 || nodeTypeOf(next) === 1) return false;
  let node = nextSiblingOf(previous);
  while (node && node !== next && nodeTypeOf(node) === 8) node = nextSiblingOf(node);
  return node === next;
}

/**
 * Iteratively extracts a bounded accessible name/text projection through slots and open shadow
 * roots. The result reports every ceiling it reached so authoritative-name, announcement and
 * typeahead consumers can degrade deliberately instead of treating a silent prefix as complete.
 */
export function composedAccessibilityTextResult(
  input: Node | Iterable<Node>,
  options?: boolean | ComposedAccessibilityTextOptions,
): ComposedAccessibilityTextResult {
  return accessibleTextFromRoots(isNodeValue(input) ? [input] : input, options);
}

// The observer already has a list. Testing a NodeList with the native nodeType getter throws.
function accessibleTextFromRoots(
  roots: Iterable<Node>,
  options?: boolean | ComposedAccessibilityTextOptions,
): ComposedAccessibilityTextResult {
  const resolved = normalizedTextOptions(options);
  const context: AccessibilityTextContext = {
    ancestorBoundary: resolved.ancestorBoundary ?? null,
    elementStates: new Map<Element, AccessibilityElementState>(),
    excludedElements: new Map<Element, boolean>(),
    imageMapImages: new Map<Element, HTMLImageElement | null>(),
    isSubtreeExcluded: resolved.isSubtreeExcluded,
    renderedElement: resolved.renderedElement,
    renderedAncestors: new Map<Element, boolean>(),
    onElementState: resolved.onElementState,
    // Skipping ancestor validation outright cannot honor ancestor-inherited visibility either.
    ignoreInheritedVisibility:
      resolved.skipRootAncestorValidation === true || resolved.ignoreInheritedVisibility === true,
    labelReferenceRoots: new Set<Document | ShadowRoot>(),
    labelReferenceIds: new Set<string>(),
    maxCharacters: resolved.maxCharacters,
    maxDepth: resolved.maxDepth,
    maxNodes: resolved.maxNodes,
    output: [],
    outputLength: 0,
    reasons: new Set<AccessibilityTextTruncationReason>(),
    referencedElements: new Set<Element>(),
    requireRendered: resolved.requireRendered !== false,
    shouldPrune: resolved.shouldPrune,
    shouldPruneNode: resolved.shouldPruneNode,
    stack: [],
    traversedShadowRoots: new Set<ShadowRoot>(),
    visibilityBaselineHidden: false,
    visited: new Set<Node>(),
    visitedNodes: 0,
    workUnits: 0,
  };

  if (context.maxNodes === 0) {
    context.reasons.add('nodes');
    return {
      labelReferenceRoots: context.labelReferenceRoots,
      labelReferenceIds: context.labelReferenceIds,
      referencedElements: context.referencedElements,
      text: '',
      traversedShadowRoots: context.traversedShadowRoots,
      truncated: true,
      truncationReasons: [...context.reasons],
      visitedNodes: 0,
    };
  }

  let previousRoot: Node | undefined;
  for (const root of roots) {
    if (!isNodeValue(root)) continue;
    if (context.workUnits >= context.maxNodes) {
      context.reasons.add('nodes');
      break;
    }
    if (previousRoot && !continuesTextRun(previousRoot, root)) appendBoundedText(context, ' ');
    if (context.reasons.has('characters')) break;
    const validated = resolved.skipRootAncestorValidation
      ? { available: true, inheritedTextVisible: true }
      : composedAncestorState(context, root);
    context.visibilityBaselineHidden =
      // With ancestor validation skipped, text and comment roots already start visible and
      // have no descendant visibility to normalize. Otherwise a text root can inherit a
      // hidden state from validation and still needs that state normalized for stable names.
      (nodeTypeOf(root) === 1 || isShadowRoot(root) || !resolved.skipRootAncestorValidation) &&
      context.ignoreInheritedVisibility && inheritedVisibilityHidden(context, root);
    const ancestorState = context.visibilityBaselineHidden
      ? { available: validated.available, inheritedTextVisible: true }
      : validated;
    scheduleNode(
      context,
      root,
      0,
      resolved.inheritedTextVisible && ancestorState.inheritedTextVisible,
      resolved.referencedRoots === true && (!validated.available || (nodeTypeOf(root) === 1 &&
        (cachedSubtreeExcluded(context, root as Element) || cachedElementState(context, root as Element).visibilityHidden)))
        ? 'hidden' : false,
      ancestorState.available,
    );
    processAccessibilityTextWork(context);
    previousRoot = root;
    if (context.reasons.has('characters')) break;
    if (context.reasons.has('nodes') && context.workUnits >= context.maxNodes) break;
  }

  return {
    labelReferenceRoots: context.labelReferenceRoots,
    labelReferenceIds: context.labelReferenceIds,
    referencedElements: context.referencedElements,
    text: context.output.join(''),
    traversedShadowRoots: context.traversedShadowRoots,
    truncated: context.reasons.size > 0,
    truncationReasons: [...context.reasons],
    visitedNodes: context.visitedNodes,
  };
}

export function composedAccessibilityText(
  input: Node | Iterable<Node>,
  options?: boolean | ComposedAccessibilityTextOptions,
): string {
  return composedAccessibilityTextResult(input, options).text;
}
