import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import type { LyraExportButton } from '../../utility/export-button/export-button.class.js';
import type { LyraWidget } from '../../layout/widget/widget.class.js';
import { workbookWriter } from './data-view-workbook.js';
import type { LyraDataView, LyraDataViewColumn } from './data-view.class.js';
import '../../lr-data-view.js';

const COLUMNS: readonly LyraDataViewColumn[] = [
  { id: 'region', label: 'Region' },
  { id: 'sales', label: 'Sales' },
];
const ROWS = Object.freeze([
  Object.freeze({ region: 'North', sales: 1200 }),
  Object.freeze({ region: 'South', sales: 800 }),
]);

describe('<lr-data-view> optional peer failure qualification', () => {
  afterEach(() => {
    workbookWriter.override(undefined);
  });

  it('fails closed with lr-export-error when the optional xlsx peer loader rejects', async () => {
    workbookWriter.override(() => Promise.reject(new Error('xlsx peer unavailable')));
    const el = await fixture<LyraDataView>(
      html`<lr-data-view label="Sales" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`,
    );
    await el.updateComplete;

    const widget = el.shadowRoot!.querySelector<LyraWidget>('[part~="base"]')!;
    const exportButton = widget.querySelector<LyraExportButton>('lr-export-button')!;
    await exportButton.updateComplete;

    const exportError = oneEvent(el, 'lr-export-error');
    await captureConsoleWarnings(async () => {
      exportButton.dispatchEvent(new CustomEvent('lr-export-request', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { format: 'xlsx' },
      }));
      const event = (await exportError) as CustomEvent<{ format: string; error: unknown }>;
      expect(event.detail.format).to.equal('xlsx');
    });

    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('span[slot="actions"]')?.textContent?.trim()).to.equal('Export failed');
    // The data table stays mounted and visible after the peer failure.
    expect(el.shadowRoot!.querySelector('lr-table') !== null).to.equal(true);
  });
});
