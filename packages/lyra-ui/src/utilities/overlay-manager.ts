/**
 * `activateOverlay()` — the per-document topmost-overlay stack that coordinates
 * Escape handling, light dismiss and focus return across every overlay in the library.
 * All components and utilities in a document must resolve to one application-owned package
 * runtime, including lazy chunks. Equal package versions do not make separate copies coordinate.
 */
export { activateOverlay, suspendLyraModalsFor } from '../internal/overlay-manager.js';
export type {
  OverlayActivationOptions,
  OverlayDeactivateOptions,
  OverlayHandle,
  OverlayRestoreFocusTarget,
} from '../internal/overlay-manager.js';
