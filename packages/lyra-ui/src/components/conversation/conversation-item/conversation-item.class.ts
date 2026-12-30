import { normalizeLabel } from '../../../internal/accessible-name.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { AutocorrectState, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { pencilIcon, statusErrorIcon, statusPendingIcon, statusRunningIcon } from '../../../internal/icons.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { formatTimeOfDay, getDateTimeFormat } from '../../../internal/intl-cache.js';
import { safeDurationMs } from '../../../internal/duration.js';
import { formatDuration } from '../../../internal/elapsed-duration.js';
import { isRepeatedActivationKey, shouldIgnoreActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { styles } from './conversation-item.styles.js';
import { autocorrectConverter, blankNumberConverter, literalSetConverter, spellcheckConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { SlottedOverlayController } from '../../../internal/slotted-overlay-controller.js';
import { normalizeLyraTimestamp, type LyraTimestamp } from '../timestamp.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_rename, LYRA_DEFAULT_untitledConversation } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentRunStatusWaitingInput, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_open, LYRA_DEFAULT_popover, LYRA_DEFAULT_select, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusRunning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** What the session is doing in the background; `idle` shows nothing. */
export type ConversationItemStatus = 'idle' | 'running' | 'waiting' | 'error';

const CONVERSATION_ITEM_STATUS = literalSetConverter<ConversationItemStatus>(['idle', 'running', 'waiting', 'error'], 'idle');

const STATUS_ICON = { running: statusRunningIcon, waiting: statusPendingIcon, error: statusErrorIcon };
const STATUS_LABEL_KEY: Readonly<Record<Exclude<ConversationItemStatus, 'idle'>, string>> = {
  running: 'statusRunning',
  waiting: 'agentRunStatusWaitingInput',
  error: 'statusError',
};

export interface ConversationItemRenameDetail {
  conversationId: string;
  label: string;
}

export interface ConversationItemSelectDetail {
  conversationId: string;
}

export interface LyraConversationItemEventMap {
  'lr-select': CustomEvent<ConversationItemSelectDetail>;
  'lr-rename': CustomEvent<ConversationItemRenameDetail>;
  blur: FocusEvent;
  focus: FocusEvent;
}

/** The default timestamp: the time of day for today, month and day within this year, otherwise
 *  month, day and year. */
function formatConversationTimestamp(date: Date, locale: string): string {
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return formatTimeOfDay(date, locale);
  return getDateTimeFormat(
    locale,
    date.getFullYear() === now.getFullYear()
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  ).format(date);
}

/**
 * `<lr-conversation-item>` — a selectable row representing one chat
 * session in a history sidebar list. Usable standalone or as the
 * `renderItem()` payload of a sibling virtualized-list component; this
 * module has no dependency on that (or any) other component.
 *
 * Takes `label`/`excerpt`/`timestamp` as individual primitive props rather
 * than one opaque bound object, deliberately consistent with how
 * `<lr-chat-message>` takes individual props instead of a single
 * `.message` blob.
 *
 * `conversationId` is the stable domain identity carried by both selection and rename events;
 * native `id` remains available for document identity and CSS/ARIA references.
 *
 * `role="button"` on `[part="select-button"]` so the item has valid semantics both
 * standalone and when placed in a larger history-list layout. A conversation
 * row activates one current session; it is not itself a listbox option and
 * therefore does not require a particular owner role.
 *
 * `role="button"` forbids focusable
 * descendants -- verified against axe-core's `nested-interactive` rule,
 * which flags it. That's why the rename button and the `actions` slot are
 * rendered as DOM *siblings* of `[part="select-button"]` (both inside
 * `[part="base"]`) rather than nested inside it: `[part="select-button"]` only ever
 * contains plain text/`<time>` content. The in-place rename `<input>` is the
 * same problem one level deeper -- it replaces the label *inside*
 * `[part="select-button"]` while renaming -- so `[part="select-button"]` sheds its
 * `role`/`tabindex`/`aria-current`/`aria-label` entirely for the duration
 * of an edit. A row mid-edit is a text field, so suspending the button
 * semantics is also the more accurate
 * description of what's on screen.
 *
 * Without an authored host `aria-label`, the selectable region is named from its visible content in
 * reading order -- start, title, excerpt, meta, status and timestamp -- so a screen-reader or speech user
 * gets the same row summary a sighted user reads. A host `aria-label` replaces that name; the status
 * then describes the region. A status change is never announced by itself.
 *
 * Inline rename is a dedicated pencil/edit icon button (not a double-click
 * on the label) -- double-click has no keyboard/screen-reader equivalent
 * and would silently swallow the row's own single-click `lr-select`,
 * whereas a button is independently focusable, has its own accessible name,
 * and composes cleanly with click-to-select.
 *
 * While an `lr-dropdown`, `lr-popover` or `lr-context-menu` opened from the `actions` slot is open
 * (including one composed inside another component's shadow root), the row is in its menu-open state:
 * the host matches `:state(menu-open)`, `[part="base"]` also carries `base-menu-open`, and the row
 * keeps its hover tint. The menu opens into the browser top layer, where Chromium and WebKit stop
 * matching `:hover` and `:focus-within` on the row while the pointer or focus is inside it, so key
 * a hover- or focus-revealed actions trigger on this state as well -- otherwise the trigger hides
 * while its menu is open, and a `display`-based reveal hides the menu with it.
 *
 * @customElement lr-conversation-item
 * @slot actions - Overflow/icon-button controls (for example a pin/delete
 * button or a `lr-menu` trigger) rendered at the trailing edge of the row.
 * @slot start - Content such as an avatar, purpose icon, or status indicator, rendered inside the
 *   selectable region before the label/excerpt content. Only non-focusable content should be
 *   slotted here because the selectable region owns `role="button"`.
 * @slot content - Replaces the built-in label, excerpt, and meta content area with host-supplied
 *   row content. The content names the selectable region unless the host supplies `aria-label`.
 *   Only non-focusable content should be slotted here because the selectable region
 *   owns `role="button"`.
 * @slot excerpt - Full override of the excerpt presentation (e.g. a search-hit snippet with `<mark>`
 *   highlighting). Wins over the `excerpt` property whenever it has assigned content, even if
 *   `excerpt` is also set. Only non-focusable content should be slotted here — see the `excerpt`
 *   property's own doc for why.
 * @slot meta - Small, non-focusable structured fields for the row (e.g. a day label, cost, request
 *   count) rendered below the label/excerpt. Entirely app-supplied; this component computes none of
 *   it. Only non-focusable content should be slotted here, for the same `nested-interactive` reason
 *   as `excerpt`.
 * @event lr-select - The row was activated: a click on `[part="select-button"]`
 * (i.e. outside the rename button and the `actions` slot), or Enter/Space
 * while it's focused -- in both cases only while not currently renaming.
 * `detail: { conversationId }`.
 * @event lr-rename - An in-place rename was committed (Enter, or blur
 * while editing). `detail: { conversationId, label }`. Does not mutate `label` itself --
 * this is a controlled component, the same convention
 * `<lr-chat-message>` follows by not clearing its own state on retry; the
 * consumer applies the new label once it's actually persisted. Not fired
 * when the trimmed draft is empty or unchanged from the original `label`
 * (that's treated as an implicit cancel).
 * @event {FocusEvent} blur - Re-dispatched from the in-place rename input as a bubbling, composed event.
 * @event {FocusEvent} focus - Re-dispatched from the in-place rename input as a bubbling, composed event.
 * @csspart base - The outer row wrapper (plain, no ARIA role) laying out `[part="select-button"]`, the rename button, and `actions`. Also carries `base-menu-open` while a menu opened from `actions` is open.
 * @csspart base-menu-open - State alias on `base` while an `lr-dropdown`, `lr-popover` or
 *   `lr-context-menu` opened from the `actions` slot is open. Style a hover- or focus-revealed actions trigger on it too, e.g.
 *   `::part(base-menu-open) { --app-actions-opacity: 1; }`: the open menu sits in the top layer,
 *   where Chromium and WebKit stop matching `:hover`/`:focus-within` on the row.
 * @csspart active-indicator - A decorative inline indicator rendered only while the row is active.
 * @csspart select-button - The selectable region (`role="button"`, removed while renaming -- see the class doc). Wraps `content` and `timestamp`.
 * @csspart start - The wrapper around the `start` slot, inside `select-button`. Always rendered, but `hidden` while the slot is empty.
 * @csspart content - Wrapper around the label and excerpt.
 * @csspart label - The visible label, shown while not renaming.
 * @csspart label-input - The in-place rename `<input>`, shown only while renaming.
 * @csspart rename-button - The pencil/edit affordance that starts a rename (only rendered while `without-rename` is unset and not already renaming).
 * @csspart excerpt - The last-message preview snippet. Only rendered when `excerpt` is non-empty.
 * @csspart meta - The wrapper around the `meta` slot. Only rendered in the built-in content path (not when the `content` slot is used), and `hidden` while the `meta` slot is empty.
 * @csspart status - The status glyph, its visually hidden text and the `elapsed` time. Only rendered
 *   while `status` is not `idle`.
 * @csspart timestamp - The formatted `timestamp`, rendered in a `<time>` element. Only rendered when `timestamp` is set and valid.
 * @csspart actions - The wrapper around the `actions` slot.
 * @cssprop [--lr-conversation-item-active-bg=var(--lr-color-brand-quiet)] - Background of the row
 *   while `active`. **Contrast-sensitive:** it is one half of a documented WCAG-AA pair — the
 *   active row's text is sized/toned for this background, so an override has to keep at least a
 *   4.5:1 ratio against `--lr-conversation-item-active-color` (excerpt/timestamp) and against
 *   `--lr-color-text` (the label, which is not restyled by the pair).
 * @cssprop [--lr-conversation-item-active-color=var(--lr-color-text)] - Text color of
 *   `[part="excerpt"]`, `[part="status"]` and `[part="timestamp"]` while `active`. **Contrast-sensitive:** it exists
 *   precisely because `--lr-color-text-quiet` only reaches ~4.25:1 against the active background;
 *   override it together with `--lr-conversation-item-active-bg`, never alone.
 * @cssprop [--lr-conversation-item-active-indicator-color=var(--lr-color-brand)] - Color of the
 *   decorative `[part="active-indicator"]` while `active`.
 * @cssprop [--lr-conversation-item-active-indicator-width=var(--lr-size-2px)] - Inline size of
 *   `[part="active-indicator"]` while `active`.
 * @cssprop [--lr-conversation-item-active-indicator-inset-inline=0 auto] - Logical inline-start
 *   and inline-end insets for `[part="active-indicator"]`; set `auto 0` to place it at inline-end.
 * @cssprop [--lr-conversation-item-compact-padding=var(--lr-space-xs) var(--lr-space-s)] -
 *   `[part="base"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-conversation-item-compact-gap=var(--lr-space-2xs)] - Gap between `[part="base"]`'s
 *   columns while `size` is `s` or smaller.
 * @cssprop [--lr-conversation-item-align=flex-start] - Cross-axis alignment of `[part="base"]` and
 *   `[part="select-button"]`. `flex-start` (the default) suits the common multi-line row (a title
 *   plus an `excerpt`); `center` reads better for a reliably single-line row with a taller trailing
 *   action (e.g. `actions`), but is not the default because it would misalign every existing
 *   multi-line row's title against its own baseline.
 * @cssstate menu-open - Present while an `lr-dropdown`, `lr-popover` or `lr-context-menu` opened
 *   from the `actions` slot is open, e.g. `lr-conversation-item:is(:hover, :focus-within, :state(menu-open)) .row-menu`.
 * @cssprop [--lr-conversation-item-hover-bg=color-mix(in srgb, var(--lr-color-text) 6%, transparent)] - Row background on hover or while an actions menu is open.
 * @cssprop [--lr-conversation-item-pressed-bg=color-mix(in oklab, var(--lr-conversation-item-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Row background while an inactive row is pressed. The open session's own press deepens `--lr-conversation-item-active-bg` instead.
 * @cssprop --lr-icon-button-bg - Resting background of the rename button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the rename button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the rename button.
 * @cssprop --lr-icon-button-border - Resting border of the rename button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the rename button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the rename button.
 * @cssprop --lr-icon-button-color - Resting foreground of the rename button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the rename button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the rename button.
 * @cssprop --lr-icon-button-radius - Corner radius of the rename button.
 * @status stable
 * @since 4.0.0
 */
export class LyraConversationItem extends LyraElement<LyraConversationItemEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentRunStatusWaitingInput: LYRA_DEFAULT_agentRunStatusWaitingInput,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    open: LYRA_DEFAULT_open,
    popover: LYRA_DEFAULT_popover,
    rename: LYRA_DEFAULT_rename,
    select: LYRA_DEFAULT_select,
    statusError: LYRA_DEFAULT_statusError,
    statusRunning: LYRA_DEFAULT_statusRunning,
    untitledConversation: LYRA_DEFAULT_untitledConversation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, srOnly, styles];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part~="select-button"][role="button"]'),
    // Named from its content, the region already includes the status text.
    () => this.hostLabel ? [...this.renderRoot.querySelectorAll('[part="status"]')] : [],
  );

  /** Disables row selection and rename controls and discards an open rename draft. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  /** Stable domain identity included in selection and rename request details. */
  @property({ attribute: 'conversation-id', converter: declaredDefaultConverter('') }) conversationId = '';

  /** The session's visible label. The inherited native `title` remains available for host tooltip
   *  semantics and is not used as conversation content. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** A short preview snippet of the last message. Omit for no excerpt line. Ignored entirely when the
   *  `excerpt` slot has assigned content — see that slot's own description. Only non-focusable
   *  content should be slotted there: `role="button"` on `[part="select-button"]` forbids focusable
   *  descendants (axe's `nested-interactive` rule); an interactive control belongs in the `actions`
   *  slot instead. */
  @property({ converter: declaredDefaultConverter('') }) excerpt = '';

  /** When the session was last active. Accepts a `Date` or anything
   *  `new Date()` can parse (e.g. an ISO 8601 string); invalid input is
   *  treated the same as unset (no timestamp rendered) -- mirrors
   *  `<lr-chat-message>`'s identical `timestamp` prop. */
  @property({ attribute: false }) timestamp?: LyraTimestamp;

  /** Overrides the default absolute-time rendering of `timestamp` when an application
   *  needs a different timestamp style (mirrors `<lr-chat-message>`'s identical hook). */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;

  /** Background activity of the session, shown as a glyph with a text equivalent. `idle` (the
   *  default) renders nothing. */
  @property({ reflect: true, useDefault: true, converter: CONVERSATION_ITEM_STATUS }) status: ConversationItemStatus = 'idle';

  /** Replaces the localized text of `status` for assistive technology. */
  @property({ attribute: 'status-label', converter: declaredDefaultConverter('') }) statusLabel = '';

  /** Milliseconds shown next to the `status` glyph; omit for none. The application updates it: the
   *  row runs no timer. */
  // numeric-guard-exempt: safeDurationMs() omits a non-finite value and raises a negative one to 0.
  @property({ converter: blankNumberConverter<number | undefined>(undefined) }) elapsed?: number;

  /** Whether this is the currently-selected/open session. Drives the
   *  brand-quiet background treatment. */
  @property({ type: Boolean, reflect: true }) active = false;

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) gives the tighter row
   * padding and gaps of the dense history sidebars these rows usually render in; `m` (the default)
   * and larger keep the full row padding. Purely a density knob: the dense tier tightens
   * `[part="base"]`'s padding and gap and collapses `[part="content"]`'s inter-line gap, and changes
   * nothing else. In particular it does **not** shrink `[part="rename-button"]` below the shared
   * `--lr-icon-button-size` target floor, hide the excerpt (bind `excerpt`/the `excerpt` slot per
   * row for that), or reduce the excerpt/timestamp font sizes -- so a row with a rename button or
   * slotted `actions` still floors at roughly that icon size plus the dense padding.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Turns off inline rename: the rename button never renders and the row can never enter its
   *  editing state. Set while a rename is already open, the in-progress edit is cancelled
   *  (discarded, like Escape) rather than left committable. */
  @property({ type: Boolean, attribute: 'without-rename', reflect: true }) withoutRename = false;

  /** Forwarded to the in-place rename `<input>`'s own `spellcheck`. Defaults to `true`, matching
   *  the native element's own default. `spellcheck="false"` is parsed as false. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;

  /** Forwarded to the in-place rename `<input>`'s own `autocapitalize`. Empty string omits the
   *  attribute (browser default). */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';

  private readonly autocorrectState = new AutocorrectState(this, true);

  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. String
   *  writes are normalized for framework and plain-DOM interoperability; reads are boolean.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  @state() private renaming = false;
  @state() private draftLabel = '';
  /** The conversation the running rename belongs to. */
  private renamingId = '';
  /** `content` and `excerpt` replace built-in text, so they read resolved presence and keep that
   *  text in server markup; the other slots only toggle their wrapper chrome. */
  private readonly slots = new SlotPresenceController(this);

  @query('[part="label-input"]') private labelInput?: HTMLInputElement;
  private blurCommitGeneration = 0;
  private readonly internals = attachInternalsSafely(this);
  /** Whether a menu opened from the `actions` slot is open -- see the class doc's menu-open note. */
  private readonly actionsOverlay = new SlottedOverlayController(this, () =>
    this.renderRoot?.querySelector<HTMLSlotElement>('slot[name="actions"]')
  );

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.renaming) this.focusRenameInput();
  }

  /** The timestamp text a server rendered from its own clock and time zone, shown by the hydrating
   *  render only: hydration adopts that text without comparing it, and the next update corrects it. */
  private serverTimestamp?: string;

  private adoptServerTimestamp(): void {
    let settled = false;
    this.seedFirstRenderState(() => {
      settled = true;
      if (this.serverTimestamp === undefined) return;
      this.serverTimestamp = undefined;
      this.requestUpdate();
    });
    if (settled || typeof Node === 'undefined') return;
    this.serverTimestamp = this.shadowRoot?.querySelector('[part="timestamp"]')?.textContent ?? undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) this.adoptServerTimestamp();
    if (this.renaming && (this.withoutRename || this.disabled || (changed.has('conversationId') && this.hasUpdated))) {
      this.cancelRename();
    }
    if (changed.has('disabled') && this.disabled) {
      const focused = shadowFocusTarget(this);
      if (focused?.getAttribute('part') === 'select-button') (focused as HTMLElement).blur();
    }
    setCustomState(this.internals, 'menu-open', this.actionsOverlay.open);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('renaming') && this.renaming) {
      // Runs after render, so the input already exists in the DOM.
      this.focusRenameInput();
    }
  }

  private focusRenameInput(): void {
    this.labelInput?.focus();
    this.labelInput?.select();
  }

  private get normalizedTimestamp(): Date | undefined {
    return normalizeLyraTimestamp(this.timestamp);
  }

  private select(): void {
    this.emit('lr-select', { conversationId: this.conversationId });
  }

  /** Activates the selectable row when enabled, matching a native button host. */
  override click(): void {
    if (this.disabled || deferClick(this)) return;
    if (this.renaming) this.labelInput?.click();
    else
      (
        this.renderRoot?.querySelector(
          '[part="select-button"]'
        ) as HTMLElement | null | undefined
      )?.click();
  }

  /** Focuses the rename input while renaming, otherwise the selectable row, when enabled. */
  override focus(options?: FocusOptions): void {
    if (this.disabled) return;
    if (this.deferFocusUntilRendered(options)) return;
    if (this.renaming) this.labelInput?.focus(options);
    else this.renderRoot?.querySelector<HTMLElement>('[part="select-button"]')?.focus(options);
  }

  /** Removes focus from the rename input or the selectable row. */
  override blur(): void {
    (shadowFocusTarget(this) as HTMLElement | null)?.blur();
  }

  private startRename(): void {
    if (this.disabled || this.withoutRename || this.renaming) return;
    this.draftLabel = this.label;
    this.renamingId = this.conversationId;
    this.renaming = true;
  }

  private restoreOptionFocus(): void {
    const retainsFocus = captureFocusContinuity(this);
    void this.updateComplete.then(() => {
      if (this.disabled || !retainsFocus()) return;
      (
        this.renderRoot.querySelector(
          '[part="select-button"]'
        ) as HTMLElement | null
      )?.focus();
    });
  }

  private commitRename(restoreFocus = false): void {
    this.renaming = false;
    if (restoreFocus) this.restoreOptionFocus();
    // The row can be given another conversation before its next update cancels the edit.
    if (this.renamingId !== this.conversationId) return;
    const next = this.draftLabel.trim();
    // An empty or unchanged draft has nothing meaningful to commit -- treat
    // it the same as Escape rather than firing a no-op (or blanking) rename
    // for the consumer to deal with.
    if (this.disabled || this.withoutRename || !next || next === this.label) return;
    this.emit('lr-rename', {
      conversationId: this.conversationId,
      label: next,
    });
  }

  private cancelRename(restoreFocus = false): void {
    this.renaming = false;
    if (restoreFocus) this.restoreOptionFocus();
  }

  private onOptionClick = (): void => {
    // While renaming, `[part="select-button"]` has no role/selection semantics
    // (see the class doc) -- a click inside it (e.g. to place the caret in
    // the input) must not also select the row.
    if (this.disabled || this.renaming) return;
    this.select();
  };

  private onOptionKeyDown = (e: KeyboardEvent): void => {
    if (this.disabled || this.renaming || shouldIgnoreActivationKey(e)) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      // Space would otherwise scroll the page, same as lr-checkbox/lr-switch.
      e.preventDefault();
      this.select();
    }
  };

  private onRenameButtonClick = (): void => {
    // No stopPropagation() needed here: the rename button is a DOM sibling
    // of `[part="select-button"]` (see the class doc), not a descendant of it, so
    // this click was never going to reach onOptionClick's listener anyway.
    this.startRename();
  };

  private onLabelInputChange = (e: Event): void => {
    this.draftLabel = (e.target as HTMLInputElement).value;
  };

  private onLabelInputKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    // Keep navigation and editing keys (including auto-repeat) inside the rename input so a
    // surrounding list cannot steal focus mid-edit, and committing cannot re-trigger selection.
    e.stopPropagation();
    if (isRepeatedActivationKey(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      this.commitRename(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.cancelRename(true);
    }
  };

  private onLabelInputFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onLabelInputBlur = (event: FocusEvent): void => {
    // Native blur/focus neither bubble nor cross the shadow boundary -- re-dispatch so a
    // host-level listener on the custom element itself can observe them. Always fires, even on
    // the Escape-driven path below, since the native input really did blur either way.
    relayNativeEvent(this, event);
    // If Escape already ended the edit synchronously (cancelRename() runs
    // before this fires), `renaming` is already false by the time the
    // now-removed input's blur event reaches here -- skip so Escape can't
    // also commit.
    if (!this.renaming) return;
    const generation = ++this.blurCommitGeneration;
    const synthetic = !event.isTrusted;
    queueMicrotask(() => {
      if (generation !== this.blurCommitGeneration || !this.renaming) return;
      // Removing a virtualized row blurs its editor as a lifecycle side effect. Preserve the
      // controlled draft/state so reconnect can restore the same editing session and focus.
      if (
        !this.isConnected ||
        (!synthetic && shadowFocusTarget(this) === this.labelInput)
      )
        return;
      this.commitRename();
    });
  };

  /** The host's `aria-label` when it names the row; a blank one leaves the row named by its content. */
  private get hostLabel(): string | undefined {
    return normalizeLabel(this.getAttribute('aria-label'));
  }

  private renderStatus(): TemplateResult | typeof nothing {
    const status = CONVERSATION_ITEM_STATUS.normalize(this.status);
    if (status === 'idle') return nothing;
    const elapsed = safeDurationMs(this.elapsed);
    return html`<span id="status" part="status">
      ${STATUS_ICON[status]()}
      <span class="sr-only">${normalizeLabel(this.statusLabel) ?? this.localize(STATUS_LABEL_KEY[status])}</span>
      ${elapsed === null
        ? nothing
        : html`<span dir="auto">${formatDuration(elapsed / 1000, this.effectiveLocale, { style: 'narrow', maxUnits: 2 })}</span>`}
    </span>`;
  }

  override render(): TemplateResult {
    const ts = this.normalizedTimestamp;
    const displayLabel = normalizeLabel(this.label) ?? this.localize('untitledConversation');
    const showRenameButton = !this.withoutRename && !this.renaming;
    const selectionLabel = this.hostLabel ?? (this.getAttribute('aria-label') === '' ? '' : nothing);
    // Shared between the rename button and the input it opens: the input is
    // where focus actually lands, so it needs the same row-specific
    // accessible name (not a generic one) to disambiguate which row a
    // screen-reader user is editing.
    const renameLabel = this.localize('rename', undefined, {
      title: displayLabel,
    });

    return html`
      <div part=${this.actionsOverlay.open ? 'base base-menu-open' : 'base'}>
        ${this.active
          ? html`<span part="active-indicator" aria-hidden="true"></span>`
          : nothing}
        <div
          part="select-button"
          role=${this.renaming ? nothing : 'button'}
          tabindex=${this.renaming || this.disabled ? nothing : '0'}
          aria-disabled=${this.disabled ? 'true' : nothing}
          aria-current=${this.renaming
            ? nothing
            : this.active
            ? 'true'
            : 'false'}
          aria-label=${this.renaming ? nothing : selectionLabel}
          @click=${this.onOptionClick}
          @keydown=${this.onOptionKeyDown}
        >
          <span part="start" ?hidden=${!this.slots.has('start')}>
            <slot name="start"></slot>
          </span>
          <div part="content">
            <slot
              name="content"
              ?hidden=${this.renaming}
             
            ></slot>
            ${this.renaming
              ? html`<input
                  part="label-input"
                  type="text"
                  dir="auto"
                  .value=${live(this.draftLabel)}
                  aria-label=${renameLabel}
                  spellcheck=${this.spellcheck}
                  autocapitalize=${this.autocapitalize || nothing}
                  autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
                  @input=${this.onLabelInputChange}
                  @keydown=${this.onLabelInputKeyDown}
                  @focus=${this.onLabelInputFocus}
                  @blur=${this.onLabelInputBlur}
                />`
              : !this.slots.hasResolved('content')
              ? html`
                  <span part="label" dir="auto">${displayLabel}</span>
                  <span
                    part="excerpt"
                    dir="auto"
                    ?hidden=${!(this.slots.has('excerpt') || this.excerpt)}
                  >
                    ${!this.slots.hasResolved('excerpt') && this.excerpt
                      ? this.excerpt
                      : nothing}
                    <slot
                      name="excerpt"
                     
                    ></slot>
                  </span>
                  <span part="meta" ?hidden=${!this.slots.has('meta')}>
                    <slot
                      name="meta"
                     
                    ></slot>
                  </span>
                `
              : nothing}
          </div>
          ${this.renderStatus()}
          ${ts
            ? html`<time
                part="timestamp"
                dir="auto"
                datetime=${ts.toISOString()}
                >${this.serverTimestamp ?? callerFormattedText(this.formatTimestamp, [ts], () => formatConversationTimestamp(ts, this.effectiveLocale))}</time
              >`
            : nothing}
        </div>
        ${showRenameButton
          ? html`<button
              part="rename-button"
              ?disabled=${this.disabled}
              type="button"
              aria-label=${renameLabel}
              @click=${this.onRenameButtonClick}
            >
              ${pencilIcon()}
            </button>`
          : nothing}
        <span part="actions" ?hidden=${!this.slots.has('actions')}>
          <slot name="actions"></slot>
        </span>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-conversation-item': LyraConversationItem;
  }
}
