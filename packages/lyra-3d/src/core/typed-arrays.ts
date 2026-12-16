const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedTagGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag)!.get!;
const typedBufferGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer')!.get!;
const typedByteOffsetGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteOffset')!.get!;
const typedByteLengthGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteLength')!.get!;
const typedLengthGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length')!.get!;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!;
const arrayBufferResizableGetter = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')!.get!;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')!.get!;

export type NumericTypedArrayName =
  | 'Int8Array' | 'Uint8Array' | 'Uint8ClampedArray'
  | 'Int16Array' | 'Uint16Array' | 'Int32Array' | 'Uint32Array'
  | 'Float32Array' | 'Float64Array';

export type NumericTypedArrayFor<Name extends NumericTypedArrayName> = {
  Int8Array: Int8Array<ArrayBuffer>;
  Uint8Array: Uint8Array<ArrayBuffer>;
  Uint8ClampedArray: Uint8ClampedArray<ArrayBuffer>;
  Int16Array: Int16Array<ArrayBuffer>;
  Uint16Array: Uint16Array<ArrayBuffer>;
  Int32Array: Int32Array<ArrayBuffer>;
  Uint32Array: Uint32Array<ArrayBuffer>;
  Float32Array: Float32Array<ArrayBuffer>;
  Float64Array: Float64Array<ArrayBuffer>;
}[Name];

export interface AdmittedTypedArray<Name extends NumericTypedArrayName = NumericTypedArrayName> {
  readonly tag: Name;
  readonly buffer: ArrayBuffer;
  readonly byteOffset: number;
  readonly byteLength: number;
  readonly length: number;
  readonly view: NumericTypedArrayFor<Name>;
}

const constructors = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
} as const;

export function typedArrayTag(value: unknown): string | undefined {
  return typedTagGetter.call(value) as string | undefined;
}

export function typedArrayBuffer(value: unknown): unknown {
  return typedBufferGetter.call(value);
}

export function isArrayBuffer(value: unknown): value is ArrayBuffer {
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

export function isResizableArrayBuffer(buffer: ArrayBuffer): boolean {
  return Boolean(arrayBufferResizableGetter.call(buffer));
}

export function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  return Boolean(arrayBufferDetachedGetter.call(buffer));
}

function isFixedArrayBuffer(value: unknown): value is ArrayBuffer {
  return isArrayBuffer(value) && !isResizableArrayBuffer(value) && !isDetachedArrayBuffer(value);
}

export function arrayBufferByteLength(buffer: ArrayBuffer): number {
  return arrayBufferByteLengthGetter.call(buffer) as number;
}

export function inspectTypedArray<Name extends NumericTypedArrayName>(
  value: unknown,
  allowed: readonly Name[],
): AdmittedTypedArray<Name> | null {
  const tag = typedArrayTag(value);
  if (!tag || !(allowed as readonly string[]).includes(tag)) return null;
  const buffer: unknown = typedBufferGetter.call(value);
  if (!isFixedArrayBuffer(buffer)) return null;
  const byteOffset = typedByteOffsetGetter.call(value) as number;
  const byteLength = typedByteLengthGetter.call(value) as number;
  const length = typedLengthGetter.call(value) as number;
  return { tag: tag as Name, buffer, byteOffset, byteLength, length, view: value as NumericTypedArrayFor<Name> };
}

/**
 * Intrinsic length of an attached view of exactly `kind` over a fixed-length ordinary ArrayBuffer,
 * or undefined. Reads only cached intrinsic getters, so it never invokes caller code or allocates.
 */
export function checkedTypedArrayLength(value: unknown, kind: NumericTypedArrayName): number | undefined {
  // The tag getter answers undefined (never throws) for any non-view receiver, so the buffer and
  // length getters below only ever see a genuine view.
  if (typedTagGetter.call(value) !== kind) return undefined;
  if (!isFixedArrayBuffer(typedBufferGetter.call(value))) return undefined;
  return typedLengthGetter.call(value) as number;
}

export function viewTypedArray<Name extends NumericTypedArrayName>(
  admitted: AdmittedTypedArray<Name>,
): NumericTypedArrayFor<Name> {
  const Typed = constructors[admitted.tag] as unknown as new (buffer: ArrayBuffer, byteOffset: number, length: number) => NumericTypedArrayFor<Name>;
  return new Typed(admitted.buffer, admitted.byteOffset, admitted.length);
}

export function copyTypedArray<Name extends NumericTypedArrayName>(
  admitted: AdmittedTypedArray<Name>,
): NumericTypedArrayFor<Name> {
  const bytes = new Uint8Array(admitted.byteLength);
  bytes.set(new Uint8Array(admitted.buffer, admitted.byteOffset, admitted.byteLength));
  const Typed = constructors[admitted.tag] as unknown as new (buffer: ArrayBuffer) => NumericTypedArrayFor<Name>;
  return new Typed(bytes.buffer);
}
