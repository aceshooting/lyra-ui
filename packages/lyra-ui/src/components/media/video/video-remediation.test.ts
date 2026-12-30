import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { parseThumbnailVtt } from './video-thumbnails.js';

const POSTER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function control<T extends HTMLElement>(el: LyraVideo, name: string): T {
  return el.shadowRoot!.querySelector<T>(`[data-control="${name}"]`)!;
}

it('keeps the unavailable progress owner and its rendered track at rest under a native pointer', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-video']>(html`<lr-video data-lr-theme-scope style="inline-size: 400px; --lr-transition-fast: 0s;"></lr-video>`);
  const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
  const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
  const read = (): string[] => [getComputedStyle(progress).backgroundColor, getComputedStyle(track).backgroundColor];
  const settle = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await resetMouse();
  const resting = read();
  expect(progress.disabled).to.equal(true);
  try {
    await hoverUntilMatched(progress, 'disabled progress should receive hover');
    await settle();
    expect(read()).to.deep.equal(resting);
    await sendMouse({ type: 'down' });
    await settle();
    expect(read()).to.deep.equal(resting);
    await resetMouse();
    const media = el.shadowRoot!.querySelector('video')!;
    Object.defineProperty(media, 'duration', { configurable: true, value: 100 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(progress.disabled).to.equal(false);
    const enabledRest = read();
    await hoverUntilMatched(progress, 'enabled progress should receive hover');
    // :hover matching proves the pointer arrived, never that the sibling-combinator rule reached
    // the rendered track -- so poll the painted result instead of reading it one settle later.
    await waitUntil(
      () => read().join() !== enabledRest.join(),
      'the enabled progress owner repaints its rendered track under the pointer',
    );
    expect(read()).to.not.deep.equal(enabledRest);
  } finally { await resetMouse(); }
});

describe('lr-video failure, mute, select and timeline state', () => {
  it('replaces the poster with a legible load-failure notice and hands poster focus to the play toggle', async () => {
    const themed = await fixture<HTMLElement>(html`<div class="lr-light">
      <lr-video .poster=${POSTER} style="inline-size: 640px"></lr-video>
      <lr-video .poster=${POSTER} style="inline-size: 300px"></lr-video>
    </div>`);
    const [wide, narrow] = [...themed.querySelectorAll<LyraVideo>('lr-video')] as [LyraVideo, LyraVideo];
    const poster = wide.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    await focusByKeyboard(poster);
    for (const el of [wide, narrow]) {
      el.getVideoElement()!.dispatchEvent(new Event('error'));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="poster-overlay"]').length, 'a failed load drops the poster').to.equal(0);
    }
    expect(wide.shadowRoot!.activeElement?.getAttribute('data-control')).to.equal('play');
    const error = wide.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const controls = wide.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    expect(getComputedStyle(error).color, 'the notice uses the strong-overlay foreground').to.equal(getComputedStyle(controls).color);
    // Below the medium allocation the controls sit under the media row; the notice stays above them.
    const narrowError = narrow.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.getBoundingClientRect();
    const narrowControls = narrow.shadowRoot!.querySelector<HTMLElement>('[part="controls-overlay"]')!.getBoundingClientRect();
    expect(narrowError.bottom).to.be.at.most(narrowControls.top + 1);
  });

  it('keeps the poster as the retry action after a refused play', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video .poster=${POSTER}></lr-video>`);
    Object.defineProperty(el.getVideoElement()!, 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Playback denied', 'NotAllowedError')),
    });
    const reported = oneEvent(el, 'lr-render-error');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!.click();
    await reported;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="poster-overlay"]').length).to.equal(1);
  });

  it('re-renders the mute control for native mute changes and lets a genuine unmute end the autoplay-muted hold', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    const mute = control<HTMLButtonElement>(el, 'mute');
    expect(mute.getAttribute('aria-label')).to.equal('Unmute');
    let changes = 0;
    el.addEventListener('volumechange', () => { changes += 1; });
    mute.click();
    await waitUntil(() => changes > 0 && !el.getVideoElement()!.muted, 'the toggle unmutes the media');
    await el.updateComplete;
    expect(mute.getAttribute('aria-label'), 'the control follows the unmuted media').to.equal('Mute');

    const muted = document.createElement('lr-video') as LyraVideo;
    muted.muted = true;
    let mutedChanges = 0;
    muted.addEventListener('volumechange', () => { mutedChanges += 1; });
    el.after(muted);
    try {
      await waitUntil(() => muted.getVideoElement()?.muted === true, 'the authored mute reaches the media');
      muted.autoplayMuted = true;
      await muted.updateComplete;
      const before = mutedChanges;
      muted.getVideoElement()!.muted = false;
      await waitUntil(() => mutedChanges > before, 'the native unmute is relayed');
      await muted.updateComplete;
      expect(muted.muted, 'a genuine native unmute reaches the authored property').to.equal(false);
    } finally {
      muted.remove();
    }
  });

  it('relays the first native timeupdate of a new source after an unanswered seek', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    let relayed = 0;
    el.addEventListener('timeupdate', () => { relayed += 1; });
    el.seek(3);
    el.load();
    el.getVideoElement()!.dispatchEvent(new Event('timeupdate'));
    expect(relayed).to.equal(2);
  });

  it('stays silent for a rejected source reported after the player was removed', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src="javascript:void(0)"></lr-video>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the rejection is reported');
    let errors = 0;
    el.addEventListener('error', () => { errors += 1; });
    el.load();
    el.remove();
    await aTimeout(0);
    expect(errors).to.equal(0);
  });

  it('keeps the rate and caption selects on the live state after a user choice', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const rate = control<HTMLSelectElement>(el, 'rate');
    rate.value = '1.5';
    rate.dispatchEvent(new Event('change'));
    await el.updateComplete;
    el.setPlaybackRate(1);
    await el.updateComplete;
    el.setPlaybackRate(1.5);
    await el.updateComplete;
    expect(rate.value).to.equal('1.5');

    const media = el.getVideoElement()!;
    for (const language of ['fr', 'es', '']) media.addTextTrack('captions', '', language).mode = 'disabled';
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const captions = control<HTMLSelectElement>(el, 'captions');
    captions.value = '0';
    captions.dispatchEvent(new Event('change'));
    el.applyMediaPreferences({ textTrack: null });
    await el.updateComplete;
    expect(captions.value, 'turning captions off programmatically selects Off').to.equal('-1');

    el.strings = { videoCaptions: 'Subtitles' };
    await el.updateComplete;
    expect(captions.options[3]?.textContent?.trim(), 'caption names follow later caller strings').to.equal('Subtitles');
  });

  it('does not re-render for pointer movement over a timeline without thumbnails', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = el.getVideoElement()!;
    Object.defineProperty(media, 'duration', { configurable: true, value: 30 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const track = timeline.getBoundingClientRect();
    timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: track.left + track.width / 4, bubbles: true }));
    expect(el.isUpdatePending).to.equal(false);
  });

  for (const width of [640, 300] as const) {
    it(`keeps the error banner unobstructed above the poster and retry button after a refused play at ${width}px`, async () => {
      const el = await fixture<LyraVideo>(html`<lr-video .poster=${POSTER} style=${`inline-size: ${width}px`}></lr-video>`);
      Object.defineProperty(el.getVideoElement()!, 'play', {
        configurable: true,
        value: () => Promise.reject(new DOMException('Playback denied', 'NotAllowedError')),
      });
      const reported = oneEvent(el, 'lr-render-error');
      const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
      retry.click();
      await reported;
      await el.updateComplete;
      const root = el.shadowRoot!;
      const error = root.querySelector<HTMLElement>('[part="error"]')!;
      expect(root.querySelectorAll('[part="poster-overlay"]').length).to.equal(1);
      const errorRect = error.getBoundingClientRect();
      const retryRect = retry.getBoundingClientRect();
      expect(errorRect.width).to.be.greaterThan(0);
      expect(errorRect.height).to.be.greaterThan(0);
      const hitError = root.elementFromPoint(errorRect.left + errorRect.width / 2, errorRect.top + errorRect.height / 2);
      expect(hitError === error || error.contains(hitError), 'error banner is visibly painted above the poster').to.equal(true);
      const hitRetry = root.elementFromPoint(retryRect.left + retryRect.width / 2, retryRect.top + retryRect.height / 2);
      expect(hitRetry === retry || retry.contains(hitRetry), 'poster retry button remains unobstructed').to.equal(true);
    });
  }

  it('does not arm the seek echo guard before readyState > 0 and does not arm autoplayMuteHeld when already muted', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    let timeupdates = 0;
    el.addEventListener('timeupdate', () => { timeupdates += 1; });
    expect(el.getVideoElement()!.readyState).to.equal(0);
    el.seek(5);
    el.getVideoElement()!.dispatchEvent(new Event('timeupdate'));
    expect(timeupdates, 'pre-metadata seek leaves subsequent native timeupdate intact').to.equal(2);

    const muted = await fixture<LyraVideo>(html`<lr-video muted></lr-video>`);
    muted.autoplayMuted = true;
    await muted.updateComplete;
    expect((muted as unknown as { autoplayMuteHeld: boolean }).autoplayMuteHeld).to.equal(false);
  });

  it('preserves a same-generation error across the syncSources microtask and ignores foreign visibility entries', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src="https://example.test/clip.mp4"></lr-video>`);
    const video = el.getVideoElement()!;
    el.load();
    // Simulate a native error firing in the same turn before syncSources()'s microtask runs.
    video.dispatchEvent(new Event('error'));
    await aTimeout(0);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null, 'error state is not wiped by the queued microtask').to.equal(true);

    // Foreign-target or malformed IntersectionObserver entries do not pause or resume playback.
    const foreign = document.createElement('div');
    let pauseCalls = 0;
    Object.defineProperty(video, 'paused', { configurable: true, get: () => false });
    Object.defineProperty(video, 'pause', { configurable: true, value: () => { pauseCalls += 1; } });
    (el as unknown as { onVisibilityEntries(entries: readonly IntersectionObserverEntry[]): void }).onVisibilityEntries([
      { target: foreign, isIntersecting: false } as unknown as IntersectionObserverEntry,
    ]);
    expect(pauseCalls).to.equal(0);
  });
});

it('withdraws a scrub preview while the duration is unknown and restores it when metadata returns', async () => {
  const sheet = new Blob([`WEBVTT\n\n00:00.000 --> 00:10.000\n${POSTER}\n`], { type: 'text/vtt' });
  const url = URL.createObjectURL(sheet);
  try {
    const el = await fixture<LyraVideo>(html`<lr-video thumbnails=${url} style="inline-size: 400px"></lr-video>`);
    const media = el.getVideoElement()!;
    const setDuration = async (value: number): Promise<void> => {
      Object.defineProperty(media, 'duration', { configurable: true, value });
      media.dispatchEvent(new Event('durationchange'));
      await el.updateComplete;
    };
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const move = (): void => {
      const track = timeline.getBoundingClientRect();
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: track.left + track.width / 2 }));
    };
    const preview = (): HTMLImageElement | null => el.shadowRoot!.querySelector('[part="thumbnail"] img');
    await setDuration(10);
    await waitUntil(() => { move(); return preview()?.src === POSTER; }, 'the VTT cue supplies the preview');
    await setDuration(NaN);
    move();
    await nextFrame();
    await el.updateComplete;
    expect(preview() === null).to.equal(true);
    await setDuration(10);
    move();
    await nextFrame();
    await el.updateComplete;
    expect(preview()?.src).to.equal(POSTER);
  } finally { URL.revokeObjectURL(url); }
});

function restoreOwn(target: object, name: PropertyKey, descriptor?: PropertyDescriptor): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

it('keeps an active picture-in-picture session exitable after the platform withdraws entry', async () => {
  const saved = (['pictureInPictureEnabled', 'exitPictureInPicture'] as const)
    .map((key) => [key, Object.getOwnPropertyDescriptor(document, key)] as const);
  const enterDescriptor = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'requestPictureInPicture');
  let exits = 0;
  try {
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', { configurable: true, value: () => Promise.resolve() });
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: () => { exits++; return Promise.resolve(); } });
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const video = el.shadowRoot!.querySelector('video')!;
    Object.defineProperty(el.shadowRoot!, 'pictureInPictureElement', { configurable: true, get: () => video });
    video.dispatchEvent(new Event('enterpictureinpicture', { bubbles: true }));
    await el.updateComplete;
    // The page or the user agent withdraws picture in picture while the session is active.
    video.disablePictureInPicture = true;
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
    el.requestUpdate();
    await el.updateComplete;
    const action = control<HTMLButtonElement>(el, 'picture-in-picture');
    expect(action, 'the exit control stays while the session is active').to.not.equal(null);
    expect(action.getAttribute('aria-label')).to.equal('Exit picture in picture');
    action.click();
    expect(exits).to.equal(1);
  } finally {
    for (const [key, descriptor] of saved) restoreOwn(document, key, descriptor);
    restoreOwn(HTMLVideoElement.prototype, 'requestPictureInPicture', enterDescriptor);
  }
});

it('renders no template whitespace under a preserving white-space with captions, title and thumbnails', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-video controls="full" title="Clip" poster=${POSTER}></lr-video></div>`);
  const el = wrapper.querySelector('lr-video')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
});

describe('thumbnail WebVTT timestamps', () => {
  const parse = (timing: string) => parseThumbnailVtt(`WEBVTT\n\n${timing}\nthumb.jpg\n`, 'https://example.test/t.vtt', URL);

  it('accepts WebVTT timestamps with and without hours', () => {
    expect(parse('00:01.500 --> 00:02.000').map((cue) => [cue.start, cue.end])).to.deep.equal([[1.5, 2]]);
    expect(parse('01:00:00.000 --> 01:00:10.000').map((cue) => [cue.start, cue.end])).to.deep.equal([[3600, 3610]]);
    expect(parse('100:00:00.000 --> 100:00:01.000').map((cue) => cue.start)).to.deep.equal([360000]);
  });

  it('rejects overflowing and malformed timestamps', () => {
    for (const timing of [
      '00:00.000 --> 1e308:00.000',
      '00:00.000 --> 01:-30.000',
      '00:00.000 --> :10.000',
      '00:00.000 --> 1.5:00.000',
      '00:00.000 --> 00:90.000',
      '00:00.000 --> 00:00:60.000',
      '00:00.000 --> Infinity:00.000',
      '00:00.000 --> 0x10:00.000',
      `00:00.000 --> ${'9'.repeat(400)}:00:00.000`,
    ]) expect(parse(timing), timing).to.deep.equal([]);
  });

  it('judges a same-origin custom-scheme thumbnail against the owner location it is given', () => {
    const location = { protocol: 'app:', host: 'bundle', origin: 'app://bundle' };
    const cues = parseThumbnailVtt('WEBVTT\n\n00:00.000 --> 00:01.000\nthumb.jpg\n', 'app://bundle/thumbs.vtt', URL, location);
    expect(cues.map((cue) => cue.src)).to.deep.equal(['app://bundle/thumb.jpg']);
    const foreign = parseThumbnailVtt('WEBVTT\n\n00:00.000 --> 00:01.000\nthumb.jpg\n', 'app://other/thumbs.vtt', URL, location);
    expect(foreign).to.deep.equal([]);
  });
});

it('applies --lr-video-radius and --lr-video-shadow tokens on video-wrapper', async () => {
  const defaultEl = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
  const defaultWrapper = defaultEl.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
  expect(getComputedStyle(defaultWrapper).boxShadow).to.equal('none');

  const styledEl = await fixture<LyraVideo>(
    html`<lr-video style="--lr-video-radius: 14px; --lr-video-shadow: rgb(1, 2, 3) 0px 4px 8px 0px;"></lr-video>`,
  );
  const styledWrapper = styledEl.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
  expect(getComputedStyle(styledWrapper).borderTopLeftRadius).to.equal('14px');
  expect(getComputedStyle(styledWrapper).boxShadow).to.equal('rgb(1, 2, 3) 0px 4px 8px 0px');
});

it('normalizes closed-set properties synchronously and repairs invalid attributes', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video fit="bogus" aspect-ratio="bogus" controls="bogus" preload="bogus"></lr-video>`);
  expect([el.fit, el.aspectRatio, el.controls, el.preload]).to.deep.equal(['default', 'fixed', 'standard', 'metadata']);
  expect([el.getAttribute('fit'), el.getAttribute('aspect-ratio'), el.getAttribute('controls')]).to.deep.equal(['default', 'fixed', 'standard']);
  el.removeAttribute('controls');
  expect(el.controls).to.equal('standard');
});

it('reconciles progress and volume slider DOM values with live() when input is reverted', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
  const video = el.getVideoElement()!;
  let heldTime = 2;
  Object.defineProperty(video, 'duration', { configurable: true, get: () => 10 });
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => heldTime,
    set: (next: number) => { heldTime = next; },
  });
  video.dispatchEvent(new Event('durationchange'));
  await el.updateComplete;
  el.addEventListener('timeupdate', () => {
    if (el.currentTime > 2) el.seek(2);
  });
  const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
  progress.value = '8';
  progress.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(el.currentTime).to.equal(2);
  expect(progress.value).to.equal('2');

  const volume = control<HTMLInputElement>(el, 'volume');
  Object.defineProperty(video, 'volume', { configurable: true, get: () => 0.5, set: () => {} });
  el.volume = 0.5;
  await el.updateComplete;
  volume.value = '0.9';
  volume.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(volume.value).to.equal('0.5');
});

it('paints forced-colors hover and press outlines on poster play and toolbar controls', async function () {
  if (!(await enterForcedColors())) this.skip();
  try {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full" poster=${POSTER} style="inline-size: 480px;"></lr-video>`);
    const posterBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    expect(getComputedStyle(posterBtn).outlineStyle).to.equal('none');
    await hoverUntilMatched(posterBtn, 'poster play hovered');
    await waitUntil(() => getComputedStyle(posterBtn).outlineStyle === 'solid', 'poster play gains forced-colors hover outline');
    await sendMouse({ type: 'down' });
    await waitUntil(() => posterBtn.matches(':active') && getComputedStyle(posterBtn).outlineStyle === 'double', 'poster play gains forced-colors active outline');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('uses the scrolled timeline to pick the next preview cue', async () => {
  const scroller = await fixture<HTMLDivElement>(html`
    <div style="width: 300px; overflow: auto"><lr-video style="width: 400px; min-width: 400px"></lr-video></div>
  `);
  const el = scroller.querySelector('lr-video')!;
  const media = el.getVideoElement()!;
  Object.defineProperty(media, 'duration', { configurable: true, value: 100 });
  media.dispatchEvent(new Event('durationchange'));
  const second = `${POSTER}#second`;
  Object.assign(el, { thumbnailCues: [{ start: 0, end: 50, src: POSTER }, { start: 50, end: 100, src: second }] });
  await el.updateComplete;
  const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
  const rect = timeline.getBoundingClientRect();
  const clientX = rect.left + rect.width * 0.4;
  timeline.dispatchEvent(new PointerEvent('pointermove', { clientX }));
  const preview = () => el.shadowRoot!.querySelector<HTMLImageElement>('[part="thumbnail"] img');
  await waitUntil(() => preview()?.complete === true, 'first preview loaded');
  await nextFrame();
  expect(preview()?.src).to.equal(POSTER);
  scroller.scrollLeft = rect.width * 0.2;
  timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: clientX + 1 }));
  await nextFrame();
  await el.updateComplete;
  expect(preview()?.src).to.equal(second);
});

it('coalesces intra-cue thumbnail pointermove bursts without extra Lit renders and reads geometry before writing styles', async () => {
  const sheet = new Blob([`WEBVTT\n\n00:00.000 --> 00:10.000\n${POSTER}\n`], { type: 'text/vtt' });
  const url = URL.createObjectURL(sheet);
  try {
    const el = await fixture<LyraVideo>(html`<lr-video thumbnails=${url} style="inline-size: 400px"></lr-video>`);
    const media = el.getVideoElement()!;
    Object.defineProperty(media, 'duration', { configurable: true, value: 10 });
    media.dispatchEvent(new Event('durationchange'));
    await el.updateComplete;

    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const track = timeline.getBoundingClientRect();
    const preview = (): HTMLImageElement | null => el.shadowRoot!.querySelector('[part="thumbnail"] img');
    await waitUntil(() => {
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: track.left + track.width * 0.2 }));
      return preview()?.src === POSTER;
    }, 'the initial thumbnail cue renders');
    await nextFrame();
    await el.updateComplete;

    const thumbnail = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
    let litUpdates = 0;
    const origRequestUpdate = el.requestUpdate.bind(el);
    el.requestUpdate = ((...args: Parameters<typeof el.requestUpdate>) => {
      litUpdates += 1;
      return origRequestUpdate(...args);
    }) as typeof el.requestUpdate;

    // 20 rapid intra-cue pointermove events must coalesce per frame and trigger 0 Lit renders.
    const beforeInset = thumbnail.style.insetInlineStart;
    for (let step = 1; step <= 20; step += 1) {
      const ratio = 0.25 + (step / 20) * 0.5;
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: track.left + track.width * ratio }));
    }
    await nextFrame();
    await el.updateComplete;
    expect(litUpdates, 'intra-cue pointermove updates position imperatively without Lit renders').to.equal(0);
    expect(thumbnail.style.insetInlineStart).to.not.equal(beforeInset);

    // The preview reads geometry/computed style before writing inline styles.
    const order: Array<'read' | 'write'> = [];
    const origGetComputedStyle = window.getComputedStyle;
    const origTimelineRect = timeline.getBoundingClientRect.bind(timeline);
    const origSetProp = thumbnail.style.setProperty.bind(thumbnail.style);
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === el || target === thumbnail) order.push('read');
      return origGetComputedStyle.call(window, target, pseudo);
    }) as typeof window.getComputedStyle;
    timeline.getBoundingClientRect = () => {
      order.push('read');
      return origTimelineRect();
    };
    thumbnail.style.setProperty = (name: string, value: string | null, priority?: string): void => {
      order.push('write');
      origSetProp(name, value, priority);
    };
    try {
      (el as unknown as { thumbnailPreview: { position(): void } }).thumbnailPreview.position();
      expect(order.filter((step) => step === 'read').length).to.be.greaterThan(0);
      expect(order.filter((step) => step === 'write').length).to.be.greaterThan(0);
      expect(order.lastIndexOf('read'), 'all thumbnail reads finish before any style write').to.be.lessThan(order.indexOf('write'));
    } finally {
      window.getComputedStyle = origGetComputedStyle;
      Reflect.deleteProperty(timeline, 'getBoundingClientRect');
      thumbnail.style.setProperty = origSetProp;
      el.requestUpdate = origRequestUpdate;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
});

it('suppresses spurious host blur and focus events when moving focus across video controls', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-video controls="full"></lr-video>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<LyraVideo>('lr-video')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await el.updateComplete;

  let hostFocus = 0;
  let hostBlur = 0;
  el.addEventListener('focus', () => { hostFocus += 1; });
  el.addEventListener('blur', () => { hostBlur += 1; });

  const play = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-control="play"]')!;
  const mute = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-control="mute"]')!;
  const volume = el.shadowRoot!.querySelector<HTMLInputElement>('[data-control="volume"]')!;
  const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;

  play.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  mute.focus();
  volume.focus();
  rate.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  outside.focus();
  expect(hostBlur).to.equal(1);
});

it('refuses play() and togglePlay() while removed and plays again after it returns', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
  const parent = el.parentElement!;
  let plays = 0;
  el.getVideoElement()!.play = async () => { plays += 1; };
  el.remove();
  await el.play();
  await aTimeout(0);
  await el.play();
  el.togglePlay();
  expect(plays).to.equal(0);
  parent.append(el);
  await el.play();
  expect(plays).to.equal(1);
});
