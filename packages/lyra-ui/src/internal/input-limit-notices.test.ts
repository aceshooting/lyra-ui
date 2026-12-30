import { expect, fixtureSync } from '@open-wc/testing';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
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
  ['lr-sequence-strip', 'items', 'entries without an id', same({ categoryId: 'a' }), []],
  ['lr-condition-builder', 'fields', 'repeated fields', Array.from({ length: 201 }, () => ({ name: '1', type: 'string' })), ['Only the first 1 items are shown.']],
  ['lr-graph-query-builder', 'nodeTypeOptions', 'repeated options', Array.from({ length: 501 }, () => ({ value: '1', label: 'Type' })), ['Only the first 1 items are shown.']],
  ['lr-graph-query-builder', 'savedQueries', 'entries without an id, as it never read those behind the limit', Array.from({ length: 201 }, () => ({ name: 'Query', query: {} })), ['Only the first 200 items are shown.']],
  ['lr-neighbor-list', 'rows', 'repeated rows', same({ relation: 'next', direction: 'out', node: ENTITY }), ['Showing 1 of 10,001 graph items.']],
];
/** Components that show their empty state when the only entry is too large to keep. */
const emptied = ['lr-context-inspector', 'lr-policy-summary', 'lr-commit-card', 'lr-eval-result', 'lr-prompt-studio', 'lr-chunk-inspector', 'lr-notification-list'];

async function notices(tag: string, properties: Row): Promise<string[]> {
  for (const property of Object.keys(properties)) expectDevWarning(collectionTruncationWarningKey(tag, property));
  const el = Object.assign(document.createElement(tag), { lang: 'en-US', ...properties }) as unknown as Host;
  fixtureSync('<div></div>').append(el);
  await el.updateComplete;
  await el.updateComplete;
  return [...el.shadowRoot!.querySelectorAll('[part="limit"]')].map((part) => part.textContent!.trim());
}

describe('notices about cut input', () => {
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
