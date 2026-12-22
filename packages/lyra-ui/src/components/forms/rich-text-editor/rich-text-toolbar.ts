import { composedParentElement } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { collectComposedFocusTargets, isSemanticActionElement } from '../../../internal/focus-navigation.js';
import { isRovingTargetAvailable } from '../../../internal/list-navigation.js';
import type { TabIndexLease } from '../../../internal/roving-toolbar.js';
import { isLyraToolbarActionProvider, type LyraToolbarAction } from '../../../internal/toolbar-actions.js';

const COMPOSITE_ROLES = new Set([
  'menu', 'menubar', 'listbox', 'tree', 'treegrid', 'grid', 'tablist', 'radiogroup',
]);

/** One roving tab stop in the editor's formatting toolbar. */
export type RichTextToolbarStop =
  | { readonly kind: 'own'; readonly element: HTMLElement }
  | { readonly kind: 'slotted-element'; readonly element: HTMLElement }
  | { readonly kind: 'provider'; readonly owner: Element; readonly action: LyraToolbarAction };

/** Whether `element` sits inside a nested composite widget that owns its own roving focus. */
function insideComposite(element: Element, root: Element): boolean {
  for (let node = composedParentElement(element); node && node !== root; node = composedParentElement(node)) {
    if (COMPOSITE_ROLES.has(node.getAttribute('role') ?? '')) return true;
  }
  return false;
}

function isAuthoredSlottedStop(
  element: HTMLElement,
  leases: WeakMap<HTMLElement, TabIndexLease>,
): boolean {
  const lease = leases.get(element);
  if (lease) return lease.hasAuthored(element);
  return element.hasAttribute('tabindex') && element.tabIndex >= 0;
}

/** Collects assigned light-DOM roots from one named toolbar slot. */
export function slottedToolbarRoots(renderRoot: ParentNode, name: string): Element[] {
  const slot = renderRoot.querySelector<HTMLSlotElement>(`slot[name="${name}"]`);
  return slot?.assignedElements({ flatten: true }) ?? [];
}

/** Resolves all roving stops contributed by a named toolbar slot, skipping hidden/inert/nested composites. */
export function collectSlottedToolbarStops(
  renderRoot: ParentNode,
  name: string,
  leases: WeakMap<HTMLElement, TabIndexLease>,
): RichTextToolbarStop[] {
  const toolbar = renderRoot.querySelector('[part="toolbar"]');
  if (!toolbar) return [];
  const stops: RichTextToolbarStop[] = [];
  const visit = (element: Element): void => {
    if (insideComposite(element, toolbar)) return;
    if (element.hasAttribute('hidden') || element.hasAttribute('inert')) return;
    if (isLyraToolbarActionProvider(element)) {
      let provided: readonly LyraToolbarAction[];
      try {
        const raw = element.getToolbarActions();
        provided = Array.isArray(raw) ? raw : [];
      } catch {
        return;
      }
      for (const action of provided) {
        if (
          action &&
          typeof action.focus === 'function' &&
          typeof action.setTabIndex === 'function' &&
          typeof action.matchesEventPath === 'function'
        ) {
          stops.push({ kind: 'provider', owner: element, action });
        }
      }
      return;
    }
    if (isHtmlElement(element) && (isSemanticActionElement(element) || isAuthoredSlottedStop(element, leases))) {
      stops.push({ kind: 'slotted-element', element });
      return;
    }
    if (element.shadowRoot) {
      for (const target of collectComposedFocusTargets(element, { mode: 'programmatic', includeRoot: false }).elements) {
        if (
          !insideComposite(target, toolbar) &&
          (isSemanticActionElement(target) || isAuthoredSlottedStop(target, leases))
        ) {
          stops.push({ kind: 'slotted-element', element: target });
        }
      }
      return;
    }
    for (const child of element.children) visit(child);
  };
  for (const root of slottedToolbarRoots(renderRoot, name)) visit(root);
  return stops;
}

/** Whether a resolved toolbar stop can currently receive roving focus. */
export function isToolbarStopAvailable(stop: RichTextToolbarStop | undefined): boolean {
  if (!stop) return false;
  if (stop.kind === 'provider') {
    try {
      return stop.action.disabled !== true &&
        isHtmlElement(stop.owner) &&
        isRovingTargetAvailable(stop.owner);
    } catch {
      return false;
    }
  }
  return isRovingTargetAvailable(stop.element);
}

/** Focuses a toolbar stop, isolating throwing external action providers. */
export function focusToolbarStop(stop: RichTextToolbarStop | undefined): void {
  if (!stop) return;
  if (stop.kind === 'provider') {
    try {
      stop.action.focus();
    } catch {
      // Ignore provider focus errors.
    }
    return;
  }
  stop.element.focus();
}

/** Whether `path` belongs to `stop`. */
export function toolbarStopMatchesPath(
  stop: RichTextToolbarStop,
  path: readonly EventTarget[],
): boolean {
  if (stop.kind === 'provider') {
    try {
      return stop.action.matchesEventPath(path);
    } catch {
      return false;
    }
  }
  return path.includes(stop.element);
}
