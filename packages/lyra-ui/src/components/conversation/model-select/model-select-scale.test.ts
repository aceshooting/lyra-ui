import '../../../translations/fr/shared.js';
import '../../../translations/fr/conversation.js';
import { registerLyraLocale, resolveLyraString } from '../../../localization.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraModelSelect } from '../../lr-model-select.js';
import { countCalls, recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('keeps closed catalog rows unrendered', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select></lr-model-select>`);
  el.catalog = Array.from({ length: 1000 }, (_, i) => ({ id: `id${i}`, label: `Row ${i}` }));
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="option"]').length;
  recordScaleMeasurement('lr-model-select', 'closed@1000', { rows });
  expect(rows).to.equal(0);
  const afterShow = oneEvent(el, 'lr-after-show');
  el.open = true;
  await afterShow;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.be.greaterThan(0);
  el.open = false;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="option"]').length === 0,
    'the completed close unmounts the option rows',
    { timeout: 3000 },
  );
  el.label = 'Closed update'; await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(0);
});

it('does not evaluate row templates when moving the active option', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select></lr-model-select>`);
  el.catalog = Array.from({ length: 1000 }, (_, i) => ({ id: `id${i}`, label: `Row ${i}` }));
  el.open = true;
  await el.updateComplete;
  const seam = el as unknown as { renderOptionRows(...args: unknown[]): unknown; activeIndex: number; catalogPicker: { setActiveIndex(index: number): void } };
  const calls = countCalls(seam, 'renderOptionRows');
  try {
    seam.catalogPicker.setActiveIndex(2);
    await el.updateComplete;
    recordScaleMeasurement('lr-model-select', 'focus@1000', { rowPasses: calls.calls });
    expect(calls.calls).to.equal(0);
    expect(el.shadowRoot!.querySelector('[data-active]')?.getAttribute('data-value')).to.equal('id2');
  } finally { calls.restore(); }
});

it('bounds catalog admission to 1,024 rows before normalization', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select></lr-model-select>`);
  expectDevWarning('lyra-collection-truncated:lr-model-select:catalog');
  el.strings = {catalogPickerInputLimit:'Catalog limit'};
  el.catalog = Array.from({length:2000}, (_, i) => ({id:`id${i}`,label:`Row ${i}`}));
  await el.updateComplete;
  expect(el.catalog!.length).to.equal(1024);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Catalog limit');
  await waitUntil(() => sinkTexts().includes('Catalog limit'));
  el.label = 'Catalog label';
  await el.updateComplete;
  expect(sinkTexts().filter(text => text === 'Catalog limit')).to.have.lengthOf(1);
  el.catalog = []; await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('uses a keyed label lookup for 1,000 catalog rows', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select .catalog=${Array.from({length:1000},(_,i)=>({id:`${i}`,label:`Row ${i}`}))}></lr-model-select>`);
  const controller = (el as unknown as {catalogPicker:{effectiveEntries: unknown[];labelFor(id:string):string}}).catalogPicker;
  const calls = countCalls(controller.effectiveEntries,'find');
  try { for(let i=0;i<100;i++) expect(controller.labelFor('999')).to.equal('Row 999'); expect(calls.calls).to.equal(0); }
  finally { calls.restore(); }
});

it('refreshes synthetic badge text after same-locale catalog replacement', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select open locale="fr" value="missing" .catalog=${[{id:'known',label:'Known'}]}></lr-model-select>`);
  const original = resolveLyraString(el, 'notInCatalog');
  const badge = () => el.shadowRoot!.querySelector('[part="option-badge"]')?.textContent;
  expect(badge()).to.equal(original);
  try {
    registerLyraLocale('fr', {notInCatalog:'Replacement badge'});
    el.label = 'Coalesced named update';
    await el.updateComplete;
    expect(badge()).to.equal('Replacement badge');
  } finally {
    registerLyraLocale('fr', {notInCatalog:original});
    await el.updateComplete;
  }
  expect(badge()).to.equal(original);
});

it('searches replacement catalog pages and keeps the selected label when a page omits it', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select searchable label="Model" value="keep"
    .catalog=${[{ id: 'keep', label: 'Selected model' }]}></lr-model-select>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  const queries: string[] = [];
  el.addEventListener('lr-input', event => {
    const query = (event as CustomEvent<{query?: string}>).detail.query;
    if (query === undefined) return;
    queries.push(query);
    el.catalog = query === '1600' ? [{ id: 'm1600', label: 'Remote model 1600' }] : [];
  });
  const type = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
  };
  await type('1600');
  expect(el.shadowRoot!.querySelector('[data-value="m1600"]')?.textContent).to.include('Remote model 1600');
  expect(el.shadowRoot!.querySelector('[data-value="keep"]')?.textContent).to.include('Selected model');
  await waitUntil(() => sinkTexts().includes('1 match'));
  await type('unknown');
  await waitUntil(() => sinkTexts().includes('0 matches'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(el.value).to.equal('keep');
  await type('');
  expect(queries).to.deep.equal(['1600', 'unknown', '']);
  await type('1600');
  el.shadowRoot!.querySelector<HTMLElement>('[data-value="m1600"]')!.click();
  expect(el.value).to.equal('m1600');
});

it('updates the match announcement when the same query receives a longer result page', async () => {
  const result = { id: 'one', label: 'Remote model one' };
  const el = await fixture<LyraModelSelect>(html`<lr-model-select searchable label="Model"
    .catalog=${[result]}></lr-model-select>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  await focusByKeyboard(input);
  input.value = 'Remote model';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await waitUntil(() => sinkTexts().includes('1 match'));
  el.catalog = [result, { id: 'two', label: 'Remote model two' }];
  await waitUntil(() => sinkTexts().includes('2 matches'));
  expect(input.value).to.equal('Remote model');
});

it('preserves a stored value missing from the first searchable catalog page', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select searchable label="Model" value="archived"
    .catalog=${[{ id: 'active', label: 'Active model' }]}></lr-model-select>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  expect(input.value).to.equal('archived');
  await focusByKeyboard(input);
  await el.updateComplete;
  expect(el.open).to.equal(true);
  const archived = () => el.shadowRoot!.querySelector('[data-value="archived"]');
  expect(archived()?.textContent).to.contain('archived');
  expect(archived()?.querySelector('[part="option-badge"]')?.textContent).to.equal(resolveLyraString(el, 'notInCatalog'));
  expect(el.value).to.equal('archived');
});

it('rejects a catalog row that becomes unavailable during its selection request', async () => {
  const catalog = [{ id: 'current', label: 'Current model' }, { id: 'next', label: 'Next model' }];
  const el = await fixture<LyraModelSelect>(html`<lr-model-select searchable label="Model" value="current"
    .catalog=${catalog}></lr-model-select>`);
  const requested: string[] = [];
  const committed: string[] = [];
  el.addEventListener('lr-change-request', event => {
    requested.push(event.detail.value);
    el.catalog = [catalog[0]!, { ...catalog[1]!, disabled: true }];
  });
  el.addEventListener('lr-change', event => committed.push(event.detail.value));

  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!);
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLElement>('[data-value="next"]')!.click();
  await el.updateComplete;
  expect(requested).to.deep.equal(['next']);
  expect(committed).to.deep.equal([]);
  expect(el.value).to.equal('current');
  expect(el.shadowRoot!.querySelector('[data-value="next"]')?.getAttribute('aria-disabled')).to.equal('true');
});

for (const [change, catalog] of [['disables', [{ id: 'a', label: 'A', disabled: true }]], ['removes', [{ id: 'b', label: 'B' }]]] as const) it(`does not commit a closed-catalog row that its selection request ${change}`, async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select label="Model" .catalog=${[{ id: 'a', label: 'A' }]}></lr-model-select>`);
  const committed: string[] = [];
  el.addEventListener('lr-change-request', () => { el.catalog = catalog; });
  el.addEventListener('lr-change', event => committed.push(event.detail.value));
  el.open = true;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')!.click();
  await el.updateComplete;
  expect([el.value, ...committed]).to.deep.equal(['']);
});

it('asks once to open and once to close when a listener repeats the request', async () => {
  const el = await fixture<LyraModelSelect>(html`<lr-model-select label="Model" .catalog=${['a']}></lr-model-select>`);
  const seen: string[] = [];
  el.addEventListener('lr-show', () => { seen.push('show'); el.open = true; });
  el.addEventListener('lr-hide', () => { seen.push('hide'); el.open = false; });
  el.open = true;
  expect(el.open).to.equal(true);
  el.open = false;
  expect(el.open).to.equal(false);
  expect(seen).to.deep.equal(['show', 'hide']);
});

it('closes without a second event when an lr-hide listener disables or removes the picker', async () => {
  for (const act of [(el: LyraModelSelect) => { el.disabled = true; }, (el: LyraModelSelect) => el.remove()]) {
    const el = await fixture<LyraModelSelect>(html`<lr-model-select label="Model" .catalog=${['a']}></lr-model-select>`);
    let hides = 0;
    el.open = true;
    await el.updateComplete;
    el.addEventListener('lr-hide', event => { hides += 1; event.preventDefault(); act(el); });
    el.open = false;
    await el.updateComplete;
    expect([el.open, hides]).to.deep.equal([false, 1]);
  }
});
