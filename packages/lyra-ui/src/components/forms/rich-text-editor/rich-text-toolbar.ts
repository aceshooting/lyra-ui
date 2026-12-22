import { svg, type SVGTemplateResult } from 'lit';
import { composedParentElement } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { collectComposedFocusTargets, isSemanticActionElement } from '../../../internal/focus-navigation.js';
import {
  formatShortcutAction,
  type FormatShortcutWords,
  type FormatToolbarAction,
} from '../../../internal/format-toolbar.js';
import { isRovingTargetAvailable } from '../../../internal/list-navigation.js';
import type { TabIndexLease } from '../../../internal/roving-toolbar.js';
import { isLyraToolbarActionProvider, type LyraToolbarAction } from '../../../internal/toolbar-actions.js';

/** Extended action names owned by `<lr-rich-text-editor>` beyond `FormatToolbarAction`. */
export type RichTextExtendedAction = 'task-list' | 'table';

/** Full action union supported by `<lr-rich-text-editor>`. */
export type RichTextAction = FormatToolbarAction | RichTextExtendedAction;

/** Supported operations when invoking `applyFormat('table', { operation })`. */
export type LyraRichTextTableOperation =
  | 'insert'
  | 'add-row-before'
  | 'add-row-after'
  | 'delete-row'
  | 'add-column-before'
  | 'add-column-after'
  | 'delete-column'
  | 'toggle-header-row'
  | 'delete-table';

/** Options of a host-initiated format call on `<lr-rich-text-editor>`. */
export interface RichTextFormatOptions {
  level?: number | undefined;
  href?: string | undefined;
  rows?: number | undefined;
  columns?: number | undefined;
  headerRow?: boolean | undefined;
  operation?: LyraRichTextTableOperation | undefined;
}

const EXTENDED_GLYPHS: Readonly<Record<RichTextExtendedAction, SVGTemplateResult>> = {
  'task-list': svg`<rect x="3.5" y="4.5" width="4.5" height="4.5" rx="1"></rect><path d="m4.5 6.8 1 1 2-2.2M11 6.75h9.5"></path><rect x="3.5" y="14.5" width="4.5" height="4.5" rx="1"></rect><path d="M11 16.75h9.5"></path>`,
  table: svg`<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"></rect><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15"></path>`,
};

/** Whether `action` is one of the extended actions (`task-list` or `table`). */
export function isExtendedAction(action: RichTextAction): action is RichTextExtendedAction {
  return action === 'task-list' || action === 'table';
}

/** Matches either a base formatting chord or `Mod+Shift+9` for `task-list`. */
export function richTextShortcutAction(
  event: KeyboardEvent,
  actions: readonly RichTextAction[],
  isMac: boolean,
): RichTextAction | undefined {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod) return undefined;
  if (actions.includes('task-list') && event.shiftKey && !event.altKey && event.code === 'Digit9') {
    return 'task-list';
  }
  const baseActions = actions.filter((action): action is FormatToolbarAction => !isExtendedAction(action));
  return formatShortcutAction(event, baseActions, isMac);
}

/** Glyph and shortcut metadata for an extended toolbar action (`task-list` or `table`). */
export function extendedToolbarButtonMeta(
  action: RichTextExtendedAction,
  isMac: boolean,
  words: () => FormatShortcutWords,
): { readonly glyph: SVGTemplateResult; readonly shortcut?: string; readonly title?: string } {
  let title: string | undefined;
  if (action === 'task-list') {
    if (isMac) {
      title = '⇧⌘9';
    } else {
      const labels = words();
      title = [labels.control, labels.shift, '9'].filter(Boolean).join('+');
    }
  }
  return {
    glyph: EXTENDED_GLYPHS[action],
    ...(action === 'task-list' ? { shortcut: `${isMac ? 'Meta' : 'Control'}+Shift+9` } : {}),
    ...(title ? { title } : {}),
  };
}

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
