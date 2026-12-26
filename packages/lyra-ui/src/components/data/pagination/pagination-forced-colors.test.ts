import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

describe('<lr-pagination> forced-colors cues', () => {
  it('draws forced-colors boundaries, hover/active outlines, disabled GrayText, and dashed invalid page input borders', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="buttonText" style="forced-color-adjust: none; border: 1px solid ButtonText"></span>
        <span id="gray" style="forced-color-adjust: none; border: 1px solid GrayText; color: GrayText"></span>
        <lr-pagination id="pager" appearance="filled" total="100" page-size="10" page="1" style="--lr-transition-interactive: none"></lr-pagination>
        <lr-pagination id="compact" format="compact" total="100" page-size="10" page="1" style="--lr-transition-interactive: none"></lr-pagination>
      </div>`);
      const buttonText = getComputedStyle(host.querySelector('#buttonText')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const pager = host.querySelector<LyraPagination>('#pager')!;
      const compact = host.querySelector<LyraPagination>('#compact')!;
      await pager.updateComplete;
      await compact.updateComplete;

      const prevBtn = pager.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
      const nextBtn = pager.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
      expect(prevBtn.disabled).to.equal(true);
      expect(getComputedStyle(prevBtn).opacity).to.equal('1');
      expect(getComputedStyle(prevBtn).color).to.equal(gray.color);
      expect(getComputedStyle(nextBtn).borderTopColor).to.equal(buttonText.borderTopColor);

      await hoverUntilMatched(nextBtn, 'pagination next button never hovered');
      await waitUntil(() => getComputedStyle(nextBtn).outlineStyle === 'solid', 'pagination hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(nextBtn).outlineStyle === 'double', 'pagination active outline missing');
      await sendMouse({ type: 'up' });

      const pageInput = compact.shadowRoot!.querySelector<HTMLInputElement>('input[part="page-input"]')!;
      pageInput.value = '999';
      pageInput.dispatchEvent(new Event('change'));
      await compact.updateComplete;
      expect(pageInput.getAttribute('aria-invalid')).to.equal('true');
      expect(getComputedStyle(pageInput).borderTopStyle).to.equal('dashed');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
