import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setColorScheme, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-button.js';
import type { LyraButton } from '../../lr-button.js';

const supportsAdjustNone = CSS.supports('forced-color-adjust', 'none');

describe('lr-button forced-colors hover and press readability', () => {
  it('keeps labels opted out of forced-color backplates with system paint across appearances in light and dark schemes', async () => {
    const root = await fixture<HTMLDivElement>(html`<div style="padding: 24px; display: flex; flex-wrap: wrap; gap: 16px; align-items: center;">
      <style>
        #fc-probe {
          forced-color-adjust: none;
          background-color: Highlight;
          color: HighlightText;
          border: 1px solid CanvasText;
        }
      </style>
      <span id="fc-probe">Probe</span>
      <lr-button id="default" style="--lr-button-shadow: 0 4px 12px rgb(0 0 0 / 0.35);">Save changes</lr-button>
      <lr-button id="brand" variant="brand">Save changes</lr-button>
      <lr-button id="outlined" appearance="outlined">Save changes</lr-button>
      <lr-button id="filled" appearance="filled">Save changes</lr-button>
      <lr-button id="filled-outlined" appearance="filled-outlined">Save changes</lr-button>
      <lr-button id="plain" appearance="plain">Save changes</lr-button>
      <lr-button id="quiet" appearance="quiet">Save changes</lr-button>
      <lr-button id="link" appearance="link">Save changes</lr-button>
      <lr-button id="anchor" href="#stay">Save changes</lr-button>
    </div>`);

    const ids = ['default', 'brand', 'outlined', 'filled', 'filled-outlined', 'plain', 'quiet', 'link', 'anchor'] as const;
    const probe = root.querySelector<HTMLElement>('#fc-probe')!;

    // Outside forced colors, buttons leave forced-color-adjust at auto.
    if (supportsAdjustNone) {
      for (const id of ['default', 'brand', 'outlined'] as const) {
        const host = root.querySelector<LyraButton>(`#${id}`)!;
        const base = host.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
        const label = host.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
        await hoverUntilMatched(base, `${id} did not match :hover outside forced colors`);
        expect(getComputedStyle(base).forcedColorAdjust, `${id} base outside forced colors`).to.equal('auto');
        expect(getComputedStyle(label).forcedColorAdjust, `${id} label outside forced colors`).to.equal('auto');
      }
      await resetMouse();
    }

    if (!(await enterForcedColors())) return;
    try {
      await setReducedMotion('reduce');
      for (const scheme of ['light', 'dark'] as const) {
        await setColorScheme(scheme);
        const expected = getComputedStyle(probe);

        for (const id of ids) {
          const host = root.querySelector<LyraButton>(`#${id}`)!;
          const base = host.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
          const label = host.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;

          if (supportsAdjustNone) {
            expect(getComputedStyle(base).forcedColorAdjust, `${scheme} ${id} resting base adjust`).to.equal('auto');
            expect(getComputedStyle(label).forcedColorAdjust, `${scheme} ${id} resting label adjust`).to.equal('auto');
          }

          await hoverUntilMatched(base, `${scheme} ${id} did not match :hover`);
          await waitUntil(() => getComputedStyle(base).backgroundColor === expected.backgroundColor, `${scheme} ${id} hover fill`);

          const hoveredBase = getComputedStyle(base);
          const hoveredLabel = getComputedStyle(label);
          expect(hoveredBase.backgroundColor, `${scheme} ${id} hover background`).to.equal(expected.backgroundColor);
          expect(hoveredBase.color, `${scheme} ${id} hover base color`).to.equal(expected.color);
          expect(hoveredLabel.color, `${scheme} ${id} hover label color`).to.equal(expected.color);
          expect(hoveredBase.boxShadow, `${scheme} ${id} hover shadow cleared`).to.equal('none');
          if (id !== 'link') {
            expect(hoveredBase.borderTopColor, `${scheme} ${id} hover border system color`).to.equal(expected.borderTopColor);
          }
          if (supportsAdjustNone) {
            expect(hoveredBase.forcedColorAdjust, `${scheme} ${id} hover base adjust`).to.equal('none');
            expect(hoveredLabel.forcedColorAdjust, `${scheme} ${id} hover label adjust`).to.equal('none');
          }

          // Pressing while hovered keeps Highlight/HighlightText without re-enabling the backplate.
          if (id === 'default' || id === 'brand' || id === 'outlined' || id === 'link') {
            await sendMouse({ type: 'down', button: 'left' });
            try {
              await waitUntil(() => getComputedStyle(base).outlineStyle === 'double', `${scheme} ${id} active outline`);
              const activeBase = getComputedStyle(base);
              const activeLabel = getComputedStyle(label);
              expect(activeBase.backgroundColor, `${scheme} ${id} active background`).to.equal(expected.backgroundColor);
              expect(activeBase.outlineColor, `${scheme} ${id} active outline contrasts Highlight fill`).to.equal(expected.color);
              expect(activeBase.outlineColor, `${scheme} ${id} active outline does not vanish on Highlight`).to.not.equal(activeBase.backgroundColor);
              expect(activeLabel.color, `${scheme} ${id} active label color`).to.equal(expected.color);
              if (supportsAdjustNone) {
                expect(activeBase.forcedColorAdjust, `${scheme} ${id} active base adjust`).to.equal('none');
                expect(activeLabel.forcedColorAdjust, `${scheme} ${id} active label adjust`).to.equal('none');
              }
            } finally {
              await sendMouse({ type: 'up', button: 'left' });
            }
          }

          await resetMouse();
        }
      }
    } finally {
      await resetMouse();
      await setReducedMotion('no-preference');
      await setColorScheme('no-preference');
      await setForcedColors('none');
    }
  });

  it('preserves keyboard focus-visible rings on hover and leaves disabled buttons in system forced-color paint', async () => {
    const root = await fixture<HTMLDivElement>(html`<div style="padding: 24px; display: flex; gap: 16px;">
      <style>
        #fc-probe {
          forced-color-adjust: none;
          background-color: Highlight;
          color: HighlightText;
        }
      </style>
      <span id="fc-probe">Probe</span>
      <lr-button id="enabled" variant="brand">Save changes</lr-button>
      <lr-button id="disabled" disabled>Save changes</lr-button>
    </div>`);

    if (!(await enterForcedColors())) return;
    try {
      await setReducedMotion('reduce');
      const probeBg = getComputedStyle(root.querySelector('#fc-probe')!).backgroundColor;
      const enabled = root.querySelector<LyraButton>('#enabled')!;
      const enabledBase = enabled.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const enabledLabel = enabled.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;

      await focusByKeyboard(enabledBase);
      expect(enabledBase.matches(':focus-visible')).to.equal(true);
      await hoverUntilMatched(enabledBase, 'focused button did not match :hover');
      expect(getComputedStyle(enabledBase).outlineStyle).to.equal('solid');
      if (supportsAdjustNone) {
        expect(getComputedStyle(enabledBase).forcedColorAdjust).to.equal('auto');
        expect(getComputedStyle(enabledLabel).forcedColorAdjust).to.equal('auto');
      }

      const disabled = root.querySelector<LyraButton>('#disabled')!;
      const disabledBase = disabled.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const disabledLabel = disabled.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      await hoverUntilMatched(disabledBase, 'disabled button did not match :hover');
      expect(getComputedStyle(disabledBase).backgroundColor).to.not.equal(probeBg);
      if (supportsAdjustNone) {
        expect(getComputedStyle(disabledBase).forcedColorAdjust).to.equal('auto');
        expect(getComputedStyle(disabledLabel).forcedColorAdjust).to.equal('auto');
      }
    } finally {
      await resetMouse();
      await setReducedMotion('no-preference');
      await setForcedColors('none');
    }
  });
});
