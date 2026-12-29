import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraAudioWaveform } from './audio-waveform.class.js';
import { wav } from '../../../../test/wav-fixture.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-audio-waveform.js';

const PEAKS = Object.freeze(Array.from({ length: 64 }, (_, index) => (index % 8) / 8));

function part<T extends HTMLElement = HTMLElement>(el: LyraAudioWaveform, name: string): T | null {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
}
function media(el: LyraAudioWaveform): HTMLAudioElement {
  return el.shadowRoot!.querySelector('audio')!;
}
async function loaded(el: LyraAudioWaveform): Promise<void> {
  await waitUntil(() => el.duration > 0, 'the clip never reported a duration', { timeout: 5000 });
  await el.updateComplete;
}
async function mountLoaded(template = html`<lr-audio-waveform style="inline-size: 400px" .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`): Promise<LyraAudioWaveform> {
  const el = await fixture<LyraAudioWaveform>(template);
  await loaded(el);
  return el;
}
/** Replaces native playback on one element with a deterministic, gesture-free double. */
function stubPlayback(audio: HTMLAudioElement): { plays: () => number; pauses: () => number } {
  let plays = 0, pauses = 0, paused = true;
  Object.defineProperty(audio, 'paused', { configurable: true, get: () => paused });
  audio.play = () => { plays += 1; paused = false; audio.dispatchEvent(new Event('play')); return Promise.resolve(); };
  audio.pause = () => { pauses += 1; if (!paused) { paused = true; audio.dispatchEvent(new Event('pause')); } };
  return { plays: () => plays, pauses: () => pauses };
}
function trackPoint(el: LyraAudioWaveform, ratio: number): { x: number; y: number } {
  const rect = part(el, 'track')!.getBoundingClientRect();
  return { x: Math.round(rect.left + rect.width * ratio), y: Math.round(rect.top + rect.height / 2) };
}
function pointer(target: EventTarget, type: string, clientX: number, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 7, button: 0, buttons: 1, clientX, clientY: 0, ...init }));
}

afterEach(async () => {
  await resetMouse();
});

describe('<lr-audio-waveform> states', () => {

  for (const method of ['focus', 'blur', 'click'] as const) {
    it(`keeps ${method} inert before connection while a first update is pending`, async () => {
      const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
      await focusByKeyboard(outside);
      const el = document.createElement('lr-audio-waveform') as LyraAudioWaveform;
      el.data = wav();
      el[method]();
      expect(el.shadowRoot === null).to.equal(true);
      outside.parentNode!.appendChild(el);
      await loaded(el);
      expect(document.activeElement === outside).to.equal(true);
      expect(el.paused).to.equal(true);
    });
  }
  it('names the player group, shows a distinct empty state and keeps controls inert without a source', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
    const base = part(el, 'base')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Audio player');
    expect(part(el, 'empty')?.textContent?.trim()).to.equal('No audio');
    expect(part(el, 'error')).to.equal(null);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    expect(part(el, 'seek')!.getAttribute('aria-disabled')).to.equal('true');
    expect(part(el, 'seek')!.getAttribute('tabindex')).to.equal('-1');
    await expect(el).to.be.accessible();
  });

  it('a host aria-label or label names the group instead of the default', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform label="Interview take 3"></lr-audio-waveform>`);
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Interview take 3');
    el.setAttribute('aria-label', 'Host name');
    el.requestUpdate();
    await el.updateComplete;
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Host name');
  });

  it('loads a local clip, paints the waveform and exposes duration and position as text', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform style="inline-size: 400px" .peaks=${PEAKS}></lr-audio-waveform>`);
    const load = oneEvent(el, 'lr-load');
    el.data = wav();
    const { detail } = await load;
    expect(detail.duration).to.be.closeTo(2, 0.05);
    await el.updateComplete;
    expect(part(el, 'empty')).to.equal(null);
    expect(part(el, 'time')!.textContent!.trim()).to.equal('0:00.0 of 0:02.0');
    const seek = part(el, 'seek')!;
    expect(seek.getAttribute('role')).to.equal('slider');
    expect(seek.getAttribute('aria-label')).to.equal('Seek');
    expect(Number(seek.getAttribute('aria-valuemax'))).to.be.closeTo(2, 0.05);
    expect(seek.getAttribute('aria-valuetext')).to.equal('0:00.0 of 0:02.0');
    const canvas = part<HTMLCanvasElement>(el, 'waveform')!;
    await waitUntil(() => canvas.width > 1, 'the waveform never painted');
    expect(canvas.getAttribute('aria-hidden')).to.equal('true');
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('renders a plain rail instead of a canvas when no peaks are supplied and decoding is off', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform .data=${wav()}></lr-audio-waveform>`);
    expect(part(el, 'waveform')).to.equal(null);
    expect(part(el, 'rail')).to.not.equal(null);
    expect(part(el, 'waveform-status')).to.equal(null);
  });

  it('refuses an unsafe source visibly without announcing on mount, and announces a later failure once', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform src="javascript:alert(1)"></lr-audio-waveform>`);
    expect(part(el, 'error')!.textContent!.trim()).to.equal('The media failed to load.');
    expect(part(el, 'error')!.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot!.querySelector('audio')?.hasAttribute('src') ?? false).to.equal(false);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    expect(sinkTexts('assertive')).to.not.include('The media failed to load.');

    el.src = '';
    await el.updateComplete;
    const failure = oneEvent(el, 'lr-render-error');
    el.src = 'vbscript:bad';
    const { detail } = await failure;
    expect(detail.source).to.equal('media');
    await el.updateComplete;
    await waitUntil(() => sinkTexts('assertive').filter(text => text === 'The media failed to load.').length === 1, 'the failure was not announced');
  });

  for (const reason of ['missing', 'throwing'] as const) {
    it(`reports a ${reason} local URL factory and retries the same clip after recovery`, async () => {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform
        .strings=${{ avPlayerFailedToLoad: 'Clip unavailable' }}></lr-audio-waveform>`);
      const errors: string[] = [];
      el.addEventListener('lr-render-error', event => errors.push(event.detail.source));
      const factory = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')!;
      try {
        Object.defineProperty(URL, 'createObjectURL', {
          ...factory,
          value: reason === 'missing' ? undefined : () => { throw new Error('test-only details'); },
        });
        el.data = wav();
        await el.updateComplete;
        expect(part(el, 'error')?.textContent?.trim()).to.equal('Clip unavailable');
        expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
        expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
        expect(errors).to.deep.equal(['media']);
        await waitUntil(() => sinkTexts('assertive').includes('Clip unavailable'), 'clip error announced');
      } finally {
        Object.defineProperty(URL, 'createObjectURL', factory);
      }
      el.reload();
      await loaded(el);
      expect(part(el, 'error') === null).to.equal(true);
      expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
      expect(errors).to.deep.equal(['media']);
    });
  }

  it('does not announce a local URL failure that its listener recovers for the same clip', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform
      .strings=${{ avPlayerFailedToLoad: 'Recovered clip' }}></lr-audio-waveform>`);
    const factory = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')!;
    let errors = 0;
    el.addEventListener('lr-render-error', () => {
      errors += 1;
      Object.defineProperty(URL, 'createObjectURL', factory);
      el.reload();
    });
    try {
      Object.defineProperty(URL, 'createObjectURL', { ...factory, value: () => { throw new Error('unavailable'); } });
      el.data = wav();
      await el.updateComplete;
    } finally {
      Object.defineProperty(URL, 'createObjectURL', factory);
    }
    await loaded(el);
    expect(errors).to.equal(1);
    expect(part(el, 'error') === null).to.equal(true);
    expect(sinkTexts('assertive')).not.to.include('Recovered clip');
  });

  it('reports a native media error once, visibly and to the assertive sink', async () => {
    const el = await mountLoaded();
    const failure = oneEvent(el, 'lr-render-error');
    media(el).dispatchEvent(new Event('error'));
    const { detail } = await failure;
    expect(detail.source).to.equal('media');
    await el.updateComplete;
    expect(part(el, 'error')!.textContent!.trim()).to.equal('The media failed to load.');
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    await waitUntil(() => sinkTexts('assertive').includes('The media failed to load.'), 'not announced');
  });

  it('marks an over-long peaks array as unavailable while playback keeps working', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform .data=${wav()} .peaks=${new Array(70_000).fill(0.5)}></lr-audio-waveform>`);
    expect(part(el, 'waveform-status')!.textContent!.trim()).to.equal('The waveform could not be loaded.');
    expect(part(el, 'waveform')).to.equal(null);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
  });
});

describe('<lr-audio-waveform> playback and seeking', () => {
  it('toggles playback from the play button and labels it by the action it performs', async () => {
    const el = await mountLoaded();
    const { plays, pauses } = stubPlayback(media(el));
    const button = part<HTMLButtonElement>(el, 'play-button')!;
    expect(button.getAttribute('aria-label')).to.equal('Play');
    const played = oneEvent(el, 'lr-play');
    button.click();
    await played;
    await el.updateComplete;
    expect(plays()).to.equal(1);
    expect(el.paused).to.equal(false);
    expect(button.getAttribute('aria-label')).to.equal('Pause');
    button.click();
    await el.updateComplete;
    expect(pauses()).to.equal(1);
    expect(button.getAttribute('aria-label')).to.equal('Play');
  });

  it('seeks with the keyboard on the physical time axis, including under RTL', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl"><lr-audio-waveform style="inline-size: 400px" .data=${wav(4)} .peaks=${PEAKS}></lr-audio-waveform></div>`);
    const el = wrapper.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
    await loaded(el);
    const seek = part(el, 'seek')!;
    await focusByKeyboard(seek);
    const changed = oneEvent(el, 'lr-time-change');
    await sendKeys({ press: 'ArrowRight' });
    expect((await changed).detail.currentTime).to.be.closeTo(0.2, 0.01);
    expect(el.currentTime).to.be.closeTo(0.2, 0.01);
    await sendKeys({ press: 'End' });
    expect(el.currentTime).to.be.closeTo(4, 0.05);
    // WebKit reads back an in-flight seek's target until it settles; a person never types faster.
    await waitUntil(() => !media(el).seeking, 'the seek to the end never settled');
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.currentTime).to.be.closeTo(3.8, 0.05);
    await waitUntil(() => !media(el).seeking, 'the step back never settled');
    await sendKeys({ press: 'Home' });
    expect(el.currentTime).to.equal(0);
    await el.updateComplete;
    expect(seek.getAttribute('aria-valuenow')).to.equal('0');
  });

  it('toggles playback with Space on the seek slider', async () => {
    const el = await mountLoaded();
    const { plays } = stubPlayback(media(el));
    await focusByKeyboard(part(el, 'seek')!);
    await sendKeys({ press: 'Space' });
    expect(plays()).to.equal(1);
  });

  it('speaks every keyboard step of a short clip with the text it shows', async () => {
    const el = await mountLoaded();
    const seek = part(el, 'seek')!;
    expect(seek.getAttribute('aria-valuetext')).to.equal('0:00.0 of 0:02.0');
    await focusByKeyboard(seek);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => seek.getAttribute('aria-valuetext') === '0:00.1 of 0:02.0', 'the step was not spoken');
    expect(part(el, 'time')!.textContent!.trim()).to.equal('0:00.1 of 0:02.0');
  });

  it('treats a play interrupted by pause as normal and reports any other refusal', async () => {
    const el = await mountLoaded();
    const errors: string[] = [];
    el.addEventListener('lr-render-error', (event) => errors.push(((event as CustomEvent).detail.error as Error).name));
    media(el).play = () => Promise.reject(new DOMException('interrupted', 'AbortError'));
    el.toggle();
    await aTimeout(0);
    expect(errors.length).to.equal(0);
    media(el).play = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
    el.toggle();
    await waitUntil(() => errors.length === 1, 'the refusal was not reported');
    expect(errors[0]).to.equal('NotAllowedError');
  });

  it('recovers from a media failure with reload()', async () => {
    const el = await mountLoaded();
    media(el).dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(false);
    const load = oneEvent(el, 'lr-load');
    el.reload();
    await load;
    await el.updateComplete;
    expect(part(el, 'error') === null).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
  });

  it('seeks to the pressed point on the track and scrubs while the pointer moves', async () => {
    const el = await mountLoaded();
    const quarter = trackPoint(el, 0.25);
    await sendMouse({ type: 'move', position: [quarter.x, quarter.y] });
    await sendMouse({ type: 'down' });
    await waitUntil(() => Math.abs(el.currentTime - 0.5) < 0.05, 'the press did not seek');
    const half = trackPoint(el, 0.5);
    await sendMouse({ type: 'move', position: [half.x, half.y] });
    await waitUntil(() => Math.abs(el.currentTime - 1) < 0.05, 'the drag did not scrub');
    await sendMouse({ type: 'up' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('seek');
  });

  it('ignores interaction while disabled', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform disabled .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    expect(part(el, 'seek')!.getAttribute('tabindex')).to.equal('-1');
    expect(part(el, 'seek')!.getAttribute('aria-disabled')).to.equal('true');
    pointer(part(el, 'seek')!, 'pointerdown', trackPoint(el, 0.5).x);
    expect(el.currentTime).to.equal(0);
  });

  it('forwards host focus and click to the play button', async () => {
    const el = await mountLoaded();
    const { plays } = stubPlayback(media(el));
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('play-button');
    el.click();
    expect(plays()).to.equal(1);
  });

  it('steps the playhead from the time update under reduced motion instead of animating every frame', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="reduce"><lr-audio-waveform .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform></div>`);
    const el = wrapper.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
    await loaded(el);
    stubPlayback(media(el));
    await el.play();
    const internals = el as unknown as { frame: { pending: boolean } };
    expect(internals.frame.pending, 'no per-frame loop under reduced motion').to.equal(false);
    wrapper.removeAttribute('data-lr-motion');
    await waitUntil(() => internals.frame.pending, 'motion resumed without a frame loop');
  });
});

describe('<lr-audio-waveform> trim selection', () => {
  async function mountTrim(extra = ''): Promise<LyraAudioWaveform> {
    const wrapper = await fixture<HTMLElement>(html`<div dir=${extra || 'ltr'}><lr-audio-waveform style="inline-size: 400px" trim trim-start="0.5" trim-end="1.5" .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform></div>`);
    const el = wrapper.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
    await loaded(el);
    return el;
  }

  it('exposes both handles as named time sliders and the selection as visible text', async () => {
    const el = await mountTrim();
    const start = part(el, 'trim-start')!;
    const end = part(el, 'trim-end')!;
    expect(start.getAttribute('role')).to.equal('slider');
    expect(start.getAttribute('aria-label')).to.equal('Selection start');
    expect(start.getAttribute('aria-valuetext')).to.equal('0:00.5');
    expect(start.getAttribute('aria-valuemax')).to.equal('1.4');
    expect(end.getAttribute('aria-label')).to.equal('Selection end');
    expect(end.getAttribute('aria-valuetext')).to.equal('0:01.5');
    expect(end.getAttribute('aria-valuemin')).to.equal('0.6');
    expect(part(el, 'selection-text')!.textContent!.trim()).to.equal('Selection 0:00.5 to 0:01.5');
    expect(el.trimRange).to.deep.equal({ start: 0.5, end: 1.5 });
    await expect(el).to.be.accessible();
  });

  it('moves a handle by its step with the keyboard, live then committed, keeping the physical axis under RTL', async () => {
    const el = await mountTrim('rtl');
    const start = part(el, 'trim-start')!;
    await focusByKeyboard(start);
    const inputs: Array<{ start: number; end: number }> = [];
    const changes: Array<{ start: number; end: number }> = [];
    el.addEventListener('lr-trim-input', (event) => inputs.push((event as CustomEvent).detail));
    el.addEventListener('lr-trim-change', (event) => changes.push((event as CustomEvent).detail));
    await sendKeys({ press: 'ArrowRight' });
    expect(el.trimStart).to.be.closeTo(0.6, 1e-9);
    expect(inputs.at(-1)!.start).to.be.closeTo(0.6, 1e-9);
    expect(changes.length).to.equal(1);
    await sendKeys({ press: 'PageDown' });
    expect(el.trimStart).to.equal(0);
    await sendKeys({ press: 'End' });
    expect(el.trimStart).to.be.closeTo(1.4, 1e-9);
    await sendKeys({ press: 'ArrowUp' });
    expect(el.trimStart, 'the handles never cross').to.be.closeTo(1.4, 1e-9);
    await el.updateComplete;
    expect(start.getAttribute('aria-valuetext')).to.equal('0:01.4');
  });

  it('moves a handle by the default step when trim-step is not positive', async () => {
    const el = await mountTrim();
    el.trimStep = 0;
    await el.updateComplete;
    await focusByKeyboard(part(el, 'trim-end')!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.trimEnd).to.be.closeTo(1.4, 1e-9);
    el.trimStep = -2;
    await el.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.trimEnd).to.be.closeTo(1.3, 1e-9);
  });

  it('drags a handle with the pointer and commits once on release', async () => {
    const el = await mountTrim();
    const handle = part(el, 'trim-end')!;
    const rect = handle.getBoundingClientRect();
    const commits: Array<{ start: number; end: number }> = [];
    el.addEventListener('lr-trim-change', (event) => commits.push((event as CustomEvent).detail));
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await sendMouse({ type: 'down' });
    const target = trackPoint(el, 0.9);
    await sendMouse({ type: 'move', position: [target.x, target.y] });
    await waitUntil(() => Math.abs(el.trimEnd! - 1.8) < 0.11, 'the handle did not follow the pointer');
    expect(commits.length).to.equal(0);
    await sendMouse({ type: 'up' });
    await waitUntil(() => commits.length === 1, 'no commit on release');
    expect(commits[0]!.end).to.be.closeTo(1.8, 0.11);
    expect(el.currentTime, 'a handle drag never seeks').to.equal(0);
  });

  it('restores the range when the pointer is cancelled and commits nothing', async () => {
    const el = await mountTrim();
    const handle = part(el, 'trim-start')!;
    const commits: unknown[] = [];
    const inputs: Array<{ start: number; end: number }> = [];
    el.addEventListener('lr-trim-change', (event) => commits.push((event as CustomEvent).detail));
    el.addEventListener('lr-trim-input', (event) => inputs.push((event as CustomEvent).detail));
    pointer(handle, 'pointerdown', trackPoint(el, 0.25).x);
    pointer(window, 'pointermove', trackPoint(el, 0.05).x);
    expect(el.trimStart).to.be.closeTo(0.1, 0.11);
    pointer(window, 'pointercancel', trackPoint(el, 0.05).x, { buttons: 0 });
    expect(el.trimStart).to.equal(0.5);
    expect(inputs.at(-1)).to.deep.equal({ start: 0.5, end: 1.5 });
    expect(commits.length).to.equal(0);
  });

  it('starts playback inside the selection and stops at its end', async () => {
    const el = await mountTrim();
    const audio = media(el);
    const { pauses } = stubPlayback(audio);
    el.currentTime = 1.9;
    await el.play();
    expect(el.currentTime).to.be.closeTo(0.5, 1e-6);
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 1.6 });
    audio.dispatchEvent(new Event('timeupdate'));
    expect(pauses()).to.equal(1);
    expect(audio.currentTime).to.equal(1.5);
  });

  it('keeps a full, reachable target for both handles at the clip edges and when they meet', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform style="inline-size: 400px" trim .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
    const hit = (x: number): string | null => {
      const track = part(el, 'track')!.getBoundingClientRect();
      return el.shadowRoot!.elementFromPoint(x, track.top + track.height / 2)?.getAttribute('part') ?? null;
    };
    const track = part(el, 'track')!.getBoundingClientRect();
    expect(hit(track.left + 2)).to.equal('trim-start');
    expect(hit(track.left + 26)).to.equal('trim-start');
    expect(hit(track.right - 2)).to.equal('trim-end');
    expect(hit(track.right - 26)).to.equal('trim-end');
    el.trimStart = 1.9;
    await el.updateComplete;
    expect(hit(track.left + track.width * 0.95 - 10), 'the start handle can still leave the right edge').to.equal('trim-start');
    el.trimStart = 0;
    el.trimEnd = 0.1;
    await el.updateComplete;
    expect(hit(track.left + track.width * 0.05 + 10), 'the end handle can still leave the left edge').to.equal('trim-end');
  });

  it('does not jump to the pointer when a handle is grabbed off its time', async () => {
    const el = await mountTrim();
    const x = trackPoint(el, 0.25).x;
    pointer(part(el, 'trim-start')!, 'pointerdown', x - 15);
    pointer(window, 'pointermove', x - 14);
    expect(el.trimStart).to.equal(0.5);
    pointer(window, 'pointerup', x - 14, { buttons: 0 });
    expect(el.trimStart).to.equal(0.5);
  });

  it('loops the selection when loop is set', async () => {
    const el = await mountTrim();
    el.loop = true;
    await el.updateComplete;
    const audio = media(el);
    const { pauses } = stubPlayback(audio);
    await el.play();
    expect(audio.loop, 'the native loop would restart at zero').to.equal(false);
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 1.55 });
    audio.dispatchEvent(new Event('timeupdate'));
    expect(pauses()).to.equal(0);
    expect(audio.currentTime).to.equal(0.5);
  });

  it('keeps programmatic writes silent and resets the selection for a new clip', async () => {
    const el = await mountTrim();
    let events = 0;
    el.addEventListener('lr-trim-input', () => { events += 1; });
    el.addEventListener('lr-trim-change', () => { events += 1; });
    el.trimStart = 0.2;
    await el.updateComplete;
    expect(events).to.equal(0);
    el.data = wav(3);
    await loaded(el);
    await waitUntil(() => el.duration > 2.5, 'second clip', { timeout: 5000 });
    expect(el.trimStart).to.equal(0);
    expect(el.trimEnd).to.equal(null);
    expect(el.trimRange.end).to.be.closeTo(3, 0.05);
    expect(events).to.equal(0);
  });
});

describe('<lr-audio-waveform> decoding', () => {
  it('decodes peaks from a local clip when asked, reports them and paints them', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform style="inline-size: 400px" decode></lr-audio-waveform>`);
    const loadedPeaks = oneEvent(el, 'lr-peaks-load');
    el.data = wav();
    const { detail } = await loadedPeaks;
    expect(detail.peaks.length).to.be.greaterThan(100);
    expect(Math.max(...detail.peaks)).to.equal(1);
    expect(detail.peaks[0]).to.be.lessThan(detail.peaks.at(-1));
    expect(detail.duration).to.be.closeTo(2, 0.05);
    await el.updateComplete;
    expect(part(el, 'waveform')).to.not.equal(null);
    expect(part(el, 'waveform-status')).to.equal(null);
  });

  it('decodes a fetched src', async () => {
    const url = URL.createObjectURL(wav());
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode></lr-audio-waveform>`);
      const ready = oneEvent(el, 'lr-peaks-load');
      el.src = url;
      expect((await ready).detail.duration).to.be.closeTo(2, 0.05);
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  it('shows loading while decoding and does not decode when peaks are supplied', async () => {
    const proto = (window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext).prototype;
    const original = proto.decodeAudioData;
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    proto.decodeAudioData = async function (this: BaseAudioContext, bytes: ArrayBuffer) {
      calls += 1;
      await gate;
      return original.call(this, bytes);
    } as typeof original;
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode .data=${wav()}></lr-audio-waveform>`);
      await waitUntil(() => calls === 1, 'decode never started');
      await el.updateComplete;
      expect(part(el, 'waveform-status')!.textContent!.trim()).to.equal('Loading…');
      release();
      await waitUntil(() => part(el, 'waveform') !== null, 'decode never finished');
      const supplied = await mountLoaded(html`<lr-audio-waveform decode .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
      await aTimeout(50);
      expect(calls).to.equal(1);
      expect(part(supplied, 'waveform')).to.not.equal(null);
    } finally {
      proto.decodeAudioData = original;
    }
  });

  it('fails a decode closed with a localized notice and a polite announcement while playback stays available', async () => {
    const proto = (window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext).prototype;
    const original = proto.decodeAudioData;
    proto.decodeAudioData = (() => Promise.reject(new DOMException('engine specific text', 'EncodingError'))) as typeof original;
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode></lr-audio-waveform>`);
      const failure = oneEvent(el, 'lr-render-error');
      el.data = wav();
      const { detail } = await failure;
      expect(detail.source).to.equal('waveform');
      await el.updateComplete;
      const status = part(el, 'waveform-status')!;
      expect(status.textContent!.trim()).to.equal('The waveform could not be loaded.');
      expect(status.textContent).to.not.contain('engine specific');
      expect(part(el, 'error')).to.equal(null);
      await waitUntil(() => sinkTexts('polite').includes('The waveform could not be loaded.'), 'not announced');
      await loaded(el);
      expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
    } finally {
      proto.decodeAudioData = original;
    }
  });

  it('refuses to decode bytes over max-bytes', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode max-bytes="1000"></lr-audio-waveform>`);
    const failure = oneEvent(el, 'lr-render-error');
    el.data = wav();
    const { detail } = await failure;
    expect(detail.source).to.equal('waveform');
    expect((detail.error as Error).name).to.equal('LyraResourceLimitError');
  });

  it('applies a smaller byte ceiling when the clip does not report its duration', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode></lr-audio-waveform>`);
    const failure = oneEvent(el, 'lr-render-error');
    el.data = wav(140, 16000, () => 0.5);
    await el.updateComplete;
    // Recorder output often reports an unknown duration; decoded size is then unbounded by bytes.
    Object.defineProperty(media(el), 'duration', { configurable: true, get: () => Number.POSITIVE_INFINITY });
    const { detail } = await failure;
    expect(detail.source).to.equal('waveform');
    expect((detail.error as Error).name).to.equal('LyraResourceLimitError');
  });

  it('ignores a decode that finishes after the clip was replaced', async () => {
    const proto = (window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext).prototype;
    const original = proto.decodeAudioData;
    const gates: Array<() => void> = [];
    proto.decodeAudioData = async function (this: BaseAudioContext, bytes: ArrayBuffer) {
      await new Promise<void>(resolve => gates.push(resolve));
      return original.call(this, bytes);
    } as typeof original;
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode .data=${wav(2)}></lr-audio-waveform>`);
      await waitUntil(() => gates.length === 1, 'first decode');
      const reports: number[] = [];
      el.addEventListener('lr-peaks-load', (event) => reports.push((event as CustomEvent).detail.duration));
      el.data = wav(1, 8000, () => 1);
      await waitUntil(() => gates.length === 2, 'second decode');
      gates[0]!();
      await aTimeout(50);
      expect(reports.length, 'the superseded decode reports nothing').to.equal(0);
      gates[1]!();
      await waitUntil(() => reports.length === 1, 'the current decode never reported');
      expect(reports[0]).to.be.closeTo(1, 0.05);
    } finally {
      proto.decodeAudioData = original;
    }
  });
});

describe('<lr-audio-waveform> lifecycle and layout', () => {
  it('abandons a drag when removed and resumes cleanly when reattached', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform style="inline-size: 400px" trim trim-start="0.5" .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
    const parent = el.parentElement!;
    pointer(part(el, 'trim-start')!, 'pointerdown', trackPoint(el, 0.25).x);
    el.remove();
    await aTimeout(0);
    pointer(window, 'pointermove', 10);
    expect(el.trimStart).to.equal(0.5);
    parent.append(el);
    await el.updateComplete;
    await loaded(el);
    await focusByKeyboard(part(el, 'trim-start')!);
    await sendKeys({ press: 'ArrowRight' });
    expect(el.trimStart).to.be.closeTo(0.6, 1e-9);
  });

  it('keeps the clip loaded and playing across a same-task move, and pauses on removal', async () => {
    const root = await fixture<HTMLElement>(html`<div><div id="a"><lr-audio-waveform .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform></div><div id="b"></div></div>`);
    const el = root.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
    await loaded(el);
    const audio = media(el);
    const { pauses } = stubPlayback(audio);
    await el.play();
    root.querySelector('#b')!.append(el);
    await aTimeout(0);
    await el.updateComplete;
    expect(media(el) === audio, 'the same native element').to.equal(true);
    expect(pauses()).to.equal(0);
    expect(el.paused).to.equal(false);
    await waitUntil(() => (el as unknown as { frame: { pending: boolean } }).frame.pending, 'the playhead loop resumes');
    el.remove();
    await aTimeout(0);
    expect(pauses()).to.equal(1);
  });

  it('fits a 320px allocation with an enlarged root font without horizontal overflow', async () => {
    const root = document.documentElement;
    const previous = root.style.fontSize;
    root.style.fontSize = '24px';
    try {
      const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px"><lr-audio-waveform trim .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform></div>`);
      const el = wrapper.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
      await loaded(el);
      const base = part(el, 'base')!;
      expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
      expect(el.getBoundingClientRect().width).to.be.at.most(320.5);
      for (const name of ['play-button', 'time', 'selection-text']) {
        const rect = part(el, name)!.getBoundingClientRect();
        expect(rect.right, name).to.be.at.most(wrapper.getBoundingClientRect().right + 0.5);
      }
    } finally {
      root.style.fontSize = previous;
    }
  });
});

describe('<lr-audio-waveform> localization', () => {
  it('renders the unregistered English fallback and lets a strings override reach every message', async () => {
    const el = await mountLoaded(html`<lr-audio-waveform trim .data=${wav()} .strings=${{
      audioWaveformLabel: 'Lecteur',
      audioWaveformTrimStart: 'Début',
      audioWaveformTrimEnd: 'Fin',
      audioWaveformSelection: 'De {start} à {end}',
      avPlayerTimeline: 'Avancer',
      avPlayerPosition: '{current} sur {duration}',
      play: 'Lire',
    }}></lr-audio-waveform>`);
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Lecteur');
    expect(part(el, 'trim-start')!.getAttribute('aria-label')).to.equal('Début');
    expect(part(el, 'trim-end')!.getAttribute('aria-label')).to.equal('Fin');
    expect(part(el, 'selection-text')!.textContent!.trim()).to.equal('De 0:00.0 à 0:02.0');
    expect(part(el, 'seek')!.getAttribute('aria-label')).to.equal('Avancer');
    expect(part(el, 'time')!.textContent!.trim()).to.equal('0:00.0 sur 0:02.0');
    expect(part(el, 'play-button')!.getAttribute('aria-label')).to.equal('Lire');

    const empty = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .strings=${{ audioWaveformEmpty: 'Aucun son' }}></lr-audio-waveform>`);
    expect(part(empty, 'empty')!.textContent!.trim()).to.equal('Aucun son');
    const failed = await mountLoaded(html`<lr-audio-waveform .data=${wav()} .peaks=${new Array(70_000).fill(0)} .strings=${{ audioWaveformUnavailable: 'Forme indisponible' }}></lr-audio-waveform>`);
    expect(part(failed, 'waveform-status')!.textContent!.trim()).to.equal('Forme indisponible');
  });
});

describe('audio waveform source and trim boundaries', () => {
  it('keeps the decoded waveform and trim while the local clip shadows a changed URL', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode trim></lr-audio-waveform>`);
    const ready = oneEvent(el, 'lr-peaks-load');
    el.data = wav();
    await ready;
    el.trimStart = 0.25;
    el.trimEnd = 1.25;
    await el.updateComplete;
    const waveform = part(el, 'waveform');
    const url = media(el).currentSrc;
    el.src = 'javascript:ignored';
    await el.updateComplete;
    expect(el.trimRange).to.deep.equal({ start: 0.25, end: 1.25 });
    expect(media(el).currentSrc).to.equal(url);
    expect(part(el, 'waveform') === waveform).to.equal(true);
    expect(part(el, 'waveform-status')).to.equal(null);
    el.data = null;
    await el.updateComplete;
    expect(part(el, 'error')).to.not.equal(null);
    expect(el.trimStart).to.equal(0);
    expect(el.trimEnd).to.equal(null);
  });

  it('shows invalid peaks without throwing or disabling playback when an array reports a negative length', async () => {
    const el = await mountLoaded();
    el.peaks = new Proxy<number[]>([], {
      get(target, key, receiver) { return key === 'length' ? -1 : Reflect.get(target, key, receiver); },
    });
    await el.updateComplete;
    expect(el.peaks.length).to.equal(0);
    expect(part(el, 'waveform-status')?.textContent?.trim()).to.equal('The waveform could not be loaded.');
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);
  });

  for (const loop of [false, true]) {
    it(`enforces a ten-millisecond trim range with loop=${loop}`, async () => {
      const el = await mountLoaded(html`<lr-audio-waveform trim trim-step="0.01" trim-start="0.5" trim-end="0.51"
        ?loop=${loop} .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
      const audio = media(el);
      stubPlayback(audio);
      Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 0 });
      await el.play();
      expect(audio.currentTime).to.equal(0.5);
      expect(audio.loop).to.equal(false);
      audio.currentTime = 0.505;
      audio.dispatchEvent(new Event('timeupdate'));
      expect(audio.paused).to.equal(false);
      expect(audio.currentTime).to.equal(0.505);
      audio.currentTime = 0.515;
      audio.dispatchEvent(new Event('timeupdate'));
      expect(audio.paused).to.equal(!loop);
      expect(audio.currentTime).to.equal(loop ? 0.5 : 0.51);
    });
  }

  it('retires a pending decode when supplied peaks take over', async () => {
    const proto = (window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext).prototype;
    const original = proto.decodeAudioData;
    let reject!: (reason: Error) => void;
    proto.decodeAudioData = (() => new Promise<AudioBuffer>((_resolve, fail) => { reject = fail; })) as typeof original;
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform decode .data=${wav()}></lr-audio-waveform>`);
      await waitUntil(() => typeof reject === 'function', 'decode started');
      const failures: string[] = [];
      el.addEventListener('lr-render-error', (event) => failures.push(event.detail.source));
      el.peaks = PEAKS;
      await el.updateComplete;
      reject(new DOMException('Decode failed', 'EncodingError'));
      await aTimeout(30);
      expect(failures).to.deep.equal([]);
      expect(part(el, 'waveform')).to.not.equal(null);
      expect(part(el, 'waveform-status')).to.equal(null);
    } finally { proto.decodeAudioData = original; }
  });
});

describe('<lr-audio-waveform> trim and lifecycle edges', () => {
  async function mountRange(start: string, end: string): Promise<LyraAudioWaveform> {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform style="inline-size: 400px" trim trim-start=${start} trim-end=${end} .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`);
    await loaded(el);
    return el;
  }
  const bounds = (handle: HTMLElement): [min: number, now: number, max: number] => {
    const read = (name: string): number => Number(handle.getAttribute(name));
    return [read('aria-valuemin'), read('aria-valuenow'), read('aria-valuemax')];
  };

  it('keeps the other handle in place when an inverted trim pair is edited', async () => {
    const el = await mountRange('1.5', '0.5');
    expect(el.trimRange).to.deep.equal({ start: 0.5, end: 1.5 });
    await focusByKeyboard(part(el, 'trim-start')!);
    await sendKeys({ press: 'ArrowRight' });
    expect(el.trimRange.start).to.be.closeTo(0.6, 1e-9);
    expect(el.trimRange.end, 'the end handle stays put').to.be.closeTo(1.5, 1e-9);
    await focusByKeyboard(part(el, 'trim-end')!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.trimRange.start).to.be.closeTo(0.6, 1e-9);
    expect(el.trimRange.end).to.be.closeTo(1.4, 1e-9);
  });

  it('keeps a selection narrower than one step inside its slider bounds and never moves a handle backwards', async () => {
    const el = await mountRange('1', '1.05');
    const start = part(el, 'trim-start')!;
    const end = part(el, 'trim-end')!;
    for (const handle of [start, end]) {
      const [min, now, max] = bounds(handle);
      expect(min <= now && now <= max, `${handle.getAttribute('part')} ${min} <= ${now} <= ${max}`).to.equal(true);
    }
    await focusByKeyboard(start);
    for (const key of ['ArrowRight', 'End']) {
      await sendKeys({ press: key });
      expect(el.trimStart, `${key} on the start handle`).to.equal(1);
    }
    await focusByKeyboard(end);
    for (const key of ['ArrowLeft', 'Home']) {
      await sendKeys({ press: key });
      expect(el.trimEnd, `${key} on the end handle`).to.equal(1.05);
    }
    await sendKeys({ press: 'ArrowRight' });
    expect(el.trimEnd!, 'widening still works').to.be.greaterThan(1.05);
  });

  it('refuses play(), toggle() and click() once detached', async () => {
    const el = await mountLoaded();
    const { plays } = stubPlayback(media(el));
    el.remove();
    await aTimeout(0);
    await el.play();
    el.toggle();
    el.click();
    await aTimeout(0);
    expect(plays()).to.equal(0);
  });

  it('reload() stops a playing clip, its frame loop and its position, and waits for a detached host to return', async () => {
    const el = await mountLoaded();
    const audio = media(el);
    stubPlayback(audio);
    await el.play();
    await el.updateComplete;
    const state = el as unknown as { playing: boolean; currentTimeState: number; frame: { pending: boolean } };
    expect(state.playing).to.equal(true);
    state.currentTimeState = 1.5;
    el.reload();
    expect(state.playing).to.equal(false);
    expect(state.frame.pending).to.equal(false);
    expect(state.currentTimeState).to.equal(0);
    await loaded(el);
  });

  /** Counts native loads of the mounted clip. */
  function countLoads(audio: HTMLAudioElement): () => number {
    let loads = 0;
    const load = audio.load.bind(audio);
    audio.load = () => { loads += 1; load(); };
    return () => loads;
  }

  it('defers a detached reload() until the host returns, then restarts an unchanged source once', async () => {
    const url = URL.createObjectURL(wav());
    try {
      const el = await mountLoaded(html`<lr-audio-waveform src=${url} .peaks=${PEAKS}></lr-audio-waveform>`);
      const loads = countLoads(media(el));
      const parent = el.parentNode!;
      el.remove();
      await aTimeout(0);
      el.reload();
      expect(loads(), 'no fetch while detached').to.equal(0);
      parent.appendChild(el);
      expect(loads(), 'the deferred reload runs on reconnect').to.equal(1);
      await loaded(el);
      el.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  for (const change of ['a released local clip', 'a replaced src', 'a cleared src'] as const) {
    it(`never reloads the outdated media element for ${change} after a detached reload()`, async () => {
      const urls = [URL.createObjectURL(wav()), URL.createObjectURL(wav(3))];
      try {
        const local = change === 'a released local clip';
        const el = await mountLoaded(local
          ? html`<lr-audio-waveform .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`
          : html`<lr-audio-waveform src=${urls[0]} .peaks=${PEAKS}></lr-audio-waveform>`);
        const outdated = media(el);
        const loads = countLoads(outdated);
        let errors = 0;
        el.addEventListener('lr-render-error', () => { errors += 1; });
        const parent = el.parentNode!;
        el.remove();
        if (local) await aTimeout(0);
        else el.src = change === 'a replaced src' ? urls[1]! : '';
        el.reload();
        parent.appendChild(el);
        expect(loads()).to.equal(0);
        await el.updateComplete;
        if (change === 'a cleared src') expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
        else {
          expect(media(el) === outdated, 'the current source has its own element').to.equal(false);
          await loaded(el);
          expect(el.duration).to.be.closeTo(local ? 2 : 3, 0.05);
        }
        expect(errors).to.equal(0);
        el.remove();
      } finally {
        for (const url of urls) URL.revokeObjectURL(url);
      }
    });
  }

  it('keeps forced-colors trim handles on system colors while hovered', async function () {
    try {
      try {
        await setForcedColors('active');
        await waitUntil(() => matchMedia('(forced-colors: active)').matches, 'forced-colors never matched', { timeout: 1000 });
      } catch {
        this.skip();
      }
      const el = await mountRange('0.5', '1.5');
      const handle = part(el, 'trim-start')!;
      await hoverUntilMatched(handle, 'pointer never reached the trim handle');
      await waitUntil(() => getComputedStyle(handle).backgroundColor === 'rgba(0, 0, 0, 0)', 'hover painted an unforced fill', { timeout: 1000 });
      expect(getComputedStyle(handle).getPropertyValue('--_lr-audio-waveform-grip').trim()).to.equal('Highlight');
    } finally {
      await setForcedColors('none').catch(() => undefined);
    }
  });
});
