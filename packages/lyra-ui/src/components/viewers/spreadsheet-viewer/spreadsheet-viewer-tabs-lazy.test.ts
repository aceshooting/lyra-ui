import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer.class.js';

describe('lr-spreadsheet-viewer lazy sheet tabs registration', () => {
  it('leaves tab tags unregistered for single-sheet workbooks and upgrades them for multi-sheet workbooks', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(
      html`<lr-spreadsheet-viewer
        .workbook=${{
          sheets: [
            {
              name: 'Summary',
              rows: [
                ['Name', 'Value'],
                ['Alpha', 1],
              ],
            },
          ],
        }}
      ></lr-spreadsheet-viewer>`,
    );
    await el.updateComplete;
    for (const tagName of ['lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} stays undefined for single-sheet workbook`).to.equal(undefined);
    }

    const loaded = oneEvent(el, 'lr-load');
    el.workbook = {
      sheets: [
        { name: 'Sheet 1', rows: [['A'], [1]] },
        { name: 'Sheet 2', rows: [['B'], [2]] },
      ],
    };
    await loaded;
    await el.updateComplete;

    for (const tagName of ['lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} upgrades for multi-sheet workbook`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
  });
});
