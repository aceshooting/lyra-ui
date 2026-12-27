import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import type { LyraCheckboxGroup } from './checkbox-group/checkbox-group.class.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import type { LyraDatePicker } from './date-picker/date-picker.class.js';
import type { LyraKeyValueInput } from './key-value-input/key-value-input.class.js';
import { parsePeriodValue } from './period-picker/period-picker-value.js';
import type { LyraRubricForm } from './rubric-form/rubric-form.class.js';
import type { LyraSearchQueryInput } from './search-query-input/search-query-input.class.js';
import type { LyraTimeRange } from './time-range/time-range.class.js';
import type { LyraToggleGroup } from './toggle-group/toggle-group.class.js';
import type { LyraTransferList } from './transfer-list/transfer-list.class.js';
import type { LyraTreeSelect } from './tree-select/tree-select.class.js';
import '../lr-checkbox-group.js';
import '../lr-checkbox.js';
import '../lr-combobox.js';
import '../lr-date-picker.js';
import '../lr-key-value-input.js';
import '../lr-option.js';
import '../lr-radio.js';
import '../lr-rubric-form.js';
import '../lr-search-query-input.js';
import '../lr-switch.js';
import '../lr-time-range.js';
import '../lr-toggle-group.js';
import '../lr-toggle.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';

const press = (target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const part = <T extends HTMLElement>(host: Element, name: string): T =>
  host.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;

for (const key of ['Enter', ' ']) {
  it(`lr-transfer-list: ${key === ' ' ? 'Space' : key} acts on the row that is marked after the list shrank`, async () => {
    const items = ['a', 'b', 'c', 'd'].map((value) => ({ value, label: value }));
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Columns" .items=${items}></lr-transfer-list>`);
    const list = part(el, 'available-list');
    await focusByKeyboard(list);
    press(list, 'End');
    await el.updateComplete;
    el.items = items.slice(0, 2);
    await el.updateComplete;
    const marked = el.shadowRoot!.getElementById(list.getAttribute('aria-activedescendant')!)!.textContent!.trim();
    expect(marked).to.contain('b');
    press(list, key);
    await el.updateComplete;
    if (key === 'Enter') expect(el.value).to.deep.equal(['b']);
    else expect(list.querySelector('[aria-selected="true"]')?.textContent).to.contain('b');
  });
}

it('lr-tree-select: arrow keys start at the row that is marked after the tree shrank', async () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: id }));
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Units" .nodes=${nodes}></lr-tree-select>`);
  await el.show();
  await el.updateComplete;
  const tree = part(el, 'tree');
  press(tree, 'End');
  await el.updateComplete;
  el.nodes = nodes.slice(0, 3);
  await el.updateComplete;
  press(tree, 'ArrowUp');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="node"][tabindex="0"]')!.getAttribute('data-node-id')).to.equal('b');
});

for (const key of ['Enter', ' ', 'Alt+ArrowDown']) {
  it(`lr-transfer-list: ${key === ' ' ? 'Space' : key} reveals an active row that was scrolled away before it acts on it`, async () => {
    const items = Array.from({ length: 1000 }, (_, index) => ({ value: `v${index}`, label: `Item ${index}` }));
    const reorder = key === 'Alt+ArrowDown';
    const values = reorder ? items.map((item) => item.value) : [];
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Columns" reorderable .items=${items} .value=${values}></lr-transfer-list>`);
    const list = part(el, reorder ? 'selected-list' : 'available-list');
    const viewport = list.closest<HTMLElement>('[part~="list-viewport"]') ?? list.querySelector<HTMLElement>('[part~="list-viewport"]')!;
    await focusByKeyboard(list);
    viewport.scrollTop = 20_000;
    viewport.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(list.hasAttribute('aria-activedescendant')).to.equal(false);
    const act = (): void => { press(list, reorder ? 'ArrowDown' : key, { altKey: reorder }); };
    const state = (): unknown => key === ' '
      ? list.querySelectorAll('[aria-selected="true"], [aria-checked="true"]').length
      : el.value.slice(0, 2);
    const before = state();
    act();
    await waitUntil(() => list.hasAttribute('aria-activedescendant'));
    expect(state()).to.deep.equal(before);
    act();
    await el.updateComplete;
    expect(state()).to.deep.equal(key === ' ' ? 1 : reorder ? ['v1', 'v0'] : ['v0']);
  });
}

it('lr-tree-select renders its rows only while the popup is open', async () => {
  const nodes = Array.from({ length: 500 }, (_, index) => ({ id: `n${index}`, label: `Node ${index}` }));
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Units" .nodes=${nodes} .values=${['n1']}></lr-tree-select>`);
  const rows = (): number => el.shadowRoot!.querySelectorAll('[part~="node"]').length;
  expect(rows()).to.equal(0);
  expect(part(el, 'empty') === null).to.equal(true);
  expect(part(el, 'trigger').textContent).to.contain('Node 1');
  await el.show();
  await el.updateComplete;
  expect(rows()).to.equal(500);
  await el.hide();
  await waitUntil(() => rows() === 0);
});

it('a grouped choice reports one lr-change to a capturing ancestor listener', async () => {
  const root = await fixture(html`<div>
    <lr-checkbox-group label="C"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
    <lr-toggle-group label="T"><lr-toggle value="a">A</lr-toggle></lr-toggle-group></div>`);
  const seen: string[] = [];
  for (const type of ['change', 'lr-change', 'input', 'lr-input']) {
    root.addEventListener(type, (event) => seen.push(`${type} ${(event.target as Element).localName}`), { capture: true });
  }
  root.querySelector<HTMLElement>('lr-toggle')!.click();
  expect(root.querySelector<LyraToggleGroup>('lr-toggle-group')!.value).to.deep.equal(['a']);
  expect(seen).to.deep.equal(['lr-change lr-toggle-group']);
  seen.length = 0;
  root.querySelector<HTMLElement>('lr-checkbox')!.click();
  expect(root.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!.value).to.deep.equal(['a']);
  expect(seen.filter((entry) => entry.startsWith('lr-change'))).to.deep.equal(['lr-change lr-checkbox-group']);
  expect(seen.every((entry) => entry.endsWith('-group'))).to.equal(true);
});

for (const name of ['checkbox', 'switch', 'toggle', 'radio']) {
  it(`lr-${name} drops a choice whose value a request listener replaced`, async () => {
    const el = await fixture<HTMLElement & { value: string; checked?: boolean; pressed?: boolean }>(
      `<lr-${name} value="old" aria-label="X">X</lr-${name}>`,
    );
    let changes = 0;
    el.addEventListener('lr-change', () => { changes += 1; });
    el.addEventListener('lr-change-request', () => { el.value = 'new'; }, { once: true });
    el.click();
    expect(Boolean(el.checked ?? el.pressed)).to.equal(false);
    expect(changes).to.equal(0);
    el.click();
    expect(Boolean(el.checked ?? el.pressed)).to.equal(true);
    expect(changes).to.equal(1);
  });
}

it('lr-combobox: a form reset ends the search for the discarded text', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-combobox label="City"></lr-combobox></form>`);
  const el = form.firstElementChild as LyraCombobox;
  const calls: { query: string; signal: AbortSignal; resolve: (rows: { value: string; label: string }[]) => void }[] = [];
  el.source = (query, { signal }) => new Promise((resolve) => { calls.push({ query, signal, resolve }); });
  el.filterDebounce = 0;
  const input = part<HTMLInputElement>(el, 'combobox-input');
  await focusByKeyboard(input);
  await sendKeys({ type: 'par' });
  await waitUntil(() => calls.some((call) => call.query === 'par'));
  const stale = calls.find((call) => call.query === 'par')!;
  form.reset();
  expect(stale.signal.aborted).to.equal(true);
  stale.resolve([{ value: 'paris', label: 'Paris' }]);
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).not.to.contain('Paris');
  expect(input.hasAttribute('aria-activedescendant')).to.equal(false);
  if (el.open) expect(calls.at(-1)!.query).to.equal('');
});

it('lr-date-picker: a selected week stays seven days when the first day of the week changes', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker aria-label="Week" granularity="week" first-day-of-week="mon"
    value="2026-06-08/2026-06-14"></lr-date-picker>`);
  const selected = (): number => el.shadowRoot!.querySelectorAll('[role="gridcell"][aria-selected="true"], [part~="day-in-range"]').length;
  await el.updateComplete;
  const before = selected();
  expect(before).to.be.greaterThan(0);
  el.firstDayOfWeek = 'sun';
  await el.updateComplete;
  expect(selected()).to.equal(before);
});

it('a period keeps a week that crosses a limit of the supported years inside them', () => {
  expect(parsePeriodValue('week:9999-12-31', 1)).to.deep.equal({ granularity: 'week', start: '9999-12-27', end: '9999-12-31' });
  expect(parsePeriodValue('week:0000-01-01', 1)).to.deep.equal({ granularity: 'week', start: '0000-01-01', end: '0000-01-02' });
});

it('lr-time-range: a form reset reads a blank handle attribute as the first render does', async () => {
  const form = await fixture<HTMLFormElement>(
    '<form><lr-time-range aria-label="Window" min="-50" max="200" start="" end=""></lr-time-range></form>',
  );
  const el = form.firstElementChild as LyraTimeRange;
  expect([el.start, el.end]).to.deep.equal([0, 100]);
  el.start = 20;
  await el.updateComplete;
  form.reset();
  expect([el.start, el.end]).to.deep.equal([0, 100]);
});

it('lr-search-query-input submits only the terms it keeps', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-search-query-input name="q" label="Q" max-tokens="2"
    value="is:a is:b is:c" .facets=${[{ key: 'is', label: 'Is' }]}></lr-search-query-input></form>`);
  const el = form.firstElementChild as LyraSearchQueryInput;
  await el.updateComplete;
  expect(el.value).to.equal('is:a is:b');
  expect(new FormData(form).get('q')).to.equal('is:a is:b');
  el.defaultValue = 'is:d';
  await el.updateComplete;
  expect(el.value).to.equal('is:d', 'an untouched field still follows its default');
});

it('lr-search-query-input keeps its terms while a key is held or has a modifier', async () => {
  const el = await fixture<LyraSearchQueryInput>(html`<lr-search-query-input label="Q" value="is:a is:b"
    .facets=${[{ key: 'is', label: 'Is' }]}></lr-search-query-input>`);
  await el.updateComplete;
  const input = part<HTMLInputElement>(el, 'input');
  await focusByKeyboard(input);
  for (const init of [{ repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    press(input, 'Backspace', init);
    await el.updateComplete;
    expect(el.value, JSON.stringify(init)).to.equal('is:a is:b');
  }
});

for (const name of ['key-value-input', 'search-query-input'] as const) {
  it(`lr-${name} leaves the focus where a listener moved it`, async () => {
    const root = await fixture(html`<div>${name === 'key-value-input'
      ? html`<lr-key-value-input label="H" .entries=${[{ key: 'a', value: '1' }]}></lr-key-value-input>`
      : html`<lr-search-query-input label="Q" value="is:a is:b" .facets=${[{ key: 'is', label: 'Is' }]}></lr-search-query-input>`
    }<button>Outside</button></div>`);
    const el = root.firstElementChild as LyraKeyValueInput | LyraSearchQueryInput;
    const outside = root.querySelector('button')!;
    await el.updateComplete;
    el.addEventListener('lr-change', () => outside.focus());
    const button = part(el, name === 'key-value-input' ? 'add-button' : 'token-remove');
    await focusByKeyboard(button);
    button.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  });
}

it('lr-key-value-input reports one input event for its checkbox', async () => {
  const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input label="H" allow-disable
    .entries=${[{ key: 'a', value: '1', enabled: true }]}></lr-key-value-input>`);
  const box = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  let inputs = 0;
  let enabledThen: unknown;
  el.addEventListener('input', () => { inputs += 1; enabledThen = el.entries[0]!.enabled; });
  box.click();
  expect(inputs).to.equal(1);
  expect(enabledThen).to.equal(false);
});

it('lr-rubric-form names a criterion and an option whose label is blank by its key', async () => {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[
    { key: 'clarity', type: 'category', label: '  ', options: [{ value: 'good', label: ' ' }] },
  ]}></lr-rubric-form>`);
  await el.updateComplete;
  const text = el.shadowRoot!.textContent!;
  expect(text).to.contain('clarity');
  const names = [text, ...[...el.shadowRoot!.querySelectorAll('*')].map((node) => node.textContent)].join(' ');
  expect(names).to.contain('good');
});
