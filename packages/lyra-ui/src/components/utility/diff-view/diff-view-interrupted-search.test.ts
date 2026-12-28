import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-diff-view.js';
import '../../lr-virtual-list.js';
import type { LyraDiffView } from '../../lr-diff-view.js';

const lines = (count: number, mark = ''): string =>
  Array.from({ length: count }, (_, index) => `line ${index}${index === count - 5 ? mark : ''}`).join('\n');

async function large(): Promise<LyraDiffView> {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view style="height: 200px" .oldText=${lines(2500)} .newText=${lines(2500, ' needle')}></lr-diff-view>`);
  await el.updateComplete;
  return el;
}

describe('lr-diff-view searches that are interrupted', () => {
  it('settles when it leaves the page at any point while revealing a match', async () => {
    for (let turns = 0; turns < 8; turns++) {
      const el = await large();
      const pending = el.search('needle');
      for (let turn = 0; turn < turns; turn++) await Promise.resolve();
      el.remove();
      expect([0, 1], `${turns} turns`).to.include(await pending);
    }
    const settled = await large();
    expect(await settled.search('needle')).to.equal(1);
  });

  it('ends at the newer of a search and an anchor jump', async () => {
    const shows = (el: LyraDiffView, text: string): boolean =>
      [...el.shadowRoot!.querySelectorAll('[part~="line"]')].some((line) => line.textContent!.includes(text));
    const jump = await large();
    const searched = jump.search('needle');
    const jumped = jump.scrollToAnchor({ kind: 'line-range', start: 1200 });
    expect(await jumped).to.equal(true);
    expect(await searched).to.equal(1);
    // wait-reason: a late scroll of the older request must not follow the newer one.
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect([shows(jump, 'line 1199'), shows(jump, 'needle')]).to.deep.equal([true, false]);

    const search = await large();
    const older = search.scrollToAnchor({ kind: 'line-range', start: 1200 });
    expect(await search.search('needle')).to.equal(1);
    await older;
    // wait-reason: a late scroll of the older request must not follow the newer one.
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(shows(search, 'needle')).to.equal(true);
  });

  it('resolves only the newest of two overlapping searches', async () => {
    const el = await large();
    const first = el.search('needle');
    const second = el.search('line 7');
    expect(await first).to.equal(0);
    expect(await second).to.be.greaterThan(0);
  });
});
