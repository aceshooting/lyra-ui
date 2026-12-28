import { openAncestorHooks } from './open-overlay-ancestors.js';
import {
  createEntry,
  hostEntries,
  openEntry,
  type OverlayStackActivationOptions,
  type PassiveOverlayHandle,
} from './overlay-stack-core.js';

export type { PassiveOverlayHandle } from './overlay-stack-core.js';

/**
 * Adds a popup whose panel can never hold the focus to the document's overlay stack: an inert or
 * text-only tooltip or preview. It takes part in stacking and Escape order like every other overlay,
 * without the code that moves, traps and returns the focus, and leaves presses and the focus to the
 * overlay below it. A panel with a focusable element needs `activateNonmodalOverlay()`.
 */
export function activatePassiveOverlay(
  options: Pick<OverlayStackActivationOptions, 'host' | 'panel' | 'onEscape' | 'beforeInitialFocus' | 'orderReservation'>,
): PassiveOverlayHandle {
  const { host } = options;
  hostEntries.get(host)?.handle.deactivate({ restoreFocus: false });
  const entry = createEntry(
    { ...options, modal: false, trapFocus: false, passesPress: true, ...openAncestorHooks(host) }, host.ownerDocument, null,
  );
  openEntry(entry);
  return entry.handle;
}
