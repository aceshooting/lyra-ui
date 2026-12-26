import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';

describe('<lr-combobox> tag geometry and <lr-option> forced-colors cues', () => {
  it('keeps tag remove buttons inside their tag bounds without negative-margin overlap across pointers', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox multiple label="Fruits" .value=${['a', 'b']}>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-combobox>
    `);
    await el.updateComplete;

    const assertNonOverlapping = (minSize: number): void => {
      const tags = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="tag"]')];
      const removes = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]')];
      expect(tags.length).to.equal(2);
      expect(removes.length).to.equal(2);

      const firstTagRect = tags[0]!.getBoundingClientRect();
      const firstRemoveRect = removes[0]!.getBoundingClientRect();
      const secondTagRect = tags[1]!.getBoundingClientRect();

      expect(getComputedStyle(removes[0]!).marginTop).to.equal('0px');
      expect(getComputedStyle(removes[0]!).marginLeft).to.equal('0px');
      expect(firstRemoveRect.width).to.be.at.least(minSize);
      expect(firstRemoveRect.height).to.be.at.least(minSize);
      expect(firstRemoveRect.right).to.be.at.most(firstTagRect.right + 1);
      expect(firstRemoveRect.right).to.be.at.most(secondTagRect.left + 1);
    };

    assertNonOverlapping(24);
    const restore = forceCoarsePointer(el);
    try {
      assertNonOverlapping(44);
    } finally {
      restore();
    }
  });

  it('paints forced-colors hover/active outlines on combobox actions and option rows, and GrayText on disabled options', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText"></span>
        <lr-combobox multiple with-clear label="Fruits" .value=${['a']} style="--lr-transition-interactive: none">
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-combobox>
        <lr-option id="opt-live" value="x">Live option</lr-option>
        <lr-option id="opt-disabled" value="y" disabled>Disabled option</lr-option>
      </div>`);
      const gray = getComputedStyle(host.querySelector('#gray')!);
      const hl = getComputedStyle(host.querySelector('#hl')!);

      const combo = host.querySelector<LyraCombobox>('lr-combobox')!;
      const optLive = host.querySelector<LyraOption>('#opt-live')!;
      const optDisabled = host.querySelector<LyraOption>('#opt-disabled')!;
      await Promise.all([combo.updateComplete, optLive.updateComplete, optDisabled.updateComplete]);

      const clearBtn = combo.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      await hoverUntilMatched(clearBtn, 'combobox clear button never hovered');
      await waitUntil(() => getComputedStyle(clearBtn).outlineStyle === 'solid', 'combobox clear hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(clearBtn).outlineStyle === 'double', 'combobox clear active outline missing');
      await sendMouse({ type: 'up' });

      const liveBase = optLive.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      await hoverUntilMatched(liveBase, 'option base never hovered');
      await waitUntil(() => getComputedStyle(liveBase).outlineStyle === 'solid', 'option hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(liveBase).outlineStyle === 'double', 'option active outline missing');
      await sendMouse({ type: 'up' });

      const disabledBase = optDisabled.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(getComputedStyle(disabledBase).opacity).to.equal('1');
      expect(getComputedStyle(disabledBase).color).to.equal(gray.color);
      expect(getComputedStyle(disabledBase).backgroundColor).to.not.equal(hl.backgroundColor);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
