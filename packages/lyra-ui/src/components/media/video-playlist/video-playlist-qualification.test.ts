import { settle, stubPlayback } from '../../../../test/video-playlist-fixtures.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { registerIconLibrary, unregisterIconLibrary } from '../../utility/icon/icon-library.js';
import { __clearIconResourceCacheForTesting } from '../../utility/icon/icon-resource.js';
import type { LyraIcon } from '../../lr-icon.js';
import type { LyraVideoPlaylist } from './video-playlist.class.js';
import '../../lr-video-playlist.js';
import '../../lr-video.js';

const LIBRARY = 'video-playlist-peer-fail-lib';

describe('<lr-video-playlist> optional peer failure qualification', () => {
  afterEach(() => {
    unregisterIconLibrary(LIBRARY);
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(undefined);
    clearDompurifyCache();
  });

  it('fails closed in composed row icons without injecting SVG when the dompurify peer loader rejects', async () => {
    clearDompurifyCache();
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify peer unavailable')));
    registerIconLibrary(LIBRARY, {
      resolver: () => '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><script>window.__vp=1</script></svg>',
      inlineSvg: true,
    });

    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraVideoPlaylist>(html`
        <lr-video-playlist icon-library=${LIBRARY}>
          <lr-video title="Chapter 1"></lr-video>
          <lr-video title="Chapter 2"></lr-video>
        </lr-video-playlist>
      `);
      await el.updateComplete;
      const icon = el.shadowRoot!.querySelector<LyraIcon>('lr-icon')!;
      expect(icon !== null).to.equal(true);
      await waitUntil(() => icon.shadowRoot?.querySelector('[part="error"]') !== null, 'icon enters error fallback');
      expect(icon.shadowRoot!.querySelector('circle') === null).to.equal(true);
      expect(icon.shadowRoot!.querySelector('script') === null).to.equal(true);

      // Playlist navigation remains operable despite the icon sanitizer peer failure.
      expect(el.shadowRoot!.querySelectorAll('[part="playlist-item"]').length).to.equal(2);
      el.next();
      await el.updateComplete;
      const current = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="playlist-item"]')[1]!;
      expect(current.getAttribute('aria-current')).to.equal('true');
    });
  });
});

it('starts no further video when an ended listener removes the playlist', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const playlist = document.createElement('lr-video-playlist');
    const videos = [0, 1].map(() => document.createElement('lr-video'));
    // Registered before the playlist adopts the video, so it runs first.
    videos[0]!.addEventListener('ended', () => host.remove());
    playlist.append(...videos);
    host.append(playlist);
    await playlist.updateComplete;
    await Promise.all(videos.map((video) => video.updateComplete));
    let changes = 0;
    playlist.addEventListener('lr-video-change', () => { changes += 1; });
    videos[0]!.dispatchEvent(new Event('ended'));
    expect(changes).to.equal(0);
  } finally {
    host.remove();
  }
});

it('advances to the next surviving video when an ended listener removes a queued item', async () => {
  const playlist = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist></lr-video-playlist>`);
  const first = document.createElement('lr-video');
  const removed = document.createElement('lr-video');
  const next = document.createElement('lr-video');
  removed.title = 'Removed';
  next.title = 'Next';
  first.addEventListener('ended', () => removed.remove(), { once: true });
  playlist.append(first, removed, next);
  await settle(playlist);

  const playback = stubPlayback(next);
  const selected: (string | undefined)[] = [];
  playlist.addEventListener('lr-video-change', (event) => {
    selected.push(event.detail.video?.title);
  });
  first.dispatchEvent(new Event('ended'));

  expect(selected).to.deep.equal(['Next']);
  expect(playback.playCalls).to.equal(1);
  expect(next.hidden).to.be.false;
});

it('pauses the outgoing video once during synchronous child reconciliation', async () => {
  const playlist = await fixture<LyraVideoPlaylist>(html`
    <lr-video-playlist><lr-video></lr-video><lr-video></lr-video></lr-video-playlist>
  `);
  await settle(playlist);

  const first = playlist.querySelector('lr-video')!;
  const playback = stubPlayback(first);
  first.inert = true;
  // Force the public navigation entry point to reconcile in this task.
  playlist.append(document.createElement('lr-video'));
  playlist.goTo(1);

  expect(playback.pauseCalls).to.equal(1);
});
