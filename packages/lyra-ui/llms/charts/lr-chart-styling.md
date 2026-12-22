**CSS parts:** `base`, `plot` (the fixed-height canvas/overlay region), `canvas`,
`sync-crosshair` (decorative category line during an admitted synchronized interaction; the native
canvas tooltip has no CSS part), `legend` (the
wrapping DOM legend), `legend-item` (a dataset/category visibility button), `legend-item-hidden`
(added while the dataset/category is hidden), `legend-swatch`,
`reset-zoom-button`, `description`, `notices` (wrapper for nonfatal feature warnings and
bounded-alternative truncation notices), `data-table`, `data-table-button` (activates a value in the generated table),
`data-table-toggle` (the `dataTableToggle` disclosure button), `data-truncation` (the bounded-alternative
notice), `limit` (input-admission notice), `feature-warning` (a nonfatal missing optional-feature warning), `center` (the
chart-area-centered wrapper for the `center` slot), `error` (neutral visible message rendered in
place of `canvas` when the optional `chart.js` peer dependency fails to load; the failure transition
is announced through the shared document-level light-DOM assertive sink)

**Themeable custom properties:** `--lr-chart-height` (the public, consumer-owned plot-height hook;
it sizes the `plot` region and the host's minimum block size, while a visible table or wrapping
legend grows the host in normal flow. The `height` property writes only a private fallback, so this
public token wins across valid, invalid, and unset `height` updates. Set it on the host or an
ancestor, not a shadow-tree descendant, since custom properties only cascade downward);
`--lr-chart-grid-color` (default `var(--lr-color-border-subtle)`),
`--lr-chart-sync-crosshair-color` (default `var(--lr-color-text)`) and
`--lr-chart-sync-crosshair-width` (default `var(--lr-border-width-thin)`) style the synchronized
category line;
`--lr-chart-tick-color` (default `var(--lr-color-text-quiet)`), `--lr-chart-legend-color`
(default `var(--lr-color-text)`), `--lr-chart-tooltip-bg` (default `var(--lr-color-surface)`),
`--lr-chart-tooltip-color` (default `var(--lr-color-text)`) — each resolved fresh via
`getComputedStyle` on every draw (Chart.js renders to canvas, not the DOM, so it can't consume CSS
`var()` directly), driving the grid lines, tick labels **and axis titles** (`xLabel`/`yLabel`/
`y2Label` title text reuses `--lr-chart-tick-color` too — there's no separate title-color token),
legend text, and tooltip background/text respectively. The tooltip text color applies to the
title, body and footer, including text from `tooltipFooterFormatter`. On ordinary Chart.js
configurations, an explicit `config.options.plugins.tooltip.footerColor` value or scriptable
callback takes precedence for the footer. `--lr-chart-tick-font-size` (default
`var(--lr-font-size-xs)`, any CSS length unit) — the axis tick-label font size, same
`getComputedStyle` resolution and same token *name* as `lr-lite-chart`'s SVG equivalent, though not
the same default: `--lr-font-size-xs` is 12px at the standard root, matching Chart.js's own
built-in tick font size that every canvas chart rendered, while
`lr-lite-chart`'s SVG axis labels default to the smaller `--lr-font-size-2xs` (10px). Also sizes the radar/polarArea `r`-scale `pointLabels` (the spoke
labels) once set, but NOT by default: Chart.js's `RadialLinearScale` gives `pointLabels` its own
distinct built-in default (10px, not this token's 12px tick default), so leaving the token unset
keeps that separate default rather than adopting the tick size; setting the token brings both the
ticks and the point labels to the same size; plus
`--lr-chart-legend-item-hover-bg` / `--lr-chart-legend-item-active-bg`; the DOM legend layout
tokens `--lr-chart-legend-gap` (default `var(--lr-space-xs)`), `--lr-chart-legend-margin-block-start`
(default `0`, block-start margin above the legend), `--lr-chart-legend-padding` (block
padding, default `var(--lr-space-xs)`), `--lr-chart-legend-font-size` (default `1em`),
`--lr-chart-legend-item-min-height` (default `var(--lr-icon-button-size)`; lowering it below the
shared hit-area floor trades pointer target size for density), `--lr-chart-legend-item-padding`
(default `var(--lr-space-2xs)`), `--lr-chart-legend-swatch-size` (default `var(--lr-space-s)`) and
`--lr-chart-legend-swatch-radius` (default `var(--lr-radius-xs)`), `--lr-chart-legend-justify`
(default `normal`, the legend row's `justify-content`) and `--lr-chart-legend-item-line-height`
(default `inherit`), shared by every chart rendering
this legend (`lr-chart`, its typed aliases such as `lr-doughnut-chart`, and `lr-box-plot`);
`lr-lite-chart` honors the same gap, padding, font-size, swatch-size, swatch-radius, justify
(default `center`) and item line-height names
with its own defaults (`var(--lr-space-s)` gap, `var(--lr-font-size-xs)` text, `var(--lr-size-0-7em)`
swatch); `--lr-chart-band-opacity` (default `0.2`) sets the fill alpha of `type: 'band'` series;
`--lr-chart-data-table-button-hover-bg` / `--lr-chart-data-table-button-active-bg`,
`--lr-chart-data-table-toggle-hover-bg` / `--lr-chart-data-table-toggle-active-bg` (the
`dataTableToggle` disclosure button), and
`--lr-chart-reset-zoom-button-hover-bg` / `--lr-chart-reset-zoom-button-active-bg` — independent
background hooks for each DOM control's hover and pressed states. Hover defaults to
`--lr-color-brand-quiet`; pressed defaults to its standard active color mix. Override one pair
without repainting the other controls;
`--lr-chart-legend-side-max` (default `var(--lr-size-15rem)`) caps the side-positioned legend track;
the responsive grid also limits it to one third of the chart allocation and stacks it below the
plot in narrow containers;
`--lr-chart-canvas-hover-outline-width` (default `var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`) — the width of
an interactive `[part="canvas"]`'s own `:hover` outline (non-interactive canvases — `config.options.events: []`, or disabled tooltips without zoom or sync — omit the hover outline while keeping `:focus-visible`). Unlike the tokens above, this one is a real CSS
declaration on a DOM element (the outline is painted by the stylesheet, not by Chart.js), so it is
consumed directly with no `getComputedStyle` bridging; it is an inline `var()` fallback at the point
of use, so it can be set on the element or any ancestor, and left unset the outline is exactly the
`--lr-border-width-thin` it always was. `--lr-chart-canvas-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))`) independently controls that outline's color;
it follows a set `--lr-chart-grid-color`, but left unset it stays on the control-grade
`--lr-color-border` rather than the grid lines' decorative `--lr-color-border-subtle` default.

`--lr-chart-pattern-step` (default `var(--lr-space-2xs)`) is the tile size of the texture painted on
`[part="legend-swatch"]` while `forced-colors: active` matches — the legend half of the non-colour
encoding described under "The categorical series ramp" above, and the reason repeated system colours
stay tellable apart in the DOM legend. It has no effect outside forced colors, where the swatch is a
plain colour chip. It scales the tile, not the mark inside it: the stripe/crosshatch line width
stays `--lr-border-width-thin` and the `dots` radius stays absolute, so a larger step spaces those
marks further apart rather than thickening them (the percentage-based `checker` variant is the one
that scales with the step). It does not touch the **canvas** pattern, whose 8×8 bitmap geometry is
part of the encoding algorithm and is not themeable. Unlike
the properties above it is declared by the shadow stylesheet on the swatch itself, not inherited
from the host, so setting it on `lr-chart` does nothing — override it through the part:

```css
lr-chart::part(legend-swatch) {
  --lr-chart-pattern-step: 0.5rem;
}
```

Plus shared `--lr-space-xs`.

The mirrored Chart styling hooks are also available on all nine tags. All canvas-bound values are
resolved to concrete colors/CSS-pixel numbers on every draw; `rem` uses the live root font size and
`em` uses the chart's own font size rather than a hard-coded conversion.

- `--border-color-1`, `--border-color-2`, `--border-color-3`, `--border-color-4`,
  `--border-color-5`, `--border-color-6` — first six dataset/slice stroke colors, each falling back
  to matching `--lr-color-chart-N`
- `--fill-color-1`, `--fill-color-2`, `--fill-color-3`, `--fill-color-4`, `--fill-color-5`,
  `--fill-color-6` — first six dataset/slice fill colors, with the same Lyra
  palette fallbacks. A directly authored fill is used as-is; an unoverridden line-area fallback
  retains Lyra's translucent area treatment
- `--border-radius` → `--lr-radius`; `--border-width` → `--lr-border-width-thin`
- `--grid-border-width` → `--lr-border-width-thin`; `--grid-color` →
  `--lr-chart-grid-color`
- `--line-border-width` → `--lr-border-width-medium`; `--point-radius` → `--lr-space-2xs`

**Optional peer deps:** `chart.js` (mandatory peer, lazy-imported on every `connectedCallback()`
regardless of options), `chartjs-plugin-zoom` (lazy-imported *additionally* only when `zoomable` is
— or later becomes — `true`; never fetched for a chart that keeps `zoomable` unset/false; both the
`^2.0.0` line, which pulls in `hammerjs`, and the dependency-free `^3.0.0` line are supported),
`chartjs-plugin-datalabels` only when `data-labels` or
`stack-totals` is enabled, and `chartjs-plugin-annotation` only when `annotations` contains a usable
entry. Each capability load is memoized once per page, registering only the tree-shaken
controller/element/scale subset actually used. A failed zoom, data-label, or annotation peer is not
a failed chart: the canvas, legend, and accessible alternative remain usable; the requested
enhancement is disabled and a localized static `feature-warning` is visibly rendered and
announced. In particular, unavailable data labels do not remove generated table totals.

```html
<lr-chart type="line" x-label="Day" y-label="kWh"></lr-chart>
<script>
  const c = document.querySelector('lr-chart');
  c.labels = ['Mon', 'Tue', 'Wed'];
  c.datasets = [{ label: 'Production', data: [12, 19, 7], color: '#2563eb' }];
</script>
```

**Known gotchas:**
- supported `type` values are normalized before reaching Chart.js; unknown runtime attribute or
  property values fall back to `bar`. Each typed `lr-*-chart` tag supplies its named chart type as
  a default while retaining the mirrored writable `type` surface.
- a built-in `ThemeWatcher` automatically rethemes an already-drawn chart when its canvas theme
  changes after `prefers-color-scheme` flips or an ancestor's
  `class`/`style`/`data-theme`/`data-color-scheme` attribute mutates (coalesced to one redraw, with
  unchanged theme inputs skipped). `refreshTheme()` stays public for out-of-band changes those
  signals can't observe.
- the focusable canvas is an interactive `application`, not a static image: Arrow keys move through
  finite data, Home/End jump to the endpoints, and Enter/Space activates the current datum. Its
  localized `aria-roledescription` identifies the application as a chart; the generated table is
  the non-canvas alternative.
- generated `scales` are keyed off the *effective* type (`config.type` ?? `type`, see
  `effectiveType()`) and are type-appropriate: no scale at all for `type="pie"`/`"doughnut"` (true of
  `<lr-chart type="pie">` directly, not just the `lr-pie-chart`/`lr-doughnut-chart` subclasses),
  and a single radial `r` scale (respecting `withoutZeroBaseline`) for `type="radar"`/`"polarArea"`
  (`lr-radar-chart`/`lr-polar-area-chart`), instead of always generating the cartesian `x`/`y`/
  `y2` block. `xLabel`/`yLabel`/`y2Label` are still silently inert for all four of those types (a
  radial scale and "no scale" both have nowhere to put an axis title) — reach a titled radial scale
  only via raw `config`.
- `annotations` loads and registers `chartjs-plugin-annotation` on first actual demand; consumers
  do not hand-register it or route ordinary reference lines/bands through raw `config`. A chart
  with no usable annotations never requests the peer. Raw `config` remains the escape hatch for
  plugin-specific annotation options outside the declarative surface.
  Declarative labels use a surface-colored glyph outline to stay readable over plot marks and bands
  without covering nearby data with a label background.
- while the `chart.js` peer is resolving, `render()` swaps in a `<lr-skeleton shape="rect">` for
  the canvas, and the **host element itself** (not the skeleton) carries `aria-busy="true"` — set/
  cleared in `updated()` off the private `loading` state (same lazy-load pattern as
  `lr-graph`/`lr-map`/`lr-flag`). Chart.js's own ~1000ms draw-in animation only ever fires on
  initial construction or a type change that rebuilds the `Chart` instance (every in-place data
  update already passes `'none'` to `Chart#update()` and never animates regardless); that
  construction-time animation is additionally skipped when `without-animation` is set or under
  `prefers-reduced-motion: reduce`.
  The raw `config` passthrough is deep-merged with `__proto__`/`constructor`/`prototype` keys skipped
  unconditionally, so a JSON-sourced `config` (e.g. parsed from an API response) can't reach up and
  pollute `Object.prototype` through the merge.
- lazy-redraw + change gating: with `IntersectionObserver` available, canvas construction waits
  for its first delivered visibility decision. Off-screen charts remain unconstructed until
  visible, and later off-screen property changes skip redraws until visibility returns. Without
  the observer, drawing starts when the peer and canvas are ready. An empty delivered callback
  retains the visible fallback. Peer loading and accessible DOM may settle while visibility is
  pending. Independently, `updated()` only reaches
  Chart.js when at least one of `type`, `labels`, `datasets`, `preparedData`, `viewport`, `selectedPointId`,
  `sampling`, `maxRecords`, `grid`, `axes`, `size`, `indexAxis`,
  `hiddenDatasets`, `datasetKeys`, `hiddenDatasetKeys`, `legendPosition`, `min`, `max`, `plugins`,
  `scaleType`, `annotations`, `syncGroup`, the internal resolved auto legend
  position, `valueFormatter`, `formatter`, `tooltipTitleFormatter`, `tooltipFooterFormatter`, `area`,
  `height`, `xLabel`, `yLabel`, `y2Label`, `withoutZeroBaseline`,
  `stacked`, `stackedAxes`, any `without*` control, `dataLabels`, `stackTotals`, `config`, the parsed
  slotted config, `zoomable`, `zoomAxis`, `zoomLimits`, `locale`, `strings`, or the internal loading state actually changed in
  that update (so an
  unrelated property/state update draws nothing; an unnamed `requestUpdate()` also refreshes
  prepared input when set). Resize callbacks
  ignore unchanged inline sizes and coalesce into one animation-frame task; a responsive legend
  position change and its reactive update share that same single redraw. `refreshTheme()`, resize,
  optional-plugin completion, and histogram data changes all use the same connected/visible gate.
  A theme refresh may still rerender the cheap DOM legend while off-screen so its computed swatches
  do not go stale, but it does not repaint the canvas there.
- Chart.js receives `effectiveLocale`; generated summary values use the same locale. Cartesian y/y2
  axes swap logical sides under RTL, and host `aria-label` is forwarded to the canvas and data-table
  caption.

---
