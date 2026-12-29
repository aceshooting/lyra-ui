import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn, DataGridState } from './data-grid-types.js';
import { type Person, columns, dataGrid, header, rows } from '../../../../test/data-grid.js';
import { loadAnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';

const checkboxCount = (element: LyraDataGrid<Person>): number =>
  element.shadowRoot!.querySelectorAll('[part~="row"] input').length;

/** An array whose every reflective read throws. */
function hostileArray(): unknown[] {
  const fail = (): never => {
    throw new Error('hostile read');
  };
  return new Proxy([], { get: fail, getOwnPropertyDescriptor: fail, has: fail, ownKeys: fail });
}

describe('data-grid selection-mode normalization', () => {
  it('turns selection off when the selection-mode attribute is removed or foreign', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" selection-mode="multiple" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    expect(checkboxCount(element)).to.equal(3);
    element.removeAttribute('selection-mode');
    await element.updateComplete;
    expect(element.selectionMode).to.equal('none');
    expect(checkboxCount(element)).to.equal(0);
    element.setAttribute('selection-mode', 'bogus');
    await element.updateComplete;
    expect(element.selectionMode).to.equal('none');
    expect(checkboxCount(element)).to.equal(0);
    element.setAttribute('selection-mode', 'single');
    await element.updateComplete;
    expect(element.selectionMode).to.equal('single');
    (element as unknown as { selectable: string }).selectable = 'bogus';
    await element.updateComplete;
    expect(element.selectionMode).to.equal('none');
    expect(checkboxCount(element)).to.equal(0);
  });
});

describe('data-grid compact toolbar', () => {
  it('keeps the search field its own height and its clear button inside it in a narrow grid', async () => {
    const element = await dataGrid(html`
      <lr-data-grid style="inline-size: 240px" label="People" with-search .query=${'Ada'}
        .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    const wrapper = element.shadowRoot!.querySelector<HTMLElement>('[part="search-wrapper"]')!;
    const clear = element.shadowRoot!.querySelector<HTMLElement>('[part="search-clear"]')!;
    const wrapperBox = wrapper.getBoundingClientRect();
    const clearBox = clear.getBoundingClientRect();
    // Stretched to the 12rem flex basis it measured 192px tall; one control row is far below half that.
    expect(wrapperBox.height).to.be.below(96);
    expect(clearBox.right).to.be.at.most(wrapperBox.right + 0.5);
    expect(clearBox.left).to.be.at.least(wrapperBox.left - 0.5);
  });
});

describe('data-grid untrusted collection input', () => {
  it('admits nothing from a hostile array without throwing from any collection setter', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const writable = element as unknown as Record<string, unknown>;
    for (const property of ['columnOrder', 'filters', 'groupBy', 'pageSizeOptions', 'sort']) {
      expect(() => { writable[property] = hostileArray(); }, property).not.to.throw();
    }
    await element.updateComplete;
    expect(element.columnOrder.length).to.equal(0);
    expect(element.filters.length).to.equal(0);
    expect(element.sort.length).to.equal(0);
    expect(element.pageSizeOptions.length).to.equal(0);
    expect(element.getVisibleRows().length).to.equal(3);
  });

  it('bounds the positions a collection setter inspects', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const huge: string[] = ['score'];
    huge.length = 2 ** 32 - 1;
    element.columnOrder = huge;
    element.groupBy = huge;
    element.sort = huge as never;
    element.filters = huge as never;
    element.pageSizeOptions = huge as never;
    await element.updateComplete;
    expect([...element.columnOrder]).to.deep.equal(['score']);
  });

  it('ignores malformed restored state instead of throwing', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const malformed = [null, 5, 'state', { order: 5, sort: 'name', filters: {}, widths: 7 }, { order: hostileArray(), sort: hostileArray() }];
    malformed.forEach((state, index) => {
      expect(() => element.setState(state as unknown as DataGridState), `state ${index}`).not.to.throw();
    });
    element.setState({ order: ['score'], sort: [{ id: 'name', desc: true }], filters: [{ id: 'team', value: 'Compiler' }] });
    await element.updateComplete;
    expect([...element.columnOrder]).to.deep.equal(['score']);
    expect(element.sort.map((item) => `${item.id}:${String(item.desc)}`)).to.deep.equal(['name:true']);
    expect(element.getVisibleRows().map((row) => row.name)).to.deep.equal(['Grace', 'Ada']);
  });
});

describe('data-grid columns menu event containment', () => {
  it('keeps the composed dropdown lifecycle events inside the grid', async () => {
    await loadAnchoredOverlayRuntime();
    const element = await dataGrid(html`<lr-data-grid label="People" with-columns-menu .columns=${columns} .data=${rows}></lr-data-grid>`);
    const leaked: string[] = [];
    for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-select'])
      element.addEventListener(type, () => leaked.push(type));
    const dropdown = element.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[part="columns-menu"]')!;
    const shown = oneEvent(dropdown, 'lr-after-show');
    dropdown.open = true;
    await shown;
    const hidden = oneEvent(dropdown, 'lr-after-hide');
    dropdown.open = false;
    await hidden;
    expect(leaked).to.deep.equal([]);
  });
});

describe('data-grid resize request ownership', () => {
  const sized: DataGridColumn<Person>[] = [
    { id: 'name', field: 'name', label: 'Name', width: 200, minWidth: 40, maxWidth: 400 },
    { field: 'score', label: 'Score' },
  ];
  const key = (code: string) => new KeyboardEvent('keydown', { key: code, bubbles: true, composed: true, cancelable: true });
  const pointer = (type: string, pointerId: number, clientX: number) =>
    new PointerEvent(type, { pointerId, clientX, bubbles: true, composed: true, cancelable: true });

  it('lets a request listener that writes widths own the keyboard step', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${sized} .data=${rows}></lr-data-grid>`);
    element.addEventListener('lr-column-resize-request', () => element.setState({ widths: { name: 222 } }));
    let commits = 0;
    element.addEventListener('lr-column-resize', () => { commits += 1; });
    header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!.dispatchEvent(key('ArrowRight'));
    await element.updateComplete;
    expect(commits).to.equal(0);
    expect(element.getState().widths?.['name']).to.equal(222);
  });

  for (const own of [155, undefined]) {
    it(`${own ? 'keeps the width that a listener set' : 'returns to the width before the drag'} when the drag is refused`, async () => {
      const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${sized} .data=${rows}></lr-data-grid>`);
      const handle = header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
      handle.dispatchEvent(pointer('pointerdown', 9, 100));
      handle.dispatchEvent(pointer('pointermove', 9, 160));
      element.addEventListener('lr-column-resize-request', (event) => {
        event.preventDefault();
        if (own) element.setState({ widths: { name: own } });
      });
      const reported: number[] = [];
      element.addEventListener('lr-column-resize', (event) => reported.push((event as CustomEvent<{ width: number }>).detail.width));
      handle.dispatchEvent(pointer('pointerup', 9, 160));
      await element.updateComplete;
      expect(element.getState().widths?.['name']).to.equal(own);
      expect(reported).to.deep.equal(own ? [] : [200]);
    });
  }

  it('commits nothing once a request listener disconnects the grid mid-drag', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" resizable .columns=${sized} .data=${rows}></lr-data-grid>`);
    element.addEventListener('lr-column-resize-request', () => element.remove());
    const finished: boolean[] = [];
    element.addEventListener('lr-column-resize', (event) => finished.push((event as CustomEvent<{ finished: boolean }>).detail.finished));
    const handle = header(element, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
    handle.dispatchEvent(pointer('pointerdown', 9, 100));
    handle.dispatchEvent(pointer('pointermove', 9, 160));
    handle.dispatchEvent(pointer('pointerup', 9, 160));
    expect(finished).to.not.include(true);
  });
});

describe('data-grid footer row', () => {
  const footed: DataGridColumn<Person>[] = [
    { field: 'name', label: 'Name', footer: 'Total' },
    { field: 'score', label: 'Score', align: 'end', footer: (items) => String(items.reduce((sum, row) => sum + row.score, 0)) },
  ];

  it('aligns, indexes and groups the footer like the rows above it', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" row-key="id" .columns=${footed} .data=${rows}></lr-data-grid>`);
    const root = element.shadowRoot!;
    const footer = root.querySelector<HTMLElement>('[part="footer"]')!;
    const footerRow = root.querySelector<HTMLElement>('[part="footer-row"]')!;
    const cells = [...root.querySelectorAll<HTMLElement>('[part~="footer-cell"]')];
    expect(footer.getAttribute('role')).to.equal('rowgroup');
    expect(root.querySelector('[part="header"]')!.getAttribute('aria-rowindex')).to.equal('1');
    const rowCount = root.querySelector('[part="table"]')!.getAttribute('aria-rowcount');
    expect(rowCount).to.equal('5');
    expect(footerRow.getAttribute('aria-rowindex')).to.equal('5');
    expect(cells.map((cell) => cell.getAttribute('aria-colindex'))).to.deep.equal(['1', '2']);
    expect(cells.map((cell) => cell.getAttribute('data-align'))).to.deep.equal(['start', 'end']);
    expect(alignmentKeyword(getComputedStyle(cells[1]!).justifyContent)).to.equal('flex-end');
  });

  it('renders the grid when a footer, title, class or detail callback throws', async () => {
    const fail = (): never => {
      throw new Error('callback failed');
    };
    const failing: DataGridColumn<Person>[] = [
      { field: 'name', label: 'Name', footer: fail, cellTitle: fail },
      { field: 'score', label: 'Score' },
    ];
    const element = await dataGrid(html`<lr-data-grid label="People" row-key="id"
      .columns=${failing} .rowClass=${fail} .rowDetail=${fail} .data=${rows}></lr-data-grid>`);
    element.expandAllRows();
    await element.updateComplete;
    const root = element.shadowRoot!;
    expect(root.querySelectorAll('[part~="row"]').length).to.equal(3);
    expect(root.querySelectorAll('[part="row-detail"]').length).to.equal(3);
    expect(root.querySelector('[part~="footer-cell"]')!.textContent!.trim()).to.equal('');
  });
});

describe('data-grid controlled text inputs', () => {
  it('rewrites the search and filter inputs when a listener rejects the edit', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" with-search .columns=${columns} .data=${rows}></lr-data-grid>`);
    element.addEventListener('lr-search-change', () => { element.query = ''; });
    element.addEventListener('lr-filter-change', () => { element.filters = []; });
    const search = element.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
    search.value = 'Ada';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(search.value).to.equal('');
    header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
    await element.updateComplete;
    const filter = element.shadowRoot!.querySelector<HTMLInputElement>('[part="filter-panel"] input')!;
    filter.value = 'Comp';
    filter.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(filter.value).to.equal('');
  });
});

describe('data-grid shift range anchor', () => {
  it('anchors a shift range on the last clicked row after the view is re-sorted', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" selectable="multiple" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    const checkbox = (name: string) => {
      const row = [...element.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"]')]
        .find((candidate) => candidate.textContent!.includes(name))!;
      return row.querySelector<HTMLInputElement>('input')!;
    };
    checkbox('Ada').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await element.updateComplete;
    element.sort = [{ id: 'name', desc: true }];
    await element.updateComplete;
    checkbox('Grace').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await element.updateComplete;
    expect([...element.selectedKeys].sort()).to.deep.equal([1, 3]);
  });
});

describe('data-grid disclosure relationships', () => {
  it('points column-menu and filter triggers at their panels only while open', async () => {
    const element = await dataGrid(html`<lr-data-grid label="People" with-column-menu .columns=${columns} .data=${rows}></lr-data-grid>`);
    const menuButton = header(element, 'name').querySelector<HTMLButtonElement>('[part="column-menu-button"]')!;
    const filterButton = header(element, 'team').querySelector<HTMLButtonElement>('[part="filter-button"]')!;
    expect(menuButton.hasAttribute('aria-controls')).to.equal(false);
    expect(filterButton.hasAttribute('aria-controls')).to.equal(false);
    menuButton.click();
    await element.updateComplete;
    const menuId = menuButton.getAttribute('aria-controls');
    expect(menuId !== null && element.shadowRoot!.getElementById(menuId) !== null).to.equal(true);
    filterButton.click();
    await element.updateComplete;
    const panelId = filterButton.getAttribute('aria-controls');
    expect(panelId !== null && element.shadowRoot!.getElementById(panelId)?.getAttribute('part')).to.equal('filter-panel');
    await waitUntil(() => !menuButton.hasAttribute('aria-controls'));
  });
});

describe('data-grid reflected closed-set attribute normalization', () => {
  it('restores defaults and repairs invalid frame, size, and selectable attributes and writes', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="Normalized" frame="plain" size="l" selectable="bogus" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    expect([element.selectable, element.getAttribute('selectable')]).to.deep.equal(['none', null]);

    element.removeAttribute('frame');
    element.removeAttribute('size');
    await element.updateComplete;
    expect([element.frame, element.getAttribute('frame')]).to.deep.equal(['card', null]);
    expect([element.size, element.getAttribute('size')]).to.deep.equal(['m', null]);

    element.setAttribute('frame', 'bogus');
    element.setAttribute('size', '2xs');
    element.setAttribute('selectable', 'bogus');
    await element.updateComplete;
    expect([element.frame, element.getAttribute('frame')]).to.deep.equal(['card', 'card']);
    expect([element.size, element.getAttribute('size')]).to.deep.equal(['m', 'm']);
    expect([element.selectable, element.getAttribute('selectable')]).to.deep.equal(['none', null]);

    // Supported WA size aliases remain accepted.
    element.setAttribute('size', 'small');
    await element.updateComplete;
    expect([element.size, element.getAttribute('size')]).to.deep.equal(['small', 'small']);

    element.frame = 'plain';
    await element.updateComplete;
    (element as unknown as { frame: string }).frame = 'invalid';
    (element as unknown as { size: string }).size = '2xs';
    (element as unknown as { selectable: string }).selectable = 'bogus';
    await element.updateComplete;
    expect([element.frame, element.getAttribute('frame')]).to.deep.equal(['card', 'card']);
    expect([element.size, element.getAttribute('size')]).to.deep.equal(['m', 'm']);
    expect([element.selectable, element.getAttribute('selectable')]).to.deep.equal(['none', null]);
  });

  it('returns the same selectedRows array until the selection or the rows change', async () => {
    const element = await dataGrid(html`<lr-data-grid label="Memo" row-key="id" selectable="multiple" .columns=${columns} .data=${rows}></lr-data-grid>`);
    for (const count of [1, 2]) {
      element.selectedRowKeys = rows.slice(0, count).map((row) => row.id);
      const first = element.selectedRows;
      expect(first.length).to.equal(count);
      expect(element.selectedRows === first).to.equal(true);
    }
  });

  it('reflects frame without adding a deprecated appearance attribute', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="Frame" frame="plain" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    expect(element.appearance).to.equal('plain');
    expect(element.hasAttribute('appearance')).to.equal(false);
    element.frame = 'card';
    await element.updateComplete;
    expect(element.getAttribute('frame')).to.equal('card');
    expect(element.appearance).to.equal('outlined');
    expect(element.hasAttribute('appearance')).to.equal(false);
  });

  it('maps the deprecated appearance alias onto frame and warns once', async () => {
    const warnings = await captureDeprecationWarnings(
      [{ tag: 'lr-data-grid', kind: 'property', name: 'appearance' }],
      async () => {
        const element = await dataGrid(html`
          <lr-data-grid label="Legacy appearance" appearance="plain" .columns=${columns} .data=${rows}></lr-data-grid>
        `);
        expect(element.frame).to.equal('plain');
        expect(element.appearance).to.equal('plain');
        element.appearance = 'outlined';
        await element.updateComplete;
        expect(element.getAttribute('frame')).to.equal('card');
        expect(element.getAttribute('appearance')).to.equal('outlined');
        element.frame = 'plain';
        await element.updateComplete;
        expect(element.getAttribute('appearance'), 'an attribute in use follows frame').to.equal('plain');
        element.appearance = 'outlined';
        await element.updateComplete;
        element.appearance = 'plain';
        await element.updateComplete;
        expect(element.getAttribute('frame')).to.equal('plain');
        expect(element.getAttribute('appearance')).to.equal('plain');
        element.removeAttribute('appearance');
        await element.updateComplete;
        expect(element.frame).to.equal('card');
        expect(element.appearance).to.equal('outlined');
        const written = await dataGrid(html`<lr-data-grid label="Written" .columns=${columns} .data=${rows}></lr-data-grid>`);
        written.appearance = 'plain';
        await written.updateComplete;
        expect([written.getAttribute('frame'), written.getAttribute('appearance')]).to.deep.equal(['plain', 'plain']);
      },
    );
    expect(warnings.length).to.be.at.least(1);
  });

  it('skips synchronous body-width reads on pure virtual scroll frames once initialized', async () => {
    const many = Array.from({ length: 200 }, (_, id) => ({ id, name: `Row ${id}`, team: 'Core', score: id }));
    const element = await dataGrid(html`
      <lr-data-grid label="Scroll cache" style="--row-height: 40px; --max-height: 160px" .columns=${columns} .data=${many}></lr-data-grid>
    `);
    const viewport = (element as unknown as { viewport: { syncMeasuredBodyWidth(): void } }).viewport;
    const original = viewport.syncMeasuredBodyWidth;
    let syncCalls = 0;
    viewport.syncMeasuredBodyWidth = function (...args) {
      syncCalls += 1;
      return original.apply(this, args);
    };
    try {
      const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      body.scrollTop = 400;
      body.dispatchEvent(new Event('scroll'));
      await element.updateComplete;
      expect(syncCalls).to.equal(0);
    } finally {
      viewport.syncMeasuredBodyWidth = original;
    }
  });

  it('shows forced-colors hover and active outlines on sortable headers and toolbar controls', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const element = await dataGrid(html`
        <lr-data-grid label="Forced colors" with-search .query=${'Ada'} .columns=${columns} .data=${rows}></lr-data-grid>
      `);
      const sortableHeader = header(element, 'name');
      await hoverUntilMatched(sortableHeader, 'sortable header did not enter :hover');
      const hoverWidth = Number.parseFloat(getComputedStyle(sortableHeader).outlineWidth);
      expect(getComputedStyle(sortableHeader).outlineStyle).to.equal('solid');
      expect(hoverWidth).to.be.greaterThan(0);

      await sendMouse({ type: 'down' });
      await waitUntil(() => sortableHeader.matches(':active'));
      expect(Number.parseFloat(getComputedStyle(sortableHeader).outlineWidth)).to.be.greaterThan(hoverWidth);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
