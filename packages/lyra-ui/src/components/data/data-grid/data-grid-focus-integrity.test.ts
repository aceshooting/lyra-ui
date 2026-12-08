import { expect, html, oneEvent } from '@open-wc/testing';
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
