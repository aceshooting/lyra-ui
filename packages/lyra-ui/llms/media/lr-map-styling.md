**CSS parts:** `base`, `container`, `layers-control`, `layers-trigger`, `layers-panel`, `coordinate-menu-popup` (the coordinate menu), `playback-controls` (the transport row),
`playback-toggle` (play/pause), `playback-position` (scrubber), `playback-time` (elapsed time and
duration), `playback-rate` (speed selector), `playback-follow-button` (camera-follow toggle),
`legend`, `legend-stack`, `legend-disclosure`, `legend-disclosure-icon`,
`legend-group`, `legend-group-heading`, `legend-swatch`, `legend-toggle`,
`legend-toggle-hidden`, `legend-gradient`, `legend-lo`,
`legend-hi`, `legend-ticks`, `legend-tick`, `legend-derived`, `legend-limit`, `anchor`,
`anchor-body`, `anchor-close`, `anchor-close-icon`, `hover-readout`, `marker`, `popup`, `popup-content`, `popup-close-button`, `attribution`,
`attribution-toggle`, `attribution-content`, `navigation`, `zoom-in`, `zoom-out`, `compass`, `scale`,
`geolocate`, `geolocate-control`, `controls`, `controls-top`, `controls-bottom`, `controls-top-left`, `controls-top-right`,
`controls-bottom-left`, `controls-bottom-right`, `zoom-in-icon`, `zoom-out-icon`, `compass-icon`,
`geolocate-icon`, `geolocate-waiting`, `geolocate-active`, `geolocate-background`, `geolocate-error`,
`globe-control`, `globe-button`, `globe-icon`, `terrain-control`, `terrain-button`, `terrain-icon`,
`attribution-link`, `attribution-expanded`, `controls-attribution-expanded`,
`configuration-error`, `limit` (localized notice shown while only the first 2,000 markers or the first 16 open
`lr-map-anchor` children are placed), `error`, `scene-panel`, `scene-toggle`, `scene-list`, `scene-item`,
`scene-pagination`, `scene-status`.

| Scene part | Description |
| --- | --- |
| `scene-panel` | Accessible section containing accepted scene text controls and status. |
| `scene-toggle` | Native button that expands or collapses the scene object list; its visible name stays `mapScene` (`Scene objects`) while `aria-expanded` reports the state. |
| `scene-list` | List containing the current page of accepted scene objects. |
| `scene-item` | An object's interactive native button or noninteractive text row. |
| `scene-pagination` | Previous/next page buttons and localized page summary, present when more than one page exists. |
| `scene-status` | Localized accepted-scene or rejected-update status text. |

Before native construction, `initialization-placeholder` is the stable surface and
`initialization-skeleton` is its decorative skeleton. `initialization-controls` also exposes `controls`;
its rows expose `controls-top` and `controls-bottom`, and each `initialization-corner` also exposes its
matching corner token. `initialization-control` outlines explicitly requested controls, with
`initialization-navigation`, `initialization-scale`, `initialization-geolocate`,
`initialization-attribution`, `initialization-globe` or `initialization-terrain` identifying the kind.
Placeholder corners and order follow those options;
implicit default attribution has no placeholder. Once the map is constructed, the activation surface
and skeleton are gone, but `initialization-controls` stays (`aria-hidden`, inert, no pointer events)
with outlines only for requested controls whose lazy code is still installing. Those controls load and
install in one pass, so their outlines are removed together when the pass settles, whether every
control installed or one failed; a later `controls` change replaces them and disconnecting clears them.
Already installed controls gain no outline. Outlines paint with the same glass or solid surface material
as the installed controls, so the swap does not change their fill. For `initialization="interaction"`,
`initialization-activate` starts the map and `initialization-activate-label` styles its visible label.
Hiding that label retains the button's localized accessible name. Three tokens cover the same
without part rules: `--lr-map-initialization-placeholder-bg` (default `transparent`) fills the
placeholder, `--lr-map-initialization-skeleton-display: none` suppresses the skeleton (default
`inline-block`), and `--lr-map-initialization-activate-label-display: none` hides the visible prompt
(default `inline`) while the covering button keeps its name. Pick mode renders `pick-controls` with
`pick-center` and `pick-cancel`; draw mode renders `drawing-controls` with `drawing-add`,
`drawing-undo`, `drawing-complete`, `drawing-cancel` and the `drawing-status` vertex count (plus
`drawing-summary` with `drawingMeasurements`; after the controls first render, later changes to
either are announced politely, coalesced while a vertex is dragged), vertex editing renders `drawing-handles` containing
one `drawing-vertex` per editable vertex, and `drawingMeasurements` renders `drawing-measurements`
holding the `drawing-measurement` labels.
Configuration problems (hash, control, export, data-layer, feature-state and drawing messages) render as stacked
`configuration-error` banners above the map. Pick and drawing action bars reserve space for the legend,
scene panel and native corner controls. When a focused action disappears, focus moves to a surviving
action, the map canvas or the initialization button. Disabling the map also disables marker activation
and legend toggles.
The compact attribution summary has a decorative, current-color information glyph and retains
MapLibre's accessible name, keyboard/touch disclosure behavior and attribution links. To make
only this control compact, scope the shared target-size token to its public wrapper:

```css
lr-map::part(attribution) { --lr-icon-button-size: var(--lr-size-24px); }
```

Keep that target at least 24px in both axes. This leaves navigation controls at their existing size.

Tokens alone, without part rules, give a round credits button that opens into a panel in its corner,
and a scale that is centred text without a ruler:

```css
lr-map {
  --lr-map-attribution-toggle-size: 2.25rem;
  /* Half the button: a circle while closed, rounded panel corners while open. */
  --lr-map-attribution-radius: 1.125rem;
  --lr-map-attribution-compact-padding: 0;
  --lr-map-attribution-expanded-padding: var(--lr-space-xs) var(--lr-space-s);
  --lr-map-attribution-max-inline-size: 20rem;
  --lr-map-scale-bar-display: none;
  --lr-map-scale-radius: var(--lr-radius-pill);
}
```

```ts
map.controls = { scale: true, attribution: { compact: true, initialExpanded: false } };
```

The credits wrap inside the panel, beside the button, in either text direction and in any corner
(`controls.attribution.position`). Add `--lr-map-attribution-border` and
`--lr-map-attribution-shadow` for a frame; `--lr-map-scale-min-inline-size` widens the scale around
its centred text. Leave `--lr-map-attribution-toggle-radius` and `--lr-map-control-radius` unset, or
set the first to `var(--lr-radius-pill)`, to keep the hover fill round.

`geolocate-control` targets the native geolocation control's whole wrapper; `geolocate` remains its
button. Apply layout offsets to the wrapper to avoid enlarging the button's painted group.
`attribution-content` targets the credits inside `attribution`, separately from `attribution-toggle`.
For example, a host can place a bounded, scrollable credits panel above the compact toggle without
changing the control's footprint when it opens:

```css
lr-map::part(geolocate-control) { margin-block-end: var(--lr-space-2xl); }
lr-map::part(attribution-content) {
  position: absolute;
  inset-inline-end: 0;
  inset-block-end: calc(100% + var(--lr-space-xs));
  inline-size: var(--lr-size-16rem);
  max-block-size: var(--lr-size-8rem);
  overflow: auto;
  background: var(--lr-color-surface);
}
```

Choose panel bounds that fit the map's allocation and keep required provider credits reachable.

`controls` targets the native control container; `controls-top` and `controls-bottom` are independent
row grids. `controls-top-left`, `controls-top-right`,
`controls-bottom-left` and `controls-bottom-right` target its corners. Their names match the control
position vocabulary; positioning follows the inherited text direction. Use these parts for corner
insets, gaps and responsive layouts. Icon parts target the native spans: styling `compass-icon`
preserves the engine's bearing rotation. Geolocation button state adds `geolocate-waiting`,
`geolocate-active`, `geolocate-background` or `geolocate-error` tokens as applicable.
`attribution-link` reaches each credit link. While credits are expanded, `attribution-expanded`
is added to the attribution wrapper, toggle and content, allowing each surface to be styled directly.

`--lr-map-scale-bar-display` defaults to `block`; set it to `none` to hide the ruler while retaining
the distance text. For example:

```css
lr-map { --lr-map-scale-bar-display: none; }
lr-map::part(controls-bottom-right) { gap: var(--lr-space-s); }
lr-map::part(compass-icon) { color: var(--lr-color-brand); }
lr-map::part(attribution-link) { padding-inline: var(--lr-space-xs); }
lr-map::part(attribution-toggle) { background: transparent; }
```

Corner spacing also includes each control's margin; reset those public wrapper margins when
replacing them with a corner gap. Keep required credits visible and controls within the map.

When any attribution in the container is expanded, `controls-attribution-expanded` is added to
that container, both rows and all four corners. Compound part selectors can therefore reflow the
corners without observing shadow DOM. This bounded example stacks the two bottom corners on narrow
viewports; choose the breakpoint and footer reservation for the application:

```css
@media (max-width: 40rem) {
  lr-map::part(controls controls-attribution-expanded) {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: var(--lr-space-s);
  }
  lr-map::part(controls-top controls-attribution-expanded),
  lr-map::part(controls-bottom controls-attribution-expanded) { display: contents; }
  lr-map::part(controls-bottom-left controls-attribution-expanded),
  lr-map::part(controls-bottom-right controls-attribution-expanded) { position: static; }
  lr-map::part(controls-bottom-left controls-attribution-expanded) { align-self: flex-start; }
  lr-map::part(controls-bottom-right controls-attribution-expanded) { align-self: flex-end; }
}
```

Map content is clipped to its allocation. The host application owns stacking relative to page
siblings and the stacking contexts established by its ancestors.

`legend` is a localized `role="group"` containing a real list associated to the map canvas with
`aria-describedby`; each entry is a `listitem`, decorative swatches are inert/accessibility-hidden,
and the overlay is bounded to the map allocation with scrolling and long-label wrapping.
A swatch rendering an entry's `icon` carries `data-icon="true"`, paints the glyph in that entry's
own colour through `currentColor`, and drops the colour block, its border and the `pattern`
overlay — all three would sit on top of the shape they identify. The glyph stays decorative: the row's
visible label carries its meaning. That association is advertised only while it is true — while
the selected optional map peer is still loading, and after any failure, there is no map
container in the tree, so `legend` withholds `aria-controls` rather than leaving a dangling
idref.
Under `legendInteractive`, a row carrying a `value` wraps its swatch and label in a
`legend-toggle` `button` with `aria-pressed` rendered as the literal `"true"`/`"false"` — never
omitted, because a missing attribute reports "not a toggle button" rather than "unpressed". Setting
`legendControlRole="checkbox"` renders the SAME `button` with `role="checkbox"` and `aria-checked`
(also always the literal `"true"`/`"false"`) in place of `aria-pressed`, and nothing else about the
row changes. The button's accessible name is its own visible label (caller-supplied data, so
deliberately not localized), scoped by the legend's own localized group name; no `aria-label`
restates the state, which would make assistive tech announce it twice. A hidden row's button
additionally carries the
`legend-toggle-hidden` token — state lives in the part name, so `::part(legend-toggle-hidden)` is a
reachable hook — and dims only its `aria-hidden` swatch while re-colouring the label through the
quiet text token, so the label keeps AA contrast rather than fading with the whole button. In
forced colors the hidden row falls back to `line-through`, which survives a system-color collapse.
Each activation is announced through the shared light-DOM polite live region, using the same
`legendTypeShown`/`legendTypeHidden` strings `lr-graph-legend` announces with.
Under `legendCollapsible`, `legend-disclosure` is a native `button` whose **visible localized text
is its accessible name** and whose `aria-expanded` renders the literal `"true"`/`"false"` — never
omitted — with `aria-controls` naming the row list in the same shadow root (idrefs do not cross
shadow boundaries, so this is deliberately not an idref into the light DOM). It carries the shared
`--lr-icon-button-size` hit-area floor, and `legend-disclosure-icon` is the decorative chevron it
rotates: the shared icon set ships one right-pointing glyph and asks callers to rotate the wrapping
part, so collapsed points along the reading direction and expanded points down in both directions.
The rotation runs on `--lr-transition-fast`, which the token layer already flattens under
`prefers-reduced-motion`. A collapsed panel hides its gradient, rows, `legend-limit` summary and
trailing `legend` slot with the plain `hidden` attribute, so they leave layout, the accessibility
tree and the tab order together.
When at least one entry carries a `group`, each consecutive run renders inside `legend-group`
(`role="group"`, named by its own `legend-group-heading` through `aria-labelledby`) and **each run
gets its own `role="list"`**, because a `list` may only own `listitem`s — a `group` sitting directly
inside the outer list is an `aria-required-children`/`aria-required-parent` violation. The outer
container therefore drops its own `role` in that case; a legend with no groups keeps the single
`role="list"` it has always had. Row `aria-posinset`/`aria-setsize` stay whole-key values inside a
section: `aria-setsize` already reports the *input* count so a bounded key stays honest, and a
dropped row carries no attributable group, so a section adds a labelled sub-region without
renumbering the key.
`legend-limit` is the localized bounded-projection summary. If every authored row is rejected, it
displays the localized empty state. The five peer-chrome parts project stable Lyra names onto MapLibre-generated DOM without erasing peer-supplied part tokens;
`marker` retains a 24px minimum target in both axes even when a peer/custom marker has no intrinsic
content size. `popup-close-button` is the generated close control on an open marker popup, named `Close {label}`
(`mapCloseWithLabel`) with the marker's label so several open popups stay distinguishable. `error` is ordinary localized visible
text rendered in place of `container` for four distinct states: explicit style required, optional
peer unavailable, owner-realm WebGL2 unavailable, or initialization failed. A post-mount failure is
appended to the document's pre-mounted `[data-lr-live-region="assertive"]` sink rather than making
shadow chrome live; raw caught errors are never exposed.

**Standard peer controls:** after `lr-map-load`, narrow `.map` to the selected engine's `Map`.
For the default engine, import `NavigationControl` from `@aceshooting/lyra-map/controls/navigation`
and `ScaleControl` from `@aceshooting/lyra-map/controls/scale`, then use `addControl(new NavigationControl(), 'bottom-right')` and
`addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')`. No document-level peer CSS or
shadow-root modification is needed: navigation buttons, compass glyph, scale bar and control
corners are styled with Lyra tokens. The corners follow inline start/end under RTL. The legend
reserves vertical room for these controls and attribution, including after resize or removal.
Attribution also reserves legend space when it is the only control. Opposing occupied corners
share the available width, so expanded attribution wraps without covering a scale or navigation
control on the other side; controls stay aligned to their logical edge in both text directions.
Prefer the declarative `controls` property (`controls = { navigation: true, scale: { unit: 'metric' } }`),
which does the dynamic import, `addControl()` and removal for you; the imperative route below stays
supported for controls it does not cover, such as fullscreen.
Navigation exposes `navigation`, `zoom-in`, `zoom-out`, and `compass` parts; the scale exposes `scale`.
Button names update through `zoomIn`, `zoomOut`, and `mapResetNorth` locale strings. MapLibre retains
keyboard activation, compass rotation, zoom limits, scale units and viewport updates. No controls
other than default attribution are created until declared in `controls` or added by the application.

Navigation, scale, attribution and the legend follow the surrounding Glass or Solid surface
treatment. Their decorative filtering leaves native control behavior and map data paint intact.
The legend keeps its material stationary while its public surface scrolls. Solid, unsupported
filtering, reduced transparency, increased contrast and forced colors use opaque surfaces.
Remove opaque `background` overrides on these parts to allow the shared material to paint;
geometry and foreground overrides remain available through the existing public parts and tokens.

**Themeable custom properties:**

- `--lr-map-height` (default `var(--lr-size-24rem)`) — host block size, shared with the optional
  pre-upgrade reservation stylesheet. An explicit outer `block-size` still wins.
- `--lr-map-choropleth-fill-opacity` (default `0.75`) — fill opacity for the declarative
  `choropleth` layer and polygon fills in every `dataLayers` entry, a number or percentage clamped
  into `[0, 1]`. It intentionally inherits from
  an ancestor, so one scoped declaration rethemes every nested map without setting each host.
- `--lr-map-hidden-category-opacity` (default `0.15`) — opacity a category listed in
  `hiddenCategories` is muted to in the rendered MapLibre paint: `circle-opacity` and
  `circle-stroke-opacity` on the points layer and `icon-opacity` on the point-icon symbol layer.
  On categorized lines and polygon outlines, the token multiplies the configured `line-opacity`.
  Like the fill-opacity token it is read from the resolved cascade on every paint, because MapLibre
  draws to a WebGL canvas the CSS cascade never reaches, and it inherits from an ancestor. A
  `kind: 'heatmap'` entry is out of scope: a density surface has no per-category field to mute.
- `--lr-map-legend-hidden-swatch-opacity` (default `0.5`) — opacity of a hidden interactive legend
  row's decorative swatch. Only the `aria-hidden` swatch dims; the label re-colours through
  `--lr-color-text-quiet` instead, so it never drops below 4.5:1.
- `--lr-map-drawing-color` (default `var(--lr-color-brand)`) — color of the temporary drawing, its
  rubber band and the vertex handles. Read from the resolved cascade, so a theme change repaints it.
- `--lr-map-popup-close-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
  `--lr-map-popup-close-button-hover-color` (default `var(--lr-color-brand)`) — hover background
  and foreground of `popup-close-button`.
- `--lr-map-popup-close-button-active-bg` (default `color-mix(in oklab,
var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`) and
  `--lr-map-popup-close-button-active-color` (default `var(--lr-color-brand)`) — pressed
  background and foreground of `popup-close-button`.
- Scale, attribution, overlay-row, legend-toggle, and numeric tokens — `--lr-map-scale-line-height`
  (with centered `inline-flex` scale layout), `--lr-map-scale-font-variant-numeric`,
  `--lr-map-tabular-nums` (default `tabular-nums`), `--lr-map-scale-backdrop-filter`,
  `--lr-map-control-backdrop-filter`, `--lr-map-control-corner-direction`,
  `--lr-map-control-corner-gap`, `--lr-map-control-row-align`, `--lr-map-attribution-link-gap`,
  `--lr-map-attribution-link-row-gap`, `--lr-map-attribution-shadow`,
  `--lr-map-attribution-backdrop-filter`, `--lr-map-attribution-content-display`,
  `--lr-map-attribution-popover-position`, `--lr-map-attribution-popover-inset-block-end`,
  `--lr-map-attribution-popover-inset-inline-end`, `--lr-map-attribution-popover-inline-size`,
  `--lr-map-attribution-popover-max-block-size`, `--lr-map-attribution-popover-overflow`,
  `--lr-map-attribution-popover-padding`, `--lr-map-attribution-popover-border`,
  `--lr-map-attribution-popover-radius`, `--lr-map-attribution-popover-bg`,
  `--lr-map-attribution-popover-shadow`, `--lr-map-attribution-popover-backdrop-filter`,
  `--lr-map-legend-backdrop-filter`, `--lr-map-legend-toggle-gap`,
  `--lr-map-legend-toggle-radius`, `--lr-map-legend-toggle-color`,
  `--lr-map-legend-toggle-hover-bg`, `--lr-map-legend-toggle-active-bg`,
  `--lr-map-anchor-close-color`, and `--lr-map-anchor-close-radius`.
- Shared tokens — `--lr-space-xs/-s`, `--lr-color-surface`, `--lr-color-border` (the navigation
  control group), `--lr-color-border-subtle` (popup, legend and legend-limit rule edges),
  `--lr-shadow`, `--lr-radius`.
