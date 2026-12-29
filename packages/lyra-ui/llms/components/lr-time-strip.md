<!-- GENERATED from llms/data/lr-time-strip.md -->

# `lr-time-strip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-time-strip.js';` (stable alias, registers tag)
- **Class** `LyraTimeStrip`, unregistered from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `33.10.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 21 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-time-strip`

Use a numeric axis to display intervals. Choose the units and origin for
`min` (default `0`), `max` (default `100`), and all positions. For a day measured in elapsed minutes, set `max`
from its actual duration, including daylight-saving changes. Gaps stay empty.
Set `withEmptyAxis` (`with-empty-axis`) to show the track, ticks and summary when a valid
axis contains no intervals. The legend appears when there are categories or bands to explain;
set `withoutLegend` (`without-legend`, default `false`) to omit it when the application explains
the categories itself, as on `lr-heatmap`. Segment colors, names, the summary and the table stay.
By default an empty strip shows the localized empty state.
Intervals intersecting the axis are clipped. Overlaps share a row by default.
Set `laneMode` (`lane-mode`) to `pack` to separate overlapping segments into rows.
Segments that touch at an endpoint can share a row. The table reports visible endpoints.
Assign new arrays when data changes.

```html
<lr-time-strip id="periods" min="0" max="120" label="Room use"
  lane-mode="pack" mark-label-placement="top"></lr-time-strip>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-time-strip.js';
  const strip = document.querySelector('#periods');
  strip.kinds = [
    { kind: 'occupied', label: 'Occupied', color: 'var(--lr-color-brand-fill-quiet)',
      edgeColor: 'var(--lr-color-brand-fill-loud)' },
    { kind: 'unobserved', label: 'Unobserved', height: 0.6, style: 'pattern' },
  ];
  strip.segments = [
    { start: 5, end: 35, kind: 'occupied', label: 'Workshop', shortLabel: '+10 min' },
    { start: 25, end: 50, kind: 'occupied', label: 'Setup',
      hatch: { label: 'Shared reservation' } },
    { start: 60, end: 100, kind: 'unobserved' },
  ];
  strip.annotations = [{ start: 5, end: 50, label: 'Room reserved' }];
  strip.edges = [{ start: 25, end: 35, label: 'Extension' }];
  strip.bands = [{ start: 0, end: 15 }, { start: 95, end: 120 }];
  strip.bandLabel = 'Outside opening hours';
  strip.bandPlacement = 'top';
  strip.marks = [{ value: 50 }, { value: 60, label: 'Shift change' }];
  strip.ticks = [{ value: 0, label: 'Start' }, { value: 120, label: 'End' }];
  const origin = Date.parse('2026-03-29T01:00:00+01:00');
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset',
  });
  strip.positionFormatter = minutes => clock.format(origin + minutes * 60_000);
</script>
```

Set `color` or `edgeColor` on a segment to override its kind's fill or thin inset edge.
Each kind accepts a `height` fraction from 0 to 1 and a `style` of `solid`, `outline`,
or `pattern`. On solid segments, set `hatch: { label, color? }` on the kind or segment
to overlay diagonal strokes. Give the hatch a localized label to describe its meaning.
The default stripe color is the theme text color. A segment can clear an inherited
hatch with `hatch: null`. The legend counts visible segments and identifies the hatch.
Hatch labels also appear in segment details and the table. The hatch remains visible
with system colors in forced-colors mode. Matching textures keep each kind identifiable in the
strip and legend.

Mouse or pen hover shows a segment's details; a touch contact does not. Moving keyboard focus to a
segment replaces details left open by a stationary pointer over another segment.
Left and Right inspect adjacent segments in the reading direction. In packed mode,
Up and Down move to the closest segment by midpoint in the adjacent row. Home and End
inspect the first and last segments. Escape dismisses the tooltip. Set `summary` to supply a domain-specific summary in the caller's language. Set `summaryDisplay`
(`summary-display`, default `'visible'`) to `'hidden'` to hide the summary visually while keeping it
in the accessibility tree. Set `autoThin` (`auto-thin`, default `false`) to thin crowded axis ticks
and drop narrow or overlapping visual annotations to fit the measured track width; every annotation
remains in the accessible data table.

`positionFormatter(value, role)` converts each numeric position to text. The strip supplies
`start` and `end` for the endpoints of segments, bands, annotations and edges after clipping,
`tick` for axis ticks and both domain bounds in the summary, and `mark` for point marks.
Existing one-argument formatters still work. For a half-open interval on a whole-day axis,
subtract one day only for the `end` role to show the last included date in the tooltip,
accessible name and table. Geometry uses the original numeric coordinates. Choose the
time zone, origin and unit in the callback. A formatter that throws or returns blank or non-string text falls back
to the supplied tick label or the locale-formatted number. Negative zero is passed and displayed
as `0`. The interval count stays numeric.
Tick labels use available space between adjacent positions and show an ellipsis when needed.
The full text remains available in the tick's text content and native tooltip. When multiple
ticks share a position, the first supplies the visible label.

Set `shortLabel` to paint a compact annotation inside a segment. Its full text accompanies
the segment name in the tooltip and table even when the interval is too narrow to show it.
Short labels sit at inline start. Set `--lr-time-strip-label-justify: center` to center them.
The rounded, inset surfaces leave the interval fill visible. Use `::part(segment-label)`
and `::part(annotation-text)` to style them.
Use `annotations` to center text over independent intervals, including across segments
and gaps. Each annotation takes `{ start, end, label }`, clips to the visible axis,
and shows an ellipsis when its interval is too narrow. The full label and visible endpoints
appear in the table.

Use `bands` for intervals that share a thin lane. `bandPlacement` (`band-placement`)
accepts `top` or `bottom` (default). `bandLabel` (`band-label`) names the lane in the legend.
The legend counts visible bands separately.

Use `marks` for lines at finite values within the axis. The default `markLabelPlacement`
(`mark-label-placement`) is `none` and draws lines for marks with nonblank names.
Set it to `top` or `bottom` to show labels above or below the plot. A mark with no
nonblank label uses `positionFormatter`, then the locale-formatted number. Neighboring
labels stagger over two rows and use an ellipsis when crowded. The first mark at a
position supplies the visible label. Bands and marks appear in the table even when
there are no segments. The Start column gives the position of a point mark.

The `table` property and attribute default to `disclosure` for a native “Chart data”
disclosure. Set `table="hidden"` to keep the native table available to assistive technology
without a visible control, or use `table="none"` when an equivalent accessible view is
provided elsewhere. The strip summary and inspection remain available in all modes.

**CSS parts:** `base` wraps the named group. `track` contains each focusable `segment`
and its optional `segment-label`. `annotation` spans a labeled interval and `annotation-text` styles its rounded text label.
`tooltip` shows the inspected segment. Each `band` occupies an interval in the
`band-lane`. A `mark` crosses the track at one position. Visible `mark-label`
text appears in the `mark-label-lane`.
`edge` marks an interval and `tick` labels an axis position. `legend` and `summary`
describe the data. `table-disclosure` and `table-summary` style the disclosure and its
trigger. `table` exposes the alternative view, and `empty` displays the empty state. `limit` is a
localized notice shown when an assigned array exceeds the input limit of 10,000 entries or 50,000 values.

**Custom properties:** Set `--lr-time-strip-height` (default `var(--lr-size-1-5rem)`)
to change the height of each row, `--lr-time-strip-track-bg` (default `transparent`) and
`--lr-time-strip-track-radius` (default `0`) to style the primary track (under
`forced-colors: active`, `[part="track"]` automatically paints a `Canvas` fill and `CanvasText`
border), `--lr-time-strip-segment-border` (default `transparent`) for the default segment inset border,
`--lr-time-strip-segment-separator` (default `none`) for a border shorthand between two segments
that touch (none after the last one or before a gap; outlined segments keep their own border), `--lr-time-strip-segment-radius` (default `0`) for segment corner radius,
`--lr-time-strip-segment-min-inline-size` (default `0`) for a minimum segment width,
`--lr-time-strip-band-color` (default `var(--lr-color-text)`) and `--lr-time-strip-band-height`
(default `var(--lr-space-2xs)`) for secondary intervals, `--lr-time-strip-mark-border` (default
`var(--lr-border-width-thin) solid var(--lr-color-text)`) for point marks,
`--lr-time-strip-tick-color` (default `inherit`) for axis ticks, and `--lr-time-strip-edge-color`
(default `inherit`) for edge underlines.

- **`components-data-time-strip-time-strip-contracts`** — Interval, axis position, and segment appearance types.
  Import the types from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js`.

  `LyraTimeStripEdge {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
  }`
  (deprecated name with the same fields: `TimeStripEdge {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
  }`)

  `LyraTimeStripSegment {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
    readonly kind: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: LyraTimeStripHatch | null;
    readonly shortLabel?: string;
  }`
  (deprecated name with the same fields: `TimeStripSegment {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
    readonly kind: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: LyraTimeStripHatch | null;
    readonly shortLabel?: string;
  }`)
  The segment inherits `start`, `end`, and `label` from `LyraTimeStripEdge`.

  `LyraTimeStripAnnotation {
    readonly start: number;
    readonly end: number;
    readonly label: string;
  }`
  (deprecated name with the same fields: `TimeStripAnnotation {
    readonly start: number;
    readonly end: number;
    readonly label: string;
  }`)
  The annotation inherits `start` and `end` from `LyraTimeStripEdge`.

  `LyraTimeStripTick {
    readonly value: number;
    readonly label: string;
  }`
  (deprecated name with the same fields: `TimeStripTick {
    readonly value: number;
    readonly label: string;
  }`)

  `LyraTimeStripMark {
    readonly value: number;
    readonly label?: string;
  }`
  (deprecated name with the same fields: `TimeStripMark {
    readonly value: number;
    readonly label?: string;
  }`)

  `LyraTimeStripBandPlacement` accepts `'top' | 'bottom'`.
  `LyraTimeStripLaneMode` accepts `'single' | 'pack'`.
  `LyraTimeStripMarkLabelPlacement` accepts `'none' | 'top' | 'bottom'`.
  `LyraTimeStripPositionFormatter` takes a numeric position and an optional `LyraTimeStripPositionRole`.
  `LyraTimeStripPositionRole` accepts `'start' | 'end' | 'tick' | 'mark'`.
  `LyraTimeStripTable` accepts `'disclosure' | 'hidden' | 'none'`.
  `LyraTimeStripStyle` accepts `'solid' | 'outline' | 'pattern'`; only a `solid` kind paints a hatch.

  `LyraTimeStripHatch {
    readonly label: string;
    readonly color?: string;
  }`
  (deprecated name with the same fields: `TimeStripHatch {
    readonly label: string;
    readonly color?: string;
  }`)

  `LyraTimeStripKind {
    readonly kind: string;
    readonly label?: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: LyraTimeStripHatch;
    readonly height?: number;
    readonly style?: LyraTimeStripStyle;
  }`
  (deprecated name with the same fields: `TimeStripKind {
    readonly kind: string;
    readonly label?: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: LyraTimeStripHatch;
    readonly height?: number;
    readonly style?: LyraTimeStripStyle;
  }`)
