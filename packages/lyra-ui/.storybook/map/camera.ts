import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapBounds,
  LyraMapEventMap,
  LyraMapHoverReadoutFormatter,
  LyraMapMarker,
  LyraMapMarkerActivationDetail,
  LyraMapViewChangeDetail,
} from '../../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE as emptyStyle } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import { offlineStyle, osmStyle } from './basemaps.js';

export const markers = () => {
  let map: LyraMap | undefined;
  const markers: LyraMapMarker[] = [
    { id: 'eiffel', lngLat: [2.2945, 48.8584], label: 'Eiffel Tower' },
    {
      id: 'louvre',
      lngLat: [2.3364, 48.8606],
      color: storyColor('danger'),
      unsafeHtml: '<strong>Louvre</strong><br>Museum',
    },
  ];
  return html`
      <button @click=${() => map?.focusMarker('louvre')}>Focus the Louvre marker</button>
      <lr-map
        ${ref(node => { map = node as LyraMap | undefined; })}
        style="height: 20rem"
        center="[2.3522, 48.8566]"
        zoom="12"
        .renderWorldCopies=${false}
        .markers=${markers}
        selected-marker-id="eiffel"
        .mapStyle=${osmStyle}
        @lr-map-marker-activate=${(event: CustomEvent<LyraMapMarkerActivationDetail>) => {
          (event.currentTarget as LyraMap).selectedMarkerId = event.detail.id ?? '';
        }}
      ></lr-map>
    `;
};

const cities = (): LyraMapMarker[] => [
  { id: 'lisbon', lngLat: [-9.1393, 38.7223], label: 'Lisbon' },
  { id: 'paris', lngLat: [2.3522, 48.8566], label: 'Paris' },
  { id: 'berlin', lngLat: [13.405, 52.52], label: 'Berlin' },
];

function cameraLabel({ center, zoom, source }: LyraMapViewChangeDetail) {
  return `source: ${source} · center: ${center.map(value => value.toFixed(2)).join(', ')} · zoom: ${zoom.toFixed(2)}`;
}

export const commands = () => {
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  let pin: HTMLElement | undefined;
  const placePin = (): void => {
    const point = map?.project([2.3522, 48.8566]);
    if (!pin) return;
    pin.hidden = point === undefined;
    if (point) pin.style.translate = `${point[0]}px ${point[1]}px`;
  };
  const onViewChange = (event: CustomEvent<LyraMapViewChangeDetail>): void => {
    const { bounds } = event.detail;
    if (status) {
      status.textContent = cameraLabel(event.detail) +
        (bounds ? ` · west: ${bounds[0][0].toFixed(2)}, east: ${bounds[1][0].toFixed(2)}` : '');
    }
  };
  return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-s)">
          <lr-button @click=${() => map?.fitToData({ maxZoom: 6 })}>Fit to data</lr-button>
          <lr-button @click=${() => map?.flyTo({ center: [2.3522, 48.8566], zoom: 7 })}>
            Fly to Paris
          </lr-button>
          <lr-button @click=${() => map?.easeTo({ center: [13.405, 52.52], zoom: 5 })}>
            Ease to Berlin
          </lr-button>
          <lr-button @click=${() => map?.jumpTo({ center: [2.3522, 48.8566], zoom: 4 })}>
            Re-centre
          </lr-button>
        </div>
        <div style="position: relative; overflow: hidden">
          <lr-map
            label="Map driven by camera commands"
            style="height: 20rem"
            .center=${[2.3522, 48.8566]}
            .zoom=${4}
            .markers=${cities()}
            .cameraPadding=${{ left: 192 }}
            .renderWorldCopies=${false}
            .mapStyle=${offlineStyle}
            @lr-map-view-change=${onViewChange}
            @lr-map-move=${placePin}
            @lr-map-load=${placePin}
            ${ref((element) => {
              if (element) map = element as LyraMap;
            })}
          ></lr-map>
          <div
            aria-hidden="true"
            style="position: absolute; inset-block-start: 0; inset-inline-start: 0; inline-size: 12rem; block-size: 100%; background: var(--lr-color-surface-overlay); border-inline-end: 1px solid var(--lr-color-border); padding: var(--lr-space-s); pointer-events: none"
          >
            Side panel
          </div>
          <div
            ${ref((element) => {
              pin = element as HTMLElement | undefined;
            })}
            style="position: absolute; inset: 0 auto auto 0; pointer-events: none; padding: var(--lr-space-2xs); background: var(--lr-color-surface-raised); border: 1px solid var(--lr-color-border); border-radius: var(--lr-radius)"
            hidden
          >
            Paris
          </div>
        </div>
        <output ${ref((element) => {
          status = element as HTMLElement | undefined;
        })}>Waiting for the first settled camera…</output>
      </div>
    `;
};

export const fitBounds = () => {
  const capitals = cities();
  capitals.push(
    { id: 'warsaw', lngLat: [21.0122, 52.2297], label: 'Warsaw' },
    { id: 'athens', lngLat: [23.7275, 37.9838], label: 'Athens' },
  );
  const nordics: LyraMapMarker[] = [
    { id: 'oslo', lngLat: [10.7522, 59.9139], label: 'Oslo' },
    { id: 'stockholm', lngLat: [18.0686, 59.3293], label: 'Stockholm' },
    { id: 'helsinki', lngLat: [24.9384, 60.1699], label: 'Helsinki' },
    { id: 'copenhagen', lngLat: [12.5683, 55.6761], label: 'Copenhagen' },
  ];
  const boxOf = (markers: readonly LyraMapMarker[]): LyraMapBounds => {
    const lngs = markers.map((marker) => marker.lngLat[0]);
    const lats = markers.map((marker) => marker.lngLat[1]);
    return [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
  };
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  const show = (markers: LyraMapMarker[]): void => {
    if (!map) return;
    map.markers = markers;
    map.fitBounds(boxOf(markers), { padding: 48, maxZoom: 8 });
  };
  const onViewChange = (event: CustomEvent<LyraMapViewChangeDetail>): void => {
    if (status) status.textContent = cameraLabel(event.detail);
  };
  return html`
      <div style="display: grid; gap: var(--lr-space-s)">
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-s)">
          <lr-button @click=${() => show(capitals)}>Fit capitals</lr-button>
          <lr-button @click=${() => show(nordics)}>Fit Nordic capitals</lr-button>
        </div>
        <lr-map
          label="Map fitted to its markers"
          style="height: 20rem"
          .renderWorldCopies=${false}
          .mapStyle=${offlineStyle}
          @lr-map-view-change=${onViewChange}
          ${ref((element) => {
            if (!element || map === element) return;
            map = element as LyraMap;
            show(capitals);
          })}
        ></lr-map>
        <output ${ref((element) => {
          status = element as HTMLElement | undefined;
        })}>Waiting for the first settled camera…</output>
      </div>
    `;
};

export const zoomLimits = () => {
  let map: LyraMap | undefined;
  return html`
      <lr-button @click=${() => map?.flyTo({ zoom: 22 })}>Zoom in fully</lr-button>
      <lr-button @click=${() => map?.flyTo({ zoom: 0 })}>Zoom out fully</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Zoom limited to levels 3 to 8" center="[10, 50]" zoom="4" min-zoom="3" max-zoom="8"
        style="block-size: 20rem" .mapStyle=${offlineStyle} .controls=${{ navigation: true }}></lr-map>
    `;
};

export const unnamedHash = () => {
  let map: LyraMap | undefined;
  return html`
      <lr-button @click=${() => { if (map) map.hash = map.hash === true ? false : true; }}>Toggle URL camera</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Camera in the unnamed URL fragment" hash-format="unnamed" center="[6.13, 49.61]" zoom="8"
        style="block-size: 20rem" .mapStyle=${offlineStyle}></lr-map>
      <p>With the URL camera on, the frame URL reads <code>#zoom/lat/lng</code>; a valid one there beats the initial fit.</p>
    `;
};

export const worldBounds = () => html`
    <lr-map
      style="height: 20rem"
      label="World map limited to Europe"
      center="[10, 50]"
      zoom="0.4"
      .maxBounds=${[[-30, 30], [50, 72]]}
      .mapStyle=${offlineStyle}
    ></lr-map>
  `;

export const routePlayback = () => {
  const notes = ['Departed', 'Crossed the river', 'Arrived'];
  const track = [
    { time: 0, longitude: 2.32, latitude: 48.85 },
    { time: 3000, longitude: 2.34, latitude: 48.86 },
    { time: 8000, longitude: 2.37, latitude: 48.87 },
  ];
  let note: HTMLElement | undefined;
  return html`<div>
      <lr-map playback-controls .mapStyle=${emptyStyle}
        .center=${[2.345, 48.86]} .zoom=${12} .playbackTrack=${track}
        .playbackFollowDuration=${80} .playbackFollowMinZoom=${13}
        .playbackPaint=${{ trailWidth: 5, trailOpacity: 0.8, headRadius: 8, headStrokeWidth: 3 }}
        @lr-map-playback-progress=${(event: LyraMapEventMap['lr-map-playback-progress']) => {
          if (note) note.textContent = notes[event.detail.index] ?? '';
        }}
        @lr-map-playback-ended=${() => { if (note) note.textContent = 'Playback complete'; }}></lr-map>
      <p ${ref(node => { note = node as HTMLElement | undefined; })}>${notes[0]}</p>
    </div>`;
};

export const hoverReadout = () => {
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  const sample: LyraMapHoverReadoutFormatter = ({ lngLat: [longitude, latitude] }) => {
    if (Math.abs(longitude) > 30 || Math.abs(latitude - 45) > 20) return null;
    const temperature = 18 - (latitude - 45) / 2 + longitude / 6;
    return `Sample temperature: ${number.format(temperature)} °C`;
  };
  return html`<lr-map .mapStyle=${emptyStyle} .center=${[0, 45]} .zoom=${4}
      .hoverReadoutFormatter=${sample}></lr-map>`;
};

export const coordinateMenu = () => html`<lr-map coordinate-menu maps-url-template="https://www.openstreetmap.org/?mlat={lat}&mlon={lng}"
    .mapStyle=${emptyStyle} .center=${[2.35, 48.86]} .zoom=${12}></lr-map>`;
