import { expect, fixture, html } from '@open-wc/testing';
import type { LyraEnvList } from '../../lr-env-list.js';
import '../../lr-env-list.js';

it('omits incomplete environment records without reserving their names or rendering their values', async () => {
  const element = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
  Reflect.set(element, 'entries', [null, {}, { name: 7, value: 'Invalid name' },
    { name: 'MODE', value: false }, { name: 'MODE', value: 'production', secret: false }]);
  await element.updateComplete;
  expect(element.entries).to.deep.equal([{ name: 'MODE', value: 'production', secret: false }]);
  expect(Object.isFrozen(element.entries)).to.equal(true);
  expect(Object.isFrozen(element.entries[0])).to.equal(true);
  expect(Array.from(element.shadowRoot!.querySelectorAll('[part="name"]'), row => row.textContent?.trim()))
    .to.deep.equal(['MODE']);
  expect(Array.from(element.shadowRoot!.querySelectorAll('[part="value"]'), row => row.textContent?.trim()))
    .to.deep.equal(['production']);
  expect(element.shadowRoot!.querySelectorAll('[part="reveal-button"]').length).to.equal(0);
  element.entries = [{ name: 'MODE', value: 'development', secret: false }];
  await element.updateComplete;
  expect(element.shadowRoot!.querySelector('[part="value"]')?.textContent?.trim()).to.equal('development');
});

it('rejects callable functions and reads own data properties once without invoking getters', async () => {
  const element = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
  let getterCalls = 0;
  const callable = Object.assign(function FN_ENV() {}, { value: 'ignored', secret: false });
  const getterRow = {};
  Object.defineProperty(getterRow, 'name', { enumerable: true, get() { getterCalls++; return 'BAD_NAME'; } });
  Object.defineProperty(getterRow, 'value', { enumerable: true, get() { getterCalls++; return 'BAD_VALUE'; } });
  const getterSecretRow = { name: 'BAD_SECRET', value: 'ok' };
  Object.defineProperty(getterSecretRow, 'secret', { enumerable: true, get() { getterCalls++; return true; } });
  const getterIndexArray = [{ name: 'GOOD', value: 'yes', secret: true }] as unknown[];
  Object.defineProperty(getterIndexArray, 1, { enumerable: true, get() { getterCalls++; return { name: 'INDEX_GETTER', value: 'no' }; } });
  getterIndexArray.push(callable, getterRow, getterSecretRow);

  Reflect.set(element, 'entries', getterIndexArray);
  await element.updateComplete;

  expect(getterCalls).to.equal(0);
  expect(element.entries).to.deep.equal([{ name: 'GOOD', value: 'yes', secret: true }]);
});
