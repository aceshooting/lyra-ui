import { composedParentElement, deepActiveElementIn } from './active-element.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { assignedSlotOf } from './composed-tree.js';
import {
  cachedImageMapImageFor,
  consumeBoundedNodeWork as consumeFocusWork,
  isClosedDetailsBranchBounded,
  isHtmlElement,
  isSvgElement,
  isShadowRootNode,
} from './dom-guards.js';
import {
  hasFocusExcludingAttributes,
  isNativeAction,
  rendersAsFocusTarget,
  styleExcludesFocusSubtree,
} from './focus-candidates.js';

const DEFAULT_FOCUS_MAX_DEPTH = 256;
const DEFAULT_FOCUS_MAX_NODES = 10_000;
const MAX_CONFIGURED_FOCUS_LIMIT = 100_000;


const ARIA_WIDGET_ROLES = new Set([
  'button',
  'checkbox',
  'combobox',
  'grid',
  'gridcell',
  'link',
  'listbox',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'radiogroup',
  'scrollbar',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'tablist',
  'textbox',
  'tree',
  'treegrid',
  'treeitem',
]);

// Role processing uses the first recognized concrete role, rather than treating a later widget
// token as a fallback after an already-valid structural role such as `note`.
const ARIA_NON_WIDGET_ROLES = new Set([
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'caption',
  'cell',
  'code',
  'columnheader',
  'comment',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'directory',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'group',
  'heading',
  'img',
  'image',
  'insertion',
  'list',
  'listitem',
  'log',
  'main',
  'marquee',
  'mark',
  'math',
  'meter',
  'navigation',
  'none',
  'note',
  'paragraph',
  'presentation',
  'progressbar',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'search',
  'sectionfooter',
  'sectionheader',
  'status',
  'strong',
  'subscript',
  'suggestion',
  'superscript',
  'table',
  'tabpanel',
  'term',
  'time',
  'timer',
  'toolbar',
  'tooltip',
]);

type BrowserFocusElement = HTMLElement | SVGElement;

type ComposedFocusMode = 'programmatic' | 'tabbable';
type FocusTraversalTruncationReason = 'depth' | 'nodes';

export interface ComposedFocusCollectionOptions {
  /** Includes managed/native actions at `tabindex=-1`, or only sequential Tab stops. */
  mode?: ComposedFocusMode;
  /** Whether an Element root can itself be returned. Defaults to true. */
  includeRoot?: boolean;
  /** Maximum composed descendant depth. */
  maxDepth?: number;
  /** Total element-work ceiling, shared across slots and open shadow roots. */
  maxNodes?: number;
  /** Skips composed-ancestor validation for the supplied root only. */
  skipRootAncestorValidation?: boolean;
  /**
   * Models the browser's own sequential navigation instead of the stricter availability used for
   * initial focus and focus return: `aria-hidden`/`aria-disabled` subtrees and content skipped by
   * `content-visibility: auto` remain Tab stops, because the browser still reaches them.
   */
  browserTabOrder?: boolean;
}

export interface ComposedFocusCollectionResult {
  elements: HTMLElement[];
  truncated: boolean;
  truncationReasons: readonly FocusTraversalTruncationReason[];
  visitedElements: number;
}

export interface ComposedFocusRepairSnapshot {
  readonly activeElement: Element;
  readonly candidate: HTMLElement;
  readonly document: Document;
  readonly owner: Element;
}

/**
 * Where focus should land when the node holding it is about to disappear: a single target, or an
 * ordered fallback list tried in order until one is actually focusable. Ordering is the caller's
 * policy -- `[survivingSibling, stableToolbar]` expresses "nearest survivor, else the toolbar",
 * `[header]` expresses "always this fixed target".
 *
 * `null`, `undefined`, an empty list and an all-nullish list all mean the same thing -- no target,
 * so leave focus alone -- which is what lets a caller pass `rows[index]` or an optional query
 * result straight through without pre-checking it.
 */
type ComposedFocusRepairTargets =
  | HTMLElement
  | null
  | undefined
  | readonly (HTMLElement | null | undefined)[];

/**
 * Repair targets, or a thunk producing them. A thunk defers the lookup to the moment the repair is
 * applied, so a caller can name nodes that only exist after the render which removed the focus
 * holder has committed.
 */
export type ComposedFocusRepairTargetSource =
  | ComposedFocusRepairTargets
  | (() => ComposedFocusRepairTargets);

interface RenderedElementState {
  display: string | undefined;
  subtreeUnavailable: boolean;
  visibility: string | undefined;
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

interface FocusTraversalContext {
  browserTabOrder: boolean;
  elementStates: Map<Element, RenderedElementState>;
  imageMapImages: Map<Element, HTMLImageElement | null>;
  /** Elements that passed `checkVisibility()`, including its `content-visibility: auto` test. */
  renderedElements: Set<Element>;
  maxDepth: number;
  maxNodes: number;
  reasons: Set<FocusTraversalTruncationReason>;
  workUnits: number;
}

function finiteFocusLimit(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_CONFIGURED_FOCUS_LIMIT, Math.max(0, Math.floor(value!)));
}

function createFocusTraversalContext(
  options: Pick<ComposedFocusCollectionOptions, 'browserTabOrder' | 'maxDepth' | 'maxNodes'>,
): FocusTraversalContext {
  return {
    browserTabOrder: options.browserTabOrder === true,
    elementStates: new Map<Element, RenderedElementState>(),
    imageMapImages: new Map<Element, HTMLImageElement | null>(),
    renderedElements: new Set<Element>(),
    maxDepth: finiteFocusLimit(options.maxDepth, DEFAULT_FOCUS_MAX_DEPTH),
    maxNodes: finiteFocusLimit(options.maxNodes, DEFAULT_FOCUS_MAX_NODES),
    reasons: new Set<FocusTraversalTruncationReason>(),
    workUnits: 0,
  };
}

function renderedElementState(
  element: Element,
  imageMapImage: HTMLImageElement | null,
  browserTabOrder: boolean,
): RenderedElementState {
  if (hasFocusExcludingAttributes(element, browserTabOrder)) {
    return {
      display: undefined,
      subtreeUnavailable: true,
      visibility: undefined,
    };
  }
  let style: CSSStyleDeclaration | undefined;
  try {
    style = element.ownerDocument.defaultView?.getComputedStyle(element);
  } catch {
    // An adopted/detached node can temporarily have no style realm. Authored state still applies.
  }
  return {
    display: style?.display,
    subtreeUnavailable: !imageMapImage && styleExcludesFocusSubtree(style),
    visibility: style?.visibility,
  };
}

function cachedRenderedElementState(
  context: FocusTraversalContext,
  element: Element,
): RenderedElementState {
  let state = context.elementStates.get(element);
  if (!state) {
    state = renderedElementState(element, cachedImageMapImage(context, element), context.browserTabOrder);
    context.elementStates.set(element, state);
  }
  return state;
}

function cachedImageMapImage(context: FocusTraversalContext, element: Element): HTMLImageElement | null {
  return cachedImageMapImageFor(context.imageMapImages, element, () => consumeFocusWork(context));
}

function hasRenderedBoxViaCheckVisibility(context: FocusTraversalContext, element: Element): boolean {
  if (context.renderedElements.has(element)) return true;
  if (!element.isConnected || element.localName === 'area' || element.localName === 'map') return false;
  const candidate = element as Element & {
    checkVisibility?: (options?: { contentVisibilityAuto?: boolean }) => boolean;
  };
  if (typeof candidate.checkVisibility !== 'function') return false;
  try {
    const rendered = candidate.checkVisibility({ contentVisibilityAuto: true });
    if (rendered) context.renderedElements.add(element);
    return rendered;
  } catch {
    return false;
  }
}

/** `rendersAsFocusTarget()` without repeating a `checkVisibility()` this traversal already passed. */
function rendersInTraversal(
  context: FocusTraversalContext,
  element: Element,
  visibility: string | undefined,
): boolean {
  if (!context.renderedElements.has(element)) {
    return rendersAsFocusTarget(element, visibility, !context.browserTabOrder);
  }
  return visibility !== 'hidden' && visibility !== 'collapse';
}

function composedAncestorsAvailable(
  element: Element,
  context: FocusTraversalContext,
): boolean {
  // When the element itself passes checkVisibility(), no composed ancestor can have
  // `display: none` or `content-visibility: hidden`, so only authored DOM attributes
  // and closed `<details>` branches need checking (zero ancestor getComputedStyle calls).
  const styleGuaranteedByCheckVisibility = hasRenderedBoxViaCheckVisibility(context, element);
  let branch: Element | null = element;
  let ancestor = composedParentElement(element);
  let depth = 0;
  while (ancestor) {
    if (!consumeFocusWork(context)) return false;
    if (styleGuaranteedByCheckVisibility) {
      if (
        hasFocusExcludingAttributes(ancestor, context.browserTabOrder) ||
        (ancestor.localName === 'details' && isClosedDetailsBranchBounded(ancestor, branch, () => consumeFocusWork(context)))
      ) return false;
    } else {
      const state = cachedRenderedElementState(context, ancestor);
      if (state.subtreeUnavailable || isClosedDetailsBranchBounded(ancestor, branch, () => consumeFocusWork(context))) return false;
    }
    depth += 1;
    if (depth > context.maxDepth) {
      context.reasons.add('depth');
      return false;
    }
    branch = ancestor;
    ancestor = composedParentElement(ancestor);
  }
  return true;
}

function isRenderedFocusCandidate(
  context: FocusTraversalContext,
  element: Element,
  state: RenderedElementState,
): boolean {
  const imageMapImage = cachedImageMapImage(context, element);
  if (isHtmlElement(element) && element.localName === 'area' && !imageMapImage) return false;
  if (imageMapImage) {
    const imageState = cachedRenderedElementState(context, imageMapImage);
    return composedAncestorsAvailable(imageMapImage, context) &&
      !imageState.subtreeUnavailable &&
      isRenderedFocusCandidate(context, imageMapImage, imageState);
  }
  if (!element.isConnected) return false;
  return rendersInTraversal(context, element, state.visibility);
}

function hasAriaWidgetRole(element: Element): boolean {
  for (const token of asciiWhitespaceTokens(element.getAttribute('role'))) {
    const role = token.toLowerCase();
    if (ARIA_WIDGET_ROLES.has(role)) return true;
    if (ARIA_NON_WIDGET_ROLES.has(role)) return false;
  }
  return false;
}

function isBrowserFocusElement(element: Element): element is BrowserFocusElement {
  return isHtmlElement(element) || isSvgElement(element);
}

/** Realm-neutral classification of native actions and elements carrying an ARIA widget role. */
export function isSemanticActionElement(element: Element): element is HTMLElement {
  return isBrowserFocusElement(element) && (isNativeAction(element) || hasAriaWidgetRole(element));
}

/**
 * Realm-neutral classification of semantic actions and authored sequential focus stops. A plain
 * `tabindex="-1"` remains programmatically focusable without becoming an action; native and ARIA
 * actions retain their semantics when a roving owner assigns `-1`.
 */
export function isActionableElement(element: Element): element is HTMLElement {
  return isSemanticActionElement(element) ||
    (isBrowserFocusElement(element) && element.hasAttribute('tabindex') && element.tabIndex >= 0);
}

function isRenderedComposedBox(
  element: Element,
  context: FocusTraversalContext,
): boolean {
  if (!element.isConnected) return false;
  const state = cachedRenderedElementState(context, element);
  if (state.visibility === 'hidden' || state.visibility === 'collapse') return false;
  if (state.display !== 'contents') {
    return rendersInTraversal(context, element, state.visibility);
  }
  let branch: Element = element;
  let depth = 0;
  for (;;) {
    if (branch.parentElement?.shadowRoot && !assignedSlotOf(branch)) return false;
    const ancestor = composedParentElement(branch);
    if (!ancestor) return true;
    if (!consumeFocusWork(context)) return false;
    depth += 1;
    if (depth > context.maxDepth) {
      context.reasons.add('depth');
      return false;
    }
    const ancestorState = cachedRenderedElementState(context, ancestor);
    if (
      ancestorState.subtreeUnavailable ||
      isClosedDetailsBranchBounded(ancestor, branch, () => consumeFocusWork(context))
    ) {
      return false;
    }
    if (ancestorState.display !== 'contents') {
      return rendersInTraversal(context, ancestor, undefined);
    }
    branch = ancestor;
  }
}

/**
 * Whether `element`'s own authored attributes or computed style exclude its entire descendant
 * subtree from interactive availability (`hidden`, `inert`, `aria-hidden="true"`,
 * `aria-disabled="true"`, `display: none`, or `content-visibility: hidden`). Does not exclude
 * `visibility: hidden` (descendants may override `visibility: visible`) or `display: contents`
 * (children still participate in layout).
 */
export function isComposedSubtreeExcluded(element: Element): boolean {
  return renderedElementState(element, null, false).subtreeUnavailable;
}

/**
 * Whether a composed host or element is available as a rendered interactive subtree. Unlike
 * {@link isComposedFocusAvailable}, a `display: contents` host remains available when its
 * composed box ancestor is rendered, while `hidden`, `inert`, `aria-hidden="true"`,
 * `aria-disabled="true"`, `display: none`, `content-visibility: hidden`, `visibility:
 * hidden|collapse`, unrendered hosts, and closed `<details>` non-`<summary>` branches are
 * excluded.
 */
export function isComposedSubtreeAvailable(
  element: Element,
  options: Pick<ComposedFocusCollectionOptions, 'maxDepth' | 'maxNodes'> = {},
): boolean {
  if (!isBrowserFocusElement(element)) return false;
  const context = createFocusTraversalContext(options);
  if (!consumeFocusWork(context) || !composedAncestorsAvailable(element, context)) return false;
  const state = cachedRenderedElementState(context, element);
  if (state.subtreeUnavailable) return false;
  return isRenderedComposedBox(element, context);
}

/** Whether a genuine HTML element can currently receive focus through its composed branch. */
export function isComposedFocusAvailable(
  element: Element,
  options: Pick<ComposedFocusCollectionOptions, 'maxDepth' | 'maxNodes'> = {},
): element is HTMLElement {
  if (!isBrowserFocusElement(element)) return false;
  const context = createFocusTraversalContext(options);
  if (!consumeFocusWork(context) || !composedAncestorsAvailable(element, context)) return false;
  const state = cachedRenderedElementState(context, element);
  if (state.subtreeUnavailable || element.matches(':disabled')) return false;
  return isRenderedFocusCandidate(context, element, state);
}

function composedContains(
  container: Element,
  candidate: Element | null,
  maxDepth = DEFAULT_FOCUS_MAX_DEPTH,
): boolean {
  let current = candidate;
  let depth = 0;
  while (current) {
    if (current === container) return true;
    if (depth >= maxDepth) return false;
    current = composedParentElement(current);
    depth += 1;
  }
  return false;
}

function isComposedFocusRepairTargetList(
  value: HTMLElement | readonly (HTMLElement | null | undefined)[],
): value is readonly (HTMLElement | null | undefined)[] {
  return Array.isArray(value);
}

/** Flattens a target source to the present, non-nullish elements, in the caller's own order. */
function resolveComposedFocusRepairTargets(
  source: ComposedFocusRepairTargetSource,
): readonly HTMLElement[] {
  const resolved = typeof source === 'function' ? source() : source;
  if (!resolved) return [];
  if (!isComposedFocusRepairTargetList(resolved)) return [resolved];
  const targets: HTMLElement[] = [];
  for (const target of resolved) {
    if (target) targets.push(target);
  }
  return targets;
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

/** Captures a repair only when deep focus is currently inside the branch about to disappear. A
 *  thunk `candidate` is resolved only then, so an expensive lookup is skipped otherwise. */
export function captureComposedFocusRepair(
  owner: Element,
  candidate: HTMLElement | null | undefined | (() => HTMLElement | null),
): ComposedFocusRepairSnapshot | null {
  const activeElement = deepActiveElementIn(owner.ownerDocument);
  if (!activeElement || !composedContains(owner, activeElement)) return null;
  const resolved = typeof candidate === 'function' ? candidate() : candidate;
  if (!resolved || resolved.ownerDocument !== owner.ownerDocument) return null;
  return { activeElement, candidate: resolved, document: owner.ownerDocument, owner };
}

/** Captures the focused element inside `owner` as its own repair target, for an owner that comes back. */
export function captureActiveFocusRepair(owner: Element): ComposedFocusRepairSnapshot | null {
  const active = deepActiveElementIn(owner.ownerDocument) as HTMLElement | null;
  return typeof active?.focus === 'function' ? captureComposedFocusRepair(owner, active) : null;
}

/**
 * Applies a captured repair unless focus moved to a newer external target. Body/document fallback
 * after removal is treated as the captured focus disappearing, not as an intentional new target.
 *
 * `candidateOverride` accepts an ordered fallback list (or a thunk producing one), tried in order
 * until one both passes `isComposedFocusAvailable()` -- the single predicate that already excludes
 * `inert`, an `inert` composed ancestor, `hidden`, `aria-hidden`, `:disabled` and unrendered
 * branches -- and actually takes focus. An empty, all-nullish or nullish list is a safe no-op that
 * returns false without touching focus, so a caller never has to pre-check its own fallback list.
 * That includes an explicitly passed `undefined`: only an *omitted* second argument means "use the
 * captured candidate". Hence the `arguments.length` read rather than a default parameter -- a
 * default also fires on an explicit `undefined`, so `applyComposedFocusRepair(repair, rows[index])`
 * under `noUncheckedIndexedAccess` would typecheck and then silently focus the captured candidate
 * for a caller who meant "no surviving row, leave focus alone".
 */
export function applyComposedFocusRepair(
  snapshot: ComposedFocusRepairSnapshot,
  candidateOverride?: ComposedFocusRepairTargetSource,
  options?: FocusOptions,
): boolean {
  const { document: ownerDocument, owner } = snapshot;
  const targetSource = arguments.length < 2 ? snapshot.candidate : candidateOverride;
  const candidates = resolveComposedFocusRepairTargets(targetSource);
  if (candidates.length === 0) return false;
  const current = deepActiveElementIn(ownerDocument);
  const lostWithBranch = current === null || current === ownerDocument.body || current === ownerDocument.documentElement;
  if (current !== snapshot.activeElement && !composedContains(owner, current) && !lostWithBranch) return false;
  return focusFirstAvailable(
    candidates.filter((candidate) => candidate.ownerDocument === ownerDocument),
    options,
  );
}

/** Repairs focus after updating native pager controls with a short, known fallback list. */
export function repairUnavailableControlFocus(
  control: HTMLElement,
  fallbacks: readonly (BrowserFocusElement | null | undefined)[],
): boolean {
  const ownerDocument = control.ownerDocument;
  const current = deepActiveElementIn(ownerDocument);
  if (current === control && !control.matches(':disabled')) return false;
  if (current && current !== control && current !== ownerDocument.body &&
    current !== ownerDocument.documentElement) return false;

  for (const candidate of fallbacks) {
    if (!candidate?.isConnected || candidate.ownerDocument !== ownerDocument ||
      candidate.matches(':disabled')) continue;
    let branch: Element | null = candidate;
    for (let depth = 0; branch && depth <= DEFAULT_FOCUS_MAX_DEPTH; depth++) {
      if (hasFocusExcludingAttributes(branch)) break;
      branch = composedParentElement(branch);
    }
    // Content a `content-visibility: auto` ancestor currently skips (off-screen, or not yet laid out
    // under load) still takes focus, so it stays a candidate; `focus()` below confirms it.
    if (branch || !rendersAsFocusTarget(candidate, ownerDocument.defaultView?.getComputedStyle(candidate).visibility, false)) continue;
    // The browser also enforces CSS visibility and closed native disclosure boundaries.
    candidate.focus();
    const focused = deepActiveElementIn(ownerDocument);
    if (focused === candidate || composedContains(candidate, focused)) return true;
  }
  return false;
}

/**
 * Focuses the first of an ordered target list that both passes `isComposedFocusAvailable()` and
 * actually ends up holding focus, and reports whether any of them did.
 *
 * Unconditional, and that is the whole difference from `repairComposedFocus()`: it makes no
 * judgement about where focus currently is. That fits a component handing focus over on its *own*
 * terminal action -- the control the user just activated is about to unmount or become `disabled`,
 * so the handoff has to happen whether or not that control is provably the focused one. Use
 * `repairComposedFocus()` instead whenever the move must be declined because focus sits somewhere
 * unrelated.
 *
 * Both halves of the check are load-bearing. `isComposedFocusAvailable()` is the one predicate that
 * already excludes `inert`, an `inert` composed ancestor, `hidden`, `aria-hidden`, `:disabled` and
 * unrendered branches -- an `inert` element refuses `focus()` silently, so a hand-rolled
 * `a ?? b)?.focus()` chain strands the user on `<body>` at exactly the moment something important
 * was announced. Availability alone is not sufficient either: a plain `<div>` with no `tabindex` is
 * "available" and still refuses focus, so each attempt is verified by reading focus back before the
 * next candidate is tried.
 *
 * An empty, all-nullish or nullish list is a safe no-op returning false, so a caller never has to
 * pre-check its own fallback list.
 */
export function focusFirstAvailable(
  targets: ComposedFocusRepairTargetSource,
  options?: FocusOptions,
): boolean {
  for (const candidate of resolveComposedFocusRepairTargets(targets)) {
    if (!isComposedFocusAvailable(candidate)) continue;
    if (options) candidate.focus(options);
    else candidate.focus();
    const focused = deepActiveElementIn(candidate.ownerDocument);
    if (focused === candidate || composedContains(candidate, focused)) return true;
  }
  return false;
}

/**
 * Capture-then-apply in one synchronous call, for the case where the branch that holds focus is
 * about to be removed or hidden by the render this call precedes (a collapsing disclosure, a
 * closing panel, a row leaving a controlled list).
 *
 * Focus outside `owner`'s composed subtree is left strictly alone -- the return is false and no
 * target is touched -- so appending or reordering content never steals focus from an unrelated
 * control. `owner` is the host element rather than its `ShadowRoot` deliberately: composed
 * containment also covers the host's slotted light-DOM children, which a `ShadowRoot`-rooted
 * search would miss.
 *
 * Call this *before* the branch goes, not after. Focus that has already fallen back to the body is
 * outside `owner` and is therefore declined -- unlike `applyComposedFocusRepair()`, which reads a
 * body fallback as the captured focus disappearing because its snapshot recorded where focus was
 * beforehand. This one has no such snapshot, so it cannot tell that case apart from focus that was
 * never inside `owner` at all.
 *
 * When the outcome depends on whether a *specific* node survives a render that has not committed
 * yet, use `captureComposedFocusRepair()` now and `applyComposedFocusRepair()` once the render has
 * settled instead; this helper resolves both halves immediately.
 *
 * @returns true only when focus actually moved to one of the fallback targets.
 */
export function repairComposedFocus(
  owner: Element,
  fallbackTargets: ComposedFocusRepairTargetSource,
): boolean {
  const activeElement = deepActiveElementIn(owner.ownerDocument);
  if (!activeElement || !composedContains(owner, activeElement)) return false;
  const candidates = resolveComposedFocusRepairTargets(fallbackTargets);
  const [candidate] = candidates;
  if (!candidate) return false;
  return applyComposedFocusRepair(
    { activeElement, candidate, document: owner.ownerDocument, owner },
    candidates,
  );
}

/**
 * Resolves once a reactive host has had a realistic chance to commit an update it scheduled
 * during the task that just ran -- the exact window `deferComposedFocusRepair()` waits out before
 * re-resolving a return-focus thunk. One microtask, then one animation frame:
 *
 * - A microtask covers Lit (this library's own components included), Vue's `nextTick`, and
 *   Svelte's `tick()` -- all three schedule their reactive flush as a microtask off the change
 *   that just happened, so by the time a microtask callback of our own runs, one already queued
 *   ahead of it (because the host's property write happened first, in the same synchronous turn
 *   that led here) has already committed its DOM mutation.
 * - A following animation frame covers React's default automatic batching, which commits a
 *   click-driven state update synchronously before the browser's next paint rather than
 *   guaranteed inside a single microtask tick. `requestAnimationFrame` runs after the browser has
 *   finished any pending style/layout/paint work for the current frame, so a commit that landed
 *   "before paint" has necessarily already happened by the time this callback fires.
 *
 * One evaluation, not a poll loop: a return-focus thunk is "ask again once you have had a
 * chance", not "keep asking until you succeed" -- see `deferComposedFocusRepair()`'s own doc
 * comment for the give-up contract that depends on this being a single, bounded wait.
 */
export function nextHostUpdateOpportunity(doc?: Document | null): Promise<void> {
  return new Promise((resolve) => {
    queueMicrotask(() => {
      const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
      const view = targetDoc?.defaultView;
      if (targetDoc?.hidden || typeof view?.requestAnimationFrame !== 'function') {
        if (view?.setTimeout) view.setTimeout(() => resolve(), 0);
        else setTimeout(() => resolve(), 0);
        return;
      }
      view.requestAnimationFrame(() => resolve());
    });
  });
}

/**
 * Captures a repair on `bridge` right now (the synchronous parking spot a terminal focus handoff
 * already moved focus to, so there is no focus gap), then -- after `nextHostUpdateOpportunity()`
 * -- calls `resolveTarget()` again and moves focus to whatever it names if that has since become
 * connected and focusable, without overriding a newer, genuinely different focus move.
 *
 * This exists for exactly one shape: a return-focus thunk whose whole documented reason to exist
 * is naming a control the host is expected to *re-create* on the way back (an async re-render), so
 * calling it once, synchronously, at handoff time necessarily finds nothing yet. Call this only
 * after that first synchronous resolution has already failed and landed focus on `bridge` --
 * an immediately-resolving thunk or a plain element value never reaches this function, so
 * behavior for those already-working cases is unchanged.
 *
 * Declines exactly as `applyComposedFocusRepair()` already does: focus that moved to some other
 * real element outside `owner` in the meantime is left alone. Focus that was lost along with
 * `owner`'s own branch (the host removed the bridge's entire component, dropping focus to
 * `<body>`) is NOT treated as "moved on" -- that disappearance is precisely the case a deferred
 * thunk exists to recover from.
 *
 * Bounded and quiet: exactly one deferred re-resolution; a target that still does not exist, is
 * not connected, or refuses focus (`inert`, removed, hidden) simply leaves focus wherever the
 * synchronous parking step already put it.
 */
export function deferComposedFocusRepair(
  owner: Element,
  bridge: HTMLElement,
  resolveTarget: () => HTMLElement | null,
): void {
  const snapshot = captureComposedFocusRepair(owner, bridge);
  if (!snapshot) return;
  void nextHostUpdateOpportunity(snapshot.document).then(() => {
    let target: HTMLElement | null;
    try {
      target = resolveTarget();
    } catch {
      // A consumer-supplied thunk must not throw out of a deferred focus-handoff microtask.
      target = null;
    }
    applyComposedFocusRepair(snapshot, target ? [target] : []);
  });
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
): ElementTraversalResult {
  const context = createFocusTraversalContext(options);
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
    if (element.localName === 'slot' && isHtmlElement(element)) {
      scheduleSlotChildren(element as HTMLSlotElement, depth, ancestorsAvailable, scope);
      return;
    }
    if (element.localName === 'details' && !element.hasAttribute('open')) {
      for (const child of element.children) {
        if (!consumeFocusWork(context)) return;
        if (child.localName === 'summary') {
          schedule(child, depth, ancestorsAvailable, scope, true);
          return;
        }
      }
      return;
    }
    scheduleChildren(element.shadowRoot?.children ?? element.children, depth, ancestorsAvailable, scope);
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
        node && (node as Node & { assignedSlot?: HTMLSlotElement | null }).assignedSlot === work.slot,
      );
      stack.push({
        ...work,
        foundAssigned: work.foundAssigned || assigned,
        index: work.index + 1,
      });
      if (node?.nodeType === 1 && assigned) {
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
      if (stopAfterFirst && !work.element.shadowRoot?.delegatesFocus) break;
    }
    if (!available) continue;

    const childScopeOwner = work.element.shadowRoot ||
      (work.element.localName === 'slot' && isHtmlElement(work.element));
    if (childScopeOwner) {
      const childScope: NavigationScope = { entries: [], nextOrder: 0 };
      work.scope.entries.push({
        childScope,
        delegatesFocus: Boolean(work.element.shadowRoot?.delegatesFocus),
        order: work.scope.nextOrder++,
        suppressSequentialDescendants:
          work.element.hasAttribute('tabindex') && (work.element as HTMLElement | SVGElement).tabIndex < 0,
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
  const view = element.ownerDocument.defaultView;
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
    if (node.getAttribute('role') === 'tooltip') return true;
    node = composedParentElement(node);
  }
  return false;
}

function isTabbableCandidate(element: BrowserFocusElement): boolean {
  if (element.hasAttribute('tabindex')) {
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
    element.hasAttribute('contenteditable') &&
    element.isContentEditable
  ) {
    return !element.parentElement?.isContentEditable;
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
    if (!isHtmlElement(element) || element.localName !== 'input') continue;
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
    if (!isHtmlElement(element) || element.localName !== 'input') return true;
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
    if (!available || !isBrowserFocusElement(candidate) || candidate.matches(':disabled')) return false;
    if (!isRenderedFocusCandidate(context, candidate, state)) return false;
    if (mode === 'programmatic') return candidate.hasAttribute('tabindex') || isActionableElement(candidate);
    return (candidate.hasAttribute('tabindex') || isActionableElement(candidate)) && isTabbableCandidate(candidate);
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
      if (!available || !isBrowserFocusElement(candidate) || candidate.matches(':disabled')) return false;
      if (!isRenderedFocusCandidate(context, candidate, state)) return false;
      return candidate.hasAttribute('tabindex') || isActionableElement(candidate);
    },
    true,
  );
  for (const element of traversed.elements) {
    if (isBrowserFocusElement(element) && !element.shadowRoot?.delegatesFocus) {
      return element as HTMLElement;
    }
  }
  return null;
}

/** Collects rendered focus targets through slots and nested open shadow roots in browser tab order. */
export function collectFocusableElements(root: Element | ShadowRoot): HTMLElement[] {
  return collectComposedFocusTargets(root).elements;
}

/** Internal companion used by overlay autofocus delegation with the same bounded traversal. */
export function collectComposedAutofocusElements(
  root: Element | ShadowRoot,
  options: Omit<ComposedFocusCollectionOptions, 'mode'> = {},
): ComposedFocusCollectionResult {
  const traversed = traverseComposedElements(root, options, (element, available) =>
    available && isHtmlElement(element) && element.hasAttribute('autofocus'));
  return {
    elements: traversed.elements as HTMLElement[],
    truncated: traversed.reasons.size > 0,
    truncationReasons: [...traversed.reasons],
    visitedElements: traversed.visitedElements,
  };
}
