import { composedParentElement } from './active-element.js';
import { isAriaTrue } from './aria-values.js';
import { positionIndex } from './keyed-index.js';
import { finiteCount } from './numbers.js';
import { MAX_RENDERED_OPTION_ROWS } from './option-selection.js';

export interface ListMoveOptions {
  count: number;
  current: number;
  orientation: 'horizontal' | 'vertical' | 'both';
  direction?: 'ltr' | 'rtl';
  wrap?: boolean;
  /** Keep the nearest available edge selected when a nonwrapping arrow reaches it. */
  clamp?: boolean;
  isAvailable?: (index: number) => boolean;
  /** Some nonwrapping strips enter at the first item even on a backward arrow. */
  backwardFromMissing?: 'first' | 'last';
}

/** Whether a keydown belongs to an input method composition (or carries the legacy 229 marker). */
function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether a keydown was already claimed by an earlier listener or belongs to a composition. Text
 *  editing keys use this where Alt, Ctrl or Meta are part of the key's own meaning. */
export function isHandledOrComposingKey(event: KeyboardEvent): boolean {
  return event.defaultPrevented || isComposingKey(event);
}

/** Alt+ArrowDown opens an attached picker unless composition, an earlier handler, or a system chord owns it. */
export function isPopupOpenShortcut(event: KeyboardEvent): boolean {
  return event.key === 'ArrowDown' && event.altKey && !event.ctrlKey && !event.metaKey && !isHandledOrComposingKey(event);
}

/** Navigation yields to a key an earlier listener already claimed (`preventDefault()`), to
 *  composition, and to browser or system shortcuts. */
export function shouldIgnoreNavigationKey(event: KeyboardEvent): boolean {
  return event.defaultPrevented || isModifiedOrComposingKey(event);
}

/** Composition or an Alt/Ctrl/Meta chord, without the already-handled check: for key helpers a
 *  handler calls after it has claimed the key itself. */
export function isModifiedOrComposingKey(event: KeyboardEvent): boolean {
  return isComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey;
}

/** True when a click carries a browser-navigation modifier (new tab/window/download) or non-primary button. */
export function isModifiedLinkClick(event: MouseEvent): boolean {
  return event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

/** Whether a keydown is the browser's auto-repeat of a held key. */
export function isRepeatedActivationKey(event: KeyboardEvent): boolean {
  return event.repeat === true;
}

/** One guard for a one-shot Enter/Space/Arrow activation: composition and browser or system
 *  shortcuts (see `shouldIgnoreNavigationKey`) plus auto-repeat, so a held key activates once. */
export function shouldIgnoreActivationKey(event: KeyboardEvent): boolean {
  return shouldIgnoreNavigationKey(event) || isRepeatedActivationKey(event);
}

/** Resolves a list's next index without owning its focus, selection, or activation policy. */
export function resolveListMove(event: KeyboardEvent | string, options: ListMoveOptions): number | null {
  // The caller owns the already-handled check: many claim the key (`preventDefault()`) before
  // resolving where it moves.
  if (typeof event !== 'string' && isModifiedOrComposingKey(event)) return null;
  const key = typeof event === 'string' ? event : event.key;
  const { count, current, orientation, direction = 'ltr', wrap = true } = options;
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  const available = options.isAvailable ?? (() => true);
  const horizontal = orientation !== 'vertical';
  const vertical = orientation !== 'horizontal';
  const forward = (horizontal && key === (direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight')) ||
    (vertical && key === 'ArrowDown');
  const backward = (horizontal && key === (direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft')) ||
    (vertical && key === 'ArrowUp');
  if (key === 'Home' || key === 'End') {
    const step = key === 'Home' ? 1 : -1;
    for (let index = key === 'Home' ? 0 : count - 1; index >= 0 && index < count; index += step) {
      if (available(index)) return index;
    }
    return null;
  }
  if (!forward && !backward) return null;
  const step = forward ? 1 : -1;
  const validCurrent = Number.isSafeInteger(current) && current >= 0 && current < count;
  const start = validCurrent ? current : forward ? -1 : options.backwardFromMissing === 'first' ? 1 : count;
  for (let offset = 1; offset <= count; offset++) {
    const raw = start + step * offset;
    if (!wrap && (raw < 0 || raw >= count)) {
      if (options.clamp) {
        if (validCurrent) return available(current) ? current : null;
        for (let edge = step > 0 ? count - 1 : 0; edge >= 0 && edge < count; edge -= step) {
          if (available(edge)) return edge;
        }
      }
      break;
    }
    const index = ((raw % count) + count) % count;
    if (available(index)) return index;
  }
  return null;
}

/** Whether `element` can take focus within `boundary`: not disabled (including `[disabled]` and
 *  `:disabled` from an ancestor `<fieldset disabled>`), not `hidden`, and with no `hidden`,
 *  `inert`, or `aria-hidden="true"` ancestor up to `boundary`. Ignores `aria-disabled`, which
 *  keeps an element focusable when a widget falls back to it. */
export function isRovingTargetFocusable(element: HTMLElement | SVGElement, boundary?: Element): boolean {
  if (isDisabledTarget(element)) return false;
  for (let node: Element | null = element; node; node = composedParentElement(node)) {
    if (node.hasAttribute('hidden') || node.hasAttribute('inert') || isAriaTrue(node.getAttribute('aria-hidden'))) {
      return false;
    }
    if (node === boundary) break;
  }
  return !('hidden' in element && element.hidden);
}

/** Whether `element` or any ancestor in the flattened tree, across shadow boundaries and slot
 *  assignment, is `inert`. `closest('[inert]')` stops at the element's own shadow root. */
export function isInertInComposedTree(element: Element): boolean {
  for (let node: Element | null = element; node; node = composedParentElement(node)) {
    if (node.hasAttribute('inert')) return true;
  }
  return false;
}

/** Common availability baseline; callers may add widget-specific guards. Hidden and inert
 *  ancestors are checked across shadow boundaries. A widget that lives inside a container with
 *  its own transient hidden/inert phase (a popup still waiting to be positioned) passes itself as
 *  `boundary`: the walk stops after that element, so the widget can still settle its roving stop
 *  while the container is between states and the container focuses it once it is shown. */
export function isRovingTargetAvailable(element: HTMLElement | SVGElement, boundary?: Element): boolean {
  if (isAriaTrue(element.getAttribute('aria-disabled'))) return false;
  return isRovingTargetFocusable(element, boundary);
}

/** Disabled by its own property, by its attribute before a custom element upgrades, or by an
 *  ancestor `<fieldset disabled>` (`:disabled`), where `focus()` silently does nothing. */
function isDisabledTarget(element: Element): boolean {
  if ('disabled' in element && Boolean((element as { disabled?: unknown }).disabled)) return true;
  if (element.hasAttribute('disabled')) return true;
  // Non-form-associated custom elements (e.g. `<lr-option>`) never match `:disabled` via
  // `<fieldset disabled>`, so skip selector matching in hot catalog scans.
  if (
    element.localName.includes('-') &&
    !(element.constructor as { formAssociated?: boolean } | null)?.formAssociated
  ) {
    return false;
  }
  try {
    return element.matches(':disabled');
  } catch {
    return false;
  }
}

/** Whether a catalog `owner` or any composed ancestor excludes every projected option through
 *  `inert` or `aria-hidden="true"`. Call once before scanning a large option catalog. */
export function isCatalogOwnerInertOrHidden(owner: Element): boolean {
  for (let node: Element | null = owner; node; node = composedParentElement(node)) {
    if (node.hasAttribute('inert') || isAriaTrue(node.getAttribute('aria-hidden'))) return true;
  }
  return false;
}

/** Option-local half of {@link isCatalogOptionAvailable} for callers that already checked
 *  {@link isCatalogOwnerInertOrHidden}. */
export function isCatalogOptionAvailableWithinOwner(option: HTMLElement, owner: Element): boolean {
  if (isDisabledTarget(option)) return false;
  if (isAriaTrue(option.getAttribute('aria-disabled'))) return false;
  for (let node: Element | null = option; node && node !== owner; node = node.parentElement) {
    if (node.hasAttribute('hidden') || node.hasAttribute('inert') || isAriaTrue(node.getAttribute('aria-hidden'))) {
      return false;
    }
  }
  return true;
}

/**
 * Availability of a catalog option a picker projects from its light DOM into its own rendered
 * rows. Authored `hidden`/`inert`/`aria-hidden` between the option and `owner` count; the owner's
 * internal hidden data slot does not (it hides every projected option). `inert` or `aria-hidden`
 * on the owner or any composed ancestor still excludes it.
 */
export function isCatalogOptionAvailable(option: HTMLElement, owner: Element): boolean {
  if (!isCatalogOptionAvailableWithinOwner(option, owner)) return false;
  return !isCatalogOwnerInertOrHidden(owner);
}

/** Syncs live selectedness onto option items incrementally when the catalog array is unchanged. */
export function syncReflectedOptionSelection<T>(
  options: readonly T[],
  previousSelected: ReadonlyMap<T, string>,
  nextSelected: ReadonlyMap<T, string>,
  touched: Set<T>,
  sameCatalog: boolean,
  apply: (option: T, selected: boolean) => void,
): void {
  if (sameCatalog) {
    for (const option of previousSelected.keys()) {
      if (!nextSelected.has(option)) apply(option, false);
    }
    for (const option of touched) {
      apply(option, nextSelected.has(option));
    }
    touched.clear();
    for (const option of nextSelected.keys()) {
      apply(option, true);
    }
    return;
  }
  touched.clear();
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]!;
    apply(option, nextSelected.has(option));
  }
}

/** Bounds a non-virtualized catalog prefix to `maxRender` while retaining active/selected/unknown
 *  entries, reusing the precomputed position index to avoid O(N) Map rebuilds on every move. */
export function capIndexedOptionWindow<T>(
  options: readonly T[],
  unknown: readonly T[],
  positions: ReadonlyMap<T, number>,
  maxRender: number,
  retained: readonly T[],
): { rows: readonly T[]; overflow: number } {
  const all = unknown.length ? [...options, ...unknown] : options;
  const limit = finiteCount(maxRender, 200, MAX_RENDERED_OPTION_ROWS);
  if (all.length <= limit) return { rows: all, overflow: 0 };
  const unknownOffset = options.length;
  const unknownPositions = unknown.length > 0
    ? new Map(unknown.map((option, index) => [option, unknownOffset + index]))
    : undefined;
  const positionOf = (option: T): number | undefined =>
    positions.get(option) ?? unknownPositions?.get(option);
  let hasOutsidePrefix = false;
  for (let index = 0; index < retained.length; index += 1) {
    const pos = positionOf(retained[index]!);
    if (pos !== undefined && pos >= limit) {
      hasOutsidePrefix = true;
      break;
    }
  }
  if (!hasOutsidePrefix) {
    return { rows: all.slice(0, limit), overflow: all.length - limit };
  }
  const included = new Set<T>();
  for (let index = 0; index < retained.length; index += 1) {
    const option = retained[index]!;
    if (positionOf(option) !== undefined) included.add(option);
    if (included.size >= MAX_RENDERED_OPTION_ROWS) break;
  }
  for (let index = 0; index < limit && included.size < MAX_RENDERED_OPTION_ROWS; index += 1) {
    included.add(all[index]!);
  }
  const rows = [...included].sort((a, b) => positionOf(a)! - positionOf(b)!);
  return { rows, overflow: all.length - rows.length };
}

/** Resolves active row identity and per-row availability predicate without scanning the entire
 *  catalog on every virtualized render. */
export function resolveCatalogListboxRenderState<T extends HTMLElement>(params: {
  readonly owner: Element;
  readonly options: readonly T[];
  readonly listId: string;
  readonly virtualize: boolean;
  readonly needsListboxState: boolean;
  readonly activeIndex: number;
  readonly activeOption: T | undefined;
  readonly getNavigable: () => T[];
}): {
  readonly active: T | undefined;
  readonly activeId: string;
  readonly isAvailable: (option: T) => boolean;
} {
  const { owner, options, listId, virtualize, needsListboxState, activeIndex, activeOption, getNavigable } = params;
  let active: T | undefined;
  let isAvailable: (option: T) => boolean;
  if (virtualize) {
    const ownerUnavailable = needsListboxState ? isCatalogOwnerInertOrHidden(owner) : true;
    isAvailable = (option) => !ownerUnavailable && isCatalogOptionAvailableWithinOwner(option, owner);
    if (
      activeOption &&
      !ownerUnavailable &&
      positionIndex(options).has(activeOption) &&
      isCatalogOptionAvailableWithinOwner(activeOption, owner)
    ) {
      active = activeOption;
    } else if (activeIndex >= 0) {
      active = getNavigable()[activeIndex];
    }
  } else {
    const navigable = needsListboxState ? getNavigable() : [];
    active = activeIndex >= 0 ? navigable[activeIndex] : undefined;
    let availableSet: Set<T> | undefined;
    isAvailable = (option) => (availableSet ??= new Set(navigable)).has(option);
  }
  const activeId = active ? `${listId}-opt-${positionIndex(options).get(active)}` : '';
  return { active, activeId, isAvailable };
}
