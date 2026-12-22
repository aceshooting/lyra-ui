// A renderer-free integration fixture. All state belongs to the individual fake.
class FakeEvents {
  #listeners = new Map();

  on(type, layerOrListener, listener) {
    const callback = listener ?? layerOrListener;
    const layers = listener ? [layerOrListener].flat() : [];
    const key = JSON.stringify([type, layers]);
    const listeners = this.#listeners.get(key) ?? new Set();
    listeners.add(callback);
    this.#listeners.set(key, listeners);
    return { unsubscribe: () => this.off(type, layerOrListener, listener) };
  }

  off(type, layerOrListener, listener) {
    const key = JSON.stringify([type, listener ? [layerOrListener].flat() : []]);
    const listeners = this.#listeners.get(key);
    listeners?.delete(listener ?? layerOrListener);
    if (!listeners?.size) this.#listeners.delete(key);
    return this;
  }

  once(type, listener) {
    if (!listener) return new Promise(resolve => { void this.once(type, resolve); });
    const subscription = this.on(type, event => {
      subscription.unsubscribe();
      listener.call(this, event);
    });
    return this;
  }

  fire(type, data = {}) {
    const event = { ...data, type, target: this };
    for (const [key, listeners] of [...this.#listeners]) {
      const [name, layers] = JSON.parse(key);
      if (name !== type || (layers.length && !event.features?.some(f => layers.includes(f.layer?.id)))) continue;
      for (const callback of [...listeners]) callback.call(this, event);
    }
    return this;
  }

  listenerCount(type) {
    let count = 0;
    for (const [key, listeners] of this.#listeners) {
      if (JSON.parse(key)[0] === type) count += listeners.size;
    }
    return count;
  }

  clearListeners() { this.#listeners.clear(); }
}

function coordinate(value) {
  const [lng, lat] = Array.isArray(value) ? value : [value.lng, value.lat];
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) throw new TypeError('Expected finite longitude and latitude');
  return { lng, lat };
}

function finiteNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`Expected a finite ${name}`);
  return value;
}

const CUSTOM_LAYER_CALLBACKS = ['render', 'prerender', 'onAdd', 'onRemove'];

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

function cloneSourceSpec(spec) {
  if (spec && typeof spec === 'object' && spec.type === 'canvas' && spec.canvas && typeof spec.canvas !== 'string') {
    const { canvas, ...rest } = spec;
    return { ...structuredClone(rest), canvas };
  }
  return structuredClone(spec);
}

function cloneLayerSpec(layer) {
  if (layer && typeof layer === 'object' && layer.type === 'custom') {
    const callbacks = {}, rest = {};
    for (const [key, value] of Object.entries(layer)) {
      if (CUSTOM_LAYER_CALLBACKS.includes(key) && typeof value === 'function') callbacks[key] = value;
      else rest[key] = value;
    }
    return { ...structuredClone(rest), ...callbacks };
  }
  return structuredClone(layer);
}

/**
 * Orders a prepared batch as the renderer does: every `before` chain ends directly beneath one
 * existing layer or above them all, and descriptors keep input order unless an anchor requires otherwise.
 */
function preparedLayerOrder(existing, layers) {
  const batch = new Map(layers.map(entry => [entry.layer.id, entry.before]));
  const gaps = new Map([...existing, undefined].map(id => [id, []]));
  for (const id of batch.keys()) {
    let anchor = id;
    for (let step = 0; batch.has(anchor); step++) {
      if (step > batch.size) throw new Error('Cyclic layer order: ' + id);
      anchor = batch.get(anchor);
    }
    if (!gaps.has(anchor)) throw new Error('Unknown layer: ' + anchor);
    gaps.get(anchor).push(id);
  }
  return [...gaps].flatMap(([anchor, waiting]) => {
    const ordered = [];
    while (waiting.length) {
      // A layer follows every remaining layer anchored beneath it.
      const next = waiting.findIndex(id => !waiting.some(other => batch.get(other) === id));
      ordered.push(...waiting.splice(next, 1));
    }
    return anchor === undefined ? ordered : [...ordered, anchor];
  });
}

export class FakeMap extends FakeEvents {
  #sources = new Map();
  #layers = new Map();
  #images = new Map();
  #controls = new Map();
  #camera = [];
  #center;
  #zoom;
  #bearing;
  #pitch;
  #bounds;
  #container;
  #surface;
  #canvas;
  #removed = false;

  constructor(options = {}) {
    super();
    this.options = options;
    this.#center = coordinate(options.center ?? [0, 0]);
    this.#zoom = finiteNumber(options.zoom ?? 0, 'zoom');
    this.#bearing = finiteNumber(options.bearing ?? 0, 'bearing');
    this.#pitch = finiteNumber(options.pitch ?? 0, 'pitch');
    const [southwest, northeast] = (options.bounds ?? [[-180, -85], [180, 85]]).map(coordinate);
    this.#bounds = [[southwest.lng, southwest.lat], [northeast.lng, northeast.lat]];
    const doc = options.container?.ownerDocument ?? options.document ?? globalThis.document;
    this.#container = options.container ?? doc?.createElement('div');
    this.#surface = doc?.createElement('div');
    this.#canvas = doc?.createElement('canvas');
    this.#surface?.append(this.#canvas);
    this.#container?.append(this.#surface);
    this.features = [];
    if (options.style) this.setStyle(options.style);
  }

  loaded() { return !this.#removed; }
  isStyleLoaded() { return this.loaded(); }
  getContainer() { return this.#container; }
  getCanvasContainer() { return this.#surface; }
  getCanvas() { return this.#canvas; }
  async prepareFeatures(_requirements, options = {}) {
    options?.signal?.throwIfAborted();
  }
  async addPreparedFeatures(descriptors = {}, options = {}) {
    options?.signal?.throwIfAborted();
    if (!descriptors || typeof descriptors !== 'object') throw new TypeError('Expected prepared feature descriptors');
    const sources = descriptors.sources ? Object.entries(descriptors.sources) : [];
    const layers = descriptors.layers ?? [];
    if (!Array.isArray(layers)) throw new TypeError('Expected prepared layers array');
    const pendingSources = new Set();
    const clonedSources = [];
    for (const [id, spec] of sources) {
      if (this.#sources.has(id) || pendingSources.has(id)) throw new Error('Duplicate source: ' + id);
      pendingSources.add(id);
      clonedSources.push([id, cloneSourceSpec(spec)]);
    }
    const pendingLayers = new Set();
    const clonedLayers = new Map();
    for (const entry of layers) {
      const layer = entry?.layer;
      if (!layer || typeof layer.id !== 'string') throw new TypeError('Expected prepared layer descriptor');
      if (this.#layers.has(layer.id) || pendingLayers.has(layer.id)) throw new Error('Duplicate layer: ' + layer.id);
      pendingLayers.add(layer.id);
      clonedLayers.set(layer.id, cloneLayerSpec(layer));
    }
    const order = preparedLayerOrder([...this.#layers.keys()], layers);
    for (const [id, description] of clonedSources) this.#sources.set(id, this.#makeSource(description));
    const nextLayers = new Map();
    for (const id of order) nextLayers.set(id, this.#layers.get(id) ?? clonedLayers.get(id));
    this.#layers = nextLayers;
    return this;
  }
  getCenter() { return { ...this.#center }; }
  getZoom() { return this.#zoom; }
  getBearing() { return this.#bearing; }
  getPitch() { return this.#pitch; }
  getBounds() {
    const [[west, south], [east, north]] = this.#bounds;
    return { getWest: () => west, getSouth: () => south, getEast: () => east, getNorth: () => north };
  }

  #move(method, options) {
    const center = options.center === undefined ? this.#center : coordinate(options.center);
    const zoom = options.zoom == null ? this.#zoom : finiteNumber(options.zoom, 'zoom');
    const bearing = options.bearing == null ? this.#bearing : finiteNumber(options.bearing, 'bearing');
    const pitch = options.pitch == null ? this.#pitch : finiteNumber(options.pitch, 'pitch');
    this.#camera.push({ method, options: structuredClone(options) });
    this.#center = center; this.#zoom = zoom; this.#bearing = bearing; this.#pitch = pitch;
    return this;
  }
  flyTo(options) { return this.#move('flyTo', options); }
  easeTo(options) { return this.#move('easeTo', options); }
  jumpTo(options) { return this.#move('jumpTo', options); }
  fitBounds(bounds, options = {}) {
    const [southwest, northeast] = bounds.map(coordinate);
    this.#bounds = [[southwest.lng, southwest.lat], [northeast.lng, northeast.lat]];
    this.#center = { lng: (southwest.lng + northeast.lng) / 2, lat: (southwest.lat + northeast.lat) / 2 };
    this.#camera.push({ method: 'fitBounds', bounds: structuredClone(this.#bounds), options: structuredClone(options) });
    return this;
  }
  project(value) { const { lng, lat } = coordinate(value); return { x: lng, y: lat }; }
  unproject(point) { return coordinate(Array.isArray(point) ? point : [point.x, point.y]); }
  triggerRepaint() { this.fire('render'); }
  resize() { return this.fire('resize'); }
  queryRenderedFeatures() { return structuredClone(this.features); }

  #makeSource(description) {
    return {
      serialize: () => cloneSourceSpec(description),
      setData(data) { description.data = structuredClone(data); return this; }
    };
  }
  addSource(id, spec) {
    if (this.#sources.has(id)) throw new Error('Duplicate source: ' + id);
    this.#sources.set(id, this.#makeSource(cloneSourceSpec(spec)));
    return this;
  }
  getSource(id) { return this.#sources.get(id); }
  removeSource(id) { this.#sources.delete(id); return this; }
  addLayer(layer, before) {
    if (this.#layers.has(layer.id)) throw new Error('Duplicate layer: ' + layer.id);
    if (before !== undefined && !this.#layers.has(before)) throw new Error('Unknown layer: ' + before);
    const copy = cloneLayerSpec(layer);
    const layers = [...this.#layers];
    layers.splice(before === undefined ? layers.length : layers.findIndex(([id]) => id === before), 0, [copy.id, copy]);
    this.#layers = new Map(layers);
    return this;
  }
  getLayer(id) { return this.#layers.get(id); }
  removeLayer(id) { this.#layers.delete(id); return this; }
  #layer(id) {
    if (!this.#layers.has(id)) throw new Error('Unknown layer: ' + id);
    return this.#layers.get(id);
  }
  setFilter(id, filter) { this.#layer(id).filter = structuredClone(filter); return this; }
  setLayoutProperty(id, name, value) { (this.#layer(id).layout ??= {})[name] = structuredClone(value); return this; }
  setPaintProperty(id, name, value) { (this.#layer(id).paint ??= {})[name] = structuredClone(value); return this; }
  getStyle() {
    return { version: 8, sources: Object.fromEntries([...this.#sources].map(([id, s]) => [id, s.serialize()])),
      layers: [...this.#layers.values()].map(cloneLayerSpec) };
  }
  setStyle(style) {
    this.#sources.clear();
    this.#layers.clear();
    for (const [id, spec] of Object.entries(style?.sources ?? {})) this.addSource(id, spec);
    for (const layer of style?.layers ?? []) this.addLayer(layer);
    return this;
  }
  addImage(id, image) { this.#images.set(id, image); }
  hasImage(id) { return this.#images.has(id); }
  removeImage(id) { this.#images.delete(id); }
  async loadImage(url) {
    if (!this.#images.has(url)) throw new Error('No image fixture: ' + url);
    return { data: this.#images.get(url) };
  }
  addControl(control, position) {
    if (!this.#controls.has(control)) {
      const element = control.onAdd(this);
      if (element && this.#container) this.#container.append(element);
      this.#controls.set(control, position ?? 'top-right');
    }
    return this;
  }
  removeControl(control) {
    if (this.#controls.delete(control)) control.onRemove(this);
    return this;
  }
  describe() {
    return { style: this.getStyle(), camera: structuredClone(this.#camera), center: this.getCenter(),
      zoom: this.#zoom, bearing: this.#bearing, pitch: this.#pitch, controls: [...this.#controls.values()],
      images: [...this.#images.keys()], removed: this.#removed };
  }
  remove() {
    if (this.#removed) return;
    this.#removed = true;
    // Each teardown step is isolated; the first failure is rethrown after every step ran.
    let failure;
    try { this.fire('remove'); } catch (error) { failure = { error }; }
    this.clearListeners();
    for (const control of [...this.#controls.keys()]) {
      try { this.removeControl(control); } catch (error) { failure ??= { error }; }
    }
    this.#surface?.remove();
    this.#layers.clear();
    this.#sources.clear();
    this.#images.clear();
    if (failure) throw failure.error;
  }
}

export function createFakeMap(options) { return new FakeMap(options); }

export class FakeControl extends FakeEvents {
  constructor(options = {}) { super(); this.options = options; }
  onAdd(map) { this.element = map.getContainer()?.ownerDocument.createElement('div'); return this.element; }
  onRemove() { this.element?.remove(); this.clearListeners(); }
}

class FakeOverlay extends FakeEvents {
  #point = { lng: 0, lat: 0 };
  #map;
  #subscription;
  constructor(options = {}) { super(); this.element = options.element; }
  getElement() { return this.element; }
  setLngLat(value) { this.#point = coordinate(value); return this; }
  getLngLat() { return { ...this.#point }; }
  addTo(map) {
    if (this.#map === map) return this;
    this.remove();
    this.#map = map;
    this.#subscription = map.on('remove', () => this.remove());
    const container = map.getContainer();
    if (container) {
      this.element ??= container.ownerDocument.createElement('div');
      container.append(this.element);
    }
    this.fire('open');
    return this;
  }
  isOpen() { return this.#map !== undefined; }
  remove() {
    if (this.#map) {
      this.#map = undefined;
      this.#subscription.unsubscribe();
      this.element?.remove();
      this.fire('close');
    }
    return this;
  }
}

export class FakeMarker extends FakeOverlay {}

export class FakePopup extends FakeOverlay {
  setDOMContent(node) {
    this.element ??= node.ownerDocument.createElement('div');
    this.element.replaceChildren(node);
    return this;
  }
  setMaxWidth(width) { this.maxWidth = width; return this; }
}

export function createFakeLyraMapHost(options = {}) {
  const doc = options.document ?? options.map?.getContainer()?.ownerDocument ?? globalThis.document;
  const host = doc?.createElement('div') ?? new EventTarget();
  const map = options.map ?? createFakeMap({ container: doc ? host : undefined });
  const Custom = doc?.defaultView?.CustomEvent ?? CustomEvent;
  const emit = (type, detail, cancelable = false) => host.dispatchEvent(new Custom(type, {
    bubbles: true, composed: true, cancelable, detail: Object.freeze(detail),
  }));
  let editing;
  let closing = false;
  // Mirrors lr-map's keyed overlay groups: the property value, then every group in ascending
  // order and first-set sequence, merged into one frozen value that is stable until a change.
  const groups = new Map();
  let sequence = 0;
  let revision = 0;
  let base = { overlays: {}, images: [], styleOverrides: [] };
  let cache;
  const merged = () => {
    const key = [base.overlays, base.images, base.styleOverrides, revision];
    if (cache && cache.key.every((value, index) => value === key[index])) return cache.value;
    const ordered = [...groups.values()].sort((x, y) => x.order - y.order || x.sequence - y.sequence).map(entry => entry.group);
    const list = (own, pick) => Object.freeze([...(Array.isArray(own) ? own : []),
      ...ordered.flatMap(group => { const value = pick(group); return Array.isArray(value) ? value : []; })]);
    const value = Object.freeze({
      overlays: Object.freeze({ sources: list(base.overlays?.sources, g => g.sources), layers: list(base.overlays?.layers, g => g.layers) }),
      images: list(base.images, g => g.images), styleOverrides: list(base.styleOverrides, g => g.styleOverrides),
    });
    cache = { key, value };
    return value;
  };
  return Object.defineProperties(Object.assign(host, {
    map, drawMode: 'none', drawingMeasurements: false, drawingSticky: false,
    drawingCompleteBehavior: 'clear', drawingFinishBehavior: 'clear', anchorLngLat: null,
    whenIdle: async () => {}, whenStyleReady: async () => {}, whenControlsReady: async () => {},
    editDrawing(snapshot) {
      if (editing || !['line', 'polygon'].includes(snapshot?.mode) || snapshot.phase !== 'completed') return false;
      const points = snapshot.vertices;
      if (!Array.isArray(points) || points.length < (snapshot.mode === 'polygon' ? 3 : 2) || points.length > 512) return false;
      for (let index = 0; index < points.length; index++) {
        if (!Object.hasOwn(points, index)) return false;
        const point = points[index];
        if (!Array.isArray(point) || point.length !== 2 || !Object.hasOwn(point, 0) || !Object.hasOwn(point, 1) ||
            !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return false;
      }
      editing = structuredClone(snapshot);
      return true;
    },
    completeDrawing() {
      if (!editing) return false;
      const snapshot = editing;
      if (host.drawingFinishBehavior !== 'keep') editing = undefined;
      emit('lr-map-draw-complete', structuredClone(snapshot));
      return true;
    },
    cancelDrawing() {
      if (!editing && host.drawMode === 'none') return false;
      const mode = editing?.mode ?? host.drawMode;
      editing = undefined;
      if (!host.drawingSticky) host.drawMode = 'none';
      emit('lr-map-draw-cancel', { mode, phase: 'cancelled', vertices: Object.freeze([]), reason: 'cancel' });
      return true;
    },
    setOverlayGroup(key, group, options = {}) {
      if (typeof key !== 'string' || !key || !isPlainObject(group)) return false;
      const order = Number.isFinite(options?.order) ? options.order : 0;
      const previous = groups.get(key);
      if (previous?.group === group && previous.order === order) return true;
      groups.set(key, { order, sequence: previous?.sequence ?? sequence++, group });
      revision += 1;
      return true;
    },
    removeOverlayGroup(key) {
      if (!groups.delete(key)) return false;
      revision += 1;
      return true;
    },
    closeAnchor() {
      const current = host.anchorLngLat;
      if (current == null || closing) return false;
      const detail = { reason: 'api' };
      closing = true;
      try {
        if (!emit('lr-map-anchor-close-request', detail, true) || host.anchorLngLat !== current) return false;
        host.anchorLngLat = null;
        emit('lr-map-anchor-close', detail);
        return true;
      } finally { closing = false; }
    },
  }), {
    overlays: { enumerable: true, get: () => merged().overlays, set: value => { base = { ...base, overlays: value }; } },
    images: { enumerable: true, get: () => merged().images, set: value => { base = { ...base, images: value }; } },
    styleOverrides: { enumerable: true, get: () => merged().styleOverrides, set: value => { base = { ...base, styleOverrides: value }; } },
  });
}
