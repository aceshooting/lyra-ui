<!-- GENERATED from llms/conversation/lr-chat-message.md -->

# `lr-chat-message`

- **Import** `import '@aceshooting/lyra-ui/components/lr-chat-message.js';` (stable alias, registers tag)
- **Class** `LyraChatMessage`, unregistered from `@aceshooting/lyra-ui/components/conversation/chat-message/chat-message.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `announceStatus` / `announce-status` since `unreleased`; use property `without-announcements`; removal not before `41.0.0` — Parts that are on by default are turned off with a without- member.
- **Optional peers** none
- **Themeable via** 14 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `collapse-button`: `--lr-chat-message-bubble-radius`; `retry-button`: `--lr-chat-message-bubble-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-chat-message`

For the collapse button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

Customize the appearance with `--lr-chat-message-retry-color`, `--lr-chat-message-retry-border-color` and `--lr-chat-message-retry-hover-bg`.

A role-based message bubble _shell_ for a chat/agent conversation surface. It renders none of the
message content itself — the default slot carries whatever a consumer wants to display (plain text,
a `<lr-markdown>`, a custom template, anything) and this component only supplies the surrounding
chrome: alignment/coloring by `messageRole`, an avatar/badges header row, an optional collapse toggle, an
attachments strip, and a status-aware footer (a live-updating status dot + text, the formatted
`timestamp`, a built-in retry affordance for `status="failed"`, and an `actions` slot for everything
else). No built-in copy button is rendered — slot a copy control into `actions` and fire
`lr-copy` (fulfilled-only frozen `detail: { ok: true, text }`) from it if you want one (matching
`<lr-code-block>`'s copy-affordance contract for anything listening at the conversation-surface
level).

Compose `lr-copy-button` in `actions` with its `value` set to the intended message source. The shell
does not infer that source or write the clipboard itself; the composed control emits success only
after the write fulfills.

**Properties:**

- `messageRole: ChatMessageRole = 'assistant'` (`'user' | 'assistant' | 'system'`, attribute
  `message-role`, reflected) — identifies the author without colliding with the platform `role`
  attribute. The role-owning internal article receives the localized author name directly through
  `aria-label`; a host `aria-label` overrides it by attribute presence (including an explicitly
  empty override). Styling keys off the same reflected `message-role` host attribute; a bare `role="assistant"`
  is never an authoring API.
- `status: ChatMessageStatus = 'sent'` (`'sending' | 'sent' | 'failed' | 'streaming'`, reflected) —
  drives the footer's status dot/text, `status="failed"`'s danger treatment on the bubble, and the
  built-in retry button
- `timestamp?: LyraTimestamp` (`Date | string | number`, attribute: false) — normalizes through the
  ECMAScript TimeClip domain; invalid or throwing input is treated as unset (no timestamp rendered)
- `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the default
  `hour:minute` (`Intl.DateTimeFormat`, the component's effective locale) rendering of `timestamp`; a formatter that
  throws, or returns `null`/`undefined`, falls back to the default
- `collapsible: boolean = false` (reflected) — shows the built-in collapse/expand toggle in the header
- `collapsed: boolean = false` (reflected) — whether the message body is hidden; effective whenever
  set, independent of `collapsible` (which only controls whether the toggle button itself is
  rendered) — mirrors `lr-widget`'s identical `collapsible`/`collapsed` pair
- `attachmentsPlacement: ChatMessageAttachmentsPlacement = 'after'` (`'before' | 'after'`,
  attribute `attachments-placement`) — places the `attachments` slot before or after the message
  body; both the visual and reading order follow it.
- `actionsPlacement: ChatMessageActionsPlacement = 'inside'` (`'inside' | 'outside'`, attribute
  `actions-placement`, reflected) — `'outside'` renders the `actions` slot's content as a sibling
  immediately after `[part="bubble"]` instead of nested inside `[part="footer"]`'s own
  padding/background box, for an action row that must sit visually outside the bubble's chrome.
  `ChatMessageActionsPosition` remains exported as the same union.
- `messageId: string = ''` (attribute `message-id`, reflected) — optional stable application id,
  included in `lr-message-retry` detail. The built-in retry control is named from the localized
  author role via `conversationActionWithTitle` (never `messageId`).
- `avatarPlacement: ChatMessageAvatarPlacement = 'top'` (`'top' | 'start' | 'end'`, attribute
  `avatar-placement`, reflected) — `'top'` keeps `[part="avatar"]` in the header row above the body;
  `'start'`/`'end'` move it into its own column of `[part="bubble"]` beside the body at the inline
  start/end (mirrored under RTL). When the message has both an avatar and a visible header, the
  badges and collapse toggle align to the avatar's block midpoint. Any other value behaves as
  `'top'`.
- `withoutAnnouncements: boolean = false` (attribute `without-announcements`, reflected) — stops
  announcing status transitions through the shared live region (see "Accessibility of `status`"
  below). While set, neither the failure nor the streaming-complete
  announcement fires; the visible `[part="status-text"]` is unchanged. Use it when the application
  announces each finished reply with its own text. `announceStatus: boolean = true`
  (`announce-status`) is its deprecated alias with the opposite meaning.

**Events:** `lr-message-retry` (`detail: { messageId?: string }`; fired by the built-in retry button,
only rendered when `status="failed"`). `lr-toggle-request` is cancelable and carries
`{ expanded: boolean }` (`ChatMessageToggleDetail`) — `expanded` is the proposed state; preventing
it vetoes the built-in collapse/expand transaction. `lr-toggle` carries that same detail after the
accepted state is committed.

**Slots:** default (the message body), `avatar` (an avatar/icon for the message author), `badges`
(small status/metric chips — e.g. token count, latency, model name — entirely app-supplied), `actions`
(action controls such as copy/retry, rendered at the end of the footer), `attachments` (file/image
attachment chips, rendered below the message body), `failure` (only meaningful while
`status="failed"`: host-supplied content — typically a `role="alert"` banner plus its own retry
control — that replaces the built-in status text, retry button, and live-region announcement
entirely; unset, `status="failed"` renders the built-in status text and retry button)

**CSS parts:** `bubble`, `header` (hidden entirely when nothing is in it), `avatar`, `badges`,
`collapse-button` (only rendered when `collapsible`; named by the constant `toggleMessage` string,
`Toggle message`, while `aria-expanded` reports the state), `body` (hidden while `collapsed`; sets
`min-inline-size: 0` so wide flex/grid children shrink cleanly inside narrow bubbles),
`attachments`, `footer` (hidden entirely when nothing is in it), `status-indicator` (a small
decorative `aria-hidden` dot, absent while `status="sent"`), `status-text` (the visible text twin of
`status-indicator`), `timestamp`, `retry-button` (only rendered when `status="failed"` and the
`failure` slot is empty), `actions` (rendered inside the footer by default; a sibling immediately
after `bubble` when `actions-placement="outside"`), `failure` (`display: contents` wrapper for the
`failure` slot; contributes no box when the slot is empty)

**Themeable custom properties:** `--lr-chat-message-max-width` (default `80%` — the bubble's max
inline size; component-specific, no shared width token exists), `--lr-chat-message-width` (default
`auto` — the bubble's inline size; `fit-content` shrinks each bubble to its content, still capped by
`--lr-chat-message-max-width` and still aligned to its role's side, so a one-word user message renders
a compact end-aligned bubble), four role-scoped bubble color properties:

- `--lr-chat-message-bubble-bg` (default `var(--lr-color-surface)`) — bubble fill for every role
  except `user`.
- `--lr-chat-message-bubble-color` (default `var(--lr-color-text)`) — bubble text color for those
  same roles.
- `--lr-chat-message-user-bubble-bg` (default `var(--lr-color-brand-quiet)`) — bubble fill for
  `message-role="user"`.
- `--lr-chat-message-user-bubble-color` (default `var(--lr-color-text)`) — bubble text color for
  `message-role="user"`.

Prefer these over re-pointing the shared token a default happens to reference.
`[part='collapse-button']` reads the shared `--lr-icon-button-*` tokens (`bg`, `color`, `radius` and
their `-hover`/`-active` states) first. Overriding
`--lr-color-surface-raised` on the host also retints `[part='collapse-button']:hover` within this same
component, and which shared token backs each role's fill is not a stable contract — it changed
between 4.x and 5.0.0, which silently turned one consumer's inner-surface scrim into the whole
bubble (near-black text on `rgba(0,0,0,0.22)`, visible only by eye). These four are that stable
contract.

Three border properties cover every role:

- `--lr-chat-message-bubble-border-width` (default `var(--lr-border-width-thin)`) — the border width
  for every role and status; `0` removes the border everywhere.
- `--lr-chat-message-bubble-border-color` (default `var(--lr-color-border-subtle)`) — the border
  color for every role except `user`.
- `--lr-chat-message-user-bubble-border-color` (default `transparent`) — the border color for
  `message-role="user"`.

`status="failed"`/`"streaming"` keep painting their own `--lr-chat-message-failed-border-color` /
`--lr-chat-message-streaming-border-color` over a recolored resting border.

```html
<!-- Plain-text assistant reply with a side avatar: no border, no fill -->
<lr-chat-message
  message-role="assistant"
  avatar-placement="start"
  style="--lr-chat-message-bubble-border-width: 0; --lr-chat-message-bubble-bg: transparent;"
>
  <span slot="avatar" aria-hidden="true">A</span>
  Reply text
</lr-chat-message>
```

Two matching geometry properties cover the bubble's box:

- `--lr-chat-message-bubble-padding` (default `var(--lr-space-m)`) — the bubble's padding.
- `--lr-chat-message-bubble-radius` (default `var(--lr-radius)`) — the bubble's corner radius.
  Bubble-only by design: `[part='collapse-button']` and `[part='retry-button']` keep reading the
  shared `--lr-radius`, so a rounder bubble never desyncs those controls from the rest of the
  library.
- `--lr-chat-message-user-bubble-padding` and `--lr-chat-message-user-bubble-radius` override those
  values for user messages. `--lr-chat-message-assistant-bubble-padding` and
  `--lr-chat-message-assistant-bubble-radius` apply to assistant messages.
  `--lr-chat-message-system-bubble-padding` and `--lr-chat-message-system-bubble-radius` apply to
  system messages. Each falls back to the matching shared bubble property.

**Prefer these to a `::part(bubble)` padding/radius override.** A consumer `::part()` rule wins only
for the CSS properties it actually declares; changing padding or radius does not erase unrelated
role/status colors or borders. The named hooks are the stable, narrow geometry contract and can be
set once above a whole transcript. They are consumed as inline `var()` fallbacks rather than
declared on `:host`, so the host cannot shadow an inherited value.

Plus shared tokens `--lr-space-xs/-m`, `--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-color-brand-quiet`, `--lr-color-brand`, `--lr-color-text-quiet`, `--lr-color-danger`,
`--lr-color-danger-quiet`, `--lr-radius`, `--lr-icon-button-size`, `--lr-focus-ring-*`,
`--lr-transition-interactive`, and `--lr-transition-ambient` (default `1.8s ease-in-out`) — the
streaming-indicator pulse animation's cycle, the same shared compound token
`<lr-typing-indicator>` uses.

`[part=bubble]`'s background resolves through `--lr-color-surface`. If your own panel/container
background already maps to that same token, override `[part=bubble]`'s background explicitly (e.g.
via `::part(bubble)`) so message bubbles stay visually distinct from the surrounding panel.

> Retheming a bubble from outside `<lr-chat-message>` (e.g. per-thread or per-role colors)?
> Set `--lr-theme-*` on the ancestor wrapper, not `--lr-*` directly — see `llms/shared/styles-and-tokens.md`'s
> "Theming and design tokens" section for why a `--lr-*` override on a wrapper only reaches that
> wrapper's _direct_ children, not a nested `<lr-*>` host's shadow DOM.

**Optional peer deps:** none. The status-transition announcements described below go through the
document's shared live region; no element is rendered per message.

```html
<lr-chat-message message-role="assistant" status="streaming">
  <span slot="avatar">🤖</span>
  <span slot="badges">gpt-5.4 · 1.2s</span>
  <lr-markdown content="Here's what I found…"></lr-markdown>
  <button slot="actions">Copy</button>
</lr-chat-message>
<script>
  document
    .querySelector("lr-chat-message")
    .addEventListener("lr-message-retry", () => resend());
</script>
```

Accessibility of `status`: the current status is always available as plain visible text
(`[part="status-text"]`), never color alone. A transition _to_ `"failed"`, or _from_ `"streaming"` to
`"sent"` (a stream finishing), is additionally announced through the document's shared live region —
`"failed"` announces assertively (`"Message failed to send."`), a streaming→sent completion announces
politely (`"Message complete."`) — so a screen-reader user not currently focused on this message
still learns about it. No other status transition is announced (e.g. `streaming`→`sending`, or
`sending`→`sent` without having passed through `streaming`, produce no announcement).
`without-announcements` turns off both announcements.

**Known gotchas:**

- mounting a message with `status="failed"` (or any other non-`"sent"` status) already set does
  **not** announce anything — only a genuine _later_ transition (`changed.get('status') !==
undefined`, i.e. not the very first update) triggers the live-region announcement.
- `lr-message-retry` carries `{ messageId?: string }`; the field is the component's `messageId` when set,
  and is omitted otherwise.
- the header/footer/avatar/badges/attachments/actions wrappers are shown/hidden via the `hidden`
  attribute, not conditional templating. Slot presence is tracked by `SlotPresenceController`
  (seeded from light-DOM children on first browser update and refreshed on `slotchange` and light-DOM
  mutations), while `failure` suppresses the built-in failed UI only once slot presence is resolved.
- `messageRole` reflects as `message-role`, which is also the host selector used by component
  styling. Never use `[role="user"]` as author state.

**Additional API surface:**

- `--lr-chat-message-system-color` — System-message text color. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-streaming-border-color` — Streaming bubble border. Default: `var(--lr-color-brand)`.
- `--lr-chat-message-failed-border-color` — Failed bubble border. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-failed-bg` — Failed bubble fill. Default: `var(--lr-color-danger-quiet)`.
- `--lr-chat-message-failed-color` — Failed bubble text color, for every role. Default:
  `var(--lr-color-text)`. It pairs with `--lr-chat-message-failed-bg`, so a light role text color
  (e.g. white `--lr-chat-message-user-bubble-color` on a dark brand fill) never lands on the pale
  failed fill; restyle both together.
- `--lr-chat-message-footer-color` — Default footer text. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-user-footer-color` — User-message footer text. Default: `var(--lr-color-text)`.
- `--lr-chat-message-failed-footer-color` — Failed-message footer text. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-indicator-color` — Default status indicator. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-streaming-indicator-color` — Streaming indicator. Default: `var(--lr-color-brand)`.
- `--lr-chat-message-failed-indicator-color` — Failed indicator. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-failed-status-color` — Failed status text. Default: `var(--lr-color-danger)`.

---
