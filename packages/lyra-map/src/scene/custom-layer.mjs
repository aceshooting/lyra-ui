import { createEpochGeographicServices, createGeographicFrameLease, sceneProjectionData } from './frame.mjs';
import { createLayerLifetime } from './lifetime.mjs';
import { exactArray, isFiniteNumber, isTrimmedText, ownDataField } from './validation.mjs';

const fail = () => { throw new TypeError('Scene layer is unavailable.'); };
const finite = isFiniteNumber;
const text = isTrimmedText;
const viewEvents = ['move', 'resize', 'terrain', 'projectiontransition'];
const codes = new Set(['invalid', 'engine', 'render']);
let sequence = 0;

const field = (value, key, optional = false) => ownDataField(value, key, fail, optional);
function optionalFunction(value, key) {
  const result = field(value, key, true);
  if (result !== undefined && typeof result !== 'function') fail();
  return result;
}
/** Copies one valid interaction; a blank identifier clears it, and anything else is no interaction at all. */
function readInteraction(value) {
  try {
    const result = {};
    for (const key of ['hoveredId', 'focusedId']) {
      const id = field(value, key, true);
      if (id !== undefined && id !== null && typeof id !== 'string') return undefined;
      if (text(id)) result[key] = id;
    }
    return Object.freeze(result);
  } catch { return undefined; }
}
function readReducedMotion(provider, canvas) {
  if (provider) return Boolean(provider());
  try {
    // The preference belongs to the window that shows the canvas, which can differ from this realm.
    const view = canvas.ownerDocument?.defaultView ?? globalThis;
    return Boolean(view.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch { return false; }
}

function readPair(value) {
  try {
    const pair = exactArray(value, fail, { length: 2 });
    return pair.every(finite) ? Object.freeze(pair) : undefined;
  } catch { return undefined; }
}

/** Copies one validated pick result; anything else establishes no hit. */
function readPick(value) {
  if (value === null || typeof value !== 'object') return null;
  try {
    const id = field(value, 'id'), position = field(value, 'position', true);
    if (!text(id)) return null;
    if (position === undefined) return Object.freeze({ id });
    const lngLat = readPair(field(position, 'lngLat')), altitude = field(position, 'altitude', true);
    const reference = field(position, 'altitudeReference', true);
    if (!lngLat || altitude !== undefined && !finite(altitude) ||
        reference !== undefined && reference !== 'sea-level' && reference !== 'terrain') return Object.freeze({ id });
    return Object.freeze({ id, position: Object.freeze({ lngLat,
      ...(altitude === undefined ? {} : { altitude }), ...(reference === undefined ? {} : { altitudeReference: reference }) }) });
  } catch { return null; }
}

/**
 * Installs one trusted custom 3D layer on a native map through its own custom-layer support.
 * The layer receives the map's WebGL2 context, geographic services and per-frame projection
 * matrices; each mount epoch (first install, style replacement, context restoration) creates a
 * fresh instance and retires the previous one.
 */
export function createSceneLayer(map, layer, host) {
  for (const name of ['addLayer', 'removeLayer', 'getLayer', 'getCanvas', 'isStyleLoaded', 'triggerRepaint',
    'getCenter', 'getZoom', 'on', 'off']) if (typeof map?.[name] !== 'function') fail();
  const id = field(layer, 'id'), label = field(layer, 'label'), create = field(layer, 'create'), before = field(layer, 'before', true);
  const signal = field(host, 'signal'), onState = optionalFunction(host, 'onState'), reducedMotion = optionalFunction(host, 'reducedMotion');
  if (!text(id) || !text(label) || typeof create !== 'function' || before !== undefined && !text(before) ||
      !signal || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function') fail();
  const canvas = map.getCanvas();
  if (!canvas || typeof canvas.addEventListener !== 'function' || typeof canvas.removeEventListener !== 'function') fail();
  const nativeId = `scene-layer-${++sequence}`, owner = new AbortController(), roots = new Map(), listeners = [];
  let disposed = false, lost = false, awaitingStyle = false, waiting = false, failed = false, visible = true;
  let viewRevision = 1, requestRevision = 0, request, instance, instanceSignal, layout, interaction = Object.freeze({});

  function notify(state, code) {
    if (disposed) return;
    try { if (code === undefined) onState?.(state); else onState?.(state, code); } catch { /* Host callbacks cannot escape native drawing. */ }
  }
  function readView() {
    const center = map.getCenter(), zoom = map.getZoom();
    if (!finite(center?.lng) || !finite(zoom)) fail();
    layout = Object.freeze({ revision: viewRevision, tileZoom: Math.max(0, Math.min(30, Math.floor(zoom))), centerLongitude: center.lng });
  }
  function resolveTerrain(lngLat) {
    let terrain;
    try { terrain = map.getTerrain?.(); } catch { terrain = undefined; }
    if (!terrain || typeof map.queryTerrainElevation !== 'function') return { status: 'terrain-unavailable' };
    // The engine's query includes displayed exaggeration; a missing DEM tile is still loading.
    const height = map.queryTerrainElevation([lngLat[0], lngLat[1]]);
    return finite(height) ? { status: 'resolved', height } : { status: 'terrain-pending' };
  }
  const live = () => !disposed && !lost && !signal.aborted;
  /** The engine may clamp or lag its backing store relative to the reported pixel ratio; match both directions. */
  function allocation() {
    const reported = typeof map.getPixelRatio === 'function' ? map.getPixelRatio() : 1;
    const requested = finite(reported) && reported > 0 ? reported : 1;
    const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
    if (finite(cssWidth) && cssWidth > 0 && finite(cssHeight) && cssHeight > 0 &&
        (Math.abs(canvas.width - Math.round(cssWidth * requested)) > 1 ||
         Math.abs(canvas.height - Math.round(cssHeight * requested)) > 1)) {
      return { width: cssWidth, height: cssHeight, ratio: Math.min(canvas.width / cssWidth, canvas.height / cssHeight) };
    }
    return { width: canvas.width / requested, height: canvas.height / requested, ratio: requested };
  }
  /** A native removal the layer did not request (a style swap without invalidation) retires the instance. */
  const installed = () => { try { return !instanceSignal?.aborted && map.getLayer(nativeId) !== undefined; } catch { return false; } };
  /** Only a completed lookup establishes absence. */
  const absent = layerId => { try { return map.getLayer(layerId) === undefined; } catch { return false; } };
  const lifetime = createLayerLifetime(map, {
    signal: owner.signal,
    isCurrent: value => live() && value === request,
    // A committed native layer keeps its style; source loading does not revoke it.
    isStyleReady: () => !awaitingStyle && (map.getLayer(nativeId) !== undefined || map.isStyleLoaded() !== false),
    onState: (_id, state, code) => notify(state, code),
    onError(_id, code) { failed = true; instance = undefined; notify('unavailable', codes.has(code) ? code : 'render'); }
  }, {
    prepare: (native, nativeSignal) => typeof map.prepareFeatures === 'function'
      ? map.prepareFeatures({ layers: [native] }, { signal: nativeSignal }) : Promise.resolve(),
    geographic(epoch, nativeSignal) {
      roots.clear();
      const services = createEpochGeographicServices({ epoch, isCurrent: () => live() && !nativeSignal.aborted,
        layout: () => layout, resolveTerrain });
      roots.set(epoch, services);
      return services;
    },
    openFrame(args, epoch, nativeSignal) {
      const services = roots.get(epoch), getProjectionData = args?.getProjectionData;
      if (!services || typeof getProjectionData !== 'function') fail();
      // A collapsed canvas has no drawable frame; skip it and keep the instance for the next size.
      if (!(canvas.width > 0 && canvas.height > 0)) return undefined;
      const { width, height, ratio } = allocation();
      let open = true;
      const lease = createGeographicFrameLease({ services, epoch, revision: viewRevision,
        time: performance.now(), width, height, pixelRatio: ratio,
        reducedMotion: readReducedMotion(reducedMotion, canvas), isCurrent: () => open && live() && !nativeSignal.aborted,
        projectionFor(origin) {
          const data = getProjectionData.call(args, { tileID: { canonical: { z: origin.tile.z, x: origin.tile.x, y: origin.tile.y },
            wrap: origin.tile.wrap }, applyGlobeMatrix: true, applyTerrainMatrix: false });
          return sceneProjectionData(data, args);
        } });
      return Object.freeze({ frame: lease.frame, terrainHook: undefined, close() { open = false; lease.close(); } });
    },
    // The native engine marks its cached GL state dirty after every custom-layer callback.
    withState: (_gl, work) => work()
  });
  function remount() {
    if (!live()) return;
    instance = undefined; waiting = false; failed = false;
    try { readView(); } catch { notify('unavailable', 'engine'); return; }
    const value = request = Object.freeze({ descriptor: Object.freeze({ id: nativeId, label,
      create(context) {
        const result = create(context);
        if (request === value) {
          instance = result; instanceSignal = context.signal;
          if (typeof result?.setInteraction === 'function' && (interaction.hoveredId !== undefined || interaction.focusedId !== undefined)) {
            try { result.setInteraction(interaction); } catch { /* Isolate layer interaction callbacks. */ }
          }
        }
        return result;
      },
      ...(before === undefined ? {} : { before }) }), revision: ++requestRevision, styleRevision: 1 });
    void lifetime.mount(value).then(() => {
      // A style or anchor that was still loading leaves the request desired; the next render retries it.
      // A reported failure would repeat on every frame, so it stays retired until the next explicit epoch.
      if (request === value && live() && !awaitingStyle && !failed && absent(nativeId)) waiting = true;
    });
  }
  function retire(reason) { instance = undefined; lifetime.invalidate(reason); }
  function viewChanged() {
    if (!live()) return;
    viewRevision++;
    try { readView(); } catch { notify('unavailable', 'engine'); }
  }
  function sourceData(event) {
    if (!live()) return;
    let terrainSource;
    try { terrainSource = map.getTerrain?.()?.source; } catch { terrainSource = undefined; }
    if (typeof terrainSource === 'string' && event?.sourceId === terrainSource) {
      viewChanged();
      if (visible) {
        try { map.triggerRepaint(); } catch { notify('unavailable', 'engine'); }
      }
    }
  }
  function styleReady() {
    if (disposed || signal.aborted || !awaitingStyle) return;
    // A style that loads during context loss is current; restoration then remounts.
    awaitingStyle = false;
    if (!lost) remount();
  }
  function rendered() {
    if (!waiting || !live() || awaitingStyle) return;
    try { if (map.isStyleLoaded() === false) return; } catch { return; }
    // An absent anchor would fail again; wait for it instead of re-preparing every frame.
    if (before !== undefined && absent(before)) return;
    remount();
  }
  function contextLost() {
    if (!live()) return;
    lost = true; retire('context-lost'); notify('unavailable', 'context-lost');
  }
  function mapContextLost() {
    if (!live()) return;
    lost = true;
    // Synthetic map context loss on worker restart leaves WebGL2 live; let lifetime check gl.isContextLost().
    retire('style');
    notify('unavailable', 'context-lost');
  }
  function contextRestored() {
    if (disposed || signal.aborted || !lost) return;
    lost = false; viewRevision++;
    // A pending style replacement remounts from its own style.load.
    if (!awaitingStyle) remount();
  }
  function dispose() {
    if (disposed) return;
    disposed = true; instance = undefined; request = undefined; roots.clear();
    signal.removeEventListener('abort', dispose);
    for (const [name, listener] of listeners) { try { map.off(name, listener); } catch { /* The native map may be removed. */ } }
    canvas.removeEventListener('webglcontextlost', contextLost, true);
    canvas.removeEventListener('webglcontextrestored', contextRestored);
    owner.abort(); lifetime.dispose();
  }
  const listen = (name, listener) => { listeners.push([name, listener]); map.on(name, listener); };
  try {
    for (const name of viewEvents) listen(name, viewChanged);
    listen('sourcedata', sourceData);
    listen('style.load', styleReady);
    listen('render', rendered);
    // Optional for a wrapped map. Loss is only heard from the map if its restoration is too.
    try { listen('webglcontextrestored', contextRestored); listen('webglcontextlost', mapContextLost); } catch { /* The canvas reports both as well. */ }
    canvas.addEventListener('webglcontextlost', contextLost, true);
    canvas.addEventListener('webglcontextrestored', contextRestored);
    signal.addEventListener('abort', dispose, { once: true });
  } catch (error) { dispose(); throw error; }
  if (signal.aborted) dispose(); else remount();

  return Object.freeze({
    invalidateStyle() {
      if (disposed || signal.aborted) return;
      // Context loss already retired the instance, but restoration must still wait for the new style.
      awaitingStyle = true; waiting = false;
      if (!lost) retire('style');
    },
    styleReady,
    requestFrame() {
      if (!live() || !visible) return;
      try { map.triggerRepaint(); } catch { notify('unavailable', 'engine'); }
    },
    setVisible(value) { visible = Boolean(value); lifetime.setVisible(visible); },
    setInteraction(next) {
      if (disposed) return;
      const accepted = readInteraction(next);
      if (!accepted) return;
      interaction = accepted;
      const target = instance;
      if (!live() || !target || !installed() || typeof target.setInteraction !== 'function') return;
      try { target.setInteraction(interaction); } catch { /* Isolate layer interaction callbacks. */ }
    },
    async pick(point) {
      const target = instance, revision = viewRevision, coordinates = readPair(point);
      if (!live() || !visible || !target || !installed() || typeof target.pick !== 'function' || !coordinates) return null;
      let result;
      try { result = await target.pick(coordinates, revision); } catch { return null; }
      // A newer view, epoch or removal makes the completed GPU result stale.
      return live() && visible && instance === target && installed() && revision === viewRevision ? readPick(result) : null;
    },
    items() {
      const target = instance;
      if (!live() || !target || !installed() || typeof target.items !== 'function') return Object.freeze([]);
      try {
        const values = target.items();
        if (!Array.isArray(values)) return Object.freeze([]);
        return Object.freeze(values.flatMap(value => {
          const pick = readPick(value);
          if (!pick?.position) return [];
          let itemLabel;
          try { itemLabel = field(value, 'label'); } catch { return []; }
          return text(itemLabel) ? [Object.freeze({ id: pick.id, label: itemLabel, position: pick.position })] : [];
        }));
      } catch { return Object.freeze([]); }
    },
    dispose
  });
}
