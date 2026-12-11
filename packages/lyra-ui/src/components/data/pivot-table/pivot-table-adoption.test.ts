import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraPivotTable, LyraPivotField, LyraPivotMeasure } from './pivot-table.class.js';
import '../../lr-pivot-table.js';

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
];
const data = [{ region: 'North', revenue: 10 }, { region: 'South', revenue: 40 }];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

describe('lr-pivot-table document adoption', () => {
  it('announces a vetoed builder change in the document it moved into', async () => {
    const el = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder label="Sales" .data=${data} .fields=${fields}
      .rows=${['region']} .measures=${[sum]}></lr-pivot-table>`);
    el.strings = { pivotTableChangeNotApplied: 'Moved table kept {field}' };
    el.addEventListener('lr-pivot-config-request', (event) => event.preventDefault());
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Pivot panel"></iframe>`);
    const destination = frame.contentDocument!;
    try {
      destination.body.append(destination.adoptNode(el));
      await el.updateComplete;
      const select = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
      select.value = 'avg';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      await waitUntil(() => Array.from(destination.querySelectorAll('[data-lr-live-region]'))
        .some((region) => region.textContent?.includes('Moved table kept Sum of Revenue')), 'veto announced in the new document');
      expect(el.measures[0]!.aggregation).to.equal('sum');
      expect(select.value).to.equal('sum');
      const local = Array.from(document.querySelectorAll('[data-lr-live-region]')).map((region) => region.textContent ?? '').join(' ');
      expect(local).to.not.include('Moved table kept');
    } finally {
      el.remove();
    }
  });
});
