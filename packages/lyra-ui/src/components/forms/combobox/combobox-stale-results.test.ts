import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import type { ComboboxSourceRow, LyraCombobox } from '../../lr-combobox.js';

const inputOf = (el: LyraCombobox): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
const optionCount = (el: LyraCombobox): number => el.shadowRoot!.querySelectorAll('[part="option"]').length;
const optionValues = (el: LyraCombobox): string[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]'), (node) => node.dataset['value'] ?? '');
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

it('drops a late answer to a dismissed query while closed under stale-results="keep" and never flashes it on reopen', async () => {
  const calls: string[] = [];
  let resolveRare!: (rows: readonly ComboboxSourceRow[]) => void;
  const source = (query: string) => {
    calls.push(query);
    if (query === 'rare') {
      return new Promise<readonly ComboboxSourceRow[]>((resolve) => { resolveRare = resolve; });
    }
    return Promise.resolve([
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta' },
    ]);
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionValues(el).join(',') === 'a,b');
  typeQuery(el, 'rare');
  await waitUntil(() => calls.includes('rare') && el.matches(':state(loading)'));

  await el.hide();
  expect(el.inputValue).to.equal('');
  expect(el.matches(':state(loading)')).to.equal(false);
  expect(el.sourceTotal).to.equal(0);

  resolveRare([{ value: 'rare-1', label: 'Rare Only' }]);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.sourceTotal).to.equal(0);
  expect(el.matches(':state(loading)')).to.equal(false);

  el.sourceDelay = 10_000;
  await el.show();
  await el.updateComplete;
  expect(optionValues(el)).to.deep.equal([]);

  el.refresh();
  await waitUntil(() => optionValues(el).join(',') === 'a,b');
  expect(calls).to.deep.equal(['', 'rare', '']);
  expect(optionValues(el)).to.deep.equal(['a', 'b']);
});

it('never keeps or flashes a late answer when an empty query had not resolved before close', async () => {
  const calls: string[] = [];
  const emptyResolvers: Array<(rows: readonly ComboboxSourceRow[]) => void> = [];
  let resolveRare!: (rows: readonly ComboboxSourceRow[]) => void;
  const source = (query: string) => {
    calls.push(query);
    if (query === 'rare') {
      return new Promise<readonly ComboboxSourceRow[]>((resolve) => { resolveRare = resolve; });
    }
    return new Promise<readonly ComboboxSourceRow[]>((resolve) => { emptyResolvers.push(resolve); });
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox source-delay="0" .source=${source}></lr-combobox>
  `);
  el.open = true;
  await waitUntil(() => emptyResolvers.length === 1);
  typeQuery(el, 'rare');
  await waitUntil(() => calls.includes('rare'));

  await el.hide();
  expect(el.matches(':state(loading)')).to.equal(false);
  resolveRare([{ value: 'rare-1', label: 'Rare Only' }]);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.sourceTotal).to.equal(0);
  expect(el.matches(':state(loading)')).to.equal(false);

  await el.show();
  await waitUntil(() => emptyResolvers.length === 2 && loading(el));
  expect(optionValues(el)).to.deep.equal([]);

  emptyResolvers[1]!([
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ]);
  await waitUntil(() => optionValues(el).join(',') === 'a,b' && !loading(el));
  expect(calls).to.deep.equal(['', 'rare', '']);
});

it('ends loading when closing cancels the queued replacement for an in-flight search', async () => {
  const calls: string[] = [];
  let finish!: (rows: readonly ComboboxSourceRow[]) => void;
  let active: AbortSignal | undefined;
  const source = (query: string, { signal }: { signal: AbortSignal }) => {
    calls.push(query);
    if (query === 'a') {
      active = signal;
      return new Promise<readonly ComboboxSourceRow[]>(resolve => { finish = resolve; });
    }
    return Promise.resolve([{ value: 'all', label: 'All' }]);
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionValues(el).join(',') === 'all');
  typeQuery(el, 'a');
  await waitUntil(() => active !== undefined && el.matches(':state(loading)'));
  el.sourceDelay = 10_000;
  typeQuery(el, 'ab');
  expect(active!.aborted).to.equal(true);
  await el.hide();
  finish([{ value: 'late', label: 'Late result' }]);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.matches(':state(loading)')).to.equal(false);
  expect(calls).to.deep.equal(['', 'a']);
  expect(el.sourceTotal).to.equal(0);
});

it('drops a late answer resolving in the same turn as reopen and cancels an abandoned debounce on close', async () => {
  const calls: string[] = [];
  let resolveRare!: (rows: readonly ComboboxSourceRow[]) => void;
  const source = (query: string) => {
    calls.push(query);
    if (query === 'rare') {
      return new Promise<readonly ComboboxSourceRow[]>((resolve) => { resolveRare = resolve; });
    }
    return Promise.resolve([{ value: 'a', label: 'Alpha' }]);
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionValues(el).join(',') === 'a');

  el.sourceDelay = 50;
  typeQuery(el, 'debounced');
  await el.hide();
  // wait-reason: asserting a cancelled 50 ms debounce does not invoke the provider after close
  await aTimeout(90);
  expect(calls).to.deep.equal(['']);

  el.sourceDelay = 0;
  await el.show();
  await waitUntil(() => optionValues(el).join(',') === 'a');
  typeQuery(el, 'rare');
  await waitUntil(() => calls.includes('rare'));
  await el.hide();

  el.sourceDelay = 10_000;
  resolveRare([{ value: 'rare-1', label: 'Rare Only' }]);
  el.open = true;
  await aTimeout(0);
  await el.updateComplete;
  expect(optionValues(el)).to.deep.equal([]);
  expect(el.sourceTotal).to.equal(0);
  el.refresh();
  await waitUntil(() => optionValues(el).join(',') === 'a');
});

it('clears stale rows and refetches on reopen after a typed query resolved while open or committed a custom value', async () => {
  const calls: string[] = [];
  const source = async (query: string): Promise<readonly ComboboxSourceRow[]> => {
    calls.push(query);
    return query === 'rare'
      ? [{ value: 'rare-1', label: 'Rare Only' }]
      : [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ];
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open allow-custom-value source-delay="0" .source=${source}></lr-combobox>
  `);
  await waitUntil(() => optionValues(el).join(',') === 'a,b');
  typeQuery(el, 'rare');
  await waitUntil(() => optionValues(el).join(',') === 'rare-1');
  await el.hide();

  el.sourceDelay = 10_000;
  await el.show();
  await el.updateComplete;
  expect(optionValues(el)).to.deep.equal([]);
  el.refresh();
  await waitUntil(() => optionValues(el).join(',') === 'a,b');

  el.sourceDelay = 0;
  typeQuery(el, 'rare');
  await waitUntil(() => optionValues(el).join(',') === 'rare-1');
  key(el, 'Enter');
  await waitUntil(() => !el.open && el.value === 'rare');

  el.sourceDelay = 10_000;
  await el.show();
  await el.updateComplete;
  expect(optionValues(el)).to.deep.equal([]);
  el.refresh();
  await waitUntil(() => optionValues(el).join(',') === 'a,b');
  expect(calls).to.deep.equal(['', 'rare', '', 'rare', '']);
});

it('keeps previous rows while the next query waits under stale-results="keep" and replaces them when it resolves', async () => {
  let resolveAb!: (rows: readonly ComboboxSourceRow[]) => void;
  const source = (query: string) => {
    if (query === 'a') {
      return Promise.resolve([
        { value: 'a1', label: 'Alpha 1' },
        { value: 'a2', label: 'Alpha 2' },
      ]);
    }
    if (query === 'ab') {
      return new Promise<readonly ComboboxSourceRow[]>((resolve) => { resolveAb = resolve; });
    }
    return Promise.resolve([]);
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open source-delay="0" .source=${source}></lr-combobox>
  `);
  typeQuery(el, 'a');
  await waitUntil(() => optionValues(el).join(',') === 'a1,a2');

  el.sourceDelay = 10_000;
  typeQuery(el, 'ab');
  await el.updateComplete;
  expect(el.staleResults).to.equal('keep');
  expect(optionValues(el)).to.deep.equal(['a1', 'a2']);
  expect(loading(el)).to.equal(false);

  el.refresh();
  await waitUntil(() => resolveAb !== undefined && loading(el));
  resolveAb([{ value: 'ab1', label: 'Ab 1' }]);
  await waitUntil(() => optionValues(el).join(',') === 'ab1' && !loading(el));
});

it('refetches a mismatched query when reconnecting an open combobox under stale-results="keep"', async () => {
  const calls: string[] = [];
  const source = async (query: string): Promise<readonly ComboboxSourceRow[]> => {
    calls.push(query);
    return query === 'rare'
      ? [{ value: 'rare-1', label: 'Rare Only' }]
      : [{ value: 'a', label: 'Alpha' }];
  };
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open source-delay="0" .source=${source}></lr-combobox>
  `);
  const parent = el.parentElement!;
  await waitUntil(() => optionValues(el).join(',') === 'a');

  el.remove();
  await el.updateComplete;
  el.inputValue = 'rare';
  el.open = true;
  parent.append(el);
  await waitUntil(() => optionValues(el).join(',') === 'rare-1');
  expect(calls).to.deep.equal(['', 'rare']);
});
