import { getActiveNativeModal, getNativeModalMountTarget } from './native-modal-context.js';
import { nativePopoverSupported } from './native-popover.js';
import { tag } from './prefix.js';
import {
  TOAST_PLACEMENT,
  type LyraToastPlacement,
  type ToastRegionElement,
} from './toast-region-protocol.js';

const DEFAULT_PLACEMENT: LyraToastPlacement = 'top-end';
const regions = new WeakMap<HTMLElement, Map<LyraToastPlacement, ToastRegionElement>>();
/** Removes a modal-owned region's modal listeners without touching the region itself. */
const modalListenerDisposers = new WeakMap<ToastRegionElement, () => void>();

/**
 * Return the page-level toast region for one logical placement. This module intentionally has no
 * registration import, so class-only component modules can share region ownership without gaining
 * top-level side effects; each component's registration entry loads `<lr-toast>` when needed.
 * Regions are singleton per active native-modal context and placement, so a notification remains
 * in the interaction context that created it and never jumps browsing contexts. An unrecognized
 * placement shares the `top-end` region.
 */
export function getToastRegion<T extends ToastRegionElement = ToastRegionElement>(
  requestedPlacement: LyraToastPlacement = DEFAULT_PLACEMENT,
  ownerDocument: Document = document,
): T {
  const placement = TOAST_PLACEMENT.normalize(requestedPlacement);
  const modal = getActiveNativeModal(ownerDocument);
  // A document parsed only as far as its head, or one built without a body, still has a root; the
  // DOM typings declare neither nullable.
  const parent: HTMLElement | null = modal
    ? getNativeModalMountTarget(modal)
    : ownerDocument.body ?? ownerDocument.documentElement;
  if (!parent) throw new TypeError('A toast region needs a document element to mount into.');
  let documentRegions = regions.get(parent);
  if (!documentRegions) {
    documentRegions = new Map();
    regions.set(parent, documentRegions);
  }
  let region = documentRegions.get(placement);
  if (!region || !region.isConnected || region.ownerDocument !== ownerDocument) {
    // A replaced modal region no longer needs its modal listeners; only the new one is discarded
    // when the modal closes.
    if (region) {
      modalListenerDisposers.get(region)?.();
      modalListenerDisposers.delete(region);
    }
    region = ownerDocument.createElement(tag('toast')) as ToastRegionElement;
    region.placement = placement;
    if (nativePopoverSupported() && typeof region.showPopover === 'function') region.popover = 'manual';
    parent.appendChild(region);
    if (modal) {
      // A native modal leaves body content platform-inert, so this region lives inside it.
      const ownedRegion = region;
      const regionsForParent = documentRegions;
      const detach = (): void => {
        modal.removeEventListener('close', onClose);
        modal.removeEventListener('beforetoggle', beforeToggle);
      };
      const discard = (): void => {
        detach();
        modalListenerDisposers.delete(ownedRegion);
        ownedRegion.remove();
        if (regionsForParent.get(placement) === ownedRegion) regionsForParent.delete(placement);
      };
      const onClose = (): void => {
        if (!modal.open) discard();
      };
      const beforeToggle = (event: Event): void => {
        if ((event as ToggleEvent).newState === 'closed') discard();
      };
      // beforetoggle closes ownership synchronously, so close-and-reopen in one task cannot
      // accidentally admit fresh notifications into the previous modal session's region.
      modal.addEventListener('beforetoggle', beforeToggle);
      modal.addEventListener('close', onClose);
      modalListenerDisposers.set(ownedRegion, detach);
    }
    documentRegions.set(placement, region);
  }
  // Top-layer order is show order: re-showing lifts the region above modals opened since.
  if (region.popover === 'manual' && !region.matches(':focus-within')) {
    try {
      if (region.matches(':popover-open')) region.hidePopover();
      region.showPopover();
    } catch {
      // A document that cannot promote it (no longer fully active, say) keeps the region as the
      // fixed in-flow layer it already is rather than failing the notification.
    }
  }
  return region as T;
}
