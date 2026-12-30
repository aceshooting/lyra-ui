import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { wav } from '../../../../test/wav-fixture.js';
import '../../lr-audio-waveform.js';
import type { LyraAudioWaveform } from '../../lr-audio-waveform.js';

const urls: string[] = [];
const clip = (seconds: number): string => {
  const url = URL.createObjectURL(wav(seconds));
  urls.push(url);
  return url;
};
afterEach(() => {
  while (urls.length > 0) URL.revokeObjectURL(urls.pop()!);
});
const media = (el: LyraAudioWaveform): HTMLAudioElement => el.shadowRoot!.querySelector('audio')!;
const near = (value: number, seconds: number): boolean => Math.abs(value - seconds) < 0.05;

async function loaded(seconds: number): Promise<LyraAudioWaveform> {
  const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform src=${clip(seconds)}></lr-audio-waveform>`);
  await waitUntil(() => el.duration > 0, 'metadata', { timeout: 5000 });
  return el;
}

for (const write of ['currentTime', 'seek'] as const) {
  it(`applies ${write} to the clip set just before it, also past the end of the old one`, async () => {
    const el = await loaded(1);
    const old = media(el);
    el.src = clip(4);
    if (write === 'seek') el.seek(3);
    else el.currentTime = 3;
    expect(old.currentTime, 'the old clip does not move').to.equal(0);
    expect(el.currentTime).to.equal(3);
    await el.updateComplete;
    expect(media(el) === old).to.equal(false);
    await waitUntil(() => el.duration > 2 && near(media(el).currentTime, 3), 'the new clip starts at 3 s', { timeout: 5000 });
    expect(near(el.currentTime, 3)).to.equal(true);
  });
}

it('keeps the position in new local data when the ignored src is cleared after it', async () => {
  const el = await loaded(1);
  el.data = wav(4);
  el.currentTime = 3;
  el.src = '';
  await waitUntil(() => el.duration > 2 && near(media(el).currentTime, 3), 'the recording starts at 3 s', { timeout: 5000 });
});

for (const start of ['play', 'toggle'] as const) for (const playing of [false, true]) {
  it(`${start}() starts the clip set just before it, not the ${playing ? 'playing' : 'paused'} one it replaces`, async () => {
    const el = await loaded(20);
    const old = media(el);
    if (playing) {
      // Playback needs a user gesture.
      await sendKeys({ press: 'a' });
      old.muted = true;
      await old.play();
    }
    expect(el.paused).to.equal(!playing);
    const src = clip(4);
    const started: string[] = [];
    const native = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      started.push(this === old ? 'old' : this.getAttribute('src')!);
      return Promise.resolve();
    };
    try {
      el.src = src;
      void el[start]();
      await el.updateComplete;
    } finally {
      HTMLMediaElement.prototype.play = native;
    }
    expect(started).to.deep.equal([src]);
    await waitUntil(() => old.paused, 'the replaced clip is silent');
  });
}

it('starts the first recording and resumes owned playback after external media in the same gesture', async () => {
  const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
  const native = HTMLMediaElement.prototype.play;
  const started: boolean[] = [];
  try {
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      started.push(this === media(el) && this.src.startsWith('blob:'));
      return Promise.resolve();
    };
    el.data = wav(4);
    void el.play();
    expect(started).to.deep.equal([true]);
    el.media = document.createElement('audio');
    await el.updateComplete;
    el.media = null;
    el.toggle();
    expect(started).to.deep.equal([true, true]);
  } finally {
    HTMLMediaElement.prototype.play = native;
  }
});

for (const initial of ['empty', 'loaded']) {
  it(`drops a waiting position when another clip replaces its source on a previously ${initial} waveform`, async () => {
    const el = initial === 'loaded' ? await loaded(1) : await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
    el.src = clip(4);
    el.currentTime = 3;
    el.src = clip(5);
    await waitUntil(() => el.duration > 4, 'metadata', { timeout: 5000 });
    expect([el.currentTime, media(el).currentTime]).to.deep.equal([0, 0]);
  });
}

it('uses a position written before any source only for the first recording', async () => {
  const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
  el.currentTime = 3;
  el.src = clip(4);
  await waitUntil(() => el.duration > 2 && near(media(el).currentTime, 3), 'first position', { timeout: 5000 });
  el.src = clip(5);
  await waitUntil(() => el.duration > 4.5, 'replacement metadata', { timeout: 5000 });
  expect([el.currentTime, media(el).currentTime]).to.deep.equal([0, 0]);
});

it('reads a controlled position the same in either order of currentTime and duration', async () => {
  for (const order of [['currentTime', 'duration'], ['duration', 'currentTime']] as const) {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform duration="10" current-time="10"></lr-audio-waveform>`);
    for (const name of order) el[name] = name === 'duration' ? 100 : 50;
    await el.updateComplete;
    expect(el.currentTime, order.join()).to.equal(50);
    expect(el.shadowRoot!.querySelector('[part="seek"]')!.getAttribute('aria-valuenow'), order.join()).to.equal('50');

    el.duration = 20;
    await el.updateComplete;
    el.duration = 100;
    await el.updateComplete;
    expect(el.currentTime, 'a position that was clamped stays clamped').to.equal(20);
    el.duration = 20;
    await el.updateComplete;
    el.currentTime = 80;
    await el.updateComplete;
    el.duration = 100;
    expect(el.currentTime, 'also when the write changed nothing visible').to.equal(20);
  }
});

it('keeps a seek of a new clip when its request listener starts playback', async () => {
  const el = await loaded(1);
  await sendKeys({ press: 'a' });
  el.src = clip(4);
  let playback: Promise<void> | undefined;
  el.addEventListener('lr-seek-request', () => { playback = el.play(); }, { once: true });
  el.seek(3);
  const requestedTime = el.currentTime;
  try {
    expect(playback !== undefined).to.equal(true);
    // Metadata can arrive before the native play promise settles. Pausing then aborts it.
    await playback;
    expect(near(requestedTime, 3)).to.equal(true);
    await waitUntil(() => el.duration > 2 && el.currentTime >= 2.9, 'the new clip starts at 3 s', { timeout: 5000 });
  } finally {
    el.pause();
  }
});
