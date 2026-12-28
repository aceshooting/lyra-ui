import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-media-card.js';
import type { LyraMediaCard } from '../../lr-media-card.js';

const tinySvgDataUrl = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>';

describe('<lr-media-card> coarse-pointer touch floor and forced colors', () => {
  it('enforces a 44px touch target on interactive image, linked-file, and video open controls under coarse pointers', async () => {
    const root = await fixture<HTMLDivElement>(html`<div>
      <lr-media-card id="img" kind="image" .src=${tinySvgDataUrl} alt="Tiny icon"></lr-media-card>
      <lr-media-card id="file" kind="file" src="https://example.test/a.txt" filename="a"></lr-media-card>
      <lr-media-card id="vid" kind="video" src="https://example.test/v.mp4"></lr-media-card>
    </div>`);
    const imgCard = root.querySelector<LyraMediaCard>('#img')!;
    const fileCard = root.querySelector<LyraMediaCard>('#file')!;
    const vidCard = root.querySelector<LyraMediaCard>('#vid')!;
    await Promise.all([imgCard.updateComplete, fileCard.updateComplete, vidCard.updateComplete]);

    const imgBtn = imgCard.shadowRoot!.querySelector<HTMLButtonElement>('button[part="base"]')!;
    const fileLink = fileCard.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    const openBtn = vidCard.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!;

    const restore = forceCoarsePointer(imgCard);
    try {
      for (const target of [imgBtn, fileLink, openBtn]) {
        const rect = target.getBoundingClientRect();
        expect(rect.width).to.be.at.least(44);
        expect(rect.height).to.be.at.least(44);
      }
    } finally {
      restore();
    }
  });

  it('keeps forced-color-adjust opt-out on hovered video open-button and GrayText on disabled open-button', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText;"></span>
        <lr-media-card id="enabled" kind="video" src="https://example.test/v.mp4" style="--lr-transition-interactive: none"></lr-media-card>
        <lr-media-card id="disabled" kind="video" src="https://example.test/v.mp4" disabled></lr-media-card>
      </div>`);
      const hl = getComputedStyle(root.querySelector('#hl')!);
      const gray = getComputedStyle(root.querySelector('#gray')!);
      const enabled = root.querySelector<LyraMediaCard>('#enabled')!;
      const disabled = root.querySelector<LyraMediaCard>('#disabled')!;
      await Promise.all([enabled.updateComplete, disabled.updateComplete]);

      const openBtn = enabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!;
      await hoverUntilMatched(openBtn, 'open-button never hovered');
      await waitUntil(() => getComputedStyle(openBtn).backgroundColor === hl.backgroundColor, 'open-button hover fill missing');
      expect(getComputedStyle(openBtn).color).to.equal(hl.color);
      if (CSS.supports('forced-color-adjust', 'none')) {
        expect(getComputedStyle(openBtn).forcedColorAdjust).to.equal('none');
      }

      const disabledBtn = disabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!;
      expect(getComputedStyle(disabledBtn).color).to.equal(gray.color);
      expect(getComputedStyle(disabledBtn).opacity).to.equal('1');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

it('keeps the whole video open button inside the frame of a very narrow card', async () => {
  const card = await fixture<LyraMediaCard>(html`<lr-media-card kind="video" src="https://example.test/v.mp4" style="inline-size: 20px"></lr-media-card>`);
  const restore = forceCoarsePointer(card);
  try {
    const box = (part: string) => card.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    const [frame, button] = [box('base'), box('open-button')];
    expect(button.left).to.be.at.least(frame.left - 0.5);
    expect(button.right).to.be.at.most(frame.right + 0.5);
    expect(button.top).to.be.at.least(frame.top - 0.5);
    expect(button.bottom).to.be.at.most(frame.bottom + 0.5);
  } finally {
    restore();
  }
});
