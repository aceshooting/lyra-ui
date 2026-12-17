import { aTimeout } from '@open-wc/testing';
import type { LyraVideoPlaylist } from '../src/components/lr-video-playlist.js';
import type { LyraVideo } from '../src/components/lr-video.js';

export function childVideos(el: LyraVideoPlaylist): LyraVideo[] {
  return [...el.children].filter((child): child is LyraVideo => child.localName === 'lr-video');
}

export function media(video: LyraVideo): HTMLVideoElement {
  return video.getVideoElement()!;
}

export function items(el: LyraVideoPlaylist): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="playlist-item"]')];
}

export async function settle(el: LyraVideoPlaylist): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

export function stubPlayback(video: LyraVideo, initialPaused = true) {
  const native = media(video);
  let paused = initialPaused;
  let playCalls = 0;
  let pauseCalls = 0;
  let loadCalls = 0;
  Object.defineProperties(native, {
    paused: { configurable: true, get: () => paused },
    ended: { configurable: true, get: () => false },
    play: {
      configurable: true,
      value: () => {
        playCalls += 1;
        paused = false;
        return Promise.resolve();
      },
    },
    pause: {
      configurable: true,
      value: () => {
        pauseCalls += 1;
        paused = true;
      },
    },
    load: {
      configurable: true,
      value: () => {
        loadCalls += 1;
      },
    },
  });
  return {
    get playCalls() { return playCalls; },
    get pauseCalls() { return pauseCalls; },
    get loadCalls() { return loadCalls; },
    get paused() { return paused; },
    set paused(value: boolean) { paused = value; },
  };
}

export function press(target: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}
