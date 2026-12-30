import { expect, fixtureSync, waitUntil } from '@open-wc/testing';
import { captureDevWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';
import '../all.js';
import { collectionTruncationWarningKey } from './collection-snapshot.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;
type Row = Record<string, unknown>;

const many = (count: number, entry: Row): Row[] => Array.from({ length: count }, (_, index) => ({ ...entry, id: String(index) }));
const same = (entry: Row): Row[] => Array.from({ length: 10_001 }, () => entry);
const ENTITY = { id: '1', name: 'Entity', type: 'team' };

/** Tag, cut property, entries, other properties, and the start of the notice. */
const collections: [string, string, unknown, Row, string][] = [
  ['lr-context-inspector', 'segments', same({ id: '1', kind: 'user', label: 'User', tokens: 1 }), {}, 'Context inspector'],
  ['lr-change-review', 'files', same({ id: '1', path: 'a.ts', hunks: [] }), {}, 'Review changes'],
  ['lr-tool-select-dialog', 'tools', same({ id: '1', name: 'Tool' }), { open: true }, 'Tools'],
  ['lr-policy-summary', 'decisions', same({ id: '1', category: 'privacy', label: 'Data', state: 'allow' }), {}, 'Policy decisions'],
  ['lr-commit-card', 'files', same({ path: 'a.ts', additions: 1, deletions: 0 }), { filesExpanded: true }, 'File'],
  ['lr-agent-eval-dashboard', 'runs', same({ id: '1', label: 'Run' }), {}, 'Evaluation runs'],
  ['lr-eval-result', 'runs', same({ id: '1', status: 'passed' }), {}, 'Evaluation runs'],
  ['lr-prompt-studio', 'versions', same({ id: '1', label: 'First', messages: [] }), {}, 'Versions'],
  ['lr-entity-dossier', 'neighbors', same({ id: '1', name: 'Next', type: 'team' }), { entity: ENTITY }, 'Relationships'],
  ['lr-community-card', 'members', same(ENTITY), { community: { id: '1', name: 'Group' } }, 'Entities'],
  ['lr-chunk-inspector', 'chunks', same({ id: '1', title: 'Chunk', text: 'Text', score: 0.5, sourceId: '1' }), {}, ''],
  ['lr-knowledge-base', 'sources', same({ id: '1', name: 'Source' }), {}, ''],
  ['lr-notification-list', 'items', same({ id: '1', title: 'Notice' }), {}, ''],
  ['lr-message-parts', 'parts', same({ id: '1', type: 'text', text: 'Text' }), { maxRenderedParts: 1 }, ''],
];

/** Tag, property, an input above the limit, how many are kept, other properties. */
const ownLimits: [string, string, unknown, string, Row][] = [
  ['lr-transfer-list', 'items', Array.from({ length: 10_001 }, (_, index) => ({ value: String(index), label: 'Item' })), '10,000', {}],
  ['lr-tree-select', 'nodes', many(10_001, { label: 'Node' }), '10,000', {}],
  ['lr-sequence-strip', 'items', many(10_001, { categoryId: 'a' }), '10,000', { categories: [{ id: 'a', label: 'First' }] }],
  ['lr-condition-builder', 'fields', Array.from({ length: 201 }, (_, index) => ({ name: String(index), type: 'string' })), '200', {}],
  ['lr-condition-builder', 'fields', [{ name: '1', type: 'enum', options: Array.from({ length: 501 }, (_, index) => ({ value: String(index), label: 'Option' })) }], '500', {}],
  ['lr-graph-query-builder', 'nodeTypeOptions', Array.from({ length: 501 }, (_, index) => ({ value: String(index), label: 'Type' })), '500', {}],
  ['lr-graph-query-builder', 'savedQueries', many(201, { name: 'Query', query: {} }), '200', {}],
];

const nested = Array.from({ length: 34 }).reduceRight<Row>((child, _, level) =>
  ({ id: String(level), label: 'Node', ...(child['id'] ? { children: [child] } : {}) }), {});
/** Input whose entries are partly invalid or repeated, and what the notice says. */
const mixed: [string, string, string, unknown, string[]][] = [
  ['lr-transfer-list', 'items', 'an invalid entry and as many as fit', [null, ...Array.from({ length: 10_000 }, (_, index) => ({ value: String(index), label: 'Item' }))], []],
  ['lr-tree-select', 'nodes', 'a repeated node and as many as fit', [{ id: '0', label: 'Node' }, ...many(10_000, { label: 'Node' })], []],
  ['lr-transfer-list', 'items', 'more repeated entries than it looks at', Array.from({ length: 20_001 }, () => ({ value: '1', label: 'Item' })), ['Only the first 1 items are shown.']],
  ['lr-tree-select', 'nodes', 'more levels than it keeps', [nested], ['Only the first 33 items are shown.']],
  ['lr-sequence-strip', 'items', 'repeated entries', same({ id: '1', categoryId: 'a' }), ['Only the first 1 items are shown.']],
  ['lr-sequence-strip', 'items', 'entries without an id', same({ categoryId: 'a' }), ['Only the first 10,000 items are shown.']],
  ['lr-condition-builder', 'fields', 'repeated fields', Array.from({ length: 201 }, () => ({ name: '1', type: 'string' })), ['Only the first 1 items are shown.']],
  ['lr-graph-query-builder', 'nodeTypeOptions', 'repeated options', Array.from({ length: 501 }, () => ({ value: '1', label: 'Type' })), ['Only the first 1 items are shown.']],
  ['lr-graph-query-builder', 'savedQueries', 'entries without an id, as it never read those behind the limit', Array.from({ length: 201 }, () => ({ name: 'Query', query: {} })), ['Only the first 200 items are shown.']],
  ['lr-neighbor-list', 'rows', 'repeated rows', same({ relation: 'next', direction: 'out', node: ENTITY }), ['Showing 1 of 10,001 graph items.']],
];
/** Components that show their empty state when the only entry is too large to keep. */
const emptied = ['lr-context-inspector', 'lr-policy-summary', 'lr-commit-card', 'lr-eval-result', 'lr-prompt-studio', 'lr-chunk-inspector', 'lr-notification-list'];

async function notices(tag: string, properties: Row, part = 'limit'): Promise<string[]> {
  for (const property of Object.keys(properties)) expectDevWarning(collectionTruncationWarningKey(tag, property));
  const el = Object.assign(document.createElement(tag), { lang: 'en-US', ...properties }) as unknown as Host;
  fixtureSync('<div></div>').append(el);
  await el.updateComplete;
  await el.updateComplete;
  return [...el.shadowRoot!.querySelectorAll(`[part="${part}"]`)].map((note) => note.textContent!.trim());
}

describe('notices about cut input', () => {
  it('lr-condition-builder reports only options the field can offer', async () => {
    const options = Array.from({ length: 501 }, (_, index) => ({ value: String(index) }));
    const field = { name: 'city', type: 'string', options };
    const show = (entry: Row) => notices('lr-condition-builder', { fields: [entry] });
    expect(await show({ ...field, operators: ['in'] })).to.deep.equal(['Only the first 500 items are shown.']);
    expect(await show({ ...field, type: 'enum', options: options.map(() => ({ value: '' })) })).to.deep.equal(['Only the first 500 items are shown.']);
    expect(await show(field)).to.deep.equal([]);
  });

  const condition = { id: 'one', field: 'city', operator: 'eq', value: 'A' };
  const group = { id: 'one', combinator: 'and', conditions: [] };
  const fields = [{ name: 'city', type: 'string', operators: ['eq', 'in'] }];
  for (const [property, entry, cap] of [['conditions', condition, 2], ['groups', group, 50]] as const) {
    it(`lr-condition-builder reports a cut after blank ids in ${property}`, async () => {
      const entries = [...Array.from({ length: cap - 1 }, () => ({ ...entry, id: '' })), entry];
      const show = (rows: Row[]) => notices('lr-condition-builder', {
        fields, maxDepth: 1, maxConditions: 2, value: { combinator: 'and', conditions: [], [property]: rows },
      });
      expect(await show(entries)).to.deep.equal([]);
      expect(await show([...entries, { ...entry, id: 'two' }])).to.deep.equal(['Only the first 1 items are shown.']);
      const unusable = Array.from({ length: cap }, () => ({ ...entry, id: '' }));
      expect(await show(unusable)).to.deep.equal([]);
      expect(await show([...unusable, entry])).to.deep.equal([`Only the first ${cap} items are shown.`]);
    });
  }

  it('lr-condition-builder tells when a multi-value condition was cut', async () => {
    const show = (size: number, entry?: null) => notices('lr-condition-builder', {
      fields, value: { combinator: 'and', conditions: [
        { ...condition, operator: 'in', value: Array.from({ length: size }, (_, index) => entry === undefined ? String(index) : entry) },
      ] },
    });
    expect(await show(500)).to.deep.equal([]);
    expect(await show(501)).to.deep.equal(['Only the first 500 items are shown.']);
    expect(await show(501, null)).to.deep.equal(['Only the first 500 items are shown.']);
  });

  for (const property of ['nodeTypes', 'relationshipTypes']) {
    it(`lr-graph-query-builder reports the retained ${property} after duplicates`, async () => {
      const show = (types: string[]) => notices('lr-graph-query-builder', { value: { [property]: types } });
      const types = Array.from({ length: 500 }, () => 'first');
      expect(await show(types)).to.deep.equal([]);
      expect(await show([...types, 'last'])).to.deep.equal(['Only the first 1 items are shown.']);
    });
  }

  it('lr-sequence-strip reports categories omitted before computing the legend', async () => {
    const items = [{ id: 'one', categoryId: 'last' }];
    const categories = same({ id: 'first', label: 'First' });
    categories[10_000] = { id: 'last', label: 'Last' };
    expect(await notices('lr-sequence-strip', { items, categories: categories.slice(1) })).to.deep.equal([]);
    expect(await notices('lr-sequence-strip', { items, categories })).to.deep.equal(['Only the first 1 items are shown.']);
  });

  for (const [tag, type, property, entry] of [
    ['lr-lite-chart', 'pie', 'annotations', { axis: 'y', value: 1 }],
    ['lr-lite-chart', 'doughnut', 'categoryBands', { start: 0, end: 0, label: 'Range' }],
    ['lr-lite-chart', 'scatter', 'missingCategories', 'A'],
    ['lr-chart', 'bar', 'datumKeys', 'A'],
  ] as const) {
    it(`${tag} ignores the ${property} limit for ${type}`, async () => {
      expectDevWarning(collectionTruncationWarningKey(tag, property));
      const el = Object.assign(document.createElement(tag), {
        type, lang: 'en-US', labels: ['A'], datasets: [{ label: 'First', data: [1] }],
        [property]: Array.from({ length: 10_001 }, () => entry),
      }) as unknown as Host;
      fixtureSync('<div></div>').append(el);
      await el.updateComplete;
      if (tag === 'lr-chart') await waitUntil(() => el.shadowRoot!.querySelector('canvas'), 'chart canvas');
      expect((el[property] as unknown[]).length).to.be.below(10_001);
      expect(el.shadowRoot!.textContent).not.to.contain('an input limit was reached');
    });
  }

  const runs = [{ id: 'one', label: 'Run', status: 'passed', metrics: { score: 1 } }];
  const metric = { id: 'score', label: 'Score', value: 1, category: 'quality' };
  const type = { id: 'team', label: 'Team' };
  const rows = [{ relation: 'next', direction: 'out', node: ENTITY }];
  const provenance = { entities: [ENTITY], relationships: [], communities: [], chunks: [] };
  const metadata: [string, string, unknown, Row, string?][] = [
    ['lr-prompt-studio', 'messages', { id: 'one', role: 'user', content: 'Hello' }, {}],
    ['lr-agent-eval-dashboard', 'metrics', metric, { runs }],
    ['lr-rag-eval-dashboard', 'metrics', metric, { runs }, 'input-limit'],
    ['lr-eval-result', 'columns', { key: 'label', label: 'Run', cell: () => 'Run' }, { runs }],
    ['lr-eval-result', 'rubricKeys', { key: 'notes', type: 'comment', label: 'Notes' }, { runs, selectedRunId: 'one' }],
    ['lr-context-inspector', 'exportFormats', 'json', { segments: [{ id: 'one', kind: 'user', label: 'User', tokens: 1 }] }],
    ['lr-tool-select-dialog', 'selectedToolIds', 'one', { tools: [{ id: 'one', name: 'Tool' }], open: true, useDefaults: false }],
    ['lr-activity-feed', 'expandedEntryIds', 'one', { entries: [{ id: 'one', text: 'Task', detail: 'Details' }] }],
    ['lr-chunk-inspector', 'expandedChunkIds', 'one', { chunks: [{ id: 'one', title: 'Chunk', text: 'Text', score: 0.5, sourceId: 'one' }] }],
    ['lr-entity-dossier', 'types', type, { entity: ENTITY }],
    ['lr-neighbor-list', 'types', type, { rows }],
    ['lr-provenance-panel', 'types', type, { provenance }],
    ['lr-agent-workspace', 'metrics', { id: 'cost', label: 'Cost', value: '1' }, { run: { id: 'one', status: { kind: 'done' }, steps: [] } }, 'input-limit'],
    ['lr-agent-workspace', 'selectedRetrievalChunkIds', 'one', { retrievalLoading: true }, 'input-limit'],
  ];
  for (const [tag, property, entry, others, part] of metadata) {
    it(`${tag} distinguishes the input cap on ${property} from repeated entries`, async () => {
      expect(await notices(tag, { ...others, [property]: [entry, entry] }, part)).to.deep.equal([]);
      const input = Array.from({ length: 10_001 }, () => entry);
      const shown = await notices(tag, { ...others, [property]: input }, part);
      expect(shown.join()).to.contain('10,001');
    });
  }

  const unary = [{ name: 'city', type: 'enum', operators: ['isEmpty'], options: Array.from({ length: 501 }, (_, index) => ({ value: String(index) })) }];
  for (const [tag, property, input, others, part] of [
    ['lr-activity-feed', 'expandedEntryIds', same({}).map(() => 'one'), { entries: [{ id: 'one', text: 'Task' }] }],
    ['lr-chunk-inspector', 'expandedChunkIds', same({}).map(() => 'one'), { size: 's', chunks: [{ id: 'one', title: 'Chunk', text: 'Text', score: 0.5, sourceId: 'one' }] }],
    ['lr-sequence-strip', 'categories', same({ id: 'a', label: 'First' }), {}],
    ['lr-condition-builder', 'fields', unary, {}],
    ['lr-agent-workspace', 'metrics', same({ id: 'cost', label: 'Cost', value: '1' }), {}, 'input-limit'],
    ['lr-agent-workspace', 'selectedRetrievalChunkIds', same({}).map(() => 'one'), {}, 'input-limit'],
  ] as [string, string, unknown, Row, string?][]) {
    it(`${tag} shows no notice about ${property} while nothing uses them`, async () => {
      expect(await notices(tag, { ...others, [property]: input }, part)).to.deep.equal([]);
    });
  }

  it('lr-sequence-strip names the limit when no category within it can be used', async () => {
    expect(await notices('lr-sequence-strip', { withLegend: true, categories: same({ id: '' }) })).to.deep.equal(['Only the first 10,000 items are shown.']);
  });

  const widget = { id: 'score', type: 'stat', props: { value: { $bind: '/score' } } };
  const count = 'only the first 10,000 of 10,001 entries are retained.';
  for (const [tag, sentence, properties, part] of [
    ['lr-sequence-strip', 'Only the first 10,000 items are shown.', {
      items: many(10_001, { categoryId: '0' }), categories: many(10_001, { label: 'First' }),
    }],
    ['lr-condition-builder', 'Only the first 500 items are shown.', {
      fields: [{ name: 'city', type: 'enum', options: unary[0]!.options }],
      value: { combinator: 'and', conditions: [{ ...condition, operator: 'in', value: unary[0]!.options.map(({ value }) => value) }] },
    }],
    ['lr-message-parts', `Message content: ${count}`, {
      parts: many(10_001, { type: 'data', widget }), widgetBindingState: same({}).map((_, index) => index), maxRenderedParts: 1,
    }],
    ['lr-agent-workspace', 'Retrieved context: only 10,000 of 10,001 entries are retained.', {
      retrievalChunks: many(10_001, { title: 'Chunk', text: 'Text' }), selectedRetrievalChunkIds: same({}).map((_, index) => String(index)),
    }, 'input-limit'],
  ] as [string, string, Row, string?][]) {
    it(`${tag} shows the same sentence about two properties once`, async () => {
      expect(await notices(tag, properties, part)).to.deep.equal([sentence]);
    });
  }

  it('lr-prompt-studio reports a variable omitted beyond the input cap', async () => {
    const messages = [{ id: 'one', role: 'user', content: '{{city}}' }];
    const variables = [...Array.from({ length: 10_000 }, () => null), { name: 'city', value: 'Brussels' }];
    expect(await notices('lr-prompt-studio', { messages, variables: variables.slice(1) })).to.deep.equal([]);
    expect((await notices('lr-prompt-studio', { messages, variables })).join()).to.contain('10,001');
  });

  it('lr-entity-dossier reports an oversized breakdown that prevents retaining confidence', async () => {
    const confidence = { label: 'Score', value: '1', rows: same({ label: 'Signal', value: '1' }) };
    expect((await notices('lr-entity-dossier', { entity: ENTITY, confidence })).join()).to.contain('0 of 3');
  });

  for (const [tag, property, valid, others] of [
    ['lr-context-inspector', 'segments', { id: 'one', kind: 'user', label: 'User', tokens: 1 }, {}],
    ['lr-graph', 'nodes', { id: 'one', label: 'One' }, {}],
    ['lr-embedding-explorer', 'points', { id: 'one', x: 1, y: 1 }, {}],
    ['lr-box-plot', 'datasets', { label: 'One', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }, { labels: ['A'] }],
    ['lr-lite-chart', 'datasets', { label: 'One', data: [1] }, { labels: ['A'] }],
    ['lr-lite-chart', 'datasets', { label: 'One', data: new Float64Array([1]) }, { labels: ['A'] }],
    ['lr-lite-chart', 'labels', 'A', { datasets: [{ label: 'One', data: [1, 2] }] }],
    ['lr-log-viewer', 'entries', { message: 'One' }, {}],
    ['lr-key-value-input', 'entries', { key: 'one', value: '1' }, {}],
  ] as [string, string, unknown, Row][]) {
    it(`${tag} warns the developer, not the user, about ${property} it cannot copy`, async () => {
      const rejected = property === 'labels' ? new WeakMap() : { id: 'two', label: 'Two', data: [1], extra: new WeakMap() };
      let shown: string[] = [];
      const warnings = await captureDevWarnings(async () => {
        const el = Object.assign(document.createElement(tag), { lang: 'en-US', ...others, [property]: [valid, rejected] }) as unknown as Host;
        fixtureSync('<div></div>').append(el);
        await el.updateComplete;
        await el.updateComplete;
        shown = [...el.shadowRoot!.querySelectorAll('[part="limit"], [part="data-truncation"]')].map((note) => note.textContent!.trim());
      }, [collectionTruncationWarningKey(tag, property)]);
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.include(`<${tag}>: '${property}' left out 1 of 2 entries`);
      expect(shown).to.deep.equal([]);
    });
  }

  it('lr-log-viewer warns the developer about an appended entry it cannot copy', async () => {
    const el = document.createElement('lr-log-viewer') as unknown as Host & { append(entry: unknown): void };
    const warnings = await captureDevWarnings(() => el.append([{ message: 'One' }, { message: 'Two', extra: new WeakMap() }]), [
      collectionTruncationWarningKey('lr-log-viewer', 'entries'),
    ]);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include("<lr-log-viewer>: 'entries' left out 1 of 2 entries");
  });

  for (const [tag, property, input, others, name] of collections) {
    it(`${tag} tells when ${property} was cut`, async () => {
      const shown = await notices(tag, { ...others, [property]: input });
      expect(shown.filter((text) => text.startsWith(name) && /: only the first [\d,]+ of 10,001 entries are retained\.$/.test(text)), shown.join()).to.have.length(1);
      expect(await notices(tag, { ...others, [property]: (input as Row[]).slice(0, 1) })).to.deep.equal([]);
    });
  }

  for (const [tag, property, input, others] of collections.filter(([tag]) => emptied.includes(tag))) {
    it(`${tag} tells when nothing of ${property} was kept`, async () => {
      const entry = { ...(input as Row[])[0], metadata: Array.from({ length: 10_001 }, () => 0) };
      expect((await notices(tag, { ...others, [property]: [entry] })).join()).to.match(/: only the first 0 of 1 entries are retained\.$/);
    });
  }

  for (const [tag, property, what, input, expected] of mixed) {
    it(`${tag} counts what it keeps of ${property} with ${what}`, async () => {
      expect(await notices(tag, { [property]: input })).to.deep.equal(expected);
    });
  }

  it('lr-sequence-strip judges its items when they are set', async () => {
    const el = document.createElement('lr-sequence-strip') as unknown as Host;
    fixtureSync('<div></div>').append(el);
    const shown = (): number => el.shadowRoot!.querySelectorAll('[part="limit"]').length;
    for (const [set, later, expected] of [[1, 10_001, 0], [10_001, 1, 1]] as const) {
      const items = many(set, { categoryId: 'a' });
      el['items'] = items;
      await el.updateComplete;
      items.length = later;
      el['selectedIndex'] = expected;
      await el.updateComplete;
      expect(shown(), `${set} items`).to.equal(expected);
    }
    const { proxy, revoke } = Proxy.revocable(many(1, { categoryId: 'a' }), {});
    el['items'] = proxy;
    revoke();
    await el.updateComplete;
    expect(shown(), 'items that cannot be read again').to.equal(0);
  });

  it('lr-provenance-panel tells when provenance was cut', async () => {
    const provenance = { entities: same(ENTITY), relationships: [], communities: [], chunks: [] };
    expect((await notices('lr-provenance-panel', { provenance })).join()).to.contain('only the first 0 of 4 entries');
  });

  for (const [tag, property, input, count, others] of ownLimits) {
    it(`${tag} tells when ${property} go beyond ${count}`, async () => {
      expect(await notices(tag, { ...others, [property]: input })).to.deep.equal([`Only the first ${count} items are shown.`]);
      expect(await notices(tag, { ...others, [property]: (input as Row[]).slice(0, 1).map(({ options: _options, ...entry }) => entry) })).to.deep.equal([]);
    });
  }
});
