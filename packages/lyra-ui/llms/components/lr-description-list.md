<!-- GENERATED from llms/data/lr-description-list.md -->

# `lr-description-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-description-list.js';` (stable alias, registers tag)
- **Class** `LyraDescriptionList`, unregistered from `@aceshooting/lyra-ui/components/data/description-list/description-list.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 5 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-description-list`

A semantic `dl` for label/value facts in a detail panel. Use property-only
`items: readonly LyraDescriptionListItem[] = []` with
`LyraDescriptionListItem { readonly label: string; readonly value: string | number; readonly align?: 'start' | 'end'; readonly icon?: string; readonly swatch?: string; readonly hint?: string }`. Number
values use the effective locale (negative zero renders as `0`), align at the logical end by default and use tabular figures.
Use `align: 'end'` for strings that already contain formatted numbers or amounts.
Items are read from own data fields when assigned (reassign a new array to change them; an item
whose fields are getters is skipped), and at most the first 10,000 render. An `items` write made
while an assignment is being read wins over the outer one.
An item `icon` (an `<lr-icon>` name, from the optional `icon-library` attribute, property `iconLibrary`) or `swatch` (any CSS
color; an invalid one, or one that could load a resource such as `url()` or `image-set()`, is
ignored) adds a decorative `aria-hidden` lead before the label, which
follows the writing direction; `swatch` wins when both are set. In slotted markup, put your own
`<lr-icon aria-hidden="true">` or colored element inside the `dt`.
An item `hint` is supplementary text for the value, for example the exact figure behind a rounded
one. It becomes the value's native `title` and its accessible description (a hidden element the
`dd` references with `aria-describedby`), so it is not hover-only. It is caller data and is not
localized; a blank or non-string hint is ignored, and an item without one renders unchanged.

`columns: LyraDescriptionListColumns = 'auto'` (reflected) switches from two columns to
stacked pairs below a 20rem inline allocation. Set `columns="1"` to stack pairs at any width
or `columns="2"` to keep terms and descriptions side by side. `size: LyraSize = 'm'`
(reflected) adjusts the row spacing.

**Slots:** Supply alternating native `dt` and `dd` elements in the default slot to replace
the generated items. For a slotted `dd`, use `data-align="end"` to align at the logical
end and use tabular figures.

**CSS parts:** `base` (the `dl`), `label` (generated terms), `value` (generated descriptions), `lead` (the generated icon or swatch) and `swatch` (the color chip).

**Themeable custom properties:** `--lr-description-list-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-description-list-label-font-weight` (default
`var(--lr-font-weight-medium)`), `--lr-description-list-value-color`, `--lr-description-list-value-font-weight` and
`--lr-description-list-value-font-family` (each default `inherit`, for generated and slotted
descriptions), `--lr-description-list-font-size` (default
`var(--lr-font-size-sm)`), `--lr-description-list-lead-gap` (default `var(--lr-space-xs)`),
`--lr-description-list-lead-inline-size` (defaults to the icon's own inline size; swatch chips center horizontally within this width so mixed icon and swatch rows share one label column),
`--lr-description-list-lead-color` (default `inherit`),
`--lr-description-list-swatch-size` (default `0.75em`),
`--lr-description-list-swatch-radius` (default `var(--lr-radius-xs)`), `--lr-description-list-column-gap` (default
`var(--lr-space-m)`) and `--lr-description-list-row-gap` (defaults to the density tier's spacing).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-description-list.js';
</script>
<lr-description-list>
  <dt>Status</dt>
  <dd>Available</dd>
  <dt>Capacity</dt>
  <dd data-align="end">120</dd>
</lr-description-list>
```
