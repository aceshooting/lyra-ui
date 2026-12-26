import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-artifact-panel.js';
import type { LyraArtifactPanel } from '../../lr-artifact-panel.js';

describe('<lr-artifact-panel> coarse-pointer touch floor and forced colors', () => {
  it('enforces a 44px touch target on view-toggle and version navigation controls under coarse pointers', async () => {
    const el = await fixture<LyraArtifactPanel>(html`
      <lr-artifact-panel
        .versions=${[{ id: 'v1', label: 'Draft' }, { id: 'v2', label: 'Final' }]}
        active-version-id="v1"
      >
        <div>Preview</div>
        <pre slot="code">const x = 1;</pre>
      </lr-artifact-panel>
    `);
    await el.updateComplete;

    const viewButtons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="view-button"]')];
    const prevButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="version-previous"]')!;
    const nextButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="version-next"]')!;
    expect(viewButtons.length).to.equal(2);

    const restore = forceCoarsePointer(el);
    try {
      for (const button of [...viewButtons, prevButton, nextButton]) {
        const rect = button.getBoundingClientRect();
        expect(rect.width).to.be.at.least(44);
        expect(rect.height).to.be.at.least(44);
      }
    } finally {
      restore();
    }
  });

  it('paints forced-colors pressed, hover, active, and disabled cues on header controls', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText;"></span>
        <lr-artifact-panel data-lr-theme-scope id="enabled" style="--lr-transition-fast: 0s">
          <div>Preview</div>
          <pre slot="code">code</pre>
        </lr-artifact-panel>
        <lr-artifact-panel id="disabled" disabled>
          <div>Preview</div>
          <pre slot="code">code</pre>
        </lr-artifact-panel>
      </div>`);
      const hl = getComputedStyle(root.querySelector('#hl')!);
      const gray = getComputedStyle(root.querySelector('#gray')!);
      const enabled = root.querySelector<LyraArtifactPanel>('#enabled')!;
      const disabled = root.querySelector<LyraArtifactPanel>('#disabled')!;
      await enabled.updateComplete;
      await disabled.updateComplete;

      const [previewBtn, codeBtn] = [...enabled.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="view-button"]')];
      expect(getComputedStyle(previewBtn!).backgroundColor).to.equal(hl.backgroundColor);
      expect(getComputedStyle(previewBtn!).color).to.equal(hl.color);

      await hoverUntilMatched(codeBtn!, 'view button never hovered');
      await waitUntil(() => getComputedStyle(codeBtn!).outlineStyle === 'solid', 'view button hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(codeBtn!).outlineStyle === 'double', 'view button active outline missing');
      await sendMouse({ type: 'up' });
      await settlePointer();

      const disabledPressed = disabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="view-button"][aria-pressed="true"]')!;
      expect(getComputedStyle(disabledPressed).color).to.equal(gray.color);
      expect(getComputedStyle(disabledPressed).backgroundColor).to.not.equal(hl.backgroundColor);
      expect(getComputedStyle(disabledPressed).opacity).to.equal('1');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
