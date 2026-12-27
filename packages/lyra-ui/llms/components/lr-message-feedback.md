<!-- GENERATED from llms/conversation/lr-message-feedback.md -->

# `lr-message-feedback`

- **Import** `import '@aceshooting/lyra-ui/components/lr-message-feedback.js';` (stable alias, registers tag)
- **Class** `LyraMessageFeedback`, unregistered from `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 22 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `comment`: `--lr-message-feedback-comment-hover-border-color`; `submit-button`: `--lr-message-feedback-submit-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-message-feedback`

For the feedback buttons, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

The feedback control registers `lr-chip` when it first renders reasons. Await `updateComplete` before using a rendered chip. Server renderers can import the chip entry to include its shadow content.

Thumbs up/down for one assistant message, with an optional inline detail step (categorical reason
chips + a free-text comment) that opens as a disclosure directly below the thumbs. Emits; never
persists — a host reflects a previously-recorded rating back via `rating` (+ `disabled` for a
read-only display). Activating the pressed thumb while its detail panel is open toggles it off to
`null`. If an applicable panel was closed without changing the rating (for example with Escape),
activating the still-pressed thumb reopens it with the surviving draft. A thumbs-only control always
uses the ordinary re-activate-to-clear toggle.

Asynchronous finalization or reversion preserves focus on an outside control. Settlement retains the
existing thumb/submit fallback when focus remains within the feedback or was lost as its pending
controls became disabled.

**Properties:** `rating: MessageFeedbackValue = null` (`'up' | 'down' | null`, reflected;
unrecognized values normalize to `null` and remove the reflected attribute),
`reasonIds: readonly string[] = []` (attribute: false) — controlled selected reason identifiers
restored from persisted feedback; reassigning replaces the active draft selection without emitting
events, `comment: string = ''` — controlled feedback comment restored from persisted feedback;
reassigning replaces the active draft comment without emitting events,
`withdrawable: boolean = false` (reflected) — enables explicit feedback withdrawal via
`lr-feedback-withdraw-request`, rendering `[part="withdraw-button"]` inside the detail panel and
routing active-rating clears through withdrawal,
`detail?: MessageFeedbackDetailConfiguration` (attribute: false) — one configuration with optional
`reasons?: readonly { id, label }[]`, `commentable?: boolean`,
`reasonSelection?: MessageFeedbackReasonSelection`, and `commentMaxLength?: number`; omit it for
thumbs-only feedback.
The record and nested reasons are a bounded clone-owned frozen snapshot; malformed, empty, blank,
and later duplicate reason ids are omitted first-wins before selection and submission. Create and
reassign a new detail record after changes.
`MessageFeedbackReasonSelection = 'multiple' | 'single'`; omitted or invalid selection mode uses
`'multiple'`. Single mode permits zero or one selected reason: activating another chip replaces
the selection, and activating the selected chip clears it. Chips retain optional pressed-button
semantics in a named group with a localized description, rather than becoming required radio
buttons. Replacing multiple mode with single mode retains the most recently selected still-valid
reason; removed reasons are pruned silently. `reasonIds` remains an array in submitted details.

`commentMaxLength` bounds the **raw draft** in UTF-16 code units, like native `maxlength`:
fractions truncate, zero permits only an empty draft, and absent, negative, nonfinite or nonnumeric
values impose no bound. An astral character counts as two units; whitespace counts before the
existing submission trim. The normalized limit reaches the native textarea. A script-written
oversized draft or a draft exceeding a newly reduced limit is preserved. Submission is refused
before creating a transaction or emitting `lr-feedback-submit-request`, and a localized
`comment-error` is linked to the actual textarea with `aria-describedby` and `aria-invalid`.
Correcting the length or removing the limit/comment field clears that length error. Replacing
`detail` also retires old pending submission IDs; stale settlement cannot apply the old policy.
Reason labels and submitted comment text remain caller content. The library localizes the
single-selection description and length error through `feedbackSingleReasonDescription` and
`feedbackCommentTooLong`.

```ts
import '@aceshooting/lyra-ui/components/lr-message-feedback.js';

const feedback = document.querySelector('lr-message-feedback')!;
feedback.detail = {
  reasonSelection: 'single', commentable: true, commentMaxLength: 500,
  reasons: [{ id: 'incorrect', label: 'Incorrect' }, { id: 'unclear', label: 'Unclear' }],
};
```

**Save now, complete later.** `immediateRating: boolean = false` (attribute `immediate-rating`,
reflected) submits a new rating as soon as a thumb is pressed, also when that thumb opens a panel. The
panel stays open, and its submit button sends the details as an update. While it is set, every
`lr-feedback-submit-request` detail carries `stage: MessageFeedbackSubmitStage`:

- `'rating'` — a thumb set, changed or cleared the rating. `reasonIds` and `comment` are always empty
  here and say nothing about details saved earlier, so store only the rating.
- `'details'` — the panel's submit button. The detail is the complete feedback.

Each request has its own `submissionId`. If the host prevents a `'rating'` request, the panel opens
busy; `finalizePendingSubmit(id)` leaves it open for the details, and `revertPendingSubmit(id)`
restores the previous rating.

```ts
feedback.addEventListener('lr-feedback-submit-request', async (event) => {
  const { stage, rating, reasonIds, comment, submissionId } = event.detail;
  event.preventDefault();
  try {
    await save(stage === 'rating' ? { rating } : { rating, reasonIds, comment });
    feedback.finalizePendingSubmit(submissionId);
  } catch {
    feedback.revertPendingSubmit(submissionId);
  }
});
```

`keepComment: boolean = false` (attribute `keep-comment`, reflected) keeps the comment draft when the
user switches to the other rating, and the selected reasons whose id that rating also offers. A rating
without a panel keeps the draft for later but submits it empty. Removing the rating still clears both.

`detailByRating?: MessageFeedbackDetailByRating` (attribute: false) — `{ up?, down? }`, each a
`MessageFeedbackDetailConfiguration`. A rating with an entry opens its panel with that entry, whatever
`detailFor` selects apart from `'none'`; an empty entry keeps that rating thumbs-only. A rating
without an entry uses `detail` and `detailFor`.

`withClose: boolean = false` (attribute `with-close`, reflected) adds a localized Close button
(`[part="close-button"]`) to the panel. Like Escape, it closes the panel without submitting, keeps the
rating and the draft, and returns focus to the active thumb.

`detailFor: 'none' | 'up' | 'down' | 'both' = 'down'` (attribute `detail-for`) selects which rating
owns that one detail panel. `commentHint: string | null = ''` (attribute `comment-hint`) adds
optional helper text below the comment textarea (overridden by the `comment-hint` slot).
`withCount: boolean = false` (attribute `with-count`, reflected) displays a localized live
character count (`[part="comment-count"]`) below the comment textarea, showing remaining characters
when a max length is active or the current character count otherwise, with debounced polite
announcements. `maxCommentLength?: number` (attribute `max-comment-length`) caps the raw comment
draft length (taking precedence over `detail.commentMaxLength` when set to a valid nonnegative
integer). `errorText: string | null = ''` (attribute `error-text`) displays an inline error
message (`[part="error"]`, overridden by the `error` slot) linked to the thumb buttons, the comment
textarea and the submit button via `aria-describedby`. An error that appears or changes after mount is
also announced, so set it when a held submission fails. It does not mark the comment as invalid; only
a comment over its length limit is.
`disabled: boolean = false` (reflected) makes a recorded rating read-only, and
`pending: boolean = false` (reflected) — set automatically when a submit listener prevents the
submission while host persistence is unresolved; all feedback controls are disabled and the panel
reports busy until that state is resolved.

When the optional comment textarea renders, `spellcheck: boolean = true`,
`autocapitalize: string = ''`, `autocorrect: boolean = true`, and
`wrap: MessageFeedbackWrap = 'soft'` forward to it; they have no effect without that textarea.
`MessageFeedbackWrap` is `'soft' | 'hard' | 'off'`, the native textarea wrap vocabulary.

**Methods:** `focus()` focuses the thumb matching the current `rating` (the up thumb when `null`);
`blur()` blurs whichever internal thumb or open detail-panel control currently holds focus; `click()` activates that same thumb when enabled.
`getToolbarActions()` returns the ordered logical thumb actions used by an enclosing toolbar.
`finalizePendingSubmit(submissionId?: string): boolean` completes a prevented submit after persistence succeeds, closing the
panel, announcing success, and returning focus to the active thumb.
`revertPendingSubmit(submissionId?: string): boolean` releases
the pending state after failure without clearing the draft or announcing success, restoring the
prior rating, panel state, selected reasons, and comment draft. A detail-panel submit remains open for retry, while a thumbs-only
submit remains panel-free; it likewise accepts an optional `submissionId` and returns `boolean`. The event
supplies a nonblank, never-reused id; a later/current settlement must use that exact id. Legacy
no-argument settlement remains available only for the first transaction that has never been
invalidated; stale or mismatched settlements return `false`.

**Slots:** `comment-hint` (custom helper text beneath the optional comment textarea; replaces
`comment-hint`), `error` (custom inline error message; replaces `error-text`).

**Events:** `lr-feedback-change` — `detail: { rating: 'up' | 'down' | null }`, fired when a thumb's
provisional rating changes or clears. `lr-feedback-submit-request` — cancelable
`detail: { rating: 'up' | 'down' | null; reasonIds: string[]; comment: string; stage?: 'rating' | 'details'; submissionId: string }`, fired for every
terminal thumbs-only choice/clear and by the detail panel's submit button; `stage` is present only
while `immediate-rating` is set. The pending transaction
is installed before dispatch, so even a synchronous listener may finalize/revert it safely. The
event detail is frozen.
`preventDefault()` holds the panel/control in `pending` and delays
success announcement/focus until `finalizePendingSubmit(detail.submissionId)`; call
`revertPendingSubmit(detail.submissionId)` on failure. The no-argument form is only the documented
legacy first-transaction path.
When uncanceled it retains the synchronous close/announce/focus behavior. `lr-feedback-withdraw-request`
— cancelable frozen `detail: { rating: 'up' | 'down'; submissionId: string }`, fired when
`withdrawable` is enabled and the user activates `[part="withdraw-button"]` or clears the active
rating. `preventDefault()` holds the control in `pending` until
`finalizePendingSubmit(detail.submissionId)` (which clears `rating`, closes the panel, resets the
draft, and emits `lr-feedback-change` `{ rating: null }`) or
`revertPendingSubmit(detail.submissionId)`. The optional comment
`<textarea>`'s native `focus` and `blur` are re-dispatched as bubbling, composed host events.
`lr-toolbar-actions-change` is the no-detail coordination event emitted when the provider's logical
toolbar actions change availability or order.
**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the root), `thumbs` (wrapper around both thumb buttons), `up-button`,
`down-button`, `panel` (the inline detail disclosure, only rendered when `reasons` is non-empty or
`commentable` is set), `reasons` (the reason-chip group), `comment` (the comment `<textarea>`),
`comment-hint` (optional helper text beneath the comment textarea), `comment-count` (live character
count beneath the comment textarea when `with-count` is set), `comment-error` (the localized
oversized-comment error), `error` (inline error message from `error-text` or the `error` slot),
`withdraw-button` (the panel's withdrawal button, rendered when `withdrawable` is set and a rating
is active), `close-button` (the panel's Close button, rendered when `with-close` is set), and
`submit-button`. The thumbs read the shared `--lr-icon-button-*` tokens (`bg`, `color`, `radius` and
their `-hover`/`-active` states), matching the `lr-icon-button` actions beside them in
`lr-message-actions`.

**Themeable custom properties:** six pressed-state hooks, three per thumb —
`--lr-message-feedback-up-active-color` (default `var(--lr-color-success)`),
`--lr-message-feedback-up-active-bg` (default `var(--lr-color-success-quiet)`),
`--lr-message-feedback-up-active-border-color` (default `var(--lr-color-success)`), and the thumbs-down
trio `--lr-message-feedback-down-active-color`, `--lr-message-feedback-down-active-bg`,
`--lr-message-feedback-down-active-border-color` (defaulting to `var(--lr-color-danger)`,
`var(--lr-color-danger-quiet)`, `var(--lr-color-danger)`). Each styles the glyph, background, and
border of its thumb only while that thumb is pressed. All six are declared as inline `var()`
fallbacks at the point of use and never on `:host`, so each can be set on the element _or on any
ancestor_ — a whole transcript's feedback controls retint from one declaration. That shape is
required because `::part(up-button)[aria-pressed='true']` is invalid CSS (Shadow Parts forbids an
attribute selector after `::part()`).
The submit button takes `--lr-message-feedback-submit-bg` (default `var(--lr-color-brand)`),
`--lr-message-feedback-submit-color` (default `var(--lr-color-on-brand)`),
`--lr-message-feedback-submit-border-color` (default `var(--lr-color-border)`),
`--lr-message-feedback-submit-hover-bg` and `--lr-message-feedback-submit-active-bg` (each defaulting to
its own fill mixed by the hover or press step); the comment field's hover edge is
`--lr-message-feedback-comment-hover-border-color` (default `var(--lr-color-brand)`).
