**CSS parts:** `form-control`, `form-control-label`, `label`, `form-control-input`, `combobox`,
`start` and `end` (the two
adornment-slot wrappers, each `hidden` while nothing is slotted into it), `tags`, `tag`,
`tag-overflow` (the "+N" indicator, carried alongside `tag` past `max-options-visible`,
mirroring `lr-select`'s identical two-part overflow chip), `tag-label`, `tag__content`,
`tag__remove-button`, `tag__remove-button__base`, `tag__remove-button__button` (an alias on the
same remove button), `combobox-input`,
`clear-button`, `unknown-value` (the dashed/italic badge shown next to the closed single-select
input, or on a `multiple`-mode tag, when the committed value matches no current option/row),
`expand-icon`, `listbox` (the scrolling popup; it honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks, each
defaulting to `auto`),
`group-label` (the heading of an option group — rows sharing a `group` — named as on `lr-select` and
`lr-emoji-picker` so one rule styles every grouped list; it labels the `role="group"` wrapper here),
`option`,
`option-dot` (the leading status dot, when a row's `dotColor` is set), `option-icon` (the inert,
aria-hidden decorative leading visual for an async row), `option-start` and `option-end` (the inert,
aria-hidden adornments cloned from the source option's `start`/`prefix` and `end`/`suffix` slots, or
from an async row's `start`/`end`), `option-label`, `option-sub` (a row's
secondary line, when `sub` is set), `option-badge` (an async row's trailing metadata),
`option-overflow` (the "+N more" indicator from `maxRender`),
`option-html` (the sanitized rich content of an async row carrying `html`, hidden from assistive
technology), `option-html-fallback` (the localized note shown when the `dompurify` peer is unavailable),
`source-error-row` (the listbox row holding the failed-`source` state), `source-error` (the shared
failed-load state itself, with `source-error-base`, `source-error-icon`, `source-error-heading`,
`source-error-description` and `source-error-actions` forwarded from the composed `<lr-empty>`),
`retry-button`, `status` (the listbox status row, which also carries `empty`, `no-results` or
`loading`), `empty`, `no-results`, `loading`, `spinner` (the decorative in-field spinner shown while
options load and the listbox is not showing its loading row), `error`, `hint`

**Custom states** add `:state(loading)` (`loading` is set or a `source`/`dataSource` request is in
flight) and `:state(showing-loading-row)` (the open listbox shows its loading row, so the in-field
spinner is hidden) to `blank`, `disabled` and the shared validity states.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

The `help-text` attribute, `helpText` property and `help-text` slot supply supporting text.
The hint container also exposes the `form-control-help-text` part.
`selectionStart` and `selectionEnd` return `null` before the input renders; `selectionDirection`
returns `undefined` until then.

A pristine combobox follows its `defaultValue` property or `default-value` attribute. Form reset restores
that default after a user or programmatic edit. Assign an array for multiple selections.

`lr-change-request` carries the proposed `value`, the `previousValue`, and the aligned row `data`.
Calling `preventDefault()` or assigning `value` during the request suppresses the built-in selection change.

**TypeScript:** `LyraCombobox<Multiple extends boolean = boolean>` — `value`/`defaultValue` and the
`lr-input`/`lr-change` event detail `value` and `previousValue` narrow to `string` when
`Multiple` is `false` and `string[]` (`readonly string[]` in a detail) when `true`. Types only; the
runtime and the mirrored surface are unchanged, and an untyped `<lr-combobox>` keeps
`string | string[]`. The exported `LyraComboboxChangeEvent`/`LyraComboboxInputEvent` aliases type
`lr-change` and the native `input` listener respectively; the latter is an `Event` without detail.
`lr-input` shares `lr-change`'s detail.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described in [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-combobox-trigger-padding`,
`--lr-combobox-trigger-min-height`, `--lr-combobox-font-size`, `--lr-combobox-tag-padding`,
`--lr-combobox-tag-font-size`, `--tag-max-size` (default `var(--lr-size-12rem)`), `--show-duration`,
`--hide-duration`, and `--lr-combobox-expand-size` (the decorative icon box; each
standard size supplies an aligned default), plus shared tokens. `--lr-combobox-gap` (default
`--lr-space-xs`, the gap inside `[part='combobox']`) and `--lr-combobox-radius` (default
`var(--lr-form-control-radius)`, its corner radius) are both retunable without a `::part(combobox)`
rule. The gap does not vary by `size`; the radius follows the shared form-control radius, which the
`2xs`/`xs` tiers tighten — the same `--lr-button-gap`/`-radius` pattern.
`--lr-combobox-tag-bg` (default `var(--lr-color-brand-quiet)`), `--lr-combobox-tag-color` (default
`var(--lr-color-text)`) and `--lr-combobox-tag-radius` (default `var(--lr-radius)`) retint a
selected tag's background, text color and corner radius without a `::part(tag)` rule; `-tag-bg` is
scoped independently of `--lr-combobox-option-active-bg`/`-option-badge-bg` below, which already
scope the same shared `--lr-color-brand-quiet` token for their own purposes.

The trigger row's own surface became public in 16.0.0, having been a private pair until then:
`--lr-combobox-fill` (default `var(--lr-color-surface)`) and `--lr-combobox-border-color` (default
`var(--lr-color-border)`). The `filled`/`filled-outlined` treatments default the fill to
`var(--lr-color-surface-raised)` and `filled` defaults the border to `transparent`; a value set
here wins over every treatment. `--lr-combobox-open-border-color` (default
`var(--lr-color-brand)`) recolors the row's edge while it holds focus. Read the name as the state the listbox opens in rather than as a synonym for `open`:
it is bound to `:focus-within`, so it also paints on a focused row whose listbox is closed — after
an Escape dismissal, say. It is named for symmetry with `lr-select`'s
`--lr-select-open-border-color`, which really is gated on `open`. `--lr-combobox-color`
(default `inherit`) recolors the trigger's own text the same way; `appearance="accent"` defaults it
instead to `var(--lr-color-on-brand)`, keeping placeholder, adornments and tag text readable on the
loud brand fill.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow`
while this control is focused — one name for every field-shaped control in the library, so a
halo is configured once instead of per component. It is additive: the focus outline and
border cue are the accessibility answer to focus and are never replaced by it.

The popup shares `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` across `lr-select`,
`lr-combobox` and `lr-model-select`. Unset, option spacing follows the component's usual size tier.

`--lr-combobox-option-active-bg` (default `var(--lr-color-brand-quiet)`) recolors the background of
a hovered or keyboard-active `[part='option']` row — the same per-component indirection
`lr-select`'s identical `--lr-select-option-active-bg` uses, so a consumer can retheme just this
row state without hijacking the shared `--lr-color-brand-quiet` token library-wide.

The currently-**selected** row (`[part='option'][aria-selected='true']`) has its own matching set:
`--lr-combobox-option-selected-bg` (default `transparent`), `--lr-combobox-option-selected-border-color`
and `--lr-combobox-option-selected-color` (both default `var(--lr-color-brand)`), and
`--lr-combobox-option-selected-font-weight` (default `var(--lr-font-weight-semibold)`) — the same
four-token indirection `lr-select`/`lr-model-select` already provide for their own selected row.
Like the active-bg knob these are inline `var()` fallbacks, not declared on `:host`, so a consumer
can retheme the selected row without hijacking `--lr-color-brand` library-wide.

The listbox popup itself is a floating surface and paints from the **shared overlay-surface family**,
not from the page surface every card and input reads: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default `var(--lr-color-border)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this popup together with every other floating surface, and none of
it touches the trigger row the popup drops from. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this popup belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-combobox-unknown-value-border-style` (default `dashed`) and
`--lr-combobox-unknown-value-border-color` (default `var(--lr-color-border)`) retheme the
`[part='unknown-value']` badge described above under "Unknown committed values".
`--lr-combobox-option-badge-bg` (default `var(--lr-color-brand-quiet)`) retints the
`[part='option-badge']` trailing metadata badge on an async row, and the "not in catalog" badge
`with-unknown-option` renders on the synthetic unmatched-value listbox row — the same
per-component indirection `lr-select`'s `--lr-select-option-badge-bg` uses.

`--lr-combobox-trigger-height` pins an **exact** input-container height (both floors and caps it),
for pixel-matching an `<lr-input>` or `<lr-select>` in the same toolbar row. It is **undeclared by
default**, leaving `--lr-combobox-trigger-min-height` as a floor only and the row free to grow —
see "exact-height hatches" under `lr-input` for why `auto` is not a way to opt back out. Intended
for a single-row combobox: in `multiple` mode, a tag row long enough to wrap overflows the pinned
box visibly (nothing is clipped or made unreachable), so leave it unset there.

More themeable custom properties: `--lr-form-control-label-line-height` (default `inherit`): Line
height of the field label.

**CSS custom states:** `blank`, `disabled`, `loading`, `showing-loading-row`, `required`,
`optional`, `valid`, `invalid`, `user-valid`, and `user-invalid`.

**Optional peer deps:** `dompurify` — sanitizes async-row `html` before it renders; without it the
row shows its plain `label`.
