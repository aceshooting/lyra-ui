import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import '../../lr-table.js';
import '../../lr-confirm-bar.js';

interface Row { id: string; name: string }
const columns: TableColumn<Row>[] = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
const rows: Row[] = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Grace' }];

async function focusedRow(withoutHeaderRow: boolean): Promise<LyraTable<Row>> {
  const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="People" selection-mode="single"
    ?without-header-row=${withoutHeaderRow} .columns=${columns} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table>`);
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
  await focusByKeyboard(row);
  expect(el.shadowRoot!.activeElement === row).to.equal(true);
  return el;
}
const active = (el: LyraTable<Row>): HTMLElement | null => el.shadowRoot!.activeElement as HTMLElement | null;

describe('lr-table focus when the focused row leaves', () => {
  it('moves to the next row, then to the header once a failed reload leaves no row', async () => {
    const el = await focusedRow(false);
    el.rows = rows.slice(1);
    await el.updateComplete;
    expect(active(el)?.textContent).to.contain('Grace');
    el.error = true;
    el.rows = [];
    await el.updateComplete;
    expect(active(el)?.localName).to.equal('th');
    expect(active(el)?.dataset['colKey']).to.equal('name');
  });

  it('stays on the grid when there is neither a row nor a header to take it', async () => {
    const el = await focusedRow(true);
    el.error = true;
    el.rows = [];
    await el.updateComplete;
    expect(active(el)?.getAttribute('role')).to.equal('grid');
    el.error = false;
    el.rows = rows;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('tbody tr[data-row-key][tabindex="0"]').length).to.equal(1);
  });
});

describe('lr-table focus when a control in a row goes', () => {
  interface Item { id: string; locked?: boolean }
  const items: Item[] = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const buttons = (row: Item) => html`<div part="cell-actions">
    <button class="edit">Edit ${row.id}</button><button class="delete" ?disabled=${row.locked ?? false}>Delete ${row.id}</button></div>`;
  const actions: TableColumn<Item>[] = [
    { key: 'id', label: 'Id', cell: (row) => row.id },
    { key: 'actions', label: 'Actions', cell: (row) => buttons(row) },
  ];
  const table = async (from: string): Promise<LyraTable<Item>> => {
    const el = await fixture<LyraTable<Item>>(html`<lr-table aria-label="Items" expansion-mode="multiple"
      .columns=${actions} .rows=${items} .rowKey=${(row: Item) => row.id}
      .expandedContent=${(row: Item) => html`<a href="#x">More ${row.id}</a>`} .expandedRowKeys=${['b']}></lr-table>`);
    await el.updateComplete;
    await focusByKeyboard([...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody button, tbody a')].find((control) => control.textContent === from)!);
    return el;
  };
  const focused = (el: LyraTable<Item>): string | undefined => el.shadowRoot!.activeElement?.textContent?.trim();
  const only = (...ids: string[]): Item[] => items.filter((row) => ids.includes(row.id));

  for (const [name, from, rows, to] of [
    ['to the same control of the next row', 'Delete b', only('a', 'c', 'd'), 'Delete c'],
    ['to the same control of the row before when the last one goes', 'Edit d', only('a', 'b', 'c'), 'Edit c'],
    ['past a disabled control', 'Delete b', only('a', 'd').concat({ id: 'c', locked: true }).sort((x, y) => x.id.localeCompare(y.id)), 'Delete d'],
    ['back to the control that a new order moved', 'Delete a', [...items].reverse(), 'Delete a'],
  ] as const) {
    it(`goes ${name}`, async () => {
      const el = await table(from);
      el.rows = rows;
      await el.updateComplete;
      expect(focused(el)).to.equal(to);
      await expect(el).to.be.accessible();
    });
  }

  it('goes to the nearest row when no row has such a control', async () => {
    const el = await table('More b');
    el.rows = only('a', 'c', 'd');
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement).dataset['rowKey']).to.equal('string:c');
  });

  it('goes to the empty state with the last row', async () => {
    const el = await table('Delete a');
    el.rows = [];
    await el.updateComplete;
    await waitUntil(() => active(el as unknown as LyraTable<Row>)?.getAttribute('part') === 'empty');
  });

  it('stays where the reader or a listener put it', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    const el = await table('Delete b');
    outside.focus();
    el.rows = only('a', 'c');
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  });

  const change = async (el: LyraTable<Item>, update: () => unknown): Promise<void> => {
    update();
    await el.updateComplete;
    for (let frame = 0; frame < 4; frame++) await nextFrame();
  };
  const row = (el: LyraTable<Item>): string | undefined => active(el as unknown as LyraTable<Row>)?.dataset['rowKey'];
  const lock = items.map((item) => ({ ...item, locked: item.id === 'b' }));
  const without = (name: string): TableColumn<Item> => ({ ...actions[1]!, cell: (item) => html`<div part="cell-actions">
    ${name === 'Delete' ? html`<button class="edit">Edit ${item.id}</button>` : html`<button class="delete">Delete ${item.id}</button>`}</div>` });

  for (const [name, from, update] of [
    ['is disabled', 'Delete b', (el) => { el.rows = lock; }],
    ['leaves its row', 'Delete b', (el) => { el.columns = [actions[0]!, without('Delete')]; }],
    ['is in expanded content that closes', 'More b', (el) => { el.expandedRowKeys = []; }],
    ['leaves the expanded content', 'More b', (el) => { el.expandedContent = () => 'Nothing more'; }],
    ['is in expanded content that is taken away', 'More b', (el) => { el.expandedContent = undefined; }],
    ['is in a row that can no longer expand', 'More b', (el) => { el.canExpand = (item) => item.id !== 'b'; }],
    ['is in the second open row of a table that now opens one', 'More b', (el) => { el.expandedRowKeys = ['a', 'b']; el.expansionMode = 'single'; }],
  ] as [string, string, (el: LyraTable<Item>) => void][]) {
    it(`goes to the row when the control ${name}`, async () => {
      const el = await table(from);
      await change(el, () => { update(el); });
      expect(row(el)).to.equal('string:b');
    });
  }

  it('goes to the row when the expand button itself is taken away', async () => {
    const el = await table('Edit b');
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-row-key="string:b"] [part="row-expand-toggle"]')!);
    await change(el, () => { el.expandedContent = undefined; });
    expect(row(el)).to.equal('string:b');
  });

  it('keeps focus elsewhere in the table when only the expansion changes', async () => {
    const el = await table('More b');
    for (const place of ['th[data-col-key="id"]', '[data-row-key="string:c"]', '[data-row-key="string:c"] .edit', '[data-row-key="string:b"] [part="row-expand-toggle"]']) {
      el.expandedRowKeys = ['a', 'b'];
      el.expansionMode = 'multiple';
      await el.updateComplete;
      const target = el.shadowRoot!.querySelector<HTMLElement>(place)!;
      await focusByKeyboard(target);
      await change(el, () => {
        el.expandedContent = (item) => `Less ${item.id}`;
        el.canExpand = (item) => item.id !== 'a';
        el.expansionMode = 'single';
      });
      expect(el.shadowRoot!.activeElement === target, place).to.equal(true);
    }
  });

  it('returns to a control in expanded content that a new order moved', async () => {
    const el = await table('More b');
    await change(el, () => { el.rows = [...items].reverse(); });
    expect(focused(el)).to.equal('More b');
  });

  it('finds the control by its column when the columns change with the rows', async () => {
    const el = await table('Edit b');
    const other: TableColumn<Item> = { key: 'other', label: 'Other', cell: (item) => html`<button class="edit">Other ${item.id}</button>` };
    await change(el, () => { el.columns = [actions[1]!, other]; el.rows = only('a', 'c', 'd'); });
    expect(focused(el)).to.equal('Edit c');
  });

  it('leaves the focus that a listener places after the update', async () => {
    const el = await table('Delete b');
    await change(el, () => {
      el.columns = [actions[0]!, without('Delete')];
      void el.updateComplete.then(() => nextFrame()).then(() => {
        [...el.shadowRoot!.querySelectorAll('button')].find((button) => button.textContent === 'Edit b')!.focus();
      });
    });
    expect(focused(el)).to.equal('Edit b');
  });

  describe('across a reload', () => {
    const reload = async (el: LyraTable<Item>, rows: Item[], meanwhile?: () => unknown): Promise<void> => {
      el.loading = true;
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement !== null, 'focus stays in the table while it loads').to.equal(true);
      await meanwhile?.();
      el.rows = rows;
      await el.updateComplete;
      el.loading = false;
      await el.updateComplete;
      await nextFrame();
    };
    for (const appearance of ['refresh', 'spinner', 'skeleton'] as const) {
      for (const filterable of [false, true]) {
        const start = async (from: string): Promise<LyraTable<Item>> => {
          const el = await table(from);
          el.loadingAppearance = appearance;
          el.filterable = filterable;
          await el.updateComplete;
          return el;
        };
        it(`goes to the same button of the next row, then of the row before: ${appearance}, filter ${filterable}`, async () => {
          const el = await start('Delete c');
          await reload(el, only('a', 'b', 'd'));
          expect(focused(el)).to.equal('Delete d');
          await reload(el, only('a', 'b'));
          expect(focused(el)).to.equal('Delete b');
          await reload(el, only('a', 'b'));
          expect(focused(el), 'the same row after a reload that keeps it').to.equal('Delete b');
        });

        it(`never leaves focus on the page when the last row goes: ${appearance}, filter ${filterable}`, async () => {
          const el = await start('Delete a');
          await reload(el, []);
          await waitUntil(() => active(el as unknown as LyraTable<Row>)?.getAttribute('part') === 'empty');
          expect(el.shadowRoot!.querySelector('lr-empty')!.shadowRoot!.activeElement?.getAttribute('part')).to.equal('heading');
        });
      }
    }

    it('follows a confirmation in the action cell and the reload after it', async () => {
      const el = await table('Delete b');
      const button = (name: string) => [...el.shadowRoot!.querySelectorAll('button')].find((candidate) => candidate.textContent === name);
      const confirming = { ...actions[1]!, cell: (row: Item) => row.id === 'b'
        ? html`<div part="cell-actions cell-actions-confirm"><lr-confirm-bar autofocus heading="Delete b?"
            .returnFocusTo=${() => button('Delete b') ?? null}></lr-confirm-bar></div>`
        : buttons(row) };
      el.loadingAppearance = 'refresh';
      el.columns = [actions[0]!, confirming];
      await el.updateComplete;
      const bar = el.shadowRoot!.querySelector('lr-confirm-bar')!;
      await waitUntil(() => bar.shadowRoot?.activeElement);
      bar.addEventListener('lr-approve-request', () => { el.columns = actions; });
      bar.shadowRoot!.querySelector<HTMLElement>('[part~="approve-button"]')!.click();
      await waitUntil(() => focused(el) === 'Delete b');
      await reload(el, only('a', 'c', 'd'));
      expect(focused(el)).to.equal('Delete c');
    });

    it('goes to the row when a reload removes only the control', async () => {
      const el = await table('Delete b');
      el.loadingAppearance = 'refresh';
      await reload(el, items.map((row) => ({ ...row, locked: true })));
      expect((el.shadowRoot!.activeElement as HTMLElement).dataset['rowKey']).to.equal('string:b');
    });

    it('goes to a slotted empty state', async () => {
      const el = await table('Delete a');
      el.insertAdjacentHTML('beforeend', '<p slot="empty">Nothing here</p>');
      el.loadingAppearance = 'refresh';
      await reload(el, []);
      await waitUntil(() => document.activeElement === el.querySelector('p'));
    });

    it('leaves focus that the reader moved or used meanwhile', async () => {
      const el = await table('Delete b');
      const outside = document.createElement('button');
      el.after(outside);
      el.loadingAppearance = 'refresh';
      await reload(el, only('a', 'c'), () => outside.focus());
      expect(document.activeElement === outside).to.equal(true);
      outside.remove();

      el.filterable = true;
      await el.updateComplete;
      await focusByKeyboard([...el.shadowRoot!.querySelectorAll('button')].find((button) => button.textContent === 'Delete a')!);
      await reload(el, only('c'), () => sendKeys({ press: 'End' }));
      expect(active(el as unknown as LyraTable<Row>)?.getAttribute('part')).to.equal('filter');
    });
  });

  for (const direction of ['ltr', 'rtl']) {
    it(`docks action buttons in one row and bounds a confirmation, ${direction}`, async () => {
      const el = await table('Edit a');
      el.setAttribute('dir', direction);
      el.style.inlineSize = '320px';
      const box = (selector: string): DOMRect => el.shadowRoot!.querySelector(selector)!.getBoundingClientRect();
      const [edit, remove] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell-actions"] button')].map((button) => button.getBoundingClientRect());
      expect(edit!.top).to.equal(remove!.top);
      expect(direction === 'ltr' ? remove!.left - edit!.right : edit!.left - remove!.right).to.be.closeTo(8, 0.5);
      const cell = box('td[data-col-key="actions"]');
      const padding = parseFloat(getComputedStyle(el.shadowRoot!.querySelector('td[data-col-key="actions"]')!).paddingInlineEnd);
      expect(direction === 'ltr' ? cell.right - remove!.right : remove!.left - cell.left).to.be.closeTo(padding, 1);

      el.style.inlineSize = '900px';
      el.columns = [actions[0]!, { ...actions[1]!, sticky: 'end', cell: (row) => html`<div part="cell-actions cell-actions-confirm">
        <span>Delete ${row.id} and everything that belongs to it? This cannot be undone and removes all of its history.</span><button>Yes</button></div>` }];
      await el.updateComplete;
      expect(box('[part~="cell-actions-confirm"]').width).to.be.at.most(320);
      expect(box('td[data-col-key="actions"]').width).to.be.lessThan(900);
    });
  }
});

describe('lr-table resize while the columns change', () => {
  it('keeps a drag through a redefined column and ends it once the column stops being resizable', async () => {
    const column = (resizable: boolean): TableColumn<Row>[] => [{ ...columns[0]!, width: '120px', resizable }, { ...columns[0]!, key: 'id' }];
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="People"
      .columns=${column(true)} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table>`);
    await el.updateComplete;
    const widths: number[] = [];
    el.addEventListener('lr-column-resize', (event) => widths.push((event as CustomEvent<{ width: number }>).detail.width));
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 4, isPrimary: true, clientX: 100 }));
    const move = (clientX: number): void => {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 4, isPrimary: true, buttons: 1, clientX }));
    };
    move(120);
    el.columns = column(true);
    await el.updateComplete;
    move(140);
    expect(widths.length).to.equal(2);
    expect(widths[1]! - widths[0]!).to.equal(20);
    el.columns = column(false);
    await el.updateComplete;
    move(180);
    expect(widths.length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[data-resizing]').length).to.equal(0);
  });
});

describe('lr-table focus when the last row goes', () => {
  const heading = (el: LyraTable<Row>): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('[part="empty"]')!.shadowRoot.querySelector<HTMLElement>('[part="heading"]')!;
  const deepActive = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };

  it('moves focus from a removed row to the empty state, and back to rows once they return', async () => {
    const el = await focusedRow(false);
    el.rows = [];
    await el.updateComplete;
    await waitUntil(() => deepActive() === heading(el), 'focus never reached the empty state');
    expect(heading(el).getAttribute('tabindex')).to.equal('-1');
    expect(heading(el).textContent).to.equal('No data');
    await expect(el).to.be.accessible();
    el.rows = rows;
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('tbody tr[data-row-key][tabindex="0"]')].length).to.equal(1);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key][tabindex="0"]')!);
    expect(active(el)?.textContent).to.contain('Ada');
  });

  it('leaves focus elsewhere on the page where it is', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Outside</button>
      <lr-table aria-label="People" .columns=${columns} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table></div>`);
    const el = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
    await el.updateComplete;
    const outside = wrapper.querySelector('button')!;
    await focusByKeyboard(outside);
    el.rows = [];
    await el.updateComplete;
    await el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="empty"]')!.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
    expect(heading(el).hasAttribute('tabindex')).to.equal(false);
  });

  it('resolves a selector moreFocusTarget inside a cross-realm iframe shadow root', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) => iframe.addEventListener('load', () => resolve(), { once: true }));
    document.body.append(iframe);
    await loaded;
    const frameDoc = iframe.contentDocument!;
    let el: LyraTable<Row> | undefined;
    try {
      const host = frameDoc.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      const destination = frameDoc.createElement('button');
      destination.id = 'after-more';
      destination.textContent = 'After';
      el = document.createElement('lr-table') as LyraTable<Row>;
      el.caption = 'People';
      el.columns = columns;
      el.rows = rows;
      el.rowKey = (row: Row) => row.id;
      el.hasMore = true;
      el.moreFocusTarget = '#after-more';
      shadow.append(destination, frameDoc.adoptNode(el));
      frameDoc.body.append(host);
      await el.updateComplete;

      const moreButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
      moreButton.focus();
      expect(el.shadowRoot!.activeElement === moreButton).to.equal(true);

      el.hasMore = false;
      await el.updateComplete;
      expect(shadow.activeElement === destination, 'focus moves to the iframe shadow-root selector target').to.equal(true);
    } finally {
      el?.remove();
      iframe.remove();
    }
  });
});
