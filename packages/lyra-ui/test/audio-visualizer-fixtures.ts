import { waitUntil } from '@open-wc/testing';
import type { LyraAudioVisualizer } from '../src/components/lr-audio-visualizer.js';

export interface TestOwnedAnimationFrame {
  readonly pending: boolean;
  readonly owner?: Window;
  readonly handle?: number;
  cancel(): void;
}

export function frameRequest(el: LyraAudioVisualizer): TestOwnedAnimationFrame | undefined {
  const request = (el as unknown as { drawFrameRequest: TestOwnedAnimationFrame }).drawFrameRequest;
  return request.pending ? request : undefined;
}

export function frameHandle(el: LyraAudioVisualizer): number | undefined {
  return frameRequest(el)?.handle;
}

export function cancelCurrentFrame(el: LyraAudioVisualizer): void {
  (el as unknown as { drawFrameRequest: TestOwnedAnimationFrame }).drawFrameRequest.cancel();
}

export function invokeDrawFrame(el: LyraAudioVisualizer, nowMs: number): void {
  const priv = el as unknown as {
    drawFrameRequest: TestOwnedAnimationFrame;
    drawFrame: (nowMs: number) => void;
  };
  // A delivered OwnedFrame callback has already cleared its pending handle.
  priv.drawFrameRequest.cancel();
  priv.drawFrame(nowMs);
}

export function ambientAmplitudes(el: LyraAudioVisualizer, nowMs: number, reduced: boolean): number[] {
  return (
    el as unknown as { ambientAmplitudes: (nowMs: number, reduced: boolean) => number[] }
  ).ambientAmplitudes(nowMs, reduced).slice();
}

export function visibilityOf(el: LyraAudioVisualizer): { readonly visible: boolean; readonly known: boolean } {
  return (el as unknown as { visibility: { visible: boolean; known: boolean } }).visibility;
}

export async function setDisplayed(el: LyraAudioVisualizer, displayed: boolean): Promise<void> {
  el.style.display = displayed ? '' : 'none';
  await waitUntil(() => visibilityOf(el).visible === displayed);
}

export function waitFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function usableAudioStream(): MediaStream {
  return {
    getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack],
  } as MediaStream;
}

export function restoreOwnProperty(
  target: object,
  name: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

export function replaceOwnProperty(target: object, name: PropertyKey, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  return () => restoreOwnProperty(target, name, descriptor);
}

/** Waits until no frame has been scheduled for two consecutive frames (mirrors the `settle` helper
 *  used by the draw-loop-scheduling tests below), or gives up after `frames` frames. */
export async function settleRaf(el: LyraAudioVisualizer, frames = 20): Promise<void> {
  for (let i = 0; i < frames; i++) {
    await waitFrame();
    if (frameHandle(el) === undefined) {
      await waitFrame();
      if (frameHandle(el) === undefined) return;
    }
  }
}

/** Forces `prefersReducedMotion()` (internal/motion.ts) to report `true` for the duration of the
 *  callback, using the same "replace window.matchMedia entirely" technique as motion.test.ts. */
export async function withForcedReducedMotion(fn: () => Promise<void>): Promise<void> {
  const original = window.matchMedia;
  window.matchMedia = (query: string) => {
    const nativeQuery = original.call(window, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') return query === '(prefers-reduced-motion: reduce)';
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  try {
    await fn();
  } finally {
    window.matchMedia = original;
  }
}
