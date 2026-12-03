import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import type { ComboboxSourceRow, LyraCombobox } from '../../lr-combobox.js';

const inputOf = (el: LyraCombobox): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
const optionCount = (el: LyraCombobox): number => el.shadowRoot!.querySelectorAll('[part="option"]').length;
const loading = (el: LyraCombobox): boolean => el.shadowRoot!.querySelector('[part~="loading"]') !== null;
const key = (el: LyraCombobox, key: string): void => {
  inputOf(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const typeQuery = (el: LyraCombobox, text: string): void => {
  const input = inputOf(el);
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
};

it('hides old source options during debounce and rejects an immediate stale click or Enter', async () => {
  let complete!: (rows: readonly ComboboxSourceRow[]) => void;
  let calls = 0;
  const source = (query: string) => {
    calls += 1;
    return query === ''
      ? Promise.resolve([{ value: 'old', label: 'Old result' }])
      : new Promise<readonly ComboboxSourceRow[]>(resolve => { complete = resolve; });
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionCount(el) === 1);
  const oldOption = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
  const requests: string[] = [];
  el.addEventListener('lr-change-request', event => requests.push(String(event.detail.value)));
  el.sourceDelay = 10_000;

  typeQuery(el, 'new');
  // This is the old DOM, before Lit has removed the previous query's option.
  oldOption.click();
  key(el, 'ArrowDown');
  key(el, 'Enter');
  expect(requests).to.deep.equal([]);
  expect(el.value).to.equal('');
  await el.updateComplete;
  expect(calls).to.equal(1);
  expect(optionCount(el)).to.equal(0);
  expect(loading(el)).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="listbox"]')!.getAttribute('aria-busy')).to.equal('true');
  expect(inputOf(el).hasAttribute('aria-activedescendant')).to.equal(false);
  expect(el.loading).to.equal(false);

  el.refresh();
  await waitUntil(() => calls === 2);
  expect(loading(el)).to.equal(true);
  complete([{ value: 'new', label: 'New result' }]);
  await waitUntil(() => optionCount(el) === 1 && !loading(el));
  key(el, 'ArrowDown');
  key(el, 'Enter');
  expect(el.value).to.equal('new');
});

it('uses the same debounce handoff for a dataSource adapter', async () => {
  const calls: string[] = [];
  const dataSource = ({ query }: { query: string }) => {
    calls.push(query);
    return [{ value: query || 'first', label: query || 'First choice' }];
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0" .dataSource=${dataSource}></lr-combobox>
  `);
  await waitUntil(() => optionCount(el) === 1);
  el.sourceDelay = 10_000;
  typeQuery(el, 'later');
  await el.updateComplete;
  expect(calls).to.deep.equal(['']);
  expect(loading(el)).to.equal(true);
  expect(optionCount(el)).to.equal(0);
  el.reload();
  await waitUntil(() => optionCount(el) === 1 && !loading(el));
  expect(calls).to.deep.equal(['', 'later']);
  expect(el.shadowRoot!.querySelector('[part="option"]')!.getAttribute('data-value')).to.equal('later');
});

it('rejects a remaining option click as soon as the popup closes', async () => {
  const source = async () => [{ value: 'ready', label: 'Ready' }];
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionCount(el) === 1);
  const option = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
  el.open = false;
  expect(option.isConnected).to.equal(true);
  option.click();
  expect(el.value).to.equal('');
});

it('ignores a result when reading it synchronously changes the query', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0"></lr-combobox>
  `);
  let obsoleteSignal: AbortSignal | undefined;
  el.source = async (query, { signal }) => {
    if (query === 'replacement') return [{ value: 'replacement', label: 'Replacement' }];
    return {
      get rows() {
        obsoleteSignal = signal;
        typeQuery(el, 'replacement');
        return [{ value: 'obsolete', label: 'Obsolete' }];
      },
      total: 99,
    };
  };
  await waitUntil(() => obsoleteSignal !== undefined && optionCount(el) === 1 && !loading(el));
  expect(obsoleteSignal!.aborted).to.equal(true);
  expect(el.sourceTotal).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="option"]')!.getAttribute('data-value')).to.equal('replacement');
});

it('keeps previous source rows during debounce by default', async () => {
  const source = async () => [{ value: 'old', label: 'Old result' }];
  const el = await fixture<LyraCombobox>(html`<lr-combobox open source-delay="0" .source=${source}></lr-combobox>`);
  await waitUntil(() => optionCount(el) === 1);
  el.sourceDelay = 10_000;
  typeQuery(el, 'later');
  await el.updateComplete;
  expect(el.staleResults).to.equal('keep');
  expect(optionCount(el)).to.equal(1);
  expect(loading(el)).to.equal(false);
});

it('leaves an unchanged query available and clears pending UI on close or below-minimum input', async () => {
  const calls: string[] = [];
  const source = async (query: string) => {
    calls.push(query);
    return [{ value: 'result', label: 'Result' }];
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionCount(el) === 1);
  el.sourceDelay = 10_000;

  typeQuery(el, '');
  await el.updateComplete;
  expect(optionCount(el)).to.equal(1);
  expect(loading(el)).to.equal(false);

  typeQuery(el, 'draft');
  await el.updateComplete;
  expect(loading(el)).to.equal(true);
  await el.hide();
  expect(loading(el)).to.equal(false);

  el.minQueryLength = 2;
  el.inputValue = 'eligible';
  void el.show();
  await el.updateComplete;
  expect(loading(el)).to.equal(true);
  typeQuery(el, 'x');
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(loading(el)).to.equal(false);
  expect(inputOf(el).value).to.equal('x');
  expect(calls).to.deep.equal(['']);
});


it('aborts an in-flight provider on close and ignores a result that still resolves', async () => {
  let complete!: (rows: readonly ComboboxSourceRow[]) => void;
  let signal: AbortSignal | undefined;
  const source = (_query: string, context: { signal: AbortSignal }) => {
    signal = context.signal;
    return new Promise<readonly ComboboxSourceRow[]>(resolve => { complete = resolve; });
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open stale-results="loading" source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => signal !== undefined && loading(el));
  await el.hide();
  expect(signal!.aborted).to.equal(true);
  expect(loading(el)).to.equal(false);
  complete([{ value: 'late', label: 'Late result' }]);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.sourceTotal).to.equal(0);
});
