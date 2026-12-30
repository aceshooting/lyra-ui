import { expect, fixtureSync } from '@open-wc/testing';
import { captureKeyedWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from './collection-snapshot.js';
import '../components/lr-sequence-strip.js';
import '../components/lr-graph-query-builder.js';
import '../components/lr-condition-builder.js';
import '../components/lr-prompt-studio.js';
import '../components/lr-lite-chart.js';
import '../components/lr-context-inspector.js';
import '../components/lr-tool-select-dialog.js';
import '../components/lr-eval-result.js';
import '../components/lr-chunk-inspector.js';
import '../components/lr-entity-dossier.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;

async function mount(name: string, properties: Record<string, unknown>): Promise<Host> {
  const host = Object.assign(document.createElement(name), { lang: 'en-US', ...properties }) as unknown as Host;
  fixtureSync('<div></div>').append(host);
  await host.updateComplete;
  await host.updateComplete;
  return host;
}

const notes = (host: Host) => [...host.shadowRoot!.querySelectorAll('[part="limit"]')].map(note => note.textContent!.trim());
const repeated = <T>(count: number, entry: T): T[] => Array.from({ length: count }, () => entry);

describe('notices when more than one limit or input is involved', () => {
  it('discloses a cut after scanning only blank item ids', async () => {
    const prefix = repeated(10_000, { id: '', categoryId: 'a' });
    const el = await mount('lr-sequence-strip', { items: prefix });
    expect(notes(el)).to.deep.equal([]);
    el['items'] = [...prefix, { id: 'tail', categoryId: 'a' }];
    await el.updateComplete;
    expect((el['items'] as unknown[]).length).to.equal(0);
    expect(notes(el)).to.deep.equal(['Only the first 10,000 items are shown.']);
  });

  it('keeps both counts when node choices and selected node types lose different amounts', async () => {
    const nodeTypeOptions = [...repeated(500, { value: 'x' }), { value: 'tail' }];
    const nodeTypes = [...Array.from({ length: 500 }, (_, i) => i % 2 ? 'a' : 'b'), 'tail'];
    const el = await mount('lr-graph-query-builder', { nodeTypeOptions, value: { nodeTypes } });
    expect((el['nodeTypeOptions'] as unknown[]).length).to.equal(1);
    expect((el['value'] as { nodeTypes: string[] }).nodeTypes).to.deep.equal(['b', 'a']);
    expect(notes(el)).to.deep.equal(['Only the first 1 items are shown.', 'Only the first 2 items are shown.']);
    el['strings'] = { treeLimit: 'Some entries are hidden.' };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Some entries are hidden.']);
  });

  it('does not repeat identical adjacent sentences for two cut empty type filters', async () => {
    const types = [...repeated(500, ''), 'tail'];
    const el = await mount('lr-graph-query-builder', { value: { nodeTypes: types, relationshipTypes: [...types] } });
    expect(notes(el)).to.deep.equal(['Only the first 500 items are shown.']);
  });

  it('reports cut options used by a preserved condition outside the offered operators', async () => {
    const options = [...Array.from({ length: 500 }, (_, i) => ({ value: i % 2 ? 'a' : 'b' })), { value: 'tail' }];
    const el = await mount('lr-condition-builder', {
      fields: [{ name: 'city', type: 'string', operators: ['eq'], options }],
    });
    expect(notes(el)).to.deep.equal([]);
    el['value'] = { combinator: 'and', conditions: [{ id: 'c', field: 'city', operator: 'in', value: ['a'] }] };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-combobox[part="value"] > lr-option').length).to.equal(2);
    expect(notes(el)).to.deep.equal(['Only the first 2 items are shown.']);
  });

  it('keeps one copy of the message when two prompt lists have the same localized notice', async () => {
    for (const key of ['messages', 'versions']) expectDevWarning(collectionTruncationWarningKey('lr-prompt-studio', key));
    const el = await mount('lr-prompt-studio', {
      messages: repeated(10_001, { id: 'm', role: 'user', content: 'Hi' }),
      versions: repeated(10_001, { id: 'v', label: 'First', messages: [] }),
      strings: { knowledgeBaseAdminInputLimit: 'Only {count} of {total} entries retained.' },
    });
    expect(notes(el)).to.deep.equal(['Only 10,000 of 10,001 entries retained.']);
    el['strings'] = { knowledgeBaseAdminInputLimit: 'Cut {collection}' };
    await el.updateComplete;
    expect(notes(el)).to.deep.equal(['Cut Prompt messages', 'Cut Versions']);
  });

  const adjacentCollections = [
    {
      tag: 'lr-context-inspector',
      inputs: {
        segments: repeated(10_001, { id: 'one', kind: 'user', label: 'User', tokens: 1 }),
        exportFormats: repeated(10_001, 'json'),
      },
      properties: {},
      labels: { contextInspectorLabel: 'Segments', exportButtonLabel: 'Export formats' },
    },
    {
      tag: 'lr-tool-select-dialog',
      inputs: {
        tools: repeated(10_001, { id: 'one', name: 'Tool' }),
        selectedToolIds: repeated(10_001, 'one'),
      },
      properties: { open: true, useDefaults: false },
      labels: { agentWorkspaceTools: 'Available tools', selectTools: 'Selected tools' },
    },
    {
      tag: 'lr-eval-result',
      inputs: {
        runs: repeated(10_001, { id: 'one', status: 'passed' }),
        columns: repeated(10_001, { key: 'label', label: 'Run', cell: () => 'Run' }),
      },
      properties: {},
      labels: { evaluationDashboardRunsLabel: 'Runs', dataGridColumns: 'Columns' },
    },
    {
      tag: 'lr-chunk-inspector',
      inputs: {
        chunks: repeated(10_001, { id: 'one', title: 'Chunk', text: 'Text', score: 0.5, sourceId: 'one' }),
        expandedChunkIds: repeated(10_001, 'one'),
      },
      properties: {},
      labels: { chunkInspectorLabel: 'Chunks', details: 'Expanded chunks' },
    },
    {
      tag: 'lr-entity-dossier',
      inputs: {
        confidence: { label: 'Score', value: '1', rows: repeated(10_001, { label: 'Signal', value: '1' }) },
        types: repeated(10_001, { id: 'team', label: 'Team' }),
      },
      properties: { entity: { id: 'one', name: 'Entity', type: 'team' } },
      labels: { groundingSummaryConfidenceLabel: 'Confidence', graphQueryNodeTypeLabel: 'Entity types' },
    },
  ];

  for (const { tag, inputs, properties, labels } of adjacentCollections) {
    it(`${tag} renders each localized notice for adjacent input caps once`, async () => {
      for (const property of Object.keys(inputs)) expectDevWarning(collectionTruncationWarningKey(tag, property));
      const el = await mount(tag, {
        ...properties,
        ...inputs,
        strings: { knowledgeBaseAdminInputLimit: 'Some entries were omitted.' },
      });
      expect(notes(el)).to.deep.equal(['Some entries were omitted.']);
      el['strings'] = { ...labels, knowledgeBaseAdminInputLimit: 'Omitted entries from {collection}.' };
      await el.updateComplete;
      expect(notes(el)).to.deep.equal(Object.values(labels).map(label => `Omitted entries from ${label}.`));
    });
  }

  for (const typed of [false, true]) {
    it(`warns once when one series is shortened and another is rejected (typed = ${typed})`, async () => {
      const key = collectionTruncationWarningKey('lr-lite-chart', 'datasets');
      const el = document.createElement('lr-lite-chart') as unknown as Host;
      const warnings = await captureKeyedWarnings({
        captures: candidate => candidate === key || candidate === 'lr-chart-series-cap',
      }, () => {
        el['datasets'] = [
          { label: 'A', data: typed ? new Float64Array(10_001) : repeated(10_001, 1) },
          { label: 'B', data: [1], extra: new WeakMap() },
        ];
      });
      const series = el['datasets'] as { data: ArrayLike<number> }[];
      expect(series.length).to.equal(1);
      expect(series[0]!.data.length).to.equal(10_000);
      expect(warnings.map(warning => warning.key)).to.deep.equal(['lr-chart-series-cap']);
    });
  }
});
