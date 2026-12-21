/**
 * Renderer-agnostic, side-effect-free drawing primitives for `lr-graph`'s `renderer="canvas"`
 * scale path -- a plain 2D-canvas replacement for the per-node/per-link SVG DOM. Every value here
 * is already resolved (colors, fonts, world-space positions) by the caller; nothing in this module
 * touches `getComputedStyle()`, custom elements, or Lit -- it's a pure function library over a
 * `CanvasRenderingContext2D`, kept independent of `graph.class.ts` so it stays trivially testable
 * against a bare detached `<canvas>`.
 */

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
interface CanvasNodeLabel {
  x: number;
  y: number;
  text: string;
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
  expandIndicators?: CanvasExpandIndicator[];
  focusHalo?: CanvasRing;
  keyboardFocusRing?: CanvasRing;
  keyboardFocusLink?: CanvasFocusLink;
  keyboardFocusHull?: CanvasFocusHull;
  showNodeLabels: boolean;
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
/** World px radius of the "+" expand badge, shared with the SVG renderer. */
export const EXPAND_BADGE_R = 5;
/** Places the expand badge at the node's edge, diagonally upper-right. */
export const EXPAND_BADGE_OFFSET = Math.SQRT1_2;

/** Half the side of a square area-matched to a circle of radius `r` (side^2 = pi * r^2). */
export function shapeHalfSide(r: number): number {
  return (r * Math.sqrt(Math.PI)) / 2;
}

/** Traces a node outline onto a fresh `Path2D` or straight onto the context's current path. */
function traceShape(
  path: Path2D | CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  shape: CanvasNode['shape']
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

function drawArrowhead(ctx: CanvasRenderingContext2D, link: CanvasLink): void {
  const dx = link.x2 - link.x1;
  const dy = link.y2 - link.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const size = Math.max(6, link.width * 3);
  const bx = link.x2 - ux * size;
  const by = link.y2 - uy * size;
  const px = -uy;
  const py = ux;
  ctx.beginPath();
  ctx.moveTo(link.x2, link.y2);
  ctx.lineTo(bx + px * size * 0.4, by + py * size * 0.4);
  ctx.lineTo(bx - px * size * 0.4, by - py * size * 0.4);
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle as string;
  ctx.fill();
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  ring: CanvasRing,
  color: string,
  width: number
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawKeyboardFocusCue(
  ctx: CanvasRenderingContext2D,
  scene: CanvasScene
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

const labelWidths = new WeakMap<object, { text: string; font: string; width: number }>();
function measuredLabelWidth(ctx: CanvasRenderingContext2D, label: { text: string }, font: string): number {
  const cached = labelWidths.get(label);
  if (cached?.text === label.text && cached.font === font) return cached.width;
  const width = ctx.measureText(label.text).width;
  labelWidths.set(label, { text: label.text, font, width });
  return width;
}

/**
 * Draws one full frame: hulls -> links (+arrowheads) -> edge labels (halo then fill) -> nodes
 * (+selection stroke) -> node labels -> expand badges -> focus halo -> keyboard focus ring. `ctx` is expected to
 * already have the caller's own DPR scale applied; this function applies `camera` (pan/zoom) on
 * top via `ctx.transform()`, scoped to a `save()`/`restore()` pair so it never leaks into the
 * caller's own transform state.
 */
export function drawGraphScene(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: CanvasScene,
  viewport?: { width: number; height: number }
): void {
  const outside = (x1: number, y1: number, x2: number, y2: number, padding = 0): boolean => {
    if (!viewport) return false;
    const left = Math.min(x1, x2) - padding, right = Math.max(x1, x2) + padding;
    const top = Math.min(y1, y2) - padding, bottom = Math.max(y1, y2) + padding;
    return right * camera.k + camera.x < 0 || bottom * camera.k + camera.y < 0 ||
      left * camera.k + camera.x > viewport.width || top * camera.k + camera.y > viewport.height;
  };
  ctx.save();
  ctx.transform(camera.k, 0, 0, camera.k, camera.x, camera.y);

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
  const [thin, medium, thick] = scene.borderWidths ?? [1, 2, 3];
  const styleLink = (link: CanvasLink): void => {
    ctx.strokeStyle = link.selected ? scene.selectedColor : link.color;
    ctx.lineWidth = link.selected ? thick : link.width;
    ctx.setLineDash((link.dash ?? NO_DASH) as number[]);
    ctx.globalAlpha = link.dimmed ? dimmedOpacity : 1;
  };
  // Same-style runs share one stroke; skip width 0, which canvas ignores (keeping the last width).
  let style = '';
  ctx.beginPath();
  for (const link of scene.links) {
    if (link.width <= 0 || outside(link.x1, link.y1, link.x2, link.y2, Math.max(thick, link.width) * 3)) continue;
    const linkStyle = [link.selected || link.color, link.selected || link.width, link.dash, link.dimmed].join('|');
    if (linkStyle !== style) {
      ctx.stroke();
      ctx.beginPath();
      styleLink(link);
      style = linkStyle;
    }
    ctx.moveTo(link.x1, link.y1);
    ctx.lineTo(link.x2, link.y2);
  }
  ctx.stroke();
  for (const link of scene.links) {
    if (link.width <= 0 || !link.directed || outside(link.x1, link.y1, link.x2, link.y2, Math.max(6, link.width * 3))) continue;
    styleLink(link);
    drawArrowhead(ctx, link);
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);

  // One cull margin per frame: the font size does not change between labels.
  const labelCullMargin = Math.max(16, parseFloat(scene.font) || 16);
  if (scene.edgeLabels.length) {
    ctx.font = scene.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = thick;
    for (const label of scene.edgeLabels) {
      const width = measuredLabelWidth(ctx, label, scene.font);
      if (outside(label.x - width / 2, label.y, label.x + width / 2, label.y, labelCullMargin + thick)) continue;
      ctx.strokeStyle = scene.labelHaloColor;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillStyle = scene.labelColor;
      ctx.fillText(label.text, label.x, label.y);
    }
  }

  for (const node of scene.nodes) {
    if (outside(node.x, node.y, node.x, node.y, node.r * Math.SQRT2 + medium)) continue;
    ctx.globalAlpha = node.dimmed ? dimmedOpacity : 1;
    ctx.fillStyle = node.fill;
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

  if (scene.showNodeLabels && scene.nodeLabels.length) {
    ctx.font = scene.font;
    // Label coordinates are physical canvas positions immediately after each node. `start`
    // mirrors under an inherited RTL direction and paints back across the node; `left` keeps the
    // anchor physical while the canvas bidi algorithm still shapes the label text itself.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = scene.labelColor;
    for (const label of scene.nodeLabels) {
      const width = measuredLabelWidth(ctx, label, scene.font);
      if (outside(label.x, label.y, label.x + width, label.y, labelCullMargin)) continue;
      ctx.lineWidth = thick;
      ctx.strokeStyle = scene.labelHaloColor;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
    }
  }

  const expandIndicators = scene.expandIndicators ?? [];
  if (expandIndicators.length) {
    ctx.lineWidth = thin;
    for (const indicator of expandIndicators) {
      const bx = indicator.x + indicator.r * EXPAND_BADGE_OFFSET;
      const by = indicator.y - indicator.r * EXPAND_BADGE_OFFSET;
      if (outside(bx, by, bx, by, EXPAND_BADGE_R + thin)) continue;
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

  if (scene.focusHalo) drawRing(ctx, scene.focusHalo, scene.haloColor, medium);
  drawKeyboardFocusCue(ctx, scene);

  ctx.restore();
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
function minimumPickTarget(camera: CanvasCamera): number {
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
 * Picking geometry is drawn slightly fat (a caller typically pads node radius/link width a couple
 * of px) for touch/pointer comfort. Canvas always anti-aliases path edges, so an edge pixel holds a
 * blend of two pick colors that can spell an unrelated item: read a hit with `pickTargetAt()`,
 * never from a single pixel.
 */
export function drawPickingScene(
  ctx: CanvasRenderingContext2D,
  camera: CanvasCamera,
  scene: PickingScene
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
    ctx.strokeStyle = indexToPickColor(idx++);
    traceLinkTarget(ctx, link, minimum);
    ctx.stroke();
  }
  for (const node of scene.nodes) {
    ctx.fillStyle = indexToPickColor(idx++);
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
  y: number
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
  y: number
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
