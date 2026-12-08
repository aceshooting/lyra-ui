import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';

const VIDEO_SRC = 'https://example.test/video.mp4';

function nativeVideo(el: LyraVideo): HTMLVideoElement {
  return el.getVideoElement()!;
}

function button(el: LyraVideo, name: string): HTMLButtonElement | null {
  return el.shadowRoot!.querySelector(`[data-control="${name}"]`);
}

function restoreOwnProperty(target: object, name: PropertyKey, descriptor?: PropertyDescriptor): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

function parsedColor(value: string): [number, number, number, number] {
  const channels = value.match(/[\d.]+/gu)?.map(Number) ?? [];
  return [channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0, channels[3] ?? 1];
}

function relativeLuminance([red = 0, green = 0, blue = 0]: readonly number[]): number {
  const linear = [red, green, blue].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(foreground: string, overlay: string): number {
  const [red, green, blue, alpha] = parsedColor(overlay);
  // White is the worst underlying pixel for a black media scrim: prove the semantic foreground
  // remains readable even when the source frame beneath the overlay is maximally bright.
  const composited = [red, green, blue].map((channel) => channel * alpha + 255 * (1 - alpha));
  const foregroundLuminance = relativeLuminance(parsedColor(foreground));
  const backgroundLuminance = relativeLuminance(composited);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

interface TestVideoState {
  playbackRate: number;
  fullscreen: boolean;
  pictureInPicture: boolean;
}

function testState(el: LyraVideo): TestVideoState {
  return el as unknown as TestVideoState;
}

async function hover(target: HTMLElement): Promise<void> {
  target.scrollIntoView({ block: 'center', inline: 'center' });
  await aTimeout(0);
  const rect = target.getBoundingClientRect();
  await sendMouse({
    type: 'move',
    position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
  });
  await aTimeout(0);
}

function stubPlayback(media: HTMLVideoElement, initialPaused = true) {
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

function installVisibilityObserver() {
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

expectLocaleFallback('ar-EG', ['avPlayerPosition', 'play', 'playbackPosition', 'videoEnterFullscreen', 'videoMute', 'videoPlayerLabel', 'videoTimeReadout', 'videoVolume']);

describe('lr-video platform refusal recovery', () => {
  for (const poster of [false, true]) {
    it(`keeps the ${poster ? 'poster' : 'control-bar'} play action usable after a browser refusal`, async () => {
      const el = await fixture<LyraVideo>(html`<lr-video
        .poster=${poster ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' : ''}
      ></lr-video>`);
      const media = nativeVideo(el);
      let attempts = 0;
      let permitted = false;
      Object.defineProperty(media, 'play', { configurable: true, value: () => {
        attempts++;
        if (!permitted) return Promise.reject(new DOMException('Playback denied', 'NotAllowedError'));
        media.dispatchEvent(new Event('play'));
        return Promise.resolve();
      } });
      const action = poster
        ? el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!
        : button(el, 'play')!;
      action.click();
      await aTimeout(0);
      expect(attempts).to.equal(1);
      expect(el.playing).to.equal(false);
      expect(action.disabled).to.equal(false);
      expect(action.getAttribute('aria-label')).to.equal('Play');
      if (poster) expect(el.shadowRoot!.querySelectorAll('[part="poster-overlay"]').length).to.equal(1);
      permitted = true;
      action.click();
      await el.updateComplete;
      expect(attempts).to.equal(2);
      expect(el.playing).to.equal(true);
      expect(button(el, 'play')!.getAttribute('aria-label')).to.equal('Pause');
      expect(el.shadowRoot!.querySelectorAll('[part="poster-overlay"]').length).to.equal(0);
    });
  }

  for (const release of ['visible', 'disabled'] as const) {
    it(`contains a refused visibility resume when ${release} and permits a later user play`, async () => {
      const observer = installVisibilityObserver();
      try {
        const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
        const media = nativeVideo(el);
        const playback = stubPlayback(media, false);
        let attempts = 0;
        let permitted = false;
        Object.defineProperty(media, 'play', { configurable: true, value: () => {
          attempts++;
          if (!permitted) return Promise.reject(new DOMException('Playback denied', 'NotAllowedError'));
          playback.paused = false;
          media.dispatchEvent(new Event('play'));
          return Promise.resolve();
        } });
        observer.emit(false);
        media.dispatchEvent(new Event('pause'));
        expect(playback.pauseCalls).to.equal(1);
        if (release === 'visible') observer.emit(true);
        else { el.autoplayOnVisible = false; await el.updateComplete; }
        await aTimeout(0);
        expect(attempts).to.equal(1);
        expect(el.playing).to.equal(false);
        observer.emit(true);
        await aTimeout(0);
        expect(attempts, 'a refused resume does not cause repeated automatic requests').to.equal(1);
        permitted = true;
        button(el, 'play')!.click();
        await el.updateComplete;
        expect(attempts).to.equal(2);
        expect(el.playing).to.equal(true);
      } finally { observer.restore(); }
    });
  }

  for (const feature of ['fullscreen', 'picture-in-picture'] as const) {
    for (const exiting of [false, true]) {
      it(`recovers from a browser refusal to ${exiting ? 'exit' : 'enter'} ${feature}`, async () => {
        const fullscreen = feature === 'fullscreen';
        const prototype = fullscreen ? HTMLElement.prototype : HTMLVideoElement.prototype;
        const enterName = fullscreen ? 'requestFullscreen' : 'requestPictureInPicture';
        const exitName = fullscreen ? 'exitFullscreen' : 'exitPictureInPicture';
        const enabledName = fullscreen ? 'fullscreenEnabled' : 'pictureInPictureEnabled';
        const elementName = fullscreen ? 'fullscreenElement' : 'pictureInPictureElement';
        const eventName = fullscreen ? 'fullscreenchange' : exiting ? 'leavepictureinpicture' : 'enterpictureinpicture';
        const saved = [
          [prototype, enterName], [document, exitName], [document, enabledName], [document, elementName],
        ] as const;
        const descriptors = saved.map(([target, key]) => ({ target, key,
          descriptor: Object.getOwnPropertyDescriptor(target, key) }));
        let active: Element | null = null;
        try {
          Object.defineProperty(prototype, enterName, { configurable: true, value: () => Promise.resolve() });
          Object.defineProperty(document, enabledName, { configurable: true, value: true });
          const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
          Object.defineProperty(document, elementName, { configurable: true, get: () => active ? el : null });
          Object.defineProperty(el.shadowRoot!, elementName, { configurable: true, get: () => active });
          const target = fullscreen
            ? el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!
            : nativeVideo(el);
          const eventTarget = fullscreen ? document : target;
          active = exiting ? target : null;
          eventTarget.dispatchEvent(new Event(fullscreen ? 'fullscreenchange' : 'enterpictureinpicture', { bubbles: true }));
          await el.updateComplete;
          let attempts = 0;
          let permitted = false;
          const nativeTarget = exiting ? document : target;
          const nativeName = exiting ? exitName : enterName;
          const original = Object.getOwnPropertyDescriptor(nativeTarget, nativeName);
          try {
            Object.defineProperty(nativeTarget, nativeName, { configurable: true, value: () => {
              attempts++;
              if (!permitted) return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
              active = exiting ? null : target;
              eventTarget.dispatchEvent(new Event(eventName, { bubbles: true }));
              return Promise.resolve();
            } });
            const action = button(el, feature)!;
            const originalName = action.getAttribute('aria-label');
            expect(originalName).to.equal(`${exiting ? 'Exit' : 'Enter'} ${fullscreen ? 'fullscreen' : 'picture in picture'}`);
            action.click();
            await aTimeout(0);
            expect(attempts).to.equal(1);
            expect(active === target).to.equal(exiting);
            expect(action.getAttribute('aria-label')).to.equal(originalName);
            expect(action.disabled).to.equal(false);
            permitted = true;
            action.click();
            await el.updateComplete;
            expect(attempts).to.equal(2);
            expect(active === target).to.equal(!exiting);
            expect(action.getAttribute('aria-label')).not.to.equal(originalName);
            if (!fullscreen && !exiting) {
              const parent = el.parentElement!;
              el.remove();
              target.dispatchEvent(new Event('enterpictureinpicture', { bubbles: true }));
              await el.updateComplete;
              expect(action.getAttribute('aria-label')).to.equal(originalName);
              parent.append(el);
              await el.updateComplete;
              target.dispatchEvent(new Event('enterpictureinpicture', { bubbles: true }));
              await el.updateComplete;
              expect(action.getAttribute('aria-label')).to.equal('Exit picture in picture');
              active = document.createElement('video');
              target.dispatchEvent(new Event('leavepictureinpicture', { bubbles: true }));
              await el.updateComplete;
              expect(action.getAttribute('aria-label')).to.equal(originalName);
            }
          } finally { restoreOwnProperty(nativeTarget, nativeName, original); }
        } finally {
          for (const { target, key, descriptor } of descriptors) restoreOwnProperty(target, key, descriptor);
        }
      });
    }
  }
});

describe('lr-video public contract', () => {
  it('exposes the documented defaults and always opts into inline playback', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    expect(el.autoplay).to.be.false;
    expect(el.autoplayMuted).to.be.false;
    expect(el.autoplayOnVisible).to.be.false;
    expect(el.controls).to.equal('standard');
    expect(el.currentTime).to.equal(0);
    expect(el.duration).to.equal(0);
    expect(el.iconLibrary).to.equal('system');
    expect(el.loop).to.be.false;
    expect(el.muted).to.be.false;
    expect(el.playing).to.be.false;
    expect(el.poster).to.equal('');
    expect(el.preload).to.equal('metadata');
    expect(el.src).to.equal('');
    expect(el.thumbnails).to.equal('');
    expect(el.title).to.equal('');
    expect(el.volume).to.equal(1);
    expect(media.hasAttribute('playsinline')).to.be.true;
    expect(media.controls).to.be.false;
    expect(media.preload).to.equal('metadata');
    expect(media.getAttribute('aria-label')).to.equal('Video player');
  });

  it('keeps an explicitly empty host aria-label empty on the native video instead of a fallback name', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video aria-label=""></lr-video>`);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('');
    el.setAttribute('aria-label', 'Lecture');
    await el.updateComplete;
    // A non-empty host name stays on the host; the inner video gets the generic role name.
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
    el.removeAttribute('aria-label');
    el.title = 'Keynote';
    await el.updateComplete;
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Keynote');
  });

  it('does not re-seek when the current-time attribute is rewritten with the same value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video current-time="4"></lr-video>`);
    expect(el.currentTime).to.equal(4);
    el.currentTime = 9;
    el.setAttribute('current-time', '4');
    await el.updateComplete;
    expect(el.currentTime).to.equal(9);
    el.removeAttribute('current-time');
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);
  });

  it('returns a fresh, synchronous, exact state snapshot and the native video', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      paused: { configurable: true, get: () => false },
      currentTime: { configurable: true, value: 7, writable: true },
      duration: { configurable: true, value: 42 },
      volume: { configurable: true, value: 0.4, writable: true },
      muted: { configurable: true, value: true, writable: true },
      playbackRate: { configurable: true, value: 1.5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    const first = el.getState();
    const second = el.getState();
    expect(Object.keys(first)).to.deep.equal([
      'playing',
      'currentTime',
      'duration',
      'volume',
      'muted',
      'playbackRate',
    ]);
    expect(first).to.deep.equal({
      playing: true,
      currentTime: 7,
      duration: 42,
      volume: 0.4,
      muted: true,
      playbackRate: 1.5,
    });
    expect(first === second).to.be.false;
    expect(el.getVideoElement() === media).to.be.true;
  });

  it('attaches an iframe-realm native video after adoption before its first render', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const el = document.createElement('lr-video') as LyraVideo;

    try {
      frameDocument.adoptNode(el);
      const media = frameDocument.createElement('video');
      expect(media instanceof frameWindow.HTMLVideoElement).to.be.true;
      expect(el.hasUpdated, 'the host has not rendered before the ref is attached').to.be.false;
      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(media);

      expect(el.getVideoElement() === media).to.be.true;
    } finally {
      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(undefined);
      iframe.remove();
    }
  });

  it('releases its document listeners from the document they were added to when moved to another document', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const watched = new Set(['fullscreenchange', 'enterpictureinpicture', 'leavepictureinpicture']);
    const live = new Map<Document, number>([[document, 0], [frameDocument, 0]]);
    const restore: Array<() => void> = [];
    for (const doc of live.keys()) {
      const add = doc.addEventListener;
      const remove = doc.removeEventListener;
      Object.defineProperty(doc, 'addEventListener', {
        configurable: true,
        value(this: Document, type: string, ...rest: unknown[]) {
          if (watched.has(type)) live.set(doc, live.get(doc)! + 1);
          return (add as (...args: unknown[]) => void).call(this, type, ...rest);
        },
      });
      Object.defineProperty(doc, 'removeEventListener', {
        configurable: true,
        value(this: Document, type: string, ...rest: unknown[]) {
          if (watched.has(type)) live.set(doc, live.get(doc)! - 1);
          return (remove as (...args: unknown[]) => void).call(this, type, ...rest);
        },
      });
      restore.push(() => {
        delete (doc as unknown as Record<string, unknown>)['addEventListener'];
        delete (doc as unknown as Record<string, unknown>)['removeEventListener'];
      });
    }
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(live.get(document)).to.equal(0);
      expect(live.get(frameDocument)).to.equal(1);
      el.remove();
    } finally {
      for (const undo of restore) undo();
      iframe.remove();
    }
  });

  it('uses owner-realm fullscreen/PiP probes and owner-branded unsupported errors across adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const ambientFullscreenEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const frameFullscreenEnabled = Object.getOwnPropertyDescriptor(frameDocument, 'fullscreenEnabled');
    const ambientPipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const framePipEnabled = Object.getOwnPropertyDescriptor(frameDocument, 'pictureInPictureEnabled');
    const ambientRequestFullscreen = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'requestFullscreen',
    );
    const frameRequestFullscreen = Object.getOwnPropertyDescriptor(
      frameWindow.HTMLElement.prototype,
      'requestFullscreen',
    );
    const ambientRequestPip = Object.getOwnPropertyDescriptor(
      HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    const frameRequestPip = Object.getOwnPropertyDescriptor(
      frameWindow.HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    const el = document.createElement('lr-video') as LyraVideo;
    el.controls = 'full';
    const capabilities = el as unknown as {
      canRenderFullscreen: () => boolean;
      canRenderPictureInPicture: () => boolean;
    };

    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(frameDocument, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(frameDocument, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(frameWindow.HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      Object.defineProperty(frameWindow.HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => Promise.resolve(),
      });

      frameDocument.adoptNode(el);
      expect(capabilities.canRenderFullscreen()).to.be.true;
      expect(capabilities.canRenderPictureInPicture()).to.be.true;
      let rejection: unknown;
      try {
        await el.requestFullscreen();
      } catch (error) {
        rejection = error;
      }
      expect(rejection instanceof frameWindow.DOMException).to.be.true;
      expect(rejection instanceof DOMException, 'the error is not ambient-branded').to.be.false;
      expect((rejection as DOMException).name).to.equal('NotSupportedError');

      document.adoptNode(el);
      expect(capabilities.canRenderFullscreen()).to.be.false;
      expect(capabilities.canRenderPictureInPicture()).to.be.false;
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', ambientFullscreenEnabled);
      restoreOwnProperty(frameDocument, 'fullscreenEnabled', frameFullscreenEnabled);
      restoreOwnProperty(document, 'pictureInPictureEnabled', ambientPipEnabled);
      restoreOwnProperty(frameDocument, 'pictureInPictureEnabled', framePipEnabled);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', ambientRequestFullscreen);
      restoreOwnProperty(frameWindow.HTMLElement.prototype, 'requestFullscreen', frameRequestFullscreen);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', ambientRequestPip);
      restoreOwnProperty(
        frameWindow.HTMLVideoElement.prototype,
        'requestPictureInPicture',
        frameRequestPip,
      );
      iframe.remove();
    }
  });

  it('matches the documented attribute mapping and reflection contract', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video currentTime="3" duration="12" controls="full"></lr-video>
    `);
    expect(el.currentTime).to.equal(3);
    expect(el.duration).to.equal(12);
    expect(el.getAttribute('controls')).to.equal('full');

    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime).to.equal(5);
    el.currentTime = 7;
    await el.updateComplete;
    expect(nativeVideo(el).currentTime).to.equal(7);
    expect(el.getAttribute('currenttime'), 'the public attribute is not reflected from IDL writes').to.equal('3');

    el.muted = true;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.hasAttribute('muted')).to.be.true;
    expect(el.hasAttribute('playing')).to.be.true;
    el.muted = false;
    nativeVideo(el).dispatchEvent(new Event('pause'));
    await el.updateComplete;
    expect(el.hasAttribute('muted')).to.be.false;
    expect(el.hasAttribute('playing')).to.be.false;
  });

  it('keeps consumer source/track nodes in light DOM and inserts only safe allowlisted clones', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video src=${VIDEO_SRC}>
        <source id="owned" src="https://example.test/alternate.webm" type="video/webm" data-secret="no">
        <source src="javascript:alert(1)">
        <track src="https://example.test/en.vtt" kind="captions" srclang="en" label="English" default data-secret="no">
      </lr-video>
    `);
    const media = nativeVideo(el);
    const lightSource = el.querySelector('#owned');
    const privateSource = media.querySelector('source');
    const privateTrack = media.querySelector('track');
    expect(el.querySelectorAll('source').length).to.equal(2);
    expect(lightSource?.parentElement === el).to.be.true;
    expect(privateSource?.getAttribute('src')).to.equal('https://example.test/alternate.webm');
    expect(privateSource?.hasAttribute('data-secret')).to.be.false;
    expect(media.querySelectorAll('source').length).to.equal(1);
    expect(privateTrack?.getAttribute('kind')).to.equal('captions');
    expect(privateTrack?.hasAttribute('data-secret')).to.be.false;
    expect(media.getAttribute('src')).to.equal(VIDEO_SRC);
  });

  it('re-clones changed declarative sources when the Lyra load extension is called', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video><source src="https://example.test/first.mp4" type="video/mp4"></lr-video>
    `);
    const source = el.querySelector('source')!;
    source.src = 'https://example.test/second.webm';
    source.type = 'video/webm';
    el.load();
    const clone = nativeVideo(el).querySelector('source');
    expect(clone?.getAttribute('src')).to.equal('https://example.test/second.webm');
    expect(clone?.getAttribute('type')).to.equal('video/webm');
  });

  it('rejects executable src and poster URLs before they reach native sinks', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video src="javascript:alert(1)" poster="javascript:alert(2)"></lr-video>
    `);
    expect(nativeVideo(el).hasAttribute('src')).to.be.false;
    expect((el.shadowRoot!.querySelector('img')) === (null)).to.equal(true);
  });

  it('reports a rejected source with the host error event, a visible notice and an announcement', async () => {
    const el = document.createElement('lr-video') as LyraVideo;
    el.src = 'javascript:alert(1)';
    let errors = 0;
    el.addEventListener('error', () => { errors += 1; });
    const host = await fixture(html`<div></div>`);
    host.append(el);
    await waitUntil(() => errors === 1, 'the rejected source fired an error event');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('The media failed to load.');
    await waitUntil(() => sinkTexts('assertive').includes('The media failed to load.'), 'the failure was announced');
    el.src = '';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') === null, 'clearing the source clears the notice');
    expect(errors).to.equal(1);
  });

  it('proxies playback methods, preserves the native play promise, and guards numeric inputs', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const stub = stubPlayback(media);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 10 },
      currentTime: { configurable: true, value: 0, writable: true },
      volume: { configurable: true, value: 1, writable: true },
      muted: { configurable: true, value: false, writable: true },
      playbackRate: { configurable: true, value: 1, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    expect(el.play() === stub.playResult).to.be.true;
    el.pause();
    el.load();
    expect(stub.playCalls).to.equal(1);
    expect(stub.pauseCalls).to.equal(2);
    expect(stub.loadCalls).to.equal(1);
    media.dispatchEvent(new Event('loadedmetadata'));
    el.seek(999);
    expect(media.currentTime).to.equal(10);
    el.seek(Number.NaN);
    expect(media.currentTime).to.equal(0);
    el.setVolume(0.25);
    expect(media.volume).to.equal(0.25);
    el.setVolume(Number.POSITIVE_INFINITY);
    expect(media.volume).to.equal(0.25);
    el.setPlaybackRate(2);
    expect(media.playbackRate).to.equal(2);
    el.setPlaybackRate(Number.NaN);
    expect(media.playbackRate).to.equal(1);
    el.toggleMute();
    expect(media.muted).to.be.true;
    stub.paused = true;
    el.togglePlay();
    expect(stub.playCalls).to.equal(2);
    stub.paused = false;
    el.togglePlay();
    expect(stub.pauseCalls).to.equal(3);
  });

  it('preserves the exact native autoplay/play rejection for callers', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay></lr-video>`);
    const media = nativeVideo(el);
    const failure = new DOMException('Autoplay was blocked', 'NotAllowedError');
    const nativePromise = Promise.reject(failure);
    Object.defineProperty(media, 'play', { configurable: true, value: () => nativePromise });
    const returned = el.play();
    const caught = returned.catch((error: unknown) => error);
    expect(returned === nativePromise).to.be.true;
    expect((await caught) === failure).to.equal(true);
  });

  it('reports an internal play-toggle rejection with lr-render-error, a visible notice and an announcement', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC}></lr-video>`);
    const media = nativeVideo(el);
    const failure = new DOMException('Playback was blocked', 'NotAllowedError');
    Object.defineProperty(media, 'play', { configurable: true, value: () => Promise.reject(failure) });
    const reported = oneEvent(el, 'lr-render-error');
    el.togglePlay();
    const event = await reported as CustomEvent<{ error: unknown }>;
    expect(event.detail.error === failure).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('The media failed to load.');
    await waitUntil(() => sinkTexts('assertive').includes('The media failed to load.'), 'the failure was announced');
    // An interrupted play (pause() before it started) is not a failure.
    let interruptions = 0;
    el.addEventListener('lr-render-error', () => { interruptions += 1; });
    Object.defineProperty(media, 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Interrupted by pause()', 'AbortError')),
    });
    el.togglePlay();
    await aTimeout(0);
    expect(interruptions).to.equal(0);
  });

  it('maps autoplay-muted to native autoplay and muted state without changing the authored muted property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    const media = nativeVideo(el);
    expect(el.muted).to.be.false;
    expect(media.autoplay).to.be.true;
    expect(media.muted).to.be.true;
    expect(el.getState().muted).to.be.true;
    el.toggleMute();
    expect(media.muted).to.be.false;
  });

  it('does not let the native volumechange caused by autoplay-muted overwrite the authored muted property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    const media = nativeVideo(el);
    expect(el.muted, 'authored muted stays false immediately after the forced mute').to.be.false;
    expect(media.muted, 'the native element is actually muted').to.be.true;

    // The forced `mediaController.muted = true` above queues a real native 'volumechange' the
    // same way any other native mute toggle would; simulate its arrival explicitly, matching this
    // file's existing convention of dispatching synthetic native events on a src-less <video>
    // fixture (see the "relays X once" loop above) since no real media pipeline runs here.
    media.dispatchEvent(new Event('volumechange'));
    await el.updateComplete;

    expect(el.muted, 'the authored muted property must stay false per the documented contract').to.be.false;
    expect(el.getState().muted, 'the effective/native mute state still reports true').to.be.true;
  });

  for (const type of ['ended', 'error', 'loadedmetadata', 'pause', 'play', 'timeupdate', 'volumechange']) {
    it(`relays ${type} once as a native non-crossing Event`, async () => {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      const received: Event[] = [];
      el.addEventListener(type, (event) => received.push(event));
      nativeVideo(el).dispatchEvent(new Event(type));
      expect(received.length).to.equal(1);
      expect(received[0] instanceof Event).to.be.true;
      expect(received[0]!.constructor === Event).to.be.true;
      expect(received[0]!.bubbles).to.be.false;
      expect(received[0]!.composed).to.be.false;
      expect(received[0]!.cancelable).to.be.false;
    });
  }

  it('fires exactly one host timeupdate per programmatic seek() with a real loaded <video>, not a duplicate from the native relay', async function () {
    this.timeout(20000);
    // A property-mocked <video> (as used elsewhere in this file) never actually fires a native
    // 'timeupdate'/'seeked' pair on its own -- setting `.currentTime` is just a plain property
    // assignment there, so it cannot exercise the real double-relay this test guards against. This
    // loads the genuine, small (2s h264) fixture the repo already ships for media-card/Storybook
    // so the real HTML seeking algorithm (which queues BOTH a 'timeupdate' and a 'seeked' native
    // event once a seek completes) actually runs.
    const response = await fetch(new URL('../media-card/fixtures/sample.mp4', import.meta.url));
    expect(response.ok).to.equal(true);
    // A complete blob remains seekable when the test server answers range requests with 200.
    const fixtureUrl = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: 'video/mp4' }));
    let media: HTMLVideoElement | undefined;
    const received: Event[] = [];
    const events: string[] = [];
    const cleanups: (() => void)[] = [];
    let phase = 'fixture';
    const diagnostic = () => JSON.stringify({
      phase, readyState: media?.readyState, networkState: media?.networkState,
      error: media?.error && { code: media.error.code, message: media.error.message },
      duration: String(media?.duration), currentTime: media?.currentTime, seeking: media?.seeking,
      preload: media?.preload, hostTimeupdates: received.length, events,
    });
    let rejectFailure!: (error: Error) => void;
    const failure = new Promise<never>((_resolve, reject) => { rejectFailure = reject; });
    // Leave time for an actionable failure and cleanup before the runner's outer deadline.
    const deadline = window.setTimeout(() => {
      rejectFailure(new Error(`Real video phase deadline: ${diagnostic()}`));
    }, 15000);
    try {
      const el = await Promise.race([
        fixture<LyraVideo>(html`<lr-video src=${fixtureUrl}></lr-video>`), failure,
      ]);
      const native = nativeVideo(el);
      media = native;
      phase = 'metadata';
      const nextNativeEvent = (type: string) => new Promise<Event>((resolve) => {
        const listener = (event: Event) => { events.push(event.type); resolve(event); };
        native.addEventListener(type, listener, { once: true });
        cleanups.push(() => native.removeEventListener(type, listener));
      });
      const onError = () => rejectFailure(new Error(`Real video media error: ${diagnostic()}`));
      native.addEventListener('error', onError);
      cleanups.push(() => native.removeEventListener('error', onError));
      if (media.error) onError();
      await Promise.race([
        media.readyState >= HTMLMediaElement.HAVE_METADATA
          ? Promise.resolve() : nextNativeEvent('loadedmetadata'),
        failure,
      ]);
      expect(Number.isFinite(media.duration), 'the real fixture must report a finite duration').to.be.true;
      expect(media.duration, 'the real fixture must report a positive duration').to.be.greaterThan(0);

      const collect = (event: Event) => received.push(event);
      el.addEventListener('timeupdate', collect);
      cleanups.push(() => el.removeEventListener('timeupdate', collect));
      const target = media.duration / 2;
      const nativeTimeupdate = nextNativeEvent('timeupdate');
      const seeked = nextNativeEvent('seeked');
      phase = 'seek-completion';
      el.seek(target);
      expect(received.length, 'seek() dispatches its own synchronous host timeupdate').to.equal(1);

      // Both native listeners must exist before currentTime changes; a fast seek can finish early.
      await Promise.race([Promise.all([nativeTimeupdate, seeked]), failure]);
      expect(received.length, 'seek() must not double-fire host timeupdate via the native relay').to.equal(1);
    } finally {
      window.clearTimeout(deadline);
      for (const cleanup of cleanups) cleanup();
      media?.pause();
      URL.revokeObjectURL(fixtureUrl);
    }
  });

  it('mirrors advancing native playback without turning snapshots into seeks', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 0;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      for (const [index, type] of ['timeupdate', 'seeked', 'durationchange', 'loadedmetadata'].entries()) {
        const snapshot = index + 1;
        position = snapshot;
        media.dispatchEvent(new Event(type));
        // Native playback continues before Lit processes the mirrored snapshot.
        position += 0.125;
        await el.updateComplete;
        expect(el.currentTime, type).to.equal(snapshot);
        expect(position, `${type} must preserve native progress`).to.equal(snapshot + 0.125);
        expect(writes, `${type} must not seek`).to.deep.equal([]);
      }
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });

  it('does not replay a stale native snapshot over a later direct native seek', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 3;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      expect(media.paused).to.be.true;
      media.dispatchEvent(new Event('timeupdate'));
      // Direct native seeks need not deliver their next event before Lit flushes.
      media.currentTime = 7;
      await el.updateComplete;
      expect(position).to.equal(7);
      expect(writes).to.deep.equal([7]);
      media.dispatchEvent(new Event('seeked'));
      await el.updateComplete;
      expect(el.currentTime).to.equal(7);
      expect(writes).to.deep.equal([7]);
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });

  it('preserves same-batch authored time overrides, including the native snapshot value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 0;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      for (const kind of ['property', 'attribute', 'same-value']) {
        position = 3;
        media.dispatchEvent(new Event('timeupdate'));
        position = 3.125;
        const target = kind === 'same-value' ? 3 : kind === 'attribute' ? 8 : 9;
        if (kind === 'attribute') el.setAttribute('currenttime', String(target));
        else el.currentTime = target;
        await el.updateComplete;
        expect(position, kind).to.equal(target);
        expect(writes.splice(0), kind).to.deep.equal([target]);
      }
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });

  it('applies API seeks once while native playback advances, preserving clamping and the host event', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 0;
    const writes: number[] = [];
    const timeDescriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    const durationDescriptor = Object.getOwnPropertyDescriptor(media, 'duration');
    const readyStateDescriptor = Object.getOwnPropertyDescriptor(media, 'readyState');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    Object.defineProperty(media, 'duration', { configurable: true, get: () => 12 });
    Object.defineProperty(media, 'readyState', { configurable: true, get: () => 1 });
    let events = 0;
    const onTimeupdate = () => { events += 1; };
    el.addEventListener('timeupdate', onTimeupdate);
    try {
      for (const [requested, target] of [[5, 5], [-1, 0], [100, 12], [Number.NaN, 0]] as const) {
        el.seek(requested);
        expect(writes.splice(0)).to.deep.equal([target]);
        expect(events).to.equal(1);
        position = target + 0.125;
        await el.updateComplete;
        expect(position).to.equal(target + 0.125);
        expect(writes).to.deep.equal([]);
        media.dispatchEvent(new Event('timeupdate'));
        media.dispatchEvent(new Event('seeked'));
        await el.updateComplete;
        expect(events, 'native seek completion must not duplicate the host event').to.equal(1);
        events = 0;
      }
    } finally {
      el.removeEventListener('timeupdate', onTimeupdate);
      restoreOwnProperty(media, 'currentTime', timeDescriptor);
      restoreOwnProperty(media, 'duration', durationDescriptor);
      restoreOwnProperty(media, 'readyState', readyStateDescriptor);
    }
  });

  it('keeps playing read-only: the media drives it, a write throws and an authored attribute starts nothing', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video playing></lr-video>`);
    expect(el.playing).to.be.false;
    expect(() => {
      (el as unknown as { playing: boolean }).playing = true;
    }).to.throw(TypeError);
    expect(el.playing).to.be.false;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(el.hasAttribute('playing')).to.be.true;
  });

  it('renders exact base/video-wrapper aliases and the documented public parts', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video src=${VIDEO_SRC} poster="https://example.test/poster.jpg" title="Demo"></lr-video>
    `);
    const wrapper = el.shadowRoot!.querySelector('[part~="base"]');
    expect(wrapper?.getAttribute('part')).to.equal('base video-wrapper player');
    for (const part of [
      'video', 'poster-overlay', 'poster-play-button', 'controls', 'controls-overlay',
      'progress', 'timeline', 'timeline-indicator', 'timeline-thumb', 'timeline-track',
      'video-title-overlay',
    ]) {
      expect(el.shadowRoot!.querySelector(`[part~="${part}"]`) !== null, part).to.be.true;
    }
  });

  it('applies all three exact upstream CSS custom-property hooks to rendered ink', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video
        style="--controls-background: rgb(1, 2, 3); --controls-color: rgb(4, 5, 6); --poster-play-button-background: rgb(7, 8, 9)"
        poster="https://example.test/poster.jpg"
      ></lr-video>
    `);
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    const overlay = el.shadowRoot!.querySelector('[part="controls-overlay"]') as HTMLElement;
    const posterButton = el.shadowRoot!.querySelector('[part="poster-play-button"]') as HTMLElement;
    expect(getComputedStyle(controls).color).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(overlay).backgroundImage).to.include('rgb(1, 2, 3)');
    expect(getComputedStyle(posterButton).backgroundColor).to.equal('rgb(7, 8, 9)');
  });

  it('uses the semantic strong-overlay foreground with contrast in light/dark themes and system control in forced colors', async function () {
    for (const themeClass of ['lr-light', 'lr-dark']) {
      const themed = await fixture<HTMLElement>(html`
        <div class=${themeClass}>
          <lr-video title="Contrast title"></lr-video>
        </div>
      `);
      const el = themed.querySelector('lr-video') as LyraVideo;
      (el as unknown as { captionText: string }).captionText = 'Contrast caption';
      el.requestUpdate();
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
      const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
      const title = el.shadowRoot!.querySelector<HTMLElement>('[part="video-title-overlay"]')!;
      const caption = el.shadowRoot!.querySelector<HTMLElement>('[part="caption"]')!;
      const foreground = getComputedStyle(controls).color;
      const overlay = getComputedStyle(wrapper).backgroundColor;

      expect(getComputedStyle(title).color, `${themeClass} title`).to.equal(foreground);
      expect(getComputedStyle(caption).color, `${themeClass} caption`).to.equal(foreground);
      expect(contrastRatio(foreground, overlay), `${themeClass} contrast`).to.be.at.least(4.5);
      if (CSS.supports('forced-color-adjust', 'auto')) {
        expect(getComputedStyle(controls).forcedColorAdjust).to.equal('auto');
        expect(getComputedStyle(caption).forcedColorAdjust).to.equal('auto');
      }
    }

    const overridden = await fixture<LyraVideo>(html`
      <lr-video
        title="Override"
        style="--controls-color: rgb(12, 34, 56)"
      ></lr-video>
    `);
    (overridden as unknown as { captionText: string }).captionText = 'Override caption';
    overridden.requestUpdate();
    await overridden.updateComplete;
    for (const selector of ['[part="controls"]', '[part="video-title-overlay"]', '[part="caption"]']) {
      expect(getComputedStyle(overridden.shadowRoot!.querySelector(selector)!).color).to.equal(
        'rgb(12, 34, 56)',
      );
    }
  });

  for (const composition of ['standalone', 'playlist'] as const) {
    for (const themeClass of ['lr-light', 'lr-dark']) {
      it(`pairs the ${composition} poster surface with visible glyph ink in ${themeClass}`, async () => {
        const video = html`<lr-video controls="full" preload="none"
          poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"></lr-video>`;
        const wrapper = await fixture<HTMLElement>(html`<div class=${themeClass}>
          ${composition === 'playlist' ? html`<lr-video-playlist>${video}</lr-video-playlist>` : video}
        </div>`);
        const el = wrapper.querySelector<LyraVideo>('lr-video')!;
        await el.updateComplete;
        const poster = el.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!;
        const icon = poster.parentElement!.querySelector<HTMLElementTagNameMap['lr-icon']>('lr-icon')!;
        await icon.updateComplete;
        const svg = icon.shadowRoot!.querySelector('svg')!;
        const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
        const controlIcon = controls.querySelector<HTMLElement>('.icon-button-stack:not([hidden]) lr-icon')!;
        const background = getComputedStyle(poster).backgroundColor;
        const foreground = getComputedStyle(icon).color;
        expect(svg.getBoundingClientRect().width).to.be.greaterThan(0);
        expect(getComputedStyle(svg).color).to.equal(foreground);
        expect(getComputedStyle(poster).color).to.equal(foreground);
        expect(contrastRatio(foreground, background), 'the visible poster glyph must contrast with its own surface').to.be.at.least(3);
        expect(getComputedStyle(controlIcon).color).to.equal(getComputedStyle(controls).color);
        expect(contrastRatio(getComputedStyle(controls).color,
          getComputedStyle(el.shadowRoot!.querySelector('[part~="video-wrapper"]')!).backgroundColor)).to.be.at.least(4.5);
        if (CSS.supports('forced-color-adjust', 'auto')) {
          expect(getComputedStyle(icon).forcedColorAdjust).to.equal('auto');
          expect(getComputedStyle(poster).forcedColorAdjust).to.equal('auto');
        }
      });
    }

    it(`preserves live ${composition} poster color overrides on the button and slotted glyph`, async () => {
      const video = html`<lr-video controls="full" preload="none"
        poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">
        <svg slot="poster-icon" viewBox="0 0 24 24" style="inline-size: 24px; block-size: 24px; fill: currentColor">
          <path d="M8 5v14l11-7Z"></path>
        </svg>
      </lr-video>`;
      const wrapper = await fixture<HTMLElement>(html`<div class="lr-light"
        style="--controls-color: rgb(10, 20, 30); --poster-play-button-background: rgb(240, 241, 242)">
        ${composition === 'playlist' ? html`<lr-video-playlist>${video}</lr-video-playlist>` : video}
      </div>`);
      const el = wrapper.querySelector<LyraVideo>('lr-video')!;
      await el.updateComplete;
      const poster = el.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!;
      const glyph = el.querySelector('svg')!;
      const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
      const expectInk = async (color: string): Promise<void> => {
        await waitUntil(() => getComputedStyle(poster).color === color, 'poster ink settles after the colour transition');
        expect(getComputedStyle(poster).color).to.equal(color);
        expect(getComputedStyle(glyph).fill).to.equal(color);
        expect(getComputedStyle(controls).color).to.equal(color);
      };
      await expectInk('rgb(10, 20, 30)');
      expect(getComputedStyle(poster).backgroundColor).to.equal('rgb(240, 241, 242)');
      el.style.setProperty('--controls-color', 'rgb(40, 50, 60)');
      await expectInk('rgb(40, 50, 60)');
      wrapper.style.setProperty('--controls-color', 'rgb(70, 80, 90)');
      await expectInk('rgb(40, 50, 60)');
      el.style.removeProperty('--controls-color');
      await expectInk('rgb(70, 80, 90)');
      wrapper.style.removeProperty('--controls-color');
      wrapper.style.removeProperty('--poster-play-button-background');
      for (const themeClass of ['lr-light', 'lr-dark']) {
        wrapper.className = themeClass;
        await waitUntil(() => getComputedStyle(poster).color === getComputedStyle(glyph).fill, 'poster ink follows the theme');
        const foreground = getComputedStyle(glyph).fill;
        expect(getComputedStyle(poster).color).to.equal(foreground);
        expect(contrastRatio(foreground, getComputedStyle(poster).backgroundColor)).to.be.at.least(3);
      }
    });
  }

  it('uses default and ancestor-themed poster hover hooks for rendered button ink', async () => {
    const defaults = await fixture<LyraVideo>(html`
      <lr-video poster="https://example.test/poster.jpg"></lr-video>
    `);
    const defaultButton = defaults.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!;
    const defaultBorder = getComputedStyle(defaultButton).borderColor;

    const wrapper = await fixture<HTMLElement>(html`
      <div
        style="--lr-video-poster-play-button-hover-border-color: rgb(17, 18, 19); --lr-video-poster-play-button-hover-bg: rgb(20, 21, 22)"
      >
        <lr-video poster="https://example.test/poster.jpg"></lr-video>
      </div>
    `);
    const themedButton = wrapper.querySelector<LyraVideo>('lr-video')!.shadowRoot!
      .querySelector<HTMLElement>('[part="poster-play-button"]')!;

    try {
      await resetMouse();
      await hover(defaultButton);
      await waitUntil(() => getComputedStyle(defaultButton).borderColor !== defaultBorder, 'default hover border settles');
      expect(getComputedStyle(defaultButton).borderColor === defaultBorder).to.be.false;

      await hover(themedButton);
      await waitUntil(() => {
        const style = getComputedStyle(themedButton);
        return style.borderColor === 'rgb(17, 18, 19)' && style.backgroundColor === 'rgb(20, 21, 22)';
      }, 'both hover paints settle');
      expect(getComputedStyle(themedButton).borderColor).to.equal('rgb(17, 18, 19)');
      expect(getComputedStyle(themedButton).backgroundColor).to.equal('rgb(20, 21, 22)');
    } finally {
      await resetMouse();
    }

    // The retired -background spelling is inert; the canonical -bg still paints.
    const aliasWrapper = await fixture<HTMLElement>(html`
      <div style="--lr-video-poster-play-button-hover-background: rgb(30, 31, 32)">
        <lr-video poster="https://example.test/poster.jpg"></lr-video>
        <lr-video
          poster="https://example.test/poster.jpg"
          style="--lr-video-poster-play-button-hover-bg: rgb(40, 41, 42)"
        ></lr-video>
      </div>
    `);
    const [aliasButton, bothButton] = [...aliasWrapper.querySelectorAll<LyraVideo>('lr-video')].map(
      (video) => video.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!,
    );
    try {
      await resetMouse();
      await hover(aliasButton!);
      expect(getComputedStyle(aliasButton!).backgroundColor).not.to.equal('rgb(30, 31, 32)');
      await hover(bothButton!);
      await waitUntil(() => getComputedStyle(bothButton!).backgroundColor === 'rgb(40, 41, 42)', 'hover fill settles');
      expect(getComputedStyle(bothButton!).backgroundColor).to.equal('rgb(40, 41, 42)');
    } finally {
      await resetMouse();
    }
  });

  it('renders every documented icon/control slot', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video poster="https://example.test/poster.jpg"></lr-video>
    `);
    const names = [...el.shadowRoot!.querySelectorAll('slot[name]')]
      .map((slot) => slot.getAttribute('name'))
      .filter((name): name is string => Boolean(name));
    expect(names).to.include.members([
      'controls-after-play', 'controls-start', 'exit-fullscreen-icon', 'fullscreen-icon',
      'mute-icon', 'pause-icon', 'play-icon', 'poster-icon', 'volume-icon',
    ]);
    expect(el.shadowRoot!.querySelector('slot:not([name])') !== null).to.be.true;
  });

  it('keeps interactive icon overrides inert and outside every native control button', async () => {
    const fullscreenEnabledDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const fullscreenElementDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    const requestFullscreenDescriptor = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'requestFullscreen',
    );
    const iconSlots = [
      'exit-fullscreen-icon',
      'fullscreen-icon',
      'mute-icon',
      'pause-icon',
      'play-icon',
      'poster-icon',
      'volume-icon',
    ];
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      const el = await fixture<LyraVideo>(html`
        <lr-video controls="full" poster="https://example.test/poster.jpg" title="Demo">
          ${iconSlots.map(
            (name) => html`<button slot=${name} data-icon-slot=${name}>${name}</button>`,
          )}
        </lr-video>
      `);

      for (const name of iconSlots) {
        const slot = el.shadowRoot!.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)!;
        expect(slot.closest('button') === null, `${name} is outside the native button`).to.be.true;
        expect(
          slot.closest<HTMLElement>('[inert]')?.getAttribute('aria-hidden'),
          `${name} is in decorative inert chrome`,
        ).to.equal('true');
      }

      for (const name of ['poster-icon', 'play-icon', 'volume-icon', 'fullscreen-icon']) {
        el.querySelector<HTMLButtonElement>(`[data-icon-slot="${name}"]`)!.focus();
        expect(document.activeElement?.getAttribute('data-icon-slot'), `${name} refuses focus`).to.not.equal(name);
      }
      await expect(el).to.be.accessible();

      nativeVideo(el).dispatchEvent(new Event('play'));
      el.muted = true;
      Object.defineProperty(el.shadowRoot!, 'fullscreenElement', {
        configurable: true,
        value: el.shadowRoot!.querySelector('[part~="video-wrapper"]'),
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      await el.updateComplete;
      for (const name of ['pause-icon', 'mute-icon', 'exit-fullscreen-icon']) {
        el.querySelector<HTMLButtonElement>(`[data-icon-slot="${name}"]`)!.focus();
        expect(document.activeElement?.getAttribute('data-icon-slot'), `${name} refuses focus`).to.not.equal(name);
      }
      await expect(el).to.be.accessible();
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', fullscreenEnabledDescriptor);
      restoreOwnProperty(document, 'fullscreenElement', fullscreenElementDescriptor);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', requestFullscreenDescriptor);
    }
  });

  it('honors none/standard/full presets and feature-gates optional controls', async () => {
    const fsDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const pipDescriptor = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const requestFsDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen');
    const requestPipDescriptor = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'requestPictureInPicture');
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: () => Promise.resolve() });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', { configurable: true, value: () => Promise.resolve() });
      const standard = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      expect(button(standard, 'play') !== null).to.be.true;
      expect(button(standard, 'fullscreen') !== null).to.be.true;
      expect((standard.shadowRoot!.querySelector('[data-control="rate"]')) === (null)).to.equal(true);
      expect((button(standard, 'picture-in-picture')) === (null)).to.equal(true);
      const full = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
      expect(full.shadowRoot!.querySelector('[data-control="rate"]') !== null).to.be.true;
      expect(button(full, 'picture-in-picture') !== null).to.be.true;
      const none = await fixture<LyraVideo>(html`
        <lr-video controls="none" poster="https://example.test/poster.jpg"></lr-video>
      `);
      expect((none.shadowRoot!.querySelector('[part="controls-overlay"]')) === (null)).to.equal(true);
      expect(none.shadowRoot!.querySelector('[part="poster-overlay"]') !== null).to.be.true;
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
      const unsupported = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
      expect((button(unsupported, 'fullscreen')) === (null)).to.equal(true);
      expect((button(unsupported, 'picture-in-picture')) === (null)).to.equal(true);
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', fsDescriptor);
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipDescriptor);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', requestFsDescriptor);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPipDescriptor);
    }
  });

  it('preserves fullscreen platform promises and rejects unsupported calls', async () => {
    const fullscreenDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const exitDescriptor = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      const wrapper = el.shadowRoot!.querySelector('[part~="video-wrapper"]') as HTMLElement;
      const requestPromise = Promise.resolve();
      const exitPromise = Promise.resolve();
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(wrapper, 'requestFullscreen', {
        configurable: true,
        value: () => requestPromise,
      });
      Object.defineProperty(document, 'exitFullscreen', {
        configurable: true,
        value: () => exitPromise,
      });
      expect(el.requestFullscreen() === requestPromise).to.be.true;
      expect(el.exitFullscreen() === exitPromise).to.be.true;

      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
      let rejection: unknown;
      try {
        await el.requestFullscreen();
      } catch (error) {
        rejection = error;
      }
      expect(rejection instanceof DOMException).to.be.true;
      expect((rejection as DOMException).name).to.equal('NotSupportedError');
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', fullscreenDescriptor);
      restoreOwnProperty(document, 'exitFullscreen', exitDescriptor);
    }
  });

  it('uses the selected icon library for every fallback icon', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video icon-library="custom"></lr-video>`);
    const icons = [...el.shadowRoot!.querySelectorAll('lr-icon')];
    expect(icons.length).to.be.greaterThan(0);
    expect(icons.every((icon) => icon.getAttribute('library') === 'custom')).to.be.true;
  });

  it('formats elapsed and duration values with the effective locale', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="ar-EG"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 61 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['٠:٠٥', '١:٠١']);
  });

  it('emits timeupdate while the timeline is scrubbed', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 100 },
      currentTime: { configurable: true, value: 0, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const progress = el.shadowRoot!.querySelector('[part="progress"]') as HTMLInputElement;
    progress.value = '25';
    const eventPromise = oneEvent(el, 'timeupdate');
    progress.dispatchEvent(new Event('input', { bubbles: true }));
    await eventPromise;
    expect(media.currentTime).to.equal(25);
    expect(el.currentTime).to.equal(25);
  });

  it('honors hidden and keeps component stacking isolated', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video hidden></lr-video>`);
    const wrapper = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(el).display).to.equal('none');
    expect(getComputedStyle(el).zIndex).to.equal('auto');
    expect(getComputedStyle(wrapper).isolation).to.equal('isolate');
  });

  it('loads bounded WebVTT thumbnails, resolves relative images, and previews the active cue', async () => {
    const originalFetch = window.fetch;
    let requested = '';
    window.fetch = (async (input: RequestInfo | URL) => {
      requested = String(input);
      return new Response(
        'WEBVTT\n\n00:00.000 --> 00:10.000\nthumbs.jpg#xywh=0,0,160,90\n',
        { headers: { 'content-type': 'text/vtt' } },
      );
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/cues/thumbs.vtt"></lr-video>
      `);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1,
        'thumbnail cues did not load',
      );
      await el.updateComplete;
      const media = nativeVideo(el);
      Object.defineProperties(media, {
        duration: { configurable: true, value: 20 },
        currentTime: { configurable: true, value: 0, writable: true },
      });
      media.dispatchEvent(new Event('loadedmetadata'));
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
      Object.defineProperty(timeline, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 20, height: 20, x: 0, y: 0, toJSON() {} }),
      });
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, bubbles: true }));
      await el.updateComplete;
      const image = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
      expect(requested).to.equal('https://example.test/cues/thumbs.vtt');
      expect(image?.src).to.equal('https://example.test/cues/thumbs.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('loads and cancels thumbnail requests through the adopted owner realm', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const base = frameDocument.createElement('base');
    base.href = 'https://video-frame.example/media/nested/';
    frameDocument.head.append(base);
    const ParentAbortController = window.AbortController;
    const OwnerAbortController = frameWindow.AbortController;
    const ParentURL = window.URL;
    const OwnerURL = frameWindow.URL;
    const originalParentFetch = window.fetch;
    const originalOwnerFetch = frameWindow.fetch;
    const parentRequests: string[] = [];
    const ownerRequests: string[] = [];
    const parentSignals: AbortSignal[] = [];
    const ownerSignals: AbortSignal[] = [];
    let parentUrlCreations = 0;
    let ownerUrlCreations = 0;

    class ParentTrackedAbortController extends ParentAbortController {
      constructor() {
        super();
        parentSignals.push(this.signal);
      }
    }
    class OwnerTrackedAbortController extends OwnerAbortController {
      constructor() {
        super();
        ownerSignals.push(this.signal);
      }
    }
    class ParentTrackedURL extends ParentURL {
      constructor(url: string | URL, base?: string | URL) {
        super(url, base);
        parentUrlCreations++;
      }
    }
    class OwnerTrackedURL extends OwnerURL {
      constructor(url: string | URL, base?: string | URL) {
        super(url, base);
        ownerUrlCreations++;
      }
    }
    const waitForAbort = (signal?: AbortSignal): Promise<Response> =>
      new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => reject(new frameWindow.DOMException('cancelled', 'AbortError')),
          { once: true },
        );
      });

    window.AbortController = ParentTrackedAbortController;
    frameWindow.AbortController = OwnerTrackedAbortController;
    window.URL = ParentTrackedURL;
    frameWindow.URL = OwnerTrackedURL;
    window.fetch = ((input: RequestInfo | URL) => {
      parentRequests.push(String(input));
      return Promise.resolve(new Response('WEBVTT'));
    }) as typeof fetch;
    frameWindow.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      ownerRequests.push(url);
      if (url.endsWith('/current.vtt')) {
        return Promise.resolve(
          new Response('WEBVTT\n\n00:00.000 --> 00:10.000\ncurrent.jpg\n'),
        );
      }
      return waitForAbort(init?.signal ?? undefined);
    }) as typeof fetch;

    let el: LyraVideo | undefined;
    try {
      el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;

      el.thumbnails = 'thumbs/old.vtt';
      await el.updateComplete;
      await waitUntil(() => ownerRequests.length === 1, 'the first owner request did not start');

      el.thumbnails = 'thumbs/current.vtt';
      await el.updateComplete;
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1,
        'the replacement owner request did not load',
      );
      expect(ownerSignals[0]?.aborted, 'replacement must abort the retained owner signal').to.be.true;
      expect(ownerSignals[1]?.aborted).to.be.false;
      expect(parentSignals.length).to.equal(0);
      expect(parentRequests).to.deep.equal([]);
      expect(parentUrlCreations, 'thumbnail URLs must not use the ambient parser').to.equal(0);
      expect(ownerUrlCreations).to.be.greaterThan(2);
      expect(ownerRequests).to.deep.equal([
        'https://video-frame.example/media/nested/thumbs/old.vtt',
        'https://video-frame.example/media/nested/thumbs/current.vtt',
      ]);
      expect(
        (el as unknown as { thumbnailCues: Array<{ src: string }> }).thumbnailCues[0]?.src,
      ).to.equal('https://video-frame.example/media/nested/thumbs/current.jpg');

      el.thumbnails = 'thumbs/pending.vtt';
      await el.updateComplete;
      await waitUntil(() => ownerSignals.length === 3, 'the pending owner request did not start');
      el.remove();
      await aTimeout(0);
      expect(ownerSignals[2]?.aborted, 'disconnect must abort the retained owner signal').to.be.true;
    } finally {
      el?.remove();
      window.AbortController = ParentAbortController;
      frameWindow.AbortController = OwnerAbortController;
      window.URL = ParentURL;
      frameWindow.URL = OwnerURL;
      window.fetch = originalParentFetch;
      frameWindow.fetch = originalOwnerFetch;
      iframe.remove();
    }
  });

  it('never fetches an unsafe thumbnail URL', async () => {
    const originalFetch = window.fetch;
    let calls = 0;
    window.fetch = (async () => {
      calls += 1;
      return new Response('WEBVTT');
    }) as typeof fetch;
    try {
      await fixture<LyraVideo>(html`<lr-video thumbnails="javascript:alert(1)"></lr-video>`);
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('fails closed before retaining a thumbnail file above the byte ceiling', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response('WEBVTT', {
      headers: { 'content-length': String(256 * 1024 + 1) },
    })) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/oversized.vtt"></lr-video>
      `);
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      expect(internal.thumbnailCues.length).to.equal(0);
      expect((el.shadowRoot!.querySelector('[part="thumbnail"]')) === (null)).to.equal(true);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('caps parsed thumbnail entries even when the VTT remains below its byte ceiling', async () => {
    const originalFetch = window.fetch;
    const cues = Array.from(
      { length: 2_005 },
      (_value, index) => `00:00.000 --> 00:01.000\n${index}.jpg`,
    ).join('\n\n');
    window.fetch = (async () => new Response(`WEBVTT\n\n${cues}`)) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/capped.vtt"></lr-video>
      `);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      await waitUntil(
        () => internal.thumbnailCues.length === 2_000,
        'thumbnail cue cap did not load',
        { timeout: 5_000 },
      );
      expect(internal.thumbnailCues.length).to.equal(2_000);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('prevents a stale thumbnail response from overwriting a newer source', async () => {
    const originalFetch = window.fetch;
    let resolveOld!: (value: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    window.fetch = ((input: RequestInfo | URL) => {
      if (String(input).includes('old.vtt')) return oldResponse;
      return Promise.resolve(new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nnew.jpg\n'));
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video thumbnails="https://example.test/old.vtt"></lr-video>`);
      el.thumbnails = 'https://example.test/new.vtt';
      await el.updateComplete;
      await aTimeout(0);
      resolveOld(new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nold.jpg\n'));
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: Array<{ src: string }> };
      expect(internal.thumbnailCues.length).to.equal(1);
      expect(internal.thumbnailCues[0]!.src).to.equal('https://example.test/new.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('shows the active native caption even when custom controls are disabled', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="none">
        <track src="https://example.test/en.vtt" kind="captions" srclang="en" label="English" default>
      </lr-video>
    `);
    const media = nativeVideo(el);
    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: [{ text: 'Hello world' }],
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: track, length: 1 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    track.dispatchEvent(new Event('cuechange'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="caption"]')?.textContent).to.equal('Hello world');
    expect((el.shadowRoot!.querySelector('[part="controls-overlay"]')) === (null)).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('shows a caption selector only after selectable native tracks become available', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const first = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const second = new EventTarget() as typeof first;
    Object.assign(first, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null,
    });
    Object.assign(second, {
      kind: 'subtitles', label: 'Français', language: 'fr', mode: 'disabled', activeCues: null,
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: first, 1: second, length: 2 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[data-control="captions"]') as HTMLSelectElement;
    expect(select !== null).to.be.true;
    expect(select.options.length).to.equal(3);
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    expect(first.mode).to.equal('disabled');
    expect(second.mode).to.equal('hidden');
  });

  it('names unlabeled caption tracks in the current locale and keeps an invalid language selectable', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en"></lr-video>`);
    const media = nativeVideo(el);
    const french = media.addTextTrack('captions', '', 'fr');
    const invalid = media.addTextTrack('subtitles', '', 'unknown language');
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
    expect(select.options[1]?.textContent?.trim()).to.equal(new Intl.DisplayNames('en', { type: 'language' }).of('fr'));
    expect(select.options[2]?.textContent?.trim()).to.equal('unknown language');
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    expect(french.mode).to.equal('disabled');
    expect(invalid.mode).to.equal('hidden');
  });

  it('keeps the chosen caption track after the element is moved', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const first = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const second = new EventTarget() as typeof first;
    Object.assign(first, { kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null });
    Object.assign(second, { kind: 'subtitles', label: 'Français', language: 'fr', mode: 'disabled', activeCues: null });
    Object.defineProperty(media, 'textTracks', { configurable: true, value: { 0: first, 1: second, length: 2 } });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[data-control="captions"]') as HTMLSelectElement;
    select.value = '1';
    select.dispatchEvent(new Event('change'));

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]') !== null);

    expect(first.mode).to.equal('disabled');
    expect(second.mode).to.equal('hidden');
    expect(el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!.value).to.equal('1');
  });

  it('formats the playback-rate options through the localized rate message', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="full" .strings=${{ avPlayerRateOption: '{rate}-fach' }}></lr-video>
    `);
    const labels = [...el.shadowRoot!.querySelectorAll('[data-control="rate"] option')]
      .map((option) => option.textContent!.trim());
    expect(labels).to.deep.equal(['0.5-fach', '0.75-fach', '1-fach', '1.25-fach', '1.5-fach', '2-fach']);
  });

  it('names the rate select from the shared playback-rate message', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="full" .strings=${{ avPlayerPlaybackRate: 'Vitesse' }}></lr-video>
    `);
    expect(el.shadowRoot!.querySelector('[data-control="rate"]')!.getAttribute('aria-label')).to.equal('Vitesse');
  });

  it('renders caption and rate selects with themed decorative chevrons', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video
        controls="full"
        style="--controls-background: rgb(1, 2, 3); --controls-color: rgb(4, 5, 6); --lr-space-l: 37px"
      ></lr-video>
    `);
    const media = nativeVideo(el);
    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null,
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: track, length: 1 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const selects = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>(
      '[data-control="captions"], [data-control="rate"]',
    )];
    expect(selects.length).to.equal(2);
    for (const select of selects) {
      const wrapper = select.closest<HTMLElement>('.select-control');
      const chevron = wrapper?.querySelector<HTMLElement>('.select-control-icon');
      expect(wrapper !== null).to.be.true;
      expect(chevron !== null).to.be.true;
      expect(chevron?.getAttribute('aria-hidden')).to.equal('true');
      expect(getComputedStyle(chevron!).pointerEvents).to.equal('none');
      expect(getComputedStyle(select).appearance).to.equal('none');
      expect(getComputedStyle(select).paddingInlineEnd).to.equal('37px');
      expect(getComputedStyle(select.options[0]!).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(select.options[0]!).color).to.equal('rgb(4, 5, 6)');
    }
  });

  it('pauses only visibility-owned playback and resumes it when visible again', async () => {
    const originalObserver = window.IntersectionObserver;
    let callback!: IntersectionObserverCallback;
    let observerCount = 0;
    let disconnectCount = 0;
    class FakeIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
        observerCount += 1;
      }
      observe() {}
      unobserve() {}
      disconnect() { disconnectCount += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      FakeIntersectionObserver as unknown as typeof IntersectionObserver;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);
      callback([{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(stub.playCalls).to.equal(0);
      callback(
        [{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry, { target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(stub.pauseCalls).to.equal(1);
      callback([{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(1);
      const parent = el.parentElement!;
      nativeVideo(el).dispatchEvent(new Event('play'));
      await el.updateComplete;
      expect(el.playing).to.be.true;
      el.remove();
      await aTimeout(0);
      expect(el.playing).to.be.false;
      parent.append(el);
      await aTimeout(0);
      expect(observerCount).to.equal(2);
      expect(disconnectCount).to.be.greaterThan(0);
      let relays = 0;
      el.addEventListener('pause', () => { relays += 1; });
      nativeVideo(el).dispatchEvent(new Event('pause'));
      expect(relays).to.equal(1);
    } finally {
      (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = originalObserver;
    }
  });

  it('does not resume after public pause() takes ownership from the visibility observer', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.pause();

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('does not resume after src replacement starts a new source generation', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.src = 'https://example.test/replacement.mp4';
      await el.updateComplete;
      await aTimeout(0);
      expect(stub.loadCalls).to.equal(1);

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('does not resume after load() starts a new source generation', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.load();
      expect(stub.loadCalls).to.equal(1);

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('reconstructs its visibility observer in the adopted iframe realm', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const OriginalMainObserver = window.IntersectionObserver;
    const OriginalFrameObserver = frameWindow.IntersectionObserver;
    let mainConstructions = 0;
    let frameConstructions = 0;
    let mainDisconnects = 0;
    let frameDisconnects = 0;
    let mainCallback: IntersectionObserverCallback | undefined;
    let frameCallback: IntersectionObserverCallback | undefined;
    class MainObserver {
      constructor(callback: IntersectionObserverCallback) {
        mainConstructions += 1;
        mainCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() { mainDisconnects += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    class FrameObserver {
      constructor(callback: IntersectionObserverCallback) {
        frameConstructions += 1;
        frameCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() { frameDisconnects += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    window.IntersectionObserver = MainObserver as unknown as typeof IntersectionObserver;
    frameWindow.IntersectionObserver = FrameObserver as unknown as typeof IntersectionObserver;
    let el: LyraVideo | undefined;

    try {
      el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const playback = stubPlayback(nativeVideo(el), false);
      expect(mainConstructions).to.equal(1);
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;

      expect(mainDisconnects, 'the source-realm observer is disconnected').to.be.greaterThan(0);
      expect(frameConstructions, 'the observer is rebuilt from the owner window').to.equal(1);
      const pauseCallsBeforeStaleDelivery = playback.pauseCalls;
      mainCallback?.(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'a queued source-realm delivery is ignored after adoption').to.equal(
        pauseCallsBeforeStaleDelivery,
      );
      playback.paused = false;
      frameCallback?.(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'the current owner-realm delivery still controls playback').to.equal(
        pauseCallsBeforeStaleDelivery + 1,
      );
      el.remove();
      await aTimeout(0);
      expect(frameDisconnects, 'disconnect tears down the current-realm observer').to.equal(1);
    } finally {
      el?.remove();
      window.IntersectionObserver = OriginalMainObserver;
      frameWindow.IntersectionObserver = OriginalFrameObserver;
      iframe.remove();
    }
  });

  it('applies caller strings to the semantic controls and native video name', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video .strings=${{
        videoPlayerLabel: 'Lecteur vidéo',
        play: 'Lire',
        videoMute: 'Couper le son',
        videoVolume: 'Volume vidéo',
      }}></lr-video>
    `);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Lecteur vidéo');
    expect(button(el, 'play')?.getAttribute('aria-label')).to.equal('Lire');
    expect(button(el, 'mute')?.getAttribute('aria-label')).to.equal('Couper le son');
    expect(el.shadowRoot!.querySelector('[data-control="volume"]')?.getAttribute('aria-label')).to.equal('Volume vidéo');
  });

  it('keeps a host label on the host and gives the nested native video a purpose-specific name', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video aria-label="Host-provided name" title="Visible title"></lr-video>
    `);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
  });

  it('lays out at a 320px allocation and remains accessible when populated', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-video src=${VIDEO_SRC} poster="https://example.test/poster.jpg" title="A very long localized video title"></lr-video>
      </div>
    `);
    const el = wrapper.querySelector('lr-video') as LyraVideo;
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    expect(getComputedStyle(controls).flexWrap).to.equal('wrap');
    await expect(el).to.be.accessible();
  });

  it('places controls below the media strictly below the root-relative medium boundary', async () => {
    const originalRootSize = document.documentElement.style.fontSize;
    try {
      for (const rootSize of [16, 20]) {
        document.documentElement.style.fontSize = `${rootSize}px`;
        for (const delta of [-1, 0]) {
          const el = await fixture<LyraVideo>(html`
            <lr-video controls="full" style=${`inline-size: ${rootSize * 30 + delta}px`}></lr-video>
          `);
          const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="controls-overlay"]')!;
          expect(getComputedStyle(overlay).position, `${rootSize}px root, ${delta}px from boundary`).to.equal(
            delta < 0 ? 'relative' : 'absolute',
          );
          if (delta < 0) {
            const video = nativeVideo(el);
            expect(overlay.getBoundingClientRect().top).to.be.at.least(video.getBoundingClientRect().bottom);
          }
        }
      }
    } finally {
      document.documentElement.style.fontSize = originalRootSize;
    }
  });

  it('keeps a two-line caption clear of every full control around the compact allocation boundary', async () => {
    const originalRootSize = document.documentElement.style.fontSize;
    const fullscreenEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const pipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const requestFullscreen = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen');
    const requestPictureInPicture = Object.getOwnPropertyDescriptor(
      HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      for (const { rootSize, width } of [16, 20].flatMap((rootSize) =>
        [-1, 0].map((delta) => ({ rootSize, width: rootSize * 20 + delta })),
      )) {
        document.documentElement.style.fontSize = `${rootSize}px`;
        const wrapper = await fixture<HTMLElement>(html`
          <div style=${`inline-size: ${width}px`}><lr-video controls="full"></lr-video></div>
        `);
        const el = wrapper.querySelector('lr-video') as LyraVideo;
        const media = nativeVideo(el);
        const track = new EventTarget() as EventTarget & {
          kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
        };
        Object.assign(track, {
          kind: 'captions',
          label: 'English',
          language: 'en',
          mode: 'showing',
          activeCues: [{ text: 'A deliberately long first caption line\nand a second caption line' }],
        });
        Object.defineProperty(media, 'textTracks', {
          configurable: true,
          value: { 0: track, length: 1 },
        });
        media.dispatchEvent(new Event('loadedmetadata'));
        track.dispatchEvent(new Event('cuechange'));
        await el.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

        const caption = el.shadowRoot!.querySelector<HTMLElement>('[part="caption"]')!;
        const video = el.shadowRoot!.querySelector<HTMLElement>('[part~="video"]')!;
        const captionRect = caption.getBoundingClientRect();
        const videoRect = video.getBoundingClientRect();
        const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>(
          '[part="controls"] button, [part="controls"] select, [part="controls"] input',
        )];
        expect(controls.length).to.equal(8);
        expect(captionRect.top >= videoRect.top).to.equal(true);
        expect(captionRect.bottom <= videoRect.bottom).to.equal(true);
        for (const control of controls) {
          const controlRect = control.getBoundingClientRect();
          expect(controlRect.width > 0 && controlRect.height > 0, `${control.localName} is visible`).to.equal(true);
          const overlaps =
            captionRect.left < controlRect.right &&
            captionRect.right > controlRect.left &&
            captionRect.top < controlRect.bottom &&
            captionRect.bottom > controlRect.top;
          expect(overlaps, `${width}px caption must clear ${control.localName}`).to.equal(false);
        }
      }
    } finally {
      document.documentElement.style.fontSize = originalRootSize;
      restoreOwnProperty(document, 'fullscreenEnabled', fullscreenEnabled);
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipEnabled);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', requestFullscreen);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPictureInPicture);
    }
  });

  it('inherits RTL while keeping elapsed-time progression physical and animating only pointer feedback', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video dir="rtl"></lr-video>`);
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const play = button(el, 'play')!;
    expect(getComputedStyle(controls).direction).to.equal('rtl');
    expect(getComputedStyle(timeline).direction).to.equal('ltr');
    expect(getComputedStyle(play).animationName).to.equal('none');
    expect(getComputedStyle(play).transitionProperty).to.equal('background-color, color, border-color');
  });

  it('eases control hover feedback and stops under reduced motion', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const controls = [button(el, 'play')!, button(el, 'mute')!, button(el, 'volume')!, button(el, 'rate')!];
    expect(controls.every((control) => getComputedStyle(control).transitionDuration !== '0s')).to.equal(true);
    await setReducedMotion('reduce');
    try {
      expect(controls.every((control) => getComputedStyle(control).transitionDuration === '0s')).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('uses native range ArrowRight/ArrowLeft behavior on the physical RTL timeline axis', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video dir="rtl"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 60 },
      currentTime: { configurable: true, value: 20, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
    progress.focus();
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const advanced = el.currentTime;
    expect(advanced).to.be.greaterThan(20);
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(el.currentTime).to.be.lessThan(advanced);
  });

  it('is accessible with controls disabled', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="none" title="Captioned clip"></lr-video>
    `);
    await expect(el).to.be.accessible();
  });
});

describe('lr-video control surface', () => {
  it('keeps one progress range identity while disabling unknown, errored, and reset durations', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC}></lr-video>`);
    const media = nativeVideo(el);
    const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
    expect(progress.disabled, 'unknown duration').to.be.true;

    Object.defineProperties(media, {
      duration: { configurable: true, value: 60 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="progress"]') === progress).to.be.true;
    expect(progress.disabled, 'known positive duration').to.be.false;

    media.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="progress"]') === progress).to.be.true;
    expect(progress.disabled, 'native error').to.be.true;

    el.src = 'https://example.test/replacement.mp4';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="progress"]') === progress).to.be.true;
    expect(progress.disabled, 'source reset').to.be.true;
  });

  it('renders the caption and rate selects in the component font', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full" style="font-family: monospace; font-size: 21px"></lr-video>`);
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('.select-control > select')!;
    expect(getComputedStyle(select).fontSize).to.equal('21px');
    expect(getComputedStyle(select).fontFamily).to.equal(getComputedStyle(el).fontFamily);
  });

  it('speaks the native timeline value once, in localized clock time', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video lang="ar-EG" .strings=${{ avPlayerPosition: '{current} sur {duration}' }}></lr-video>
    `);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 61 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;

    const progress = el.shadowRoot!.querySelector('[part="progress"]') as HTMLInputElement;
    expect(progress.getAttribute('aria-valuetext')).to.equal('٠:٠٥ sur ١:٠١');
    expect(progress.hasAttribute('aria-describedby'), 'the value text is spoken once').to.be.false;

    const plain = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const plainMedia = nativeVideo(plain);
    Object.defineProperties(plainMedia, {
      duration: { configurable: true, value: 61 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    plainMedia.dispatchEvent(new Event('loadedmetadata'));
    plainMedia.dispatchEvent(new Event('timeupdate'));
    await plain.updateComplete;
    const plainProgress = plain.shadowRoot!.querySelector('[part="progress"]') as HTMLInputElement;
    expect(plainProgress.getAttribute('aria-valuetext'), 'the English fallback renders with no locale registered').to.equal('0:05 of 1:01');
    plainMedia.currentTime = 30;
    plainMedia.dispatchEvent(new Event('timeupdate'));
    await plain.updateComplete;
    expect(plainProgress.getAttribute('aria-valuetext')).to.equal('0:30 of 1:01');
  });

  it('speaks the volume range as a localized percentage that follows volume changes', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="ar-EG" volume="0.5"></lr-video>`);
    const volume = el.shadowRoot!.querySelector('[data-control="volume"]') as HTMLInputElement;
    expect(volume.getAttribute('aria-valuetext')).to.equal(new Intl.NumberFormat('ar-EG', { style: 'percent' }).format(0.5));
    const plain = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const plainVolume = plain.shadowRoot!.querySelector('[data-control="volume"]') as HTMLInputElement;
    plain.volume = 0.25;
    await plain.updateComplete;
    expect(plainVolume.getAttribute('aria-valuetext')).to.equal('25%');
    plainVolume.value = '0.8';
    plainVolume.dispatchEvent(new Event('input', { bubbles: true }));
    await plain.updateComplete;
    expect(plainVolume.getAttribute('aria-valuetext')).to.equal('80%');
  });

  it('keeps a value text on the disabled timeline before duration is known', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const progress = el.shadowRoot!.querySelector('[part="progress"]') as HTMLInputElement;
    expect(progress.disabled).to.be.true;
    expect(progress.getAttribute('aria-valuetext')).to.equal('0:00 of 0:00');
  });

  it('forwards host focus()/blur()/click() to the play control and re-dispatches its focus/blur with no prefixed alias', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-video></lr-video></div>`);
    const el = wrapper.querySelector('lr-video') as LyraVideo;
    await el.updateComplete;
    const play = button(el, 'play')!;
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    const sequence: string[] = [];
    wrapper.addEventListener('focus', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('focus');
    });
    wrapper.addEventListener('blur', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('blur');
    });
    wrapper.addEventListener('lr-focus', () => {
      aliases.push('lr-focus');
    });
    wrapper.addEventListener('lr-blur', () => {
      aliases.push('lr-blur');
    });

    el.focus();
    expect(el.shadowRoot!.activeElement === play).to.equal(true);

    let clicks = 0;
    play.addEventListener('click', () => {
      clicks += 1;
    });
    el.click();
    expect(clicks).to.equal(1);

    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
    expect(sequence).to.deep.equal(['focus', 'blur']);
    expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
  });

  it('applies the volume slider and playback-rate selector to the media element', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const media = nativeVideo(el);
    stubPlayback(media);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 30 },
      currentTime: { configurable: true, value: 0, writable: true },
      volume: { configurable: true, value: 1, writable: true },
      muted: { configurable: true, value: false, writable: true },
      playbackRate: { configurable: true, value: 1, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const volume = el.shadowRoot!.querySelector<HTMLInputElement>('[data-control="volume"]')!;
    volume.value = '0.4';
    volume.dispatchEvent(new Event('input', { bubbles: true }));
    expect(media.volume).to.equal(0.4);
    media.dispatchEvent(new Event('volumechange'));
    await el.updateComplete;
    expect(el.volume).to.equal(0.4);

    const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    rate.value = '2';
    rate.dispatchEvent(new Event('change', { bubbles: true }));
    expect(media.playbackRate).to.equal(2);
    media.dispatchEvent(new Event('ratechange'));
    await el.updateComplete;
    expect(testState(el).playbackRate).to.equal(2);
  });

  it('renders exactly one selected rate option, splicing in an off-preset playbackRate reached via a native ratechange', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 30 },
      currentTime: { configurable: true, value: 0, writable: true },
      playbackRate: { configurable: true, value: 1, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    // A native ratechange can report a rate outside the fixed PLAYBACK_RATES preset list -- e.g.
    // a platform media-key or picture-in-picture window rate change.
    Object.defineProperty(media, 'playbackRate', { configurable: true, value: 1.9, writable: true });
    media.dispatchEvent(new Event('ratechange'));
    await el.updateComplete;

    expect(testState(el).playbackRate).to.equal(1.9);
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    const options = [...select.options];
    const selected = options.filter((option) => option.selected);
    expect(selected.length, 'exactly one option must be selected').to.equal(1);
    expect(Number(selected[0]!.value), 'the selected option must reflect the real off-preset rate').to.equal(1.9);
    expect(select.value).to.equal('1.9');
  });

  it('starts playback from the poster overlay', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video poster="https://example.test/poster.jpg"></lr-video>
    `);
    const stub = stubPlayback(nativeVideo(el));
    const poster = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    const controlPlay = button(el, 'play')!;
    expect(controlPlay.closest<HTMLElement>('.icon-button-stack')?.hidden).to.be.true;
    expect(poster.hidden).to.be.false;
    poster.click();
    await stub.playResult;
    expect(stub.playCalls).to.equal(1);

    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="poster-play-button"]') === null).to.be.true;
    expect(controlPlay.closest<HTMLElement>('.icon-button-stack')?.hidden).to.be.false;
  });

  it('takes the poster-suppressed controls-bar play button out of layout and out of the tab order', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video poster="https://example.test/poster.jpg"></lr-video>
    `);
    const controlPlay = button(el, 'play')!;
    const stack = controlPlay.closest<HTMLElement>('.icon-button-stack')!;
    expect(stack.hidden).to.be.true;
    // .hidden alone proves nothing: .icon-button-stack declares display: inline-grid
    // unconditionally, and an author-origin declaration outranks the UA stylesheet's
    // [hidden] { display: none } whatever their specificities. inline-grid keeps the button
    // painted AND focusable next to the poster's own big play button; display: none removes it
    // from both.
    expect(getComputedStyle(stack).display).to.equal('none');
    expect(stack.getClientRects().length).to.equal(0);
    expect(controlPlay.getClientRects().length).to.equal(0);

    controlPlay.focus();
    expect(el.shadowRoot!.activeElement === controlPlay).to.be.false;

    // Dismissing the poster restores both the box and the tab stop.
    const stub = stubPlayback(nativeVideo(el));
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!.click();
    await stub.playResult;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(stack.hidden).to.be.false;
    // 'grid', not the authored 'inline-grid': [part='controls'] is a flex container, so it
    // blockifies its children's outer display.
    expect(getComputedStyle(stack).display).to.equal('grid');
    expect(stack.getClientRects().length).to.equal(1);
    controlPlay.focus();
    expect(el.shadowRoot!.activeElement === controlPlay).to.be.true;
  });

  it('drives fullscreen and picture-in-picture from their controls and native events', async () => {
    const fsEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const pipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const fsElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    const pipElement = Object.getOwnPropertyDescriptor(document, 'pictureInPictureElement');
    const requestFs = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen');
    const exitFs = Object.getOwnPropertyDescriptor(Document.prototype, 'exitFullscreen');
    const requestPip = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'requestPictureInPicture');
    const exitPip = Object.getOwnPropertyDescriptor(Document.prototype, 'exitPictureInPicture');
    let fullscreenRequests = 0;
    let fullscreenExits = 0;
    let pipRequests = 0;
    let pipExits = 0;
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null, writable: true });
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null, writable: true });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => { fullscreenRequests += 1; return Promise.resolve(); },
      });
      Object.defineProperty(Document.prototype, 'exitFullscreen', {
        configurable: true,
        value: () => { fullscreenExits += 1; return Promise.resolve(); },
      });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => { pipRequests += 1; return Promise.resolve({} as PictureInPictureWindow); },
      });
      Object.defineProperty(Document.prototype, 'exitPictureInPicture', {
        configurable: true,
        value: () => { pipExits += 1; return Promise.resolve(); },
      });

      const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
      const wrapper = el.shadowRoot!.querySelector('[part="video-wrapper"], [part~="wrapper"]');

      button(el, 'fullscreen')!.click();
      await el.updateComplete;
      expect(fullscreenRequests).to.equal(1);

      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el });
      Object.defineProperty(el.shadowRoot!, 'fullscreenElement', { configurable: true, value: wrapper });
      document.dispatchEvent(new Event('fullscreenchange'));
      await el.updateComplete;
      expect(testState(el).fullscreen).to.equal(wrapper !== null);

      if (testState(el).fullscreen) {
        button(el, 'fullscreen')!.click();
        await el.updateComplete;
        expect(fullscreenExits).to.equal(1);
      }

      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
      Object.defineProperty(el.shadowRoot!, 'fullscreenElement', { configurable: true, value: null });
      document.dispatchEvent(new Event('fullscreenchange'));
      await el.updateComplete;
      expect(testState(el).fullscreen).to.equal(false);

      button(el, 'picture-in-picture')!.click();
      await el.updateComplete;
      expect(pipRequests).to.equal(1);

      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: el });
      Object.defineProperty(el.shadowRoot!, 'pictureInPictureElement', { configurable: true, value: nativeVideo(el) });
      nativeVideo(el).dispatchEvent(new Event('enterpictureinpicture', { bubbles: true }));
      await el.updateComplete;
      expect(testState(el).pictureInPicture).to.equal(true);

      button(el, 'picture-in-picture')!.click();
      await el.updateComplete;
      expect(pipExits).to.equal(1);

      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null });
      Object.defineProperty(el.shadowRoot!, 'pictureInPictureElement', { configurable: true, value: null });
      nativeVideo(el).dispatchEvent(new Event('leavepictureinpicture', { bubbles: true }));
      await el.updateComplete;
      expect(testState(el).pictureInPicture).to.equal(false);
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', fsEnabled);
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipEnabled);
      restoreOwnProperty(document, 'fullscreenElement', fsElement);
      restoreOwnProperty(document, 'pictureInPictureElement', pipElement);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', requestFs);
      restoreOwnProperty(Document.prototype, 'exitFullscreen', exitFs);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPip);
      restoreOwnProperty(Document.prototype, 'exitPictureInPicture', exitPip);
    }
  });

  it('clears the timeline thumbnail when the pointer leaves the track', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    timeline.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 10 }));
    await el.updateComplete;
    timeline.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="thumbnail"]')) === (null)).to.equal(true);
  });
});

describe('lr-video coverage gap-filling', () => {
  it('accepts every documented preload policy', async () => {
    const auto = await fixture<LyraVideo>(html`<lr-video preload="auto"></lr-video>`);
    expect(nativeVideo(auto).preload).to.equal('auto');
    const none = await fixture<LyraVideo>(html`<lr-video preload="none"></lr-video>`);
    expect(nativeVideo(none).preload).to.equal('none');
  });

  it('parses a valid three-part timestamp cue and skips malformed, reversed, unsafe, and structurally invalid ones', async () => {
    const originalFetch = window.fetch;
    const vtt = [
      'WEBVTT',
      '',
      '-->',
      'phantom.jpg',
      '',
      'abc --> 00:10.000',
      'badstart.jpg',
      '',
      '-1:30 --> 00:10.000',
      'negative.jpg',
      '',
      '00:10.000 --> 00:05.000',
      'reversed.jpg',
      '',
      '00:00.000 --> 00:10.000',
      'javascript:alert(1)',
      '',
      '00:00.000 --> 00:10.000',
      'sprite-invalid.jpg#xywh=0,0,0,0',
      '',
      '00:00.000 --> 00:10.000',
      'http://[',
      '',
      '01:00:00.000 --> 01:00:10.000',
      'hour.jpg',
      '',
    ].join('\n');
    window.fetch = (async () => new Response(vtt)) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/cues/mixed.vtt"></lr-video>
      `);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length > 0,
        'thumbnail cues did not load',
      );
      const internal = el as unknown as { thumbnailCues: Array<{ start: number; end: number; src: string }> };
      expect(internal.thumbnailCues.length, 'only the valid three-part cue should survive').to.equal(1);
      expect(internal.thumbnailCues[0]?.start).to.equal(3600);
      expect(internal.thumbnailCues[0]?.end).to.equal(3610);
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/cues/hour.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('renders an uncropped thumbnail image when the active cue has no sprite crop', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:10.000\nplain.jpg\n',
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/cues/plain.vtt"></lr-video>
      `);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1,
        'the plain thumbnail cue did not load',
      );
      const media = nativeVideo(el);
      Object.defineProperties(media, {
        duration: { configurable: true, value: 20 },
        currentTime: { configurable: true, value: 0, writable: true },
      });
      media.dispatchEvent(new Event('loadedmetadata'));
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
      Object.defineProperty(timeline, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 20, height: 20, x: 0, y: 0, toJSON() {} }),
      });
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: 25, bubbles: true }));
      await el.updateComplete;
      const frame = el.shadowRoot!.querySelector('[part="thumbnail"] > div') as HTMLElement;
      const image = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
      expect(image?.src).to.equal('https://example.test/cues/plain.jpg');
      expect(image.style.transform).to.equal('');
      expect(frame.style.width).to.equal('');
      expect(frame.style.height).to.equal('');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('discards a thumbnail response whose fetch fails with a non-OK status', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response('WEBVTT', { status: 404 })) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/missing.vtt"></lr-video>
      `);
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      expect(internal.thumbnailCues.length).to.equal(0);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('discards a thumbnail response that finishes reading after a newer generation has started', async () => {
    const originalFetch = window.fetch;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const staleBody = new ReadableStream<Uint8Array>({
      start(streamController) { controller = streamController; },
    });
    let calls = 0;
    window.fetch = (async (input: RequestInfo | URL) => {
      calls += 1;
      if (String(input).endsWith('stale.vtt')) {
        return new Response(staleBody);
      }
      return new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nfresh.jpg\n');
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/stale.vtt"></lr-video>
      `);
      await waitUntil(() => calls === 1, 'the stale fetch did not start');

      el.thumbnails = 'https://example.test/fresh.vtt';
      await el.updateComplete;
      const internal = el as unknown as { thumbnailCues: Array<{ src: string }> };
      await waitUntil(() => internal.thumbnailCues.length === 1, 'the fresh generation did not load');
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/fresh.jpg');

      controller.enqueue(new TextEncoder().encode('WEBVTT\n\n00:00.000 --> 00:10.000\nstale.jpg\n'));
      controller.close();
      await aTimeout(0);
      expect(internal.thumbnailCues.length, 'a stale response must not overwrite fresher cues').to.equal(1);
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/fresh.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('clears any active thumbnail preview as soon as a new thumbnails source starts loading', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:10.000\nfirst.jpg\n',
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/first.vtt"></lr-video>
      `);
      const internal = el as unknown as { thumbnailCues: unknown[]; activeThumbnail?: unknown };
      await waitUntil(() => internal.thumbnailCues.length === 1, 'first cues did not load');
      internal.activeThumbnail = { start: 0, end: 10, src: 'https://example.test/first.jpg' };
      el.thumbnails = 'https://example.test/second.vtt';
      await el.updateComplete;
      await aTimeout(0);
      expect(internal.activeThumbnail).to.equal(undefined);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('reloads thumbnails when reconnected after being disconnected with a thumbnails source set', async () => {
    const originalFetch = window.fetch;
    let calls = 0;
    window.fetch = (async () => {
      calls += 1;
      return new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nthumb.jpg\n');
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/reconnect.vtt"></lr-video>
      `);
      await waitUntil(() => calls === 1, 'the initial thumbnail fetch did not start');
      const parent = el.parentElement!;
      parent.append(el);
      // wait-reason: a same-task DOM move must keep the loaded thumbnail track.
      await aTimeout(20);
      expect(calls, 'a same-task move does not refetch thumbnails').to.equal(1);
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => calls === 2, 'reconnecting did not reload thumbnails');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('renders the time readout in the translated order with each time in its own span', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en" .strings=${{ videoTimeReadout: '{duration} sur {current}' }}></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 61 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['1:01', '0:05']);
    const separators = [...el.shadowRoot!.querySelectorAll('[data-time] + [aria-hidden="true"]')].map((node) => node.textContent);
    expect(separators).to.deep.equal(['sur']);
  });

  it('renders no separator when the translated time readout has none', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en" .strings=${{ videoTimeReadout: '{current} {duration}' }}></lr-video>`);
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['0:00', '0:00']);
    expect(el.shadowRoot!.querySelectorAll('[data-time] + [aria-hidden="true"]').length).to.equal(0);
  });

  it('formats hour-scale durations with an hours segment', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 3661 },
      currentTime: { configurable: true, value: 3661, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['1:01:01', '1:01:01']);
  });

  it('leaves currentTime untouched when the current-time attribute is re-set to its existing value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime).to.equal(5);
    el.currentTime = 9;
    await el.updateComplete;
    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime, 're-setting the same attribute value must not reassign currentTime').to.equal(9);
  });

  it('clamps out-of-range volume, currentTime, and duration assigned directly on the IDL property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    el.volume = 5;
    await el.updateComplete;
    expect(el.volume).to.equal(1);

    el.currentTime = -5;
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);

    el.duration = -10;
    await el.updateComplete;
    expect(el.duration).to.equal(0);
  });

  it('resets playback state and clears captions when src changes after mount', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC}></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 20 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(el.duration).to.equal(20);

    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: [{ text: 'Hi' }],
    });
    Object.defineProperty(media, 'textTracks', { configurable: true, value: { 0: track, length: 1 } });
    (el as unknown as { bindCaptionTracks: () => void }).bindCaptionTracks();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="caption"]')?.textContent).to.equal('Hi');

    el.src = 'https://example.test/other.mp4';
    await el.updateComplete;
    expect(el.playing).to.be.false;
    expect(el.duration).to.equal(0);
    expect(el.currentTime).to.equal(0);
    await aTimeout(0);
    expect((el.shadowRoot!.querySelector('[part="caption"]')) === (null)).to.equal(true);
    expect((el as unknown as { captionTracks: unknown[] }).captionTracks.length).to.equal(0);
  });

  it('reconfigures the visibility observer when autoplay-on-visible toggles after mount, tolerating empty and detached deliveries', async () => {
    const originalObserver = window.IntersectionObserver;
    let callback!: IntersectionObserverCallback;
    let observerCount = 0;
    let disconnectCount = 0;
    class FakeIntersectionObserver {
      constructor(next: IntersectionObserverCallback) { callback = next; observerCount += 1; }
      observe() {}
      unobserve() {}
      disconnect() { disconnectCount += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      FakeIntersectionObserver as unknown as typeof IntersectionObserver;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      expect(observerCount).to.equal(1);
      const playback = stubPlayback(nativeVideo(el), false);
      callback(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'visibility owns the pause').to.equal(1);

      el.autoplayOnVisible = false;
      await el.updateComplete;
      await aTimeout(0);
      expect(disconnectCount, 'turning the feature off disconnects the existing observer').to.be.greaterThan(0);
      expect(playback.playCalls, 'disabling the feature releases its owned pause').to.equal(1);

      el.autoplayOnVisible = true;
      await el.updateComplete;
      await aTimeout(0);
      expect(observerCount).to.equal(2);

      expect(() => callback([], {} as IntersectionObserver)).to.not.throw();

      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(undefined);
      expect(() => callback(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )).to.not.throw();
    } finally {
      (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = originalObserver;
    }
  });

  it('gracefully no-ops several internal media accessors when the native element is detached', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const internal = el as unknown as {
      mediaRef: (element?: Element) => void;
      bindCaptionTracks: () => void;
      syncSources: (force?: boolean) => void;
      onNativeMediaEvent: (event: Event) => void;
      captionTracks: unknown[];
    };
    internal.mediaRef(undefined);
    expect((el.getVideoElement()) === (undefined)).to.equal(true);

    expect(() => internal.bindCaptionTracks()).to.not.throw();
    expect(internal.captionTracks.length).to.equal(0);

    expect(() => internal.syncSources()).to.not.throw();
    expect(() => internal.onNativeMediaEvent(new Event('play'))).to.not.throw();
    expect(el.playing).to.be.false;
    expect(() => el.togglePlay()).to.not.throw();
  });

  it('seeks without an artificial upper bound before any duration is known', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperty(media, 'currentTime', { configurable: true, value: 0, writable: true });
    expect(el.duration).to.equal(0);
    el.seek(500);
    expect(media.currentTime).to.equal(500);
    expect(el.currentTime).to.equal(500);
  });

  it('rejects exitFullscreen when the document cannot exit fullscreen', async () => {
    const exitDescriptor = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
    try {
      Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: undefined });
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      let rejection: unknown;
      try {
        await el.exitFullscreen();
      } catch (error) {
        rejection = error;
      }
      expect(rejection instanceof DOMException).to.be.true;
      expect((rejection as DOMException).name).to.equal('NotSupportedError');
    } finally {
      restoreOwnProperty(document, 'exitFullscreen', exitDescriptor);
    }
  });

  it('drives exitFullscreen once fullscreen is active, updates its aria-label, and clears transient state on disconnect', async () => {
    const originalFsElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    const preservedFullscreenElement = document.createElement('div');
    try {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: preservedFullscreenElement,
      });
      const fsEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
      const fsElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
      const exitFs = Object.getOwnPropertyDescriptor(Document.prototype, 'exitFullscreen');
      try {
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
        let exits = 0;
        Object.defineProperty(Document.prototype, 'exitFullscreen', {
          configurable: true,
          value: () => { exits += 1; return Promise.resolve(); },
        });

        const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
        const wrapper = el.shadowRoot!.querySelector('[part~="video-wrapper"]');
        expect((wrapper) !== (null)).to.equal(true);
        expect(button(el, 'fullscreen')?.getAttribute('aria-label')).to.equal('Enter fullscreen');

        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el });
        Object.defineProperty(el.shadowRoot!, 'fullscreenElement', { configurable: true, value: wrapper });
        document.dispatchEvent(new Event('fullscreenchange'));
        await el.updateComplete;
        expect(testState(el).fullscreen).to.be.true;
        expect(button(el, 'fullscreen')?.getAttribute('aria-label')).to.equal('Exit fullscreen');

        button(el, 'fullscreen')!.click();
        await el.updateComplete;
        expect(exits).to.equal(1);

        (el as unknown as { pictureInPicture: boolean }).pictureInPicture = true;
        el.remove();
        await aTimeout(0);
        expect((el as unknown as { fullscreen: boolean }).fullscreen).to.be.false;
        expect((el as unknown as { pictureInPicture: boolean }).pictureInPicture).to.be.false;
      } finally {
        restoreOwnProperty(document, 'fullscreenElement', fsElement);
        restoreOwnProperty(document, 'fullscreenEnabled', fsEnabled);
        restoreOwnProperty(Document.prototype, 'exitFullscreen', exitFs);
      }
      expect(document.fullscreenElement === preservedFullscreenElement).to.equal(true);
    } finally {
      restoreOwnProperty(document, 'fullscreenElement', originalFsElement);
    }
  });

  it('ignores a picture-in-picture toggle when the native element itself disables it', async () => {
    const pipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const requestPip = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'requestPictureInPicture');
    try {
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      let requests = 0;
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => { requests += 1; return Promise.resolve({} as PictureInPictureWindow); },
      });
      const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
      const media = nativeVideo(el);
      media.disablePictureInPicture = true;
      const pip = button(el, 'picture-in-picture');
      expect((pip) !== (null)).to.equal(true);
      pip!.click();
      await el.updateComplete;
      expect(requests, 'the guard must block the request when PiP is disabled on this element').to.equal(0);
    } finally {
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipEnabled);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPip);
    }
  });

  it('falls back from label to the language display name to a localized name for unlabeled caption tracks, and omits lang when unknown', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const languageOnly = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const blank = new EventTarget() as typeof languageOnly;
    Object.assign(languageOnly, { kind: 'subtitles', label: '', language: 'fr', mode: 'disabled', activeCues: null });
    Object.assign(blank, { kind: 'captions', label: '', language: '', mode: 'disabled', activeCues: null });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: languageOnly, 1: blank, length: 2 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
    expect(select.options[1]?.textContent).to.equal('French');
    expect(select.options[1]?.hasAttribute('lang')).to.be.true;
    expect(select.options[2]?.textContent).to.equal('Captions');
    expect(select.options[2]?.hasAttribute('lang')).to.be.false;
  });
});

describe('lr-video remediation', () => {
  it('exposes playbackRate as a property and playback-rate attribute applied to the native video', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full" playback-rate="1.5"></lr-video>`);
    const media = nativeVideo(el);
    expect(el.playbackRate).to.equal(1.5);
    expect(media.playbackRate).to.equal(1.5);
    const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    expect(rate.value).to.equal('1.5');
    el.playbackRate = 99;
    await el.updateComplete;
    expect(el.playbackRate).to.equal(16);
    expect(media.playbackRate).to.equal(16);
    el.playbackRate = Number.NaN;
    await el.updateComplete;
    expect(el.playbackRate).to.equal(1);
    el.setAttribute('playback-rate', '2');
    await el.updateComplete;
    expect(media.playbackRate).to.equal(2);
    el.removeAttribute('playback-rate');
    await el.updateComplete;
    expect(el.playbackRate).to.equal(1);
    expect(media.playbackRate).to.equal(1);
    el.setPlaybackRate(0.5);
    await el.updateComplete;
    expect(el.playbackRate).to.equal(0.5);
  });

  it('names the native video from title whether it is set as an attribute or a property', async () => {
    const attribute = await fixture<LyraVideo>(html`<lr-video title="Keynote"></lr-video>`);
    expect(nativeVideo(attribute).getAttribute('aria-label')).to.equal('Keynote');
    const property = await fixture<LyraVideo>(html`<lr-video .title=${'Keynote'}></lr-video>`);
    expect(nativeVideo(property).getAttribute('aria-label')).to.equal('Keynote');
    const blank = await fixture<LyraVideo>(html`<lr-video title="   "></lr-video>`);
    expect(nativeVideo(blank).getAttribute('aria-label')).to.equal('Video player');
  });

  it('gives a host aria-label a region role to own it, and ignores a whitespace-only one', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video aria-label="Product tour" title="Keynote"></lr-video>`);
    const internals = (el as unknown as { semanticInternals: ElementInternals }).semanticInternals;
    expect(internals.role).to.equal('region');
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
    el.setAttribute('aria-label', '   ');
    await el.updateComplete;
    expect(internals.role).to.equal(null);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Keynote');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(internals.role).to.equal(null);
    await expect(el).to.be.accessible();
  });

  function withDuration(el: LyraVideo, duration = 60): HTMLVideoElement {
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: duration },
      currentTime: { configurable: true, value: 10, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    return media;
  }

  it('paints a visible keyboard focus ring for the timeline range', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    withDuration(el);
    await el.updateComplete;
    const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
    await focusByKeyboard(progress);
    expect(getComputedStyle(progress).opacity < '0.01' || Number(getComputedStyle(progress).opacity) < 0.01).to.equal(true);
    const style = getComputedStyle(track);
    expect(style.outlineStyle).to.not.equal('none');
    expect(Number.parseFloat(style.outlineWidth)).to.be.greaterThan(0);
  });

  it('keeps the timeline rail painted apart from the page under forced colors', async () => {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      withDuration(el);
      await el.updateComplete;
      const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'Canvas';
      document.body.append(probe);
      const canvas = getComputedStyle(probe).backgroundColor;
      probe.remove();
      expect(getComputedStyle(track).backgroundColor).to.not.equal(canvas);
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps pointer hover on the timeline visible under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      withDuration(el);
      await el.updateComplete;
      const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
      const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
      await hover(progress);
      await waitUntil(() => progress.matches(':hover'), 'the timeline never registered :hover');
      expect(getComputedStyle(track).outlineStyle).to.not.equal('none');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('moves focus to the control-bar play button when the poster play button is activated', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video poster="https://example.test/poster.jpg"></lr-video>`);
    const stub = stubPlayback(nativeVideo(el));
    const poster = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    await focusByKeyboard(poster);
    expect(el.shadowRoot!.activeElement === poster).to.equal(true);
    poster.click();
    await stub.playResult;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === button(el, 'play')).to.equal(true);
  });

  it('keeps the scrub preview inside the player at the timeline start', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:30.000\nthumbs.jpg#xywh=0,0,160,90\n',
      { headers: { 'content-type': 'text/vtt' } },
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video style="inline-size: 320px" thumbnails="https://example.test/cues/thumbs.vtt"></lr-video>
      `);
      await waitUntil(() => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1, 'cues');
      withDuration(el);
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
      const left = timeline.getBoundingClientRect().left;
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: left + 1, bubbles: true }));
      await el.updateComplete;
      const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
      expect(thumb.getBoundingClientRect().left >= wrapper.getBoundingClientRect().left - 0.5).to.equal(true);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('restores the declared volume when the attribute is removed', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video volume="0.3"></lr-video>`);
    expect(el.volume).to.equal(0.3);
    el.removeAttribute('volume');
    await el.updateComplete;
    expect(el.volume).to.equal(1);
    expect(nativeVideo(el).volume).to.equal(1);
  });

  it('does not start muted autoplay when reduced motion is requested', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
      expect(nativeVideo(el).autoplay).to.equal(false);
    } finally {
      await setReducedMotion('no-preference');
    }
    const plain = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    expect(nativeVideo(plain).autoplay).to.equal(true);
  });

  it('cancels the thumbnail body of a non-OK response', async () => {
    const originalFetch = window.fetch;
    let cancelled = false;
    window.fetch = (async () => new Response(
      new ReadableStream({ cancel() { cancelled = true; } }),
      { status: 404 },
    )) as typeof fetch;
    try {
      await fixture<LyraVideo>(html`<lr-video thumbnails="https://example.test/missing.vtt"></lr-video>`);
      await waitUntil(() => cancelled, 'thumbnail body was never cancelled');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('isolates the caller title and caption direction', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video title="عنوان"></lr-video>`);
    expect(el.shadowRoot!.querySelector('[part="video-title-overlay"]')!.getAttribute('dir')).to.equal('auto');
  });

  it('aligns Latin title overlays to the RTL inline-start edge and keeps rate controls LTR and compact', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 480px">
        <lr-video controls="full" title="Full controls"></lr-video>
      </div>
    `);
    const el = wrapper.querySelector('lr-video') as LyraVideo;
    await el.updateComplete;
    const title = el.shadowRoot!.querySelector<HTMLElement>('[part="video-title-overlay"]')!;
    expect(title.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(title).textAlign).to.equal('right');
    const range = document.createRange();
    range.selectNodeContents(title);
    const titleStyle = getComputedStyle(title);
    expect(
      title.getBoundingClientRect().right - parseFloat(titleStyle.paddingRight) - range.getBoundingClientRect().right,
    ).to.be.at.most(4);

    const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    expect(getComputedStyle(rate).direction).to.equal('ltr');
    expect(getComputedStyle(rate).textAlign).to.equal('end');
    const compactWidth = rate.getBoundingClientRect().width;
    rate.value = '1.25';
    rate.dispatchEvent(new Event('change'));
    await el.updateComplete;
    if (CSS.supports('field-sizing', 'content')) {
      expect(compactWidth).to.be.lessThan(rate.getBoundingClientRect().width);
    }
  });

  it('toggle() plays and pauses like togglePlay()', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const stub = stubPlayback(nativeVideo(el));
    el.toggle();
    expect(stub.playCalls).to.equal(1);
    el.toggle();
    expect(stub.pauseCalls).to.equal(1);
  });
});

it('names an unlabeled caption track by its language instead of the raw code', async () => {
  const el = (await fixture(html`<lr-video></lr-video>`)) as LyraVideo;
  const name = (el as unknown as { captionLanguageName(l: string): string | undefined }).captionLanguageName('fr');
  expect(name).to.equal('French');
  expect((el as unknown as { captionLanguageName(l: string): string | undefined }).captionLanguageName('  ')).to.equal(undefined);
});

it('paints control-bar hover from --lr-video-controls-hover-bg', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video
    style="--lr-video-controls-hover-bg: rgb(1, 2, 3); --lr-video-controls-hover-border-color: rgb(4, 5, 6)"
  ></lr-video>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"] button')!;
  try {
    await hoverUntilMatched(button, 'the control button never hovered');
    await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)', 'the controls hover token paints');
    await waitUntil(() => getComputedStyle(button).borderTopColor === 'rgb(4, 5, 6)', 'the controls hover border token paints');
  } finally {
    await resetMouse();
  }
});

describe('lr-video aspect ratio and structural parts', () => {
  it('keeps 16 / 9 by default and follows --aspect-ratio', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="none" style="inline-size: 320px"></lr-video>`);
    const player = el.shadowRoot!.querySelector<HTMLElement>('[part~="player"]')!;
    expect(Math.round(player.getBoundingClientRect().height)).to.equal(180);
    el.style.setProperty('--aspect-ratio', '2 / 1');
    await el.updateComplete;
    expect(Math.round(player.getBoundingClientRect().height)).to.equal(160);
    expect(getComputedStyle(player).aspectRatio).to.equal('2 / 1');
  });

  it('exposes player on the root and body on the media element, keeping the existing names', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const player = el.shadowRoot!.querySelector<HTMLElement>('[part~="player"]')!;
    expect(player.getAttribute('part')!.split(' ')).to.include.members(['base', 'video-wrapper', 'player']);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part~="body"]')!;
    expect(body.localName).to.equal('video');
    expect(body.getAttribute('part')!.split(' ')).to.include.members(['video', 'body']);
  });
});

it('scales a wide sprite crop to the player allocation at both scrub endpoints', async () => {
  const originalFetch = window.fetch;
  window.fetch = (async () => new Response(
    'WEBVTT\n\n00:00.000 --> 00:30.000\nthumbs.jpg#xywh=240,90,240,90\n',
    { headers: { 'content-type': 'text/vtt' } },
  )) as typeof fetch;
  try {
    const el = await fixture<LyraVideo>(html`
      <lr-video style="inline-size:160px" thumbnails="https://example.test/cues/thumbs.vtt"></lr-video>
    `);
    await waitUntil(() => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1, 'cues');
    const media = nativeVideo(el);
    Object.defineProperty(media, 'duration', { configurable: true, value: 30 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
    const track = timeline.getBoundingClientRect();
    for (const x of [track.left + 1, track.right - 1]) {
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: x, bubbles: true }));
      await el.updateComplete;
      const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
      const frame = thumb.firstElementChild!.getBoundingClientRect();
      const bounds = wrapper.getBoundingClientRect();
      const preview = thumb.getBoundingClientRect();
      expect(preview.left).to.be.at.least(bounds.left - 1);
      expect(preview.right).to.be.at.most(bounds.right + 1);
      expect(frame.width / frame.height).to.be.closeTo(240 / 90, 0.05);
      expect(frame.right).to.be.at.most(preview.right + 1);
    }
  } finally {
    window.fetch = originalFetch;
  }
});
