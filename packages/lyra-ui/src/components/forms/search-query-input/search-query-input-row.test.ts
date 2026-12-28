import { expect, fixture, html } from '@open-wc/testing';
import type { LyraCombobox } from '../../lr-combobox.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-search-query-input.js';

const height = (el: Element, part: string): number =>
  el.shadowRoot!.querySelector(`[part~="${part}"]`)!.getBoundingClientRect().height;

for (const [size, expected] of [['2xs', 20], ['xs', 24], ['s', 32]] as const) {
  it(`keeps rows with actions at the shared height at size ${size}`, async () => {
    const search = await fixture(html`<lr-search-query-input size=${size} label="Search" clearable value="open"></lr-search-query-input>`);
    expect(height(search, 'input-wrapper'), 'search').to.be.closeTo(expected, 0.1);
    const combobox = await fixture<LyraCombobox>(html`<lr-combobox size=${size} label="Fruit" clearable>
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>`);
    await combobox.updateComplete;
    expect(height(combobox, 'clear-button'), 'clear target').to.be.at.least(24);
    expect(height(combobox, 'combobox'), 'combobox').to.be.closeTo(expected, 0.1);
  });
}

it('dims the actions of a disabled search field once', async () => {
  const search = await fixture(html`<lr-search-query-input disabled label="Search" clearable value="open"></lr-search-query-input>`);
  const row = search.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
  const once = Number(getComputedStyle(row).getPropertyValue('--lr-opacity-disabled'));
  expect(once).to.be.greaterThan(0).and.lessThan(1);
  const actions = [...row.querySelectorAll<HTMLElement>('button')];
  expect(actions.length).to.be.greaterThan(0);
  for (const action of actions) {
    let opacity = 1;
    for (let node: Element | null = action; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    expect(opacity, action.getAttribute('part')!).to.be.closeTo(once, 0.001);
  }
});
