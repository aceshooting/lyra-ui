/**
 * GPU data textures (`RGBA32F`, 2 texels per item) backing raw WebGL2 instanced graph rendering.
 * Nodes and edges live in flat CPU `Float32Array` mirrors with per-row dirty tracking so position
 * or visual-state updates upload only modified rows via `gl.texSubImage2D` — moving nodes requires
 * zero edge buffer rebuilds because the edge shader fetches live endpoints from `NodeDataTexture`.
 */

export const GL2_TEX_WIDTH = 2048;
export const GL2_ITEMS_PER_ROW = GL2_TEX_WIDTH / 2;
export const GL2_FLOATS_PER_ITEM = 8;

export const GL2_STATE_SELECTED = 1;
export const GL2_STATE_DIMMED = 2;
export const GL2_STATE_HOVER = 4;
export const GL2_STATE_FOCUS = 8;

export const GL2_EDGE_DIRECTED = 1;
export const GL2_EDGE_DANGLING = 2;

const MAX_DISJOINT_DIRTY_RUNS = 8;

const clampByte = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value * 255)));
};

/** Exact 24-bit RGB integer stored losslessly in IEEE-754 float32 mantissa (`0..16,777,215`). */
export function packRgb24(r: number, g: number, b: number): number {
  return (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b);
}

/** Packs edge flags and dash lengths (`0..255` CSS px) into an exact 18-bit float32 integer. */
export function packEdgeFlags(directed: boolean, dangling: boolean, dashOn: number, dashOff: number): number {
  const on = Number.isFinite(dashOn) ? Math.max(0, Math.min(255, Math.round(dashOn))) : 0;
  const off = Number.isFinite(dashOff) ? Math.max(0, Math.min(255, Math.round(dashOff))) : 0;
  return (directed ? GL2_EDGE_DIRECTED : 0) | (dangling ? GL2_EDGE_DANGLING : 0) | (on << 2) | (off << 10);
}

class PackedDataTexture {
  count = 0;
  rows = 1;
  data: Float32Array = new Float32Array(GL2_TEX_WIDTH * 4);
  texture: WebGLTexture | null = null;
  private allocatedRows = 0;
  private dirtyMinRow = 0;
  private dirtyMaxRow = 0;
  private dirtyRows: Uint8Array = new Uint8Array(1);
  private readonly runStarts = new Int32Array(MAX_DISJOINT_DIRTY_RUNS);
  private readonly runEnds = new Int32Array(MAX_DISJOINT_DIRTY_RUNS);

  resize(itemCount: number): void {
    const safeCount = Math.max(0, Math.floor(itemCount));
    const nextRows = Math.max(1, Math.ceil(Math.max(1, safeCount) / GL2_ITEMS_PER_ROW));
    this.count = safeCount;
    if (nextRows !== this.rows || this.data.length !== nextRows * GL2_TEX_WIDTH * 4) {
      this.rows = nextRows;
      this.data = new Float32Array(nextRows * GL2_TEX_WIDTH * 4);
      this.dirtyRows = new Uint8Array(nextRows);
      this.allocatedRows = 0;
    } else {
      this.data.fill(0);
    }
    this.markAllDirty();
  }

  markRowDirty(index: number): void {
    const row = index >>> 10;
    if (row < 0 || row >= this.rows) return;
    this.dirtyRows[row] = 1;
    if (row < this.dirtyMinRow) this.dirtyMinRow = row;
    if (row > this.dirtyMaxRow) this.dirtyMaxRow = row;
  }

  markAllDirty(): void {
    this.dirtyRows.fill(1);
    this.dirtyMinRow = 0;
    this.dirtyMaxRow = this.rows - 1;
  }

  hasDirtyRows(): boolean {
    return this.dirtyMinRow <= this.dirtyMaxRow || this.allocatedRows !== this.rows || this.texture === null;
  }

  dirtyRowSpan(): { readonly minRow: number; readonly maxRow: number } | null {
    if (this.dirtyMinRow > this.dirtyMaxRow) return null;
    return { minRow: this.dirtyMinRow, maxRow: this.dirtyMaxRow };
  }

  /** Uploads full texture on first bind/resize, or coalesced dirty row runs via `texSubImage2D`. */
  sync(gl: WebGL2RenderingContext, unit: number): WebGLTexture | null {
    if (gl.isContextLost()) return null;
    gl.activeTexture(gl.TEXTURE0 + unit);
    let created = false;
    if (!this.texture) {
      this.texture = gl.createTexture();
      if (!this.texture) return null;
      created = true;
      this.allocatedRows = 0;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (created) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (this.allocatedRows !== this.rows) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, GL2_TEX_WIDTH, this.rows, 0, gl.RGBA, gl.FLOAT, this.data);
      this.allocatedRows = this.rows;
      this.dirtyRows.fill(0);
      this.dirtyMinRow = this.rows;
      this.dirtyMaxRow = -1;
      return this.texture;
    }
    if (this.dirtyMinRow <= this.dirtyMaxRow) {
      const minRow = Math.max(0, this.dirtyMinRow);
      const maxRow = Math.min(this.rows - 1, this.dirtyMaxRow);
      const rowFloats = GL2_TEX_WIDTH * 4;
      let runCount = 0;
      let dirtyTotal = 0;
      let row = minRow;
      while (row <= maxRow) {
        if (this.dirtyRows[row] === 0) {
          row++;
          continue;
        }
        const start = row;
        while (row <= maxRow && this.dirtyRows[row] !== 0) row++;
        const end = row - 1;
        dirtyTotal += end - start + 1;
        if (runCount < MAX_DISJOINT_DIRTY_RUNS) {
          this.runStarts[runCount] = start;
          this.runEnds[runCount] = end;
        }
        runCount++;
      }
      if (runCount > 0 && runCount <= MAX_DISJOINT_DIRTY_RUNS && dirtyTotal < maxRow - minRow + 1) {
        for (let r = 0; r < runCount; r++) {
          const start = this.runStarts[r]!;
          const end = this.runEnds[r]!;
          const slice = this.data.subarray(start * rowFloats, (end + 1) * rowFloats);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, start, GL2_TEX_WIDTH, end - start + 1, gl.RGBA, gl.FLOAT, slice);
        }
      } else {
        const slice = this.data.subarray(minRow * rowFloats, (maxRow + 1) * rowFloats);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, minRow, GL2_TEX_WIDTH, maxRow - minRow + 1, gl.RGBA, gl.FLOAT, slice);
      }
      this.dirtyRows.fill(0, minRow, maxRow + 1);
      this.dirtyMinRow = this.rows;
      this.dirtyMaxRow = -1;
    }
    return this.texture;
  }

  /** Drops GPU handle references after context loss while keeping CPU data intact for restore. */
  resetContext(): void {
    this.texture = null;
    this.allocatedRows = 0;
    this.markAllDirty();
  }

  dispose(gl: WebGL2RenderingContext | null): void {
    if (gl && this.texture && !gl.isContextLost()) gl.deleteTexture(this.texture);
    this.texture = null;
    this.allocatedRows = 0;
    this.count = 0;
    this.rows = 1;
    this.data = new Float32Array(0);
    this.dirtyRows = new Uint8Array(0);
    this.dirtyMinRow = 1;
    this.dirtyMaxRow = -1;
  }
}

/**
 * Node `RGBA32F` texture (2 texels per node):
 * - Texel 0: `(x, y, z, radius)`
 * - Texel 1: `(rgb24, alpha, shape + expandable * 8, stateFlags)`
 */
export class NodeDataTexture extends PackedDataTexture {
  setNode(
    index: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    rgb24: number,
    alpha: number,
    shape: number,
    expandable: boolean,
    stateFlags: number,
  ): void {
    if (index < 0 || index >= this.count) return;
    const base = index * GL2_FLOATS_PER_ITEM;
    const d = this.data;
    const fx = Math.fround(x);
    const fy = Math.fround(y);
    const fz = Math.fround(z);
    const fr = Math.fround(radius);
    const fa = Math.fround(alpha);
    const packedShape = (shape & 3) + (expandable ? 8 : 0);
    if (
      d[base] === fx &&
      d[base + 1] === fy &&
      d[base + 2] === fz &&
      d[base + 3] === fr &&
      d[base + 4] === rgb24 &&
      d[base + 5] === fa &&
      d[base + 6] === packedShape &&
      d[base + 7] === stateFlags
    ) {
      return;
    }
    d[base] = fx;
    d[base + 1] = fy;
    d[base + 2] = fz;
    d[base + 3] = fr;
    d[base + 4] = rgb24;
    d[base + 5] = fa;
    d[base + 6] = packedShape;
    d[base + 7] = stateFlags;
    this.markRowDirty(index);
  }

  setPosition(index: number, x: number, y: number, z: number): void {
    if (index < 0 || index >= this.count) return;
    const base = index * GL2_FLOATS_PER_ITEM;
    const d = this.data;
    const fx = Math.fround(x);
    const fy = Math.fround(y);
    const fz = Math.fround(z);
    if (d[base] === fx && d[base + 1] === fy && d[base + 2] === fz) return;
    d[base] = fx;
    d[base + 1] = fy;
    d[base + 2] = fz;
    this.markRowDirty(index);
  }

  setPositions(positions: Float32Array): void {
    const count = Math.min(this.count, Math.floor(positions.length / 3));
    const d = this.data;
    for (let i = 0; i < count; i++) {
      const base = i * GL2_FLOATS_PER_ITEM;
      const p = i * 3;
      const x = positions[p]!;
      const y = positions[p + 1]!;
      const z = positions[p + 2]!;
      if (d[base] === x && d[base + 1] === y && d[base + 2] === z) continue;
      d[base] = x;
      d[base + 1] = y;
      d[base + 2] = z;
      this.markRowDirty(i);
    }
  }

  setStateFlags(index: number, stateFlags: number): void {
    if (index < 0 || index >= this.count) return;
    const base = index * GL2_FLOATS_PER_ITEM;
    if (this.data[base + 7] === stateFlags) return;
    this.data[base + 7] = stateFlags;
    this.markRowDirty(index);
  }
}

/**
 * Edge `RGBA32F` texture (2 texels per edge):
 * - Texel 0: `(sourceIndex, targetIndex, width, packedFlags)`
 * - Texel 1: `(rgb24, alpha, curvature, stateFlags)`
 */
export class EdgeDataTexture extends PackedDataTexture {
  setEdge(
    index: number,
    sourceIndex: number,
    targetIndex: number,
    width: number,
    packedFlags: number,
    rgb24: number,
    alpha: number,
    curvature: number,
    stateFlags: number,
  ): void {
    if (index < 0 || index >= this.count) return;
    const base = index * GL2_FLOATS_PER_ITEM;
    const d = this.data;
    const fw = Math.fround(width);
    const fa = Math.fround(alpha);
    const fc = Math.fround(curvature);
    if (
      d[base] === sourceIndex &&
      d[base + 1] === targetIndex &&
      d[base + 2] === fw &&
      d[base + 3] === packedFlags &&
      d[base + 4] === rgb24 &&
      d[base + 5] === fa &&
      d[base + 6] === fc &&
      d[base + 7] === stateFlags
    ) {
      return;
    }
    d[base] = sourceIndex;
    d[base + 1] = targetIndex;
    d[base + 2] = fw;
    d[base + 3] = packedFlags;
    d[base + 4] = rgb24;
    d[base + 5] = fa;
    d[base + 6] = fc;
    d[base + 7] = stateFlags;
    this.markRowDirty(index);
  }

  setStateFlags(index: number, stateFlags: number): void {
    if (index < 0 || index >= this.count) return;
    const base = index * GL2_FLOATS_PER_ITEM;
    if (this.data[base + 7] === stateFlags) return;
    this.data[base + 7] = stateFlags;
    this.markRowDirty(index);
  }
}
