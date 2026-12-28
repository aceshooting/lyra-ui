import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import type { LyraVideoPlaylist, LyraVideoPlaylistItem } from '../../lr-video-playlist.js';

const rows = (el: LyraVideoPlaylist): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="playlist-item"]')];
const native = (video: LyraVideo): HTMLVideoElement => video.getVideoElement()!;

async function playlist(titles: readonly string[] = ['A', 'B']): Promise<{ el: LyraVideoPlaylist; videos: LyraVideo[] }> {
  const el = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist>${titles.map(title => html`<lr-video title=${title}></lr-video>`)}</lr-video-playlist>`);
  await settle(el);
  return { el, videos: [...el.querySelectorAll('lr-video')] };
}
async function settle(el: LyraVideoPlaylist): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}
function stubVolume(video: LyraVideo, volume: number): void {
  Object.defineProperty(native(video), 'volume', { configurable: true, value: volume, writable: true });
}

describe('lr-video-playlist boundaries', () => {
  it('carries the volume over at the switch and leaves it alone when metadata loads', async () => {
    const { el, videos: [a, b] } = await playlist();
    stubVolume(a!, 0.4);
    stubVolume(b!, 1);
    el.goTo(1);
    await settle(el);
    expect(native(b!).volume, 'the switch carries the volume over').to.equal(0.4);
    native(a!).volume = 0.9;
    a!.dispatchEvent(new Event('loadedmetadata'));
    expect(native(a!).volume, 'an inactive video keeps its own volume').to.equal(0.9);
    native(b!).volume = 0.7;
    b!.dispatchEvent(new Event('loadedmetadata'));
    expect(native(b!).volume, 'the current video keeps what the viewer chose since').to.equal(0.7);
  });

  it('promotes the next video paused when the current one leaves before it ever played', async () => {
    const { el, videos: [a, b] } = await playlist();
    let played = 0;
    Object.defineProperty(native(b!), 'play', { configurable: true, value: () => { played++; return Promise.resolve(); } });
    a!.remove();
    await settle(el);
    expect(rows(el).map(row => row.getAttribute('aria-current'))).to.deep.equal(['true']);
    expect([b!.hidden, played]).to.deep.equal([false, 0]);
  });

  it('leaves focus alone when the playlist is removed right after a focused switch', async () => {
    const { el, videos: [a] } = await playlist();
    await focusByKeyboard(a!);
    expect(a!.matches(':focus-within')).to.equal(true);
    el.goTo(1);
    el.remove();
    await el.updateComplete;
    await aTimeout(0);
    expect(el.contains(document.activeElement)).to.equal(false);
    expect(document.activeElement === document.body).to.equal(true);
  });

  it('keeps an arrow key to the browser when every video became unavailable in the same task', async () => {
    const { el, videos } = await playlist();
    const row = rows(el)[0]!;
    await focusByKeyboard(row);
    expect(row.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, composed: true, cancelable: true }))).to.equal(true);
    for (const video of videos) video.inert = true;
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
    row.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    for (const video of videos) video.inert = false;
    await settle(el);
  });

  it('names a video with an unusable title by its position', async () => {
    const { el, videos: [, b] } = await playlist();
    Object.assign(b!, { title: 7 });
    el.requestUpdate();
    await settle(el);
    expect(rows(el)[1]!.textContent).to.contain('2');
    expect(rows(el)[1]!.textContent).to.not.contain('7');
  });

  it('renders no seeded rows from an items list whose length cannot be read', async () => {
    const el = document.createElement('lr-video-playlist') as LyraVideoPlaylist;
    const items = [{ title: 'Hidden', src: 'https://example.test/a.mp4' }];
    el.items = new Proxy(items, {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === 'length') throw new Error('unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }) as readonly LyraVideoPlaylistItem[];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(rows(el).length).to.equal(0);
    } finally {
      el.remove();
    }
  });

  it('normalizes invalid controls synchronously before forwarding to child videos', async () => {
    const el = await fixture<LyraVideoPlaylist>(
      html`<lr-video-playlist controls="bogus" repeat="bogus"><lr-video title="A"></lr-video></lr-video-playlist>`,
    );
    const child = el.querySelector<LyraVideo>('lr-video')!;
    expect(el.controls).to.equal('full');
    expect(el.repeat).to.equal('none');
    expect(el.getAttribute('controls')).to.equal('full');
    expect(child.controls).to.equal('full');
  });

  it('paints forced-colors hover and active outlines on non-current playlist items', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const { el } = await playlist(['First', 'Second']);
      const second = rows(el)[1]!;
      expect(getComputedStyle(second).outlineStyle).to.equal('none');
      await hoverUntilMatched(second, 'non-current row hovered');
      await waitUntil(() => getComputedStyle(second).outlineStyle === 'solid', 'non-current row gains forced-colors hover outline');
      await sendMouse({ type: 'down' });
      await waitUntil(() => second.matches(':active') && getComputedStyle(second).outlineStyle === 'double', 'non-current row gains forced-colors active outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('defers focus until initial render and safely handles actions before connection', async () => {
    const detached = document.createElement('lr-video-playlist') as LyraVideoPlaylist;
    detached.click();
    detached.blur();

    const first = document.createElement('lr-video') as LyraVideo;
    first.title = 'Queued First';
    detached.append(first);
    document.body.append(detached);
    try {
      detached.focus();
      await settle(detached);
      expect(detached.shadowRoot!.activeElement === rows(detached)[0]).to.equal(true);
    } finally {
      detached.remove();
    }
  });

  it('falls back to the current or first enabled row when the navigation cursor row becomes disabled before reconcile', async () => {
    const { el, videos: [, second, third, fourth] } = await playlist(['First', 'Second', 'Third', 'Fourth']);
    second!.inert = true;
    await settle(el);
    el.goTo(2);
    await settle(el);
    const [firstRow, , thirdRow, fourthRow] = rows(el);
    await focusByKeyboard(fourthRow!);
    expect(el.shadowRoot!.activeElement === fourthRow).to.equal(true);
    fourthRow!.blur();

    fourth!.inert = true;
    el.requestUpdate();
    await el.updateComplete;
    expect(rows(el)[3]!.disabled).to.equal(true);
    el.focus();
    expect(el.shadowRoot!.activeElement === thirdRow).to.equal(true);

    // If the current row also disables before reconcile, focus falls back to the first enabled row.
    third!.inert = true;
    el.requestUpdate();
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === firstRow).to.equal(true);
    await settle(el);
  });

  it('clears a superseded pending autoplay once an unrendered incoming video finishes mounting', async () => {
    const { el, videos: [first] } = await playlist(['Playing']);
    let secondPlays = 0;
    Object.defineProperty(native(first!), 'paused', { configurable: true, get: () => false });

    const second = document.createElement('lr-video') as LyraVideo;
    second.title = 'Pending';
    el.append(second);
    el.goTo(1);

    Object.defineProperty(native(first!), 'paused', { configurable: true, get: () => true });
    el.goTo(0);
    el.goTo(1);
    await second.updateComplete;
    Object.defineProperty(native(second), 'play', {
      configurable: true,
      value: () => { secondPlays += 1; return Promise.resolve(); },
    });
    await settle(el);
    expect(rows(el)[1]?.getAttribute('aria-current')).to.equal('true');
    expect(secondPlays).to.equal(0);
  });

  it('tolerates re-entrant reconciliation while releasing a reparented video', async () => {
    const { el, videos: [first, second] } = await playlist(['Moved', 'Healthy']);
    const host = document.createElement('div');
    document.body.append(host);
    const originalLoad = first!.load.bind(first);
    let reentered = 0;
    first!.load = () => {
      if (reentered === 0) {
        reentered += 1;
        el.goTo(0);
      }
      originalLoad();
    };
    try {
      host.append(first!);
      el.goTo(0);
      await settle(el);
      expect(reentered).to.equal(1);
      expect(rows(el).length).to.equal(1);
      expect(second!.hidden).to.equal(false);
    } finally {
      first!.load = originalLoad;
      host.remove();
    }
  });

  it('handles reconnect followed immediately by disconnect before listeners rebind', async () => {
    const { el } = await playlist(['One', 'Two']);
    const parent = el.parentElement!;
    el.remove();
    await aTimeout(0);
    parent.append(el);
    el.remove();
    await aTimeout(0);
    expect(el.isConnected).to.equal(false);
  });
});

it('keeps the mute, speed and caption choices of the viewer when metadata loads later', async () => {
  const { el, videos: [a, b] } = await playlist();
  const tracks = () => ['en', 'fr'].map(language => Object.assign(new EventTarget(), { kind: 'captions', label: language, language, mode: 'disabled', activeCues: null }));
  const load = async (list: ReturnType<typeof tracks>) => {
    Object.defineProperty(native(b!), 'textTracks', { configurable: true, value: { ...list, length: list.length } });
    native(b!).dispatchEvent(new Event('loadedmetadata'));
    await b!.updateComplete;
    return list.map(track => track.mode);
  };
  const first = tracks();
  first[0]!.mode = 'hidden';
  Object.defineProperty(native(a!), 'textTracks', { configurable: true, value: { ...first, length: first.length } });
  b!.controls = 'full';
  el.controls = 'full';
  el.goTo(1);
  await settle(el);
  b!.toggleMute();
  b!.setPlaybackRate(1.5);
  expect(await load(tracks()), 'the caption language carries over').to.deep.equal(['hidden', 'disabled']);
  expect([native(b!).muted, b!.muted, native(b!).playbackRate]).to.deep.equal([true, true, 1.5]);

  const captions = b!.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
  captions.value = '1';
  captions.dispatchEvent(new Event('change'));
  expect(await load(tracks()), 'the language chosen since').to.deep.equal(['disabled', 'hidden']);
});
