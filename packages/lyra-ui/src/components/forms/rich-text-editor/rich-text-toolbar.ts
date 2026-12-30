import { composedParentElement } from '../../../internal/active-element.js';
import { attributeOf, childrenOf, hasAttributeOf, shadowRootOf } from '../../../internal/safe-dom-read.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { isSemanticActionElement } from '../../../internal/focus-navigation.js';
import { collectComposedFocusTargets } from '../../../internal/focus-traversal.js';
import { FORMAT_BASE_ACTIONS, isFormatAction } from '../../../internal/format-actions.js';
import {
  formatShortcutAction,
  type FormatShortcutWords,
  type FormatToolbarAction,
} from '../../../internal/format-toolbar.js';
import { hotkeyAriaKeyShortcuts, parseHotkey, type ParsedHotkey } from '../../../internal/hotkey.js';
import { isRovingTargetAvailable } from '../../../internal/list-navigation.js';
import type { TabIndexLease } from '../../../internal/roving-toolbar.js';
import { isLyraToolbarActionProvider, type LyraToolbarAction } from '../../../internal/toolbar-actions.js';

/** Extended action names owned by `<lr-rich-text-editor>` beyond `FormatToolbarAction`. */
type RichTextExtendedAction = 'task-list' | 'table';

/** Full action union supported by `<lr-rich-text-editor>`. */
export type RichTextAction = FormatToolbarAction | RichTextExtendedAction;

export const RICH_TEXT_ACTIONS: readonly RichTextAction[] = [
  ...FORMAT_BASE_ACTIONS,
  'task-list',
  'table',
  'underline',
  'strikethrough',
  'code-block',
  'horizontal-rule',
  'clear-formatting',
  'undo',
  'redo',
];

export const DEFAULT_ACTIONS = 'heading bold italic underline link quote bulleted-list numbered-list code clear-formatting undo redo';

export const ACTION_LABELS = {
  heading: 'markdownEditorHeading',
  bold: 'markdownEditorBold',
  italic: 'markdownEditorItalic',
  code: 'markdownEditorCode',
  link: 'markdownEditorLink',
  quote: 'markdownEditorQuote',
  'bulleted-list': 'markdownEditorBulletedList',
  'numbered-list': 'markdownEditorNumberedList',
  'task-list': 'taskListLabel',
  table: 'markdownTableRegion',
  underline: 'richTextEditorUnderline',
  strikethrough: 'richTextEditorStrikethrough',
  'code-block': 'richTextEditorCodeBlock',
  'horizontal-rule': 'richTextEditorHorizontalRule',
  'clear-formatting': 'richTextEditorClearFormatting',
  undo: 'richTextEditorUndo',
  redo: 'richTextEditorRedo',
} as const satisfies Record<RichTextAction, string>;

export function isRichTextAction(value: unknown): value is RichTextAction {
  return isFormatAction(value, RICH_TEXT_ACTIONS);
}

/** Actions with an on/off state, rendered with `aria-pressed`. */
export const TOGGLE_ACTIONS: ReadonlySet<RichTextAction> = new Set<RichTextAction>([
  'heading', 'bold', 'italic', 'underline', 'strikethrough', 'code', 'link', 'quote',
  'bulleted-list', 'numbered-list', 'task-list', 'code-block',
]);

/** Commands that are unavailable rather than merely off when they would do nothing. */
export const CONDITIONAL_ACTIONS: ReadonlySet<RichTextAction> = new Set<RichTextAction>([
  'undo', 'redo', 'clear-formatting', 'table',
]);

export const INPUT_TYPES: Partial<Record<RichTextAction, string>> = {
  bold: 'formatBold',
  italic: 'formatItalic',
  underline: 'formatUnderline',
  strikethrough: 'formatStrikeThrough',
  undo: 'historyUndo',
  redo: 'historyRedo',
};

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

interface RichTextButtonSpec {
  readonly path: string;
  readonly hotkey?: string;
  readonly shiftCode?: string;
}

const TOOLBAR_ACTION_SPECS: Readonly<Record<RichTextAction, RichTextButtonSpec>> = {
  heading: { path: 'M6 5v14M18 5v14M6 12h12' },
  bold: { hotkey: 'mod+b', path: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z' },
  italic: { hotkey: 'mod+i', path: 'M10 5h8M6 19h8M14 5l-4 14' },
  code: { hotkey: 'mod+e', path: 'M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5' },
  link: { hotkey: 'mod+k', path: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1' },
  quote: { shiftCode: 'Period', path: 'M5 6v12M9 8h10M9 12h10M9 16h7' },
  'bulleted-list': { shiftCode: 'Digit8', path: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' },
  'numbered-list': { shiftCode: 'Digit7', path: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5a1.5 1.5 0 0 1 3 .5L3.5 19h3' },
  'task-list': {
    shiftCode: 'Digit9',
    path: 'M4.5 4.5h2.5a1 1 0 0 1 1 1v2.5a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1v-2.5a1 1 0 0 1 1-1zM4.5 6.8l1 1 2-2.2M11 6.75h9.5M4.5 14.5h2.5a1 1 0 0 1 1 1v2.5a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1v-2.5a1 1 0 0 1 1-1zM11 16.75h9.5',
  },
  table: {
    path: 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-14a1.5 1.5 0 0 1-1.5-1.5v-12a1.5 1.5 0 0 1 1.5-1.5zM3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15',
  },
  underline: { hotkey: 'mod+u', path: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14' },
  strikethrough: { hotkey: 'mod+shift+x', path: 'M4 12h16M16.5 7.5C16 5.5 14.2 4.5 12 4.5c-2.5 0-4.5 1.3-4.5 3.5 0 1.3.7 2.3 2 3M8 16.5c.6 2 2.4 3 4.5 3 2.5 0 4.5-1.3 4.5-3.5 0-.8-.2-1.4-.6-2' },
  'code-block': { hotkey: 'mod+alt+c', path: 'M4 4h16v16H4zM9.5 9 7 12l2.5 3M14.5 9l2.5 3-2.5 3' },
  'horizontal-rule': { path: 'M4 12h16M8 7h8M8 17h8' },
  'clear-formatting': { hotkey: 'mod+\\', path: 'M6 5h12M12 5l-3 14M15 13l5 5M20 13l-5 5' },
  undo: { hotkey: 'mod+z', path: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11' },
  redo: { hotkey: 'mod+shift+z', path: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13' },
};

const PARSED_HOTKEYS = new Map<string, ParsedHotkey | null>();
function parsedHotkey(source: string): ParsedHotkey | null {
  let cached = PARSED_HOTKEYS.get(source);
  if (cached === undefined) {
    cached = parseHotkey(source);
    PARSED_HOTKEYS.set(source, cached);
  }
  return cached;
}

function shiftedKey(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return code === 'Period' ? '.' : code.replace('Digit', '');
}

/** Single-path SVG geometry and shortcut metadata for every `<lr-rich-text-editor>` toolbar action. */
export function richTextToolbarButtonMeta(
  action: RichTextAction,
  isMac: boolean,
  words: () => FormatShortcutWords,
): { readonly path: string; readonly shortcut?: string; readonly title?: string } {
  const spec = TOOLBAR_ACTION_SPECS[action];
  const parsed = spec.hotkey ? parsedHotkey(spec.hotkey) : null;
  const shifted = shiftedKey(spec.shiftCode);
  let shortcut: string | undefined;
  if (spec.hotkey) shortcut = hotkeyAriaKeyShortcuts(parsed, isMac) ?? undefined;
  else if (shifted) shortcut = `${isMac ? 'Meta' : 'Control'}+Shift+${shifted}`;

  const key = parsed ? parsed.key.toUpperCase() : shifted;
  let title: string | undefined;
  if (key) {
    const shift = Boolean(shifted) || Boolean(parsed?.shift);
    const alt = Boolean(parsed?.alt);
    if (isMac) {
      title = `${alt ? '⌥' : ''}${shift ? '⇧' : ''}⌘${key}`;
    } else {
      const labels = words();
      title = [labels.control, alt ? labels.alt : '', shift ? labels.shift : '', key].filter(Boolean).join('+');
    }
  }
  return {
    path: spec.path,
    ...(shortcut ? { shortcut } : {}),
    ...(title ? { title } : {}),
  };
}

function isExtendedAction(action: RichTextAction): action is RichTextExtendedAction {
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
    if (COMPOSITE_ROLES.has(attributeOf(node, 'role') ?? '')) return true;
  }
  return false;
}

function isAuthoredSlottedStop(
  element: HTMLElement,
  leases: WeakMap<HTMLElement, TabIndexLease>,
): boolean {
  const lease = leases.get(element);
  if (lease) return lease.hasAuthored(element);
  return hasAttributeOf(element, 'tabindex') && element.tabIndex >= 0;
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
    if (hasAttributeOf(element, 'hidden') || hasAttributeOf(element, 'inert')) return;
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
    if (shadowRootOf(element)) {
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
    for (const child of childrenOf(element)) visit(child);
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
