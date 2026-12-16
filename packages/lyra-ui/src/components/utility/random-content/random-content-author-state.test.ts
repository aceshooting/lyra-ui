import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-random-content.js';
import type { LyraRandomContent } from '../../lr-random-content.js';

describe('lr-random-content author state', () => {
  it('keeps its selection over author writes, ignores nested ones, and restores the latest on removal', async () => {
    const el = await fixture<LyraRandomContent>(html`<lr-random-content mode="sequence">
      <p id="one">One</p><p id="two">Two <span id="nested">more</span></p></lr-random-content>`);
    const [one, two, nested] = ['#one', '#two', '#nested'].map((id) => el.querySelector<HTMLElement>(id)!);
    await waitUntil(() => two!.hidden);
    expect(one!.hidden).to.equal(false);
    nested!.hidden = true;
    await Promise.resolve();
    expect(nested!.hidden).to.equal(true);
    one!.hidden = true;
    await waitUntil(() => !one!.hidden, 'the selected item stays shown');
    two!.setAttribute('aria-hidden', 'false');
    await waitUntil(() => two!.getAttribute('aria-hidden') === 'true');
    el.remove();
    expect(one!.hidden, 'the author asked for this item to be hidden').to.equal(true);
    expect(two!.hidden).to.equal(false);
    expect(two!.getAttribute('aria-hidden')).to.equal('false');
  });

  it('selects again when the number of shown items changes', async () => {
    const el = await fixture<LyraRandomContent>(html`<lr-random-content mode="sequence"><p>A</p><p>B</p><p>C</p></lr-random-content>`);
    const shown = (): number => [...el.children].filter((child) => !(child as HTMLElement).hidden).length;
    await waitUntil(() => shown() === 1);
    el.items = 2;
    await el.updateComplete;
    expect(shown()).to.equal(2);
  });
});
