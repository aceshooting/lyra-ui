import type { Feature, FeatureCollection } from 'geojson';
import type { LyraMapFeatureRequirements, MapLibreSourceDataDiff } from './map-loader.js';
import type { LyraMapFeatureValue } from './map-hit-test.js';
import type { LyraMapFeatureOrigin, LyraMapResolvedFeatureStateTarget } from './map-feature-state-router.js';
import type { LyraMapInteractionOptions } from './map-interaction-options.js';
import type { LyraMapGeolocateControlOptions, LyraMapAttributionControlOptions, LyraMapGeolocationErrorCode, LyraMapGlobeControlOptions, LyraMapTerrainControlOptions, LyraMapNavigationControlOptions, LyraMapScaleControlOptions } from './map-control-options.js';
import type { LyraMapProjection, LyraMapTerrain } from './map-scene-configuration.js';
import type { LyraMapImageExportErrorCode } from './map-image-export-error.js';
import type { LyraMapOverlaySource, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { LyraMapImage } from './map-image-admission.js';
import type { LyraMapLayersControlOptions } from './map-layers-control.js';
import type { LyraMapExternalDataLayer, LyraMapLabelOptions } from './map-data-layer-model.js';
import type { LyraMapPointIconLineCap, LyraMapPointIconLineJoin, LyraMapPointIconMode } from './map-descriptor-values.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';

// Public data, control and event types of `lr-map`.

/** What a completed drawing becomes: cleared (the default) or an edit session of the same shape. */
export type LyraMapDrawingCompleteBehavior = 'clear' | 'edit';

/** What finishing an edit session does: `'clear'` commits and clears it, `'keep'` commits and keeps it open. */
export type LyraMapDrawingFinishBehavior = 'clear' | 'keep';

/** URL fragment form that `hash` reads and writes: a `key=` field, or the engine's unnamed token. */
export type LyraMapHashFormat = 'named' | 'unnamed';

export interface LyraMapImageExportErrorDetail { readonly code: LyraMapImageExportErrorCode; }

/** Existing GeoJSON overlays and explicitly discriminated native external-source families. */
export type LyraMapDataLayer = LyraMapGeoJsonDataLayer | LyraMapExternalDataLayer;

/** Declarative native resources restored after every style replacement. */
export interface LyraMapOverlays {
  readonly sources?: readonly LyraMapOverlaySource[] | undefined;
  readonly layers?: readonly LyraMapOverlayLayer[] | undefined;
}

/** One owner's keyed contribution to the map, merged with `overlays`, `images` and `styleOverrides`. */
export interface LyraMapOverlayGroup extends LyraMapOverlays {
  readonly images?: readonly LyraMapImage[] | undefined;
  readonly styleOverrides?: readonly LyraMapStyleOverride[] | undefined;
}

/** Placement of an overlay group among the others: lower `order` paints first (below). */
export interface LyraMapOverlayGroupOptions {
  readonly order?: number | undefined;
}

/** A caller-authored GeoJSON source diff; feature IDs must be unique and stable. */
export type LyraMapSourceDataDiff = MapLibreSourceDataDiff;

/** Map engine selected before connecting the component. */
export type LyraMapEngine = 'modular' | 'maplibre';

/** A containing ancestor or the visual viewport painted by the canvas while the host stays usable. */
export type LyraMapCanvasTarget = HTMLElement | 'viewport';

/** Non-color encoding retained when a legend entry's authored color is unavailable. */
export type LyraMapLegendPattern = 'solid' | 'diagonal' | 'dots' | 'crosshatch';

/**
 * Presentation role for each keyed `legendInteractive` row's toggle control. See the
 * `legendControlRole` property JSDoc for the full contract.
 */
export type LyraMapLegendControlRole = 'button' | 'checkbox';

/** Where the legend panel sits over the map: a logical corner, or centred on one logical edge. */
export type LyraMapLegendPlacement = 'top' | 'bottom' | 'start' | 'end' | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end';

/** Which native control corners the legend clears: the whole top and bottom rows, only its own column's corners, or none (placed from the map edge). */
export type LyraMapLegendClearance = 'row' | 'corner' | 'none';

/** Shape of the `anchor` slot's close action: a localized text button, or the icon button `lr-map-anchor` renders. */
export type LyraMapAnchorCloseAppearance = 'text' | 'icon';

/** Order legend rows fill the `--lr-map-legend-columns` columns: across each row, or down each column. */
export type LyraMapLegendFlow = 'row' | 'column';

/** One immutable, bounded map-legend row. Pattern supplies the non-color cue for color-only swatches. */
export interface LyraMapLegendEntry {
  readonly color: string;
  readonly label: string;
  /** Swatch pattern. Defaults to 'solid'. */
  readonly pattern?: LyraMapLegendPattern | undefined;
  /**
   * Category key this row stands for -- the same string a `point.colors` / `point.icons` entry
   * matches against `point.field` / `point.iconField`. Trimmed, bounded to 256 characters and
   * retained in the canonical readback, unlike the `value` on the `icon` record below, which is
   * still dropped. A row that carries one becomes a keyboard-operable visibility toggle under
   * `legendInteractive`; a row without one stays inert. An absent, non-string, empty or
   * whitespace-only key leaves no `value` key at all.
   */
  readonly value?: string | undefined;
  /**
   * Optional glyph painted inside `[part="legend-swatch"]`, in the entry's own color, instead of
   * the solid color block that would otherwise cover it. Deliberately the record `point.icons`
   * already carries, so a key can reproduce the symbol its point layer draws rather than
   * describing it in color alone — hand the legend the very icon object the layer renders.
   *
   * The **icon record's own** `value` is accepted so a pass-through needs no reshaping, and is
   * left out of the canonical readback: a row's category key is the row-level `value` above, and
   * is never derived from the glyph's. Deriving it would silently make a row interactive that the
   * author never marked. Validation is the point icon's own (path data only, at most 8192
   * characters, positive `viewBox` dimensions); an unusable record is dropped and the row keeps
   * rendering its color swatch.
   *
   * That per-record 8192-character cap is deliberately the whole bound on path data, with no
   * aggregate budget of the kind `label` carries across the legend. Two reasons. The admission
   * grammar is shared verbatim with `point.icons` through one projector, so a legend-only
   * aggregate budget would make the same record admissible on the map and rejected in the key
   * describing it — the exact divergence sharing the projector exists to prevent. And a label
   * budget bounds *rendered text*, which is measured, wrapped and announced per character,
   * whereas a path is one inert attribute value on a decorative shape. The rendered total is
   * still finite and stated: at most one glyph per rendered row, so at most 100 of them, each at
   * most 8192 characters. A glyph omission is not counted in `legendProjection` either, because
   * the row it belongs to still renders — only dropped rows are omissions.
   */
  readonly icon?: LyraMapPointIcon | Omit<LyraMapPointIcon, 'value'> | undefined;
  /**
   * Optional section this row belongs to.
   *
   * **The grouping rule, which is pinned rather than inferred:** CONSECUTIVE entries sharing an
   * identical `group` render as one section -- a visible heading plus a `role="group"` the heading
   * names. An entry with no `group` keeps its DECLARED position: it is never hoisted above or sunk
   * below a section, and a `group` that reappears after an interruption opens a SECOND section
   * rather than reordering rows to merge them. Declaration order is the one thing the legend never
   * rewrites, because the order is itself information about the map.
   *
   * It is caller-supplied DATA, so it renders verbatim and is never passed through the locale
   * catalog. It is trimmed and bounded to 256 characters (ellipsized, since it is rendered prose
   * rather than a matched key); a non-string, empty or whitespace-only value leaves no `group` key
   * at all, so an empty string means "ungrouped" instead of an empty heading.
   *
   * Like the row-level `value`, it is NOT charged to the aggregate label budget: a budget bounds
   * rendered text, and the rendered total here is already finite and stated -- at most one heading
   * per rendered row, so at most 100 of them, each at most 256 characters. A section is also not a
   * row: the 100-row cap and the `legend-limit` summary count rows, never sections.
   */
  readonly group?: string | undefined;
}

/**
 * One `[value, color]` stop of a continuous legend ramp — deliberately the same shape as
 * `LyraMapChoroplethLayer['stops']`, so a consumer passes the choropleth's own stops straight
 * through instead of maintaining a second copy that drifts from the layer it describes.
 */
export type LyraMapLegendGradientStop = readonly [number, string];

/** A labelled mark along the legend gradient bar, at a position in the data's own units. */
export interface LyraMapLegendGradientTick {
  /** Position on the ramp, in the same units as the gradient's stops. A tick outside the ramp's
   *  lowest and highest stop is dropped. */
  readonly value: number;
  /** Caption; caller data, rendered verbatim. Defaults to the locale-formatted `value`. */
  readonly label?: string;
}

/** Observable result of normalizing the latest `legend` assignment. */
export interface LyraMapLegendProjection {
  readonly inputCount: number;
  readonly renderedCount: number;
  readonly omittedCount: number;
  readonly truncatedLabelCount: number;
  readonly truncated: boolean;
}

/**
 * Declarative GeoJSON fill layer, colored by interpolating `field`'s value
 * across `stops`.
 */
export interface LyraMapChoroplethLayer extends LyraMapInteractionOptions {
  readonly sourceId: string;
  readonly geojson: FeatureCollection;
  readonly field: string;
  /**
   * `[value, color]` pairs, ascending by `value`, fed to a maplibre-gl `interpolate` or `step`
   * expression. CSS custom-property references are resolved against the host before they reach
   * MapLibre's WebGL canvas and refreshed on live ancestor theme changes without rebuilding map
   * sources or layers. Must contain at least one pair -- an empty array can't build a valid
   * expression, so it's ignored (the existing fill layer, if any, is left as-is) rather than
   * applied.
   */
  readonly stops: readonly (readonly [number, string])[];
  /**
   * How the fill color is interpolated between `stops`. `'linear'` (the default) spaces the ramp
   * evenly in value; `'logarithmic'` compresses it, which is
   * what a heavy-tailed quantity — price, population, income — needs. On a linear ramp every value
   * below the maximum falls into the first color band, so the map reads as one flat color plus a
   * couple of outliers.
   *
   * This exposes an existing maplibre-gl capability rather than adding one: it emits
   * `['interpolate', ['exponential', base], …]`, whose sub-1 base yields the logarithmic-style
   * compression. Crucially, `stops` stay in the data's own units either way, so the legend keeps
   * reading in real values instead of log units.
   */
  readonly interpolation?: LyraMapChoroplethInterpolation | undefined;

  /**
   * Color for values BELOW the first `stops` threshold, used only when `interpolation` is
   * `'step'` — maplibre's `['step', …]` requires that base output before its first threshold.
   *
   * Defaults to the first stop's own color, which makes the common case (a legend whose first band
   * starts at the data's minimum) need no extra configuration. CSS custom-property references are
   * resolved against the host before reaching MapLibre and refreshed with the stop colors on
   * live theme changes. Set it when the map should distinguish
   * "below the lowest advertised band" from the lowest band itself.
   */
  readonly stepBaseColor?: string | undefined;
  /**
   * How features without a usable value paint and are reported. A feature has no value when its
   * `field` property is missing, `null` or not a number. Without `noData`, such a feature is not
   * painted by this layer at all, so an application had to split its data into a second layer to
   * show it. `noData: {}` accepts every default.
   *
   * A click on a no-data feature reports `noData: true` in the `lr-map-click` detail. With
   * `choroplethLegend`, the legend shows a swatch for it, captioned `label`.
   */
  readonly noData?: LyraMapChoroplethNoData | undefined;
}

/** Paint and caption for choropleth features that have no value. */
export interface LyraMapChoroplethNoData {
  /** Fill color. A `var(--lr-…)` reference resolves against the host like `stops`. Defaults to the
   *  neutral data tone. */
  readonly color?: string | undefined;
  /** Outline color, drawn on no-data features only. Without it they have no distinct outline. */
  readonly strokeColor?: string | undefined;
  /** Independent outline width in CSS pixels, clamped to 0–200. With strokeColor, a positive
   * width draws a full-opacity line on missing-value polygons. Zero hides their outline.
   * Omitting the width uses the native fill outline. */
  readonly strokeWidth?: number | undefined;
  /** Legend caption. Caller data, rendered verbatim; defaults to the localized "No data". */
  readonly label?: string | undefined;
}

/**
 * How a choropleth's fill color is derived from its stops.
 *
 * `'linear'` and `'logarithmic'` both emit a maplibre `['interpolate', …]` expression, producing a
 * continuous ramp. `'step'` emits `['step', …]` instead, giving DISCRETE bands.
 *
 * A continuous ramp is wrong whenever the legend advertises a fixed set of ranges with one swatch
 * each: it puts colors on the map that appear nowhere in the legend, and renders two regions in the
 * same advertised band as visibly different colors. `legendGradient` covers the opposite case (a
 * gradient legend) but could not express this one.
 */
export type LyraMapChoroplethInterpolation = 'linear' | 'logarithmic' | 'step';

/**
 * What a `dataLayers` entry renders.
 *
 * `'auto'` (the default) splits the source by geometry into the
 * fill/line/circle layers below. `'heatmap'` replaces that split with MapLibre's own first-class
 * `heatmap` layer — a density surface, which the geometry split cannot express at all: thousands of
 * overlapping circles read as one opaque blob, not as where the data is concentrated.
 */
export type LyraMapDataLayerKind = 'auto' | 'heatmap';

/**
 * Native MapLibre marker clustering for one `dataLayers` entry.
 *
 * Clustering is a *source* option plus layers, not new rendering machinery: setting this adds
 * `cluster`/`clusterRadius`/`clusterMaxZoom` to the entry's GeoJSON source and swaps its geometry
 * split for a `${sourceId}-cluster` circle, a `${sourceId}-cluster-count` label, and a
 * `${sourceId}-circle` layer for the points that stayed unclustered. It is the answer to a
 * thousands-of-pins map, which `markers` cannot be: `markers` mints one real DOM element per entry,
 * which is correct for tens of pins and unreadable (and expensive) for thousands.
 *
 * A clustered source carries points only — MapLibre drops non-point geometry when clustering — so no
 * fill/line layer is created for a clustered entry.
 */
export interface LyraMapClusterOptions {
  /** Cluster radius in pixels at each zoom level. Defaults to 50, MapLibre's own default. */
  readonly radius?: number | undefined;
  /** Zoom past which points stop being clustered. Defaults to 14. */
  readonly maxZoom?: number | undefined;
  /**
   * `[pointCount, radiusPx]` breaks for the cluster circle, in the same ascending `[value, output]`
   * shape as `choropleth.stops` and with the same `['step', …]` semantics: the first entry's output
   * is also the base, so counts below the first threshold use it.
   */
  readonly radiusSteps?: readonly (readonly [number, number])[] | undefined;
  /**
   * `[pointCount, color]` breaks for the cluster circle. Same vocabulary as `choropleth.stops`,
   * including color resolution: a `var(--lr-…)` reference is resolved against the host before it
   * reaches MapLibre, which paints to a WebGL canvas and never sees the CSS cascade.
   */
  readonly colorSteps?: readonly (readonly [number, string])[] | undefined;
  /** Outline color for aggregate cluster circles only. Defaults to the layer stroke, color, then tone; individual pins keep their layer paint. */
  readonly strokeColor?: string | undefined;
  /**
   * Font stack for the cluster count label, which must exist in the style's glyph or font-file source.
   * Defaults to MapLibre's spec default; supply the names your style actually ships when that
   * default is absent. The count label is skipped when the style declares neither `glyphs` nor
   * readable native `font-faces`, since a text layer without a font source cannot paint text.
   */
  readonly countFont?: readonly string[] | undefined;
  /** Count label foreground. Unset, each count takes the layer tone's on-color when it reaches
   *  4.5:1 contrast with its own circle fill (a translucent on-color is scored as it looks over
   *  that fill), otherwise white or black. CSS token references resolve against this map. */
  readonly countColor?: string | undefined;
  /** Optional count label halo color. Without it, the label has no halo. */
  readonly countHaloColor?: string | undefined;
  /** Halo width in CSS pixels, clamped to 0–3 (one quarter of the 12px count text size). Defaults to 1 when a halo color is set. */
  readonly countHaloWidth?: number | undefined;
  /**
   * Zooms into a cluster when it is clicked: the camera eases to the cluster's position at the
   * zoom where it breaks apart (clamped to the camera range), honoring reduced motion and writing
   * the result back to `center` and `zoom`. `lr-map-click` still fires first, with
   * `origin: 'cluster'`. Defaults to `false`.
   */
  readonly zoomOnClick?: boolean | undefined;
}

/** A heatmap paint value expressed either as one constant or bounded `[zoom, value]` stops. */
export type LyraMapHeatmapZoomValue =
  | number
  | readonly (readonly [zoom: number, value: number])[];

/** Paint configuration for a `kind: 'heatmap'` data layer. */
export interface LyraMapHeatmapOptions {
  /** Feature property weighting each point. Omitted, every point weighs 1 (MapLibre's default). */
  readonly weightField?: string | undefined;
  /**
   * `[min, max]` of `weightField` in the data's own units, mapped onto MapLibre's 0–1 weight. Without
   * it the raw property value is used, which saturates the surface for any quantity above ~1.
   */
  readonly weightRange?: readonly [number, number] | undefined;
  /**
   * `[density, color]` ramp stops, density in `[0, 1]` — the same `[value, color]` vocabulary
   * `choropleth.stops` and `legendGradient` already share, `var(--lr-…)` references included. A ramp
   * that does not start at density 0 gets a fully transparent stop prepended, because a colored zero
   * tints the entire map.
   *
   * One stop is therefore enough, as long as it sits above density 0: `[[1, hot]]` is spelled
   * exactly the way it reads, transparent to hot. The only ramp that cannot be honored is a lone
   * stop AT density 0, which is a flat color rather than a gradient; that one falls back to the
   * default ramp.
   */
  readonly stops?: readonly (readonly [number, string])[] | undefined;
  /** Kernel radius in pixels, or linear `[zoom, radius]` stops. Zooms clamp to `[0, 24]`, radii
   * to `[1, 200]`, and a scalar/default remains 30. */
  readonly radius?: LyraMapHeatmapZoomValue | undefined;
  /** Global intensity multiplier, or linear `[zoom, intensity]` stops. Zooms clamp to `[0, 24]`,
   * intensity to `[0, 100]`, and a scalar/default remains 1. */
  readonly intensity?: LyraMapHeatmapZoomValue | undefined;
  /** Whole-layer opacity in `[0, 1]`. Omitted, MapLibre's own default remains in force. */
  readonly opacity?: number | undefined;
}

/** Paint for an auto data layer's lines and polygon outlines. */
export interface LyraMapLineOptions {
  /** Feature property for numeric stops or string categories. */
  readonly field?: string | undefined;
  /** Linear [value, color] stops. First 64 entries are inspected, sorted and deduplicated
   * first-wins. Two usable stops are required; otherwise the flat stroke color remains.
   * CSS variables resolve on the host. Share these stops with legendGradient for a matching key. */
  readonly stops?: readonly (readonly [number, string])[] | undefined;
  /** String category/color pairs. The first 32 entries are inspected and valid duplicates are first-wins.
   * Usable categories take precedence over numeric stops. Unmatched features use strokeColor/color/tone. */
  readonly colors?: readonly (readonly [string, string])[] | undefined;
  /** Alternating dash and gap lengths in line widths, or up to 32 category/pattern pairs keyed by field.
   * Patterns contain 1–32 lengths in [0, 256] with a positive total. Unmatched features are solid. */
  readonly dash?: readonly number[] | readonly (readonly [string, readonly number[]])[] | undefined;
  /** Constant stroke width in CSS pixels, clamped to [0, 200]. Defaults to 2. */
  readonly width?: number | undefined;
  /** Linear [zoom, width] stops overriding width when usable. The first 32 entries are inspected,
   * zooms clamp to [0, 24], widths to [0, 200], and valid duplicate zooms are first-wins.
   * A single usable stop supplies a constant. */
  readonly widthStops?: readonly (readonly [zoom: number, width: number])[] | undefined;
  /** Base opacity clamped to [0, 1]. Defaults to 1. */
  readonly opacity?: number | undefined;
  /** String feature property for opacity categories. Defaults to field when omitted or blank. */
  readonly opacityField?: string | undefined;
  /** String category/opacity pairs keyed by opacityField. The first 32 pairs are inspected and valid
   * duplicates are first-wins. Matching features use their category opacity clamped to [0, 1].
   * Unmatched features use opacity. Hidden legend categories still use field when present
   * and multiply the resulting opacity by --lr-map-hidden-category-opacity. */
  readonly opacities?: readonly (readonly [category: string, opacity: number])[] | undefined;
}

/** Numeric radius interpolation: inclusive threshold bands or a continuous linear ramp. */
export type LyraMapPointRadiusInterpolation = 'step' | 'linear';

/** A numeric feature field mapped to an individual point's radius, independently of clustering. */
export interface LyraMapPointRadiusOptions {
  /** Numeric feature property. Missing, non-numeric and non-finite values use fallback. */
  readonly field: string;
  /** First 32 pairs are inspected; finite [value, radius] pairs are sorted and deduplicated first-wins. Radii clamp
   * to [0, 200] CSS pixels. One usable stop is constant; no usable stops use fallback. */
  readonly stops: readonly (readonly [number, number])[];
  /** Defaults to step. Step uses the first radius below the first threshold; linear clamps
   * outside the domain. An unrepresentable linear domain uses fallback. */
  readonly interpolation?: LyraMapPointRadiusInterpolation | undefined;
  /** Radius for invalid feature values or unusable scales. Defaults to 5; clamped to [0, 200]. */
  readonly fallback?: number | undefined;
}

/** A category's SVG path, rasterized locally without parsing markup or fetching resources. */
export interface LyraMapPointIcon {
  /** Exact string category matched against point.iconField, or point.field when omitted. */
  readonly value: string;
  /** SVG path data only, at most 8192 characters. Markup, URLs and non-path commands are rejected. */
  readonly path: string;
  /** SVG [minX, minY, width, height]. Defaults to [0, 0, 24, 24]; dimensions must be positive. */
  readonly viewBox?: readonly [number, number, number, number] | undefined;
  /** Fill, stroke, or both using point.iconColor. Defaults to fill. */
  readonly mode?: LyraMapPointIconMode | undefined;
  /** Stroke width in viewBox units, clamped to [0, 200]. Defaults to 2. Zero paints no stroke. */
  readonly strokeWidth?: number | undefined;
  /** Open-path endpoint shape. Defaults to round. */
  readonly lineCap?: LyraMapPointIconLineCap | undefined;
  /** Segment join shape. Defaults to round; miter joins retain the canvas miter limit of 10. */
  readonly lineJoin?: LyraMapPointIconLineJoin | undefined;
}

/** Category colors and optional symbols for points, including unclustered points in a cluster source. */
export interface LyraMapPointOptions {
  /** Visible unclustered points can display center-cropped thumbnails from an HTTP(S) URL property.
   * Size defaults to 32 CSS pixels (1–96). Shape defaults to circle. A CSS border color draws a one-pixel rim. */
  readonly image?: { readonly field: string; readonly size?: number | undefined; readonly shape?: 'circle' | 'square' | undefined; readonly border?: string | undefined } | undefined;
  /** String feature property to match. Unknown, missing and non-string values use the flat layer color. */
  readonly field?: string | undefined;
  /** [category, CSS color] pairs; first 32 inspected, duplicate categories first-wins. */
  readonly colors?: readonly (readonly [string, string])[] | undefined;
  /** Point radius in CSS pixels, clamped to [0, 200], or a numeric feature-field scale. Defaults to 5. */
  readonly radius?: number | LyraMapPointRadiusOptions | undefined;
  /** Point outline width in CSS pixels, clamped to [0, 200]. Defaults to 0. */
  readonly strokeWidth?: number | undefined;
  /** Outline color; defaults to the layer's strokeColor/color/tone. CSS variables resolve on the host. */
  readonly strokeColor?: string | undefined;
  /** String feature property used for icon matching; defaults to field. */
  readonly iconField?: string | undefined;
  /** First 32 icons inspected, duplicate values first-wins. Unknown categories keep their circle. */
  readonly icons?: readonly LyraMapPointIcon[] | undefined;
  /** Icon fill/stroke ink; defaults to the layer tone's contrasting foreground. CSS variables supported. */
  readonly iconColor?: string | undefined;
  /** Icon bounding square in CSS pixels, clamped to [1, 200]. Defaults to 16. */
  readonly iconSize?: number | undefined;
}

/** One GeoJSON source rendered as three layers (`${sourceId}-fill` for polygons, `${sourceId}-line`
 *  for lines/outlines, `${sourceId}-circle` for points), or — under `cluster`/`kind` — as the
 *  cluster or heatmap layers those describe. Colors resolve from `--lr-*` tokens at apply time,
 *  defaulting to `accent`. */
export interface LyraMapGeoJsonDataLayer extends LyraMapInteractionOptions {
  /** Trimmed nonempty business identity. A collection retains the first occurrence and ignores
   * blank or later duplicate `sourceId` records. */
  readonly sourceId: string;
  readonly geojson: Feature | FeatureCollection;
  /** Logical data-layer sourceId or native layer anchor. Missing targets append; cycles reject the proposal. */
  readonly before?: string | undefined;
  /** Finite native minimum, clamped to [0,24], inclusive. Defaults to zero. */
  readonly minZoom?: number | undefined;
  /** Finite native maximum, clamped to [0,24], exclusive. Defaults to 24. Equal bounds are empty. */
  readonly maxZoom?: number | undefined;
  readonly tone?: 'accent' | 'success' | 'warning' | 'danger' | 'neutral' | undefined;

  /**
   * Explicit fill color, overriding `tone` for the polygon fill only. Any CSS color, including a
   * `var(--lr-…)` reference.
   *
   * Exists because a fill and its outline want opposite things on a choropleth-plus-overlay map,
   * and the difference is measurable rather than aesthetic: the fill competes for area with the
   * choropleth beside it, so it has to sit quiet, while the 1px outline competes with nothing and
   * is the only thing keeping a no-data region's shape readable once the fill is that faint.
   * Deriving one from the other put a real case at 1.41:1 against a light basemap — under WCAG
   * 1.4.11's 3:1 floor for graphical objects — leaving the region indistinguishable from bare
   * basemap.
   */
  readonly color?: string | undefined;

  /**
   * Explicit line/outline color, overriding `tone` for the `-line` and `-circle` layers. Falls back
   * to `color`, then to `tone`. See `color` for why these are separable.
   */
  readonly strokeColor?: string | undefined;

  /** Line/outline paint in the default geometry split. Ignored by cluster and heatmap entries.
   * Does not change point colors or polygon fills. Updates repaint existing layers in place. */
  readonly line?: LyraMapLineOptions | undefined;

  /** Category point paint and safe path icons. Works with auto and clustered entries; ignored by heatmaps.
   * Categories share this source and therefore cluster together. No DOM marker is allocated per point. */
  readonly point?: LyraMapPointOptions | undefined;

  /** What this entry renders. Defaults to `'auto'`. */
  readonly kind?: LyraMapDataLayerKind | undefined;

  /**
   * Paint configuration for `kind: 'heatmap'`. Ignored under any other kind, so it can be carried
   * beside an `'auto'` entry without effect.
   */
  readonly heatmap?: LyraMapHeatmapOptions | undefined;

  /**
   * Enables native MapLibre clustering for this entry. `cluster: {}` accepts every default.
   *
   * Ignored when `kind` is `'heatmap'`: a heatmap already aggregates density, and clustering its
   * input would feed it one weighted point per cluster instead of the real distribution.
   */
  readonly cluster?: LyraMapClusterOptions | undefined;

  /** Text labels require a glyph-capable style. Clustered sources label only unclustered points.
   * Heatmaps and line placement on clustered points do not accept labels. */
  readonly label?: LyraMapLabelOptions | undefined;
}

export interface LyraMapMarker {
  /** Optional explicit business identity. Explicit IDs are trimmed and must be nonempty; the
   * first occurrence is retained. Markers with no `id` remain distinct by coordinate occurrence. */
  readonly id?: string | undefined;
  readonly lngLat: readonly [number, number];
  /** A CSS color. When omitted, the themed `--lr-color-brand` token is resolved instead of
   * maplibre-gl's own hardcoded default, so an unstyled pin still tracks the active theme.
   * Invalid values and `url()` paint servers use maplibre-gl's default marker color. */
  readonly color?: string | undefined;
  /** Visible popup text and the marker button's accessible name. A runtime record with a
   * non-string label is malformed and omitted without suppressing valid sibling markers. */
  readonly label?: string | undefined;
  /**
   * Rendered as the marker's popup content via maplibre-gl's
   * `Popup.setHTML()` -- parsed as raw markup, inline event handlers
   * included. This is the library's one explicit unsafe-HTML escape hatch:
   * only ever pass trusted content, and sanitize anything derived from user
   * input before assigning it here. Prefer `label` (rendered via the safe
   * `Popup.setText()`) whenever the content is plain text.
   */
  readonly unsafeHtml?: string | undefined;
}

/** Input path that activated a declarative map marker. */
export type LyraMapMarkerActivationSource = 'pointer' | 'keyboard';

/** Immutable payload emitted when a declarative marker is activated. */
export interface LyraMapMarkerActivationDetail {
  /** Trimmed explicit marker identity, or `undefined` for an idless marker. */
  readonly id: string | undefined;
  /** Validated marker position as `[longitude, latitude]`. */
  readonly lngLat: readonly [number, number];
  /** The accepted declarative marker snapshot. */
  readonly marker: LyraMapMarker;
  /** Whether activation came through click/pointer semantics or the keyboard contract. */
  readonly source: LyraMapMarkerActivationSource;
}

export interface LyraMapGeolocateErrorDetail { readonly code: LyraMapGeolocationErrorCode; }

export interface LyraMapGeolocateOutOfBoundsDetail { readonly code: 'out-of-bounds'; }

/** Detail of `lr-map-attribution-toggle`: the owned attribution control's settled credit visibility. */
export interface LyraMapAttributionToggleDetail {
  /** Whether the native credits are now shown. */
  readonly expanded: boolean;
}

/** Detail of `lr-map-geolocate`: the position the user-activated geolocate control located. */
export interface LyraMapGeolocateDetail {
  /** `[longitude, latitude]` reported by the browser. */
  readonly lngLat: readonly [number, number];
  /** Radius of uncertainty in metres, as the browser reports it. */
  readonly accuracy: number;
}

/** Desired projection accepted from a component-owned globe control, before asynchronous application. */
export interface LyraMapProjectionChangeDetail {
  readonly projection: LyraMapProjection;
  readonly source: 'control';
}

/** What ended a camera-session action: a user gesture, another camera write, a style change or the engine. */
export type LyraMapCameraInterruptReason = 'user' | 'external' | 'style' | 'engine';

/** A camera-session viewpoint transition, tour or follow ended without the session asking. */
export interface LyraMapCameraInterruptDetail {
  readonly reason: LyraMapCameraInterruptReason;
}

/** Desired terrain accepted from a component-owned terrain control, before asynchronous application. */
export interface LyraMapTerrainChangeDetail {
  readonly terrain: LyraMapTerrain | null;
  readonly source: 'control';
}

/**
 * Standard peer controls an `<lr-map>` adds and removes for you. Entries accept `true` (defaults),
 * `false` (disabled), or an options object. Attribution is enabled when omitted; other omitted
 * controls are disabled. The selected engine's control code loads only for enabled controls.
 */
export interface LyraMapControls {
  /** Basemap radios, grouped overlay switches and optional pickers driven by application state. */
  readonly layers?: false | LyraMapLayersControlOptions | undefined;
  /** Component-owned projection toggle; showing it does not acquire a projection override. */
  readonly globe?: boolean | LyraMapGlobeControlOptions | undefined;
  /** Component-owned terrain toggle; enabling uses this explicit existing raster elevation source. */
  readonly terrain?: false | LyraMapTerrainControlOptions | undefined;
  readonly navigation?: boolean | LyraMapNavigationControlOptions | undefined;
  readonly scale?: boolean | LyraMapScaleControlOptions | undefined;
  readonly geolocate?: boolean | LyraMapGeolocateControlOptions | undefined;
  /** Text or guarded linked credits. Controls in a corner read navigation, scale, geolocate, globe, terrain, attribution from top to bottom. */
  readonly attribution?: boolean | LyraMapAttributionControlOptions | undefined;
}

/**
 * Common imperative map capability returned by `LyraMap.map` without making
 * `maplibre-gl` a declaration dependency for consumers.
 */
export interface LyraMapInstance {
  /** Modular-engine readiness before imperative source/layer/projection/terrain mutations.
   * Absent when `engine="maplibre"` selects the canonical engine. */
  prepareFeatures?(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>;
  getCanvas(): HTMLCanvasElement;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  setCenter(center: [number, number]): unknown;
  setZoom(zoom: number): unknown;
  resize(): unknown;
  /**
   * Deliberately `unknown` rather than `LyraMapBounds | null`. This interface is the peer-neutral
   * surface the real maplibre `Map` must structurally satisfy, and maplibre spells this parameter
   * `LngLatBoundsLike | null` — a union of a `LngLatBounds` class instance, a mutable
   * `[LngLatLike, LngLatLike]` pair and a flat `[number, number, number, number]`. `LyraMapBounds`
   * is a *readonly* tuple, so it is assignable to none of them, and the class instance is assignable
   * to no tuple; with neither direction related, even method bivariance cannot bridge it and
   * `MapLibreMap extends LyraMapInstance` silently becomes false. Restating maplibre's union here
   * would mean importing its types into the peer-neutral layer, which is the one thing this
   * interface exists to avoid. The component's own call site stays typed: it only ever passes
   * `safeMaxBounds`, which is `LyraMapBounds | null`.
   */
  setMaxBounds?(bounds?: unknown): unknown;
}

/** A pan-constraining box, `[[west, south], [east, north]]`, in the order maplibre-gl takes. */
export type LyraMapBounds = readonly [
  readonly [number, number],
  readonly [number, number],
];

/** Options of `getVisibleBounds()`. */
export interface LyraMapVisibleBoundsOptions {
  /** `false` reads the whole viewport instead of the box inside `cameraPadding`. Defaults to `true`. */
  readonly padded?: boolean | undefined;
}

/**
 * Screen pixels kept clear on each side of a fitted box. The sides are the viewport's physical
 * sides, because the map's projected space is physical in both text directions. An omitted side is
 * `0`.
 */
export interface LyraMapPadding {
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

/** Identifies the connection/style whose owned overlays reached readiness. */
export interface LyraMapReadinessDetail {
  /** Monotonically increasing for this element, including reconnects and style replacements. */
  readonly generation: number;
}

/** Options for `LyraMap.fitBounds()`. Every field is optional. */
export interface LyraMapFitBoundsOptions {
  /** Screen pixels kept clear around the box: one number for every side, or per side. A negative
   *  or non-finite side counts as `0`. Defaults to `0`. */
  readonly padding?: number | LyraMapPadding | undefined;
  /** Highest zoom the fit may reach, so a single point or a tight cluster does not zoom to the
   *  street. Clamped into the map's zoom limits (`minZoom`/`maxZoom`, `[0, 22]` by default); a
   *  non-finite value sets no ceiling beyond `maxZoom`. */
  readonly maxZoom?: number | undefined;
  /** Whether the camera animates to the box. Defaults to `true`. It never animates under
   *  `prefers-reduced-motion: reduce`, or when the fit was queued before the map existed. */
  readonly animate?: boolean | undefined;
}

/** What settled the camera that a `lr-map-view-change` reports: a user gesture (`'user'`: drag,
 *  wheel, touch, keyboard, box zoom or a standard peer navigation button), a `fitBounds()` or
 *  `fitToData()` call (`'fit'`), or a `flyTo()`, `easeTo()` or `jumpTo()` call (`'command'`). These
 *  are the only three: camera moves made directly through `map` are never reported. */
export type LyraMapViewChangeSource = 'user' | 'fit' | 'command';

/** Detail of `lr-map-view-change`. Frozen, and detached from the component's own state. */
export interface LyraMapViewChangeDetail {
  /** Settled `[longitude, latitude]`, longitude wrapped into `[-180, 180]`. Already written into
   *  `center`. */
  readonly center: readonly [number, number];
  /** Settled zoom. Already written into `zoom`. */
  readonly zoom: number;
  readonly source: LyraMapViewChangeSource;
  /** The visible geographic box, `[[west, south], [east, north]]`, inside `cameraPadding` (the
   *  area not covered by the padding). Longitudes are shifted so `west` lies in `[-180, 180]` and
   *  `east` may run past 180 across the antimeridian, so `fitBounds()` accepts the box back.
   *  Absent when the engine cannot report bounds. */
  readonly bounds?: LyraMapBounds;
}

/** Detail of `lr-map-move`. Frozen, and detached from the component's own state. */
export interface LyraMapMoveDetail {
  /** Current `[longitude, latitude]`, longitude wrapped into `[-180, 180]`. */
  readonly center: readonly [number, number];
  /** Current zoom. */
  readonly zoom: number;
  /** The visible box, as in `LyraMapViewChangeDetail.bounds`. Absent when the engine cannot
   *  report bounds. */
  readonly bounds?: LyraMapBounds;
}

/** A position in the map's container, `[x, y]` CSS pixels from its top-left corner. */
export type LyraMapPoint = readonly [number, number];

/**
 * Complete proposed visibility snapshot for one map legend category, mirroring
 * `LyraChartLegendVisibilityChangeDetail`'s shape so a host that already reconciles a chart legend
 * reconciles this one the same way. Frozen, and detached from the component's own state.
 */
export interface LyraMapLegendToggleDetail {
  /** The activated row's `value` category key, exactly as it was admitted. */
  readonly value: string;
  /** Proposed visibility of `value` after this toggle. */
  readonly visible: boolean;
  /** Complete canonical proposed hidden-category set, in the order it would be committed. */
  readonly hiddenCategories: readonly string[];
}

/**
 * Proposed disclosure state for the legend PANEL, which is a different thing from one category's
 * visibility -- hence its own detail type rather than a reuse of `LyraMapLegendToggleDetail`.
 * Frozen, and detached from the component's own state.
 */
export interface LyraMapLegendPanelToggleDetail {
  /** Proposed `legendOpen` after this activation. */
  readonly open: boolean;
}

/** Detached hit data with a public logical source identity. Anonymous hits omit target. */
export interface LyraMapFeatureHit {
  readonly layerId: string;
  readonly origin: LyraMapFeatureOrigin;
  readonly source: string;
  readonly sourceLayer?: string;
  readonly id?: string | number;
  readonly properties: { readonly [key: string]: LyraMapFeatureValue };
  readonly target?: LyraMapResolvedFeatureStateTarget;
}

/** Where an interaction happened on screen: container pixels plus viewport client coordinates. */
export interface LyraMapInteractionPosition {
  /** `[x, y]` CSS pixels in the map's container, as `project()` reports. A keyboard activation
   *  reports the view centre. */
  readonly point: LyraMapPoint;
  /** Viewport x of `point`, ready for `lr-context-menu`'s `showAt({ x: clientX, y: clientY })`. */
  readonly clientX: number;
  /** Viewport y of `point`. */
  readonly clientY: number;
}

export interface LyraMapCoordinateCopyDetail {
  /** Copied `[lng, lat]`, longitude wrapped into `[-180, 180]`. */
  readonly lngLat: readonly [number, number];
  /** Copied text: `"lat, lng"` with six dot-separated decimals, independent of locale. */
  readonly text: string;
  readonly success: boolean;
}

export interface LyraMapInteractionDetail extends LyraMapInteractionPosition {
  readonly lngLat: readonly [number, number];
  readonly hit?: LyraMapFeatureHit;
  /** The hit as a detached, deeply frozen GeoJSON feature: `id`, `properties` (as in `hit`) and its
   *  geometry in `[longitude, latitude]`. Rendered geometry comes from the engine's tiles, so a
   *  large feature may be clipped to the tiles around the pointer; `geometry` is `null` past
   *  100,000 coordinate values. Present whenever `hit` is. */
  readonly feature?: LyraMapFeature;
}

/** A detached GeoJSON feature reported by hover, context-menu and pick events. */
export type LyraMapFeature = Readonly<Feature>;

/** Detail of `lr-map-pointer-move`. Frozen. */
export interface LyraMapPointerDetail {
  /** `[longitude, latitude]` under the pointer, longitude wrapped into `[-180, 180]`. */
  readonly lngLat: readonly [number, number];
  /** The pointer position in the map's container, `[x, y]` CSS pixels (see `project()`). */
  readonly point: LyraMapPoint;
}

/** The admitted feature underneath a hover or keyboard inspection point, if any. */
export interface LyraMapHoverReadoutDetail extends LyraMapPointerDetail {
  readonly hit?: LyraMapFeatureHit;
}

/** Formats a feature value or independently samples data at the geographic coordinate. */
export type LyraMapHoverReadoutFormatter = (detail: LyraMapHoverReadoutDetail) => string | null | undefined;

export interface LyraMapPickDetail extends LyraMapInteractionDetail {
  readonly trigger: 'pointer' | 'keyboard';
}

export type {
  LyraMapPosition, LyraMapQuaternion, LyraMapModelFormat, LyraMapModelSource,
  LyraMapSceneObjectBase, LyraMapSceneMarker, LyraMapScenePath, LyraMapSceneArc, LyraMapSceneModel,
  LyraMapSceneObject, LyraMapScene, LyraMapSceneErrorCode, LyraMapSceneStateDetail,
  LyraMapSceneActivateDetail,
} from './map-scene-types.js';
export type {
  LyraMapAnchorAvoidObstacle, LyraMapAnchorAvoidSide, LyraMapAnchorBoundary, LyraMapAnchorSafeArea,
  LyraMapAnchorCloseReason, LyraMapAnchorCloseDetail, LyraMapAnchorDisconnectDetail,
} from './map-anchor-options.js';
export type { LyraMapLegendAvoidRect, LyraMapLegendAvoidTarget } from './map-anchor-avoid.js';
export type {
  LyraMapTrackPoint, LyraMapPlaybackPaint, LyraMapPlaybackProgressDetail, LyraMapPlaybackTrackOptions,
} from './map-track-playback.js';
export type { LyraMapFeatureValue } from './map-hit-test.js';
export type { LyraMapFeatureState, LyraMapFeatureStateValue, LyraMapFeatureIdentifier } from './map-feature-state.js';
export type { LyraMapFeatureOrigin, LyraMapFeatureStateTarget, LyraMapResolvedFeatureStateTarget } from './map-feature-state-router.js';
export type {
  LyraMapDrawingSnapshot, LyraMapDrawingMetrics, LyraMapDrawingMode, LyraMapDrawingPoint,
  LyraMapDrawingCancelReason, LyraMapDrawingCancelDetail, LyraMapDrawingVertexEndDetail,
} from './map-drawing.js';
export type {
  LyraMapInteractionOptions, LyraMapBasemapInteraction, LyraMapStyleLayerSelector, LyraMapStyleLayer,
  LyraMapStyleSource,
} from './map-interaction-options.js';
export type {
  LyraMapGlobeControlOptions, LyraMapTerrainControlOptions, LyraMapControlPosition, LyraMapScaleUnit,
  LyraMapNavigationControlOptions, LyraMapScaleControlOptions, LyraMapGeolocateControlOptions,
  LyraMapAttributionControlOptions, LyraMapAttributionLink, LyraMapGeolocationErrorCode,
} from './map-control-options.js';
export type { LyraMapAttributionOrder } from './map-attribution-order.js';
export type { LyraMapProjection, LyraMapTerrain } from './map-scene-configuration.js';
export type { LyraMapImageExportOptions, LyraMapImageExportType, LyraMapImageExportErrorCode } from './map-image-export-error.js';
export type { LyraMapInitialization } from './map-construction-scheduler.js';
export type { LyraMapImageProvider } from './map-image-provider.js';
export type {
  LyraMapLayerChangeDetail, LyraMapLayerChoice, LyraMapLayerGroup, LyraMapLayerIcon, LyraMapLayerOverlay,
  LyraMapLayerPicker, LyraMapLayerStandalonePicker, LyraMapLayersControlOptions,
} from './map-layers-control.js';
export type { LyraMapPointIconLineCap, LyraMapPointIconLineJoin, LyraMapPointIconMode } from './map-descriptor-values.js';
export type {
  LyraMapVectorPaintProperty, LyraMapVectorLayoutProperty, LyraMapVectorStyleExpression,
  LyraMapVectorNumericValue, LyraMapVectorColorValue, LyraMapVectorPaint, LyraMapVectorLayout,
} from './map-vector-style.js';
export type {
  LyraMapSourceCoordinates, LyraMapLabelValue, LyraMapLabelOptions, LyraMapLabelAnchor, LyraMapTileSource,
  LyraMapExternalDataLayerOptions, LyraMapVectorDataLayer, LyraMapRasterDataLayer, LyraMapImageDataLayer,
  LyraMapCanvasDataLayer, LyraMapExternalDataLayer,
} from './map-data-layer-model.js';
export type { LyraMapOverlaySource, LyraMapOverlayLayer } from './map-overlay-admission.js';
export type { LyraMapImage } from './map-image-admission.js';
export type { LyraMapStyleOverride, LyraMapStyleValue } from './map-style-override-admission.js';
export type { LyraMapCameraOptions } from './map-camera.js';
export type { LyraMapStyleSpecification } from './map-empty-style.js';
export type { LyraMapFeatureRequirements, MapLibreGeoJsonDiff, MapLibreSourceDataDiff } from './map-loader.js';
