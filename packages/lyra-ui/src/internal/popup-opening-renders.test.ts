import { expect, nextFrame, waitUntil } from '@open-wc/testing';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-option.js';
import '../components/lr-popover.js';
import '../components/lr-tooltip.js';
import '../components/lr-tree-select.js';
import '../components/lr-date-input.js';
import '../components/lr-time-input.js';
import type { LyraElement } from './lyra-element.js';

type Popup = LyraElement & { show(): Promise<void>; hide(): Promise<void>; open: boolean };
const options = '<lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>';
const cases: ReadonlyArray<[string, string, string]> = [
  ['lr-select', `<lr-select label="S">${options}</lr-select>`, '[part="listbox"]'],
  ['lr-combobox', `<lr-combobox label="C">${options}</lr-combobox>`, '[part="listbox"]'],
  ['lr-popover', '<lr-popover aria-label="P"><button slot="trigger">T</button>Text</lr-popover>', '[part~="popup"]'],
  ['lr-tooltip', '<lr-tooltip content="Tip"><button>T</button></lr-tooltip>', '[part~="popup"]'],
  ['lr-tree-select', '<lr-tree-select label="T"></lr-tree-select>', '[part="popup"]'],
  ['lr-date-input', '<lr-date-input label="D"></lr-date-input>', '[part="popup"]'],
  ['lr-time-input', '<lr-time-input label="T"></lr-time-input>', '[part="popup"]'],
];

for (const [name, markup, selector] of cases) {
  it(`${name} shows and hides its placed popup, also after renders in between`, async () => {
    const holder = document.createElement('div');
    // Room on every side, so the popup keeps its preferred side.
    holder.style.padding = '200px';
    holder.innerHTML = markup;
    document.body.append(holder);
    try {
      const el = holder.firstElementChild as Popup;
      while (!(await el.updateComplete));
      const visible = (): boolean => {
        const popup = el.shadowRoot!.querySelector<HTMLElement>(selector);
        return popup !== null && !popup.hidden && getComputedStyle(popup).visibility === 'visible' && getComputedStyle(popup).opacity === '1';
      };
      const placedRenders: number[] = [];
      for (const between of [false, true]) {
        for (let i = 0; i < 2; i++) await nextFrame();
        let renders = 0;
        const controller = { hostUpdated: () => { renders++; } };
        void el.show();
        await el.updateComplete;
        el.addController(controller);
        await waitUntil(visible, `${name} shown`);
        if (!between) placedRenders.push(renders);
        el.removeController(controller);
        if (between) {
          el.requestUpdate();
          await el.updateComplete;
          expect(visible(), 'after a render').to.equal(true);
        }
        void el.hide();
        await waitUntil(() => !visible(), `${name} hidden`);
      }
      expect(placedRenders[0], 'renders between opening and the visible popup').to.equal(0);
    } finally { holder.remove(); }
  });
}
