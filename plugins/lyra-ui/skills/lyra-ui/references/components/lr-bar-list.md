<!-- GENERATED from llms/data/lr-bar-list.md -->

# `lr-bar-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-bar-list.js';` (stable alias, registers tag)
- **Class** `LyraBarList`, unregistered from `@aceshooting/lyra-ui/components/data/bar-list/bar-list.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `33.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `selected` / `selected` since `unreleased`; use property `selected-key`; removal not before `41.0.0` — The value is a row key, and other collections name such a value a key.
- **Optional peers** none
- **Themeable via** 14 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-bar-list`

A ranked list of horizontal bars rendered as plain DOM (no canvas, no charting library). Each row
shows its label over a decorative bar and its formatted value at the row's end, so labels and
values are real text.

The rows are a `<ul role="list">` named by `label` (a host `aria-label` wins; blank falls back to the
localized generic chart name). Each row's text reads "label value"; bars are `aria-hidden`. Bars
share a value column so their lengths use the same scale. Bars
are measured against `max` when it is a positive finite number, otherwise against the largest value
in `items`; values above the scale fill the track, and zero, negative or missing values draw an
empty bar. A missing or non-finite value shows the localized no-data text and always sorts last.

Values are formatted with `Intl.NumberFormat` for the effective locale. A host-only `valueFormatter`
replaces that text; one that throws or returns a non-string falls back to the locale format.
`items` is an owned collection: each assignment is detached into a frozen snapshot of at most the
first 10,000 entries, and entries without a string `label` are skipped. When the limit left entries
out, the bars compare only the retained ones: a localized notice in the `limit` part says so, and a
later change of it is announced politely. An empty list renders the
`empty` part instead of the list.

**Properties:**

- `items: readonly LyraBarListItem[] = []` (property only)
- `labelWrap: boolean = false` (attribute `label-wrap`, reflected) — wraps a long row label onto several lines at any width instead of truncating it with an ellipsis; a narrow allocation already wraps.
- `hintMode: LyraBarListHintMode = 'disclosure'` (attribute `hint-mode`). Use `tooltip` to show the row's hint on label hover or keyboard focus. Escape dismisses the tooltip. An unsupported value or a removed attribute reads as `disclosure`.
- `selectable: boolean = false` (attribute `selectable`, reflected) enables native toggle buttons for uniquely keyed rows.
- `selectedKey: string = ''` (attribute `selected-key`, reflected) is the selected key. The empty string means no selection; removing the attribute restores it. `selected` (attribute `selected`) is a deprecated alias.
- `label: string = ''` (accessible name of the list)
- `max?: number` (attribute `max`; unset, non-finite or non-positive uses the largest value)
- `sort: LyraBarListSort = 'descending'` (attribute `sort`, reflected; `'descending' | 'ascending' | 'none'`,
  where `none` keeps the order of `items`; an unsupported value or a removed attribute reads as
  `descending`, and a present reflected attribute is repaired to match)
- `valueFormatter?: LyraBarListValueFormatter` (property only; `(value: number) => string`)

```ts
interface LyraBarListItem {
  readonly label: string;
  readonly value: number;
  readonly key?: string;
  readonly color?: string;
  readonly secondary?: string;
  readonly hint?: string;
  readonly markerValue?: number;
  readonly href?: string;
  readonly target?: string;
  readonly rel?: string;
  readonly variant?: LyraVariant; // 'neutral' | 'brand' | 'success' | 'warning' | 'danger'
}
```

When an item sets a safe `href` (validated through `safeLinkHref()`; unsafe schemes such as
`javascript:` and blank strings are ignored) and the row does not render a selection `toggle`, the
row renders a stretched native `<a part="link">` covering the bar, label, and value, named by the
row's label and formatted value. `target` is forwarded when non-blank, and `rel` merges caller
tokens through `resolveGuardedRel()` (stripping `opener` and adding `noopener noreferrer` whenever
`target` is set). Slotted interactive elements inside `label-<key>`, secondary content, and hint
controls remain independently interactive.

**Events:** `lr-row-activate` carries `{ key }` and `lr-selection-change` carries `{ selectedKey }` (`selected` is a deprecated copy).
Click, Enter, or Space selects a row. Activating the selected row clears selection. Programmatic
selection is silent. Missing, blank or repeated keys leave the corresponding rows static.
Use a stable key distinct from the localized display label to preserve row identity after sorting.

**Slots:** `label-<key>` accepts rich label content and falls back to the row's `label`. The row
toggle takes its accessible name from the displayed label and formatted value. A slotted link
or button keeps its own focus and activation. Give icon-only label content an accessible name.

`secondary-<key>` accepts rich secondary content for that unique row key. Its fallback
is the caller's `secondary` text. Secondary links and the separately focusable `hint` disclosure
are outside the row button, so using either leaves selection alone.

**CSS parts:** `base`, `list` (the `<ul>`), `row`, `bar`, `label`, `value`, `empty`, `limit`, `toggle`, `link`, `secondary`, `hint`, `hint-trigger`, `marker`

**Themeable custom properties:** `--lr-bar-list-bar-color` (fill of bars without a `variant`,
default `var(--lr-color-brand-fill-quiet)`), `--lr-bar-list-bar-size` (bar block size, default
`var(--lr-size-2rem)`). A `variant` row uses `--lr-color-<variant>-fill-quiet`.

The tooltip uses `--lr-overlay-surface` for its background, `--lr-overlay-border` for
its border, `--lr-overlay-radius` for its corners, and `--lr-overlay-shadow-anchored`
for its shadow.

A valid CSS `color` overrides the row's variant. An invalid color falls back to the variant or
default fill. Every label, including rich slotted content, uses the theme's text and surface
colors over the bar. In forced-colors mode the label uses the system text and canvas colors.
`markerValue` uses the same absolute units as the row's value. The logical end of the bar
hatches the marked fraction of the row. When an explicit `max` caps a bar, that fraction
is preserved within the visible bar. Negative and non-finite markers are
omitted. A screen reader can read the marked amount and row total. Use the secondary line to
explain what the marked portion represents.

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-bar-list.js';
</script>

<lr-bar-list id="pages" label="Top pages"></lr-bar-list>

<script type="module">
  const list = document.querySelector('#pages');
  list.items = [
    { label: '/home', value: 8920 },
    { label: '/docs', value: 4310, variant: 'success' },
    { label: '/pricing', value: 2140 },
  ];
  list.valueFormatter = (value) => `${(value / 1000).toFixed(1)}k`;
</script>
```

- **`components-data-bar-list-bar-list-contracts`** — Row type for ranked bar lists.
  Import `@aceshooting/lyra-ui/components/lr-bar-list.js`.
  `LyraBarListItem {
    readonly label: string;
    readonly value: number;
    readonly variant?: LyraVariant;
    readonly key?: string;
    readonly color?: string;
    readonly secondary?: string;
    readonly hint?: string;
    readonly markerValue?: number;
    readonly href?: string;
    readonly target?: string;
    readonly rel?: string;
  }`
