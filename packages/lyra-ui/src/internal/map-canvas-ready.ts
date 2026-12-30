type MapCanvasReadyCallback = (canvas: HTMLCanvasElement) => void;

const callbacks = new WeakMap<object, MapCanvasReadyCallback>();

/** Registers an internal synchronous handoff for composites that delegate a landmark to a map. */
export function setMapCanvasReadyCallback(
  map: object,
  callback: MapCanvasReadyCallback | null,
): void {
  if (callback) callbacks.set(map, callback);
  else callbacks.delete(map);
}

const failures = new WeakMap<object, () => boolean>();

/** Lets a composite ask whether a map failed to start, without waiting for the map to draw its error. */
export function setMapFailureReader(map: object, failed: () => boolean): void {
  failures.set(map, failed);
}

export function mapFailed(map: object): boolean {
  return failures.get(map)?.() === true;
}

/** Called immediately after MapLibre constructs its semantic canvas. */
export function notifyMapCanvasReady(map: object, canvas: HTMLCanvasElement): void {
  callbacks.get(map)?.(canvas);
}
