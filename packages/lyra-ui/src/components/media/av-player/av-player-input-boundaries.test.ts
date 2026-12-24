import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import type { LyraAvCue } from '../../lr-av-player.js';

type Player = HTMLElementTagNameMap['lr-av-player'];

describe('lr-av-player input boundaries', () => {
  it('treats a non-string source as no source and keeps the player idle', async () => {
    const el = await fixture<Player>(html`<lr-av-player kind="audio"></lr-av-player>`);
    for (const src of [null, 42]) {
      (el as unknown as { src: unknown }).src = src;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="media"]')?.hasAttribute('src') ?? false, String(src)).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null, String(src)).to.equal(true);
    }
  });

  it('drops peaks that are not numbers and clamps the rest', async () => {
    const el = await fixture<Player>(html`<lr-av-player kind="audio"></lr-av-player>`);
    el.peaks = ['loud', 0.5, null, 7, Number.NaN] as unknown as number[];
    await el.updateComplete;
    expect([...el.peaks]).to.deep.equal([0.5, 1, 0]);
  });

  it('keeps the owned cue list when it is assigned back', async () => {
    const el = await fixture<Player>(html`<lr-av-player kind="audio"></lr-av-player>`);
    el.cues = [{ cueId: 'a', start: 0, end: 1, text: 'Hello' }, null] as unknown as LyraAvCue[];
    await el.updateComplete;
    const owned = el.cues;
    expect(owned.length).to.equal(1);
    el.cues = owned;
    await el.updateComplete;
    expect(el.cues === owned).to.equal(true);
  });
});

it('shares admitted rate and peak lists and skips entries that cannot be read', async () => {
  const el = await fixture<Player>(html`<lr-av-player kind="audio"></lr-av-player>`);
  const partly = <T>(rows: T[]): T[] => new Proxy(rows, {
    get(target, key, receiver) {
      if (key === '1') throw new Error('hostile entry');
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  el.rates = partly([1, 1.25, 2]);
  el.peaks = partly([0.1, 0.2, 0.3]);
  await el.updateComplete;
  expect([[...el.rates], [...el.peaks]]).to.deep.equal([[1, 2], [0.1, 0.3]]);
  const other = await fixture<Player>(html`<lr-av-player kind="audio" .rates=${el.rates} .peaks=${el.peaks}></lr-av-player>`);
  expect(other.rates === el.rates && other.peaks === el.peaks, 'an admitted list is shared, not copied').to.equal(true);
  const unmeasurable = new Proxy([0.4], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('hostile length');
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  el.rates = unmeasurable;
  el.peaks = unmeasurable;
  await el.updateComplete;
  expect([el.rates.length, el.peaks.length]).to.deep.equal([0, 0]);
});

it('draws the waveform where the visibility and size observers cannot be created', async () => {
  const native = { IntersectionObserver: window.IntersectionObserver, ResizeObserver: window.ResizeObserver };
  const refusing = class { constructor() { throw new Error('refused'); } };
  Object.assign(window, { IntersectionObserver: refusing, ResizeObserver: refusing });
  try {
    const el = await fixture<Player>(html`<lr-av-player kind="audio" style="inline-size: 400px" src="data:audio/wav;base64," .peaks=${[0.2, 0.9, 0.4]}></lr-av-player>`);
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector('canvas');
    expect(canvas === null).to.equal(false);
    await waitUntil(() => {
      const { width, height } = canvas!;
      return width > 0 && height > 0 && canvas!.getContext('2d')!.getImageData(0, 0, width, height).data.some((value) => value > 0);
    }, 'the waveform is painted');
  } finally { Object.assign(window, native); }
});
