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

it('ends a search with an empty text on a form reset', async () => {
  const { form, el, queries } = await mount();
  el.inputValue = '';
  expect(el.loading).to.equal(true);
  form.reset();
  expect(el.loading).to.equal(false);
  await aTimeout(60);
  expect(queries).to.deep.equal([]);
});

it('ends the search for text that was erased before the list closed on a form reset', async () => {
  const { form, el, queries } = await mount();
  const input = el.shadowRoot!.querySelector('input')!;
  for (const text of ['p', '']) {
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  }
  await el.hide();
  form.reset();
  expect(el.loading).to.equal(false);
  const before = queries.length;
  await aTimeout(60);
  expect(queries.length).to.equal(before);
});

it('keeps the search of an open list with an empty text on a form reset', async () => {
  const { form, el, queries } = await mount();
  el.inputValue = '';
  await el.show();
  await waitUntil(() => queries.length > 0, 'the open list is searched');
  const before = queries.length;
  form.reset();
  await aTimeout(60);
  expect(queries.length).to.equal(before);
  expect(el.loading).to.equal(true);
});

it('drops an empty source search on a form reset, but still finds the label of the default value', async () => {
  for (const value of ['', 'a']) {
    const queries: string[] = [];
    const source = (query: string) => {
      queries.push(query);
      return Promise.resolve([{ value: 'a', label: 'Alpha' }]);
    };
    const form = await fixture<HTMLFormElement>(html`<form><lr-combobox filter-debounce="30" label="City" .source=${source}></lr-combobox></form>`);
    const el = form.querySelector<LyraCombobox>('lr-combobox')!;
    if (value) el.defaultValue = value;
    el.inputValue = '';
    form.reset();
    await aTimeout(80);
    expect(queries, value).to.deep.equal(value ? [''] : []);
    if (value) expect(el.shadowRoot!.querySelector('input')!.value || el.shadowRoot!.textContent).to.contain('Alpha');
  }
});

for (const close of [false, true]) {
  it(`keeps a server search that an abort listener starts when the source is replaced${close ? ' and the list closes' : ''}`, async () => {
    const requests: string[] = [];
    let el: LyraCombobox | undefined;
    let running = false;
    const source = (query: string, { signal }: { signal: AbortSignal }): Promise<never[]> => {
      if (query === 'par') {
        running = true;
        signal.addEventListener('abort', () => { el!.inputValue = 'rome'; });
      }
      return new Promise(() => {});
    };
    el = await fixture<LyraCombobox>(html`<lr-combobox open filter-debounce="30" stale-results="loading" label="City" .source=${source}></lr-combobox>`);
    el.inputValue = 'par';
    await waitUntil(() => running, 'the source runs');
    el.addEventListener('lr-options-request', (event) => requests.push(event.detail.query));
    if (close) el.open = false;
    el.source = null;
    el.server = true;
    await el.updateComplete;
    expect(el.loading).to.equal(true);
    await waitUntil(() => requests.includes('rome'), 'the newer search runs');
    expect(requests).to.deep.equal(['rome']);
  });
}

it('keeps a search in the new source that an abort listener starts', async () => {
  const queries: string[] = [];
  let el: LyraCombobox | undefined;
  let running = false;
  const first = (query: string, { signal }: { signal: AbortSignal }): Promise<never[]> => {
    if (query === 'par') {
      running = true;
      signal.addEventListener('abort', () => { el!.inputValue = 'rome'; });
    }
    return new Promise(() => {});
  };
  el = await fixture<LyraCombobox>(html`<lr-combobox open value="a" filter-debounce="0" label="City" .source=${first}></lr-combobox>`);
  el.inputValue = 'par';
  await waitUntil(() => running, 'the first source runs');
  el.source = (query) => { queries.push(query); return new Promise(() => {}); };
  await waitUntil(() => queries.length > 0, 'the new source runs');
  await aTimeout(30);
  expect(queries).to.deep.equal(['rome']);
});

it('leaves the loading state at once when it is removed during a search', async () => {
  let running = false;
  const pending = (): Promise<never[]> => { running = true; return new Promise(() => {}); };
  const viaSource = await fixture<LyraCombobox>(html`<lr-combobox open filter-debounce="0" label="City" .source=${pending}></lr-combobox>`);
  viaSource.inputValue = 'par';
  await waitUntil(() => running, 'the search runs');
  await viaSource.updateComplete;
  const { el: viaServer } = await mount();
  viaServer.inputValue = 'par';
  await viaServer.updateComplete;
  const { el: byHost } = await mount();
  byHost.loading = true;
  await byHost.updateComplete;
  const loading = () => [viaSource, viaServer, byHost].map((el) => el.matches(':state(loading)'));
  expect(loading()).to.deep.equal([true, true, true]);
  for (const el of [viaSource, viaServer, byHost]) el.remove();
  expect(loading()).to.deep.equal([false, false, true]);
});

for (const multiple of [false, true]) {
  it(`ends a server search when the ${multiple ? 'multiple ' : ''}list closes, and searches again when it opens`, async () => {
    const { el, queries } = await mount();
    el.multiple = multiple;
    await el.show();
    await waitUntil(() => queries.length === 1, 'the opening is searched');
    const signals: AbortSignal[] = [];
    el.addEventListener('lr-options-request', (event) => signals.push(event.detail.signal));
    // Closed during the delay.
    el.inputValue = 'par';
    expect(el.loading).to.equal(true);
    await el.hide();
    expect(el.loading).to.equal(false);
    await aTimeout(60);
    expect(queries.length).to.equal(1);
    // Closed after the request.
    await el.show();
    await waitUntil(() => signals.length === 1, 'the next opening is searched');
    expect(el.loading).to.equal(true);
    await el.hide();
    expect(el.loading).to.equal(false);
    expect(signals[0]!.aborted).to.equal(true);
  });
}

it('keeps the server search when a listener prevents the closing', async () => {
  const { el, queries } = await mount();
  await el.show();
  el.addEventListener('lr-hide', (event) => event.preventDefault());
  el.inputValue = 'par';
  await el.hide();
  await waitUntil(() => queries.includes('par'), 'the text is searched');
  expect(el.open).to.equal(true);
  expect(el.loading).to.equal(true);
});

it('is not loading when an abort listener turns the server mode off', async () => {
  const { el } = await mount();
  el.addEventListener('lr-options-request', (event) => {
    event.detail.signal.addEventListener('abort', () => { el.server = false; });
  }, { once: true });
  await el.show();
  await aTimeout(20);
  el.inputValue = 'par';
  expect(el.loading).to.equal(false);
});
