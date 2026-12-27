When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base`, `table`, `caption`, `head`, `header-cell`, `row`, `bar-cell` (flex wrapper of a
`barValue` cell's content and bar), `bar-value` (the cell's own content), `bar` (the decorative
`aria-hidden` bar track), `bar-fill` (the filled portion, sized by the value's share of the column
maximum), `row-limit` (localized
notice when the assigned row collection exceeds admission capacity), `cell`, `more-button`, `sort-icon`
(each sort indicator), `sort-icon-active` (the active chevron, rotated per `sortDir`),
`sort-icon-inactive` (the muted bidirectional indicator under `sort-indicators="all"`), `reveal-columns-button`
(shown when priority columns are hidden or when a narrow allocation is currently force-visible),
`foot` (the `<tfoot>`, only rendered when at least one
column defines `footer`), `footer-row`, `footer-cell`, `row-total-cell` (each body row's trailing
`<td>` holding `rowTotal(row)`, rendered only when `rowTotal` is set — the corresponding footer-row
cell, holding `grandTotal`, is a `footer-cell` instead, matching every other footer cell),
`group-footer` and `group-footer-cell` (a group's subtotal row and its cells, only with `groupFooter`),
`expand-toggle-cell`, `row-expand-toggle`,
`row-expand-icon`, `expanded-row`, `expanded-cell`, `filter-label`, `filter`, `filter-clear`
(clears the filter field, replacing the native search-cancel glyph the component resets; rendered
only while it has a value), `loading` (visible spinner wrapper in spinner mode; visually hidden
`aria-hidden` announcement mirror in skeleton mode, with no live role in either mode),
`skeleton` (each `<lr-skeleton shape="rect">` placeholder; rows reuse the ordinary
`row`/`cell`/`row-total-cell` parts and geometry. Example: `::part(skeleton) { --lr-skeleton-h: 2em; }`),
`pagination` (the pager host; re-exported as `pagination-summary`,
`pagination-controls`, `pagination-pages`, `pagination-page`, `pagination-page-current`,
`pagination-page-field`, `pagination-page-input`, `pagination-page-count`, `pagination-button`,
`pagination-page-size` while `pageSizeOptions` is non-empty), `cell-editor`,
`cell-content` (the block wrapper around a body cell's resting content, rendered only for a column
defining `cellPart(row)`, which also carries every name that callback returns), `cell-link` (the
real anchor around a body cell's resting content while the column's `href(row)` returns a safe URL), `cell-label` (the
visible column caption before a stacked cell's value while `stack` stacks rows), `group-row`, `group-cell`, and `resize-handle` (the focusable column
separator with an explicit finite ARIA maximum even without a CSS `maxWidth`). The built-in
`empty` `<lr-empty>` host exports `empty-base`, `empty-icon`, `empty-heading`, `empty-description`,
and `empty-actions`. The no-columns and no-rows branches place it directly in the shadow root;
`::part(base)` applies only to the filtered-empty branch. Filling the `empty` slot removes those
parts. While `error` is set, the built-in failed-load `error` host exports `error-base`,
`error-icon`, `error-heading`, `error-description`, and `error-actions`, which contains the
`retry-button`. With columns present, `error-row` and `error-cell` are the full-width body
`<tr>` and its spanning `<td>`, and the header, filter, and pager stay mounted. Without columns,
the error host and its inner parts render standalone.

- `scrollMode: 'self' | 'page' | 'auto' = 'self'` (attribute `scroll-mode`, reflected) — which element
  scrolls when the table overflows (a removed or unsupported value reads as `'self'`). `'self'` makes `[part="base"]` the scroll container, which is
  what pairs with `--lr-table-max-height` and makes the sticky header pin inside the table's own
  viewport. `'page'` hands scrolling back to the document. Needed because a scroll container clips
  **both** axes — CSS offers no way to scroll one and not the other — so an *uncapped* table that is
  still `overflow: auto` becomes a sticky containing block that never scrolls, and its header
  scrolls away with the page. With `'page'` the header's nearest scrollport is the page, so it pins
  there; the cost is that a table wider than its host overflows the page instead of scrolling
  inside itself. The opt-in `'auto'` mode resolves between those two behaviors from the rendered
  allocation: while content fits it uses page flow, and only while content actually overflows
  horizontally does `[part="base"]` become the contained scrollport. It re-evaluates when either
  the allocated width or the rendered table's intrinsic width changes, so the same table can flow
  with a desktop page and contain itself in a 320px panel. The default remains `'self'`. Named
  `scrollMode` rather than `scroll` because a `scroll` property would shadow `Element.prototype.scroll()`

**Themeable custom properties:** `--lr-table-row-height` is an optional minimum for header, body
and footer rows. It wins over `--lr-theme-table-row-height`, whose value follows density; the
24px and active density target floors still apply. Both are unset by default, so content and padding
continue to determine row height. Cell content can always grow a row beyond the minimum.
`--lr-table-row-min-height` is the shared theme-supplied minimum used when
`--lr-table-row-height` is unset; an explicit table-level `--lr-table-row-height` takes precedence.
`--lr-table-cell-color` (default `inherit`),
`--lr-table-cell-link-color` (default `var(--lr-color-brand)`) and
`--lr-table-cell-link-hover-color` — an anchor returned from a column's `cell(row)` renders inside
the component's shadow root, where page CSS cannot reach it and `::part()` cannot select past the
first compound selector to reach it either, so without these it computes to the UA default link
blue; set `revert` for the UA default. `--lr-table-cell-link-font-weight` (default `inherit`) and
`--lr-table-cell-link-text-decoration` (default `revert`, the UA underline; `none` removes it) restyle
that anchor at rest, and `--lr-table-cell-link-hover-font-weight` /
`--lr-table-cell-link-hover-text-decoration` (each falling back to its resting twin) restyle it on hover,
`:focus-visible` and press. The built-in `filterable` field takes `--lr-table-filter-height` (default
`var(--lr-input-control-min-height, auto)`, so it lines up with `lr-input`) and
`--lr-table-filter-font-size` (default `inherit`); `--lr-table-filter-wrap: wrap` with a
`--lr-table-filter-basis` (for example `12rem`) stacks the field under its label text once the row is too
narrow for both. The `caption` takes `--lr-table-caption-font-size`, `--lr-table-caption-font-weight`, `--lr-table-caption-color`,
`--lr-table-caption-text-align` (default `revert`: the UA centring; `start` aligns with the first column) and `--lr-table-caption-padding`. Set `--lr-table-caption-text-transform` and `--lr-table-caption-letter-spacing` for caption typography. Both default to `inherit`.
`--lr-table-reveal-columns-min-size` (default `0`) sets the minimum inline and block size of the
reveal-columns button for a larger touch target. `--lr-table-header-bg` fills header cells (the sorted header's `--lr-table-header-sorted-bg` still wins),
`--lr-table-header-border-color` colours the rule under the header apart from the body rules
(default `--lr-table-cell-border-color`), `--lr-table-group-bg` fills group headers, and
`--lr-table-group-footer-bg` fills subtotal cells (default transparent; a `sticky` column's
subtotal cell falls back to `--lr-table-surface` so cells scrolled under it stay hidden).
`--lr-table-group-footer-padding` overrides their padding shorthand in both tabular and stacked
layouts. Unset, subtotals follow `--lr-table-cell-padding-compact` with a tighter block inset when stacked.

`--lr-table-more-button-bg` / `--lr-table-reveal-columns-bg` set the resting fill of those two buttons
(default none). `--lr-table-more-button-hover-bg` and `--lr-table-reveal-columns-hover-bg` set their
individual hover fills, falling back to `--lr-table-control-hover-bg`. The chosen hover fill also
serves as the basis for the pressed fill unless `--lr-table-control-active-bg` is set. Use
`--lr-table-more-button-border` and `--lr-table-reveal-columns-border` for their
block-start rules (default `var(--lr-border-width-thin) solid var(--lr-color-border)`). `--lr-table-expanded-cell-bg` sets the detail
cell fill (default table surface), and `--lr-table-pagination-padding` pads the pagination footer
(default `0`). `--lr-table-cell-padding` (default `var(--lr-space-s)`) sets
the padding of a header cell, a body cell, and the row-total cell; `--lr-table-cell-padding-compact`
(default `var(--lr-space-xs) var(--lr-space-s)`) is the same hook for the group-header cell and the
footer cell, which default to a tighter block/inline shorthand rather than sharing the first token
outright — two hooks instead of one preserve that distinction. `--lr-table-font-size` (default
`inherit`) sets the `<table>` element's font size; the rest of the font shorthand (family,
weight, etc.) keeps inheriting from the host regardless of this override. `--lr-table-surface` (default `var(--lr-color-surface)`) is the one surface the frame, resting/striped rows, sticky header and sticky columns, expanded rows and footer all paint, so recolouring a raised panel needs one declaration; `--lr-table-radius` (default `var(--lr-radius-container)`) is the frame radius, and the frame clips painted content to it (`overflow: clip` while `scroll-mode="auto"` content fits, so no scroll container appears and the sticky header still pins to the page; `page` mode clips the same way while content fits and falls back to `overflow: visible` only when the table is wider than its host, so it still overflows the page). `--lr-table-max-height` (default `none`; controls the scrollable
body's `max-block-size`). `--lr-table-heat-tint-lo` (default `var(--lr-color-brand-quiet)`) and
`--lr-table-heat-tint-hi` (default `var(--lr-color-brand)`) — the `color-mix()` ramp endpoints
for heat-tint mode's per-cell background. Each heat cell chooses black or white text from the
relative luminance of its mixed tint. An explicit `cellStyle` color takes precedence.

`--lr-table-resize-min-width` (default `var(--lr-size-3rem)`) and
`--lr-table-resize-handle-opacity` (default `0.12`) control resizable-column behavior.
`--lr-table-resize-handle-hover-bg` (default
`var(--lr-color-brand)`), `--lr-table-resize-handle-hover-opacity` (defaulting to that
opacity), `--lr-table-resize-handle-active-bg` (defaulting to the hover background), and
`--lr-table-resize-handle-active-opacity` (defaulting to twice the hover opacity) independently
retune the rendered interaction states. These heat-tint/resize hooks are not redeclared on the component host: set them on
`lr-table` or on a theme ancestor, and a table-level value wins through the normal cascade.
State-scoped hooks below use inline `var()` fallbacks, so values on `lr-table` or an ancestor remain
effective. Shadow Parts cannot select an attribute after `::part()`.
`--lr-table-row-selected-bg` (default `var(--lr-color-brand-quiet)`) paints a selected row and its
own `sticky` cell when `aria-selected="true"`.
`--lr-table-row-stripe-bg` (default `transparent`) — the background of alternating body rows,
including each row's own `sticky` column cell. The
component marks the alternating rows itself; this does not affect group, expanded, hover, or selected rows. A
row's hover and pressed fills are themed through the public `--lr-table-row-hover-bg` (plus
`--lr-table-row-activation-bg` when `row-activation` is set) and `--lr-table-row-active-bg`
tokens; internally, the table propagates each row's resolved fill down to its `sticky` column
cells via a private custom property so sticky cells match every row state without needing a
separate sticky-cell token.
`--lr-table-header-sorted-bg` (default `var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface)))`) and `--lr-table-header-sorted-color` (default
`var(--lr-table-header-color, inherit)`) restyle the **currently-sorted** column's header cell (`[aria-sort]` other than `none`),
including a `sticky` column's own header cell. The opaque surface default prevents body rows from
showing through the sticky header while it scrolls.
Every header cell at rest reads `--lr-table-header-color` (default `inherit`),
`--lr-table-header-font-size` (default `inherit`) and `--lr-table-header-font-weight` (default
`var(--lr-font-weight-semibold)`). `--lr-table-cell-border-color` (default
`var(--lr-color-border-subtle)`) colors the rules between rows: the header cell's bottom rule, every
body, group, total, expansion and footer cell rule, and the seam beside a `sticky` column; the outer
frame keeps its own edge, drawn from `--lr-table-border` (a border shorthand, default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`; `none` drops the frame).
`--lr-table-cell-line-height` (default `inherit`) sets the line height of body cells only.
`--lr-table-header-text-transform` and `--lr-table-header-letter-spacing` control header casing and
tracking, both defaulting to `inherit`. `--lr-table-sort-icon-color` recolors both active and inactive
glyphs. Unset, the active glyph follows the header color and the inactive glyph is muted.
The `sort-icon` part styles only the indicator. Use `::part(sort-icon-inactive)` and
`::part(sort-icon-active)` to style the two indicator states without private selectors.
`--lr-table-sort-icon-vertical-align` (default `middle`) moves the icon against the label text, for
example `text-bottom` or `-0.125em`. Changing the icon's `display` (to `inline-flex`, say) does not
change its alignment; this token does.
`--lr-table-sticky-offset` (default `0`) is measured and written inline per column by the component
so multiple `sticky` columns stack instead of overlapping; it is a read-out, not a knob you set.
`--lr-table-sticky-header-offset` (default `0`) is the knob for the header row: the distance it pins
below the top edge of the page or outer scroller, such as an app shell's own sticky top bar
(`lr-table { --lr-table-sticky-header-offset: 53px; }` keeps the header clear of a 53px bar).
`--lr-table-sticky-footer-offset` (default `0`) is the same inset at the bottom edge for the sticky
`columns[].footer` row. Both apply under `scroll-mode="page"`, and under `"auto"` while the table
keeps page flow; a table that scrolls itself (`"self"`, or `"auto"` containing overflow) pins at its
own scrollport's edge, which nothing outside can cover, so both are ignored there.
The pinned header row and footer row stack above body content that scrolls underneath them, including
sticky columns and positioned cell content at `--lr-layer-content`, so neither paints over the header
nor takes its clicks. They stay in the content tier, below an `lr-page`'s sticky bars
(`--lr-layer-sticky`) and every overlay layer.
`--lr-table-heat-t` is likewise component-written (each `[data-heat]` cell's position on the ramp).
`[part="base"]`, the table's own scroll container, also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks (defaults `auto`/`auto`/`auto`) — set any of them on `:root` or any ancestor for one
declaration to retheme every internal scroll container in the library, including
`lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-code-block`, and `lr-code-editor`.

**Optional peer deps:** none.

```html
<lr-table
  id="t"
  sort-key="name"
  sort-dir="asc"
  aria-label="Items"
></lr-table>
<script type="module">
  const t = document.getElementById("t");
  t.columns = [
    { key: "name", label: "Name", sortable: true, cell: (r) => r.name },
    // sortValue keeps the numeric column comparing as numbers, not as strings.
    {
      key: "value",
      label: "Value",
      align: "end",
      sortable: true,
      sortValue: (r) => r.value,
      cell: (r) => r.value,
    },
  ];
  t.rows = [
    { name: "Alpha", value: 1 },
    { name: "Beta", value: 2 },
  ];
  t.rowKey = (r) => r.name;
  t.addEventListener("lr-sort-request", (e) => {
    console.log("sort proposed", e.detail.sortKey, e.detail.sortDir);
    // Call e.preventDefault() here to veto the transaction.
  });
  t.addEventListener("lr-sort", (e) =>
    console.log("sort committed", e.detail.sortKey, e.detail.sortDir)
  );
  t.addEventListener("lr-row-activate", (e) =>
    console.log("activated", e.detail.row)
  );
</script>
```

**Known gotchas:**

- Sorting toggles `asc`/`desc`; consumers own any third, unsorted state. Veto `lr-sort-request`
  to prevent state change and commit.
- `sortValue`/`cell` use column identity. In-place mutation (`t.columns[0].sortValue = …`)
  neither renders nor re-sorts; assign a new `columns` array.
- Single/multiple selection both use `selectedRowKeys`. No checkbox column is synthesized;
  implement bulk selection through `headerCell()`/`cell()`.
- Host `aria-label` (or native `ariaLabel`) names the internal `<table role="grid">`. An explicitly empty string suppresses the name. Whitespace-only values fall back to the caption. `caption: string = ''` supplies an
  optional `<caption>` (`caption` part), visible unless `caption-display="hidden"`; without a host
  label it also names the grid through `aria-labelledby`.
  Without either name, first render issues one development-only `console.warn`; production and
  unknown/unbundled runtimes stay silent.
- `revealColumnsLabel`/`columnsHideLabel` only label `[part='reveal-columns-button']`, which
  requires a `priority` column. Setting either without one is inert and issues the same one-time,
  development-only warning; production and unknown/unbundled runtimes stay silent.
- Headers and body rows each have one roving `tabindex="0"`. Left/Right/Home/End navigate headers;
  Up/Down/Home/End navigate rows. Down enters the body from a header; Up from the first row
  returns to the header. Enter/Space sort or activate. Priority-hidden columns are skipped.
- Set `row-activation` (`rowActivation: boolean = false`, reflected) when the application handles
  `lr-row-activate` to open or act on a record. Data rows gain a pointer cursor, advertise Enter
  and Space through `aria-keyshortcuts`, and keep their row semantics in the grid. Set
  `--lr-table-row-activation-bg` to theme the hover and keyboard-focus fill, which falls back
  to `--lr-table-row-hover-bg`. The option adds these affordances to the existing activation
  and selection behavior.
- `cell()` controls retain their actions. Delegated clicks/Enter/Space inspect the composed path
  for buttons, links, inputs, selects, textareas, summaries, media with controls, editable content,
  non-negative `tabindex`, or roles `button`, `checkbox`, `combobox`, `listbox`, `menu`, `menuitem`,
  `option`, `radio`, `separator`, `slider`, `spinbutton`, `switch`, `tab`, `textbox`.
  Open-shadow controls expose these semantics. Passive custom elements (formatters/badges) remain
  row activation surfaces; a hyphenated tag alone is not an exemption. Closed-shadow controls can
  opt out with `data-table-interactive` on their visible host.
- Fixed layout (explicit or resolved from `'auto'`) uses the first row, including headers, to
  determine widths when none are declared. Revealing priority columns through
  `[part='reveal-columns-button']` can therefore resize every column. Fixed layout ignores
  `columns[].minWidth`/`maxWidth` (auto layout honours `minWidth` via the header cell); declare `width` for a specific size.
- Skeletons cannot stabilize content-sized columns: default `table-layout: auto` placeholders
  lack intrinsic width, so arriving data re-measures columns as any data change can. Declare
  `columns[].width` or `layout="fixed"` for identical loading/loaded widths. Initial declarative
  loading is silent; each later transition into either loading appearance, including repeated
  cycles, appends localized loading text to the shared light-DOM polite sink. `base` exposes
  `aria-busy`; `loading` is an `aria-hidden` mirror, not a live region. Placeholders disable their
  own `<lr-skeleton>` announcements to avoid one announcement per row.
- `cellTitle` returning `''`/`undefined` omits `title`, preserving ancestor tooltips; inline editing
  also suppresses it. Some screen readers replace the cell's accessible name with `<td title>`
  rather than supplementing its content (also a caveat of `lr-stat`'s `exactValue`). Use it only
  to expand visible information, never as the sole source of information.
- To replace a persistent editor with an externally authoritative value, re-key its row (`rowKey`)
  or use transient `editTrigger: 'double-click'`. Otherwise text/number editors retain dirty
  drafts, while persistent selects re-apply refreshed selections (see `editTrigger`).

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---
