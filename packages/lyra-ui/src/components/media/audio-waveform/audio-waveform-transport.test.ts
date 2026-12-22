import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { wav } from '../../../../test/wav-fixture.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraAudioWaveform } from '../../lr-audio-waveform.js';
import '../../lr-audio-waveform.js';

const part = (player: LyraAudioWaveform, name: string) =>
  player.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function loadedPlayer(): Promise<LyraAudioWaveform> {
  const player = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform
    style="inline-size: 400px" trim trim-start="0.5" trim-end="1.5" .data=${wav()}></lr-audio-waveform>`);
  await waitUntil(() => player.duration > 0, 'clip metadata available', { timeout: 5000 });
  await player.updateComplete;
  return player;
}

it('restarts the selected range on native end and delegates whole-clip loops to the audio element', async () => {
  const player = await loadedPlayer();
  const audio = player.shadowRoot!.querySelector('audio')!;
  const restarts: number[] = [];
  audio.play = () => {
    restarts.push(player.currentTime);
    return Promise.resolve();
  };
  player.loop = true;
  await player.updateComplete;
  expect(audio.loop).to.equal(false);
  player.currentTime = 1.5;
  const restarted = oneEvent(player, 'lr-time-change');
  audio.dispatchEvent(new Event('ended'));
  expect((await restarted).detail.currentTime).to.be.closeTo(0.5, 0.02);
  expect(restarts).to.have.length(1);
  expect(restarts[0]).to.be.closeTo(0.5, 0.02);

  player.trim = false;
  await player.updateComplete;
  expect(audio.loop).to.equal(true);
  player.currentTime = 1.25;
  const wholeClip = oneEvent(player, 'lr-time-change');
  audio.dispatchEvent(new Event('ended'));
  expect((await wholeClip).detail.currentTime).to.be.closeTo(1.25, 0.02);
  expect(restarts).to.have.length(1);
});

it('limits decoding of a long recording while leaving playback available, then decodes a shorter clip', async () => {
  const player = await loadedPlayer();
  const audio = player.shadowRoot!.querySelector('audio')!;
  Object.defineProperty(audio, 'duration', { configurable: true, value: 3600 });
  audio.dispatchEvent(new Event('durationchange'));
  const failure = oneEvent(player, 'lr-render-error');
  player.decode = true;
  expect((await failure).detail.source).to.equal('waveform');
  await player.updateComplete;
  expect(part(player, 'waveform-status').textContent?.trim()).to.equal('The waveform could not be loaded.');
  expect(player.duration).to.equal(3600);
  expect(part(player, 'play-button').hasAttribute('disabled')).to.equal(false);
  Reflect.deleteProperty(audio, 'duration');

  const recovered = oneEvent(player, 'lr-peaks-load');
  player.data = wav(0.5);
  const { duration, peaks } = (await recovered).detail;
  expect(duration).to.be.closeTo(0.5, 0.02);
  expect(peaks.length).to.be.greaterThan(0);
  await player.updateComplete;
  expect(player.shadowRoot!.querySelector('[part~="waveform-status"]') === null).to.equal(true);
  expect(part(player, 'waveform') instanceof HTMLCanvasElement).to.equal(true);
});

it('restores a dragged selection on disable and lets the reader edit it again after re-enabling', async () => {
  const player = await loadedPlayer();
  const end = part(player, 'trim-end');
  const handle = end.getBoundingClientRect();
  const track = part(player, 'track').getBoundingClientRect();
  const changes: number[] = [];
  player.addEventListener('lr-trim-change', event => { changes.push(event.detail.end); });
  await sendMouse({ type: 'move', position: [Math.round(handle.left + handle.width / 2), Math.round(handle.top + handle.height / 2)] });
  await sendMouse({ type: 'down' });
  try {
    await sendMouse({ type: 'move', position: [Math.round(track.left + track.width / 2), Math.round(handle.top + handle.height / 2)] });
    await waitUntil(() => player.trimRange.end < 1.25, 'temporary endpoint followed the pointer');
    player.disabled = true;
    await player.updateComplete;
    expect(player.trimRange).to.deep.equal({ start: 0.5, end: 1.5 });
    expect(end.getAttribute('aria-disabled')).to.equal('true');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
  expect(changes).to.deep.equal([]);
  player.disabled = false;
  await player.updateComplete;
  await focusByKeyboard(end);
  await sendKeys({ press: 'Home' });
  expect(player.trimRange.end).to.be.closeTo(0.6, 0.001);
  await sendKeys({ press: 'End' });
  expect(player.trimRange.end).to.be.closeTo(2, 0.02);
  expect(changes).to.have.length(2);
  expect(changes[0]).to.be.closeTo(0.6, 0.001);
  expect(changes[1]).to.be.closeTo(2, 0.02);
});

it('decodes at a supported sample rate when the native context refuses the low rate', async () => {
  const player = await loadedPlayer();
  const native = window.OfflineAudioContext;
  const descriptor = Object.getOwnPropertyDescriptor(window, 'OfflineAudioContext');
  const nativeContext = native ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const rates: number[] = [];
  const fallbackContext = new Proxy(nativeContext, {
    construct(target, args: [number, number, number]) {
      const rate = args[2];
      rates.push(rate);
      if (rate < 22050) throw new DOMException('Unsupported sample rate', 'NotSupportedError');
      return Reflect.construct(target, args);
    },
  });
  try {
    Object.defineProperty(window, 'OfflineAudioContext', { configurable: true, value: fallbackContext });
    const ready = oneEvent(player, 'lr-peaks-load');
    player.decode = true;
    const { peaks, duration } = (await ready).detail;
    expect(rates).to.deep.equal([8000, 22050]);
    expect(duration).to.be.closeTo(2, 0.02);
    expect(Math.max(...peaks)).to.equal(1);
    expect(peaks[0]).to.be.lessThan(peaks[peaks.length - 1]);
    await player.updateComplete;
    expect(part(player, 'waveform') instanceof HTMLCanvasElement).to.equal(true);
  } finally {
    if (descriptor) Object.defineProperty(window, 'OfflineAudioContext', descriptor);
    else Reflect.deleteProperty(window, 'OfflineAudioContext');
  }
});
