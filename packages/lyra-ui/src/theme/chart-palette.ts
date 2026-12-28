import { resolveCanvasColor } from '../internal/canvas-color.js';
import { flattenedParentElement } from '../internal/composed-tree.js';
import { finiteRange } from '../internal/numbers.js';
import { LYRA_CHART_PALETTES } from './options/charts.js';
import type { LyraChartPalette, LyraChartPaletteMode, LyraChartPaletteName, LyraChartScale } from './options/charts.js';

export interface LyraChartPaletteOptions {
  /** Explicit resolved mode, including when rendering without a document. */
  readonly mode: LyraChartPaletteMode;
  /** Palette used only for tokens absent or invalid in the supplied scope. */
  readonly palette?: LyraChartPaletteName | undefined;
}

/**
 * Reads the same live chart tokens used by SVG and resolves them for canvas as well.
 * Pass null for deterministic DOM-free palette data. No chart engine is imported.
 */
export function resolveLyraChartPalette(scope: Element | null, options: LyraChartPaletteOptions): LyraChartPalette {
  const fallback = LYRA_CHART_PALETTES[options.palette ?? 'lyra'][options.mode];
  const style = scope?.ownerDocument.defaultView?.getComputedStyle(scope);
  if (!scope || !style) return fallback;
  const view = scope.ownerDocument.defaultView!;
  const forced = Boolean(view.matchMedia?.('(forced-colors: active)').matches);
  const resolve = (kind: 'categorical' | 'sequential' | 'diverging') => fallback[kind].map((color, index) => {
    const suffix = kind === 'categorical' ? `${index + 1}` : `${kind}-${index + 1}`;
    const input = style.getPropertyValue(`--lr-theme-color-chart-${suffix}`).trim();
    const output = style.getPropertyValue(`--lr-color-chart-${suffix}`).trim();
    // Forced colors exist only in the output.
    const value = input && (!output || (output !== input && !forced && inputIsNearer(scope, suffix, input, output))) ? input : output;
    return value ? resolveCanvasColor(scope, value, color) : color;
  });
  return Object.freeze({
    categorical: Object.freeze(resolve('categorical')),
    sequential: freezeScale(resolve('sequential')),
    diverging: freezeScale(resolve('diverging')),
  });
}

/**
 * Whether the theme input was set on a closer element than the output. The output then still holds the
 * color of an ancestor, for example of :root in theme.css.
 */
function inputIsNearer(scope: Element, suffix: string, input: string, output: string): boolean {
  const view = scope.ownerDocument.defaultView!;
  for (let node = flattenedParentElement(scope); node; node = flattenedParentElement(node)) {
    const style = view.getComputedStyle(node);
    if (style.getPropertyValue(`--lr-color-chart-${suffix}`).trim() !== output) return false;
    if (style.getPropertyValue(`--lr-theme-color-chart-${suffix}`).trim() !== input) return true;
  }
  return false;
}

function freezeScale(colors: readonly string[]): LyraChartScale {
  return Object.freeze([colors[0]!, colors[1]!, colors[2]!]);
}

const CONCRETE_RGB = /^(?:#([\da-f]{2})([\da-f]{2})([\da-f]{2})|rgb\((\d+)(, | )(\d+)\5(\d+)\))$/i;

function rgbChannels(color: string): number[] | undefined {
  const match = CONCRETE_RGB.exec(color);
  if (!match) return undefined;
  if (match[1]) return [1, 2, 3].map(index => Number.parseInt(match[index]!, 16));
  const channels = [4, 6, 7].map(index => Number(match[index]!));
  return channels.every(channel => channel <= 255) ? channels : undefined;
}

/**
 * Samples a three-stop scale at 0..1 using sRGB interpolation; 0.5 is the exact middle stop.
 * Supply the same result to canvas paint and SVG fill/stroke. Non-finite positions use zero.
 * Six-digit hex and plain `rgb()` stops (every built-in palette and every resolved palette)
 * interpolate without touching the DOM; any other stop resolves through a live `scope`, and with no
 * DOM returns the nearest stop. Domain normalization and a diverging midpoint belong to the caller.
 */
export function sampleLyraChartScale(scope: Element | null, scale: LyraChartScale, position: number): string {
  const t = finiteRange(position, 0, 0, 1) * 2;
  if (t === 0 || t === 1 || t === 2) {
    const stop = scale[t]!;
    return !scope || rgbChannels(stop) ? stop : resolveCanvasColor(scope, stop, stop);
  }
  const index = Math.floor(t);
  const fraction = t - index;
  const low = scale[index]!;
  const high = scale[index + 1]!;
  const from = rgbChannels(low);
  const to = rgbChannels(high);
  if (from && to) return `rgb(${from.map((start, channel) => Math.round(start + (to[channel]! - start) * fraction)).join(', ')})`;
  const nearest = fraction <= 0.5 ? low : high;
  return scope ? resolveCanvasColor(scope, `color-mix(in srgb, ${low} ${(1 - fraction) * 100}%, ${high})`, nearest) : nearest;
}
