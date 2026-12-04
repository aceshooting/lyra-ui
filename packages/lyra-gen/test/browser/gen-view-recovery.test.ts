import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

function catalogWith(prepare: (props: Readonly<Record<string, JsonValue>>) => void): LyraGenCatalog {
  return createCatalog({ id: 'recovery', version: '1', components: {
    group: { tag: 'div', properties: {}, children: true },
    item: { tag: 'p', properties: { title: { type: 'string' }, rows: { type: 'array', items: { type: 'array', items: { type: 'number' } } } }, prepareProperties: props => { prepare(props); return props; } },
  } });
}
function view(source: LyraGenCatalog, revision: number, children: LyraGenNode[]): LyraGenView {
  return { version: '1', surfaceId: 'recovery', revision, catalog: { id: source.id, version: source.version }, root: { id: 'root', type: 'group', children } };
}
const item = (id: string, title: string, rows: number[][] = [[1, 2], [3, 4]]): LyraGenNode => ({ id, type: 'item', props: { title, rows } });
const settled = async (element: LyraGenViewElement, status: string): Promise<void> => {
  await element.updateComplete;
  await waitUntil(() => element.status === status, `Generated view becomes ${status}`, { timeout: 5000 });
};

describe('generated view recovery and preparation caching', () => {
  it('recovers every node of a component type after a later revision prepares cleanly', async () => {
    const catalog = catalogWith(props => { if (props['title'] === 'bad') throw new Error('Adapter failure'); });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(catalog, 0, [item('a', 'good'), item('b', 'bad')])}></lr-gen-view>`);
    await settled(element, 'error');
    element.document = view(catalog, 1, [item('a', 'good'), item('b', 'fixed')]);
    await settled(element, 'ready');
    for (const id of ['a', 'b']) {
      const rendered = element.shadowRoot!.querySelector(`[data-gen-id="${id}"]`)!;
      expect(rendered.getAttribute('part')).not.to.equal('error');
      expect(rendered.getAttribute('data-gen-type')).to.equal('item');
    }
  });

  it('reports a render-time preparation failure under isolate as contained, not rejected', async () => {
    const catalog = catalogWith(props => { if (props['title'] === 'bad') throw new Error('Adapter failure'); });
    const details: { rejected: boolean; isolated: readonly string[] }[] = [];
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.addEventListener('lr-gen-error', event => details.push((event as unknown as CustomEvent<{ rejected: boolean; isolated: readonly string[] }>).detail));
    element.catalog = catalog;
    element.recovery = 'isolate';
    element.document = view(catalog, 0, [item('a', 'good'), item('b', 'bad')]);
    document.body.append(element);
    try {
      await settled(element, 'ready');
      expect(details.length).to.be.greaterThan(0);
      for (const detail of details) { expect(detail.rejected).to.equal(false); expect([...detail.isolated]).to.deep.equal(['b']); }
    } finally { element.remove(); }
  });

  it('contains a property preparation failure to its own node and names the node path', async () => {
    const catalog = catalogWith(props => { if (props['title'] === 'bad') throw new Error('Adapter failure'); });
    const errors: { code: string; path: string }[][] = [];
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.addEventListener('lr-gen-error', event => errors.push((event as unknown as CustomEvent<{ diagnostics: { code: string; path: string }[] }>).detail.diagnostics.map(({ code, path }) => ({ code, path }))));
    element.catalog = catalog;
    element.document = view(catalog, 0, [item('a', 'good'), item('b', 'bad'), item('c', 'good')]);
    await fixture(html`<div>${element}</div>`);
    await settled(element, 'error');
    const part = (id: string): string | null => element.shadowRoot!.querySelector(`[data-gen-id="${id}"]`)!.getAttribute('part');
    expect(part('a')).to.equal(null);
    expect(part('c')).to.equal(null);
    expect(part('b')).to.equal('error');
    expect(errors.flat()).to.deep.include({ code: 'component.properties', path: '/root/children/1/props' });
  });

  it('isolates only the failing node at render under recovery="isolate" and stays ready', async () => {
    const catalog = catalogWith(props => { if (props['title'] === 'bad') throw new Error('Adapter failure'); });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${catalog} .document=${view(catalog, 0, [item('a', 'good'), item('b', 'bad')])}></lr-gen-view>`);
    await settled(element, 'ready');
    expect(element.shadowRoot!.querySelector('[data-gen-id="a"]')!.getAttribute('data-gen-type')).to.equal('item');
    const isolated = element.shadowRoot!.querySelector('[data-gen-id="b"]')!;
    expect(isolated.getAttribute('part')).to.equal('isolated');
    expect(isolated.getAttribute('role')).to.equal('group');
  });

  it('recovers after a lowered limit is restored when a data failure preceded it', async () => {
    let fail = true;
    const catalog = catalogWith(() => { if (fail) throw new Error('Adapter failure'); });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(catalog, 0, [item('a', 'one')])}></lr-gen-view>`);
    await settled(element, 'error');
    fail = false;
    element.limits = { maxStringLength: 4096 };
    await settled(element, 'ready');
    expect(element.shadowRoot!.querySelector('[data-gen-id="a"]')?.getAttribute('part')).not.to.equal('error');
  });

  it('keeps module-load failures sticky across documents', async () => {
    const catalog = createCatalog({ id: 'recovery-load', version: '1', components: {
      group: { tag: 'div', properties: {}, children: true },
      item: { tag: 'p', properties: { title: { type: 'string' } }, load: async () => { throw new Error('Import failure'); } },
    } });
    const source = (revision: number): LyraGenView => view(catalog, revision, [{ id: 'a', type: 'item', props: { title: `r${revision}` } }]);
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${source(0)}></lr-gen-view>`);
    await settled(element, 'error');
    element.document = source(1);
    await element.updateComplete;
    await settled(element, 'error');
    expect(element.shadowRoot!.querySelector('[data-gen-id="a"]')?.getAttribute('part')).to.equal('error');
  });

  it('does not re-prepare on a state-only render and re-prepares when a nested value changes', async () => {
    let prepared = 0;
    const catalog = catalogWith(() => { prepared++; });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(catalog, 0, [item('a', 'one')])}></lr-gen-view>`);
    await settled(element, 'ready');
    const initial = prepared;
    expect(initial).to.be.greaterThan(0);
    element.requestUpdate();
    await element.updateComplete;
    expect(prepared).to.equal(initial);
    element.document = view(catalog, 1, [item('a', 'one')]);
    await settled(element, 'ready');
    expect(prepared).to.equal(initial);
    element.document = view(catalog, 2, [item('a', 'one', [[1, 2], [3, 5]])]);
    await settled(element, 'ready');
    expect(prepared).to.be.greaterThan(initial);
  });

  it('normalizes stored nodes with the legacy option, like validateView', async () => {
    const stored = createCatalog({ id: 'legacy-browser', version: '1', components: {
      group: { tag: 'div', properties: {}, children: true },
      note: { tag: 'p', properties: { title: { type: 'string' } }, legacy: node => { const { retired, ...rest } = (node['props'] ?? {}) as Record<string, JsonValue>; return retired === undefined ? undefined : { ...node, props: rest } as never; } },
    } });
    const document_: LyraGenView = { version: '1', surfaceId: 'legacy', revision: 0, catalog: { id: stored.id, version: stored.version }, root: { id: 'root', type: 'group', children: [{ id: 'n', type: 'note', props: { title: 'Kept', retired: true } }] } };
    const without = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${stored} .document=${document_} recovery="isolate"></lr-gen-view>`);
    await settled(without, 'ready');
    expect(without.legacy).to.equal(false);
    expect(without.shadowRoot!.querySelector('[data-gen-id="n"]')?.getAttribute('part')).to.equal('isolated');
    const strict = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${stored} .document=${document_}></lr-gen-view>`);
    await settled(strict, 'error');
    const normalized = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${stored} .document=${document_} legacy></lr-gen-view>`);
    await settled(normalized, 'ready');
    expect(normalized.legacy).to.equal(true);
    expect(normalized.hasAttribute('legacy')).to.equal(true);
    const note = normalized.shadowRoot!.querySelector('[data-gen-id="n"]')!;
    expect(note.getAttribute('part')).not.to.equal('isolated');
    expect(note.getAttribute('data-gen-type')).to.equal('note');
  });

  it('applies the normalize repairs under legacy: a stored multi-dataset chart keeps its legend', async () => {
    const dashboard = dashboardCatalog();
    const datasets = [{ label: 'Paris', data: [1, 2] }, { label: 'Rome', data: [2, 3] }];
    const stored: LyraGenView = { version: '1', surfaceId: 'legacy-legend', revision: 0, catalog: { id: dashboard.id, version: dashboard.version }, root: { id: 'page', type: 'stack', children: [{ id: 'series', type: 'series-chart', props: { label: 'Temperature', labels: ['Jan', 'Feb'], datasets, withoutLegend: true } }] } };
    for (const legacy of [false, true]) {
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${dashboard} .document=${stored} .legacy=${legacy}></lr-gen-view>`);
      await settled(element, 'ready');
      const chart = element.elementForNode('series') as HTMLElement & { withoutLegend: boolean };
      expect(chart.withoutLegend).to.equal(false);
    }
  });
});
