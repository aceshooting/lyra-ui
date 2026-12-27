import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import type { LyraCombobox } from '../../lr-combobox.js';

const mount = async (): Promise<{ form: HTMLFormElement; el: LyraCombobox; queries: string[] }> => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-combobox server filter-debounce="30" label="City">
    <lr-option value="a">Alpha</lr-option></lr-combobox></form>`);
  const el = form.querySelector<LyraCombobox>('lr-combobox')!;
  const queries: string[] = [];
  el.addEventListener('lr-options-request', (event) => queries.push(event.detail.query));
  return { form, el, queries };
};

it('clears the loading state of a server request that a form reset cancels', async () => {
  const { form, el, queries } = await mount();
  el.inputValue = 'par';
  expect(el.loading).to.equal(true);
  form.reset();
  expect(el.loading).to.equal(false);
  await aTimeout(60);
  expect(queries).to.deep.equal([]);
});

it('clears the loading state of a server request that a disconnect cancels', async () => {
  const { el } = await mount();
  el.inputValue = 'par';
  el.remove();
  expect(el.loading).to.equal(false);
});

it('leaves a loading state of the host alone', async () => {
  const { form, el } = await mount();
  el.inputValue = 'par';
  el.loading = false;
  await el.updateComplete;
  el.loading = true;
  form.reset();
  expect(el.loading).to.equal(true);
});

it('keeps a search that an abort listener starts during a form reset', async () => {
  const queries: string[] = [];
  let el: LyraCombobox | undefined;
  const source = (query: string, { signal }: { signal: AbortSignal }): Promise<never[]> => {
    queries.push(query);
    if (query === 'par') signal.addEventListener('abort', () => { el!.inputValue = 'rome'; });
    return new Promise(() => {});
  };
  const form = await fixture<HTMLFormElement>(html`<form><lr-combobox open filter-debounce="0" label="City" .source=${source}></lr-combobox></form>`);
  el = form.querySelector<LyraCombobox>('lr-combobox')!;
  el.inputValue = 'par';
  await waitUntil(() => queries.includes('par'), 'the first search runs');
  form.reset();
  await waitUntil(() => queries.includes('rome'), 'the newer search runs');
  await aTimeout(20);
  expect(queries.at(-1)).to.equal('rome');
  expect(el.inputValue).to.equal('rome');
});

it('sets loading again for the same text after a cancelled request, also after a reconnect', async () => {
  const { form, el, queries } = await mount();
  el.inputValue = 'par';
  form.reset();
  el.inputValue = 'par';
  expect(el.loading).to.equal(true);
  await waitUntil(() => queries.length === 1, 'the repeated text is searched');
  el.remove();
  form.append(el);
  await el.updateComplete;
  expect(el.loading).to.equal(false);
  el.inputValue = 'par';
  expect(el.loading).to.equal(true);
  await waitUntil(() => queries.length === 2, 'the text is searched after the reconnect');
});

it('ends loading when the control changes from a server to a source in the middle of a request', async () => {
  const { el } = await mount();
  el.inputValue = 'par';
  el.server = false;
  el.source = () => Promise.resolve([{ value: 'x', label: 'Paris' }]);
  await el.updateComplete;
  await aTimeout(60);
  expect(el.loading).to.equal(false);
});

it('ignores a failure of a cancelled source request that arrives late', async () => {
  const fail: (() => void)[] = [];
  const source = (): Promise<never[]> => new Promise((_, reject) => fail.push(() => reject(new Error('late'))));
  const form = await fixture<HTMLFormElement>(html`<form><lr-combobox open filter-debounce="0" label="City" .source=${source}></lr-combobox></form>`);
  const el = form.querySelector<LyraCombobox>('lr-combobox')!;
  let errors = 0;
  el.addEventListener('lr-search-error', () => { errors += 1; });
  el.inputValue = 'par';
  await waitUntil(() => fail.length > 0, 'the search runs');
  const started = fail.length;
  form.reset();
  for (const reject of fail.slice(0, started)) reject();
  await aTimeout(20);
  expect(errors).to.equal(0);
});

it('leaves a loading state alone that the host cleared and set again in one task', async () => {
  const { form, el } = await mount();
  el.inputValue = 'par';
  el.loading = false;
  el.loading = true;
  form.reset();
  expect(el.loading).to.equal(true);
  await el.updateComplete;
  expect(el.loading).to.equal(true);
});

it('leaves a loading state alone that the host set before the search', async () => {
  const { form, el } = await mount();
  el.loading = true;
  await el.updateComplete;
  el.inputValue = 'par';
  form.reset();
  expect(el.loading).to.equal(true);
});
