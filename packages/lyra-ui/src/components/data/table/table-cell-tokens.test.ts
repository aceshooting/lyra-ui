import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { installTableTestHooks, type Row, columns, rows } from '../../../../test/table.js';
installTableTestHooks();
expectLocaleFallback('de', ['fieldRequired', 'tableEditCell']);

const longRows: Row[] = [{ id: 'a', name: 'Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel', score: 3 }];

async function make(style = '', cols: TableColumn<Row>[] = columns, attrs = '', width = '640px', data = rows): Promise<LyraTable<Row>> {
  const wrap = await fixture<HTMLElement>(html`<div style="inline-size: ${width}"></div>`);
  wrap.innerHTML = `<lr-table aria-label="Accounts" sort-key="name" style="${style}" ${attrs}></lr-table>`;
  const el = wrap.querySelector<LyraTable<Row>>('lr-table')!;
  el.columns = cols;
  el.rows = data;
  el.rowKey = (r: Row) => r.id;
  await el.updateComplete;
  return el;
}
const cs = (el: LyraTable<Row>, selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!);

describe('lr-table frame, line-height and sort-icon tokens', () => {
  it('draws the frame from --lr-table-border, keeping the subtle hairline by default', async () => {
    const plain = await make();
    const base = cs(plain, '[part="base"]');
    expect(base.borderTopStyle).to.equal('solid');
    const reference = await make('border-top: 1px solid var(--lr-color-border-subtle)');
    expect(base.borderTopColor).to.equal(getComputedStyle(reference).borderTopColor);
    const tuned = await make('--lr-table-border: 3px dashed rgb(1, 2, 3)');
    const tunedBase = cs(tuned, '[part="base"]');
    expect(tunedBase.borderTopWidth).to.equal('3px');
    expect(tunedBase.borderInlineStartStyle).to.equal('dashed');
    expect(tunedBase.borderBottomColor).to.equal('rgb(1, 2, 3)');
    const none = await make('--lr-table-border: none');
    expect(cs(none, '[part="base"]').borderTopStyle).to.equal('none');
  });

  it('sets body cell line height from --lr-table-cell-line-height, inheriting by default', async () => {
    const plain = await make('line-height: 30px');
    expect(cs(plain, '[part="cell"]').lineHeight).to.equal('30px');
    const tuned = await make('line-height: 30px; --lr-table-cell-line-height: 12px');
    expect(cs(tuned, '[part="cell"]').lineHeight).to.equal('12px');
    expect(cs(tuned, '[part="header-cell"]').lineHeight, 'header untouched').to.equal('30px');
  });

  it('aligns the sort icon from --lr-table-sort-icon-vertical-align, middle by default', async () => {
    const plain = await make();
    expect(cs(plain, '[part~="sort-icon"]').verticalAlign).to.equal('middle');
    const tuned = await make('--lr-table-sort-icon-vertical-align: text-bottom');
    expect(cs(tuned, '[part~="sort-icon"]').verticalAlign).to.equal('text-bottom');
  });
});

describe('lr-table columns[].wrap', () => {
  const wrapColumns = (wrap?: 'wrap' | 'nowrap'): TableColumn<Row>[] => [
    { key: 'name', label: 'Name', ...(wrap ? { wrap } : {}), footer: () => 'Total of a very long footer label', cell: (r) => r.name },
    { key: 'score', label: 'Score', cell: (r) => String(r.score) },
  ];

  it("'nowrap' keeps the column's body and footer cells on one line", async () => {
    const el = await make('', wrapColumns('nowrap'), '', '200px', longRows);
    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-col-key="name"]')!;
    expect(cell.dataset['wrap']).to.equal('nowrap');
    expect(getComputedStyle(cell).whiteSpace).to.equal('nowrap');
    expect(cs(el, '[part="footer-cell"][data-col-key="name"]').whiteSpace).to.equal('nowrap');
    expect(cs(el, '[part="cell"][data-col-key="score"]').whiteSpace, 'other columns unchanged').to.equal('normal');
    const lineHeight = parseFloat(getComputedStyle(cell).lineHeight) || 20;
    expect(cell.getBoundingClientRect().height).to.be.lessThan(lineHeight * 2 + 24);
  });

  it("'wrap' breaks long unbroken values inside a narrow column", async () => {
    const data: Row[] = [{ id: 'a', name: 'Supercalifragilisticexpialidocious-and-more-characters', score: 3 }];
    const cols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', wrap: 'wrap', width: '80px', cell: (r) => r.name },
      { key: 'score', label: 'Score', cell: (r) => String(r.score) },
    ];
    const el = await make('', cols, '', '300px', data);
    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-col-key="name"]')!;
    expect(getComputedStyle(cell).overflowWrap).to.equal('anywhere');
    expect(cell.scrollWidth).to.be.at.most(cell.clientWidth + 1);
  });

  it('wraps a nowrap column while stacked so a card never scrolls sideways, LTR and RTL at 320px', async () => {
    for (const dir of ['ltr', 'rtl']) {
      const el = await make('', wrapColumns('nowrap'), `stack="always" dir="${dir}"`, '320px', longRows);
      expect(cs(el, '[part="cell"][data-col-key="name"]').whiteSpace).to.equal('normal');
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(base.scrollWidth, dir).to.be.at.most(base.clientWidth + 1);
      await expect(el).to.be.accessible();
    }
  });

  it('ignores unknown values and is unchanged when unset (regression)', async () => {
    const el = await make('', [{ key: 'name', label: 'Name', wrap: 'sideways' as 'wrap', cell: (r) => r.name }]);
    expect(el.shadowRoot!.querySelector('[data-wrap]') === null).to.equal(true);
    const plain = await make('', wrapColumns());
    expect(plain.shadowRoot!.querySelector('[data-wrap]') === null).to.equal(true);
    expect(cs(plain, '[part="cell"]').whiteSpace).to.equal('normal');
  });
});

describe('lr-table numeric variant, cell-editor min-inline-size and cell white-space tokens', () => {
  it('applies tabular-nums to end-aligned body, footer, group-footer and row-total cells and honors --lr-table-numeric-variant', async () => {
    const numericCols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name, footer: () => 'Total' },
      { key: 'score', label: 'Score', align: 'end', cell: (r) => String(r.score), footer: () => '42' },
    ];
    const el = await make('', numericCols);
    el.groupBy = () => 'All';
    el.groupFooter = () => ({ cells: ['Subtotal', '42'], total: '84' });
    el.rowTotal = (r) => String(r.score * 2);
    await el.updateComplete;

    expect(cs(el, '[part="cell"][data-col-key="score"]').fontVariantNumeric).to.equal('tabular-nums');
    expect(cs(el, '[part="footer-cell"][data-col-key="score"]').fontVariantNumeric).to.equal('tabular-nums');
    expect(cs(el, '[part="group-footer-cell"][data-col-key="score"]').fontVariantNumeric).to.equal('tabular-nums');
    expect(cs(el, '[part="row-total-cell"]').fontVariantNumeric).to.equal('tabular-nums');
    expect(cs(el, '[part="cell"][data-col-key="name"]').fontVariantNumeric, 'start-aligned column untouched').to.equal('normal');

    const numeric = ['[part="cell"][data-col-key="score"]', '[part="footer-cell"][data-col-key="score"]', '[part="group-footer-cell"][data-col-key="score"]', '[part="row-total-cell"]'];
    const text = '[part="cell"][data-col-key="name"]';
    const inherited = cs(el, text).fontFamily;
    expect(numeric.map(selector => cs(el, selector).fontFamily), 'inherited while unset').to.deep.equal(numeric.map(() => inherited));
    el.style.setProperty('--lr-table-numeric-font-family', 'monospace');
    expect(numeric.map(selector => cs(el, selector).fontFamily)).to.deep.equal(numeric.map(() => 'monospace'));
    expect([cs(el, text).fontFamily, cs(el, '[part="header-cell"][data-col-key="score"]').fontFamily], 'text cells and headers keep theirs').to.deep.equal([inherited, inherited]);

    el.style.setProperty('--lr-table-numeric-variant', 'lining-nums');
    expect(cs(el, '[part="cell"][data-col-key="score"]').fontVariantNumeric).to.equal('lining-nums');
    expect(cs(el, '[part="footer-cell"][data-col-key="score"]').fontVariantNumeric).to.equal('lining-nums');
    expect(cs(el, '[part="group-footer-cell"][data-col-key="score"]').fontVariantNumeric).to.equal('lining-nums');
    expect(cs(el, '[part="row-total-cell"]').fontVariantNumeric).to.equal('lining-nums');
  });

  it('sizes inline text, select and number cell editors through --lr-table-cell-editor-min-inline-size', async () => {
    const editCols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', editTrigger: 'always', editType: 'text', editValue: (r) => r.name, cell: (r) => r.name },
      { key: 'status', label: 'Status', editTrigger: 'always', editType: 'select', editOptions: [{ value: 'a', label: 'A' }], editValue: () => 'a', cell: () => 'a' },
      { key: 'score', label: 'Score', editTrigger: 'always', editType: 'number', editValue: (r) => r.score, cell: (r) => String(r.score) },
    ];
    const el = await make('', editCols, '', '720px', [rows[0]!]);
    const textEditor = el.shadowRoot!.querySelector<HTMLElement>('input[part="cell-editor"][type="text"]')!;
    const selectEditor = el.shadowRoot!.querySelector<HTMLElement>('select[part="cell-editor"]')!;
    const selectWrap = el.shadowRoot!.querySelector<HTMLElement>('.cell-editor-select')!;
    const numberEditor = el.shadowRoot!.querySelector<HTMLElement>('input[part="cell-editor"][type="number"]')!;

    expect(getComputedStyle(textEditor).minInlineSize).to.equal('0px');
    expect(getComputedStyle(selectEditor).minInlineSize).to.equal('0px');
    expect(getComputedStyle(numberEditor).minInlineSize).to.equal('0px');

    el.style.setProperty('--lr-table-cell-editor-min-inline-size', '128px');
    expect(getComputedStyle(textEditor).minInlineSize).to.equal('128px');
    expect(getComputedStyle(selectEditor).minInlineSize).to.equal('128px');
    expect(getComputedStyle(selectWrap).minInlineSize).to.equal('128px');
    expect(getComputedStyle(numberEditor).minInlineSize).to.equal('128px');

    const localizedCols: TableColumn<Row>[] = editCols.map((col) => ({ ...col, editLabel: () => col.label }));
    const localized = await make('--lr-table-cell-editor-min-inline-size: 128px', localizedCols, 'locale="de"', '720px', [rows[0]!]);
    const localizedNumber = localized.shadowRoot!.querySelector<HTMLElement>('lr-number-input[part="cell-editor"]')!;
    expect(getComputedStyle(localizedNumber).minInlineSize).to.equal('128px');
  });

  it('controls body cell white-space through --lr-table-cell-white-space without overriding column wrap or truncate', async () => {
    const cols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      { key: 'wrapped', label: 'Wrapped', wrap: 'wrap', cell: (r) => r.name },
      { key: 'truncated', label: 'Truncated', truncate: true, cell: (r) => r.name },
    ];
    const el = await make('--lr-table-cell-white-space: nowrap', cols, '', '480px', longRows);
    expect(cs(el, '[part="cell"][data-col-key="name"]').whiteSpace).to.equal('nowrap');
    expect(cs(el, '[part="cell"][data-col-key="wrapped"]').whiteSpace, 'explicit wrap: wrap overrides table default').to.equal('normal');
    expect(cs(el, '[part="cell"][data-col-key="truncated"]').whiteSpace).to.equal('nowrap');

    el.style.setProperty('--lr-table-cell-white-space', 'pre-wrap');
    expect(cs(el, '[part="cell"][data-col-key="name"]').whiteSpace).to.equal('pre-wrap');
    expect(cs(el, '[part="cell"][data-col-key="truncated"]').whiteSpace, 'truncate still forces single-line nowrap').to.equal('nowrap');
  });

  it('does not leak --lr-table-numeric-font-family or numeric variant onto stacked [part="cell-label"] captions', async () => {
    const numericCols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      { key: 'score', label: 'Score', align: 'end', cell: (r) => String(r.score) },
    ];
    const el = await make('--lr-table-numeric-font-family: monospace; --lr-table-numeric-variant: lining-nums', numericCols, 'stack="always"', '320px');
    const scoreCell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-col-key="score"]')!;
    const scoreLabel = scoreCell.querySelector<HTMLElement>('[part="cell-label"]')!;
    const nameLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-col-key="name"] [part="cell-label"]')!;
    expect(getComputedStyle(scoreCell.querySelector('.numeric-value')!).fontFamily).to.equal('monospace');
    expect(getComputedStyle(scoreLabel).fontFamily, 'caption keeps body font instead of numeric monospace').to.equal(getComputedStyle(nameLabel).fontFamily);
    expect(getComputedStyle(scoreLabel).fontVariantNumeric, 'caption resets numeric variant').to.equal('normal');
  });

  it('gives stacked captions the font that is set on the table', async () => {
    const cols: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (r) => r.name },
      { key: 'score', label: 'Score', align: 'end', cell: (r) => String(r.score) },
    ];
    const el = await make('font-family: Georgia, serif; --lr-table-numeric-font-family: monospace', cols, 'stack="always"', '320px');
    const own = cs(el, '[part="cell"][data-col-key="name"]').fontFamily;
    expect(own).to.contain('Georgia');
    for (const key of ['name', 'score']) {
      expect(cs(el, `[part="cell"][data-col-key="${key}"] [part="cell-label"]`).fontFamily, key).to.equal(own);
    }
  });

  it('computes sticky column offsets after priority hiding in a single geometry pass', async () => {
    const stickyCols: TableColumn<Row>[] = [
      { key: 'low', label: 'Low Sticky Column', sticky: 'start', priority: 'low', width: '140px', cell: (r) => r.name },
      { key: 'keep', label: 'Always Sticky', sticky: 'start', width: '120px', cell: (r) => r.name },
      { key: 'wide', label: 'Wide Column', width: '400px', cell: (r) => r.name },
    ];
    const el = await make('', stickyCols, '', '300px');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.hasAttribute('data-hide-priority-low')).to.equal(true);
    const keepHeader = el.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="keep"]')!;
    expect(keepHeader.style.getPropertyValue('--lr-table-sticky-offset'), 'offset ignores priority-hidden earlier sticky column on first pass').to.equal('0px');
  });
});

it('keeps focus inside an end-aligned cell when the table starts and stops stacking', async () => {
  const el = await make('', [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => html`<button>${r.score}</button>` },
  ], 'stack="auto"', '900px');
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cell"][data-col-key="score"] button')!;
  button.focus();
  for (const [width, stacked] of [['320px', true], ['900px', false]] as const) {
    el.parentElement!.style.inlineSize = width;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-stacked') === stacked);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === button, width).to.equal(true);
  }
});
