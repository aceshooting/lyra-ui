- `legendGradient: readonly (readonly [number, string])[] = []` (attribute: false, type
  `LyraMapLegendGradientStop[]`) — renders the legend as a **continuous** gradient bar with endpoint
  captions instead of (or alongside) the discrete `legend` swatches, which is the standard key for a
  choropleth whose `interpolate` fill is itself a continuous ramp. Takes the same `[value, color]`
  stop shape as `choropleth.stops`, so the usual assignment is `map.legendGradient =
  myChoropleth.stops` and the key cannot drift from the layer it describes. Stops are sorted
  ascending, bounded to 64, and filtered to finite values carrying a CSS-parsable color; fewer than
  two usable stops render no bar at all, since a one-stop "gradient" is a flat block that describes
  nothing. Each stop sits at its true proportion of the value range, so the bar shows the ramp the
  expression actually produces rather than evenly spacing unevenly-spaced values. A logarithmic
  choropleth renders bounded samples of the same exponential interpolation in the gradient rather
  than showing a misleading CSS-linear ramp. In development, independently authored
  `legendGradient` and `choropleth.stops` arrays that disagree produce a once-per-page warning;
  assigning the same stops (or deriving both from one source) avoids drift. Part names
  (`legend-gradient`, `legend-lo`, `legend-hi`) mirror `lr-heatmap`'s gradient legend, and the bar
  is `aria-hidden`/`inert` with the captions carrying the meaning. Mirrors under RTL
- `legendGradientLoLabel: string | null = null` (attribute `legend-gradient-lo-label`),
  `legendGradientHiLabel: string | null = null` (attribute `legend-gradient-hi-label`) — override
  the endpoint captions, which otherwise default to the lowest/highest stop value in the component's
  own locale-aware numeric formatting. Default endpoints and ticks show extra decimal places
  for small values and use scientific notation for very small nonzero values.
- `legendGradientTicks: readonly (number | LyraMapLegendGradientTick)[]` (attribute: false; the
  getter returns the frozen `LyraMapLegendGradientTick { value: number; label?: string }` list) —
  labelled marks under the `legendGradient` bar, each at its value's true position on the ramp
  (the bar and its marks share one track, so a logarithmic ramp keeps them at the data positions).
  A bare number is a mark labelled with the locale-formatted value; a `label` is caller data and is
  rendered verbatim. At most 16 marks are kept, sorted ascending and de-duplicated; a mark outside
  the ramp's lowest and highest stop, or a non-finite one, is not drawn, and without a gradient
  there is nothing to mark. Marks are positioned from the inline start, so they mirror with the
  flipped bar under RTL. Parts `legend-ticks` and `legend-tick`.
- `choroplethLegend: boolean = false` (attribute `choropleth-legend`, reflected) — derives the key
  from `choropleth` instead of a hand-built copy that can drift. A `'step'` ramp renders one swatch
  row per band in `legend-derived`: `< 20`, `20 – 50`, `≥ 50` (numbers formatted for
  `effectiveLocale`, each range wrapped in bidi isolates so it keeps its order in a right-to-left
  legend); an explicit `stepBaseColor` becomes its own `< first` band, otherwise the first band
  absorbs the values below the first threshold exactly as the fill does, and a lone stop without a
  base colour describes nothing so it adds no band. A `'linear'` or `'logarithmic'` ramp renders the
  gradient bar from `choropleth.stops` (a logarithmic one sampled as the fill is; stop colors pass
  the same CSS color admission as `legendGradient`, and fewer than two usable colors draw no bar) with the interior
  stop values as ticks, because a continuous ramp has no bands to list. When `choropleth.noData`
  is set, a hatched swatch (`data-pattern="diagonal"`, the non-colour cue) captioned with its
  `label`, or the localized "No data", ends the derived rows. Authored input wins where it overlaps:
  a non-empty `legendGradient` replaces the derived bar, an assigned `legendGradientTicks` (even
  `[]`) replaces the derived ticks, and `legend` rows render ahead of the derived rows. Derived rows
  are not interactive. Default off, so an unset map renders what it rendered before.
- `legend: readonly LyraMapLegendEntry[] = []` (attribute: false) — immutable defensive snapshots
  of `LyraMapLegendEntry { readonly color: string; readonly label: string; readonly pattern?:
  LyraMapLegendPattern }`, where `LyraMapLegendPattern` is `'solid' | 'diagonal' | 'dots' |
  'crosshatch'`. An omitted pattern defaults to `'solid'`. Use distinct patterns to supply a non-color
  cue for rows without an icon. An icon row uses its glyph shape as that cue. At most 100 valid rows,
  256 characters per label, and 8,192 aggregate label characters are retained. Colors are
  bounded before validation. The overlay scrolls within the map allocation.
  A row may also carry its own `value`: the category key that row stands for — the same string a
  `point.colors`/`point.icons` entry matches against `point.field`/`point.iconField`. It is
  trimmed, bounded to 256 characters (sliced, never ellipsized, so a bounded key still matches) and
  **retained** in the canonical readback; a non-string, empty or whitespace-only key leaves no
  `value` property on the frozen row at all. It is what makes a row operable under
  `legendInteractive`, and it does not count toward the label budget.
  A row may also carry `icon`, deliberately the same record a `point.icons` entry uses — hand the
  legend the very icon object its point layer renders and the key shows the symbol drawn on the
  map instead of describing it in colour alone. The **icon record's own** `value` is a separate
  field from the row-level one above: it is accepted so a pass-through needs no reshaping, and it
  is still left out of the canonical readback. A row's key is never derived from its glyph's, which
  would silently make a row interactive that the author never marked;
  `path`, `viewBox`, `mode`, `strokeWidth`, `lineCap` and `lineJoin` keep their point-icon meaning
  and their point-icon defaults, and the same validation applies (path data only, at most 8,192
  characters, positive `viewBox` dimensions). An unusable record is dropped and that row keeps
  rendering its colour swatch, exactly as a row that supplies no `icon` does.
  A row may finally carry a `group`: the section it belongs to, for a key that describes two
  layers at once and otherwise could not say which rows belong to which. The rule is pinned
  rather than inferred: **consecutive** entries sharing an identical `group` render as one section
  — a visible heading plus a `role="group"` that heading names — an entry with **no** `group`
  keeps its **declared** position rather than being hoisted above or sunk below a section, and a
  `group` that reappears after an interruption opens a *second* section rather than reordering
  rows to merge them. Declaration order is the one thing the legend never rewrites, because the
  order is itself information about the map. `group` is caller-supplied **data**: it renders
  verbatim and is never resolved through the locale catalogue. It is trimmed and bounded to 256
  characters (ellipsized, since it is rendered prose rather than a key matched against
  `point.field`); a non-string, empty or whitespace-only value leaves no `group` property on the
  frozen row at all, so an empty string means "ungrouped" instead of an empty heading. Like the
  row-level `value`, it does not count toward the aggregate label budget — the rendered total is
  already finite and stated: at most one heading per rendered row, so at most 100 of them. A
  section is not a row: the 100-row cap and the `legend-limit` summary count rows, never sections.
- readonly `legendProjection: LyraMapLegendProjection` — frozen `{ inputCount, renderedCount,
omittedCount, truncatedLabelCount, truncated }` result for the latest assignment. A truncated
  projection renders a localized visible `1–N of M items` summary rather than silently claiming
  the bounded rows are complete.
- `legendInteractive: boolean = false` (attribute `legend-interactive`, reflected) — opt-in: turns
  every legend row that carries a `value` into a keyboard-operable visibility toggle, and leaves a
  row without one inert. Unset, the legend renders exactly the read-only key it rendered before —
  no `button`, no extra attribute, and no extra MapLibre paint key. Each toggle is an independently
  tabbable native `button`, so Enter and Space are the platform's own activation and there is no
  roving tabindex: a 100-row interactive legend contributes 100 tab stops, exactly as a 100-series
  `lr-chart` legend does. Each interactive row also grows to the shared `--lr-icon-button-size`
  hit-area floor (WCAG 2.5.8), which the panel's existing `max-block-size` and scrolling contain.
- `legendControlRole: 'button' | 'checkbox' = 'button'` (attribute `legend-control-role`,
  reflected) — how each `legendInteractive` row's toggle presents itself to assistive tech; inert
  while `legendInteractive` is unset, exactly like the toggle itself. `'button'` renders
  `<button aria-pressed>`. `'checkbox'`
  renders the SAME `<button>` element with its implicit role overridden to `role="checkbox"` and
  `aria-checked` in place of `aria-pressed` — the swatch, the label, the click handler and the
  platform's own Enter/Space activation are unchanged, so `hiddenCategories`, the cancelable
  `lr-map-legend-toggle-request` veto, `group` sections and `legendCollapsible` all compose with either
  role. `aria-checked` tracks the same visibility flag `aria-pressed` does, inverted from
  `hiddenCategories`: a hidden category renders `aria-checked="false"`. Prefer `'checkbox'` when the
  legend reads as a checklist of independent show/hide toggles; prefer the `'button'` default when
  it reads as a set of filtering actions. An unsupported value normalizes back to `'button'`.
- `legendCollapsible: boolean = false` (attribute `legend-collapsible`, reflected) — opt-in: renders
  a `legend-disclosure` `button` inside the panel that collapses the key down to its header, so a
  large legend stops permanently covering part of the map. Unset, the panel renders exactly what it
  rendered before — no button, no `id` minted on the row list, and no `hidden` attribute anywhere.
  Collapsing hides the gradient bar, the rows, the `legend-limit` summary and the trailing `legend`
  slot; the `legend-start` slot and the disclosure itself stay visible, so a slotted header survives
  the collapse and the control that restores the key is never what the collapse hides.
- `legendPlacement: LyraMapLegendPlacement = 'bottom-start'` (attribute `legend-placement`, reflected) — where
  the legend panel sits: a logical corner (`bottom-start`, `bottom-end`, `top-start`, `top-end`) or
  centred on one logical edge (`top`, `bottom`, `start`, `end`); `start` is the right edge under RTL.
  Every placement clears the native control rows and `--lr-map-controls-inset-*`, also while pick,
  drawing or scene bars share the map. An unsupported value normalizes to `'bottom-start'`. Size and type it with
  `--lr-map-legend-inset-block`, `--lr-map-legend-inset-inline`, `--lr-map-legend-max-inline-size`,
  `--lr-map-legend-max-block-size` (a length or percentage; `none` removes the height limit while pick,
  drawing or scene bars are open), `--lr-map-legend-columns` (equal row columns, default 1),
  `--lr-map-legend-font-size`, `--lr-map-legend-font-family` (default `inherit`),
  `--lr-map-legend-inline-size` (auto-sized when unset and capped by the maximum), `--lr-map-legend-gap`, `--lr-map-legend-row-gap` (rows of one list or
  section only, default `--lr-map-legend-gap`), `--lr-map-legend-group-columns` (equal columns the
  rows of one group flow into, default 1), `--lr-map-legend-padding`, `--lr-map-legend-border`
  (border shorthand, default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`),
  `--lr-map-legend-radius`, `--lr-map-legend-bg`, `--lr-map-legend-shadow`, `--lr-map-legend-color`
  and `--lr-map-legend-swatch-size` — the same suffixes `lr-heatmap` and `lr-chart` use.
  `--lr-map-legend-toggle-padding` and `--lr-map-legend-disclosure-padding` (both default
  `var(--lr-size-2px) var(--lr-space-xs)`) pad the interactive `legend-toggle` rows and the
  `legend-disclosure` button; their minimum box stays the `--lr-icon-button-size` hit area, so
  shrink that floor through `--lr-icon-button-size-scope` rather than a part rule, or set
  `--lr-map-legend-toggle-min-height` and `--lr-map-legend-disclosure-min-height` (both default
  `var(--lr-icon-button-size)`, never below `--lr-size-24px`). `--lr-map-legend-toggle-font-weight`
  (default `inherit`) and `--lr-map-legend-disclosure-font-weight` (default
  `var(--lr-font-weight-semibold)`) set their weight, and `--lr-map-legend-group-heading-color`
  (default `var(--lr-color-text-quiet)`) and `--lr-map-legend-group-heading-padding` (default `0`)
  style each `legend-group-heading`.
- `legendFlow: LyraMapLegendFlow = 'row'` (attribute `legend-flow`, reflected) — `'row' | 'column'`,
  the order legend rows fill `--lr-map-legend-columns`. `'row'` places them across each row of an
  equal-column grid; `'column'` fills each column top to bottom before the next, so a sorted key
  reads down. Each group heading spans the full width above its own columns. Interactive rows keep
  the label and swatch inside one toggle in either flow. In `'column'` flow
  `--lr-map-legend-group-columns` does not apply; unsupported values normalize to `'row'`.
- `legendClearance: LyraMapLegendClearance = 'row'` (attribute `legend-clearance`, reflected) — which
  native control corners the legend clears. `'row'` lifts it above the tallest corner of the top and
  bottom rows; `'corner'` clears only the corners in its own logical column, so a `bottom-start`
  legend sits just above the bottom-start controls even when a tall zoom and geolocate stack fills
  the bottom-end corner. Centred `top` and `bottom` placements always clear the whole row. Keep a
  `'corner'` legend narrow enough (`--lr-map-legend-max-inline-size`) not to reach the other column.
  `'none'` reserves nothing for the controls: `--lr-map-legend-inset-block` and
  `--lr-map-legend-inset-inline` measure from the map edge alone (no control rows, no
  `--lr-map-controls-inset-*`), so `legend-clearance="none"` with
  `--lr-map-legend-inset-block: 48px` keeps the panel in a 48px footer lane; the panel may then
  overlap native controls. An unsupported value normalizes to `'row'`.
- `legendOpen: boolean = true` (attribute `legend-open`, reflected) — whether a `legendCollapsible`
  panel is expanded. It defaults **open**, so adding only `legendCollapsible` never hides an existing
  key, and it does nothing at all while `legendCollapsible` is unset. Because it is a
  `true`-defaulting boolean it uses a custom attribute converter, so `legend-open="false"` parses —
  the bare presence-based boolean form cannot express `false` at all — and the reflection follows the
  same converter: open (the default) reflects as an **absent** attribute and collapsed reflects as
  `legend-open="false"`. It is controlled public state and survives a disconnect/reconnect. Assigning
  it programmatically reconciles the rendered panel and emits nothing.
- `hiddenCategories: readonly string[] = []` (attribute: false) — the complete controlled set of
  muted category keys, mirroring `lr-chart`'s `hiddenDatasets`. Clone-owned and frozen; non-string,
  empty, whitespace-only and duplicate entries are dropped (first occurrence wins, matching
  `point.colors`), and at most 100 keys are retained. Honoured on the **first** render and the
  first MapLibre paint, not only after a user toggle, so a host can restore a saved selection. An
  empty array deliberately means every category is visible. It is controlled public state and
  survives a disconnect/reconnect. A hidden key that matches no category still counts toward the
  limit. With 100 keys saved, hiding another category still raises the toggle request. If the
  default action cannot add the key, the row stays visible and the map announces the limit.
  Assigning the list programmatically emits nothing.
