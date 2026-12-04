import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import { exportViewData, exportableNodes, exportPrintableHtml } from '../../src/data-export.js';
import type { LyraGenView } from '../../src/types.js';

const catalog = dashboardCatalog();
const document = (): LyraGenView => ({ version: '1', surfaceId: 'x', revision: 1, catalog: { id: catalog.id, version: catalog.version }, root: { id: 'root', type: 'stack', children: [
  { id: 'title', type: 'heading', text: 'Board' },
  { id: 'live', type: 'bar-list', props: { label: 'Live', items: [{ label: 'old', value: 1 }] }, liveReads: { items: '/items' } },
  { id: 'hidden', type: 'bar-list', props: { label: 'Hidden', items: [{ label: 'h', value: 1 }] }, visible: { source: 'live', pointer: '/show', op: 'truthy' } },
  { id: 'script', type: 'text', text: '<script>alert(1)</script>' },
] } });

describe('exporting a live generated view', () => {
  it('exports and prints what the reader sees', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${{ items: [{ label: 'fresh', value: 7 }], show: false }} .document=${document()}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const result = exportViewData(element);
    expect(result.ok).to.equal(true);
    const tables = (result as unknown as { value: readonly { nodeId: string; rows: unknown[][] }[] }).value;
    expect(tables.map(table => table.nodeId)).to.deep.equal(['live']);
    expect(tables[0]!.rows).to.deep.equal([['fresh', 7]]);
    expect(exportableNodes(element).map(entry => entry.suggestedFilename)).to.deep.equal(['live.csv']);
    element.liveData = { items: [{ label: 'later', value: 9 }], show: true };
    await waitUntil(() => exportableNodes(element).length === 2);
    const printed = await exportPrintableHtml(element, { title: 'Board' });
    expect(printed.ok).to.equal(true);
    const page = (printed as { value: string }).value;
    expect(page).to.contain('later');
    expect(page).to.contain('<h2');
    expect(page).not.to.match(/<script>alert|onclick|https?:\/\//iu);
    expect(element.exportHeadings().label).to.equal('Label');
    element.strings = { genExportLabel: 'Libellé' };
    await element.updateComplete;
    expect(element.exportHeadings().label).to.equal('Libellé');
  });
});
