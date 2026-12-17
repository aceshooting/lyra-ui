## Optional chart palette foundations

`@aceshooting/lyra-ui/theme/options/charts.js` exports `LYRA_CHART_PALETTES`,
`getLyraChartPaletteTokens(name)` and `getLyraChartSeriesCue(index)`. The palette names are
`lyra`, `shadcn` and `material`; each has explicit `light` and `dark` data with eight categorical
colors, three sequential stops, and three diverging stops. These are Lyra's own presets. The
categorical set is shared across looks to retain the existing contrast and color-vision separation;
ordered ramps match each look and are also selected by that look’s stylesheet/runtime definition.
The module is pure data/helpers with no chart engine or DOM access.

```js
import { applyLyraStyleScope } from '@aceshooting/lyra-ui/theme.js';
import { getLyraChartPaletteTokens } from '@aceshooting/lyra-ui/theme/options/charts.js';

applyLyraStyleScope(panel, {
  mode: 'dark',
  overrides: getLyraChartPaletteTokens('material'),
});
```

The returned immutable token map composes with other `overrides` using object spread. Existing
canvas charts and `lr-lite-chart` both consume its `--lr-theme-color-chart-1..8` inputs; explicit
series colors and component-local color hooks retain their existing precedence. Scale inputs are
`--lr-theme-color-chart-sequential-1..3` and `--lr-theme-color-chart-diverging-1..3`. Stop 1 is low,
stop 2 is the midpoint and stop 3 is high. Changing chart presets does not change the look or accent.

For custom canvas/SVG drawings, `@aceshooting/lyra-ui/theme/chart-palette.js` exports
`resolveLyraChartPalette(scope, { mode, palette? })` and
`sampleLyraChartScale(scope, scale, position)`. Supply the resolved `light`/`dark` mode explicitly;
`palette` chooses fallback data for missing or invalid scoped tokens. `scope: null` returns
DOM-free preset colors. With a scope, the resolver reads live tokens and resolves CSS expressions
before returning concrete colors safe for both canvas and SVG. Re-resolve after theme changes.

```js
import { resolveLyraChartPalette, sampleLyraChartScale }
  from '@aceshooting/lyra-ui/theme/chart-palette.js';

const palette = resolveLyraChartPalette(panel, { mode: 'dark', palette: 'material' });
const color = sampleLyraChartScale(panel, palette.diverging, 0.75);
context.fillStyle = color;
svgMark.style.fill = color;
```

Sampling uses sRGB interpolation, clamps positions to `0..1`, maps non-finite values to zero,
and returns the exact midpoint at `0.5`. Normalize your numeric domain before sampling; a
meaningful diverging center need not be the arithmetic middle of your domain. Six-digit hex and plain
`rgb()` stops interpolate without a DOM read; with no DOM, other color syntaxes return the nearest stop.
`lr-heatmap` retains its two-endpoint defaults; its `cellColor` callback can consume a precomputed
sampled scale when three-stop or diverging encoding is needed. Resolve/sample once per ramp,
then index cached colors from the callback, avoiding DOM probes per cell.

Use labels and accessible data alongside colors. `getLyraChartSeriesCue(index)` supplies a stable
eight-entry `{ marker, dash }` cycle for custom renderers: `circle`, `square`, `triangle` and
`diamond`, each solid or dashed. Pass a copied `dash` array to canvas `setLineDash()` or join it
for SVG `stroke-dasharray`; render the marker in the chart and its legend. Cues do not install
patterns or change component defaults. Existing charts retain their accessible tables and forced
color encodings. Sequential low-intensity fills and diverging centers may blend into the surface;
show values, labels, or boundaries wherever the distinction conveys information. Do not use
these fills as text colors or assume a color-only plot is accessible.

Ordered scales have a separate contract from categorical series: sequential stop luminance
decreases in light mode and increases in dark mode, with at least 3:1 tonal range between the
endpoints. A diverging midpoint is near-neutral and lighter than both endpoints in light mode,
darker in dark mode; each arm spans at least 3:1 from that midpoint. These are scale-range checks,
not foreground-on-surface contrast guarantees. The eight categorical series retain their 3:1
surface contrast and color-vision separation checks. Use a qualified categorical color or a
separately contrast-tested outline for a required mark boundary; magnitude fill alone is insufficient.

Raw Chart.js datasets accept scoped CSS colors for background, border, point and
hover paint. Use `var(--lr-color-brand)`, `color-mix(...)`, or `light-dark(...)`
as a scalar color, an indexable array entry, or a color callback's return value.
The chart resolves them in its own theme scope and redraws after a theme change.
Canvas gradients, patterns, and the original configuration retain their identities
through color resolution.
