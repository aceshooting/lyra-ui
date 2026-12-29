<!-- GENERATED from llms/conversation/lr-message-actions.md -->

# `lr-message-actions`

- **Import** `import '@aceshooting/lyra-ui/components/lr-message-actions.js';` (stable alias, registers tag)
- **Class** `LyraMessageActions`, unregistered from `@aceshooting/lyra-ui/components/conversation/message-actions/message-actions.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-message-actions`

Set `disabled` to disable all built-in controls and make slotted actions inert.

The per-message action toolbar for `lr-chat-message`'s `actions` slot: opt-in built-ins (copy /
regenerate / edit / feedback) that emit intent events, plus a default slot for custom controls (e.g.
a slotted `lr-branch-picker`). `role="toolbar"` with WAI-ARIA APG roving-tabindex; ArrowLeft/
ArrowRight (RTL-aware) plus Home/End move focus across every stop — built-ins and slotted controls
alike. Composite controls expose ordered logical actions through the exported
`LyraToolbarActionProvider` protocol, so implementation nodes stay private while the toolbar can
focus and set each logical tab stop. Providers announce order/availability changes with
`lr-toolbar-actions-change`; plain authored controls remain observed in light DOM.
Disabled, hidden, `aria-hidden`, `aria-disabled`, inert, or no-longer-actionable controls (including
controls beneath an unavailable ancestor) are excluded before the usable roving fallback is chosen.
Those states and `tabindex` are observed live, not only at mount/slot assignment; former stops are
cleared immediately. Slotted custom elements contribute their actual composed action targets rather
than their host merely because it has a `focus()` method; multiple nested actions (for example both
feedback thumbs or branch-picker buttons) remain distinct stops. If the focused action is removed or
becomes unavailable, focus moves to the nearest survivor or the stable toolbar, without overriding a
newer external focus move. Keyboard movement starts from the action that actually received the event,
even after a controlled state write changed the remembered stop.

ArrowLeft/ArrowRight/Home/End from a slotted feedback comment editor, or any slotted text field,
remain native editing keys, and a key a slotted control already handled (`preventDefault()`, as an
open `lr-menu` does) stays with it. Items of a slotted composite widget (an open menu, a listbox)
are never toolbar stops. Roving navigation still operates on the actual toolbar and thumb actions.

**Properties:** `controls: MessageActionControl[] = []` (attribute: false) —
`MessageActionControl = 'copy' | 'regenerate' | 'edit' | 'feedback'` (exported here); which built-ins
render, in that order. Duplicate names are omitted first-wins before rendering, roving focus, or
intent events, so each built-in can occur at most once. `copyText: string = ''`
(attribute `copy-text`) — required for the `copy` built-in to render at all. `tooltip:
LyraCopyButtonTooltip = 'full'`, `copyLabel?: string` (attribute `copy-label`) and
`successLabel?: string` (attribute `success-label`) — forwarded unchanged to the `copy` built-in's
`lr-copy-button`, with that component's meanings: `tooltip="copy"` keeps only the copy feedback,
`"none"` disables the tooltip. Unset labels keep the copy button's localized Copy/Copied; an
explicit empty string suppresses that fallback. `feedbackRating: MessageFeedbackValue = null` (attribute `feedback-rating`) — forwarded to the
embedded `lr-message-feedback`. `feedbackDetail?: MessageFeedbackDetailConfiguration` (attribute:
false) — optional detail-panel configuration forwarded to `.detail`; omitted by default so the
embedded control stays thumbs-only. `feedbackDetailFor: MessageFeedbackDetailFor = 'down'`
(attribute `feedback-detail-for`), `feedbackReasonIds: readonly string[] = []` (attribute: false),
`feedbackComment: string = ''` (attribute `feedback-comment`), and
`feedbackWithdrawable: boolean = false` (attribute `feedback-withdrawable`, reflected) forward to
`.detailFor`, `.reasonIds`, `.comment`, and `.withdrawable` on the embedded `lr-message-feedback`.
The other options of that component are forwarded the same way:
`feedbackDetailByRating?: MessageFeedbackDetailByRating` (attribute: false),
`feedbackImmediateRating: boolean = false` (attribute `feedback-immediate-rating`, reflected),
`feedbackKeepComment: boolean = false` (attribute `feedback-keep-comment`, reflected),
`feedbackWithClose: boolean = false` (attribute `feedback-with-close`, reflected),
`feedbackCommentHint: string | null = ''` (attribute `feedback-comment-hint`),
`feedbackWithCount: boolean = false` (attribute `feedback-with-count`, reflected),
`feedbackMaxCommentLength?: number` (attribute `feedback-max-comment-length`) and
`feedbackErrorText: string | null = ''` (attribute `feedback-error-text`).
`feedbackPending: boolean` (read-only, nonreflecting) — true only while the current built-in
feedback control awaits settlement; it has no `feedback-pending` attribute or change event.
`revealOnInteraction: boolean = false` (reflected, attribute `reveal-on-interaction`) — hides
the bar until the closest `lr-chat-message` ancestor is hovered, or the toolbar contains focus. It
also stays revealed while an `lr-dropdown`, `lr-popover`, `lr-context-menu` or a picker (`lr-select`, `lr-combobox`, `lr-color-picker`, `lr-date-input`, `lr-time-input`, `lr-export-button`) opened
from a slotted control is open, since that menu sits in the browser top layer, where focus inside it does not
count as focus within the toolbar in Chromium and WebKit. The open detail form of a feedback control
in the bar keeps it visible too.
`disabled: boolean = false` (reflected) — disables all built-in controls and marks slotted actions
inert. `label?: string` — accessible name override for the toolbar. Omitting it localizes the default
`messageActionsLabel` message; an explicit empty string suppresses that default and renders no
label. `accessibleLabel: string | null =
null` (attribute `aria-label`) — overrides the toolbar's computed accessible name, winning over
`label` and the localized default; attribute-reflects from a host-level `aria-label`.

**Themeable custom properties:** `--lr-message-actions-gap` sets the spacing between toolbar controls
(default `var(--lr-space-2xs)`).

**Methods:** `finalizePendingSubmit(submissionId: string): boolean` and
`revertPendingSubmit(submissionId: string): boolean` settle only the current built-in feedback
request. Both return `false` for blank, stale, mismatched, removed, or replaced requests.

**Events:** `lr-regenerate`/`lr-edit` — a built-in was activated, `detail: null`. `lr-copy` —
frozen `detail: { ok: true, text }`, emitted only after the embedded `lr-copy-button`'s clipboard
write fulfills (bubbles/composed already, not re-emitted). A failed write surfaces
`lr-copy-error` with frozen
`detail: { ok: false, text, reason, error }`; `reason` is `'unsupported' | 'denied' | 'failed'`.
`lr-feedback-change`/`lr-feedback-submit-request`/`lr-feedback-withdraw-request` — bubble unchanged
from the embedded `lr-message-feedback`; both requests are cancelable, and the frozen submit/withdraw details include `submissionId`
(and `stage` on submits while `feedback-immediate-rating` is set),
which is the value to pass to either settlement method. A colliding event from an
arbitrary slotted child is contained at that slot boundary rather than being mistaken for a
built-in action.

Composite toolbar providers must expose nonblank action ids that are unique within that provider;
invalid actions and later duplicates are omitted before roving focus ownership.
**Slots:** default — additional controls (e.g. `lr-copy-button`, `lr-icon-button`,
`lr-branch-picker`) appended after the built-ins; they participate in the toolbar's arrow-key
navigation. A standalone `lr-toggle` (pin, read aloud) is a `LyraToolbarActionProvider` and joins the
toolbar's single roving stop through its internal button; an `lr-toggle-group` slotted here keeps its
own tab stop, and its toggles contribute no actions while grouped.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded), `base` (the toolbar, `role="toolbar"`), `copy-button` (the embedded
`lr-copy-button`), `regenerate-button`, `edit-button`,
`regenerate-button-control` / `edit-button-control` (each built-in action's own native `<button>` —
as of 16.0.0 both are composed `<lr-icon-button>`s, so `--lr-icon-button-*` retunes them and the
toolbar's roving tab stop is leased on the native control rather than the host), and `feedback` (the
embedded `lr-message-feedback`).

The toolbar has no `size`/`compact` property: every built-in's hit area is `<lr-icon-button>`'s
shared `--lr-icon-button-size` floor (2.25rem/36px), same as everywhere else in the library. For a
dense action row, lower `--lr-icon-button-size-scope` or `--lr-theme-icon-button-size` (not `--lr-icon-button-size`, which every
`LyraElement` re-declares on its own `:host` and so never reaches a composed child) on this element
or an ancestor, or reach a built-in's composed native control directly through
`::part(regenerate-button-control)` / `::part(edit-button-control)`. A coarse-pointer/no-hover
media rule then floors the rendered hit area at 2.75rem/44px regardless of how far a dense-row
override lowered it, so the shrink is safe on a touch device.
