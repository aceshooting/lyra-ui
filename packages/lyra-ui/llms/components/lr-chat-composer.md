<!-- GENERATED from llms/conversation/lr-chat-composer.md -->

# `lr-chat-composer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-chat-composer.js';` (stable alias, registers tag)
- **Class** `LyraChatComposer`, unregistered from `@aceshooting/lyra-ui/components/conversation/chat-composer/chat-composer.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `maxLength` since `unreleased`; use property `maxlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `minLength` since `unreleased`; use property `minlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `readOnly` since `unreleased`; use property `readonly`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Optional peers** none
- **Themeable via** 12 parts, 27 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `action-button`: `--lr-chat-composer-busy-bg`; `base`: `--lr-chat-composer-bg`, `--lr-chat-composer-padding`, `--lr-chat-composer-gap`, `--lr-chat-composer-focus-shadow`; `chips`: `--lr-chat-composer-chips-gap`, `--lr-chat-composer-chips-max-block-size`; `textarea`: `--lr-chat-composer-busy-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-chat-composer`

Whitespace-only name overrides use the same fallback as an omitted name.

Plain Enter submits once per keypress. Browser shortcuts, Shift+Enter and IME composition keep their native behavior. The selection accessors return `null` before the textarea is available.

The message input for a chat/agent conversation surface: an auto-resizing `<textarea>` plus a
built-in send/stop button. Deliberately no label/hint/error chrome — a composite chat-input
control, not a labeled form field; wrap it in your own layout for that context. **Form-associated**
via the shared `FormAssociated` mixin (same shape as
`<lr-date-input>`) — `name: string = ''`, `value: string = ''`, `disabled: boolean = false`
(reflected), `required: boolean = false` (reflected) are all inherited, along with
`defaultValue: string = ''`, `customError: string | null = null` (`custom-error`), readonly
`effectiveDisabled: boolean`, `form: HTMLFormElement | null = null`, readonly `labels: NodeList`,
`validity: ValidityState`, `validationMessage: string`, and `willValidate: boolean`, plus
`getForm()`, `checkValidity()`/`reportValidity()`, and `setCustomValidity()`, so it participates in
native `<form>` submission/validation/reset like any other text control.

The inner textarea mirrors `required` through native `required`/`aria-required`. Its
`aria-invalid` remains false until the textarea has been blurred, then follows the host's
`ElementInternals` validity as `value` or `required` changes. Calling `reportValidity()` or attempting submission also
reveals the invalid state. A direct `checkValidity()` keeps the field pristine, and `form.reset()`
clears the touched presentation. A disabled composer, also one in a disabled fieldset, matches
`:state(disabled)` and, like a read-only one, reports no `aria-invalid="true"` for a custom error it keeps.

**Properties (own):**

- `placeholder: string = ''`
- `minRows: number = 1` (attribute `min-rows`) — floored to `1` at render time
- `maxRows: number = 8` (attribute `max-rows`) — floored to at least `minRows`.
  An empty draft stays at `minRows` even when its placeholder wraps.
- `status: ChatComposerStatus = 'idle'` (reflected) — `'idle' | 'sending' | 'streaming'`; drives the
  built-in button's icon/label (send vs. stop) and whether Enter still submits. Invalid direct or
  attribute values normalize and reflect as `idle`.
- `frame: ChatComposerFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`; `ChatComposerFrame` is an alias of the shared `LyraFrame`).
  `'plain'` drops `[part="base"]`'s border, background, padding and corner radius so a composer
  docked inside a chat panel, dialog footer or toolbar that already draws its own border doesn't
  double it. Named `frame`, not `appearance`: `appearance` is the library's vocabulary for how a
  _control fills itself_, and one property name cannot mean both. The focus affordance is swapped,
  not dropped — see **Known gotchas**
- `actionsLayout: ChatComposerActionsLayout = 'inline'` (reflected, attribute `actions-layout`) —
  `'inline' | 'stacked' | 'below'`. `'inline'` (the default) keeps a single flex row: one line of
  text is centred on the buttons, which stay at the block end once the text grows to several lines.
  `'stacked'` arranges the `start` and `end` action slots as a compact one-column rail (`start`
  above `end`) beside a `textarea` that spans both rows — for a multi-row composer (a taller
  `min-rows`) where stretching the action buttons across the row's full height would otherwise look
  wrong. `'below'` gives the `textarea` its own full-width line and puts `start` and `end` on one
  row beneath it, `start` at the inline start and `end` at the inline end (also while `start` is
  empty; mirrored under RTL) — the usual phone-width chat input with attach buttons. `min-rows`/
  `max-rows` growth and inner scrolling are unchanged in every layout. Layout
  only; slot content, empty-slot hiding and the built-in button are unchanged. Invalid direct or
  attribute values normalize and reflect as `'inline'`.
- `toolbarPlacement: ChatComposerToolbarPlacement = 'above'` (reflected, attribute
  `toolbar-placement`) — `'above' | 'actions'`. By default the toolbar remains above attachments
  and the input row. With `actionsLayout='below'`, `'actions'` places it between `start` and `end`
  below the textarea, while attachments stay above the textarea. Inline and stacked layouts retain
  the upper toolbar. Bottom controls use native Tab order: textarea, start, toolbar, end; callers
  own keyboard behavior inside their toolbar controls. Long toolbar content stays in a bounded
  wrapping/scrolling region so start and send remain visible at narrow widths and in RTL. Live
  placement changes retain the textarea, draft, selection and focused caller controls. Invalid or
  removed placement values normalize and reflect as `'above'`.
- `toolbarAlign: ChatComposerToolbarAlign = 'start'` (attribute `toolbar-align`, reflected) —
  `'start' | 'end'` for the bottom toolbar. With `actions-layout="below"` and
  `toolbar-placement="actions"`, `end` places the toolbar next to the end actions in either
  writing direction. Wrapping, horizontal scrolling, and Tab order are preserved. Invalid or
  removed values reset to `'start'`.
- `toolbarOverflow: ChatComposerToolbarOverflow = 'wrap'` (attribute `toolbar-overflow`, reflected) —
  `'wrap' | 'collapse'`, in both toolbar placements. `'collapse'` keeps the toolbar on one row. When the
  controls do not fit, the composer first sets `data-compact` on them (and on the `slot="trigger"` child
  of a dropdown or popover wrapper): `lr-button` and `lr-toggle` with a graphic in `start` then show only
  that graphic and keep their label as the accessible name. Your own controls can style `[data-compact]`
  the same way. Trailing controls that still do not fit move into a popup behind one "More" button. They
  are the same elements: the composer changes their `slot` attribute to `toolbar-overflow` and back, so
  state and listeners stay. Send and Stop are never folded, and focus moves to the button when the focused
  control folds away. Put each control in the `toolbar` slot itself: one wrapper around all of them folds as
  a whole. A component that forwards its own slot, `<slot name="tools" slot="toolbar">`, adds
  `<slot name="tools-overflow" slot="toolbar-overflow">` beside it: its controls then fold one by one too,
  between those two slot names. Without the second slot the forwarded content stays on the row, the other
  controls fold first, and then it gets shorter (a long `lr-button` label ends in an ellipsis). If your slot
  has fallback content, its first control always stays on the row, so the fallback never shows. A select or popover inside the popup opens above it, and
  Escape closes the inner one first.
- `chipsPlacement: ChatComposerChipsPlacement = 'above'` (attribute `chips-placement`, reflected) —
  `'above' | 'inline'`. `'inline'` puts the chips beside the draft while all of them fit there on one
  line, and moves them together above the draft otherwise.
- `withoutEnterSubmit: boolean = false` (reflected, attribute `without-enter-submit`) — when set,
  Enter always inserts a newline instead of submitting.
- `submitDisabled: boolean = false` (reflected, attribute `submit-disabled`) — consumer-controlled
  validation gate; while idle, disables the built-in Send button and suppresses Enter/click
  submission without disabling the textarea or a busy-state Stop action
- `withoutStop: boolean = false` (reflected, attribute `without-stop`) — when set, busy states keep
  a disabled Send button instead of exposing a Stop action.
- `readonly: boolean = false` (attribute `readonly`, reflected) — native read-only editing state;
  intrinsic required/length constraints are barred while set
- `minlength?: number` (attribute `minlength`) and `maxlength?: number` (attribute `maxlength`) —
  forwarded native text-length constraints; invalid/unset values impose no bound.
  The property spellings `readOnly`, `minLength` and `maxLength` are deprecated aliases
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the internal textarea;
  wins over placeholder and the localized composer label. A host `aria-describedby` describes it.
- `spellcheck: boolean = true` — forwarded to the internal `<textarea>`
- `autocapitalize: string = ''` — forwarded to the internal `<textarea>`; empty omits the attribute
- `autocorrect: boolean = true` — forwarded to the internal `<textarea>` and reflected canonically
  as `autocorrect="on"|"off"`; JavaScript writes also accept legacy `'off'`/`'false'` strings
- `wrap: 'hard' | 'soft' | 'off' = 'soft'`, `autocomplete: string = ''`, `inputMode: string = ''`
  (attribute `inputmode`), and `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to
  the native textarea
- `input: HTMLTextAreaElement | null` — readonly reference to the rendered native textarea
- `selectionStart: number | null`, `selectionEnd: number | null`, and `selectionDirection:
'forward' | 'backward' | 'none' | null` — native selection getters/setters

**Methods (own):** `focus(options?)`, `blur()`, `select()`, `setSelectionRange()`, and
`setRangeText()` forward to the textarea; `click()` focuses it when the composer is not effectively
disabled. Selection methods are safe to call before the textarea renders.
`setRangeText()` synchronizes reactive/form value and auto-sizing.
`checkValidity()`/`reportValidity()` remain inherited; `resetValidity()` clears consumer custom
validity and recomputes the current intrinsic constraints.

**Events:**

- `input` / `change` — one realm-correct native event relayed from the textarea per native edit or
  commit; `focus` / `blur` similarly preserve `relatedTarget`
- `lr-input` (`detail: { value }`) — fired on every user-driven edit of the textarea, not a
  programmatic `.value` assignment
- `lr-change` (`detail: { value }`) — paired with the native `change` event
- `lr-submit` (`detail: { value }`) — fired by Enter (unless `without-enter-submit`) or the built-in
  button while `status="idle"` and `submitDisabled` is false. `detail.value` is always the exact, untrimmed current value;
  trimming is left to the consumer. Submitting does **not** clear `value`
- `lr-stop` (no detail) — fired by the built-in button while `status` is `"sending"` or
  `"streaming"`
- `lr-invalid` (no detail) — one bubbling/composed, cancelable alias when native validity fails;
  preventing it also prevents the native `invalid` event that produced it

**Slots:** `toolbar` (auxiliary controls, e.g. a model or provider picker, rendered inside the
frame above the chips tray and input row by default, or between start/end below the textarea with
`toolbar-placement="actions"` and `actions-layout="below"`, sharing `[part="base"]`'s
`:focus-within` affordance),
`start` (content at the logical start of the input/action layout, e.g. an attach-file trigger button), `end` (overrides the
built-in send/stop button entirely when it has assigned content), `chips` (an attachment tray
rendered above the input row, or beside the draft with `chips-placement="inline"`), `toolbar-overflow`
(reserved: `toolbar-overflow="collapse"` moves controls here itself).

**CSS parts:** `base`, `toolbar`, `toolbar-overflow-button`, `toolbar-overflow-popup`, `chips`, `row`, `start`, `textarea`, `end`, `send-glyph`,
`stop-glyph`, `action-button`

**Themeable custom properties:** `--lr-chat-composer-busy-bg` (default `var(--lr-color-text-quiet)`)
— `[part="action-button"]`'s background while `status` is `"sending"` or `"streaming"` (the busy/stop
treatment). Scoped separately from the shared `--lr-color-text-quiet` token, which
`[part="textarea"]`'s placeholder color also reads — overriding this cssprop recolors only the busy
button, not the placeholder too (the same shared-token-collision fix `<lr-chat-message>`'s own
user-bubble background pair documents). `--lr-chat-composer-bg` (default
`var(--lr-color-surface)`), `--lr-chat-composer-border-color` (default `var(--lr-color-border)`) and
`--lr-chat-composer-radius` (default `var(--lr-radius)`) retune `[part="base"]`'s card chrome so a
composer docked into a themed panel can match it. `--lr-chat-composer-padding` defaults to
`var(--lr-space-s)` and `frame="plain"` sets the padding to zero.
`--lr-chat-composer-gap` (default `var(--lr-space-xs)`) spaces visible sections stacked inside
`base`, including the toolbar when it sits above the draft.
`--lr-chat-composer-textarea-padding-block` (default `var(--lr-space-xs)`) sets the space above and
below the draft text. Raise it when a one-line field should be as tall as other touch targets, for
example under `@media (pointer: coarse)`.
`--lr-chat-composer-textarea-padding-inline` (default: the browser's own textarea padding) sets the space
at the inline start and end of the draft text. `--lr-chat-composer-textarea-line-height` (default
`var(--lr-line-height-normal)`) sets its line height; auto-grow, `min-rows` and `max-rows` measure with it.
`--lr-chat-composer-chips-gap` (default `var(--lr-space-xs)`) sets the CSS gap inside the chips
tray. Set it to `var(--lr-space-2xs)` to compact attachments, or supply two values for the gap
between wrapped chip rows and the gap between chips on a row. Toolbar items use
`var(--lr-space-xs)` in both toolbar placements.
`--lr-chat-composer-chips-max-block-size` (default `none`) limits the height of the chips tray, for
example `min(30dvh, 10rem)`, so many attachments do not push the draft and the send button away.
Chips that do not fit scroll inside the tray. It is then a focusable region named "Attachments", and a
chip that is added or gets keyboard focus is scrolled fully into view. Put each chip in the `chips`
slot itself, not in one wrapper around them, so an added chip can be recognised. Spacing inside the draft and action row follows
its own layout. `--lr-chat-composer-focus-shadow`
(default `inset 0 calc(-1 * var(--lr-focus-ring-width)) 0 0 var(--lr-focus-ring-color)`) is the
`frame="plain"` focus underline painted on `[part="base"]:focus-within` — override it to reshape the
underline, or set it to `none` to cede focus chrome entirely to a wrapper you draw yourself. The focused card uses `--lr-chat-composer-focus-border-color`, which defaults to `var(--lr-color-brand)`.
`frame="plain"` removes the border, radius and fill outright. Plus shared tokens
`--lr-space-xs`, `--lr-space-s`,
`--lr-color-border`, `--lr-color-surface`, `--lr-color-brand`, `--lr-color-on-brand`,
`--lr-color-text-quiet`, `--lr-radius`, `--lr-icon-button-size`, `--lr-transition-fast`,
`--lr-opacity-disabled`, `--lr-focus-ring-width`, `--lr-focus-ring-color`, `--lr-focus-ring-offset`.

`--lr-chat-composer-shadow` (default `none`) styles the card in both resting and focused states.
The plain frame uses its separate focus underline. For the built-in action button,
`--lr-chat-composer-action-bg` and `--lr-chat-composer-action-color` default to brand and on-brand
colors for Send. `--lr-chat-composer-busy-color` (on-brand) pairs with `--lr-chat-composer-busy-bg`
for Stop. `--lr-chat-composer-action-radius` defaults to `--lr-radius` and
`--lr-chat-composer-action-size` defaults to automatic sizing with the shared icon-button minimum.
Both apply to Send and Stop. `--lr-chat-composer-send-glyph-offset-inline` and
`--lr-chat-composer-send-glyph-offset-block` (both default `0`) optically nudge the send glyph, for
example to centre the paper plane in a round button; the inline offset is logical (positive moves
toward the inline end) and mirrors with the glyph in RTL, so no `:dir(rtl)` rule is needed. `--lr-chat-composer-action-hover-bg` and
`--lr-chat-composer-action-active-bg` default to a tint of the current action fill. The
`--lr-chat-composer-action-hover-color`, `--lr-chat-composer-action-active-color`,
`--lr-chat-composer-action-disabled-bg`, and `--lr-chat-composer-action-disabled-color` overrides
default to the current action paint. Disabled buttons keep their opacity treatment.

**Optional peer deps:** none.

```html
<lr-chat-composer
  id="composer"
  name="message"
  placeholder="Message the assistant…"
  min-rows="1"
  max-rows="8"
></lr-chat-composer>
<script type="module">
  const composer = document.getElementById("composer");
  composer.addEventListener("lr-submit", (e) => {
    sendMessage(e.detail.value);
    composer.value = ""; // the composer never clears itself
    composer.status = "sending";
  });
  composer.addEventListener("lr-stop", () => stopGeneration());
</script>
```

Auto-resize (`resizeTextarea()`) reads the textarea's own _computed_ line-height/padding/border at
call time rather than assuming a fixed px-per-row constant, so it stays correct under a consumer's
own font-size/line-height overrides; it grows between `min-rows` and `max-rows`, then switches to
internal scrolling (`overflow-y: auto`) past `max-rows`. A `ResizeObserver` on the textarea itself
also re-runs this fit (one animation frame later, to avoid a `ResizeObserver`-loop console error)
whenever the textarea's own _width_ changes — a sidebar collapsing, a responsive breakpoint, a
window resize — even though `value`/`min-rows`/`max-rows` never did, since the same text now wraps
across a different number of lines. Enter-to-send only fires while
`without-enter-submit` is unset (the default): plain Enter submits and prevents the default newline;
Shift+Enter always inserts a newline regardless of `without-enter-submit`; an IME composition step
(checked via `isComposing`, with `keyCode === 229` as a defense-in-depth fallback for browsers that
report `isComposing` inconsistently) is never treated as a submit trigger; and while `status` isn't
`"idle"`, Enter is left alone to insert a newline instead of resubmitting — the textarea itself is
**not** auto-disabled during `sending`/`streaming`, so a user can keep composing their next message
while a previous one is in flight. While idle, `submitDisabled` suppresses Enter/click submission
and disables only the built-in Send button; editing and busy-state Stop behavior remain available.

**Known gotchas:**

- `lr-submit` never clears `value` — the consumer must clear it once a submission is actually
  accepted, so a failed send can leave the text in place for retry.
- While `status !== 'idle'`, only the built-in button's behavior changes (it emits `lr-stop`
  instead of `lr-submit`); the textarea keeps accepting input and Enter keeps inserting newlines
  rather than being blocked.
- Auto-resize requires a concrete, unitless `line-height` on the textarea (the component sets
  `line-height: var(--lr-line-height-normal)`, 1.5 by default) — the UA default of `normal` has no
  single resolved px figure to measure rows against, so a keyword `line-height` falls back to an
  estimate of 1.2 × the font size.
- The `end` slot fully replaces the built-in action button rather than rendering alongside it —
  once it has assigned content, the library's send/stop icon, its `aria-label`, and its
  `status`-driven busy styling all disappear, so a custom end control needs its own send/stop
  handling.
- `[part="toolbar"]`/`[part="chips"]`/`[part="start"]` are hidden via a JS-tracked `[hidden]`
  attribute rather than a CSS `:empty` selector, because each always contains a literal `<slot>`
  child regardless of assigned content.
- Under `frame="card"` the only focus affordance is a border-color shift on `[part="base"]`
  (the internal `<textarea>` sets `outline: none`). `frame="plain"` removes that border, so it
  swaps in a different affordance rather than losing focus visibility: an underline across the whole
  input row, drawn as an inset `box-shadow` from `--lr-focus-ring-width`/`--lr-focus-ring-color`,
  reachable as one unit through `--lr-chat-composer-focus-shadow`, so it costs no layout. If you
  restyle `[part="base"]` under `plain` and want to draw your own focus cue instead (e.g. on a
  wrapper you place the composer inside), set `--lr-chat-composer-focus-shadow: none` rather than
  fighting the default with a higher-specificity override.
- `actions-layout="stacked"` and `actions-layout="below"` only change `[part="row"]`'s layout (a
  CSS grid instead of a flex row); they do not change which slot content is hidden or when the
  built-in button replaces `end`. `reservations.css` reserves the taller resting footprint of
  `below` (for the default `min-rows="1"`) before upgrade, so no `::part(row)` grid or hand-written
  reservation is needed.

---
