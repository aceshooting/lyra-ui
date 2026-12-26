## Synchronized categorical charts

`lr-chart` and `lr-lite-chart` accept `syncGroup: string = ''` (attribute `sync-group`). Give
related charts the same trimmed, case-sensitive nonempty group to synchronize their visible active
category across pointer interaction and existing keyboard navigation. Empty or whitespace-only
groups preserve native tooltip behavior. Group membership works across arbitrary shadow roots in
one owner document; separate documents, including iframes, remain independent.
The synchronization controller loads on first eligible group use. A lite chart keeps its native
SVG titles until that controller attaches.

Synchronization supports vertical categorical bar and line charts, including multiple series and
stacking. Lite pie and doughnut charts also synchronize by category. Core raw `config` uses its effective type, datasets, index axis and x scale: horizontal,
continuous/time x scales and other chart types do not participate. Match keys are exact unformatted,
nonempty category labels from each chart's own admitted/effective data. Category order may differ;
`xLabel`, axis formatting, source values and pixel coordinates do not determine matches. Duplicate
labels use the first category with an eligible rendered mark on each recipient; the initiating chart
retains the exact category touched. Prefer unique labels to avoid this ambiguity.
Opted-in lite gap marks contribute localized missing-value tooltip rows. Hidden datasets, skipped nulls, non-finite or unrendered values, and zero bars omitted by lite `skipZero` are ineligible.

The source and matching recipients show a decorative `sync-crosshair` and a tooltip, each using its own category position,
eligible series and formatted values. Core retains its native Chart.js canvas tooltip, including
visual options and callbacks; canvas content has no CSS part. Lite exposes its noninteractive
positioned DOM tooltip through `sync-tooltip`. Core
reuses Chart.js tooltip content, including configured callbacks/filter, `formatter`,
`valueFormatter` and title/footer formatters; `withoutTooltip` and effective raw tooltip suppression
still suppress its tooltip while retaining its crosshair. Lite uses its existing `formatter` visual
surface / `pointText` / localized mark message. Within a group the positioned tooltip replaces the
native SVG title tooltip; accessible mark names remain intact. DOM content is text and uses bidi
isolation. Both renderers expose the DOM crosshair and share `--lr-chart-tooltip-bg`,
`--lr-chart-tooltip-color`, `--lr-chart-sync-crosshair-color` (default `var(--lr-color-text)`) and
`--lr-chart-sync-crosshair-width` (default `var(--lr-border-width-thin)`). Overlays stay within their
chart allocation, add no tab stops and respect forced colors. The DOM crosshair and lite tooltip
add no motion; core keeps its existing animation and reduced-motion behavior.

Keyboard focus establishes a category; arrows/Home/End follow existing navigation, including RTL
key behavior. Only the initiating chart performs its usual keyboard announcement. Recipients never
move focus, auto-scroll, announce, change `selectedIndices`, or emit activation events. Click and
Enter/Space keep their activation contract. The latest source interaction owns the group: owner
pointerleave/pointercancel, Escape or keyboard blur out of the navigation surface clears all peers;
a stale leave from an earlier source cannot clear a newer interaction. Missing peer matches clear
that peer. Source chart-content/visibility changes conservatively clear the group, while recipient changes
recompute their own match. Group changes, disconnect, incompatible configuration and adoption
remove membership; reconnect does not restore stale owned state. Resize reprojects geometry and
scroll either reprojects recipients or clears the owning interaction. Numeric/time interpolation,
zoom/pan and selection synchronization are outside this API.

```js
import '@aceshooting/lyra-ui/components/lr-chart.js';
import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
```

```html
<lr-chart sync-group="quarterly" type="line"></lr-chart>
<lr-lite-chart sync-group="quarterly"></lr-lite-chart>
```

Assign each chart's own `.labels` and `.datasets` through property bindings as usual.

## Breaking changes in 23.0.0: removed chart aliases

The aliases removed in 23.0.0 no longer affect rendering: use `size="s"` instead of `compact`,
`zoomable` instead of `zoom`, and `with-data-table` instead of `show-data-table`. Replace
`begin-at-zero="false"` with `without-zero-baseline`; omit both controls to keep the zero baseline.
Box and lite charts use `with-legend` instead of `legend` and continue to hide their legends by default.
Listen to `lr-datum-activate` instead of `lr-point-click` or `lr-point-activate`, and theme canvas tooltip text with
`--lr-chart-tooltip-color` instead of `--lr-chart-tooltip-text`.

For `lr-lite-chart`, use the native host `aria-label`; an explicitly empty host label remains
authoritative. With no host label, `label` and then the generated chart name provide the fallback.
