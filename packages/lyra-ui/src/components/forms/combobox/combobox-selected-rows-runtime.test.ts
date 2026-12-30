import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { ComboboxSourceRow, LyraCombobox } from './combobox.class.js';

it('isolates a throwing selected-row value without losing later valid selection', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox multiple>
      <lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option>
    </lr-combobox>
  `);
  const hostile = { get value(): string { throw new Error('unavailable row'); }, label: 'Unavailable' };
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.selectedRows = [hostile, { value: 'b', label: 'Untrusted display' }, { value: 'b', label: 'Duplicate' }];
  await el.updateComplete;
  expect(el.value).to.deep.equal(['b']);
  expect(el.selectedRows.map(row => row.label)).to.deep.equal(['Banana']);
  expect(changes).to.equal(0);
});

it('resolves selected rows assigned after a closed remote control has mounted', async () => {
  const rows: ComboboxSourceRow[] = [{ value: 'city', label: 'City', data: { population: 50 } }];
  const queries: string[] = [];
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-combobox name="place" required source-delay="0"></lr-combobox></form>
  `);
  const el = form.querySelector<LyraCombobox>('lr-combobox')!;
  el.source = async query => { queries.push(query); return rows; };
  await el.updateComplete;
  expect(queries).to.deep.equal([]);
  el.selectedRows = [{ value: 'city', label: 'Caller title' }];
  await waitUntil(() => el.value === 'city', 'closed remote selection did not resolve');
  expect(queries).to.deep.equal(['']);
  expect(el.open).to.equal(false);
  expect(el.selectedRows[0]?.label).to.equal('City');
  expect(new FormData(form).get('place')).to.equal('city');
  expect(el.checkValidity()).to.equal(true);
  el.setCustomValidity('Choose another city');
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(el.selectedRows).to.deep.equal([]);
  expect(el.validity.customError).to.equal(true);
  expect(el.validationMessage).to.equal('Choose another city');
});

it('does not accept a pending selected-row response after the control disconnects', async () => {
  let resolveRows!: (rows: ComboboxSourceRow[]) => void;
  let calls = 0;
  let signal: AbortSignal | undefined;
  const el = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0"></lr-combobox>`);
  el.source = (_query, request) => {
    calls += 1;
    signal = request.signal;
    return new Promise(resolve => { resolveRows = resolve; });
  };
  await el.updateComplete;
  el.selectedRows = [{ value: 'late', label: 'Late' }];
  await waitUntil(() => calls === 1);
  el.remove();
  expect(signal?.aborted).to.equal(true);
  resolveRows([{ value: 'late', label: 'Late' }]);
  // wait-reason: asserting a late aborted resolution is ignored (negative assertion)
  await aTimeout(30);
  expect(el.value).to.equal('');
  expect(el.selectedRows).to.deep.equal([]);
  expect(el.open).to.equal(false);
});

it('labels committed values from preselected options, keeping the first of duplicates and skipping malformed rows', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox multiple></lr-combobox>`);
  el.source = () => new Promise<ComboboxSourceRow[]>(() => {});
  el.selectedOptions = [
    null, 'text', { label: 'No value' },
    { value: 'a', label: 'Apple', sub: 'Fruit', data: { id: 1 } }, { value: 'a', label: 'Again' },
    { value: 'b', label: ' ' },
  ] as unknown as ComboboxSourceRow[];
  el.value = ['a', 'b'];
  await el.updateComplete;
  const rows = el.selectedOptions;
  expect(rows.map(row => row.value)).to.deep.equal(['a', 'b']);
  expect(rows[0]).to.deep.include({ label: 'Apple', sub: 'Fruit' });
  expect(rows[1]!.label).to.equal('b');
  el.selectedOptions = null;
  el.value = [];
  await el.updateComplete;
  expect(el.selectedOptions).to.deep.equal([]);
});

it('resolves selected options from the slotted rows they name', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox multiple .value=${['b', 'a']}>
    <lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option></lr-combobox>`);
  await el.updateComplete;
  expect(el.selectedOptions.map(row => row.label)).to.deep.equal(['Banana', 'Apple']);
});

it('falls back to the preselected label when the label hook throws', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox multiple></lr-combobox>`);
  el.source = () => new Promise<ComboboxSourceRow[]>(() => {});
  el.selectedOptions = [{ value: 'a', label: 'Apple' }];
  el.resolveSelectedLabel = () => { throw new Error('unavailable'); };
  el.value = ['a'];
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('Apple');
});

it('passes the property name and previous value to requestUpdate when selectedOptions is assigned', async () => {
  const el = document.createElement('lr-combobox') as LyraCombobox;
  const calls: Array<readonly [PropertyKey | undefined, unknown, number]> = [];
  const originalRequestUpdate = el.requestUpdate.bind(el);
  el.requestUpdate = function (...args: Parameters<LyraCombobox['requestUpdate']>): void {
    calls.push([args[0], args[1], args.length]);
    originalRequestUpdate(...args);
  };
  el.value = 'fr';
  el.selectedOptions = [{ value: 'fr', label: 'France' }];
  const selectedCall = calls.find(([name]) => name === 'selectedOptions');
  expect(selectedCall?.[0]).to.equal('selectedOptions');
  expect(selectedCall?.[2]).to.be.at.least(2);
  expect(selectedCall?.[1]).to.deep.equal([]);
  document.body.append(el);
  try {
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    expect(input.value).to.equal('France');
  } finally {
    el.remove();
  }
});

it('keeps duplicate row data aligned while an empty value awaits its option', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox multiple>
      <lr-option value="a" .data=${1}>First</lr-option>
      <lr-option value="a" .data=${2}>Second</lr-option>
    </lr-combobox>
  `);
  el.value = ['a', '', 'a'];
  await el.updateComplete;
  expect(el.value).to.deep.equal(['a', 'a']);
  expect(el.selectedRows.map(row => row.data)).to.deep.equal([1, 2]);
  const empty = document.createElement('lr-option');
  empty.value = '';
  empty.textContent = 'None';
  el.append(empty);
  await waitUntil(() => empty.selected);
  expect(el.selectedRows.map(row => row.label)).to.deep.equal(['First', 'None', 'Second']);
});

it('keeps each live duplicate in selectedOptions alongside preselected metadata', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox multiple>
      <lr-option value="a">First</lr-option>
      <lr-option value="a">Second</lr-option>
    </lr-combobox>
  `);
  el.selectedOptions = [{ value: 'later', label: 'Pending' }];
  el.value = ['a', 'later', 'a'];
  await el.updateComplete;
  expect(el.selectedOptions.map(row => row.label)).to.deep.equal(['First', 'Pending', 'Second']);
});
