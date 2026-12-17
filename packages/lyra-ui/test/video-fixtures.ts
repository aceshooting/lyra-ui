import { aTimeout } from '@open-wc/testing';
import type { LyraVideo } from '../src/components/lr-video.js';
import { sendMouse } from './wtr-mouse.js';

export const VIDEO_SRC = 'https://example.test/video.mp4';

export function nativeVideo(el: LyraVideo): HTMLVideoElement {
  return el.getVideoElement()!;
}

export function button(el: LyraVideo, name: string): HTMLButtonElement | null {
  return el.shadowRoot!.querySelector(`[data-control="${name}"]`);
}

export function restoreOwnProperty(target: object, name: PropertyKey, descriptor?: PropertyDescriptor): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

export interface TestVideoState {
  playbackRate: number;
  fullscreen: boolean;
  pictureInPicture: boolean;
}

export function testState(el: LyraVideo): TestVideoState {
  return el as unknown as TestVideoState;
}

export async function hover(target: HTMLElement): Promise<void> {
  target.scrollIntoView({ block: 'center', inline: 'center' });
  await aTimeout(0);
  const rect = target.getBoundingClientRect();
  await sendMouse({
    type: 'move',
    position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
  });
  await aTimeout(0);
}

export function stubPlayback(media: HTMLVideoElement, initialPaused = true) {
  let paused = initialPaused;
  let playCalls = 0;
  let pauseCalls = 0;
  let loadCalls = 0;
  const playResult = Promise.resolve();
  Object.defineProperty(media, 'paused', { configurable: true, get: () => paused });
  Object.defineProperty(media, 'play', {
    configurable: true,
    value: () => {
      playCalls += 1;
      paused = false;
      return playResult;
    },
  });
  Object.defineProperty(media, 'pause', {
    configurable: true,
    value: () => {
      pauseCalls += 1;
      paused = true;
    },
  });
  Object.defineProperty(media, 'load', {
    configurable: true,
    value: () => {
      loadCalls += 1;
    },
  });
  return {
    playResult,
    get playCalls() { return playCalls; },
    get pauseCalls() { return pauseCalls; },
    get loadCalls() { return loadCalls; },
    set paused(value: boolean) { paused = value; },
  };
}

export function installVisibilityObserver() {
  const originalObserver = window.IntersectionObserver;
  let callback!: IntersectionObserverCallback;
  let observedTarget: Element | undefined;
  class FakeIntersectionObserver {
    constructor(next: IntersectionObserverCallback) {
      callback = next;
    }
    observe(target: Element) { observedTarget = target; }
    unobserve() {}
    disconnect() {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
    readonly root = null;
    readonly rootMargin = '';
    readonly thresholds = [0];
  }
  (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
    FakeIntersectionObserver as unknown as typeof IntersectionObserver;
  return {
    emit(isIntersecting: boolean): void {
      callback([{ target: observedTarget!, isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    },
    restore(): void {
      (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
        originalObserver;
    },
  };
}
