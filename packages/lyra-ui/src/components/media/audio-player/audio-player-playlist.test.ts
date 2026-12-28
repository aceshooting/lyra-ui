import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { wav } from '../../../../test/wav-fixture.js';
import '../../lr-audio-player.js';
import type {
  LyraAudioPlayer,
  LyraAudioPlayerErrorDetail,
  LyraAudioPlayerItem,
  LyraAudioPlayerTrackChangeDetail,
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

function playlistButtons(el: LyraAudioPlayer): HTMLButtonElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="playlist-item"]'));
}

function announcements(politeness: 'polite' | 'assertive'): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

afterEach(() => {
  while (createdUrls.length > 0) {
    URL.revokeObjectURL(createdUrls.pop()!);
  }
});

describe('<lr-audio-player> playlist, synchronous auto-advance, keyboard & localization', () => {
  it('renders playlist items, metadata, untitled fallback, active-index clamping, and without-playlist', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const src3 = createWavUrl(2);
    const items: LyraAudioPlayerItem[] = [
      { id: 't1', src: src1, title: 'Episode 1', artist: 'Host A', album: 'Season 1', duration: 95 },
      { id: 't2', src: src2, title: '', artist: 'Host B' },
      { id: 't3', src: src3, title: 'Episode 3', album: 'Season 1', duration: 3661 },
    ];

    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player active-index="1" .items=${items}></lr-audio-player>
    `);

    expect(el.activeIndex).to.equal(1);
    expect(el.activeItem?.id).to.equal('t2');
    expect(part(el, 'title')!.textContent!.trim()).to.equal('Track 2');
    expect(part(el, 'subtitle')!.textContent!.trim()).to.equal('Host B');

    const rows = playlistButtons(el);
    expect(rows).to.have.length(3);
    expect(rows[0]!.querySelector('[part="playlist-meta"]')!.textContent!.trim()).to.equal('Host A — Season 1');
    expect(rows[0]!.querySelector('[part="playlist-duration"]')!.textContent!.trim()).to.equal('1:35');
    expect(rows[1]!.getAttribute('aria-current')).to.equal('true');
    expect(rows[1]!.querySelector('[part="playlist-title"]')!.textContent!.trim()).to.equal('Track 2');
    expect(rows[2]!.querySelector('[part="playlist-duration"]')!.textContent!.trim()).to.equal('1:01:01');

    // Reassigning identical items array is a no-op; shrinking items clamps activeIndex; clearing resets to 0.
    el.items = items;
    await el.updateComplete;
    expect(el.activeIndex).to.equal(1);

    el.activeIndex = 2;
    await el.updateComplete;
    el.items = [items[0]!];
    await el.updateComplete;
    expect(el.activeIndex).to.equal(0);

    el.items = [];
    await el.updateComplete;
    expect(el.activeIndex).to.equal(0);
    expect(el.activeItem).to.equal(null);

    // Restoring playlist with without-playlist hides the list while keeping prev/next buttons.
    el.items = items;
    el.withoutPlaylist = true;
    await el.updateComplete;
    expect(part(el, 'playlist') === null).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'previous-button')!.disabled).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'next-button')!.disabled).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('navigates via goTo, next, previous, playlist click, and repeat="all" wrapping with frozen event snapshots', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const src3 = createWavUrl(2);
    const items: LyraAudioPlayerItem[] = [
      { id: 'c1', src: src1, title: 'Chapter 1', duration: 60 },
      { id: 'c2', src: src2, title: 'Chapter 2', duration: 120 },
      { id: 'c3', src: src3, title: 'Chapter 3', duration: 180 },
    ];
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player .items=${items}></lr-audio-player>
    `);

    // Invalid and same-index goTo() calls are inert.
    let trackChanges = 0;
    const countChanges = (): void => {
      trackChanges += 1;
    };
    el.addEventListener('lr-track-change', countChanges);
    el.goTo(0);
    el.goTo(-1);
    el.goTo(99);
    el.goTo(1.5);
    el.goTo(Number.NaN);
    el.previous();
    expect(trackChanges).to.equal(0);
    el.removeEventListener('lr-track-change', countChanges);

    // Next button advances 0 -> 1.
    const nextEvPromise = oneEvent(el, 'lr-track-change') as Promise<CustomEvent<LyraAudioPlayerTrackChangeDetail>>;
    part<HTMLButtonElement>(el, 'next-button')!.click();
    const nextEv = await nextEvPromise;
    expect(nextEv.detail.previousIndex).to.equal(0);
    expect(nextEv.detail.currentIndex).to.equal(1);
    expect(nextEv.detail.item?.id).to.equal('c2');
    expect(Object.isFrozen(nextEv.detail)).to.equal(true);
    expect(Object.isFrozen(nextEv.detail.item)).to.equal(true);
    expect(announcements('polite').at(-1)).to.equal('Now playing: Chapter 2');

    // Playlist item click jumps to index 2.
    const clickEvPromise = oneEvent(el, 'lr-track-change') as Promise<CustomEvent<LyraAudioPlayerTrackChangeDetail>>;
    playlistButtons(el)[2]!.click();
    const clickEv = await clickEvPromise;
    expect(clickEv.detail.previousIndex).to.equal(1);
    expect(clickEv.detail.currentIndex).to.equal(2);
    await el.updateComplete;
    expect(part<HTMLButtonElement>(el, 'next-button')!.disabled).to.equal(true);
    el.next();
    expect(el.activeIndex).to.equal(2);

    // Enabling repeat="all" wraps next() from 2 -> 0 and previous() from 0 -> 2.
    el.repeat = 'all';
    await el.updateComplete;
    expect(part<HTMLButtonElement>(el, 'next-button')!.disabled).to.equal(false);

    const wrapFwd = oneEvent(el, 'lr-track-change') as Promise<CustomEvent<LyraAudioPlayerTrackChangeDetail>>;
    el.next();
    expect((await wrapFwd).detail.currentIndex).to.equal(0);

    const wrapBack = oneEvent(el, 'lr-track-change') as Promise<CustomEvent<LyraAudioPlayerTrackChangeDetail>>;
    part<HTMLButtonElement>(el, 'previous-button')!.click();
    expect((await wrapBack).detail.currentIndex).to.equal(2);
  });

  it('assigns next audio.src and calls audio.play() SYNCHRONOUSLY inside native ended handler (locked-screen contract)', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const src3 = createWavUrl(2);
    const items: LyraAudioPlayerItem[] = [
      { id: 's1', src: src1, title: 'Track One' },
      { id: 's2', src: src2, title: 'Track Two' },
      { id: 's3', src: src3, title: 'Track Three' },
    ];
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player .items=${items}></lr-audio-player>
    `);

    const audio = el.getAudioElement()!;
    const callLog: string[] = [];
    const originalSrcDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    let currentSrc = audio.src;
    Object.defineProperty(audio, 'src', {
      configurable: true,
      get: () => currentSrc,
      set: (value: string) => {
        callLog.push(`src:${value}`);
        currentSrc = value;
        originalSrcDescriptor.set!.call(audio, value);
      },
    });
    audio.play = () => {
      callLog.push(`play:${currentSrc}`);
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    };

    const events: string[] = [];
    el.addEventListener('lr-ended', () => events.push('lr-ended'));
    el.addEventListener('lr-track-change', (e) => {
      const detail = (e as CustomEvent<LyraAudioPlayerTrackChangeDetail>).detail;
      events.push(`lr-track-change:${detail.previousIndex}->${detail.currentIndex}`);
    });

    // Dispatch native ended SYNCHRONOUSLY — assert BEFORE any await / microtask!
    audio.dispatchEvent(new Event('ended'));

    // Synchronous proof: both src assignment AND play() executed inside the ended call stack.
    expect(callLog).to.deep.equal([`src:${src2}`, `play:${src2}`]);
    expect(el.activeIndex).to.equal(1);
    expect(events).to.deep.equal(['lr-ended', 'lr-track-change:0->1']);

    // Subsequent Lit async update must NOT reassign audio.src or restart playback.
    await el.updateComplete;
    expect(callLog).to.deep.equal([`src:${src2}`, `play:${src2}`]);
  });

  it('handles repeat="one", repeat="all", single-track repeat, playlist-end, without-auto-advance, and unsafe next track on ended', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player .items=${[
        { id: 'a', src: src1, title: 'Alpha' },
        { id: 'b', src: src2, title: 'Beta' },
      ]}></lr-audio-player>
    `);
    const audio = el.getAudioElement()!;
    let playCalls = 0;
    audio.play = () => {
      playCalls += 1;
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    };

    // repeat="one" synchronously resets currentTime and replays the same track.
    el.repeat = 'one';
    await el.updateComplete;
    let throwOnZero = true;
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => 0,
      set: () => {
        if (throwOnZero) throw new Error('unseekable');
      },
    });
    audio.dispatchEvent(new Event('ended'));
    expect(playCalls).to.equal(1);
    expect(el.activeIndex).to.equal(0);
    throwOnZero = false;

    // repeat="all" wraps from final track back to 0 synchronously.
    el.repeat = 'all';
    el.goTo(1);
    await el.updateComplete;
    const beforeWrap = playCalls;
    audio.dispatchEvent(new Event('ended'));
    expect(el.activeIndex).to.equal(0);
    expect(playCalls).to.equal(beforeWrap + 1);

    // repeat="none" at final track emits lr-playlist-end and does NOT call play().
    el.repeat = 'none';
    el.goTo(1);
    await el.updateComplete;
    const playlistEnd = oneEvent(el, 'lr-playlist-end');
    const beforeEnd = playCalls;
    audio.dispatchEvent(new Event('ended'));
    await playlistEnd;
    expect(playCalls).to.equal(beforeEnd);

    // without-auto-advance prevents both auto-advance and lr-playlist-end.
    el.goTo(0);
    el.withoutAutoAdvance = true;
    await el.updateComplete;
    const beforeNoAuto = playCalls;
    audio.dispatchEvent(new Event('ended'));
    expect(el.activeIndex).to.equal(0);
    expect(playCalls).to.equal(beforeNoAuto);

    // Listener on lr-ended switching tracks supersedes default auto-advance.
    el.withoutAutoAdvance = false;
    await el.updateComplete;
    const intercept = (): void => {
      el.goTo(1);
    };
    el.addEventListener('lr-ended', intercept, { once: true });
    audio.dispatchEvent(new Event('ended'));
    expect(el.activeIndex).to.equal(1);

    // Single-track mode: repeat="none" stops; repeat="one" replays synchronously.
    el.items = [];
    el.src = src1;
    el.repeat = 'none';
    await el.updateComplete;
    const beforeSingleStop = playCalls;
    audio.dispatchEvent(new Event('ended'));
    expect(playCalls).to.equal(beforeSingleStop);

    el.repeat = 'one';
    await el.updateComplete;
    audio.dispatchEvent(new Event('ended'));
    expect(playCalls).to.equal(beforeSingleStop + 1);

    // Single-track mode with unsafe src refuses replay on ended.
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    const beforeUnsafeEnded = playCalls;
    audio.dispatchEvent(new Event('ended'));
    expect(playCalls).to.equal(beforeUnsafeEnded);

    // Auto-advancing into an unsafe track fails closed with lr-render-error; blank track clears safely.
    el.src = '';
    el.repeat = 'none';
    el.items = [
      { id: 'ok', src: src1, title: 'Valid' },
      { id: 'bad', src: 'javascript:alert(9)', title: 'Unsafe' },
      { id: 'empty', src: '   ', title: 'Blank' },
    ];
    await el.updateComplete;
    const errPromise = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<LyraAudioPlayerErrorDetail>>;
    audio.dispatchEvent(new Event('ended'));
    expect((await errPromise).detail.code).to.equal('unsafe-src');
    expect(el.activeIndex).to.equal(1);
    expect(audio.hasAttribute('src')).to.equal(false);

    const blankTrackEv = oneEvent(el, 'lr-track-change') as Promise<CustomEvent<LyraAudioPlayerTrackChangeDetail>>;
    el.goTo(2);
    expect((await blankTrackEv).detail.currentIndex).to.equal(2);
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(true);
  });

  it('supports keyboard ArrowDown/ArrowUp/Home/End navigation across playlist items', async () => {
    const src = createWavUrl(2);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player .items=${[
        { id: 'k1', src, title: 'First' },
        { id: 'k2', src, title: 'Second' },
        { id: 'k3', src, title: 'Third' },
      ]}></lr-audio-player>
    `);

    const rows = playlistButtons(el);
    rows[0]!.focus();
    expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);

    await sendKeys({ press: 'ArrowDown' });
    expect(el.shadowRoot!.activeElement === rows[1]).to.equal(true);

    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement === rows[2]).to.equal(true);

    await sendKeys({ press: 'ArrowUp' });
    expect(el.shadowRoot!.activeElement === rows[1]).to.equal(true);

    await sendKeys({ press: 'Home' });
    expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);

    // Modified or unrelated keys are ignored by playlist key handler.
    rows[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
    rows[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'KeyA', bubbles: true }));
    part(el, 'playlist')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);
  });

  it('routes every localization key through .strings overrides into rendered DOM and announcements', async () => {
    const customStrings = {
      accessibleLabelSeparator: ' | ',
      audioPlayerControls: 'STR_CONTROLS',
      audioPlayerEmpty: 'STR_EMPTY',
      audioPlayerErrorLoad: 'STR_ERR_LOAD',
      audioPlayerErrorPlayback: 'STR_ERR_PLAY',
      audioPlayerLabel: 'STR_LABEL',
      audioPlayerMute: 'STR_MUTE',
      audioPlayerNextTrack: 'STR_NEXT',
      audioPlayerNowPlaying: 'STR_NOW:{title}',
      audioPlayerPlaybackRate: 'STR_RATE_LABEL',
      audioPlayerPlaylist: 'STR_PLAYLIST',
      audioPlayerPreviousTrack: 'STR_PREV',
      audioPlayerRateOption: 'STR_RATE:{rate}',
      audioPlayerSeek: 'STR_SEEK',
      audioPlayerSkipBackward: 'STR_BACK:{seconds}',
      audioPlayerSkipForward: 'STR_FWD:{seconds}',
      audioPlayerTimePosition: 'STR_POS:{current}/{duration}',
      audioPlayerUnmute: 'STR_UNMUTE',
      audioPlayerUntitledTrack: 'STR_UNTITLED:{position}',
      audioPlayerVolume: 'STR_VOLUME',
      close: 'STR_CLOSE',
      download: 'STR_DOWNLOAD',
      pause: 'STR_PAUSE',
      play: 'STR_PLAY',
    };

    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player with-download with-close .strings=${customStrings}></lr-audio-player>
    `);

    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('STR_LABEL');
    expect(part(el, 'controls')!.getAttribute('aria-label')).to.equal('STR_CONTROLS');
    expect(part(el, 'empty')!.textContent!.trim()).to.equal('STR_EMPTY');
    expect(part(el, 'play-button')!.getAttribute('aria-label')).to.equal('STR_PLAY');
    expect(part(el, 'skip-backward-button')!.getAttribute('aria-label')).to.equal('STR_BACK:15');
    expect(part(el, 'skip-forward-button')!.getAttribute('aria-label')).to.equal('STR_FWD:30');
    expect(part(el, 'seek')!.getAttribute('aria-label')).to.equal('STR_SEEK');
    expect(part(el, 'seek')!.getAttribute('aria-valuetext')).to.equal('STR_POS:0:00/0:00');
    expect(part(el, 'rate-select')!.getAttribute('aria-label')).to.equal('STR_RATE_LABEL');
    expect(part<HTMLSelectElement>(el, 'rate-select')!.options[0]!.textContent!.trim()).to.equal('STR_RATE:0.5');
    expect(part(el, 'mute-button')!.getAttribute('aria-label')).to.equal('STR_MUTE');
    expect(part(el, 'volume')!.getAttribute('aria-label')).to.equal('STR_VOLUME');
    expect(part(el, 'close-button')!.getAttribute('aria-label')).to.equal('STR_CLOSE');

    el.muted = true;
    await el.updateComplete;
    expect(part(el, 'mute-button')!.getAttribute('aria-label')).to.equal('STR_UNMUTE');

    const src = createWavUrl(2);
    el.items = [
      { id: '1', src, title: '', artist: 'Art', album: 'Alb', downloadUrl: 'https://example.test/1.mp3' },
      { id: '2', src: createWavUrl(2), title: 'Second' },
    ];
    await el.updateComplete;

    expect(part(el, 'download-button')!.getAttribute('aria-label')).to.equal('STR_DOWNLOAD');
    expect(part(el, 'playlist')!.getAttribute('aria-label')).to.equal('STR_PLAYLIST');
    expect(part(el, 'previous-button')!.getAttribute('aria-label')).to.equal('STR_PREV');
    expect(part(el, 'next-button')!.getAttribute('aria-label')).to.equal('STR_NEXT');
    expect(part(el, 'title')!.textContent!.trim()).to.equal('STR_UNTITLED:1');
    expect(part(el, 'subtitle')!.textContent!.trim()).to.equal('Art | Alb');

    el.goTo(1);
    await el.updateComplete;
    expect(announcements('polite').at(-1)).to.equal('STR_NOW:Second');

    const audio = el.getAudioElement()!;
    audio.play = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    await el.toggle();
    await el.updateComplete;
    expect(part(el, 'error')!.textContent!.trim()).to.equal('STR_ERR_PLAY');

    audio.play = () => {
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    };
    await el.play();
    await el.updateComplete;
    expect(part(el, 'play-button')!.getAttribute('aria-label')).to.equal('STR_PAUSE');

    audio.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(part(el, 'error')!.textContent!.trim()).to.equal('STR_ERR_LOAD');
  });
});

it('moves keyboard focus to another button when Next or Previous is disabled at an end of the list', async () => {
  const items = ['One', 'Two'].map((title, i) => ({ id: `${i}`, src: createWavUrl(), title })) as unknown as LyraAudioPlayerItem[];
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player .items=${items}></lr-audio-player>`);
  for (const name of ['next', 'previous']) {
    const button = part<HTMLButtonElement>(el, `${name}-button`)!;
    button.focus();
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(button.disabled, name).to.equal(true);
    const focused = el.shadowRoot!.activeElement as HTMLButtonElement | null;
    expect(focused !== null && !focused.disabled, `focus stays in the player after ${name}`).to.equal(true);
  }
});
