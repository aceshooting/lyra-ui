import { activeFocusFromHost, composedParentElement, isFocusLost } from './active-element.js';
import { assignedSlotOf } from './composed-tree.js';
import {
  cachedImageMapImageFor,
  consumeBoundedNodeWork as consumeFocusWork,
  isClosedDetailsBranchBounded,
  isHtmlElement,
  isSvgElement,
} from './dom-guards.js';
import {
  hasFocusExcludingAttributes,
  rendersAsFocusTarget,
  styleExcludesFocusSubtree,
} from './focus-candidates.js';
import {
  isConnectedOf,
  localNameOf,
  matchesOf,
  ownerDocumentOf,
  parentElementOf,
  shadowRootOf,
} from './safe-dom-read.js';
import { isActionableElement, isSemanticActionElement } from './actionable-element.js';

export { isActionableElement, isSemanticActionElement };

export const DEFAULT_FOCUS_MAX_DEPTH = 256;
const DEFAULT_FOCUS_MAX_NODES = 10_000;
const MAX_CONFIGURED_FOCUS_LIMIT = 100_000;

export type BrowserFocusElement = HTMLElement | SVGElement;

export type ComposedFocusMode = 'programmatic' | 'tabbable';
export type FocusTraversalTruncationReason = 'depth' | 'nodes';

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

export interface RenderedElementState {
  display: string | undefined;
  subtreeUnavailable: boolean;
  visibility: string | undefined;
}

export interface FocusTraversalContext {
  /** Reads authored attributes only, never computed style. */
  authoredOnly: boolean;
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

export function createFocusTraversalContext(
  options: Pick<ComposedFocusCollectionOptions, 'browserTabOrder' | 'maxDepth' | 'maxNodes'>,
  authoredOnly = false,
): FocusTraversalContext {
  return {
    authoredOnly,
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
  authoredOnly: boolean,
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
    if (!authoredOnly) style = ownerDocumentOf(element)?.defaultView?.getComputedStyle(element);
  } catch {
    // An adopted/detached node can temporarily have no style realm. Authored state still applies.
  }
  return {
    display: style?.display,
    subtreeUnavailable: !imageMapImage && styleExcludesFocusSubtree(style),
    visibility: style?.visibility,
  };
}

export function cachedRenderedElementState(
  context: FocusTraversalContext,
  element: Element,
): RenderedElementState {
  let state = context.elementStates.get(element);
  if (!state) {
    state = renderedElementState(element, cachedImageMapImage(context, element), context.browserTabOrder, context.authoredOnly);
    context.elementStates.set(element, state);
  }
  return state;
}

function cachedImageMapImage(context: FocusTraversalContext, element: Element): HTMLImageElement | null {
  return cachedImageMapImageFor(context.imageMapImages, element, () => consumeFocusWork(context));
}

function hasRenderedBoxViaCheckVisibility(context: FocusTraversalContext, element: Element): boolean {
  if (context.renderedElements.has(element)) return true;
  if (!isConnectedOf(element) || localNameOf(element) === 'area' || localNameOf(element) === 'map') return false;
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

export function composedAncestorsAvailable(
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

export function isRenderedFocusCandidate(
  context: FocusTraversalContext,
  element: Element,
  state: RenderedElementState,
): boolean {
  const imageMapImage = cachedImageMapImage(context, element);
  if (isHtmlElement(element) && localNameOf(element) === 'area' && !imageMapImage) return false;
  if (imageMapImage) {
    const imageState = cachedRenderedElementState(context, imageMapImage);
    return composedAncestorsAvailable(imageMapImage, context) &&
      !imageState.subtreeUnavailable &&
      isRenderedFocusCandidate(context, imageMapImage, imageState);
  }
  if (!isConnectedOf(element)) return false;
  return rendersInTraversal(context, element, state.visibility);
}

export function isBrowserFocusElement(element: Element): element is BrowserFocusElement {
  return isHtmlElement(element) || isSvgElement(element);
}

function isRenderedComposedBox(
  element: Element,
  context: FocusTraversalContext,
): boolean {
  if (!isConnectedOf(element)) return false;
  const state = cachedRenderedElementState(context, element);
  if (state.visibility === 'hidden' || state.visibility === 'collapse') return false;
  if (state.display !== 'contents') {
    return rendersInTraversal(context, element, state.visibility);
  }
  let branch: Element = element;
  let depth = 0;
  for (;;) {
    const parent = parentElementOf(branch);
    if (parent && shadowRootOf(parent) && !assignedSlotOf(branch)) return false;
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
  return renderedElementState(element, null, false, false).subtreeUnavailable;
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
  if (state.subtreeUnavailable || matchesOf(element, ':disabled')) return false;
  return isRenderedFocusCandidate(context, element, state);
}

export function composedContains(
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

/** Captures a repair only when deep focus is currently inside the branch about to disappear. A
 *  thunk `candidate` is resolved only then, so an expensive lookup is skipped otherwise. */
export function captureComposedFocusRepair(
  owner: Element,
  candidate: HTMLElement | null | undefined | (() => HTMLElement | null),
): ComposedFocusRepairSnapshot | null {
  const activeElement = activeFocusFromHost(owner);
  if (!activeElement || !composedContains(owner, activeElement)) return null;
  const resolved = typeof candidate === 'function' ? candidate() : candidate;
  if (!resolved || ownerDocumentOf(resolved) !== owner.ownerDocument) return null;
  return { activeElement, candidate: resolved, document: owner.ownerDocument, owner };
}

/** Captures the focused element inside `owner` as its own repair target, for an owner that comes back. */
export function captureActiveFocusRepair(owner: Element): ComposedFocusRepairSnapshot | null {
  const active = activeFocusFromHost(owner) as HTMLElement | null;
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
  const current = activeFocusFromHost(owner);
  const lostWithBranch = current === null || current === ownerDocument.body || current === ownerDocument.documentElement;
  if (current !== snapshot.activeElement && !composedContains(owner, current) && !lostWithBranch) return false;
  return focusFirstAvailable(
    candidates.filter((candidate) => ownerDocumentOf(candidate) === ownerDocument),
    options,
  );
}

/** `order` as it was before a change, nearest to `index` first: that place and what follows it, then
 *  what came before it, last one first. Take the first that is left and can have the focus. */
export function nearestFirst<T>(order: readonly T[], index: number): T[] {
  const place = Math.max(index, 0);
  return [...order.slice(place), ...order.slice(0, place).reverse()];
}

/** Whether nothing around `candidate` keeps it from taking focus. */
function mayTakeFocus(candidate: BrowserFocusElement): boolean {
  let branch: Element | null = candidate;
  for (let depth = 0; branch && depth <= DEFAULT_FOCUS_MAX_DEPTH; depth++) {
    if (hasFocusExcludingAttributes(branch)) return false;
    branch = composedParentElement(branch);
  }
  // Content a `content-visibility: auto` ancestor currently skips (off-screen, or not yet laid out
  // under load) still takes focus, so it stays a candidate; `focus()` confirms it.
  return !branch && rendersAsFocusTarget(candidate, candidate.ownerDocument.defaultView?.getComputedStyle(candidate).visibility, false);
}

/** Whether focus is on something other than `origin`, so a repair must not take it from there. */
export function focusIsElsewhere(active: Element | null, origin: Element | null, doc: Document): boolean {
  return active !== origin && !isFocusLost(active, doc);
}

/** Repairs focus after updating native pager controls with a short, known fallback list. With
 *  `hidden`, a focused control that is no longer shown counts as lost too: browsers drop its focus
 *  only with the next frame. */
export function repairUnavailableControlFocus(
  control: BrowserFocusElement,
  fallbacks: Iterable<BrowserFocusElement | null | undefined>,
  { hidden = false, ...options }: FocusOptions & { readonly hidden?: boolean } = {},
): boolean {
  const ownerDocument = control.ownerDocument;
  const current = activeFocusFromHost(control);
  if (current === control && !matchesOf(control, ':disabled') && !(hidden && !mayTakeFocus(control))) return false;
  if (focusIsElsewhere(current, control, ownerDocument)) return false;

  for (const candidate of fallbacks) {
    if (!candidate || !isConnectedOf(candidate) || ownerDocumentOf(candidate) !== ownerDocument ||
      matchesOf(candidate, ':disabled') || !mayTakeFocus(candidate)) continue;
    // The browser also enforces CSS visibility and closed native disclosure boundaries.
    candidate.focus(options);
    const focused = activeFocusFromHost(candidate);
    // A focus handler may have passed the focus on.
    if (composedContains(candidate, focused) || focusIsElsewhere(focused, control, ownerDocument)) return true;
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
 * next candidate is tried. When a focus handler of a candidate passes the focus on, that place keeps
 * it: no further candidate is tried, and the result is true.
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
    const before = activeFocusFromHost(candidate);
    if (options) candidate.focus(options);
    else candidate.focus();
    const focused = activeFocusFromHost(candidate);
    if (composedContains(candidate, focused) || focusIsElsewhere(focused, before, candidate.ownerDocument)) return true;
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
 * @returns true only when focus moved to one of the fallback targets, or on from there.
 */
export function repairComposedFocus(
  owner: Element,
  fallbackTargets: ComposedFocusRepairTargetSource,
): boolean {
  const activeElement = activeFocusFromHost(owner);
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
 * @internal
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
