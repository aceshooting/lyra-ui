/**
 * Hybrid transparent 2D Canvas overlay for crisp Unicode/RTL labels and WCAG focus rings on top
 * of the raw WebGL2 graph surface, driven by a bounded-cache screen-space `Gl2LabelGrid`.
 */

import type { Lyra3dState, Lyra3dStyle } from '../core/contract.js';
import { projectOrbitPoint, type Lyra3dOrbitCamera, type Lyra3dViewportSize } from '../core/orbit.js';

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
  private readonly grid = new Gl2LabelGrid();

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

  draw(container: HTMLElement, input: Gl2LabelDrawInput): void {
    const zoom = input.fittedDistance / Math.max(input.camera.distance, 1e-4);
    const showLabels =
      Boolean(input.labels && input.labels.length > 0) &&
      input.nodeLabels !== 'none' &&
      (input.nodeLabels === 'always' || zoom >= 0.5);
    const hasFocus = input.state.focus >= 0 && input.state.focus < input.nodeCount;
    if (!showLabels && !hasFocus) {
      if (this.canvas && this.ctx) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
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
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pixelW, pixelH);
    }
    ctx.setTransform(pixelW / cssW, 0, 0, pixelH / cssH, 0, 0);

    const fontSize = Math.max(1, input.style.fontSize || 12);
    const font = `${fontSize}px ${input.style.fontFamily || 'system-ui, sans-serif'}`;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.direction = input.style.direction === 'rtl' ? 'rtl' : 'ltr';

    if (showLabels && input.labels) {
      this.grid.clear();
      const margin = Math.max(24, fontSize * 2);
      for (let i = 0; i < input.nodeCount; i++) {
        const text = input.labels[i];
        if (!text) continue;
        const projected = projectOrbitPoint(
          { x: input.positions[i * 3]!, y: input.positions[i * 3 + 1]!, z: input.positions[i * 3 + 2]! },
          input.camera,
          input.viewport,
        );
        if (!projected) continue;
        if (projected.x < -margin || projected.x > cssW + margin || projected.y < -margin || projected.y > cssH + margin) {
          continue;
        }
        const diameter = input.sizes?.[i] ?? input.style.pointSize;
        const radiusPx = input.sizeUnits === 'world' ? (diameter * 0.5) * projected.scale : diameter * 0.5;
        const selected = input.state.selected.has(i);
        const focused = input.state.focus === i;
        const hovered = input.state.hover === i;
        const priority =
          (selected ? 1_000_000 : 0) +
          (focused ? 900_000 : 0) +
          (hovered ? 500_000 : 0) +
          (input.degrees[i] ?? 0) * 100 +
          radiusPx;
        this.grid.insert({
          index: i,
          x: projected.x + radiusPx + 4,
          y: projected.y,
          radiusPx,
          text,
          priority,
          dimmed: !selected && !hovered && !focused && input.state.dimmed.has(i),
        });
      }

      const winners = this.grid.collect(DEFAULT_CELL_CAP, Math.max(1, input.labelLimit));
      ctx.textAlign = 'left';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      for (const item of winners) {
        const width = this.widths.measure(ctx, font, item.text);
        if (item.x > cssW || item.x + width < 0) continue;
        ctx.globalAlpha = item.dimmed && !input.style.forcedColors ? input.dimmedOpacity : 1;
        ctx.strokeStyle = input.style.background === 'rgba(0, 0, 0, 0)' ? 'rgba(255, 255, 255, 0.85)' : input.style.background;
        ctx.strokeText(item.text, item.x, item.y);
        ctx.fillStyle = input.style.foreground;
        ctx.fillText(item.text, item.x, item.y);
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
      }
    }
  }

  dispose(): void {
    this.widths.clear();
    this.grid.clear();
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}
