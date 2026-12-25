/**
 * Brand checks that hold for values from any realm. A frame's `fetch()`, file reads and abort
 * signals produce objects whose prototypes belong to that frame, so `instanceof` against this
 * realm's constructors refuses them although they carry the same internal slots.
 */
const typedArrayTag = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype) as object, Symbol.toStringTag)!.get!;
const typedArrayLength = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype) as object, 'byteLength')!.get!;
const arrayBufferLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!;
const abortSignalAborted = typeof AbortSignal === 'function' ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')!.get! : () => false;

/** True for a `Uint8Array` created in any realm. */
export function isUint8Array(value: unknown): value is Uint8Array {
  return ArrayBuffer.isView(value) && Reflect.apply(typedArrayTag, value, []) === 'Uint8Array';
}

/** Intrinsic byte length of a brand-checked `Uint8Array`, bypassing own property overrides. */
export function uint8ArrayByteLength(bytes: Uint8Array): number {
  return Reflect.apply(typedArrayLength, bytes, []) as number;
}

/** True for a non-shared `ArrayBuffer` created in any realm. */
export function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try { Reflect.apply(arrayBufferLength, value, []); return true; }
  catch { return false; }
}

/** True for an `AbortSignal` created in any realm; platform brand checks do not depend on the realm. */
export function isAbortSignal(value: unknown): value is AbortSignal {
  if (!value || typeof value !== 'object' || typeof AbortSignal !== 'function') return false;
  try { Reflect.apply(abortSignalAborted, value, []); return true; }
  catch { return false; }
}

/** Native `AbortSignal.prototype.aborted` read without invoking caller-defined properties. */
export function isSignalAborted(signal: AbortSignal | undefined): boolean {
  if (!signal) return false;
  return Boolean(Reflect.apply(abortSignalAborted, signal, []));
}
