import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-dataset-viewer.js';
// The locale switch resolves against the shipped French catalogs instead of warning about a fallback.
import '../../../translations/fr/viewers.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/data.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import type { LyraSourceSearchRequest, LyraTabularSource } from '../../../data-sources.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const TABLE = { fields: ['name'], rows: [{ name: 'alpha' }, { name: 'beta' }] };

describe('lr-dataset-viewer hardening', () => {
  it('retires a legacy table query when a data source takes over', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer lang="en" .table=${TABLE}></lr-dataset-viewer>`);
    await el.updateComplete;
    expect(await el.search('alpha')).to.equal(1);
    const requests: LyraSourceSearchRequest[] = [];
    const source: LyraTabularSource = {
      revision: 1, rowCount: 2, columnCount: 1,
      columnAt: () => ({ key: 'name', label: 'Name' }),
      cellAt: (row) => `cell ${row}`,
      search: async (request) => { requests.push(request); return { hits: [], total: 0, exhaustive: true }; },
    };
    el.dataSource = source;
    await el.updateComplete;
    el.lang = 'fr';
    await el.updateComplete;
    await aTimeout(50);
    expect(requests.map((request) => request.query)).to.deep.equal([]);
  });

  it('publishes a non-string query as an empty search', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${TABLE}></lr-dataset-viewer>`);
    await el.updateComplete;
    const changed = oneEvent(el, 'lr-search-change');
    expect(await el.search(42 as unknown as string)).to.equal(0);
    expect(((await changed) as CustomEvent<LyraSearchChangeDetail>).detail.query).to.equal('');
  });

  it('counts table cell bytes without encoding each cell', async () => {
    const original = TextEncoder.prototype.encode;
    let encodes = 0;
    TextEncoder.prototype.encode = function (this: TextEncoder, input?: string) { encodes++; return original.call(this, input); };
    try {
      await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${{
        fields: ['text'],
        rows: [{ text: 'a\u00e9' }, { text: '\u{1f600}' }],
      }}></lr-dataset-viewer>`);
    } finally {
      TextEncoder.prototype.encode = original;
    }
    expect(encodes).to.equal(0);
  });

  it('counts UTF-8 bytes exactly against max-bytes', async () => {
    // Header t (1) + a (1) + \u00e9 (2) + one astral emoji (4) = 8 bytes.
    const rows = [{ t: 'a\u00e9' }, { t: '\u{1f600}' }];
    const fits = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-bytes="8" .table=${{ fields: ['t'], rows }}></lr-dataset-viewer>`);
    await fits.updateComplete;
    expect(fits.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    const over = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-bytes="7" .table=${{ fields: ['t'], rows }}></lr-dataset-viewer>`);
    await over.updateComplete;
    expect(over.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  });

  it('ignores cell-range highlights whose anchor fields are not own valid data', async () => {
    const throwing = { kind: 'cell-range', get range(): string { throw new Error('hostile range'); } };
    const inherited = Object.create({ range: 'A2' }, { kind: { value: 'cell-range', enumerable: true } });
    const highlights = [
      { id: 'throwing', anchor: throwing },
      { id: 'inherited', anchor: inherited },
      { id: 'valid', anchor: { kind: 'cell-range', range: 'A3' } },
    ] as unknown as LyraHighlight[];
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${TABLE} .highlights=${highlights}></lr-dataset-viewer>`);
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(() => list.shadowRoot!.querySelector('[part~="cell-highlight"]') !== null, 'valid highlight never painted');
    const highlighted = [...list.shadowRoot!.querySelectorAll('[part~="cell-highlight"]')].map((node) => node.textContent?.trim());
    expect(highlighted.length).to.equal(1);
    expect(highlighted[0]).to.contain('beta');
  });
});
