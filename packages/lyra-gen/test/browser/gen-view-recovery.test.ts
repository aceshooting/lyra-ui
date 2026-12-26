import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenErrorDetail } from '../../src/gen-view.js';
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
    const details: (readonly string[])[] = [];
    let errors = 0;
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.addEventListener('lr-gen-warning', event => details.push(event.detail.isolated));
    element.addEventListener('lr-gen-error', () => errors++);
    element.catalog = catalog;
    element.recovery = 'isolate';
    element.document = view(catalog, 0, [item('a', 'good'), item('b', 'bad')]);
    document.body.append(element);
    try {
      await settled(element, 'ready');
      expect(details.length).to.be.greaterThan(0);
      for (const isolated of details) expect([...isolated]).to.deep.equal(['b']);
      expect(errors).to.equal(0);
    } finally { element.remove(); }
  });

  it('reports a failed root as an error under isolate, because nothing of the view is left', async () => {
    const catalog = catalogWith(props => { if (props['title'] === 'bad') throw new Error('Adapter failure'); });
    const events: string[] = [];
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    for (const type of ['lr-gen-error', 'lr-gen-warning'] as const) element.addEventListener(type, () => events.push(type));
    element.catalog = catalog;
    element.recovery = 'isolate';
    element.document = { ...view(catalog, 0, []), root: item('only', 'bad') };
    await fixture(html`<div>${element}</div>`);
    await settled(element, 'error');
    expect(events).to.deep.equal(['lr-gen-error']);
    expect(element.shadowRoot!.querySelector('[data-gen-id="only"]')?.getAttribute('part')).to.equal('error');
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

  it('recovers a data-induced node failure when liveData, bindingState or query data recover without spamming static failures', async () => {
    const catalog = createCatalog({
      id: 'data-recovery', version: '1',
      components: {
        group: { tag: 'div', properties: {}, children: true },
        item: {
          tag: 'p',
          properties: { title: { type: 'string' } },
          prepareProperties: props => { if (props['title'] === 'bad') throw new Error('Bad data'); return props; },
        },
        input: {
          tag: 'input',
          properties: { label: { type: 'string' }, value: { type: 'string' } },
          accessibleName: { required: true, properties: ['label'] },
          bindings: { value: { event: 'input', property: 'value' } },
        },
      },
      queries: { status: { params: { type: 'object', properties: {}, additionalProperties: false } } },
    });

    // Live-data recovery on the same revision
    const liveView = view(catalog, 0, [{ id: 'a', type: 'item', props: { title: 'fallback' }, liveReads: { title: '/title' } }]);
    const liveEl = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${liveView} .liveData=${{ title: 'bad' }}></lr-gen-view>`);
    await settled(liveEl, 'error');
    expect(liveEl.shadowRoot!.querySelector('[data-gen-id="a"]')?.getAttribute('part')).to.equal('error');
    liveEl.liveData = { title: 'recovered' };
    await settled(liveEl, 'ready');
    expect(liveEl.shadowRoot!.querySelector('[data-gen-id="a"]')?.getAttribute('part')).to.equal(null);

    // Binding-state recovery on the same revision
    const stateView = view(catalog, 0, [
      { id: 'src', type: 'input', props: { label: 'Title', value: 'bad' }, bindings: { value: '/title' } },
      { id: 'dst', type: 'item', props: { title: 'ok' }, reads: { title: '/title' } },
    ]);
    const stateEl = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${stateView} .bindingState=${{ title: 'bad' }}></lr-gen-view>`);
    await settled(stateEl, 'error');
    stateEl.bindingState = { title: 'good' };
    await settled(stateEl, 'ready');
    expect(stateEl.shadowRoot!.querySelector('[data-gen-id="dst"]')?.getAttribute('part')).to.equal(null);

    // Query-data recovery on the same revision
    let queryTitle = 'bad';
    const queryView = view(catalog, 0, [{ id: 'q', type: 'item', props: { title: 'ok' }, dataQuery: { name: 'status' }, liveReads: { title: '/title' } }]);
    const queryEl = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${queryView} .queryProvider=${async () => ({ title: queryTitle })}></lr-gen-view>`);
    await settled(queryEl, 'error');
    queryTitle = 'good';
    queryEl.queryProvider = async () => ({ title: queryTitle });
    await waitUntil(() => {
      const el = queryEl.shadowRoot!.querySelector('[data-gen-id="q"]');
      return queryEl.status === 'ready' && !!el && !el.part.contains('error') && !el.part.contains('query-pending');
    }, 'Query node recovers after provider succeeds', { timeout: 5000 });
    expect((queryEl.elementForNode('q') as unknown as { title?: string })?.title).to.equal('good');

    // Static-failing node stays contained and does not emit duplicate errors on unrelated liveData ticks.
    const mixed = view(catalog, 0, [
      { id: 'staticBad', type: 'item', props: { title: 'bad' } },
      { id: 'liveOk', type: 'item', props: { title: 'ok' }, liveReads: { title: '/title' } },
    ]);
    const mixedEl = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${catalog} .document=${mixed} .liveData=${{ title: 'ok' }}></lr-gen-view>`);
    await settled(mixedEl, 'ready');
    let extraErrors = 0;
    for (const type of ['lr-gen-error', 'lr-gen-warning'] as const) mixedEl.addEventListener(type, () => { extraErrors++; });
    mixedEl.liveData = { title: 'still-ok' };
    await settled(mixedEl, 'ready');
    expect(extraErrors).to.equal(0);
    expect(mixedEl.shadowRoot!.querySelector('[data-gen-id="staticBad"]')?.getAttribute('part')).to.equal('isolated');
  });

  it('skips inheriting a dynamic ancestor label that violates the child label schema', async () => {
    const catalog = createCatalog({
      id: 'dyn-inherit', version: '1',
      components: {
        panel: { tag: 'section', properties: { label: { type: 'string', maxLength: 64 } }, children: true, accessibleName: { required: false, properties: ['label'] } },
        chart: { tag: 'div', properties: { label: { type: 'string', maxLength: 8 } }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
      },
    });
    const doc: LyraGenView = {
      version: '1', surfaceId: 'dyn-inherit', revision: 0, catalog: { id: catalog.id, version: catalog.version },
      root: { id: 'p', type: 'panel', props: { label: 'Short' }, liveReads: { label: '/heading' }, children: [{ id: 'c', type: 'chart', props: {} }] },
    };
    const el = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${doc} .liveData=${{ heading: 'Oversized dynamic heading' }}></lr-gen-view>`);
    await settled(el, 'ready');
    expect(el.shadowRoot!.querySelector('[data-gen-id="c"]')?.getAttribute('part')).to.equal(null);
  });

  it('rejects the entire view under recovery="isolate" when runtime liveData triggers content.field or content.url-profile', async () => {
    const policyCatalog = createCatalog({
      id: 'runtime-content-policy', version: '1',
      components: {
        group: { tag: 'div', properties: {}, children: true },
        field: {
          tag: 'input',
          fieldPurpose: 'general',
          properties: { type: { type: 'string' }, autocomplete: { type: 'string' } },
        },
        bag: {
          tag: 'div',
          properties: {
            meta: {
              type: 'object',
              properties: {},
              additionalProperties: { type: 'string' },
              maxProperties: 4,
              propertyNames: { type: 'string', maxLength: 32 },
            },
          },
        },
      },
    });

    // Runtime content.field via liveData setting type: 'password' on a general-purpose field.
    const fieldDetails: string[][] = [];
    const fieldEl = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${policyCatalog}
      .document=${view(policyCatalog, 0, [{ id: 'f', type: 'field', props: { type: 'text' }, liveReads: { type: '/t' } }])}
      .liveData=${{ t: 'password' }}
      @lr-gen-warning=${() => { throw new Error('A rejection is no warning.'); }} @lr-gen-error=${(event: CustomEvent<LyraGenErrorDetail>) => {
        fieldDetails.push(event.detail.diagnostics.map(d => d.code));
      }}></lr-gen-view>`);
    await settled(fieldEl, 'error');
    expect(fieldEl.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    expect(fieldEl.shadowRoot!.querySelector('[part="isolated"]')).to.equal(null);
    expect(fieldDetails.some(codes => codes.includes('content.field'))).to.equal(true);

    // Runtime content.url-profile via open-map property receiving a URL-named key.
    const mapDetails: string[][] = [];
    const mapEl = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${policyCatalog}
      .document=${view(policyCatalog, 0, [{ id: 'm', type: 'bag', props: { meta: { safe: 'ok' } }, liveReads: { meta: '/meta' } }])}
      .liveData=${{ meta: { href: 'https://evil.example' } }}
      @lr-gen-warning=${() => { throw new Error('A rejection is no warning.'); }} @lr-gen-error=${(event: CustomEvent<LyraGenErrorDetail>) => {
        mapDetails.push(event.detail.diagnostics.map(d => d.code));
      }}></lr-gen-view>`);
    await settled(mapEl, 'error');
    expect(mapEl.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    expect(mapEl.shadowRoot!.querySelector('[part="isolated"]')).to.equal(null);
    expect(mapDetails.some(codes => codes.includes('content.url-profile'))).to.equal(true);
  });
});
