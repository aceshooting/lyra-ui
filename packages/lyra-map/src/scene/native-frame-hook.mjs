/** Dormant native-frame hook slot; populated lazily on first completion demand. */
let hooks;

export function attachNativeFrameHooks(next) {
  if (!hooks) hooks = Object.freeze({ ...next });
}

export function nativeFrameHooks() {
  return hooks;
}
