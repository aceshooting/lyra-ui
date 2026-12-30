/**
 * Persistent half-resolution WebGL2 picking FBO (`ceil(w*dpr/2) x ceil(h*dpr/2)`) plus
 * non-blocking async `PIXEL_PACK_BUFFER` + `gl.fenceSync()` hover readback so pointer hover
 * never triggers a synchronous GPU pipeline stall.
 */

import { backingStoreAxisLimit, cappedPixelRatio } from '../core/viewport-sizing.js';

const MAX_FENCE_WAIT_FRAMES = 30;

interface AsyncPickSlot {
  buffer: WebGLBuffer | null;
  fence: WebGLSync | null;
  inFlight: boolean;
  seq: number;
  generation: number;
  waitFrames: number;
}

/** @internal */
export function decodeGl2PickPixel(rgba: Uint8Array): number | null {
  const encoded = ((rgba[0] ?? 0) << 16) | ((rgba[1] ?? 0) << 8) | (rgba[2] ?? 0);
  return encoded > 0 ? encoded - 1 : null;
}

export class Gl2Picker {
  private fbo: WebGLFramebuffer | null = null;
  private colorTex: WebGLTexture | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private width = 0;
  private height = 0;
  private dirty = true;
  private generation = 0;
  private nextSeq = 0;
  private readonly slots: [AsyncPickSlot, AsyncPickSlot] = [
    { buffer: null, fence: null, inFlight: false, seq: 0, generation: 0, waitFrames: 0 },
    { buffer: null, fence: null, inFlight: false, seq: 0, generation: 0, waitFrames: 0 },
  ];
  private activeSlot = 0;
  private readonly pixel = new Uint8Array(4);
  private readonly syncPixel = new Uint8Array(4);

  get pickWidth(): number { return this.width; }
  get pickHeight(): number { return this.height; }
  get isDirty(): boolean { return this.dirty; }

  markDirty(): void {
    this.dirty = true;
  }

  /** Invalidates all in-flight async hover readbacks and deletes their sync fences on a live context. */
  cancelAsyncHover(gl?: WebGL2RenderingContext | null): void {
    this.generation += 1;
    const live = Boolean(gl && !gl.isContextLost());
    for (const slot of this.slots) {
      if (slot.fence && live) gl!.deleteSync(slot.fence);
      slot.fence = null;
      slot.inFlight = false;
      slot.waitFrames = 0;
    }
  }

  private ensureTarget(gl: WebGL2RenderingContext, cssWidth: number, cssHeight: number, dpr: number): boolean {
    if (gl.isContextLost()) return false;
    const maxAxis = backingStoreAxisLimit(gl);
    const safeW = Math.min(Number.MAX_VALUE, Math.max(1, Number.isFinite(cssWidth) ? cssWidth : 1));
    const safeH = Math.min(Number.MAX_VALUE, Math.max(1, Number.isFinite(cssHeight) ? cssHeight : 1));
    const safeDpr = Number.isFinite(dpr) && dpr > 0 ? Math.min(4, dpr) : 1;
    const ratio = cappedPixelRatio(safeW, safeH, safeDpr, maxAxis);
    const nextW = Math.max(1, Math.min(maxAxis, Math.ceil(safeW * ratio * 0.5)));
    const nextH = Math.max(1, Math.min(maxAxis, Math.ceil(safeH * ratio * 0.5)));
    if (this.fbo && this.colorTex && this.depthRb && this.width === nextW && this.height === nextH) {
      return true;
    }
    this.disposeTargets(gl);
    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    const rb = gl.createRenderbuffer();
    if (!fbo || !tex || !rb) {
      if (fbo) gl.deleteFramebuffer(fbo);
      if (tex) gl.deleteTexture(tex);
      if (rb) gl.deleteRenderbuffer(rb);
      return false;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, nextW, nextH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, nextW, nextH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(rb);
      return false;
    }
    this.fbo = fbo;
    this.colorTex = tex;
    this.depthRb = rb;
    this.width = nextW;
    this.height = nextH;
    this.dirty = true;
    return true;
  }

  private beginPass(gl: WebGL2RenderingContext): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  private ensureRendered(
    gl: WebGL2RenderingContext,
    cssWidth: number,
    cssHeight: number,
    dpr: number,
    renderPass: (pickW: number, pickH: number) => void,
  ): boolean {
    if (!this.ensureTarget(gl, cssWidth, cssHeight, dpr)) return false;
    if (!this.dirty) return true;
    this.beginPass(gl);
    renderPass(this.width, this.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.dirty = false;
    return true;
  }

  private pixelCoords(cssX: number, cssY: number, cssWidth: number, cssHeight: number): { x: number; y: number } | null {
    if (!Number.isFinite(cssX) || !Number.isFinite(cssY) || cssWidth <= 0 || cssHeight <= 0) return null;
    if (cssX < 0 || cssY < 0 || cssX >= cssWidth || cssY >= cssHeight) return null;
    const x = Math.min(this.width - 1, Math.max(0, Math.floor((cssX / cssWidth) * this.width)));
    const y = Math.min(this.height - 1, Math.max(0, Math.floor(((cssHeight - cssY) / cssHeight) * this.height)));
    return { x, y };
  }

  /** Synchronous 1x1 pick for click / imperative `engine.pick(x, y)`. */
  pickSync(
    gl: WebGL2RenderingContext,
    cssX: number,
    cssY: number,
    cssWidth: number,
    cssHeight: number,
    dpr: number,
    renderPass: (pickW: number, pickH: number) => void,
  ): number | null {
    if (!this.ensureRendered(gl, cssWidth, cssHeight, dpr, renderPass)) return null;
    return this.readRendered(gl, cssX, cssY, cssWidth, cssHeight);
  }

  /** Read the last pass even if the next frame will need different hit shapes. */
  readRendered(gl: WebGL2RenderingContext, cssX: number, cssY: number, cssWidth: number, cssHeight: number): number | null {
    const coords = this.pixelCoords(cssX, cssY, cssWidth, cssHeight);
    if (!coords || !this.fbo || gl.isContextLost()) return null;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.syncPixel.fill(0);
    gl.readPixels(coords.x, coords.y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.syncPixel);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    return decodeGl2PickPixel(this.syncPixel);
  }

  /** Compare one pixel with the waiting graph. Restore its RGB id for later lookups anywhere in
   *  the picture. Depth is cleared on every comparison and before the next full pass. */
  comparePixel(
    gl: WebGL2RenderingContext,
    cssX: number, cssY: number, cssWidth: number, cssHeight: number,
    before: number | null, renderPass: () => void,
  ): number | null {
    const coords = this.pixelCoords(cssX, cssY, cssWidth, cssHeight);
    if (!coords || !this.fbo || gl.isContextLost()) return null;
    const id = before === null ? 0 : before + 1;
    gl.enable(gl.SCISSOR_TEST);
    try {
      gl.scissor(coords.x, coords.y, 1, 1);
      this.beginPass(gl);
      renderPass();
      const item = this.readRendered(gl, cssX, cssY, cssWidth, cssHeight);
      // readRendered unbinds only the read target, leaving this framebuffer bound for drawing.
      gl.clearColor((id >>> 16) / 255, ((id >>> 8) & 255) / 255, (id & 255) / 255, id ? 1 : 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return item;
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  private supportsAsyncPbo(gl: WebGL2RenderingContext): boolean {
    return typeof gl.fenceSync === 'function' &&
      typeof gl.clientWaitSync === 'function' &&
      typeof gl.getBufferSubData === 'function' &&
      typeof gl.deleteSync === 'function' &&
      typeof gl.PIXEL_PACK_BUFFER === 'number';
  }

  /** Queues a non-blocking 1x1 PBO readback + GPU fence for hover picking. */
  requestAsyncHover(
    gl: WebGL2RenderingContext,
    cssX: number,
    cssY: number,
    cssWidth: number,
    cssHeight: number,
    dpr: number,
    renderPass: (pickW: number, pickH: number) => void,
  ): { readonly immediate?: number | null; readonly queued: boolean } {
    if (!this.supportsAsyncPbo(gl)) {
      return { immediate: this.pickSync(gl, cssX, cssY, cssWidth, cssHeight, dpr, renderPass), queued: false };
    }
    if (!this.ensureRendered(gl, cssWidth, cssHeight, dpr, renderPass)) return { immediate: null, queued: false };
    const coords = this.pixelCoords(cssX, cssY, cssWidth, cssHeight);
    if (!coords) return { immediate: null, queued: false };

    const slot = this.slots[this.activeSlot]!;
    if (slot.inFlight) return { queued: false };
    if (!slot.buffer) {
      slot.buffer = gl.createBuffer();
      if (!slot.buffer) return { immediate: null, queued: false };
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
    } else {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.readPixels(coords.x, coords.y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    slot.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!slot.fence) return { immediate: null, queued: false };
    slot.inFlight = true;
    slot.seq = ++this.nextSeq;
    slot.generation = this.generation;
    slot.waitFrames = 0;
    this.activeSlot = (this.activeSlot + 1) & 1;
    gl.flush();
    return { queued: true };
  }

  /** Polls ready async PBO readbacks in submission order with zero timeout (`undefined` while in flight). */
  pollAsyncHover(gl: WebGL2RenderingContext): number | null | undefined {
    if (gl.isContextLost()) return undefined;
    let resolved: number | null | undefined = undefined;
    const ordered = this.slots[0].seq <= this.slots[1].seq
      ? [this.slots[0], this.slots[1]] as const
      : [this.slots[1], this.slots[0]] as const;
    for (const slot of ordered) {
      if (!slot.inFlight || !slot.fence || !slot.buffer) continue;
      const status = gl.clientWaitSync(slot.fence, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer);
        this.pixel.fill(0);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixel);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteSync(slot.fence);
        slot.fence = null;
        slot.inFlight = false;
        slot.waitFrames = 0;
        if (slot.generation === this.generation) resolved = decodeGl2PickPixel(this.pixel);
      } else if (status === gl.WAIT_FAILED || ++slot.waitFrames >= MAX_FENCE_WAIT_FRAMES) {
        gl.deleteSync(slot.fence);
        slot.fence = null;
        slot.inFlight = false;
        slot.waitFrames = 0;
      }
    }
    return resolved;
  }

  hasPendingHover(): boolean {
    return this.slots[0].inFlight || this.slots[1].inFlight;
  }

  resetContext(): void {
    this.fbo = null;
    this.colorTex = null;
    this.depthRb = null;
    this.width = 0;
    this.height = 0;
    this.dirty = true;
    this.generation += 1;
    for (const slot of this.slots) {
      slot.buffer = null;
      slot.fence = null;
      slot.inFlight = false;
      slot.seq = 0;
      slot.generation = 0;
      slot.waitFrames = 0;
    }
  }

  private disposeTargets(gl: WebGL2RenderingContext): void {
    if (!gl.isContextLost()) {
      if (this.fbo) gl.deleteFramebuffer(this.fbo);
      if (this.colorTex) gl.deleteTexture(this.colorTex);
      if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
    }
    this.fbo = null;
    this.colorTex = null;
    this.depthRb = null;
    this.width = 0;
    this.height = 0;
  }

  dispose(gl: WebGL2RenderingContext | null): void {
    if (gl && !gl.isContextLost()) {
      this.disposeTargets(gl);
      this.generation += 1;
      for (const slot of this.slots) {
        if (slot.fence) gl.deleteSync(slot.fence);
        if (slot.buffer) gl.deleteBuffer(slot.buffer);
        slot.fence = null;
        slot.buffer = null;
        slot.inFlight = false;
        slot.seq = 0;
        slot.generation = 0;
        slot.waitFrames = 0;
      }
    } else {
      this.resetContext();
    }
  }
}
