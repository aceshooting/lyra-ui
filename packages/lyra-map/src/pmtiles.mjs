// Peer-free, opt-in PMTiles protocol adapter for MapLibre's addProtocol/removeProtocol API.

export const DEFAULT_PMTILES_PROTOCOL = 'pmtiles';
export const DEFAULT_MAX_TILE_BYTES = 16 * 1024 * 1024;
export const DEFAULT_MAX_TILEJSON_BYTES = 1024 * 1024;
export const DEFAULT_MAX_URL_LENGTH = 8192;
export const MAX_PMTILES_ZOOM = 30;

const RESERVED_SCHEMES = new Set([
  'http', 'https', 'ws', 'wss', 'file', 'data', 'blob', 'javascript', 'vbscript', 'about', 'mailto', 'tel', 'sms'
]);
const PROTOCOL_PATTERN = /^[a-z][a-z0-9+.-]*$/u;
const SCHEME_PREFIX_PATTERN = /^[a-z][a-z0-9+.-]*:/iu;
const WEB_SCHEME_PREFIX_PATTERN = /^https?:\/\//iu;
const CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const TILE_SUFFIX_PATTERN = /^(.+?)\/(\d+)\/(\d+)\/(\d+)(?:\.(mvt|pbf|mlt|png|jpe?g|webp|avif))?$/iu;
const SAFE_METADATA_KEYS = ['name', 'description', 'attribution', 'version', 'vector_layers'];
const textEncoder = new TextEncoder();
const abortSignalAborted = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted').get;
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;

/** Error thrown when a PMTiles protocol request, option or archive response is refused. */
export class PmtilesProtocolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PmtilesProtocolError';
    this.code = code;
  }
}

const fail = (code, message) => { throw new PmtilesProtocolError(code, message); };
const abortError = () => new DOMException('PMTiles request aborted.', 'AbortError');

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

function ownField(record, key, code, optional = false) {
  if (record === null || typeof record !== 'object') fail(code, `Expected object while reading ${key}.`);
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (!descriptor) {
    if (optional) return undefined;
    fail(code, `Missing required property ${key}.`);
  }
  if (!Object.hasOwn(descriptor, 'value')) fail(code, `Accessor property ${key} is not allowed.`);
  return descriptor.value;
}

function positiveInteger(value, name, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value <= 0 || value > maximum) {
    fail('invalid-options', `Expected positive integer ${name}.`);
  }
  return value;
}

function checkAbortSignal(signal) {
  try { return Boolean(abortSignalAborted.call(signal)); }
  catch { fail('invalid-options', 'Expected a native AbortSignal.'); }
}

function normalizeProtocol(value) {
  if (typeof value !== 'string') fail('invalid-options', 'Expected string protocol name.');
  const normalized = value.trim().toLowerCase();
  if (!PROTOCOL_PATTERN.test(normalized) || RESERVED_SCHEMES.has(normalized) ||
      normalized === '__proto__' || Object.hasOwn(Object.prototype, normalized)) {
    fail('invalid-options', 'Unsupported PMTiles protocol name.');
  }
  return normalized;
}

function parseWebUrl(value, base) {
  let parsed;
  try { parsed = base === undefined ? new URL(value) : new URL(value, base); }
  catch { return undefined; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
  if (parsed.username !== '' || parsed.password !== '') return undefined;
  return parsed;
}

function normalizeAllowedOrigins(origins) {
  if (!Array.isArray(origins)) fail('invalid-options', 'Expected allowedOrigins to be an array.');
  const allowed = new Set();
  for (let index = 0; index < origins.length; index++) {
    const entry = ownField(origins, String(index), 'invalid-options');
    if (typeof entry !== 'string' || CONTROL_PATTERN.test(entry) || entry.includes('\\')) {
      fail('invalid-options', 'Invalid origin in allowedOrigins.');
    }
    const parsed = parseWebUrl(entry);
    if (!parsed || parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      fail('invalid-options', 'allowedOrigins entries must be bare http(s) origins.');
    }
    allowed.add(parsed.origin);
  }
  return allowed;
}

function resolveBaseUrl(options) {
  let raw;
  if (Object.hasOwn(options, 'baseUrl')) {
    raw = ownField(options, 'baseUrl', 'invalid-options', true);
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') fail('invalid-options', 'Expected string baseUrl.');
  } else {
    raw = globalThis.document?.baseURI ?? globalThis.location?.href;
    if (typeof raw !== 'string') return undefined;
  }
  const parsed = parseWebUrl(raw);
  if (!parsed) {
    if (Object.hasOwn(options, 'baseUrl')) fail('invalid-options', 'Expected an http(s) baseUrl without credentials.');
    return undefined;
  }
  return parsed;
}

function compileUrlPolicy(options = {}) {
  if (!isPlainObject(options)) fail('invalid-options', 'Expected plain options object.');
  const protocolValue = ownField(options, 'protocol', 'invalid-options', true);
  const protocol = protocolValue === undefined ? DEFAULT_PMTILES_PROTOCOL : normalizeProtocol(protocolValue);
  const maxUrlLengthValue = ownField(options, 'maxUrlLength', 'invalid-options', true);
  const maxUrlLength = maxUrlLengthValue === undefined ? DEFAULT_MAX_URL_LENGTH : positiveInteger(maxUrlLengthValue, 'maxUrlLength');
  const maxZoomValue = ownField(options, 'maxZoom', 'invalid-options', true);
  let maxZoom = MAX_PMTILES_ZOOM;
  if (maxZoomValue !== undefined) {
    if (!Number.isSafeInteger(maxZoomValue) || maxZoomValue < 0 || maxZoomValue > MAX_PMTILES_ZOOM) {
      fail('invalid-options', 'Expected integer maxZoom between 0 and 30.');
    }
    maxZoom = maxZoomValue;
  }
  const allowCrossOriginValue = ownField(options, 'allowCrossOrigin', 'invalid-options', true);
  if (allowCrossOriginValue !== undefined && typeof allowCrossOriginValue !== 'boolean') {
    fail('invalid-options', 'Expected boolean allowCrossOrigin.');
  }
  const allowCrossOrigin = allowCrossOriginValue ?? false;
  const allowedOriginsValue = ownField(options, 'allowedOrigins', 'invalid-options', true);
  const allowedOrigins = allowedOriginsValue === undefined ? undefined : normalizeAllowedOrigins(allowedOriginsValue);
  const base = resolveBaseUrl(options);
  return Object.freeze({ protocol, maxUrlLength, maxZoom, allowCrossOrigin, allowedOrigins, base });
}

function parseTileNumber(text, limit) {
  if (text.length > 1 && text.startsWith('0')) return -1;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 0 && value < limit ? value : -1;
}

function parseArchiveUrl(archivePart, policy) {
  if (!archivePart || archivePart.trim() !== archivePart || archivePart.includes('\\')) {
    fail('invalid-url', 'Invalid PMTiles archive URL.');
  }
  let parsed;
  if (SCHEME_PREFIX_PATTERN.test(archivePart)) {
    if (!WEB_SCHEME_PREFIX_PATTERN.test(archivePart)) fail('invalid-url', 'PMTiles archive URLs must use http:// or https://.');
    parsed = parseWebUrl(archivePart);
    if (!parsed) fail('invalid-url', 'Invalid PMTiles archive URL.');
  } else {
    if (!policy.base) fail('invalid-url', 'Relative PMTiles archive URLs require baseUrl.');
    parsed = parseWebUrl(archivePart, policy.base.href);
    if (!parsed) fail('invalid-url', 'Invalid relative PMTiles archive URL.');
  }
  if (policy.allowedOrigins !== undefined) {
    if (!policy.allowedOrigins.has(parsed.origin)) {
      fail('disallowed-origin', 'PMTiles archive origin is not in allowedOrigins.');
    }
  } else if (!policy.allowCrossOrigin) {
    if (!policy.base || parsed.origin !== policy.base.origin) {
      fail('disallowed-origin', 'Cross-origin PMTiles archive URLs require allowedOrigins or allowCrossOrigin.');
    }
  }
  return parsed;
}

function parseWithPolicy(rawUrl, policy) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > policy.maxUrlLength || CONTROL_PATTERN.test(rawUrl)) {
    fail('invalid-url', 'Invalid PMTiles URL.');
  }
  const prefix = `${policy.protocol}://`;
  if (rawUrl.length <= prefix.length || rawUrl.slice(0, prefix.length).toLowerCase() !== prefix) {
    fail('invalid-url', `Expected URL with ${prefix} scheme.`);
  }
  const remainder = rawUrl.slice(prefix.length);
  if (remainder.includes('#')) fail('invalid-url', 'PMTiles URLs must not contain fragments.');
  const queryIndex = remainder.indexOf('?');
  const pathPart = queryIndex === -1 ? remainder : remainder.slice(0, queryIndex);
  const queryPart = queryIndex === -1 ? '' : remainder.slice(queryIndex);
  const match = TILE_SUFFIX_PATTERN.exec(pathPart);
  if (match) {
    const z = parseTileNumber(match[2], policy.maxZoom + 1);
    const axisLimit = z >= 0 ? 2 ** z : 0;
    const x = z >= 0 ? parseTileNumber(match[3], axisLimit) : -1;
    const y = z >= 0 ? parseTileNumber(match[4], axisLimit) : -1;
    if (z < 0 || x < 0 || y < 0) fail('invalid-tile', 'Tile coordinates are out of range.');
    const parsed = parseArchiveUrl(`${match[1]}${queryPart}`, policy);
    const tile = match[5] === undefined
      ? Object.freeze({ z, x, y })
      : Object.freeze({ z, x, y, extension: match[5].toLowerCase() });
    return Object.freeze({ kind: 'tile', protocol: policy.protocol, archiveUrl: parsed.href, origin: parsed.origin, tile });
  }
  const parsed = parseArchiveUrl(remainder, policy);
  return Object.freeze({ kind: 'tilejson', protocol: policy.protocol, archiveUrl: parsed.href, origin: parsed.origin });
}

/** Parses and validates a `pmtiles://` archive or tile URL under the configured origin and coordinate policy. */
export function parsePmtilesUrl(url, options = {}) {
  return parseWithPolicy(url, compileUrlPolicy(options));
}

function createRequestSignal(handlerSignal, requestController) {
  let requestSignal;
  if (requestController !== undefined) {
    if (requestController === null || typeof requestController !== 'object') {
      fail('invalid-options', 'Expected an AbortController.');
    }
    requestSignal = requestController.signal;
    if (requestSignal !== undefined) checkAbortSignal(requestSignal);
  }
  const signals = [handlerSignal, requestSignal].filter(Boolean);
  if (signals.length === 0) return { signal: new AbortController().signal, cleanup() {} };
  if (signals.length === 1) return { signal: signals[0], cleanup() {} };
  const combined = new AbortController();
  const onAbort = () => combined.abort();
  for (const signal of signals) {
    if (abortSignalAborted.call(signal)) { combined.abort(); return { signal: combined.signal, cleanup() {} }; }
  }
  for (const signal of signals) EventTarget.prototype.addEventListener.call(signal, 'abort', onAbort, { once: true });
  return {
    signal: combined.signal,
    cleanup() {
      for (const signal of signals) EventTarget.prototype.removeEventListener.call(signal, 'abort', onAbort);
    }
  };
}

async function awaitAbortable(work, signal) {
  if (abortSignalAborted.call(signal)) throw abortError();
  let listener;
  const aborted = new Promise((_resolve, reject) => {
    listener = () => reject(abortError());
    EventTarget.prototype.addEventListener.call(signal, 'abort', listener, { once: true });
  });
  try {
    const value = await Promise.race([Promise.resolve().then(work), aborted]);
    if (abortSignalAborted.call(signal)) throw abortError();
    return value;
  } finally {
    EventTarget.prototype.removeEventListener.call(signal, 'abort', listener);
  }
}

function extractTileBuffer(data, maxTileBytes) {
  if (data instanceof ArrayBuffer) {
    if (arrayBufferDetached?.call(data)) fail('invalid-response', 'Tile buffer is detached.');
    const length = arrayBufferByteLength.call(data);
    if (length > maxTileBytes) fail('byte-limit', 'Tile payload exceeds maxTileBytes.');
    return data;
  }
  if (ArrayBuffer.isView(data)) {
    const buffer = data.buffer;
    if (!(buffer instanceof ArrayBuffer) || arrayBufferDetached?.call(buffer)) {
      fail('invalid-response', 'Tile view must be backed by a live ArrayBuffer.');
    }
    if (data.byteLength > maxTileBytes) fail('byte-limit', 'Tile payload exceeds maxTileBytes.');
    return buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }
  fail('invalid-response', 'Expected ArrayBuffer or ArrayBufferView tile data.');
}

function readOptionalHeader(record, key) {
  const value = ownField(record, key, 'invalid-response', true);
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') fail('invalid-response', `Expected string ${key}.`);
  return value;
}

function tileTemplateFor(parsed) {
  const url = new URL(parsed.archiveUrl);
  // The whole path stays, with a closing slash, so that a tile address leads back to the same archive.
  const pathname = url.pathname === '/' ? '' : url.pathname;
  return `${parsed.protocol}://${url.origin}${pathname}/{z}/{x}/{y}${url.search}`;
}

function buildTileJsonFromHeader(parsed, header, metadata) {
  if (header === null || typeof header !== 'object') fail('invalid-response', 'Expected PMTiles header object.');
  const minZoom = ownField(header, 'minZoom', 'invalid-response', true) ?? 0;
  const maxZoom = ownField(header, 'maxZoom', 'invalid-response', true) ?? MAX_PMTILES_ZOOM;
  if (!Number.isSafeInteger(minZoom) || !Number.isSafeInteger(maxZoom) || minZoom < 0 || maxZoom < minZoom || maxZoom > MAX_PMTILES_ZOOM) {
    fail('invalid-response', 'Invalid PMTiles zoom range.');
  }
  const boundsKeys = ['minLon', 'minLat', 'maxLon', 'maxLat'];
  const bounds = boundsKeys.map(key => ownField(header, key, 'invalid-response', true));
  const hasAllBounds = bounds.every(value => typeof value === 'number' && Number.isFinite(value));
  if (hasAllBounds) {
    const [minLon, minLat, maxLon, maxLat] = bounds;
    if (minLon < -180 || minLon > 180 || maxLon < -180 || maxLon > 180 ||
        minLat < -90 || minLat > 90 || maxLat < -90 || maxLat > 90 ||
        minLon > maxLon || minLat > maxLat) {
      fail('invalid-response', 'Invalid PMTiles header bounds.');
    }
  }
  const centerKeys = ['centerLon', 'centerLat', 'centerZoom'];
  const center = centerKeys.map(key => ownField(header, key, 'invalid-response', true));
  const hasCenter = center.every(value => typeof value === 'number' && Number.isFinite(value));
  const tileJson = {
    tilejson: '3.0.0',
    scheme: 'xyz',
    tiles: [tileTemplateFor(parsed)],
    minzoom: minZoom,
    maxzoom: maxZoom,
    ...(hasAllBounds ? { bounds } : {}),
    ...(hasCenter ? { center } : {})
  };
  if (metadata !== undefined && metadata !== null) {
    if (!isPlainObject(metadata)) fail('invalid-response', 'Expected plain PMTiles metadata object.');
    for (const key of SAFE_METADATA_KEYS) {
      const value = ownField(metadata, key, 'invalid-response', true);
      if (value !== undefined) tileJson[key] = value;
    }
  }
  return tileJson;
}

function copyTileJsonData(value, depth = 0, budget = { nodes: 0 }, seen = new Set()) {
  if (depth > 64 || ++budget.nodes > 50_000) fail('invalid-response', 'TileJSON response exceeds structure limits.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('invalid-response', 'TileJSON contains non-finite numbers.');
    return value;
  }
  if (typeof value !== 'object') fail('invalid-response', 'TileJSON contains non-JSON values.');
  if (seen.has(value)) fail('invalid-response', 'TileJSON response is cyclic.');
  seen.add(value);
  let copy;
  if (Array.isArray(value)) {
    const length = ownField(value, 'length', 'invalid-response');
    if (!Number.isSafeInteger(length) || length < 0) fail('invalid-response', 'Invalid TileJSON array.');
    copy = [];
    for (let index = 0; index < length; index++) {
      copy.push(copyTileJsonData(ownField(value, String(index), 'invalid-response'), depth + 1, budget, seen));
    }
  } else {
    if (!isPlainObject(value)) fail('invalid-response', 'Expected plain object in TileJSON.');
    copy = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable) continue;
      if (!Object.hasOwn(descriptor, 'value') || key === '__proto__' || key === 'toJSON') {
        fail('invalid-response', `Disallowed TileJSON property ${key}.`);
      }
      if (descriptor.value === undefined) continue;
      Object.defineProperty(copy, key, {
        value: copyTileJsonData(descriptor.value, depth + 1, budget, seen),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
  }
  seen.delete(value);
  return copy;
}

function finalizeTileJson(candidate, policy, maxTileJsonBytes) {
  if (!isPlainObject(candidate)) fail('invalid-response', 'Expected plain TileJSON object.');
  const tiles = ownField(candidate, 'tiles', 'invalid-response');
  if (!Array.isArray(tiles) || tiles.length === 0) fail('invalid-response', 'TileJSON must provide a non-empty tiles list.');
  // The copy is bounded, so it comes before the check of each tile address.
  const clean = copyTileJsonData(candidate);
  // Treat null as an omitted maximum and keep it implicit unless the policy caps it.
  if (clean.maxzoom === null) delete clean.maxzoom;
  const minZoom = clean.minzoom ?? 0;
  const maxZoom = clean.maxzoom ?? MAX_PMTILES_ZOOM;
  if (typeof minZoom !== 'number' || typeof maxZoom !== 'number') fail('invalid-response', 'Invalid TileJSON zoom range.');
  if (maxZoom > policy.maxZoom) clean.maxzoom = policy.maxZoom;
  if (minZoom > (clean.maxzoom ?? policy.maxZoom)) fail('invalid-response', 'The archive has no zoom level up to maxZoom.');
  const serialized = JSON.stringify(clean);
  if (serialized.length > maxTileJsonBytes || textEncoder.encode(serialized).byteLength > maxTileJsonBytes) {
    fail('byte-limit', 'TileJSON payload exceeds maxTileJsonBytes.');
  }
  for (const template of clean.tiles) {
    if (typeof template !== 'string') fail('invalid-response', 'TileJSON tiles entries must be strings.');
    const probe = template.replaceAll('{z}', '0').replaceAll('{x}', '0').replaceAll('{y}', '0');
    const verified = parseWithPolicy(probe, policy);
    if (verified.kind !== 'tile') fail('invalid-response', 'TileJSON tiles entries must resolve to valid tile URLs.');
  }
  return clean;
}

function createHandler(options, overrideSignal) {
  if (!isPlainObject(options)) fail('invalid-options', 'Expected plain options object.');
  const policy = compileUrlPolicy(options);
  const getArchive = ownField(options, 'getArchive', 'invalid-options');
  if (typeof getArchive !== 'function') fail('invalid-options', 'Expected getArchive function.');
  const maxTileBytesValue = ownField(options, 'maxTileBytes', 'invalid-options', true);
  const maxTileBytes = maxTileBytesValue === undefined ? DEFAULT_MAX_TILE_BYTES : positiveInteger(maxTileBytesValue, 'maxTileBytes');
  const maxTileJsonBytesValue = ownField(options, 'maxTileJsonBytes', 'invalid-options', true);
  const maxTileJsonBytes = maxTileJsonBytesValue === undefined ? DEFAULT_MAX_TILEJSON_BYTES : positiveInteger(maxTileJsonBytesValue, 'maxTileJsonBytes');
  const handlerSignal = overrideSignal === undefined ? ownField(options, 'signal', 'invalid-options', true) : overrideSignal;
  if (handlerSignal !== undefined) checkAbortSignal(handlerSignal);

  return async function pmtilesProtocolHandler(params, abortController) {
    const { signal, cleanup } = createRequestSignal(handlerSignal, abortController);
    try {
      if (abortSignalAborted.call(signal)) throw abortError();
      const rawUrl = ownField(params, 'url', 'invalid-url');
      const parsed = parseWithPolicy(rawUrl, policy);
      const archive = await awaitAbortable(() => getArchive(parsed.archiveUrl, Object.freeze({ signal })), signal);
      if (archive === null || typeof archive !== 'object' || typeof archive.getZxy !== 'function') {
        fail('invalid-archive', 'Archive must provide a getZxy(z, x, y, signal) method.');
      }
      if (parsed.kind === 'tile') {
        const { z, x, y } = parsed.tile;
        const result = await awaitAbortable(() => archive.getZxy(z, x, y, signal), signal);
        if (result === null || result === undefined) return { data: new ArrayBuffer(0) };
        if (typeof result !== 'object') fail('invalid-response', 'Expected object result from getZxy.');
        const rawData = ownField(result, 'data', 'invalid-response', true);
        if (rawData === null || rawData === undefined) return { data: new ArrayBuffer(0) };
        const data = extractTileBuffer(rawData, maxTileBytes);
        const cacheControl = readOptionalHeader(result, 'cacheControl');
        const expires = readOptionalHeader(result, 'expires');
        const etag = readOptionalHeader(result, 'etag');
        return {
          data,
          ...(cacheControl === undefined ? {} : { cacheControl }),
          ...(expires === undefined ? {} : { expires }),
          ...(etag === undefined ? {} : { etag })
        };
      }
      if (typeof archive.getTileJson === 'function') {
        const tileJson = await awaitAbortable(() => archive.getTileJson(`${parsed.protocol}://${parsed.archiveUrl}`, signal), signal);
        return { data: finalizeTileJson(tileJson, policy, maxTileJsonBytes) };
      }
      if (typeof archive.getHeader !== 'function') {
        fail('invalid-archive', 'Archive must provide getTileJson or getHeader for TileJSON requests.');
      }
      const header = await awaitAbortable(() => archive.getHeader(signal), signal);
      const metadata = typeof archive.getMetadata === 'function'
        ? await awaitAbortable(() => archive.getMetadata(signal), signal)
        : undefined;
      return { data: finalizeTileJson(buildTileJsonFromHeader(parsed, header, metadata), policy, maxTileJsonBytes) };
    } finally {
      cleanup();
    }
  };
}

/** Creates a MapLibre-compatible `addProtocol` handler backed by a user-supplied PMTiles archive loader. */
export function createPmtilesProtocolHandler(options) {
  return createHandler(options, undefined);
}

/** Registers a safe opt-in PMTiles protocol adapter and returns an idempotent disposal handle. */
export function registerPmtilesProtocol(target, options) {
  if (target === null || typeof target !== 'object' ||
      typeof target.addProtocol !== 'function' || typeof target.removeProtocol !== 'function') {
    fail('invalid-options', 'Expected target with addProtocol and removeProtocol functions.');
  }
  if (!isPlainObject(options)) fail('invalid-options', 'Expected plain options object.');
  const policy = compileUrlPolicy(options);
  const externalSignal = ownField(options, 'signal', 'invalid-options', true);
  const alreadyAborted = externalSignal !== undefined && checkAbortSignal(externalSignal);
  const lifetime = new AbortController();
  const handler = createHandler(options, lifetime.signal);
  let disposed = false;
  let registered = false;
  const onAbort = () => dispose();
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (externalSignal !== undefined) {
      EventTarget.prototype.removeEventListener.call(externalSignal, 'abort', onAbort);
    }
    lifetime.abort();
    if (registered) {
      registered = false;
      target.removeProtocol(policy.protocol);
    }
  }
  if (alreadyAborted) {
    lifetime.abort();
    disposed = true;
  } else {
    target.addProtocol(policy.protocol, handler);
    registered = true;
    if (externalSignal !== undefined) {
      EventTarget.prototype.addEventListener.call(externalSignal, 'abort', onAbort, { once: true });
      if (abortSignalAborted.call(externalSignal)) dispose();
    }
  }
  return Object.freeze({ protocol: policy.protocol, handler, dispose });
}
