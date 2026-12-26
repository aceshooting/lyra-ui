import { fixture, html } from '@open-wc/testing';
import {
  describeTabularJumpAndSearchContract,
  type TabularControllerSeam,
} from '../../../../test/contracts/tabular-viewer-contracts.js';
import '../../lr-dataset-viewer.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';

const FIELDS = Array.from({ length: 80 }, (_, index) => `H${index}`);
const WIDE = {
  fields: FIELDS,
  rows: Array.from(
    { length: 60 },
    (_, row) => Object.fromEntries(FIELDS.map((field, col) => [field, row === 30 && col === 77 ? 'needle' : `r${row}c${col}`])),
  ),
};
const SMALL = { fields: ['name'], rows: [{ name: 'alpha' }, { name: 'beta' }, { name: 'alphabet' }] };

describeTabularJumpAndSearchContract<LyraDatasetViewer>({
  tag: 'lr-dataset-viewer',
  mountNarrowEmpty: () => fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size: 300px"></lr-dataset-viewer>`),
  assignWide: (el) => { el.table = WIDE; },
  mountWideCapped: () => fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size: 300px" max-height="300px" .table=${WIDE}></lr-dataset-viewer>`),
  mountSmall: () => fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${SMALL}></lr-dataset-viewer>`),
  mountSmallEn: () => fixture<LyraDatasetViewer>(html`<lr-dataset-viewer lang="en" .table=${SMALL}></lr-dataset-viewer>`),
  getController: (el) => (el as unknown as { tableController: TabularControllerSeam }).tableController,
  setDataSource: (el, source) => { el.dataSource = source; },
});
