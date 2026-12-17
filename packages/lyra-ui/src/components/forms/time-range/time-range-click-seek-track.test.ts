import { stubTimeRangePointerGeometry } from '../../../../test/contracts/time-range-pointer.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-time-range.js';
import type { LyraTimeRange } from '../../lr-time-range.js';

/** Zero-width layout rect: valueAtPointer()'s division must fall back to ratio 0, never NaN. */
function stubZeroWidthTrack(base: HTMLElement): void {
  base.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

describe("click-to-seek on the track", () => {
  /** Pins `[part="base"]` to a 200px-wide box at x=0 and neutralizes pointer capture, exactly as
   *  the drag tests above do, so a pointerdown's clientX maps to a known ratio. */
  function pinTrack(el: LyraTimeRange): HTMLElement {
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const handles = ["handle-start", "handle-end"].map(
      (part) => el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement
    );
    stubTimeRangePointerGeometry(base, ...handles);
    return base;
  }

  const seek = (el: LyraTimeRange, clientX: number, pointerId = 1) => {
    pinTrack(el);
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    track.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId,
        clientX,
      })
    );
  };

  it("jumps the nearer handle to a click on the track and keeps the gesture draggable", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    seek(el, 20); // 10% of a 200px track -> value 10, far nearer `start` (40) than `end` (60)
    expect(el.start).to.equal(10);
    expect(el.end).to.equal(60);
    // The same pointer id continues as a real drag, exactly as if the handle had been grabbed.
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 60 })
    );
    expect(el.start).to.equal(30);
  });

  it('breaks a tie between equidistant handles toward the handle that can actually travel toward the click', async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="30"
        end="70"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    // value 50 is exactly as far from start (30) as from end (70).
    seek(el, 100);
    expect(el.end, "the tie goes to end since 50 is not less than start").to.equal(
      50
    );
    expect(el.start).to.equal(30);
  });

  it("picks the end handle when the click lands nearer to it", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    seek(el, 180); // value 90
    expect(el.end).to.equal(90);
    expect(el.start).to.equal(40);
  });

  it("breaks a tied nearest-handle distance toward the end handle, matching lr-slider's tie rule", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="50"
        end="50"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    // Both handles rest on the same value (50), and the click lands exactly there too, so the
    // distance to each handle is tied (0). The tie-break picks 'end' whenever the target is not
    // strictly less than 'start' -- see nearestHandle()'s own doc comment.
    seek(el, 100); // 50% of a 200px track -> value 50
    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(active?.getAttribute("part")).to.equal("handle-end");
  });

  it('breaks a tied nearest-handle distance toward the start handle when the click lands to its left', async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="50"
        end="50"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    // Same co-located tie as the "toward the end handle" test above, but the click this time lands
    // strictly LEFT of the shared value -- the other arm of nearestHandle()'s `target < start ?
    // 'start' : 'end'` tie-break ternary, which the "target === start" case above cannot reach
    // since a tied target that is not strictly less than start always falls through to 'end'.
    seek(el, 60); // 30% of a 200px track -> value 30, tied between the two co-located handles
    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(active?.getAttribute("part")).to.equal("handle-start");
    expect(el.start).to.equal(30);
    expect(el.end).to.equal(50);
  });

  it("moves focus to the handle it jumped, so arrow keys continue the same gesture", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    seek(el, 20);
    const startHandle = el.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;
    expect(el.shadowRoot!.activeElement === startHandle).to.equal(true);
    startHandle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    expect(el.start).to.equal(11);
  });

  it("emits lr-input during the seek and one lr-change when the pointer is released", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-input", () => inputs++);
    el.addEventListener("lr-change", () => changes++);
    seek(el, 20);
    expect(inputs).to.equal(1);
    expect(changes).to.equal(0);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(changes).to.equal(1);
  });

  it('mirrors the seek ratio under dir="rtl"', async () => {
    const el = (await fixture(
      html`<lr-time-range
        dir="rtl"
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    // Physical x=180 on a 200px track under RTL: raw 0.9 mirrors to ratio 0.1 -> value 10.
    seek(el, 180);
    expect(el.start).to.equal(10);
    expect(el.end).to.equal(60);
  });

  it("ignores a track click while disabled", async () => {
    const el = (await fixture(
      html`<lr-time-range
        disabled
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    seek(el, 20);
    expect(el.start).to.equal(40);
    expect(el.end).to.equal(60);
  });

  it('ignores a track click when the track has collapsed to zero width', async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const track = el.shadowRoot!.querySelector(
      '[part="track"]'
    ) as HTMLElement;
    stubZeroWidthTrack(base);
    track.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 1,
        clientX: 20,
      })
    );
    expect(el.start).to.equal(40);
    expect(el.end).to.equal(60);
  });

  it("does not mark the gesture changed when a track click lands exactly on the nearer handle's current value", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-input", () => inputs++);
    el.addEventListener("lr-change", () => changes++);
    seek(el, 80); // 40% of a 200px track -> value 40, exactly the current start
    expect(el.start).to.equal(40);
    expect(
      inputs,
      "setValue() returned false, so no move was recorded"
    ).to.equal(0);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(
      changes,
      "an unchanged gesture commits nothing on release"
    ).to.equal(0);
  });

  it("unset-regression: a pointerdown that starts on a handle is still a plain handle drag", async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    const base = pinTrack(el);
    const endHandle = el.shadowRoot!.querySelector(
      '[part="handle-end"]'
    ) as HTMLElement;
    let inputs = 0;
    el.addEventListener("lr-input", () => inputs++);
    // clientX=20 is nowhere near `end`; if the base handler also ran it would drag `start` (or
    // snap `end` to 10) instead of leaving both handles put until the pointer actually moves.
    endHandle.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 3,
        clientX: 20,
      })
    );
    expect(el.start).to.equal(40);
    expect(el.end).to.equal(60);
    expect(inputs).to.equal(0);
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 3, clientX: 140 })
    );
    expect(el.end).to.equal(70);
    expect(base.getBoundingClientRect().width).to.equal(200);
  });

  it('refuses a track click that would start a second drag from a different window while one is already active', async () => {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="40"
        end="60"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    const base = pinTrack(el);
    const startHandle = el.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;

    // A first drag begins normally, from the real window -- beginDrag() records `this.dragWindow`
    // from it.
    startHandle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: 40 })
    );

    // beginDrag()'s cross-window guard (`!firstDrag && this.dragWindow !== dragWindow`) exists to
    // refuse a second concurrent drag arriving from a different window than the one already
    // tracked. In real usage that can only happen after an iframe adoption, but adoptedCallback()
    // itself always clears `this.drags` first (see its own doc comment) -- so with a real adoption
    // `firstDrag` is back to `true` by the time any new pointerdown arrives, and the guard never
    // actually engages. Forcing `[part="base"]`'s reported owner window to differ, without an actual
    // adoption in between, is the only way to exercise this belt-and-suspenders check directly.
    const fakeWindow = {} as unknown as Window;
    Object.defineProperty(base, "ownerDocument", {
      configurable: true,
      get: () => ({ defaultView: fakeWindow }),
    });

    let inputs = 0;
    el.addEventListener("lr-input", () => inputs++);
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    track.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 2,
        clientX: 100,
      })
    );

    // onBasePointerDown's own `if (!drag) return;` must refuse the click just as beginDrag() does
    // internally -- neither handle moves and nothing is emitted for the rejected second pointer.
    expect(el.start).to.equal(40);
    expect(el.end).to.equal(60);
    expect(inputs).to.equal(0);

    // The first (real-window) drag is completely unaffected by the refused second one.
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
    );
    expect(el.start).to.equal(50);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  });
});
