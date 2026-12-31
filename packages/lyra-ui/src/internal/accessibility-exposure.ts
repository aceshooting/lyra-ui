/**
 * Whether an element is exposed to accessibility, apart from the text walk and the observers of
 * `accessibility-visibility.ts`: announcements need only these predicates, and a bundler that splits
 * by module would otherwise place the text walk in the first download of every announcing component.
 */
import { attributeOf, hasAttributeOf, isConnectedOf, localNameOf, ownerDocumentOf } from './safe-dom-read.js';
import { composedParentElement } from './active-element.js';
import { isAriaTrue } from './aria-values.js';
import { imageMapImageFor, isClosedDetailsBranchBounded } from './dom-guards.js';

export const DEFAULT_ACCESSIBILITY_TEXT_MAX_DEPTH = 256;
const DEFAULT_ACCESSIBILITY_VISIBILITY_MAX_NODES = 512;
const MAX_CONFIGURED_ACCESSIBILITY_TEXT_LIMIT = 100_000;

export interface AccessibilityElementState {
  display: string | undefined;
  subtreeExcluded: boolean;
  visibilityHidden: boolean;
}

export function hasAuthoredExclusion(element: Element): boolean {
  return hasAttributeOf(element, 'hidden') || hasAttributeOf(element, 'inert') ||
    isAriaTrue(attributeOf(element, 'aria-hidden'));
}

let skippedContentAccepted: boolean | undefined;
/** WebKit: `checkVisibility()` accepts an `auto` box inside `content-visibility: hidden`, so it
 *  proves nothing about ancestors there and each of them is read. Only WebKit has this prefix. */
function acceptsSkippedContent(): boolean {
  return (skippedContentAccepted ??= typeof CSS !== 'undefined' && CSS.supports?.('-webkit-backdrop-filter', 'none') === true);
}

function checkElementVisibility(element: Element): boolean | undefined {
  const target = element as Element & {
    checkVisibility?: (options?: { contentVisibilityAuto?: boolean }) => boolean;
  };
  if (typeof target.checkVisibility !== 'function') return undefined;
  try {
    return target.checkVisibility({ contentVisibilityAuto: true });
  } catch {
    return false;
  }
}

/** Whether `element` renders a box, so that no composed ancestor is `display: none` or
 *  `content-visibility: hidden`. False also means unknown (`display: contents`, older engines). */
export function ancestorsAreRendered(element: Element): boolean {
  const candidate = element as Element & { checkVisibility?: () => boolean };
  if (!isConnectedOf(element) || typeof candidate.checkVisibility !== 'function' || acceptsSkippedContent() ||
    localNameOf(element) === 'area' || localNameOf(element) === 'map') return false;
  try {
    return candidate.checkVisibility();
  } catch {
    return false;
  }
}

export function accessibilityElementState(
  element: Element,
  imageMapImage: HTMLImageElement | null = imageMapImageFor(element),
  ignoreSemanticExclusion = false,
): AccessibilityElementState {
  let rendered: CSSStyleDeclaration | undefined;
  try {
    rendered = ownerDocumentOf(element)?.defaultView?.getComputedStyle(element);
  } catch {
    // Detached/server realms may not expose computed style. Authored state remains authoritative.
  }
  const visibility = rendered?.visibility;
  return {
    display: rendered?.display,
    subtreeExcluded:
      hasAttributeOf(element, 'hidden') ||
      (!ignoreSemanticExclusion && (hasAttributeOf(element, 'inert') ||
        isAriaTrue(attributeOf(element, 'aria-hidden')))) ||
      (!imageMapImage && (rendered?.display === 'none' || rendered?.contentVisibility === 'hidden')),
    visibilityHidden: visibility === 'hidden' || visibility === 'collapse',
  };
}

/**
 * Whether an element's authored or rendered state prunes it and all descendants from accessibility.
 * `aria-hidden` is an ASCII case-insensitive token, and rendered styles always come from the
 * element's owner realm.
 */
export function isAccessibilitySubtreeExcluded(element: Element): boolean {
  return accessibilityElementState(element).subtreeExcluded;
}

/** Whether an element's own text is visibility-hidden; descendants may override this in CSS. */
export function isAccessibilityVisibilityHidden(element: Element): boolean {
  return accessibilityElementState(element).visibilityHidden;
}

/** One pass over the items of a roving group reads each element once. */
export type RovingItemStates = Map<Element, Pick<AccessibilityElementState, 'subtreeExcluded' | 'visibilityHidden'> & {
  /** For a hidden group: whether one of its items is shown again. */
  showsItem?: boolean;
}>;

/**
 * Whether an item of the roving group `owner` can hold the tab stop: neither it nor an element up to
 * `owner` is excluded, and it is not `visibility: hidden` by itself. Visibility is inherited but can
 * be set back, so only the item's own computed value counts. A group that is hidden as a whole keeps
 * its stop, because nothing tells it when an ancestor shows it again; `items` lists the enabled items
 * of the group, so that one shown again in it goes first. Without an `owner`, all ancestors count and visibility
 * does not.
 */
export function isRovingItemExposed(
  item: Element,
  owner: Element | null,
  states: RovingItemStates = new Map(),
  { authoredOnly = false, ariaDisabled = true, items }: {
    authoredOnly?: boolean; ariaDisabled?: boolean; items?: () => readonly Element[];
  } = {},
): boolean {
  const read = (element: Element) => {
    let state = states.get(element);
    if (!state) {
      state = authoredOnly
        ? { subtreeExcluded: hasAuthoredExclusion(element), visibilityHidden: false }
        : accessibilityElementState(element);
      if (ariaDisabled && isAriaTrue(attributeOf(element, 'aria-disabled'))) state = { ...state, subtreeExcluded: true };
      states.set(element, state);
    }
    return state;
  };
  const excluded = (element: Element): boolean => {
    let rendered = false;
    for (let current: Element | null = element; current; current = composedParentElement(current)) {
      if (rendered) {
        if (hasAuthoredExclusion(current) || (ariaDisabled && isAriaTrue(attributeOf(current, 'aria-disabled')))) {
          return true;
        }
      } else if (read(current).subtreeExcluded) {
        return true;
      }
      if (current === owner) break;
      if (current === element && !authoredOnly) rendered = ancestorsAreRendered(element);
    }
    return false;
  };
  if (excluded(item)) return false;
  if (!owner || !read(item).visibilityHidden) return true;
  const group = read(owner);
  return group.visibilityHidden && !(group.showsItem ??=
    items?.().some((other) => !read(other).visibilityHidden && !excluded(other)) ?? false);
}

/**
 * Whether `host` itself takes part in rendered layout. A component computing its own name passes
 * this as `requireRendered`, so a `display: none` ancestor OUTSIDE the component (a hidden tab
 * panel, a collapsed section) does not empty every element-wrapped label inside it, while author
 * exclusions (`hidden`, `aria-hidden`, `inert`, an own `display: none`) still prune either way.
 * Engines without `checkVisibility()` report rendered.
 */
export function isHostLayoutRendered(host: Element): boolean {
  const candidate = host as Element & { checkVisibility?: () => boolean };
  if (typeof candidate.checkVisibility !== 'function') return true;
  try {
    if (candidate.checkVisibility()) return true;
    // A `display: contents` host generates no box of its own, so `checkVisibility()` is always
    // false for it; it is rendered exactly when its flattened-tree parent is.
    if (host.ownerDocument.defaultView?.getComputedStyle(host).display !== 'contents') return false;
    const parent = composedParentElement(host);
    return parent === null || isHostLayoutRendered(parent);
  } catch {
    return true;
  }
}

/** A caller limit floored to a whole number within the hard ceiling; the fallback when not finite. */
export function finiteTextLimit(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_CONFIGURED_ACCESSIBILITY_TEXT_LIMIT, Math.max(0, Math.floor(value!)));
}

/**
 * Whether an element is connected and exposed by its own state and every composed ancestor.
 *
 * Document-level live regions do not inherit visibility from the component that publishes into
 * them. Announcement producers use this before writing to a shared sink. `ignorePresentation`
 * only skips a known component-owned, non-semantic presentation fence; it must not select
 * author-provided content.
 */
export function isAccessibilityVisible(
  element: Element,
  options: {
    ignorePresentation?: (candidate: Element) => boolean;
    maxDepth?: number;
    maxNodes?: number;
  } = {},
): boolean {
  if (!isConnectedOf(element)) return false;

  const maxDepth = finiteTextLimit(options.maxDepth, DEFAULT_ACCESSIBILITY_TEXT_MAX_DEPTH);
  const maxNodes = finiteTextLimit(options.maxNodes, DEFAULT_ACCESSIBILITY_VISIBILITY_MAX_NODES);
  let workUnits = 0;
  const consume = (): boolean => {
    if (workUnits >= maxNodes) return false;
    workUnits += 1;
    return true;
  };
  if (!consume()) return false;
  const rootImageMapImage = imageMapImageFor(element, { consume });
  let targetState: AccessibilityElementState = accessibilityElementState(element, rootImageMapImage);
  const renderedSource: Element = rootImageMapImage ?? element;
  if (!options.ignorePresentation?.(element)) {
    if (targetState.subtreeExcluded || targetState.visibilityHidden) return false;
  }

  let visibilityChecked = false;
  let ancestorsRendered = false;
  if (renderedSource === element && targetState.display !== 'contents') {
    const checked = checkElementVisibility(element);
    if (checked === false) return false;
    if (checked === true) {
      visibilityChecked = true;
      ancestorsRendered = !acceptsSkippedContent();
    }
  }

  let current: Element | null = composedParentElement(element);
  let composedChild: Element | null = element;
  let depth = 1;
  while (current) {
    if (depth > maxDepth || !consume()) return false;
    if (!options.ignorePresentation?.(current)) {
      if (ancestorsRendered) {
        if (hasAuthoredExclusion(current)) return false;
      } else {
        const state = accessibilityElementState(current, imageMapImageFor(current, { consume }));
        if (state.subtreeExcluded) return false;
      }
      if (isClosedDetailsBranchBounded(current, composedChild, consume)) return false;
    }
    composedChild = current;
    current = composedParentElement(current);
    depth += 1;
  }

  // An area/map has no independent rendered box on every engine. Its accessibility exposure is
  // tied to the associated image, whose own authored/composed branch must still be validated.
  if (renderedSource !== element) {
    current = renderedSource;
    composedChild = null;
    depth = 0;
    while (current) {
      if (depth > maxDepth || !consume()) return false;
      const state = accessibilityElementState(
        current,
        imageMapImageFor(current, { consume }),
      );
      if (current === renderedSource) targetState = state;
      if (!options.ignorePresentation?.(current)) {
        if (state.subtreeExcluded) return false;
        if (isClosedDetailsBranchBounded(current, composedChild, consume)) return false;
        if (current === renderedSource && state.visibilityHidden) return false;
      }
      composedChild = current;
      current = composedParentElement(current);
      depth += 1;
    }
  }

  // Browsers report every `display: contents` element as false from `checkVisibility()` because it
  // owns no CSS box, even when its semantic role is present in the accessibility tree. The
  // authored/CSS ancestor walk above (including closed-details branches) is the strongest
  // portable distinction available for that case. In particular, a skipped
  // `content-visibility:auto` subtree is only observable through `checkVisibility()` when the
  // queried source generates a box.
  if (targetState.display === 'contents') return true;
  if (!consume()) return false;
  return visibilityChecked || checkElementVisibility(renderedSource) !== false;
}
