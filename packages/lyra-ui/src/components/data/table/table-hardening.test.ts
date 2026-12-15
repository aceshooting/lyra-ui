import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-table.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { forcedWidthHeaderCell, installTableTestHooks, type Row, columns, editableColumns, rows } from '../../../../test/table.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
installTableTestHooks();

const threeRows: Row[] = [...rows, { id: 'c', name: 'Gamma', score: 2 }];
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = async (el: LyraTable<Row>, frames = 3): Promise<void> => {
  for (let i = 0; i < frames; i += 1) {
    await el.updateComplete;
    await nextFrame();
  }
  await el.updateComplete;
};
const selectOptions = [
  { value: 'Alpha', label: 'Alpha' },
  { value: 'Beta', label: 'Beta' },
  { value: 'Gamma', label: 'Gamma' },
];
const selectColumn = (extra: Partial<TableColumn<Row>> = {}): TableColumn<Row> => ({
  key: 'name',
  label: 'Name',
  editTrigger: 'always',
  editType: 'select',
  editOptions: selectOptions,
  editValue: (r: Row) => r.name,
  cell: (r: Row) => r.name,
  ...extra,
} as TableColumn<Row>);
const scoreEditor: TableColumn<Row> = {
  key: 'score', label: 'Score', editTrigger: 'always', editType: 'number', editValue: (r) => r.score, cell: (r) => r.score,
};
async function table(template = html`<lr-table aria-label="People"></lr-table>`, cols: TableColumn<Row>[] = columns, data: Row[] = rows) {
  const el = (await fixture(template)) as LyraTable<Row>;
  el.columns = cols;
  el.rows = data;
  el.rowKey = (r) => r.id;
  await el.updateComplete;
  return el;
}
const rowTabStops = (el: LyraTable<Row>) => el.shadowRoot!.querySelectorAll('tbody tr[data-row-key][tabindex="0"]').length;
const cell = (el: LyraTable<Row>, rowKey: string, columnKey: string) => el.cellElement(rowKey, columnKey)!;

describe('localized numeric cell editor', () => {
  async function localized() {
    const el = await fixture<LyraTable<Row>>(html`<lr-table locale="ar-EG" aria-label="Scores"
      .rowKey=${(r: Row) => r.id} .rows=${rows} .columns=${[scoreEditor]}></lr-table>`);
    const editor = el.shadowRoot!.querySelector<LyraNumberInput>('[part="cell-editor"]')!;
    await editor.updateComplete;
    return { el, editor, input: editor.shadowRoot!.querySelector('input')! };
  }

  it('keeps the owned editor events inside the table', async () => {
    const { el, editor } = await localized();
    const leaked: string[] = [];
    const types = ['lr-change-request', 'lr-invalid', 'lr-input-settled', 'lr-clear', 'lr-input', 'lr-change'];
    const listener = (event: Event) => leaked.push(event.type);
    for (const type of types) document.addEventListener(type, listener);
    try {
      for (const type of types) editor.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, cancelable: true }));
    } finally {
      for (const type of types) document.removeEventListener(type, listener);
    }
    expect(leaked).to.deep.equal([]);
    expect(el.isConnected).to.equal(true);
  });

  it('commits a typed value once on Enter', async () => {
    const { el, input } = await localized();
    const edits: unknown[] = [];
    el.addEventListener('lr-cell-edit', (event) => edits.push((event as CustomEvent).detail.value));
    await focusByKeyboard(input);
    await sendKeys({ type: '7' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(edits.length).to.equal(1);
    // An unmodified Enter still commits, like the native editor.
    await sendKeys({ press: 'Enter' });
    expect(edits.length).to.equal(2);
  });

  it('keeps an in-progress persistent draft across an out-of-band rows update', async () => {
    const { el, editor, input } = await localized();
    await focusByKeyboard(input);
    await sendKeys({ type: '7' });
    const draft = editor.value;
    el.rows = rows.map((row) => (row.id === 'a' ? { ...row, score: 99 } : row));
    await el.updateComplete;
    await editor.updateComplete;
    expect(editor.value).to.equal(draft);
  });
});

describe('commitEdit', () => {
  it('never emits a non-finite number', async () => {
    const el = await table(undefined, [columns[0]!, scoreEditor]);
    const editor = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="cell-editor"]')!;
    const values: unknown[] = [];
    el.addEventListener('lr-cell-edit', (event) => values.push((event as CustomEvent).detail.value));
    for (const raw of ['1e309', '-1e309', 'Infinity']) {
      Object.defineProperty(editor, 'value', { value: raw, configurable: true });
      editor.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    expect(values.filter((value) => typeof value === 'number' && !Number.isFinite(value))).to.deep.equal([]);
  });

  it('keeps an editor a listener re-opened from inside lr-cell-edit', async () => {
    const el = await table(undefined, editableColumns);
    el.editCell('a', 'name');
    await el.updateComplete;
    el.addEventListener('lr-cell-edit', () => el.editCell('b', 'name'), { once: true });
    const editor = cell(el, 'a', 'name').querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    editor.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(cell(el, 'b', 'name').querySelectorAll('[part="cell-editor"]').length).to.equal(1);
  });
});

describe('live native bindings', () => {
  it('re-asserts the filter value a listener restored', async () => {
    const el = await table(html`<lr-table filterable aria-label="People"></lr-table>`);
    el.addEventListener('lr-filter-change', () => { el.filterText = ''; });
    const filter = el.shadowRoot!.querySelector<HTMLInputElement>('[part="filter"]')!;
    filter.value = 'x';
    filter.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(filter.value).to.equal('');
  });

  it('re-asserts a persistent select option after an unaccepted choice', async () => {
    const el = await table(undefined, [selectColumn()]);
    const select = cell(el, 'a', 'name').querySelector<HTMLSelectElement>('select')!;
    select.value = 'Beta';
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    el.requestUpdate();
    await el.updateComplete;
    expect(select.value).to.equal('Alpha');
  });
});

describe('nested grids', () => {
  const inner = () => html`<lr-table aria-label="Inner" .rowKey=${(r: Row) => r.id} .rows=${rows} .columns=${[columns[0]!]}></lr-table>`;
  const outerColumns: TableColumn<Row>[] = [
    { key: 'nested', label: 'Nested', editTrigger: 'double-click', editValue: () => '', cell: inner },
  ];
  async function nested() {
    const el = await table(html`<lr-table selection-mode="single" aria-label="Outer"></lr-table>`, outerColumns);
    const host = el.shadowRoot!.querySelector<LyraTable<Row>>('lr-table')!;
    await host.updateComplete;
    return { el, host };
  }

  it('does not treat an inner row click or double-click as an outer activation', async () => {
    const { el, host } = await nested();
    const innerCell = host.shadowRoot!.querySelector<HTMLElement>('td[data-col-key="name"]')!;
    innerCell.click();
    innerCell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.selectedRowKeys.size).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="cell-editor"]').length).to.equal(0);
  });

  it('keeps arrow keys handled inside the inner grid', async () => {
    const { el, host } = await nested();
    const innerRow = host.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    await focusByKeyboard(innerRow);
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-table');
  });
});

describe('select editor chevron', () => {
  it('keeps a sticky column sticky while it hosts a select editor', async () => {
    const el = await table(undefined, [selectColumn({ sticky: 'start' }), columns[1]!]);
    expect(getComputedStyle(cell(el, 'a', 'name')).position).to.equal('sticky');
  });

  it('centres the chevron on the select itself in a stacked card', async () => {
    const el = await table(html`<lr-table stack="always" aria-label="People"></lr-table>`, [selectColumn()]);
    const host = cell(el, 'a', 'name');
    const selectElement = host.querySelector('select')!;
    // The glyph's positioning box (centred at 50% of it) must be the select's own box, not the
    // card cell that also holds the stacked caption.
    const glyphBox = (selectElement.parentNode === host ? host : selectElement.parentElement!);
    expect(glyphBox === host, 'the cell positions the glyph').to.equal(false);
    expect(getComputedStyle(glyphBox, '::after').maskImage).to.not.equal('none');
    const select = selectElement.getBoundingClientRect();
    const box = glyphBox.getBoundingClientRect();
    expect(Math.abs(box.top - select.top) + Math.abs(box.bottom - select.bottom)).to.be.lessThan(2);
  });
});

describe('cell editor frames', () => {
  it('does not frame the localized number editor host a second time', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table locale="ar-EG" aria-label="Scores"
      .rows=${rows} .columns=${[scoreEditor]}></lr-table>`);
    const editor = el.shadowRoot!.querySelector<HTMLElement>('lr-number-input[part="cell-editor"]')!;
    expect(getComputedStyle(editor).borderTopWidth).to.equal('0px');
    expect(getComputedStyle(editor).paddingTop).to.equal('0px');
  });

  it('paints the native invalid message and border with the danger tone', async () => {
    const el = await table(
      html`<lr-table data-lr-theme-scope style="--lr-color-danger: rgb(200, 10, 20)" aria-label="Scores"></lr-table>`,
      [{ ...scoreEditor, editInvalid: () => 'Too high' } as TableColumn<Row>]
    );
    const host = cell(el, 'a', 'score');
    const input = host.querySelector<HTMLInputElement>('input[part="cell-editor"]')!;
    const message = host.querySelector<HTMLElement>(`#${input.getAttribute('aria-describedby')}`)!;
    expect(getComputedStyle(message).color).to.equal('rgb(200, 10, 20)');
    expect(getComputedStyle(input).borderTopColor).to.equal('rgb(200, 10, 20)');
  });
});

describe('editable cell focus continuity', () => {
  it('keeps focus on an editable cell whose row moves', async () => {
    const el = await table(undefined, editableColumns);
    await focusByKeyboard(cell(el, 'a', 'name'));
    el.rows = [rows[1]!, rows[0]!];
    await el.updateComplete;
    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(active?.dataset['colKey']).to.equal('name');
    expect(active?.closest('tr')?.dataset['rowKey']).to.equal('string:a');
  });

  it('moves focus to a surviving row when a closing editor loses its row', async () => {
    const el = await table(undefined, editableColumns);
    el.editCell('a', 'name');
    await el.updateComplete;
    const editor = cell(el, 'a', 'name').querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    await waitUntil(() => el.shadowRoot!.activeElement === editor, 'the editor never took focus');
    el.addEventListener('lr-cell-edit', () => { el.rows = [rows[1]!]; }, { once: true });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.closest('tr')?.dataset['rowKey']).to.equal('string:b');
  });
});

describe('row states', () => {
  it('does not give skeleton rows the interactive pointer', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table row-activation loading loading-appearance="skeleton"
      aria-label="People" .columns=${columns}></lr-table>`);
    const skeleton = el.shadowRoot!.querySelector<HTMLElement>('tr[data-skeleton-row]')!;
    expect(getComputedStyle(skeleton).cursor).to.not.equal('pointer');
  });

  it('paints an engaged resize handle opaquely under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await table(undefined, [{ ...columns[0]!, resizable: true }, columns[1]!]);
      const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
      handle.setAttribute('data-resizing', '');
      expect(getComputedStyle(handle).opacity).to.equal('1');
    } finally {
      await setForcedColors('none');
    }
  });

  it('draws the load-more focus ring inside the clipping frame', async () => {
    const el = await table(html`<lr-table has-more aria-label="People"></lr-table>`);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="more-button"]')!;
    await focusByKeyboard(button);
    expect(parseFloat(getComputedStyle(button).outlineOffset)).to.be.lessThan(0);
  });
});

describe('header layout', () => {
  it('keeps the sort icon on the label line of a sortable select column', async () => {
    const el = await table(html`<lr-table sort-key="name" aria-label="People"></lr-table>`,
      [selectColumn({ sortable: true, editTrigger: 'double-click' }), columns[1]!]);
    const header = el.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="name"]')!;
    const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
    let label: Text | null = null;
    while (walker.nextNode()) if ((walker.currentNode as Text).data.trim() === 'Name') label = walker.currentNode as Text;
    const range = document.createRange();
    range.selectNodeContents(label!);
    const labelRect = range.getBoundingClientRect();
    const icon = header.querySelector('[part~="sort-icon"]')!.getBoundingClientRect();
    expect(icon.top).to.be.lessThan(labelRect.bottom);
  });

  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap">
      <lr-table filterable has-more aria-label="People" style="--lr-table-header-white-space: pre-wrap"></lr-table></div>`);
    const el = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
    // Only this table's own template text; composed children own theirs.
    const own = { allow: (text: Text) => text.getRootNode() !== el.shadowRoot };
    el.columns = [{ ...columns[0]!, footer: () => 'Total' }, columns[1]!];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    el.groupBy = (r) => r.name;
    el.expandedContent = (r) => `Details ${r.id}`;
    el.expandedRowKeys = new Set(['a']);
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el, own)).to.deep.equal([]);
    el.loadingAppearance = 'skeleton';
    el.loading = true;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el, own)).to.deep.equal([]);
    el.loadingAppearance = 'spinner';
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el, own)).to.deep.equal([]);
  });
});

describe('expansion request guards', () => {
  it('does not commit after a request listener detaches the table', async () => {
    const el = await table(html`<lr-table expansion-mode="multiple" aria-label="People"></lr-table>`);
    el.expandedContent = () => 'Details';
    await el.updateComplete;
    const toggles: unknown[] = [];
    el.addEventListener('lr-row-expand-toggle', (event) => toggles.push(event));
    el.addEventListener('lr-row-expand-request', () => el.remove(), { once: true });
    el.shadowRoot!.querySelector<HTMLElement>('[part="row-expand-toggle"]')!.click();
    expect(toggles.length).to.equal(0);
    expect(el.expandedRowKeys.size).to.equal(0);
  });

  it('does not self-manage after a request listener switches to controlled expansion', async () => {
    const el = await table(html`<lr-table expansion-mode="single" aria-label="People"></lr-table>`);
    el.expandedContent = () => 'Details';
    await el.updateComplete;
    el.addEventListener('lr-row-expand-request', () => { el.expansionMode = 'none'; }, { once: true });
    el.shadowRoot!.querySelector<HTMLElement>('[part="row-expand-toggle"]')!.click();
    expect(el.expandedRowKeys.size).to.equal(0);
  });
});

describe('interaction fills', () => {
  afterEach(() => resetMouse());

  it('derives the sortable header press from its hover token', async () => {
    const el = await table(html`<lr-table data-lr-theme-scope aria-label="People"
      style="--lr-transition-interactive: none; --lr-table-sortable-header-hover-bg: rgb(200, 0, 0)"></lr-table>`);
    const header = el.shadowRoot!.querySelector<HTMLElement>('th[data-sortable]')!;
    await hoverUntilMatched(header, 'header never hovered');
    await sendMouse({ type: 'down' });
    await waitUntil(() => header.matches(':active'), 'header never pressed');
    const red = getComputedStyle(header).backgroundColor;
    el.style.setProperty('--lr-table-sortable-header-hover-bg', 'rgb(0, 0, 200)');
    expect(getComputedStyle(header).backgroundColor).to.not.equal(red);
  });

  it('derives the row press from its hover token', async () => {
    const el = await table(html`<lr-table data-lr-theme-scope aria-label="People"
      style="--lr-transition-interactive: none; --lr-table-row-hover-bg: rgb(200, 0, 0)"></lr-table>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    await hoverUntilMatched(row, 'row never hovered');
    await sendMouse({ type: 'down' });
    await waitUntil(() => row.matches(':active'), 'row never pressed');
    const red = getComputedStyle(row).backgroundColor;
    el.style.setProperty('--lr-table-row-hover-bg', 'rgb(0, 0, 200)');
    expect(getComputedStyle(row).backgroundColor).to.not.equal(red);
  });

  it('shows the editable hover over a heat-tinted cell', async () => {
    const el = await table(html`<lr-table data-lr-theme-scope aria-label="Scores"
      style="--lr-transition-interactive: none; --lr-table-control-hover-bg: rgb(1, 2, 3)"></lr-table>`,
    [columns[0]!, { ...editableColumns[1]!, heatValue: (r: Row) => r.score } as TableColumn<Row>]);
    const target = cell(el, 'a', 'score');
    await hoverUntilMatched(target, 'cell never hovered');
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)', 'heat masked the editable hover');
  });
});

describe('roving tab stops', () => {
  it('keeps one row tab stop after the patched row leaves', async () => {
    const el = await table(undefined, columns, threeRows);
    cell(el, 'b', 'name').click();
    el.rows = [threeRows[0]!, threeRows[2]!];
    await el.updateComplete;
    expect(rowTabStops(el)).to.equal(1);
  });
});

describe('hostile collections', () => {
  const endless = (value: unknown, limit: number) => {
    const counter = { pulled: 0 };
    const iterable = {
      [Symbol.iterator]() {
        return { next: () => (counter.pulled++ < limit ? { done: false, value } : { done: true, value: undefined }) };
      },
    };
    return { counter, iterable };
  };

  for (const property of ['selectedRowKeys', 'expandedRowKeys'] as const) {
    it(`bounds the ${property} inspection of duplicate or invalid keys`, async () => {
      const el = await table();
      for (const value of ['a', '', Number.NaN]) {
        const { counter, iterable } = endless(value, 2_000_000);
        (el as unknown as Record<string, unknown>)[property] = iterable;
        expect(counter.pulled).to.be.lessThan(200_000);
      }
    });

    it(`lets a reentrant ${property} write win`, async () => {
      const el = await table();
      const target = el as unknown as Record<string, unknown>;
      let entered = false;
      target[property] = {
        *[Symbol.iterator]() {
          if (!entered) { entered = true; target[property] = new Set(['b']); }
          yield 'a';
        },
      };
      expect([...(target[property] as Set<string>)]).to.deep.equal(['b']);
    });
  }

  it('bounds pageSizeOptions inspection and lets a reentrant write win', async () => {
    const el = await table();
    const options = [10, 20];
    const { counter, iterable } = endless(10, 2_000_000);
    Object.defineProperty(options, Symbol.iterator, { value: iterable[Symbol.iterator] });
    el.pageSizeOptions = options;
    expect(counter.pulled).to.be.lessThan(200_000);
    expect([...el.pageSizeOptions]).to.deep.equal([10, 20]);
    const reentrant: number[] = [];
    let entered = false;
    Object.defineProperty(reentrant, 0, { get: () => { if (!entered) { entered = true; el.pageSizeOptions = [25]; } return 50; } });
    el.pageSizeOptions = reentrant;
    expect([...el.pageSizeOptions]).to.deep.equal([25]);
  });
});

describe('closed-set normalization', () => {
  it('normalizes removed and unsupported sort directions on both paths', async () => {
    const el = await table(html`<lr-table sort-key="name" sort-dir="desc" aria-label="People"></lr-table>`);
    el.removeAttribute('sort-dir');
    await el.updateComplete;
    expect(el.sortDir).to.equal('asc');
    expect(el.shadowRoot!.querySelector('th[data-col-key="name"]')!.getAttribute('aria-sort')).to.equal('ascending');
    el.sortDir = 'sideways' as never;
    el.defaultSortDir = 'up' as never;
    expect([el.sortDir, el.defaultSortDir]).to.deep.equal(['asc', 'asc']);
  });

  it('normalizes a column defaultSortDir in the sort detail', async () => {
    const el = await table(undefined, [{ ...columns[0]!, defaultSortDir: 'up' as never }]);
    const details: unknown[] = [];
    el.addEventListener('lr-sort', (event) => details.push((event as CustomEvent).detail.sortDir));
    el.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="name"]')!.click();
    expect(details).to.deep.equal(['asc']);
  });

  it('normalizes the reflected closed sets', async () => {
    const el = await table();
    const cases: [string, keyof LyraTable<Row>, string][] = [
      ['pagination-mode', 'paginationMode', 'client'], ['sort-mode', 'sortMode', 'client'],
      ['selection-mode', 'selectionMode', 'none'], ['expansion-mode', 'expansionMode', 'none'],
      ['scroll-mode', 'scrollMode', 'self'], ['loading-appearance', 'loadingAppearance', 'spinner'],
    ];
    for (const [attribute, property, fallback] of cases) {
      el.setAttribute(attribute, 'bogus');
      expect(String(el[property]), attribute).to.equal(fallback);
      expect(el.getAttribute(attribute), attribute).to.equal(fallback);
      el.removeAttribute(attribute);
      expect(String(el[property]), attribute).to.equal(fallback);
    }
  });
});

describe('column resize hardening', () => {
  const resizable = (extra: Partial<TableColumn<Row>> = {}): TableColumn<Row>[] =>
    [{ ...columns[0]!, resizable: true, ...extra } as TableColumn<Row>, columns[1]!];
  const handleOf = (el: LyraTable<Row>) => el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;

  it('ignores a secondary-button press', async () => {
    const el = await table(undefined, resizable());
    handleOf(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 41, clientX: 100, button: 2 }));
    expect(handleOf(el).hasAttribute('data-resizing')).to.equal(false);
  });

  it('cancels a drag whose column is removed', async () => {
    const el = await table(undefined, resizable());
    const requests: unknown[] = [];
    el.addEventListener('lr-column-resize-request', (event) => requests.push(event));
    handleOf(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 42, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 42, clientX: 150 }));
    el.columns = [columns[1]!];
    await el.updateComplete;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 42, clientX: 150 }));
    expect(requests.length).to.equal(0);
  });

  it('does not announce a pointer or keyboard commit after a request listener detaches the table', async () => {
    for (const viaKeyboard of [false, true]) {
      const el = await table(undefined, resizable());
      const parent = el.parentElement!;
      const committed: unknown[] = [];
      el.addEventListener('lr-column-resize-request', () => {
        el.remove();
        el.addEventListener('lr-column-resize', (event) => committed.push(event));
      }, { once: true });
      const handle = handleOf(el);
      if (viaKeyboard) {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
      } else {
        handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 43, clientX: 100 }));
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 43, clientX: 150 }));
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 43, clientX: 150 }));
      }
      expect(committed.length, viaKeyboard ? 'keyboard' : 'pointer').to.equal(0);
      parent.append(el);
    }
  });

  it('parses pixel bounds strictly and case-insensitively', async () => {
    const widths: number[] = [];
    for (const minWidth of ['120PX', '10% 20px']) {
      const el = await table(html`<lr-table aria-label="People" style="--lr-table-resize-min-width: 60px"></lr-table>`, resizable({ minWidth }));
      el.addEventListener('lr-column-resize', (event) => widths.push((event as CustomEvent).detail.width));
      handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
    }
    expect(widths).to.deep.equal([120, 60]);
  });

  it('reports a separator value inside its own range', async () => {
    const el = await table(undefined, resizable({ width: '20px', minWidth: '48px' }));
    const handle = handleOf(el);
    expect(Number(handle.getAttribute('aria-valuenow'))).to.be.at.least(Number(handle.getAttribute('aria-valuemin')));
  });
});

describe('priority columns', () => {
  it('remeasures replaced priority columns instead of trusting stale widths', async () => {
    const el = await table(html`<lr-table aria-label="People" style="display:block;inline-size:300px"></lr-table>`,
      [columns[0]!, { key: 'id', label: 'Id', priority: 'low', headerCell: forcedWidthHeaderCell(350, 'Id'), cell: (r) => r.id }]);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    await waitUntil(() => base.hasAttribute('data-hide-priority-low'), 'the wide tier never hid');
    el.columns = [columns[0]!, { key: 'id', label: 'Id', priority: 'low', headerCell: forcedWidthHeaderCell(40, 'Id'), cell: (r) => r.id }];
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-hide-priority-low'),
      'the narrow replacement stayed hidden');
  });

  it('shows every field of an auto-stacked card', async () => {
    const el = await table(html`<lr-table stack="auto" aria-label="People" style="display:block;inline-size:300px"></lr-table>`,
      [columns[0]!, { key: 'id', label: 'Id', priority: 'low', headerCell: forcedWidthHeaderCell(350, 'Id'), cell: (r) => r.id }]);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-stacked'), 'never stacked');
    await settle(el);
    expect(getComputedStyle(cell(el, 'a', 'id')).display).to.not.equal('none');
    expect(el.hasHiddenPriorityColumns).to.equal(false);
  });
});

describe('observers', () => {
  type Observed = { observedBase?: Element; observedHeaders: Set<Element> };
  it('drops a detached base when an empty state replaces it', async () => {
    const el = await table();
    el.rows = [];
    await el.updateComplete;
    expect((el as unknown as Observed).observedBase === undefined).to.equal(true);
  });

  it('observes body measure cells without a header row', async () => {
    const el = await table(html`<lr-table without-header-row aria-label="People"></lr-table>`, [{ ...columns[0]!, sticky: 'start' }, columns[1]!]);
    expect((el as unknown as Observed).observedHeaders.size).to.be.greaterThan(0);
  });
});

describe('synchronous column reads', () => {
  it('sorts viewRows and opens editCell against just-assigned columns', async () => {
    const el = await table(undefined, [columns[0]!]);
    el.columns = columns;
    el.sortKey = 'score';
    expect(el.viewRows.map((row) => row.id)).to.deep.equal(['b', 'a']);
    el.columns = editableColumns;
    el.editCell('a', 'name');
    await el.updateComplete;
    expect(cell(el, 'a', 'name').querySelectorAll('[part="cell-editor"]').length).to.equal(1);
  });
});

describe('cell styles', () => {
  it('survives throwing callbacks and hostile records, and keeps vendor prefixes', async () => {
    const hostile = new Proxy({}, { ownKeys() { throw new Error('keys'); } });
    const el = await table(undefined, [
      { ...columns[0]!, cellStyle: () => { throw new Error('style'); } },
      { ...columns[1]!, cellStyle: (r: Row) => (r.id === 'a' ? hostile : { webkitTextStrokeWidth: '1px' }) as Record<string, string> },
    ]);
    expect(el.shadowRoot!.querySelectorAll('td[data-col-key="name"]').length).to.equal(2);
    expect(cell(el, 'b', 'score').style.getPropertyValue('-webkit-text-stroke-width')).to.equal('1px');
  });
});

describe('row admission', () => {
  it('does not report truncation for a throwing small array', async () => {
    const source = [...threeRows];
    Object.defineProperty(source, 1, { get() { throw new Error('row'); } });
    const el = await table(undefined, columns, source);
    expect(el.rowsTruncated).to.equal(false);
  });

  it('reports truncation from the iterator when length understates it', async () => {
    const source: Row[] = [];
    Object.defineProperty(source, Symbol.iterator, { value: function* () { yield* threeRows; } });
    const el = await table(html`<lr-table max-rows="2" aria-label="People"></lr-table>`, columns, source);
    expect(el.rows.length).to.equal(2);
    expect(el.rowsTruncated).to.equal(true);
  });
});

describe('refresh focus handoff', () => {
  it('skips a hidden header and keeps focus in the grid', async () => {
    const el = await table(html`<lr-table loading-appearance="refresh" aria-label="People"></lr-table>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    await focusByKeyboard(row);
    const stop = el.shadowRoot!.querySelector<HTMLElement>('th[tabindex="0"]')!;
    stop.style.display = 'none';
    el.loading = true;
    await settle(el);
    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(active?.closest('tbody') == null && active?.offsetParent != null).to.equal(true);
  });
});

describe('filter-text removal', () => {
  it('hides the clear button and emits no spurious clear', async () => {
    const el = await table(html`<lr-table filterable filter-text="al" aria-label="People"></lr-table>`);
    el.removeAttribute('filter-text');
    await el.updateComplete;
    expect(el.filterText ?? '').to.equal('');
    expect(el.shadowRoot!.querySelector('[part="filter-clear"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="filter"]')!.value).to.equal('');
  });
});

describe('sort and group keys', () => {
  it('sorts Dates from another realm by time', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const ForeignDate = (frame.contentWindow as unknown as { Date: DateConstructor }).Date;
      const dated = [
        { id: 'a', when: new ForeignDate(2025, 0, 1) },
        { id: 'b', when: new ForeignDate(2023, 5, 1) },
        { id: 'c', when: new ForeignDate(2024, 0, 1) },
      ];
      const el = (await fixture(html`<lr-table aria-label="Dates" sort-key="when"></lr-table>`)) as LyraTable<typeof dated[number]>;
      el.rowKey = (r) => r.id;
      el.columns = [{ key: 'when', label: 'When', sortable: true, sortValue: (r) => r.when as unknown as number, cell: (r) => r.id }];
      el.rows = dated;
      expect(el.viewRows.map((r) => r.id)).to.deep.equal(['b', 'c', 'a']);
    } finally {
      frame.remove();
    }
  });

  it('keeps consecutive NaN group keys in one group', async () => {
    const el = await table();
    el.groupBy = () => Number.NaN;
    el.groupFooter = () => ({ name: 'Subtotal' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group-row"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="group-footer"]').length).to.equal(1);
  });
});

describe('row attributes directive', () => {
  it('allocates no per-row set while rowAttributes is unset', async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({ id: `r${index}`, name: `N${index}`, score: index }));
    const el = await table(undefined, columns, many);
    const NativeSet = globalThis.Set;
    let created = 0;
    globalThis.Set = class CountingSet<V> extends NativeSet<V> {
      constructor(values?: Iterable<V> | null) { super(values); created += 1; }
    } as SetConstructor;
    try {
      el.requestUpdate();
      await el.updateComplete;
    } finally {
      globalThis.Set = NativeSet;
    }
    expect(created).to.be.lessThan(many.length);
  });
});
