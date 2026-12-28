import type { StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapChoroplethLayer,
  LyraMapEventMap,
  LyraMapGeoJsonDataLayer,
  LyraMapLayerChangeDetail,
  LyraMapLayersControlOptions,
  LyraMapMarker,
  LyraMapOverlays,
  LyraMapPointIcon,
} from '../../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE as emptyStyle } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import { offlineStyle, osmStyle, legend } from './basemaps.js';

export const switcher = () => {
  let basemap = 'street';
  const shown = { stops: true, amenities: true };
  let stop = 'museum';
  let tone = 'brand';
  let kinds: readonly string[] = ['cafe', 'park'];
  const pin = { path: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11Z', mode: 'stroke' as const };
  const stopColor = storyColor('danger');
  const cafeColor = storyColor('warning');
  const parkColor = storyColor('success');
  const controls = (): LyraMapLayersControlOptions => ({
    basemap,
    basemaps: [{ id: 'street', label: 'Street grid' }, { id: 'minimal', label: 'Minimal' }],
    groups: [{
      id: 'places', label: 'Places',
      overlays: [
        { id: 'tone', label: 'Stop color', toggle: false, picker: {
          value: tone, choices: [{ id: 'brand', label: 'Theme', color: 'var(--lr-color-brand)' }, { id: 'red', label: 'Red', color: stopColor }],
        } },
        { id: 'stops', label: 'Tour stop', visible: shown.stops, icon: pin, picker: {
          label: 'Stop', value: stop, choices: [{ id: 'museum', label: 'Museum' }, { id: 'garden', label: 'Garden' }],
        } },
        { id: 'amenities', label: 'Amenities', visible: shown.amenities, picker: {
          label: 'Kinds', multiple: true, values: kinds, disabled: !shown.amenities,
          choices: [{ id: 'cafe', label: 'Cafes', color: cafeColor }, { id: 'park', label: 'Parks', color: parkColor }],
        } },
      ],
    }],
  });
  const markers = (): readonly LyraMapMarker[] => {
    const color = tone === 'red' ? stopColor : undefined;
    const list: LyraMapMarker[] = [];
    if (shown.stops) list.push(stop === 'museum'
      ? { id: 'museum', lngLat: [2.3358, 48.8615], label: 'Museum', color }
      : { id: 'garden', lngLat: [2.327, 48.8638], label: 'Garden', color });
    if (!shown.amenities) return list;
    if (kinds.includes('cafe')) list.push({ id: 'cafe', lngLat: [2.3372, 48.8598], label: 'Cafe', color: cafeColor });
    if (kinds.includes('park')) list.push({ id: 'park', lngLat: [2.3305, 48.8645], label: 'Park', color: parkColor });
    return list;
  };
  return html`<lr-map style="height: 20rem" center="[2.332, 48.863]" zoom="13"
      legend-placement="bottom-end" legend-clearance="corner"
      .mapStyle=${offlineStyle} .markers=${markers()} .legend=${legend()}
      .controls=${{ attribution: false, layers: controls() }}
      @lr-map-layer-change=${(event: CustomEvent<LyraMapLayerChangeDetail>) => {
        const map = event.currentTarget as LyraMap;
        const change = event.detail;
        if (change.kind === 'basemap') {
          basemap = change.id;
          map.mapStyle = basemap === 'street' ? offlineStyle : emptyStyle;
        } else if (change.kind === 'overlay') {
          shown[change.id as keyof typeof shown] = change.visible;
        } else if (change.id === 'amenities') {
          kinds = change.values ?? kinds;
        } else if (change.id === 'tone') {
          tone = change.value;
        } else {
          stop = change.value;
        }
        map.markers = markers();
        map.controls = { attribution: false, layers: controls() };
      }}></lr-map>`;
};

function rectangle(west: number, north: number, east: number, south: number) {
  return {
    type: 'Polygon' as const,
    coordinates: [[[west, north], [east, north], [east, south], [west, south], [west, north]]],
  };
}

function colorRamp(low: number, middle: number, high: number): [number, string][] {
  return [[low, storyColor('brand')], [middle, storyColor('warning')], [high, storyColor('danger')]];
}

export const choropleth = () => {
  const choropleth: LyraMapChoroplethLayer = {
    sourceId: 'regions',
    field: 'value',
    stops: colorRamp(0, 50, 100),
    interpolation: 'logarithmic',
    geojson: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { value: 20 }, geometry: rectangle(2.25, 48.9, 2.35, 48.85) },
        { type: 'Feature', properties: { value: 80 }, geometry: rectangle(2.35, 48.9, 2.45, 48.85) },
      ],
    },
  };
  let map: LyraMap | undefined, reversed = false;
  return html`
      <lr-button @click=${() => {
        if (!map) return;
        reversed = !reversed;
        const stops = choropleth.stops.map(([value], index) =>
          [value, choropleth.stops[reversed ? choropleth.stops.length - 1 - index : index]![1]] as const);
        map.choropleth = { ...choropleth, stops }; map.legendGradient = stops;
      }}>Reverse the color scale</lr-button>
      <lr-map
        ${ref(node => { map = node as LyraMap | undefined; })}
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="10"
        .legendGradient=${choropleth.stops}
        .choropleth=${choropleth}
        .mapStyle=${osmStyle}
      ></lr-map>
    `;
};

export const dataLayers = () => {
  const dataLayers: LyraMapGeoJsonDataLayer[] = [
    {
      sourceId: 'route',
      tone: 'success',
      geojson: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [2.2945, 48.8584],
            [2.3364, 48.8606],
            [2.3522, 48.8566],
          ],
        },
      },
    },
    {
      sourceId: 'poi',
      tone: 'danger',
      geojson: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [2.3522, 48.8566] },
      },
    },
  ];
  return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="12"
        .dataLayers=${dataLayers}
        .mapStyle=${osmStyle}
      ></lr-map>
    `;
};

export const themedFillOpacity = () => {
  const choropleth: LyraMapChoroplethLayer = {
    sourceId: 'theme-regions',
    field: 'value',
    stops: [[0, storyColor('brand')], [100, storyColor('danger')]],
    geojson: {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: { value: 70 },
        geometry: rectangle(2.26, 48.89, 2.34, 48.84),
      }],
    },
  };
  const dataLayers: LyraMapGeoJsonDataLayer[] = [{
    sourceId: 'theme-zone',
    tone: 'success',
    geojson: {
      type: 'Feature',
      properties: {},
      geometry: rectangle(2.35, 48.89, 2.43, 48.84),
    },
  }];
  return html`
      <div style="--lr-map-choropleth-fill-opacity: 0.42">
        <lr-map
          style="block-size: var(--lr-size-20rem)"
          center="[2.3522, 48.8566]"
          zoom="11"
          .choropleth=${choropleth}
          .dataLayers=${dataLayers}
          .mapStyle=${offlineStyle}
        ></lr-map>
      </div>
    `;
};

// Each point layer gets its own repeatable sequence for stable screenshots.
function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

export const clusteredPoints = () => {
  let status: HTMLOutputElement | undefined;
  let selection = 0;
  const showMembers = async (event: LyraMapEventMap['lr-map-click']): Promise<void> => {
    const request = ++selection;
    const { origin, sourceId, feature } = event.detail;
    const clusterId = feature?.properties?.['cluster_id'];
    const map = event.currentTarget as LyraMap;
    if (origin !== 'cluster' || !sourceId || typeof clusterId !== 'number') {
      if (status) status.textContent = 'Select a cluster to see its listings.';
      return;
    }
    if (status) status.textContent = 'Loading cluster listings…';
    const members = await map.getClusterLeaves(sourceId, clusterId, { limit: 5, offset: 0 });
    if (request !== selection || !status) return;
    status.textContent = members.length
      ? `First ${members.length} listings: ${members.map(member => member.properties?.['listing']).join(', ')}`
      : 'No listings available for this cluster.';
  };
  const random = seededRandom(20260820);
  const dataLayers: LyraMapGeoJsonDataLayer[] = [
    {
      sourceId: 'listings',
      tone: 'accent',
      cluster: {
        radius: 60,
        maxZoom: 13,
        radiusSteps: [[0, 14], [25, 20], [100, 28]],
        colorSteps: colorRamp(0, 25, 100),
        strokeColor: 'var(--lr-color-neutral)',
        countColor: 'var(--lr-color-on-warning)',
        countHaloColor: 'var(--lr-color-neutral)',
        countHaloWidth: 1,
      },
      geojson: {
        type: 'FeatureCollection',
        features: Array.from({ length: 600 }, (_unused, index) => ({
          type: 'Feature' as const,
          id: index,
          properties: { listing: index },
          geometry: {
            type: 'Point' as const,
            coordinates: [2.25 + random() * 0.22, 48.8 + random() * 0.12],
          },
        })),
      },
    },
  ];
  return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="10"
        .dataLayers=${dataLayers}
        .mapStyle=${osmStyle}
        @lr-map-click=${(event: LyraMapEventMap['lr-map-click']) => { void showMembers(event); }}
      ></lr-map>
      <output ${ref(element => { status = element as HTMLOutputElement | undefined; })}>Select a cluster to see its listings.</output>
    `;
};

export const heatmapDensity = () => {
  const random = seededRandom(987654321);
  // Starting above zero lets the map supply the transparent floor.
  const stops = colorRamp(0.4, 0.7, 1);
  const dataLayers: LyraMapGeoJsonDataLayer[] = [
    {
      sourceId: 'density',
      kind: 'heatmap',
      heatmap: {
        weightField: 'intensity',
        weightRange: [0, 10],
        radius: [[7, 14], [13, 40]],
        intensity: [[7, 1], [13, 3]],
        opacity: 0.75,
        stops,
      },
      geojson: {
        type: 'FeatureCollection',
        features: Array.from({ length: 400 }, (_unused, index) => ({
          type: 'Feature' as const,
          id: index,
          properties: { intensity: Math.round(random() * 10) },
          geometry: {
            type: 'Point' as const,
            coordinates: [2.28 + random() * 0.16, 48.82 + random() * 0.09],
          },
        })),
      },
    },
  ];
  return html`
      <lr-map
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="11"
        .dataLayers=${dataLayers}
        .legendGradient=${stops.slice(1)}
        legend-gradient-lo-label="Sparse"
        legend-gradient-hi-label="Dense"
        .mapStyle=${osmStyle}
      ></lr-map>
    `;
};

export const routeSpeed = () => {
  const stops = colorRamp(0, 50, 100);
  const layer: LyraMapGeoJsonDataLayer = {
    sourceId: 'routes',
    geojson: { type: 'FeatureCollection', features: [20, 50, 85].map((speed, index) => ({
      type: 'Feature', id: `route-${index}`, properties: { speed },
      geometry: { type: 'LineString', coordinates: [[-0.025, (index - 1) * 0.01], [0.025, (index - 1) * 0.01]] },
    })) },
    line: { field: 'speed', stops, width: 5, opacity: 0.9 },
  };
  return html`<lr-map label="Route speeds" .mapStyle=${offlineStyle} zoom="12"
      .dataLayers=${[layer]} .legendGradient=${stops}
      legend-gradient-lo-label="0 km/h" legend-gradient-hi-label="100 km/h"></lr-map>`;
};

export const routeCategories = () => {
  const colors = [['Rail', storyColor('brand')], ['Air', storyColor('danger')]] as const;
  const layer: LyraMapGeoJsonDataLayer = {
    sourceId: 'journey',
    geojson: { type: 'FeatureCollection', features: colors.map(([mode], index) => ({
      type: 'Feature', properties: { mode, day: index === 0 ? 'Weekday' : 'Weekend' },
      geometry: { type: 'LineString', coordinates: [[-0.025, 0], [0, 0.01 * index], [0.025, 0.015 * index]] },
    })) },
    line: { field: 'mode', colors, dash: [['Air', [3, 2]]], widthStops: [[9, 2], [14, 8]], opacityField: 'day', opacities: [['Weekday', 0.65]] },
  };
  return html`<lr-map label="Rail and air routes" .mapStyle=${offlineStyle} zoom="12"
      .dataLayers=${[layer]} legend-interactive .legend=${colors.map(([label, color]) => ({ label, value: label, color }))}></lr-map>`;
};

export const classified: NonNullable<StoryObj['render']> = ({ zoom }) => {
  const categories = ['home', 'work', 'shop'];
  const icons = [
    { value: 'home', path: 'M2 12L12 2L22 12V22H2Z' },
    { value: 'work', path: 'M8 6V3H16V6M3 6H21V21H3ZM3 11H21',
      mode: 'stroke', strokeWidth: 1.75, lineCap: 'round', lineJoin: 'round' },
    { value: 'shop', path: 'M4 2H20L23 9H21V22H3V9H1ZM6 12V20H10V12Z' },
  ] as const satisfies readonly LyraMapPointIcon[];
  const layer: LyraMapGeoJsonDataLayer = {
    sourceId: 'places', cluster: {},
    geojson: { type: 'FeatureCollection', features: Array.from({ length: 1200 }, (_, index) => ({
      type: 'Feature', id: index, properties: { category: categories[index % 3], visits: [1, 20, 70, 150][Math.floor(index / 3) % 4] },
      geometry: { type: 'Point', coordinates: [((index % 40) - 20) * 0.001, (Math.floor(index / 40) - 15) * 0.001] },
    })) },
    point: { field: 'category', colors: [['home', storyColor('brand')], ['work', storyColor('success')], ['shop', storyColor('warning')]],
      radius: { field: 'visits', stops: [[0, 10], [10, 12], [50, 14], [100, 16]], fallback: 10 },
      strokeWidth: 1, iconSize: 14,
      icons,
    },
  };
  return html`<lr-map label="Classified locations" .mapStyle=${offlineStyle} .zoom=${zoom}
      .dataLayers=${[layer]} .legend=${[
        { label: 'Home', color: storyColor('brand'), pattern: 'solid', icon: icons[0] },
        { label: 'Work', color: storyColor('success'), pattern: 'diagonal', icon: icons[1] },
        { label: 'Shop', color: storyColor('warning'), pattern: 'dots', icon: icons[2] },
      ]}></lr-map>`;
};

export const imageMarkers = () => {
  const layer: LyraMapGeoJsonDataLayer = {
    sourceId: 'places', cluster: { zoomOnClick: true },
    point: { image: { field: 'thumbnail', size: 40, shape: 'circle', border: storyColor('brand') } },
    geojson: { type: 'FeatureCollection', features: [-0.24, 0.12, 0.125].map((longitude, index) => ({
      type: 'Feature', id: index, properties: { thumbnail: index === 1 ? './lyra-mark.svg' : './fixtures/story-image.svg' },
      geometry: { type: 'Point', coordinates: [longitude, 0] },
    })) },
  };
  return html`<lr-map label="Clustered image markers" .zoom=${9} .center=${[0, 0]}
      .mapStyle=${offlineStyle} .dataLayers=${[layer]}></lr-map>`;
};

export const sourceUpdate = () => {
  let map: LyraMap | undefined;
  let value = 0;
  const dataLayers: LyraMapGeoJsonDataLayer[] = [{ sourceId: 'points', geojson: {
    type: 'FeatureCollection', features: [{ type: 'Feature', id: 'point',
      geometry: { type: 'Point', coordinates: [0, 0] }, properties: { value: 0 } }],
  } }];
  return html`<button @click=${() => map?.updateSourceData('points', {
      update: [{ id: 'point', addOrUpdateProperties: [{ key: 'value', value: ++value }] }],
    })}>Update feature value</button>
    <lr-map ${ref(element => { map = element as LyraMap | undefined; })}
      label="Incremental point data" .mapStyle=${offlineStyle} .dataLayers=${dataLayers}
      .center=${[0, 0]} zoom="2"></lr-map>`;
};

export const markerInspectionLimit = () => html`<lr-map label="Bounded markers" .mapStyle=${offlineStyle}
    .markers=${Array.from({ length: 2001 }, (_, index) => ({ id: String(index), lngLat: [index % 180, 0] }))}
    @lr-map-load=${(event: Event) => {
      const map = event.currentTarget as LyraMap;
      map.title = map.markersTruncated ? 'The first 2,000 marker entries are shown.' : '';
    }}></lr-map>`;

/** A row of unit squares south-east of Paris; `null` leaves a square without a `value` property. */
function valueSquares(values: readonly (number | null)[]): LyraMapChoroplethLayer['geojson'] {
  return {
    type: 'FeatureCollection',
    features: values.map((value, index) => {
      const west = 2.2 + index * 0.08;
      return {
        type: 'Feature' as const,
        id: index,
        properties: { name: `Area ${index + 1}`, ...(value === null ? {} : { value }) },
        geometry: rectangle(west, 48.9, west + 0.07, 48.83),
      };
    }),
  };
}

const AREA_VALUES = [12, null, 34, 58, null, 76, 91, 23];

export const choroplethNoData = () => {
  const choropleth: LyraMapChoroplethLayer = {
    sourceId: 'areas',
    field: 'value',
    interpolation: 'step',
    stops: colorRamp(0, 40, 80),
    noData: { color: storyColor('noData'), strokeColor: storyColor('danger'), strokeWidth: 2, label: 'Not surveyed' },
    geojson: valueSquares(AREA_VALUES),
  };
  let readout: HTMLElement | undefined;
  return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <lr-map
          style="height: 20rem"
          label="Areas by value, with unsurveyed areas"
          center="[2.48, 48.865]"
          zoom="10.5"
          choropleth-legend
          .choropleth=${choropleth}
          .mapStyle=${emptyStyle}
          @lr-map-click=${(event: CustomEvent<{ feature?: { properties?: { name?: string } }; noData?: true }>) => {
            if (!readout) return;
            const name = event.detail.feature?.properties?.name;
            readout.textContent = name
              ? `${name}: ${event.detail.noData ? 'no data' : 'has a value'}`
              : 'Click an area';
          }}
        ></lr-map>
        <span ${ref((node) => (readout = node as HTMLElement | undefined))} role="status">Click an area</span>
      </div>
    `;
};

export const gradientTicks = () => {
  const choropleth: LyraMapChoroplethLayer = {
    sourceId: 'areas',
    field: 'value',
    interpolation: 'logarithmic',
    stops: colorRamp(0, 25, 100),
    noData: {},
    geojson: valueSquares(AREA_VALUES),
  };
  return html`
      <lr-map
        style="height: 20rem"
        label="Areas by value on a logarithmic ramp"
        center="[2.48, 48.865]"
        zoom="10.5"
        choropleth-legend
        legend-gradient-lo-label="0"
        legend-gradient-hi-label="100+"
        .legendGradientTicks=${[{ value: 25, label: 'Median' }, 60]}
        .choropleth=${choropleth}
        .mapStyle=${emptyStyle}
      ></lr-map>
    `;
};

export const clusterZoomOnClick = () => {
  const random = seededRandom(20261020);
  const dataLayers: LyraMapGeoJsonDataLayer[] = [
    {
      sourceId: 'stops',
      tone: 'accent',
      cluster: { radius: 60, maxZoom: 14, zoomOnClick: true },
      geojson: {
        type: 'FeatureCollection',
        features: Array.from({ length: 300 }, (_unused, index) => ({
          type: 'Feature' as const,
          id: index,
          properties: { stop: index },
          geometry: {
            type: 'Point' as const,
            coordinates: [2.2 + random() * 0.3, 48.8 + random() * 0.15],
          },
        })),
      },
    },
  ];
  return html`
      <lr-map
        style="height: 20rem"
        label="Clustered stops; click a cluster to zoom into it"
        center="[2.35, 48.875]"
        zoom="9.5"
        .dataLayers=${dataLayers}
        .mapStyle=${offlineStyle}
      ></lr-map>
    `;
};

export const details = () => {
  let map: LyraMap | undefined;
  let title: HTMLElement | undefined;
  const choropleth: LyraMapChoroplethLayer = {
    sourceId: 'areas',
    field: 'value',
    stops: [[0, storyColor('brand')], [100, storyColor('danger')]],
    noData: {},
    geojson: valueSquares(AREA_VALUES),
  };
  return html`
      <lr-map
        ${ref((node) => (map = node as LyraMap | undefined))}
        style="height: 20rem"
        label="Areas; click one to show its details"
        center="[2.48, 48.865]"
        zoom="10.5"
        .choropleth=${choropleth}
        .mapStyle=${emptyStyle}
        @lr-map-click=${(event: CustomEvent<{ lngLat: [number, number]; feature?: { properties?: { name?: string } } }>) => {
          const name = event.detail.feature?.properties?.name;
          if (title) title.textContent = name ?? '';
          if (map) map.anchorLngLat = name ? event.detail.lngLat : null;
        }}
      >
        <div slot="anchor" role="group" aria-labelledby="anchored-details-title">
          <strong id="anchored-details-title" ${ref((node) => (title = node as HTMLElement | undefined))}></strong>
          <lr-button size="small" @click=${() => { if (map) map.anchorLngLat = null; }}>Close</lr-button>
        </div>
      </lr-map>
    `;
};

/** Builds a regular grid of square polygons with `count` cells per side, centred on 0,0. */
function cellGrid(count: number, size: number) {
  const features = [];
  for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
    const x = (column - count / 2) * size, y = (row - count / 2) * size;
    features.push({ type: 'Feature' as const, id: row * count + column,
      properties: { tier: (row + column) % 3 === 0 ? 'district' : 'commune', share: ((row * 7 + column * 13) % 100) / 100 },
      geometry: { type: 'Polygon' as const, coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]] } });
  }
  return { type: 'FeatureCollection' as const, features };
}

export const largeGeoJson = () => {
  const grid = cellGrid(120, 0.25);
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  let selected: string | number | undefined;
  return html`
      <p>14,400 polygons in one GeoJSON overlay, painted by native expressions between zoom 2 and 9.</p>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Large styled GeoJSON overlay" center="[0, 0]" zoom="4" style="block-size: 24rem"
        .mapStyle=${emptyStyle}
        .overlays=${{
          sources: [
            { id: 'cells', source: { type: 'geojson', data: grid } },
            { id: 'outline', source: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: {
              type: 'LineString', coordinates: [[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]] } } } },
          ],
          layers: [
            { layer: { id: 'outline-line', type: 'line', source: 'outline', paint: { 'line-color': storyColor('danger'), 'line-width': 3 } } },
            { interactive: true, before: 'outline-line', layer: {
              id: 'cells-fill', type: 'fill', source: 'cells', minzoom: 2, maxzoom: 9,
              filter: ['==', ['get', 'tier'], 'commune'],
              paint: {
                'fill-color': ['coalesce', ['feature-state', 'color'],
                  ['interpolate', ['linear'], ['get', 'share'], 0, storyColor('success'), 1, storyColor('warning')]],
                'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.3, 6, 0.8],
              },
            } },
          ],
        }}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string; hit?: { id?: string | number } }>) => {
          if (!map) return;
          if (selected !== undefined) map.removeFeatureState({ origin: 'overlay', source: 'cells', id: selected });
          selected = event.detail.hit?.id;
          if (selected !== undefined) map.setFeatureState({ origin: 'overlay', source: 'cells', id: selected }, { color: storyColor('brand') });
          if (status) status.textContent = selected === undefined ? 'Map background' : `${event.detail.sourceId} cell ${selected}`;
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click a cell to select it.</p>
    `;
};

export const mutableOverlay = () => {
  const data = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { side: 'west' }, geometry: { type: 'Polygon', coordinates: [[[-12, -8], [-2, -8], [-2, 8], [-12, 8], [-12, -8]]] } },
    { type: 'Feature', properties: { side: 'east' }, geometry: { type: 'Polygon', coordinates: [[[2, -8], [12, -8], [12, 8], [2, 8], [2, -8]]] } },
  ] };
  let map: LyraMap | undefined, east = false, hidden = false;
  let status: HTMLElement | undefined;
  const snapshot = (): LyraMapOverlays => ({
    sources: [{ id: 'regions', source: { type: 'geojson', data } }],
    layers: [{ interactive: true, layer: {
      id: 'region-fill', type: 'fill', source: 'regions', minzoom: east ? 3 : 2, maxzoom: east ? 8 : 9,
      filter: ['==', ['get', 'side'], east ? 'east' : 'west'],
      layout: { visibility: hidden ? 'none' : 'visible' },
      paint: { 'fill-color': east ? storyColor('success') : storyColor('brand'), 'fill-opacity': east ? 0.8 : 1 },
    } }],
  });
  const update = () => {
    if (map) map.overlays = snapshot();
    if (status) status.textContent = hidden ? 'Overlay hidden' : `${east ? 'Eastern' : 'Western'} region visible`;
  };
  return html`
      <lr-button @click=${() => { east = !east; update(); }}>Switch region and paint</lr-button>
      <lr-button @click=${() => { hidden = !hidden; update(); }}>Toggle visibility</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Mutable overlay layer" center="[0, 0]" zoom="4" style="block-size: 20rem"
        .mapStyle=${emptyStyle} .overlays=${snapshot()}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Western region visible</p>
    `;
};

export const rowBounds = () => {
  let map: LyraMap | undefined;
  let visible = true;
  const geojson = { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [[[-8, -6], [8, -6], [8, 6], [-8, 6], [-8, -6]]] } }] };
  const rows = (): readonly LyraMapGeoJsonDataLayer[] => [{ sourceId: 'area', geojson,
    minZoom: 2, maxZoom: visible ? 8 : 2, before: 'reference-line', color: storyColor('brand') }];
  return html`
      <p>The area is visible from zoom 2 to zoom 8, below the reference outline.</p>
      <button type="button" @click=${() => { visible = !visible; if (map) map.dataLayers = rows(); }}>Toggle area</button>
      <lr-map label="Area visibility and layer order" style="block-size:22rem" zoom="3"
        ${ref(node => { map = node as LyraMap | undefined; })}
        .mapStyle=${emptyStyle} .dataLayers=${rows()}
        .overlays=${{ sources: [{ id: 'reference', source: { type: 'geojson', data: geojson } }],
          layers: [{ layer: { id: 'reference-line', type: 'line', source: 'reference',
            paint: { 'line-color': storyColor('danger'), 'line-width': 4 } } }] }}></lr-map>
    `;
};
