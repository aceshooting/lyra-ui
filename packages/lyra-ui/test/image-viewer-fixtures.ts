import { waitUntil } from '@open-wc/testing';
import type { LyraImageViewer } from '../src/components/lr-image-viewer.js';

export const PNG_SRC = "https://example.test/photo.png";

/** A real 1x1 PNG, for the tests that must keep the loaded frame's DOM alive across an `await`.
 *
 *  `PNG_SRC` never resolves, so its `<img>` eventually fires `error`, `loadState` flips to
 *  `'error'`, and `renderBody()` swaps the whole `lr-pan-zoom` subtree -- highlight layer
 *  included -- for `[part='error']`. That teardown is correct behaviour, but it lands at an
 *  unpredictable point (a DNS failure, so its timing tracks the runner's network, not the test),
 *  and once a highlight box is detached `getComputedStyle(box).backgroundColor` reads `''` rather
 *  than throwing. A data URI actually loads, so the frame is never torn down mid-test. */
export const LOADABLE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export function primaryPointerEvent(
  type: string,
  init: PointerEventInit
): PointerEvent {
  return new PointerEvent(type, { button: 0, isPrimary: true, ...init });
}

/** Waits for the viewer's `<img>` to be committed before faking its intrinsic size.
 *
 *  The wait is the point: callers that fixture a *wrapper* element only get `elementUpdated()` on
 *  that wrapper, which for a plain `<div>` resolves on a bare `nextFrame()` and never awaits the
 *  nested viewer's own first Lit update. Reading `querySelector('img')` straight out of the shadow
 *  root therefore assumed a render that had not been awaited, and on CI's contended runner it came
 *  back `null` -- surfacing as a bare "TypeError: Object.defineProperty called on non-object"
 *  attributed to whichever test was running, rather than anything about that test's subject.
 *  Polling here removes the assumption for every call site instead of per-test ordering fixes. */
export async function stubImageLoad(
  el: LyraImageViewer,
  width = 800,
  height = 600
): Promise<void> {
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector("img") !== null,
    "the image viewer never committed an <img> to stub"
  );
  const img = el.shadowRoot!.querySelector("img") as HTMLImageElement;
  Object.defineProperty(img, "naturalWidth", {
    value: width,
    configurable: true,
  });
  Object.defineProperty(img, "naturalHeight", {
    value: height,
    configurable: true,
  });
  img.dispatchEvent(new Event("load"));
}

// Positions the wrapper's bounding box deterministically -- a real image never actually loads in
// this test environment (see stubImageLoad above), so layout-derived dimensions can't be relied on.
export function stubWrapperRect(
  el: LyraImageViewer,
  width = 200,
  height = 100
): HTMLElement {
  const wrapper = el.shadowRoot!.querySelector(
    '[part="image-wrapper"]'
  ) as HTMLElement;
  wrapper.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);
  wrapper.setPointerCapture = () => {}; // real setPointerCapture throws for a synthetic pointerId in tests
  return wrapper;
}
