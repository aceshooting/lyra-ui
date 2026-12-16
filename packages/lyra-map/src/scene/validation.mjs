const typedPrototype = Object.getPrototypeOf(Float32Array.prototype);
const typedGetter = name => Object.getOwnPropertyDescriptor(typedPrototype, name).get;
const typedTag = typedGetter(Symbol.toStringTag);
const typedBuffer = typedGetter('buffer');
const typedLength = typedGetter('length');
const typedByteOffset = typedGetter('byteOffset');
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get;
const arrayBufferResizable = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;

/** True when `value` heads a prototype chain of exactly `depth` objects, whichever realm created them. */
function chainDepth(value, depth) {
  let current = value;
  for (let index = 0; index < depth; index++) {
    if (current === null) return false;
    current = Object.getPrototypeOf(current);
  }
  return current === null;
}
/** Accepts null or an Object.prototype from any realm; subclasses have a longer chain. */
export const isPlainPrototype = prototype => prototype === null || prototype === Object.prototype || chainDepth(prototype, 1);
// Array.prototype is itself an exotic array in every realm, unlike a subclass prototype.
const isArrayPrototype = prototype => prototype === Array.prototype || Array.isArray(prototype) && chainDepth(prototype, 2);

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
  if (!Array.isArray(value) || !isArrayPrototype(Object.getPrototypeOf(value))) fail();
  const count = ownDataField(value, 'length', fail);
  if (!Number.isSafeInteger(count) || count < 0 || (length !== undefined && count !== length)) fail();
  if (limit !== undefined && count > limit) onLimit();
  if (exactKeys && Reflect.ownKeys(value).length !== count + 1) fail();
  return Array.from({ length: count }, (_, index) => ownDataField(value, String(index), fail));
}

/** Reads a plain record whose own keys match `names` with own data descriptors. */
export function exactRecord(value, names, fail) {
  if (value === null || typeof value !== 'object') fail();
  if (!isPlainPrototype(Object.getPrototypeOf(value))) fail();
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
    // The intrinsic brand names the element type in every realm; the chain length refuses subclasses.
    if (typedTag.call(value) !== Type.name || !chainDepth(Object.getPrototypeOf(value), 3) || typedLength.call(value) !== length) fail();
    const buffer = typedBuffer.call(value);
    const byteLength = arrayBufferByteLength.call(buffer);
    if (!chainDepth(Object.getPrototypeOf(buffer), 2) || arrayBufferResizable?.call(buffer) || arrayBufferDetached?.call(buffer)) fail();
    if (owned && (typedByteOffset.call(value) !== 0 || byteLength !== length * Type.BYTES_PER_ELEMENT || Reflect.ownKeys(value).length !== length)) fail();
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
