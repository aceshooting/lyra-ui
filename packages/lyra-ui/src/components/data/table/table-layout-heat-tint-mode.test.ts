import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import '../../lr-select.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { contrastRatio } from '../../../../test/color-contrast.js';
import '../../../translations/ar/data.js';
import { installTableTestHooks, type Row, columns, rows, nextPriorityFrame } from '../../../../test/table.js';
import { nextFrame } from '../../../../test/frames.js';

installTableTestHooks();

describe('footer column hook', () => {
  it('renders a real tfoot when any column has a footer hook', async () => {
    const withFooter: TableColumn<Row>[] = [
      ...columns,
      {
        key: 'total',
        label: 'Total',
        footer: (rs) => rs.reduce((sum, r) => sum + r.score, 0),
        cell: () => '',
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = withFooter;
    el.rows = rows;
    await el.updateComplete;
    const foot = el.shadowRoot!.querySelector('tfoot[part="foot"]');
    expect(foot != null).to.equal(true);
    const footerCells = [...foot!.querySelectorAll('[part="footer-cell"]')];
    expect(footerCells).to.have.length(withFooter.length);
    expect(footerCells[footerCells.length - 1]!.textContent!.trim()).to.equal('4');
  });

  it('renders no tfoot when no column has a footer hook (unchanged default)', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = columns;
    el.rows = rows;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('tfoot') == null).to.equal(true);
  });
});

describe('cellStyle column hook', () => {
  it('applies cellStyle to the generated td via styleMap', async () => {
    const withStyle: TableColumn<Row>[] = [
      {
        key: 'name',
        label: 'Name',
        cell: (r) => r.name,
        cellStyle: (r) => ({ background: r.score > 2 ? 'red' : 'blue' }),
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = withStyle;
    el.rows = rows;
    await el.updateComplete;
    const cells = [...el.shadowRoot!.querySelectorAll('[part="cell"]')] as HTMLElement[];
    expect(cells[0]!.style.background).to.equal('red'); // Alpha, score 3
    expect(cells[1]!.style.background).to.equal('blue'); // Beta, score 1
  });

  it('coexists with sticky-column offset styling without clobbering it', async () => {
    const withBoth: TableColumn<Row>[] = [
      {
        key: 'name',
        label: 'Name',
        sticky: 'start',
        cellStyle: () => ({ background: 'green' }),
        cell: (r) => r.name,
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = withBoth;
    el.rows = rows;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    expect(cell.style.background).to.equal('green');
    expect(cell.style.getPropertyValue('--lr-table-sticky-offset')).to.not.equal('');
  });

  it('drops non-string runtime cellStyle values before assigning inline styles', async () => {
    const withMalformedStyle: TableColumn<Row>[] = [
      {
        key: 'name',
        label: 'Name',
        cell: (row) => row.name,
        // TypeScript callers receive Record<string, string>, but JavaScript consumers can still
        // pass arbitrary runtime values. The generated native style must never coerce one.
        cellStyle: () => ({ color: 123 } as unknown as Record<string, string>),
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = withMalformedStyle;
    el.rows = rows;
    await el.updateComplete;

    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    expect(cell.style.color).to.equal('');
  });

  for (const [property, value] of [
    ['background', '\\75 rl(https://example.test/x.png)'],
    ['backgroundImage', 'image-set("https://example.test/x.png" 1x)'],
    ['--note', '\\75 rl(https://example.test/x.png)'],
    ['--note', 'teal /* note */'],
    ['--note', 'calc(1px'],
  ] as const) {
    it(`drops the cellStyle declaration ${property}: ${value}`, async () => {
      const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
      el.columns = [
        { key: 'name', label: 'Name', cell: (r) => r.name, cellStyle: () => ({ [property]: value, color: 'rgb(1, 2, 3)' }) },
      ];
      el.rows = rows;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.style.cssText).to.equal('color: rgb(1, 2, 3);');
    });
  }

  it('keeps safe cell styles when the host browser has no CSS validation API', async () => {
    const originalCss = Object.getOwnPropertyDescriptor(window, 'CSS');
    try {
      for (const cssApi of [undefined, {}]) {
        Object.defineProperty(window, 'CSS', { configurable: true, value: cssApi });
        const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
        el.columns = [
          {
            key: 'name',
            label: 'Name',
            cell: (row) => row.name,
            cellStyle: () => ({ color: 'rgb(1, 2, 3)' }),
          },
        ];
        el.rows = rows;
        await el.updateComplete;

        const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
        expect(cell.style.color).to.equal('rgb(1, 2, 3)');
      }
    } finally {
      if (originalCss) Object.defineProperty(window, 'CSS', originalCss);
      else Reflect.deleteProperty(window, 'CSS');
    }
  });
});

describe('headerCell', () => {
  it('renders col.label by default when headerCell is unset', async () => {
    const columns: TableColumn<{ id: number }>[] = [{ key: 'id', label: 'ID', cell: (row) => row.id }];
    const el = (await fixture(html`<lr-table .columns=${columns} .rows=${[{ id: 1 }]}></lr-table>`)) as LyraTable;
    const th = el.shadowRoot!.querySelector('th[data-col-key="id"]')!;
    expect(th.textContent).to.contain('ID');
  });

  it('renders headerCell(column) instead of the plain label when set', async () => {
    const columns: TableColumn<{ id: number }>[] = [
      {
        key: 'id',
        label: 'ID',
        headerCell: (col) => html`<strong class="custom">${col.label}!</strong>`,
        cell: (row) => row.id,
      },
    ];
    const el = (await fixture(html`<lr-table .columns=${columns} .rows=${[{ id: 1 }]}></lr-table>`)) as LyraTable;
    const th = el.shadowRoot!.querySelector('th[data-col-key="id"]')!;
    expect(th.querySelector('.custom')).to.exist;
    expect(th.textContent).to.contain('ID!');
  });
});

describe('column width', () => {
  it('does not set table-layout: fixed when no column defines width', async () => {
    const columns: TableColumn<{ id: number }>[] = [{ key: 'id', label: 'ID', cell: (row) => row.id }];
    const el = (await fixture(html`<lr-table .columns=${columns} .rows=${[{ id: 1 }]}></lr-table>`)) as LyraTable;
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(getComputedStyle(table).tableLayout).to.equal('auto');
  });

  it('keeps table-layout: auto when only a subset of columns defines width, while applying per-column widths', async () => {
    const columns: TableColumn<{ id: number; name: string }>[] = [
      { key: 'id', label: 'ID', width: '120px', minWidth: '100px', cell: (row) => row.id },
      { key: 'name', label: 'Name', cell: (row) => row.name },
    ];
    const el = (await fixture(html`<lr-table .columns=${columns} .rows=${[{ id: 1, name: 'Longer auto-sized column content' }]}></lr-table>`)) as LyraTable;
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(getComputedStyle(table).tableLayout).to.equal('auto');
    expect(table.getAttribute('data-layout')).to.equal('auto');
    const cols = el.shadowRoot!.querySelectorAll('colgroup col');
    expect(cols).to.have.lengthOf(2);
    expect((cols[0] as HTMLElement).style.getPropertyValue('inline-size')).to.equal('120px');
    const idHeader = el.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="id"]')!;
    expect(idHeader.style.getPropertyValue('inline-size')).to.equal('120px');
    expect(idHeader.style.getPropertyValue('min-inline-size')).to.equal('100px');
    expect(idHeader.getBoundingClientRect().width).to.be.at.least(100);
  });

  it('drops a priority-hidden column\'s <col> with its cells, so later columns keep their own widths', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table style="display: block; inline-size: 400px;"></lr-table>`);
    el.columns = [
      { key: 'name', label: 'Name', width: '200px', cell: (r) => r.name },
      { key: 'id', label: 'Id', width: '300px', priority: 'low', cell: (r) => r.id },
      { key: 'score', label: 'Score', width: '250px', cell: (r) => r.score },
    ];
    el.rows = rows;
    await waitUntil(() => el.hasHiddenPriorityColumns);
    const width = (selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector)!.getBoundingClientRect().width;
    expect(width('th[data-col-key="name"]')).to.be.closeTo(200, 2);
    expect(width('th[data-col-key="score"]')).to.be.closeTo(250, 2);
    expect(width('[part="table"]')).to.be.closeTo(450, 2);

    el.priorityColumnsVisible = true;
    await el.updateComplete;
    expect(width('th[data-col-key="id"]')).to.be.closeTo(300, 2);
    expect(width('[part="table"]')).to.be.closeTo(750, 2);
  });

  it('keeps the medium tier visible once the declared widths left after hiding the low tier fit', async () => {
    const el = await fixture<LyraTable<Row>>(html`<lr-table style="display: block; inline-size: 600px;"></lr-table>`);
    el.columns = [
      { key: 'name', label: 'Name', width: '200px', cell: (r) => r.name },
      { key: 'id', label: 'Id', width: '300px', priority: 'low', cell: (r) => r.id },
      { key: 'score', label: 'Score', width: '250px', cell: (r) => r.score },
      { key: 'rank', label: 'Rank', width: '120px', priority: 'medium', cell: (r) => r.score },
    ];
    el.rows = rows;
    await waitUntil(() => el.hasHiddenPriorityColumns);
    for (let frame = 0; frame < 4; frame++) await nextPriorityFrame();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.hasAttribute('data-hide-priority-low')).to.be.true;
    expect(base.hasAttribute('data-hide-priority-medium')).to.be.false;
  });
});

describe('heat-tint mode', () => {
  const heatColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    {
      key: 'score',
      label: 'Score',
      align: 'end',
      heatValue: (r) => r.score,
      cell: (r) => r.score,
    },
  ];

  it('renders no data-heat cells when no column defines heatValue (unchanged default)', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = columns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-heat]').length).to.equal(0);
  });

  it('does not add a style attribute to a plain cell with no cellStyle and no heatValue (regression: styleMap({}) previously left a stray style="")', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = columns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const cells = [...el.shadowRoot!.querySelectorAll('[part="cell"]')] as HTMLElement[];
    expect(cells.length).to.be.greaterThan(0);
    expect(cells.every((c) => !c.hasAttribute('style'))).to.be.true;
  });

  it('sanitizes user-supplied cellStyle entries before styleMap assignment', async () => {
    const sanitizedColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      {
        key: 'score',
        label: 'Score',
        cell: (r) => r.score,
        cellStyle: () => ({
          background: 'rgb(1, 2, 3)',
          color: 'url(javascript:alert(1))',
          border: '1px;position:fixed',
          'background-image': 'url(javascript:alert(1))',
          'font-size': '16px',
          '--lr-table-cell-note': 'teal',
          '--lr-table;bad': 'should-drop',
        }),
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = sanitizedColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    expect(cell.style.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(cell.style.fontSize).to.equal('16px');
    expect(cell.style.color).to.equal('');
    expect(cell.style.border).to.equal('');
    // Not necessarily '': setting the `background` shorthand alongside a rejected
    // `background-image` makes engines serialize the untouched longhand differently -- Chromium
    // reports the literal CSS-wide keyword "initial", Firefox reports the resolved initial value
    // "none". Either is proof the injected url() never reached the declaration; assert on that
    // instead of a specific engine's serialization choice.
    expect(cell.style.backgroundImage).to.not.include('url(');
    expect(cell.style.getPropertyValue('--lr-table-cell-note')).to.equal('teal');
    expect(cell.style.getPropertyValue('--lr-table;bad')).to.equal('');
  });

  it('computes --lr-table-heat-t from the auto-derived min/max across all heatValue columns', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = rows; // Alpha score 3, Beta score 1 -> auto domain [1, 3]
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const scoreCells = [...el.shadowRoot!.querySelectorAll('[part="cell"][data-col-key="score"]')] as HTMLElement[];
    expect(scoreCells.length).to.equal(2);
    expect(scoreCells[0]!.style.getPropertyValue('--lr-table-heat-t')).to.equal('100.00%'); // Alpha: (3-1)/(3-1)
    expect(scoreCells[1]!.style.getPropertyValue('--lr-table-heat-t')).to.equal('0.00%'); // Beta: (1-1)/2
    expect(scoreCells.every((c) => c.hasAttribute('data-heat'))).to.be.true;
    const nameCells = [...el.shadowRoot!.querySelectorAll('[part="cell"][data-col-key="name"]')] as HTMLElement[];
    expect(nameCells.every((c) => !c.hasAttribute('data-heat'))).to.be.true;
  });

  it('keeps tints stable across an unrelated re-render and recomputes when the rows change', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const tints = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"][data-col-key="score"]')]
      .map((c) => c.style.getPropertyValue('--lr-table-heat-t'));
    expect(tints()).to.deep.equal(['100.00%', '0.00%']);

    el.caption = 'Unrelated change';
    await el.updateComplete;
    expect(tints()).to.deep.equal(['100.00%', '0.00%']);

    el.rows = [{ ...rows[0]!, score: 10 }, { ...rows[1]!, score: 20 }];
    await el.updateComplete;
    expect(tints()).to.deep.equal(['0.00%', '100.00%']);
  });

  it('overrides the auto-derived domain with heatTintScale', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    el.heatTintScale = { min: 0, max: 10 };
    await el.updateComplete;
    const scoreCells = [...el.shadowRoot!.querySelectorAll('[part="cell"][data-col-key="score"]')] as HTMLElement[];
    expect(scoreCells[0]!.style.getPropertyValue('--lr-table-heat-t')).to.equal('30.00%'); // Alpha: 3/10
    expect(scoreCells[1]!.style.getPropertyValue('--lr-table-heat-t')).to.equal('10.00%'); // Beta: 1/10
  });

  it('keeps full-range finite heat values at the low, midpoint, and high tint stops', async () => {
    const extremeRows = [
      { id: 'low', name: 'Low', score: -Number.MAX_VALUE },
      { id: 'mid', name: 'Mid', score: 0 },
      { id: 'high', name: 'High', score: Number.MAX_VALUE },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = extremeRows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    const shares = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"][data-col-key="score"]')].map(
      (cell) => cell.style.getPropertyValue('--lr-table-heat-t')
    );
    expect(shares).to.deep.equal(['0.00%', '50.00%', '100.00%']);
  });

  it('skips tinting a cell whose heatValue returns null (not clamped to 0)', async () => {
    interface RowN {
      id: string;
      name: string;
      score: number | null;
    }
    const nullRows: RowN[] = [
      { id: 'a', name: 'Alpha', score: 3 },
      { id: 'b', name: 'Beta', score: null },
    ];
    const nullCols: TableColumn<RowN>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      {
        key: 'score',
        label: 'Score',
        heatValue: (r) => r.score,
        cell: (r) => r.score ?? '',
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<RowN>;
    el.columns = nullCols;
    el.rows = nullRows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const scoreCells = [...el.shadowRoot!.querySelectorAll('[part="cell"][data-col-key="score"]')] as HTMLElement[];
    expect(scoreCells[0]!.hasAttribute('data-heat')).to.be.true;
    expect(scoreCells[1]!.hasAttribute('data-heat')).to.be.false;
  });

  it('actually paints the color-mix() background on a rendered heat-tinted cell ', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const tintedCell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    const untintedCell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="name"]') as HTMLElement;
    // A drifted [part='cell'][data-heat] selector or --lr-table-heat-t/-lo/-hi property name would
    // leave this rendering exactly like the untinted column's own (transparent) background while
    // this proves the rule reaches a live cell.
    expect(tintedCell.hasAttribute('data-heat')).to.be.true;
    const tintedBackground = getComputedStyle(tintedCell).backgroundColor;
    const untintedBackground = getComputedStyle(untintedCell).backgroundColor;
    expect(tintedBackground).to.not.equal(untintedBackground);
    expect(tintedBackground).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('keeps heat text readable across intensities, semantic ramps and color modes', async () => {
    const theme = await fetch(new URL('../../../theme.css', import.meta.url));
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await theme.text());
    const previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, sheet];
    try {
      const wrapper = await fixture<HTMLElement>(html`<section data-lr-theme-scope><lr-table></lr-table></section>`);
      const table = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
      table.pageSize = 25;
      table.columns = heatColumns;
      table.rows = Array.from({ length: 21 }, (_, score) => ({ ...rows[0]!, id: String(score), score }));
      await table.updateComplete;
      const cells = table.shadowRoot!.querySelectorAll<HTMLElement>('[data-heat]');
      expect(cells.length).to.equal(21);
      for (const mode of ['light', 'dark']) {
        wrapper.setAttribute('data-lr-mode', mode);
        for (const variant of ['brand', 'success', 'warning', 'danger']) {
          if (variant === 'brand') {
            table.style.removeProperty('--lr-table-heat-tint-lo');
            table.style.removeProperty('--lr-table-heat-tint-hi');
          } else {
            table.style.setProperty('--lr-table-heat-tint-lo', `var(--lr-color-${variant}-quiet)`);
            table.style.setProperty('--lr-table-heat-tint-hi', `var(--lr-color-${variant})`);
          }
          for (const cell of cells) {
            const style = getComputedStyle(cell);
            expect(contrastRatio(style.color, style.backgroundColor), `${mode} ${variant}: ${cell.textContent}`).to.be.at.least(4.5);
          }
        }
      }
    } finally {
      document.adoptedStyleSheets = previousSheets;
    }
  });

  it('inherits heat-tint endpoints from an ancestor and paints them on cells', async () => {
    const wrapper = await fixture(html`
      <div style="--lr-table-heat-tint-lo:rgb(1, 2, 3); --lr-table-heat-tint-hi:rgb(1, 2, 3)">
        <lr-table></lr-table>
      </div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.columns = heatColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    const tintedCell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    expect(getComputedStyle(tintedCell).getPropertyValue('--lr-table-heat-tint-lo').trim()).to.equal('rgb(1, 2, 3)');

    const baseline = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    baseline.columns = heatColumns;
    baseline.rows = rows;
    baseline.rowKey = (r) => r.id;
    await baseline.updateComplete;
    const baselineCell = baseline.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    expect(getComputedStyle(tintedCell).backgroundColor).to.not.equal(getComputedStyle(baselineCell).backgroundColor);
  });

  it('applies both cellStyle and the heat-tint custom property to the same cell when both are set', async () => {
    const bothColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      {
        key: 'score',
        label: 'Score',
        heatValue: (r) => r.score,
        cellStyle: () => ({ 'font-style': 'italic' }),
        cell: (r) => r.score,
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = bothColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    expect(cell.style.fontStyle).to.equal('italic');
    expect(cell.hasAttribute('data-heat')).to.be.true;
    expect(cell.style.getPropertyValue('--lr-table-heat-t')).to.not.equal('');
  });

  it('lets a cellStyle background silently win over the heat-tint background (documents the inline-style-vs-stylesheet-rule precedence)', async () => {
    const conflictColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      {
        key: 'score',
        label: 'Score',
        heatValue: (r) => r.score,
        cellStyle: () => ({ background: 'rgb(1, 2, 3)' }),
        cell: (r) => r.score,
      },
    ];
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = conflictColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"][data-col-key="score"]') as HTMLElement;
    // The cell is still marked/measured as heat-tinted...
    expect(cell.hasAttribute('data-heat')).to.be.true;
    expect(cell.style.getPropertyValue('--lr-table-heat-t')).to.not.equal('');
    // ...but the actually-rendered background is cellStyle's inline color, not the heat-tint ramp:
    // an inline style= attribute always wins the cascade over table.styles.ts's
    // [part='cell'][data-heat] stylesheet rule regardless of specificity.
    expect(getComputedStyle(cell).backgroundColor).to.equal('rgb(1, 2, 3)');
  });
});

describe('sticky-offset observation across reconnect', () => {
  it('keeps tracking a header resize after the table is detached and re-attached', async () => {
    const stickyColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
      { key: 'score', label: 'Score', sticky: 'start', cell: (r) => r.score },
    ];
    const el = (await fixture(html`<lr-table style="inline-size: 600px"></lr-table>`)) as LyraTable<Row>;
    el.columns = stickyColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;

    const headers = () => el.shadowRoot!.querySelectorAll<HTMLElement>('th[data-col-key]');
    await waitUntil(
      () => headers()[1]!.style.getPropertyValue('--lr-table-sticky-offset') !== '',
      'expected an initial sticky offset on the second sticky column'
    );
    const initialOffset = headers()[1]!.style.getPropertyValue('--lr-table-sticky-offset');

    // A pure DOM move never runs the Lit update lifecycle, so only the
    // reconnect path itself can restore the per-header resize observations.
    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    // The reconnect-created ResizeObserver delivers an initial size for every
    // newly-observed element one rendering frame after observe(); let that
    // delivery settle first so the header resize below is only observable
    // through a live per-header observation, not the initial delivery.
    await nextFrame();
    await nextFrame();

    const first = headers()[0]!;
    first.style.inlineSize = '100px';
    await waitUntil(
      () => {
        const offset = headers()[1]!.style.getPropertyValue('--lr-table-sticky-offset');
        return offset === `${first.offsetWidth}px` && offset !== initialOffset;
      },
      'expected the second sticky column offset to track the resized first header after reconnect',
      { timeout: 2000 }
    );
  });
});

describe('TableColumn.cellTitle', () => {
  const titledColumns: TableColumn<Row>[] = [
    {
      key: 'name',
      label: 'Name',
      cellTitle: (r) => `Full name: ${r.name}`,
      cell: (r) => r.name,
    },
    { key: 'score', label: 'Score', cell: (r) => r.score },
  ];

  it('renders the native title on the cells of a column that defines cellTitle', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = titledColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const titled = el.shadowRoot!.querySelector('td[data-col-key="name"]')!;
    expect(titled.getAttribute('title')).to.equal('Full name: Alpha');
  });

  it('renders no title attribute at all for a column without cellTitle, or an empty return', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = [
      ...titledColumns,
      { key: 'blank', label: 'Blank', cellTitle: () => '', cell: () => 'x' },
      {
        key: 'undef',
        label: 'Undef',
        cellTitle: () => undefined,
        cell: () => 'x',
      },
    ];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    // An empty `title=""` would suppress an ancestor's tooltip, so it must be absent entirely.
    expect(el.shadowRoot!.querySelector('td[data-col-key="score"]')!.hasAttribute('title')).to.be.false;
    expect(el.shadowRoot!.querySelector('td[data-col-key="blank"]')!.hasAttribute('title')).to.be.false;
    expect(el.shadowRoot!.querySelector('td[data-col-key="undef"]')!.hasAttribute('title')).to.be.false;
  });

  it('suppresses the cell title while that cell is in edit mode', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = [
      {
        key: 'name',
        label: 'Name',
        cellTitle: (r: Row) => `Full name: ${r.name}`,
        cell: (r: Row) => r.name,
        editTrigger: 'double-click',
        editValue: (r: Row) => r.name,
      },
      titledColumns[1]!,
    ];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('td[data-col-key="name"]') as HTMLElement;
    expect(cell.getAttribute('title')).to.equal('Full name: Alpha');
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await el.updateComplete;
    const editing = el.shadowRoot!.querySelector('td[data-col-key="name"]') as HTMLElement;
    expect(editing.querySelector('[part="cell-editor"]'), 'expected the editor to have opened').to.exist;
    expect(editing.hasAttribute('title')).to.be.false;
    // Every other cell in that column keeps its title.
    const others = [...el.shadowRoot!.querySelectorAll('td[data-col-key="name"]')].slice(1);
    expect(others.map((td) => td.getAttribute('title'))).to.deep.equal(['Full name: Beta']);
  });

  it('is accessible with cell titles rendered', async () => {
    const el = (await fixture(html`<lr-table aria-label="Scores"></lr-table>`)) as LyraTable<Row>;
    el.columns = titledColumns;
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('td[data-col-key="name"]')!.hasAttribute('title')).to.be.true;
    await expect(el).to.be.accessible();
  });
});

describe('layout', () => {
  const plainColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    { key: 'score', label: 'Score', cell: (r) => r.score },
  ];

  it('defaults to auto and reflects the attribute', async () => {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    el.columns = plainColumns;
    el.rows = rows;
    await el.updateComplete;
    expect(el.layout).to.equal('auto');
    expect(el.getAttribute('layout')).to.equal('auto');
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(table.getAttribute('data-layout')).to.equal('auto');
    expect(getComputedStyle(table).tableLayout).to.equal('auto');
  });

  it('computes table-layout: fixed with layout="fixed" and no column widths', async () => {
    const el = (await fixture(html`<lr-table layout="fixed"></lr-table>`)) as LyraTable<Row>;
    el.columns = plainColumns;
    el.rows = rows;
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(table.getAttribute('data-layout')).to.equal('fixed');
    expect(getComputedStyle(table).tableLayout).to.equal('fixed');
    // `layout` is a floor, not the <colgroup>-carries-real-widths signal.
    expect(table.hasAttribute('data-has-column-widths')).to.be.false;
  });

  it('stays auto under explicit layout="auto" even when columns declare widths', async () => {
    const el = (await fixture(html`<lr-table layout="auto"></lr-table>`)) as LyraTable<Row>;
    el.columns = [{ ...plainColumns[0]!, width: '120px' }, { ...plainColumns[1]!, width: '180px' }];
    el.rows = rows;
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(table.getAttribute('data-layout')).to.equal('auto');
    expect(getComputedStyle(table).tableLayout).to.equal('auto');
  });

  it('stays fixed under layout="auto" through an active drag-resize', async () => {
    const el = (await fixture(html`<lr-table layout="auto"></lr-table>`)) as LyraTable<Row>;
    el.columns = [{ ...plainColumns[0]!, resizable: true }, plainColumns[1]!];
    el.rows = rows;
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector('[part="resize-handle"]') as HTMLElement;
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    handle.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerId: 7,
        clientX: 100,
      })
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerId: 7,
        clientX: 180,
      })
    );
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLElement;
    expect(getComputedStyle(table).tableLayout, 'resizing does not work without table-layout: fixed').to.equal('fixed');
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 7,
        clientX: 180,
      })
    );
  });
});

describe('--lr-table-row-stripe-bg', () => {
  it('recolors alternating body rows without affecting the others', async () => {
    const el = (await fixture(html`
      <lr-table style="--lr-table-row-stripe-bg: rgb(10, 20, 30);"></lr-table>
    `)) as LyraTable<Row>;
    el.columns = columns;
    el.rows = [...rows, { id: 'c', name: 'Gamma', score: 2 }];
    el.rowKey = (r) => r.id;
    await el.updateComplete;
    const rowEls = [...el.shadowRoot!.querySelectorAll('[part="row"]')] as HTMLElement[];
    expect(rowEls).to.have.length(3);
    expect(rowEls[0]!.hasAttribute('data-stripe')).to.equal(true);
    expect(rowEls[1]!.hasAttribute('data-stripe')).to.equal(false);
    expect(rowEls[2]!.hasAttribute('data-stripe')).to.equal(true);
    expect(getComputedStyle(rowEls[0]!).backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(rowEls[1]!).backgroundColor).to.not.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(rowEls[2]!).backgroundColor).to.equal('rgb(10, 20, 30)');
  });
});

// A column's cell(row) renders its TemplateResult inside this shadow root, so an anchor it returns
// is unreachable from page CSS, and ::part() cannot select past the first compound selector to
// reach it either. Left alone it computes to the UA default link blue.
describe('cell link colour', () => {
  const linked = () =>
    fixture(html`<lr-table></lr-table>`) as Promise<LyraTable<Row>>;

  async function withLinkCell(style = ''): Promise<HTMLAnchorElement> {
    const el = await linked();
    if (style) el.setAttribute('style', style);
    el.columns = [
      { key: 'name', header: 'Name', cell: (row: Row) => html`<a href="#x">${row.name}</a>` },
    ] as unknown as TableColumn<Row>[];
    el.rows = rows;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part~="cell"] a') as HTMLAnchorElement;
  }

  it('gives a cell anchor the brand colour rather than the UA default blue', async () => {
    const anchor = await withLinkCell();
    const brand = getComputedStyle(anchor).color;
    expect(brand, 'must not be the UA default link blue').to.not.equal('rgb(0, 0, 238)');
  });

  it('honours --lr-table-cell-link-color', async () => {
    const anchor = await withLinkCell('--lr-table-cell-link-color: rgb(1, 2, 3)');
    expect(getComputedStyle(anchor).color).to.equal('rgb(1, 2, 3)');
  });

  it('honours --lr-table-cell-link-hover-color on hover, overriding --lr-table-cell-link-color', async () => {
    const anchor = await withLinkCell(
      '--lr-table-cell-link-color: rgb(1, 2, 3); --lr-table-cell-link-hover-color: rgb(4, 5, 6)'
    );
    try {
      // A single `sendMouse` move resolves before the engine has necessarily processed the pointer
      // event it synthesized, so the poll below would be waiting on a hover that never arrived.
      await hoverUntilMatched(anchor, 'the link cell never took the pointer');
      await waitUntil(
        () => getComputedStyle(anchor).color === 'rgb(4, 5, 6)',
        'link cell hover colour never landed'
      );
    } finally {
      await resetMouse();
    }
  });

  it('honours --lr-table-cell-color on a plain (non-link) body cell', async () => {
    const el = await linked();
    el.setAttribute('style', '--lr-table-cell-color: rgb(7, 8, 9)');
    el.columns = [{ key: 'name', header: 'Name', cell: (row: Row) => row.name }] as unknown as TableColumn<Row>[];
    el.rows = rows;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part~="cell"]') as HTMLElement;
    expect(getComputedStyle(cell).color).to.equal('rgb(7, 8, 9)');
  });

  it('lets an inline style on the returned anchor still win', async () => {
    const el = await linked();
    el.columns = [
      {
        key: 'name',
        header: 'Name',
        cell: (row: Row) => html`<a href="#x" style="color: rgb(9, 9, 9)">${row.name}</a>`,
      },
    ] as unknown as TableColumn<Row>[];
    el.rows = rows;
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector('[part~="cell"] a') as HTMLAnchorElement;
    expect(getComputedStyle(anchor).color).to.equal('rgb(9, 9, 9)');
  });
});
