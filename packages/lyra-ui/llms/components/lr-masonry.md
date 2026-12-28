<!-- GENERATED from llms/layout/lr-masonry.md -->

# `lr-masonry`

- **Import** `import '@aceshooting/lyra-ui/components/lr-masonry.js';` (stable alias, registers tag)
- **Class** `LyraMasonry`, unregistered from `@aceshooting/lyra-ui/components/layout/masonry/masonry.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 5 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-masonry`

Responsive variable-height masonry/waterfall layout container. Slotted children in the default slot
are arranged into balanced (shortest-column-first) or sequential (round-robin) columns using a
coalesced single-frame read-then-write pass that avoids layout thrashing.

**Properties:**

- `columns: number | 'auto' = 'auto'` (reflected) — fixed column count (`1` to `12`), or `'auto'`
  to derive the column count from the container's allocated inline size and `minColumnWidth`. Blank
  or unsupported values resolve to `'auto'`, and out-of-range numbers clamp into `1..12`
- `minColumnWidth: number = 240` (attribute `min-column-width`) — minimum column width in CSS
  pixels used when `columns` is `'auto'`. A blank attribute restores `240`
- `gap: string = 'var(--lr-space-m)'` — CSS length or custom-property expression for spacing
  between columns and rows. Removing the attribute restores `'var(--lr-space-m)'`
- `packing: 'balanced' | 'sequential' = 'balanced'` (reflected) — `'balanced'` places each visible
  item into the shortest column (ties break toward the inline-start column); `'sequential'` assigns
  items round-robin (`index % columns`) in DOM order
- `label: string = ''` — optional accessible landmark name for `[part="base"]`. When a non-empty
  name is resolved, `[part="base"]` exposes `role="region"`; when omitted, `[part="base"]` remains
  a generic container
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name taking
  precedence over `label`; an explicitly empty host `aria-label` leaves the container unnamed

**Methods:**

- `relayout(): void` — forces immediate synchronous layout recomputation after dynamic content or
  style changes

**Events:**

- `lr-layout` — `detail: { columns: number; itemCount: number; height: number }`, fired when the
  computed column count, visible item count, or total layout height changes

**Slots:** default — variable-height items laid out in masonry columns. Hidden items (`[hidden]` or
`display: none`) are excluded from placement and restored if later shown.

**CSS parts:** `base` — the masonry layout container wrapping the default slot. A host
`aria-describedby` is projected onto `base`.

**Themeable custom properties:**

- `--lr-masonry-gap` (default `var(--lr-space-m)`) — overrides the `gap` property on both axes
- `--lr-masonry-column-gap` (default `var(--lr-masonry-gap, var(--lr-space-m))`) — overrides the
  horizontal gap between columns
- `--lr-masonry-row-gap` (default `var(--lr-masonry-gap, var(--lr-space-m))`) — overrides the
  vertical gap between stacked items within a column
- `--lr-masonry-min-column-width` (default `var(--lr-size-15rem)`) — overrides `minColumnWidth`
  when `columns` is `'auto'`, resolving `rem`/`em` units live
- `--lr-masonry-transition-duration` (default `var(--lr-duration-base)`) — transform transition
  duration for reflows under `prefers-reduced-motion: no-preference`. Initial mount snaps without
  transition to avoid a fly-in flash, and reduced motion (OS preference or `data-lr-motion="reduce"`)
  disables reflow transitions

**Behavior notes:**

- **RTL:** Column `0` starts at the logical inline-start edge (physical right under `dir="rtl"`),
  and columns flow right-to-left. Toggling `dir` on the host or an ancestor reflows automatically.
- **SSR & progressive enhancement:** Before client measurement completes (including Declarative
  Shadow DOM output), `[part="base"]` renders slotted items in a responsive CSS Grid fallback with
  zero overlap, then upgrades to positioned masonry after hydration.
- **DOM hygiene:** Positioned inline styles are applied via CSSOM (`style.setProperty`) and saved
  per item; unslotting an item, hiding it, or disconnecting `<lr-masonry>` restores each item's
  prior inline declarations cleanly.

**Additional API surface:**

- `type LyraMasonryPacking = 'balanced' | 'sequential';`, `type LyraMasonryColumns = number | 'auto';`

`LyraMasonryLayoutInput {
  readonly containerWidth: number;
  readonly columns: LyraMasonryColumns;
  readonly minColumnWidth: number;
  readonly columnGap: number;
  readonly rowGap: number;
  readonly packing: LyraMasonryPacking;
  readonly itemHeights: readonly number[];
  readonly rtl: boolean;
}`
  (deprecated name with the same fields: `MasonryLayoutInput {
  readonly containerWidth: number;
  readonly columns: LyraMasonryColumns;
  readonly minColumnWidth: number;
  readonly columnGap: number;
  readonly rowGap: number;
  readonly packing: LyraMasonryPacking;
  readonly itemHeights: readonly number[];
  readonly rtl: boolean;
}`)

`LyraMasonryItemPlacement {
  readonly index: number;
  readonly column: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}`
  (deprecated name with the same fields: `MasonryItemPlacement {
  readonly index: number;
  readonly column: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}`)

`LyraMasonryLayoutResult {
  readonly columns: number;
  readonly columnWidth: number;
  readonly height: number;
  readonly items: readonly LyraMasonryItemPlacement[];
}`
  (deprecated name with the same fields: `MasonryLayoutResult {
  readonly columns: number;
  readonly columnWidth: number;
  readonly height: number;
  readonly items: readonly LyraMasonryItemPlacement[];
}`)

`LyraMasonryLayoutDetail {
  readonly columns: number;
  readonly itemCount: number;
  readonly height: number;
}`

**Pure helpers (granular import from `@aceshooting/lyra-ui/components/lr-masonry.js`):**

- `computeMasonryLayout(input: LyraMasonryLayoutInput): LyraMasonryLayoutResult` places every height
  of a dense array and stops at the 10,000th missing entry of a sparse one. Pass a plain object with own data
  fields: a class instance gives an empty layout, and a getter counts as unset.
- `normalizeMasonryColumns(value: unknown): LyraMasonryColumns`
- `normalizeMasonryPacking(value: unknown): LyraMasonryPacking`
- `resolveMasonryColumnCount(containerWidth: number, columns: LyraMasonryColumns, minColumnWidth: number, columnGap: number): number`
- `resolveMasonryColumnWidth(containerWidth: number, columnCount: number, columnGap: number): number`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-masonry.js';
  import '@aceshooting/lyra-ui/components/lr-card.js';
</script>

<lr-masonry min-column-width="240" label="Featured cards">
  <lr-card>Short note</lr-card>
  <lr-card>A taller card with more details and commentary.</lr-card>
  <lr-card>Medium summary</lr-card>
</lr-masonry>
```

---
