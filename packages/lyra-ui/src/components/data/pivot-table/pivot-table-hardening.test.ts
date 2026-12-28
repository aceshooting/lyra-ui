import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { registerLyraLocale } from '../../../internal/localization.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import {
  aggregateValues,
  buildPivotGrid,
  buildPivotModel,
  PIVOT_MAX_AXIS_FIELDS,
  PIVOT_MAX_RECORDS,
  type PivotInput,
} from './pivot-table-model.js';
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
  { region: 'North', city: 'Bergen', year: 2025, revenue: 20 },
  { region: 'South', city: 'Rome', year: 2025, revenue: 40 },
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

const root = (el: LyraPivotTable): ShadowRoot => el.shadowRoot!;
const text = (node: Element | null | undefined): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const zone = (el: LyraPivotTable, name: string): HTMLElement => root(el).querySelector<HTMLElement>(`[part~="zone"][data-zone="${name}"]`)!;
const chipById = (el: LyraPivotTable, id: string): HTMLElement | null => root(el).querySelector<HTMLElement>(`[data-chip="${id}"]`);
const activeChipId = (el: LyraPivotTable): string | null => root(el).activeElement?.getAttribute('data-chip') ?? null;
const activeToggleKey = (el: LyraPivotTable): string | null => root(el).activeElement?.getAttribute('data-key') ?? null;
const pointer = (pointerId: number, x: number, y: number, buttons = 1): PointerEventInit => ({
  bubbles: true, composed: true, pointerId, isPrimary: true, button: 0, buttons, clientX: x, clientY: y,
});
const middle = (node: Element): [number, number] => {
  const rect = node.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
};

async function builder(): Promise<LyraPivotTable> {
  const el = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder label="Sales" .data=${data} .fields=${fields}
    .rows=${['region']} .columns=${['year']} .measures=${[sum]}></lr-pivot-table>`);
  await el.updateComplete;
  return el;
}

function revoked(): unknown[] {
  const { proxy, revoke } = Proxy.revocable([] as unknown[], {});
  revoke();
  return proxy;
}

function throwingArray(first: unknown = 'region'): unknown[] {
  const list: unknown[] = [first];
  Object.defineProperty(list, 1, { enumerable: true, get: () => { throw new Error('index'); } });
  return list;
}

const input = (overrides: Partial<PivotInput>): PivotInput => ({
  data, fields, rows: ['region'], columns: ['year'], measures: [sum], sort: null, locale: 'en', ...overrides,
});

describe('lr-pivot-table hardening', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('folds negative zero out of min and max in any record order', () => {
    for (const aggregation of ['min', 'max'] as const) {
      expect(Object.is(aggregateValues(aggregation, [-0, 0], 2), 0)).to.equal(true);
      expect(Object.is(aggregateValues(aggregation, [0, -0], 2), 0)).to.equal(true);
      expect(Object.is(aggregateValues(aggregation, [-0], 1), 0)).to.equal(true);
    }
  });

  it('renders a negative-zero minimum as 0', async () => {
    const el = await fixture<LyraPivotTable>(html`<lr-pivot-table label="Zero" .data=${[{ k: 'a', v: -0 }, { k: 'a', v: 0 }]}
      .fields=${[{ id: 'k' }, { id: 'v', type: 'number' }]} .rows=${['k']}
      .measures=${[{ id: 'm', field: 'v', aggregation: 'min' }]}></lr-pivot-table>`);
    const values = [...root(el).querySelectorAll('td[part~="cell"]')].map((cell) => text(cell));
    expect(values).to.deep.equal(['0', '0']);
  });

  it('builds a model from revoked proxies, throwing getters and throwing array entries', () => {
    const hostileField = {
      get id(): string { throw new Error('id'); },
    };
    const hostileMeasure = { id: 'm', field: 'revenue', get aggregation(): string { throw new Error('aggregation'); } };
    const hostileSort = { get measure(): string { throw new Error('sort'); }, direction: 'asc' };
    const cases: Partial<PivotInput>[] = [
      { data: revoked() }, { fields: revoked() }, { rows: revoked() }, { columns: revoked() }, { measures: revoked() },
      { sort: revoked() }, { fields: [hostileField, ...fields] }, { measures: [hostileMeasure, sum] },
      { sort: hostileSort }, { rows: throwingArray() }, { data: throwingArray(data[0]) },
    ];
    for (const overrides of cases) {
      const model = buildPivotModel(input(overrides));
      expect(() => buildPivotGrid(model, new Set(), { maxRows: 100, maxColumns: 100 })).to.not.throw();
    }
    expect(buildPivotModel(input({ fields: [hostileField, ...fields] })).fields.size).to.equal(4);
    expect(buildPivotModel(input({ rows: throwingArray() })).rowFields.map((field) => field.id)).to.deep.equal(['region']);
  });

  it('caps the record limit at the record ceiling, also for an infinite limit', () => {
    const record = { region: 'North', year: 2024, revenue: 1 };
    const many = Array.from({ length: PIVOT_MAX_RECORDS + 1 }, () => record);
    const model = buildPivotModel(input({ data: many, recordLimit: Number.POSITIVE_INFINITY }));
    expect(model.recordCount).to.equal(PIVOT_MAX_RECORDS);
    expect(model.recordLimited).to.equal(true);
  });

  it('bounds each axis to a fixed number of levels', () => {
    const count = PIVOT_MAX_AXIS_FIELDS * 4;
    const deepFields = Array.from({ length: count }, (_, index) => ({ id: `f${index}` }));
    const record = Object.fromEntries(deepFields.map((field) => [field.id, 'x']));
    const ids = deepFields.map((field) => field.id);
    const model = buildPivotModel(input({
      data: [record], fields: deepFields, rows: ids.slice(0, count / 2), columns: ids.slice(count / 2), measures: [],
    }));
    expect(model.rowFields.length).to.equal(PIVOT_MAX_AXIS_FIELDS);
    expect(model.columnFields.length).to.equal(PIVOT_MAX_AXIS_FIELDS);
    const grid = buildPivotGrid(model, new Set(), { maxRows: 1000, maxColumns: 1000 });
    expect(grid.rows.length).to.equal(PIVOT_MAX_AXIS_FIELDS);
  });

  it('renders hostile property values without rejecting its update', async () => {
    const el = await builder();
    const hostileSort = { get measure(): string { throw new Error('sort'); }, get direction(): string { throw new Error('dir'); } };
    const assignments: ((table: LyraPivotTable) => void)[] = [
      (table) => { table.data = revoked(); },
      (table) => { table.fields = revoked() as never; },
      (table) => { table.rows = revoked() as never; },
      (table) => { table.columns = revoked() as never; },
      (table) => { table.measures = revoked() as never; },
      (table) => { table.collapsedKeys = revoked() as never; },
      (table) => { table.sort = hostileSort as never; },
    ];
    for (const assign of assignments) {
      el.data = data;
      el.fields = fields;
      el.rows = ['region'];
      el.columns = ['year'];
      el.measures = [sum];
      el.collapsedKeys = [];
      el.sort = null;
      await el.updateComplete;
      assign(el);
      let failed = false;
      await el.updateComplete.catch(() => { failed = true; });
      expect(failed).to.equal(false);
    }
    expect(root(el).querySelectorAll('[part~="measure-header-sorted"]').length).to.equal(0);
  });

  it('keeps the dragging fill while the dragged chip is hovered', async () => {
    const el = await builder();
    el.style.setProperty('--lr-transition-interactive', 'none');
    el.style.setProperty('--lr-pivot-table-chip-hover-bg', 'rgb(1, 2, 3)');
    el.style.setProperty('--lr-pivot-table-chip-dragging-bg', 'rgb(4, 5, 6)');
    const chip = chipById(el, 'f:city')!;
    const [x, y] = middle(chip);
    chip.dispatchEvent(new PointerEvent('pointerdown', pointer(41, x, y)));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(41, x + 20, y + 20)));
    await el.updateComplete;
    expect(chip.getAttribute('part')).to.include('chip-dragging');
    await hoverUntilMatched(chip, 'dragged chip hovered');
    await waitUntil(() => getComputedStyle(chip).backgroundColor !== '');
    expect(getComputedStyle(chip).backgroundColor).to.equal('rgb(4, 5, 6)');
    el.dispatchEvent(new PointerEvent('pointercancel', pointer(41, x, y)));
  });

  it('starts a drag from a chip whose element belongs to another realm', async () => {
    const el = await builder();
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Realm"></iframe>`);
    const foreign = frame.contentDocument!.createElement('li');
    foreign.setAttribute('data-chip', 'f:city');
    zone(el, 'fields').querySelector('[part="zone-list"]')!.append(foreign);
    const [x, y] = middle(chipById(el, 'f:city')!);
    foreign.dispatchEvent(new PointerEvent('pointerdown', pointer(42, x, y)));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(42, x + 30, y + 30)));
    await el.updateComplete;
    expect(chipById(el, 'f:city')!.getAttribute('part')).to.include('chip-dragging');
    el.dispatchEvent(new PointerEvent('pointercancel', pointer(42, x, y)));
    foreign.remove();
  });

  it('abandons a drag when the builder closes and never applies it while hidden', async () => {
    const el = await builder();
    let requested = 0;
    el.addEventListener('lr-pivot-config-request', () => { requested += 1; });
    const chip = chipById(el, 'f:city')!;
    const [x, y] = middle(chip);
    const [rx, ry] = middle(zone(el, 'rows').querySelector('[part="zone-list"]')!);
    chip.dispatchEvent(new PointerEvent('pointerdown', pointer(43, x, y)));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(43, rx, ry)));
    await el.updateComplete;
    expect(zone(el, 'rows').getAttribute('part')).to.include('zone-drop-target');
    el.withBuilder = false;
    await el.updateComplete;
    el.dispatchEvent(new PointerEvent('pointerup', pointer(43, -50, -50, 0)));
    expect(requested).to.equal(0);
    expect(el.rows).to.deep.equal(['region']);
    el.withBuilder = true;
    await el.updateComplete;
    const [cx, cy] = middle(zone(el, 'columns').querySelector('[part="zone-list"]')!);
    el.dispatchEvent(new PointerEvent('pointermove', pointer(43, cx, cy)));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"], [part~="zone-drop-target"]').length).to.equal(0);
  });

  it('abandons a drag whose chip the host moves away', async () => {
    const el = await builder();
    let requested = 0;
    el.addEventListener('lr-pivot-config-request', () => { requested += 1; });
    const chip = chipById(el, 'f:city')!;
    const [x, y] = middle(chip);
    chip.dispatchEvent(new PointerEvent('pointerdown', pointer(44, x, y)));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(44, x + 30, y + 30)));
    await el.updateComplete;
    el.rows = ['region', 'city'];
    await el.updateComplete;
    const [vx, vy] = middle(zone(el, 'values').querySelector('[part="zone-list"]')!);
    el.dispatchEvent(new PointerEvent('pointermove', pointer(44, vx, vy)));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="chip-dragging"], [part~="zone-drop-target"]').length).to.equal(0);
    el.dispatchEvent(new PointerEvent('pointerup', pointer(44, vx, vy, 0)));
    expect(requested).to.equal(0);
  });

  it('leaves focus the user moved to the light DOM from inside an outer shadow root', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="away">Away</button></div>`);
    const outer = wrapper.attachShadow({ mode: 'open' });
    outer.innerHTML = '<slot></slot>';
    const el = document.createElement('lr-pivot-table') as LyraPivotTable;
    Object.assign(el, { withBuilder: true, label: 'Sales', data, fields, rows: ['region'], columns: ['year'], measures: [sum] });
    outer.append(el);
    await el.updateComplete;
    await focusByKeyboard(chipById(el, 'f:city')!);
    chipById(el, 'f:city')!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
    }));
    const away = wrapper.querySelector<HTMLButtonElement>('#away')!;
    away.focus();
    await el.updateComplete;
    expect(el.rows).to.deep.equal(['region', 'city']);
    expect(document.activeElement?.id).to.equal('away');
  });

  it('moves focus to the parent toggle when the host collapses the group around the focused toggle', async () => {
    const el = await fixture<LyraPivotTable>(html`<lr-pivot-table label="Sales" .data=${data} .fields=${fields}
      .rows=${['region', 'city', 'year']} .measures=${[sum]}></lr-pivot-table>`);
    const toggle = (label: string): HTMLButtonElement =>
      [...root(el).querySelectorAll<HTMLButtonElement>('button[part~="toggle"]')].find((node) => text(node) === label)!;
    const north = toggle('North').getAttribute('data-key')!;
    await focusByKeyboard(toggle('Oslo'));
    el.collapsedKeys = [north];
    await el.updateComplete;
    expect(activeToggleKey(el)).to.equal(north);
  });

  it('moves focus to the same field when the host moves the focused chip away', async () => {
    const el = await builder();
    await focusByKeyboard(chipById(el, 'r:region')!);
    el.rows = [];
    await el.updateComplete;
    expect(activeChipId(el)).to.equal('f:region');
  });

  it('re-renders column headers for a private-use locale whose catalog changes', async () => {
    registerLyraLocale('x-pvta', { pivotTableGrandTotal: 'Alpha total' });
    registerLyraLocale('x-pvtb', { pivotTableGrandTotal: 'Beta total' });
    const el = await fixture<LyraPivotTable>(html`<lr-pivot-table lang="x-pvta" label="Catalog" .data=${data} .fields=${fields}
      .rows=${['region']} .columns=${['year']} .measures=${[{ ...sum, label: 'Revenue' }]}></lr-pivot-table>`);
    const totals = (): string[] => [...root(el).querySelectorAll('[part~="column-header-total"], [part~="row-header-total"]')]
      .map((node) => text(node));
    expect(totals()).to.deep.equal(['Alpha total', 'Alpha total']);
    registerLyraLocale('x-pvta', { pivotTableGrandTotal: 'Gamma total' });
    await waitUntil(() => totals()[1] === 'Gamma total');
    await el.updateComplete;
    expect(totals()).to.deep.equal(['Gamma total', 'Gamma total']);
    el.lang = 'x-pvtb';
    await waitUntil(() => totals()[1] === 'Beta total');
    await el.updateComplete;
    expect(totals()).to.deep.equal(['Beta total', 'Beta total']);
  });

  const revocableMeasure = (): { measure: LyraPivotMeasure; revoke: () => void } => {
    const { proxy, revoke } = Proxy.revocable({ ...sum }, {});
    return { measure: proxy, revoke };
  };
  const count: LyraPivotMeasure = { id: 'n', aggregation: 'count' };

  it('reorders and re-aggregates a measure whose object became unreadable after it rendered', async () => {
    const el = await builder();
    const { measure, revoke } = revocableMeasure();
    el.measures = [measure, count];
    await el.updateComplete;
    const details: string[][] = [];
    el.addEventListener('lr-pivot-config-request', (event) => {
      event.preventDefault();
      details.push(event.detail.measures.map((entry) =>
        entry === measure ? 'revoked' : `${entry.id}:${entry.aggregation}:${entry.field ?? ''}`));
    });
    revoke();
    chipById(el, 'v:rev')!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
    }));
    expect(details).to.deep.equal([['n:count:', 'revoked']]);
    const select = root(el).querySelector<HTMLSelectElement>('[part="aggregations"] select')!;
    select.value = 'avg';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(details[1]).to.deep.equal(['rev:avg:revenue', 'n:count:']);
  });

  it('reports a move as not applied when the host answers it with an unreadable layout', async () => {
    for (const [name, hostile, applied] of [
      ['empty entry', [count, null], false],
      ['nameless entry', [count, {}], false],
      ['revoked list', revoked(), false],
      ['throwing entry', throwingArray(count), false],
      ['equal copy', [{ ...count }, { ...sum }], true],
    ] as [string, unknown, boolean][]) {
      const el = await builder();
      const { measure, revoke } = revocableMeasure();
      el.measures = [measure, count];
      await el.updateComplete;
      el.addEventListener('lr-pivot-config-request', (event) => {
        event.preventDefault();
        el.measures = hostile as never;
      });
      revoke();
      const before = sinkTexts('polite').length;
      chipById(el, 'v:rev')!.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowRight', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
      }));
      const spoken = sinkTexts('polite').slice(before).join('|');
      expect(/not applied/i.test(spoken), `${name}: ${spoken}`).to.equal(!applied);
      await el.updateComplete;
      el.remove();
    }
  });
});

it('shows hover on its controls in forced colors', async () => {
  const el = await builder();
  if (!(await enterForcedColors())) return;
  try {
    for (const selector of ['[part="sort-button"]', '[part="aggregation"]', '[part~="chip"]']) {
      const target = root(el).querySelector<HTMLElement>(selector)!;
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('none');
      await hoverUntilMatched(target, `${selector} never matched :hover`);
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('solid');
    }
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});
