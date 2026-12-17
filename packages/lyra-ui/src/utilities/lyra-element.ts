/**
 * The base class every component extends: shared token styles, `emit()`, the typed
 * `addEventListener` overload, `locale`/`strings`, and the memoized `localize()` helpers.
 */
export { LyraElement } from '../internal/lyra-element.js';
export type {
  LyraEmitArgs,
  LyraEmittedEvent,
  LyraEmitOptions,
  LyraEventMap,
} from '../internal/lyra-element.js';
