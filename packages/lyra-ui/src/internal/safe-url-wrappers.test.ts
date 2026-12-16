import { expect } from '@open-wc/testing';

// A window's `location` cannot be replaced, so a module worker, whose `location` can, stands in for
// a page served from its own custom scheme.
const WORKER = `
const load = path => import(new URL(path, '__BASE__').href);
(async () => {
  Object.defineProperty(self, 'location', { configurable: true, value: { protocol: 'app:', host: 'host', origin: 'app://host' } });
  // Some helpers sit beside Lit code, which only needs these names while it loads.
  self.HTMLElement = class {};
  self.customElements = { define() {}, get() {} };
  self.document = { baseURI: 'app://host/', createTreeWalker: () => ({}), createComment: () => ({}) };
  const { safeMediaSrc } = await load('./safe-url.ts');
  const { resolveSpriteSheetHref } = await load('../components/utility/icon/icon-sprite.ts');
  const { parseThumbnailVtt } = await load('../components/media/video/video-thumbnails.ts');
  const { projectMapDataLayerModel } = await load('../components/media/map/map-data-layer-model.ts');
  const { clearPdfJsCache, loadPdfJsDeps } = await load('../components/viewers/pdf-viewer/pdf-loader.ts');
  const worker = async (...context) => {
    clearPdfJsCache();
    const api = { getDocument: () => ({ promise: Promise.resolve({ numPages: 1 }) }), GlobalWorkerOptions: { workerSrc: '' } };
    await loadPdfJsDeps(async () => api, () => null, 'app://host/pdf.worker.mjs', ...context);
    return api.GlobalWorkerOptions.workerSrc !== '';
  };
  const vtt = 'WEBVTT\\n\\n00:00.000 --> 00:01.000\\napp://host/a.png\\n';
  const row = { kind: 'raster', sourceId: 'sat', source: { url: 'app://host/sat.json' } };
  const map = options => projectMapDataLayerModel([row], { baseUrl: 'app://host/maps/', projectGeoJson: () => undefined, ...options }).ok;
  const run = async (...place) => ({
    safeMediaSrc: safeMediaSrc('app://host/a.png', URL, ...place) !== null,
    sprite: resolveSpriteSheetHref('app://host/s.svg#a', 'app://host/', ...place) !== null,
    thumbnails: parseThumbnailVtt(vtt, 'app://host/t.vtt', URL, ...place).length === 1,
    map: map(place.length ? { documentLocation: place[0] } : {}),
    pdf: await worker(...(place.length ? [{ documentLocation: place[0] }] : [])),
    pdfContext: await worker(place.length ? { documentLocation: place[0], URL } : { URL }),
  });
  self.postMessage({ omitted: await run(), undefined: await run(undefined), null: await run(null) });
})().catch(error => self.postMessage({ error: String(error && error.stack || error) }));
`;

it('falls back to the page location in every wrapper when it is omitted, and fails closed when it is undefined or null', async () => {
  const source = WORKER.replace('__BASE__', import.meta.url);
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(url, { type: 'module' });
  try {
    const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<Record<string, unknown>>) => resolve(event.data);
      worker.onerror = (event) => reject(new Error(event.message || 'the worker failed to start'));
    });
    expect(result['error']).to.equal(undefined);
    const every = (allowed: boolean) => ({ safeMediaSrc: allowed, sprite: allowed, thumbnails: allowed, map: allowed, pdf: allowed, pdfContext: allowed });
    expect(result['omitted'], 'omitted').to.deep.equal(every(true));
    expect(result['undefined'], 'explicit undefined').to.deep.equal(every(false));
    expect(result['null'], 'null').to.deep.equal(every(false));
  } finally {
    worker.terminate();
    URL.revokeObjectURL(url);
  }
});
