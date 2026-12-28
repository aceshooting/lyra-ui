/**
 * Hybrid transparent 2D Canvas overlay for crisp Unicode/RTL labels and WCAG focus rings on top
 * of the raw WebGL2 graph surface, driven by a zero-allocation flat top-2 screen-space grid.
 */

import type { Lyra3dState } from '../core/contract.js';
import { LYRA_3D_FIELD_OF_VIEW, orbitNearPlane, projectOrbitPoint, type Lyra3dOrbitCamera, type Lyra3dViewportSize } from '../core/orbit.js';
import type { Lyra3dRgba, ResolvedLyra3dStyle } from '../core/style.js';
import { cappedPixelRatio, shrinkBackingHeight } from '../core/viewport-sizing.js';

const TEXT_WIDTH_LRU_MAX = 4096;
const DEFAULT_CELL_PX = 128;
const DEFAULT_CELL_CAP = 2;
const MAX_GRID_CELLS = 4096;

function rgbaCss(color: Lyra3dRgba): string {
  return `rgba(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}, ${color.a})`;
}

function labelHaloCss(style: ResolvedLyra3dStyle): string {
  if (style.background.a >= 0.5) return rgbaCss(style.background);
  const { r, g, b } = style.foreground;
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > Math.sqrt(0.05 * 1.05) - 0.05 ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.85)';
}

export interface Gl2LabelDrawInput {
  readonly nodeCount: number;
  readonly positions: Float32Array;
  readonly sizes?: Float32Array;
  readonly sizeUnits: 'css' | 'world';
  readonly labels?: readonly string[];
  readonly nodeLabels: 'always' | 'zoom' | 'none';
  readonly degrees: Uint32Array;
  readonly camera: Lyra3dOrbitCamera;
  readonly fittedDistance: number;
  readonly viewport: Lyra3dViewportSize;
  readonly style: ResolvedLyra3dStyle;
  readonly state: Lyra3dState;
  readonly dimmedOpacity: number;
  readonly labelLimit: number;
  /** Largest canvas edge the graph's GPU accepts; the default cap applies when absent. */
  readonly maxBackingAxis?: number | undefined;
}

/** @internal Bounded LRU text-width cache keyed on `${font}\0${text}` (cap 4096). */
export class Gl2TextWidthCache {
  private readonly cache = new Map<string, number>();
  private readonly maxEntries: number;

  constructor(maxEntries = TEXT_WIDTH_LRU_MAX) {
    this.maxEntries = maxEntries;
  }

  get size(): number {
    return this.cache.size;
  }

  measure(ctx: CanvasRenderingContext2D, font: string, text: string): number {
    const key = `${font}\0${text}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const measured = ctx.measureText(text)?.width;
    const width = typeof measured === 'number' && Number.isFinite(measured) ? measured : text.length * 7;
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, width);
    return width;
  }

  clear(): void {
    this.cache.clear();
  }
}

export class Gl2LabelOverlay {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private readonly widths = new Gl2TextWidthCache();
  private hasContent = false;
  private slotCapacity = 0;
  private cellIdx = new Int32Array(0);
  private cellPrio = new Float64Array(0);
  private cellX = new Float32Array(0);
  private cellY = new Float32Array(0);
  private cellDimmed = new Uint8Array(0);
  private winnerSlots = new Int32Array(0);

  private ensureCanvas(container: HTMLElement): CanvasRenderingContext2D | null {
    if (!this.canvas) {
      const doc = container.ownerDocument ?? globalThis.document;
      const canvas = doc.createElement('canvas');
      canvas.setAttribute?.('data-gl2-labels', '');
      canvas.setAttribute?.('aria-hidden', 'true');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      container.append(canvas);
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
    }
    return this.ctx;
  }

  private prepareCells(totalCells: number): number {
    const slots = totalCells * DEFAULT_CELL_CAP;
    if (slots > this.slotCapacity) {
      this.slotCapacity = slots;
      this.cellIdx = new Int32Array(slots);
      this.cellPrio = new Float64Array(slots);
      this.cellX = new Float32Array(slots);
      this.cellY = new Float32Array(slots);
      this.cellDimmed = new Uint8Array(slots);
      this.winnerSlots = new Int32Array(slots);
    }
    this.cellIdx.fill(-1, 0, slots);
    this.cellPrio.fill(-Infinity, 0, slots);
    return slots;
  }

  /** Clears painted overlay content at most once while idle or during active camera motion. */
  clear(): void {
    if (!this.hasContent || !this.canvas || !this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasContent = false;
  }

  draw(container: HTMLElement, input: Gl2LabelDrawInput): void {
    const zoom = input.fittedDistance / Math.max(input.camera.distance, 1e-4);
    const limit = Number.isFinite(input.labelLimit) ? Math.max(0, Math.min(20_000, Math.floor(input.labelLimit))) : 256;
    const showLabels =
      limit > 0 &&
      Boolean(input.labels && input.labels.length > 0) &&
      input.nodeLabels !== 'none' &&
      (input.nodeLabels === 'always' || zoom >= 0.5);
    const hasFocus = input.state.focus >= 0 && input.state.focus < input.nodeCount;
    if (!showLabels && !hasFocus) {
      this.clear();
      return;
    }

    const ctx = this.ensureCanvas(container);
    if (!ctx || !this.canvas) return;

    const cssW = Math.max(1, Number.isFinite(input.viewport.width) ? input.viewport.width : 1);
    const cssH = Math.max(1, Number.isFinite(input.viewport.height) ? input.viewport.height : 1);
    // The same limits as the graph canvas below it, so labels are as sharp as the nodes.
    const ratio = cappedPixelRatio(cssW, cssH, input.style.devicePixelRatio, input.maxBackingAxis);
    const pixelW = Math.max(1, Math.floor(cssW * ratio));
    const pixelH = Math.max(1, Math.floor(cssH * ratio));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      shrinkBackingHeight(this.canvas, pixelH);
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    } else if (this.hasContent) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pixelW, pixelH);
    }
    ctx.setTransform(pixelW / cssW, 0, 0, pixelH / cssH, 0, 0);

    const fontSize = input.style.fontSize;
    const font = `${fontSize}px ${input.style.fontFamily}`;
    const rtl = input.style.direction === 'rtl';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    let drew = false;

    if (showLabels && input.labels) {
      const margin = Math.max(24, fontSize * 2);
      const spanW = cssW + margin * 2;
      const spanH = cssH + margin * 2;
      let cellPx = DEFAULT_CELL_PX;
      let cols = Math.max(1, Math.ceil(spanW / cellPx));
      let rows = Math.max(1, Math.ceil(spanH / cellPx));
      if (cols * rows > MAX_GRID_CELLS) {
        cellPx = Math.max(DEFAULT_CELL_PX, Math.sqrt((spanW * spanH) / MAX_GRID_CELLS));
        cols = Math.max(1, Math.ceil(spanW / cellPx));
        rows = Math.max(1, Math.ceil(spanH / cellPx));
        while (cols * rows > MAX_GRID_CELLS) {
          cellPx *= 1.25;
          cols = Math.max(1, Math.ceil(spanW / cellPx));
          rows = Math.max(1, Math.ceil(spanH / cellPx));
        }
      }
      const totalSlots = this.prepareCells(cols * rows);
      const cellIdx = this.cellIdx;
      const cellPrio = this.cellPrio;
      const cellX = this.cellX;
      const cellY = this.cellY;
      const cellDimmed = this.cellDimmed;

      const { camera, positions, sizes, degrees, labels, state, style } = input;
      const cy = Math.cos(camera.yaw);
      const sy = Math.sin(camera.yaw);
      const cp = Math.cos(camera.pitch);
      const sp = Math.sin(camera.pitch);
      const tx = camera.target.x;
      const ty = camera.target.y;
      const tz = camera.target.z;
      const dist = camera.distance;
      const near = orbitNearPlane(camera);
      const focalPx = cssH / (2 * Math.tan(LYRA_3D_FIELD_OF_VIEW * 0.5));
      const halfW = cssW * 0.5;
      const halfH = cssH * 0.5;
      const worldSized = input.sizeUnits === 'world';
      const defaultDiameter = style.pointSize;
      const hasSelected = state.selected.size > 0;
      const hasDimmed = state.dimmed.size > 0;
      const focusIdx = state.focus;
      const hoverIdx = state.hover;
      const invCell = 1 / cellPx;

      for (let i = 0; i < input.nodeCount; i++) {
        const text = labels[i];
        if (!text) continue;
        const p3 = i * 3;
        const dx = positions[p3]! - tx;
        const dy = positions[p3 + 1]! - ty;
        const dz = positions[p3 + 2]! - tz;
        const rx = cy * dx - sy * dz;
        const rz = sy * dx + cy * dz;
        const eyeZ = dist - (sp * dy + cp * rz);
        if (!(eyeZ >= near)) continue;
        const scale = focalPx / eyeZ;
        const px = halfW + rx * scale;
        const py = halfH + (cp * dy - sp * rz) * scale;
        if (px < -margin || px > cssW + margin || py < -margin || py > cssH + margin) {
          continue;
        }
        const rawDiameter = sizes?.[i] ?? defaultDiameter;
        const diameter = Number.isFinite(rawDiameter) && rawDiameter >= 0 ? rawDiameter : defaultDiameter;
        const radiusPx = worldSized ? (diameter * 0.5) * scale : diameter * 0.5;
        const selected = hasSelected && state.selected.has(i);
        const focused = focusIdx === i;
        const hovered = hoverIdx === i;
        const priority =
          (selected ? 1_000_000 : 0) +
          (focused ? 900_000 : 0) +
          (hovered ? 500_000 : 0) +
          (degrees[i] ?? 0) * 100 +
          radiusPx;
        const lx = rtl ? px - radiusPx - 4 : px + radiusPx + 4;
        const gx = Math.max(0, Math.min(cols - 1, Math.floor((lx + margin) * invCell)));
        const gy = Math.max(0, Math.min(rows - 1, Math.floor((py + margin) * invCell)));
        const s0 = (gy * cols + gx) * DEFAULT_CELL_CAP;
        const s1 = s0 + 1;
        if (priority <= cellPrio[s1]!) continue;
        const dimmed = hasDimmed && !selected && !hovered && !focused && state.dimmed.has(i) ? 1 : 0;
        if (priority > cellPrio[s0]!) {
          cellIdx[s1] = cellIdx[s0]!;
          cellPrio[s1] = cellPrio[s0]!;
          cellX[s1] = cellX[s0]!;
          cellY[s1] = cellY[s0]!;
          cellDimmed[s1] = cellDimmed[s0]!;
          cellIdx[s0] = i;
          cellPrio[s0] = priority;
          cellX[s0] = lx;
          cellY[s0] = py;
          cellDimmed[s0] = dimmed;
        } else {
          cellIdx[s1] = i;
          cellPrio[s1] = priority;
          cellX[s1] = lx;
          cellY[s1] = py;
          cellDimmed[s1] = dimmed;
        }
      }

      const winnerSlots = this.winnerSlots;
      let winnerCount = 0;
      for (let s = 0; s < totalSlots; s++) {
        if (cellIdx[s]! >= 0) winnerSlots[winnerCount++] = s;
      }
      if (winnerCount > limit) {
        winnerSlots.subarray(0, winnerCount).sort((a, b) => cellPrio[b]! - cellPrio[a]!);
        winnerCount = limit;
      }

      const dimmedOpacity = Number.isFinite(input.dimmedOpacity) ? Math.max(0, Math.min(1, input.dimmedOpacity)) : 0.35;
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = labelHaloCss(input.style);
      ctx.fillStyle = rgbaCss(input.style.foreground);
      for (let w = 0; w < winnerCount; w++) {
        const slot = winnerSlots[w]!;
        const x = cellX[slot]!;
        const y = cellY[slot]!;
        const text = labels[cellIdx[slot]!]!;
        const width = this.widths.measure(ctx, font, text);
        if (rtl ? (x < 0 || x - width > cssW) : (x > cssW || x + width < 0)) continue;
        ctx.globalAlpha = cellDimmed[slot] !== 0 && !input.style.forcedColors ? dimmedOpacity : 1;
        ctx.strokeText(text, x, y);
        ctx.fillText(text, x, y);
        drew = true;
      }
      ctx.globalAlpha = 1;
    }

    if (hasFocus) {
      const i = input.state.focus;
      const projected = projectOrbitPoint(
        { x: input.positions[i * 3]!, y: input.positions[i * 3 + 1]!, z: input.positions[i * 3 + 2]! },
        input.camera,
        { width: cssW, height: cssH },
      );
      if (projected) {
        const rawDiameter = input.sizes?.[i] ?? input.style.pointSize;
        const diameter = Number.isFinite(rawDiameter) && rawDiameter >= 0 ? rawDiameter : input.style.pointSize;
        const radiusPx = input.sizeUnits === 'world' ? (diameter * 0.5) * projected.scale : diameter * 0.5;
        ctx.strokeStyle = rgbaCss(input.style.focus);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(projected.x, projected.y, Math.max(6, radiusPx + 4), 0, Math.PI * 2);
        ctx.stroke();
        drew = true;
      }
    }
    this.hasContent = drew;
  }

  dispose(): void {
    this.widths.clear();
    this.hasContent = false;
    this.slotCapacity = 0;
    this.cellIdx = new Int32Array(0);
    this.cellPrio = new Float64Array(0);
    this.cellX = new Float32Array(0);
    this.cellY = new Float32Array(0);
    this.cellDimmed = new Uint8Array(0);
    this.winnerSlots = new Int32Array(0);
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}
