import type { Meta, StoryObj as Story } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type { LyraMap } from '../../lr-map.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';
import { offlineStyle, osmStyle, legend } from '../../../../.storybook/map/basemaps.js';
import * as layers from '../../../../.storybook/map/layers.js';
import * as camera from '../../../../.storybook/map/camera.js';
import * as legends from '../../../../.storybook/map/legends.js';
import * as controls from '../../../../.storybook/map/controls.js';
import * as resources from '../../../../.storybook/map/resources.js';
import * as scenes from '../../../../.storybook/map/scenes.js';
import { networkMonitoringShowcase } from '../../../../.storybook/map/monitoring.js';

const meta: Meta = {
  title: 'Map',
  component: 'lr-map',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The default modular engine loads `@aceshooting/lyra-map` and prepares only the source/layer families requested by its style and generated overlays. Configure the companion bundler plugin once; no canonical engine is substituted. Select `engine="maplibre"` before connection to use the full native peer explicitly. Markers and popups keep the physical geographic projection origin in both text directions. Live ancestor theme changes refresh choropleth stop/base colors and opacity without rebuilding sources or layers. Requires an explicit `mapStyle`; the deterministic default story uses a network-silent inlined raster tile, while the opt-in live story demonstrates OpenStreetMap tiles. Explicit marker IDs and `dataLayers[].sourceId` values are trimmed, nonempty, and first-wins; idless colocated markers remain distinct by occurrence. Peer/custom markers retain a 24px minimum target in both axes even without intrinsic content size.',
      },
    },
  },
};

export default meta;

const docs = (story: string) => ({ docs: { description: { story } } });

export const CompactAttribution: Story = { render: controls.compactCredits };

export const RoundAttributionAndTextScale: Story = {
  parameters: docs('Tokens alone turn the credits into a round button that opens as a panel in its corner, and the scale into centred text without a ruler.'),
  render: controls.roundCredits,
};

export const DeclaredAttributionOrder: Story = {
  parameters: docs('With `controls.attribution.attributionOrder: \'declared\'` the custom credits lead in array order, followed by each style source credit in declaration order; a source credit whose text repeats a custom credit is dropped. Image exports use the same order. Without it, the renderer orders credits by markup length.'),
  render: controls.creditOrder,
};

export const CollapsedInitialAttribution: Story = {
  parameters: docs('Set `controls.attribution.initialExpanded` to `false` to fold the credits the first time the control becomes compact, even if source credits load later or the map starts wide. The summary opens and closes the credits. Listen for `lr-map-attribution-toggle` and save `detail.expanded` to restore that choice on a later installation. Applying the initial preference is silent.'),
  render: controls.collapsedCredits,
};

export const IndependentControlParts: Story = {
  parameters: docs('Public parts can offset the whole geolocation group and bound expanded credits above the attribution toggle. Opening credits keeps the compact control footprint unchanged.'),
  render: controls.parts,
};

/** Explicit compatibility choice; its worker setup is loaded only when this story renders. */
export const NativeEngine: Story = {
  render: () => html`<div ${ref(async host => {
    if (!(host instanceof HTMLElement)) return;
    await import('../../../../../../.storybook/maplibre-worker.js');
    if (!host.isConnected) return;
    const map = document.createElement('lr-map');
    map.engine = 'maplibre';
    map.mapStyle = offlineStyle as LyraMap['mapStyle'];
    map.label = 'Native MapLibre engine';
    map.style.blockSize = '20rem';
    host.replaceChildren(map);
  })}></div>`,
};

export const ThemedBasemap: Story = {
  parameters: docs('Switch the local color scheme to change the basemap while keeping the map mounted.'),
  render: () => html`<section style="color-scheme:light">
    <select aria-label="Basemap color scheme" @change=${(event: Event) => {
      const select = event.currentTarget as HTMLSelectElement;
      if (select.parentElement) select.parentElement.style.colorScheme = select.value;
    }}><option value="light">Light</option><option value="dark">Dark</option></select>
    <lr-map style="height:20rem" .mapStyle=${offlineStyle}
      .mapStyleDark=${{ ...offlineStyle, layers: offlineStyle.layers.map(layer => ({
        ...layer, paint: { 'raster-brightness-max': 0.3 },
      })) }}></lr-map>
  </section>`,
};

export const LayerSwitcher: Story = { render: layers.switcher };

export const Default: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      .legend=${legend()}
      .mapStyle=${offlineStyle}
    ></lr-map>
  `,
};

export const SceneTextFallback: Story = {
  parameters: docs('Assign a real scene through the property binding. The marker, the great-circle walk and the arc are drawn on the map. The arc rises 80 m and is drawn in 3D through the optional `@aceshooting/lyra-map/scene` layer bridge, so `lr-map-scene-state` reports `ready`; without that bridge it is drawn as its ground track and reports `partial` with code `altitude`. Expand the text panel and activate Central station with pointer, Enter or Space; activation does not pan the map.'),
  render: scenes.textFallback,
};

export const CustomCoverageCone: Story = {
  parameters: docs('An application-defined coverage cone added with `addMapCustomLayer()` from `@aceshooting/lyra-ui/map-custom-layers.js`. The layer shares the map camera and depth buffer, survives style replacement and WebGL context restoration, and clicking near the mast top emits `lr-map-scene-activate` with `kind: \'custom\'`. The cone is a drawing, not a coverage calculation. Its status and the activation are reported as text below the map.'),
  render: scenes.coverage,
};

/** The legend owns a frozen 100-row projection, supports category patterns, and reports
 * omitted input through `legendProjection` plus visible localized text. */
export const BoundedSemanticLegend: Story = { render: legends.bounded };

/** A bare map never selects or contacts a style/tile provider. It fails closed with the localized
 * style-required state until `mapStyle` is assigned. */
export const ExplicitStyleRequired: Story = {
  render: () => html`<lr-map style="height: 12rem"></lr-map>`,
};

/**
 * `refresh-expired-tiles="false"` keeps expired tiles instead of re-requesting them, which also
 * lets plain raster tiles load through an image element (CSP `img-src`) instead of `fetch()`
 * (`connect-src`). Construction-only.
 */
export const KeepExpiredTiles: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      refresh-expired-tiles="false"
      .mapStyle=${offlineStyle}
    ></lr-map>
  `,
};

/**
 * The same map over a live OpenStreetMap raster tile source. Kept separate from `Default`
 * (which uses a self-contained offline tile so its screenshot is reproducible) so the docs
 * still show real geography. Needs network access to `tile.openstreetmap.org`.
 */
export const LiveOsmTiles: Story = {
  render: () => html`
    <lr-map
      style="height: 20rem"
      center="[2.3522, 48.8566]"
      zoom="4"
      .legend=${legend()}
      .mapStyle=${osmStyle}
    ></lr-map>
  `,
};

/**
 * `choropleth` adds a GeoJSON fill layer. This heavy-tailed example uses logarithmic interpolation
 * and feeds the exact same stops to the continuous legend, keeping the visible key truthful.
 */
export const Choropleth: Story = { render: layers.choropleth };

/**
 * `dataLayers` renders arbitrary GeoJSON shapes (routes, zones, points of
 * interest) as a source plus fill/line/circle layers, colored by an optional
 * `tone` -- independent of `choropleth`, which requires a `field`/`stops`
 * color ramp and can't display plain geometry.
 */
export const DataLayers: Story = { render: layers.dataLayers };

export const ThemedFillOpacity: Story = {
  name: 'Themed choropleth and data-layer fill opacity (cssprop)',
  parameters: docs('`--lr-map-choropleth-fill-opacity` is inherited from the wrapper and repaints both the choropleth and polygon data-layer fills without recreating their MapLibre sources or layers.'),
  render: layers.themedFillOpacity,
};

/**
 * `markers` renders a keyboard-focusable pin per entry. Pointer, Enter, and Space activation emit
 * `lr-map-marker-activate` with its authored id and marker snapshot. `renderWorldCopies = false`
 * is a construction-time option that keeps this story to one horizontal world.
 */
export const Markers: Story = { render: camera.markers };

/**
 * Camera commands and the camera API around them. `flyTo()`, `easeTo()` and `jumpTo()` move the
 * camera and report it through `lr-map-view-change` with `source: command`; `fitToData()` frames
 * the markers without a hand-computed box; `cameraPadding` keeps the left 12rem (the pretend
 * side panel) out of every fit; and `project()` plus `lr-map-move` keep the pin label glued to
 * Paris while the map travels. Pan the map away and press "Re-centre": `jumpTo()` is the explicit
 * way back, because re-assigning an equal `center` is a no-op. Under
 * `prefers-reduced-motion: reduce` fly and ease jump.
 */
export const CameraCommands: Story = { render: camera.commands };

/**
 * `fitBounds()` frames a box -- here the bounding box of the markers currently shown -- and writes
 * the settled camera back into `center`/`zoom`, reporting it through `lr-map-view-change`. The
 * story calls it before the map exists, so the fit is queued and applied as the map is built; the
 * buttons swap the data set and fit again. The status line mirrors the event: pan or zoom and it
 * reports `source: user`, press a button and it reports `source: fit`. Under
 * `prefers-reduced-motion: reduce` the camera jumps instead of animating.
 */
export const FitBounds: Story = { render: camera.fitBounds };

export const ClusteredPoints: Story = {
  name: 'Clustered points (thousands of pins)',
  render: layers.clusteredPoints,
};

export const HeatmapDensity: Story = {
  name: 'Heatmap density surface (kind)',
  render: layers.heatmapDensity,
};

const longLtrLegend = 'LongestUnbrokenLegendLabelForNarrowMapLayouts'.repeat(10);
const longRtlLegend = 'أطولتسميةوسيلةإيضاحمتصلةلخريطةضيقة'.repeat(10);
const longLtrPopup = 'LongMarkerPopupContentWithoutSpaces'.repeat(10);
const longRtlPopup = 'محتوىنافذةعلامةطويلمتصل'.repeat(12);

export const Narrow320LtrRtl: Story = {
  name: 'Narrow 320px long map content (LTR and RTL)',
  parameters: docs('Exact 320px LTR and Arabic RTL allocations keep long legend labels, marker popup content, MapLibre controls, and attribution contained over the offline raster style.'),
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l)">
      <div dir="ltr" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="10"
          .legend=${[{ color: storyColor('brand'), label: longLtrLegend, pattern: 'solid' }]}
          .markers=${[{ id: 'long-ltr', lngLat: [2.3522, 48.8566], label: longLtrPopup }]}
          .mapStyle=${offlineStyle}
        ></lr-map>
      </div>
      <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="10"
          .legend=${[{ color: storyColor('danger'), label: longRtlLegend, pattern: 'crosshatch' }]}
          .markers=${[{ id: 'long-rtl', lngLat: [2.3522, 48.8566], label: longRtlPopup }]}
          .mapStyle=${offlineStyle}
        ></lr-map>
      </div>
    </div>
  `,
};

export const RouteSpeed: Story = {
  parameters: docs('Numeric route colors, width and opacity are managed by dataLayers. The same stops feed the gradient legend; reassign dataLayers when a filter or speed metric changes. Style reloads and ancestor theme changes preserve the declarative layer.'),
  render: layers.routeSpeed,
};

export const RouteCategories: Story = {
  parameters: docs('Zoom to change the stroke width. Travel mode sets the color and dash, while weekday journeys are dimmed independently. Toggling a travel mode in the legend multiplies each matching route’s opacity.'),
  render: layers.routeCategories,
};

export const NavigationAndScale: Story = {
  parameters: docs('Standard MapLibre NavigationControl and ScaleControl added through the public map getter receive shadow-root styles, localized button names and public CSS parts. Positions follow text direction. The legend reserves room for controls and attribution; ScaleControl owns unit formatting and viewport updates.'),
  render: controls.navigationAndScale,
};

export const GlassNavigationAndScale: Story = {
  ...NavigationAndScale,
  decorators: [(story) => html`<div data-lr-surface="glass">${story()}</div>`],
  parameters: docs('Navigation, scale, attribution and legend share the surrounding Glass material. The map keeps its data colors and native controls. Choose Solid or increased contrast for opaque chrome.'),
};

export const ClassifiedPoints: Story = {
  args: { zoom: 13 },
  argTypes: { zoom: { control: { type: 'range', min: 10, max: 18, step: 1 } } },
  parameters: docs('One clustered source retains cross-category aggregation. Increase zoom past 14 to see category colors, visit bands (10/12/14/16px radii), and filled/outlined path icons. point.radius names its own numeric field independently of category colors; cluster-count sizes stay independent. The same feature is returned by lr-map-click on its circle or icon, and CSS token colors follow the theme. Each legend row is handed the very icon record its category draws on the map, so the key shows the symbol instead of describing it in color alone.'),
  render: layers.classified,
};

export const ClusteredImageMarkers: Story = { render: layers.imageMarkers };

export const InteractiveLegend: Story = {
  parameters: docs('Opt-in with `legend-interactive`. Every legend row that carries its own `value` becomes a native toggle button: Tab reaches each one, Enter and Space activate it, and its `aria-pressed` renders the literal "true"/"false" rather than being dropped when unpressed. Hiding a category mutes its points, point strokes and point icons through `--lr-map-hidden-category-opacity` (default 0.15) instead of removing them, so the geography stays legible; the row itself dims only its decorative swatch and re-colours its label through the quiet text token, keeping AA contrast. Interactive rows carry the shared `--lr-icon-button-size` hit-area floor, so they are ~40px tall instead of ~18px; the panel scrolls within the map allocation. Each activation emits the cancelable `lr-map-legend-toggle-request` and announces through the shared polite live region.'),
  render: legends.interactive,
};

export const InteractiveLegendCheckboxRole: Story = {
  parameters: docs('Opt-in with `legend-control-role="checkbox"` alongside `legend-interactive`. Renders the SAME row -- swatch, label, click handler, Tab/Enter/Space activation -- but exposes it as `role="checkbox"` with `aria-checked` in place of `aria-pressed`. Prefer this when the legend reads as a set of independent show/hide toggles (a checklist) rather than a set of pressed/unpressed actions; prefer the default `button` role when the legend reads as filtering actions. A hidden category renders `aria-checked="false"`, inverted the same way `aria-pressed` already was.'),
  render: legends.checkboxes,
};

export const InteractiveLegendControlledHost: Story = {
  parameters: docs('A controlled host: the listener calls `preventDefault()` on `lr-map-legend-toggle-request`, so the component writes nothing at all — no `hiddenCategories`, no `aria-pressed` change, no paint change and no announcement — and the host assigns its own set from the proposal in `event.detail.hiddenCategories`. Here it refuses to hide the last visible category, which is a policy the component deliberately does not encode. A programmatic `hiddenCategories` assignment reconciles without emitting the event, so this loop cannot recur.'),
  render: legends.controlled,
};

export const LegendHeaderSlot: Story = {
  parameters: docs('The `legend-start` slot renders at the TOP of the legend panel — ahead of the gradient bar and every projected row — where the original `legend` slot renders after them. Before it existed, a host-authored panel header could only ever be a footer. Both slots are shown here at once: the header names the key, the footer carries the attribution note. Either one alone opens the panel, exactly as `legend` content alone already did, and neither is made interactive by `legend-interactive`.'),
  render: legends.header,
};

export const CollapsibleLegend: Story = {
  parameters: docs('Opt-in with `legend-collapsible`. The panel grows a native disclosure button whose visible localized text is its accessible name and whose `aria-expanded` renders the literal "true"/"false"; it points at the row list through `aria-controls` inside the same shadow root. `legendOpen` defaults **open**, so adding only `legend-collapsible` never hides an existing key — write `legend-open="false"` to start collapsed (it is a true-defaulting boolean, so the string form is required; the bare attribute cannot express `false`). Collapsing hides the gradient, the rows, the `legend-limit` summary and the trailing `legend` slot, while the `legend-start` slot and the disclosure itself stay visible, so a slotted header survives the collapse and the control that restores the key is never what the collapse hides.'),
  render: legends.collapsible,
};

export const CollapsibleLegendControlledHost: Story = {
  parameters: docs('A controlled host: the listener calls `preventDefault()` on `lr-map-legend-panel-toggle-request`, so the component writes nothing at all — no `legendOpen`, no `aria-expanded` change and no re-render — and the host assigns its own value from the proposal in `event.detail.open`. Here it refuses to collapse the panel while a category is hidden, because the key is the only thing explaining the muted points; that is a policy the component deliberately does not encode. A programmatic `legendOpen` assignment reconciles without emitting the event, so this loop cannot recur.'),
  render: legends.controlledCollapse,
};

export const SectionedLegend: Story = {
  parameters: docs('A `group` on a legend entry splits one flat key into labelled sections, which is what a map painting two layers at once needs. Consecutive entries sharing an identical `group` render as one section — a visible heading plus a `role="group"` the heading names — and an entry with no `group` keeps its declared position rather than being hoisted or sunk. Declaration order is never rewritten, so a repeated group after an interruption opens a second section instead of merging. `group` is caller-supplied data: it renders verbatim and is never resolved through the locale catalogue. Sections are not rows: the 100-row cap and the `legend-limit` summary still count rows.'),
  render: legends.sections,
};

/** `legend-flow="column"` fills each `--lr-map-legend-columns` column top to bottom, so a sorted
 * key reads down; the group heading spans the columns above its rows. */
export const ColumnFlowLegend: Story = { render: legends.columns };

/** An explicit source diff changes one stable feature without replacing the collection. */
export const IncrementalSourceUpdate: Story = { render: layers.sourceUpdate };

/** Larger point collections use clustered GeoJSON instead of individual DOM markers. */
export const MarkerInspectionLimit: Story = { render: layers.markerInspectionLimit };

/**
 * `choropleth.noData` paints features without a value (here Area 2 and Area 5) with its own color
 * and outline instead of leaving them unpainted, and reports `noData: true` when one is clicked.
 * `choroplethLegend` derives the key from the layer: one swatch per band of the step ramp plus a
 * hatched swatch captioned with the `noData` label. `LYRA_MAP_EMPTY_STYLE` keeps the map free of a
 * basemap and of tile requests.
 */
export const ChoroplethNoData: Story = { render: layers.choroplethNoData };

/**
 * A continuous ramp derives a gradient bar from `choropleth.stops`, with the interior stops as ticks.
 * `legendGradientTicks` places its own labelled marks at true positions on the ramp instead.
 */
export const ChoroplethGradientTicks: Story = { render: layers.gradientTicks };

/**
 * `cluster.zoomOnClick` eases the camera into a clicked cluster at the zoom where it breaks apart;
 * reduced motion makes it a jump.
 */
export const ClusterZoomOnClick: Story = { render: layers.clusterZoomOnClick };

/**
 * `controls` adds the standard navigation and scale controls declaratively, with a corner for each
 * and a scale `unit`; changing it replaces only the control whose options changed. Button names
 * follow the element's language.
 */
export const DeclarativeControls: Story = { render: controls.declarative };

/**
 * The `anchor` slot shows content at `anchorLngLat`: above the point, flipped below near the top
 * edge, following the camera, and hidden while the point is off screen. Click an area to anchor its
 * details there; this replaces a hand-positioned popup.
 */
export const AnchoredFeatureDetails: Story = { render: layers.details };

/** Large GeoJSON overlay: data kept by identity, native expressions, a filter, a zoom range,
 *  `before` ordering under the outline, picking and feature state. */
export const LargeStyledGeoJson: Story = { render: layers.largeGeoJson };

/** Reassign fresh overlay descriptors to change paint, layout, filter and zoom bounds
 * while the same native source and layer remain installed. */
export const MutableOverlayLayer: Story = { render: layers.mutableOverlay };

/** `minZoom`/`maxZoom` clamp gestures, commands and fits. */
export const ZoomLimits: Story = { render: camera.zoomLimits };

/** The engine's unnamed `#zoom/lat/lng` fragment, so existing deep links keep working. Disabled in
 *  this embedded demo unless switched on, because Storybook owns its frame's URL. */
export const UnnamedHash: Story = { render: camera.unnamedHash };

/** More than 64 atlas images, a signed-distance-field icon recolored by `icon-color`, and icons
 *  supplied on demand by `imageProvider`. */
export const SpriteCatalogAndLazyImages: Story = { render: resources.sprites };

export const BoundsAtWholeWorldZoom: Story = { render: camera.worldBounds };

/** Canvas clicks use the declared corners, including transparent pixels. */
export const CanvasFootprint: Story = { render: resources.canvasFootprint };

export const OwnedResourcesAndReadiness: Story = { render: resources.readiness };

export const PickingAndFeatureState: Story = {
  args: { allowPickCancellation: true },
  argTypes: { allowPickCancellation: { control: 'boolean' } },
  render: resources.pickingAndFeatureState,
};

export const DrawingAndExplicitEditing: Story = { render: controls.editing };

export const ControlAndLegendTokens: Story = { render: controls.tokens };

export const StickyDrawingWithEdit: Story = { render: controls.stickyEditing };

export const StickyDrawingKeepOnFinish: Story = { render: controls.stickyDrawing };

export const GroupedControlPillAndScale: Story = { render: controls.groupedPill };

export const CornerLegendClearance: Story = { render: controls.cornerLegendClearance };

export const FooterLaneLegend: Story = { render: controls.footerLaneLegend };

export const AnchorFillCard: Story = { render: controls.anchorFillCard };

export const AnchorIconClose: Story = {
  parameters: docs('With `anchor-close-appearance="icon"` the anchor slot\'s close action is the same icon button `lr-map-anchor` renders, named by the localized `close` string, with hover and press from the popup close-button properties.'),
  render: controls.anchorIconClose,
};

export const OverlayGroupsAndAvoidedChrome: Story = { render: controls.overlayGroups };

export const AnchorAvoidExplicitSide: Story = { render: controls.anchorSide };

export const ControlsAvoidAndCornerInset: Story = { render: controls.cornerInset };

export const AttributionAndInitializationTokens: Story = { render: controls.attributionTokens };

export const AnchorBoundaryAndFocus: Story = { render: controls.anchorFocus };

export const InitializationAndImageExport: Story = { render: resources.imageExport };

export const CanvasSourceZoomAndOpacity: Story = { render: resources.canvasZoom };

export const KeyboardCenterActivation: Story = {
  parameters: docs('Tab to the map, pan with the arrow keys so a square sits under the centre, then press Enter or Space. The feature at the view centre is activated through the same hit query as a click, and `lr-map-click` carries `trigger: \'keyboard\'`. `getVisibleBounds({ padded: false })` reads the viewport box synchronously.'),
  render: resources.keyboard,
};

export const InteractionInitialization: Story = {
  parameters: docs('Requested control outlines stay in place, decorative and non-interactive, after the map starts until each control finishes loading, so the corners do not empty and refill.'),
  render: controls.initialization,
};

export const ThemedOverlayPaint: Story = { render: resources.overlayPaint };

export const BasemapSelectorsAndPointer: Story = { render: resources.selectors };

export const DrawingMeasurementsAndShortcuts: Story = { render: controls.measurements };

export const GeolocationSuccess: Story = { render: controls.geolocation };

export const CanvasRedrawAndLocalImage: Story = { render: resources.canvasRedraw };

/** Eight independent controllers publish through one application-owned aggregator. */
export const IndependentModules: Story = { render: resources.modules };

export const OrderedLinkedControls: Story = {
  parameters: docs('Geolocation order −1 puts it first in both visual and keyboard order. Corner, native icon and credit-link parts customize the controls; the scale token hides only the ruler. Moving corners retains the controls. Expanded-attribution tokens also reach the row containers.'),
  render: controls.ordering,
};

export const GeoJsonRowBoundsAndOrder: Story = { render: layers.rowBounds };

/** Finite primary vector styling with row-owned opacity and a property filter. */
export const TypedVectorStyle: Story = { render: resources.typedVectorStyle };

export const BasemapPlacement: Story = { render: resources.basemapPlacement };

export const GlobeAndTerrain: Story = {
  args: { lang: 'en', allowControlChanges: true },
  argTypes: { allowControlChanges: { control: 'boolean' }, lang: { control: 'select', options: ['en', 'fr', 'ar'] } },
  parameters: docs('Typed projection and terrain settings with caller-owned controls and synthetic offline elevation. The scale slider is an example choice, not a limit of the terrain API. Missing elevation demonstrates the localized fallback; Retry restores the valid style. Component-owned globe and terrain toggles share the same properties with the surrounding controls.'),
  render: scenes.globeAndTerrain,
};

export const NetworkMonitoringShowcase: Story = {
  name: 'Network monitoring showcase',
  parameters: docs('Synthetic stations, two moving relays, scheduled links, advisory regions and availability history share one playback clock. Select a node to inspect its history. Open **Links and environment** to read the current map conditions in text. Save and restore a viewpoint, play a camera tour or follow a relay. A drag, wheel or keyboard gesture ends the camera action and reports `lr-map-camera-interrupt`. Use the playback slider with Home and End to reach the first and last observations. Choose Arabic for a right-to-left layout or change the Storybook theme. Switch the data state to preview loading, empty and failure handling. Reduced motion holds relays at observed samples and turns camera transitions into jumps. No physical reachability or orbital calculation is implied.'),
  render: networkMonitoringShowcase,
};

export const FullBleedCanvas: Story = {
  parameters: docs('Assign a containing ancestor to canvasTarget. The map paints behind translucent chrome while its host keeps controls, legend and camera framing in the uncovered region. No native engine measurements or container-part positioning are needed.'),
  render: resources.fullBleedCanvas,
};

/** Play time-stamped GPS observations and use the original sample index to show a field note. */
export const RoutePlayback: Story = { render: camera.routePlayback };

export const HoverReadout: Story = { render: camera.hoverReadout };

export const CoordinateMenu: Story = { render: camera.coordinateMenu };
