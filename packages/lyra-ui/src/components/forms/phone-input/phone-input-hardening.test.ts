import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import type { LyraPhoneInput, LyraPhoneNumberAdapter } from '../../lr-phone-input.js';
import '../../lr-phone-input.js';

const adapter: LyraPhoneNumberAdapter = {
  countries: [{ code: 'LU', callingCode: '352' }],
  parse: (input) => {
    const digits = input.replace(/\D/g, '');
    return digits ? { status: 'valid', formatted: digits, e164: `+352${digits}` } : { status: 'empty', formatted: input };
  },
};
const settle = async (el: LyraPhoneInput) => { await el.updateComplete; await aTimeout(0); await el.updateComplete; };

it('restores closed-set defaults when their attributes are removed', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone" label-display="hidden"
    label-placement="start" appearance="filled"></lr-phone-input>`);
  el.removeAttribute('label-display');
  el.removeAttribute('label-placement');
  el.removeAttribute('appearance');
  await el.updateComplete;
  expect([el.labelDisplay, el.labelPlacement, el.appearance]).to.deep.equal(['visible', 'top', 'outlined']);
});

it('installs an adapter whose countries getter throws, with no country rows', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone"></lr-phone-input>`);
  const hostile = {
    get countries(): never { throw new Error('hostile'); },
    parse: adapter.parse,
  } as LyraPhoneNumberAdapter;
  expect(() => { el.adapter = hostile; }).to.not.throw();
  expect(el.adapter).to.equal(hostile);
  el.value = '123';
  await settle(el);
  expect(el.value).to.equal('+352123');
  expect(el.country).to.equal('');
});

it('keeps a pristine control following its default when a new adapter re-reads the text', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone" value="12345"></lr-phone-input>`);
  el.adapter = adapter;
  await settle(el);
  expect(el.value).to.equal('+35212345');
  el.setAttribute('value', '67890');
  await settle(el);
  expect(el.value).to.equal('+35267890');
});

it('revalidates as soon as readonly changes, before the next render', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone" required .adapter=${adapter}></lr-phone-input>`);
  el.reportValidity();
  el.readonly = true;
  expect(el.checkValidity()).to.equal(true);
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  el.readonly = false;
  expect(el.checkValidity()).to.equal(false);
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
});

it('treats text as invalid while the adapter has no parser', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone"></lr-phone-input>`);
  el.adapter = { countries: adapter.countries } as unknown as LyraPhoneNumberAdapter;
  el.value = '123';
  await settle(el);
  expect(el.checkValidity()).to.equal(false);
});

it('omits an emptied input mode', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone"></lr-phone-input>`);
  el.inputMode = '';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="input"]')!.hasAttribute('inputmode')).to.equal(false);
});
