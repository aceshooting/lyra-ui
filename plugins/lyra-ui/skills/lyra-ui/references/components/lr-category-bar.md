<!-- GENERATED from llms/data/lr-category-bar.md -->

# `lr-category-bar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-category-bar.js';` (stable alias, registers tag)
- **Class** `LyraCategoryBar`, unregistered from `@aceshooting/lyra-ui/components/data/category-bar/category-bar.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `33.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-category-bar`

One horizontal bar split into consecutive threshold ranges, with an optional marker pointing at a
value on the same scale. `values` lists each range's width from the inline start: `[40, 30, 30]`
draws 0 to 40, 40 to 70 and 70 to 100. Non-finite and negative widths count as zero and draw
nothing. The scale runs from `min` to `min` plus the sum of `values`. Each range takes its color from the matching
`variants` entry (`--lr-color-<variant>-fill-loud`), otherwise from `--lr-color-chart-1` to
`--lr-color-chart-8` by position. A `marker` outside the scale is pinned to the nearer end while its
text keeps the real value; a marker on a boundary belongs to the range that starts there.
The ranges and marker share the same proportional scale. Dividers are painted within the ranges,
leaving their boundaries aligned even when many narrow ranges fit in the bar.

The content is a `role="group"` named by `label` (a host `aria-label` wins; blank falls back to the
localized generic chart name). Its visually hidden `description` text names the marker's range
("Marker: 62, range 40 to 70", localized `categoryBarMarker`) or, without a marker, lists every
range (`categoryBarRange` joined with the locale's list format). The drawing, marker and boundary
labels are `aria-hidden`. With `withLabels` each range's start value and the scale's end show under
the bar; a narrow allocation gives each end value its own space and hides the interior labels. Numbers are formatted for the effective
locale. The scale's end value keeps its own space at the inline end, so a narrow trailing range's
start value truncates before it instead of under it. `values`, `variants` and `markers` are owned
collections of at most the first 10,000 entries. When the limit left values or markers out, the scale
is partial: a localized notice in the `limit` part says so, and a later change of it is announced
politely. When no range has a positive width, the `empty` part renders inside the same named
group instead.

**Properties:**

- `values: readonly number[] = []` (property only; range widths)
- `variants?: readonly LyraVariant[]` (property only; matched by position)
- `min: number = 0` sets the absolute scale origin. Range widths stay relative to each other.
- `marker?: number` (attribute `marker`; unset or non-finite draws no single marker; a programmatic
  blank string, boolean or other non-numeric write draws none either; a numeric string is drawn and formatted as its number and `-0`
  as `0`, while the property keeps what was written)
- `markers: readonly LyraCategoryBarMarker[] = []` adds named comparison markers alongside
  `marker`. Each entry has a finite absolute `value`, a nonblank `label`, and an optional
  semantic `variant`. The component snapshots the array on assignment. Each valid point appears
  in the visible `marker-legend` and contributes its value and range to the accessible description.
- `label: string = ''` (accessible name of the group)
- `withLabels: boolean = false` (attribute `with-labels`, reflected)
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — omits the visible
  `marker-legend` while keeping marker ticks and the accessible description intact.
- `valueFormatter?: LyraCategoryBarValueFormatter` (property only; receives `(value, role)`).
  The role is `'start'` or `'end'` for range endpoints in the accessible description, `'tick'` for
  visible boundary labels, and `'marker'` for the marker value in the description. A formatter can
  use `'end'` to display the last included integer in a range while leaving the boundary tick at
  its real value. A formatter that throws or returns a non-string falls back to the locale number
  format. The locale format is also used when the property is unset.

- **`components-data-category-bar-category-bar-contracts`** — Labelled range marker type.
  Import `@aceshooting/lyra-ui/components/lr-category-bar.js`.
  `LyraCategoryBarMarker {
    readonly value: number;
    readonly label: string;
    readonly variant?: LyraVariant;
  }`

**Events:** none.

**Slots:** none.

**CSS parts:** `base`, `bar`, `range`, `marker`, `marker-legend`, `labels`, `range-label`, `description`, `empty`, `limit`

**Themeable custom properties:** `--lr-category-bar-size` (bar block size, default
`var(--lr-size-0-5rem)`), `--lr-category-bar-marker-color` (default `var(--lr-color-text)`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-category-bar.js';
</script>

<lr-category-bar id="score" label="Credit score" marker="72" with-labels></lr-category-bar>

<script type="module">
  const bar = document.querySelector('#score');
  bar.values = [40, 30, 20, 10];
  bar.variants = ['danger', 'warning', 'brand', 'success'];
</script>
```
