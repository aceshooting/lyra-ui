import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { wav } from '../../../../test/wav-fixture.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-audio-player.js';
import {
  DEFAULT_PLAYBACK_RATES,
  normalizePlaybackRates,
  resolveAdjacentTrackIndex,
  resolveEndedTransition,
  snapshotAudioPlayerItems,
  type LyraAudioPlayer,
  type LyraAudioPlayerErrorDetail,
  type LyraAudioPlayerItem,
  type LyraAudioPlayerRateChangeDetail,
  type LyraAudioPlayerSeekDetail,
  type LyraAudioPlayerTimeChangeDetail,
} from '../../lr-audio-player.js';

const createdUrls: string[] = [];

function createWavUrl(seconds = 2): string {
  const url = URL.createObjectURL(wav(seconds));
  createdUrls.push(url);
  return url;
}

function part<T extends HTMLElement = HTMLElement>(el: LyraAudioPlayer, name: string): T | null {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
}

function announcements(politeness: 'polite' | 'assertive'): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

function stubPlayback(audio: HTMLAudioElement): {
  plays: () => number;
  pauses: () => number;
  setPlayBehavior: (fn: () => Promise<void> | undefined) => void;
} {
  let plays = 0;
  let pauses = 0;
  let paused = true;
  let playBehavior: () => Promise<void> | undefined = () => {
    paused = false;
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  Object.defineProperty(audio, 'paused', { configurable: true, get: () => paused });
  audio.play = () => {
    plays += 1;
    return playBehavior() as Promise<void>;
  };
  audio.pause = () => {
    pauses += 1;
    if (!paused) {
      paused = true;
      audio.dispatchEvent(new Event('pause'));
    }
  };
  return {
    plays: () => plays,
    pauses: () => pauses,
    setPlayBehavior: (fn) => {
      playBehavior = fn;
    },
  };
}

afterEach(async () => {
  await setForcedColors('none');
  while (createdUrls.length > 0) {
    URL.revokeObjectURL(createdUrls.pop()!);
  }
});

describe('<lr-audio-player> core controls & states', () => {
  it('starts and stops playback with toggle(), like togglePlay()', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${createWavUrl(1)}></lr-audio-player>`);
    const calls: string[] = [];
    const audio = el.getAudioElement()!;
    audio.play = () => { calls.push('play'); audio.dispatchEvent(new Event('play')); return Promise.resolve(); };
    audio.pause = () => { calls.push('pause'); audio.dispatchEvent(new Event('pause')); };
    await el.toggle();
    await el.toggle();
    expect(calls).to.deep.equal(['play', 'pause']);
  });

  it('returns a refused start from play(), and reports it from toggle() and the play button', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${createWavUrl(1)}></lr-audio-player>`);
    const refusal = new DOMException('refused', 'NotAllowedError');
    el.getAudioElement()!.play = () => Promise.reject(refusal);
    const codes: string[] = [];
    el.addEventListener('lr-render-error', (event) => codes.push(event.detail.code));
    let caught: unknown;
    await el.play().catch((error: unknown) => { caught = error; });
    expect([caught === refusal, codes.length]).to.deep.equal([true, 0]);
    await el.toggle();
    expect(codes).to.deep.equal(['playback-failed']);
    part<HTMLButtonElement>(el, 'play-button')!.click();
    await waitUntil(() => codes.length === 2);
  });

  it('renders distinct empty state with zero native browser controls and passes accessibility checks', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player></lr-audio-player>`);
    const base = part(el, 'base')!;
    const audio = el.getAudioElement()!;

    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Audio player');
    expect(audio.hasAttribute('controls')).to.equal(false);
    expect(part(el, 'empty')?.textContent?.trim()).to.equal('No audio');
    expect(part(el, 'error') === null).to.equal(true);
    expect(part(el, 'previous-button') === null).to.equal(true);
    expect(part(el, 'next-button') === null).to.equal(true);
    expect(part(el, 'playlist') === null).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'skip-backward-button')!.disabled).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'skip-forward-button')!.disabled).to.equal(true);
    expect(part<HTMLInputElement>(el, 'seek')!.disabled).to.equal(true);
    expect(el.playing).to.equal(false);
    expect(el.duration).to.equal(0);
    expect(el.activeItem).to.equal(null);

    await el.play();
    expect(el.playing).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('honors host aria-label over label property and preserves empty opt-out', async () => {
    const el = await fixture<LyraAudioPlayer>(
      html`<lr-audio-player label="Chapter player"></lr-audio-player>`,
    );
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Chapter player');

    el.setAttribute('aria-label', 'Host audio');
    el.requestUpdate();
    await el.updateComplete;
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Host audio');

    el.setAttribute('aria-label', '');
    el.requestUpdate();
    await el.updateComplete;
    expect(part(el, 'base')!.hasAttribute('aria-label')).to.equal(false);
  });

  it('loads single-track audio, renders heading/subtitle, and drives play/pause/seek/skip controls', async () => {
    const src = createWavUrl(3);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        src=${src}
        heading="Chapter 1: Awakening"
        subtitle="A. Author"
      ></lr-audio-player>
    `);
    await waitUntil(() => el.duration > 0, 'audio metadata never loaded', { timeout: 5000 });
    await el.updateComplete;

    expect(part(el, 'title')!.textContent!.trim()).to.equal('Chapter 1: Awakening');
    expect(part(el, 'subtitle')!.textContent!.trim()).to.equal('A. Author');
    expect(part(el, 'empty') === null).to.equal(true);
    expect(part(el, 'time-current')!.textContent!.trim()).to.equal('0:00');
    expect(part(el, 'time-duration')!.textContent!.trim()).to.equal('0:03');

    const audio = el.getAudioElement()!;
    const stub = stubPlayback(audio);

    const playEvent = oneEvent(el, 'lr-play');
    part<HTMLButtonElement>(el, 'play-button')!.click();
    await playEvent;
    await el.updateComplete;
    expect(el.playing).to.equal(true);
    expect(stub.plays()).to.equal(1);
    expect(part<HTMLButtonElement>(el, 'play-button')!.getAttribute('aria-label')).to.equal('Pause');

    const pauseEvent = oneEvent(el, 'lr-pause');
    await el.togglePlay();
    await pauseEvent;
    await el.updateComplete;
    expect(el.playing).to.equal(false);
    expect(stub.pauses()).to.equal(1);

    // Extra native pause while already paused does not emit a duplicate lr-pause.
    let extraPauses = 0;
    el.addEventListener('lr-pause', () => {
      extraPauses += 1;
    });
    audio.dispatchEvent(new Event('pause'));
    expect(extraPauses).to.equal(0);

    // Seek via range input and methods.
    const seekInput = part<HTMLInputElement>(el, 'seek')!;
    const seekPromise = oneEvent(el, 'lr-seek') as Promise<CustomEvent<LyraAudioPlayerSeekDetail>>;
    seekInput.value = '2';
    seekInput.dispatchEvent(new Event('input', { bubbles: true }));
    const seekEv = await seekPromise;
    expect(seekEv.detail.currentTime).to.equal(2);
    expect(el.currentTime).to.equal(2);

    // Skip backward & forward buttons + custom argument overrides.
    el.skipBackwardSeconds = 1;
    el.skipForwardSeconds = 2;
    await el.updateComplete;
    const backEv = oneEvent(el, 'lr-seek') as Promise<CustomEvent<LyraAudioPlayerSeekDetail>>;
    part<HTMLButtonElement>(el, 'skip-backward-button')!.click();
    expect((await backEv).detail.currentTime).to.equal(1);

    const fwdEv = oneEvent(el, 'lr-seek') as Promise<CustomEvent<LyraAudioPlayerSeekDetail>>;
    part<HTMLButtonElement>(el, 'skip-forward-button')!.click();
    expect((await fwdEv).detail.currentTime).to.equal(3);

    const customBack = oneEvent(el, 'lr-seek') as Promise<CustomEvent<LyraAudioPlayerSeekDetail>>;
    el.skipBackward(2);
    expect((await customBack).detail.currentTime).to.equal(1);

    const customFwd = oneEvent(el, 'lr-seek') as Promise<CustomEvent<LyraAudioPlayerSeekDetail>>;
    el.skipForward(1);
    expect((await customFwd).detail.currentTime).to.equal(2);

    // Time update relay.
    const timePromise = oneEvent(el, 'lr-time-change') as Promise<CustomEvent<LyraAudioPlayerTimeChangeDetail>>;
    audio.currentTime = 1.5;
    audio.dispatchEvent(new Event('timeupdate'));
    const timeEv = await timePromise;
    expect(timeEv.detail.currentTime).to.be.closeTo(1.5, 0.1);
    expect(timeEv.detail.duration).to.be.closeTo(3, 0.2);

    await expect(el).to.be.accessible();
  });

  it('applies resume currentTime before metadata loads and stays synced once ready', async () => {
    const src = createWavUrl(3);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player src=${src} current-time="1.5"></lr-audio-player>
    `);
    await waitUntil(() => el.duration > 0, 'audio metadata never loaded', { timeout: 5000 });
    await el.updateComplete;

    expect(el.currentTime).to.be.closeTo(1.5, 0.15);
    expect(el.getAudioElement()!.currentTime).to.be.closeTo(1.5, 0.15);

    // Swapping src AND currentTime in the same update preserves the new resume position.
    const src2 = createWavUrl(4);
    el.src = src2;
    el.currentTime = 2;
    await el.updateComplete;
    await waitUntil(() => el.duration >= 3.5, 'second track metadata never loaded', { timeout: 5000 });
    await el.updateComplete;
    expect(el.currentTime).to.be.closeTo(2, 0.15);

    // Swapping src without currentTime resets position to 0.
    el.src = createWavUrl(2);
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);
  });

  it('defers pendingResumeTime when readyState < 1 or native currentTime setter throws', async () => {
    const src = createWavUrl(3);
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${src}></lr-audio-player>`);
    const audio = el.getAudioElement()!;

    // Simulate unready audio element receiving a premature timeupdate while resume is pending.
    let readyState = 0;
    let throwOnCurrentTime = false;
    let backingTime = 0;
    Object.defineProperty(audio, 'readyState', { configurable: true, get: () => readyState });
    Object.defineProperty(audio, 'duration', { configurable: true, get: () => 120 });
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => backingTime,
      set: (value: number) => {
        if (throwOnCurrentTime) throw new DOMException('Invalid state', 'InvalidStateError');
        backingTime = value;
      },
    });

    el.currentTime = 45;
    audio.dispatchEvent(new Event('timeupdate'));
    expect(el.currentTime).to.equal(45);

    // Once readyState reaches HAVE_METADATA, timeupdate flushes the pending resume time.
    readyState = 1;
    audio.dispatchEvent(new Event('timeupdate'));
    expect(backingTime).to.equal(45);

    // Simulate durationchange updating duration.
    Object.defineProperty(audio, 'duration', { configurable: true, get: () => 240 });
    audio.dispatchEvent(new Event('durationchange'));
    expect(el.duration).to.equal(240);

    // Throwing currentTime setter during direct write & flush fails safely.
    throwOnCurrentTime = true;
    el.currentTime = 80;
    expect(el.currentTime).to.equal(80);
    audio.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).to.equal(80);

    // Same-source re-sync when readyState >= 1 flushes pending resume.
    readyState = 0;
    el.currentTime = 50;
    readyState = 1;
    throwOnCurrentTime = false;
    el.src = `${src} `;
    await el.updateComplete;
    expect(backingTime).to.equal(50);
  });

  it('clamps numeric attributes, preserves defaults on blank attributes, and updates playback rate and volume', async () => {
    const src = createWavUrl(2);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        src=${src}
        skip-backward-seconds=""
        skip-forward-seconds="   "
        playback-rate=""
        volume=""
        current-time=""
        active-index=""
      ></lr-audio-player>
    `);
    expect(el.skipBackwardSeconds).to.equal(15);
    expect(el.skipForwardSeconds).to.equal(30);
    expect(el.playbackRate).to.equal(1);
    expect(el.volume).to.equal(1);
    expect(el.currentTime).to.equal(0);
    expect(el.activeIndex).to.equal(0);

    // Out-of-range clamping.
    el.skipBackwardSeconds = 0;
    el.skipForwardSeconds = 9999;
    el.playbackRate = 99;
    el.volume = -3;
    el.repeat = 'bogus' as typeof el.repeat;
    el.preload = 'bogus' as typeof el.preload;
    await el.updateComplete;

    expect(el.skipBackwardSeconds).to.equal(1);
    expect(el.skipForwardSeconds).to.equal(300);
    expect(el.playbackRate).to.equal(16);
    expect(el.getAttribute('playback-rate')).to.equal('16');
    expect(el.volume).to.equal(0);
    expect(el.getAttribute('volume')).to.equal('0');
    expect(el.repeat).to.equal('none');
    expect(el.preload).to.equal('metadata');

    // Off-list playbackRate appears in the select via withCurrentRate().
    el.setPlaybackRate(1.1);
    await el.updateComplete;
    const select = part<HTMLSelectElement>(el, 'rate-select')!;
    expect(select.value).to.equal('1.1');
    expect(Array.from(select.options, (opt) => opt.value)).to.include('1.1');

    // Rate change from <select>.
    const ratePromise = oneEvent(el, 'lr-rate-change') as Promise<CustomEvent<LyraAudioPlayerRateChangeDetail>>;
    select.value = '1.5';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect((await ratePromise).detail).to.deep.equal({ rate: 1.5 });
    expect(el.playbackRate).to.equal(1.5);

    // Setting identical playback rate does not emit.
    let rateCount = 0;
    el.addEventListener('lr-rate-change', () => {
      rateCount += 1;
    });
    el.setPlaybackRate(1.5);
    expect(rateCount).to.equal(0);

    // External native ratechange syncs and emits lr-rate-change.
    const audio = el.getAudioElement()!;
    const nativeRatePromise = oneEvent(el, 'lr-rate-change') as Promise<CustomEvent<LyraAudioPlayerRateChangeDetail>>;
    audio.playbackRate = 2;
    audio.dispatchEvent(new Event('ratechange'));
    expect((await nativeRatePromise).detail).to.deep.equal({ rate: 2 });
    expect(el.playbackRate).to.equal(2);

    // The caller's order is kept, and the current rate (2) is always offered.
    for (const [rates, offered] of [[[2, 1], ['2', '1']], [[], ['2']], [DEFAULT_PLAYBACK_RATES, DEFAULT_PLAYBACK_RATES.map(String)]] as const) {
      el.rates = rates;
      await el.updateComplete;
      const options = part<HTMLSelectElement>(el, 'rate-select')!.options;
      expect([...options].map((option) => option.value)).to.deep.equal(offered);
    }

    // Mute toggle and volume slider unmuting.
    part<HTMLButtonElement>(el, 'mute-button')!.click();
    await el.updateComplete;
    expect(el.muted).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'mute-button')!.getAttribute('aria-pressed')).to.equal('true');
    expect(part<HTMLInputElement>(el, 'volume')!.value).to.equal('0');

    const volInput = part<HTMLInputElement>(el, 'volume')!;
    volInput.value = '0.6';
    volInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.muted).to.equal(false);
    expect(el.volume).to.be.closeTo(0.6, 0.01);

    // External native volumechange syncs volume & muted.
    audio.volume = 0.35;
    audio.muted = true;
    audio.dispatchEvent(new Event('volumechange'));
    await el.updateComplete;
    expect(el.volume).to.be.closeTo(0.35, 0.01);
    expect(el.muted).to.equal(true);
  });

  it('guards download URLs with safeDownloadHref + resolveGuardedRel and emits lr-close', async () => {
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        src="https://example.test/episode.mp3"
        with-download
        with-close
      ></lr-audio-player>
    `);

    const download = part<HTMLAnchorElement>(el, 'download-button')!;
    expect(download !== null).to.equal(true);
    expect(download.getAttribute('href')).to.equal('https://example.test/episode.mp3');
    expect(download.hasAttribute('download')).to.equal(true);
    expect(download.getAttribute('rel')).to.equal('noopener noreferrer');

    const closeEvent = oneEvent(el, 'lr-close');
    part<HTMLButtonElement>(el, 'close-button')!.click();
    await closeEvent;

    // data: URL is safe for <audio> playback, but blocked for download anchor.
    el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    await el.updateComplete;
    expect(part(el, 'download-button') === null).to.equal(true);
    expect(part(el, 'error') === null).to.equal(true);
  });

  it('drops the old pause and announcement when an error listener starts a fallback track', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${createWavUrl()}></lr-audio-player>`);
    const audio = el.getAudioElement()!;
    stubPlayback(audio);
    await el.play();
    await el.updateComplete;
    const fallback = createWavUrl(1);
    el.strings = { audioPlayerErrorLoad: 'Discarded track' };
    let pauses = 0;
    el.addEventListener('lr-pause', () => { pauses += 1; });
    el.addEventListener('lr-render-error', () => {
      el.src = fallback;
      void el.play();
    }, { once: true });
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    expect([audio.src, el.playing, pauses]).to.deep.equal([fallback, true, 0]);
    expect(announcements('assertive')).not.to.include('Discarded track');
  });

  it('fails closed on unsafe src, native media error, and playback rejections without leaking raw error messages', async () => {
    const initialCount = announcements('assertive').length;
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player src="javascript:alert(1)"></lr-audio-player>
    `);
    expect(part(el, 'error')!.textContent!.trim()).to.equal('The audio failed to load.');
    expect(part(el, 'error')!.getAttribute('role')).to.equal(null);
    expect(el.getAudioElement()!.hasAttribute('src')).to.equal(false);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    // Initial unsafe mount does not interrupt with an assertive announcement.
    expect(announcements('assertive').length).to.equal(initialCount);

    // Clearing src clears the error and shows empty state.
    el.src = '';
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(true);
    expect(part(el, 'empty') !== null).to.equal(true);
    // Spurious native error while cleared is ignored.
    let errorCount = 0;
    el.addEventListener('lr-render-error', () => {
      errorCount += 1;
    });
    el.getAudioElement()!.dispatchEvent(new Event('error'));
    expect(errorCount).to.equal(0);

    // Dynamic unsafe src emits lr-render-error and announces assertively.
    const unsafeEvent = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<LyraAudioPlayerErrorDetail>>;
    el.src = 'javascript:alert(2)';
    await el.updateComplete;
    const unsafe = (await unsafeEvent).detail;
    expect([unsafe.code, unsafe.error instanceof Error]).to.deep.equal(['unsafe-src', true]);
    expect(announcements('assertive').at(-1)).to.equal('The audio failed to load.');

    // Valid source clears unsafe error; native error emits load-failed.
    const validSrc = createWavUrl(2);
    el.src = validSrc;
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(true);

    const loadErrPromise = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<LyraAudioPlayerErrorDetail>>;
    el.getAudioElement()!.dispatchEvent(new Event('error'));
    const loadErr = await loadErrPromise;
    expect(loadErr.detail.code).to.equal('load-failed');
    expect(loadErr.detail.error === undefined).to.equal(false);
    await el.updateComplete;
    expect(part(el, 'error')!.textContent!.trim()).to.equal('The audio failed to load.');

    // Playback rejection: AbortError is ignored; NotAllowedError emits playback-failed without leaking error.message.
    el.src = createWavUrl(2);
    await el.updateComplete;
    const audio = el.getAudioElement()!;
    const stub = stubPlayback(audio);

    const secretMessage = 'INTERNAL_SECRET_PLAYBACK_TOKEN';
    stub.setPlayBehavior(() => Promise.reject(new DOMException(secretMessage, 'AbortError')));
    let playbackErrors = 0;
    const countErrors = (): void => {
      playbackErrors += 1;
    };
    el.addEventListener('lr-render-error', countErrors);
    await el.toggle();
    expect(playbackErrors).to.equal(0);
    el.removeEventListener('lr-render-error', countErrors);

    stub.setPlayBehavior(() => Promise.reject(new DOMException(secretMessage, 'NotAllowedError')));
    const playErrPromise = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<LyraAudioPlayerErrorDetail>>;
    await el.toggle();
    const playErr = await playErrPromise;
    expect(playErr.detail.code).to.equal('playback-failed');
    await el.updateComplete;
    expect(part(el, 'error')!.textContent!.trim()).to.equal('Audio playback could not be started.');
    expect(el.shadowRoot!.textContent).to.not.include(secretMessage);

    // Synchronous throw from audio.play() is also caught gracefully.
    stub.setPlayBehavior(() => {
      throw new Error('sync play error');
    });
    const syncErrPromise = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<LyraAudioPlayerErrorDetail>>;
    await el.toggle();
    expect((await syncErrPromise).detail.code).to.equal('playback-failed');

    // Non-thenable play() return resolves cleanly.
    stub.setPlayBehavior(() => undefined);
    await el.play();

    // Successful subsequent play clears playback-failed error.
    stub.setPlayBehavior(() => {
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    await el.play();
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(true);
  });

  it('forwards focus/blur/click, keeps pre-connection calls inert, and handles move vs disconnect', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await focusByKeyboard(outside);

    // Pre-connection methods stay inert without throwing.
    const detached = document.createElement('lr-audio-player') as LyraAudioPlayer;
    detached.src = createWavUrl(2);
    detached.items = [
      { id: 'd1', src: createWavUrl(2), title: 'Detached 1' },
      { id: 'd2', src: createWavUrl(2), title: 'Detached 2' },
    ];
    detached.goTo(1);
    detached.toggleMute();
    detached.focus();
    detached.blur();
    detached.click();
    const adoptPreRenderDoc = document.implementation.createHTMLDocument('pre-render');
    adoptPreRenderDoc.adoptNode(detached);
    expect(detached.shadowRoot === null).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);

    // Connected pre-render focus() defers until first render completes.
    const deferred = document.createElement('lr-audio-player') as LyraAudioPlayer;
    deferred.src = createWavUrl(2);
    document.body.appendChild(deferred);
    deferred.focus();
    await deferred.updateComplete;
    expect(deferred.shadowRoot!.activeElement === part(deferred, 'play-button')).to.equal(true);
    deferred.remove();
    await aTimeout(0);

    // Initial playback-rate, volume, subtitle-only header, and seek/skip before metadata loads (duration === 0).
    const preconfigured = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        src=${createWavUrl(2)}
        subtitle="Only subtitle"
        playback-rate="1.5"
        volume="0.5"
      ></lr-audio-player>
    `);
    expect(part(preconfigured, 'title') === null).to.equal(true);
    expect(part(preconfigured, 'subtitle')!.textContent!.trim()).to.equal('Only subtitle');
    expect(preconfigured.getAudioElement()!.playbackRate).to.equal(1.5);
    expect(preconfigured.getAudioElement()!.volume).to.be.closeTo(0.5, 0.01);
    preconfigured.seek(5);
    preconfigured.skipForward(10);
    expect(preconfigured.currentTime).to.equal(15);

    // Native ended dispatched while disconnected is ignored cleanly.
    const detachedAudio = preconfigured.getAudioElement()!;
    let detachedEndedCount = 0;
    preconfigured.addEventListener('lr-ended', () => {
      detachedEndedCount += 1;
    });
    preconfigured.remove();
    detachedAudio.dispatchEvent(new Event('ended'));
    expect(detachedEndedCount).to.equal(0);
    await aTimeout(0);

    // Connected empty player falls back to an enabled control (e.g. close button) when play is disabled.
    const emptyWithClose = await fixture<LyraAudioPlayer>(
      html`<lr-audio-player with-close></lr-audio-player>`,
    );
    emptyWithClose.focus();
    expect(emptyWithClose.shadowRoot!.activeElement === part(emptyWithClose, 'close-button')).to.equal(true);
    emptyWithClose.blur();
    expect(emptyWithClose.shadowRoot!.activeElement === null).to.equal(true);

    // Connected playable player focuses play button and forwards click().
    const src = createWavUrl(2);
    const player = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${src}></lr-audio-player>`);
    const audio = player.getAudioElement()!;
    const stub = stubPlayback(audio);

    player.focus();
    expect(player.shadowRoot!.activeElement === part(player, 'play-button')).to.equal(true);
    player.click();
    expect(stub.plays()).to.equal(1);
    expect(player.playing).to.equal(true);

    // Same-task DOM move cancels DeferredTeardown and preserves playback.
    const wrapper = document.createElement('div');
    document.body.appendChild(wrapper);
    wrapper.appendChild(player);
    await aTimeout(0);
    expect(player.playing).to.equal(true);

    // Cross-document adoption flushes teardown cleanly.
    const foreignDoc = document.implementation.createHTMLDocument('foreign');
    foreignDoc.adoptNode(player);
    expect(player.playing).to.equal(false);

    // Reconnect and genuine disconnect pauses audio on microtask.
    wrapper.appendChild(player);
    await player.updateComplete;
    await player.play();
    expect(player.playing).to.equal(true);
    player.remove();
    await aTimeout(0);
    expect(player.playing).to.equal(false);
    wrapper.remove();
  });

  it('fits compact docked bar at 320px without overflow, supports size/frame/RTL, and respects forced-colors', async () => {
    const src = createWavUrl(2);
    const items: LyraAudioPlayerItem[] = [
      {
        src,
        title: 'An Extremely Long Audiobook Chapter Title That Must Ellipsize Cleanly At 320px Width',
        artist: 'Very Long Author Name',
        album: 'Complete Unabridged Edition',
        duration: 185,
      },
      { src: createWavUrl(2), title: 'Chapter 2', duration: 95 },
    ];
    const host = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <lr-audio-player
          compact
          size="s"
          frame="plain"
          with-download
          with-close
          .items=${items}
        ></lr-audio-player>
      </div>
    `);
    const el = host.querySelector('lr-audio-player') as LyraAudioPlayer;
    await el.updateComplete;

    const base = part(el, 'base')!;
    expect(base.scrollWidth <= base.clientWidth + 1).to.equal(true);
    expect(part(el, 'playlist') === null).to.equal(true);
    expect(part(el, 'previous-button') !== null).to.equal(true);
    expect(part(el, 'next-button') !== null).to.equal(true);

    // Minimum hit area on primary controls >= 36px.
    const playRect = part(el, 'play-button')!.getBoundingClientRect();
    expect(playRect.width >= 36).to.equal(true);
    expect(playRect.height >= 36).to.equal(true);

    // Forced-colors active rendering stays intact.
    await setForcedColors('active');
    await el.updateComplete;
    expect(getComputedStyle(part(el, 'play-button')!).borderStyle).to.not.equal('none');
    await setForcedColors('none');

    // RTL keeps progress axis physically LTR while host flows RTL.
    const rtlHost = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 400px;">
        <lr-audio-player .items=${[{ src, title: 'الفصل الأول' }, { src, title: 'الفصل الثاني' }]}></lr-audio-player>
      </div>
    `);
    const rtlPlayer = rtlHost.querySelector('lr-audio-player') as LyraAudioPlayer;
    await rtlPlayer.updateComplete;
    expect(getComputedStyle(part(rtlPlayer, 'progress')!).direction).to.equal('ltr');
    expect(getComputedStyle(part(rtlPlayer, 'base')!).direction).to.equal('rtl');
    for (const name of ['previous-button', 'next-button', 'skip-backward-button']) {
      expect(getComputedStyle(rtlPlayer.shadowRoot!.querySelector(`[part="${name}"] svg`)!).transform, name).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
    }
    await expect(rtlPlayer).to.be.accessible();
  });

  it('validates pure model helpers defensively against hostile and edge-case inputs', () => {
    expect(snapshotAudioPlayerItems(null)).to.deep.equal([]);
    expect(snapshotAudioPlayerItems([])).to.deep.equal([]);

    const valid = snapshotAudioPlayerItems([
      {
        id: 'a',
        src: '/a.mp3',
        title: 'A',
        artist: 'Artist',
        album: 'Album',
        duration: 42,
        downloadUrl: '/dl/a.mp3',
      },
      { src: 123, title: null, duration: -5 },
      null,
      ['nested'],
    ]);
    expect(valid).to.have.length(2);
    expect(valid[0]).to.deep.equal({
      id: 'a',
      src: '/a.mp3',
      title: 'A',
      artist: 'Artist',
      album: 'Album',
      duration: 42,
      downloadUrl: '/dl/a.mp3',
    });
    expect(valid[1]).to.deep.equal({ src: '', title: '' });
    expect(Object.isFrozen(valid)).to.equal(true);
    expect(Object.isFrozen(valid[0])).to.equal(true);
    // Re-passing owned snapshot returns the same reference.
    expect(snapshotAudioPlayerItems(valid)).to.equal(valid);

    // Revoked / throwing proxies fail closed.
    const revokedItems = Proxy.revocable([], {});
    revokedItems.revoke();
    expect(snapshotAudioPlayerItems(revokedItems.proxy)).to.deep.equal([]);

    const hostileLength = new Proxy([] as unknown[], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') return { configurable: true, get: () => 5 };
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    expect(snapshotAudioPlayerItems(hostileLength)).to.deep.equal([]);

    // normalizePlaybackRates edge cases.
    expect(normalizePlaybackRates(null)).to.equal(DEFAULT_PLAYBACK_RATES);
    expect(normalizePlaybackRates(DEFAULT_PLAYBACK_RATES)).to.equal(DEFAULT_PLAYBACK_RATES);
    expect(normalizePlaybackRates([])).to.deep.equal([]);
    expect(normalizePlaybackRates([2, 1, 1, Number.NaN, 0.01, 50, 'x', 0.5])).to.deep.equal([2, 1, 0.5]);
    const revokedRates = Proxy.revocable([1], {});
    revokedRates.revoke();
    expect(normalizePlaybackRates(revokedRates.proxy)).to.equal(DEFAULT_PLAYBACK_RATES);
    expect(normalizePlaybackRates(hostileLength)).to.equal(DEFAULT_PLAYBACK_RATES);

    // resolveEndedTransition exhaustive branches.
    expect(resolveEndedTransition(0, 0, 'none')).to.deep.equal({ kind: 'stop' });
    expect(resolveEndedTransition(0, 0, 'one')).to.deep.equal({ kind: 'restart' });
    expect(resolveEndedTransition(0, 0, 'all')).to.deep.equal({ kind: 'restart' });
    expect(resolveEndedTransition(3, 0, 'one')).to.deep.equal({ kind: 'restart' });
    expect(resolveEndedTransition(3, 0, 'none')).to.deep.equal({ kind: 'advance', nextIndex: 1 });
    expect(resolveEndedTransition(3, 2, 'none')).to.deep.equal({ kind: 'playlist-end' });
    expect(resolveEndedTransition(3, 2, 'all')).to.deep.equal({ kind: 'advance', nextIndex: 0 });
    expect(resolveEndedTransition(1, 0, 'all')).to.deep.equal({ kind: 'restart' });

    // resolveAdjacentTrackIndex exhaustive branches.
    expect(resolveAdjacentTrackIndex(0, 0, 'next', 'all')).to.equal(-1);
    expect(resolveAdjacentTrackIndex(1, 0, 'previous', 'all')).to.equal(-1);
    expect(resolveAdjacentTrackIndex(3, 0, 'previous', 'none')).to.equal(-1);
    expect(resolveAdjacentTrackIndex(3, 0, 'previous', 'all')).to.equal(2);
    expect(resolveAdjacentTrackIndex(3, 2, 'previous', 'none')).to.equal(1);
    expect(resolveAdjacentTrackIndex(3, 2, 'next', 'none')).to.equal(-1);
    expect(resolveAdjacentTrackIndex(3, 2, 'next', 'all')).to.equal(0);
    expect(resolveAdjacentTrackIndex(3, 1, 'next', 'none')).to.equal(2);
  });
});
