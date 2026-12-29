import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../components/lr-radio.js';
import '../components/lr-radio-group.js';
import '../components/lr-toggle.js';
import '../components/lr-toggle-group.js';
import '../components/lr-accordion.js';
import '../components/lr-accordion-item.js';
import '../components/lr-action-bar.js';
import '../components/lr-message-actions.js';

const HIDDEN = 'visibility: hidden';
const SHOWN = 'visibility: visible';

/** The ids of the items whose control is a Tab stop. */
const stops = (root: Element, name: string): string => [...root.querySelectorAll(name)]
  .filter((item) => item.shadowRoot?.querySelector('[tabindex]')?.getAttribute('tabindex') === '0')
  .map((item) => item.id).join();

for (const [owner, name, naming, itemAttribute] of [
  ['lr-radio-group', 'lr-radio', 'label="Group"', 'value'],
  ['lr-toggle-group', 'lr-toggle', 'label="Group"', 'value'],
  ['lr-accordion', 'lr-accordion-item', '', 'label'],
] as const) {
  describe(`the tab stop of ${owner}`, () => {
    const item = (id: string, style = '', extra = ''): string => `<${name} id="${id}" ${itemAttribute}="${id}" style="${style}" ${extra}>${id}</${name}>`;
    const group = (items: string, style = ''): string => `<div style="${style}"><${owner} ${naming}>${items}</${owner}></div>`;
    for (const [what, markup, expected] of [
      ['skips a hidden item', group(item('a', HIDDEN) + item('b')), 'b'],
      ['skips a collapsed item', group(item('a', 'visibility: collapse') + item('b')), 'b'],
      ['skips an item that is not displayed', group(item('a', 'display: none') + item('b')), 'b'],
      ['stays in a group that is hidden as a whole', group(item('a') + item('b'), HIDDEN), 'a'],
      ['is on the item that is shown again in a hidden group', group(item('a') + item('b', SHOWN), HIDDEN), 'b'],
      ['stays in a hidden group whose shown item is disabled', group(item('a') + item('b', SHOWN, 'disabled'), HIDDEN), 'a'],
      ['stays in a hidden group whose shown item is in a hidden part', group(`${item('a')}<div hidden>${item('b', SHOWN)}</div>`, HIDDEN), 'a'],
    ] as const) {
      // Accordion items are direct children.
      if (owner === 'lr-accordion' && markup.includes('<div hidden>')) continue;
      it(what, async () => {
        const root = await fixture<HTMLElement>(markup);
        await waitUntil(() => stops(root, name) === expected, `the stop is on "${stops(root, name)}"`);
      });
    }

    it('follows an item that is hidden and shown again', async () => {
      const root = await fixture<HTMLElement>(group(item('a') + item('b')));
      await waitUntil(() => stops(root, name) === 'a', 'the first item');
      const first = root.querySelector<HTMLElement>('#a')!;
      first.style.visibility = 'hidden';
      await waitUntil(() => stops(root, name) === 'b', 'the second item');
      root.querySelector<HTMLElement>('#b')!.style.visibility = 'hidden';
      first.style.visibility = '';
      await waitUntil(() => stops(root, name) === 'a', 'the first item again');
    });
  });
}

describe('the tab stop of a radio group in a wrapper', () => {
  it('uses a radio that is visible in a hidden wrapper', async () => {
    const root = await fixture<HTMLElement>(`<lr-radio-group label="Group">
      <div style="${HIDDEN}"><lr-radio id="a" value="a">A</lr-radio><lr-radio id="b" value="b" style="${SHOWN}">B</lr-radio></div>
      <lr-radio id="c" value="c">C</lr-radio>
    </lr-radio-group>`);
    await waitUntil(() => stops(root, 'lr-radio') === 'b', `the stop is on "${stops(root, 'lr-radio')}"`);
  });
});

describe('the tab stop in a fieldset that is disabled at first', () => {
  for (const [what, checked, expected] of [
    ['the checked radio', 'b', 'b'],
    ['the first radio when none is checked', '', 'a'],
  ] as const) {
    for (const settled of [true, false]) {
      it(`is on ${what} once the fieldset is enabled ${settled ? 'later' : 'in the same task'}`, async () => {
        const fieldset = document.createElement('fieldset');
        fieldset.disabled = true;
        fieldset.innerHTML = `<lr-radio-group label="Group">${['a', 'b'].map((id) =>
          `<lr-radio id="${id}" value="${id}" ${id === checked ? 'checked' : ''}>${id}</lr-radio>`).join('')}</lr-radio-group>`;
        (await fixture<HTMLElement>('<div></div>')).append(fieldset);
        const rendered = (): boolean => [...fieldset.querySelectorAll('lr-radio')].every((radio) => radio.shadowRoot?.querySelector('[role="radio"]'));
        if (settled) {
          await waitUntil(rendered, 'the radios render');
          expect(stops(fieldset, 'lr-radio')).to.equal('');
        }
        fieldset.disabled = false;
        await waitUntil(() => stops(fieldset, 'lr-radio') === expected, `the stop is on "${stops(fieldset, 'lr-radio')}"`);
        fieldset.disabled = true;
        await waitUntil(() => stops(fieldset, 'lr-radio') === '', 'no stop while disabled');
        fieldset.disabled = false;
        await waitUntil(() => stops(fieldset, 'lr-radio') === expected, 'the stop is back');
      });
    }
  }

  for (const toolbar of ['<lr-action-bar open count="1">', '<lr-message-actions>'] as const) {
    it(`is on one slotted button of ${toolbar} once the fieldset is enabled`, async () => {
      const name = /[\w-]+/.exec(toolbar)![0];
      const root = await fixture<HTMLElement>(`<div><fieldset disabled><fieldset>${toolbar}<button>One</button><button>Two</button></${name}></fieldset></fieldset></div>`);
      const bar = root.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>(name)!;
      await bar.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 50));
      root.querySelector('fieldset')!.disabled = false;
      const buttons = [...root.querySelectorAll('button')];
      // The toolbar owns the tabindex of each button that it can reach.
      await waitUntil(() => buttons.every((button) => button.hasAttribute('tabindex')), 'the toolbar takes the buttons');
      expect(buttons.filter((button) => button.tabIndex === 0).length).to.be.at.most(1);
    });
  }
});
