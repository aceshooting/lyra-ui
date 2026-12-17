import { waitUntil } from '@open-wc/testing';
import { LyraPopover } from '../src/components/overlays/overlay/popover.class.js';
import type { LyraTooltip } from '../src/components/overlays/overlay/tooltip.class.js';

export type PositionedOverlay = LyraPopover | LyraTooltip;

export const positionedPopup = (el: PositionedOverlay): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

export const hasFinitePosition = (popup: HTMLElement): boolean =>
  popup.style.left !== ''
  && popup.style.top !== ''
  && Number.isFinite(Number.parseFloat(popup.style.left))
  && Number.isFinite(Number.parseFloat(popup.style.top));

export async function waitForOverlayPosition(
  el: PositionedOverlay,
  predicate: (popup: HTMLElement) => boolean = () => true,
): Promise<void> {
  await el.updateComplete;
  const popup = positionedPopup(el);
  await waitUntil(
    () => !popup.hasAttribute('data-hidden') && hasFinitePosition(popup) && predicate(popup),
    'overlay did not finish positioning',
  );
  await el.updateComplete;
}

export const composedPopoverTriggerTag = 'test-composed-popover-trigger';
