<!-- GENERATED from llms/conversation/lr-model-select.md -->

# `lr-model-select`

- **Import** `import '@aceshooting/lyra-ui/components/lr-model-select.js';` (stable alias, registers tag)
- **Class** `LyraModelSelect`, unregistered from `@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 54 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-model-select`

Set `searchable` with `allow-custom` omitted to filter options by model ID or label and commit only enabled catalog choices. The selected model stays visible across filtered pages and a localized announcement reports the match count. For a provider with more than 1,024 models, listen to `lr-filter` (`detail.query`) — or `lr-input` with a defined `detail.query` — search the full catalog in the host or provider, and assign up to 1,024 matching rows to `.catalog`. Discard stale asynchronous responses when a newer query arrives. The empty query requests the initial page.

Popup sizing uses the available space reported by `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`.

`--lr-model-select-trigger-hover-bg` and `--lr-model-select-trigger-active-bg` set the trigger background on hover and press.

While typing, `lr-input` includes the exact draft string in `detail.query`, including an empty string.
Its `value` and `inCatalog` fields describe the committed selection. Enter commits the active enabled
suggestion or the trimmed draft. Escape or leaving the control dismisses the draft. Picking the
current model closes the list without emitting a change.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

The model list follows the [shared surface treatment](../shared/styles-and-tokens.md);
its editing field retains an opaque fill.

A provider/model picker that renders as a closed dropdown when a fixed `catalog` is available, or as a
filterable free-text combobox when it isn't (or when `allow-custom` explicitly permits typing something
outside the catalog). It uses the shared `FormAssociated` mixin. It combines the
trigger-button/`aria-activedescendant` listbox technique `<lr-select>` uses
and the filter-as-you-type suggestion-popup technique `<lr-combobox>` uses, without composing either
element. First-party invention (no Web Awesome equivalent).
Session-history/autofill restoration synchronously restores the model id and form entry without
emitting `lr-change`. It clears the previous interaction state while retaining custom validation errors.

Removing `label`, `hint`, or `error-text` clears that optional copy in both catalog and free-text
modes. Removed string properties retain `null` readback, and later assignments restore their
content.

Composing key events (`isComposing` or legacy `keyCode === 229`) remain with the catalog query or
custom-value editor: they do not navigate options, commit a selection or custom value, or close the
popup. Ordinary keyboard behavior resumes after composition.

In catalog (closed-dropdown) mode the trigger has `<lr-select>`'s type-ahead: printable keystrokes
accumulate into one search that resets after 500 ms without typing, and the next enabled row whose
label starts with it (after the active row while the list is open, after the committed row while it
is closed, wrapping) becomes the active row while open or is committed, with `lr-change`, while
closed. Space joins a search already in progress; otherwise it keeps its activation meaning.
Opening the closed dropdown starts on the committed row, and keyboard navigation scrolls only the
listbox to keep the active row visible; a catalog refresh keeps the active row by id.

When `catalog`/`allowCustom` replaces a focused trigger with the free-text input or vice versa,
focus follows the available replacement. If the new owner is disabled or inert, focus returns to
the available element that led into the picker, or to the stable `form-control` owner when no
return target exists. This repair emits no action/value events and never overrides a newer external
focus move.

**Exported types:**

- `LyraCatalogEntry { id: string; label: string; disabled?: boolean }` — the shared minimum row
  vocabulary. `disabled` marks a row non-actionable: `aria-disabled="true"` replaces its
  selected/active affordances, activating it (click or keyboard) commits nothing and changes no
  state, and arrow-key/Home/End active-descendant navigation steps past it instead of landing on
  it. Omitted or `false` renders the row normally.
- `LyraCatalog<T extends LyraCatalogEntry = LyraCatalogEntry> = readonly string[] | readonly T[]`
  — a homogeneous catalog shared by model-select, voice-picker, and composed controls. String
  shorthand uses the same string for both id and label; readonly tuples/arrays are accepted. Ids
  must be nonempty and unique and object rows require a nonblank string label: malformed rows and
  later duplicates are omitted first-wins before mode selection, rendering, focus reconciliation,
  selection, or preview lookup. Like the international pickers' catalogs, at most the first 1,024
  entries are read, and only through own data properties: a row whose `id` or `label` is an
  accessor is omitted without running it.
- `LyraModelCatalogEntry extends LyraCatalogEntry { icon?: string }` — one model row. An
  optional literal `icon` (for example, an emoji) renders decoratively before `label`; it does not
  change the option's accessible name.

**Properties:**

- `provider: string = ''` — informational only (e.g. `'ollama'`); rendered as a small leading badge.
  Changing `provider` while the listbox is open closes the open popup cleanly (emitting `lr-hide` /
  `lr-after-hide`).
- `catalog?: LyraCatalog<LyraModelCatalogEntry>` (attribute: false) — the full model list. Omit (or
  leave empty) to fall back to plain free-text entry. Ids use the shared unique, nonempty,
  first-wins catalog rule above. The array is clone-owned, bounded, and frozen; reassign a new
  catalog array after changing its rows. Admission retains the first 1,024 source rows within the
  shared 50,000-value deep snapshot budget; normalization examines that admitted prefix. The
  localized `limit` part reports omitted input through `catalogPickerInputLimit`, and the read-only
  `modelsTruncated` (`boolean`), `catalogTotalCount` (`number`), and `catalogRetainedCount`
  (`number`) properties expose the overflow metadata programmatically. A synthetic row
  for a committed value outside the catalog can still be appended. Closed listboxes contain no
  option rows after their exit transition; trigger labels and free-text behavior remain available.
- `allowCustom: boolean = false` (attribute `allow-custom`, reflected) — let the user type/commit a
  value that isn't in `catalog`, even when `catalog` is non-empty.
- `searchable: boolean = false` (reflected) — opens the filterable combobox input while still
  committing only enabled `catalog` choices when `allowCustom` is `false`.
- `pill: boolean = false` (reflected) — rounds `[part="trigger"]` / `[part="combobox"]` to
  `var(--lr-radius-pill)` without rounding `[part="listbox"]` or `[part="option"]`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-select>`'s
  `top-layer`: shows the open listbox in the browser top layer, placed `fixed`, so it paints above a
  sibling surface stacked higher than a `z-index`ed fixed or sticky header, toolbar or rail it sits
  in. Without the native Popover API it keeps its ordinary `z-index` stacking. Changes apply live
  while open.
- `label: string | null = ''` — optional visible title above the control, rendered alongside the `label`
  slot in a `[part="form-control-label"]` `<label>` paired with the active control's id. A host
  `aria-label` remains the authoritative override by presence; otherwise either visible-label
  source names the control through the native label association. Leaving both sources empty keeps
  the original `aria-label || placeholder || 'Model'` accessible-name chain untouched.
- `hint: string | null = ''` — hint text below the field. Unset (the default): no hint chrome renders.
- `errorText: string | null = ''` (attribute `error-text`) — error text below the field (overridden by
  slotted `error` content). Unset (the default): no error chrome renders.
- `placeholder: string = ''`
- `spellcheck: boolean = true` — forwarded to the free-text mode's native `<input>`; no effect in
  closed-dropdown mode (no native text input there). `spellcheck="false"` is parsed as `false` (a
  custom converter, not Lit's presence-based `type: Boolean`, so the literal attribute string is
  honored — matches `<lr-textarea>`/`<lr-date-input>`).
- `autocapitalize: string = ''` — forwarded to the free-text mode's native `<input>`; empty omits
  the attribute.
- `autocorrect: boolean = true` — forwarded to the free-text mode's native `<input>` as
  `autocorrect="on"|"off"`; the attribute is omitted until `autocorrect` is written or set.
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`), and
  `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to the free-text input;
  they have no effect in closed-dropdown mode
- `name: string = ''` (reflected)
- `disabled: boolean = false` (reflected)
- `readonly: boolean = false` (reflected) — prevents user typing and catalog
  commits while retaining focus, popup navigation, selection/copy, submission/reset, and programmatic
  writes.
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `open: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected) — visual size on the library-wide ladder: `2xs`/`xs`/`s`/`m`/
  `l`/`xl`, plus `small`/`medium`/`large` as accepted spellings of `s`/`m`/`l`, so markup migrated
  from Web Awesome or Shoelace needs no attribute rewrite. It scales
  `[part="trigger"]`/`[part="combobox"]`'s padding/min-height/font-size through the shared
  `--lr-form-control-*` knobs, so a model select sits at the same height as the `lr-select`,
  `lr-input` or `lr-button` beside it in a toolbar row at every tier, plus `[part="expand-icon"]`'s
  box size (see the themeable custom properties below).
- `value: string` — the current model id,
  `''` when nothing is selected. Writing it calls `internals.setFormValue()` synchronously. A named,
  untouched model-select contributes `''` to `FormData` instead of omitting its key.
- `defaultValue: string = ''` (attribute `value`, reflected) — the current reset default. The live
  `value` is non-reflecting and dirty, so changing the default/attribute cannot overwrite it until
  `form.reset()` restores the current default.
- `customError: string | null = null` (attribute `custom-error`) — reflected consumer validation
  message.
- `form: HTMLFormElement | null = null` — browser-resolved owner (and an assignable external owner);
  readonly `labels: NodeList`, `validity: ValidityState`, `validationMessage: string`,
  `willValidate: boolean`, and `effectiveDisabled: boolean` expose the native FACE state.
- `input: HTMLInputElement | null` — readonly native input reference in free-text mode; `null` in
  closed-dropdown mode and before render.
- `selectionStart: number | null`, `selectionEnd: number | null`, and `selectionDirection:
LyraModelSelectSelectionDirection | null` — native caret/selection state in free-text mode;
  getters return `null` and setters are inert when no text input is rendered.

**Methods:** `click()` (override) — forwards to whichever internal control the active mode renders,
since `HTMLElement.prototype.click()` is otherwise a no-op on a custom element with no native click
semantics of its own (mirrors `<lr-button>`'s identical host `click()` forwarding, so a generic
form-automation helper or another component calling `.click()` on the host actually opens the picker
instead of silently doing nothing). Closed-dropdown mode forwards a real `.click()` to the trigger
`<button>`, whose own `@click` handler opens it. Free-text mode forwards `.click()` to the combobox
`<input>`, then explicitly calls `.focus()`: unlike a genuine pointer click,
`HTMLElement.click()` never moves focus (that's a `mousedown` side effect the browser applies only
to real pointer interaction), and this mode's open behavior is wired to the input's `focus` event
(`onInputFocus`), not a `click` handler on the input itself.

`focus(options?)` and `blur()` forward to the active semantic control in either rendering mode.
If a catalog/`allowCustom` update replaces that control while it owns focus, focus follows from the
closed trigger to the free-text input (or back again). A newer external focus destination is never
overridden.

`select()` and `setSelectionRange()` forward to the native input in free-text mode.
`setRangeText()` applies the native range edit and silently synchronizes `value`, the form entry,
and validity. With `searchable` and without `allowCustom` it edits only the search text; assign
`value` to select a model. None of these editing methods has an effect in closed-dropdown mode or before render.

`getForm()` returns the browser-resolved owning form. `checkValidity()` / `reportValidity()` behave
as on any form-associated control.
`setFormValue(id: string)` assigns `value`. `resetValidity()` clears a custom error and evaluates
the current constraints.
`setCustomValidity(message: string)` is the standard channel for a server-side rejection ("that
model was retired by the provider") that no client-side constraint can express: a non-empty
`message` raises `customError` and becomes `validationMessage`, so the control fails
`checkValidity()`, blocks submission, and matches `:state(invalid)`; `''` clears it. Clearing
restores the control's own computed validity rather than forcing it valid — a `required` picker with
no value stays `valueMissing` — and the custom error survives every intrinsic recomputation in
between (each `value`/`required` change) and a `form.reset()`, matching a native control. The
message is caller-supplied content, used verbatim and never localized.

**Mode switching:** `closedMode` (private) is `true` whenever `!searchable &&
normalizedCatalog.length > 0 && !allowCustom` — a non-empty `catalog` with `allowCustom` and
`searchable` left `false` renders the closed dropdown
trigger-button UI (`[part="trigger"]`, `role="combobox"` on a `<button>`, no typing). Any other
combination (`catalog` empty/unset, `searchable` true, or `allowCustom` true) renders the free-text `<input>` UI
(`[part="combobox"]`/`[part="combobox-input"]`) with live substring filtering against the catalog (id or
label, case-insensitive). The mode is re-evaluated on every render, so toggling `allowCustom` or clearing
`catalog` at runtime switches modes live, repositioning the shared `[part="listbox"]` popover against
whichever element is the active anchor. Replacing `catalog` while free-text mode remains open
refilters suggestions without erasing the user's current draft; controlled `value` changes and
actual mode switches still rebase the input to the committed value.

A `value` that isn't present in `catalog` (e.g. a model id saved from a provider whose live catalog has
since changed) is never silently dropped: it's appended to the rendered option list as a synthetic,
visually-distinct row (dashed border, italic label, "not in catalog" badge) derived from
`catalog` + `value` whenever either changes, without ever mutating the `catalog` property itself.

**Events:**

- `lr-filter` (`detail: { query: string }`) — fired on every search/filter draft edit in
  searchable or free-text mode (never on commit). Use this inside containers such as
  `<lr-agent-workspace>` `header-actions` where `lr-input` is contained so it does not collide
  with the workspace composer.
- `lr-input` (`detail: { value: string; inCatalog: boolean; query?: string }`) — reports the
  committed value. Free-text edits include the exact draft in `query`. Commit events omit `query`.
- `lr-change` (`detail: { value: string; inCatalog: boolean }` — fired when a value is selected
  from the listbox or committed in free-text mode; `inCatalog` reflects whether that value was
  actually present in `normalizedCatalog`, so a consumer can flag a freshly-typed custom value
  distinctly from a real catalog pick)
- `change` (`Event`, no detail) — an owner-realm native event fired on a committed value alongside
  `lr-change`, mirroring `<lr-select>`/`<lr-combobox>`'s value-change pair so native form bindings
  and framework `v-model` handlers behave consistently across the picker family.
- `input` — a payload-preserving owner-realm `InputEvent` for each free-text edit, and a plain
  owner-realm `Event` fired immediately before `change` when either mode commits a value.
- `blur` / `focus` (no detail) — one owner-realm native `FocusEvent` re-dispatched from the active
  control in either mode (the closed trigger button or free-text input), retaining `relatedTarget`
  and bubbling/composed unlike the shadow-internal original.
- `lr-invalid` (no detail) — the single bubbling/composed alias of a failed native validity check.
- `lr-change-request` (frozen `detail: { value: string; inCatalog: boolean }`, **cancelable**) —
  fired before a listbox pick or free-text commit changes `value`. `preventDefault()` keeps the
  current value and the open popup; a listener that disables, detaches, makes read-only or
  re-values the picker also stops the commit. Programmatic `value` writes never request.
- `lr-show` / `lr-hide` (no detail) — fired before the listbox opens or closes, however `open`
  changed after the first render (trigger, keyboard, Escape, outside press or a property/attribute
  write). Both are cancelable, except the close that disabling or removing the picker forces; a vetoed write
  leaves the reflected `open` attribute in step with the kept state.
- `lr-after-show` / `lr-after-hide` (no detail) — the opened listbox finished its transition, or the
  closed one finished and left layout. `lr-after-hide` does not follow a removal.

**Slots:** `label` (custom visible label content), `hint` (custom hint content), `error` (custom
error content).

**The required marker and barred validity.** With `required` set and either visible-label source
non-empty,
`[part="form-control-label"]` paints the library's shared required marker — the same `::after` rule
every labelled control in the library uses, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it here
exactly as they do on `lr-input` (see `llms/shared/forms-and-accessibility.md` → "The required-field marker"). With no visible label there
is nothing to mark and no stray glyph is rendered. Correspondingly, while the picker is barred from
constraint validation — its own `disabled` or `readonly`, or an ancestor `<fieldset disabled>` — it
reports no violation and publishes neither `:state(invalid)` nor
`:state(user-invalid)`, matching native `:invalid`. `required`/`optional` keep publishing. A disabled
picker matches `:state(disabled)`.

**Shared field tokens.** `--lr-form-control-touch-font-size-min` (default `16px`; `0px` disables
it) floors the font size of the editable text surface under a coarse or hover-less pointer so
mobile Safari does not zoom on focus. `--lr-form-control-invalid-border-color` (default
`var(--lr-color-danger)`) paints the resting border while the field matches
`:state(user-invalid)`, the same shared token every field-shaped control honours.

**CSS parts:** `limit` (input-loss notice), `form-control` (the complete label, control, hint, error, and listbox frame),
`form-control-label` (the `<label>` element containing the `label` property and slot), `trigger` (closed-dropdown mode's
`<button role="combobox">`, also its positioning anchor), `combobox` (free-text mode's input
container, also its positioning anchor), `combobox-input` (the free-text `<input>`),
`provider-badge` (the optional leading `provider` label), `listbox` (the options popover, shared by
both modes), `option`, `option-icon` (an object-shaped catalog row's optional decorative leading
icon), `option-label`, `option-badge` (the "not in catalog" badge on a synthetic stale-value row),
`empty` (the no-matching-models message), `expand-icon` (the dropdown chevron, present in both modes), `hint` (the hint
message), `error` (the error message)

The listbox and option rows share `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` with `lr-select` and `lr-combobox`.
Unset, the popup keeps its existing padding and radius.

**Themeable custom properties:** `--lr-model-select-trigger-padding` (default
`var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`) —
`[part="trigger"]`/`[part="combobox"]`'s padding shorthand. `--lr-model-select-trigger-min-height`
(default `var(--lr-form-control-height)`) — their block-size floor, and
`--lr-model-select-trigger-height` (unset by default) — an _exact_ block size that both floors and
caps them, taking precedence over the floor, for pixel-matching a sibling field in the same toolbar
row. `--lr-model-select-font-size` (default `var(--lr-form-control-font-size)`) — their font size.
`--lr-model-select-trigger-padding`, `--lr-model-select-trigger-min-height` and
`--lr-model-select-font-size` are indirections onto the shared `--lr-form-control-*` scale rather
than literal values: the public property surface is unchanged, but the numbers come from the one
ladder every other control sizes against, so a tier is restated in exactly one place.
`--lr-model-select-expand-size` (default `var(--lr-size-1-75rem)`) — `[part="expand-icon"]`'s
decorative box size (clamped against `--lr-icon-button-size` via `min()`); this one is a glyph box
rather than a control metric, so the shared ladder has no equivalent and its per-tier values stay
local. `size` is the primary lever; override a cssprop directly only to retune a single element or
step outside the scale entirely. `--lr-model-select-gap` (default `var(--lr-space-xs)`) controls the
child gap in the trigger, combobox, and option rows; `--lr-model-select-radius` (default `var(--lr-form-control-radius)`) controls the corner radius of
the trigger, combobox, and option rows (not the listbox popup, which reads `--lr-overlay-radius`).
Both remain inheritable fallback arms, so set them on an ancestor to retheme a group without
changing unrelated controls. `--lr-model-select-trigger-border-color` (default
`var(--lr-color-border)`) and `--lr-model-select-trigger-fill` (default `var(--lr-color-surface)`)
control the trigger/combobox's resting border and background, independent of the open-state border
below. `--lr-model-select-trigger-hover-border-color` (default
`var(--lr-model-select-trigger-border-color)`) retints the trigger border while the pointer is over it,
leaving the resting border unchanged when left unset. `--lr-model-select-open-border-color` (default
`var(--lr-color-brand)`) controls the trigger border while the listbox is open. The shared field
halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow` while the trigger or
combobox is focused — one name for every field-shaped control in the library, so a halo is
configured once instead of per component. It is additive: the focus outline is the accessibility
answer to focus and is never replaced by it. A synthetic stale-value row has independent
`--lr-model-select-option-synthetic-border-style` (default `dashed`) and
`--lr-model-select-option-synthetic-border-color` (default `var(--lr-color-border)`) hooks.
`--lr-model-select-option-synthetic-font-style` (default `italic`) styles its label.
`--lr-model-select-option-active-bg` (default `var(--lr-color-brand-quiet)`) — background of a
hovered or keyboard-active `[part="option"]` row; declared as a `var()` fallback at the point of
use, not on `:host`, so it isn't tied to `size`. The selected row
(`[part="option"][aria-selected="true"]`) has the matching set
`--lr-model-select-option-selected-bg` (default `transparent`),
`--lr-model-select-option-selected-border-color` and `--lr-model-select-option-selected-color` (both
`var(--lr-color-brand)`), and `--lr-model-select-option-selected-font-weight`
(`var(--lr-font-weight-semibold)`), all inline `var()` fallbacks so the selected row is rethemeable
without hijacking `--lr-color-brand`. `--lr-model-select-option-disabled-opacity` (default `var(--lr-opacity-disabled)`)
— opacity of an option row whose catalog entry sets `disabled`. `--lr-model-select-max-inline-size` (default
`var(--lr-size-24rem)`) publishes the host's own width ceiling: set a length to retune it, or `none` to let the control fill its container the way
`lr-select` does. Like every other name here it is read as a `var()` fallback and never declared on
`:host`, so a value set on `:root` or any ancestor still reaches it. Plus shared tokens —
`--lr-space-xs/-s`, `--lr-color-border/-surface/-brand/-brand-quiet/-text-quiet`,
`--lr-color-border-subtle` (the `provider-badge` separator), `--lr-radius`,
`--lr-shadow`, `--lr-focus-ring-width/-color/-offset`, `--lr-icon-button-size`,
`--lr-transition-fast`, `--lr-opacity-disabled`.

The listbox is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (falls back to `var(--lr-radius-container)`) sets the listbox corner radius,
decoupled from `--lr-model-select-radius` and `pill` (matching `<lr-select>`). The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` — the listbox reads the same cascading `absolute`/`fixed`
override documented on `<lr-popover>` each time it is positioned, falling back to its existing
`fixed` default when no recognized value is set. `<lr-model-select>` has no per-instance
`positioning-strategy` property; set the token on `:root`, a theme, or an ancestor to retune its
listbox along with the other floating surfaces.

**Optional peer deps:** none.

```html
<lr-model-select provider="openai" value="gpt-4o" placeholder="Choose a model…"></lr-model-select>

<!-- No fixed catalog yet: falls back to free-text entry -->
<lr-model-select provider="ollama" placeholder="Type a model id…" allow-custom></lr-model-select>
<script type="module">
  const select = document.querySelector("lr-model-select");
  select.catalog = [
    { id: "gpt-4o", label: "GPT-4o", icon: "✦" },
    { id: "gpt-4o-mini", label: "GPT-4o mini" },
  ];
  select.addEventListener("lr-change", (e) => setModel(e.detail.value, e.detail.inCatalog));
</script>
```

**Known gotchas:**

- `catalog` must be homogeneous — an array of plain strings, or an array of `{ id, label, icon? }`
  objects, not a mix; `LyraCatalog<T>` is a union of two readonly array _types_, not an array of a
  union item type.
- The synthetic "not in catalog" row only ever appears when `catalog` is non-empty and `value` isn't one
  of its ids — with no `catalog` at all, there's no catalog list to diff `value` against, so no badge.
- A visible `error-text` or populated `error` slot sets `aria-invalid="true"` on the trigger or
  free-text input immediately. Native constraint failures appear after interaction.
- In free-text mode, the input's displayed text is `query` only while `open`; while closed it shows the
  committed value's label — so setting `.value` programmatically doesn't require also touching the live
  typed text.
- `hint`/`errorText` mirror `<lr-select>`'s identical chrome, including the `aria-describedby` wiring
  to the rendered `hint`/`error` ids — set on whichever element (`trigger` or `combobox-input`) owns
  `role="combobox"` for the active mode.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---
