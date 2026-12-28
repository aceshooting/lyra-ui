import { declaredDefaultConverter } from '../../../internal/converters.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { html as staticHtml, literal } from 'lit/static-html.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { syncInputLimit } from '../../../internal/input-limit-announcement.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, noChange, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { parseHotkey, matchesHotkey, hasNonShiftModifier, isEditableKeyEventTarget, registerHotkeyOwner, unregisterHotkeyOwner } from '../../../internal/hotkey.js';
import { detectPlatform } from '../../../internal/platform.js';
import { nextId } from '../../../internal/a11y.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import {
  activateOverlay,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import {
  getOwnDataDescriptor,
  projectFrozenRows,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { styles } from './command-palette.styles.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import {
  isModifiedLinkClick,
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { closeIcon, searchIcon } from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { createHaystackMemo, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_commandPaletteEmpty, LYRA_DEFAULT_commandPaletteInputLimit, LYRA_DEFAULT_commandPaletteLabel, LYRA_DEFAULT_commandPalettePlaceholder, LYRA_DEFAULT_commandPaletteResultCount, LYRA_DEFAULT_commandPaletteResults } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_loading, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Fallbacks only. The rendered heights come from `--lr-command-palette-row-height` /
 *  `-group-height`, which default to `3rem`/`2rem` -- equal to these numbers at a 16px root font
 *  and *unequal* at any other, including a user's raised browser font size. Rows are absolutely
 *  positioned at this pitch, so a stale value overlaps them; the live values are resolved in
 *  `measureRowPitch()`. */
const COMMAND_ROW_HEIGHT = 48;
const GROUP_ROW_HEIGHT = 32;
const RESULT_OVERSCAN_ROWS = 6;
const MAX_COMMAND_PALETTE_COMMANDS = 10_000;
const MAX_COMMAND_PALETTE_KEYWORDS = 10_000;

interface CommandResultRow {
  command: CanonicalCommand;
  index: number;
  top: number;
  groupIndex: number;
}

interface CommandResultGroup {
  index: number;
  label: string;
  headingTop?: number;
  rows: CommandResultRow[];
}

interface CommandResultModel {
  rows: CommandResultRow[];
  groups: CommandResultGroup[];
  totalHeight: number;
}

export interface LyraCommand {
  /** Stable business identity. Must be nonempty and unique within `commands`; the first command
   *  wins when an untyped caller supplies duplicates. */
  commandId: string;
  /** Nonblank text used as the command row's visible and accessible name. */
  label: string;
  description?: string;
  group?: string;
  /** A safe navigation URL renders a native link, including for a group's final “see all” command. */
  href?: string;
  /** Native browsing context for a link command. */
  target?: string;
  /** Author link relationship tokens, merged with target-derived protections. */
  rel?: string;
  shortcut?: string;
  /** Additional search terms. Runtime non-array values and non-string entries are ignored. */
  keywords?: readonly string[];
  disabled?: boolean;
  /** Optional leading TemplateResult glyph, rendered before `label` (`LyraPaletteItem.icon`/
   *  `LyraSegmentedItem.icon` precedent -- not restricted to a square icon-only shape). Text, a
   *  finite number, an element, or a Lit template/directive result; any other value (a symbol, a
   *  proxy or accessor-backed template, a plain object) is ignored and the command renders without
   *  an icon. */
  icon?: unknown;
  onSelect?: () => void;
}

/** The one-read view used after a command crosses the public identity boundary. The original
 * source survives solely for the documented event/callback identity contract and is never read
 * again by search, virtual rows, focus repair, or activation. */
interface CanonicalCommand {
  readonly source: LyraCommand;
  readonly commandId: string;
  readonly label: string;
  readonly description?: string;
  readonly group?: string;
  readonly href?: string;
  readonly target?: string;
  readonly rel?: string;
  readonly shortcut?: string;
  readonly keywords: readonly string[];
  readonly disabled: boolean;
  readonly icon?: unknown;
  readonly onSelect?: () => void;
}

const EMPTY_CANONICAL_COMMANDS: readonly CanonicalCommand[] = Object.freeze([]);
const EMPTY_COMMAND_KEYWORDS: readonly string[] = Object.freeze([]);

function projectCommandKeywords(value: unknown): readonly string[] {
  return projectFrozenRows(value, entry => typeof entry === 'string' ? entry : undefined,
    MAX_COMMAND_PALETTE_KEYWORDS, EMPTY_COMMAND_KEYWORDS);
}

/** Marks an icon value that cannot be rendered without running caller code or throwing. */
const REJECTED_COMMAND_ICON = Symbol('rejected-command-icon');
/** Upper bound on the values an icon (nested templates and arrays included) may carry. */
const MAX_COMMAND_ICON_VALUES = 256;
const MAX_COMMAND_ICON_DEPTH = 8;

function projectIconArray(value: unknown, budget: { remaining: number }, depth: number): unknown[] | typeof REJECTED_COMMAND_ICON {
  const length = getOwnDataDescriptor(value as object, 'length');
  if (length === MISSING_OWN_DATA_DESCRIPTOR || length === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_COMMAND_ICON;
  const count = length.value;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count > budget.remaining) {
    return REJECTED_COMMAND_ICON;
  }
  const out: unknown[] = [];
  for (let index = 0; index < count; index++) {
    const entry = getOwnDataDescriptor(value as object, index);
    if (entry === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_COMMAND_ICON;
    const projected = projectIconValue(entry === MISSING_OWN_DATA_DESCRIPTOR ? undefined : entry.value, budget, depth + 1);
    if (projected === REJECTED_COMMAND_ICON) return REJECTED_COMMAND_ICON;
    out.push(projected);
  }
  return out;
}

/**
 * Returns a renderable copy of a caller icon: text, a finite number, an element, or a Lit template
 * or directive result read through own data properties only (and its nested values, bounded).
 * Anything whose rendering would invoke caller accessors or coerce a hostile object to text --
 * symbols, revoked or trapping proxies, accessor-backed template fields, plain objects -- is
 * rejected, so one bad icon cannot throw out of render().
 */
function projectIconValue(value: unknown, budget: { remaining: number }, depth: number): unknown {
  budget.remaining -= 1;
  if (budget.remaining < 0 || depth > MAX_COMMAND_ICON_DEPTH) return REJECTED_COMMAND_ICON;
  if (value === undefined || value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : REJECTED_COMMAND_ICON;
  if (value === nothing || value === noChange) return value;
  // Event listener bindings inside an icon template.
  if (typeof value === 'function') return depth > 0 ? value : REJECTED_COMMAND_ICON;
  if (typeof value !== 'object') return REJECTED_COMMAND_ICON;
  if (isElementNode(value)) return value;
  if (isRuntimeArray(value)) return projectIconArray(value, budget, depth);
  const type = getOwnDataDescriptor(value, '_$litType$');
  if (type !== MISSING_OWN_DATA_DESCRIPTOR) {
    if (type === UNSAFE_OWN_DATA_DESCRIPTOR || (type.value !== 1 && type.value !== 2 && type.value !== 3)) {
      return REJECTED_COMMAND_ICON;
    }
    const strings = getOwnDataDescriptor(value, 'strings');
    const values = getOwnDataDescriptor(value, 'values');
    if (
      strings === MISSING_OWN_DATA_DESCRIPTOR || strings === UNSAFE_OWN_DATA_DESCRIPTOR ||
      values === MISSING_OWN_DATA_DESCRIPTOR || values === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !isRuntimeArray(strings.value) || !Object.isFrozen(strings.value) ||
      // A genuine template strings array carries its own `raw`; Lit refuses any other.
      typeof getOwnDataDescriptor(strings.value, 'raw') === 'symbol' ||
      !isRuntimeArray(values.value)
    ) {
      return REJECTED_COMMAND_ICON;
    }
    const projected = projectIconArray(values.value, budget, depth);
    if (projected === REJECTED_COMMAND_ICON) return REJECTED_COMMAND_ICON;
    return { ['_$litType$']: type.value, strings: strings.value, values: projected };
  }
  const directive = getOwnDataDescriptor(value, '_$litDirective$');
  if (directive === MISSING_OWN_DATA_DESCRIPTOR || directive === UNSAFE_OWN_DATA_DESCRIPTOR || typeof directive.value !== 'function') {
    return REJECTED_COMMAND_ICON;
  }
  const args = getOwnDataDescriptor(value, 'values');
  if (args === MISSING_OWN_DATA_DESCRIPTOR || args === UNSAFE_OWN_DATA_DESCRIPTOR || !isRuntimeArray(args.value)) {
    return REJECTED_COMMAND_ICON;
  }
  // Directive arguments are the directive's own contract (a class map, an SVG string): they are
  // copied by own data descriptor, never interpreted here.
  const length = getOwnDataDescriptor(args.value, 'length');
  if (length === MISSING_OWN_DATA_DESCRIPTOR || length === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_COMMAND_ICON;
  const count = length.value;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count > budget.remaining) {
    return REJECTED_COMMAND_ICON;
  }
  budget.remaining -= count;
  const copied: unknown[] = [];
  for (let index = 0; index < count; index++) {
    const entry = getOwnDataDescriptor(args.value, index);
    if (entry === UNSAFE_OWN_DATA_DESCRIPTOR) return REJECTED_COMMAND_ICON;
    copied.push(entry === MISSING_OWN_DATA_DESCRIPTOR ? undefined : entry.value);
  }
  return { ['_$litDirective$']: directive.value, values: copied };
}

function projectCommand(candidate: unknown): CanonicalCommand | undefined {
  try {
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) return undefined;
    const commandId = getOwnDataDescriptor(candidate, 'commandId');
    const label = getOwnDataDescriptor(candidate, 'label');
    const description = getOwnDataDescriptor(candidate, 'description');
    const group = getOwnDataDescriptor(candidate, 'group');
    const link: { href?: string; target?: string; rel?: string } = {};
    for (const key of ['href', 'target', 'rel'] as const) {
      const field = getOwnDataDescriptor(candidate, key);
      if (field === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      if (field === MISSING_OWN_DATA_DESCRIPTOR || field.value === undefined) continue;
      if (typeof field.value !== 'string') return undefined;
      link[key] = field.value;
    }
    const href = safeLinkHref(link.href);
    const shortcut = getOwnDataDescriptor(candidate, 'shortcut');
    const keywords = getOwnDataDescriptor(candidate, 'keywords');
    const disabled = getOwnDataDescriptor(candidate, 'disabled');
    const icon = getOwnDataDescriptor(candidate, 'icon');
    const onSelect = getOwnDataDescriptor(candidate, 'onSelect');
    if (
      commandId === MISSING_OWN_DATA_DESCRIPTOR ||
      commandId === UNSAFE_OWN_DATA_DESCRIPTOR ||
      label === MISSING_OWN_DATA_DESCRIPTOR ||
      label === UNSAFE_OWN_DATA_DESCRIPTOR ||
      description === UNSAFE_OWN_DATA_DESCRIPTOR ||
      group === UNSAFE_OWN_DATA_DESCRIPTOR ||
      shortcut === UNSAFE_OWN_DATA_DESCRIPTOR ||
      keywords === UNSAFE_OWN_DATA_DESCRIPTOR ||
      disabled === UNSAFE_OWN_DATA_DESCRIPTOR ||
      icon === UNSAFE_OWN_DATA_DESCRIPTOR ||
      onSelect === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof commandId.value !== 'string' ||
      commandId.value.trim() === '' ||
      typeof label.value !== 'string' ||
      label.value.trim() === ''
    )
      return undefined;
    const descriptionValue = description === MISSING_OWN_DATA_DESCRIPTOR ? undefined : description.value;
    const groupValue = group === MISSING_OWN_DATA_DESCRIPTOR ? undefined : group.value;
    const shortcutValue = shortcut === MISSING_OWN_DATA_DESCRIPTOR ? undefined : shortcut.value;
    const keywordsValue = keywords === MISSING_OWN_DATA_DESCRIPTOR ? undefined : keywords.value;
    const disabledValue = disabled === MISSING_OWN_DATA_DESCRIPTOR ? undefined : disabled.value;
    // A nested boolean is a binding of a template; as the whole icon it renders nothing useful.
    const rawIcon = icon === MISSING_OWN_DATA_DESCRIPTOR || typeof icon.value === 'boolean'
      ? undefined
      : projectIconValue(icon.value, { remaining: MAX_COMMAND_ICON_VALUES }, 0);
    // An icon is decorative (aria-hidden): an unrenderable one is dropped, the command is kept.
    const iconValue = rawIcon === REJECTED_COMMAND_ICON ? undefined : rawIcon;
    const onSelectValue = onSelect === MISSING_OWN_DATA_DESCRIPTOR ? undefined : onSelect.value;
    if (
      (descriptionValue !== undefined && typeof descriptionValue !== 'string') ||
      (groupValue !== undefined && typeof groupValue !== 'string') ||
      (shortcutValue !== undefined && typeof shortcutValue !== 'string') ||
      (disabledValue !== undefined && typeof disabledValue !== 'boolean') ||
      (onSelectValue !== undefined && typeof onSelectValue !== 'function')
    )
      return undefined;
    const keywordValues = projectCommandKeywords(keywordsValue);
    return Object.freeze({
      source: candidate as LyraCommand,
      commandId: commandId.value,
      label: label.value,
      ...(descriptionValue === undefined ? {} : { description: descriptionValue }),
      ...(groupValue === undefined ? {} : { group: groupValue }),
      ...(shortcutValue === undefined ? {} : { shortcut: shortcutValue }),
      ...(href ? { href, target: link.target, rel: resolveGuardedRel(link.rel, link.target) } : {}),
      keywords: keywordValues,
      disabled: disabledValue ?? false,
      ...(iconValue === undefined ? {} : { icon: iconValue }),
      ...(onSelectValue === undefined ? {} : { onSelect: onSelectValue as () => void }),
    });
  } catch {
    return undefined;
  }
}

function projectCommands(value: unknown): readonly CanonicalCommand[] {
  return projectFrozenRows(value, projectCommand, MAX_COMMAND_PALETTE_COMMANDS,
    EMPTY_CANONICAL_COMMANDS, command => command.commandId);
}

/** Folded search corpus per canonical command view; the view is replaced, never mutated. */
const commandHaystacks = createHaystackMemo<CanonicalCommand>((command, locale) => foldSearchText(
  [command.label, command.description ?? '', command.group ?? '', ...command.keywords].join(' '),
  locale
));
export type LyraCommandPaletteCloseReason = 'api' | 'escape' | 'backdrop' | 'select' | 'unmount';

/** The affordance that requested palette dismissal. */
export interface LyraCommandPaletteCloseDetail {
  reason: LyraCommandPaletteCloseReason;
}

export interface LyraCommandPaletteEventMap {
  'lr-select': CustomEvent<Readonly<{ command: LyraCommand }>>;
  'lr-retry-request': CustomEvent<null>;
  'lr-query-change': CustomEvent<Readonly<{ query: string }>>;
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<LyraCommandPaletteCloseDetail>;
  'lr-close-request': CustomEvent<LyraCommandPaletteCloseDetail>;
  'lr-close': CustomEvent<LyraCommandPaletteCloseDetail>;
  'lr-after-show': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  focus: FocusEvent;
  blur: FocusEvent;
}

/** `<lr-command-palette>` — searchable application command menu with keyboard navigation.
 * Shared overlay infrastructure (the same one `<lr-dialog>` uses) coordinates focus-trapping
 * Tab, Escape dismissal, and document scroll-locking for as long as the palette is open.
 * The public command sequence is copied, bounded, and frozen while each command object's identity
 * is retained for its imperative `onSelect` contract. Create and reassign a new command array after
 * sequence or row changes; mutating the assigned array does not update the view.
 *
 * When opened outside an existing native modal dialog, the modal surface uses an internal
 * native dialog so pointer, keyboard, and focus interaction remain available without moving
 * the host. Escape and close requests retain their normal cancelable lifecycle.
 * Closing returns focus to the element that held it when the palette opened, including an opener
 * the host re-shows only after the close.
 *
 * @customElement lr-command-palette
 * @csspart status - Localized manual-search loading or failure message.
 * @csspart retry-button - Requests another manual search after a failure.
 * @event lr-retry-request - The user requested another attempt for the current manual query. Detail is null.
 * @event lr-query-change - User input or clearing changed the search text. Detail is `{ query }`.
 * @event lr-select - A command was chosen; detail is `{ command }`.
 * @event lr-show - Emitted before the palette opens. Cancelable: `preventDefault()` keeps it
 * closed.
 * @event lr-after-show - The palette is open and rendered.
 * @event lr-hide - Non-cancelable notification emitted immediately after a close is accepted
 * (or when an open palette unmounts), with `{ reason }` detail; veto the close through
 * `lr-close-request`.
 * @event lr-close-request - Cancelable proposal before dismissal, with `{ reason }` detail.
 * @event lr-close - Non-cancelable notification after closing (or unmounting), with `{ reason }` detail.
 * @event lr-after-hide - The palette is closed and rendered closed.
 * @event {FocusEvent} focus - Re-dispatched when the search input receives focus. Native `focus` neither
 * bubbles nor crosses the shadow boundary, so a host listener on `<lr-command-palette>` itself
 * never sees it otherwise.
 * @event {FocusEvent} blur - Re-dispatched when the search input loses focus.
 * @csspart backdrop - Modal backdrop.
 * @csspart dialog - Palette dialog.
 * @csspart search - The search row wrapping the leading icon and the `input`.
 * @csspart input - Search input.
 * @csspart clear-button - The button that clears the search field, replacing the native
 *   search-cancel glyph suppressed by this field's own reset; rendered only while it has a value.
 * @csspart list - Command list.
 * @csspart limit - Original command input-loss notice.
 * @csspart list-spacer - Virtual result extent inside the scrolling list.
 * @csspart command-group - A labeled ARIA group containing visible command options.
 * @csspart group - A group heading, rendered before the first command of each `group`.
 * @csspart command - A command option: a button, or a native link when the command has a safe `href`.
 * @csspart icon - A command's leading icon glyph. Only rendered when the command has an `icon`.
 * @csspart label - A command's visible label.
 * @csspart description - A command's secondary description text. Rendered for every command; empty
 *   when the command has no `description`.
 * @csspart shortcut - A command's trailing shortcut hint. Only rendered when the command has a
 *   `shortcut`.
 * @csspart empty - The "no results" message. Only rendered when the filter matches no command.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum font size of the inner text inputs under touch density.
 * @cssprop [--lr-command-palette-z-index=var(--lr-overlay-stack-index, var(--lr-layer-modal))] - Stacking index of the backdrop.
 * @cssprop [--lr-command-palette-max-inline-size=var(--lr-size-48rem)] - Maximum dialog width.
 * @cssprop [--lr-command-palette-max-block-size=70vh] - Maximum dialog height.
 * @cssprop [--lr-command-palette-list-max-block-size=50vh] - Maximum height of the scrolling command list.
 * @cssprop [--lr-command-palette-offset-block-start=12vh] - Gap between the viewport top and the dialog.
 * @cssprop [--lr-command-palette-row-height=var(--lr-size-3rem)] - Virtual command-row height;
 *   live changes rebuild row transforms, scrolling coordinates, and the result extent.
 * @cssprop [--lr-command-palette-group-height=var(--lr-size-2rem)] - Virtual group-heading height;
 *   live changes rebuild heading/row transforms and the result extent.
 * @cssprop [--lr-command-palette-search-padding=var(--lr-space-m)] - Gutter around the query row.
 * @cssprop [--lr-command-palette-search-gap=var(--lr-space-s)] - Gap between the leading glyph and
 *   the query field.
 * @cssprop [--lr-command-palette-search-min-height=auto] - Minimum row height of the query field,
 *   for matching it to a themed search field of a chosen density tier. Point it at
 *   `--lr-form-control-height-s` (or any tier of that ladder) to line the palette's own field up
 *   with the rest of an application's controls.
 * @cssprop [--lr-command-palette-search-font-size=inherit] - Text size of the query field.
 * @cssprop [--lr-command-palette-active-bg=var(--lr-color-brand-quiet)] - Background of the active
 *   (keyboard-highlighted, `data-active="true"`) command row. Declared as an inline `var()` fallback
 *   (never on `:host`), so setting it on the element or an ancestor recolors only the active row
 *   without hijacking the library-wide `--lr-color-brand-quiet` token.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared floating-surface fill of the palette dialog.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge of the palette dialog.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius of the palette dialog.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-xl)] - Elevation of the palette dialog.
 * @status stable
 * @since 4.0.0
 */
export class LyraCommandPalette extends LyraElement<LyraCommandPaletteEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    commandPaletteEmpty: LYRA_DEFAULT_commandPaletteEmpty,
    commandPaletteInputLimit: LYRA_DEFAULT_commandPaletteInputLimit,
    commandPaletteLabel: LYRA_DEFAULT_commandPaletteLabel,
    commandPalettePlaceholder: LYRA_DEFAULT_commandPalettePlaceholder,
    commandPaletteResultCount: LYRA_DEFAULT_commandPaletteResultCount,
    commandPaletteResults: LYRA_DEFAULT_commandPaletteResults,
    loading: LYRA_DEFAULT_loading,
    retry: LYRA_DEFAULT_retry,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'commands',
  ]);
  /** Command objects are returned to `onSelect`; their identity is an explicit API contract. */
  protected static override readonly identityCollectionProperties =
    Object.freeze(['commands']);
  protected static override readonly identityEventDetailProperties =
    Object.freeze({ 'lr-select': Object.freeze(['command']) });

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-select',
    'lr-query-change',
  ]);
  private _open = false;
  /** Whether `lr-after-show` has fired for the current open, so only a real close reports `lr-after-hide`. */
  private hasShown = false;
  /** Whether the palette is open. Post-mount IDL and attribute writes use the same synchronous,
   * cancelable lifecycle as `openPalette()` and `close()`; initial markup stays silent. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (!this.openRequest.active && normalized === this._open) return;
    if (!this.hasUpdated) {
      this.commitOpen(normalized);
      return;
    }
    this.requestOpen(normalized);
  }
  /** Commands to search and activate. The sequence is copied, bounded, and frozen while command
   *  identity is retained. `commandId` must be unique and nonempty; malformed rows and later
   *  duplicates from untyped boundaries are omitted deterministically. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) commands: readonly LyraCommand[] = [];
  /** Exact global activation chord. `mod` resolves to Command on macOS and Control elsewhere,
   * using Client Hints with legacy platform and reduced user-agent fallbacks. A chord with no
   * Control, Command, Alt or `mod` modifier (`/`, `shift+?`) is ignored while focus is in a text
   * field, so it stays typeable; any chord is ignored while the palette sits in a hidden or inert
   * subtree. */
  @property({ converter: declaredDefaultConverter('mod+k') }) hotkey = 'mod+k';
  /** Accessible name for the dialog. Omitted falls back to the localized `commandPaletteLabel`
   *  default. An explicitly empty `aria-label` is used as-is. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  private _query = '';
  /** Current search text. Property writes are silent. Closing the palette clears the query. A
   *  non-string write is treated as an empty query. */
  @property({ useDefault: true })
  get query(): string {
    return this._query;
  }
  set query(value: string) {
    this._query = typeof value === 'string' ? value : '';
  }
  /** Display supplied commands in order without applying the built-in text search. */
  @property({ type: Boolean, attribute: 'manual-filter' }) manualFilter = false;
  @state() private activeIndex = 0;
  @state() private listScrollTop = 0;
  @state() private listViewportHeight = COMMAND_ROW_HEIGHT * 10;
  @state() private rowPitch = COMMAND_ROW_HEIGHT;
  @state() private groupPitch = GROUP_ROW_HEIGHT;
  /** Replaces manual-filter results with a localized busy state while a request is pending. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Replaces manual-filter results with a localized failure and Retry button. Loading takes priority. */
  @property({ type: Boolean }) error = false;

  private get remotePending(): boolean { return this.manualFilter && (this.loading || this.error); }

  private get remoteStatus(): string {
    return this.loading ? this.localize('loading') : this.localize('tableLoadFailed');
  }

  private listId = nextId('command-list');
  private overlay?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlay?.isTopmost()) this.close('escape'); },
    onUnexpectedClose: () => {
      this.close('escape');
      if (this.open) this.modalSurface.show();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(
    this,
    this.nativeModal,
    () => this.renderRoot.querySelector<HTMLElement>('[part="backdrop"]'),
  );
  private activeCommandId?: string;
  private pendingManualQueryResults = false;
  private readonly listResizeObserver = new OwnedResizeObserver(this, (entries) => {
    this.scheduleRowPitchMeasurement();
    const entry = entries.find(candidate => candidate.target === this.observedList);
    if (!entry) return;
    const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    if (height > 0 && this.listViewportHeight !== height) this.listViewportHeight = height;
  });
  private observedList?: HTMLElement;
  private readonly pitchSentinels = new Map<string, HTMLElement>();
  private readonly rowPitchFrame = new OwnedFrame(this);
  private readonly listScrollFrame = new OwnedFrame(this);
  /** Window that owns listeners, observers, and animation frames for the current connection. */
  private runtimeWindow?: Window;
  private filteredForCommands?: readonly CanonicalCommand[];
  private filteredForQuery = '';
  private filteredForLocale = '';
  private readonly emptyResults: CanonicalCommand[] = [];
  private filteredRows: CanonicalCommand[] = [];
  private normalizedForCommands?: readonly LyraCommand[];
  private normalizedRows: readonly CanonicalCommand[] = EMPTY_CANONICAL_COMMANDS;
  private resultModelFor?: readonly CanonicalCommand[];
  private resultModelRowPitch?: number;
  private resultModelGroupPitch?: number;
  private resultModelCache?: CommandResultModel;
  private readonly openRequest = new ModalOpenRequest();
  /** Counts openings, so that a listener of a close cannot make it report on a later opening. */
  private openings = 0;
  private connectionGeneration = 0;
  private panelPressed = false;
  /** One controller for result and input-limit announcements: both use the polite channel, which
   *  is mounted when the palette opens so it is observed before its first message arrives. */
  private readonly announcements = new AnnouncementSinkController(this);
  private get inputLimitMessage(): string {
    return publicCollectionTruncation(this, 'commands') ? this.localize('commandPaletteInputLimit') : '';
  }
  private syncInputLimitAnnouncement(): void {
    const loss = publicCollectionTruncation(this, 'commands');
    syncInputLimit(this.announcements, loss, this.inputLimitMessage, this.open && 'polite');
  }
  private announcedResultText?: string;
  private completedInitialUpdate = false;

  constructor() {
    super();
    // The clear and retry buttons unmount when the query empties or a retry starts loading; a
    // keyboard user who activated one keeps focus in the search field instead of losing it.
    repairControlFocusOnUpdate(this, () => this.open ? [
      this.renderRoot.querySelector<HTMLElement>('[part="input"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="dialog"]'),
    ] : []);
  }

  /** Canonical command collection consumed by search, focus, rendering, and activation. Keeping
   *  the first valid occurrence makes duplicate handling deterministic while retaining caller
   *  object identity in `lr-select` and `onSelect`. */
  private get effectiveCommands(): readonly CanonicalCommand[] {
    if (this.normalizedForCommands !== this.commands) {
      this.normalizedForCommands = this.commands;
      this.normalizedRows = projectCommands(this.commands);
    }
    return this.normalizedRows;
  }

  /** One folded (case- and accent-insensitive) searchable string per command, index-aligned
   *  with `commands`. `filtered` runs on every keystroke, so the corpus is memoized per command
   *  view and locale rather than re-folded per call. */
  private get searchHaystacks(): readonly string[] {
    return commandHaystacks(this.effectiveCommands, this.effectiveLocale);
  }

  private activeLookup?: { rows: CanonicalCommand[]; indexes: Map<string, number> };
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const queryChanged = changed.has('query');
    const commandsChanged = changed.has('commands');
    if (queryChanged) this.resetResultPosition();
    if (changed.has('open')) {
      this.pendingManualQueryResults = false;
      if (this.open) {
        this.modalSurface.open(() => this.activateOverlay());
      } else {
        const hadOverlay = this.overlay !== undefined;
        this.releaseResultsSink();
        this.modalSurface.close(hadOverlay, () => {
          this.overlay?.deactivate();
          this.overlay = undefined;
        }, () => !this.open);
      }
    }
    if (!this.open) return;
    if (!this.manualFilter) {
      this.pendingManualQueryResults = false;
    } else if (commandsChanged) {
      if (this.pendingManualQueryResults) {
        this.pendingManualQueryResults = false;
        if (!queryChanged) this.resetResultPosition();
      }
    } else if (queryChanged) {
      this.pendingManualQueryResults = true;
    }
    const rows = this.filtered;
    if (this.activeLookup?.rows !== rows) {
      const indexes = new Map<string, number>();
      for (let index = 0; index < rows.length; index++) indexes.set(rows[index]!.commandId, index);
      this.activeLookup = { rows, indexes };
    }
    let nextIndex = this.activeCommandId ? this.activeLookup.indexes.get(this.activeCommandId) ?? -1 : -1;
    if (nextIndex < 0 || rows[nextIndex]?.disabled) {
      const start = Math.min(
        Math.max(this.activeIndex, 0),
        Math.max(0, rows.length - 1)
      );
      nextIndex = this.seekEnabled(rows, start, 1);
      if (nextIndex === -1) nextIndex = this.seekEnabled(rows, start - 1, -1);
    }
    this.activeIndex = nextIndex;
    this.activeCommandId =
      nextIndex >= 0 ? rows[nextIndex]!.commandId : undefined;
  }

  // Runs after render so the manager can resolve the rendered [part="dialog"] panel.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      this.enterTopLayer();
      this.overlay?.focusInitial();
    }
    // Mount the polite region ahead of any message (after the native modal, if any, is shown, so
    // it lands in that modal's context). A region created and filled in one task is often missed.
    if (this.open) this.announcements.current('polite');
    this.syncInputLimitAnnouncement();
    // Lit skips an unchanged binding (and live() skips when field.value already equals this.query,
    // which prevents Firefox from re-resolving dir="auto" when dir transitions from absent to auto
    // after user input). Rewrite on a value mismatch or empty-to-non-empty transition.
    const field = this.open ? this.renderRoot.querySelector<HTMLInputElement>('[part="input"]') : null;
    if (field && (field.value !== this.query || (changed.has('query') && !changed.get('query') && this.query !== ''))) {
      const start = field.selectionStart;
      const end = field.selectionEnd;
      field.value = this.query;
      if (field.matches(':focus') && start !== null && end !== null) {
        field.setSelectionRange(start, end);
      }
    }
    if (changed.has('open') && this.isConnected && (this.open || this.hasShown)) {
      this.hasShown = this.open;
      this.emit(this.open ? 'lr-after-show' : 'lr-after-hide');
    }
    // The list is a fixed-height, scrollable box -- without this, arrowing past its visible rows
    // moves activeIndex/aria-activedescendant correctly but leaves the highlighted row scrolled
    // out of view.
    if (changed.has('activeIndex')) this.scrollActiveIntoView();
    if (this.open && (this.remotePending || this.query.trim() !== '')) {
      const count = this.filtered.length;
      const resultText = this.remotePending ? this.remoteStatus : count === 0
        ? this.localize('commandPaletteEmpty')
        : this.localize('commandPaletteResultCount', undefined, {
            count: getPlainNumberFormat(this.effectiveLocale).format(count),
            pluralCount: count,
          });
      if (this.completedInitialUpdate && resultText !== this.announcedResultText) {
        this.announcements.announcePolite(resultText);
      }
      this.announcedResultText = resultText;
    } else if (this.query.trim() === '') this.announcedResultText = undefined;
    this.completedInitialUpdate = true;
    const list = this.renderRoot.querySelector<HTMLElement>('[part="list"]');
    this.observeList(list ?? undefined);
  }

  private observeList(list: HTMLElement | undefined): void {
    if (list !== this.observedList) {
      this.listResizeObserver.clear();
      this.pitchSentinels.clear();
      this.observedList = list;
      if (list) {
        this.listResizeObserver.observe(list);
        // Measure up front as a fast path for browsers that delay the first ResizeObserver
        // callback. Queued, not synchronous: this runs inside Lit's updated() lifecycle, and a
        // reactive write from there logs "scheduled an update after an update completed". The
        // observer stays responsible for every later measurement.
        queueMicrotask(() => {
          if (this.isConnected && this.observedList === list)
            this.measureRowPitch();
        });
      }
    }
    for (const part of ['command', 'group']) {
      const next = this.renderRoot.querySelector<HTMLElement>(`[part="${part}"]`);
      const previous = this.pitchSentinels.get(part);
      if (previous === (next ?? undefined)) continue;
      if (previous) this.listResizeObserver.unobserve(previous);
      if (next) {
        this.pitchSentinels.set(part, next);
        this.listResizeObserver.observe(next);
      } else {
        this.pitchSentinels.delete(part);
      }
    }
  }

  /** Resolves the two row pitches from their custom properties so the absolutely-positioned rows
   *  stay aligned with their painted heights. */
  private measureRowPitch(): void {
    const style = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!style) return;
    const pitch = (name: string) => resolveCssTokenLength(
      style.getPropertyValue(`--lr-command-palette-${name}-height`).trim() ||
        style.getPropertyValue(`--_lr-command-palette-${name}-height`).trim(),
      { host: this },
    );
    const row = pitch('row');
    const group = pitch('group');
    if (row !== undefined && row > 0 && row !== this.rowPitch)
      this.rowPitch = row;
    if (group !== undefined && group > 0 && group !== this.groupPitch)
      this.groupPitch = group;
  }

  private scheduleRowPitchMeasurement(): void {
    if (this.rowPitchFrame.pending) return;
    const view = this.runtimeWindow ?? this.ownerDocument.defaultView;
    if (!view) {
      this.measureRowPitch();
      return;
    }
    this.rowPitchFrame.schedule(() => {
      this.measureRowPitch();
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.connectionGeneration += 1;
    const view = this.ownerDocument.defaultView;
    this.runtimeWindow = view ?? undefined;
    this.shortcutIsMac = detectPlatform(view?.navigator) === 'mac';
    if (view) {
      registerHotkeyOwner(view, this, event => this.matchesShortcut(event), () => this.openPalette());
    }
    if (this.hasUpdated) {
      this.syncInputLimitAnnouncement();
      this.observeList(
        this.renderRoot.querySelector<HTMLElement>('[part="list"]') ?? undefined
      );
    }
    // Re-resolves native-modal mode for the new position (a reconnect runs no update between the
    // two callbacks), then presents and focuses the surface again once that update has rendered.
    this.modalSurface.reconnect({
      isOpen: () => this.open,
      overlay: () => this.overlay,
      activate: () => this.activateOverlay(),
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    const view = this.runtimeWindow;
    if (view) unregisterHotkeyOwner(view, this);
    this.modalSurface.disconnect();
    this.overlay?.suspend();
    this.releaseResultsSink();
    this.listResizeObserver.clear();
    this.observedList = undefined;
    this.pitchSentinels.clear();
    this.listScrollFrame.cancel();
    this.rowPitchFrame.cancel();
    this.runtimeWindow = undefined;

    if (this._open && !this.isConnected) {
      const generation = ++this.connectionGeneration;
      queueMicrotask(() => {
        if (generation !== this.connectionGeneration || this.isConnected || !this._open) return;
        this.overlay?.deactivate({ restoreFocus: false });
        this.overlay = undefined;
        this.query = '';
        this.commitOpen(false);
        this.hasShown = false;
        this.toggleAttribute('open', false);
        const openings = this.openings;
        this.emit('lr-hide', { reason: 'unmount' });
        if (openings === this.openings) this.emit('lr-close', { reason: 'unmount' });
        if (openings === this.openings) this.emit('lr-after-hide');
      });
    }
  }

  private releaseResultsSink(): void {
    this.announcements.releaseChannel('polite');
    this.announcedResultText = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private enterTopLayer(): void {
    this.modalSurface.show();
  }

  private activateOverlay(): void {
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateOverlay({
      host: this,
      panel: () =>
        this.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]') ?? null,
      onEscape: () => this.close('escape'),
      onBackdrop: () => this.close('backdrop'),
      lockScroll: true,
      suspendWhenUnrendered: true,
    });
  }

  /** Opens the palette, firing a cancelable `lr-show`; no-op when already open or opening. */
  openPalette(): void {
    this.requestOpen(true);
  }

  /** Requests closing the palette with the given `reason` (default `api`), firing a cancelable `lr-close-request`; no-op when already closed. */
  close(reason: LyraCommandPaletteCloseReason = 'api'): void {
    this.requestOpen(false, reason);
  }

  /** Same as `openPalette()`, for the `show()`/`hide()` surface every Lyra overlay exposes. */
  show(): void {
    this.openPalette();
  }

  /** Same as `close('api')`. */
  hide(): void {
    this.close();
  }

  private requestOpen(next: boolean, reason: LyraCommandPaletteCloseReason = 'api'): boolean {
    if (this.openRequest.coalesce(next)) return false;
    if (next === this._open) return false;
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    this.openRequest.begin(next);
    const abort = (): false => {
      this.openRequest.finish();
      this.toggleAttribute('open', this._open);
      return false;
    };
    const interrupted = (): boolean =>
      this.openRequest.superseded(next) ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    const prevented = next
      ? this.emit('lr-show', null, { cancelable: true }).defaultPrevented
      : this.emit('lr-close-request', { reason }, { cancelable: true }).defaultPrevented;
    if (prevented || interrupted()) return abort();
    if (next) {
      this.resetResultPosition();
    } else {
      this.query = '';
    }
    this.commitOpen(next);
    this.openRequest.finish();
    if (!next) {
      const openings = this.openings;
      this.emit('lr-hide', { reason });
      if (openings === this.openings && (!wasConnected || (this.isConnected && this.ownerDocument === startDocument))) {
        this.emit('lr-close', { reason });
      }
    }
    return true;
  }

  private resetResultPosition(): void {
    this.listScrollTop = 0;
    const list = this.renderRoot?.querySelector<HTMLElement>('[part="list"]');
    if (list) list.scrollTop = 0;
    const rows = this.filtered;
    this.setActiveIndex(rows, this.seekEnabled(rows, 0, 1));
  }

  private commitOpen(next: boolean): void {
    if (next === this._open) return;
    const old = this._open;
    this._open = next;
    if (next) this.openings += 1;
    this.requestUpdate('open', old);
  }

  private pendingRegistrations: LyraCommand[] = [];
  private registrationBase?: readonly LyraCommand[];
  private registrationQueued = false;
  /** Adds commands in one microtask batch; assign commands directly for an immediate bulk update. */
  registerCommand(command: LyraCommand): () => void {
    if (this.registrationBase !== this.commands) {
      this.pendingRegistrations = [];
      this.registrationBase = this.commands;
    }
    this.pendingRegistrations.push(command);
    if (!this.registrationQueued) {
      this.registrationQueued = true;
      queueMicrotask(() => {
        this.registrationQueued = false;
        const pending = this.pendingRegistrations;
        this.pendingRegistrations = [];
        if (this.commands === this.registrationBase && pending.length) {
          this.commands = [...(Array.isArray(this.commands) ? this.commands : []), ...pending];
        }
        this.registrationBase = undefined;
      });
    }
    return () => {
      this.pendingRegistrations = this.pendingRegistrations.filter(item => item !== command);
      if (Array.isArray(this.commands) && this.commands.includes(command)) {
        const pendingTargetsCurrent = this.registrationBase === this.commands;
        this.commands = this.commands.filter(item => item !== command);
        if (pendingTargetsCurrent) this.registrationBase = this.commands;
      }
    };
  }
  private shortcutIsMac = false;
  private shortcutMemo?: { source: string; parsed: ReturnType<typeof parseHotkey> };
  private matchesShortcut(event: KeyboardEvent): boolean {
    if (!this.shortcutMemo || this.shortcutMemo.source !== this.hotkey) this.shortcutMemo = { source: this.hotkey, parsed: parseHotkey(this.hotkey) };
    const parsed = this.shortcutMemo.parsed;
    // A bare or Shift-only chord (`/`, `k`, `shift+?`) is also a typed character: it never fires
    // while the user is typing into a text field. A palette in a hidden or inert subtree never
    // claims the chord either.
    return parsed !== null && matchesHotkey(parsed, event, this.shortcutIsMac) &&
      (hasNonShiftModifier(parsed) || !isEditableKeyEventTarget(event)) &&
      isAccessibilityVisible(this);
  }

  private get filtered(): CanonicalCommand[] {
    if (this.remotePending) return this.emptyResults;
    const locale = this.effectiveLocale;
    const query = this.manualFilter ? '' : prepareNeedle(this.query, locale);
    const commands = this.effectiveCommands;
    if (
      this.filteredForCommands !== commands ||
      this.filteredForQuery !== query ||
      this.filteredForLocale !== locale
    ) {
      this.filteredForCommands = commands;
      this.filteredForQuery = query;
      this.filteredForLocale = locale;
      if (!query) {
        this.filteredRows = [...commands];
      } else {
        const haystacks = this.searchHaystacks;
        this.filteredRows = commands.filter((_, index) =>
          haystacks[index]!.includes(query)
        );
      }
    }
    return this.filteredRows;
  }

  private select(command: CanonicalCommand): boolean {
    if (!this.selectionStillCurrent(command)) return false;
    // A listener or `onSelect` can close this palette and open it again, for example for a submenu.
    const openings = this.openings;
    this.emit('lr-select', { command: command.source });
    if (openings !== this.openings || !this.selectionStillCurrent(command)) return false;
    try {
      command.onSelect?.();
    } finally {
      if (this.isConnected && this.open && openings === this.openings) this.close('select');
    }
    return true;
  }
  /** Whitespace-only is blank, so it falls back to the localized name; an explicit empty string
   *  stays the documented opt-out. */
  private get dialogName(): string {
    if (this.accessibleLabel === '') return '';
    return normalizeLabel(this.accessibleLabel) ?? this.localize('commandPaletteLabel');
  }

  private selectionStillCurrent(command: CanonicalCommand): boolean {
    if (!this.isConnected || !this.open || this.remotePending) return false;
    const current = this.effectiveCommands.find((row) => row.commandId === command.commandId);
    return current?.source === command.source && !current.disabled && current.onSelect === command.onSelect &&
      current.href === command.href && current.target === command.target && current.rel === command.rel;
  }

  /** First enabled index at or past `from`, walking in `step` direction; -1 when every row that
   *  way is disabled (callers then keep the current index, preserving clamp-at-the-ends arrow
   *  behavior). Keeps the active option off disabled rows so Enter always has a live target. */
  private seekEnabled(rows: readonly CanonicalCommand[], from: number, step: 1 | -1): number {
    for (let index = from; index >= 0 && index < rows.length; index += step)
      if (!rows[index]!.disabled) return index;
    return -1;
  }

  private setActiveIndex(rows: readonly CanonicalCommand[], index: number): void {
    this.activeIndex = index;
    this.activeCommandId =
      index >= 0 ? rows[index]!.commandId : undefined;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.shiftKey || shouldIgnoreNavigationKey(event)) return;
    // Only the search combobox (and the dialog surface itself) drive the listbox; a key on another
    // focused control, such as the clear button, keeps its native meaning.
    const input = this.renderRoot.querySelector<HTMLInputElement>('[part="input"]');
    if (event.target !== input && event.target !== event.currentTarget) return;
    // A query or command write earlier in this task has not rendered yet: the active index and the
    // positional option ids would still describe the previous rows. Settle that update first, so
    // the key acts on the rows the user is about to see.
    if (this.isUpdatePending) {
      this.performUpdate();
      if (!this.open) return;
    }
    const rows = this.filtered;
    if (event.key === 'Home' || event.key === 'End') {
      if (input && event.target === input) {
        const boundary = event.key === 'Home' ? 0 : input.value.length;
        if (input.selectionStart !== boundary || input.selectionEnd !== boundary) return;
      }
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' ||
      (rows.length && (event.key === 'Home' || event.key === 'End'))) {
      event.preventDefault();
      const index = resolveListMove(event, {
        current: this.activeIndex, count: rows.length, orientation: 'vertical',
        wrap: false, clamp: true, isAvailable: index => !rows[index]!.disabled,
      });
      if (index !== null) {
        this.pendingManualQueryResults = false;
        this.setActiveIndex(rows, index);
      }
    } else if (event.key === 'Enter') {
      const active = rows[this.activeIndex];
      if (active && !isRepeatedActivationKey(event)) {
        event.preventDefault();
        if (active.href) {
          this.renderRoot.querySelector<HTMLAnchorElement>(`a[id="${this.optionId(this.activeIndex)}"]`)?.click();
        } else this.select(active);
      }
    } else if (rows.length && (event.key === 'PageUp' || event.key === 'PageDown')) {
      event.preventDefault();
      const step = event.key === 'PageDown' ? 1 : -1;
      const page = Math.max(1, Math.floor(this.listViewportHeight / this.rowPitch));
      const from = Math.min(rows.length - 1, Math.max(0, this.activeIndex + step * page));
      let next = this.seekEnabled(rows, from, step);
      if (next === -1) {
        // Nothing enabled at or past the page target: stop on the farthest enabled row short of it.
        const fallback = this.seekEnabled(rows, from - step, step === 1 ? -1 : 1);
        if (fallback !== -1 && (fallback - this.activeIndex) * step > 0) next = fallback;
      }
      if (next !== -1) {
        this.pendingManualQueryResults = false;
        this.setActiveIndex(rows, next);
      }
    }
  };

  private onInput = (event: Event): void => {
    event.stopPropagation();
    this.editQuery((event.target as HTMLInputElement).value);
  };

  private editQuery(query: string): void {
    if (this.query === query) return;
    this.query = query;
    this.emit('lr-query-change', { query });
  }

  // The native `::-webkit-search-cancel-button` reset in command-palette.styles.ts removes the
  // browser's own clear affordance with no replacement -- this button, and the search input's
  // refocus afterward, restore a real one-click way to reset the filter.
  private onClearSearch = (): void => {
    if (this.query === '') return;
    this.editQuery('');
    this.renderRoot.querySelector<HTMLInputElement>('[part="input"]')?.focus();
  };

  private onSearchFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };
  private onSearchBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private get resultModel(): CommandResultModel {
    const rows = this.filtered;
    if (
      this.resultModelFor === rows &&
      this.resultModelRowPitch === this.rowPitch &&
      this.resultModelGroupPitch === this.groupPitch &&
      this.resultModelCache
    )
      return this.resultModelCache;
    const resultRows: CommandResultRow[] = [];
    const groups: CommandResultGroup[] = [];
    let top = 0;
    let previousGroup: string | undefined;
    let group: CommandResultGroup | undefined;
    for (let index = 0; index < rows.length; index++) {
      const command = rows[index]!;
      const label = command.group ?? '';
      if (!group || label !== previousGroup) {
        group = {
          index: groups.length,
          label,
          headingTop: label ? top : undefined,
          rows: [],
        };
        groups.push(group);
        previousGroup = label;
        if (label) top += this.groupPitch;
      }
      const row = { command, index, top, groupIndex: group.index };
      group.rows.push(row);
      resultRows.push(row);
      top += this.rowPitch;
    }
    this.resultModelFor = rows;
    this.resultModelRowPitch = this.rowPitch;
    this.resultModelGroupPitch = this.groupPitch;
    this.resultModelCache = { rows: resultRows, groups, totalHeight: top };
    return this.resultModelCache;
  }

  private visibleGroups(model: CommandResultModel): CommandResultGroup[] {
    if (model.rows.length === 0) return [];
    const minimum = Math.max(
      0,
      this.listScrollTop - this.rowPitch * RESULT_OVERSCAN_ROWS
    );
    const maximum =
      this.listScrollTop +
      this.listViewportHeight +
      this.rowPitch * RESULT_OVERSCAN_ROWS;
    let low = 0;
    let high = model.rows.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (model.rows[middle]!.top + this.rowPitch < minimum) low = middle + 1;
      else high = middle;
    }
    const groups: CommandResultGroup[] = [];
    let group: CommandResultGroup | undefined;
    const appendRow = (row: CommandResultRow): void => {
      if (group?.index !== row.groupIndex) {
        group = { ...model.groups[row.groupIndex]!, rows: [] };
        groups.push(group);
      }
      group.rows.push(row);
    };
    // Flat rows retain group order. Insert an off-window active row on its original
    // side of the window so adjacent rows from that same group share one heading.
    const active = model.rows[this.activeIndex];
    if (active && this.activeIndex < low) appendRow(active);
    let index = low;
    for (; index < model.rows.length; index++) {
      const row = model.rows[index]!;
      if (row.top > maximum) break;
      appendRow(row);
    }
    if (active && this.activeIndex >= index) appendRow(active);
    return groups;
  }

  private optionId(index: number): string {
    return `${this.listId}-opt-${index}`;
  }

  private scrollActiveIntoView(): void {
    if (this.activeIndex < 0) return;
    const list = this.renderRoot.querySelector<HTMLElement>('[part="list"]');
    const row = this.resultModel.rows[this.activeIndex];
    if (!list || !row) return;
    // Rows sit in the spacer, which starts after the list's own padding.
    const top = row.top + ((list.firstElementChild as HTMLElement | null)?.offsetTop ?? 0);
    const bottom = top + this.rowPitch;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, bottom - list.clientHeight);
    }
  }

  private onListScroll = (event: Event): void => {
    const list = event.currentTarget as HTMLElement;
    if (this.listScrollFrame.pending) return;
    const view = this.runtimeWindow ?? this.ownerDocument.defaultView;
    if (!view) {
      this.listScrollTop = list.scrollTop;
      return;
    }
    this.listScrollFrame.schedule(() => {
      this.listScrollTop = list.scrollTop;
    });
  };

  private renderCommand(row: CommandResultRow, total: number): TemplateResult {
    const command = row.command;
    const active = row.index === this.activeIndex;
    const element = command.href && !command.disabled ? literal`a` : literal`button`;
    return staticHtml`<${element}
      href=${command.href && !command.disabled ? command.href : nothing}
      target=${command.href && !command.disabled ? command.target ?? nothing : nothing}
      rel=${command.href && !command.disabled ? command.rel ?? nothing : nothing}
      id=${this.optionId(row.index)}
      part="command"
      role="option"
      style=${styleMap({ transform: `translateY(${row.top}px)` })}
      data-active=${active ? 'true' : 'false'}
      aria-selected=${active ? 'true' : 'false'}
      aria-disabled=${command.disabled ? 'true' : 'false'}
      aria-setsize=${total}
      aria-posinset=${row.index + 1}
      tabindex="-1"
      ?disabled=${command.disabled}
      @click=${(event: MouseEvent) => {
        if (!this.selectionStillCurrent(command)) { event.preventDefault(); return; }
        if (event.defaultPrevented || (command.href && isModifiedLinkClick(event))) return;
        if (!this.select(command)) event.preventDefault();
      }}
    >${command.icon || command.icon === 0
        ? html`<span part="icon" aria-hidden="true" inert
            >${command.icon as TemplateResult}</span
          >`
        : nothing}<span part="label">${command.label}</span
      ><span part="description">${command.description ?? ''}</span
      >${command.shortcut
        ? html`<span part="shortcut">${command.shortcut}</span>`
        : nothing}</${element}>`;
  }

  override render(): TemplateResult {
    if (!this.open) return html``;
    const rows = this.filtered;
    const model = this.resultModel;
    const visibleGroups = this.visibleGroups(model);
    const activeId =
      this.activeIndex >= 0 ? this.optionId(this.activeIndex) : nothing;
    return this.nativeModal.render(html`<div
      part="backdrop"
      @pointerdown=${(event: Event) => {
        this.panelPressed = event.target !== event.currentTarget;
      }}
      @click=${(event: Event) => {
        const panelPressed = this.panelPressed;
        this.panelPressed = false;
        if (event.target === event.currentTarget && !panelPressed)
          this.overlay?.dismissBackdrop();
      }}
    ><section
        part="dialog"
        role=${this.nativeModal.requested ? nothing : 'dialog'}
        aria-modal=${this.nativeModal.requested ? nothing : 'true'}
        aria-label=${this.nativeModal.requested ? nothing : this.dialogName}
        tabindex="-1"
        @keydown=${this.onKeyDown}
      ><div part="search"
          >${searchIcon()}<input
            part="input"
            type="search"
            dir=${this.query ? 'auto' : nothing}
            .value=${live(this.query)}
            placeholder=${this.localize('commandPalettePlaceholder')}
            spellcheck="false"
            autocorrect="off"
            autocapitalize="off"
            autocomplete="off"
            role="combobox"
            aria-expanded="true"
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-label=${this.dialogName || this.localize('commandPaletteLabel')}
            aria-controls=${this.listId}
            aria-activedescendant=${activeId}
            @input=${this.onInput}
            @focus=${this.onSearchFocus}
            @blur=${this.onSearchBlur}
          />${this.query !== ''
            ? html`<button
                type="button"
                part="clear-button"
                aria-label=${this.localize('clear')}
                @click=${this.onClearSearch}
              ><span aria-hidden="true" inert>${closeIcon()}</span></button>`
            : nothing}</div
        >${this.inputLimitMessage ? html`<p part="limit">${this.inputLimitMessage}</p>` : nothing}<div
          part="list"
          id=${this.listId}
          role="listbox"
          aria-busy=${this.manualFilter && this.loading ? 'true' : 'false'}
          aria-label=${this.localize('commandPaletteResults')}
          @scroll=${this.onListScroll}
        >${rows.length
            ? html`<div
                part="list-spacer"
                role="presentation"
                style=${styleMap({ 'block-size': `${model.totalHeight}px` })}
              >${visibleGroups.map((group) => {
                  const headingId = `${this.listId}-group-${group.index}`;
                  return html`<div
                    part="command-group"
                    role=${group.label ? 'group' : 'presentation'}
                    aria-labelledby=${group.label ? headingId : nothing}
                  >${group.label
                      ? html`<div
                          id=${headingId}
                          part="group"
                          style=${styleMap({
                            transform: `translateY(${group.headingTop ?? 0}px)`,
                          })}
                        >${group.label}</div>`
                      : nothing}${group.rows.map((row) =>
                      this.renderCommand(row, rows.length)
                    )}</div>`;
                })}</div>`
            : this.remotePending ? nothing : html`<div part="empty">${this.localize('commandPaletteEmpty')}</div>`}</div
        >${this.remotePending ? html`<div part="status"
          >${this.remoteStatus}${!this.loading ? html`<button part="retry-button" type="button" @click=${() => {
            if (this.open && this.manualFilter && this.error && !this.loading) this.emit('lr-retry-request', null);
          }}>${this.localize('retry')}</button>` : nothing}</div>` : nothing}${this.nativeModal.renderHelperSlot()}</section
    ></div>`, { label: this.dialogName });
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-command-palette': LyraCommandPalette;
  }
}
