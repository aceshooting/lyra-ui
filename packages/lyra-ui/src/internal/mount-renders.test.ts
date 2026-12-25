import { expect, nextFrame } from '@open-wc/testing';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-option.js';
import '../components/lr-chip-group.js';
import '../components/lr-chip.js';
import '../components/lr-dropdown.js';
import '../components/lr-menu.js';
import '../components/lr-menu-item.js';
import '../components/lr-button.js';
import type { LyraElement } from './lyra-element.js';

const options = '<lr-option value="a">Alpha</lr-option><lr-option value="b" selected>Beta</lr-option>';
const cases: ReadonlyArray<[string, string, string]> = [
  ['lr-select', `<lr-select label="S">${options}</lr-select>`, '<lr-option value="c">Gamma</lr-option>'],
  ['lr-select[multiple]', `<lr-select multiple label="S">${options}</lr-select>`, '<lr-option value="c">Gamma</lr-option>'],
  ['lr-combobox', `<lr-combobox label="C">${options}</lr-combobox>`, '<lr-option value="c">Gamma</lr-option>'],
  ['lr-chip-group', '<lr-chip-group max-visible="1"><lr-chip>A</lr-chip><lr-chip>B</lr-chip></lr-chip-group>', '<lr-chip>C</lr-chip>'],
  ['lr-dropdown', '<lr-dropdown><lr-button slot="trigger">T</lr-button><lr-menu><lr-menu-item>A</lr-menu-item></lr-menu></lr-dropdown>', ''],
];

for (const [name, markup, added] of cases) {
  it(`${name} mounts with one render and renders again for a new child`, async () => {
    const holder = document.createElement('div');
    holder.innerHTML = markup;
    const el = holder.firstElementChild as LyraElement;
    const renders = new Map<Element, number>();
    for (const element of [el, ...el.querySelectorAll('lr-option')] as LyraElement[]) {
      element.addController({ hostUpdated: () => { renders.set(element, (renders.get(element) ?? 0) + 1); } });
    }
    document.body.append(holder);
    try {
      for (let i = 0; i < 3; i++) await nextFrame();
      expect([...renders].map(([element, count]) => `${element.localName} ${count}`))
        .to.deep.equal([...renders.keys()].map((element) => `${element.localName} 1`));
      if (!added) return;
      el.insertAdjacentHTML('beforeend', added);
      for (let i = 0; i < 3; i++) await nextFrame();
      expect(renders.get(el), 'a new child').to.be.greaterThan(1);
    } finally { holder.remove(); }
  });
}
