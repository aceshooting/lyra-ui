import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { wav } from '../../../../test/wav-fixture.js';
import '../../lr-audio-player.js';
import type { LyraAudioPlayer } from '../../lr-audio-player.js';

const urls: string[] = [];
const clip = (seconds: number): string => {
  const url = URL.createObjectURL(wav(seconds));
  urls.push(url);
  return url;
};

afterEach(() => {
  while (urls.length > 0) URL.revokeObjectURL(urls.pop()!);
});

/** Records which source every `play()` and `load()` acts on, without starting real playback. */
function record(audio: HTMLAudioElement): string[] {
  const calls: string[] = [];
  const load = audio.load.bind(audio);
  audio.play = () => {
    calls.push(`play ${audio.src}`);
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  audio.load = () => {
    calls.push(`load ${audio.src}`);
    load();
  };
  return calls;
}

async function loaded(seconds = 1): Promise<LyraAudioPlayer> {
  const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player src=${clip(seconds)}></lr-audio-player>`);
  await waitUntil(() => el.duration > 0, 'metadata', { timeout: 5000 });
  return el;
}

describe('<lr-audio-player> source changes', () => {
  it('plays the new source when play() follows a src or activeIndex write in the same task', async () => {
    const el = await loaded();
    const calls = record(el.getAudioElement()!);
    const next = clip(2);
    el.src = next;
    await el.play();
    expect(calls).to.deep.equal([`play ${next}`]);
    await el.updateComplete;
    expect(el.playing).to.equal(true);

    const tracks = [clip(1), clip(2)];
    el.items = tracks.map((src, index) => ({ src, title: `Track ${index}` }));
    await el.updateComplete;
    calls.length = 0;
    el.activeIndex = 1;
    await el.play();
    expect(calls).to.deep.equal([`play ${tracks[1]}`]);
    await el.updateComplete;
    expect(el.playing).to.equal(true);
  });

  it('ignores play() from an lr-render-error listener of the update that refused the source', async () => {
    const el = await loaded();
    const calls = record(el.getAudioElement()!);
    let errors = 0;
    el.addEventListener('lr-render-error', () => {
      errors += 1;
      void el.play();
    });
    el.src = 'javascript:alert(1)';
    await el.play();
    await el.updateComplete;
    expect(errors).to.equal(1);
    expect(calls.filter((call) => call.startsWith('play'))).to.deep.equal([]);
  });

  for (const write of ['currentTime', 'seek()'] as const) {
    it(`keeps a ${write} written after a source change for the new source, whatever the old length`, async () => {
      const el = await loaded(1);
      const audio = el.getAudioElement()!;
      const move = (seconds: number): void => {
        if (write === 'seek()') el.seek(seconds);
        else el.currentTime = seconds;
      };
      el.src = clip(4);
      move(3);
      expect(el.currentTime).to.equal(3);
      expect(audio.currentTime, 'the outgoing audio is not moved').to.equal(0);
      await el.updateComplete;
      await waitUntil(() => Math.abs(audio.currentTime - 3) < 0.05, 'resumes in the new source', { timeout: 5000 });
      expect(el.currentTime).to.be.closeTo(3, 0.05);

      // The same position is kept too, although the property value does not change.
      el.src = clip(5);
      move(3);
      await el.updateComplete;
      await waitUntil(() => el.duration > 4.5 && Math.abs(audio.currentTime - 3) < 0.05, 'same position', { timeout: 5000 });

      // Without a write the next source starts at the beginning.
      el.src = clip(4);
      await el.updateComplete;
      expect(el.currentTime).to.equal(0);
    });
  }

  it('loads the source again when play is pressed after a load failure', async () => {
    const el = await loaded(2);
    const audio = el.getAudioElement()!;
    el.currentTime = 1;
    const calls = record(audio);
    audio.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!;
    expect(button.disabled).to.equal(false);
    button.click();
    await el.updateComplete;
    expect(calls).to.deep.equal([`load ${el.src}`, `play ${el.src}`]);
    expect(el.playing).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    await waitUntil(() => Math.abs(audio.currentTime - 1) < 0.05, 'keeps the position', { timeout: 5000 });
  });

  it('reports a repeated load failure once, as load-failed', async () => {
    const el = await loaded();
    const audio = el.getAudioElement()!;
    audio.dispatchEvent(new Event('error'));
    const codes: string[] = [];
    el.addEventListener('lr-render-error', (event) => codes.push(event.detail.code));
    audio.load = () => {};
    audio.play = () => {
      audio.dispatchEvent(new Event('error'));
      return Promise.reject(new DOMException('no source', 'NotSupportedError'));
    };
    await el.play();
    expect(codes).to.deep.equal(['load-failed']);
  });

  it('reports a load that fails while play() waits once, also when play() is rejected first', async () => {
    const el = await loaded();
    const audio = el.getAudioElement()!;
    const codes: string[] = [];
    el.addEventListener('lr-render-error', (event) => codes.push(event.detail.code));
    audio.play = () => Promise.reject(new DOMException('no source', 'NotSupportedError'));
    await el.play();
    // Some browsers fire the event before they reject, others after.
    audio.dispatchEvent(new Event('error'));
    expect(codes).to.deep.equal(['load-failed']);
  });

  it('clears a load failure when the application loads the source again by itself', async () => {
    const el = await loaded();
    const audio = el.getAudioElement()!;
    audio.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    audio.load();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') === null, 'the error goes', { timeout: 5000 });
  });

  it('keeps the chosen speed when the source is cleared, replaced or loaded again', async () => {
    const el = await loaded();
    const audio = el.getAudioElement()!;
    el.playbackRate = 1.5;
    await el.updateComplete;
    await aTimeout(50);
    const rates: number[] = [];
    el.addEventListener('lr-rate-change', (event) => rates.push(event.detail.rate));
    el.src = '';
    await el.updateComplete;
    await aTimeout(50);
    expect(el.playbackRate).to.equal(1.5);
    el.src = clip(2);
    await waitUntil(() => el.duration > 1.5, 'the next track', { timeout: 5000 });
    expect(audio.playbackRate).to.equal(1.5);
    record(audio);
    audio.dispatchEvent(new Event('error'));
    await el.play();
    await aTimeout(50);
    expect([el.playbackRate, audio.playbackRate]).to.deep.equal([1.5, 1.5]);
    expect(rates).to.deep.equal([]);
  });

  it('reports the end of playback once when the source is cleared or replaced', async () => {
    const el = await loaded();
    record(el.getAudioElement()!);
    let pauses = 0;
    el.addEventListener('lr-pause', () => { pauses += 1; });
    for (const next of ['', clip(2), clip(1)]) {
      await el.play();
      const before = pauses;
      const playing = el.playing;
      el.src = next;
      await el.updateComplete;
      await aTimeout(50);
      expect(pauses - before, `pauses for ${next || 'no source'}`).to.equal(playing ? 1 : 0);
      expect(el.playing).to.equal(false);
    }
    expect(pauses).to.equal(2);
  });

  it('sends no lr-pause when a playlist continues with its next track', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player
      .items=${[{ src: clip(1), title: 'One' }, { src: clip(1), title: 'Two' }]}></lr-audio-player>`);
    record(el.getAudioElement()!);
    let pauses = 0;
    el.addEventListener('lr-pause', () => { pauses += 1; });
    await el.play();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
    await el.updateComplete;
    expect([el.activeIndex, el.playing, pauses]).to.deep.equal([1, true, 0]);
  });

  it('renders playlist rows again for their own inputs, not for playback progress', async () => {
    const el = await fixture<LyraAudioPlayer>(html`<lr-audio-player
      .items=${[{ src: clip(1), title: 'One' }, { src: clip(1), title: '' }]}></lr-audio-player>`);
    let titles = 0;
    const seam = el as unknown as { resolveItemTitle(item: unknown, index: number): string };
    const original = seam.resolveItemTitle.bind(el);
    seam.resolveItemTitle = (item, index) => {
      if (index === 1) titles += 1;
      return original(item, index);
    };
    el.getAudioElement()!.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    expect(titles).to.equal(0);
    el.strings = { audioPlayerUntitledTrack: 'Piste {position}' };
    await el.updateComplete;
    const rows = (): (string | undefined)[] =>
      [...el.shadowRoot!.querySelectorAll('[part="playlist-title"]')].map((row) => row.textContent?.trim());
    expect(rows()).to.deep.equal(['One', 'Piste 2']);
    el.activeIndex = 1;
    await el.updateComplete;
    const current = [...el.shadowRoot!.querySelectorAll('[part="playlist-item"]')].map((row) => row.getAttribute('aria-current'));
    expect(current).to.deep.equal([null, 'true']);
  });
});
