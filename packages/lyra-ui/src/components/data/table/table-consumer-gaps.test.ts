import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableCellInputDetail, TableColumn } from '../../lr-table.js';
import { installTableTestHooks, type Row, rows } from '../../../../test/table.js';
installTableTestHooks();

describe('lr-table has-more focus relocation', () => {
  const cols: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (row) => row.name },
    { key: 'score', label: 'Score', cell: (row) => row.score },
  ];

  it('moves focus to the first newly appended row when hasMore becomes false while more-button owns focus', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
    el.columns = cols;
    el.rowKey = (r) => r.id;
    el.rows = rows;
    await el.updateComplete;

    const more = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
    more.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('more-button');

    el.rows = [...rows, { id: 'c', name: 'Gamma', score: 3 }, { id: 'd', name: 'Delta', score: 4 }];
    el.hasMore = false;
    await el.updateComplete;

    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(document.activeElement === document.body).to.equal(false);
    expect(active?.dataset['rowKey']).to.equal('string:c');
    expect(active?.getAttribute('tabindex')).to.equal('0');
  });

  it('tracks newly appended rows across a two-step load before hasMore becomes false', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
    el.columns = cols;
    el.rowKey = (r) => r.id;
    el.rows = rows;
    await el.updateComplete;

    const more = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
    more.focus();
    el.loadingMore = true;
    await el.updateComplete;

    el.rows = [...rows, { id: 'c', name: 'Gamma', score: 3 }];
    await el.updateComplete;
    el.loadingMore = false;
    el.hasMore = false;
    await el.updateComplete;

    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(active?.dataset['rowKey']).to.equal('string:c');
  });

  it('supports scroll-region, callback, element, and selector moreFocusTarget options', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
    el.columns = cols;
    el.rowKey = (r) => r.id;
    el.rows = rows;
    el.moreFocusTarget = 'scroll-region';
    await el.updateComplete;

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
    el.hasMore = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');

    // Callback target receives addedRowKeys and addedRows.
    let seenKeys: readonly (string | number)[] = [];
    el.hasMore = true;
    el.moreFocusTarget = ({ addedRowKeys, table }) => {
      seenKeys = addedRowKeys;
      return table.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key="string:d"]');
    };
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
    el.rows = [...rows, { id: 'c', name: 'Gamma', score: 3 }, { id: 'd', name: 'Delta', score: 4 }];
    el.hasMore = false;
    await el.updateComplete;
    expect([...seenKeys]).to.deep.equal(['c', 'd']);
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['rowKey']).to.equal('string:d');
  });

  it('recovers focus on the last row when the target throws, matches nothing or is an invalid selector', async () => {
    const targets: LyraTable<Row>['moreFocusTarget'][] = [
      () => { throw new Error('consumer'); }, () => null, '#nothing-here', '((', document.createElement('button'),
    ];
    for (const target of targets) {
      const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
      el.columns = cols;
      el.rowKey = (r) => r.id;
      el.rows = rows;
      el.moreFocusTarget = target;
      await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
      el.hasMore = false;
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['rowKey']).to.equal(`string:${rows.at(-1)!.id}`);
    }
  });

  it('keeps focus in the table when it lost every row', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
    el.columns = cols;
    el.rowKey = (r) => r.id;
    el.rows = rows;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
    el.rows = [];
    el.hasMore = false;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement !== null, 'focus dropped to the body');
  });

  it('does not steal focus when more-button was not focused', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button type="button" id="outside">Outside</button>`);
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores" has-more></lr-table>`);
    el.columns = cols;
    el.rowKey = (r) => r.id;
    el.rows = rows;
    await el.updateComplete;

    outside.focus();
    el.hasMore = false;
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');
  });
});

describe('lr-table live lr-cell-input, editor validity, select event containment, and resetEditors', () => {
  it('stops native input events from <select part="cell-editor"> and emits non-cancelable lr-cell-input', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Statuses"></lr-table>`);
    el.columns = [
      {
        key: 'name',
        label: 'Status',
        editTrigger: 'always',
        editType: 'select',
        editOptions: [
          { value: 'Alpha', label: 'Alpha' },
          { value: 'Beta', label: 'Beta' },
        ],
        cell: (row) => row.name,
      },
    ];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    let leakedNativeInput = 0;
    const cellInputs: TableCellInputDetail<Row>[] = [];
    el.addEventListener('input', () => { leakedNativeInput += 1; });
    el.addEventListener('lr-cell-input', (event) => {
      expect(event.cancelable).to.equal(false);
      cellInputs.push(event.detail);
    });

    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
    select.value = 'Beta';
    select.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));

    expect(leakedNativeInput).to.equal(0);
    expect(cellInputs).to.have.lengthOf(1);
    expect(cellInputs[0]!.columnKey).to.equal('name');
    expect(cellInputs[0]!.rawValue).to.equal('Beta');
    expect(cellInputs[0]!.value).to.equal('Beta');
    expect(cellInputs[0]!.valid).to.equal(true);
  });

  it('emits lr-cell-input on live numeric input and rejected constrained commits, exposes validity, and resets dirty editors', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Scores"></lr-table>`);
    el.columns = [
      { key: 'name', label: 'Name', editTrigger: 'always', editType: 'text', cell: (row) => row.name },
      {
        key: 'score',
        label: 'Score',
        editTrigger: 'always',
        editType: 'number',
        editMin: 0,
        editMax: 10,
        editStep: 0.5,
        cell: (row) => row.score,
      },
    ];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    expect(el.hasInvalidEditors).to.equal(false);
    expect(el.checkEditorValidity()).to.equal(true);

    const events: TableCellInputDetail<Row>[] = [];
    let commits = 0;
    el.addEventListener('lr-cell-input', (event) => events.push(event.detail));
    el.addEventListener('lr-cell-edit', () => { commits += 1; });

    const nameEditor = el.cellElement('a', 'name')!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    const scoreEditor = el.cellElement('a', 'score')!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;

    nameEditor.value = 'Dirty draft';
    nameEditor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(events[events.length - 1]!.rawValue).to.equal('Dirty draft');
    expect(events[events.length - 1]!.valid).to.equal(true);

    // Out-of-range numeric live input + rejected commit.
    scoreEditor.value = '10.5';
    scoreEditor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(events[events.length - 1]!.valid).to.equal(false);
    expect(events[events.length - 1]!.rangeOverflow).to.equal(true);
    expect(events[events.length - 1]!.value).to.equal(10.5);
    expect(el.hasInvalidEditors).to.equal(true);
    expect(el.checkEditorValidity()).to.equal(false);

    const beforeCommitCount = events.length;
    scoreEditor.dispatchEvent(new Event('change', { bubbles: true }));
    expect(commits).to.equal(0);
    expect(events.length).to.equal(beforeCommitCount + 1);
    expect(events[events.length - 1]!.valid).to.equal(false);
    expect(events[events.length - 1]!.rangeOverflow).to.equal(true);

    // Non-finite overflow (1e309) also emits lr-cell-input with valid: false and value: null.
    Object.defineProperty(scoreEditor, 'value', { value: '1e309', configurable: true });
    try {
      scoreEditor.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      Reflect.deleteProperty(scoreEditor, 'value');
    }
    expect(commits).to.equal(0);
    expect(events[events.length - 1]!.valid).to.equal(false);
    expect(events[events.length - 1]!.value).to.equal(null);
    expect(events[events.length - 1]!.rangeOverflow).to.equal(true);

    // resetCellEditor restores just the numeric field while keeping the text draft.
    el.resetCellEditor('a', 'score');
    expect(scoreEditor.value).to.equal(String(rows[0]!.score));
    expect(nameEditor.value).to.equal('Dirty draft');
    expect(el.hasInvalidEditors).to.equal(false);
    expect(el.checkEditorValidity()).to.equal(true);

    // resetEditors restores every dirty persistent editor back to its row value.
    el.resetEditors();
    expect(nameEditor.value).to.equal(rows[0]!.name);
    expect(scoreEditor.value).to.equal(String(rows[0]!.score));
  });
});

describe('lr-table layout, truncation, filter-gap, sort-icon, and sort collator hoisting', () => {
  it('supports truncate, --lr-table-cell-overflow, --lr-table-cell-text-overflow, --lr-table-filter-gap, and inline-flex sort-icon', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table
        aria-label="Items"
        filterable
        sort-key="name"
        style="--lr-table-filter-gap: 18px;"
      ></lr-table>
    `);
    el.columns = [
      { key: 'name', label: 'Name', sortable: true, width: '100px', truncate: true, cell: (row) => row.name },
      { key: 'score', label: 'Score', cell: (row) => row.score },
    ];
    el.rows = [{ id: 'a', name: 'Very long label that should truncate with ellipsis', score: 1 }];
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
    expect(getComputedStyle(filterLabel).columnGap).to.equal('18px');

    const sortIcon = el.shadowRoot!.querySelector<HTMLElement>('[part~="sort-icon"]')!;
    expect(getComputedStyle(sortIcon).display).to.equal('inline-flex');
    expect(getComputedStyle(sortIcon).alignItems).to.equal('center');

    const truncatedCell = el.cellElement('a', 'name')!;
    expect(truncatedCell.hasAttribute('data-truncate')).to.equal(true);
    expect(getComputedStyle(truncatedCell).overflow).to.equal('hidden');
    expect(getComputedStyle(truncatedCell).textOverflow).to.equal('ellipsis');
    expect(getComputedStyle(truncatedCell).whiteSpace).to.equal('nowrap');

    el.style.setProperty('--lr-table-cell-overflow', 'clip');
    el.style.setProperty('--lr-table-cell-text-overflow', 'clip');
    expect(getComputedStyle(truncatedCell).overflow).to.equal('clip');
    expect(getComputedStyle(truncatedCell).textOverflow).to.equal('clip');
  });

  it('hoists Intl.Collator once per sort and avoids per-row Intl.NumberFormat work when rows have no expand or edit controls', async () => {
    const el = await fixture<LyraTable<{ id: number; name: string }>>(html`<lr-table aria-label="Large"></lr-table>`);
    const largeRows = Array.from({ length: 2000 }, (_, index) => ({
      id: index,
      name: `Item ${2000 - index}`,
    }));
    el.columns = [
      { key: 'name', label: 'Name', sortable: true, sortValue: (r) => r.name, cell: (r) => r.name },
    ];
    el.rows = largeRows;
    el.locale = 'en-US';
    await el.updateComplete;

    const OriginalCollator = Intl.Collator;
    let collatorConstructs = 0;
    const CollatorProxy = new Proxy(OriginalCollator, {
      construct(target, args, newTarget) {
        collatorConstructs += 1;
        return Reflect.construct(target, args, newTarget);
      },
    });
    const OriginalNumberFormat = Intl.NumberFormat;
    let numberFormatConstructs = 0;
    const NumberFormatProxy = new Proxy(OriginalNumberFormat, {
      construct(target, args, newTarget) {
        numberFormatConstructs += 1;
        return Reflect.construct(target, args, newTarget);
      },
    });

    Intl.Collator = CollatorProxy;
    Intl.NumberFormat = NumberFormatProxy;
    try {
      el.locale = 'en-GB';
      el.sortKey = 'name';
      el.sortDir = 'asc';
      await el.updateComplete;
    } finally {
      Intl.Collator = OriginalCollator;
      Intl.NumberFormat = OriginalNumberFormat;
    }

    expect(collatorConstructs).to.be.at.most(1);
    expect(numberFormatConstructs).to.be.at.most(1);
    expect(el.viewRows[0]!.name).to.equal('Item 1');
    expect(el.viewRows[1]!.name).to.equal('Item 2');
    expect(el.viewRows[9]!.name).to.equal('Item 10');
  });

  it('moves focus to moreFocusTarget element and selector inside a parent ShadowRoot', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const shadowTarget = document.createElement('button');
    shadowTarget.id = 'shadow-after-more';
    shadowTarget.textContent = 'After';
    const el = document.createElement('lr-table') as LyraTable<Row>;
    el.setAttribute('aria-label', 'Shadow paged');
    el.columns = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
    el.rows = [{ id: 'a', name: 'Alpha', score: 1 }];
    el.rowKey = (r) => r.id;
    el.hasMore = true;
    shadow.append(el, shadowTarget);
    await el.updateComplete;

    // 1. Direct HTMLElement target inside the parent ShadowRoot
    el.moreFocusTarget = shadowTarget;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
    el.rows = [...el.rows, { id: 'b', name: 'Beta', score: 2 }];
    el.hasMore = false;
    await el.updateComplete;
    expect(shadow.activeElement === shadowTarget).to.equal(true);

    // 2. CSS selector string resolving against the parent ShadowRoot
    el.hasMore = true;
    await el.updateComplete;
    el.moreFocusTarget = '#shadow-after-more';
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!.focus();
    el.rows = [...el.rows, { id: 'c', name: 'Gamma', score: 3 }];
    el.hasMore = false;
    await el.updateComplete;
    expect(shadow.activeElement === shadowTarget).to.equal(true);
  });
});
