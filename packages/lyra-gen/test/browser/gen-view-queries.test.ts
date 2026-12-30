import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenErrorDetail, LyraGenQueryRequest, LyraGenWarningDetail } from '../../src/gen-view.class.js';
import type { JsonValue, LyraGenNode, LyraGenView } from '../../src/types.js';

class Total extends HTMLElement { value = 0; }
customElements.define('gen-query-total', Total);
class Picker extends HTMLElement { value = ''; label = ''; }
customElements.define('gen-query-picker', Picker);

const catalog = createCatalog({ id: 'queries', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  picker: { tag: 'gen-query-picker', properties: { value: { type: 'string', maxLength: 32 }, label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'change', property: 'value' } } },
  total: { tag: 'gen-query-total', properties: { value: { type: 'number', minimum: 0, maximum: 1e9 } } },
}, queries: { revenue: { params: { type: 'object', properties: { region: { type: 'string', enum: ['eu', 'us'] } }, required: ['region'], additionalProperties: false }, result: { type: 'object', properties: { total: { type: 'number', minimum: 0, maximum: 1e9 } }, required: ['total'], additionalProperties: false } } } });
const document: LyraGenView = { version: '1', catalog: { id: 'queries', version: '1' }, surfaceId: 'q', revision: 0, root: { id: 'root', type: 'stack', children: [
  { id: 'region', type: 'picker', props: { label: 'Region', value: 'eu' }, bindings: { value: '/region' } },
  { id: 'sum', type: 'total', props: { value: 0 }, dataQuery: { name: 'revenue', paramReads: { region: '/region' } }, liveReads: { value: '/total' } },
] } };
const deferred = <T>() => { let resolve!: (value: T) => void; let reject!: (reason: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

describe('generated view data queries', () => {
  it('runs a declared query from state, re-runs and aborts on parameter change, and keeps the last result on failure', async () => {
    const calls: { request: LyraGenQueryRequest; reply: ReturnType<typeof deferred<unknown>> }[] = [];
    const provider = (request: LyraGenQueryRequest): Promise<unknown> => { const reply = deferred<unknown>(); calls.push({ request, reply }); return reply.promise; };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .queryProvider=${provider} .document=${document}></lr-gen-view>`);
    await waitUntil(() => calls.length === 1, 'first query run');
    expect(calls[0]!.request.name).to.equal('revenue');
    expect(calls[0]!.request.params).to.deep.equal({ region: 'eu' });
    await waitUntil(() => element.status === 'ready');
    const sum = element.elementForNode('sum') as Total;
    expect(sum.part.contains('query-pending')).to.equal(true);
    calls[0]!.reply.resolve({ total: 120 });
    await waitUntil(() => sum.value === 120, 'first result shown');
    expect(sum.part.contains('query-pending')).to.equal(false);

    const picker = element.elementForNode('region') as Picker;
    picker.value = 'us';
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => calls.length === 2, 're-run on parameter change');
    expect(calls[1]!.request.params).to.deep.equal({ region: 'us' });
    picker.value = 'eu';
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => calls.length === 3, 'superseding run');
    expect(calls[1]!.request.signal.aborted).to.equal(true);
    calls[1]!.reply.resolve({ total: 999 });
    calls[2]!.reply.reject(new Error('Backend detail must stay private'));
    await waitUntil(() => sum.part.contains('query-failed'), 'failure is marked');
    expect(sum.value).to.equal(120);
    expect(element.shadowRoot!.textContent).not.to.contain('Backend detail');
  });

  it('shows props and asks nothing without a provider, and rejects invalid results', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${document}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    expect((element.elementForNode('sum') as Total).value).to.equal(0);
    let resolveResult!: (value: unknown) => void;
    element.queryProvider = () => new Promise(resolve => { resolveResult = resolve; });
    await waitUntil(() => resolveResult !== undefined);
    resolveResult({ total: -5 });
    await waitUntil(() => element.elementForNode('sum')!.part.contains('query-failed'));
    expect((element.elementForNode('sum') as Total).value).to.equal(0);
  });
});

describe('generated view queries shared by several nodes', () => {
  const total = (id: string, region?: string): LyraGenView['root'] => ({ id, type: 'total', props: { value: 0 }, dataQuery: { name: 'revenue', ...(region ? { params: { region } } : { paramReads: { region: '/region' } }) }, liveReads: { value: '/total' } });
  const page = (revision: number, ...children: LyraGenView['root'][]): LyraGenView => ({ ...document, revision, root: { id: 'root', type: 'stack', children: [document.root.children![0]!, ...children] } });
  type Call = { readonly request: LyraGenQueryRequest; readonly reply: ReturnType<typeof deferred<unknown>> };
  const host = async (view: LyraGenView): Promise<{ element: LyraGenViewElement; calls: Call[]; value: (id: string) => number }> => {
    const calls: Call[] = [];
    const provider = (request: LyraGenQueryRequest): Promise<unknown> => { const reply = deferred<unknown>(); calls.push({ request, reply }); return reply.promise; };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .queryProvider=${provider} .document=${view}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready' && calls.length > 0);
    return { element, calls, value: id => (element.elementForNode(id) as Total).value };
  };
  const choose = (element: LyraGenViewElement, region: string): void => { const picker = element.elementForNode('region') as Picker; picker.value = region; picker.dispatchEvent(new Event('change')); };

  it('asks once for the same query and parameters, and ends the call with its last user', async () => {
    const { element, calls, value } = await host(page(0, total('a'), total('b'), total('fixed', 'us')));
    expect(calls.map(call => [call.request.nodeId, call.request.params])).to.deep.equal([['a', { region: 'eu' }], ['fixed', { region: 'us' }]]);
    calls[0]!.reply.resolve({ total: 10 });
    await waitUntil(() => value('a') === 10 && value('b') === 10, 'one result reaches both');
    // Both move to the call that is already running for the other region, and keep their figure until it answers.
    choose(element, 'us');
    await waitUntil(() => element.elementForNode('a')!.part.contains('query-pending'));
    expect([calls.length, value('a'), value('b'), value('fixed')]).to.deep.equal([2, 10, 10, 0]);
    expect(calls[0]!.request.signal.aborted, 'nobody uses the first call any more').to.equal(true);
    element.document = page(1, total('a'), total('b'));
    await waitUntil(() => !element.elementForNode('fixed'));
    expect(calls[1]!.request.signal.aborted, 'two nodes still wait for the second').to.equal(false);
    calls[1]!.reply.resolve({ total: 20 });
    await waitUntil(() => value('a') === 20 && value('b') === 20);
    expect(calls.length).to.equal(2);
  });

  it('asks a failed query again for every node that shows it, once another node needs it', async () => {
    const { element, calls, value } = await host(page(0, total('fixed', 'us'), total('a')));
    const failed = (): boolean => element.elementForNode('fixed')!.part.contains('query-failed');
    calls[0]!.reply.reject(new Error('down'));
    await waitUntil(failed);
    expect(calls.length, 'a failure alone asks nothing').to.equal(2);
    choose(element, 'us');
    await waitUntil(() => calls.length === 3);
    calls[2]!.reply.resolve({ total: 30 });
    await waitUntil(() => value('a') === 30 && value('fixed') === 30 && !failed());
    expect(calls.length).to.equal(3);
  });
});

describe('generated view repeat', () => {
  const listDocument: LyraGenView = { version: '1', catalog: { id: 'queries', version: '1' }, surfaceId: 'list', revision: 0, root: { id: 'root', type: 'stack', children: [
    { id: 'list', type: 'stack', repeat: { items: '/hosts', key: '/name' }, children: [{ id: 'host', type: 'total', props: { value: 0 }, itemReads: { value: '/load' } }] },
  ] } };
  const limitText = (element: LyraGenViewElement): string | undefined => element.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
  const ids = (element: LyraGenViewElement): string[] => [...element.shadowRoot!.querySelectorAll<HTMLElement>('[data-gen-id^="host@"]')].map(node => node.dataset['genId']!);

  it('renders one keyed item per live array entry and keeps element identity across reorder and updates', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${{ hosts: [{ name: 'web-1', load: 40 }, { name: 'web 2', load: 70 }] }} .document=${listDocument}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    expect(ids(element)).to.deep.equal(['host@sweb-1', 'host@sweb_0000202']);
    const first = element.elementForNode('host@sweb-1') as Total;
    expect(first.value).to.equal(40);
    element.liveData = { hosts: [{ name: 'web 2', load: 75 }, { name: 'web-1', load: 45 }, { name: 'web-1', load: 99 }, { name: 'db-1', load: 'bad' }] };
    await waitUntil(() => ids(element).length === 3);
    expect(ids(element)).to.deep.equal(['host@sweb_0000202', 'host@sweb-1', 'host@sdb-1']);
    expect(element.elementForNode('host@sweb-1') === first).to.equal(true);
    expect(first.value).to.equal(45);
    expect((element.elementForNode('host@sdb-1') as Total).value).to.equal(0);
    element.liveData = {};
    await waitUntil(() => ids(element).length === 0);
  });

  it('keeps astral code-point repeat keys distinct from BMP + ASCII-digit keys', async () => {
    const astral = '\u{1f600}';
    const bmpDigit = '\u1f60' + '0';
    const astral2 = '\u{10000}';
    const bmpDigit2 = '\u1000' + '0';
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}
      .liveData=${{ hosts: [
        { name: astral, load: 11 },
        { name: bmpDigit, load: 22 },
        { name: astral2, load: 33 },
        { name: bmpDigit2, load: 44 },
      ] }} .document=${listDocument}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const rendered = ids(element);
    expect(rendered.length).to.equal(4);
    expect(new Set(rendered).size).to.equal(4);
    expect(rendered.map(id => (element.elementForNode(id) as Total).value)).to.deep.equal([11, 22, 33, 44]);
    const astralEl = element.elementForNode(rendered[0]!)!;
    const bmpEl = element.elementForNode(rendered[1]!)!;
    element.liveData = { hosts: [{ name: bmpDigit, load: 220 }] };
    await waitUntil(() => ids(element).length === 1);
    expect(element.elementForNode(ids(element)[0]!) === bmpEl).to.equal(true);
    expect(element.elementForNode(ids(element)[0]!) === astralEl).to.equal(false);
    expect((bmpEl as Total).value).to.equal(220);
  });

  it('shows as many items as the component limit leaves room for, and says so once', async () => {
    const hosts = (load: number) => ({ hosts: Array.from({ length: 30 }, (_, index) => ({ name: `h${index}`, load })) });
    const warnings: unknown[] = [];
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .limits=${{ maxComponents: 10 }} .liveData=${hosts(1)} .document=${listDocument}
      @lr-gen-error=${() => warnings.push('error')} @lr-gen-warning=${(event: CustomEvent<LyraGenWarningDetail>) => { const { isolated, diagnostics } = event.detail; warnings.push([isolated.length, ...diagnostics.map(item => [item.code, item.path, item.severity])]); }}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    // Ten components: the page, the list and eight of its thirty rows.
    expect(ids(element).length).to.equal(8);
    await waitUntil(() => limitText(element) === 'Only the first 8 items are shown.', 'the notice');
    element.liveData = hosts(2);
    await waitUntil(() => (element.elementForNode('host@sh7') as Total).value === 2);
    expect(warnings).to.deep.equal([[0, ['limit.components', '/root/children/0/repeat', 'warning']]]);
    // Showing and cancelling a partial preview must not re-emit limit.components for the same committed view.
    element.partial = { view: { ...listDocument, revision: 1 }, partialNodes: [], sequence: 1, receivedCodeUnits: 0 };
    await element.updateComplete;
    element.partial = undefined;
    await waitUntil(() => element.status === 'ready');
    expect(warnings).to.deep.equal([[0, ['limit.components', '/root/children/0/repeat', 'warning']]]);
    element.limits = undefined;
    await waitUntil(() => ids(element).length === 30);
    await waitUntil(() => limitText(element) === undefined, 'nothing is left out any more');
  });

  it('says when a list has more items than a repeat shows, unless the author asked for fewer', async () => {
    const hosts = (count: number) => ({ hosts: Array.from({ length: count }, (_, index) => ({ name: `h${index}`, load: 1 })) });
    const limited = { ...listDocument, root: { ...listDocument.root, children: [{ ...listDocument.root.children![0]!, repeat: { ...listDocument.root.children![0]!.repeat!, max: 5 } }] } };
    for (const [view, count, shown, text, maxComponents] of [
      [listDocument, 201, 200, 'Only the first 200 items are shown.'],
      [listDocument, 200, 200, undefined],
      [limited, 201, 5, undefined],
      [limited, 201, 5, undefined, 7],
      [limited, 201, 4, 'Only the first 4 items are shown.', 6],
    ] as const) {
      const warnings: string[] = [];
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${hosts(count)} .document=${view} .limits=${maxComponents ? { maxComponents } : undefined}
        @lr-gen-warning=${(event: CustomEvent<LyraGenWarningDetail>) => warnings.push(...event.detail.diagnostics.map(item => item.path))}></lr-gen-view>`);
      await waitUntil(() => element.status === 'ready' && limitText(element) === text);
      expect(ids(element).length).to.equal(shown);
      expect(warnings).to.deep.equal(text ? ['/root/children/0/repeat'] : []);
    }
  });

  it('reports a cut hidden list via lr-gen-warning without a visible limit note, and gives its room to the lists that are shown', async () => {
    const data = (open: boolean) => ({ open, hosts: Array.from({ length: 30 }, (_, index) => ({ name: `h${index}`, load: 1 })) });
    const repeated = (id: string, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type: 'stack', repeat: { items: '/hosts', key: '/name' }, children: [{ id: `${id}-host`, type: 'total', props: { value: 0 } }], ...extra });
    const open = { source: 'live', pointer: '/open', op: 'equals', value: true } as const;
    const rows = (element: LyraGenViewElement, id: string): Element[] => [...element.shadowRoot!.querySelectorAll(`[data-gen-id^="${id}-host@"]`)];
    for (const [name, first, expectedPath] of [
      ['a hidden list', repeated('first', { visible: open }), '/root/children/0/repeat'],
      ['a list in a hidden part', { id: 'part', type: 'stack', visible: open, children: [repeated('first')] }, '/root/children/0/children/0/repeat'],
    ] as const) {
      const warnings: string[] = [];
      const view = { ...listDocument, root: { ...listDocument.root, children: [first, repeated('second')] } };
      // One row of each list is counted already; the limit leaves room for 34 more.
      const maxComponents = (first.id === 'part' ? 6 : 5) + 34;
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${data(false)} .document=${view} .limits=${{ maxComponents }}
        @lr-gen-warning=${(event: CustomEvent<LyraGenWarningDetail>) => warnings.push(...event.detail.diagnostics.map(item => item.path))}></lr-gen-view>`);
      await waitUntil(() => element.status === 'ready');
      expect([rows(element, 'first').length, rows(element, 'second').length], name).to.deep.equal([6, 30]);
      expect([limitText(element), warnings], name).to.deep.equal([undefined, [expectedPath]]);
      const kept = rows(element, 'first')[0];
      element.liveData = data(true);
      await waitUntil(() => limitText(element) === 'Only the first 6 items are shown.', name);
      expect([rows(element, 'first').length, rows(element, 'second').length], name).to.deep.equal([30, 6]);
      expect(rows(element, 'first')[0] === kept, name).to.equal(true);
      element.liveData = data(false);
      await waitUntil(() => limitText(element) === undefined, name);
    }
  });

  it('says nothing about a list whose component still loads or failed to load', async () => {
    let finish!: (error?: Error) => void;
    const hosts = { hosts: Array.from({ length: 201 }, (_, index) => ({ name: `h${index}`, load: 1 })) };
    for (const error of [undefined, new Error('offline')]) {
      const slow = createCatalog({ id: 'queries', version: '1', components: {
        ...catalog.components,
        slow: { tag: 'section', properties: {}, children: true, load: () => new Promise<void>((resolve, reject) => { finish = failure => { if (failure) reject(failure); else resolve(); }; }) },
      } });
      const view = { ...listDocument, root: { ...listDocument.root, children: [{ ...listDocument.root.children![0]!, type: 'slow' }] } };
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${slow} .liveData=${hosts} .document=${view}></lr-gen-view>`);
      const placeholder = (part: string): boolean => element.shadowRoot!.querySelector(`[data-gen-id="list"][part="${part}"]`) !== null;
      await waitUntil(() => placeholder('loading'));
      expect(limitText(element), 'loading').to.equal(undefined);
      finish(error);
      if (error) {
        await waitUntil(() => placeholder('error'));
        expect(limitText(element), 'failed').to.equal(undefined);
      } else await waitUntil(() => limitText(element) === 'Only the first 200 items are shown.', 'loaded');
    }
  });

  const list = listDocument.root.children![0]!;
  type Reported = { readonly type: string; readonly detail: LyraGenErrorDetail | LyraGenWarningDetail };
  const seen = ({ type, detail: { diagnostics } }: Reported): unknown => ({ type, diagnostics: diagnostics.map(({ code, path, severity }) => ({ code, path, severity })) });
  const refused = (path: string): unknown => ({ type: 'lr-gen-warning', diagnostics: [{ code: 'live.refused', path, severity: 'warning' }] });

  it('reports a live list it cannot show once, until the list shows again or another document arrives', async () => {
    const details: Reported[] = [];
    const note = (event: CustomEvent<LyraGenErrorDetail | LyraGenWarningDetail>): void => { details.push({ type: event.type, detail: event.detail }); };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${listDocument} @lr-gen-error=${note} @lr-gen-warning=${note}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const publish = async (hosts: unknown): Promise<string[]> => { element.liveData = { hosts } as JsonValue; await element.updateComplete; return ids(element); };
    const row = { name: 'web-1', load: 40 };
    const cyclic: Record<string, unknown> = { ...row };
    cyclic['self'] = cyclic;
    const unusable: Readonly<Record<string, unknown>> = {
      'more items than a live value may hold': Array.from({ length: 10_001 }, (_, index) => ({ name: `h${index}` })),
      'a cycle': [cyclic],
      'an accessor': [Object.defineProperty({ ...row }, 'load', { enumerable: true, get: () => 40 })],
      'no list': { 'web-1': row },
    };
    expect(await publish(null)).to.deep.equal([]);
    expect(await publish(undefined)).to.deep.equal([]);
    expect(await publish([])).to.deep.equal([]);
    expect(details.length, 'a list the host has not published yet, and an empty one').to.equal(0);
    for (const [index, [reason, hosts]] of Object.entries(unusable).entries()) {
      expect(await publish([row]), reason).to.deep.equal(['host@sweb-1']);
      expect(await publish(hosts), reason).to.deep.equal([]);
      expect(await publish(hosts), reason).to.deep.equal([]);
      expect(details.length, reason).to.equal(index + 1);
      expect(element.status, reason).to.equal('ready');
    }
    element.document = { ...listDocument, revision: 1 };
    await element.whenSettled(1);
    expect(details.map(seen), 'the last one is reported again for another document').to.deep.equal(Array.from({ length: 5 }, () => refused('/root/children/0/repeat')));
  });

  it('reports nothing about a preview, also after it is cancelled, until it is committed', async () => {
    const live = { rows: [{ name: 'web-1', load: 40 }], load: 40, refused: 'web-1', pending: null };
    const listing = (items: string): LyraGenNode => ({ ...list, repeat: { items, key: '/name' } });
    const reading = (value: string): LyraGenNode => ({ id: 'list', type: 'total', props: { value: 0 }, liveReads: { value } });
    const page = (revision: number, node: LyraGenNode): LyraGenView => ({ ...listDocument, revision, root: { ...listDocument.root, children: [node] } });
    for (const [shown, node, previewed, reported, committed] of [
      ['a node without live data', { id: 'list', type: 'stack' }, listing('/refused'), 0, 1],
      ['a list that is not published yet', listing('/pending'), listing('/refused'), 0, 1],
      ['a list reported before', listing('/refused'), listing('/rows'), 1, 1],
      ['a property whose value is not published yet', reading('/pending'), reading('/refused'), 0, 1],
      ['a property reported before', reading('/refused'), reading('/load'), 1, 1],
    ] as const) {
      const details: Reported[] = [];
      const note = (event: CustomEvent<LyraGenErrorDetail | LyraGenWarningDetail>): void => { details.push({ type: event.type, detail: event.detail }); };
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${live} .document=${page(0, node)} @lr-gen-error=${note} @lr-gen-warning=${note}></lr-gen-view>`);
      await waitUntil(() => element.status === 'ready');
      expect(details.length, shown).to.equal(reported);
      const partial = { view: page(1, previewed), partialNodes: [], sequence: 1, receivedCodeUnits: 0 };
      const preview = async (): Promise<void> => { element.partial = partial; await element.updateComplete; expect(element.acceptedView, 'only the preview is shown').to.equal(undefined); };
      await preview();
      element.partial = undefined;
      await waitUntil(() => element.status === 'ready', 'The committed view is back');
      expect(details.length, `${shown}, after the preview`).to.equal(reported);
      await preview();
      element.document = partial.view;
      await element.whenSettled(1);
      expect(details.length, `${shown}, after the commit`).to.equal(committed);
    }
  });

  it('reports a query result that holds no list, and nothing while the query runs', async () => {
    const source = createCatalog({ ...catalog, queries: { hosts: { params: { type: 'object', properties: {}, additionalProperties: false } } } });
    const details: Reported[] = [];
    const note = (event: CustomEvent<LyraGenErrorDetail | LyraGenWarningDetail>): void => { details.push({ type: event.type, detail: event.detail }); };
    const reply = deferred<unknown>();
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${source} .queryProvider=${() => reply.promise} @lr-gen-error=${note} @lr-gen-warning=${note}
      .document=${{ ...listDocument, root: { ...listDocument.root, children: [{ ...list, dataQuery: { name: 'hosts' } }] } }}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready' && element.elementForNode('list')!.part.contains('query-pending'), 'The query runs');
    expect(details.length).to.equal(0);
    reply.resolve({ hosts: 'web-1' });
    await waitUntil(() => details.length > 0, 'The result is reported');
    expect(details.map(seen)).to.deep.equal([refused('/root/children/0/repeat')]);
    element.queryProvider = () => ({ hosts: [{ name: 'web-1', load: 40 }] });
    await waitUntil(() => ids(element).length === 1, 'The list shows');
    expect(details.length).to.equal(1);
  });

  it('keeps its items when a later query result is too long or unreadable, which fails the query', async () => {
    const cyclic: Record<string, unknown> = { name: 'web-2' };
    cyclic['self'] = cyclic;
    const results: Readonly<Record<string, unknown>> = { eu: [{ name: 'web-1', load: 40 }], long: Array.from({ length: 10_001 }, (_, index) => ({ name: `h${index}` })), cycle: [cyclic] };
    const source = createCatalog({ ...catalog, queries: { hosts: { params: { type: 'object', properties: { region: { type: 'string', maxLength: 8 } }, additionalProperties: false } } } });
    const root: LyraGenNode = { ...listDocument.root, children: [document.root.children![0]!, { ...list, dataQuery: { name: 'hosts', paramReads: { region: '/region' } } }] };
    const details: Reported[] = [];
    const note = (event: CustomEvent<LyraGenErrorDetail | LyraGenWarningDetail>): void => { details.push({ type: event.type, detail: event.detail }); };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${source} .document=${{ ...listDocument, root }} @lr-gen-error=${note} @lr-gen-warning=${note}
      .queryProvider=${({ params }: LyraGenQueryRequest) => ({ hosts: results[(params as { region: string }).region] })}></lr-gen-view>`);
    await waitUntil(() => ids(element).length === 1, 'The first result shows');
    const picker = element.elementForNode('region') as Picker;
    for (const [index, region] of ['long', 'cycle'].entries()) {
      picker.value = region;
      picker.dispatchEvent(new Event('change'));
      await waitUntil(() => details.length > index, `The query fails: ${region}`);
      await element.updateComplete;
      expect(ids(element), region).to.deep.equal(['host@sweb-1']);
    }
    expect(details.map(seen)).to.deep.equal(Array.from({ length: 2 }, () => ({ type: 'lr-gen-error', diagnostics: [{ code: 'query.failed', path: '', severity: 'error' }] })));
  });

  it('reports a state value that is no list, and rejects one above its limits', async () => {
    const source = createCatalog({ ...catalog, components: { ...catalog.components, tags: { ...catalog.components['picker']!, properties: { ...catalog.components['picker']!.properties,
      value: { anyOf: [{ type: 'array', items: { type: 'string', maxLength: 32 }, maxItems: 4 }, { type: 'string', maxLength: 32 }, { type: 'null' }] } } } } });
    const root: LyraGenNode = { id: 'root', type: 'stack', children: [
      { id: 'tags', type: 'tags', props: { label: 'Tags', value: ['a'] }, bindings: { value: '/tags' } },
      { id: 'list', type: 'stack', repeat: { from: 'state', items: '/tags', key: '' }, children: [{ id: 'host', type: 'picker', props: { label: 'Tag' }, itemReads: { value: '' } }] },
    ] };
    const details: Reported[] = [];
    const note = (event: CustomEvent<LyraGenErrorDetail | LyraGenWarningDetail>): void => { details.push({ type: event.type, detail: event.detail }); };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${source} .document=${{ ...listDocument, root }} @lr-gen-error=${note} @lr-gen-warning=${note}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const choose = async (value: unknown): Promise<string[]> => { const tags = element.elementForNode('tags')!; Reflect.set(tags, 'value', value); tags.dispatchEvent(new Event('change')); await element.updateComplete; return ids(element); };
    expect(ids(element)).to.deep.equal(['host@sa']);
    expect(await choose(null)).to.deep.equal([]);
    expect(details.length, 'nothing chosen').to.equal(0);
    expect(await choose('a')).to.deep.equal([]);
    expect(await choose('b')).to.deep.equal([]);
    expect(details.map(seen)).to.deep.equal([refused('/root/children/1/repeat')]);
    expect(await choose(['b'])).to.deep.equal(['host@sb']);
    expect(await choose(['a', 'b', 'c', 'd', 'e']), 'an edit its schema refuses').to.deep.equal(['host@sb']);
    element.bindingState = { tags: Array.from({ length: 2_001 }, () => 'a') };
    await element.updateComplete;
    expect(details.slice(1).map(({ type, detail }) => [type, detail.diagnostics[0]!.code])).to.deep.equal([['lr-gen-error', 'state.schema'], ['lr-gen-error', 'limit.array']]);
  });
});

describe('generated view conditions and computed values', () => {
  const exprCatalog = createCatalog({ id: 'expr', version: '1', components: {
    stack: { tag: 'div', properties: {}, children: true },
    picker: { tag: 'gen-query-picker', properties: { value: { type: 'string', maxLength: 32 }, label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'change', property: 'value' } } },
    label: { tag: 'gen-query-total', properties: { value: { type: 'string', maxLength: 64 }, disabled: { type: 'boolean' } } },
  } });
  const exprDocument: LyraGenView = { version: '1', catalog: { id: 'expr', version: '1' }, surfaceId: 'expr', revision: 0, root: { id: 'root', type: 'stack', children: [
    { id: 'mode', type: 'picker', props: { label: 'Mode', value: 'simple' }, bindings: { value: '/mode' } },
    { id: 'advanced', type: 'label', props: { value: 'Advanced settings' }, visible: { source: 'state', pointer: '/mode', op: 'equals', value: 'advanced' } },
    { id: 'submit', type: 'label', props: { value: 'Submit' }, checks: [{ source: 'live', pointer: '/quota/left', op: 'gt', value: 0 }] },
    { id: 'total', type: 'label', props: { value: '-' }, computes: { value: { fn: 'formatNumber', arg: { source: 'live', pointer: '/revenue' } } } },
  ] } };

  it('hides by state, disables by failing checks and formats computed values, keeping element identity', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view lang="en" .catalog=${exprCatalog} .liveData=${{ quota: { left: 0 }, revenue: 1234567.5 }} .document=${exprDocument}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const advanced = element.elementForNode('advanced')!;
    expect(advanced.hidden).to.equal(true);
    expect(Reflect.get(element.elementForNode('submit')!, 'disabled')).to.equal(true);
    expect((element.elementForNode('total') as Total).value).to.equal('1,234,567.5');
    const picker = element.elementForNode('mode') as Picker;
    picker.value = 'advanced';
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => !advanced.hidden, 'shown when the state matches');
    expect(element.elementForNode('advanced') === advanced).to.equal(true);
    element.liveData = { quota: { left: 3 }, revenue: 'not a number' };
    await waitUntil(() => Reflect.get(element.elementForNode('submit')!, 'disabled') !== true, 'enabled when checks pass');
    expect((element.elementForNode('total') as Total).value).to.equal('-');
  });

  it('sums, counts and multiplies every item of the longest live list', async () => {
    const compute = (fn: string): LyraGenNode => ({ id: fn, type: 'total', props: { value: 0 }, computes: { value: { fn, arg: { source: 'live', pointer: '/loads' } } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${{ loads: Array.from({ length: 10_000 }, (_, index) => index === 0 ? 5 : 1) }}
      .document=${{ ...document, root: { id: 'root', type: 'stack', children: ['sum', 'count', 'multiply'].map(compute) } }}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    expect(['sum', 'count', 'multiply'].map(id => (element.elementForNode(id) as Total).value)).to.deep.equal([10_004, 10_000, 5]);
  });
});

describe('generated what-if computations', () => {
  it('mixes a bound slider value with literals through multiply, percentOf and clamp', async () => {
    const whatIfCatalog = createCatalog({ id: 'what-if', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      picker: { tag: 'gen-query-picker', properties: { value: { type: 'number' }, label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'change', property: 'value' } } },
      total: { tag: 'gen-query-total', properties: { value: { type: 'number', minimum: -1e9, maximum: 1e9 } } },
    } });
    const compute = (id: string, fn: string, arg: unknown): unknown => ({ id, type: 'total', props: { value: -1 }, computes: { value: { fn, arg } } });
    const factor = { source: 'state', pointer: '/factor' };
    const document = { version: '1', catalog: { id: 'what-if', version: '1' }, surfaceId: 'what-if', revision: 0, root: { id: 'root', type: 'stack', children: [
      { id: 'factor', type: 'picker', props: { label: 'Growth factor', value: 2 }, bindings: { value: '/factor' } },
      compute('projected', 'multiply', [factor, { value: 1250 }]),
      compute('share', 'percentOf', [{ value: 50 }, factor]),
      compute('capped', 'clamp', [factor, { value: 0 }, { value: 3 }]),
    ] } } as LyraGenView;
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view lang="en" .catalog=${whatIfCatalog} .document=${document}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const value = (id: string): unknown => (element.elementForNode(id) as Total).value;
    expect([value('projected'), value('share'), value('capped')]).to.deep.equal([2500, 2500, 2]);
    const picker = element.elementForNode('factor') as unknown as { value: unknown } & HTMLElement;
    picker.value = 4;
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => value('projected') === 5000, 'recomputed from the edited state');
    expect([value('share'), value('capped')]).to.deep.equal([1250, 3]);
    // Division by zero fails the call, so the node keeps its own props instead of showing Infinity.
    picker.value = 0;
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => value('projected') === 0, 'recomputed at zero');
    expect([value('share'), value('capped')]).to.deep.equal([-1, 0]);
  });
});

describe('generated formatted what-if computations', () => {
  it('shows units × a literal price as compact currency that follows the bound value', async () => {
    const formattedCatalog = createCatalog({ id: 'what-if-format', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      picker: { tag: 'gen-query-picker', properties: { value: { type: 'number' }, label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'change', property: 'value' } } },
      stat: { tag: 'gen-query-total', properties: { value: { type: 'string', maxLength: 64 } } },
    } });
    const document = { version: '1', catalog: { id: 'what-if-format', version: '1' }, surfaceId: 'what-if-format', revision: 0, root: { id: 'root', type: 'stack', children: [
      { id: 'units', type: 'picker', props: { label: 'Units', value: 112000 }, bindings: { value: '/units' } },
      { id: 'revenue', type: 'stat', props: { value: '-' }, computes: { value: { fn: 'multiply', arg: [{ source: 'state', pointer: '/units' }, { value: 12.5 }], format: { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 } } } },
    ] } } as LyraGenView;
    const parent = await fixture<HTMLElement>(html`<section lang="en"><lr-gen-view .catalog=${formattedCatalog} .document=${document}></lr-gen-view></section>`);
    const element = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => element.status === 'ready');
    const value = (): unknown => (element.elementForNode('revenue') as Total).value;
    const compact = (amount: number, locale: string): string => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 }).format(amount);
    expect(value()).to.equal(compact(1400000, 'en'));
    expect(value()).to.equal('€1.4M');
    const picker = element.elementForNode('units') as unknown as { value: unknown } & HTMLElement;
    picker.value = 200000;
    picker.dispatchEvent(new Event('change'));
    await waitUntil(() => value() === compact(2500000, 'en'), 'reformatted from the edited state');
    parent.lang = 'de-DE';
    await waitUntil(() => value() === compact(2500000, 'de-DE'), 'reformatted in the new locale');
  });
});

describe('generated view per-node accessibility', () => {
  it('maps label, description, live and hidden onto the rendered element', async () => {
    const a11yCatalog = createCatalog({ id: 'a11y', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      figure: { tag: 'gen-query-picker', properties: { label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] } },
      note: { tag: 'p', properties: {}, text: true },
    } });
    const document: LyraGenView = { version: '1', catalog: { id: 'a11y', version: '1' }, surfaceId: 'a11y', revision: 0, root: { id: 'root', type: 'stack', children: [
      { id: 'chart', type: 'figure', a11y: { label: 'Revenue by month', description: 'Twelve monthly totals.' } },
      { id: 'status', type: 'note', text: 'Updated', a11y: { live: 'polite' } },
      { id: 'flourish', type: 'note', text: '★', a11y: { hidden: true } },
    ] } };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${a11yCatalog} .document=${document}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    const chart = element.elementForNode('chart') as Picker;
    expect(chart.label).to.equal('Revenue by month');
    expect(chart.getAttribute('aria-description')).to.equal('Twelve monthly totals.');
    expect(element.elementForNode('status')!.hasAttribute('aria-live')).to.equal(false);
    expect(element.elementForNode('flourish')!.getAttribute('aria-hidden')).to.equal('true');
    const sinkText = (): string => [...globalThis.document.querySelectorAll('[data-lr-live-region="polite"]')].map(node => node.textContent ?? '').join(' ');
    // Initial mount stays silent.
    expect(sinkText()).not.to.include('Updated');
    // Subsequent updates to a polite node announce through the light-DOM announcement sink.
    element.document = {
      ...document,
      revision: 1,
      root: {
        id: 'root', type: 'stack', children: [
          { id: 'chart', type: 'figure', a11y: { label: 'Revenue by month', description: 'Twelve monthly totals.' } },
          { id: 'status', type: 'note', text: 'Refreshed 12 items', a11y: { live: 'polite' } },
          { id: 'flourish', type: 'note', text: '★', a11y: { hidden: true } },
        ],
      },
    };
    await waitUntil(() => sinkText().includes('Refreshed 12 items'), 'polite live update announced in light-DOM sink');
    expect(element.elementForNode('status')!.hasAttribute('aria-live')).to.equal(false);
  });
});

describe('generated view streaming preview', () => {
  it('renders an inert preview without readiness, marks open nodes and keeps elements when the commit arrives', async () => {
    const previewCatalog = createCatalog({ id: 'preview', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      note: { tag: 'p', properties: {}, text: true },
    } });
    const finalView: LyraGenView = { version: '1', catalog: { id: 'preview', version: '1' }, surfaceId: 'stream', revision: 3, root: { id: 'root', type: 'stack', children: [{ id: 'a', type: 'note', text: 'First' }, { id: 'b', type: 'note', text: 'Second' }] } };
    const partialView: LyraGenView = { ...finalView, root: { id: 'root', type: 'stack', children: [{ id: 'a', type: 'note', text: 'First' }] } };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${previewCatalog}></lr-gen-view>`);
    let ready = 0;
    element.addEventListener('lr-gen-ready', () => ready++);
    element.partial = { view: partialView, partialNodes: ['root'], sequence: 1, receivedCodeUnits: 40 };
    await waitUntil(() => element.elementForNode('a') !== undefined || element.shadowRoot!.querySelector('[data-gen-id="a"]') !== null, 'preview renders');
    const root = element.shadowRoot!.querySelector<HTMLElement>('[data-gen-id="root"]')!;
    const first = element.shadowRoot!.querySelector<HTMLElement>('[data-gen-id="a"]')!;
    expect(root.part.contains('partial')).to.equal(true);
    expect(root.getAttribute('aria-busy')).to.equal('true');
    expect(element.shadowRoot!.querySelector<HTMLElement>('[part="surface"]')!.inert).to.equal(true);
    // wait-reason: no ready event may fire before the commit; nothing to poll for, so give it time to try.
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(ready).to.equal(0);
    element.document = finalView;
    await waitUntil(() => element.status === 'ready', 'commit becomes ready');
    expect(ready).to.equal(1);
    expect(element.elementForNode('a') === first).to.equal(true);
    expect(root.part.contains('partial')).to.equal(false);
    expect(root.hasAttribute('aria-busy')).to.equal(false);
    expect(element.shadowRoot!.querySelector<HTMLElement>('[part="surface"]')!.inert).to.equal(false);
    expect(element.elementForNode('b')?.textContent).to.equal('Second');
  });
});

describe('generated view queries of a replaced surface', () => {
  it('shows the own value of a new surface while its query runs and after it fails, not the result of the previous one', async () => {
    const replies: ReturnType<typeof deferred<unknown>>[] = [];
    const provider = (): Promise<unknown> => { const reply = deferred<unknown>(); replies.push(reply); return reply.promise; };
    const surface = (surfaceId: string, value: number): LyraGenView => ({ ...document, surfaceId, root: { id: 'sum', type: 'total', props: { value }, dataQuery: { name: 'revenue', params: { region: 'eu' } }, liveReads: { value: '/total' } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .queryProvider=${provider} .document=${surface('a', 1)}></lr-gen-view>`);
    const sum = (): Total => element.elementForNode('sum') as Total;
    await waitUntil(() => replies.length === 1);
    replies[0]!.resolve({ total: 120 });
    await waitUntil(() => sum().value === 120, 'first surface shows its result');
    element.document = surface('b', 7);
    await waitUntil(() => replies.length === 2 && element.status === 'ready' && sum().part.contains('query-pending'), 'second surface asks');
    expect(sum().value).to.equal(7);
    replies[1]!.reject(new Error('down'));
    await waitUntil(() => sum().part.contains('query-failed'), 'second query failed');
    expect(sum().value).to.equal(7);
  });
});
