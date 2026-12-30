import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import type { LyraAvPlayer } from '../../lr-av-player.js';
import { assertiveAnnouncements, MP3_SRC, mediaEl } from '../../../../test/av-player-fixtures.js';

function loadMetadata(el: LyraAvPlayer, duration = 60): HTMLMediaElement {
  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { configurable: true, value: duration });
  media.dispatchEvent(new Event('loadedmetadata'));
  return media;
}

it('keeps playback and metadata when a change does not replace the media', async () => {
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
  const media = loadMetadata(el);
  await el.updateComplete;
  let pauses = 0;
  media.pause = () => { pauses += 1; };
  const slider = el.shadowRoot!.querySelector('[part="timeline"]')!;
  for (const change of [() => { el.mimeType = 'video/mp4'; }, () => { el.src = ` ${MP3_SRC} `; }]) {
    change();
    await el.updateComplete;
    expect(mediaEl(el) === media).to.equal(true);
    expect([pauses, slider.getAttribute('aria-valuemax'), slider.getAttribute('aria-disabled')]).to.deep.equal([0, '60', 'false']);
  }
  el.kind = undefined;
  await el.updateComplete;
  expect(mediaEl(el).localName).to.equal('video');
  expect([pauses > 0, slider.getAttribute('aria-valuemax')]).to.deep.equal([true, '0']);
});

it('asks for the active cue again after a source change', async () => {
  const cue = { cueId: 'a', start: 0, end: 10, text: 'One' };
  let asked = 0;
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
  el.cueSource = {
    revision: 1, count: 1, getCue: () => cue, findCue: () => ({ index: 0, cue }),
    activeAt: () => { asked += 1; return { index: 0, cue, validFrom: 0, validUntil: 10 }; },
    search: () => ({ count: 0, getMatch: () => ({ index: 0, cue }) }),
  };
  await el.updateComplete;
  const activeIndex = (): number => (el as unknown as { activeCueIndex: number }).activeCueIndex;
  loadMetadata(el);
  await waitUntil(() => activeIndex() === 0, 'first answer');
  el.src = 'https://example.test/other.mp3';
  await el.updateComplete;
  expect(activeIndex()).to.equal(-1);
  loadMetadata(el);
  await waitUntil(() => activeIndex() === 0, 'answer for the new source');
  expect(asked).to.equal(2);
});

it('reports no cue for the old position when the clip and its cues are replaced together', async () => {
  for (const from of ['cues', 'cueSource'] as const) {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
    if (from === 'cueSource') {
      el.cueSource = {
        revision: 1, count: 0, getCue: () => { throw new Error('no cue'); }, findCue: () => null, activeAt: () => ({ index: null, cue: null, validFrom: 0, validUntil: 100 }),
        search: () => ({ count: 0, getMatch: () => { throw new Error('no match'); } }),
      };
      await el.updateComplete;
    }
    const media = loadMetadata(el);
    Object.defineProperty(media, 'currentTime', { configurable: true, value: 20 });
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const seen: (string | null)[] = [];
    el.addEventListener('lr-cue-change', (event) => seen.push(event.detail.cueId));
    el.src = 'https://example.test/other.mp3';
    el.cueSource = null;
    el.cues = [{ cueId: 'later', start: 18, end: 22, text: 'Later' }];
    await el.updateComplete;
    loadMetadata(el);
    await el.updateComplete;
    expect(seen, from).to.deep.equal([]);
  }
});

it('ends the active cue of the old clip when the new one has none at its start', async () => {
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}
    .cues=${[{ cueId: 'first', start: 0, end: 5, text: 'First' }]}></lr-av-player>`);
  const seen: unknown[] = [];
  el.addEventListener('lr-cue-change', (event) => seen.push(event.detail));
  loadMetadata(el);
  await el.updateComplete;
  el.src = 'https://example.test/other.mp3';
  el.cues = [{ cueId: 'later', start: 18, end: 22, text: 'Later' }];
  await el.updateComplete;
  loadMetadata(el);
  await el.updateComplete;
  expect(seen).to.deep.equal([{ cueId: 'first', index: 0 }, { cueId: null, index: -1 }]);
});

it('restores playback on the new clip when the old cue ends, before reporting the next cue', async () => {
  for (const withCue of [false, true]) {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}
      .cues=${[{ cueId: 'old', start: 18, end: 22, text: 'Old' }]}></lr-av-player>`);
    const old = mediaEl(el);
    Object.defineProperty(old, 'currentTime', { configurable: true, writable: true, value: 20 });
    loadMetadata(el);
    await el.updateComplete;
    const seen: (string | null)[] = [];
    let restored: [string | null, number] | undefined;
    el.addEventListener('lr-cue-change', (event) => {
      seen.push(event.detail.cueId);
      if (event.detail.cueId !== null) return;
      const target = mediaEl(el);
      el.seek(5);
      restored = [target.getAttribute('src'), target.currentTime];
    });
    el.src = `${MP3_SRC}?next`;
    el.cues = withCue ? [{ cueId: 'new', start: 4, end: 6, text: 'New' }] : [];
    await el.updateComplete;
    const next = loadMetadata(el);
    expect(restored).to.deep.equal([el.src, 5]);
    expect(seen).to.deep.equal(withCue ? [null, 'new'] : [null]);
    expect([old.currentTime, next.currentTime, el.currentTime]).to.deep.equal([20, 5, 5]);
  }
});

it('drops a refused source error when the cue clear listener replaces or removes the player', async () => {
  for (const remove of [false, true]) {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}
      .cues=${[{ cueId: 'old', start: 0, end: 5, text: 'Old' }]}></lr-av-player>`);
    loadMetadata(el);
    await el.updateComplete;
    el.strings = { avPlayerFailedToLoad: 'Discarded source failed' };
    const notices: string[] = [];
    el.addEventListener('lr-render-error', () => notices.push('error'));
    el.addEventListener('lr-cue-change', event => {
      if (event.detail.cueId !== null) return;
      notices.push('clear');
      if (remove) el.remove();
      else el.src = '/replacement.mp3';
    });
    el.src = 'javascript:bad';
    await el.updateComplete;
    expect(notices).to.deep.equal(['clear']);
    expect(assertiveAnnouncements()).not.to.include('Discarded source failed');
  }
});

it('reports no cue for the old position when a time listener replaces the clip and its cues', async () => {
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
  const media = loadMetadata(el);
  const seen: unknown[] = [];
  el.addEventListener('lr-cue-change', (event) => seen.push(event.detail));
  el.addEventListener('lr-time-change', () => {
    el.src = 'https://example.test/other.mp3';
    el.cues = [{ cueId: 'later', start: 18, end: 22, text: 'Later' }];
  }, { once: true });
  Object.defineProperty(media, 'currentTime', { configurable: true, value: 20 });
  media.dispatchEvent(new Event('timeupdate'));
  await el.updateComplete;
  expect(seen).to.deep.equal([]);
});
