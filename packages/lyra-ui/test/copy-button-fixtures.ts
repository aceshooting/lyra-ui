import { aTimeout, waitUntil } from '@open-wc/testing';
import type { LyraCopyButton } from '../src/components/lr-copy-button.js';

/** The clipboard write is awaited before any feedback state is applied, so a click needs one
 *  macrotask (which drains every pending microtask first) plus the Lit update it schedules.
 *
 *  A status change also opens the internal lr-tooltip, whose popup fades in through a WAAPI
 *  animation (tooltip.class.ts's settleTransition()) rather than settling synchronously. Left
 *  alone, a caller asserting accessibility right after settle() samples the DOM mid-fade: axe's
 *  color-contrast check factors in the popup's current (transitional) opacity, so a
 *  partially-shown popup blends its text and background toward each other and reports a false
 *  "serious" violation -- exactly what intermittently failed WebKit's full-engine shard. Finishing
 *  the animation outright (rather than awaiting it) matches the idiom overlay.test.ts already uses
 *  for this same kind of popup animation. */
export const settle = async (el: LyraCopyButton): Promise<void> => {
  await aTimeout(0);
  await el.updateComplete;
  const popup = tooltip(el).shadowRoot?.querySelector('[part~="popup"]');
  popup?.getAnimations().forEach((animation) => animation.finish());
  await el.updateComplete;
};

export const baseButton = (el: LyraCopyButton): HTMLButtonElement =>
  el.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement;

/** The node that actually PAINTS. `[part~="base"]` is the composed `<lr-icon-button>` host, which
 *  owns the part names, the accessible name and the activation API; the colour, the disabled
 *  dimming and the focus ring all live on the native control inside it. */
export const paintedControl = (el: LyraCopyButton): HTMLElement =>
  baseButton(el).shadowRoot!.querySelector('[part~="button"]') as HTMLElement;

/** The composed control eases its colour over --lr-transition-fast, so a synchronous read right
 *  after the outcome lands catches an intermediate blend rather than the target. Poll for the
 *  exact value instead of asserting once. */
export const waitForControlColor = async (el: LyraCopyButton, expected: string): Promise<void> => {
  await waitUntil(
    () => getComputedStyle(paintedControl(el)).color === expected,
    `the composed control settles on ${expected}`,
  );
};

export const feedbackText = (el: LyraCopyButton): string =>
  (el.shadowRoot!.querySelector('[part="feedback"]') as HTMLElement).textContent!.trim();

export type TooltipElement = HTMLElement & {
  disabled: boolean;
  hoist: boolean;
  open: boolean;
  placement: string;
  positioningStrategy: string;
  trigger: string;
  updateComplete: Promise<unknown>;
  show(): Promise<void>;
  hide(): Promise<void>;
};

export const tooltip = (el: LyraCopyButton): TooltipElement => el.shadowRoot!.querySelector('lr-tooltip') as TooltipElement;

export const partTokens = (el: Element): string[] => (el.getAttribute('part') ?? '').split(/\s+/).filter(Boolean);
