// Node's own Event, EventTarget, AbortSignal and navigator are replaced too: jsdom rejects foreign
// events and signals, and the shim detects jsdom from its navigator.
const REPLACED = new Set(['window', 'self', 'document', 'navigator', 'location', 'Event', 'EventTarget', 'CustomEvent', 'MessageEvent', 'DOMException', 'AbortController', 'AbortSignal']);

/** Expose the globals of a DOM test environment; returns the list that collects its later errors. */
export function exposeDomGlobals(window) {
  for (const key of Object.getOwnPropertyNames(window)) {
    if (key in globalThis && !REPLACED.has(key)) continue;
    Object.defineProperty(globalThis, key, { configurable: true, enumerable: false, get: () => window[key] });
  }
  const errors = [];
  window.addEventListener('error', (event) => errors.push(event.error ?? event.message));
  process.on('unhandledRejection', (error) => errors.push(error));
  return errors;
}
