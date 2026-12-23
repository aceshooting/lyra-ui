/**
 * Hybrid transparent 2D Canvas overlay for crisp Unicode/RTL labels and WCAG focus rings on top
 * of the raw WebGL2 graph surface, driven by a zero-allocation flat top-2 screen-space grid.
 */

import type { Lyra3dState, Lyra3dStyle } from '../core/contract.js';
import { LYRA_3D_FIELD_OF_VIEW, orbitNearPlane, projectOrbitPoint, type Lyra3dOrbitCamera, type Lyra3dViewportSize } from '../core/orbit.js';

const TEXT_WIDTH_LRU_MAX = 4096;
const DEFAULT_CELL_PX = 128;
const DEFAULT_CELL_CAP = 2;

export interface Gl2LabelCandidate {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  readonly text: string;
  readonly priority: number;
  readonly dimmed: boolean;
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
  readonly style: Lyra3dStyle;
  readonly state: Lyra3dState;
  readonly dimmedOpacity: number;
  readonly labelLimit: number;
}

/** Bounded LRU text-width cache keyed on `${font}\0${text}` (cap 4096). */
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

/**
 * Spatial cell bucket grid that prioritizes selected > focused > hovered > degree/radius
 * and caps visible labels per cell so 100k-node graphs stay legible and fast.
 */
export class Gl2LabelGrid {
  private readonly buckets = new Map<number, Gl2LabelCandidate[]>();
  private readonly cellPx: number;

  constructor(cellPx = DEFAULT_CELL_PX) {
    this.cellPx = Math.max(32, cellPx);
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(candidate: Gl2LabelCandidate): void {
    const cx = Math.floor(candidate.x / this.cellPx);
    const cy = Math.floor(candidate.y / this.cellPx);
    const key = ((cx + 0x40000) * 0x80000) + (cy + 0x40000);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(candidate);
  }

  collect(maxPerCell = DEFAULT_CELL_CAP, totalCap = 256): Gl2LabelCandidate[] {
    const selected: Gl2LabelCandidate[] = [];
    for (const bucket of this.buckets.values()) {
      if (bucket.length > 1) bucket.sort((a, b) => b.priority - a.priority);
      const take = Math.min(bucket.length, maxPerCell);
      for (let i = 0; i < take; i++) selected.push(bucket[i]!);
    }
    if (selected.length > totalCap) {
      selected.sort((a, b) => b.priority - a.priority);
      selected.length = totalCap;
    }
    return selected;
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
    const showLabels =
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

    const dpr = Math.max(0.25, Math.min(4, input.style.devicePixelRatio || 1));
    const cssW = Math.max(1, input.viewport.width);
    const cssH = Math.max(1, input.viewport.height);
    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    } else if (this.hasContent) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pixelW, pixelH);
    }
    ctx.setTransform(pixelW / cssW, 0, 0, pixelH / cssH, 0, 0);

    const fontSize = Math.max(1, input.style.fontSize || 12);
    const font = `${fontSize}px ${input.style.fontFamily || 'system-ui, sans-serif'}`;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.direction = input.style.direction === 'rtl' ? 'rtl' : 'ltr';
    let drew = false;

    if (showLabels && input.labels) {
      const margin = Math.max(24, fontSize * 2);
      const cols = Math.max(1, Math.ceil((cssW + margin * 2) / DEFAULT_CELL_PX));
      const rows = Math.max(1, Math.ceil((cssH + margin * 2) / DEFAULT_CELL_PX));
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
      const invCell = 1 / DEFAULT_CELL_PX;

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
        const diameter = sizes?.[i] ?? defaultDiameter;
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
        const lx = px + radiusPx + 4;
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
      const limit = Math.max(1, input.labelLimit);
      if (winnerCount > limit) {
        winnerSlots.subarray(0, winnerCount).sort((a, b) => cellPrio[b]! - cellPrio[a]!);
        winnerCount = limit;
      }

      ctx.textAlign = 'left';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      const strokeBg = input.style.background === 'rgba(0, 0, 0, 0)' ? 'rgba(255, 255, 255, 0.85)' : input.style.background;
      ctx.strokeStyle = strokeBg;
      ctx.fillStyle = input.style.foreground;
      for (let w = 0; w < winnerCount; w++) {
        const slot = winnerSlots[w]!;
        const x = cellX[slot]!;
        const y = cellY[slot]!;
        const text = labels[cellIdx[slot]!]!;
        const width = this.widths.measure(ctx, font, text);
        if (x > cssW || x + width < 0) continue;
        ctx.globalAlpha = cellDimmed[slot] !== 0 && !input.style.forcedColors ? input.dimmedOpacity : 1;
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
        input.viewport,
      );
      if (projected) {
        const diameter = input.sizes?.[i] ?? input.style.pointSize;
        const radiusPx = input.sizeUnits === 'world' ? (diameter * 0.5) * projected.scale : diameter * 0.5;
        ctx.strokeStyle = input.style.focus;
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
