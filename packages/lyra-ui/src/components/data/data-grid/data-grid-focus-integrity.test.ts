import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import { type Person, columns, dataGrid, rows } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function cell(element: LyraDataGrid<Person>, row: number, column: number): HTMLElement {
  const found = element.shadowRoot!.querySelector<HTMLElement>(
    `[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`,
  );
  if (!found) throw new Error(`Missing cell ${row}:${column}`);
  return found;
}

/** Row and column of the focused cell as a string, so no DOM node ever reaches chai. */
function focusedCell(element: LyraDataGrid<Person>): string {
  const active = element.shadowRoot!.activeElement;
  if (!active) return 'none';
  return `${active.getAttribute('data-row-position')}:${active.getAttribute('data-column-position')}`;
}

/** How many grid cells and headers currently hold the single roving tab stop. */
function tabStops(element: LyraDataGrid<Person>): number {
  return element.shadowRoot!.querySelectorAll('[data-focus-cell][tabindex="0"]').length;
}

describe('data-grid roving focus integrity', () => {
  it('moves focus onto a group row from a later column instead of stranding it', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="Teams" group-by="team" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    element.expandAllRows();
    await element.updateComplete;
    await focusByKeyboard(cell(element, 1, 2));
    await sendKeys({ press: 'ArrowUp' });
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('0:0');
    await sendKeys({ press: 'ArrowDown' });
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('1:0');
    expect(tabStops(element)).to.equal(1);
  });

  it('keeps exactly one tab stop when restored state hides the focused trailing column', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 0, 2));
    element.setState({ visibility: { score: false } });
    await element.updateComplete;
    expect(tabStops(element)).to.equal(1);
  });

  it('keeps exactly one tab stop when resetting columns hides the focused trailing column', async () => {
    const withHidden = [...columns, { id: 'id', field: 'id', label: 'Id', hidden: true }];
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${withHidden} .data=${rows}></lr-data-grid>
    `);
    element.setState({ visibility: { id: true } });
    await element.updateComplete;
    await focusByKeyboard(cell(element, 0, 3));
    element.resetColumns();
    await element.updateComplete;
    expect(tabStops(element)).to.equal(1);
  });

  it('returns the tab stop to the header row while the failed-load state replaces the body', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 1, 1));
    element.error = true;
    await element.updateComplete;
    expect(tabStops(element)).to.equal(1);
    expect(element.shadowRoot!.querySelector('[role="columnheader"][tabindex="0"]') !== null).to.equal(true);
  });
});

describe('data-grid clipboard fallback', () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const originalExec = document.execCommand;
  afterEach(() => {
    if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
    document.execCommand = originalExec;
  });

  function rejectClipboard(): void {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
    });
  }

  it('returns focus to the active cell after the legacy copy fallback', async () => {
    rejectClipboard();
    document.execCommand = () => true;
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 1, 1));
    const copied = oneEvent(element, 'lr-copy');
    element.copySelectedRows();
    await copied;
    expect(focusedCell(element)).to.equal('1:1');
  });

  it('reports a throwing legacy copy as a failure instead of an unhandled rejection', async () => {
    rejectClipboard();
    document.execCommand = () => {
      throw new Error('Copy blocked');
    };
    const unhandled: string[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(String(event.reason));
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      const element = await dataGrid(html`
        <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
      `);
      const failed = oneEvent(element, 'lr-copy-error');
      element.copySelectedRows();
      await failed;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(unhandled).to.deep.equal([]);
      expect(document.body.querySelectorAll('textarea').length).to.equal(0);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('skips the legacy fallback and every report once the grid is disconnected', async () => {
    let reject!: (error: unknown) => void;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise<void>((_resolve, fail) => { reject = fail; }) },
    });
    let fallbacks = 0;
    document.execCommand = () => {
      fallbacks += 1;
      return true;
    };
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    const events: string[] = [];
    for (const type of ['lr-copy', 'lr-copy-error', 'lr-error'])
      element.addEventListener(type, () => events.push(type));
    element.copySelectedRows();
    element.remove();
    reject(new DOMException('Denied', 'NotAllowedError'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fallbacks).to.equal(0);
    expect(events).to.deep.equal([]);
  });

  it('reports only the newest of two overlapping copies', async () => {
    const pending: Array<() => void> = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise<void>((resolve) => { pending.push(resolve); }) },
    });
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" selectable="multiple" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    const texts: string[] = [];
    element.addEventListener('lr-copy', (event) => texts.push((event as CustomEvent<{ text: string }>).detail.text));
    element.copySelectedRows({ columnIds: ['name'] });
    element.copySelectedRows({ columnIds: ['team'] });
    pending[1]!();
    await new Promise((resolve) => setTimeout(resolve, 0));
    pending[0]!();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(texts.length).to.equal(1);
    expect(texts[0]!.startsWith('Team')).to.equal(true);
  });
});

describe('data-grid roving focus after structural and lifecycle changes', () => {
  it('keeps arrow navigation for a key raised by a non-interactive tabindex="-1" child of the active cell', async () => {
    const spanColumns = [
      {
        field: 'name',
        label: 'Name',
        formatter: (value: unknown) => {
          const span = document.createElement('span');
          span.tabIndex = -1;
          span.textContent = String(value);
          return span;
        },
      },
      ...columns.slice(1),
    ] as typeof columns;
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${spanColumns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 0, 0));
    const span = cell(element, 0, 0).querySelector('span')!;
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
    span.dispatchEvent(event);
    await element.updateComplete;
    expect(event.defaultPrevented).to.equal(true);
    expect(focusedCell(element)).to.equal('1:0');
  });

  it('does not let a pending focusCell steal focus after the grid is moved or an editor opens', async () => {
    const wrapper = document.createElement('div');
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    document.body.append(wrapper, outside);
    try {
      const element = await dataGrid(html`
        <lr-data-grid label="People" row-key="id" editable .columns=${columns} .data=${rows}></lr-data-grid>
      `);
      wrapper.append(element);
      await element.updateComplete;
      await focusByKeyboard(cell(element, 0, 0));
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
      cell(element, 0, 0).dispatchEvent(arrow);
      outside.focus();
      element.remove();
      wrapper.append(element);
      await element.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.activeElement === outside, 'the reattached grid keeps its hands off focus').to.equal(true);

      await focusByKeyboard(cell(element, 0, 0));
      expect(element.startEditing(1, 'name')).to.equal(true);
      (element as unknown as { cells: { focusCell(row: number, column: number): void } }).cells.focusCell(2, 0);
      await element.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element.editingCell?.rowKey).to.equal(1);
      expect(element.shadowRoot!.activeElement?.getAttribute('part')).to.equal('cell-editor');
    } finally {
      wrapper.remove();
      outside.remove();
    }
  });

  it('moves focus to the surviving last cell when the focused last column is removed', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 1, 2));
    element.columns = columns.slice(0, 2);
    await element.updateComplete;
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('1:1');
    expect(tabStops(element)).to.equal(1);

    element.columns = columns;
    await element.updateComplete;
    await focusByKeyboard(element.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-position="2"]')!);
    element.columns = columns.slice(0, 2);
    await element.updateComplete;
    await element.updateComplete;
    const active = element.shadowRoot!.activeElement;
    expect(active?.getAttribute('role')).to.equal('columnheader');
    expect(active?.getAttribute('data-column-position')).to.equal('1');
  });

  it('keeps DOM focus on the moved header so repeated Shift+Arrow keeps moving the same column', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" reorderable .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    const first = element.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-position="0"]')!;
    await focusByKeyboard(first);
    await sendKeys({ press: 'Shift+ArrowRight' });
    await element.updateComplete;
    await element.updateComplete;
    const active = element.shadowRoot!.activeElement;
    expect(active?.getAttribute('data-column-id')).to.equal('name');
    expect(active?.getAttribute('data-column-position')).to.equal('1');
    expect(active?.getAttribute('tabindex')).to.equal('0');
    await sendKeys({ press: 'Shift+ArrowRight' });
    await element.updateComplete;
    await element.updateComplete;
    expect(element.columnOrder).to.deep.equal(['team', 'score', 'name']);
    expect(element.shadowRoot!.activeElement?.getAttribute('data-column-id')).to.equal('name');
  });

  it('hands focus to the new last column when toggleColumn() hides the focused last one', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 1, 2));
    element.toggleColumn('score', false);
    await element.updateComplete;
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('1:1');
    expect(tabStops(element)).to.equal(1);

    element.toggleColumn('score', true);
    await element.updateComplete;
    await focusByKeyboard(element.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-position="2"]')!);
    element.toggleColumn('score', false);
    await element.updateComplete;
    await element.updateComplete;
    const active = element.shadowRoot!.activeElement;
    expect(active?.getAttribute('role')).to.equal('columnheader');
    expect(active?.getAttribute('data-column-id')).to.equal('team');
    expect(tabStops(element)).to.equal(1);
  });

  it('keeps focus on the focused last column when toggleColumn() hides an earlier one', async () => {
    const four = [...columns, { id: 'key', field: 'id', label: 'Key' }] as typeof columns;
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${four} .data=${rows}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 1, 3));
    element.toggleColumn('team', false);
    await element.updateComplete;
    await element.updateComplete;
    expect(element.shadowRoot!.activeElement?.getAttribute('data-column-id')).to.equal('key');
    expect(focusedCell(element)).to.equal('1:2');
    expect(tabStops(element)).to.equal(1);
  });

  for (const [path, rowClass] of [['pooled', null], ['rendered', () => 'plain']] as const) {
    it(`keeps one cell tabbable when a long grid scrolls after focus left it (${path} rows)`, async () => {
      const many = Array.from({ length: 500 }, (_, index) => ({ ...rows[0]!, id: `row-${index}` }));
      const page = await fixture<HTMLDivElement>(html`<div>
        <lr-data-grid label="People" row-key="id" style="--max-height: 240px; --row-height: 40px"
          .columns=${columns} .data=${many} .rowClass=${rowClass}></lr-data-grid><button>After</button>
      </div>`);
      const element = page.querySelector<LyraDataGrid<Person>>('lr-data-grid')!;
      const after = page.querySelector('button')!;
      const settle = async (): Promise<void> => {
        for (let frame = 0; frame < 5; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
        await element.updateComplete;
      };
      await settle();
      const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(body.querySelector('.virtual-pool-layer') !== null, 'row path').to.equal(rowClass === null);
      const scrollTo = async (top: number): Promise<void> => { body.scrollTop = top; await settle(); };

      await focusByKeyboard(cell(element, 2, 1));
      await scrollTo(40);
      after.focus();
      await settle();
      element.focus();
      expect(focusedCell(element), 'back while the row is mounted').to.equal('2:1');

      await scrollTo(4000);
      expect(focusedCell(element), 'scrolled away with focus').to.equal('2:1');
      expect(tabStops(element), 'scrolled away with focus').to.equal(1);
      after.focus();
      let updates = 0;
      element.addController({ hostUpdated: () => { updates += 1; } });
      await scrollTo(8000);
      expect(tabStops(element), 'after focus left').to.equal(1);
      if (!rowClass) expect(updates, 'pooled rows scroll without a render').to.equal(0);
      await sendKeys({ press: 'Shift+Tab' });
      expect(focusedCell(element), 'the first visible row').to.equal('200:1');
    });
  }
});
