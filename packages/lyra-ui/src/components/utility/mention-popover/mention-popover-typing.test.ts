import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { caretClientRect } from '../../../internal/text-caret-rect.js';
import '../../lr-mention-popover.js';
import type { LyraMentionPopover } from '../../lr-mention-popover.js';

const settled = async (): Promise<void> => {
  for (let frame = 0; frame < 4; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
};

for (const dir of ['ltr', 'rtl'] as const) {
  it(`measures the caret once per key and keeps the open list at it in ${dir}`, async () => {
    const runtime = await import('../../../internal/positioner.js');
    let placements = 0;
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
      place: (...args) => { placements += 1; return runtime.placeAnchoredSurface(...args); },
      placeSession: (...args) => { placements += 1; return runtime.placeAnchoredSurfaceSession(...args); },
      trackRect: runtime.trackRect,
    }));
    const root = await fixture<HTMLElement>(html`<div dir=${dir} style="block-size: 300px; overflow: auto">
      <div style="block-size: 60px"></div>
      <textarea aria-label="Message" style="display: block; margin-inline: 200px; inline-size: 300px; block-size: 80px; font: 16px monospace"></textarea>
      <div style="block-size: 600px"></div><lr-mention-popover></lr-mention-popover></div>`);
    const area = root.querySelector('textarea')!;
    const el = root.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    let mirrors = 0;
    const observer = new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) if (node instanceof HTMLElement && node.style.left === '-9999px') mirrors += 1;
      }
    });
    const atCaret = async (after: string): Promise<void> => {
      const gap = (): number => {
        const [box, caret] = [list.getBoundingClientRect(), caretClientRect(area)!];
        return Math.max(Math.abs((dir === 'ltr' ? box.left : box.right) - caret.left), Math.abs(box.top - caret.bottom - 4));
      };
      await waitUntil(() => gap() < 2, `the list is at the caret after ${after}`).catch(() => undefined);
      expect(gap(), `distance from the caret after ${after}`).to.be.lessThan(2);
    };
    try {
      el.anchor = area;
      el.items = ['alice', 'alina', 'albert'].map((label) => ({ suggestionId: label, label }));
      area.addEventListener('input', () => { el.query = area.value.slice(area.value.indexOf('@') + 1); });
      await focusByKeyboard(area);
      await sendKeys({ type: 'Hello @' });
      el.open = true;
      await el.updateComplete;
      await atCaret('opening');
      await settled();

      placements = 0;
      let hides = 0;
      const styles = new MutationObserver(() => { if (list.style.visibility === 'hidden') hides += 1; });
      styles.observe(list, { attributes: true, attributeFilter: ['style'] });
      observer.observe(document.body, { childList: true });
      for (const key of ['a', 'l', 'i']) {
        await sendKeys({ press: key });
        await settled();
      }
      styles.disconnect();
      expect([placements, hides], 'placements started and times hidden').to.deep.equal([0, 0]);
      expect(mirrors, 'caret measurements for three keys').to.be.within(1, 3);
      await atCaret('typing');

      await settled();
      mirrors = 0;
      root.scrollTop = 30;
      await atCaret('scrolling');
      await settled();
      expect(mirrors, 'caret measurements while scrolling').to.equal(0);

      area.style.inlineSize = '90px';
      await atCaret('resizing');

      el.open = false;
      await el.updateComplete;
      el.open = true;
      await el.updateComplete;
      await atCaret('opening again');
      el.remove();
      await settled();
      expect(document.querySelectorAll('body > div[style*="-9999px"]').length, 'elements left behind').to.equal(0);
    } finally {
      observer.disconnect();
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
  });
}

it('measures the caret again when a font changes the size of the text', async () => {
  const area = await fixture<HTMLTextAreaElement>(html`<textarea style="inline-size: 300px; block-size: 80px; font: 16px monospace">Hello world</textarea>`);
  const before = caretClientRect(area, 11)!.left;
  area.style.fontSize = '24px';
  expect(caretClientRect(area, 11)!.left).to.be.greaterThan(before + 10);
});
