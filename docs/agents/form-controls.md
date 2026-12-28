# Form-control completeness and native passthrough — lyra-ui agent reference

> Detail behind the "Form-control completeness and native passthrough" digest in
> [AGENTS.md](../../AGENTS.md).

Cross-cutting guarantees, verified across every component that structurally has the surface in
question — not every item applies to every component, but a gap in an applicable one is a bug, not
a missing feature.

- **Label/hint/error chrome.** Any form-associated control (the `FormAssociated` mixin, or a
  shared `FormControlController` with a local value adapter like `lr-select`/`lr-combobox`) ships
  `label`/`hint`/`errorText` props, matching `label`/`hint`/`error` named slots, and
  `form-control`/`form-control-label`/`hint`/`error` CSS parts — mirroring `lr-select`'s template
  structure (required-asterisk `::after`; `hasLabelSlot`/`hasHintSlot`/`hasErrorSlot` tracked in
  JS, since `[part]:empty` never matches a slot-containing part; `aria-describedby` wired to the
  rendered hint/error ids). The one exception is a control whose own doc comment explicitly
  states it's a deliberately bare primitive with no chrome, or whose interaction idiom is
  genuinely incompatible with a generic label/hint/error frame (e.g. a chat composer is a composite input, not a labeled
  field) — silence isn't an exception on its own; a component relying on this carve-out states it
  explicitly in its class doc comment the next time it's touched.
- **Reuse form chrome.** `formControlChrome` (`src/internal/form-control/chrome.styles.ts`) and
  `formControlSupportingText` (`src/internal/form-control.styles.ts`) own matching label/hint/error rules; `formControlTextWrap`
  supplies the shared shrink/wrap declarations. Preserve component-specific tokens and layout
  overrides. `renderFormControlHintError()` in `src/internal/form-control-template.ts` preserves
  supporting-text ids and optional `help-text` compatibility slots. Use `SlotPresenceController`
  for generic slot presence; reserve local handlers for option membership or accessible-text
  observation. Conditional passthrough slots can opt into light-DOM observation.
- **The required marker is one shared sheet, never a re-typed `::after`.** A control that accepts
  `required` and renders a `form-control-label` part gets its asterisk from
  `formControlRequiredMarker` (`src/internal/form-control.styles.ts`), interpolated into the
  component's own `css` template (`${formControlRequiredMarker}`) rather than appended to `static
  styles` — the marker belongs beside the rule that owns the label part. It covers both shapes the
  library has: `:host([required]) [part~='form-control-label']::after` for a whole-host required
  field, and `[part='field'][data-required] [part='label']::after` for a composite form rendering
  many fields in one host (`lr-tool-param-form`). Never re-declare the three
  `content`/`color`/`margin-inline-start` lines locally and never render a literal `<span>*</span>`
  in the template: copies drift, and a hardcoded `content: ' *'` gives a consumer no way to mark
  *optional* fields instead, substitute a localized word, or retune the colour. The three escape hatches
  (`--lr-form-control-required-content`, `-color`, `-offset`) are consumer-supplied content and are
  therefore never localized by the component.
- **`formResetCallback()` restores the default value; it does not blank the field.** Native reset
  semantics are "return to the value the element was parsed/constructed with", not "empty". The
  `FormAssociated` mixin does this (`_valueDirty = false`, restore `_defaultValue`,
  `_hasInteracted = false`, `syncValidityStates()`), and a control driving `ElementInternals`
  directly (`lr-checkbox`, `lr-rating`, `lr-radio-group`, …) implements the same three moves
  itself: restore from its own captured default, clear the interacted/touched flags so the
  `:state(user-*)` mirrors stop matching, then re-sync validity. A custom error set through
  `setCustomValidity()` deliberately **survives** a reset — that is also native behavior. Blanking
  instead of restoring is invisible until a form with prefilled defaults is reset, which no
  component test exercises unless it is written on purpose.
- **ARIA-name forwarding.** Any component that computes its own internal accessible name lets a
  host-level `aria-label` win over that computed default. Two established patterns, by the
  component's own label sources: an `accessibleLabel` property
  (`@property({ attribute: 'aria-label' })`, `lr-date-input`'s pattern) when there are other
  label sources (a `label` prop, a placeholder) to arbitrate against in a specific precedence
  order; a plain `this.getAttribute('aria-label')` fallback (`lr-slider`'s pattern) when there's
  nothing else to arbitrate against.
- **Resize forwarding.** Any component wrapping a native resizable text-editing surface exposes
  the same resize vocabulary the native element supports, including auto-grow-to-content — or its
  doc comment explicitly states the omission (e.g. a fixed-size-by-design surface).
- **Editing-assistance and event-bridging passthrough.** Any component with an internal native
  `<input>`/`<textarea>` forwards `spellcheck`/`autocapitalize`/`autocorrect`/`wrap` (whichever
  apply to that input's `type`), and re-dispatches the internal element's `blur`/`focus` as
  bubbling, composed native `FocusEvent`s via `relayNativeEvent(this, event)`, preserving
  `relatedTarget`. The helper stops the source event so composed focus is not observed twice
  at the host. Do not use `emit()` for native focus or blur events.
  Reuse `setNativeRangeText()` and `nativeAutocorrectAttribute()` from
  `src/internal/native-text-control.ts` for matching native overload dispatch and authored-hint
  forwarding. Keep each control's converters, defaults, and post-edit value/validity hooks local.
- **Disabled visual state uses `:host(:disabled)`, never `:host([disabled])`.** `:disabled` is
  the native FACE pseudo-class the UA sets from *both* the component's own `disabled` and
  fieldset-cascaded disablement — i.e. it tracks `effectiveDisabled`; `[disabled]` only ever
  matches the component's own attribute. A component that computes `effectiveDisabled` in JS but
  styles `:host([disabled])` goes functionally inert inside a `<fieldset disabled>` while still
  rendering at full opacity with a normal cursor — reads as "this control is broken". Grep your
  `*.styles.ts` for `\[disabled\]` before shipping.
- **`click()` forwarding.** Any component rendering its own clickable control in shadow DOM — in
  practice, anything already overriding `focus()`/`blur()` — also overrides host `click()` to
  forward to that internal control, as `lr-button` does. `HTMLElement.prototype.click()` on a
  custom element with no native click semantics is a silent no-op, so a form helper or automation
  script calling `.click()` on the host (rather than clicking pixels) does nothing at all.
  Call `deferClick(this)` (`src/internal/deferred-click.ts`) after the disabled check, so a click
  before the first render waits for the control instead of getting lost.
- **`disabled` gates every self-rendered sub-control, not just the primary one.** Every
  interactive element the component renders itself — a nested textarea, a submit/remove/nav
  button inside a conditionally-rendered panel — binds `?disabled=${this.disabled}` (or
  `effectiveDisabled`). It's easy to wire the main control and forget a secondary one added to
  the same render tree later, leaving the component reading as disabled while a nested action
  stays fully clickable.
- **A `type="submit"|"reset"` control needs real form wiring, not just the attribute.** A
  shadow-internal `<button type="submit">` does not reach an ancestor `<form>` on its own. Any
  component exposing a submit/reset-capable `type` adds `static formAssociated = true`,
  `attachInternals()`, and submits or resets the form that owns it (`getForm()`, which also honors the
  `form` attribute) through `requestFormSubmit()`/`resetForm()`, once listeners had the chance to
  cancel the click, matching `lr-button`. Never call `form.requestSubmit()` directly: a field named
  `requestSubmit` shadows it. Exposing the property without the wiring gives consumers an attribute
  that silently does nothing.

Range controls share `RangeDragController` for concurrent pointer state and capture cleanup,
backed by the same owner-window controller used for separators. Keep each control's value model,
keyboard dirty state, validation, and commit policy local. Abort before discarding gesture state
on disablement, disconnection, or adoption; cancellation never emits a committed change.
