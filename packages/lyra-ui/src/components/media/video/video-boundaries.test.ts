import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';
import { nativeVideo } from '../../../../test/video-fixtures.js';

const VTT_SPRITE = [
  'WEBVTT',
  '',
  '00:00.000 --> 00:04.000',
  'https://example.test/sprite.jpg#xywh=0,0,320,180',
  '',
  '00:08.000 --> 00:10.000',
  'https://example.test/sprite.jpg#xywh=320,0,320,180',
  '',
].join('\n');

function setDuration(video: HTMLVideoElement, duration: number): void {
  Object.defineProperty(video, 'duration', { configurable: true, value: duration });
  video.dispatchEvent(new Event('durationchange'));
}

describe('lr-video boundaries', () => {
  it('defers focus until rendered and tolerates focus on controls="none" and disconnected play', async () => {
    const detached = document.createElement('lr-video') as LyraVideo;
    await detached.play().catch(() => undefined);

    document.body.append(detached);
    try {
      detached.focus();
      await detached.updateComplete;
      expect(detached.shadowRoot!.activeElement?.getAttribute('data-control')).to.equal('play');

      detached.controls = 'none';
      await detached.updateComplete;
      detached.focus();
      expect(detached.shadowRoot!.querySelector('[data-control="play"]') === null).to.equal(true);
    } finally {
      detached.remove();
    }
  });

  it('unloads media when only a track element is projected into the native video', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video>
        <track src="https://example.test/en.vtt" kind="captions" srclang="en" label="English">
      </lr-video>
    `);
    await el.updateComplete;
    const media = nativeVideo(el);
    expect(media.querySelectorAll('track').length).to.equal(1);
    el.unloadMedia();
    expect(media.querySelectorAll('track').length).to.equal(0);
  });

  it('dispatches fallback Event instances in a windowless owner document and stays silent when disconnected on failure', async () => {
    const inertDoc = document.implementation.createHTMLDocument('windowless');
    const el = document.createElement('lr-video') as LyraVideo;
    let timeupdates = 0;
    let errors = 0;
    el.addEventListener('timeupdate', () => { timeupdates += 1; });
    el.addEventListener('error', () => { errors += 1; });

    // Mount once in the live document so the private <video> exists, then adopt into a windowless document.
    document.body.append(el);
    await el.updateComplete;
    inertDoc.body.append(el);
    el.src = 'javascript:alert(1)';
    el.load();
    await aTimeout(0);
    expect(errors).to.equal(1);

    el.seek(3);
    expect(timeupdates).to.equal(1);

    // Disconnected player keeps its failure notice silent when a native error arrives after removal.
    const removed = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const removedMedia = nativeVideo(removed);
    let removedErrors = 0;
    removed.addEventListener('error', () => { removedErrors += 1; });
    removed.remove();
    removedMedia.dispatchEvent(new Event('error'));
    await removed.updateComplete;
    expect(removedErrors).to.equal(1);
    expect(removed.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  });

  it('defers fullscreen and picture-in-picture controls during a hydrating first render', async () => {
    const el = document.createElement('lr-video') as LyraVideo;
    el.controls = 'full';
    el.attachShadow({ mode: 'open' });
    document.body.append(el);
    try {
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="controls"]') !== null).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('falls back to the raw language code when Intl.DisplayNames returns a blank label', async () => {
    const originalOf = Intl.DisplayNames.prototype.of;
    Intl.DisplayNames.prototype.of = () => '   ';
    try {
      const el = await fixture<LyraVideo>(html`<lr-video lang="en"></lr-video>`);
      const media = nativeVideo(el);
      media.addTextTrack('captions', '', 'fr');
      media.dispatchEvent(new Event('loadedmetadata'));
      await el.updateComplete;
      const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
      expect(select.options[1]?.textContent?.trim()).to.equal('fr');
    } finally {
      Intl.DisplayNames.prototype.of = originalOf;
    }
  });

  it('handles thumbnail narrow-to-wide resizing, zero-width containers, and pointer-move races', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(VTT_SPRITE)) as typeof fetch;
    try {
      const container = await fixture<HTMLDivElement>(html`
        <div style="inline-size:120px">
          <lr-video controls="full" thumbnails="https://example.test/thumbs.vtt"></lr-video>
        </div>
      `);
      const el = container.querySelector<LyraVideo>('lr-video')!;
      const media = nativeVideo(el);
      setDuration(media, 10);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 2,
        'sprite thumbnail cues loaded',
      );
      await el.updateComplete;

      const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
      const rect = timeline.getBoundingClientRect();

      // Pointer over cue gap (t = 6s, between 4s and 8s): no cue stays inactive across repeated moves.
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + rect.width * 0.6 }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="thumbnail"]') === null).to.equal(true);

      // Show first cue in narrow container (120px < --lr-size-16rem), then widen so the cap expands back.
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + rect.width * 0.2 }));
      await el.updateComplete;
      await nextFrame();
      const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
      expect(thumb !== null).to.equal(true);
      const narrowScale = Number.parseFloat(thumb.style.getPropertyValue('--_lr-video-thumbnail-scale'));
      expect(narrowScale).to.be.lessThan(1);

      container.style.inlineSize = '420px';
      await waitUntil(
        () => Number.parseFloat(thumb.style.getPropertyValue('--_lr-video-thumbnail-scale')) > narrowScale,
        'widening the player restores the thumbnail scale cap',
      );

      // Zero-width wrapper hits available <= 0 guard cleanly during thumbnail load.
      container.style.display = 'none';
      el.shadowRoot!.querySelector<HTMLImageElement>('[part="thumbnail"] img')?.dispatchEvent(new Event('load'));
      container.style.display = '';
      await nextFrame();

      // Zero-width timeline with positive wrapper width hits width/trackWidth guards.
      container.style.inlineSize = '420px';
      await nextFrame();
      timeline.style.inlineSize = '0px';
      timeline.style.minInlineSize = '0px';
      timeline.style.flex = '0 0 0px';
      const origRect = timeline.getBoundingClientRect.bind(timeline);
      timeline.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
      try {
        // Trigger positionThumbnail with track.width === 0 while wrapper has positive width.
        el.shadowRoot!.querySelector<HTMLImageElement>('[part="thumbnail"] img')?.dispatchEvent(new Event('load'));
        // Trigger applyThumbnailPointerMove with cached geometry cleared and trackWidth === 0.
        timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: 10 }));
        await nextFrame();
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="thumbnail"]') === null).to.equal(true);
      } finally {
        timeline.getBoundingClientRect = origRect;
        timeline.style.inlineSize = '';
        timeline.style.minInlineSize = '';
        timeline.style.flex = '';
      }

      // Queue a pointer move while preview is active, then drop duration to 0 before the frame runs.
      const wideRect = timeline.getBoundingClientRect();
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: wideRect.left + wideRect.width * 0.1 }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="thumbnail"]') !== null).to.equal(true);
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: wideRect.left + wideRect.width * 0.2 }));
      setDuration(media, 0);
      await nextFrame();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="thumbnail"]') === null).to.equal(true);

      // Restore duration, open preview, then switch to controls="none" while a move frame is pending.
      setDuration(media, 10);
      await el.updateComplete;
      const timeline2 = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
      const rect2 = timeline2.getBoundingClientRect();
      timeline2.dispatchEvent(new PointerEvent('pointermove', { clientX: rect2.left + rect2.width * 0.1 }));
      await el.updateComplete;
      timeline2.dispatchEvent(new PointerEvent('pointermove', { clientX: rect2.left + rect2.width * 0.2 }));
      el.controls = 'none';
      await el.updateComplete;
      await nextFrame();
      expect(el.shadowRoot!.querySelector('[part="timeline"]') === null).to.equal(true);

      // Re-enable controls, clear active preview, and exercise a frame firing before the newly-activated thumbnail mounts.
      el.controls = 'full';
      await el.updateComplete;
      const timeline3 = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
      timeline3.dispatchEvent(new PointerEvent('pointerleave'));
      await el.updateComplete;
      const rect3 = timeline3.getBoundingClientRect();
      const origRaf = window.requestAnimationFrame;
      let capturedFrame: FrameRequestCallback | undefined;
      window.requestAnimationFrame = (cb) => { capturedFrame = cb; return 1; };
      try {
        timeline3.dispatchEvent(new PointerEvent('pointermove', { clientX: rect3.left + rect3.width * 0.1 }));
        timeline3.dispatchEvent(new PointerEvent('pointermove', { clientX: rect3.left + rect3.width * 0.15 }));
        expect(el.shadowRoot!.querySelector('[part="thumbnail"]') === null).to.equal(true);
        capturedFrame?.(0);
      } finally {
        window.requestAnimationFrame = origRaf;
      }
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="thumbnail"]') !== null).to.equal(true);

      // Adopting an active preview into a windowless document leaves thumbnail positioning safely idle.
      const inertDoc = document.implementation.createHTMLDocument('thumb-windowless');
      inertDoc.body.append(el);
      el.shadowRoot!.querySelector<HTMLImageElement>('[part="thumbnail"] img')?.dispatchEvent(new Event('load'));
      el.remove();
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('ignores parsed thumbnail cues when the thumbnails source changes during parser import', async () => {
    const originalFetch = window.fetch;
    let fetchSettled = false;
    window.fetch = (async () => {
      fetchSettled = true;
      return new Response(VTT_SPRITE);
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'thumbnails')!;
      let readsAfterFetch = 0;
      Object.defineProperty(el, 'thumbnails', {
        configurable: true,
        get() {
          const val = protoDesc.get!.call(this) as string;
          if (fetchSettled && val === 'https://example.test/race.vtt') {
            readsAfterFetch += 1;
            // Read 1: after fetch; Read 2: after readResponseText (immediately before dynamic import()).
            if (readsAfterFetch === 2) queueMicrotask(() => { protoDesc.set!.call(el, ''); });
          }
          return val;
        },
        set(v: string) { protoDesc.set!.call(this, v); },
      });
      try {
        el.thumbnails = 'https://example.test/race.vtt';
        await aTimeout(20);
        await el.updateComplete;
        expect(readsAfterFetch).to.be.greaterThanOrEqual(2);
        expect((el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length).to.equal(0);
      } finally {
        Reflect.deleteProperty(el, 'thumbnails');
      }
    } finally {
      window.fetch = originalFetch;
    }
  });
});

it('keeps an explicit start time even when it matches the previous video position', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video src="https://example.test/a.mp4"></lr-video>`);
  const video = nativeVideo(el);
  Object.defineProperties(video, {
    currentTime: { configurable: true, value: 30, writable: true },
    load: { configurable: true, value: () => { video.currentTime = 0; } },
  });
  video.dispatchEvent(new Event('timeupdate'));
  await el.updateComplete;
  expect(el.currentTime).to.equal(30);
  video.currentTime = 30.25;
  el.currentTime = 30;
  await el.updateComplete;
  expect(video.currentTime, 'an unchanged binding alone does not rewind playback').to.equal(30.25);
  el.src = 'https://example.test/b.mp4';
  el.currentTime = 30;
  await el.updateComplete;
  expect([el.currentTime, video.currentTime]).to.deep.equal([30, 30]);
  el.currentTime = 30;
  el.src = 'https://example.test/c.mp4';
  await el.updateComplete;
  expect([el.currentTime, video.currentTime]).to.deep.equal([30, 30]);
  el.src = 'https://example.test/d.mp4';
  await el.updateComplete;
  expect([el.currentTime, video.currentTime]).to.deep.equal([0, 0]);
});

it('starts a new source at the position given with it, beyond the length of the old one', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video src="https://example.test/one.mp4"></lr-video>`);
  let length = 60;
  // A real element forgets its length when it loads another source.
  Object.defineProperties(nativeVideo(el), {
    duration: { configurable: true, get: () => length },
    currentTime: { configurable: true, value: 0, writable: true },
    load: { configurable: true, value: () => { length = Number.NaN; } },
  });
  nativeVideo(el).dispatchEvent(new Event('durationchange'));
  await el.updateComplete;
  expect(el.duration).to.equal(60);
  Object.assign(el, { src: 'https://example.test/two.mp4', currentTime: 90 });
  await el.updateComplete;
  await aTimeout(0);
  expect(el.currentTime).to.equal(90);
  expect(el.getState().currentTime).to.equal(90);
  el.src = 'https://example.test/three.mp4';
  await el.updateComplete;
  expect(el.currentTime).to.equal(0);
});
