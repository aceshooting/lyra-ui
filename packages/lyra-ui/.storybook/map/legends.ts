import { html } from 'lit';
import type {
  LyraMapGeoJsonDataLayer,
  LyraMapLegendEntry,
  LyraMapPointIcon,
} from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import { offlineStyle, legend } from './basemaps.js';

export const bounded = () => {
  const patterns = ['solid', 'diagonal', 'dots', 'crosshatch'] as const;
  const entries: LyraMapLegendEntry[] = Array.from({ length: 104 }, (_, index) => ({
    color: index % 2 === 0 ? storyColor('brand') : storyColor('danger'),
    label: `Category ${index + 1}`,
    pattern: patterns[index % patterns.length]!,
  }));
  return html`
      <lr-map
        style="height: 20rem; --lr-map-legend-inline-size: 12rem; --lr-map-legend-font-family: var(--lr-font-mono)"
        .legend=${entries}
        .mapStyle=${offlineStyle}
      ></lr-map>
    `;
};

// One category list supplies the symbols and colors to both the layer and its key.
const INTERACTIVE_CATEGORIES = [
  { value: 'home', label: 'Home', tone: 'brand', pattern: 'solid',
    path: 'M2 12L12 2L22 12V22H2Z' },
  { value: 'work', label: 'Work', tone: 'success', pattern: 'diagonal',
    path: 'M8 6V3H16V6M3 6H21V21H3ZM3 11H21' },
  { value: 'shop', label: 'Shop', tone: 'warning', pattern: 'dots',
    path: 'M4 2H20L23 9H21V22H3V9H1ZM6 12V20H10V12Z' },
] as const;

function interactiveLayer(): LyraMapGeoJsonDataLayer {
  const icons = INTERACTIVE_CATEGORIES.map(
    ({ value, path }) => ({ value, path }) satisfies LyraMapPointIcon,
  );
  return {
    sourceId: 'places',
    geojson: { type: 'FeatureCollection', features: Array.from({ length: 900 }, (_, index) => ({
      type: 'Feature', id: index,
      properties: { category: INTERACTIVE_CATEGORIES[index % 3]!.value },
      geometry: { type: 'Point', coordinates: [((index % 30) - 15) * 0.0015, (Math.floor(index / 30) - 15) * 0.0015] },
    })) },
    point: {
      field: 'category',
      colors: INTERACTIVE_CATEGORIES.map(({ value, tone }) => [value, storyColor(tone)] as const),
      radius: 8, strokeWidth: 1, iconSize: 12, icons,
    },
  };
}

function interactiveLegend(): LyraMapLegendEntry[] {
  return INTERACTIVE_CATEGORIES.map(({ value, label, tone, pattern, path }) => ({
    value, label, color: storyColor(tone), pattern, icon: { value, path },
  }));
}

export const interactive = () => html`<lr-map
    label="Interactive category legend"
    legend-interactive
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  ></lr-map>`;

export const checkboxes = () => html`<lr-map
    label="Checkbox-role category legend"
    legend-interactive
    legend-control-role="checkbox"
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  ></lr-map>`;

export const controlled = () => {
  const onToggle = (event: Event): void => {
    const toggle = event as CustomEvent<{ readonly hiddenCategories: readonly string[] }>;
    toggle.preventDefault();
    const proposed = toggle.detail.hiddenCategories;
    if (proposed.length >= INTERACTIVE_CATEGORIES.length) return;
    (event.currentTarget as HTMLElement & { hiddenCategories: readonly string[] }).hiddenCategories = proposed;
  };
  return html`<lr-map
      label="Host-controlled category legend"
      legend-interactive
      @lr-map-legend-toggle-request=${onToggle}
      .mapStyle=${offlineStyle}
      .zoom=${13}
      .dataLayers=${[interactiveLayer()]}
      .legend=${interactiveLegend()}
    ></lr-map>`;
};

export const header = () => html`<lr-map
    label="Legend with a slotted header and footer"
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .legend=${legend()}
  >
    <strong slot="legend-start">Risk band</strong>
    <small slot="legend">Source: internal survey</small>
  </lr-map>`;

export const collapsible = () => html`<lr-map
    label="Collapsible legend"
    legend-collapsible
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .dataLayers=${[interactiveLayer()]}
    .legend=${interactiveLegend()}
  >
    <strong slot="legend-start">Places</strong>
  </lr-map>`;

export const controlledCollapse = () => {
  const onPanelToggle = (event: Event): void => {
    const proposal = event as CustomEvent<{ readonly open: boolean }>;
    proposal.preventDefault();
    const map = event.currentTarget as HTMLElement & {
      legendOpen: boolean;
      hiddenCategories: readonly string[];
    };
    if (!proposal.detail.open && map.hiddenCategories.length > 0) return;
    map.legendOpen = proposal.detail.open;
  };
  return html`<lr-map
      label="Host-controlled legend disclosure"
      legend-collapsible
      legend-interactive
      @lr-map-legend-panel-toggle-request=${onPanelToggle}
      .mapStyle=${offlineStyle}
      .zoom=${13}
      .dataLayers=${[interactiveLayer()]}
      .legend=${interactiveLegend()}
    ></lr-map>`;
};

export const sections = () => html`<lr-map
    label="Sectioned legend"
    legend-collapsible
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .legend=${[
      { color: storyColor('brand'), label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: storyColor('success'), label: 'Tram', pattern: 'diagonal', group: 'Transit' },
      { color: storyColor('warning'), label: 'Unclassified', pattern: 'dots' },
      { color: storyColor('danger'), label: 'Flood plain', pattern: 'crosshatch', group: 'Hazards' },
    ] satisfies LyraMapLegendEntry[]}
  ></lr-map>`;

export const columns = () => html`<lr-map
    label="Column flow legend"
    legend-flow="column" legend-interactive legend-control-role="checkbox"
    style="--lr-map-legend-columns: 2"
    .mapStyle=${offlineStyle}
    .zoom=${13}
    .legend=${[
      { color: storyColor('brand'), label: 'Bus', value: 'bus', icon: { path: 'M3 5H21V18H3Z' }, pattern: 'solid', group: 'Transit' },
      { color: storyColor('success'), label: 'Ferry', value: 'ferry', pattern: 'solid', group: 'Transit' },
      { color: storyColor('warning'), label: 'Metro', value: 'metro', pattern: 'solid', group: 'Transit' },
      { color: storyColor('danger'), label: 'Tram', value: 'tram', pattern: 'solid', group: 'Transit' },
    ] satisfies LyraMapLegendEntry[]}
  ></lr-map>`;
