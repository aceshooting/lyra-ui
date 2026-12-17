import type { LyraSlider } from '../src/components/lr-slider.js';

export function mockTrackWidth(el: LyraSlider, width: number): void {
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  track.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: width,
      bottom: 0,
      width,
      height: 0,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);
}

export function mockTrackHeight(el: LyraSlider, height: number): void {
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  track.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 0,
      bottom: height,
      width: 0,
      height,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);
}

export function handles(el: LyraSlider): HTMLElement[] {
  return Array.from(
    el.shadowRoot!.querySelectorAll('[part~="thumb"]')
  ) as HTMLElement[];
}

export function stubPointerCapture(el: LyraSlider): void {
  for (const handle of handles(el)) handle.setPointerCapture = () => {};
}
