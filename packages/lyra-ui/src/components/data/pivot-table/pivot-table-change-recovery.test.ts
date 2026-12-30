import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { centerOf } from '../../../../test/geometry.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPivotConfigDetail, LyraPivotField, LyraPivotMeasure, LyraPivotTable } from './pivot-table.class.js';
import '../../lr-pivot-table.js';

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'city', label: 'City' },
  { id: 'year', label: 'Year', type: 'number' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
];
const data = [
  { region: 'North', city: 'Oslo', year: 2024, revenue: 10 },
  { region: 'South', city: 'Rome', year: 2025, revenue: 40 },
  { region: null, city: 'Nowhere', year: 2025, revenue: 5 },
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };
const count: LyraPivotMeasure = { id: 'n', aggregation: 'count' };

const root = (el: LyraPivotTable): ShadowRoot => el.shadowRoot!;
const chip = (el: LyraPivotTable, id: string): HTMLElement => root(el).querySelector<HTMLElement>(`[data-chip="${id}"]`)!;
const ids = (el: LyraPivotTable, zone: string): (string | null)[] =>
  [...root(el).querySelectorAll(`[data-zone="${zone}"] [part~="chip"]`)].map((node) => node.getAttribute('data-chip'));
const list = (el: LyraPivotTable, zone: string): Element => root(el).querySelector(`[data-zone="${zone}"] [part="zone-list"]`)!;
const toggles = (el: LyraPivotTable): HTMLElement[] => [...root(el).querySelectorAll<HTMLElement>('[part~="toggle"]')];
const focusedId = (el: LyraPivotTable, name = 'data-chip'): string | null | undefined => root(el).activeElement?.getAttribute(name);

async function mount(props: Partial<LyraPivotTable> = {}): Promise<LyraPivotTable> {
  const el = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder label="Sales" .data=${data} .fields=${fields}
    .rows=${['region', 'city']} .columns=${['year']} .measures=${[sum]}></lr-pivot-table>`);
  Object.assign(el, props);
  await el.updateComplete;
  return el;
}
function requests(el: LyraPivotTable): LyraPivotConfigDetail[] {
  const seen: LyraPivotConfigDetail[] = [];
  el.addEventListener('lr-pivot-config-request', (event) => { seen.push((event as CustomEvent<LyraPivotConfigDetail>).detail); });
  return seen;
}
function pointer(target: EventTarget, type: string, [clientX, clientY]: [number, number], buttons = 1): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 9, isPrimary: true, button: 0, buttons, clientX, clientY }));
}
async function drag(el: LyraPivotTable, id: string, to: [number, number]): Promise<void> {
  const source = chip(el, id);
  pointer(source, 'pointerdown', centerOf(source));
  pointer(el, 'pointermove', to);
  await el.updateComplete;
  pointer(el, 'pointerup', to, 0);
  await el.updateComplete;
}
function key(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('lr-pivot-table focus after the host changes its layout', () => {
  it('hands focus to the first remaining group, and to nothing once no group is left', async () => {
    const el = await mount({ withBuilder: false });
    await focusByKeyboard(toggles(el)[1]!);
    el.data = [{ region: 'East', city: 'Riga', year: 2024, revenue: 1 }];
    await el.updateComplete;
    expect(focusedId(el, 'data-key')).to.equal(toggles(el)[0]!.getAttribute('data-key'));
    el.data = [];
    await el.updateComplete;
    expect(toggles(el)).to.have.length(0);
    expect(root(el).activeElement?.getAttribute('data-key') ?? null).to.equal(null);
  });

  it('moves focus from a withdrawn field to its neighbour, then to any chip, then leaves an empty builder alone', async () => {
    const el = await mount();
    await focusByKeyboard(chip(el, 'r:city'));
    el.fields = fields.filter((field) => field.id !== 'city');
    await el.updateComplete;
    expect(focusedId(el)).to.equal('r:region');
    el.fields = fields.filter((field) => field.id === 'year');
    await el.updateComplete;
    expect(focusedId(el)).to.equal('c:year');
    el.fields = [];
    el.measures = [];
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-chip]')).to.have.length(0);
    expect(focusedId(el) ?? null).to.equal(null);
  });

  it('keeps no chip focused when the builder closes around it', async () => {
    const el = await mount();
    await focusByKeyboard(chip(el, 'r:city'));
    el.withBuilder = false;
    await el.updateComplete;
    expect(focusedId(el) ?? null).to.equal(null);
    expect(toggles(el).length).to.be.greaterThan(0);
  });

  it('keeps focus on the aggregation select across an unrelated change', async () => {
    const el = await mount();
    const select = root(el).querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
    await focusByKeyboard(select);
    el.rows = ['city'];
    await el.updateComplete;
    expect(root(el).activeElement === select).to.equal(true);
  });
});

describe('lr-pivot-table keeps what a change does not concern', () => {
  const notes = (el: LyraPivotTable): string[] => [...root(el).querySelectorAll('[part="limit"]')].map((note) => note.textContent!);

  it('keeps a sort that a request listener wrote while its measure is removed', async () => {
    const el = await mount({ measures: [sum, count], sort: { measure: 'rev', direction: 'asc' } });
    const sort = { measure: 'n', direction: 'desc' } as const;
    let changes = 0;
    el.addEventListener('lr-pivot-config-request', () => { el.sort = sort; });
    el.addEventListener('lr-pivot-sort-change', () => { changes += 1; });
    key(chip(el, 'v:rev'), { key: 'Delete' });
    await el.updateComplete;
    expect(ids(el, 'values')).to.deep.equal(['v:n']);
    expect(el.sort).to.deep.equal(sort);
    expect(changes).to.equal(0);
  });

  it('keeps the id of a measure whose class defines it as a getter', async () => {
    class Measure { field = 'revenue'; aggregation = 'sum' as const; note = 'kept'; get id(): string { return 'mine'; } }
    const el = await mount({ measures: [new Measure()] });
    const select = root(el).querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
    select.value = 'avg';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.measures).to.deep.equal([{ id: 'mine', field: 'revenue', aggregation: 'avg', note: 'kept' }]);
    expect(ids(el, 'values')).to.deep.equal(['v:mine']);
  });

  it('says that a group stays open when no further collapsed key fits', async () => {
    const el = await mount({ withBuilder: false, collapsedKeys: Array.from({ length: 10_000 }, (_, index) => `old-${index}`) });
    let events = 0;
    for (const name of ['lr-pivot-toggle-request', 'lr-pivot-toggle']) el.addEventListener(name, () => { events += 1; });
    toggles(el)[0]!.click();
    await el.updateComplete;
    expect([events, el.collapsedKeys.length, toggles(el)[0]!.getAttribute('aria-expanded')]).to.deep.equal([0, 10_000, 'true']);
    await waitUntil(() => sinkTexts().includes('The change to North was not applied.'));
  });

  it('shows the record limit also when no record is left', async () => {
    const sparse: unknown[] = [];
    sparse[100_000] = data[0];
    const el = await mount({ data: sparse as typeof data });
    expect(root(el).querySelectorAll('[part="empty"]')).to.have.length(1);
    expect(notes(el)).to.deep.equal(['Only the first 100,000 records are summarized.']);
  });

  it('keeps measures past the work limit in the builder and in its proposals', async () => {
    const sparse: unknown[] = [...data];
    sparse.length = 100_000;
    const measures = Array.from({ length: 170 }, (_, index): LyraPivotMeasure => ({ id: `n${index}`, aggregation: 'count' }));
    const el = await mount({ data: sparse as typeof data, columns: [], measures });
    expect(notes(el)).to.deep.equal(['Showing 167 of 170 value columns.']);
    expect(ids(el, 'values')).to.have.length(170);
    const seen = requests(el);
    key(chip(el, 'v:n0'), { key: 'Delete' });
    expect(seen[0]!.measures.map((measure) => measure.id)).to.deep.equal(measures.slice(1).map((measure) => measure.id));
  });
});

describe('lr-pivot-table keys it leaves alone', () => {
  it('ignores unbound keys on a toggle, keys on a sort button and a held arrow key', async () => {
    const el = await mount({ withBuilder: false });
    let toggled = 0;
    el.addEventListener('lr-pivot-toggle-request', () => { toggled += 1; });
    const toggle = toggles(el)[0]!;
    expect(key(toggle, { key: 'a' }).defaultPrevented).to.equal(false);
    expect(key(root(el).querySelector('thead button')!, { key: 'ArrowDown' }).defaultPrevented).to.equal(false);
    expect(key(toggle, { key: 'ArrowLeft', repeat: true }).defaultPrevented).to.equal(true);
    expect(toggled).to.equal(0);
    key(toggle, { key: 'ArrowLeft' });
    expect(toggled).to.equal(1);
  });

  it('reports a blank member as null in a toggle path', async () => {
    const el = await mount({ withBuilder: false });
    const request = oneEvent(el, 'lr-pivot-toggle-request');
    toggles(el).at(-1)!.click();
    expect((await request).detail.path).to.deep.equal([null]);
  });

  it('moves nothing for a held, modified or already handled builder key', async () => {
    const el = await mount();
    const seen = requests(el);
    const city = chip(el, 'r:city');
    expect(key(city, { key: 'ArrowUp', ctrlKey: true, repeat: true }).defaultPrevented).to.equal(true);
    expect(key(city, { key: 'Delete', repeat: true }).defaultPrevented).to.equal(true);
    expect(key(chip(el, 'f:revenue'), { key: 'Delete', repeat: true }).defaultPrevented).to.equal(false);
    expect(key(city, { key: 'Delete', altKey: true }).defaultPrevented).to.equal(false);
    expect(key(root(el).querySelector('select[part="aggregation"]')!, { key: 'Delete' }).defaultPrevented).to.equal(false);
    const handled = (event: Event): void => event.preventDefault();
    city.addEventListener('keydown', handled);
    key(city, { key: 'Delete' });
    city.removeEventListener('keydown', handled);
    await el.updateComplete;
    expect(seen).to.have.length(0);
    expect(ids(el, 'rows')).to.deep.equal(['r:region', 'r:city']);
  });
});

describe('lr-pivot-table layout proposals', () => {
  it('moves a measure onto the field already laid out in another zone instead of duplicating it', async () => {
    const el = await mount({ columns: ['year', 'revenue'] });
    const seen = requests(el);
    await drag(el, 'v:rev', centerOf(list(el, 'rows')));
    expect(seen).to.have.length(1);
    expect(seen[0]!.field).to.equal('revenue');
    expect([...el.rows].sort()).to.deep.equal(['city', 'region', 'revenue']);
    expect(el.columns).to.deep.equal(['year']);
    expect(el.measures).to.deep.equal([]);
  });

  it('cannot turn a field-less count into a dimension, but reorders it under its own id', async () => {
    const el = await mount({ measures: [count, sum] });
    const seen = requests(el);
    await focusByKeyboard(chip(el, 'v:n'));
    await sendKeys({ press: 'Control+ArrowUp' });
    await el.updateComplete;
    expect(seen).to.have.length(0);
    await sendKeys({ press: 'Control+ArrowRight' });
    await waitUntil(() => el.measures[0] === sum);
    expect(seen.map((detail) => detail.field)).to.deep.equal(['n']);
    expect(ids(el, 'values')).to.deep.equal(['v:rev', 'v:n']);
  });

  it('proposes nothing when a measure is dropped where it already is or its aggregation is chosen again', async () => {
    const el = await mount();
    const seen = requests(el);
    await drag(el, 'v:rev', centerOf(list(el, 'values')));
    root(el).querySelector('select[part="aggregation"]')!.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(seen).to.have.length(0);
    expect(el.measures).to.deep.equal([sum]);
  });

  it('keeps the current sort when a field becomes a second measure', async () => {
    const el = await mount({ sort: { measure: 'rev', direction: 'asc' } });
    await focusByKeyboard(chip(el, 'c:year'));
    await sendKeys({ press: 'Control+ArrowDown' });
    await waitUntil(() => el.measures.length === 2);
    expect(el.sort).to.deep.equal({ measure: 'rev', direction: 'asc' });
    expect(ids(el, 'values')).to.include('v:year:sum');
  });

  it('moves focus to the first chip after the only, field-less measure is removed', async () => {
    const el = await mount({ measures: [count] });
    await focusByKeyboard(chip(el, 'v:n'));
    await sendKeys({ press: 'Delete' });
    await waitUntil(() => el.measures.length === 0 && focusedId(el) === ids(el, 'fields')[0]);
    expect(ids(el, 'values')).to.deep.equal([]);
  });

  it('does not announce a move whose change listener took the field out again', async () => {
    const el = await mount({ rows: ['region'] });
    el.addEventListener('lr-pivot-config-change', () => { el.rows = ['region']; }, { once: true });
    const before = sinkTexts().length;
    await focusByKeyboard(chip(el, 'f:city'));
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    expect(ids(el, 'rows')).to.deep.equal(['r:region']);
    expect(sinkTexts().slice(before).filter((message) => message.includes('City'))).to.deep.equal([]);
  });

  it('drops nothing when the builder is switched off in the middle of the release', async () => {
    const el = await mount({ rows: ['region'] });
    const seen = requests(el);
    const target = centerOf(list(el, 'rows'));
    const source = chip(el, 'f:city');
    pointer(source, 'pointerdown', centerOf(source));
    pointer(el, 'pointermove', target);
    el.withBuilder = false;
    pointer(el, 'pointerup', target, 0);
    await el.updateComplete;
    expect(seen).to.have.length(0);
    el.withBuilder = true;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"], [part~="zone-drop-target"]')).to.have.length(0);
  });

  it('inserts a dropped field by its visual position in a right-to-left zone', async () => {
    const el = await mount();
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    const first = chip(el, 'r:region').getBoundingClientRect();
    // Past the first chip's middle in reading order, but before the second chip.
    await drag(el, 'f:revenue', [first.left + 2, first.top + first.height / 2]);
    expect(el.rows).to.deep.equal(['region', 'revenue', 'city']);
  });
});

it('reports a copy from a removed table as failed without emitting copy events', async () => {
  const el = await mount();
  let events = 0;
  for (const type of ['lr-copy', 'lr-error', 'lr-copy-error']) el.addEventListener(type, () => { events += 1; });
  el.remove();
  const outcome = await el.copy();
  expect(outcome.ok).to.equal(false);
  expect(events).to.equal(0);
});

it('keeps an aggregation its field type does not offer selectable and selected', async () => {
  const el = await mount({ measures: [{ id: 'odd', field: 'region', aggregation: 'avg' }] });
  const select = root(el).querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
  expect(select.value).to.equal('avg');
  select.value = 'distinct';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(el.measures.map((measure) => measure.aggregation)).to.deep.equal(['distinct']);
  expect([...root(el).querySelectorAll('select[part="aggregation"] option')].map((option) => (option as HTMLOptionElement).value)).to.not.include('avg');
});

it('renders a single grand total without any row or column field', async () => {
  const el = await mount({ rows: [], columns: [], withBuilder: false });
  expect(toggles(el)).to.have.length(0);
  expect([...root(el).querySelectorAll('tbody td, tfoot td')].map((cell) => cell.textContent!.trim())).to.include('55');
});

it('ignores keys and aggregation changes on parts the host removed in the same task', async () => {
  const el = await mount();
  const seen = requests(el);
  const city = chip(el, 'r:city');
  await focusByKeyboard(city);
  el.rows = ['region'];
  expect(key(city, { key: 'ArrowLeft' }).defaultPrevented).to.equal(false);
  await el.updateComplete;
  expect(focusedId(el)).to.equal('f:city');

  const select = root(el).querySelector<HTMLSelectElement>('select')!;
  el.measures = [];
  select.value = 'avg';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(seen).to.deep.equal([]);

  el.rows = ['region', 'city'];
  await el.updateComplete;
  let toggled = 0;
  el.addEventListener('lr-pivot-toggle', () => { toggled += 1; });
  const toggle = toggles(el)[0]!;
  await focusByKeyboard(toggle);
  el.data = [];
  key(toggle, { key: 'ArrowLeft' });
  expect(toggled).to.equal(0);
  await el.updateComplete;
});

it('keeps the sort on a measure whose aggregation changes, and falls back when a member formatter throws', async () => {
  const fail = (): string => { throw new Error('no format'); };
  const el = await mount({ sort: { measure: 'rev', direction: 'desc' } });
  const select = root(el).querySelector<HTMLSelectElement>('select')!;
  select.value = 'avg';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(el.measures[0]!.aggregation).to.equal('avg');
  expect(el.sort?.measure).to.equal('rev');

  el.fields = [{ id: 'region', format: fail }, { id: 'city', type: 'date', format: fail }, ...fields.slice(2)];
  el.data = [{ region: 'North', city: '2024-05-06', year: 2024, revenue: 1 }];
  await el.updateComplete;
  const headers = [...root(el).querySelectorAll('[part="row-header"]')].map((node) => node.textContent ?? '');
  expect(headers[0]).to.contain('North');
  expect(headers[1]).to.contain('2024');
});

it('ignores a stale aggregation select after a different measure takes its id', async () => {
  const el = await mount();
  const seen = requests(el);
  const select = root(el).querySelector<HTMLSelectElement>('select')!;
  const replacement = [{ ...sum, field: 'year' }];
  el.measures = replacement;
  select.value = 'avg';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(seen.length).to.equal(0);
  expect(el.measures === replacement).to.equal(true);
  expect(root(el).querySelector<HTMLSelectElement>('select')!.value).to.equal('sum');
});
