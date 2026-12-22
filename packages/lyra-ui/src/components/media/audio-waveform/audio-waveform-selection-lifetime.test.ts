import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { wav } from '../../../../test/wav-fixture.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraAudioWaveform } from '../../lr-audio-waveform.js';
import '../../lr-audio-waveform.js';

const part = (player: LyraAudioWaveform, name: string) =>
  player.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function playerWithTrim() {
  const player = await fixture<LyraAudioWaveform>(html`
    <lr-audio-waveform trim trim-start="0.5" trim-end="1.5" style="inline-size:400px" .data=${wav()}></lr-audio-waveform>
  `);
  await waitUntil(() => player.duration === 2, 'clip metadata available', { timeout: 5000 });
  return player;
}

for (const change of ['replace clip', 'turn off trim'] as const) {
  it(`ends the current handle gesture when the application chooses to ${change}`, async () => {
    const player = await playerWithTrim();
    const changes: number[] = [];
    player.addEventListener('lr-trim-change', event => { changes.push(event.detail.end); });
    const end = part(player, 'trim-end');
    if (change === 'turn off trim') {
      // The window continues delivering pointer events when the browser declines capture.
      end.setPointerCapture = () => { throw new DOMException('Pointer capture unavailable', 'NotSupportedError'); };
    }
    const handle = end.getBoundingClientRect();
    const track = part(player, 'track').getBoundingClientRect();
    const y = Math.round(handle.top + handle.height / 2);
    await sendMouse({ type: 'move', position: [Math.round(handle.left + handle.width / 2), y] });
    await sendMouse({ type: 'down' });
    try {
      await sendMouse({ type: 'move', position: [Math.round(track.left + track.width / 2), y] });
      await waitUntil(() => player.trimRange.end < 1.25);
      if (change === 'replace clip') {
        player.data = wav(4);
        player.trimStart = 2;
        player.trimEnd = 3;
        await waitUntil(() => player.duration === 4, 'replacement clip metadata available', { timeout: 5000 });
      } else {
        player.trim = false;
      }
      await player.updateComplete;
      await sendMouse({ type: 'move', position: [Math.round(track.left + track.width * 0.8), y] });
      await sendMouse({ type: 'up' });
      expect(changes).to.deep.equal([]);
      expect(player.trimRange).to.deep.equal(change === 'replace clip' ? { start: 2, end: 3 } : { start: 0.5, end: 1.5 });
    } finally {
      await resetMouse();
    }
  });
}

it('pages the playhead with focused native keys and exposes the updated time to assistive technology', async () => {
  const player = await playerWithTrim();
  player.trim = false;
  await player.updateComplete;
  const seek = part(player, 'seek');
  await focusByKeyboard(seek);
  await sendKeys({ press: 'PageUp' });
  await waitUntil(() => seek.getAttribute('aria-valuenow') === '0.2');
  await waitUntil(() => !player.shadowRoot!.querySelector('audio')!.seeking);
  await sendKeys({ press: 'PageDown' });
  await waitUntil(() => seek.getAttribute('aria-valuenow') === '0');
  expect(player.currentTime).to.equal(0);
});

it('continues scrubbing the playhead when the application removes the trim handles', async () => {
  const player = await playerWithTrim();
  const track = part(player, 'track').getBoundingClientRect();
  const position = (fraction: number): [number, number] => [
    Math.round(track.left + track.width * fraction), Math.round(track.top + track.height / 2),
  ];
  await sendMouse({ type: 'move', position: position(0.5) });
  await sendMouse({ type: 'down' });
  try {
    await waitUntil(() => Math.abs(player.currentTime - 1) < 0.05);
    player.trim = false;
    await player.updateComplete;
    await sendMouse({ type: 'move', position: position(0.85) });
    await waitUntil(() => Math.abs(player.currentTime - 1.7) < 0.05, 'active seek stopped when the trim controls disappeared');
  } finally {
    await resetMouse();
  }
});
