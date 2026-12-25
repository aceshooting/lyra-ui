/** Copies feature-family metadata without inspecting source or layer payloads. */
export function snapshotFeatureRequirements(requirements) {
  const fail = () => { throw new TypeError('Invalid map feature requirements.'); };
  const object = value => value !== null && typeof value === 'object';
  const plain = value => {
    if (!object(value) || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  };
  // Metadata-only traversal is bounded even when a Proxy fabricates its prototype chain.
  const prototypeDepthLimit = 64;
  const field = (value, name, ownEnumerable = false) => {
    const seen = new Set();
    let depth = 0;
    for (let current = value; current !== null; current = Object.getPrototypeOf(current)) {
      if (seen.has(current) || depth++ >= prototypeDepthLimit) fail();
      seen.add(current);
      const descriptor = Object.getOwnPropertyDescriptor(current, name);
      if (descriptor) {
        if (ownEnumerable && !descriptor.enumerable) return undefined;
        if (!Object.hasOwn(descriptor, 'value')) fail();
        return descriptor;
      }
      if (ownEnumerable) break;
    }
    return undefined;
  };
  const define = (target, key, value) => Object.defineProperty(target, key, {
    value, enumerable: true, configurable: true, writable: true
  });
  // A projection type may be an expression or transition array; copy its bounded primitive tree.
  let expressionNodes = 0;
  const expression = (value, depth) => {
    if (++expressionNodes > 4096 || depth > 32) fail();
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
    if (!Array.isArray(value)) fail();
    const length = field(value, 'length').value;
    if (typeof length !== 'number' || length > 4096 - expressionNodes) fail();
    const result = new Array(length);
    for (let index = 0; index < length; index++) {
      const entry = field(value, String(index), true);
      if (!entry) fail();
      result[index] = expression(entry.value, depth + 1);
    }
    return result;
  };
  const metadata = (value, keys, expressions = false) => {
    if (!object(value) || Array.isArray(value)) fail();
    const ownEnumerable = plain(value), result = {};
    for (const key of keys) {
      const entry = field(value, key, ownEnumerable);
      if (!entry) continue;
      if (expressions && Array.isArray(entry.value)) { define(result, key, expression(entry.value, 0)); continue; }
      if (entry.value !== undefined && typeof entry.value !== 'string') fail();
      define(result, key, entry.value);
    }
    return result;
  };
  const top = requirements == null ? {} : Object(requirements);
  const readTop = key => field(top, key, true);
  const sourceEntry = readTop('sources'), layerEntry = readTop('layers');
  const projectionEntry = readTop('projection'), terrainEntry = readTop('terrain');
  const sources = sourceEntry ? sourceEntry.value : {};
  const layers = layerEntry ? layerEntry.value : [];
  const state = { version: 8, sources, layers };
  const entryLimit = 10_000;
  // Explicit null/undefined stay in the snapshot: preparation reads undefined as omitted and refuses null.
  if (sources != null) {
    if (!object(sources) || Array.isArray(sources)) fail();
    state.sources = {};
    let sourceCount = 0;
    for (const key of Reflect.ownKeys(sources)) {
      if (typeof key !== 'string') continue;
      const entry = field(sources, key, true);
      if (entry) {
        if (++sourceCount > entryLimit) fail();
        define(state.sources, key, metadata(entry.value, ['type']));
      }
    }
  }
  if (layers != null) {
    if (!Array.isArray(layers)) fail();
    const length = field(layers, 'length').value;
    if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > 0xffff_ffff) fail();
    state.layers = [];
    const present = new Set(), seen = new Set();
    let depth = 0;
    for (let current = layers; current !== null; current = Object.getPrototypeOf(current)) {
      if (seen.has(current) || depth++ >= prototypeDepthLimit) fail();
      seen.add(current);
      for (const key of Reflect.ownKeys(current)) {
        if (typeof key !== 'string') continue;
        const index = Number(key);
        if (Number.isInteger(index) && index >= 0 && index < length && String(index) === key) {
          present.add(index);
          if (present.size > entryLimit) fail();
        }
      }
    }
    for (const index of [...present].sort((a, b) => a - b)) {
      const entry = field(layers, String(index));
      if (entry) state.layers.push(metadata(entry.value, ['id', 'ref', 'type']));
    }
  }
  if (projectionEntry) state.projection = projectionEntry.value == null
    ? projectionEntry.value : metadata(projectionEntry.value, ['type'], true);
  if (terrainEntry) state.terrain = Boolean(terrainEntry.value);
  return state;
}
