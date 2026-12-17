import { expect } from '@open-wc/testing';
import type { LyraHeatmap } from '../src/components/lr-heatmap.js';
import { resolveRgb } from '../src/components/lr-heatmap.js';

export type MatrixData = Extract<LyraHeatmap["data"], { kind: "matrix" }>;

export type CalendarData = Extract<LyraHeatmap["data"], { kind: "calendar" }>;

export function setMatrixData(
  el: LyraHeatmap,
  patch: Partial<Omit<MatrixData, "kind">>
): void {
  const previous: MatrixData =
    el.data.kind === "matrix"
      ? el.data
      : { kind: "matrix", rowLabels: [], colLabels: [], values: [] };
  el.data = { ...previous, ...patch, kind: "matrix" };
}

export function setCalendarData(
  el: LyraHeatmap,
  patch: Partial<Omit<CalendarData, "kind">>
): void {
  const previous: CalendarData =
    el.data.kind === "calendar" ? el.data : { kind: "calendar", days: [] };
  el.data = { ...previous, ...patch, kind: "calendar" };
}

export function calendarData(el: LyraHeatmap): CalendarData {
  if (el.data.kind !== "calendar")
    throw new Error("Expected calendar heatmap data");
  return el.data;
}

export async function settleLayout(): Promise<void> {
  // ResizeObserver notifications run after animation-frame callbacks in some engines. Four
  // frames cover the notification -> scheduled draw -> layout/observer feedback cycle without
  // guessing at a wall-clock delay.
  for (let frame = 0; frame < 4; frame++) {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
  }
}

/** Scans a CSS-px rectangle of `ctx` for any pixel whose [r,g,b] satisfies `match` — used by the
 *  focus-ring fast-path repaint tests below, where pinning an exact sub-pixel stroke coordinate
 *  would be brittle against anti-aliasing, but "this color appears somewhere in the cell" is a
 *  robust, meaningful assertion that the ring was actually stroked. */
export function findPixel(
  ctx: CanvasRenderingContext2D,
  cssX: number,
  cssY: number,
  cssW: number,
  cssH: number,
  match: (r: number, g: number, b: number) => boolean
): boolean {
  const dpr = window.devicePixelRatio || 1;
  const img = ctx.getImageData(
    Math.round(cssX * dpr),
    Math.round(cssY * dpr),
    Math.max(1, Math.round(cssW * dpr)),
    Math.max(1, Math.round(cssH * dpr))
  );
  for (let i = 0; i < img.data.length; i += 4) {
    if (match(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!)) return true;
  }
  return false;
}

/** Resolves one of the component's canvas color tokens to its `[r, g, b]` channels, exactly the
 *  way `heatmap.class.ts` does it: canvas cannot consume `var()`, so the component reads the custom
 *  property off the host with `getComputedStyle()` and normalizes it through `resolveRgb()` before
 *  assigning it to `fillStyle`/`strokeStyle`. Pixel assertions below resolve the SAME token through
 *  the SAME path instead of restating a literal hex — the palette is generated
 *  (`scripts/generate-palette.mjs`), so any legitimate regeneration moves these values, and a
 *  hardcoded copy would be asserting the palette rather than the component. Reading from `el`
 *  (not `document.documentElement`) keeps the lookup in the same shadow scope the component uses,
 *  so a per-instance `style="--lr-heatmap-*"` override resolves identically here. */
export function resolveTokenRgb(
  el: HTMLElement,
  token: string
): [number, number, number] {
  const style = getComputedStyle(el);
  const privateDefault = token.startsWith("--lr-")
    ? `--_${token.slice(2)}`
    : "";
  const declared =
    style.getPropertyValue(token).trim() ||
    (privateDefault ? style.getPropertyValue(privateDefault).trim() : "");
  // Guard the silent-failure mode: an unresolvable/typo'd token would make `resolveRgb()` return
  // its fallback, quietly turning every comparison below into an assertion about an arbitrary color.
  expect(declared, `${token} should resolve to a real color`).to.not.equal("");
  const [r, g, b] = resolveRgb(declared, "#000000");
  return [r, g, b];
}

/** The `[r, g, b]` triple of a single CSS-px pixel, as plain numbers (never a DOM node or a typed
 *  array, so a failure renders a readable chai diff instead of hanging the file). */
export function pixelRgb(
  ctx: CanvasRenderingContext2D,
  cssX: number,
  cssY: number
): [number, number, number] {
  const dpr = window.devicePixelRatio || 1;
  const data = ctx.getImageData(
    Math.round(cssX * dpr),
    Math.round(cssY * dpr),
    1,
    1
  ).data;
  return [data[0]!, data[1]!, data[2]!];
}

/** Like `expect(actual).to.deep.equal(expected)` for an [r, g, b] triple, but tolerant of a
 *  +/-1-per-channel difference -- needed only for a token declared with alpha (e.g.
 *  `--lr-heatmap-no-data-fill`'s `rgb(128 128 128 / 25%)`): `resolveTokenRgb()` reads the
 *  CSS-declared channels directly, ignoring alpha, while `pixelRgb()` reads back whatever the
 *  canvas engine actually painted, which for a low-alpha fill involves premultiplied-alpha
 *  rounding that can legitimately differ by one unit between browser engines. */
export function expectCloseRgb(
  actual: [number, number, number],
  expected: [number, number, number]
): void {
  for (let channel = 0; channel < 3; channel++) {
    expect(actual[channel], `channel ${channel}`).to.be.closeTo(
      expected[channel]!,
      1
    );
  }
}
