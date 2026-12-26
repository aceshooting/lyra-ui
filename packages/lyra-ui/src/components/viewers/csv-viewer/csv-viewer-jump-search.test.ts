import { fixture, html } from '@open-wc/testing';
import {
  describeTabularJumpAndSearchContract,
  type TabularControllerSeam,
} from '../../../../test/contracts/tabular-viewer-contracts.js';
import '../../lr-csv-viewer.js';
import type { LyraCsvViewer } from '../../lr-csv-viewer.js';

const FIELDS = Array.from({ length: 80 }, (_, index) => `H${index}`);
const WIDE = [
  FIELDS,
  ...Array.from({ length: 60 }, (_, row) => FIELDS.map((_field, col) => (row === 30 && col === 77 ? 'needle' : `r${row}c${col}`))),
];
const SMALL = [['name'], ['alpha'], ['beta'], ['alphabet']];

describeTabularJumpAndSearchContract<LyraCsvViewer>({
  tag: 'lr-csv-viewer',
  mountNarrowEmpty: () => fixture<LyraCsvViewer>(html`<lr-csv-viewer style="inline-size: 300px"></lr-csv-viewer>`),
  assignWide: (el) => { el.rows = WIDE; },
  mountWideCapped: () => fixture<LyraCsvViewer>(html`<lr-csv-viewer style="inline-size: 300px" max-height="300px" .rows=${WIDE}></lr-csv-viewer>`),
  mountSmall: () => fixture<LyraCsvViewer>(html`<lr-csv-viewer .rows=${SMALL}></lr-csv-viewer>`),
  mountSmallEn: () => fixture<LyraCsvViewer>(html`<lr-csv-viewer lang="en" .rows=${SMALL}></lr-csv-viewer>`),
  getController: (el) => (el as unknown as { table: TabularControllerSeam }).table,
  setDataSource: (el, source) => { el.dataSource = source; },
});
