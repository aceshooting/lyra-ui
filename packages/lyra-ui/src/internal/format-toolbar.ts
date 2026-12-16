import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { hotkeyAriaKeyShortcuts, matchesHotkey, parseHotkey, type ParsedHotkey } from './hotkey.js';
import { iconFrame } from './icons.js';
import type { LyraFormatBaseAction } from './format-actions.js';

/** Every action a formatting toolbar can render: the shared base set plus rich-text actions. */
export type FormatToolbarAction =
  | LyraFormatBaseAction
  | 'underline'
  | 'strikethrough'
  | 'code-block'
  | 'horizontal-rule'
  | 'clear-formatting'
  | 'undo'
  | 'redo';

/** Glyph and chord of one toolbar action. */
interface FormatActionSpec {
  /** Letter chords match the typed key (layout-aware); `mod` is Ctrl, or Command on Apple platforms. */
  readonly hotkey?: string;
  /** `Mod+Shift+<symbol>` chords match the physical `code`, so they hold on every keyboard layout. */
  readonly shiftCode?: string;
  readonly glyph: SVGTemplateResult;
}

const FORMAT_ACTION_SPECS: Readonly<Record<FormatToolbarAction, FormatActionSpec>> = {
  heading: { glyph: svg`<path d="M6 5v14M18 5v14M6 12h12"></path>` },
  bold: { hotkey: 'mod+b', glyph: svg`<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"></path>` },
  italic: { hotkey: 'mod+i', glyph: svg`<path d="M10 5h8M6 19h8M14 5l-4 14"></path>` },
  code: { hotkey: 'mod+e', glyph: svg`<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5"></path>` },
  link: { hotkey: 'mod+k', glyph: svg`<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"></path>` },
  quote: { shiftCode: 'Period', glyph: svg`<path d="M5 6v12M9 8h10M9 12h10M9 16h7"></path>` },
  'bulleted-list': { shiftCode: 'Digit8', glyph: svg`<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"></path>` },
  'numbered-list': { shiftCode: 'Digit7', glyph: svg`<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5a1.5 1.5 0 0 1 3 .5L3.5 19h3"></path>` },
  underline: { hotkey: 'mod+u', glyph: svg`<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"></path>` },
  strikethrough: { hotkey: 'mod+shift+x', glyph: svg`<path d="M4 12h16M16.5 7.5C16 5.5 14.2 4.5 12 4.5c-2.5 0-4.5 1.3-4.5 3.5 0 1.3.7 2.3 2 3M8 16.5c.6 2 2.4 3 4.5 3 2.5 0 4.5-1.3 4.5-3.5 0-.8-.2-1.4-.6-2"></path>` },
  'code-block': { hotkey: 'mod+alt+c', glyph: svg`<path d="M4 4h16v16H4zM9.5 9 7 12l2.5 3M14.5 9l2.5 3-2.5 3"></path>` },
  'horizontal-rule': { glyph: svg`<path d="M4 12h16M8 7h8M8 17h8"></path>` },
  'clear-formatting': { hotkey: 'mod+\\', glyph: svg`<path d="M6 5h12M12 5l-3 14M15 13l5 5M20 13l-5 5"></path>` },
  undo: { hotkey: 'mod+z', glyph: svg`<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>` },
  redo: { hotkey: 'mod+shift+z', glyph: svg`<path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"></path>` },
};

const PARSED_HOTKEYS = new Map<string, ParsedHotkey | null>();
function parsedHotkey(source: string): ParsedHotkey | null {
  if (!PARSED_HOTKEYS.has(source)) PARSED_HOTKEYS.set(source, parseHotkey(source));
  return PARSED_HOTKEYS.get(source) as ParsedHotkey | null;
}

/** The offered action whose chord `event` presses, if any. Never matches without `Mod`. */
export function formatShortcutAction<Action extends FormatToolbarAction>(
  event: KeyboardEvent,
  actions: readonly Action[],
  isMac: boolean,
): Action | undefined {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod) return undefined;
  for (const action of actions) {
    const spec = FORMAT_ACTION_SPECS[action];
    if (spec.hotkey && matchesHotkey(parsedHotkey(spec.hotkey), event, isMac)) return action;
    if (spec.shiftCode && event.shiftKey && !event.altKey && event.code === spec.shiftCode) return action;
  }
  return undefined;
}

function shiftedKey(action: FormatToolbarAction): string | undefined {
  const code = FORMAT_ACTION_SPECS[action].shiftCode;
  if (!code) return undefined;
  return code === 'Period' ? '.' : code.replace('Digit', '');
}

/** The chord as `aria-keyshortcuts` names it. */
function formatShortcutKeys(action: FormatToolbarAction, isMac: boolean): string | undefined {
  const spec = FORMAT_ACTION_SPECS[action];
  if (spec.hotkey) return hotkeyAriaKeyShortcuts(parsedHotkey(spec.hotkey), isMac) ?? undefined;
  const key = shiftedKey(action);
  return key ? `${isMac ? 'Meta' : 'Control'}+Shift+${key}` : undefined;
}

/** Localized modifier words a visible shortcut label needs. */
export interface FormatShortcutWords {
  readonly control: string;
  readonly shift: string;
  readonly alt: string;
}

/** The chord as shown to sighted users: platform glyphs on Apple platforms, localized names elsewhere. */
function formatShortcutLabel(
  action: FormatToolbarAction,
  isMac: boolean,
  words: () => FormatShortcutWords,
): string | undefined {
  const spec = FORMAT_ACTION_SPECS[action];
  const shifted = shiftedKey(action);
  const parsed = spec.hotkey ? parsedHotkey(spec.hotkey) : null;
  const key = parsed ? parsed.key.toUpperCase() : shifted;
  if (!key) return undefined;
  const shift = Boolean(shifted) || Boolean(parsed?.shift);
  const alt = Boolean(parsed?.alt);
  if (isMac) return `${alt ? '⌥' : ''}${shift ? '⇧' : ''}⌘${key}`;
  const labels = words();
  return [labels.control, alt ? labels.alt : '', shift ? labels.shift : '', key].filter(Boolean).join('+');
}

/** One rendered formatting button. */
export interface FormatButtonOptions {
  readonly action: FormatToolbarAction;
  readonly label: string;
  readonly tabStop: boolean;
  readonly disabled: boolean;
  readonly isMac: boolean;
  readonly words: () => FormatShortcutWords;
  /** `undefined` renders no `aria-pressed` (a command, not a toggle). */
  readonly pressed?: boolean;
  readonly controls?: string;
  readonly onMouseDown: (event: MouseEvent) => void;
  readonly onClick: (event: MouseEvent) => void;
}

/** A toolbar button: `toolbar-button toolbar-button-<action>` parts, localized name and chord hints. */
export function renderFormatButton(options: FormatButtonOptions): TemplateResult {
  const { action, pressed } = options;
  const shortcut = formatShortcutKeys(action, options.isMac);
  const title = formatShortcutLabel(action, options.isMac, options.words);
  const pressedPart = pressed ? ' toolbar-button-pressed' : '';
  return html`<button
    type="button"
    part="toolbar-button toolbar-button-${action}${pressedPart}"
    data-tool
    data-action=${action}
    tabindex=${options.tabStop ? '0' : '-1'}
    aria-label=${options.label}
    aria-pressed=${pressed === undefined ? nothing : pressed ? 'true' : 'false'}
    aria-controls=${options.controls ?? nothing}
    aria-keyshortcuts=${shortcut ?? nothing}
    title=${title ?? nothing}
    ?disabled=${options.disabled}
    @mousedown=${options.onMouseDown}
    @click=${options.onClick}
  ><span part="toolbar-icon" aria-hidden="true">${iconFrame(FORMAT_ACTION_SPECS[action].glyph)}</span></button>`;
}
