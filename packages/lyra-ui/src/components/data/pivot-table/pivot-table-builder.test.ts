import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraPivotConfigDetail, LyraPivotTable, LyraPivotField, LyraPivotMeasure } from './pivot-table.class.js';
import { PIVOT_MAX_AXIS_FIELDS } from './pivot-table-model.js';
import '../../lr-pivot-table.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'city', label: 'City' },
  { id: 'year', label: 'Year', type: 'number' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
];
const data = [
  { region: 'North', city: 'Oslo', year: 2024, revenue: 10 },
  { region: 'South', city: 'Rome', year: 2025, revenue: 40 },
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

const root = (el: LyraPivotTable): ShadowRoot => el.shadowRoot!;
const text = (node: Element | null | undefined): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const zone = (el: LyraPivotTable, name: string): HTMLElement => root(el).querySelector<HTMLElement>(`[part~="zone"][data-zone="${name}"]`)!;
const chips = (el: LyraPivotTable, name: string): HTMLElement[] => [...zone(el, name).querySelectorAll<HTMLElement>('[part~="chip"]')];
const chipLabels = (el: LyraPivotTable, name: string): string[] => chips(el, name).map((chip) => text(chip.querySelector('[part="chip-label"]')));
const chip = (el: LyraPivotTable, name: string, label: string): HTMLElement =>
  chips(el, name).find((node) => text(node.querySelector('[part="chip-label"]')) === label)!;
const focusedChip = (el: LyraPivotTable): string => text((root(el).activeElement as HTMLElement | null)?.querySelector('[part="chip-label"]'));
const lastAnnouncement = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.lastElementChild?.textContent ?? '';

async function builder(rows: readonly string[] = ['region'], columns: readonly string[] = ['year'],
  measures: readonly LyraPivotMeasure[] = [sum]): Promise<LyraPivotTable> {
  const el = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder label="Sales" .data=${data} .fields=${fields}
    .rows=${rows} .columns=${columns} .measures=${measures}></lr-pivot-table>`);
  await el.updateComplete;
  return el;
}

describe('lr-pivot-table builder', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('renders four labelled zones with one roving tab stop and is accessible', async () => {
    const el = await builder();
    const region = root(el).querySelector<HTMLElement>('[part="builder"]')!;
    expect(region.getAttribute('role')).to.equal('group');
    expect(region.getAttribute('aria-label')).to.equal('Pivot fields');
    expect(chipLabels(el, 'fields')).to.deep.equal(['City', 'Revenue']);
    expect(chipLabels(el, 'rows')).to.deep.equal(['Region']);
    expect(chipLabels(el, 'columns')).to.deep.equal(['Year']);
    expect(chipLabels(el, 'values')).to.deep.equal(['Sum of Revenue']);
    const list = zone(el, 'rows').querySelector('[part="zone-list"]')!;
    expect(text(root(el).getElementById(list.getAttribute('aria-labelledby')!))).to.equal('Rows');
    expect([...root(el).querySelectorAll('[part~="chip"][tabindex="0"]')].length).to.equal(1);
    const help = root(el).getElementById(chip(el, 'fields', 'City').getAttribute('aria-describedby')!);
    expect(text(help)).to.include('Hold Control or Command');
    expect(zone(el, 'values').querySelector<HTMLSelectElement>('select[part="aggregation"]')!.getAttribute('aria-label'))
      .to.equal('Aggregation for Revenue');
    await expect(el).to.be.accessible();
  });

  it('moves focus with arrow keys, swapping left and right under RTL', async () => {
    const el = await builder(['region', 'city']);
    await focusByKeyboard(chip(el, 'fields', 'Revenue'));
    await sendKeys({ press: 'ArrowDown' });
    expect(focusedChip(el)).to.equal('Region');
    await sendKeys({ press: 'ArrowRight' });
    expect(focusedChip(el)).to.equal('City');
    await sendKeys({ press: 'ArrowDown' });
    expect(focusedChip(el)).to.equal('Year');
    await sendKeys({ press: 'ArrowUp' });
    expect(focusedChip(el)).to.equal('Region');
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    expect(focusedChip(el)).to.equal('City');
    expect([...root(el).querySelectorAll('[part~="chip"][tabindex="0"]')].length).to.equal(1);
  });

  it('moves, reorders and removes dimensions through cancelable requests and announces each change', async () => {
    const rows = Object.freeze(['region']);
    const el = await builder(rows);
    const requests: LyraPivotConfigDetail[] = [];
    el.addEventListener('lr-pivot-config-request', (event) => requests.push(event.detail));
    await focusByKeyboard(chip(el, 'fields', 'City'));
    const changed = oneEvent(el, 'lr-pivot-config-change');
    await sendKeys({ press: 'Control+ArrowDown' });
    await changed;
    await el.updateComplete;
    expect(requests.at(-1)).to.deep.include({ rows: ['region', 'city'], columns: ['year'], field: 'city' });
    // The detail is an immutable snapshot that keeps the host's measure objects.
    expect(Object.isFrozen(requests.at(-1)!.rows)).to.equal(true);
    expect(requests.at(-1)!.measures[0] === sum).to.equal(true);
    expect(el.rows).to.deep.equal(['region', 'city']);
    expect(rows).to.deep.equal(['region']);
    expect(chipLabels(el, 'fields')).to.deep.equal(['Revenue']);
    expect(focusedChip(el)).to.equal('City');
    await waitUntil(() => lastAnnouncement() === 'City moved to Rows, position 2 of 2.');

    await sendKeys({ press: 'Control+ArrowLeft' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['city', 'region']);
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    await sendKeys({ press: 'Control+ArrowLeft' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['region', 'city']);

    // An auto-repeated chord does nothing.
    root(el).activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, repeat: true, bubbles: true, composed: true }));
    expect(requests.length).to.equal(3);
    await sendKeys({ press: 'Delete' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['region']);
    expect(chipLabels(el, 'fields')).to.deep.equal(['City', 'Revenue']);
    await waitUntil(() => lastAnnouncement() === 'City removed from Rows.');
    expect(requests.length).to.equal(4);
  });

  it('keeps a field in its original zone when the destination is full but allows reordering there', async () => {
    const el = await builder();
    const extra = Array.from({ length: PIVOT_MAX_AXIS_FIELDS - 2 }, (_, i) => ({ id: `f${i}` }));
    el.fields = [...fields, ...extra];
    const rows = ['region', 'city', ...extra.map((field) => field.id)];
    el.rows = rows;
    await el.updateComplete;
    const events: string[] = [];
    for (const name of ['lr-pivot-config-request', 'lr-pivot-config-change'] as const) {
      el.addEventListener(name, () => events.push(name));
    }
    await focusByKeyboard(chip(el, 'columns', 'Year'));
    await sendKeys({ press: 'Control+ArrowUp' });
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(el.columns).to.deep.equal(['year']);
    expect(el.rows).to.deep.equal(rows);
    expect(focusedChip(el)).to.equal('Year');
    await waitUntil(() => lastAnnouncement() === 'The change to Year was not applied.');

    await focusByKeyboard(chip(el, 'rows', 'City'));
    await sendKeys({ press: 'Control+ArrowLeft' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['city', 'region', ...rows.slice(2)]);
    expect(events).to.deep.equal(['lr-pivot-config-request', 'lr-pivot-config-change']);
  });

  it('turns a dimension into a measure and back, and changes its aggregation', async () => {
    const el = await builder([], ['year'], []);
    await focusByKeyboard(chip(el, 'columns', 'Year'));
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    expect(el.columns).to.deep.equal([]);
    expect(el.measures).to.deep.equal([{ id: 'year:sum', field: 'year', aggregation: 'sum' }]);
    expect(chipLabels(el, 'values')).to.deep.equal(['Sum of Year']);
    expect(chipLabels(el, 'fields')).to.deep.equal(['Region', 'City', 'Year', 'Revenue']);
    await waitUntil(() => lastAnnouncement() === 'Sum of Year moved to Values, position 1 of 1.');
    const select = zone(el, 'values').querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
    select.value = 'avg';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.measures).to.deep.equal([{ id: 'year:sum', field: 'year', aggregation: 'avg' }]);
    expect(chipLabels(el, 'values')).to.deep.equal(['Average of Year']);
    // A text field defaults to a count.
    await focusByKeyboard(chip(el, 'fields', 'Region'));
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    expect(el.measures.map((measure) => measure.id)).to.deep.equal(['year:sum', 'region:count']);
    await sendKeys({ press: 'Control+ArrowUp' });
    await el.updateComplete;
    expect(el.columns).to.deep.equal(['region']);
    expect(el.measures.map((measure) => measure.id)).to.deep.equal(['year:sum']);
    await focusByKeyboard(chip(el, 'values', 'Average of Year'));
    await sendKeys({ press: 'Backspace' });
    await el.updateComplete;
    expect(el.measures).to.deep.equal([]);
  });

  it('leaves the config untouched when a request is prevented, and honours a host-applied change', async () => {
    const el = await builder();
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-pivot-config-request', veto);
    await focusByKeyboard(chip(el, 'fields', 'City'));
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['region']);
    await waitUntil(() => lastAnnouncement() === 'The change to City was not applied.');
    el.removeEventListener('lr-pivot-config-request', veto);
    const host = (event: CustomEvent<LyraPivotConfigDetail>): void => {
      event.preventDefault();
      el.rows = [...event.detail.rows];
    };
    el.addEventListener('lr-pivot-config-request', host as EventListener);
    let settled = false;
    el.addEventListener('lr-pivot-config-change', () => { settled = true; });
    await sendKeys({ press: 'Control+ArrowDown' });
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['region', 'city']);
    expect(settled).to.equal(false);
    await waitUntil(() => lastAnnouncement() === 'City moved to Rows, position 2 of 2.');
  });

  it('drops a pointer-dragged chip into another zone, and an interrupted drag changes nothing', async () => {
    const el = await builder();
    const request = oneEvent(el, 'lr-pivot-config-request');
    await sendMouse({ type: 'move', position: center(chip(el, 'fields', 'City')) });
    await sendMouse({ type: 'down' });
    const [x, y] = center(zone(el, 'columns').querySelector('[part="zone-list"]')!);
    await sendMouse({ type: 'move', position: [x - 20, y] });
    await sendMouse({ type: 'move', position: [x + 40, y] });
    await waitUntil(() => zone(el, 'columns').getAttribute('part')!.includes('zone-drop-target'));
    expect(chip(el, 'fields', 'City').getAttribute('part')).to.include('chip-dragging');
    await sendMouse({ type: 'up' });
    expect((await request).detail.columns).to.deep.equal(['year', 'city']);
    await el.updateComplete;
    expect(chipLabels(el, 'columns')).to.deep.equal(['Year', 'City']);

    let requested = false;
    el.addEventListener('lr-pivot-config-request', () => { requested = true; });
    const source = chip(el, 'fields', 'Revenue');
    const rect = source.getBoundingClientRect();
    const target = zone(el, 'rows').querySelector('[part="zone-list"]')!.getBoundingClientRect();
    const init = (px: number, py: number): PointerEventInit => ({
      bubbles: true, composed: true, pointerId: 9, isPrimary: true, button: 0, buttons: 1, clientX: px, clientY: py,
    });
    source.dispatchEvent(new PointerEvent('pointerdown', init(rect.left + 4, rect.top + 4)));
    el.dispatchEvent(new PointerEvent('pointermove', init(target.left + 30, target.top + 10)));
    await el.updateComplete;
    expect(source.getAttribute('part')).to.include('chip-dragging');
    el.dispatchEvent(new PointerEvent('pointercancel', init(target.left + 30, target.top + 10)));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"], [part~="zone-drop-target"]').length).to.equal(0);
    el.dispatchEvent(new PointerEvent('pointerup', init(target.left + 30, target.top + 10)));
    expect(requested).to.equal(false);
    expect(el.rows).to.deep.equal(['region']);
  });

  it('cancels a drag on Escape and on disconnect, and retires a commit whose listener disconnects the table', async () => {
    const el = await builder();
    const source = chip(el, 'fields', 'City');
    const rect = source.getBoundingClientRect();
    const init = (px: number, py: number): PointerEventInit => ({
      bubbles: true, composed: true, pointerId: 3, isPrimary: true, button: 0, buttons: 1, clientX: px, clientY: py,
    });
    source.dispatchEvent(new PointerEvent('pointerdown', init(rect.left + 4, rect.top + 4)));
    el.dispatchEvent(new PointerEvent('pointermove', init(rect.left + 60, rect.top + 60)));
    await el.updateComplete;
    source.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"]').length).to.equal(0);

    source.dispatchEvent(new PointerEvent('pointerdown', init(rect.left + 4, rect.top + 4)));
    el.dispatchEvent(new PointerEvent('pointermove', init(rect.left + 60, rect.top + 60)));
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"]').length).to.equal(0);

    el.addEventListener('lr-pivot-config-request', () => el.remove(), { once: true });
    let settled = false;
    el.addEventListener('lr-pivot-config-change', () => { settled = true; });
    await focusByKeyboard(chip(el, 'fields', 'City'));
    await sendKeys({ press: 'Control+ArrowDown' });
    expect(settled).to.equal(false);
    expect(el.rows).to.deep.equal(['region']);
  });

  it('exposes each area as a listbox of options with the roving chip selected', async () => {
    const el = await builder();
    const list = zone(el, 'fields').querySelector('[part="zone-list"]')!;
    expect(list.getAttribute('role')).to.equal('listbox');
    expect(list.getAttribute('aria-orientation')).to.equal('horizontal');
    expect(chips(el, 'fields').map((node) => node.getAttribute('role'))).to.deep.equal(['option', 'option']);
    expect(chips(el, 'fields').map((node) => node.getAttribute('aria-selected'))).to.deep.equal(['true', 'false']);
    expect(chips(el, 'values')[0]!.querySelectorAll('select').length).to.equal(0);
    expect(getComputedStyle(chips(el, 'fields')[0]!).touchAction).to.equal('none');
    await focusByKeyboard(chip(el, 'fields', 'City'));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(chips(el, 'fields').map((node) => node.getAttribute('aria-selected'))).to.deep.equal(['false', 'true']);
    await expect(el).to.be.accessible();
  });

  it('drags a chip with a pen', async () => {
    const el = await builder();
    const source = chip(el, 'fields', 'City');
    const from = source.getBoundingClientRect();
    const to = zone(el, 'rows').querySelector('[part="zone-list"]')!.getBoundingClientRect();
    const init = (px: number, py: number, buttons = 1): PointerEventInit => ({
      bubbles: true, composed: true, pointerId: 21, pointerType: 'pen', isPrimary: true, button: 0, buttons, clientX: px, clientY: py,
    });
    const request = oneEvent(el, 'lr-pivot-config-request');
    source.dispatchEvent(new PointerEvent('pointerdown', init(from.left + 4, from.top + 4)));
    el.dispatchEvent(new PointerEvent('pointermove', init(to.right - 4, to.top + to.height / 2)));
    el.dispatchEvent(new PointerEvent('pointerup', init(to.right - 4, to.top + to.height / 2, 0)));
    expect((await request).detail.rows).to.deep.equal(['region', 'city']);
  });

  it('keeps the label and number format of a measure whose aggregation changes', async () => {
    const format = { maximumFractionDigits: 1 };
    const el = await builder(['region'], ['year'], [{ ...sum, label: 'Turnover', format }]);
    const select = zone(el, 'values').querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
    select.value = 'avg';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.measures).to.deep.equal([{ id: 'rev', field: 'revenue', aggregation: 'avg', label: 'Turnover', format }]);
    expect(chipLabels(el, 'values')).to.deep.equal(['Turnover']);
  });

  it('restores the aggregation select when a change is prevented', async () => {
    const el = await builder();
    el.addEventListener('lr-pivot-config-request', (event) => event.preventDefault());
    const select = (): HTMLSelectElement => zone(el, 'values').querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
    select().value = 'avg';
    select().dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(select().value).to.equal('sum');
    expect(el.measures).to.deep.equal([sum]);
    await waitUntil(() => lastAnnouncement() === 'The change to Sum of Revenue was not applied.');
  });

  it('moves focus to a neighbouring chip after removing a field-less count, and clears a sort on a removed measure', async () => {
    const count: LyraPivotMeasure = { id: 'n', aggregation: 'count' };
    const el = await builder(['region'], ['year'], [count, sum]);
    el.sort = { measure: 'n', direction: 'desc' };
    await el.updateComplete;
    const sorts: unknown[] = [];
    el.addEventListener('lr-pivot-sort-change', (event) => sorts.push((event as CustomEvent).detail.sort));
    await focusByKeyboard(chip(el, 'values', 'Count'));
    await sendKeys({ press: 'Delete' });
    await el.updateComplete;
    expect(el.measures).to.deep.equal([sum]);
    expect(focusedChip(el)).to.equal('Sum of Revenue');
    expect(el.sort).to.equal(null);
    expect(sorts).to.deep.equal([null]);
  });
});

it('keeps measure identities and accessible names distinct when a field is added again and reordered', async () => {
  const existing: LyraPivotMeasure[] = [
    { id: 'year:sum', field: 'year', aggregation: 'avg', label: 'Mean year' },
    { id: 'year:sum-2', field: 'year', aggregation: 'count', label: 'Reported years' },
  ];
  const el = await builder(['region'], ['year'], existing);
  await focusByKeyboard(chip(el, 'columns', 'Year'));
  await sendKeys({ press: 'Control+ArrowDown' });
  await el.updateComplete;
  expect(el.measures.map(measure => measure.id)).to.deep.equal(['year:sum', 'year:sum-2', 'year:sum-3']);
  expect([...zone(el, 'values').querySelectorAll('select')].map(select => select.getAttribute('aria-label')))
    .to.deep.equal(['Aggregation for Mean year', 'Aggregation for Reported years', 'Aggregation for Sum of Year']);
  await sendKeys({ press: 'Control+ArrowLeft' });
  await el.updateComplete;
  expect(el.measures.map(measure => measure.id)).to.deep.equal(['year:sum', 'year:sum-3', 'year:sum-2']);
  expect(focusedChip(el)).to.equal('Sum of Year');
  await sendKeys({ press: 'Home' });
  expect(focusedChip(el)).to.equal('City');
  await sendKeys({ press: 'End' });
  expect(focusedChip(el)).to.equal('Reported years');
  await sendKeys({ press: 'Control+ArrowUp' });
  await el.updateComplete;
  expect(el.columns).to.deep.equal(['year']);
  expect(el.measures.map(measure => measure.id)).to.deep.equal(['year:sum', 'year:sum-3']);
  expect(focusedChip(el)).to.equal('Year');
});

it('cancels a pen drag whose primary button is released between pointer events', async () => {
  const el = await builder();
  let requests = 0;
  el.addEventListener('lr-pivot-config-request', () => { requests++; });
  const source = chip(el, 'fields', 'City');
  const from = source.getBoundingClientRect();
  const to = zone(el, 'rows').getBoundingClientRect();
  const event = (type: string, x: number, y: number, buttons: number) =>
    new PointerEvent(type, { bubbles: true, composed: true, isPrimary: true, pointerId: 7, pointerType: 'pen', button: 0, buttons, clientX: x, clientY: y });
  source.dispatchEvent(event('pointerdown', from.left + 2, from.top + 2, 1));
  el.dispatchEvent(event('pointermove', from.left + 3, from.top + 2, 1));
  await el.updateComplete;
  expect(source.getAttribute('part')).not.to.contain('chip-dragging');
  el.dispatchEvent(event('pointermove', to.left + 4, to.top + 4, 1));
  await el.updateComplete;
  expect(source.getAttribute('part')).to.contain('chip-dragging');
  el.dispatchEvent(event('pointermove', to.left + 4, to.top + 4, 0));
  el.dispatchEvent(event('pointerup', to.left + 4, to.top + 4, 0));
  await el.updateComplete;
  expect(root(el).querySelectorAll('[part~="chip-dragging"], [part~="zone-drop-target"]').length).to.equal(0);
  expect(requests).to.equal(0);
  expect(el.rows).to.deep.equal(['region']);
});
