import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraAvPlayer } from '../../src/components/lr-av-player.js';

const clip = new URL('../../src/components/media/media-card/fixtures/sample.mp4', import.meta.url).href;

// `preload="none"` keeps the clip's metadata out of the comparison: it can finish loading in the hydrated
// player before the client-rendered one, which then differs only in its seek range.
describe('native muted hydration', () => {
  for (const kind of ['video', 'audio'] as const) {
    it(`serves no muted attribute for an unmuted lr-av-player ${kind}`, async () => {
      const template = html`<lr-av-player preload="none" src=${clip} kind=${kind}></lr-av-player>`;
      const served = await ssrStaticDocument(template);
      const media = served.querySelector('lr-av-player')!.shadowRoot!.querySelector(kind)!;
      expect(media.getAttribute('muted')).to.equal(null);

      const player = await ssrFixture<LyraAvPlayer>(template);
      expect(player.shadowRoot!.querySelector<HTMLMediaElement>(kind)!.muted).to.equal(false);
    });

    it(`keeps a muted lr-av-player ${kind} muted after hydration`, async () => {
      const player = await ssrFixture<LyraAvPlayer>(
        html`<lr-av-player preload="none" src=${clip} kind=${kind} muted></lr-av-player>`,
      );
      expect(player.shadowRoot!.querySelector<HTMLMediaElement>(kind)!.muted).to.equal(true);
    });
  }

  it('serves no selected="false" on rate options and follows playbackRate after hydration', async () => {
    const template = html`<lr-av-player preload="none" src=${clip} kind="video"></lr-av-player>`;
    const served = await ssrStaticDocument(template);
    const options = served.querySelector('lr-av-player')!.shadowRoot!.querySelectorAll('[part="rate-select"] option');
    expect(Array.from(options).some(option => option.getAttribute('selected') === 'false')).to.equal(false);

    const player = await ssrFixture<LyraAvPlayer>(template);
    const select = player.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate-select"]')!;
    expect(select.value).to.equal('1');
    player.playbackRate = 1.5;
    await waitUntil(() => select.value === '1.5');
  });
});
