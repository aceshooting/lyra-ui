/**
 * Renderer-agnostic, side-effect-free drawing primitives for `lr-graph`'s `renderer="canvas"`
 * scale path -- a plain 2D-canvas replacement for the per-node/per-link SVG DOM. Every value here
 * is already resolved (colors, fonts, world-space positions) by the caller; nothing in this module
 * touches `getComputedStyle()`, custom elements, or Lit -- it's a pure function library over a
 * `CanvasRenderingContext2D`, kept independent of `graph.class.ts` so it stays trivially testable
 * against a bare detached `<canvas>`.
 */

import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { EXPAND_BADGE_OFFSET, EXPAND_BADGE_R, shapeHalfSide } from './graph-model.js';

/** Minimum node count before continuous 2D pan/zoom uses the offscreen viewport bitmap cache. */
const BITMAP_CACHE_NODE_THRESHOLD = 500;
/** Debounce delay (ms) after the last pan/zoom frame before re-rasterizing crisply. */
export const BITMAP_CACHE_SETTLE_MS = 100;
/** Overscan margin fraction on each side of the cached viewport bitmap to eliminate edge seams during drags. */
const BITMAP_CACHE_OVERSCAN_RATIO = 0.25;
/** Relative scale bounds before an active zoom burst re-rasterizes a crisp bitmap. */
const BITMAP_CACHE_MIN_ZOOM_RATIO = 0.5;
const BITMAP_CACHE_MAX_ZOOM_RATIO = 2;
const BITMAP_CACHE_MAX_DIMENSION = 16_384;
const BITMAP_CACHE_MAX_PIXELS = 16_777_216;

export interface CanvasCamera {
  k: number;
  x: number;
  y: number;
}

interface CanvasHull {
  d: string;
  fill: string;
}
const NO_DASH: readonly number[] = [];
const hullPaths = new WeakMap<object, { d: string; path: Path2D }>();

/** Scene objects own their parsed geometry; changed path text always replaces the cached path. */
function hullPath(hull: { d: string }): Path2D {
  const cached = hullPaths.get(hull);
  if (cached?.d === hull.d) return cached.path;
  const path = new Path2D(hull.d);
  hullPaths.set(hull, { d: hull.d, path });
  return path;
}

interface CanvasLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  dash?: readonly number[];
  directed?: boolean;
  selected?: boolean;
  dimmed?: boolean;
}
interface CanvasEdgeLabel {
  x: number;
  y: number;
  text: string;
}
interface CanvasNode {
  x: number;
  y: number;
  r: number;
  shape: 'circle' | 'square' | 'diamond';
  fill: string;
  selected?: boolean;
  dimmed?: boolean;
}
export interface CanvasNodeLabel {
  x: number;
  y: number;
  text: string;
  /** Higher values win cell slots in dense graphs (`hovered > degree/radius`), after every selected label. */
  priority?: number;
  selected?: boolean;
}
interface CanvasRing {
  x: number;
  y: number;
  r: number;
}
interface CanvasFocusLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}
interface CanvasFocusHull {
  d: string;
}

/** A "+" expand badge to draw at a node's diagonally-upper-right edge -- `x`/`y`/`r` are the
 *  owning node's own world-space center and radius, mirroring `graph.class.ts`'s SVG
 *  `[part="expand-indicator"]` `<g transform="translate(x,y)">` placement so the badge lands at
 *  the identical offset in either renderer. */
interface CanvasExpandIndicator {
  x: number;
  y: number;
  r: number;
}

export interface CanvasScene {
  hulls: CanvasHull[];
  links: CanvasLink[];
  edgeLabels: CanvasEdgeLabel[];
  nodes: CanvasNode[];
  nodeLabels: CanvasNodeLabel[];
  /** Optional world-space spatial grid built per layout revision to accelerate dense label draws. */
  labelGrid?: LabelGrid;
  /** Maximum labels rendered per visible world cell at `k = 1` when dense culling is active. */
  labelDensity?: number;
  expandIndicators?: CanvasExpandIndicator[];
  focusHalo?: CanvasRing;
  keyboardFocusRing?: CanvasRing;
  keyboardFocusLink?: CanvasFocusLink;
  keyboardFocusHull?: CanvasFocusHull;
  showNodeLabels: boolean;
  /** The zoom level shows and hides the node labels, so `showNodeLabels` can change within a gesture. */
  nodeLabelsFollowZoom?: boolean;
  haloColor: string;
  selectedColor: string;
  dimmedOpacity?: number;
  /** Hull fill+stroke opacity -- resolved from `--lr-graph-hull-opacity` by the caller (same
   *  finite/clamp guard as `dimmedOpacity`); falls back to the SVG renderer's own CSS default
   *  (`0.12`) when unset. */
  hullOpacity?: number;
  labelColor: string;
  labelHaloColor: string;
  /** `[part="expand-indicator"] circle`'s resolved `fill` (`--lr-color-surface`). Optional --
   *  only read when `expandIndicators` is non-empty, so a caller with no badges to draw doesn't
   *  need to supply it. */
  expandBadgeFill?: string;
  /** `[part="expand-indicator"] circle`'s resolved `stroke` (`--lr-color-border-strong`); the "+"
   *  cross itself reuses `labelColor` (`--lr-color-text`), matching the SVG `path`'s stroke.
   *  Optional for the same reason as `expandBadgeFill`. */
  expandBadgeStroke?: string;
  font: string;
  /** `--lr-border-width-thin`/`-medium`/`-thick` in px, as the SVG strokes use them (default 1/2/3). */
  borderWidths?: readonly [number, number, number];
}

/** Matches the SVG renderer's community-hull stroke width (`2 * --lr-size-24px`, i.e. 2x a 24
 *  world-px padding) so a hull reads identically thick in either renderer. */
const HULL_STROKE_WIDTH = 48;
/** WCAG 2.5.8 minimum target size in physical canvas pixels. Picking geometry is authored in
 *  world coordinates, so `drawPickingScene()` divides this by the live camera scale. */
const MIN_PICK_TARGET_PX = 24;
/** Extra target size beyond the minimum, one pixel on each side, so the full 24px interior is painted
 *  in the exact pick color however the target falls on the pixel grid. */
const PICK_RASTER_GUARD_PX = 2;
/** How far around the pointer `pickTargetAt()` looks for candidate colors, in backing-store pixels. */
const PICK_SEARCH_RADIUS_PX = 3;

/** @internal Maximum entries retained in the shared text-width LRU cache. */
export const LABEL_WIDTH_CACHE_MAX = 4096;
/** World-space grid cell edge length for `LabelGrid` spatial bucketing. */
const DEFAULT_LABEL_CELL_SIZE = 128;
/** Default label cap per visible grid cell at `k = 1` for dense graphs. */
const DEFAULT_LABEL_DENSITY = 4;
/** Small graphs below this count draw every visible label without cell capping. */
const DENSE_LABEL_THRESHOLD = 64;

/** Bounded LRU text-width cache keyed on `${font}\0${text}`. */
const labelWidthCache = new Map<string, number>();

/** @internal */
export function measuredLabelWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
): number {
  const key = `${font}\0${text}`;
  const cached = labelWidthCache.get(key);
  if (cached !== undefined) {
    labelWidthCache.delete(key);
    labelWidthCache.set(key, cached);
    return cached;
  }
  const width = ctx.measureText(text).width;
  if (labelWidthCache.size >= LABEL_WIDTH_CACHE_MAX) {
    const oldest = labelWidthCache.keys().next().value;
    if (oldest !== undefined) labelWidthCache.delete(oldest);
  }
  labelWidthCache.set(key, width);
  return width;
}

/** @internal Exposes current bounded text-width cache occupancy for diagnostics and tests. */
export function labelWidthCacheSize(): number {
  return labelWidthCache.size;
}

/** @internal */
export function clearLabelWidthCache(): void {
  labelWidthCache.clear();
}

/** Cells on each side of the origin that a grid can index: the largest range whose keys stay unique. */
const GRID_CELL_LIMIT = 0x40000;

/** Whether a cell range can be indexed. Beyond that keys collide, and from 2^53 on a counting loop no
 *  longer advances, so such geometry is kept in a list and never walked by cell. */
function inGridRange(from: number, to: number): boolean {
  return from >= -GRID_CELL_LIMIT && to < GRID_CELL_LIMIT;
}

const labelRank = (label: CanvasNodeLabel): number => (label.priority ?? 0) + (label.selected ? 1_000_000 : 0);

/**
 * World-space spatial grid built per layout revision to bucket node labels by cell and priority
 * (`selected > hovered > degree/radius`). Pan/zoom frames query only visible cells and cap labels
 * drawn per cell, avoiding O(N) label shaping on 10k+ node graphs.
 */
export class LabelGrid {
  readonly cellSize: number;
  readonly revision: number;
  readonly size: number;
  private readonly buckets = new Map<number, CanvasNodeLabel[]>();
  /** Labels too far out for the grid. */
  private readonly outliers: CanvasNodeLabel[] = [];
  private minCx = Infinity;
  private maxCx = -Infinity;
  private minCy = Infinity;
  private maxCy = -Infinity;

  constructor(
    labels: readonly CanvasNodeLabel[],
    revision = 0,
    cellSize = DEFAULT_LABEL_CELL_SIZE,
  ) {
    this.cellSize = Math.max(32, cellSize);
    this.revision = revision;
    this.size = labels.length;
    const inv = 1 / this.cellSize;
    for (let i = 0; i < labels.length; i++) {
      const label = labels[i]!;
      const cx = Math.floor(label.x * inv);
      const cy = Math.floor(label.y * inv);
      if (!inGridRange(cx, cx) || !inGridRange(cy, cy)) {
        this.outliers.push(label);
        continue;
      }
      if (cx < this.minCx) this.minCx = cx;
      if (cx > this.maxCx) this.maxCx = cx;
      if (cy < this.minCy) this.minCy = cy;
      if (cy > this.maxCy) this.maxCy = cy;
      const key = ((cx + 0x40000) * 0x80000) + (cy + 0x40000);
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = [];
        this.buckets.set(key, bucket);
      }
      bucket.push(label);
    }
    for (const bucket of this.buckets.values()) {
      if (bucket.length > 1) {
        bucket.sort((a, b) => labelRank(b) - labelRank(a));
      }
    }
  }

  /** Visits visible cell winners in priority order; returns count of visited candidates. */
  forEachVisible(
    viewMinX: number,
    viewMinY: number,
    viewMaxX: number,
    viewMaxY: number,
    k: number,
    labelDensity: number,
    visit: (label: CanvasNodeLabel) => void,
  ): number {
    if (this.size === 0) return 0;
    const safeK = Number.isFinite(k) && k > 0 ? k : 1;
    const inv = 1 / this.cellSize;
    const startCx = Math.max(this.minCx, Math.floor(viewMinX * inv));
    const endCx = Math.min(this.maxCx, Math.floor(viewMaxX * inv));
    const startCy = Math.max(this.minCy, Math.floor(viewMinY * inv));
    const endCy = Math.min(this.maxCy, Math.floor(viewMaxY * inv));

    const dense = this.size > DENSE_LABEL_THRESHOLD;
    // Scale visible cell density cleanly with zoom while bounding zoomed-out cell storms.
    const perCell = dense
      ? Math.max(1, Math.min(labelDensity, Math.ceil(labelDensity * safeK * safeK)))
      : Number.POSITIVE_INFINITY;
    const screenCellPx = this.cellSize * safeK;
    const stride = dense && screenCellPx < 48 ? Math.max(1, Math.floor(48 / Math.max(screenCellPx, 1))) : 1;
    const totalCap = dense ? Math.max(64, Math.ceil((labelDensity * 64) / Math.max(safeK * safeK, 0.25))) : Number.POSITIVE_INFINITY;
    const maxDrawn = dense ? Math.min(totalCap, 400) : Number.POSITIVE_INFINITY;

    let drawn = 0;
    for (const label of this.outliers) {
      if (label.x < viewMinX || label.x > viewMaxX || label.y < viewMinY || label.y > viewMaxY) continue;
      visit(label);
      if (++drawn >= maxDrawn) return drawn;
    }
    if (startCx > endCx || startCy > endCy) return drawn;
    // Always honor top-priority selected/hovered labels even when strided out.
    const visibleCols = endCx - startCx + 1;
    const visibleRows = endCy - startCy + 1;
    if (visibleCols * visibleRows > this.buckets.size * 2) {
      for (const bucket of this.buckets.values()) {
        const first = bucket[0]!;
        const cx = Math.floor(first.x * inv);
        const cy = Math.floor(first.y * inv);
        if (cx < startCx || cx > endCx || cy < startCy || cy > endCy) continue;
        if (stride > 1 && ((cx - startCx) % stride !== 0 || (cy - startCy) % stride !== 0)) {
          if (labelRank(first) < 500_000) continue;
        }
        const limit = Math.min(bucket.length, perCell);
        for (let i = 0; i < limit; i++) {
          visit(bucket[i]!);
          if (++drawn >= maxDrawn) return drawn;
        }
      }
      return drawn;
    }

    for (let cy = startCy; cy <= endCy; cy++) {
      const rowStrided = stride > 1 && (cy - startCy) % stride !== 0;
      const rowOffset = (cy + 0x40000);
      for (let cx = startCx; cx <= endCx; cx++) {
        const bucket = this.buckets.get(((cx + 0x40000) * 0x80000) + rowOffset);
        if (!bucket) continue;
        if (rowStrided || (stride > 1 && (cx - startCx) % stride !== 0)) {
          const top = bucket[0]!;
          if (labelRank(top) >= 500_000) {
            visit(top);
            if (++drawn >= maxDrawn) return drawn;
          }
          continue;
        }
        const limit = Math.min(bucket.length, perCell);
        for (let i = 0; i < limit; i++) {
          visit(bucket[i]!);
          if (++drawn >= maxDrawn) return drawn;
        }
      }
    }
    return drawn;
  }
}

export interface SpatialPickNodeEntry {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface SpatialPickLinkEntry {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly halfW: number;
}

/**
 * World-space spatial hash grid built once per layout revision to accelerate analytical hover and
 * click picking on large 2D canvas graphs (`N + E >= 1000`) from O(N + E) to O(1).
 */
export class SpatialPickGrid {
  readonly cellSize: number;
  readonly revision: number;
  private readonly nodeCells = new Map<number, number[]>();
  private readonly linkCells = new Map<number, number[]>();
  private readonly wideNodes: number[] = [];
  private readonly wideLinks: number[] = [];
  private readonly maxNodeRadius: number;
  private readonly maxLinkHalfW: number;

  constructor(
    nodes: readonly SpatialPickNodeEntry[],
    links: readonly SpatialPickLinkEntry[],
    revision: number,
  ) {
    this.revision = revision;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxNodeR = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
      if (n.r > maxNodeR) maxNodeR = n.r;
    }
    let maxLinkW = 0;
    for (let i = 0; i < links.length; i++) {
      const l = links[i]!;
      if (l.halfW > maxLinkW) maxLinkW = l.halfW;
    }
    this.maxNodeRadius = maxNodeR;
    this.maxLinkHalfW = maxLinkW;
    const spanX = minX <= maxX ? Math.max(1, maxX - minX) : 800;
    const spanY = minY <= maxY ? Math.max(1, maxY - minY) : 600;
    const targetCell = Math.sqrt((spanX * spanY) / Math.max(1, nodes.length / 8));
    this.cellSize = Math.max(48, Math.min(512, Math.ceil(targetCell)));
    const inv = 1 / this.cellSize;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const pad = n.r * Math.SQRT2;
      const x1 = Math.floor((n.x - pad) * inv);
      const x2 = Math.floor((n.x + pad) * inv);
      const y1 = Math.floor((n.y - pad) * inv);
      const y2 = Math.floor((n.y + pad) * inv);
      if (!inGridRange(x1, x2) || !inGridRange(y1, y2) || (x2 - x1 + 1) * (y2 - y1 + 1) > 16) {
        this.wideNodes.push(i);
        continue;
      }
      for (let cy = y1; cy <= y2; cy++) {
        const rowOff = cy + 0x40000;
        for (let cx = x1; cx <= x2; cx++) {
          const key = (cx + 0x40000) * 0x80000 + rowOff;
          let bucket = this.nodeCells.get(key);
          if (!bucket) {
            bucket = [];
            this.nodeCells.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }

    for (let i = 0; i < links.length; i++) {
      const l = links[i]!;
      const left = (l.x1 < l.x2 ? l.x1 : l.x2) - l.halfW;
      const right = (l.x1 > l.x2 ? l.x1 : l.x2) + l.halfW;
      const top = (l.y1 < l.y2 ? l.y1 : l.y2) - l.halfW;
      const bottom = (l.y1 > l.y2 ? l.y1 : l.y2) + l.halfW;
      const x1 = Math.floor(left * inv);
      const x2 = Math.floor(right * inv);
      const y1 = Math.floor(top * inv);
      const y2 = Math.floor(bottom * inv);
      if (!inGridRange(x1, x2) || !inGridRange(y1, y2) || (x2 - x1 + 1) * (y2 - y1 + 1) > 16) {
        this.wideLinks.push(i);
        continue;
      }
      for (let cy = y1; cy <= y2; cy++) {
        const rowOff = cy + 0x40000;
        for (let cx = x1; cx <= x2; cx++) {
          const key = (cx + 0x40000) * 0x80000 + rowOff;
          let bucket = this.linkCells.get(key);
          if (!bucket) {
            bucket = [];
            this.linkCells.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  /** Returns candidate node indices overlapping `(wx, wy)` padded by `extraRadius`, descending. */
  queryNodes(wx: number, wy: number, extraRadius: number): number[] {
    return this.#query(this.nodeCells, this.wideNodes, wx, wy, Math.max(0, extraRadius - this.maxNodeRadius));
  }

  /** Returns candidate link indices overlapping `(wx, wy)` padded by `extraHalfW`, descending. */
  queryLinks(wx: number, wy: number, extraHalfW: number): number[] {
    return this.#query(this.linkCells, this.wideLinks, wx, wy, Math.max(0, extraHalfW - this.maxLinkHalfW));
  }

  #query(
    cells: Map<number, number[]>,
    wide: readonly number[],
    wx: number,
    wy: number,
    pad: number,
  ): number[] {
    const inv = 1 / this.cellSize;
    const x1 = Math.max(-GRID_CELL_LIMIT, Math.floor((wx - pad) * inv));
    const x2 = Math.min(GRID_CELL_LIMIT - 1, Math.floor((wx + pad) * inv));
    const y1 = Math.max(-GRID_CELL_LIMIT, Math.floor((wy - pad) * inv));
    const y2 = Math.min(GRID_CELL_LIMIT - 1, Math.floor((wy + pad) * inv));
    // Fast single-cell path with no wide overflow needs no dedup Set or sorting.
    if (x1 === x2 && y1 === y2 && wide.length === 0) {
      const bucket = cells.get((x1 + 0x40000) * 0x80000 + (y1 + 0x40000));
      if (!bucket) return [];
      const out = new Array<number>(bucket.length);
      for (let i = 0; i < bucket.length; i++) out[i] = bucket[bucket.length - 1 - i]!;
      return out;
    }
    const seen = new Set<number>();
    if ((x2 - x1 + 1) * (y2 - y1 + 1) > cells.size) {
      // A far zoomed-out query covers more cells than are occupied, so walk those instead.
      for (const [key, bucket] of cells) {
        const cx = Math.floor(key / 0x80000) - 0x40000;
        const cy = (key % 0x80000) - 0x40000;
        if (cx < x1 || cx > x2 || cy < y1 || cy > y2) continue;
        for (let i = 0; i < bucket.length; i++) seen.add(bucket[i]!);
      }
    } else for (let cy = y1; cy <= y2; cy++) {
      const rowOff = cy + 0x40000;
      for (let cx = x1; cx <= x2; cx++) {
        const bucket = cells.get((cx + 0x40000) * 0x80000 + rowOff);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) seen.add(bucket[i]!);
      }
    }
    for (let i = 0; i < wide.length; i++) seen.add(wide[i]!);
    if (seen.size === 0) return [];
    return [...seen].sort((a, b) => b - a);
  }
}

/** Traces a node outline onto a fresh `Path2D` or straight onto the context's current path. */
function traceShape(
  path: Path2D | CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  shape: CanvasNode['shape'],
): void {
  if (shape === 'circle') {
    path.arc(x, y, r, 0, Math.PI * 2);
    return;
  }
  const s = shapeHalfSide(r);
  if (shape === 'square') {
    path.rect(x - s, y - s, s * 2, s * 2);
    return;
  }
  const d = s * Math.SQRT2;
  path.moveTo(x, y - d);
  path.lineTo(x + d, y);
  path.lineTo(x, y + d);
  path.lineTo(x - d, y);
  path.closePath();
}

const ARROW_HALF_WIDTH = 0.4;
const arrowSize = (link: CanvasLink): number => Math.max(6, link.width * 3);

/** The farthest a link paints from its line, with its stroke and the corners of its arrowhead. */
const linkReach = (link: CanvasLink, thick: number): number =>
  Math.max(thick * 3, arrowSize(link) * Math.hypot(1, ARROW_HALF_WIDTH));

function drawArrowhead(ctx: CanvasRenderingContext2D, link: CanvasLink): void {
  const dx = link.x2 - link.x1;
  const dy = link.y2 - link.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const size = arrowSize(link);
  const bx = link.x2 - ux * size;
  const by = link.y2 - uy * size;
  const px = -uy;
  const py = ux;
  ctx.beginPath();
  ctx.moveTo(link.x2, link.y2);
  const half = size * ARROW_HALF_WIDTH;
  ctx.lineTo(bx + px * half, by + py * half);
  ctx.lineTo(bx - px * half, by - py * half);
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle as string;
  ctx.fill();
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  ring: CanvasRing,
  color: string,
  width: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawKeyboardFocusCue(
  ctx: CanvasRenderingContext2D,
  scene: CanvasScene,
): void {
  ctx.strokeStyle = scene.haloColor;
  ctx.setLineDash([4, 3]);
  if (scene.keyboardFocusLink) {
    const link = scene.keyboardFocusLink;
    ctx.lineWidth = Math.max(4, link.width + 4);
    ctx.beginPath();
    ctx.moveTo(link.x1, link.y1);
    ctx.lineTo(link.x2, link.y2);
    ctx.stroke();
  }
  if (scene.keyboardFocusHull) {
    ctx.lineWidth = 4;
    ctx.stroke(hullPath(scene.keyboardFocusHull));
  }
  ctx.setLineDash([]);
  if (scene.keyboardFocusRing)
    drawRing(ctx, scene.keyboardFocusRing, scene.haloColor, scene.borderWidths?.[1] ?? 2);
}

interface SceneView {
  readonly hasViewport: boolean;
  readonly invK: number;
  readonly viewMinX: number;
  readonly viewMinY: number;
  readonly viewMaxX: number;
  readonly viewMaxY: number;
}

/** The part of the world a viewport shows; without a viewport, all of it. */
function sceneView(camera: CanvasCamera, viewport?: { width: number; height: number }): SceneView {
  const invK = camera.k > 0 ? 1 / camera.k : 1;
  return {
    hasViewport: Boolean(viewport),
    invK,
    viewMinX: viewport ? -camera.x * invK : -Infinity,
    viewMinY: viewport ? -camera.y * invK : -Infinity,
    viewMaxX: viewport ? (viewport.width - camera.x) * invK : Infinity,
    viewMaxY: viewport ? (viewport.height - camera.y) * invK : Infinity,
  };
}

function outsideView(view: SceneView, left: number, right: number, y: number, padding: number): boolean {
  return view.hasViewport && (
    right + padding < view.viewMinX || y + padding < view.viewMinY ||
    left - padding > view.viewMaxX || y - padding > view.viewMaxY
  );
}

/** One cull margin per frame: the font size does not change between labels. */
const labelFontPx = (scene: CanvasScene): number => parseFloat(scene.font) || 12;

/**
 * Draws one full frame: hulls -> links (+arrowheads) -> edge labels (halo then fill) -> nodes
 * (+selection stroke) -> node labels -> expand badges -> focus halo -> keyboard focus ring. `ctx` is expected to
 * already have the caller's own DPR scale applied; this function applies `camera` (pan/zoom) on
 * top via `ctx.transform()`, scoped to a `save()`/`restore()` pair so it never leaks into the
 * caller's own transform state.
 * @internal
 */
export function drawGraphScene(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: CanvasScene,
  viewport?: { width: number; height: number },
): void {
  const view = sceneView(camera, viewport);
  ctx.save();
  ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);
  drawSceneMarks(ctx, camera, scene, view);
  drawSceneLabels(ctx, camera, scene, view);
  drawSceneFocus(ctx, scene);
  ctx.restore();
}

/** Everything below the node labels: hulls, links, edge labels and nodes. */
function drawSceneMarks(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: CanvasScene,
  view: SceneView,
): void {
  const { hasViewport, invK, viewMinX, viewMinY, viewMaxX, viewMaxY } = view;
  const segmentOutside = (x1: number, y1: number, x2: number, y2: number, padding: number): boolean => {
    if (!hasViewport) return false;
    const minX = viewMinX - padding;
    const minY = viewMinY - padding;
    const maxX = viewMaxX + padding;
    const maxY = viewMaxY + padding;
    const c1 = (x1 < minX ? 1 : x1 > maxX ? 2 : 0) | (y1 < minY ? 4 : y1 > maxY ? 8 : 0);
    const c2 = (x2 < minX ? 1 : x2 > maxX ? 2 : 0) | (y2 < minY ? 4 : y2 > maxY ? 8 : 0);
    if ((c1 & c2) !== 0) return true;
    if ((c1 | c2) === 0) return false;
    // Liang-Barsky clip test rejects diagonal links whose AABB touches the viewport without crossing it.
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const clip = (p: number, q: number): boolean => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    return !(
      clip(-dx, x1 - minX) &&
      clip(dx, maxX - x1) &&
      clip(-dy, y1 - minY) &&
      clip(dy, maxY - y1)
    );
  };

  const hullOpacity = scene.hullOpacity ?? 0.12;
  for (const hull of scene.hulls) {
    const path = hullPath(hull);
    ctx.globalAlpha = hullOpacity;
    ctx.fillStyle = hull.fill;
    ctx.strokeStyle = hull.fill;
    ctx.lineWidth = HULL_STROKE_WIDTH;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fill(path);
    ctx.stroke(path);
    ctx.globalAlpha = 1;
  }

  const dimmedOpacity = scene.dimmedOpacity ?? 1;
  const [, medium, thick] = scene.borderWidths ?? [1, 2, 3];
  const styleLink = (link: CanvasLink): void => {
    ctx.strokeStyle = link.selected ? scene.selectedColor : link.color;
    ctx.lineWidth = link.selected ? thick : link.width;
    ctx.setLineDash((link.dash ?? NO_DASH) as number[]);
    ctx.globalAlpha = link.dimmed ? dimmedOpacity : 1;
  };
  // Same-style runs share one stroke with zero per-link array/string allocations.
  let hasActivePath = false;
  let lastColor = '';
  let lastWidth = -1;
  let lastDash: readonly number[] | undefined;
  let lastDimmed = false;
  let hasDirected = false;
  const denseLinks = scene.links.length >= 2000;
  ctx.beginPath();
  for (let i = 0; i < scene.links.length; i++) {
    const link = scene.links[i]!;
    if (link.width <= 0) continue;
    if (link.directed) hasDirected = true;
    const pad = (thick > link.width ? thick : link.width) * 3;
    if (segmentOutside(link.x1, link.y1, link.x2, link.y2, pad)) continue;
    const color = link.selected ? scene.selectedColor : link.color;
    const rawWidth = link.selected ? thick : link.width;
    // Keep dense unselected hairlines within 1 device pixel so Skia stays on its hairline path.
    const width = denseLinks && !link.selected && rawWidth <= 2 && rawWidth * camera.k > 1 ? invK : rawWidth;
    const dash = link.dash ?? NO_DASH;
    const dimmed = Boolean(link.dimmed);
    if (!hasActivePath || color !== lastColor || width !== lastWidth || dash !== lastDash || dimmed !== lastDimmed) {
      if (hasActivePath) {
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash as number[]);
      ctx.globalAlpha = dimmed ? dimmedOpacity : 1;
      lastColor = color;
      lastWidth = width;
      lastDash = dash;
      lastDimmed = dimmed;
      hasActivePath = true;
    }
    ctx.moveTo(link.x1, link.y1);
    ctx.lineTo(link.x2, link.y2);
  }
  if (hasActivePath) ctx.stroke();
  if (hasDirected) {
    for (let i = 0; i < scene.links.length; i++) {
      const link = scene.links[i]!;
      if (link.width <= 0 || !link.directed || segmentOutside(link.x1, link.y1, link.x2, link.y2, linkReach(link, thick))) continue;
      styleLink(link);
      drawArrowhead(ctx, link);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);

  const fontPx = labelFontPx(scene);
  const labelCullMargin = Math.max(16, fontPx);
  if (scene.edgeLabels.length) {
    ctx.font = scene.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = thick;
    ctx.strokeStyle = scene.labelHaloColor;
    ctx.fillStyle = scene.labelColor;
    const edgePad = labelCullMargin + thick;
    for (let i = 0; i < scene.edgeLabels.length; i++) {
      const label = scene.edgeLabels[i]!;
      // Pre-cull vertically and with a generous horizontal bound BEFORE calling ctx.measureText().
      if (hasViewport) {
        if (label.y + edgePad < viewMinY || label.y - edgePad > viewMaxY) continue;
        const approxHalf = label.text.length * fontPx * 0.65 + edgePad;
        if (label.x + approxHalf < viewMinX || label.x - approxHalf > viewMaxX) continue;
      }
      const width = measuredLabelWidth(ctx, label.text, scene.font);
      if (outsideView(view, label.x - width / 2, label.x + width / 2, label.y, edgePad)) continue;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
    }
  }

  let lastNodeFill = '';
  let lastNodeAlpha = -1;
  for (let i = 0; i < scene.nodes.length; i++) {
    const node = scene.nodes[i]!;
    if (outsideView(view, node.x, node.x, node.y, node.r * Math.SQRT2 + medium)) continue;
    const alpha = node.dimmed ? dimmedOpacity : 1;
    if (alpha !== lastNodeAlpha) {
      ctx.globalAlpha = alpha;
      lastNodeAlpha = alpha;
    }
    if (node.fill !== lastNodeFill) {
      ctx.fillStyle = node.fill;
      lastNodeFill = node.fill;
    }
    ctx.beginPath();
    traceShape(ctx, node.x, node.y, node.r, node.shape);
    ctx.fill();
    if (node.selected) {
      ctx.strokeStyle = scene.selectedColor;
      ctx.lineWidth = medium;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** The node labels and the expand badges above them. */
function drawSceneLabels(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: CanvasScene,
  view: SceneView,
): void {
  const { hasViewport, viewMinX, viewMinY, viewMaxX, viewMaxY } = view;
  const [thin, , thick] = scene.borderWidths ?? [1, 2, 3];
  const fontPx = labelFontPx(scene);
  const labelCullMargin = Math.max(16, fontPx);
  if (scene.showNodeLabels && scene.nodeLabels.length) {
    ctx.font = scene.font;
    // Label coordinates are physical canvas positions immediately after each node. `start`
    // mirrors under an inherited RTL direction and paints back across the node; `left` keeps the
    // anchor physical while the canvas bidi algorithm still shapes the label text itself.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = thick;
    ctx.strokeStyle = scene.labelHaloColor;
    ctx.fillStyle = scene.labelColor;

    const paintNodeLabel = (label: CanvasNodeLabel): void => {
      // Pre-cull against visible viewport BEFORE calling ctx.measureText().
      if (hasViewport) {
        if (label.y + labelCullMargin < viewMinY || label.y - labelCullMargin > viewMaxY) return;
        if (label.x - labelCullMargin > viewMaxX) return;
        const maxWidth = label.text.length * fontPx * 1.2 + labelCullMargin;
        if (label.x + maxWidth < viewMinX) return;
      }
      const width = measuredLabelWidth(ctx, label.text, scene.font);
      if (outsideView(view, label.x, label.x + width, label.y, labelCullMargin)) return;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
    };

    const grid = scene.labelGrid;
    if (grid && hasViewport) {
      // Expand left bound slightly so labels starting just off-left whose text enters viewport still paint.
      const leftPad = Math.max(labelCullMargin, fontPx * 24);
      grid.forEachVisible(
        viewMinX - leftPad,
        viewMinY - labelCullMargin,
        viewMaxX + labelCullMargin,
        viewMaxY + labelCullMargin,
        camera.k,
        scene.labelDensity ?? DEFAULT_LABEL_DENSITY,
        paintNodeLabel,
      );
    } else {
      for (let i = 0; i < scene.nodeLabels.length; i++) {
        paintNodeLabel(scene.nodeLabels[i]!);
      }
    }
  }

  const expandIndicators = scene.expandIndicators ?? [];
  if (expandIndicators.length) {
    ctx.lineWidth = thin;
    for (const indicator of expandIndicators) {
      const bx = indicator.x + indicator.r * EXPAND_BADGE_OFFSET;
      const by = indicator.y - indicator.r * EXPAND_BADGE_OFFSET;
      if (outsideView(view, bx, bx, by, EXPAND_BADGE_R + thin)) continue;
      const path = new Path2D();
      path.arc(bx, by, EXPAND_BADGE_R, 0, Math.PI * 2);
      ctx.fillStyle = scene.expandBadgeFill ?? '';
      ctx.fill(path);
      ctx.strokeStyle = scene.expandBadgeStroke ?? '';
      ctx.stroke(path);
      ctx.strokeStyle = scene.labelColor;
      ctx.beginPath();
      ctx.moveTo(bx - EXPAND_BADGE_R / 2, by);
      ctx.lineTo(bx + EXPAND_BADGE_R / 2, by);
      ctx.moveTo(bx, by - EXPAND_BADGE_R / 2);
      ctx.lineTo(bx, by + EXPAND_BADGE_R / 2);
      ctx.stroke();
    }
  }
}

/** The focus halo and the keyboard cue, above everything else. */
function drawSceneFocus(ctx: CanvasRenderingContext2D, scene: CanvasScene): void {
  if (scene.focusHalo) drawRing(ctx, scene.focusHalo, scene.haloColor, scene.borderWidths?.[1] ?? 2);
  drawKeyboardFocusCue(ctx, scene);
}

/** `0` (`rgb(0,0,0)`, a cleared/transparent canvas's default readback) is reserved for "no hit" --
 *  every real pick index is offset by +1 so index 0 (the first drawn item) never collides with it. */
function indexToPickColor(index: number): string {
  const v = index + 1;
  return `rgb(${(v >> 16) & 0xff},${(v >> 8) & 0xff},${v & 0xff})`;
}

function pickColorToIndex(r: number, g: number, b: number): number {
  return ((r << 16) | (g << 8) | b) - 1;
}

interface PickableHull {
  d: string;
}
interface PickableLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}
interface PickableNode {
  x: number;
  y: number;
  r: number;
  shape: CanvasNode['shape'];
}

export interface PickingScene {
  hulls: PickableHull[];
  links: PickableLink[];
  nodes: PickableNode[];
}

/** The smallest link width, hull stroke or node diameter, in world units under `camera`. */
export function minimumPickTarget(camera: CanvasCamera): number {
  const cameraScale =
    Number.isFinite(camera.k) && Math.abs(camera.k) > 0
      ? Math.abs(camera.k)
      : 1;
  return (MIN_PICK_TARGET_PX + PICK_RASTER_GUARD_PX) / cameraScale;
}

// Painting a target and testing a point against it both trace it here, so the two always agree.

/** Sets the stroke of a hull target and returns the path to fill and stroke. */
function traceHullTarget(ctx: CanvasRenderingContext2D, hull: PickableHull, minimum: number): Path2D {
  ctx.lineWidth = Math.max(HULL_STROKE_WIDTH, minimum);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return hullPath(hull);
}

/** Makes a link target, to be stroked, the current path. */
function traceLinkTarget(ctx: CanvasRenderingContext2D, link: PickableLink, minimum: number): void {
  ctx.lineWidth = Math.max(link.width + 6, 8, minimum);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(link.x1, link.y1);
  ctx.lineTo(link.x2, link.y2);
}

/** Makes a node target, to be filled, the current path. */
function traceNodeTarget(ctx: CanvasRenderingContext2D, node: PickableNode, minimum: number): void {
  ctx.beginPath();
  traceShape(ctx, node.x, node.y, Math.max(node.r, minimum / 2), node.shape);
}

/**
 * Draws the offscreen, same-camera-transform picking canvas: same z-order as `drawGraphScene`
 * (hulls -> links -> nodes, so overlap resolution matches the visible scene -- later draws
 * overwrite earlier pixels, giving "topmost wins"), each item filled with its
 * `indexToPickColor(pickIndex)` (a flat 0-based index across hulls-then-links-then-nodes, the
 * caller's responsibility to keep in sync with the same ordering it fed to `drawGraphScene`).
 */
export function drawPickingScene(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: PickingScene,
  viewport?: { width: number; height: number },
): void {
  // Clear the whole backing store in device pixels: under the caller's downscaled transform a
  // backing-size rectangle would leave stale pick colors outside it.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  ctx.save();
  ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);
  const minimum = minimumPickTarget(camera);
  const hasViewport = Boolean(viewport);
  const invK = camera.k > 0 ? 1 / camera.k : 1;
  const viewMinX = hasViewport ? -camera.x * invK : -Infinity;
  const viewMinY = hasViewport ? -camera.y * invK : -Infinity;
  const viewMaxX = hasViewport ? (viewport!.width - camera.x) * invK : Infinity;
  const viewMaxY = hasViewport ? (viewport!.height - camera.y) * invK : Infinity;

  let idx = 0;
  for (const hull of scene.hulls) {
    const color = indexToPickColor(idx++);
    const path = traceHullTarget(ctx, hull, minimum);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.fill(path);
    ctx.stroke(path);
  }
  for (const link of scene.links) {
    const pickIdx = idx++;
    if (hasViewport) {
      const pad = Math.max(link.width + 6, 8, minimum) * 0.5;
      const left = (link.x1 < link.x2 ? link.x1 : link.x2) - pad;
      const right = (link.x1 > link.x2 ? link.x1 : link.x2) + pad;
      const top = (link.y1 < link.y2 ? link.y1 : link.y2) - pad;
      const bottom = (link.y1 > link.y2 ? link.y1 : link.y2) + pad;
      if (right < viewMinX || bottom < viewMinY || left > viewMaxX || top > viewMaxY) continue;
    }
    ctx.strokeStyle = indexToPickColor(pickIdx);
    traceLinkTarget(ctx, link, minimum);
    ctx.stroke();
  }
  for (const node of scene.nodes) {
    const pickIdx = idx++;
    if (hasViewport) {
      const pad = Math.max(node.r, minimum * 0.5) * Math.SQRT2;
      if (node.x + pad < viewMinX || node.x - pad > viewMaxX || node.y + pad < viewMinY || node.y - pad > viewMaxY) continue;
    }
    ctx.fillStyle = indexToPickColor(pickIdx);
    traceNodeTarget(ctx, node, minimum);
    ctx.fill();
  }
  ctx.restore();
}

/** Whether the backing-store point (`x`, `y`) lies inside the target `drawPickingScene()` painted for
 *  pick index `index`. */
function pickTargetContains(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: PickingScene,
  index: number,
  x: number,
  y: number,
): boolean {
  const { hulls, links, nodes } = scene;
  const hull = hulls[index];
  const link = links[index - hulls.length];
  const node = nodes[index - hulls.length - links.length];
  const minimum = minimumPickTarget(camera);
  let inside = false;
  ctx.save();
  ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);
  if (hull) {
    const path = traceHullTarget(ctx, hull, minimum);
    inside = ctx.isPointInPath(path, x, y) || ctx.isPointInStroke(path, x, y);
  } else if (link) {
    traceLinkTarget(ctx, link, minimum);
    inside = ctx.isPointInStroke(x, y);
  } else if (node) {
    traceNodeTarget(ctx, node, minimum);
    inside = ctx.isPointInPath(x, y);
  }
  ctx.restore();
  return inside;
}

/**
 * The pick index of the topmost item whose target contains the backing-store point (`x`, `y`), or
 * `-1`. The colors around the point only name candidates; an item counts when its own target contains
 * the point, so a blended edge color never selects an item somewhere else.
 */
export function pickTargetAt(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: PickingScene,
  x: number,
  y: number,
): number {
  const size = PICK_SEARCH_RADIUS_PX * 2 + 1;
  const { data } = ctx.getImageData(
    Math.floor(x) - PICK_SEARCH_RADIUS_PX, Math.floor(y) - PICK_SEARCH_RADIUS_PX, size, size);
  const candidates = new Set<number>();
  for (let offset = 0; offset < data.length; offset += 4) {
    candidates.add(pickColorToIndex(data[offset]!, data[offset + 1]!, data[offset + 2]!));
  }
  // Items are painted in index order, so the highest index is on top.
  return [...candidates].sort((a, b) => b - a)
    .find((index) => pickTargetContains(ctx, camera, scene, index, x, y)) ?? -1;
}

export type BitmapCacheSurface = OffscreenCanvas | HTMLCanvasElement;

export type BitmapCacheDrawMode = 'direct' | 'cached-build' | 'cached-blit';

export interface BitmapCacheDrawOptions {
  /** True only while a user pan/zoom gesture or camera tween is actively moving the viewport. */
  readonly interactive: boolean;
  /** Current layout revision; any coordinate change invalidates the cached bitmap. */
  readonly layoutRevision: number;
  /** Desired backing-store scale along X and Y (already bounded by the main canvas allocation). */
  readonly scaleX: number;
  readonly scaleY: number;
  /** Fallback surface factory when `OffscreenCanvas` is unavailable. */
  readonly createSurface?: (pixelWidth: number, pixelHeight: number) => BitmapCacheSurface | undefined;
}

interface SceneBounds { minX: number; minY: number; maxX: number; maxY: number }

/** World box around everything a bitmap holds, or `undefined` where only drawing would tell. The box
 *  may be too large, never too small: a view beyond it is known to be empty. */
function sceneBounds(scene: CanvasScene): SceneBounds | undefined {
  if (scene.hulls.length || scene.edgeLabels.length || scene.expandIndicators?.length) return undefined;
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x: number, y: number, pad: number, right = pad): void => {
    if (x - pad < box.minX) box.minX = x - pad;
    if (x + right > box.maxX) box.maxX = x + right;
    if (y - pad < box.minY) box.minY = y - pad;
    if (y + pad > box.maxY) box.maxY = y + pad;
  };
  const [, medium, thick] = scene.borderWidths ?? [1, 2, 3];
  for (const node of scene.nodes) add(node.x, node.y, node.r * Math.SQRT2 + medium);
  for (const link of scene.links) {
    const pad = linkReach(link, thick);
    add(link.x1, link.y1, pad);
    add(link.x2, link.y2, pad);
  }
  const fontPx = labelFontPx(scene);
  const pad = Math.max(16, fontPx) + thick;
  // Two ems per character is a generous bound without measuring each label.
  for (const label of scene.nodeLabels) add(label.x, label.y, pad, label.text.length * fontPx * 2 + pad);
  return Number.isFinite(box.minX + box.minY + box.maxX + box.maxY) ? box : undefined;
}

interface BitmapCacheLayer {
  surface?: BitmapCacheSurface | undefined;
  ctx?: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | undefined;
}

function releaseLayer(layer: BitmapCacheLayer): void {
  if (layer.surface) {
    layer.surface.width = 0;
    layer.surface.height = 0;
  }
  layer.surface = undefined;
  layer.ctx = undefined;
}

/** Drawing into a lost context does nothing, so its surface has no picture. Not every engine can tell. */
const isLost = (layer: BitmapCacheLayer): boolean =>
  (layer.ctx as Partial<CanvasRenderingContext2D> | undefined)?.isContextLost?.() === true;

/** What a painted surface shows: the state it was painted from and the camera it was painted with. */
interface BitmapPicture {
  readonly scene: CanvasScene;
  readonly layoutRevision: number;
  /** Undefined while the surface has no node labels. */
  readonly bakedNodeLabels: boolean | undefined;
  readonly hasEdgeLabels: boolean;
  readonly viewW: number;
  readonly viewH: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly camera: CanvasCamera;
  readonly padX: number;
  readonly padY: number;
  readonly bounds?: SceneBounds | undefined;
}

/**
 * Offscreen viewport bitmap cache for large 2D canvas graphs (`>= 500` nodes).
 *
 * During continuous rapid wheel-zoom or pointer-drag panning, rasterizes the full scene once into
 * an overscanned offscreen surface and blits subsequent interactive frames with an exact affine
 * `drawImage()` transform. Node labels that the zoom level shows and hides go into a second surface,
 * a copy of the first with the labels on top, so crossing that zoom level only switches between
 * the two. A gesture that starts from a settled frame copies that frame instead of rasterizing again,
 * as long as it holds everything the view shows. Any other data, layout, selection, dimming, hover, focus, label-gate, size, or theme
 * change invalidates the snapshot immediately; settling repaints crisply directly onto
 * the visible canvas.
 */
export class ViewportBitmapCache {
  readonly #main: BitmapCacheLayer = {};
  readonly #labelled: BitmapCacheLayer = {};
  /** Undefined until this gesture needs the labelled surface; `missing` when it could not be painted. */
  #labels?: 'painted' | 'missing' | undefined;
  /** What the main surface shows. */
  #picture?: BitmapPicture | undefined;
  /** What the visible canvas shows, unless it has something the main surface must not contain. */
  #settled?: BitmapPicture | undefined;
  /** False after a frame that was moved, stretched, or lacks its labels. */
  #lastFrameExact = true;

  /** Whether a settle pass should re-rasterize crisply because the last frame was not exact. */
  needsSettleRepaint(): boolean {
    return !this.#lastFrameExact;
  }

  /** Drops the labelled copy, which is only worth its memory during a gesture. */
  releaseLabels(): void {
    this.#labels = undefined;
    releaseLayer(this.#labelled);
  }

  /** Marks the cached bitmap stale while retaining the main offscreen allocation for the next burst.
   *  A repaint that the last frame still needs stays due. */
  invalidate(): void {
    this.releaseLabels();
    this.#picture = undefined;
    this.#settled = undefined;
  }

  /** Releases the offscreen backing stores on disconnect or renderer teardown. */
  dispose(): void {
    this.invalidate();
    this.#lastFrameExact = true;
    this.#dropSurfaces();
  }

  /** The next build starts with new surfaces. A repaint that the last frame still needs stays due. */
  #dropSurfaces(): void {
    this.releaseLabels();
    this.#picture = undefined;
    releaseLayer(this.#main);
  }

  #ensureContext(
    layer: BitmapCacheLayer,
    pixelWidth: number,
    pixelHeight: number,
    createSurface?: BitmapCacheDrawOptions['createSurface'],
  ): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | undefined {
    if (!layer.surface) {
      if (createSurface) {
        layer.surface = createSurface(pixelWidth, pixelHeight);
      } else if (typeof OffscreenCanvas === 'function') {
        layer.surface = new OffscreenCanvas(pixelWidth, pixelHeight);
      }
      if (!layer.surface) return undefined;
      layer.ctx = (layer.surface.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null) ?? undefined;
      if (!layer.ctx) {
        layer.surface = undefined;
        return undefined;
      }
      const { surface } = layer;
      surface.addEventListener('contextlost', () => {
        if (layer.surface === surface) this.#dropSurfaces();
      });
    }
    if (layer.surface.width !== pixelWidth || layer.surface.height !== pixelHeight) {
      layer.surface.width = pixelWidth;
      layer.surface.height = pixelHeight;
    }
    return layer.ctx;
  }

  /** The surface to show, and whether it is complete. Without a second surface the labels are missing until the view settles. */
  #source(picture: BitmapPicture, createSurface: BitmapCacheDrawOptions['createSurface']): [surface: BitmapCacheSurface, complete: boolean] {
    const main = this.#main.surface!;
    const { scene } = picture;
    if (picture.bakedNodeLabels !== undefined || !scene.showNodeLabels || !scene.nodeLabels.length) return [main, true];
    if (this.#labels === 'painted' && isLost(this.#labelled)) this.releaseLabels();
    this.#labels ??= this.#paintLabels(picture, main, createSurface) ? 'painted' : 'missing';
    return this.#labels === 'painted' ? [this.#labelled.surface!, true] : [main, false];
  }

  /** Copies the main surface and paints the node labels on top. */
  #paintLabels({ scene, viewW, viewH, padX, padY, camera: at }: BitmapPicture, main: BitmapCacheSurface, createSurface: BitmapCacheDrawOptions['createSurface']): boolean {
    const ctx = this.#ensureContext(this.#labelled, main.width, main.height, createSurface) as CanvasRenderingContext2D | undefined;
    if (!ctx) return false;
    const width = viewW + padX * 2;
    const height = viewH + padY * 2;
    const camera = { k: at.k, x: at.x + padX, y: at.y + padY };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, main.width, main.height);
    ctx.drawImage(main, 0, 0);
    ctx.setTransform(main.width / width, 0, 0, main.height / height, 0, 0);
    ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);
    drawSceneLabels(ctx, camera, scene, sceneView(camera, { width, height }));
    if (!isLost(this.#labelled)) return true;
    releaseLayer(this.#labelled);
    return false;
  }

  /** Where `picture` lies in the view at `camera`, when it holds everything the view then contains. */
  #place(picture: BitmapPicture, camera: CanvasCamera): [x: number, y: number, width: number, height: number] | undefined {
    const { viewW: w, viewH: h, padX, padY } = picture;
    const ratio = camera.k / picture.camera.k;
    if (!(ratio >= BITMAP_CACHE_MIN_ZOOM_RATIO && ratio <= BITMAP_CACHE_MAX_ZOOM_RATIO)) return undefined;
    const x = camera.x - (picture.camera.x + padX) * ratio;
    const y = camera.y - (picture.camera.y + padY) * ratio;
    const width = (w + padX * 2) * ratio;
    const height = (h + padY * 2) * ratio;
    // Only the part of the view that shows something has to lie on the bitmap.
    const box = picture.bounds;
    const left = box ? Math.max(0, box.minX * camera.k + camera.x) : 0;
    const top = box ? Math.max(0, box.minY * camera.k + camera.y) : 0;
    const right = box ? Math.min(w, box.maxX * camera.k + camera.x) : w;
    const bottom = box ? Math.min(h, box.maxY * camera.k + camera.y) : h;
    const holds = x <= left + 0.5 && y <= top + 0.5 && x + width >= right - 0.5 && y + height >= bottom - 0.5;
    return holds ? [x, y, width, height] : undefined;
  }

  /** Copies the settled frame from the visible canvas into the main surface. */
  #adoptSettled(ctx: CanvasRenderingContext2D, picture: BitmapPicture, createSurface: BitmapCacheDrawOptions['createSurface']): boolean {
    const { width, height } = ctx.canvas;
    const copy = this.#ensureContext(this.#main, width, height, createSurface);
    if (!copy) return false;
    copy.setTransform(1, 0, 0, 1, 0, 0);
    copy.clearRect(0, 0, width, height);
    copy.drawImage(ctx.canvas, 0, 0);
    if (isLost(this.#main)) return false;
    this.#picture = picture;
    if (this.#labels === 'painted') this.#labels = undefined;
    return true;
  }

  /** Paints one frame, from a bitmap where possible. Clears `ctx` first. */
  draw(
    ctx: CanvasRenderingContext2D,
    camera: CanvasCamera,
    scene: CanvasScene,
    viewport: { readonly width: number; readonly height: number },
    options: BitmapCacheDrawOptions,
  ): BitmapCacheDrawMode {
    const w = viewport.width;
    const h = viewport.height;
    const { createSurface } = options;
    // Zooming across the label threshold only changes the labels, so they get their own surface. Expand
    // badges lie above the labels and show without them too; a graph with badges bakes both.
    const bakedNodeLabels = scene.nodeLabelsFollowZoom && !scene.expandIndicators?.length
      ? undefined
      : scene.showNodeLabels;
    const state = {
      scene, layoutRevision: options.layoutRevision, bakedNodeLabels, hasEdgeLabels: scene.edgeLabels.length > 0,
      viewW: w, viewH: h, scaleX: options.scaleX, scaleY: options.scaleY,
    };
    const paint = (): BitmapCacheDrawMode => {
      this.#lastFrameExact = true;
      ctx.clearRect(0, 0, w, h);
      drawGraphScene(ctx, camera, scene, viewport);
      return 'direct';
    };
    const cacheable = scene.nodes.length >= BITMAP_CACHE_NODE_THRESHOLD && w > 0 && h > 0 && camera.k > 0;
    const focused = scene.focusHalo || scene.keyboardFocusRing || scene.keyboardFocusLink || scene.keyboardFocusHull;
    if (!options.interactive || !cacheable) {
      const labelsApart = bakedNodeLabels !== undefined || !scene.showNodeLabels || !scene.nodeLabels.length;
      this.#settled = cacheable && labelsApart && !focused
        ? { ...state, camera: { ...camera }, padX: 0, padY: 0 }
        : undefined;
      return paint();
    }

    const show = (picture: BitmapPicture, [x, y, width, height]: [number, number, number, number]): void => {
      const [source, complete] = this.#source(picture, createSurface);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(source, x, y, width, height);
      // The cursor can move during a gesture, so the focus cues never go into a bitmap.
      ctx.save();
      ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);
      drawSceneFocus(ctx, scene);
      ctx.restore();
      this.#lastFrameExact = complete && camera.k === picture.camera.k &&
        Math.abs(x + picture.padX) < 0.01 && Math.abs(y + picture.padY) < 0.01;
    };
    const current = (picture: BitmapPicture | undefined): picture is BitmapPicture =>
      picture !== undefined && (Object.keys(state) as (keyof typeof state)[]).every((key) => picture[key] === state[key]);
    if (isLost(this.#main)) this.#dropSurfaces();
    const settled = this.#settled;
    this.#settled = undefined;
    if (current(this.#picture)) {
      const place = this.#place(this.#picture, camera);
      if (place) {
        show(this.#picture, place);
        return 'cached-blit';
      }
    } else if (current(settled)) {
      const picture = { ...settled, bounds: sceneBounds(scene) };
      const place = this.#place(picture, camera);
      if (place && this.#adoptSettled(ctx, picture, createSurface)) {
        show(picture, place);
        return 'cached-blit';
      }
    }

    let padX = Math.round(w * BITMAP_CACHE_OVERSCAN_RATIO);
    let padY = Math.round(h * BITMAP_CACHE_OVERSCAN_RATIO);
    const desiredScale = Math.max(options.scaleX, options.scaleY, 1);
    let bufCssW = w + padX * 2;
    let bufCssH = h + padY * 2;
    let bufAlloc = resolveBoundedCanvasAllocation({
      cssWidth: bufCssW,
      cssHeight: bufCssH,
      desiredScale,
      maxDimension: BITMAP_CACHE_MAX_DIMENSION,
      maxPixels: BITMAP_CACHE_MAX_PIXELS,
    });
    // Drop overscan if it would force downscaling below the main canvas's crisp pixel density.
    if (bufAlloc.scaleX + 0.01 < options.scaleX || bufAlloc.scaleY + 0.01 < options.scaleY) {
      padX = 0;
      padY = 0;
      bufCssW = w;
      bufCssH = h;
      bufAlloc = resolveBoundedCanvasAllocation({
        cssWidth: bufCssW,
        cssHeight: bufCssH,
        desiredScale,
        maxDimension: BITMAP_CACHE_MAX_DIMENSION,
        maxPixels: BITMAP_CACHE_MAX_PIXELS,
      });
    }

    const bufCtx = this.#ensureContext(this.#main, bufAlloc.pixelWidth, bufAlloc.pixelHeight, createSurface);
    if (!bufCtx) return paint();

    bufCtx.setTransform(bufAlloc.scaleX, 0, 0, bufAlloc.scaleY, 0, 0);
    bufCtx.clearRect(0, 0, bufCssW, bufCssH);
    const bufCamera = { k: camera.k, x: camera.x + padX, y: camera.y + padY };
    const bufView = sceneView(bufCamera, { width: bufCssW, height: bufCssH });
    const buffer = bufCtx as CanvasRenderingContext2D;
    buffer.save();
    buffer.transform(bufCamera.k, 0, 0, bufCamera.k, bufCamera.x, bufCamera.y);
    drawSceneMarks(buffer, bufCamera, scene, bufView);
    if (bakedNodeLabels !== undefined) drawSceneLabels(buffer, bufCamera, scene, bufView);
    buffer.restore();
    if (isLost(this.#main)) {
      this.#dropSurfaces();
      return paint();
    }

    if (this.#labels === 'painted') this.#labels = undefined;
    const picture = { ...state, camera: { ...camera }, padX, padY, bounds: sceneBounds(scene) };
    this.#picture = picture;
    show(picture, [-padX, -padY, bufCssW, bufCssH]);
    return 'cached-build';
  }
}
