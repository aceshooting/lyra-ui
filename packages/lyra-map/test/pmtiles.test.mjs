import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import {
  DEFAULT_MAX_TILEJSON_BYTES,
  DEFAULT_MAX_TILE_BYTES,
  DEFAULT_MAX_URL_LENGTH,
  DEFAULT_PMTILES_PROTOCOL,
  MAX_PMTILES_ZOOM,
  PmtilesProtocolError,
  createPmtilesProtocolHandler,
  parsePmtilesUrl,
  registerPmtilesProtocol
} from '../src/pmtiles.mjs';

function makeRegistry() {
  const protocols = new Map();
  const calls = [];
  return {
    protocols,
    calls,
    addProtocol(name, handler) {
      calls.push(['add', name]);
      protocols.set(name, handler);
    },
    removeProtocol(name) {
      calls.push(['remove', name]);
      protocols.delete(name);
    }
  };
}

test('exports expected default limits and parses archive and tile URLs safely', () => {
  assert.equal(DEFAULT_PMTILES_PROTOCOL, 'pmtiles');
  assert.equal(DEFAULT_MAX_TILE_BYTES, 16 * 1024 * 1024);
  assert.equal(DEFAULT_MAX_TILEJSON_BYTES, 1024 * 1024);
  assert.equal(DEFAULT_MAX_URL_LENGTH, 8192);
  assert.equal(MAX_PMTILES_ZOOM, 30);

  const sameOriginArchive = parsePmtilesUrl('pmtiles:///tiles/world.pmtiles', {
    baseUrl: 'https://app.example.com/maps/view'
  });
  assert.deepEqual(sameOriginArchive, {
    kind: 'tilejson',
    protocol: 'pmtiles',
    archiveUrl: 'https://app.example.com/tiles/world.pmtiles',
    origin: 'https://app.example.com'
  });
  assert.equal(Object.isFrozen(sameOriginArchive), true);

  const relativeTile = parsePmtilesUrl('pmtiles://tiles/world.pmtiles/4/15/0.pbf?v=2', {
    baseUrl: 'https://app.example.com/maps/'
  });
  assert.deepEqual(relativeTile, {
    kind: 'tile',
    protocol: 'pmtiles',
    archiveUrl: 'https://app.example.com/maps/tiles/world.pmtiles?v=2',
    origin: 'https://app.example.com',
    tile: { z: 4, x: 15, y: 0, extension: 'pbf' }
  });
  assert.equal(Object.isFrozen(relativeTile.tile), true);

  const explicitOrigin = parsePmtilesUrl('PMTILES://https://tiles.example.com/world.pmtiles/2/3/1', {
    allowedOrigins: ['https://tiles.example.com']
  });
  assert.deepEqual(explicitOrigin, {
    kind: 'tile',
    protocol: 'pmtiles',
    archiveUrl: 'https://tiles.example.com/world.pmtiles',
    origin: 'https://tiles.example.com',
    tile: { z: 2, x: 3, y: 1 }
  });

  const crossOrigin = parsePmtilesUrl('custom+tiles://http://localhost:8080/dev.pmtiles', {
    protocol: 'Custom+Tiles',
    allowCrossOrigin: true
  });
  assert.deepEqual(crossOrigin, {
    kind: 'tilejson',
    protocol: 'custom+tiles',
    archiveUrl: 'http://localhost:8080/dev.pmtiles',
    origin: 'http://localhost:8080'
  });
});

test('parsePmtilesUrl falls back to global document or location only when baseUrl is omitted', () => {
  const originalDoc = globalThis.document;
  const originalLoc = globalThis.location;
  try {
    Object.defineProperty(globalThis, 'document', { value: { baseURI: 'https://owner.example/app/' }, configurable: true });
    assert.equal(
      parsePmtilesUrl('pmtiles:///a.pmtiles').archiveUrl,
      'https://owner.example/a.pmtiles'
    );
    // Explicit undefined/null baseUrl disables ambient fallback and fails closed.
    assert.throws(
      () => parsePmtilesUrl('pmtiles://https://owner.example/a.pmtiles', { baseUrl: undefined }),
      { name: 'PmtilesProtocolError', code: 'disallowed-origin' }
    );
    assert.throws(
      () => parsePmtilesUrl('pmtiles://https://owner.example/a.pmtiles', { baseUrl: null }),
      { name: 'PmtilesProtocolError', code: 'disallowed-origin' }
    );

    // Non-web ambient baseURI (e.g. file://) vouches for nothing and fails closed.
    Object.defineProperty(globalThis, 'document', { value: { baseURI: 'file:///local/index.html' }, configurable: true });
    assert.throws(
      () => parsePmtilesUrl('pmtiles:///a.pmtiles'),
      { name: 'PmtilesProtocolError', code: 'invalid-url' }
    );

    Object.defineProperty(globalThis, 'document', { value: undefined, configurable: true });
    Object.defineProperty(globalThis, 'location', { value: { href: 'https://loc.example/page' }, configurable: true });
    assert.equal(
      parsePmtilesUrl('pmtiles:///b.pmtiles').archiveUrl,
      'https://loc.example/b.pmtiles'
    );
  } finally {
    if (originalDoc === undefined) delete globalThis.document;
    else Object.defineProperty(globalThis, 'document', { value: originalDoc, configurable: true });
    if (originalLoc === undefined) delete globalThis.location;
    else Object.defineProperty(globalThis, 'location', { value: originalLoc, configurable: true });
  }
});

test('parsePmtilesUrl rejects unsafe schemes, credentials, fragments, backslashes, origins and out-of-range tiles', () => {
  const opts = { baseUrl: 'https://app.example.com/', allowCrossOrigin: false };
  for (const [url, code, extra] of [
    ['', 'invalid-url'],
    [123, 'invalid-url'],
    ['https://app.example.com/a.pmtiles', 'invalid-url'],
    ['pmtiles://', 'invalid-url'],
    ['pmtiles:// https://app.example.com/a.pmtiles', 'invalid-url'],
    ['pmtiles://https://app.example.com/a.pmtiles\n', 'invalid-url'],
    ['pmtiles://https://app.example.com/a.pmtiles#frag', 'invalid-url'],
    ['pmtiles://https://app.example.com\\a.pmtiles', 'invalid-url'],
    ['pmtiles://javascript:alert(1)', 'invalid-url', { allowCrossOrigin: true }],
    ['pmtiles://file:///etc/passwd', 'invalid-url', { allowCrossOrigin: true }],
    ['pmtiles://data:text/plain,hi', 'invalid-url', { allowCrossOrigin: true }],
    ['pmtiles://blob:https://app.example.com/id', 'invalid-url', { allowCrossOrigin: true }],
    ['pmtiles://https://' + 'user' + ':' + 'pass@app.example.com/a.pmtiles', 'invalid-url', { allowCrossOrigin: true }],
    ['pmtiles://https:hostless/a.pmtiles', 'invalid-url'],
    ['pmtiles:////user:pass@app.example.com/a.pmtiles', 'invalid-url'],
    ['pmtiles:////other.example/a.pmtiles', 'disallowed-origin'],
    ['pmtiles://https://evil.example/a.pmtiles', 'disallowed-origin'],
    ['pmtiles://http://app.example.com/a.pmtiles', 'disallowed-origin'],
    ['pmtiles://https://other.example/a.pmtiles', 'disallowed-origin', { allowedOrigins: ['https://tiles.example.com'] }],
    ['pmtiles://https://tiles.example.com/a.pmtiles', 'disallowed-origin', { allowedOrigins: [] }],
    ['pmtiles://https://app.example.com/a.pmtiles/31/0/0', 'invalid-tile'],
    ['pmtiles://https://app.example.com/a.pmtiles/0/1/0', 'invalid-tile'],
    ['pmtiles://https://app.example.com/a.pmtiles/1/0/2', 'invalid-tile'],
    ['pmtiles://https://app.example.com/a.pmtiles/2/01/0', 'invalid-tile'],
    ['pmtiles://https://app.example.com/a.pmtiles/5/0/0', 'invalid-tile', { maxZoom: 4 }],
    ['pmtiles://https://app.example.com/' + 'a'.repeat(50), 'invalid-url', { maxUrlLength: 40 }],
    ['pmtiles://relative/a.pmtiles', 'invalid-url', { baseUrl: null, allowCrossOrigin: true }]
  ]) {
    assert.throws(
      () => parsePmtilesUrl(url, { ...opts, ...extra }),
      error => error instanceof PmtilesProtocolError && error.code === code,
      `${String(url)} -> ${code}`
    );
  }
});

test('option validation rejects malformed options, protocols, origins, limits and accessors without running getters', () => {
  let reads = 0;
  const getterOptions = { allowedOrigins: ['https://tiles.example.com'] };
  Object.defineProperty(getterOptions, 'protocol', { get() { reads++; return 'pmtiles'; }, enumerable: true });
  assert.throws(() => parsePmtilesUrl('pmtiles://https://tiles.example.com/a.pmtiles', getterOptions), { code: 'invalid-options' });
  assert.equal(reads, 0);

  for (const badOptions of [
    null,
    [],
    new Date(),
    { protocol: 7 },
    { protocol: 'https' },
    { protocol: '1bad' },
    { protocol: '__proto__' },
    { protocol: 'constructor' },
    { maxUrlLength: 0 },
    { maxUrlLength: -5 },
    { maxUrlLength: 1.5 },
    { maxZoom: -1 },
    { maxZoom: 31 },
    { allowCrossOrigin: 'yes' },
    { baseUrl: 42 },
    { baseUrl: 'javascript:alert(1)' },
    { baseUrl: 'https://' + 'user' + ':' + 'pass@app.example.com/' },
    { allowedOrigins: 'https://tiles.example.com' },
    { allowedOrigins: [123] },
    { allowedOrigins: ['https://tiles.example.com/path'] },
    { allowedOrigins: ['https://tiles.example.com?q=1'] },
    { allowedOrigins: ['https://tiles.example.com#h'] },
    { allowedOrigins: ['https://tiles.example.com\\bad'] },
    { allowedOrigins: ['ftp://tiles.example.com'] },
    { allowedOrigins: ['https://' + 'user' + ':' + 'pass@tiles.example.com'] },
    { allowedOrigins: new Array(1) }
  ]) {
    assert.throws(
      () => parsePmtilesUrl('pmtiles://https://tiles.example.com/a.pmtiles', badOptions),
      { name: 'PmtilesProtocolError', code: 'invalid-options' },
      JSON.stringify(badOptions)
    );
  }

  for (const badHandlerOpts of [
    null,
    {},
    { getArchive: 'nope' },
    { getArchive: () => ({}), maxTileBytes: 0 },
    { getArchive: () => ({}), maxTileJsonBytes: -1 },
    { getArchive: () => ({}), signal: {} }
  ]) {
    assert.throws(
      () => createPmtilesProtocolHandler(badHandlerOpts),
      { name: 'PmtilesProtocolError', code: 'invalid-options' }
    );
  }

  for (const badTarget of [null, {}, { addProtocol() {} }, { removeProtocol() {} }]) {
    assert.throws(
      () => registerPmtilesProtocol(badTarget, { getArchive: () => ({ getZxy: async () => null }) }),
      { name: 'PmtilesProtocolError', code: 'invalid-options' }
    );
  }
  assert.throws(
    () => registerPmtilesProtocol(makeRegistry(), null),
    { name: 'PmtilesProtocolError', code: 'invalid-options' }
  );
});

test('protocol handler serves ArrayBuffer and ArrayBufferView tiles, empty tiles and response headers', async () => {
  const full = new Uint8Array([9, 1, 2, 3, 9]);
  const subview = full.subarray(1, 4);
  const directBuffer = new Uint8Array([7, 8]).buffer;
  const requests = [];
  const handler = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    maxTileBytes: 16,
    async getArchive(archiveUrl, { signal }) {
      assert.equal(signal.aborted, false);
      return {
        async getZxy(z, x, y) {
          requests.push([archiveUrl, z, x, y]);
          if (z === 0) return { data: directBuffer, cacheControl: 'max-age=60', expires: 'Wed, 01 Jan 2031 00:00:00 GMT', etag: '"v1"' };
          if (z === 1 && x === 0) return { data: subview };
          if (z === 1 && x === 1) return null;
          return { data: undefined };
        }
      };
    }
  });

  const first = await handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/0/0/0', type: 'arrayBuffer' }, new AbortController());
  assert.equal(first.data, directBuffer);
  assert.equal(first.cacheControl, 'max-age=60');
  assert.equal(first.expires, 'Wed, 01 Jan 2031 00:00:00 GMT');
  assert.equal(first.etag, '"v1"');

  const second = await handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/1/0/1' });
  assert.ok(second.data instanceof ArrayBuffer);
  assert.deepEqual([...new Uint8Array(second.data)], [1, 2, 3]);
  assert.equal('cacheControl' in second, false);

  const emptyNull = await handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/1/1/0' });
  assert.equal(emptyNull.data.byteLength, 0);

  const emptyData = await handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/2/0/0' });
  assert.equal(emptyData.data.byteLength, 0);
  assert.equal(requests.length, 4);
});

test('protocol handler enforces maxTileBytes and validates tile archive responses', async () => {
  let nextResult;
  let nextArchive;
  const handler = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    maxTileBytes: 4,
    getArchive: () => nextArchive
  });
  const tileUrl = { url: 'pmtiles://https://tiles.example.com/world.pmtiles/1/0/0' };

  nextArchive = null;
  await assert.rejects(handler(tileUrl), { code: 'invalid-archive' });

  nextArchive = { getZxy: async () => nextResult };
  nextResult = { data: new ArrayBuffer(5) };
  await assert.rejects(handler(tileUrl), { code: 'byte-limit' });

  nextResult = { data: new Uint8Array(5) };
  await assert.rejects(handler(tileUrl), { code: 'byte-limit' });

  nextResult = 'not-an-object';
  await assert.rejects(handler(tileUrl), { code: 'invalid-response' });

  nextResult = { data: 'not-a-buffer' };
  await assert.rejects(handler(tileUrl), { code: 'invalid-response' });

  nextResult = { data: new ArrayBuffer(2), etag: 123 };
  await assert.rejects(handler(tileUrl), { code: 'invalid-response' });

  const detached = new ArrayBuffer(2);
  structuredClone(detached, { transfer: [detached] });
  nextResult = { data: detached };
  await assert.rejects(handler(tileUrl), { code: 'invalid-response' });

  if (typeof SharedArrayBuffer === 'function') {
    nextResult = { data: new Uint8Array(new SharedArrayBuffer(2)) };
    await assert.rejects(handler(tileUrl), { code: 'invalid-response' });
  }

  await assert.rejects(handler(tileUrl, null), { code: 'invalid-options' });
  await assert.rejects(handler(null), { code: 'invalid-url' });
});

test('protocol handler serves TileJSON from getHeader/getMetadata or getTileJson with byte cap and URL verification', async () => {
  const fromHeader = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    getArchive: () => ({
      async getZxy() { return null; },
      async getHeader() {
        return {
          minZoom: 1, maxZoom: 12,
          minLon: -10, minLat: 40, maxLon: 20, maxLat: 60,
          centerLon: 5, centerLat: 50, centerZoom: 6
        };
      },
      async getMetadata() {
        return {
          name: 'World',
          description: 'Vector basemap',
          attribution: 'Contributors',
          version: '1.0.0',
          vector_layers: [{ id: 'roads' }],
          tiles: ['https://evil.example/{z}/{x}/{y}']
        };
      }
    })
  });
  const response = await fromHeader({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/?v=2' });
  assert.deepEqual(response.data, {
    tilejson: '3.0.0',
    scheme: 'xyz',
    tiles: ['pmtiles://https://tiles.example.com/world.pmtiles//{z}/{x}/{y}?v=2'],
    minzoom: 1,
    maxzoom: 12,
    bounds: [-10, 40, 20, 60],
    center: [5, 50, 6],
    name: 'World',
    description: 'Vector basemap',
    attribution: 'Contributors',
    version: '1.0.0',
    vector_layers: [{ id: 'roads' }]
  });

  // A tile address leads back to the archive that the header came from.
  for (const archive of ['world.pmtiles', 'world.pmtiles/', 'world.pmtiles/?v=2', '']) {
    const keys = [];
    const handler = createPmtilesProtocolHandler({ allowedOrigins: ['https://tiles.example.com'], getArchive(url) {
      keys.push(url);
      return { async getZxy() { return null; }, async getHeader() { return {}; } };
    } });
    const { data } = await handler({ url: `pmtiles://https://tiles.example.com/${archive}` });
    assert.equal(parsePmtilesUrl(data.tiles[0].replace('{z}/{x}/{y}', '1/0/0'), { allowedOrigins: ['https://tiles.example.com'] }).archiveUrl, keys[0], archive);
  }

  // No zoom level is offered that the tile policy refuses.
  for (const [zooms, expected] of [
    [{ minZoom: 1, maxZoom: 12 }, 5], [{ minZoom: 0, maxZoom: 4 }, 4], [{}, 5],
    [{ minZoom: 4, maxZoom: null }, 5], [{ minZoom: 0, maxZoom: null }, 5], [{ minZoom: 6, maxZoom: 12 }]
  ]) for (const custom of [false, true]) {
    const handler = createPmtilesProtocolHandler({ allowedOrigins: ['https://tiles.example.com'], maxZoom: 5, getArchive: () => ({
      async getZxy() { return null; },
      ...(custom ? { async getTileJson() { return { minzoom: zooms.minZoom, maxzoom: zooms.maxZoom, tiles: ['pmtiles://https://tiles.example.com/a.pmtiles/{z}/{x}/{y}'] }; } }
        : { async getHeader() { return zooms; } })
    }) });
    const answer = handler({ url: 'pmtiles://https://tiles.example.com/a.pmtiles' });
    if (expected === undefined) await assert.rejects(answer, { code: 'invalid-response' });
    else assert.equal((await answer).data.maxzoom, expected);
  }

  for (const maxZoom of [undefined, 30]) for (const [maxzoom, expected] of [[31, 30], [30, 30], [undefined, undefined], [null, undefined]]) {
    const handler = createPmtilesProtocolHandler({ allowedOrigins: ['https://tiles.example.com'], maxZoom, getArchive: () => ({
      async getZxy() { return null; },
      async getTileJson() { return { minzoom: 4, maxzoom, tiles: ['pmtiles://https://tiles.example.com/a.pmtiles/{z}/{x}/{y}'] }; }
    }) });
    assert.equal((await handler({ url: 'pmtiles://https://tiles.example.com/a.pmtiles' })).data.maxzoom, expected);
  }

  // Minimal header without metadata, bounds or center uses safe defaults.
  const minimal = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    getArchive: () => ({
      async getZxy() { return null; },
      async getHeader() { return {}; }
    })
  });
  const minimalResponse = await minimal({ url: 'pmtiles://https://tiles.example.com/min.pmtiles' });
  assert.deepEqual(minimalResponse.data, {
    tilejson: '3.0.0',
    scheme: 'xyz',
    tiles: ['pmtiles://https://tiles.example.com/min.pmtiles/{z}/{x}/{y}'],
    minzoom: 0,
    maxzoom: 30
  });

  // Custom getTileJson is accepted only when its tiles entries pass the URL/origin policy and byte limit.
  let candidateTileJson;
  const fromTileJson = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    maxTileJsonBytes: 128,
    getArchive: () => ({
      async getZxy() { return null; },
      async getTileJson(baseUrl) {
        assert.equal(baseUrl, 'pmtiles://https://tiles.example.com/world.pmtiles');
        return candidateTileJson;
      }
    })
  });
  const archiveUrl = { url: 'pmtiles://https://tiles.example.com/world.pmtiles' };
  candidateTileJson = { tilejson: '3.0.0', tiles: ['pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}'] };
  assert.deepEqual((await fromTileJson(archiveUrl)).data, candidateTileJson);

  for (const zooms of [{ minzoom: 31 }, { minzoom: false }, { maxzoom: '' }, { maxzoom: false }, { maxzoom: [] }]) {
    candidateTileJson = { tiles: candidateTileJson.tiles, ...zooms };
    await assert.rejects(fromTileJson(archiveUrl), { code: 'invalid-response' });
  }

  // Oversized TileJSON rejects with byte-limit.
  candidateTileJson = { tilejson: '3.0.0', tiles: ['pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}'], note: 'x'.repeat(200) };
  await assert.rejects(fromTileJson(archiveUrl), { code: 'byte-limit' });

  // The size is checked before any address, so a huge list costs no address checks.
  candidateTileJson = { tilejson: '3.0.0', tiles: Array.from({ length: 40 }, () => 'pmtiles://https://evil.example/a.pmtiles/{z}/{x}/{y}') };
  await assert.rejects(fromTileJson(archiveUrl), { code: 'byte-limit' });

  // Disallowed origin in TileJSON tiles array is rejected.
  candidateTileJson = { tilejson: '3.0.0', tiles: ['pmtiles://https://evil.example/a.pmtiles/{z}/{x}/{y}'] };
  await assert.rejects(fromTileJson(archiveUrl), { code: 'disallowed-origin' });

  // Malformed TileJSON shapes and non-serializable values are rejected.
  const cyclic = { tiles: ['pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}'] };
  cyclic.self = cyclic;
  for (const [bad, code] of [
    [null, 'invalid-response'],
    [{ tiles: [] }, 'invalid-response'],
    [{ tiles: [123] }, 'invalid-response'],
    [{ tiles: ['pmtiles://https://tiles.example.com/world.pmtiles'] }, 'invalid-response'],
    [cyclic, 'invalid-response']
  ]) {
    candidateTileJson = bad;
    await assert.rejects(fromTileJson(archiveUrl), { code });
  }

  // Missing both getTileJson and getHeader rejects with invalid-archive; bad header/metadata reject with invalid-response.
  const noMetadata = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    getArchive: () => ({ async getZxy() { return null; } })
  });
  await assert.rejects(noMetadata(archiveUrl), { code: 'invalid-archive' });

  for (const [header, metadata] of [
    [null, undefined],
    [{ minZoom: 5, maxZoom: 2 }, undefined],
    [{ minZoom: 0, maxZoom: 4 }, 'not-plain']
  ]) {
    const badHeader = createPmtilesProtocolHandler({
      allowedOrigins: ['https://tiles.example.com'],
      getArchive: () => ({ async getZxy() { return null; }, async getHeader() { return header; }, async getMetadata() { return metadata; } })
    });
    await assert.rejects(badHeader(archiveUrl), { code: 'invalid-response' });
  }
});

test('abort signals cancel pending requests promptly and release listeners on settle', async () => {
  const lifetime = new AbortController();
  const request = new AbortController();
  let observedSignal;
  let markEntered;
  const entered = new Promise(resolve => { markEntered = resolve; });
  const handler = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    signal: lifetime.signal,
    getArchive: () => ({
      async getZxy(_z, _x, _y, signal) {
        observedSignal = signal;
        markEntered();
        return new Promise(() => {});
      }
    })
  });

  const pending = handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/1/0/0' }, request);
  await entered;
  assert.equal(getEventListeners(lifetime.signal, 'abort').length, 1);
  assert.equal(getEventListeners(request.signal, 'abort').length, 1);
  request.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(observedSignal.aborted, true);
  assert.equal(getEventListeners(lifetime.signal, 'abort').length, 0);
  assert.equal(getEventListeners(request.signal, 'abort').length, 0);

  // Already-aborted request signal rejects before calling getArchive.
  let archiveCalls = 0;
  const guarded = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    signal: lifetime.signal,
    getArchive() { archiveCalls++; return { async getZxy() { return null; } }; }
  });
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(guarded({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/0/0/0' }, preAborted), { name: 'AbortError' });
  assert.equal(archiveCalls, 0);

  // Aborting synchronously inside getArchive prevents returning data.
  const midAbort = new AbortController();
  const syncAbortHandler = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    getArchive() {
      midAbort.abort();
      return { async getZxy() { return { data: new ArrayBuffer(1) }; } };
    }
  });
  await assert.rejects(syncAbortHandler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/0/0/0' }, midAbort), { name: 'AbortError' });
});

test('registerPmtilesProtocol wires addProtocol/removeProtocol, aborts in-flight work on dispose and honors external signal', async () => {
  const registry = makeRegistry();
  const controller = new AbortController();
  const registration = registerPmtilesProtocol(registry, {
    allowedOrigins: ['https://tiles.example.com'],
    signal: controller.signal,
    getArchive: () => ({
      async getZxy() { return new Promise(() => {}); }
    })
  });
  assert.equal(registration.protocol, 'pmtiles');
  assert.equal(registry.protocols.get('pmtiles'), registration.handler);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 1);

  const pending = registration.handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/0/0/0' });
  registration.dispose();
  registration.dispose();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(registry.protocols.has('pmtiles'), false);
  assert.deepEqual(registry.calls, [['add', 'pmtiles'], ['remove', 'pmtiles']]);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);

  // External abort disposes automatically.
  const registry2 = makeRegistry();
  const controller2 = new AbortController();
  registerPmtilesProtocol(registry2, {
    protocol: 'archive',
    allowedOrigins: ['https://tiles.example.com'],
    signal: controller2.signal,
    getArchive: () => ({ async getZxy() { return null; } })
  });
  assert.equal(registry2.protocols.has('archive'), true);
  controller2.abort();
  assert.equal(registry2.protocols.has('archive'), false);

  // Already-aborted external signal never registers the protocol.
  const registry3 = makeRegistry();
  const already = new AbortController();
  already.abort();
  const inactive = registerPmtilesProtocol(registry3, {
    allowedOrigins: ['https://tiles.example.com'],
    signal: already.signal,
    getArchive: () => ({ async getZxy() { return null; } })
  });
  assert.deepEqual(registry3.calls, []);
  await assert.rejects(inactive.handler({ url: 'pmtiles://https://tiles.example.com/world.pmtiles/0/0/0' }), { name: 'AbortError' });
  inactive.dispose();

  // Aborting synchronously during addProtocol cleans up immediately.
  const controller4 = new AbortController();
  const registry4 = makeRegistry();
  const add = registry4.addProtocol;
  registry4.addProtocol = (name, fn) => { add(name, fn); controller4.abort(); };
  registerPmtilesProtocol(registry4, {
    allowedOrigins: ['https://tiles.example.com'],
    signal: controller4.signal,
    getArchive: () => ({ async getZxy() { return null; } })
  });
  assert.equal(registry4.protocols.has('pmtiles'), false);
});

test('dated and versioned .pmtiles archive paths parse as tilejson rather than tile requests', () => {
  const dated = parsePmtilesUrl('pmtiles://https://tiles.example.com/builds/2026/12/25.pmtiles', {
    allowedOrigins: ['https://tiles.example.com']
  });
  assert.deepEqual(dated, {
    kind: 'tilejson',
    protocol: 'pmtiles',
    archiveUrl: 'https://tiles.example.com/builds/2026/12/25.pmtiles',
    origin: 'https://tiles.example.com'
  });

  const versioned = parsePmtilesUrl('pmtiles://https://tiles.example.com/v1/12/34/56.pmtiles', {
    allowedOrigins: ['https://tiles.example.com']
  });
  assert.deepEqual(versioned, {
    kind: 'tilejson',
    protocol: 'pmtiles',
    archiveUrl: 'https://tiles.example.com/v1/12/34/56.pmtiles',
    origin: 'https://tiles.example.com'
  });
});

test('registerPmtilesProtocol refuses accessor-backed options without invoking getters', () => {
  let reads = 0;
  const registry = makeRegistry();
  for (const field of ['getArchive', 'maxTileBytes', 'maxTileJsonBytes']) {
    const opts = {
      allowedOrigins: ['https://tiles.example.com'],
      getArchive: () => ({ async getZxy() { return null; } })
    };
    Object.defineProperty(opts, field, {
      enumerable: true,
      get() {
        reads++;
        return field === 'getArchive' ? () => ({ async getZxy() { return null; } }) : 1024;
      }
    });
    assert.throws(() => registerPmtilesProtocol(registry, opts), { name: 'PmtilesProtocolError', code: 'invalid-options' }, field);
  }
  assert.equal(reads, 0);
  assert.equal(registry.protocols.size, 0);
});

test('TileJSON rejects __proto__ keys, accessors, toJSON traps and invalid header bounds', async () => {
  let candidate;
  const fromTileJson = createPmtilesProtocolHandler({
    allowedOrigins: ['https://tiles.example.com'],
    getArchive: () => ({
      async getZxy() { return null; },
      async getTileJson() { return candidate; }
    })
  });
  const archiveUrl = { url: 'pmtiles://https://tiles.example.com/world.pmtiles' };

  candidate = JSON.parse('{"tiles":["pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}"],"__proto__":{"polluted":1}}');
  await assert.rejects(fromTileJson(archiveUrl), { code: 'invalid-response' });

  let getterHits = 0;
  const withGetter = { tiles: ['pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}'] };
  Object.defineProperty(withGetter, 'name', { enumerable: true, get() { getterHits++; return 'evil'; } });
  candidate = withGetter;
  await assert.rejects(fromTileJson(archiveUrl), { code: 'invalid-response' });
  assert.equal(getterHits, 0);

  let toJsonHits = 0;
  candidate = {
    tiles: ['pmtiles://https://tiles.example.com/world.pmtiles/{z}/{x}/{y}'],
    nested: { toJSON() { toJsonHits++; return 'trap'; } }
  };
  await assert.rejects(fromTileJson(archiveUrl), { code: 'invalid-response' });
  assert.equal(toJsonHits, 0);

  for (const badBounds of [
    { minLon: 20, minLat: 0, maxLon: 10, maxLat: 10 },
    { minLon: 0, minLat: 50, maxLon: 10, maxLat: 40 },
    { minLon: -181, minLat: 0, maxLon: 10, maxLat: 10 },
    { minLon: 0, minLat: -91, maxLon: 10, maxLat: 10 },
    { minLon: 0, minLat: 0, maxLon: 181, maxLat: 10 },
    { minLon: 0, minLat: 0, maxLon: 10, maxLat: 91 }
  ]) {
    const handler = createPmtilesProtocolHandler({
      allowedOrigins: ['https://tiles.example.com'],
      getArchive: () => ({
        async getZxy() { return null; },
        async getHeader() { return { minZoom: 0, maxZoom: 4, ...badBounds }; }
      })
    });
    await assert.rejects(handler(archiveUrl), { code: 'invalid-response' }, JSON.stringify(badBounds));
  }

  // URL with empty username and non-empty password, and syntactically invalid origin URL, are rejected cleanly.
  assert.throws(
    () => parsePmtilesUrl('pmtiles://https://:secret@tiles.example.com/world.pmtiles', { allowedOrigins: ['https://tiles.example.com'] }),
    { name: 'PmtilesProtocolError', code: 'invalid-url' }
  );
  assert.throws(
    () => createPmtilesProtocolHandler({ allowedOrigins: ['not a valid url'], getArchive: async () => null }),
    { name: 'PmtilesProtocolError', code: 'invalid-options' }
  );
});
