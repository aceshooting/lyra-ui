import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

const catalog = dashboardCatalog();
const two = [{ label: 'Paris', data: [1, 2] }, { label: 'Rome', data: [2, 3] }];
const view = (root: LyraGenNode, revision = 0): LyraGenView => ({ version: '1', surfaceId: 'series-key', revision, catalog: { id: catalog.id, version: catalog.version }, root });
const board = (series: LyraGenNode['props'], lite: LyraGenNode['props']): LyraGenNode => ({ id: 'page', type: 'stack', children: [
  { id: 'series', type: 'series-chart', props: { label: 'Temperature', labels: ['Jan', 'Feb'], ...series } },
  { id: 'lite', type: 'chart', props: { label: 'Rain', labels: ['Jan', 'Feb'], ...lite } },
] });

describe('multi-dataset charts keep their legend', () => {
  it('shows the legend of a stored board that hides it, and honors the choice for a single dataset', async () => {
    const parent = await fixture<HTMLElement>(html`<section><lr-gen-view .catalog=${catalog} .document=${view(board({ datasets: two, withoutLegend: true }, { datasets: two }))}></lr-gen-view></section>`);
    const host = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => host.status === 'ready', 'View ready', { timeout: 5000 });
    const series = host.elementForNode('series') as HTMLElement & { withoutLegend: boolean };
    const lite = host.elementForNode('lite') as HTMLElement & { withLegend: boolean };
    expect(series.withoutLegend).to.equal(false);
    expect(lite.withLegend).to.equal(true);
    host.document = view(board({ datasets: two.slice(0, 1), withoutLegend: true }, { datasets: two.slice(0, 1) }), 1);
    await waitUntil(() => host.elementForNode('series') !== undefined && (host.elementForNode('series') as typeof series).withoutLegend === true, 'A single dataset may hide its legend');
    expect((host.elementForNode('lite') as typeof lite).withLegend).to.equal(false);
  });
});
