import { expect, waitUntil } from '@open-wc/testing';
import { contrastRatio, toRgba } from './color-contrast.js';
import { hoverUntilMatched, sendMouse } from './wtr-mouse.js';

export type Rgb = [number, number, number];
export type ColorScheme = 'light' | 'dark';
export type PointerPhase = 'rest' | 'hover' | 'press';

export interface TextContrastTarget {
  readonly label: string;
  readonly node: Element;
}

export interface TextContrastMeasurement {
  readonly label: string;
  readonly ratio: number;
  readonly fg: string;
  readonly bg: string;
}

export interface PointerContrastResult {
  readonly phase: PointerPhase;
  readonly measurements: readonly TextContrastMeasurement[];
}

export interface ProbePointerContrastOptions {
  readonly surface: HTMLElement;
  readonly hoverTarget?: HTMLElement;
  readonly backdrop: Rgb;
  readonly targets: readonly TextContrastTarget[];
  readonly context: string;
  readonly point?: (rect: DOMRect) => [number, number];
}

/** Reads an opaque RGB triple from `element`'s computed background color. */
export function opaqueBackgroundRgb(element: Element, context: string): Rgb {
  const [r, g, b, a] = toRgba(getComputedStyle(element).backgroundColor);
  expect(a, `${context}: backdrop background must be opaque`).to.equal(255);
  return [r, g, b];
}

/** Alpha-composites a CSS color string over an opaque RGB backdrop. */
export function compositeOver(foreground: string, background: Rgb): Rgb {
  const [r, g, b, a] = toRgba(foreground);
  const alpha = a / 255;
  return [
    r * alpha + background[0] * (1 - alpha),
    g * alpha + background[1] * (1 - alpha),
    b * alpha + background[2] * (1 - alpha),
  ];
}

/** Blends an element's painted color into `backdrop` using element `opacity` (0..1). */
export function blendOpacity(color: Rgb, backdrop: Rgb, opacity: number): Rgb {
  return [
    color[0] * opacity + backdrop[0] * (1 - opacity),
    color[1] * opacity + backdrop[1] * (1 - opacity),
    color[2] * opacity + backdrop[2] * (1 - opacity),
  ];
}

export function toRgbCss([r, g, b]: Rgb): string {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
}

/** Finishes active CSS transitions on `elements` so computed styles reflect settled paint. */
export function finishTransitions(...elements: readonly Element[]): void {
  for (const element of elements) {
    for (const animation of element.getAnimations()) {
      if (animation instanceof CSSTransition) animation.finish();
    }
  }
}

/**
 * Measures real rendered WCAG contrast for `targets` painted inside `surface` over an opaque
 * `backdrop`, accounting for translucent fills (`hoverFill('transparent')`) and element opacity.
 */
export function measureSurfaceTextContrast(
  surface: Element,
  backdrop: Rgb,
  targets: readonly TextContrastTarget[],
): readonly TextContrastMeasurement[] {
  finishTransitions(surface, ...targets.map((target) => target.node));
  const surfaceStyle = getComputedStyle(surface);
  const surfaceOpacity = Number(surfaceStyle.opacity);
  const surfaceRgb = compositeOver(surfaceStyle.backgroundColor, backdrop);

  return targets.map(({ label, node }) => {
    const nodeStyle = getComputedStyle(node);
    const nodeOpacity = Number(nodeStyle.opacity);
    const nodeSurface = compositeOver(nodeStyle.backgroundColor, surfaceRgb);
    const nodeTextOnSurface = compositeOver(nodeStyle.color, nodeSurface);
    const effectiveText = blendOpacity(nodeTextOnSurface, surfaceRgb, nodeOpacity);
    const paintedBg = toRgbCss(blendOpacity(nodeSurface, backdrop, surfaceOpacity));
    const paintedFg = toRgbCss(blendOpacity(effectiveText, backdrop, surfaceOpacity));
    return { label, ratio: contrastRatio(paintedFg, paintedBg), fg: paintedFg, bg: paintedBg };
  });
}

/**
 * Measures text contrast across real `rest`, `hover`, and `press` pointer states, verifying that
 * `:hover` and `:active` match and change `surface`'s painted background color.
 *
 * Callers remain responsible for `resetMouse()` before each probe and in a `finally` block.
 */
export async function probePointerContrast(
  options: ProbePointerContrastOptions,
): Promise<readonly PointerContrastResult[]> {
  const { surface, backdrop, targets, context, point } = options;
  const hoverTarget = options.hoverTarget ?? surface;

  expect(hoverTarget.matches(':hover'), `${context}/rest: unexpected hover`).to.equal(false);
  expect(hoverTarget.matches(':active'), `${context}/rest: unexpected active`).to.equal(false);
  finishTransitions(surface);
  const restBg = getComputedStyle(surface).backgroundColor;
  const rest = measureSurfaceTextContrast(surface, backdrop, targets);

  await hoverUntilMatched(
    hoverTarget,
    `${context}: target did not match :hover`,
    point,
  );
  await waitUntil(() => {
    finishTransitions(surface);
    return getComputedStyle(surface).backgroundColor !== restBg;
  }, `${context}: hover did not change surface background`);
  const hoverBg = getComputedStyle(surface).backgroundColor;
  const hover = measureSurfaceTextContrast(surface, backdrop, targets);

  await sendMouse({ type: 'down' });
  try {
    await waitUntil(() => {
      finishTransitions(surface);
      return hoverTarget.matches(':active') && getComputedStyle(surface).backgroundColor !== hoverBg;
    }, `${context}: press did not change surface background`);
    const press = measureSurfaceTextContrast(surface, backdrop, targets);
    return [
      { phase: 'rest', measurements: rest },
      { phase: 'hover', measurements: hover },
      { phase: 'press', measurements: press },
    ];
  } finally {
    await sendMouse({ type: 'up' });
  }
}
