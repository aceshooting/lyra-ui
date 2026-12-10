import { Map, setWorkerUrl } from '@aceshooting/lyra-map';

// The worker entry is emitted beside the application bundle by the bundler configuration.
setWorkerUrl(new URL('map-worker.js', document.baseURI).href);

const data = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }]
};
const map = new Map({
  container: 'map',
  center: [0, 0],
  zoom: 1,
  attributionControl: false,
  fadeDuration: 0,
  style: {
    version: 8,
    sources: { sample: { type: 'geojson', data } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#123456' } },
      { id: 'dot', type: 'circle', source: 'sample', paint: { 'circle-radius': 12, 'circle-color': '#ff0000' } }
    ]
  }
});
map.on('error', (event) => {
  globalThis.__mapError = event.error?.message ?? String(event.error);
});
const poll = setInterval(() => {
  if (map.loaded() && map.queryRenderedFeatures().length > 0) {
    clearInterval(poll);
    globalThis.__mapReady = true;
  }
}, 50);
