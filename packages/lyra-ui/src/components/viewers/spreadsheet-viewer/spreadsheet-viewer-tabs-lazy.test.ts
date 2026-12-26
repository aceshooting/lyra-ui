import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer.class.js';

describe('lr-spreadsheet-viewer lazy child registration', () => {
  it('defers virtual-list and sheet tabs until non-empty and multi-sheet workbooks render them', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(
      html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`,
    );
    await el.updateComplete;
    for (const tagName of ['lr-virtual-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} stays undefined when idle`).to.equal(undefined);
    }

    el.workbook = { sheets: [{ name: 'Empty', rows: [] }] };
    await el.updateComplete;
    for (const tagName of ['lr-virtual-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} stays undefined for empty sheet`).to.equal(undefined);
    }

    const singleLoaded = oneEvent(el, 'lr-load');
    el.workbook = {
      sheets: [
        {
          name: 'Summary',
          rows: [
            ['Name', 'Value'],
            ['Alpha', 1],
          ],
        },
      ],
    };
    await singleLoaded;
    await el.updateComplete;
    expect(customElements.get('lr-virtual-list'), 'lr-virtual-list upgrades once rows render').to.not.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-virtual-list')?.matches(':defined')).to.equal(true);
    for (const tagName of ['lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} stays undefined for single-sheet workbook`).to.equal(undefined);
    }

    const multiLoaded = oneEvent(el, 'lr-load');
    el.workbook = {
      sheets: [
        { name: 'Sheet 1', rows: [['A'], [1]] },
        { name: 'Sheet 2', rows: [['B'], [2]] },
      ],
    };
    await multiLoaded;
    await el.updateComplete;

    for (const tagName of ['lr-virtual-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} upgrades for multi-sheet workbook`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
  });
});
