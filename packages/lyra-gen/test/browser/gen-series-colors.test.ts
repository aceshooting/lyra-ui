import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

const catalog = dashboardCatalog();
const view = (root: LyraGenNode): LyraGenView => ({ version: '1', surfaceId: 'series-colors', revision: 0, catalog: { id: catalog.id, version: catalog.version }, root });
const board: LyraGenNode = { id: 'page', type: 'stack', children: [
  { id: 'series', type: 'series-chart', props: { label: 'Population', labels: ['Luxembourg and surrounding towns', 'B'], datasets: [{ label: 'Paris', data: [2100000, 3], variant: 'brand' }, { label: 'Rome', data: [2800000, 4], variant: 'danger' }], valueAxisGutter: 96, maxLabels: 1 } },
  { id: 'strip', type: 'tracker', props: { label: 'Uptime', categories: [{ id: 'up', variant: 'success', label: 'Up' }, { id: 'down', color: 'var(--lr-color-danger)', label: 'Down' }], items: [{ id: 'd1', categoryId: 'up', label: 'Nov 1' }, { id: 'd2', categoryId: 'down', label: 'Nov 2' }] } },
] };

describe('generated series colours and axis limits', () => {
  it('paints datasets and tracker categories with theme tokens and passes the axis config through', async () => {
    const parent = await fixture<HTMLElement>(html`<section><lr-gen-view .catalog=${catalog} .document=${view(board)}></lr-gen-view></section>`);
    const host = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => host.status === 'ready', 'View ready', { timeout: 5000 });
    type Chart = HTMLElement & { datasets: readonly { color?: string; variant?: string }[]; config?: { options?: { scales?: Record<string, { afterFit?: unknown }> } }; updateComplete: Promise<boolean> };
    const chart = host.elementForNode('series') as Chart;
    await chart.updateComplete;
    expect(chart.datasets.map(dataset => dataset.color)).to.deep.equal(['var(--lr-color-brand)', 'var(--lr-color-danger)']);
    expect(chart.datasets.some(dataset => 'variant' in dataset)).to.equal(false);
    expect(typeof chart.config?.options?.scales?.['y']?.afterFit).to.equal('function');
    await waitUntil(() => chart.shadowRoot?.querySelector('canvas') != null, 'Chart canvas rendered', { timeout: 8000 });
    const strip = host.elementForNode('strip') as HTMLElement & { categories: readonly { color: string; variant?: string }[] };
    expect(strip.categories.map(category => category.color)).to.deep.equal(['var(--lr-color-success)', 'var(--lr-color-danger)']);
    expect(strip.categories.some(category => 'variant' in category)).to.equal(false);
  });
});
