import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-tool-param-form.js';
import type { FlatToolParamSchema, LyraToolParamForm } from '../../lr-tool-param-form.js';

const schema = (properties: Record<string, unknown>, required: string[] = []): FlatToolParamSchema =>
  ({ type: 'object', properties, required }) as unknown as FlatToolParamSchema;
const mount = (s: FlatToolParamSchema): Promise<LyraToolParamForm> =>
  fixture<LyraToolParamForm>(html`<lr-tool-param-form .schema=${s}></lr-tool-param-form>`);
// Validity is published from updated(), so showing errors schedules one more update.
before(() => expectDevWarning('change-in-update'));
const all = <T extends HTMLElement = HTMLElement>(el: LyraToolParamForm, selector: string): T[] =>
  [...el.shadowRoot!.querySelectorAll<T>(selector)];
const one = <T extends HTMLElement = HTMLElement>(el: LyraToolParamForm, selector: string): T => all<T>(el, selector)[0]!;
const typeNumber = (input: HTMLElement, text: string): void => {
  const native = input.shadowRoot!.querySelector('input')!;
  native.value = text;
  native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
};

it('accepts calls made before the form has rendered', () => {
  const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
  el.schema = schema({ a: { type: 'string' } }, ['a']);
  el.name = null as unknown as string;
  el.setCustomValidity(null as unknown as string);
  expect(() => { el.focus(); el.reportValidity(); el.formResetCallback(); }).to.not.throw();
  expect(el.name).to.equal('');
});

it('ignores row and number edits that arrive after the form was disabled or the row was removed', async () => {
  const el = await mount(schema({
    n: { type: 'number' },
    rows: { type: 'array', maxItems: 2, items: { type: 'integer' } },
    flag: { type: 'boolean' },
  }));
  const add = () => one<HTMLButtonElement>(el, '[part="array-add"]');
  add().click();
  add().click();
  add().click();
  expect((el.value['rows'] as unknown[]).length).to.equal(2);
  await el.updateComplete;
  typeNumber(all(el, 'lr-number-input')[1]!, '7');
  const stale = one<HTMLButtonElement>(el, '[part="array-remove"]');
  stale.click();
  expect(el.value['rows']).to.have.lengthOf(1);
  await el.updateComplete;
  const remove = one<HTMLButtonElement>(el, '[part="array-remove"]');
  remove.click();
  remove.click();
  expect(el.value['rows']).to.deep.equal([]);
  await el.updateComplete;
  add().click();
  await el.updateComplete;
  const before = JSON.stringify(el.value);
  el.disabled = true;
  typeNumber(one(el, 'lr-number-input'), '5');
  add().dispatchEvent(new MouseEvent('click'));
  one(el, '[part="array-remove"]').dispatchEvent(new MouseEvent('click'));
  expect(JSON.stringify(el.value)).to.equal(before);
  await el.updateComplete;
  expect(() => el.focus()).to.not.throw();
});

it('leaves focus alone when the form leaves the page or changes schema before the row renders', async () => {
  const s = schema({ rows: { type: 'array', items: { type: 'string' } } });
  const swapped = await mount(s);
  one(swapped, '[part="array-add"]').click();
  swapped.schema = schema({ other: { type: 'string' } });
  await swapped.updateComplete;
  expect(all(swapped, '[part="array"]')).to.have.lengthOf(0);
  const removed = await mount(s);
  one(removed, '[part="array-add"]').click();
  removed.remove();
  await removed.updateComplete;
  expect(document.activeElement === removed).to.equal(false);
});

it('moves focus to the previous row or the add button after a removal', async () => {
  const el = await mount(schema({ rows: { type: 'array', minItems: 1, items: { type: 'string' } } }));
  el.value = { rows: ['a', 'b'] };
  await el.updateComplete;
  all<HTMLButtonElement>(el, '[part="array-remove"]')[1]!.click();
  await el.updateComplete;
  await el.updateComplete;
  expect(el.value['rows']).to.deep.equal(['a']);
  expect(el.shadowRoot!.activeElement !== null).to.equal(true);
});

it('restores a nested number default over a rejected draft and renders nested errors and descriptions', async () => {
  const el = await mount(schema({
    group: {
      type: 'object', description: 'Group help', required: ['count'],
      properties: {
        count: { type: 'integer', default: 3 },
        tags: { type: 'array', description: 'Tag help', minItems: 1, items: { type: 'string' } },
      },
    },
  }, ['group']));
  typeNumber(one(el, 'lr-number-input'), '12');
  el.value = { group: {} };
  await el.updateComplete;
  await waitUntil(() => one(el, 'lr-number-input').shadowRoot!.querySelector('input')!.value === '3', 'default not shown');
  el.value = { group: 'not an object' } as never;
  el.reportValidity();
  await el.updateComplete;
  expect(one(el, 'fieldset[part="group"]').getAttribute('aria-invalid')).to.equal('true');
  expect(all(el, '[part="error"]').length).to.be.greaterThan(0);
  expect(el.shadowRoot!.textContent).to.contain('Group help').and.to.contain('Tag help');
});
