import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { sinkTexts } from '../../test/announcements.js';
import { wav } from '../../test/wav-fixture.js';
import '../components/lr-audio-player.js';
import '../components/lr-audio-waveform.js';
import '../components/lr-av-player.js';
import '../components/lr-video.js';

type Player = HTMLElement & { src: string; strings: object; updateComplete: Promise<boolean>; toggle(): unknown; play(): Promise<void> };

// Playable clips, so that no failure of their own is announced.
const SRC = URL.createObjectURL(wav(1));
const NEXT = URL.createObjectURL(wav(0.5));
after(() => { for (const url of [SRC, NEXT]) URL.revokeObjectURL(url); });
const native = (el: Player): HTMLMediaElement => el.shadowRoot!.querySelector<HTMLMediaElement>('audio, video')!;
const load = (el: Player): void => { native(el).dispatchEvent(new Event('error')); };
const refuse = (el: Player): void => {
  native(el).play = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
  void el.toggle();
};
const unsafe = (el: Player): void => { el.src = 'javascript:bad'; };

const audio = html`<lr-audio-player preload="none" src=${SRC}></lr-audio-player>`;
const av = html`<lr-av-player kind="audio" preload="none" src=${SRC}></lr-av-player>`;
const failures: [string, TemplateResult, (el: Player) => void][] = [
  ['lr-audio-player: a refused URL', audio, unsafe],
  ['lr-audio-player: a failed load', audio, load],
  ['lr-audio-player: a refused start', audio, refuse],
  ['lr-av-player: a refused URL', av, unsafe],
  ['lr-av-player: a failed load', av, load],
  ['lr-av-player: a refused start', av, refuse],
  ['lr-video: a refused start', html`<lr-video preload="none" src=${SRC}></lr-video>`, refuse],
  ['lr-audio-waveform: a refused URL', html`<lr-audio-waveform label="Clip" preload="none" src=${SRC}></lr-audio-waveform>`, unsafe],
];

for (const [name, template, fail] of failures) for (const answer of ['nothing', 'another source', 'a retry', 'a removed player'] as const) {
  // A refused URL cannot be retried.
  if (answer === 'a retry' && fail === unsafe) continue;
  it(`${name} answered with ${answer} is ${answer === 'nothing' ? 'announced after its event' : 'not announced'}`, async () => {
    const el = await fixture<Player>(template);
    await el.updateComplete;
    const message = `${name}, ${answer}`;
    el.strings = { audioPlayerErrorLoad: message, audioPlayerErrorPlayback: message, avPlayerFailedToLoad: message };
    await el.updateComplete;
    const announced = (): boolean => sinkTexts('assertive').includes(message);
    let before: boolean | undefined;
    el.addEventListener('lr-render-error', () => {
      before = announced();
      if (answer === 'another source') el.src = NEXT;
      else if (answer === 'a retry') {
        native(el).play = () => Promise.resolve();
        void el.play();
      } else if (answer === 'a removed player') el.remove();
    }, { once: true });
    const reported = oneEvent(el, 'lr-render-error');
    fail(el);
    await reported;
    expect(before).to.equal(false);
    if (answer === 'nothing') await waitUntil(announced, 'the failure is announced');
    else {
      await el.updateComplete;
      await aTimeout(20);
      expect(announced()).to.equal(false);
    }
  });
}
