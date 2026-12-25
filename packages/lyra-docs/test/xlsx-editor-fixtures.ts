import { everything, formula, number, row, workbook, zip } from './xlsx-fixtures.js';

const text = (name: string, value: string, attributes = ''): string => `<c r="${name}" t="inlineStr"${attributes}><is><t xml:space="preserve">${value}</t></is></c>`;
const style = (format: number, extra = ''): string => `<xf numFmtId="${format}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"${extra}/>`;

/** The styles of `editorWorkbook()`: 1 thousands, 2 date, 3 percent, 4 two decimals, 5 whole, 6 date and time, 7 euro, 8 scientific, 9 unlocked. */
const styles = [style(4), style(14), style(10), style(2), style(1), style(22), style(164), style(11),
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf>'];

/** Three visible sheets with every kind of cell that the editor shows in its own way, and one hidden sheet. */
export const editorWorkbook = (): Uint8Array => workbook({
  styles, formats: '<numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;EUR&quot;"/>',
  sheets: [{
    name: 'Data',
    before: '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" topLeftCell="B1" activePane="topRight" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="18" customWidth="1"/><col min="7" max="7" width="0" hidden="1" customWidth="1"/></cols>',
    rows: row(1, text('A1', 'Item') + text('B1', 'Amount') + text('C1', 'Day') + text('D1', 'Share')) +
      row(2, text('A2', 'Pears') + number('B2', '1234567.885', ' s="1"') + number('C2', 45292, ' s="2"') + number('D2', '0.12345', ' s="3"') + formula('E2', 'SUM(B2:B3)', 1234569, ' s="4"')) +
      row(3, text('A3', 'Plums') + number('B3', '1.005', ' s="4"') + number('C3', '45292.75', ' s="6"') + number('D3', '2.5', ' s="5"') + number('E3', '-0.5', ' s="5"')) +
      row(4, text('A4', 'hidden'), ' hidden="1"') +
      row(5, text('A5', 'two\nlines') + number('B5', '1234.5', ' s="7"') + number('C5', '0.000012345', ' s="8"') + number('D5', '0.1')) +
      row(9, text('A9', 'merged')),
    after: '<mergeCells count="1"><mergeCell ref="A9:C10"/></mergeCells>',
  }, { name: 'Totals', rows: row(1, formula('A1', 'Data!B3*2', '2.01') + text('B1', 'twice')) },
  { name: 'Hidden', state: 'hidden', rows: row(1, number('A1', 1)) },
  { name: 'Locked', rows: row(1, text('A1', 'fixed') + text('B1', 'free', ' s="9"')), after: '<sheetProtection sheet="1"/>' }],
});

/** 3,000 rows of 60 columns. */
export const largeWorkbook = (): Uint8Array => {
  const names = Array.from({ length: 60 }, (_, column) => (column < 26 ? '' : String.fromCharCode(64 + Math.floor(column / 26))) + String.fromCharCode(65 + column % 26));
  return workbook({ sheets: [{ name: 'Large', rows: Array.from({ length: 3000 }, (_, index) => row(index + 1, names.map((name, column) => number(`${name}${index + 1}`, index * 100 + column)).join(''))).join('') }] });
};

export const macroWorkbook = (): Uint8Array => zip(everything(true));
