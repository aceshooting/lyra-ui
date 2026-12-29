import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-diff-view.js';
import type { LyraDiffView } from '../../lr-diff-view.js';

const lines = Array.from({ length: 60 }, (_, index) => index % 3 ? `short ${index}` : `long_${index}_${'x'.repeat(40 + index * 2)}`);
const text = lines.join('\n');
const changed = lines.map((line, index) => index % 7 ? line : `${line}!`).join('\n');

for (const layout of ['unified', 'split'] as const) {
  for (const maxHeight of ['', '160px']) {
    it(`starts every line at the left in right-to-left pages (${layout}, ${maxHeight || 'full height'})`, async () => {
      const box = await fixture(html`<div dir="rtl" style="inline-size: 300px">
        <lr-diff-view layout=${layout} max-height=${maxHeight} .oldText=${text} .newText=${changed}></lr-diff-view></div>`);
      const root = box.querySelector<LyraDiffView>('lr-diff-view')!.shadowRoot!;
      const rendered = () => [...root.querySelectorAll<HTMLElement>('[part="line"]')].filter((line) => line.textContent!.includes('long_'));
      await waitUntil(() => rendered().length > 2);
      for (const line of rendered()) {
        const scroller = line.closest<HTMLElement>(layout === 'split' ? '[part="side"]' : '[part="base"]')!;
        const start = () => line.getBoundingClientRect().left - scroller.getBoundingClientRect().left;
        expect(scroller.scrollLeft).to.equal(0);
        expect(start(), 'the start of the line').to.be.within(0, 24);
        scroller.scrollLeft = 100_000;
        expect(line.getBoundingClientRect().right, 'its end is within reach').to.be.at.most(scroller.getBoundingClientRect().right + 1);
        scroller.scrollLeft = 0;
      }
      if (layout === 'split') {
        const side = (name: string) => root.querySelector(`[data-side="${name}"]`)!.getBoundingClientRect().left;
        expect(side('old'), 'the old side stays first').to.be.greaterThan(side('new'));
      }
    });
  }
}

for (const layout of ['unified', 'split'] as const) {
  it(`keeps the direction of its messages when only the CSS direction is right-to-left (${layout})`, async () => {
    const box = await fixture(html`<div style="direction: rtl; inline-size: 300px">
      <lr-diff-view copyable context-lines="1" layout=${layout} .oldText=${text} .newText=${changed}></lr-diff-view></div>`);
    const root = box.querySelector<LyraDiffView>('lr-diff-view')!.shadowRoot!;
    await waitUntil(() => root.querySelector('[data-type="fold"]') !== null);
    const direction = (selector: string) => getComputedStyle(root.querySelector(selector)!).direction;
    expect([direction('[part="copy-button"]'), direction('[data-type="fold"]')]).to.deep.equal(['rtl', 'rtl']);
    expect([direction(layout === 'split' ? '[part="side"]' : '[part="base"]'), direction('[data-type="equal"]')]).to.deep.equal(['ltr', 'ltr']);
  });
}
