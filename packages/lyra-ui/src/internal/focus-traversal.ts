import { composedParentElement } from './active-element.js';
import { assignedSlotOf } from './composed-tree.js';
import { consumeBoundedNodeWork as consumeFocusWork, isHtmlElement, isShadowRootNode } from './dom-guards.js';
import { isNativeAction } from './focus-candidates.js';
import {
  attributeOf,
  childrenOf,
  hasAttributeOf,
  localNameOf,
  matchesOf,
  nodeTypeOf,
  ownerDocumentOf,
  parentElementOf,
  shadowRootOf,
} from './safe-dom-read.js';
import { isActionableElement } from './actionable-element.js';
import {
  DEFAULT_FOCUS_MAX_DEPTH,
  cachedRenderedElementState,
  composedAncestorsAvailable,
  composedContains,
  createFocusTraversalContext,
  isBrowserFocusElement,
  isRenderedFocusCandidate,
  type BrowserFocusElement,
  type ComposedFocusCollectionOptions,
  type ComposedFocusMode,
  type FocusTraversalContext,
  type FocusTraversalTruncationReason,
  type RenderedElementState,
} from './focus-navigation.js';

export interface ComposedFocusCollectionResult {
  elements: HTMLElement[];
  truncated: boolean;
  truncationReasons: readonly FocusTraversalTruncationReason[];
  visitedElements: number;
}

interface ElementWork {
  ancestorsAvailable: boolean;
  depth: number;
  element: Element;
  kind: 'element';
  scope: NavigationScope;
  workCharged?: boolean;
}

interface ElementChildrenWork {
  ancestorsAvailable: boolean;
  children: ArrayLike<Element>;
  depth: number;
  index: number;
  kind: 'children';
  scope: NavigationScope;
}

interface SlotChildrenWork {
  ancestorsAvailable: boolean;
  candidates: ArrayLike<Node>;
  depth: number;
  fallback: HTMLCollection;
  foundAssigned: boolean;
  index: number;
  kind: 'slot';
  scope: NavigationScope;
  slot: HTMLSlotElement;
}

type ElementTraversalWork = ElementWork | ElementChildrenWork | SlotChildrenWork;

interface NavigationScopeEntry {
  childScope?: NavigationScope;
  delegatesFocus?: boolean;
  order: number;
  suppressSequentialDescendants?: boolean;
  target?: BrowserFocusElement;
}

interface NavigationScope {
  entries: NavigationScopeEntry[];
  nextOrder: number;
}

interface ElementTraversalResult {
  elements: Element[];
  navigationScope: NavigationScope;
  reasons: Set<FocusTraversalTruncationReason>;
  visitedElements: number;
}

/** The focus target just after `owner`'s composed subtree (else just before it), or null. Walks the document. */
export function nearestExternalFocusTarget(owner: Element): HTMLElement | null {
  const targets = collectComposedFocusTargets(owner.ownerDocument.documentElement, {
    mode: 'programmatic',
  }).elements;
  const owned = targets
    .map((target, index) => (composedContains(owner, target) ? index : -1))
    .filter((index) => index >= 0);
  if (owned.length === 0) return null;
  const first = owned[0]!;
  const last = owned[owned.length - 1]!;
  return targets.slice(last + 1).find((target) => !composedContains(owner, target))
    ?? targets.slice(0, first).reverse().find((target) => !composedContains(owner, target))
    ?? null;
}

function traverseComposedElements(
  root: Element | ShadowRoot,
  options: ComposedFocusCollectionOptions,
  include: (
    element: Element,
    available: boolean,
    state: RenderedElementState,
    context: FocusTraversalContext,
  ) => boolean,
  stopAfterFirst = false,
  authoredOnly = false,
): ElementTraversalResult {
  const context = createFocusTraversalContext(options, authoredOnly);
  const { maxDepth, maxNodes } = context;
  const elements: Element[] = [];
  const stack: ElementTraversalWork[] = [];
  const visited = new Set<Element>();
  const navigationScope: NavigationScope = { entries: [], nextOrder: 0 };

  if (maxNodes === 0) {
    context.reasons.add('nodes');
    return {
      elements,
      navigationScope,
      reasons: context.reasons,
      visitedElements: 0,
    };
  }

  const schedule = (
    element: Element,
    depth: number,
    ancestorsAvailable: boolean,
    scope: NavigationScope,
    workCharged = false,
  ): void => {
    if (depth > maxDepth) {
      context.reasons.add('depth');
      return;
    }
    stack.push({ ancestorsAvailable, depth, element, kind: 'element', scope, workCharged });
  };

  const scheduleChildren = (
    children: ArrayLike<Element>,
    depth: number,
    ancestorsAvailable: boolean,
    scope: NavigationScope,
  ): void => {
    if (children.length === 0) return;
    if (depth > maxDepth) {
      context.reasons.add('depth');
      return;
    }
    // Keep only one sibling cursor on the work stack. This preserves composed pre-order under a
    // tight node ceiling without eagerly allocating or reserving the whole budget for a wide list.
    stack.push({ ancestorsAvailable, children, depth, index: 0, kind: 'children', scope });
  };

  const scheduleSlotChildren = (
    slot: HTMLSlotElement,
    depth: number,
    ancestorsAvailable: boolean,
    scope: NavigationScope,
  ): void => {
    if (depth > maxDepth) {
      context.reasons.add('depth');
      return;
    }
    const slotRoot = slot.getRootNode();
    const candidates = slotRoot.nodeType === 11 && 'host' in slotRoot
      ? (slotRoot as ShadowRoot).host.childNodes
      : [];
    stack.push({
      ancestorsAvailable,
      candidates,
      depth,
      fallback: slot.children,
      foundAssigned: false,
      index: 0,
      kind: 'slot',
      scope,
      slot,
    });
  };

  const scheduleComposedChildren = (
    element: Element,
    depth: number,
    ancestorsAvailable: boolean,
    scope: NavigationScope,
  ): void => {
    if (localNameOf(element) === 'slot' && isHtmlElement(element)) {
      scheduleSlotChildren(element as HTMLSlotElement, depth, ancestorsAvailable, scope);
      return;
    }
    if (localNameOf(element) === 'details' && !hasAttributeOf(element, 'open')) {
      for (const child of childrenOf(element)) {
        if (!consumeFocusWork(context)) return;
        if (localNameOf(child) === 'summary') {
          schedule(child, depth, ancestorsAvailable, scope, true);
          return;
        }
      }
      return;
    }
    scheduleChildren(shadowRootOf(element)?.children ?? childrenOf(element), depth, ancestorsAvailable, scope);
  };

  if (isShadowRootNode(root)) {
    const shadowRoot = root;
    const ancestorsAvailable = options.skipRootAncestorValidation ||
      composedAncestorsAvailable(shadowRoot.host, context);
    const hostStateAvailable = consumeFocusWork(context) &&
      !cachedRenderedElementState(context, shadowRoot.host).subtreeUnavailable;
    scheduleChildren(shadowRoot.children, 0, ancestorsAvailable && hostStateAvailable, navigationScope);
  } else if (options.includeRoot === false) {
    const ancestorsAvailable = options.skipRootAncestorValidation ||
      composedAncestorsAvailable(root, context);
    const ownAvailable = consumeFocusWork(context) &&
      !cachedRenderedElementState(context, root).subtreeUnavailable;
    scheduleComposedChildren(root, 0, ancestorsAvailable && ownAvailable, navigationScope);
  } else {
    const ancestorsAvailable = options.skipRootAncestorValidation ||
      composedAncestorsAvailable(root, context);
    schedule(root, 0, ancestorsAvailable, navigationScope);
  }

  while (stack.length > 0) {
    const work = stack.pop()!;
    if (work.kind === 'slot') {
      if (work.index >= work.candidates.length) {
        if (!work.foundAssigned) {
          scheduleChildren(work.fallback, work.depth, work.ancestorsAvailable, work.scope);
        }
        continue;
      }
      if (!consumeFocusWork(context)) {
        stack.length = 0;
        break;
      }
      const node = work.candidates[work.index];
      const assigned = Boolean(
        node && assignedSlotOf(node) === work.slot,
      );
      stack.push({
        ...work,
        foundAssigned: work.foundAssigned || assigned,
        index: work.index + 1,
      });
      if (node && assigned && nodeTypeOf(node) === 1) {
        schedule(node as Element, work.depth, work.ancestorsAvailable, work.scope, true);
      }
      continue;
    }
    if (work.kind === 'children') {
      if (work.index >= work.children.length) continue;
      const element = work.children[work.index];
      stack.push({ ...work, index: work.index + 1 });
      if (element) schedule(element, work.depth, work.ancestorsAvailable, work.scope);
      continue;
    }
    if (visited.has(work.element)) continue;
    if (!work.workCharged && !consumeFocusWork(context)) {
      stack.length = 0;
      break;
    }
    visited.add(work.element);
    const state = cachedRenderedElementState(context, work.element);
    const available = work.ancestorsAvailable && !state.subtreeUnavailable;
    const included = include(work.element, available, state, context);
    if (included) {
      elements.push(work.element);
      if (stopAfterFirst && !shadowRootOf(work.element)?.delegatesFocus) break;
    }
    if (!available) continue;

    const childScopeOwner = shadowRootOf(work.element) ||
      (localNameOf(work.element) === 'slot' && isHtmlElement(work.element));
    if (childScopeOwner) {
      const childScope: NavigationScope = { entries: [], nextOrder: 0 };
      work.scope.entries.push({
        childScope,
        delegatesFocus: Boolean(shadowRootOf(work.element)?.delegatesFocus),
        order: work.scope.nextOrder++,
        suppressSequentialDescendants:
          hasAttributeOf(work.element, 'tabindex') && (work.element as HTMLElement | SVGElement).tabIndex < 0,
        target: included && isBrowserFocusElement(work.element) ? work.element : undefined,
      });
      scheduleComposedChildren(work.element, work.depth + 1, true, childScope);
      continue;
    }
    if (included && isBrowserFocusElement(work.element)) {
      work.scope.entries.push({
        order: work.scope.nextOrder++,
        target: work.element,
      });
    }
    scheduleComposedChildren(work.element, work.depth + 1, true, work.scope);
  }

  return {
    elements,
    navigationScope,
    reasons: context.reasons,
    visitedElements: visited.size,
  };
}

function isOverflowingTabStop(element: HTMLElement): boolean {
  const view = ownerDocumentOf(element)?.defaultView;
  if (!view) return false;
  const { overflowX, overflowY } = view.getComputedStyle(element);
  if (overflowX === 'scroll' || overflowY === 'scroll') return true;
  if (overflowY === 'auto' && element.scrollHeight - element.clientHeight > 1) return true;
  return overflowX === 'auto' && element.scrollWidth - element.clientWidth > 1;
}

/** Content slotted into a tooltip whose `role="tooltip"` lives in its shadow root counts too. */
function insideTooltip(element: Element): boolean {
  let depth = 0;
  for (let node: Element | null = element; node && depth <= DEFAULT_FOCUS_MAX_DEPTH; depth++) {
    if (attributeOf(node, 'role') === 'tooltip') return true;
    node = composedParentElement(node);
  }
  return false;
}

function isTabbableCandidate(element: BrowserFocusElement): boolean {
  if (hasAttributeOf(element, 'tabindex')) {
    if (element.tabIndex >= 0) return true;
    // A passive tooltip can scroll without contributing a keyboard stop. Its body deliberately
    // has a negative tabindex, so the managed order must not promote it when content overflows.
    return isHtmlElement(element) && !isNativeAction(element) &&
      !insideTooltip(element) && isOverflowingTabStop(element);
  }
  // Editing hosts have a `tabIndex` IDL value of -1 even when they participate in sequential
  // navigation. A nested editing host is omitted unless it opts in with an authored tabindex.
  if (
    isHtmlElement(element) &&
    hasAttributeOf(element, 'contenteditable') &&
    element.isContentEditable
  ) {
    return !parentElementOf(element)?.isContentEditable;
  }
  return isNativeAction(element);
}

function collapseRadioGroups(elements: BrowserFocusElement[]): BrowserFocusElement[] {
  interface RadioGroup {
    checked?: HTMLInputElement;
    first: HTMLInputElement;
  }
  const byRoot = new Map<Node, Map<HTMLFormElement | null, Map<string, RadioGroup>>>();
  for (const element of elements) {
    if (!isHtmlElement(element) || localNameOf(element) !== 'input') continue;
    const input = element as HTMLInputElement;
    if (input.type !== 'radio' || input.name === '') continue;
    const root = input.getRootNode();
    let byForm = byRoot.get(root);
    if (!byForm) {
      byForm = new Map();
      byRoot.set(root, byForm);
    }
    let byName = byForm.get(input.form);
    if (!byName) {
      byName = new Map();
      byForm.set(input.form, byName);
    }
    const group = byName.get(input.name);
    if (group) {
      if (input.checked && !group.checked) group.checked = input;
    } else {
      byName.set(input.name, { checked: input.checked ? input : undefined, first: input });
    }
  }
  const tabStops = new Set<HTMLInputElement>();
  for (const byForm of byRoot.values()) {
    for (const byName of byForm.values()) {
      for (const group of byName.values()) tabStops.add(group.checked ?? group.first);
    }
  }
  return elements.filter((element) => {
    if (!isHtmlElement(element) || localNameOf(element) !== 'input') return true;
    const input = element as HTMLInputElement;
    return input.type !== 'radio' || input.name === '' || tabStops.has(input);
  });
}

function navigationEntryTabIndex(entry: NavigationScopeEntry): number {
  return entry.target && entry.target.tabIndex > 0 ? entry.target.tabIndex : 0;
}

function flattenNavigationScope(
  scope: NavigationScope,
  mode: ComposedFocusMode,
  retainedTargets: ReadonlySet<BrowserFocusElement>,
): BrowserFocusElement[] {
  const orderedEntries = (candidate: NavigationScope): readonly NavigationScopeEntry[] =>
    mode === 'tabbable'
      ? [...candidate.entries].sort((first, second) => {
          const firstTabIndex = navigationEntryTabIndex(first);
          const secondTabIndex = navigationEntryTabIndex(second);
          if ((firstTabIndex > 0) !== (secondTabIndex > 0)) return firstTabIndex > 0 ? -1 : 1;
          if (firstTabIndex > 0 && firstTabIndex !== secondTabIndex) {
            return firstTabIndex - secondTabIndex;
          }
          return first.order - second.order;
        })
      : candidate.entries;

  type FlattenWork =
    | { kind: 'scope'; scope: NavigationScope }
    | { kind: 'target'; target: BrowserFocusElement };
  const flattened: BrowserFocusElement[] = [];
  const work: FlattenWork[] = [{ kind: 'scope', scope }];
  while (work.length > 0) {
    const current = work.pop()!;
    if (current.kind === 'target') {
      flattened.push(current.target);
      continue;
    }
    const entries = orderedEntries(current.scope);
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const entry = entries[index]!;
      if (
        entry.childScope &&
        (mode !== 'tabbable' || !entry.suppressSequentialDescendants)
      ) {
        work.push({ kind: 'scope', scope: entry.childScope });
      }
      if (
        entry.target &&
        retainedTargets.has(entry.target) &&
        !entry.delegatesFocus
      ) {
        work.push({ kind: 'target', target: entry.target });
      }
    }
  }
  return flattened;
}

/**
 * Iteratively collects composed focus targets with a shared depth/node budget. Programmatic mode
 * retains native and ARIA-managed actions after a roving owner assigns `tabindex=-1`; tabbable mode
 * models sequential browser order, including one stop per native radio group.
 */
export function collectComposedFocusTargets(
  root: Element | ShadowRoot,
  options: ComposedFocusCollectionOptions = {},
): ComposedFocusCollectionResult {
  const mode = options.mode ?? 'tabbable';
  const traversed = traverseComposedElements(root, options, (candidate, available, state, context) => {
    if (!available || !isBrowserFocusElement(candidate) || matchesOf(candidate, ':disabled')) return false;
    if (!isRenderedFocusCandidate(context, candidate, state)) return false;
    if (mode === 'programmatic') return hasAttributeOf(candidate, 'tabindex') || isActionableElement(candidate);
    return (hasAttributeOf(candidate, 'tabindex') || isActionableElement(candidate)) && isTabbableCandidate(candidate);
  });
  const included = traversed.elements.filter(isBrowserFocusElement);
  const retained = new Set(included);
  // Keep the established HTMLElement[] surface for internal consumers. SVG anchors share the
  // focus()/tabIndex/id contract at runtime and are intentionally included in this browser-order
  // result even though lib.dom models them under SVGElement rather than HTMLElement.
  const orderedElements = flattenNavigationScope(
    traversed.navigationScope,
    mode,
    retained,
  );
  const elements = (mode === 'tabbable'
    ? collapseRadioGroups(orderedElements)
    : orderedElements) as HTMLElement[];
  return {
    elements,
    truncated: traversed.reasons.size > 0,
    truncationReasons: [...traversed.reasons],
    visitedElements: traversed.visitedElements,
  };
}

/**
 * Returns the first programmatic focus target in composed pre-order, stopping traversal
 * immediately once found instead of inspecting the rest of the shadow/light subtree.
 */
export function firstComposedFocusTarget(
  root: Element | ShadowRoot,
  options: Omit<ComposedFocusCollectionOptions, 'mode'> = {},
): HTMLElement | null {
  const traversed = traverseComposedElements(
    root,
    { ...options, mode: 'programmatic' },
    (candidate, available, state, context) => {
      if (!available || !isBrowserFocusElement(candidate) || matchesOf(candidate, ':disabled')) return false;
      if (!isRenderedFocusCandidate(context, candidate, state)) return false;
      return hasAttributeOf(candidate, 'tabindex') || isActionableElement(candidate);
    },
    true,
  );
  for (const element of traversed.elements) {
    if (isBrowserFocusElement(element) && !shadowRootOf(element)?.delegatesFocus) {
      return element as HTMLElement;
    }
  }
  return null;
}

/** Collects rendered focus targets through slots and nested open shadow roots in browser tab order. */
export function collectFocusableElements(root: Element | ShadowRoot): HTMLElement[] {
  return collectComposedFocusTargets(root).elements;
}

/**
 * Whether `root` contains at least one rendered sequential focus target. Plain text containers
 * (such as non-interactive tooltips) hold no actionable or tabbable descendants, so an authored-only
 * structural pass rules them out without forcing `getComputedStyle()` or `checkVisibility()`.
 */
export function hasComposedFocusableElement(root: Element | ShadowRoot): boolean {
  const isTooltipRoot = !isShadowRootNode(root) && attributeOf(root, 'role') === 'tooltip';
  const structural = traverseComposedElements(
    root,
    { skipRootAncestorValidation: true },
    (candidate, available) => {
      if (!available || !isBrowserFocusElement(candidate) || matchesOf(candidate, ':disabled')) return false;
      if (hasAttributeOf(candidate, 'tabindex')) {
        if (candidate.tabIndex >= 0) return true;
        return (
          isActionableElement(candidate) ||
          (!isTooltipRoot && isHtmlElement(candidate) && !isNativeAction(candidate) && !insideTooltip(candidate))
        );
      }
      if (isHtmlElement(candidate) && hasAttributeOf(candidate, 'contenteditable')) return true;
      return isActionableElement(candidate);
    },
    true,
    true,
  );
  if (structural.elements.length === 0 && structural.reasons.size === 0) return false;
  return collectFocusableElements(root).length > 0;
}

/** Internal companion used by overlay autofocus delegation with the same bounded traversal. */
export function collectComposedAutofocusElements(
  root: Element | ShadowRoot,
  options: Omit<ComposedFocusCollectionOptions, 'mode'> = {},
): ComposedFocusCollectionResult {
  const marked = (element: Element, available: boolean): boolean =>
    available && isHtmlElement(element) && hasAttributeOf(element, 'autofocus');
  // Most panels mark nothing, so look for the attribute first and read style only to confirm one.
  let traversed = traverseComposedElements(
    root, { ...options, skipRootAncestorValidation: true }, marked, true, true,
  );
  if (traversed.elements.length > 0 || traversed.reasons.size > 0) {
    traversed = traverseComposedElements(root, options, marked);
  }
  return {
    elements: traversed.elements as HTMLElement[],
    truncated: traversed.reasons.size > 0,
    truncationReasons: [...traversed.reasons],
    visitedElements: traversed.visitedElements,
  };
}
