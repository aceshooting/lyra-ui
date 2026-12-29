import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { inNewPage } from '../../../../test/new-page.js';
import { wav } from '../../../../test/wav-fixture.js';
import '../../lr-audio-player.js';
import type { LyraAudioPlayer, LyraAudioPlayerItem } from '../../lr-audio-player.js';

const urls: string[] = [];
const clip = (seconds = 1): string => {
  const url = URL.createObjectURL(wav(seconds));
  urls.push(url);
  return url;
};
afterEach(() => {
  while (urls.length > 0) URL.revokeObjectURL(urls.pop()!);
});
const tracks = (...ids: string[]): LyraAudioPlayerItem[] => ids.map((id) => ({ id, src: clip(), title: id }));
const rows = (el: LyraAudioPlayer): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="playlist-item"]')];

for (const method of ['play', 'toggle'] as const) {
  it(`${method}() right after connecting starts the audio in the same task`, async () => {
    // The first player of a page may wait for the shared styles.
    await fixture(html`<lr-audio-player></lr-audio-player>`);
    const parent = await fixture<HTMLElement>(html`<div></div>`);
    const original = HTMLMediaElement.prototype.play;
    const played: string[] = [];
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      played.push(this.src);
      return Promise.resolve();
    };
    try {
      const el = document.createElement('lr-audio-player') as LyraAudioPlayer;
      el.src = clip();
      parent.append(el);
      const done = el[method]();
      expect(played).to.deep.equal([el.src]);
      await done;
      await el.updateComplete;
      expect(played.length).to.equal(1);
    } finally {
      HTMLMediaElement.prototype.play = original;
    }
  });
}

it('keeps the recovered player and honors only uncanceled play requests when hydration fails', async () => {
  const result = await inNewPage<unknown[]>(`
    await load('components/lr-audio-player.ts');
    const plays = [];
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () { plays.push(this.getRootNode().host.id); };
    try {
      const players = ['start', 'pause', 'toggle', 'reconnect'].map(id => {
        const el = document.createElement('lr-audio-player');
        el.attachShadow({ mode: 'open' }).innerHTML = '<!--lit-part--><audio></audio><!--/lit-part-->';
        Object.assign(el, { id, src: ${JSON.stringify(clip())}, preload: 'none' });
        document.body.append(el);
        return el;
      });
      const [start, paused, toggled, moved] = players;
      const requests = [start.play(), paused.play(), toggled.togglePlay(), moved.play()];
      paused.pause();
      requests.push(toggled.togglePlay());
      moved.remove();
      document.body.append(moved);
      releaseChunk();
      await Promise.all([...requests, ...players.map(el => el.updateComplete)]);
      return [players.every(el => el.getAudioElement() && el.shadowRoot.querySelector('[part="play-button"]')), plays];
    } finally {
      HTMLMediaElement.prototype.play = original;
    }
  `, { held: { path: 'internal/lyra-element-hydration', fails: true } });
  expect(result).to.deep.equal([true, ['start']]);
});

it('keeps an activeIndex that is written before its longer playlist', async () => {
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player preload="none" .items=${tracks('a')}></lr-audio-player>`);
  el.activeIndex = 2;
  expect(el.activeIndex).to.equal(0);
  el.items = tracks('a', 'b', 'c');
  expect(el.activeIndex).to.equal(2);
  await el.updateComplete;
  expect(el.activeItem?.id).to.equal('c');
  expect(el.getAudioElement()!.src).to.equal(el.items[2]!.src);

  el.items = tracks('a');
  await el.updateComplete;
  el.activeIndex = 5;
  await el.updateComplete;
  el.items = tracks('a', 'b', 'c');
  await el.updateComplete;
  expect(el.activeIndex, 'an index that was clamped stays clamped').to.equal(0);
});

for (const [name, next, expected] of [
  ['the clicked track at its new place', ['x', 'a', 'b'], 'b'],
  ['nothing for a track that is gone', ['x', 'a'], 'a'],
] as const) {
  it(`selects ${name} when the list changes during the click`, async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player preload="none" .items=${tracks('a', 'b')}></lr-audio-player>`);
    const changes: (string | undefined)[] = [];
    el.addEventListener('lr-track-change', (event) => changes.push(event.detail.item?.id));
    el.addEventListener('click', () => {
      el.items = tracks(...next);
      el.activeIndex = 1;
    }, { capture: true, once: true });
    rows(el)[1]!.click();
    await el.updateComplete;
    expect(el.activeItem?.id).to.equal(expected);
    expect(changes).to.deep.equal(expected === 'b' ? ['b'] : []);
  });
}

it('ignores a stale row without an id', async () => {
  const plain = (...names: string[]): LyraAudioPlayerItem[] => names.map((title) => ({ src: clip(), title }));
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player preload="none" .items=${plain('a', 'b')}></lr-audio-player>`);
  el.addEventListener('click', () => { el.items = plain('x', 'a', 'b'); }, { capture: true, once: true });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(el.activeIndex).to.equal(0);
});

it('ignores a stale row whose id named two tracks', async () => {
  const [a, b, c] = tracks('a', 'x', 'x');
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player preload="none" .items=${[a!, b!, c!]}></lr-audio-player>`);
  el.addEventListener('click', () => { el.items = [a!, c!]; }, { capture: true, once: true });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(el.activeIndex).to.equal(0);
});

it('clears a playback error together with its source', async () => {
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${clip()}></lr-audio-player>`);
  el.getAudioElement()!.play = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  await el.toggle();
  await el.updateComplete;
  expect(el.matches(':state(error)')).to.equal(true);
  el.src = '';
  await el.updateComplete;
  expect(el.matches(':state(error)')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
});

it('follows a corrected playlist duration until the audio reports its own', async () => {
  const src = clip();
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player preload="none" .items=${[{ src, title: 'a', duration: 10 }]}></lr-audio-player>`);
  expect(el.duration).to.equal(10);
  el.items = [{ src, title: 'a', duration: 100 }];
  await el.updateComplete;
  expect(el.duration).to.equal(100);
  expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="seek"]')!.max).to.equal('100');
  el.preload = 'metadata';
  await el.updateComplete;
  el.getAudioElement()!.load();
  await waitUntil(() => el.duration < 10, 'metadata', { timeout: 5000 });
  el.items = [{ src, title: 'a', duration: 50 }];
  await el.updateComplete;
  expect(el.duration).to.be.lessThan(10);
});
