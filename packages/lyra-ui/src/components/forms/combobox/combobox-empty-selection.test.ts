import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import type { LyraCombobox } from '../../lr-combobox.js';

for (const asyncCatalog of [false, true]) {
  it(`treats a bound empty string as no selection with a ${asyncCatalog ? 'remote' : 'local'} catalog`, async () => {
    const source = asyncCatalog ? async () => [{ value: 'a', label: 'Apple' }] : undefined;
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-combobox name="pick" required with-unknown-option placeholder="Choose" source-delay="0"
        .value=${''} .source=${source}>${asyncCatalog ? null : html`<lr-option value="a">Apple</lr-option>`}</lr-combobox></form>
    `);
    const el = form.querySelector<LyraCombobox>('lr-combobox')!;
    await el.show();
    const root = el.shadowRoot!;
    await waitUntil(() => !!root.querySelector('[data-value="a"]'));
    expect(root.querySelectorAll('[data-unknown-value]').length).to.equal(0);
    await el.hide();
    const assertEmpty = () => {
      expect(root.querySelectorAll('[part="unknown-value"]').length).to.equal(0);
      expect(el.input!.value).to.equal('');
      expect(el.input!.placeholder).to.equal('Choose');
      expect(el.selectedRows).to.deep.equal([]);
      expect(el.validity.valueMissing).to.equal(true);
      expect(el.matches(':state(blank)')).to.equal(true);
      expect(new FormData(form).getAll('pick')).to.deep.equal(['']);
    };
    assertEmpty();
    for (const key of ['a', 'missing']) {
      el.value = key;
      await el.updateComplete;
      expect(el.validity.valid).to.equal(true);
      expect(root.querySelectorAll('[part="unknown-value"]').length).to.equal(key === 'missing' ? 1 : 0);
      el.value = '';
      await el.updateComplete;
      assertEmpty();
    }
    el.defaultValue = '';
    el.value = 'a';
    form.reset();
    await el.updateComplete;
    assertEmpty();
  });
}

it('resolves a bound empty value when a matching source row arrives and retains its label', async () => {
  let finish!: (rows: { value: string; label: string }[]) => void;
  const rows = new Promise<{ value: string; label: string }[]>(resolve => { finish = resolve; });
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox required placeholder="Choose" .source=${() => rows} source-delay="0" .value=${''}></lr-combobox>
  `);
  expect(el.validity.valueMissing).to.equal(true);
  finish([{ value: '', label: 'None' }]);
  await waitUntil(() => el.selectedRows[0]?.label === 'None');
  expect(el.input!.value).to.equal('None');
  expect(el.validity.valid).to.equal(true);
});

it('matches a late slotted empty option and updates required validity when it leaves', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox required placeholder="Choose" .value=${''}></lr-combobox>
  `);
  el.reportValidity();
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  const option = document.createElement('lr-option');
  option.value = '';
  option.textContent = 'None';
  el.append(option);
  await waitUntil(() => option.selected && el.validity.valid);
  await el.hide();
  expect(el.input!.value).to.equal('None');
  expect(el.validity.valid).to.equal(true);
  expect(el.hasAttribute('data-invalid')).to.equal(false);
  option.remove();
  await waitUntil(() => el.validity.valueMissing);
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  expect(el.input!.placeholder).to.equal('Choose');
  expect(el.shadowRoot!.querySelectorAll('[part="unknown-value"]').length).to.equal(0);
  el.formStateRestoreCallback('[""]', 'restore');
  expect(el.validity.valueMissing).to.equal(true);
  el.value = null;
  const fresh = document.createElement('lr-option');
  fresh.value = '';
  fresh.textContent = 'None';
  const collected = oneEvent(el.shadowRoot!.querySelector('slot:not([name])')!, 'slotchange');
  el.append(fresh);
  await collected;
  await el.updateComplete;
  expect(el.selectedRows).to.deep.equal([]);
});

it('retains the selected empty source row across a search and another binding write', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox required source-delay="0" .value=${''} .source=${async (query: string) =>
      query ? [{ value: 'a', label: 'Apple' }] : [{ value: '', label: 'None' }]
    }></lr-combobox>
  `);
  await waitUntil(() => el.selectedRows[0]?.label === 'None');
  await el.show();
  el.inputValue = 'Apple';
  await waitUntil(() => !!el.shadowRoot!.querySelector('[data-value="a"]'));
  el.value = '';
  await el.updateComplete;
  expect(el.selectedRows.map(row => row.label)).to.deep.equal(['None']);
  expect(el.validity.valid).to.equal(true);
  el.value = null;
  expect(el.selectedRows).to.deep.equal([]);
  expect(el.validity.valueMissing).to.equal(true);
});

it('tracks an existing slotted option as its value changes to and from the bound empty key', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox required .value=${''}><lr-option value="a">None</lr-option></lr-combobox>
  `);
  const option = el.querySelector('lr-option')!;
  expect(el.validity.valueMissing).to.equal(true);
  option.value = '';
  await waitUntil(() => el.validity.valid);
  expect(option.selected).to.equal(true);
  expect(el.input!.value).to.equal('None');
  option.value = 'b';
  await waitUntil(() => el.validity.valueMissing);
  expect(option.selected).to.equal(false);
});

for (const remote of [false, true]) {
  it(`submits a later ${remote ? 'source row' : 'option'} with an empty value in a multiple selection`, async () => {
    let finish!: (rows: { value: string; label: string }[]) => void;
    const rows = new Promise<{ value: string; label: string }[]>(resolve => { finish = resolve; });
    const form = await fixture<HTMLFormElement>(html`<form><lr-combobox name="pick" multiple required source-delay="0"
      .source=${remote ? () => rows : undefined} .value=${['']}></lr-combobox></form>`);
    const el = form.querySelector<LyraCombobox>('lr-combobox')!;
    const submitted = () => new FormData(form).getAll('pick');
    expect(submitted()).to.deep.equal([]);
    expect(el.validity.valueMissing).to.equal(true);
    const option = document.createElement('lr-option');
    option.value = '';
    option.textContent = 'None';
    if (remote) finish([{ value: '', label: 'None' }]);
    else el.append(option);
    await waitUntil(() => el.validity.valid, 'still missing');
    expect(submitted()).to.deep.equal(['']);
    if (remote) return;
    el.value = ['b', ''];
    await el.updateComplete;
    expect(submitted()).to.deep.equal(['b', '']);
    option.remove();
    await waitUntil(() => submitted().length === 1, 'the removed option is still submitted');
    expect(submitted()).to.deep.equal(['b']);
  });
}

it('keeps the whole default of a template that binds defaultValue before multiple', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-combobox name="pick" .defaultValue=${['a', 'c']} .multiple=${true}>
    <lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option><lr-option value="c">Cherry</lr-option></lr-combobox></form>`);
  const el = form.querySelector<LyraCombobox>('lr-combobox')!;
  const state = () => [el.defaultValue, el.value, new FormData(form).getAll('pick')];
  expect(state()).to.deep.equal([['a', 'c'], ['a', 'c'], ['a', 'c']]);
  el.value = ['b'];
  form.reset();
  await el.updateComplete;
  expect(state()).to.deep.equal([['a', 'c'], ['a', 'c'], ['a', 'c']]);
});
