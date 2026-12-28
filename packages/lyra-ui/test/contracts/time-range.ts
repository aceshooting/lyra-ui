import { expect, fixture, html } from '@open-wc/testing';
import { nothing } from 'lit';
import type { LyraTimeRange } from '../../src/components/lr-time-range.js';

export const PRESETS = [
  { label: 'Last 7 days', start: 0, end: 7 },
  { label: 'Last 30 days', start: 0, end: 30 },
  { label: 'Last 90 days', start: 0, end: 90 },
];

export function timeRangeFixture(step?: number): Promise<LyraTimeRange> {
  return fixture<LyraTimeRange>(html`
    <lr-time-range min="0" max="100" start="20" end="80" step=${step ?? nothing}></lr-time-range>
  `);
}

/** Synthetic drags use a 200px track and cannot capture a real pointer. */
export function stubTimeRangePointerGeometry(base: HTMLElement, ...handles: HTMLElement[]): void {
  for (const handle of handles) handle.setPointerCapture = () => {};
  base.querySelector('[part="track"]')!.getBoundingClientRect = () => new DOMRect(0, 0, 200, 0);
}

export function stubZeroWidthTrack(base: HTMLElement): void {
  base.querySelector('[part="track"]')!.getBoundingClientRect = () => new DOMRect();
}

export function beginChangedStartDrag(el: LyraTimeRange, pointerId: number): void {
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const start = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
  stubTimeRangePointerGeometry(base, start);
  start.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId, clientX: 40 }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 100 }));
  expect(el.start).to.equal(50);
}
