import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { VIDEO_SRC, nativeVideo, button, restoreOwnProperty, testState, stubPlayback, installVisibilityObserver } from '../../../../test/video-fixtures.js';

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
