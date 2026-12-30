import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import {
  DEFAULT_CANVAS_COLOR,
  readCanvasRgba,
  resolveCanvasColor,
  toRgbaString,
  type CanvasRgba,
} from '../../../internal/canvas-color.js';
import { contrastRatio, type Rgb } from '../../../internal/color-math.js';
import { createForcedColorPattern, forcedColorsActive } from '../../../internal/forced-color-chart.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { currentFonts } from '../../../internal/owned-observer.js';
import {
  FLAME_MIN_VISIBLE_PX,
  FLAME_ROW_HEIGHT,
  FLAME_ROW_PITCH,
  frameHorizontalBounds,
  frameRowY,
  hashFrameSeed,
  type FlameFrame,
  type FlameTree,
  type FlameZoomView,
  type LyraFlameGraphMode,
} from './flame-graph-model.js';

const MAX_CANVAS_DIMENSION = 16_384;
const MAX_CANVAS_PIXELS = 16_777_216;
const MIN_LABEL_WIDTH_PX = 28;
const LABEL_PADDING_PX = 5;
const FALLBACK_SURFACE = '#ffffff';
const FALLBACK_TEXT = '#0a0a0a';
const FALLBACK_DANGER = '#dc2626';
const FALLBACK_IMPROVEMENT = '#075985';
const FALLBACK_NEUTRAL = '#e5e5e5';
const FALLBACK_MATCH = '#d97706';

const CHART_PALETTE_TOKENS = [
  '--lr-color-chart-6',
  '--lr-color-chart-5',
  '--lr-color-chart-2',
  '--lr-color-chart-4',
  '--lr-color-chart-8',
  '--lr-color-chart-7',
  '--lr-color-chart-1',
  '--lr-color-chart-3',
] as const;

const CHART_PALETTE_FALLBACKS = [
  '#de6906',
  '#862002',
  '#315fdd',
  '#935e7c',
  '#8f81d3',
  '#503983',
  '#0e006e',
  '#4d011a',
] as const;

/** Resolved canvas palette and forced-colors patterns cached between theme changes. */
export interface ResolvedFlamePalette {
  readonly forced: boolean;
  readonly bg: string;
  readonly bgRgba: CanvasRgba;
  readonly border: string;
  readonly textDark: string;
  readonly textDarkRgb: Rgb;
  readonly textLight: string;
  readonly textLightRgb: Rgb;
  readonly focusRing: string;
  readonly hoverRing: string;
  readonly matchFill: string;
  readonly matchRgba: CanvasRgba;
  readonly dimFill: string;
  readonly dimRgba: CanvasRgba;
  readonly neutralRgba: CanvasRgba;
  readonly regressionRgba: CanvasRgba;
  readonly improvementRgba: CanvasRgba;
  readonly categorical: readonly CanvasRgba[];
  readonly labelFont: string;
  readonly forcedCanvas: string;
  readonly forcedCanvasText: string;
  readonly forcedHighlight: string;
  readonly forcedHighlightText: string;
  readonly forcedGrayText: string;
  readonly forcedRegressionPattern: CanvasPattern | string;
  readonly forcedImprovementPattern: CanvasPattern | string;
  readonly forcedAncestorPattern: CanvasPattern | string;
}

/** The pixels below one outline, in device pixels of the canvas. */
interface FlameBackdrop {
  readonly pixels: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
}

/** What a paint leaves for the next one, so that moving an outline does not paint every frame again. */
export interface FlameScene {
  /** Unset until the frames are painted. */
  stats?: LyraFlamePaintStats;
  /** The fonts of the document when the frames were painted. */
  fonts?: readonly FontFace[];
  backdrops: readonly FlameBackdrop[];
}

/** Paint inputs for one `<lr-flame-graph>` canvas redraw. */
export interface FlamePaintOptions {
  readonly host: Element;
  readonly canvas: HTMLCanvasElement;
  readonly tree: FlameTree;
  readonly view: FlameZoomView;
  readonly mode: LyraFlameGraphMode;
  readonly differential: boolean;
  readonly rtl: boolean;
  readonly cssWidth: number;
  readonly activeIndex: number | null;
  readonly hoverIndex: number | null;
  readonly canvasFocused: boolean;
  readonly palette?: ResolvedFlamePalette;
  /** The scene of the last paint while only the outlines changed, or a new one. */
  readonly scene?: FlameScene;
}

/** Measured statistics returned by `paintFlameGraph()`. */
export interface LyraFlamePaintStats {
  readonly drawnFrames: number;
  readonly culledFrames: number;
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly dpr: number;
}

function toRgb(rgba: CanvasRgba): Rgb {
  return [rgba[0], rgba[1], rgba[2]];
}

function blendOver(fg: CanvasRgba, bg: CanvasRgba): Rgb {
  const alpha = Math.max(0, Math.min(1, fg[3]));
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ];
}

function mixRgba(a: CanvasRgba, b: CanvasRgba, t: number): CanvasRgba {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
    a[3] + (b[3] - a[3]) * clamped,
  ];
}

function parseRgba(doc: Document, css: string, fallback: CanvasRgba): CanvasRgba {
  return readCanvasRgba(doc, css) ?? fallback;
}

function pickLabelColor(fill: CanvasRgba, palette: ResolvedFlamePalette): string {
  const composite = fill[3] < 1 ? blendOver(fill, palette.bgRgba) : toRgb(fill);
  const darkRatio = contrastRatio(composite, palette.textDarkRgb);
  const lightRatio = contrastRatio(composite, palette.textLightRgb);
  return darkRatio >= lightRatio ? palette.textDark : palette.textLight;
}

/** Resolves all CSS design-token colors and forced-color patterns for `host` once per theme state. */
export function resolveFlamePalette(host: Element): ResolvedFlamePalette {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const forced = forcedColorsActive(view);
  const computed = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(host) : null;

  const fontFamily = computed?.getPropertyValue('--lr-font').trim() || 'sans-serif';
  const labelFont = `11px ${fontFamily}`;

  const bg = resolveCanvasColor(host, 'var(--lr-flame-graph-bg, var(--lr-color-surface))', FALLBACK_SURFACE);
  const border = resolveCanvasColor(host, 'var(--lr-flame-graph-frame-border, var(--lr-color-surface))', bg);
  const textRaw = resolveCanvasColor(host, 'var(--lr-color-text)', FALLBACK_TEXT);
  const focusRing = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-focus-ring-color, var(--lr-focus-ring-color))',
    DEFAULT_CANVAS_COLOR,
  );
  const hoverRing = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-hover-ring-color, var(--lr-color-text))',
    FALLBACK_TEXT,
  );
  const matchFill = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-match-color, var(--lr-color-warning))',
    FALLBACK_MATCH,
  );
  const neutralFill = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-neutral-color, var(--lr-color-chart-diverging-2))',
    FALLBACK_NEUTRAL,
  );
  const regressionFill = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-regression-color, var(--lr-color-danger))',
    FALLBACK_DANGER,
  );
  const improvementFill = resolveCanvasColor(
    host,
    'var(--lr-flame-graph-improvement-color, var(--lr-color-chart-diverging-3))',
    FALLBACK_IMPROVEMENT,
  );

  const bgRgba = parseRgba(doc, bg, [255, 255, 255, 1]);
  const textDarkRgba = parseRgba(doc, textRaw, [10, 10, 10, 1]);
  const lightCandidate: CanvasRgba = [255, 255, 255, 1];
  const darkCandidate: CanvasRgba = [10, 10, 10, 1];
  const textDark = contrastRatio(toRgb(textDarkRgba), toRgb(lightCandidate)) >= 4.5 ? textRaw : '#0a0a0a';
  const textDarkRgb = textDark === textRaw ? toRgb(textDarkRgba) : toRgb(darkCandidate);
  const textLight = '#ffffff';
  const textLightRgb = toRgb(lightCandidate);

  const neutralRgba = parseRgba(doc, neutralFill, [229, 229, 229, 1]);
  const regressionRgba = parseRgba(doc, regressionFill, [220, 38, 38, 1]);
  const improvementRgba = parseRgba(doc, improvementFill, [7, 89, 133, 1]);
  const matchRgba = parseRgba(doc, matchFill, [217, 119, 6, 1]);
  const dimRgba = mixRgba(neutralRgba, bgRgba, 0.55);
  const dimFill = toRgbaString(dimRgba);

  const categorical: CanvasRgba[] = CHART_PALETTE_TOKENS.map((token, i) => {
    const resolved = resolveCanvasColor(host, `var(${token})`, CHART_PALETTE_FALLBACKS[i]!);
    return parseRgba(doc, resolved, [120, 120, 120, 1]);
  });

  const forcedCanvas = forced ? resolveCanvasColor(host, 'Canvas', FALLBACK_SURFACE) : bg;
  const forcedCanvasText = forced ? resolveCanvasColor(host, 'CanvasText', FALLBACK_TEXT) : textDark;
  const forcedHighlight = forced ? resolveCanvasColor(host, 'Highlight', DEFAULT_CANVAS_COLOR) : focusRing;
  const forcedHighlightText = forced ? resolveCanvasColor(host, 'HighlightText', FALLBACK_SURFACE) : textLight;
  const forcedGrayText = forced ? resolveCanvasColor(host, 'GrayText', '#737373') : dimFill;

  return {
    forced,
    bg: forced ? forcedCanvas : bg,
    bgRgba,
    border: forced ? forcedCanvasText : border,
    textDark,
    textDarkRgb,
    textLight,
    textLightRgb,
    focusRing: forced ? forcedHighlight : focusRing,
    hoverRing: forced ? forcedHighlight : hoverRing,
    matchFill: forced ? forcedHighlight : matchFill,
    matchRgba,
    dimFill,
    dimRgba,
    neutralRgba,
    regressionRgba,
    improvementRgba,
    categorical,
    labelFont,
    forcedCanvas,
    forcedCanvasText,
    forcedHighlight,
    forcedHighlightText,
    forcedGrayText,
    forcedRegressionPattern: forced ? createForcedColorPattern(doc, 3, forcedCanvas, forcedCanvasText) : regressionFill,
    forcedImprovementPattern: forced ? createForcedColorPattern(doc, 6, forcedCanvas, forcedCanvasText) : improvementFill,
    forcedAncestorPattern: forced ? createForcedColorPattern(doc, 1, forcedCanvas, forcedGrayText) : dimFill,
  };
}

function frameFillStyle(
  frame: FlameFrame,
  isAncestor: boolean,
  isMatched: boolean,
  hasSearch: boolean,
  differential: boolean,
  palette: ResolvedFlamePalette,
): { readonly fill: CanvasPattern | string; readonly textColor: string; readonly needsTextBackplate: boolean } {
  if (palette.forced) {
    if (isMatched) {
      return { fill: palette.forcedHighlight, textColor: palette.forcedHighlightText, needsTextBackplate: false };
    }
    if (isAncestor) {
      return { fill: palette.forcedAncestorPattern, textColor: palette.forcedCanvasText, needsTextBackplate: true };
    }
    if (differential && frame.delta !== undefined && frame.delta !== 0) {
      return {
        fill: frame.delta > 0 ? palette.forcedRegressionPattern : palette.forcedImprovementPattern,
        textColor: palette.forcedCanvasText,
        needsTextBackplate: true,
      };
    }
    return { fill: palette.forcedCanvas, textColor: palette.forcedCanvasText, needsTextBackplate: false };
  }

  if (hasSearch) {
    if (isMatched) {
      return {
        fill: palette.matchFill,
        textColor: pickLabelColor(palette.matchRgba, palette),
        needsTextBackplate: false,
      };
    }
    return {
      fill: palette.dimFill,
      textColor: pickLabelColor(palette.dimRgba, palette),
      needsTextBackplate: false,
    };
  }

  let rgba: CanvasRgba;
  if (differential) {
    if (frame.delta === undefined || frame.delta === 0) {
      rgba = palette.neutralRgba;
    } else {
      const intensity = Math.min(1, Math.max(0.2, Math.abs(frame.delta)));
      rgba = frame.delta > 0
        ? mixRgba(palette.neutralRgba, palette.regressionRgba, intensity)
        : mixRgba(palette.neutralRgba, palette.improvementRgba, intensity);
    }
  } else {
    const seed = hashFrameSeed(frame.category ?? frame.name);
    const base = palette.categorical[seed % palette.categorical.length]!;
    const variation = (hashFrameSeed(frame.name) % 5) * 0.06;
    rgba = mixRgba(base, palette.bgRgba, variation);
  }

  if (isAncestor) {
    rgba = mixRgba(rgba, palette.bgRgba, 0.45);
  }

  return {
    fill: toRgbaString(rgba),
    textColor: pickLabelColor(rgba, palette),
    needsTextBackplate: false,
  };
}

function ellipsizeLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  maxWidth: number,
  widthCache: Map<string, number>,
): string {
  const measure = (text: string): number => {
    let cached = widthCache.get(text);
    if (cached === undefined) {
      cached = ctx.measureText(text).width;
      if (widthCache.size < 4096) widthCache.set(text, cached);
    }
    return cached;
  };
  if (measure(label) <= maxWidth) return label;
  const chars = [...label];
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (measure(`${chars.slice(0, mid).join('')}…`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${chars.slice(0, lo).join('')}…` : '';
}

function drawFrameRect(
  ctx: CanvasRenderingContext2D,
  frame: FlameFrame,
  x: number,
  y: number,
  w: number,
  rowHeight: number,
  isAncestor: boolean,
  isMatched: boolean,
  hasSearch: boolean,
  differential: boolean,
  palette: ResolvedFlamePalette,
  widthCache: Map<string, number>,
): void {
  const drawW = w > 1.5 ? w - 1 : w;
  const { fill, textColor, needsTextBackplate } = frameFillStyle(
    frame,
    isAncestor,
    isMatched,
    hasSearch,
    differential,
    palette,
  );
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, drawW, rowHeight);

  if (palette.forced) {
    ctx.strokeStyle = isMatched ? palette.forcedHighlightText : palette.forcedCanvasText;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, drawW - 1), rowHeight - 1);
  } else if (w > 2) {
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, drawW - 1), rowHeight - 1);
  }

  if (drawW >= MIN_LABEL_WIDTH_PX) {
    const available = drawW - LABEL_PADDING_PX * 2;
    const text = ellipsizeLabel(ctx, frame.name, available, widthCache);
    if (text.length > 0) {
      if (needsTextBackplate) {
        const textWidth = Math.min(available, ctx.measureText(text).width);
        ctx.fillStyle = palette.forcedCanvas;
        ctx.fillRect(x + LABEL_PADDING_PX - 2, y + 3, textWidth + 4, rowHeight - 6);
      }
      ctx.fillStyle = textColor;
      ctx.fillText(text, x + LABEL_PADDING_PX, y + rowHeight / 2);
    }
  }
}

/** Copies the pixels between the given device coordinates, or returns nothing without a canvas to copy to. */
function saveBackdrop(canvas: HTMLCanvasElement, left: number, top: number, right: number, bottom: number): FlameBackdrop | undefined {
  const x = Math.max(0, Math.floor(left));
  const y = Math.max(0, Math.floor(top));
  const pixels = canvas.ownerDocument.createElement('canvas');
  pixels.width = Math.max(1, Math.min(canvas.width, Math.ceil(right)) - x);
  pixels.height = Math.max(1, Math.min(canvas.height, Math.ceil(bottom)) - y);
  const context = pixels.getContext('2d');
  context?.drawImage(canvas, -x, -y);
  return context ? { pixels, x, y } : undefined;
}

/** Draws the hover outline and, above it, the active one. The canvas must show the bare frames. */
function drawOutlines(
  ctx: CanvasRenderingContext2D,
  { canvas, tree, view, mode, rtl, activeIndex, hoverIndex, canvasFocused, scene }: FlamePaintOptions,
  palette: ResolvedFlamePalette,
  cssWidth: number,
  rowPitch: number,
  rowHeight: number,
  scaleX: number,
  scaleY: number,
): void {
  const outlines: { x: number; y: number; w: number; color: string; lineWidth: number }[] = [];
  const add = (index: number | null, color: string, lineWidth: number): void => {
    const frame = index === null ? undefined : tree.frames[index];
    const bounds = frame && frameHorizontalBounds(frame, view, cssWidth, rtl);
    if (!bounds || bounds.w < FLAME_MIN_VISIBLE_PX) return;
    outlines.push({
      x: bounds.x,
      y: frameRowY(frame.depth, tree.maxDepth, mode, rowPitch),
      w: Math.max(1, (bounds.w > 1.5 ? bounds.w - 1 : bounds.w) - lineWidth),
      color,
      lineWidth,
    });
  };
  if (hoverIndex !== activeIndex) add(hoverIndex, palette.hoverRing, 2);
  add(activeIndex, palette.focusRing, canvasFocused ? 2.5 : 1.5);
  if (scene) {
    // Both before the first stroke: the two outlines can overlap.
    const saved = outlines.map(({ x, y, w, lineWidth }) => saveBackdrop(
      canvas, (x - 1) * scaleX, (y - 1) * scaleY, (x + w + lineWidth + 1) * scaleX, (y + rowHeight + 1) * scaleY));
    scene.backdrops = saved.filter((backdrop) => backdrop !== undefined);
    if (scene.backdrops.length < saved.length) scene.stats = undefined;
  }
  for (const { x, y, w, color, lineWidth } of outlines) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(x + lineWidth / 2, y + lineWidth / 2, w, rowHeight - lineWidth);
  }
}

function resolveCanvasMinBlockSize(canvas: HTMLCanvasElement): number {
  const view = canvas.ownerDocument.defaultView;
  if (!view || typeof view.getComputedStyle !== 'function') return 0;
  const computed = view.getComputedStyle(canvas);
  const parsed = parseFloat(computed.minBlockSize || computed.minHeight);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Renders the flame graph onto a DPR-aware 2D canvas with subtree-pruning pixel-width culling
 * (`width < 0.75px` skipped) so 10,000+ frames paint cleanly at 60fps.
 */
export function paintFlameGraph(options: FlamePaintOptions): LyraFlamePaintStats {
  const { host, canvas, tree, view, mode, differential, rtl, scene } = options;
  const cssWidth = Math.max(1, Math.floor(finiteNumber(options.cssWidth, 320)));
  const rowCount = tree.maxDepth + 1;
  const naturalHeight = Math.max(FLAME_ROW_PITCH, rowCount * FLAME_ROW_PITCH);
  const minBlockSize = Math.ceil(resolveCanvasMinBlockSize(canvas));
  const cssHeight = Math.max(naturalHeight, minBlockSize);
  const rowPitch = cssHeight / rowCount;
  const rowHeight = Math.max(FLAME_ROW_HEIGHT, rowPitch - (FLAME_ROW_PITCH - FLAME_ROW_HEIGHT));
  const ownerView = host.ownerDocument.defaultView;
  const dpr = Math.max(1, finiteNumber(ownerView?.devicePixelRatio as number, 1));

  const allocation = resolveBoundedCanvasAllocation({
    cssWidth,
    cssHeight,
    desiredScale: dpr,
    maxDimension: MAX_CANVAS_DIMENSION,
    maxPixels: MAX_CANVAS_PIXELS,
  });

  const sameSize = canvas.width === allocation.pixelWidth && canvas.height === allocation.pixelHeight;
  if (canvas.width !== allocation.pixelWidth) canvas.width = allocation.pixelWidth;
  if (canvas.height !== allocation.pixelHeight) canvas.height = allocation.pixelHeight;
  canvas.style.blockSize = `${cssHeight}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Object.freeze({ drawnFrames: 0, culledFrames: 0, cssWidth, cssHeight, dpr: allocation.scale });
  }

  const palette = options.palette ?? resolveFlamePalette(host);

  ctx.save();
  ctx.font = palette.labelFont;
  const fonts = currentFonts(host.ownerDocument, scene?.fonts);
  const painted = scene?.stats;
  if (scene && painted && sameSize && painted.cssWidth === cssWidth && painted.cssHeight === cssHeight && scene.fonts === fonts) {
    for (const { pixels, x, y } of scene.backdrops) {
      ctx.clearRect(x, y, pixels.width, pixels.height);
      ctx.drawImage(pixels, x, y);
    }
    ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
    drawOutlines(ctx, options, palette, cssWidth, rowPitch, rowHeight, allocation.scaleX, allocation.scaleY);
    ctx.restore();
    return painted;
  }

  const hasSearch = view.query.length > 0;
  const widthCache = new Map<string, number>();
  ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, cssWidth, cssHeight);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  let drawnFrames = 0;
  let culledFrames = 0;

  // Draw zoomed ancestor context frames spanning full width.
  for (let i = 0; i < view.ancestors.length - 1; i += 1) {
    const ancestor = tree.frames[view.ancestors[i]!]!;
    const y = frameRowY(ancestor.depth, tree.maxDepth, mode, rowPitch);
    drawFrameRect(
      ctx,
      ancestor,
      0,
      y,
      cssWidth,
      rowHeight,
      true,
      view.matches.has(ancestor.index),
      hasSearch,
      differential,
      palette,
      widthCache,
    );
    drawnFrames += 1;
  }

  // Iterative DFS from focusIndex with O(1) subtree pruning when rendered width < 0.75px.
  const stack: number[] = [view.focusIndex];
  while (stack.length > 0) {
    const index = stack.pop()!;
    const frame = tree.frames[index]!;
    const bounds = frameHorizontalBounds(frame, view, cssWidth, rtl);
    if (!bounds || bounds.w < FLAME_MIN_VISIBLE_PX) {
      culledFrames += frame.subtreeSize;
      continue;
    }

    const y = frameRowY(frame.depth, tree.maxDepth, mode, rowPitch);
    drawFrameRect(
      ctx,
      frame,
      bounds.x,
      y,
      bounds.w,
      rowHeight,
      false,
      view.matches.has(frame.index),
      hasSearch,
      differential,
      palette,
      widthCache,
    );
    drawnFrames += 1;

    for (let i = frame.childIndices.length - 1; i >= 0; i -= 1) {
      stack.push(frame.childIndices[i]!);
    }
  }

  const stats = Object.freeze({
    drawnFrames,
    culledFrames,
    cssWidth,
    cssHeight,
    dpr: allocation.scale,
  });
  if (scene) {
    scene.stats = stats;
    scene.fonts = fonts;
  }
  drawOutlines(ctx, options, palette, cssWidth, rowPitch, rowHeight, allocation.scaleX, allocation.scaleY);
  ctx.restore();
  return stats;
}
