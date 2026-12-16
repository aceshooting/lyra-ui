import { expect, fixture, html } from '@open-wc/testing';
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
