import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-json-viewer.js';
import '../../lr-virtual-list.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';

const data = Object.fromEntries(Array.from({ length: 1500 }, (_, index) => [`key${index}`, index % 100 === 99 ? 'needle' : index]));

async function large(): Promise<LyraJsonViewer> {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer style="height: 200px" .data=${data} expand-depth="2"></lr-json-viewer>`);
  await el.updateComplete;
  return el;
}

describe('lr-json-viewer navigation that is interrupted', () => {
  it('settles a step quietly when a newer step or a removal overtakes it', async () => {
    for (let turns = 0; turns < 8; turns++) {
      const el = await large();
      expect(await el.runSearch('needle')).to.equal(15);
      const first = el.searchNext();
      for (let turn = 0; turn < turns; turn++) await Promise.resolve();
      if (turns % 2) el.remove();
      else void el.searchNext();
      expect(await first, `${turns} turns`).to.equal(true);
    }
  });

  it('keeps the scroll events of its internal list private', async () => {
    const el = await large();
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null, 'rows are windowed');
    let leaked = 0;
    for (const type of ['lr-virtual-scroll', 'lr-load-more']) {
      el.addEventListener(type, () => { leaked++; });
      el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: {} }));
    }
    expect(leaked).to.equal(0);
  });
});
