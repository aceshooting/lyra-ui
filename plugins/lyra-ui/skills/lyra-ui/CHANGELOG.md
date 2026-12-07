# Changelog

## 35.4.0

### Minor Changes

- d6e3a73: Document viewers accept local file bytes. `lr-document-viewer` can display its MIME renderer inline and forward a PDF.js worker URL. PDF viewers emit a diagnostic when PDF.js reports a missing worker source.

  The reviewed gzip limits account for local byte validation and delivery, inline document rendering, and PDF worker configuration and diagnostics. The layout bundle includes the preview through the drilldown panel’s existing lazy import. The media bundle and package root already use the document renderer registry. Each exceeded JavaScript limit uses its measured size rounded up to a 64-byte boundary. The UI archive measures 7.15 MB compressed and 28.01 MB unpacked across 3,431 files, including the local byte transport and its API references.

  The CDN archive includes one additional code-split JavaScript chunk. Its reviewed inventory is 2,780 files.

  The installed all.js consumer bundle measures 6,457,374 raw bytes across 13 emitted files. Its reviewed ceiling uses the next 64-byte boundary.

### Patch Changes

- fbb8145: Single-select comboboxes show the placeholder for an empty value until a matching empty-valued option is available. Required validation and unknown-option presentation now follow the same selection state.

  The shared selection state adds 161 gzip bytes to the standalone combobox bundle and 160 gzip bytes to its initial route. The combobox and the direct entries that include it use measured ceilings rounded up to 64-byte boundaries.

  The UI package estimate is 28,040,311 unpacked bytes and the CDN archive is 66,246,355 unpacked bytes. Their reviewed unpacked-size ceilings use 64-byte boundaries.

  The installed all.js consumer bundle adds 668 raw bytes across the same 13 emitted files. Its 6,458,042-byte measurement rounds up to a 6,458,048-byte ceiling.
- d6e3a73: Pagination now sizes to its summary and controls in shrink-to-fit layouts. Controls wrap when the available width runs out.

  In the Chromium quick benchmark, median time to filter 10,000 rows rose from 30.9 ms on 35.3.1 to 47.1 ms. A comparison that alternated only the pagination styles measured medians of 47.3 ms with the old styles and 48.1 ms with the new styles across 60 samples each. Both versions performed one layout and one style recalculation per instrumented sample. Table sorting and the 1,000-option select also had slower individual updates in the quick benchmark, while their median update times remained stable.

  On the refreshed candidate, median total time to filter 10,000 rows was 46.8 ms versus 46.9 ms on 35.3.1. The slowest of seven table-filter updates took 26.4 ms versus 21.3 ms, and the slowest document-library no-op settle took 2.7 ms versus 0.7 ms. The median for each phase changed by less than 0.5 ms.

## 35.3.1

### Patch Changes

- 9e68a47: Closed tooltips, popovers and dropdowns now defer reading their computed text direction until they open. This avoids forcing layout during their first render while preserving logical placement when the page direction changes.

  The CDN autoloader, conversation, layout and two Gen bundles each needed one additional 64-byte gzip increment. The installed core bundle grew 72 raw bytes with the deferred check. The unpacked UI and IDE limits account for the release notes.

  In the quick Chromium comparison with 35.3.0, the 10,000-row table's median no-op paint and total time each rose 2.6 ms. The 5,000-item ingestion queue's p95 update rose 3.0 ms and the 1,000-point chart's p95 settle rose 4.5 ms. All three standalone bundles had identical hashes across the comparison. The timings include browser scheduling, and these fixtures use no anchored overlays.

## 35.3.0

### Minor Changes

- 4feeeab: `lr-style-panel`'s launcher accent popover now fits every gemstone on one row instead of wrapping the nine built-in accents 6 + 3 under the 20rem popover default; `--lr-style-panel-accent-max-inline-size` caps it. `lr-map`'s open compact attribution toggle now rests transparent like the zoom and geolocate controls beside it, and its hover and press fills match those controls; set `--lr-map-attribution-toggle-open-bg` to restore a fill. `--lr-map-control-pressed-bg` no longer paints the open attribution toggle. An explicit `--lr-map-control-size` now sets the exact size of every native map control, also below the `--lr-icon-button-size` floor, so geolocate matches the zoom group. `lr-style-panel`'s launcher layout now orders its controls language, mode, accent, design (most-consulted first), and the design launcher uses the new built-in `palette` glyph, so it no longer reads as a second settings button beside an application's settings control.

## 35.2.0

### Minor Changes

- d0058f0: `lr-callout` and `lr-alert` gain an `actions` slot (parts `body`, `actions`; tokens `--lr-callout-actions-gap`, `--lr-callout-actions-message-min-size`, `--lr-alert-actions-gap`, `--lr-alert-actions-message-min-size`) laid out at the inline end of the message and wrapping below it when narrow.
- 59c7196: `lr-card` `filled` and `filled-outlined` re-scope `--lr-color-text-quiet` for their tinted ground (new `--lr-card-filled-quiet-text-mix`, default `40%`), so quiet text keeps AA contrast in every look, light and dark.
- 3b90539: `lr-context-meter` gains `--lr-context-meter-legend-item-padding`, `-radius`, `-selected-bg` and `-selected-color` for pill-style legend filters.
- 04def7a: `lr-help` forwards `top-layer` to its `lr-popover`, and accepts a custom trigger glyph through the `icon` and `library` properties or an `icon` slot. The default "?" glyph and the localized accessible name are unchanged.
- e92e1ef: Form controls that project a host `aria-describedby` onto their inner control (`lr-input`, `lr-number-input`, `lr-textarea`, `lr-select`, `lr-combobox` and the others sharing that layer) now also forward host `ariaDescribedByElements` where the browser supports ARIA element reflection, so a description in an enclosing tree an IDREF cannot reach applies ahead of the control's own hint and error. Without element reflection the hint and error descriptions are unchanged.
- 017f62b: `lr-icon` adds built-in `expand`, `collapse` and `external-link` glyphs; `external-link` mirrors itself under right-to-left unless `flip` is set.
- 58b8992: `lr-lite-chart` holds long histories while `zoomable` or `with-overview`: `labels` and each series admit up to 200,000 entries (1,000,000 values across series) instead of 10,000, and `appendData()` uses the same bound. Wherever a bound still applies, `follow-latest` or `time-axis` keeps the newest entries, and the `limit` notice says which end was dropped (new keys `liteChartInputLimitFirst`, `liteChartInputLimitLast`; an existing `chartInputLimit` override still shows for either end until the new key is overridden too). Labels and every series drop the same leading categories, so they stay aligned. A sampled window of a chart that can zoom shows the quiet, unannounced hint `liteChartZoomSampled` instead of the sampling warning. The `reset-zoom-button` moves to a row reserved above the plot so it never covers marks, and a narrow overview window keeps its two handles and its body separately grabbable.
- 1a523f3: `lr-lite-chart` adds opt-in `zoomable` x zoom for bar and line category axes, with no peer dependency: drag across the plot (touch drags horizontally) or extend a selection with Shift+arrows from a focused mark and press Enter, then restore with double-click, Escape, the `reset-zoom-button` part or `resetZoom()`. The controllable `xRange` property holds the window in original category indexes, and the cancelable `lr-zoom` event reports `{ zoomed, range? }` like `lr-chart`'s category zoom. Marks, axes, bands and the generated data table follow the window, the new `zoom-range` part states it, and zoom changes are announced. The selection band is themed by `--lr-lite-chart-zoom-selection-fill` and `--lr-lite-chart-zoom-selection-border-color`.
- bbf51aa: `lr-lite-chart` zoom works as a host range control: Shift+drag pans a zoomed window, the arrows and Home/End at the first or last rendered mark pan it, and `-`/`+` widen or narrow it, each through the cancelable `lr-zoom`. The new `defaultWindow` property (`{ last: n }` or a `{ startIndex, endIndex }` range) is the resting window that `xRange = null`, `resetZoom()`, double-click and Escape return to; `follow-latest` slides a window ending on the newest category along with `appendData()` or longer data; and `appendData()` keeps a window on its categories when it drops old ones. `with-overview` adds a strip under the plot with a whole-range sparkline and keyboard-operable start, window and end sliders (`role="slider"`, category value text, localized names `liteChartOverviewStart`, `liteChartOverviewEnd` and `liteChartOverviewWindow`), parts `overview`, `overview-track`, `overview-line`, `overview-window`, `overview-handle`, `overview-handle-start`, `overview-handle-end`, and tokens `--lr-lite-chart-overview-window-fill`, `--lr-lite-chart-overview-window-border-color` and `--lr-lite-chart-overview-line-color`.
- d10fc0d: New tree-shakable `@aceshooting/lyra-ui/locale-names.js` with `localeNativeName()`, `localeEnglishName()` and `localeDefaultRegion()`, answering fixed ICU-derived names and regions for the shipped locales without loading any catalog.
- 54f4541: `locales.json` entries now carry a fixed `nativeName`, `englishName` and `defaultRegion` (pseudo-locales excepted), and `lr-locale-picker` falls back to the pinned endonym when the running browser's `Intl.DisplayNames` has no name for a tag.
- b2dc9de: `lr-poll-status` gains `pause-when-hidden`, which suspends the countdown and automatic `lr-poll-due` while the document is hidden and polls immediately on return when overdue.
- 0eb3f92: `lr-stat` and `lr-lite-chart` gain a `loading` boolean that renders a size-stable, decorative skeleton in place of the value / plot, sets `aria-busy="true"` and respects reduced motion (`--lr-stat-skeleton-width`, parts `value-skeleton` and `loading`). `lr-card` is not covered yet.
- dba3c2c: `lr-style-panel` forgets a failed optional-sheet pick once the user picks that axis again, including re-picking the current choice with a click, Enter or Space, so a later `retry()` no longer overrides the newest choice. The new `discardFailed(axis?)` method forgets failed picks on demand, and the new `lr-style-error-clear` event (`detail: { axes }`) tells the host which axes' error and Retry UI to remove. Re-picking the current choice always emits it for that axis, even when the failure belongs to the host, so a host that keeps its own retry can drop it. A custom accent write now also counts as a newer accent pick.
- ba35a12: `lr-style-panel` reports a failed optional-sheet pick with a new `lr-style-error` event (`detail: { axis, value, error }`) and gains `retry(axis?)`, so a host no longer intercepts the internal controls to build its own retry map.
- ba35a12: `lr-style-panel` gains `focus()` (first enabled control, waiting for the first render), and overlays (`lr-popover` and friends) retry an `[autofocus]` custom element whose controls render after the first pass, so a keyboard-opened popover reaches a style panel's controls.
- a1a3220: Three styling hooks replace `::part()` overrides: `--lr-dialog-heading-color` on `lr-dialog`, `--lr-breadcrumb-current-font-weight` on `lr-breadcrumb-item`, and a `label-wrap` attribute on `lr-bar-list` that wraps long labels at any width. Defaults are unchanged.
- 017f62b: `lr-tab-group` adds `--lr-tab-group-body-overflow` (default `auto`) so a host can drop the body scrollbar that sub-pixel rounding shows at some zoom levels, without a `::part(body)` override.
- b15df2e: `lr-table` honours `columns[].minWidth` in auto layout (through the header cell) and, for `editType: 'select'` columns, reserves room for the widest `editOptions` label with a hidden inert sizer so editing does not clip or shift the layout; `columns[].reserveEditWidth: false` opts out.
- 1a48074: `lr-table` columns gain `barValue(row)`, an inline data bar after the cell content sized by the value's share of the column maximum (decorative, RTL-aware, forced-colors safe; parts `bar-cell`, `bar-value`, `bar`, `bar-fill`; tokens `--lr-table-bar-color`, `--lr-table-bar-track-color`, `--lr-table-bar-thickness`, `--lr-table-bar-radius`, `--lr-table-bar-min-inline-size`).
- b15df2e: `lr-table` cell editors are contained to their cell (`max-inline-size: 100%`, ellipsized select label) and gain a `--lr-table-cell-editor-radius` token.
- ba35a12: The theme runtime adds `getLyraStyleFallbacks()` (axes whose optional sheet failed at startup, with requested and applied values), `retryLyraStyle(axis?)` and a window `lr-style-fallback` event, replacing hosts' comparison of `getLyraStyle()` with the document attributes.
- 87c5049: `lr-widget` and `lr-card` gain a `label-end` slot for a help icon or badge right after the title, outside the truncated label (parts `label-row` and `label-end` on the widget, `label-end` on the card; tokens `--lr-widget-label-end-gap`, `--lr-card-label-end-gap`).
- e89ac0c: `lr-widget` records the document and every scrolling ancestor's position when it enters fullscreen and restores them (instantly) when it exits, so a page that reflows behind the top layer no longer strands the reader.

### Patch Changes

- e2cc505: `lr-callout` and `lr-alert` centre a one-line message and the leading icon on slotted `actions` whether or not the host is `closable`; a wrapped message stays top-aligned and narrow surfaces still wrap the actions below the message.
- 732ee6c: `lyra-ui check-tokens` accepts every public input a design token reads, so the documented subtree lever `--lr-icon-button-size-scope` is no longer reported as an unknown token.
- d4c87b3: `lr-help`: the `components/lr-help.js` entry now registers `<lr-icon>`, so a named `icon` such as `icon="calendar"` renders in the trigger when `lr-help` is the only imported component instead of leaving an empty button. A name that resolves in no icon library still keeps the "?" glyph, and a development build warns once per name.
- f7ab6b8: `lr-help` keeps the default "?" glyph when its `icon` names no glyph in any library (development builds warn) instead of rendering an empty button, and the documented example now uses the built-in `calendar` glyph.
- b305f77: `lr-icon` documents which built-in glyphs mirror themselves under right-to-left (`external-link` only; the chevrons do not) and derives its styling rule from one shared list, with a test that renders every built-in glyph in a right-to-left context.
- ae2c5a2: `lr-input` documentation now states that a native commit (`change`, Enter or blur) flushes a pending `debounce`, while each on-screen keypad tap feeds the debounce like a keystroke and settles after it even though the tap fires `change`. Behavior is unchanged.
- 7ae54d4: `lr-knowledge-graph-explorer` clears a blank `selectedNodeId` before rendering instead of in `updated()`, so it no longer triggers a second render and Lit's change-in-update warning.
- b87ae69: `lr-style-panel` in `layout="launcher"` sizes its built-in accent and light/dark glyphs with an inherited `--lr-icon-size` (default `1em`, unchanged), and documents that the `--lr-icon-button-*` colour, border and radius tokens set on the host reach the launcher buttons.

## 35.1.0

### Minor Changes

- d3a5154: `lr-app-rail` adds `placement="end"` for a rail docked after the content, such as an inspector or assistant column: its mobile overlay anchors at and slides in from the inline-end edge, and its edge border, resize handle, auto-hide peek and collapse chevron face the content, mirrored under RTL. A new `toggle-icon` slot replaces the closed mobile toggle's menu glyph, and `--lr-app-rail-mobile-max-inline-size` (default `85vw`) lifts the mobile panel's width cap, so the overlay can fill the screen.
- d6ded27: `lr-details` gains `lazy`: the panel body is not rendered until the panel first opens, then stays rendered. Nested lazy disclosures defer independently, so heavy collapsible content needs no opened-state bookkeeping or `lr-show` target guard.
- 465844e: `lr-help` accepts `trigger`, `show-delay`, `hide-delay`, `hover-bridge` and `group`, forwarded to its popover, so an explanation beside a heading can open on hover as well as keyboard focus and click, stay reachable while the pointer moves onto it, and close its siblings in the same group. The default stays `click focus`.
- 6a8ab74: New `lr-histogram-core` (`@aceshooting/lyra-ui/components/lr-histogram-core.js`) is a builtin-only histogram for pages that never need the Chart.js canvas. It bins `values`, `samples`, `binEdges` and prepared `distribution` inputs exactly like `lr-histogram renderer="builtin"` (same labels, `binLabelFormatter`, `zones`, `categoryColors`, limit summary, data table, legend, `lr-datum-activate` intervals, `--fill-color-N` hooks, localization and RTL), and always renders through `lr-lite-chart`. Its module graph omits the Chart.js chart wrapper that `lr-histogram` carries even in builtin mode, so a page importing only this entry ships substantially less JavaScript. `lr-histogram` is unchanged.
- 2241c9a: `lr-histogram` adds `without-limit-summary` to visually hide the `limit` notice without a `::part()` rule. The Chart.js renderer removes the notice because its accessible description keeps the summary; the builtin renderer keeps it for assistive technology only. `binLabelFormatter` now also receives the zero-based bin index as a fourth argument.
- c83b7c1: `lr-input` gains `keypad`: an on-screen digit pad for touch entry in text-like fields, such as identifiers that mix letters from the device keyboard with digits. Keys insert at the caret, backspace deletes before it, `maxlength`, disabled and read-only are respected, and each key emits `input`, `lr-input`, `change` and `lr-change` like a stepper click. `lr-number-input`'s keypad shares the same keys and styling.
- 5aaabdc: `lr-lite-chart` adds a `seriesColors` property of `[seriesId, color]` pairs that colors prepared
  series by ID, accepting any CSS color including `var()` and `color-mix()`. Unlisted series keep the
  eight-color palette, which cycles from the ninth series onward.
- 5aaabdc: `lr-lite-chart` adds an opt-in `time-zone` attribute (an IANA zone name or `local`) so `time-axis`
  ticks fall on that zone's hour, day and month boundaries, including across daylight-saving changes,
  and tick labels and the default time readout are formatted in that zone. Unset keeps UTC.
- 7d6c641: `lr-map` and `lr-map-anchor` gain `--lr-map-anchor-color`, `--lr-map-anchor-z-index`, `--lr-map-anchor-overflow`, `--lr-map-anchor-close-inline-size`, `--lr-map-anchor-close-block-size` and `--lr-map-anchor-close-z-index`. Hiding the scale ruler with `--lr-map-scale-bar-display: none` no longer leaves empty block-end room in the scale control.
- 042109c: `lr-number-input` adds `decimal-separator="any"`, an opt-in ungrouped entry mode that accepts exactly one comma or one period as the decimal separator in every locale, so `12,34` and `12.34` both give `12.34` in English and in French. Mixed or repeated separators and group separators report `badInput`; `value`, the submitted value and range/step validity stay canonical, and the field shows its value ungrouped with the locale's decimal symbol. The default `'locale'` keeps locale-strict parsing.
- 7abecae: `lr-period-picker` adds `--lr-period-picker-trigger-font-size`, `--lr-period-picker-trigger-font-weight`, `--lr-period-picker-control-min-block-size` (trigger and previous/next buttons, never below the hit-area minimum), `--lr-period-picker-label-white-space` and `--lr-period-picker-label-line-height`, so compact toolbars can re-type the trigger and wrap long labels without `::part()` rules. Defaults are unchanged.
- f6453a8: `lr-scatter-chart` can color points by a third numeric variable. Give points a `colorValue`, then
  set `color-scale="sequential"` or `"diverging"`. Points are painted from the live
  `--lr-color-chart-sequential-*` or `--lr-color-chart-diverging-*` tokens. The domain is automatic
  or explicit (`color-min`, `color-max`), with an optional `color-midpoint` and `color-steps`
  quantisation. A labelled color bar is rendered below the plot. It is accessible, locale-formatted
  and mirrored in right-to-left layouts.

  The color value also appears in the tooltip, data table, keyboard announcement and CSV export,
  formatted through `formatter` with `statistic: 'color'`.

  New `selectedPoints` and `pinnedPoints` properties draw persistent solid and dashed rings around
  points by `id`. The ring colors and widths are tokens. The data table and keyboard announcement
  name each point's state.
- 8a64320: `lr-segmented` items accept optional `ariaLabel`, `lang` and `title` fields. `ariaLabel` gives a segment an accessible name other than its visible `label` (a short "FR", or an icon-only presentation), `lang` sets the language of that name on the segment so assistive technology pronounces "Français" in French, and `title` adds a native tooltip. Unset, items render exactly as before.
- 93a1dbd: `lr-split-panel` gains an opt-in stacked mode: below `stack-breakpoint` (measured on the component's own inline size, or the viewport with `stack-breakpoint-basis="viewport"`) the panes stack at their natural block size and the divider leaves layout, the tab order and the accessibility tree. The read-only `stacked` property, the `stacked` attribute and `:state(stacked)` report the layout, and `lr-split-panel-stack-change` announces each crossing. A new `--lr-split-panel-panel-overflow` token sets the panes' overflow.
- 7d6c641: The testing entry's `typeIntoControl` now accepts `lr-date-time-input` (`"YYYY-MM-DDTHH:mm"` or `""`), and the new `typeIntoSearch` types into the native search field of `lr-command-palette` and searchable lists such as `lr-thread-list`.
- d4766ec: `themeColorMeta` accepts `{ token: '--my-page-bg' }` in `startLyraStyle()`, `setLyraStyle()`, `createLyraThemeBootstrap()` and `lyraThemeBootstrapPlugin()` to colour the browser chrome from a custom property other than `--lr-color-surface`, in light and dark, falling back to the surface while it is unset. `lr-description-list` items accept a decorative `icon` or `swatch` lead, with `icon-library`, `lead` and `swatch` parts and `--lr-description-list-lead-gap` / `--lr-description-list-swatch-size` tokens.

### Patch Changes

- d018896: `lyra-ui check-tokens` accepts every documented `--lr-theme-*` input, including the ones only looks and option presets set (such as `--lr-theme-border-radius-container` and `--lr-theme-form-control-radius`), and the custom properties declared by installed companion packages such as `@aceshooting/lyra-gen` and `@aceshooting/lyra-docs`.
- 233d4a1: An empty required `lr-input`, `lr-number-input` or `lr-native-time-input` inside a `<fieldset>` that starts disabled now reports `valueMissing` as soon as the fieldset is enabled, so the enclosing form fails `checkValidity()` before any edit, as a native required input does. Every form-associated control now recomputes its validity once more after the render that follows a fieldset enabling or disabling it.
- 2241c9a: `lr-histogram` no longer doubles the sentence boundary between the distribution summary and the observed sample range (for example "invalid samples.. Observed"), in the visible `limit` notice and the accessible description, in every locale. The observed range now uses the number precision of the narrowest bin label instead of up to three fraction digits.

  `lr-histogram renderer="builtin"` now honors the documented `--fill-color-1` through `--fill-color-6` hooks for its bars and legend swatches, falling back to `--lr-chart-color-N` as before.
- 29d5b06: `lr-lite-chart` no longer thins its generated data table and data list to the plot's pixel width:
  they are bounded by `maxRecords` alone, so narrow screens keep every row and a resize no longer
  changes the accessible row set. Legend `formatter` totals sum the whole series instead of the
  plotted sample.
- 29d5b06: `lr-lite-chart` reserves rows above the plot for labelled category (`axis: 'x'`) annotations, so a
  reference label no longer paints over the tallest bar, and labels that would collide move to
  another row or share their row's width. Close value-axis annotation labels sit side by side
  instead of overlapping. On bar charts a category range now covers whole categories, so a
  one-category range is visible, and in a sampled `layout="scroll"` chart a category annotation
  between sampled rows sits between its neighbours instead of at the plot edge.
- 29d5b06: `lr-lite-chart` `appendData()` keeps index-based properties on their categories when the rolling
  window drops old ones: numeric `selectedIndices`, `missingCategories` and `categoryBands`
  endpoints and category annotations shift with the data, and entries left outside the window are
  removed.
- 29d5b06: `lr-lite-chart` with `scale="logarithmic"` (and the built-in `lr-histogram` renderer) starts the
  value axis at the power of ten below the smallest positive value, so that value keeps a visible
  height and the bottom tick is a round decade. A histogram bin with a count of 1 no longer looks
  like an empty bin.
- 29d5b06: `lr-lite-chart` accepts prepared data whose series fit `maxRecords` even when their uneven sample
  counts would exceed 1,000 rows-by-series table cells, instead of rejecting the whole chart. Its
  accessible list already names each admitted observation. `lr-chart` keeps the table-cell ceiling.
- 29d5b06: `lr-lite-chart` arrow keys follow the painted order under RTL. Category plots are not mirrored,
  so ArrowRight now moves to the mark on the right in both directions; prepared ordered series,
  which do mirror, and pie or doughnut slices keep ArrowLeft as the next mark.
- 29d5b06: `lr-lite-chart` measures value-axis tick labels with the resolved tick font. `value-axis-gutter="auto"`
  sizes from those measurements instead of a fixed per-character estimate, and the unset gutter keeps
  its 36px default but widens just enough when a tick label would otherwise be clipped.
- 8194bff: `lr-map` no longer replaces a loaded map with the initialization fallback when the engine reports an error while a new basemap loads. A failed sprite, glyph or tile lets the new style load and restore as usual; a style that cannot load rejects `whenStyleReady()` with `MapReadinessError` but keeps the map, its camera, markers, drawing and anchors, shows a localized `configuration-error` banner, and recovers on the next `mapStyle` assignment. An error before the first style loads still shows the initialization fallback.

  `lr-map` marker popups now open clear of their pin and its selection and focus rings on every side, instead of covering the pin with a fixed 12px offset.

  `lr-map-anchor` with `arrow` now stands off by the resolved arrow height, so a larger `--lr-map-anchor-arrow-size` or root font size no longer pushes the arrow tip past its coordinate. A failed anchor runtime import now logs a development warning and retries when the map reconnects, and `anchorAvoid` re-measures when an ancestor of an obstacle hides or shows it.
- 51904de: `lr-pdf-viewer` `goToPage()` no longer resolves `false` for a navigation that succeeds slowly: the wait for the target page now extends while the list keeps scrolling (500 ms without progress, 10 s overall), so a long smooth scroll through a large document resolves `true`.
- 348e435: `lr-period-picker` now opens every granularity on the period holding the current period's reported end. Under `to-date` (or a `max` cutoff), switching a year to date to Custom range starts from 1 January to the cutoff, clamped to `min`/`max`, so Apply is available as shown instead of starting at the calendar year's end; Monthly, Weekly and Daily open on the month, week and day holding the cutoff.
- 3e7f772: The styles guide now states that `theme.css` without style attributes renders the Shadcn look, Glass surface and Emerald accent, and names its exact lean equivalent: `theme-core.css` with `looks/shadcn.css`, `surfaces/glass.css` and `accents.css`, selected by `data-lr-look="shadcn" data-lr-surface="glass" data-lr-accent="emerald"`.
- ff28a21: `lr-tooltip` fixes three interaction and layout defects. The bubble now resets `white-space`, so its content wraps inside the maximum inline size even when the trigger sits in a `nowrap` context such as a table header. With both `hover` and `click` in `trigger`, one touch tap opens the tooltip once and keeps it open, instead of the tap's click closing what its compatibility hover had just opened when `show-delay` is `0`; a second tap still closes it. A pointer that moves from the trigger onto the bubble within the hide delay now keeps a plain-text hover tooltip open while it rests there, as it already did for actionable content; leaving both the trigger and the bubble, or pressing Escape, closes it.

## 35.0.0

### Major Changes

- d5c61d0: The default light categorical chart palette now alternates lighter and darker colors so adjacent series are easier to distinguish. Applications that associate a series with its previous color can set the series color explicitly or restore the eight light-mode `--lr-theme-color-chart-1` through `--lr-theme-color-chart-8` values in order: `#0e006e`, `#4d011a`, `#862002`, `#503983`, `#315fdd`, `#935e7c`, `#de6906`, and `#8f81d3`.

  Canvas chart hover outlines now inherit `--lr-theme-scroll-region-hover-outline-color` and `--lr-theme-scroll-region-hover-outline-width` when configured. To keep the earlier outline independently of scroll-region styling, set `--lr-chart-canvas-hover-outline-color: var(--lr-chart-grid-color, var(--lr-color-border))` and `--lr-chart-canvas-hover-outline-width: var(--lr-border-width-thin)` on the chart.
- e0691d4: Omit blank metadata and leading space when `lr-thread-list` row renderers return empty text, templates or mapped lists. Add `--lr-message-actions-gap` to theme message toolbar spacing.

  The `renderMeta` callback can now return a string, Lit's `nothing`, or a nullish value alongside a `TemplateResult`. Applications that invoke the callback directly can pass its result to a Lit child expression, or narrow it before accessing template-specific properties.
- 59bf1f0: Format exact decimal strings and bigint values with `lr-format-number`. Set `minor-units` on the element or pass `minorUnits` to `formatNumber` to format integer amounts in major units.

  The element’s `value` getter can return a string or bigint. Narrow its type before performing number-only operations.
- 59bf1f0: Restore a shared style profile from a cookie before first paint, use application-owned storage at runtime, and bundle local adapter scripts before or after the Vite theme bootstrap.

  If you share an options object between `startLyraStyle()` and `createLyraThemeBootstrap()`, declare it with `satisfies LyraStyleStartOptions` to preserve its inferred storage type. The runtime accepts a storage adapter with methods. The serialized bootstrap accepts cookie settings and uses local storage when the storage option is omitted.

### Minor Changes

- e0691d4: Support docked filter and inspector controls with `lr-app-rail content-only`. Align columns across trace, claim, comparison and notebook rows. Preserve native dialog positioning with solid and glass surface chrome, and document shadow-root layout utilities.
- e0691d4: Add block padding for wrapped badges and tags. Allow applications to set the default form-control text size across fields and buttons with one theme input.
- d3fceee: Add `monthContent` to `lr-calendar` for a summary under each year-view month heading, announced as that heading's description, and `without-header` to remove the calendar's own title and navigation when an application renders its own header.
- e0691d4: Display twelve compact, locale-aware months with `lr-calendar view="year"`. The overview supports daily content and styling, one roving date tab stop, month drill-down and a shared legend.
- e0691d4: Forward modified clicks and middle clicks from linked card content to its anchor. Add `choropleth.noData.strokeWidth` to draw missing-value polygon outlines independently of the map fill opacity.
- d3fceee: Set `fitAxes: false` on a chart series to keep a fitted curve, confidence band or reference marker out of automatic linear axis bounds. The series still paints, clipped to the plot area, while the axes fit the remaining visible series; explicit `min`/`max` still win.
- 59bf1f0: Choose horizontal, vertical or two-axis chart zoom with `zoom-axis`. Set `zoomLimits` to constrain gestures in original axis units, including spatial chart coordinates.
- e0691d4: Run `lyra-ui check-tokens` on an application directory or quoted glob to find unknown Lyra CSS custom property names and suggested corrections.
- e0691d4: Add a compact launcher layout to the style panel for accent, color mode, design and language. Resolve gemstone names through `localizedGemstoneName()` and the selected-accent caption through `styleSelectedAccent`. Alternate darker and lighter colors in the default light chart palette so adjacent series are easier to distinguish.
- e0691d4: Mark the selected subagent navigation row as current with or without a link, and support rich row details through `navigationDetailRenderer`. Add independent confirmation button appearances and theme tokens for confirmation frames and headings, context-meter legends, code editor and code block sizing, and widget headers.
- e0691d4: Add opt-in style-panel controls for contrast, motion, shape, elevation, typography, chart palette, and custom accent color. The default controls stay in their existing order.
- e0691d4: Add a role argument to the category bar value formatter so range endpoints, ticks, and the marker value can use different display text.
- 3586ca6: Format time-strip positions by role to display inclusive ends for half-open intervals. Style the chart data disclosure, keep its table visually hidden, or omit it when providing an accessible alternative.
- e0691d4: Add `lr-description-list` for accessible key/value details. It accepts plain items or native term and description elements, with localized numbers, adjustable density, and a layout that stacks in narrow panels.
- e0691d4: Add `lr-notification-list` for persistent inboxes with unread state, localized relative timestamps, native Open links, and host-controlled read actions.
- e0691d4: Add a combobox source policy that hides and disables previous-query suggestions throughout the debounce.
- e0691d4: Add `heading-level` to `lr-widget` so dashboards can expose widget labels as headings with the existing header typography, including in fullscreen. Slotted headings retain their own level.
- e0691d4: Add `clear-on-select` to single comboboxes for repeatable row actions that leave the input and form value empty.
- e0691d4: Support loading, retry, and native result links in server-backed command palettes.
- e0691d4: Resolve compact flags for country tables with one shared URL table. The compact bulk peer uses WebP artwork where available and a standard SVG for the remaining flags.
- e0691d4: Support non-zero category-bar origins and multiple named comparison markers with a visible legend and localized range descriptions.
- e0691d4: Expose roving chip focus on suggestion chips. Preserve keyboard focus when controls disappear, respect event listeners that move focus, and track focus through application shadow roots. Keep rail flyouts open during overlapping hover and keyboard focus, and resolve referenced labels through composed content.
- e0691d4: Let segmented groups forward focus, blur and activation to their roving controls. Preserve listener-chosen focus after keyboard selection, number stepping, field clearing and deferred tab menu opening. Read composed labels in rail flyouts and responsive panel headings.
- e0691d4: Add a lazy copy value provider with pending feedback and promise-backed clipboard writes.
- e0691d4: Add opt-in browser chrome color synchronization to the theme bootstrap, Vite plugin, and document style runtime. The managed theme-color tag follows the resolved document surface and preserves existing media-qualified fallbacks.
- e0691d4: Fit the newest heatmap calendar weeks with `fit-calendar-window` and report their visible date range in `lr-calendar-geometry-change`. Use `without-legend-caption` to omit the visible caption while keeping the value label in the accessible summary.
- e0691d4: Add a form-associated elapsed-duration input with localized hours, minutes and seconds, numeric form values, and range and step validation.
- e0691d4: Add shared popup geometry tokens to select, combobox and model select, chip border width and line height, and stepper target geometry and resting text color. Document how the switch hit target follows the shared size token.
- e0691d4: Format binary byte and bit quantities and rates with localized IEC symbols using the `unitNames` option or `unit-names="iec"` attribute.
- e0691d4: Expose each pie, doughnut and polar-area slice's share to tooltip and table formatters. Generated bar lists and treemaps can request locale-aware currency, percent, unit and compact decimal formats.
- e0691d4: Coordinate popovers and dropdowns across a document with a shared group name. Opening a member respects peer dismissal vetoes and keeps focus off the retiring trigger.
- e0691d4: Add an optional histogram bin label formatter that receives the exact bounds and indicates whether the upper edge is included.
- e0691d4: Add an optional localized corner count to icon buttons and links, with an accessible full count, a display limit and a reduced-motion-aware attention pulse.
- e0691d4: Allow named icon libraries to resolve bundled SVG documents with `inlineSvg: true`. Bundled icons render without a glyph request and use the same byte limit and passive SVG sanitizer as fetched icons.
- 59bf1f0: Add an inline option to the Vite theme bootstrap plugin for embedding the classic first-paint script in each page.
- 5536430: `lr-input`, `lr-number-input` and `lr-native-time-input` emit a cancelable `lr-change-request` with `{ value, previousValue }` before a user commit (Enter, blur, stepping, clearing or keypad Apply). Calling `preventDefault()` restores the previous value in the field and its form data without emitting `change` or `lr-change`.
- e0691d4: Add opt-in jsdom helpers for missing media queries, observers, animations, and canvas methods.
- d3fceee: Set `boundOnly: true` on a `timeComparison` series entry of `lr-lite-chart` to use it purely as a band edge: the band still fills, the edge draws no stroke or points and has no legend entry, readout row or keyboard stop, and its values remain in the accessible data list. The time-comparison guide now also states that a time inside a null gap reads as missing even when a neighbouring sample is within tolerance.
- e0691d4: Table numeric editors accept column bounds, step size and row-specific validation messages. Numeric editors follow the effective locale across tables, pagination, flow canvases, image editors and condition builders. Composed filter and builder fields honor host message overrides, and text inputs use localized validation messages.

  Rubric editors, search and filter controls, and style-panel fields also forward host message overrides, including the clear button label on embedded search inputs.

  Tool parameter numeric editors display localized decimal numbers and apply schema minimum and maximum bounds to the field.
- 59bf1f0: Add `lr-date-time-input` to edit and validate a single local date and time or a zoned instant using a localized calendar and segmented clock.
- e0691d4: Format byte and bit rates per second, minute, or hour with `formatBytes` and `lr-format-bytes`. Display elapsed seconds in the active locale with `formatDuration` and `lr-format-duration`. Choose the unit range and maximum displayed units for compact durations.
- e0691d4: Add `lr-recurrence-input` for five-field cron schedules, with form validation, optional presets and upcoming occurrences in a named time zone. Use `describeRecurrence(expression, locale)` to display saved schedules.
- e0691d4: Allow app rails to publish their docked width to their layout container. Fullscreen widgets accept logical inset tokens for positioning beside a rail in either direction. Rail items expose a resting font-weight token.
- d3fceee: Add `arrow-padding` to `lr-map-anchor`, which sets the minimum distance of its arrow from the panel corners (default 8), and draw the arrow with the panel's border along both outer sides in every flip placement and direction.
- e0691d4: Add an opt-in arrow to `lr-map-anchor` that points toward the projected coordinate as the panel flips and shifts.
- e0691d4: Notify map anchors and their former maps after removal so owners can release per-anchor resources.
- e0691d4: Add shared map anchor surface and close action tokens, preferred legend width and font family, and scale control height, shadow and font family tokens.
- e0691d4: Add an optional map coordinate menu with clipboard feedback, templated web links and keyboard access.
- e0691d4: Add `hoverReadoutFormatter` to maps for a cursor-following readout of feature values and caller-sampled data. Keyboard focus inspects the view center, and the `hover-readout` part supports styling.
- e0691d4: Add an optional map layers control with basemap radios, overlay checkboxes and nested pickers. Open controls reserve their corner so the map legend stays clear.
- d3fceee: The map layers control adds multiple-choice checkbox pickers, standalone pickers without a visibility checkbox, pickers disabled independently of their overlay, optional choice icons and color swatches, and shows a single-choice picker's current value in its summary. A press outside the open control now closes it.
- e0691d4: Add opt-in map route playback controls for play, pause, elapsed-time scrubbing, playback speed and camera follow. The controls share the existing map clock and progress events.
- e0691d4: Add `mapStyleDark` to select a dark basemap alongside `mapStyle`. Both map engines follow the resolved color scheme and restore declarative overlays when the basemap changes.
- e0691d4: Connect mention completion to native and Lyra text fields with `attachMentionTrigger`, including multi-character triggers and cancelable insertion. Time-zone pickers now forward `start` and `end` adornments in compact and searchable modes.

  Country, currency and unit pickers also forward start and end adornments to their compact and searchable controls.
- e0691d4: Add an optional localized touch keypad to number inputs with digit limits, backspace, apply and cancel. Keypad editing updates the field's form value and announces the edited amount.
- 59bf1f0: Draw numeric-x confidence bands and fitted lines with scatter observations. Helper datasets can remain painted while the legend, accessible table and summary describe the observations.
- e0691d4: Add a shadow-DOM OpenAPI reference viewer with searchable operations, request and response schemas, JSON examples, configurable code samples, and opt-in request execution through a host callback.
- e0691d4: Add `without-language` and an `end` slot to the appearance launcher so applications can hide the language picker and place their own controls in the same group.
- 59bf1f0: Load selected look, glass, density and accent stylesheets before first paint with the Vite theme plugin. Use `selectLyraStyle()` to apply style choices after their sheets load.
- e0691d4: Localize the period picker's editable custom dates and keep its calendar beside the granularity list when space permits. Set `--lr-period-picker-popup-max-inline-size` to adjust the maximum dialog width.
- e0691d4: Use `without-steps` to omit the period picker's previous and next buttons. The trigger and bounded `step()` method remain available.
- e0691d4: Remember split-panel divider positions and reset them with a double-click or Enter. Align fitting horizontal tabs and customize table header padding and wrapping.
- e0691d4: Add an optional localized close button to popovers and a token for the maximum block size of their scrollable content.
- e0691d4: Add UTC calendar ticks and point radius styling to prepared SVG line charts, expose chart label density and gutter sizing in generated views, and preserve formatted accessible summaries and data alternatives across chart renderers.

  Keep box-plot data alternatives visible after a missing rendering peer, format prepared SVG summary extrema on the spoken surface, and fit doughnut center content inside the innermost rendered ring.
- 59bf1f0: Configure a default Glass surface opacity for the theme bootstrap, Vite integration, style runtime and reset controls.
- e0691d4: Use the public styleMap directive to update Lit templates through the CSSOM under a strict style policy. The adoptStyles helper shares constructed stylesheets across a document and its shadow roots.
- e0691d4: Keep mobile navigation open for marked control groups and identify activated rail items with `lr-activate`. Theme scroll-region hover outlines with shared width and color inputs. Document the Vite inline stylesheet recipe for glass surfaces inside shadow roots.
- e0691d4: Add a peer-free regional tile map with built-in and custom layouts, localized labels and a ranked table. Generated dashboards can use the tile-map role, and map catalogs can provide a host-owned dark basemap.
- e0691d4: Resolve date-picker presets when activated, place the preset list beside the calendar, and opt into local start and end times for day-range selections.

  Range date inputs forward the preset placement setting to their popup calendar.
- e0691d4: Date inputs, date pickers and period pickers can project ISO calendar days to instants in a named reporting time zone. Range ends include the final millisecond of the selected day across offset changes.

  Known-date fields accept the same reporting zone when reading or assigning `valueAsDate`.
- e0691d4: Format custom engineering units with locale-aware decimal SI prefixes using `lr-format-number scale="si"` or the `formatScaledUnit` helper.
- e0691d4: Add `without-mode` to the retrieval search, and `withoutMode` to the generated `search` role, to omit the Vector/Keyword/Hybrid selector for a plain text filter.
- e0691d4: Add catalog-only search to model select and configurable combinator and row limits to condition builder.
- e0691d4: Add a section jump bar with native links, scroll tracking, and reduced-motion navigation into collapsible sections.
- e0691d4: Add responsive start-aligned captions and a resting segment text color to lr-segmented. Keep checkbox-menu filter names readable when their selection summaries truncate.
- 59bf1f0: Export createLocaleLoader from localization.js and locale-loader.js. The localization entry lets applications bundle only the catalogs they offer, with canonical tags, explicit aliases, shared promises, and retry after rejection.
- e0691d4: Share locale registrations, active selections, icon libraries and optional flag resolvers across compatible runtime copies in one browser window. Pass the bootstrap’s application-owned storage key to `startLyraStyle({ storageKey })` to use the same record for subsequent style reads, changes and resets. Supply matching style defaults to the bootstrap, Vite plugin and runtime to choose first-visit and reset values for individual axes. Save and restore optional contrast, motion, shape, elevation, script typography and chart palettes in the same profile, and exchange versioned JSON presets through the theme helpers. The prepaint script measures 19,125 bytes raw and 7,025 bytes gzipped with host defaults and the six optional axes.
- e0691d4: Add createSeriesColorScale to share stable category colors across filtered charts, map points and legends. Ranked keys use live theme tokens and overflow keys fold into one configurable color.
- e0691d4: Add tokens for stat unit font family, supporting text color and size, and sparkline wrapper margin.
- e0691d4: Add a disabled state to the artifact panel’s built-in controls while keeping slotted artifact content interactive.
- e0691d4: Add stat typography and resting shadow tokens, link button hover and pressed text colors, filter bar row spacing, and tab group navigation and tab surface tokens.
- d3fceee: `lr-style-panel` now loads the optional glass, density and accent stylesheets through `selectLyraStyle()` before applying those choices, keeps the previous choice when a load fails and lets the newest choice win. Its reset button goes through the new `selectLyraStyleDefaults(fields)`, the asynchronous form of `resetLyraStyle()`, which loads the sheets the profile defaults need before resetting and leaves every listed field unchanged when a load fails. The launcher omits its design dialog when `accent` and `mode` are its only axes, and the built-in language picker reports a choice as a new `lr-locale-change` event carrying the locale and its writing direction. The `more` contrast option has its own `stylePanelContrastMore` string.
- e0691d4: Add responsive drawer overflow to horizontal tab groups. Set `overflow="drawer"` and optionally `mobile-breakpoint` to replace the strip with a navigation button at narrow allocations.
- e0691d4: Add `no-panels` to tab groups for route navigation with native links, current-page semantics, and responsive overflow.
- e0691d4: Add text-transform and letter-spacing tokens for table captions. Both inherit their values by default.
- e0691d4: Add table header text transform, letter spacing and sort icon color tokens, plus export trigger text transform and letter spacing tokens.
- e0691d4: Add a multiple-selection cap and a refresh loading appearance to tables. Keep clearable input heights stable when the clear action appears.

  Comboboxes and token inputs retain their row height when a clear button appears.
- 59bf1f0: Add chooseFiles to the testing entry so tests can select files through lr-file-input and observe its real validation and events.
- e0691d4: Add `typeIntoControl`, `chooseRadio`, and `setChecked` to the public testing entry for editing fields and activating radio and checkbox controls.
- 59bf1f0: Add runLyraThemeBootstrap to the testing entry so Node tests can inspect the first-paint attributes for saved style records and system color preferences.
- d3fceee: `lyraThemeBootstrapPlugin()` builds now emit the classic bootstrap and the optional look and granular sheets under the application's `assetFileNames` pattern (content hashed by default), so an upgrade never serves a cached older script, and the injected tag references the final files. The sheet URLs reach the loader through a new `data-lr-optional-sheet-files` map. The development server keeps its stable routes, and an explicit `fileName` still pins a fixed script name. The new `api.scriptIntegrity()` method and `lyraThemeBootstrapIntegrity()` export return the script's `sha256-` value for a CSP hash, and `integrity: true` adds it to the external tag. Each composed part (`before`, the bootstrap, its helpers, `after`) now runs in its own `try` block, so an exception in an application hook no longer skips the first-paint restore.
- e0691d4: Compare independently timestamped prepared lines in LiteChart with interpolated range bands, dashed reference curves and a shared nearest-observation readout for pointer and keyboard input.
- 3586ca6: Inset and round time-strip labels so interval fills remain visible. Set `--lr-time-strip-label-justify: center` to center segment short labels and style annotation text through `::part(annotation-text)`.
- e0691d4: Add a Markdown Core transcript registration for agent workspace with on-demand details panels, plus independent options to hide the run's Cancel and Retry actions. Agent run formats numeric metrics with the effective locale and supports bigint counts and per-metric number format options.
- e0691d4: Zooming into sampled line and bar category charts now reveals original observations within the visible window. The zoom event reports inclusive source category indices or numeric axis bounds.

  Set `sampling="none"` to plot and inspect every category across up to 10,000 category × series positions while retaining bounded table and keyboard access.

### Patch Changes

- e0691d4: The Vite theme bootstrap now loads after document-head Content-Security-Policy declarations in either order with the charset declaration.
- e0691d4: Keep chart reference and category-band labels readable with theme-aware glyph outlines that preserve nearby plot colors. Fit SVG reference labels inside the plot while preserving their full accessible names.
- 5536430: Clarify in the single-script loader guide that `class="lr-cloak"` with `utilities.css` hides content, while the loader only clears the class and attribute markers.
- e0691d4: Fit gauge and progress-ring values to their openings, align bar-list scales across rows, and mark clipped category boundaries. Chart and graph labels stay readable over data fills. Sankey, chord and choropleth labels use the available plot space and support a maximum label size.
- e0691d4: Open replacement workbooks on the first sheet, honor 2D graph and flow canvas camera requests made before layout, and fit flow edge captions between their cards. Document how to return from a panorama to image region highlights and annotation tools.
- e0691d4: Respect the current commit mode and custom-value permission when a combobox change-request listener edits those constraints.
- d3fceee: `lr-date-time-input` without `time-zone` now reads an instant `value`, `min` or `max` (`Z` or an explicit offset) on the browser's own wall clock instead of as a UTC wall time, so a `min` of the current instant rejects earlier local times in every zone. The dates of `min` and `max` are also forwarded to the calendar, which disables out-of-range days.
- e0691d4: Keep long ring and radial gauge labels inside the inner arc while preserving the full accessible label and value.
- 59bf1f0: Keep graph node labels clear of their markers in right-to-left layouts, including labels that mix text directions.
- e0691d4: `lr-histogram` now honors the `data-table` slot and exposes the `data-table` and `data-table-toggle` parts in its built-in SVG renderer as well as Chart.js. Without a supplied table, the generated alternative stays available to assistive technology.
  The built-in renderer also exposes the `legend`, `legend-item`, `legend-swatch`, `description`, `limit` and `sync-crosshair` parts. `lr-chart` keeps its generated or slotted data table when the Chart.js peer cannot load.
- e0691d4: Handle revoked proxies as invalid collection inputs in component setters and normalizers.
- e0691d4: Use the most recent report when an intersection observer delivers multiple visibility changes in one batch.
- 0e49577: The style panel renders its accent glyph without loading the swatch picker's selection animation. The full registration bundle loads the gemstone finish on demand.

  The packed Vite builds measure 6,356,810 raw bytes for all non-optional registrations, 2,835,345 bytes for the MapLibre v6 example with coordinate actions and layer pickers, and 575,470 bytes for the graph example with the localized pagination input. These totals include every emitted chunk.

  The UI package ships the glyph in one separate module. The CDN includes it in its existing chunks.
- e0691d4: Recheck user proposals and selection feedback after synchronous event listeners change control state. Dialog, drawer and date input share transition completion with reentrant callers. Tour and color picker coalesce repeated transition requests, and locale picker preserves its active choice when options move.
- e0691d4: Preserve replacement save drafts and skip local loads when a graph query builder request listener removes the proposed saved row.
- d3fceee: Map coordinate menus wrap the longitude into the -180 to 180 range after the view crosses a world copy, so copied text, the copy event and external map links stay valid. The copy item's string now receives locale-formatted `{lat}` and `{lng}` values for custom labels.
- e0691d4: Retry initial overlay autofocus for newly rendered controls, suppress tooltips over expanded popup triggers, and remove external tooltips from toolbar layout.
- e0691d4: Keep both month grids side by side when a two-month date input opens near the viewport edge and there is room to shift. The calendar still stacks in narrow spaces.
- 5536430: Document that `lr-pdf-viewer`'s `lr-text-select` reports `anchor: null` for a selection that spans pages.
- e0691d4: Keep a single disclosure transition when a details or accordion lifecycle listener repeats the same request, and keep the panel closed if the listener disables it.
- e0691d4: Resolve CSS color expressions in raw Chart.js dataset colors, including indexable and scriptable paint, when drawing and when the chart's theme changes.
- e0691d4: Choose a contrasting foreground for each heat-tinted table cell as its value, theme or tint endpoints change.
- e0691d4: Refresh delivery measurements for the new component registrations, reference documentation and locale strings. The family bundles include the controls they register, while the split-route budgets measure what a page initially downloads. The standalone utility family includes the appearance launcher's locale and theme controls. The data family includes tile maps, description lists and Flow Canvas editing. The viewers family includes the OpenAPI reference browser. The form controls include date ranges with time, durations and mention completion.

  The registration bundle measures 1,744,677 gzip bytes for 339 elements. Deferring the date picker keeps date input at 36,850 bytes above the representative page shell. Using the shared locale number parser keeps standalone Flow Canvas at 82,129 bytes.

  The localized date-time field adds its value parser, rendering and styles to the forms family. Numeric scatter bands and independent axis zoom controls extend the chart family. The split locale loader measures 1,330 gzip bytes with selected catalogs, and theme startup supports custom storage and document theme colors. Shared runtime updates reach standalone controls, generated-view lazy chunks and chat composition.

  The standalone control budgets also account for combobox query handling, gauge labels, popover interaction and shared localization changes. Chart and media families include expanded chart and map rendering, including coordinate context menus and anchor arrows. Layout entry points include section navigation and tab overflow handling. Autoloader and SSR totals include the new registrations.

  The full and core theme stylesheets now carry the shape, elevation, locale typography and chart palette presets, so pages can apply them before JavaScript runs. After grouping identical palette declarations, the two sheets measure 15,374 and 12,541 gzip bytes. Composed stylesheet totals include the same preset rules.

  The editor archive includes metadata for the new APIs, including ten label and required-marker styling properties on the date-time field. It measures 2,100,183 packed and 11,161,594 unpacked bytes. The translations archive includes their localized strings. The CDN distributes the controls, theme styles and compact flag URL resolver. The map testing subpath ships its fake map, markers, popups and host alongside the production map entry points. The 3D archive includes the graph label contrast and panorama visibility updates.

  The UI package continues to require a download below 10 MB and at least a 25% unpacked reduction from its historical size. Its file-count reserve remains seven files for the next component.

  Chart axis fitting and time-comparison bands, calendar month rendering, map layer controls, style-panel sheet loading and theme-color startup reach the direct component and registration bundles. Generated views load the updated chart and calendar chunks on demand. The map testing host includes overlay groups, and the translations companion includes the style-panel label. The UI archive ships four additional compiled modules or declarations and retains seven files of scaffold headroom.

  The CDN archive includes the map layer-change event in its immutable event list. The event name adds 22 unpacked bytes and changes six content-addressed chunk names, bringing the archive to 17,281,215 packed bytes. Sharing the map icon types across layer controls adds 222 declaration bytes, bringing the UI package estimate to 27,695,067 unpacked bytes. The editor manifest records the three type re-exports in 398 bytes, bringing its archive to 2,100,256 packed and 11,161,992 unpacked bytes.

  MapLibre GL JS 6.20.0 and the updated GeoJSON tiler add a line-attribute module and expand the projection, tiling and public type definitions. The map archive measures 1,095,905 packed and 4,469,241 unpacked bytes in 697 files. The updated bundled document engine and map renderer bring the CDN archive to 17,468,603 packed and 65,788,638 unpacked bytes in 2,760 files. The document engine partitions document layout, embedded drawing and image decoding code into lazy chunks.

  In the Chromium comparison with 34.0.0, filtering 10,000 documents increased the median wait for two animation frames from 11.9 to 13.8 ms. Median total time stayed near 97 ms. Updating progress in a 5,000-item queue took 47.3 ms end to end at p95, up from 31.2 ms. That same sample spent 32.8 ms waiting for frames, up from 21.7 ms. Median total time moved from 31.1 to 30.7 ms.

  Updating 1,000 option labels increased the update-phase p95 from 6.3 to 7.6 ms for select and from 5.7 to 7.3 ms for combobox. End-to-end p95 decreased for both controls. Each p95 represents the slowest of seven samples. All 105 sample pairs recorded the same workload counts. [Benchmark results](https://github.com/aceshooting/lyra-ui/actions/runs/47141608308)
- e0691d4: Keep data grid columns aligned across the header and every row when a cell's text is wider than its column minimum.
- e0691d4: Restore agent trace filters and handoff buttons when the trace is reconnected to the document.
- d3fceee: `startLyraStyle()` without `themeColorMeta` now keeps a theme-color tag inserted by the opted-in bootstrap in sync with later style changes instead of leaving it at its first-paint color. Pages without that tag are unchanged, and `themeColorMeta: false` still removes it. `runLyraThemeBootstrap({ stored: null })` from the testing entry now reads as a missing record rather than the text `null`.
- 59bf1f0: The theme bootstrap and browser-color bootstrap now ship declarations for side-effect imports. Bundlers retain both scripts when imported for their effects.
- @aceshooting/lyra-translations@35.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
