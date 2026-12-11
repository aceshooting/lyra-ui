import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPivotTable, LyraPivotField, LyraPivotMeasure } from './pivot-table.class.js';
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
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

const root = (el: LyraPivotTable): ShadowRoot => el.shadowRoot!;
const text = (node: Element | null | undefined): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const zone = (el: LyraPivotTable, name: string): HTMLElement => root(el).querySelector<HTMLElement>(`[part~="zone"][data-zone="${name}"]`)!;
const chips = (el: LyraPivotTable, name: string): HTMLElement[] => [...zone(el, name).querySelectorAll<HTMLElement>('[part~="chip"]')];
const chipLabels = (el: LyraPivotTable, name: string): string[] => chips(el, name).map((node) => text(node.querySelector('[part="chip-label"]')));
const chip = (el: LyraPivotTable, name: string, label: string): HTMLElement =>
  chips(el, name).find((node) => text(node.querySelector('[part="chip-label"]')) === label)!;
const focusedChip = (el: LyraPivotTable): string => text((root(el).activeElement as HTMLElement | null)?.querySelector('[part="chip-label"]'));

async function builder(rows: readonly string[] = ['region', 'city'], measures: readonly LyraPivotMeasure[] = [sum]): Promise<LyraPivotTable> {
  const el = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder label="Sales" .data=${data} .fields=${fields}
    .rows=${rows} .columns=${['year']} .measures=${measures}></lr-pivot-table>`);
  await el.updateComplete;
  return el;
}

function pointer(target: EventTarget, type: string, x: number, y: number, extra: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, pointerId: 5, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, ...extra,
  }));
}

const center = (node: Element): [number, number] => {
  const rect = node.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
};

describe('lr-pivot-table builder edges', () => {
  it('walks back along a zone and leaves unbound, shifted and field-zone keys alone', async () => {
    const el = await builder();
    let requests = 0;
    el.addEventListener('lr-pivot-config-request', () => { requests += 1; });
    await focusByKeyboard(chip(el, 'rows', 'City'));
    await sendKeys({ press: 'ArrowLeft' });
    expect(focusedChip(el)).to.equal('Region');
    for (const key of ['a', 'Shift+ArrowRight', 'Shift+Delete']) {
      await sendKeys({ press: key });
      await el.updateComplete;
      expect(focusedChip(el)).to.equal('Region');
    }
    // A chip still in the field list has nothing to be removed from.
    await focusByKeyboard(chip(el, 'fields', 'Revenue'));
    await sendKeys({ press: 'Delete' });
    await el.updateComplete;
    expect(chipLabels(el, 'fields')).to.deep.equal(['Revenue']);
    expect(requests).to.equal(0);
  });

  it('moves a measure out of the values into a dimension zone by its field', async () => {
    const el = await builder(['region']);
    await focusByKeyboard(chip(el, 'values', 'Sum of Revenue'));
    await sendKeys({ press: 'Control+ArrowUp' });
    await waitUntil(() => el.columns.join() === 'year,revenue');
    expect(el.measures).to.deep.equal([]);
    expect(chipLabels(el, 'columns')).to.deep.equal(['Year', 'Revenue']);
  });

  it('ignores secondary-button presses, presses beside a chip and clicks that never drag', async () => {
    const el = await builder();
    let requests = 0;
    el.addEventListener('lr-pivot-config-request', () => { requests += 1; });
    const source = chip(el, 'rows', 'City');
    const [x, y] = center(source);
    const [tx, ty] = center(zone(el, 'columns').querySelector('[part="zone-list"]')!);

    pointer(source, 'pointerdown', x, y, { button: 2, buttons: 2 });
    pointer(el, 'pointermove', tx, ty, { buttons: 2 });
    pointer(el, 'pointerup', tx, ty, { button: 2, buttons: 0 });
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"]').length).to.equal(0);

    const list = zone(el, 'rows').querySelector('[part="zone-list"]')!;
    const rect = list.getBoundingClientRect();
    pointer(list, 'pointerdown', rect.right - 2, rect.bottom - 2);
    pointer(el, 'pointermove', tx, ty);
    pointer(el, 'pointerup', tx, ty, { buttons: 0 });
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"]').length).to.equal(0);

    pointer(source, 'pointerdown', x, y);
    pointer(el, 'pointerup', x, y, { buttons: 0 });
    await el.updateComplete;
    expect([requests, el.rows.join()]).to.deep.equal([0, 'region,city']);
  });

  it('follows only the pointer that started a drag, and drops nothing outside the zones or back into the field list', async () => {
    const el = await builder();
    let requests = 0;
    el.addEventListener('lr-pivot-config-request', () => { requests += 1; });
    const source = chip(el, 'rows', 'City');
    const [x, y] = center(source);
    const [tx, ty] = center(zone(el, 'columns').querySelector('[part="zone-list"]')!);
    pointer(source, 'pointerdown', x, y);
    pointer(el, 'pointermove', tx, ty);
    await el.updateComplete;
    expect(source.getAttribute('part')).to.include('chip-dragging');
    // Another pointer moving or lifting does not steer or end this drag.
    pointer(el, 'pointermove', x, y, { pointerId: 6 });
    pointer(el, 'pointerup', x, y, { pointerId: 6, buttons: 0 });
    await el.updateComplete;
    expect(chip(el, 'rows', 'City').getAttribute('part')).to.include('chip-dragging');
    // Released over the table rather than a zone.
    const table = root(el).querySelector<HTMLElement>('[part="table"]') ?? root(el).querySelector<HTMLElement>('table')!;
    const [ox, oy] = center(table);
    pointer(el, 'pointermove', ox, oy);
    pointer(el, 'pointerup', ox, oy, { buttons: 0 });
    await el.updateComplete;
    expect([requests, el.rows.join()]).to.deep.equal([0, 'region,city']);

    // A field dragged within the field list stays where it is.
    const revenue = chip(el, 'fields', 'Revenue');
    const [rx, ry] = center(revenue);
    const [fx, fy] = center(zone(el, 'fields').querySelector('[part="zone-list"]')!);
    pointer(revenue, 'pointerdown', rx, ry);
    pointer(el, 'pointermove', fx + 8, fy + 8);
    pointer(el, 'pointerup', fx + 8, fy + 8, { buttons: 0 });
    await el.updateComplete;
    expect([requests, chipLabels(el, 'fields').join()]).to.deep.equal([0, 'Revenue']);
  });
});
