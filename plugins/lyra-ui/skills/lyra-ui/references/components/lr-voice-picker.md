<!-- GENERATED from llms/conversation/lr-voice-picker.md -->

# `lr-voice-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-voice-picker.js';` (stable alias, registers tag)
- **Class** `LyraVoicePicker`, unregistered from `@aceshooting/lyra-ui/components/conversation/voice-picker/voice-picker.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 54 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`; `preview-button`: `--lr-voice-picker-trigger-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-voice-picker`

Popup sizing uses the available space reported by `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`.

`--lr-voice-picker-trigger-hover-bg` and `--lr-voice-picker-trigger-active-bg` set the trigger background on hover and press.

Picking the current voice closes the list without emitting a change. A rejected preview address or failed playback announces `voicePickerPreviewFailed`.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

Visible `error-text` or slotted error content sets `aria-invalid="true"` on the current trigger
or free-text input while preserving the native validity of its value.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Override `--lr-voice-picker-trigger-padding`, `--lr-voice-picker-font-size`, and `--lr-voice-picker-expand-size` for trigger spacing, text size, and the decorative expand-icon box size.

The voice list follows the [shared surface treatment](../shared/styles-and-tokens.md);
its editing field retains an opaque fill.

A TTS voice selector over a host-supplied `catalog`, mirroring `lr-model-select`'s
closed-dropdown/free-text-combobox dual mode, stale-value handling, and form-association verbatim
(see that section for the full mode-switching contract this one shares), extended with a
TTS-agnostic preview affordance. Each new target is event-first: its cancelable
`lr-preview-request` fires before that target can start. Left un-prevented, a `previewUrl` plays
through one internal native `<audio>` (validated by `safeMediaSrc()` first); `preventDefault()` or no
URL leaves playback to the host's own TTS. Requesting the same voice while it's already playing
internally stops it instead of re-requesting; requesting a different voice retires the old resource
and publishes its terminal change before dispatching the new request. Internal playback becomes
public only after the still-current `audio.play()` promise
fulfills; a rejected pending play emits neither a false start nor a false stop. A native media
error that arrives before playback starts emits both, the start immediately followed by the stop. Committed-value,
active-option, and catalog changes likewise retire an internal preview before the visible preview
control changes target; closing or filtering also retires a row-owned preview once no rendered
control represents it. Does not synthesize speech, fetch catalogs, or persist selection; not a
persona picker; `lr-model-select` stays for LLMs.

Removing `label`, `hint`, or `error-text` clears that optional copy in both catalog and free-text
modes. Removed string properties retain `null` readback, and later assignments restore their
content.

Composing key events (`isComposing` or legacy `keyCode === 229`) remain with the catalog query or
custom-value editor: they do not navigate options, commit a selection or custom value, or close the
popup. Ordinary keyboard behavior resumes after composition.

**Exported types:** `LyraVoiceCatalogEntry extends LyraCatalogEntry { language?: string;
description?: string; previewUrl?: string; icon?: string }` — `language`/`description` render as a
quiet `[part="option-meta"]` second line; `icon` is an optional literal icon hint (for example, an
emoji), rendered decoratively as the leading `[part="option-icon"]`, matching
`lr-model-select`'s identical `LyraModelCatalogEntry.icon` field. Voice catalogs use the shared
`LyraCatalog<LyraVoiceCatalogEntry>` homogeneous readonly union documented under `lr-model-select`,
including the shared `disabled` field: a disabled voice row cannot be selected by click or keyboard
and is stepped over by arrow-key/Home/End navigation, but its own `[part="option-preview"]` stays
independently clickable, since previewing a voice is a separate affordance from selecting it. The
public `size` property uses `LyraSize`, including the long-form aliases.
`LyraVoicePickerSelectionDirection = 'forward' | 'backward' | 'none'` is the native
selection direction exposed in free-text mode.

**Properties:** `provider: string = ''` — informational only (e.g. `'elevenlabs'`); rendered as a
small leading badge. `catalog?: LyraCatalog<LyraVoiceCatalogEntry>` (attribute: false) — the full
voice list; omit (or leave empty) to fall back to plain free-text entry; replacing it retires any
internal preview before the rendered candidate changes. Ids use the shared unique, nonempty,
first-wins catalog rule documented under `lr-model-select`, including preview lookup. Assignments
become bounded clone-owned frozen snapshots; create and reassign a new array after row changes.
Admission retains the first 1,024 source rows within the shared 50,000-value deep snapshot budget;
normalization examines that admitted prefix. The localized `limit` part reports omitted input
through `catalogPickerInputLimit`. A synthetic row for a committed value outside the catalog can
still be appended. Closed listboxes contain no option rows after their exit transition; trigger
labels and free-text behavior remain available.
`allowCustom: boolean = false` (attribute
`allow-custom`, reflected) — let the user type/commit a value that isn't in `catalog`.
`topLayer: boolean = false` (attribute `top-layer`, reflected) — shows the open listbox in the
browser top layer, with the same contract as `<lr-model-select>`'s `top-layer`.
`pill: boolean = false` (reflected) — rounds `[part="trigger"]` / `[part="combobox"]` to
`var(--lr-radius-pill)` without rounding `[part="listbox"]` or `[part="option"]`.
`withoutPreview: boolean = false` (attribute `without-preview`, reflected) — renders no preview
affordances at all. `label: string | null = ''`,
`hint: string | null = ''`, `errorText: string | null = ''` (attribute `error-text`), `placeholder: string = ''`,
`spellcheck: boolean = true` (string-aware converter, same as `lr-model-select`), `autocapitalize:
string = ''`, `autocorrect: boolean = true`, `autocomplete: string = 'off'`,
`inputMode: string = ''` (attribute `inputmode`), `enterKeyHint: string = ''` (attribute
`enterkeyhint`), and `open: boolean = false` (reflected) — all mirror `lr-model-select`'s
identically-named properties. `size: LyraSize = 'm'` (reflected) selects the shared
`2xs`/`xs`/`s`/`m`/`l`/`xl` control ladder; `small`/`medium`/`large` render as aliases of
`s`/`m`/`l`. It scales both closed and free-text field chrome through the shared
`--lr-form-control-*` metrics. The separate preview button retains the library-wide `--lr-icon-button-size` minimum
hit area at compact tiers and grows with `l`/`xl`.

`readonly: boolean = false` (reflected) mirrors `lr-model-select`: it blocks user typing and catalog
commits while preserving focus, popup navigation, selection/copy, reset, submission, programmatic
writes, and the preview actions.

The `label` property and `label` slot share one native label in the standard `form-control` frame.
Slotted label content participates in the accessible name in both closed-dropdown and free-text
modes; an explicit host `aria-label` remains the highest-precedence name.

**Form association:** Like `lr-model-select`, this field uses the shared `FormAssociated` mixin.
Session history and autofill restore the voice id and clear the previous interaction state without
clearing custom validation errors. The field has a live,
non-reflecting `value: string = ''` (the current voice id), reflected
`defaultValue: string = ''` (attribute `value`, the current reset default), reflected
`customError: string | null = null` (`custom-error`), `name`, `disabled`
(reflected), and `required` (reflected — enforced via `internals.setValidity()`). Their exact
signatures are `name: string = ''`, `disabled: boolean = false`, and `required: boolean = false`.
It also exposes `form: HTMLFormElement | null = null`, readonly `labels: NodeList`, `validity:
ValidityState`, `validationMessage: string`, `willValidate: boolean`, and `effectiveDisabled:
boolean`, plus
`checkValidity()`/`reportValidity()` and `setCustomValidity(message: string)`. The last is the
standard channel for a server-side rejection ("that voice is not enabled for your account") no
client-side constraint can express: a non-empty `message` raises `customError` and becomes
`validationMessage`, so the control fails `checkValidity()`, blocks submission, and matches
`:state(invalid)`; `''` clears only that consumer layer, leaving a `required` picker with no value
still `valueMissing`. The custom error survives every intrinsic recomputation in between and a
`form.reset()`, matching a native control, and the message is used verbatim, never localized.
`getForm()` returns the browser-resolved owning form. `setFormValue(id: string)` assigns `value`.
`resetValidity()` clears a custom error and evaluates the current constraints.

**Methods:** `click()` (override) — closed-dropdown mode forwards a real `.click()` to the trigger
`<button>`, whose own `@click` handler opens it; free-text mode forwards `.click()` to the combobox
`<input>` (so `click` listeners observe it) and then calls `.focus()` on it, since a synthetic
`.click()` on a text input never dispatches `focus` the way a real click's `mousedown` default
action does, and this mode's open behavior is wired to the input's native `focus` event, not a
`click` handler on the input itself. Mirrors `<lr-button>`'s host `click()` forwarding.
`focus(options?)` and `blur()` forward to whichever internal control the active mode renders.
In free-text mode, `input: HTMLInputElement | null`, `selectionStart: number | null`,
`selectionEnd: number | null`, and `selectionDirection: LyraVoicePickerSelectionDirection | null`
mirror the native input. `select()`, `setSelectionRange(start, end, direction?)`, and overloaded
`setRangeText(replacement[, start, end, selectMode])` likewise forward native editing operations;
`setRangeText()` synchronizes the picker `value`, form entry, and validity without emitting user
`input`/`change` events. Those text APIs return `null` or are no-ops in closed-dropdown mode and
before the input renders.

**Events:** `lr-input` (`detail: { value: string; inCatalog: boolean; query?: string }`) — reports
the committed value. Free-text edits include the exact draft in `query`, including an empty string.
Commit events omit `query`. Enter commits the active enabled suggestion or the trimmed draft.
Escape or leaving the control dismisses the draft.
`lr-change` — `detail: { value, inCatalog }`. Cancelable `lr-change-request` (frozen `{ value,
inCatalog }`) precedes each pick or free-text commit, and `lr-show`/`lr-hide` (cancelable, except a
close forced by disabling or removal) plus `lr-after-show`/`lr-after-hide` report every listbox open and close
after the first render, exactly as on `lr-model-select`. `lr-preview-request` — `detail: {
voiceId, previewUrl? }`, cancelable. `lr-preview-change` — `detail: { voiceId }`, internal playback
started (`voiceId`, only after `play()` fulfills) or stopped (`null`); a pending rejection emits
neither. Plus owner-realm native `input`/`change` (retaining each free-text `InputEvent` payload)
and native `FocusEvent` `focus`/`blur` (retaining `relatedTarget`). The trigger/input, listbox popup,
and sibling preview control form one focus boundary, so
moving within them does not close or touch the picker and only leaving the component emits the
outer pair. One bubbling/composed `lr-invalid` alias fires when native validity fails.

**Slots:** `label` (custom visible label content), `hint`, `error`.

**The required marker and barred validity.** Identical to `lr-model-select`'s (see that section): a
`required` picker with a non-empty `label` paints the shared required marker on
`[part="form-control-label"]`, retunable or suppressible through
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`; and while the picker is barred from
constraint validation (own `disabled` or `readonly`, or an ancestor `<fieldset disabled>`) it
reports no violation and publishes neither `:state(invalid)` nor
`:state(user-invalid)`. A disabled picker matches `:state(disabled)`.

**Shared field tokens.** As on `lr-model-select`: `--lr-form-control-touch-font-size-min` (default
`16px`; `0px` disables it) floors the editable text surface's font size under a coarse or
hover-less pointer, and `--lr-form-control-invalid-border-color` (default
`var(--lr-color-danger)`) paints the resting border while the field matches `:state(user-invalid)`.

**CSS parts:** `limit` (input-loss notice), `form-control` (the complete field frame), `form-control-label`, `trigger` (closed-dropdown mode), `combobox`/`combobox-input`
(free-text mode), `provider-badge`, `listbox`, `option`, `option-icon` (an object-shaped catalog
row's optional decorative leading icon), `option-label`, `option-meta` (the quiet
`language · description` second line), `option-badge` (the "not in catalog" badge on a synthetic
stale-value row), `option-preview` (a pointer-only per-row preview icon, `tabindex="-1"`,
`aria-hidden`), `preview-button` (the standalone, keyboard-reachable preview toggle beside the
trigger), `expand-icon`, `empty`, `hint`, `error`.

```html
<lr-voice-picker provider="elevenlabs" allow-custom></lr-voice-picker>
<script type="module">
  const picker = document.querySelector("lr-voice-picker");
  picker.catalog = voices;
  picker.addEventListener("lr-change", (e) => setVoice(e.detail.value));
  picker.addEventListener("lr-preview-request", (e) => {
    if (!e.detail.previewUrl) {
      e.preventDefault();
      playSample(e.detail.voiceId);
    }
  });
</script>
```

**Known gotchas:**

- Listbox options must not contain tab-focusable controls, so preview is accessible via the
  standalone `[part="preview-button"]` beside the trigger. It defaults to the active option while
  open, then the committed value. If neither exists, a disabled voice with a sample can still be
  previewed while open. Tab to the button and use ArrowUp or ArrowDown to browse samples, including
  disabled voices. Press Enter or Space to preview without changing the selection. The per-row
  `[part="option-preview"]` icon is a pointer-only duplicate (`tabindex="-1"`, `aria-hidden="true"`).
- `catalog` must be homogeneous — the same shared `LyraCatalog<T>` constraint documented for
  `lr-model-select`.

**Additional API surface:**

- `--lr-voice-picker-max-inline-size` — The host's own width ceiling. Set a length to retune it, or `none` to fill the container the way `lr-select` does.
  Default: `var(--lr-size-24rem)`.
- `--lr-voice-picker-trigger-min-height` — Trigger/combobox block-size floor, reading the shared
  form-control height ladder so retuning `--lr-theme-form-control-height-*` moves this control and
  every sibling field together. Default: `var(--lr-form-control-height)`.
- `--lr-voice-picker-trigger-height` — An _exact_ trigger/combobox height that both floors and caps
  the control, for pixel-matching a sibling field in the same toolbar row. Takes precedence over
  `--lr-voice-picker-trigger-min-height`. Unset by default.
- `--lr-voice-picker-trigger-padding` — Trigger/combobox padding shorthand. Default:
  `var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`.
- `--lr-voice-picker-font-size` — Trigger/combobox text size. Default:
  `var(--lr-form-control-font-size)`.
- `--lr-voice-picker-expand-size` — Decorative chevron box size. Default:
  `var(--lr-size-1-75rem)`; compact `size` tiers reduce it, and `--lr-icon-button-size`
  bounds the rendered box.
- The `[part="preview-button"]` action follows whichever of those two names is in play, not just
  the exact height: `.control-row` is `align-items: stretch`, and stretch never applies to an item
  with a definite cross size, so an action that tracked only `--lr-voice-picker-trigger-height`
  would sit short and top-aligned beside a field whose floor had been raised. Its own WCAG
  hit-area floor (`--lr-icon-button-size`) still wins below that, so pinning a short field cannot
  shrink the action's hit area.
- `--lr-voice-picker-gap` — Gap between the field and preview action, and between trigger,
  combobox, and option children. Default: `var(--lr-space-xs)`.
- `--lr-voice-picker-radius` — Trigger, combobox, option, and preview-action corner radius
  (the listbox popup reads `--lr-overlay-radius` instead).
  Default: `var(--lr-form-control-radius)`.
- `--lr-overlay-surface` — Shared floating-surface fill, on the listbox. Default:
  `var(--lr-color-surface-container-high)`.
- `--lr-overlay-border` — Shared floating-surface edge colour, on the listbox. Default:
  `var(--lr-color-border)` — the control tier, not the decorative `var(--lr-color-border-subtle)`
  floating panels default to, because the listbox belongs to the form control it opens from.
- `--lr-overlay-radius` — Shared floating-surface corner radius on the listbox popup, decoupled
  from `--lr-voice-picker-radius` and `pill` (matching `<lr-select>`). Falls back to
  `var(--lr-radius-container)`.
- `--lr-overlay-shadow-anchored` — Elevation of the anchored listbox. Default: `var(--lr-shadow-m)`.
  None of the four is declared on `:host`, so one declaration on `:root` — or on any ancestor, to
  scope it — retints this listbox together with every other floating surface in the library.
- `--lr-positioning-strategy` — The listbox reads the same cascading `absolute`/`fixed` override
  documented on `<lr-popover>` each time it is positioned, falling back to its existing `fixed`
  default when no recognized value is set. `<lr-voice-picker>` has no per-instance
  `positioning-strategy` property; set the token on `:root`, a theme, or an ancestor to retune its
  listbox along with the other floating surfaces.
- `--lr-voice-picker-preview-active-border-color` — Active preview border. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-preview-active-color` — Active preview icon. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-trigger-border-color` — Resting trigger/combobox border color, independent of
  the open-state color below. Default: `var(--lr-color-border)`.
- `--lr-voice-picker-trigger-fill` — Resting trigger/combobox background. Default:
  `var(--lr-color-surface)`.
- `--lr-voice-picker-trigger-hover-border-color` — Trigger border color while the pointer is over
  it, or while it is pressed, independent of the resting border above. Default:
  `var(--lr-voice-picker-trigger-border-color)` (the resting border).
- `--lr-voice-picker-open-border-color` — Open trigger border color. Default: `var(--lr-color-brand)`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  trigger or combobox is focused. One name for every field-shaped control in the library, so a halo
  is configured once instead of per component; additive to the existing focus outline. Default:
  `none`.
- `--lr-voice-picker-option-active-bg` — Active option fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-voice-picker-option-selected-border-color` — Selected option border. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-option-selected-color` — Selected option text. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-option-selected-bg` — Selected option fill. Default: `transparent`.
- `--lr-voice-picker-option-selected-font-weight` — Selected option label weight. Default: `var(--lr-font-weight-semibold)`.
- `--lr-voice-picker-option-synthetic-border-style` — Synthetic stale-value row border style. Default: `dashed`.
- `--lr-voice-picker-option-synthetic-border-color` — Synthetic stale-value row border color. Default: `var(--lr-color-border)`.
- `--lr-voice-picker-option-disabled-opacity` — Opacity of an option row whose catalog entry sets `disabled`. Default: `var(--lr-opacity-disabled)`.
- `--lr-voice-picker-option-synthetic-font-style` — Synthetic stale-value option-label font style. Default: `italic`.
- The preview button rests on `--lr-voice-picker-trigger-border-color` and `--lr-voice-picker-trigger-fill`, and takes `--lr-voice-picker-trigger-hover-border-color` on hover, so it follows the trigger beside it.
- `--lr-voice-picker-preview-hover-bg` — Preview hover fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-voice-picker-preview-hover-color` — Preview hover icon. Default: `var(--lr-color-brand)`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
