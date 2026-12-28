import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import type { LyraAvPlayer } from '../../lr-av-player.js';
import { MP3_SRC, mediaEl } from '../../../../test/av-player-fixtures.js';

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
