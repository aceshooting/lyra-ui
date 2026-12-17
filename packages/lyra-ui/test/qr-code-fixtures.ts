import { waitUntil } from '@open-wc/testing';
import { LyraQrCode } from '../src/components/lr-qr-code.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export function visibilityGate(el: LyraQrCode): { current: boolean; visible: boolean; known: boolean } {
  return (el as unknown as { visibility: { current: boolean; visible: boolean; known: boolean } }).visibility;
}

export function politeAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

export interface FakeModules {
  size: number;
  get(row: number, col: number): number;
}

export interface FakeQrCodeApi {
  create: (value: string, options: { errorCorrectionLevel: string }) => unknown;
}

export const RED_IMAGE_DATA =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="10" height="10"%3E%3Crect width="10" height="10" fill="%23ff0000"/%3E%3C/svg%3E';

/** A trivial 1×1-module symbol whose single dark module spans the full rendered canvas. */
export function fakeModules(dark: boolean): FakeModules {
  return { size: 1, get: () => (dark ? 1 : 0) };
}

export function mixedModules(): FakeModules {
  return {
    size: 2,
    get: (row, col) => (row === 1 && col === 1 ? 1 : 0),
  };
}

export function fakeApi(create: FakeQrCodeApi['create']): FakeQrCodeApi {
  return { create };
}

export function installFakeLoader(el: LyraQrCode, api: FakeQrCodeApi | null): void {
  (el as unknown as { loadLibrary: () => Promise<FakeQrCodeApi | null> }).loadLibrary = () => Promise.resolve(api);
}

export function restoreOwnProperty(
  target: object,
  name: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

export async function waitForPart(el: LyraQrCode, part: string): Promise<void> {
  const selector = part === 'canvas' ? 'canvas:not([hidden])' : `[part="${part}"]`;
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null);
  await el.updateComplete;
}

// A ready canvas can still be waiting for its first visibility entry. All paint fixtures use
// ordinary sizes below the allocation cap, so wait for their CSS and fixed-2x backing dimensions.
export async function waitForInitialPaint(el: LyraQrCode): Promise<void> {
  await waitForPart(el, 'canvas');
  await waitUntil(
    () => el.canvas.style.width === `${el.size}px` &&
      el.canvas.style.height === `${el.size}px` &&
      el.canvas.width === el.size * 2 && el.canvas.height === el.size * 2,
    'the QR canvas did not paint',
  );
}
