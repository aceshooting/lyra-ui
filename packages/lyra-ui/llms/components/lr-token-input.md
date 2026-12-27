<!-- GENERATED from llms/forms/lr-token-input.md -->

# `lr-token-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-token-input.js';` (stable alias, registers tag)
- **Class** `LyraTokenInput`, unregistered from `@aceshooting/lyra-ui/components/forms/token-input/token-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 22 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-token-input`

The field uses `--lr-form-control-padding-block` for the space above and below each row of tokens.

The draft field and inline token editor use native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

An editable form-associated token list. Enter, comma, Tab, or blur commits a token; Tab is not
prevented, so focus still advances normally. Backspace removes the last token. `value` is a
readonly owned `readonly string[]` snapshot and repeated values are submitted under `name`; mutate
a new array and reassign it to change the list.
String values and defaults use the delimiter supplied in the same update, regardless of binding
or attribute order. Already committed token arrays keep their contents when the delimiter changes.

Composing keyboard events (`isComposing` or legacy key code 229) remain with the native draft or
inline editor without adding/removing tokens, committing an edit or closing the editor. Normal
Enter, delimiter, Tab, Backspace and Escape behavior is unchanged after composition.

Host `aria-describedby` references resolve in the host's root and precede local hint/error guidance
on the native draft input. Live source replacement, removal, reinsertion, host reconnection and
document adoption update the relationship. Removing `label`, `hint` or `error-text` removes that
copy; the property then reads `''`.

Editable token labels vertically center their text within the existing pointer target while
retaining narrow-content ellipsis, wrapping and alignment with the remove action. The ordinary
noneditable token layout remains the default. Reassigning the same committed token sequence
preserves the inline editor, its draft, and its focus. A changed sequence ends the edit.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the token row exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the token row.

**Properties:** live, non-reflecting `value`, reflected `defaultValue` (attribute `value`, encoded
as a JSON string array. A plain-text attribute such as `value="a, b"` uses the same delimiter
and comma fallback as a string assignment. A JSON array preserves each string as one token),
`customError` (`custom-error`), `label`, `hint`, `errorText`
(`error-text`), `withLabel`/`withHint` (`with-label`/`with-hint`, default `false` — server-rendering
hints that reserve the label and hint rows before slotted content is observed; an empty reserved
label never replaces the fallback accessible name), `placeholder`, `name` (`null` removes it),
`required`, `disabled`,
`readonly: boolean = false` (reflected — forwards native read-only behavior to the draft input and
the inline token editor, and blocks adding, removing or editing a token while leaving the draft
input, tokens and remove buttons focusable and the current value submitted with the form, mirroring
`lr-input`'s `readonly`),
`accessibleLabel` (attribute `aria-label` — forwarded to the input wrapper
and draft text input. Whitespace alone falls back to the visible label, placeholder, or localized name. `aria-label=""` remains an explicit empty
override and suppresses visible-label linkage), `spellcheck: boolean = true`, `autocapitalize: string = ''`, and `autocorrect` (read: `boolean = true`; write: `boolean | string`, attribute values
`on`/`off`) — all three native text-entry hints are forwarded to both the draft input and the inline
token editor. `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm'` (reflected —
same scale as `lr-input`'s `size`, scaling the input-wrapper's row height and text size across six
tiers, and both `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large` are accepted; the remove
button retains the shared `--lr-icon-button-size` minimum hit area across all sizes), `pill`
(reflected, default `false` —
rounds the token row's and chips' corners by changing their private radius defaults to
`--lr-radius-pill`; an inherited or direct `--lr-token-input-radius` (row) or
`--lr-token-input-token-radius` (chips) value remains authoritative),
`allowDuplicates`
(`allow-duplicates`, not reflected, default `false`), `editable` (reflected, default `false` — see below), and
`delimiter: string | null` (default `','` — see below).
`maxTokensVisible: number = 200` (attribute `max-tokens-visible`) limits the number of mounted
tokens. Omitting or removing the attribute, or supplying a negative or non-finite limit, uses the
200-token window, and a fractional limit truncates; set `max-tokens-visible="0"` to keep mounting
every token.
The `previous-page` and `next-page` buttons page through the tokens, including in a read-only
field. The `token-overflow` part shows how many tokens are outside the current window. The value
array and form submission always include every token.
The native text hints `autocomplete`, `inputmode` (`inputMode`; the lowercase `inputmode` property
is an alias), and `enterkeyhint` (`enterKeyHint`, likewise aliased) go to both the draft input and the inline token editor. Empty values leave the
optional native attributes unset. The default accessible name is localized as "Tokens" when the
field has no label, accessible-name override, or nonblank placeholder.

`resetValidity()` clears a `setCustomValidity()` message and recomputes the token constraints (a
`required` list with no tokens stays `valueMissing`). The static `validators` getter returns the
intrinsic validator catalog, reporting the current `required`/`min-tags`/`max-tags` validity under the
native `ValidityState` keys.

More properties: `withClear` (attribute `with-clear`, reflected, default `false`): Shows a button that removes
every token while there is at least one and the control is neither disabled nor readonly. Synced
with the non-reflected `clearable` alias.

**Slots:** `label`, `hint`, `error`, `start` (adornment before the tokens), `end` (adornment after
the draft input) — both wrapped in a `hidden`-toggling span, mirroring `lr-combobox`'s identical
`start`/`end` — and `clear-icon` (replaces the clear button's glyph).
**Events:** native `InputEvent` `input`, `lr-input`, native `Event` `change`, then `lr-change` for
each list mutation; native events have no detail and both aliases carry a frozen
`{ value: readonly string[], previousValue: readonly string[] }` snapshot.
Native `FocusEvent` `focus`/`blur` are relayed once from the draft and inline editor, preserving
`relatedTarget`. `lr-token-add-request`
(`detail: { value, values }`, where `value` is the final added token and `values` is the frozen,
readonly, complete ordered set (deduplicated unless `allowDuplicates`) of tokens added by that commit — cancelable;
`preventDefault()` keeps the tokens out of `value` and leaves the typed draft text in the input
unchanged so the user can correct it, rather than clearing it),
`lr-token-remove-request`
(`detail: { value, index }` — cancelable; `preventDefault()` keeps the token in `value`
unchanged), and `lr-token-edit-request`
(`detail: { value, previousValue, index }` — an existing token is about to be edited in place —
cancelable; `preventDefault()` keeps the token in `value` unchanged and leaves the inline editor
open with the user's edited text intact, rather than closing and discarding it).
All three mutators share one veto contract.
`lr-create` (`detail: { inputValue }` — cancelable) fires once per typed or pasted candidate
before the batch-level `lr-token-add-request`; `preventDefault()` drops that one token, and when
every candidate is rejected the draft text stays in the input. `lr-clear` (`detail: null`) fires
after `input`/`change` when the clear button removed the tokens; each removal is first proposed
through `lr-token-remove-request`, so a vetoed token stays.
`lr-invalid` (`detail: null`) is emitted once as a bubbling/composed, cancelable alias when native
validity fails. Calling `preventDefault()` also cancels the native `invalid` event and suppresses
the browser’s validation bubble.
**CSS parts:** `form-control`, `form-control-label`, `input-wrapper`, `token`, `token-label` (the
token's text, doubling as the roving-focus edit trigger — rendered only while `editable`),
`token-editor` (the inline text field that replaces a token's text while it is open for editing —
rendered only while `editable` and only for the token being edited), `remove` (the
per-token remove button, floored at the shared `--lr-icon-button-size` tap size around a compact
glyph), `token-overflow` (the localized count of unmounted tokens), `input`, `start`, `end`, `hint`,
`error`, `clear-button`, `previous-page`, and `next-page`. `focus()`, `click()`, and `select()`
forward to the internal draft text input; `blur()` releases whichever internal surface holds focus. `selectionStart`, `selectionEnd`, and `selectionDirection` are readable/
writable native-selection passthroughs; `setSelectionRange(start, end, direction?)` and
`setRangeText(replacement, start?, end?, selectMode?)` expose the matching native methods.
`setRangeText()` synchronizes the pending draft without emitting `input`/`change`, so the next
delimiter, Enter, or blur commit consumes the edited text. `getForm()` returns the browser-resolved
owning form. `setCustomValidity(message)` carries a
rejection no client-side constraint can express
("that tag is reserved"): a non-empty message raises `customError` and blocks submission, `''`
restores the control's own computed validity so a `required` control with no tokens goes back to
`valueMissing`. It survives every token add, removal and edit, and a `form.reset()`. While the
control is disabled or `readonly` it is barred from validation: a retained custom error does not
set `aria-invalid`, and `reportValidity()` does not count as interaction.

`defaultValue` is the current reset target. A live `value` write marks the token list dirty, so a
later default/attribute mutation does not overwrite it; `form.reset()` restores the latest default
and makes the value pristine again. Session restoration uses repeated entries in a `FormData`
state, is independent of the current `name`, accepts early delivery, rejects malformed/file state
to an empty list, and emits no user events.

**`editable` — editing a token in place.** Off by default, in which case the token row renders
exactly as it does without the feature and stays non-focusable. Turn it on and each token becomes a
roving tab stop (one Tab stop for the whole row): click, Enter, Space, or F2 opens an inline
editor on that token; ArrowLeft/ArrowRight move between tokens (swapped under RTL, since they mean
previous/next _visually_), Home/End jump to the first/last. Inside the editor, Enter commits and
returns focus to the token, Escape cancels (and is consumed rather than left to bubble, so an
enclosing dialog or popover does not also close), and blurring commits _without_ pulling focus
back — a blur means the user already aimed focus elsewhere. Pressing a remove button keeps the
editor focused so the click lands; the removal closes the editor and discards its draft. Opening a
second editor commits the first. A changed inline edit commits and emits
its native/alias input-change sequence before the public native/alias blur sequence. Both the draft
and inline editor relay one native bubbling/composed host `focus` or `blur` event while their source
event stays internal.
`lr-token-edit-request` fires only for an edit
that actually changed something: a reverted, unchanged, emptied, or (under the default
`allowDuplicates = false`) duplicate-colliding edit is discarded silently, mirroring how a
duplicate draft is skipped rather than rejecting the whole entry. Own or fieldset-cascaded
disablement removes every token label's tabindex, renders `aria-disabled="true"`, retires any
internal focus/editor state, and suppresses enabled hover/active paint. Re-enabling renders
`aria-disabled="false"` and restores exactly one roving token stop.
Host `focus()` and `click()` are also synchronous no-ops under own or fieldset-cascaded disablement,
including the same task that sets `disabled` before Lit has updated the still-rendered native draft.
`blur()` remains available to release existing focus.
When a focused token label, editor, or remove action disappears through its own removal or a
controlled `value`/pristine `defaultValue` shrink, DOM focus moves to the nearest surviving
equivalent surface at the clamped index. If no token remains it moves to the draft input; a newer
explicit focus destination outside the component is never reclaimed.

**`readonly` — locking the committed list.** Reflects native read-only behavior onto both the draft
input and the inline token editor, and blocks every other value-committing affordance: typing (or a
programmatic `input`/`change` dispatch) into the draft, Enter/delimiter/Tab draft commits,
Backspace-removes-last-token, clicking a remove button, and opening or committing the inline
editor (`editable`). The remove buttons stay focusable but render `aria-disabled="true"` and the
disabled paint; editable token labels stay focusable, render `aria-disabled="true"`, and drop
their edit pointer and hover paint. Unlike `disabled`, it never removes the draft input, a token label, or a
remove button from the tab order, never blocks `focus()`, and never excludes the current value from
`FormData` on submit — only `disabled` does that. Turning it on while a draft is half-typed or an
inline editor is open discards that uncommitted state without moving focus.

**`delimiter` is a set of single characters, and it is nullable.** Each character of the string is
a delimiter on its own: `delimiter=";,"` splits at every semicolon and at every comma, and typing
either one commits the draft. Characters are code points, so an emoji delimiter stays whole.
Pasted text joins the draft and is split when the draft is committed. Set `delimiter` to `null`
to keep the draft whole on commit and disable delimiter keystrokes. Use `delimiter="none"`,
`delimiter=""`, or a property binding (`.delimiter=${null}`). The literal `delimiter="null"`
makes `n`, `u`, and `l` delimiters. Removing the attribute restores the comma default.

**`max-tags` / `min-tags`** (`maxTags`/`minTags`, both `null` by default, so unset changes nothing).
At the maximum, typed or pasted text cannot commit and stays in the field (a split draft commits what fits
and leaves the rest); removal, inline editing and clearing keep working. A programmatic `value` longer than
`max-tags` reports `rangeOverflow`; a list shorter than `min-tags` reports `rangeUnderflow`, enforced only
once at least one token exists (use `required` for the empty case). Messages are localized
(`tokenInputTooFew`, `tokenInputTooMany`); disabled or readonly controls report neither.

**`with-clear` / `clearable`** show a `clear-button` (icon via the `clear-icon` slot) while there are tokens
and the control is neither disabled nor readonly. It proposes each removal through the cancelable
`lr-token-remove-request` (a vetoed token stays), then emits `input`/`lr-input`/`change`/`lr-change` and
`lr-clear`, and returns focus to the draft input.

**`value` and `inputValue`.** Strings assigned to `value` or `defaultValue`, and plain text supplied
through the `value` attribute, split into trimmed, non-empty tokens at each character of `delimiter`.
When `delimiter` is `null` or empty, these strings still split on comma. Assign `['a,b']` or use
`value='["a,b"]'` to supply a single token containing a comma. The reflected `value` attribute is
a JSON array. `inputValue` reads and writes the uncommitted draft without committing it.

**`lr-create`** is a cancelable per-token proposal (`detail: { inputValue }`) emitted for every typed or pasted
candidate before the batch-level `lr-token-add-request`; `preventDefault()` drops that one token, and the
draft stays when every candidate is rejected.

**Part aliases and states.** `tag-input` (= `input-wrapper`), `tags` (display-contents wrapper around the
tokens), `tag` (= `token`), `tag__content` (the token text), `tag__remove-button` and
`tag__remove-button__button` (= `remove`) sit beside the existing parts. Because a part can now carry
several names, match parts with `[part~="token"]` rather than `[part="token"]`. `:state(blank)` matches
while there are no tokens and `:state(readonly)` while `readonly` is set.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker),
not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. It marks the control, not an individual token. With no label
text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-token-input-placeholder-color` defaults to
`--lr-color-text-quiet` and styles both native placeholders.
`--lr-token-input-padding` (the input-wrapper padding, scaled by
`size`), `--lr-token-input-font-size` (the input-wrapper and token font size, scaled by `size`),
`--lr-token-input-control-min-height` (the input-wrapper's block-size floor, scaled by `size`),
`--lr-token-input-control-height` (exact input-wrapper height — undeclared by default, leaving the
`--lr-token-input-control-min-height` floor only; set it to a length to both floor and cap the row,
e.g. to pixel-match a sibling field in the same toolbar row). An uncapped row grows as tokens wrap.
A capped row explicitly clips inline overflow and becomes a block-axis scrollport, preserving every
wrapped token and remove/edit action with its shared `--lr-icon-button-size` floor instead of
clipping them; keyboard focus scrolls the destination token into view. `--lr-token-input-input-inline-size`
(the editable input's `flex-basis` inside the wrapped token row; undeclared by default, falling back
inline to `--lr-size-8rem`), `--lr-token-input-min-input-inline-size` (default `--lr-size-4rem`, the
floor that input keeps once tokens have consumed the row), and `--lr-token-input-editor-inline-size`
(default `--lr-size-6rem`, the inline size of the inline token editor opened by `editable`).

**Additional API surface:**

- `--lr-token-input-token-padding` — Per-token chip padding, scaled by `size`.
- `--lr-token-input-gap` — Gap between form/row children. Default: `var(--lr-space-xs)`.
- `--lr-token-input-token-gap` — Gap inside token chips. Default: `var(--lr-space-2xs)`.
- `--lr-token-input-radius` — Corner radius of the token row, its clear button and the editable
  token labels; chips use `--lr-token-input-token-radius`. Default: `var(--lr-form-control-radius)`.
- `--lr-token-input-token-bg` — Token chip background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-token-input-token-color` — Token chip text color. Default: `var(--lr-color-text)`.
- `--lr-token-input-token-radius` — Token chip corner radius. Default: `var(--lr-radius)` (`pill` rounds it fully), the same as the `lr-select` and `lr-combobox` chips.
- `--lr-token-input-action-hover-bg` — Backwards-compatible aggregate edit/remove hover
  background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-token-input-edit-hover-bg` / `--lr-token-input-edit-active-bg` — Editable token-label
  hover and pressed backgrounds. The hover hook falls back to
  `--lr-token-input-action-hover-bg`; the pressed hook defaults to its active-state mix.
- `--lr-token-input-remove-hover-bg` / `--lr-token-input-remove-active-bg` — Remove-action hover
  and pressed backgrounds, with the same aggregate-hover and active-state fallbacks.
- `--lr-token-input-focus-border-color` — Focused row border color. Default: `var(--lr-color-brand)`.
- `--lr-token-input-fill` — Resting input-row background. Default:
  `var(--lr-color-surface)`.
- `--lr-token-input-border-color` — Resting input-row border color. Default:
  `var(--lr-color-border)`. The invalid and focused states keep their own hooks and still win
  over it.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  row holds focus. Default: `none`. Additive — the focus outline and the focused border are
  never replaced by it.
- `--lr-form-control-transition` — Opt-in `transition` for the row's border and halo, shared with
  `lr-input`, `lr-select` and `lr-combobox` (for example `border-color 150ms, box-shadow 150ms`).
  Default: `none`; `prefers-reduced-motion: reduce` always disables it.
- `--lr-form-control-focus-outline` — Opt-in replacement for the row's focus outline, an `outline`
  shorthand (for example `0 solid transparent` beside the shared halo). Default:
  `var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)`. Forced colors always restore the
  standard ring.
- `--lr-token-input-invalid-border-color` overrides the shared `--lr-form-control-invalid-border-color` on this row. The default is `--lr-color-danger`.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
