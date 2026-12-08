const typedPrototype = Object.getPrototypeOf(Float32Array.prototype);
const typedGetter = name => Object.getOwnPropertyDescriptor(typedPrototype, name).get;
const typedTag = typedGetter(Symbol.toStringTag);
const typedBuffer = typedGetter('buffer');
const typedLength = typedGetter('length');
const typedByteOffset = typedGetter('byteOffset');
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get;
const arrayBufferResizable = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;

export const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);
export const isPositiveInteger = value => Number.isSafeInteger(value) && value > 0;
export const isTrimmedText = value => typeof value === 'string' && value.trim().length > 0;

/** Reads an own data property; rejects non-objects, accessors, and missing required properties. */
export function ownDataField(value, key, fail, optional = false) {
  if (value === null || typeof value !== 'object') fail();
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor) {
    if (optional) return undefined;
    fail();
  }
  if (!Object.hasOwn(descriptor, 'value')) fail();
  return descriptor.value;
}

/** Copies a plain Array with own data elements and bounded length. */
export function exactArray(value, fail, { limit, length, exactKeys = true, onLimit = fail } = {}) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) fail();
  const count = ownDataField(value, 'length', fail);
  if (!Number.isSafeInteger(count) || count < 0 || (length !== undefined && count !== length)) fail();
  if (limit !== undefined && count > limit) onLimit();
  if (exactKeys && Reflect.ownKeys(value).length !== count + 1) fail();
  return Array.from({ length: count }, (_, index) => ownDataField(value, String(index), fail));
}

/** Reads an exact-prototype record whose own keys match `names` with own data descriptors. */
export function exactRecord(value, names, fail) {
  if (value === null || typeof value !== 'object') fail();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) fail();
  const keys = Reflect.ownKeys(value);
  if (keys.length !== names.length || keys.some(key => !names.includes(key))) fail();
  const result = {};
  for (const name of names) result[name] = ownDataField(value, name, fail);
  return result;
}

/** Copies a fixed-length finite numeric vector from an Array or non-resizable Float32/Float64 view. */
export function readNumericVector(value, length, fail) {
  let values;
  if (Array.isArray(value)) {
    if (ownDataField(value, 'length', fail) !== length) fail();
    values = Array.from({ length }, (_, index) => ownDataField(value, String(index), fail));
  } else {
    try {
      const tag = typedTag.call(value);
      if (tag !== 'Float32Array' && tag !== 'Float64Array') fail();
      const backing = typedBuffer.call(value);
      arrayBufferByteLength.call(backing);
      if (arrayBufferResizable?.call(backing) || arrayBufferDetached?.call(backing) || typedLength.call(value) !== length) fail();
      const byteOffset = typedByteOffset.call(value);
      const view = tag === 'Float32Array' ? new Float32Array(backing, byteOffset, length) : new Float64Array(backing, byteOffset, length);
      values = Array.from({ length }, (_, index) => view[index]);
    } catch { fail(); }
  }
  if (!values.every(isFiniteNumber)) fail();
  return Object.freeze(values);
}

/** Validates a native typed view backed by a fixed non-resizable ArrayBuffer. */
export function validateFixedTypedView(value, Type, length, fail, owned = false) {
  if (value === null || typeof value !== 'object') fail();
  try {
    if (Object.getPrototypeOf(value) !== Type.prototype || typedLength.call(value) !== length) fail();
    const buffer = typedBuffer.call(value);
    if (Object.getPrototypeOf(buffer) !== ArrayBuffer.prototype || arrayBufferResizable?.call(buffer) || arrayBufferDetached?.call(buffer)) fail();
    if (owned && (typedByteOffset.call(value) !== 0 || arrayBufferByteLength.call(buffer) !== length * Type.BYTES_PER_ELEMENT || Reflect.ownKeys(value).length !== length)) fail();
    return buffer;
  } catch { fail(); }
}

/** Shared admission rules for single-marker sea-level Mercator completion scope. */
export function isCompletionScopeAdmitted(facts, { layerID, markerCount, altitudeReference }) {
  const { frame, phase } = facts;
  const layers = frame.orderedLayers;
  if (!Array.isArray(layers) || layers.length === 0) return false;
  const last = layers[layers.length - 1];
  return phase.pass === 'translucent' &&
    phase.currentLayer === layers.length - 1 &&
    last?.type === 'custom' &&
    (layerID === undefined || last?.id === layerID) &&
    !layers.slice(0, -1).some(layer => !['background', 'fill-extrusion'].includes(layer.type)) &&
    frame.terrainEnabled === false &&
    frame.projection === 'mercator' &&
    frame.projectionTransition === 0 &&
    frame.debug === false &&
    frame.tailDraws === false &&
    markerCount === 1 &&
    altitudeReference === 'sea-level';
}
