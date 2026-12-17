import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { VIDEO_SRC, nativeVideo, button, restoreOwnProperty, hover } from '../../../../test/video-fixtures.js';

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

expectLocaleFallback('ar-EG', ['avPlayerPosition', 'play', 'playbackPosition', 'videoEnterFullscreen', 'videoMute', 'videoPlayerLabel', 'videoTimeReadout', 'videoVolume']);

describe('lr-video public contract: icon, control', () => {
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
});
