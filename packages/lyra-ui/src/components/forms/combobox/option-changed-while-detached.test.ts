import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-select.js';
import type { LyraOption } from './option.class.js';

type Field = HTMLElement & { open: boolean; value: string; updateComplete: Promise<unknown> };

const forwarding = '<lr-option value="a" selected><slot></slot></lr-option><lr-option value="b">Plain</lr-option>';

/** Opens the field in `wrapper`, changes it while it is detached, and compares the rows after its return. */
async function reopened(kind: string, options: string, light: string, before: string, change: (wrapper: HTMLElement) => Element, after: string) {
  const root = await fixture<HTMLElement>('<div></div>');
  const wrapper = document.createElement('div');
  wrapper.innerHTML = light;
  wrapper.attachShadow({ mode: 'open' }).innerHTML = `<lr-${kind} label="Choice">${options}</lr-${kind}>`;
  const field = wrapper.shadowRoot!.firstElementChild as Field;
  const rows = (): string =>
    [...field.shadowRoot!.querySelectorAll('[part~="option"]')].map((row) => row.textContent!.replace(/\s+/g, '')).join();
  root.append(wrapper);
  await field.updateComplete;
  let changes = 0;
  field.addEventListener('lr-change', () => { changes += 1; });
  field.open = true;
  await waitUntil(() => rows() === before, `rows are ${rows()}`);
  wrapper.remove();
  root.append(change(wrapper));
  await field.updateComplete;
  field.open = true;
  await waitUntil(() => rows() === after, `rows are ${rows()} after the change`);
  expect(field.value).to.equal('a');
  expect(changes).to.equal(0);
}

for (const kind of ['select', 'combobox']) {
  describe(`lr-${kind} changed outside the document`, () => {
    it('lists the current text and label of its options', () =>
      reopened(kind, '<lr-option value="a" selected>One</lr-option><lr-option value="b">Plain</lr-option>', '', 'One,Plain', (wrapper) => {
        const [first, second] = wrapper.shadowRoot!.querySelectorAll<LyraOption>('lr-option');
        first!.firstChild!.nodeValue = 'Two';
        second!.label = 'Other';
        return wrapper;
      }, 'Two,Other'));

    it('lists the current text that a wrapper forwards', () =>
      reopened(kind, forwarding, 'One', 'One,Plain', (wrapper) => {
        wrapper.replaceChildren('Two');
        return wrapper;
      }, 'Two,Plain'));

    it('lists the text of a second wrapper that it is moved into', () =>
      reopened(kind, forwarding, '<slot></slot>', 'a,Plain', (wrapper) => {
        const outer = document.createElement('div');
        outer.textContent = 'Two';
        outer.attachShadow({ mode: 'open' }).append(wrapper);
        return outer;
      }, 'Two,Plain'));
  });
}

it('lists the current start and end content of the options of lr-combobox', () =>
  reopened('combobox', '<lr-option value="a" selected><b slot="start">S1</b>One<b slot="end">E1</b></lr-option>', '', 'S1OneE1', (wrapper) => {
    const [start, end] = wrapper.shadowRoot!.querySelectorAll('b');
    start!.firstChild!.nodeValue = 'S2';
    end!.firstChild!.nodeValue = 'E2';
    return wrapper;
  }, 'S2OneE2'));
