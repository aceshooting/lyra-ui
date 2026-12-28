import { normalizeLabel } from '../../../internal/accessible-name.js';
import { attributeOf, containsOf } from '../../../internal/safe-dom-read.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraAliasMapping, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { normalizeLyraTimestamp, renderTimestamp, type LyraTimestamp } from '../timestamp.js';
import { nextId } from '../../../internal/a11y.js';
import { chevronIcon, retryIcon } from '../../../internal/icons.js';
import { literalSetConverter, trueDefaultBooleanConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { captureFocusContinuity, activeElementIn } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { styles } from './chat-message.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chatCompleteAnnounce, LYRA_DEFAULT_chatFailedAnnounce, LYRA_DEFAULT_chatFailedToSend, LYRA_DEFAULT_chatResponding, LYRA_DEFAULT_chatSending, LYRA_DEFAULT_conversationActionWithTitle, LYRA_DEFAULT_toggleMessage } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_promptStudioRoleAssistant, LYRA_DEFAULT_promptStudioRoleSystem, LYRA_DEFAULT_promptStudioRoleUser, LYRA_DEFAULT_retry } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type ChatMessageRole = 'user' | 'assistant' | 'system';
export type ChatMessageStatus = 'sending' | 'sent' | 'failed' | 'streaming';
export type ChatMessageActionsPosition = 'inside' | 'outside';
/** Where `<lr-chat-message>`'s actions row renders relative to the bubble; the same union as
 *  `ChatMessageActionsPosition`, under the canonical `placement` name. */
export type ChatMessageActionsPlacement = ChatMessageActionsPosition;
/** Where `<lr-chat-message>`'s `attachments` slot renders relative to the message body. */
export type ChatMessageAttachmentsPlacement = 'before' | 'after';
/** Where `<lr-chat-message>`'s `avatar` slot renders: in the header row above the body (`'top'`),
 *  or in its own column beside the body at the inline start (`'start'`) or end (`'end'`). */
export type ChatMessageAvatarPlacement = 'top' | 'start' | 'end';

/** `lr-toggle-request`/`lr-toggle` detail of `<lr-chat-message>`. */
export interface ChatMessageToggleDetail {
  /** Whether the message body is shown in the resulting (on `lr-toggle-request`, the proposed)
   *  state. */
  expanded: boolean;
}

/** Visible (not just color-coded) text for every non-resting status --
 *  `'sent'` renders nothing here, it's the resting state. Localized via
 *  this.localize() in the statusText getter below -- these are the
 *  LyraMessageKey names, not the displayed strings themselves (those live
 *  in localization.ts's DEFAULT_STRINGS). */
const invert: LyraAliasMapping = (value) => !value;

const STATUS_TEXT_KEY: Record<Exclude<ChatMessageStatus, 'sent'>, string> = {
  sending: 'chatSending',
  streaming: 'chatResponding',
  failed: 'chatFailedToSend',
};

/** Normalizes both the reflected `status` attribute and direct JavaScript writes -- an
 *  out-of-set value degrades to the resting `'sent'` state rather than reaching the
 *  `STATUS_TEXT_KEY` lookup in `statusText` below with a key it doesn't have. */
const CHAT_MESSAGE_STATUS = literalSetConverter<ChatMessageStatus>(
  ['sending', 'sent', 'failed', 'streaming'],
  'sent',
);

const CHAT_MESSAGE_ROLE = literalSetConverter<ChatMessageRole>(
  ['user', 'assistant', 'system'],
  'assistant',
);

const CHAT_MESSAGE_ACTIONS_PLACEMENT = literalSetConverter<ChatMessageActionsPlacement>(
  ['inside', 'outside'],
  'inside',
);

const CHAT_MESSAGE_AVATAR_PLACEMENT = literalSetConverter<ChatMessageAvatarPlacement>(
  ['top', 'start', 'end'],
  'top',
);

export interface LyraChatMessageEventMap {
  'lr-message-retry': CustomEvent<{ messageId?: string }>;
  'lr-toggle-request': CustomEvent<ChatMessageToggleDetail>;
  'lr-toggle': CustomEvent<ChatMessageToggleDetail>;
}
/**
 * `<lr-chat-message>` — a role-based message bubble *shell* for a chat/
 * agent conversation surface. It renders none of the message content itself:
 * the default slot carries whatever a consumer wants to display (plain
 * text, a `<lr-markdown>`, a custom template, anything at all) and this
 * component only supplies the surrounding chrome — alignment/coloring by
 * `role`, an avatar/badges header row, an optional collapse toggle, an
 * attachments strip, and a status-aware footer (a live-updating status dot +
 * text, the formatted `timestamp`, a built-in retry affordance for
 * `status="failed"`, and an `actions` slot for everything else).
 *
 * No built-in copy button is rendered. Deciding what "the copyable text" of
 * an arbitrary slotted message even means (plain text? the rendered
 * markdown source? something else?) is exactly the kind of content
 * interpretation this shell deliberately stays out of — slot a copy control
 * into `actions` instead. Compose `<lr-copy-button>` with the intended source
 * text, or emit `lr-copy` from a custom control only after its clipboard write
 * fulfills, with frozen `detail: { ok: true, text }`. This matches the success
 * contract used by copy controls across the conversation surface.
 *
 * Accessibility of `status`: the current status is always available as
 * plain visible text (`[part="status-text"]`), never color alone. A
 * transition *to* `"failed"`, or *from* `"streaming"` to `"sent"` (a stream
 * finishing), is additionally announced through the document's shared live
 * region (assertive for a failure, polite for a completion) so a screen-reader user who isn't
 * currently focused on this message still learns about it — *unless* the
 * `failure` slot has content, in which case this internal announcement is
 * skipped: the host's own `role="alert"` failure content is expected to
 * announce itself, and firing both would double-announce the same failure
 * with two different (and differently specific) messages. `without-announcements` turns both
 * built-in announcements off for an application that announces replies itself; the visible status
 * text is unaffected.
 *
 * `messageRole` identifies the author (`user`/`assistant`/`system`, matching
 * the vocabulary of chat/completion APIs). The platform `role` property remains available for
 * host semantics; the localized author identity directly names the internal article through its
 * `aria-label`, and a host `aria-label` overrides that fallback by attribute presence.
 *
 * `actions-placement="outside"` renders the `actions` slot as a sibling immediately after the
 * message bubble instead of nested inside the footer.
 *
 * `avatar-placement="start"` (or `"end"`) moves the `avatar` slot out of the header row into its own
 * column beside the body. The header is centred alongside the avatar when both are visible.
 * Combine it with `--lr-chat-message-bubble-border-width: 0` and a transparent `--lr-chat-message-bubble-bg` for a
 * plain-text message with a side avatar. Set `--lr-chat-message-width: fit-content` to size each
 * bubble to its content (up to `--lr-chat-message-max-width`) while it stays on its role's side.
 *
 * @customElement lr-chat-message
 * @slot - The message body.
 * @slot avatar - An avatar/icon for the message author.
 * @slot badges - Small status/metric chips (e.g. token count, latency, model name) — entirely app-supplied; this component computes none of that itself.
 * @slot actions - Action controls (e.g. copy, retry), rendered at the end of the footer.
 * @slot attachments - File/image attachment chips, rendered below the message body by default; see `attachments-placement`.
 * @slot failure - Only ever rendered while `status="failed"`. Empty (the default), the footer keeps
 *   its built-in `[part="status-text"]`/`[part="retry-button"]`. The moment this
 *   slot has assigned content, that built-in status text and retry button are suppressed — the host
 *   is now fully responsible for presenting its own failure UI, and the built-in `chatFailedAnnounce`
 *   live-region announcement is suppressed too (see `@event lr-message-retry` below for the effect on that
 *   event, and the "Accessibility of `status`" paragraph above for the built-in announcement this
 *   replaces). Content assigned here should carry `role="alert"` itself when it represents an
 *   actionable send failure — this component does not add that role on the host's behalf, since it
 *   has no way to know what markup the host puts in this slot. This mirrors `lr-flow-node`'s `header`
 *   slot, which replaces that component's own built-in heading row the same way.
 * @event lr-message-retry - Fired by the built-in retry button, only rendered when `status="failed"` and the
 *   `failure` slot is empty. `detail: { messageId?: string }` includes this element's stable
 *   `messageId` when supplied, so a conversation surface can identify the message without a
 *   closure around each row. A host using the `failure` slot owns its own retry control and is not
 *   required to use this event at all — but nothing stops that control from dispatching its own
 *   `new CustomEvent('lr-message-retry', { bubbles: true, composed: true })` to stay consistent with the
 *   same event contract a listener further up a conversation surface already relies on for every
 *   other message.
 * @event lr-toggle-request - Cancelable request to change collapse state. `detail: { expanded }` is the proposed state.
 * @event lr-toggle - Collapse state committed. `detail: { expanded }` carries the resulting state.
 * @csspart bubble - The message article and bubble root. Programmatically focusable (`tabindex="-1"`) so focus has a stable place to land when the built-in retry button is removed. Its fill, text, and geometry derive from the documented theme hooks.
 * @csspart header - The row above the message body — avatar, badges, and the collapse toggle. Hidden entirely when none of those have anything to show.
 * @csspart avatar - The wrapper around the `avatar` slot. Inside `header` by default; a column of `bubble` beside the body when `avatar-placement` is `start` or `end`.
 * @csspart badges - The wrapper around the `badges` slot.
 * @csspart collapse-button - The built-in collapse/expand toggle (only rendered when `collapsible`),
 *   named by the constant `toggleMessage` string while `aria-expanded` reports the state.
 * @csspart body - The wrapper around the default slot (the message content). Hidden while `collapsed`.
 * @csspart attachments - The wrapper around the `attachments` slot.
 * @csspart failure - The `failure` slot itself (`display: contents` — it contributes no box of its
 *   own, so the host's own content lays out exactly as if it were a direct child of `bubble`, with no
 *   `::part(failure)` override needed to get there). Only present in the DOM while `status="failed"`.
 * @csspart footer - The row below the message body — status, timestamp, retry, and actions. Hidden entirely when none of those have anything to show.
 * @csspart status-indicator - A small decorative (`aria-hidden`) dot reflecting `status`; absent while `status="sent"`.
 * @csspart status-text - The visible text twin of `status-indicator` — carries the state in text, not just color.
 * @csspart timestamp - The formatted `timestamp`, rendered in a `<time>` element.
 * @csspart retry-button - The built-in retry button (only rendered when `status="failed"`).
 * @csspart actions - The wrapper around the `actions` slot. Rendered inside the footer by default; a sibling immediately after `bubble` when `actions-placement="outside"`.
 * @cssprop [--lr-chat-message-max-width=80%] - Maximum inline size of the message bubble.
 * @cssprop [--lr-chat-message-width=auto] - Inline size of the message bubble. `fit-content` shrinks the bubble to its content, capped by `--lr-chat-message-max-width`, while it stays aligned to its role's side.
 * @cssprop [--lr-chat-message-bubble-border-width=var(--lr-border-width-thin)] - Bubble border width for every role and status; `0` removes the border.
 * @cssprop [--lr-chat-message-bubble-border-color=var(--lr-color-border-subtle)] - Bubble border color for every role except `user`.
 * @cssprop [--lr-chat-message-user-bubble-border-color=transparent] - Bubble border color for `message-role="user"`.
 * @cssprop [--lr-chat-message-bubble-bg=var(--lr-color-surface)] - Bubble fill for every role except `user`.
 * @cssprop [--lr-chat-message-bubble-color=var(--lr-color-text)] - Bubble text color for every role except `user`.
 * @cssprop [--lr-chat-message-user-bubble-bg=var(--lr-color-brand-quiet)] - Bubble fill for `message-role="user"`.
 * @cssprop [--lr-chat-message-user-bubble-color=var(--lr-color-text)] - Bubble text color for `message-role="user"`.
 * @cssprop [--lr-chat-message-system-color=var(--lr-color-text-quiet)] - System-message text color.
 * @cssprop [--lr-chat-message-streaming-border-color=var(--lr-color-brand)] - Streaming bubble border.
 * @cssprop [--lr-chat-message-failed-border-color=var(--lr-color-danger)] - Failed bubble border.
 * @cssprop [--lr-chat-message-failed-bg=var(--lr-color-danger-quiet)] - Failed bubble fill.
 * @cssprop [--lr-chat-message-failed-color=var(--lr-color-text)] - Failed bubble text color, for every role; pairs with `--lr-chat-message-failed-bg` so the role text color never lands on the failed fill.
 * @cssprop [--lr-chat-message-footer-color=var(--lr-color-text-quiet)] - Default footer text.
 * @cssprop [--lr-chat-message-user-footer-color=var(--lr-color-text)] - User-message footer text.
 * @cssprop [--lr-chat-message-failed-footer-color=var(--lr-color-danger)] - Failed-message footer text.
 * @cssprop [--lr-chat-message-indicator-color=var(--lr-color-text-quiet)] - Default status indicator.
 * @cssprop [--lr-chat-message-streaming-indicator-color=var(--lr-color-brand)] - Streaming indicator.
 * @cssprop [--lr-chat-message-failed-indicator-color=var(--lr-color-danger)] - Failed indicator.
 * @cssprop [--lr-chat-message-failed-status-color=var(--lr-color-danger)] - Failed status text.
 * @cssprop [--lr-chat-message-bubble-padding=var(--lr-space-m)] - Bubble padding.
 * @cssprop [--lr-chat-message-bubble-radius=var(--lr-radius)] - Bubble corner radius. Bubble-only by design — `collapse-button` and `retry-button` keep reading the shared `--lr-radius`, so a rounder bubble never desyncs the controls from the rest of the library.
 * @cssprop [--lr-chat-message-user-bubble-padding=var(--lr-chat-message-bubble-padding, var(--lr-space-m))] - Bubble padding for `message-role="user"`.
 * @cssprop [--lr-chat-message-user-bubble-radius=var(--lr-chat-message-bubble-radius, var(--lr-radius))] - Bubble radius for `message-role="user"`.
 * @cssprop [--lr-chat-message-assistant-bubble-padding=var(--lr-chat-message-bubble-padding, var(--lr-space-m))] - Bubble padding for `message-role="assistant"`.
 * @cssprop [--lr-chat-message-assistant-bubble-radius=var(--lr-chat-message-bubble-radius, var(--lr-radius))] - Bubble radius for `message-role="assistant"`.
 * @cssprop [--lr-chat-message-system-bubble-padding=var(--lr-chat-message-bubble-padding, var(--lr-space-m))] - Bubble padding for `message-role="system"`.
 * @cssprop [--lr-chat-message-system-bubble-radius=var(--lr-chat-message-bubble-radius, var(--lr-radius))] - Bubble radius for `message-role="system"`.
 * @cssprop [--lr-transition-ambient=1.8s ease-in-out] - Streaming-indicator animation duration
 *   and timing function.
 * @cssprop [--lr-chat-message-retry-color=var(--lr-color-danger)] - Retry label color.
 * @cssprop [--lr-chat-message-retry-border-color=var(--lr-color-danger)] - Retry border color.
 * @cssprop [--lr-chat-message-retry-hover-bg=var(--lr-color-danger-quiet)] - Retry hover background and base for its pressed tint.
 * @cssprop --lr-icon-button-bg - Resting background of the collapse and expand button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the collapse and expand button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the collapse and expand button.
 * @cssprop --lr-icon-button-border - Resting border of the collapse and expand button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the collapse and expand button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the collapse and expand button.
 * @cssprop --lr-icon-button-color - Resting foreground of the collapse and expand button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the collapse and expand button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the collapse and expand button.
 * @cssprop --lr-icon-button-radius - Corner radius of the collapse and expand button.
 * @status stable
 * @since 4.0.0
 */
export class LyraChatMessage extends LyraElement<LyraChatMessageEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chatCompleteAnnounce: LYRA_DEFAULT_chatCompleteAnnounce,
    chatFailedAnnounce: LYRA_DEFAULT_chatFailedAnnounce,
    chatFailedToSend: LYRA_DEFAULT_chatFailedToSend,
    chatResponding: LYRA_DEFAULT_chatResponding,
    chatSending: LYRA_DEFAULT_chatSending,
    conversationActionWithTitle: LYRA_DEFAULT_conversationActionWithTitle,
    promptStudioRoleAssistant: LYRA_DEFAULT_promptStudioRoleAssistant,
    promptStudioRoleSystem: LYRA_DEFAULT_promptStudioRoleSystem,
    promptStudioRoleUser: LYRA_DEFAULT_promptStudioRoleUser,
    retry: LYRA_DEFAULT_retry,
    toggleMessage: LYRA_DEFAULT_toggleMessage,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { announceStatus: ['withoutAnnouncements', invert, invert] };

  static override styles = [LyraElement.styles, styles];

  // `status` needs a hand-written accessor (see `previousStatus` below) so
  // it's declared via `static properties` + `noAccessor` rather than
  // `@property()` directly -- the same pattern `lr-sequence-playback`'s `playing`
  // uses for the identical reason (a property whose setter must run real
  // logic on every assignment, not just on the next completed render).
  static override properties = {
    status: { reflect: true, noAccessor: true, converter: CHAT_MESSAGE_STATUS },
  };

  private _messageRole: ChatMessageRole = 'assistant';

  /** Who authored the message. Its localized identity directly names the internal article. */
  @property({ reflect: true, attribute: 'message-role', converter: CHAT_MESSAGE_ROLE })
  get messageRole(): ChatMessageRole {
    return this._messageRole;
  }
  set messageRole(value: ChatMessageRole) {
    const normalized = CHAT_MESSAGE_ROLE.normalizeReflected(this, 'message-role', value);
    if (this.hasUpdated && !this.hasAttribute('message-role')) {
      this.setAttribute('message-role', normalized);
    }
    const old = this._messageRole;
    if (normalized === old) return;
    this._messageRole = normalized;
    this.requestUpdate('messageRole', old);
  }

  /** Optional stable application-defined identifier for this message. Included in `lr-message-retry`
   *  detail when set. */
  @property({ attribute: 'message-id', reflect: true, converter: declaredDefaultConverter('') }) messageId = '';

  /** When the message was sent/received. Accepts a `Date` or anything
   *  `new Date()` can parse (e.g. an ISO 8601 string); invalid input is
   *  treated the same as unset (no timestamp rendered). */
  @property({ attribute: false }) timestamp?: LyraTimestamp;

  /** Overrides the localized default `hour:minute` rendering of `timestamp` for applications
   *  that need a domain-specific date/time contract. A formatter that throws, or returns
   *  `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;

  /** Shows the built-in collapse/expand toggle in the header. */
  @property({ type: Boolean, reflect: true }) collapsible = false;

  private _collapsed = false;
  private readonly collapsedGuard = new VetoWriteGuard();
  private lifecycleGeneration = 0;

  /** Whether the message body is currently hidden. Effective whenever set,
   *  independent of `collapsible` — `collapsible` only controls whether the
   *  built-in toggle button is rendered, mirroring `lr-widget`'s identical
   *  `collapsible`/`collapsed` pair. */
  @property({ type: Boolean, reflect: true })
  get collapsed(): boolean {
    return this._collapsed;
  }
  set collapsed(value: boolean) {
    markVetoGuardWrite(this.collapsedGuard);
    const normalized = Boolean(value);
    const old = this._collapsed;
    if (normalized === old) return;
    this._collapsed = normalized;
    this.requestUpdate('collapsed', old);
  }

  /** Where the `attachments` slot renders relative to the message body.
   *  `'after'` (the default) keeps attachments after the body. `'before'`
   *  renders attachments immediately above the body -- both DOM and visual
   *  order move together (no CSS `order` trick), so reading/focus order
   *  always matches what's on screen. */
  @property({ attribute: 'attachments-placement', converter: declaredDefaultConverter('after') })
  attachmentsPlacement: ChatMessageAttachmentsPlacement = 'after';

  private _actionsPlacement: ChatMessageActionsPlacement = 'inside';

  /** Where the actions row renders relative to the bubble. */
  @property({ reflect: true, attribute: 'actions-placement', converter: CHAT_MESSAGE_ACTIONS_PLACEMENT })
  get actionsPlacement(): ChatMessageActionsPlacement {
    return this._actionsPlacement;
  }
  set actionsPlacement(value: ChatMessageActionsPlacement) {
    const normalized = CHAT_MESSAGE_ACTIONS_PLACEMENT.normalizeReflected(this, 'actions-placement', value);
    if (this.hasUpdated && !this.hasAttribute('actions-placement')) {
      this.setAttribute('actions-placement', normalized);
    }
    const old = this._actionsPlacement;
    if (normalized === old) return;
    this._actionsPlacement = normalized;
    this.requestUpdate('actionsPlacement', old);
  }

  private _avatarPlacement: ChatMessageAvatarPlacement = 'top';

  /** Where the `avatar` slot renders. `'top'` (the default) keeps it in the header row above the
   *  body; `'start'`/`'end'` lay it beside the body at the inline start/end, mirroring under RTL.
   *  Any other value behaves as `'top'`. */
  @property({ reflect: true, attribute: 'avatar-placement', converter: CHAT_MESSAGE_AVATAR_PLACEMENT })
  get avatarPlacement(): ChatMessageAvatarPlacement {
    return this._avatarPlacement;
  }
  set avatarPlacement(value: ChatMessageAvatarPlacement) {
    const normalized = CHAT_MESSAGE_AVATAR_PLACEMENT.normalizeReflected(this, 'avatar-placement', value);
    if (this.hasUpdated && !this.hasAttribute('avatar-placement')) {
      this.setAttribute('avatar-placement', normalized);
    }
    const old = this._avatarPlacement;
    if (normalized === old) return;
    this._avatarPlacement = normalized;
    this.requestUpdate('avatarPlacement', old);
  }

  /** Silences the failure and streaming-complete live-region announcements described above while
   *  keeping the visible status text, for an application that announces replies itself. */
  @property({ type: Boolean, reflect: true, attribute: 'without-announcements' })
  withoutAnnouncements = false;

  /** Whether status changes are announced. @deprecated Use `without-announcements`, which has the opposite meaning. */
  @property({ type: Boolean, attribute: 'announce-status', converter: trueDefaultBooleanConverter })
  announceStatus = true;

  /** Avatar, badges, attachments, actions and failure presence. The `failure` slot renders only
   *  while `status === "failed"`; its presence is still read from the light DOM before then. */
  private readonly slots = new SlotPresenceController(this);

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  @query('[part="bubble"]') private bubbleEl?: HTMLElement;

  private readonly bodyId = nextId('chat-message-body');

  private _status: ChatMessageStatus = 'sent';

  /** The value `status` held immediately before its current one, recorded
   *  at the point of assignment in the setter below -- *not* derived from
   *  Lit's `changed`/`changedProperties`, which only ever remembers the
   *  single oldest value seen since the last completed update. Without this,
   *  setting `status` to `"streaming"` and then immediately overwriting it
   *  (e.g. to `"sent"`) within the same task, with no render in between,
   *  would silently lose the `"streaming"` intermediate value before
   *  `announceStatusChange` ever gets to see it. */
  private previousStatus: ChatMessageStatus = 'sent';

  /** True only until the component's first completed update -- gates the
   *  status-change announcement below so a message never announces
   *  whatever status it happens to mount with; `this.hasUpdated` is already
   *  `true` by the time `updated()` first runs, so it can't serve. */
  private isMounting = true;
  private statusAtDisconnect?: ChatMessageStatus;

  constructor() {
    super();
    this.requestUpdate('messageRole', undefined);
    this.requestUpdate('actionsPlacement', undefined);
    this.requestUpdate('avatarPlacement', undefined);
  }

  /** Delivery/generation state. Drives the footer's status dot/text and,
   *  for `"failed"`, the bubble's danger treatment and the built-in retry
   *  button. Declared via `static properties` above with a hand-written
   *  accessor (see `previousStatus`). */
  get status(): ChatMessageStatus {
    return this._status;
  }
  set status(value: ChatMessageStatus) {
    const normalized = CHAT_MESSAGE_STATUS.normalizeReflected(this, 'status', value);
    const old = this._status;
    if (normalized === old) return;
    this.previousStatus = old;
    this._status = normalized;
    this.requestUpdate('status', old);
  }

  protected override update(changed: PropertyValues): void {
    if (this.hasUpdated) {
      const leavingFailed = changed.get('status') === 'failed' && this.status !== 'failed';
      if (leavingFailed && this.isFocusWithinFailureSlot()) {
        // Leaving "failed" while the host's own failure content held focus (e.g. the host's own
        // retry button, whose click listener is documented to flip status away from "failed") --
        // the <slot name="failure"> this content was rendering through is about to disappear from
        // this render entirely. An assigned node with no <slot> left to render into is forcibly
        // blurred by the browser, which silently drops focus to <body> if nothing intervenes. Move
        // focus to the always-rendered bubble first, synchronously, mirroring onRetryClick's
        // identical rescue for the built-in retry button.
        this.bubbleEl?.focus();
      } else if (
        (this.status !== 'failed' || this.slots.hasResolved('failure')) &&
        activeElementIn(this.shadowRoot)?.matches('[part="retry-button"]')
      ) {
        this.bubbleEl?.focus();
      }
    }
    super.update(changed);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (!wasMounting && changed.has('status')) {
      this.announceStatusChange(this.previousStatus);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.statusAtDisconnect !== undefined) {
      // Suppress only a status update queued while detached. Reparenting an
      // unchanged message must not silence its next genuine transition.
      this.isMounting = this.status !== this.statusAtDisconnect && this.isUpdatePending;
      this.statusAtDisconnect = undefined;
    }
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration += 1;
    this.statusAtDisconnect = this.status;
    this.isMounting = true;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.lifecycleGeneration += 1;
    super.adoptedCallback();
  }

  /** Whether focus is in one of the host's `slot="failure"` children. Slotting doesn't move an
   *  element out of the light DOM, so this walks the host's real children. Focus is read from the
   *  tree the message itself lives in (the document, or a consumer's shadow root), which reports the failure child even when focus sits inside that child's own
   *  shadow root; the owner document alone would report only the outermost consumer host. */
  private isFocusWithinFailureSlot(): boolean {
    const root = this.getRootNode() as Document | ShadowRoot;
    const active = activeElementIn(!this.isConnected || root.nodeType === Node.ELEMENT_NODE ? null : root);
    try {
      if (!active || active.nodeType !== Node.ELEMENT_NODE) return false;
      return Array.from(this.children).some((el) => attributeOf(el, 'slot') === 'failure' && containsOf(el, active));
    } catch {
      return false;
    }
  }

  private get normalizedTimestamp(): Date | undefined {
    return normalizeLyraTimestamp(this.timestamp);
  }

  private get statusText(): string | undefined {
    return this.status === 'sent' ? undefined : this.localize(STATUS_TEXT_KEY[this.status]);
  }

  private announceStatusChange(previous: ChatMessageStatus): void {
    if (previous === this.status || this.withoutAnnouncements) return;
    if (this.status === 'failed') {
      // The `failure` slot's own content is expected to carry `role="alert"` and announce itself --
      // see the class doc's "Accessibility of `status`" paragraph. Firing this generic announcement
      // on top of that would double-announce the same failure.
      if (this.slots.hasResolved('failure')) return;
      this.announcements.announceAssertive(this.localize('chatFailedAnnounce'));
    } else if (previous === 'streaming' && this.status === 'sent') {
      this.announcements.announcePolite(this.localize('chatCompleteAnnounce'));
    }
  }

  private toggleCollapsed = (): void => {
    if (!this.isConnected || !this.collapsible) return;
    const owner = this.ownerDocument;
    const generation = this.lifecycleGeneration;
    const detail = { expanded: this.collapsed } as const;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) =>
        this.emit('lr-toggle-request', requestDetail, init),
      guard: this.collapsedGuard,
      commit: () => {
        if (
          !this.isConnected ||
          this.ownerDocument !== owner ||
          this.lifecycleGeneration !== generation ||
          !this.collapsible
        ) {
          return;
        }
        this.collapsed = !detail.expanded;
        this.emit('lr-toggle', detail);
      },
    });
  };

  private onRetryClick = (): void => {
    // A `lr-message-retry` listener is documented to respond by flipping `status`
    // away from `"failed"`, which removes this very button on the next
    // render. Emit first so a no-op or asynchronous listener leaves focus on
    // the still-actionable button; only a synchronous accepted transition
    // moves focus to the always-rendered bubble before the next render.
    const retainsFocus = captureFocusContinuity(this);
    this.emit('lr-message-retry', { messageId: this.messageId || undefined });
    if (retainsFocus() && this.status !== 'failed') this.bubbleEl?.focus();
  };

  private authorLabel(): string {
    return this.localize(
      this.messageRole === 'user'
        ? 'promptStudioRoleUser'
        : this.messageRole === 'system'
          ? 'promptStudioRoleSystem'
          : 'promptStudioRoleAssistant',
    );
  }

  private renderRetryButton(): TemplateResult {
    const action = this.localize('retry');
    const title = this.authorLabel();
    const label = this.localize('conversationActionWithTitle', undefined, { action, title });
    return html`<button part="retry-button" type="button" aria-label=${label} @click=${this.onRetryClick}>${retryIcon()}<span>${action}</span></button>`;
  }

  override render(): TemplateResult {
    const ts = this.normalizedTimestamp;
    const suppressBuiltInFailedUi = this.status === 'failed' && this.slots.hasResolved('failure');
    const statusText = suppressBuiltInFailedUi ? undefined : this.statusText;
    const avatarBeside = this.avatarPlacement === 'start' || this.avatarPlacement === 'end';
    const showHeader = (!avatarBeside && this.slots.has('avatar')) || this.slots.has('badges') || this.collapsible;
    // `statusText` is already truthy whenever `status === 'failed'` and the built-in UI isn't
    // suppressed, so it alone covers that case here too.
    const actionsOutside = this.actionsPlacement === 'outside';
    const showFooter = Boolean(statusText) || Boolean(ts) || (!actionsOutside && this.slots.has('actions'));
    const authorLabel = this.authorLabel();
    const hostLabel = this.getAttribute('aria-label');
    const articleLabel = hostLabel === '' ? '' : normalizeLabel(hostLabel) ?? authorLabel;
    const actionsBlock = html`<span part="actions" ?hidden=${!this.slots.has('actions')}
      ><slot name="actions"></slot
    ></span>`;
    const attachmentsBlock = html`<div part="attachments" ?hidden=${!this.slots.has('attachments')}><slot name="attachments"></slot></div>`;

    const avatarBlock = html`<span part="avatar" ?hidden=${!this.slots.has('avatar')}
      ><slot name="avatar"></slot
    ></span>`;

    const header = html`<div part="header" ?hidden=${!showHeader}>
          ${avatarBeside ? nothing : avatarBlock}
          <span part="badges" ?hidden=${!this.slots.has('badges')}
            ><slot name="badges"></slot
          ></span>
          ${this.collapsible
            ? html`<button
                part="collapse-button"
                type="button"
                aria-expanded=${this.collapsed ? 'false' : 'true'}
                aria-controls=${this.bodyId}
                aria-label=${this.localize('toggleMessage')}
                @click=${this.toggleCollapsed}
              ><span class="chevron">${chevronIcon()}</span></button>`
            : nothing}
        </div>`;
    const details = html`${this.attachmentsPlacement === 'before' ? attachmentsBlock : nothing}<div part="body" id=${this.bodyId} ?hidden=${this.collapsed}><slot></slot></div>${this.attachmentsPlacement === 'before' ? nothing : attachmentsBlock}${this.status === 'failed'
          ? html`<slot part="failure" name="failure"></slot>`
          : nothing}<div part="footer" ?hidden=${!showFooter}>
          ${statusText
            ? html`<span part="status-indicator" aria-hidden="true"></span><span part="status-text"
                  >${statusText}</span
                >`
            : nothing}
          ${renderTimestamp(ts, this.effectiveLocale, this.formatTimestamp)}
          ${this.status === 'failed' && !suppressBuiltInFailedUi
            ? this.renderRetryButton()
            : nothing}
          ${actionsOutside ? nothing : actionsBlock}
        </div>`;

    const alignHeader = avatarBeside && showHeader && this.slots.has('avatar');
    const showDetails = !this.collapsed || this.slots.has('attachments') || suppressBuiltInFailedUi || showFooter;
    return html`<div
        part="bubble"
        ?data-aligned-header=${alignHeader}
        role="article"
        aria-label=${articleLabel}
        tabindex="-1"
      >${avatarBeside
          ? html`${this.avatarPlacement === 'start' ? avatarBlock : nothing}<div class="content"
              >${header}<div class="details" ?hidden=${alignHeader && !showDetails}>${details}</div></div
            >${this.avatarPlacement === 'end' ? avatarBlock : nothing}`
          : html`${header}${details}`}</div>${actionsOutside ? actionsBlock : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-chat-message': LyraChatMessage;
  }
}
