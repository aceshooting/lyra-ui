import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';

describe('<lr-video> canonical --lr-video-* CSS custom properties', () => {
  it('gives --lr-video-* primary tokens precedence over legacy unprefixed fallback variables', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video
        controls="full"
        poster="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'></svg>"
        title="Demo"
        style="
          inline-size: 520px;
          --lr-video-aspect-ratio: 4 / 3;
          --aspect-ratio: 1 / 1;
          --lr-video-controls-bg: rgb(11, 22, 33);
          --controls-background: rgb(1, 2, 3);
          --lr-video-controls-color: rgb(44, 55, 66);
          --controls-color: rgb(4, 5, 6);
          --lr-video-poster-play-button-bg: rgb(77, 88, 99);
          --poster-play-button-background: rgb(7, 8, 9);
        "
      ></lr-video>
    `);
    await el.updateComplete;

    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
    const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    const rateOption = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!.options[0]!;
    const posterBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!;

    const rect = wrapper.getBoundingClientRect();
    expect(Math.abs(rect.width / rect.height - 4 / 3)).to.be.lessThan(0.05);
    expect(getComputedStyle(controls).color).to.equal('rgb(44, 55, 66)');
    expect(getComputedStyle(rateOption).backgroundColor).to.equal('rgb(11, 22, 33)');
    expect(getComputedStyle(posterBtn).backgroundColor).to.equal('rgb(77, 88, 99)');
    expect(getComputedStyle(posterBtn).color).to.equal('rgb(44, 55, 66)');
  });

  it('still honors legacy unprefixed aliases as fallbacks when --lr-video-* tokens are unset', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video
        controls="full"
        poster="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'></svg>"
        title="Demo"
        style="
          inline-size: 520px;
          --aspect-ratio: 1 / 1;
          --controls-background: rgb(1, 2, 3);
          --controls-color: rgb(4, 5, 6);
          --poster-play-button-background: rgb(7, 8, 9);
        "
      ></lr-video>
    `);
    await el.updateComplete;

    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
    const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    const rateOption = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!.options[0]!;
    const posterBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="poster-play-button"]')!;

    const rect = wrapper.getBoundingClientRect();
    expect(Math.abs(rect.width / rect.height - 1)).to.be.lessThan(0.05);
    expect(getComputedStyle(controls).color).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(rateOption).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(posterBtn).backgroundColor).to.equal('rgb(7, 8, 9)');
  });
});
