import { expect, fixture, html, nextFrame, oneEvent } from '@open-wc/testing';
import { collectionTruncationWarningKey, publicCollectionTruncation } from './internal/collection-snapshot.js';
import { expectDevWarning } from '../test/expected-dev-warnings.js';

import './components/lr-activity-feed.js';
import './components/lr-agent-run.js';
import './components/lr-agent-trace.js';
import './components/lr-approval-queue.js';
import './components/lr-artifact-panel.js';
import './components/lr-browser-frame.js';
import './components/lr-commit-card.js';
import './components/lr-compare-panel.js';
import './components/lr-context-inspector.js';
import './components/lr-eval-dataset.js';
import './components/lr-eval-result.js';
import './components/lr-eval-run.js';
import './components/lr-mcp-app.js';
import './components/lr-policy-summary.js';
import './components/lr-prompt-studio.js';
import './components/lr-json-schema-viewer.js';
import './components/lr-span-waterfall.js';
import './components/lr-stack-trace.js';
import './components/lr-subagent-panel.js';
import './components/lr-task-list.js';
import './components/lr-test-results.js';
import './components/lr-tool-call-block.js';
import './components/lr-tool-param-form.js';
import './components/lr-tool-select-dialog.js';
import './components/lr-tool-timeline.js';
import './components/lr-trace-tree.js';
import './components/lr-date-picker.js';
import './components/lr-claim-evidence.js';
import './components/lr-community-card.js';
import './components/lr-entity-dossier.js';
import './components/lr-grounding-summary.js';
import './components/lr-ingestion-queue.js';
import './components/lr-memory-panel.js';
import './components/lr-node-palette.js';
import './components/lr-retrieval-results.js';
import './components/lr-box-plot.js';
import './components/lr-histogram.js';
import './components/lr-lite-chart.js';
import './components/lr-agent-workspace.js';
import './components/lr-message-actions.js';
import './components/lr-message-feedback.js';
import './components/lr-message-parts.js';
import './components/lr-model-select.js';
import './components/lr-model-settings-panel.js';
import './components/lr-prompt-input.js';
import './components/lr-prompt-queue.js';
import './components/lr-realtime-session.js';
import './components/lr-selection-toolbar.js';
import './components/lr-suggestion-chips.js';
import './components/lr-thread-list.js';
import './components/lr-transcript-feed.js';
import './components/lr-transcript-minimap.js';
import './components/lr-voice-picker.js';
import './components/lr-calendar.js';
import './components/lr-condition-builder.js';
import './components/lr-context-meter.js';
import './components/lr-document-library.js';
import './components/lr-env-list.js';
import './components/lr-file-tree.js';
import './components/lr-flow-canvas.js';
import './components/lr-flow-node.js';
import './components/lr-flow-run-status.js';
import './components/lr-graph-query-builder.js';
import './components/lr-heatmap.js';
import './components/lr-sequence-strip.js';
import './components/lr-stat.js';
import './components/lr-table.js';
import './components/lr-word-cloud.js';
import './components/lr-command-palette.js';
import './components/lr-drilldown-panel.js';
import './components/lr-filter-bar.js';
import './components/lr-multi-split.js';
import './components/lr-segmented.js';
import './components/lr-stepper.js';
import './components/lr-virtual-list.js';

import type { LyraMessageFeedback } from './components/lr-message-feedback.js';
import type { LyraVoicePicker } from './components/lr-voice-picker.js';
import type { LyraJsonSchemaViewer } from './components/lr-json-schema-viewer.js';
import type {
  LyraToolParamForm,
  ToolParamFormProperty,
} from './components/lr-tool-param-form.js';
import type {
  LyraVirtualList,
  LyraVirtualListIndexedSource,
} from './components/lr-virtual-list.js';

const COLLECTION_LIMIT = 10_000;

export interface CollectionPropertyCase {
  readonly tag: `lr-${string}`;
  readonly property: string;
  readonly limit?: number;
}

export interface BespokeCollectionPropertyCase extends CollectionPropertyCase {
  readonly limit: number;
  makeEntry(index: number): unknown;
  prepare?(element: DynamicElement): void;
}

/**
 * Array-valued fields in the original agent-tools, charts, conversation, data, and layout
 * components that use LyraElement's deep ownership boundary. Bespoke accessor-backed properties
 * have their normalization contracts covered by their colocated component tests instead.
 */
export const APP_OWNED_ARRAY_PROPERTY_CASES: readonly CollectionPropertyCase[] = Object.freeze([
  { tag: 'lr-agent-run', property: 'metrics' },
  { tag: 'lr-agent-trace', property: 'hiddenKinds' },
  { tag: 'lr-agent-workspace', property: 'selectedRetrievalChunkIds' },
  { tag: 'lr-approval-queue', property: 'requests' },
  { tag: 'lr-artifact-panel', property: 'versions' },
  { tag: 'lr-browser-frame', property: 'pings' },
  { tag: 'lr-commit-card', property: 'files' },
  { tag: 'lr-compare-panel', property: 'allowedVotes' },
  { tag: 'lr-context-inspector', property: 'segments' },
  { tag: 'lr-context-inspector', property: 'exportFormats' },
  { tag: 'lr-eval-dataset', property: 'exportFormats' },
  { tag: 'lr-eval-result', property: 'runs' },
  { tag: 'lr-eval-result', property: 'columns' },
  { tag: 'lr-eval-result', property: 'rubricKeys' },
  { tag: 'lr-policy-summary', property: 'decisions' },
  { tag: 'lr-prompt-studio', property: 'messages' },
  { tag: 'lr-prompt-studio', property: 'variables' },
  { tag: 'lr-prompt-studio', property: 'versions' },
  { tag: 'lr-json-schema-viewer', property: 'issues' },
  { tag: 'lr-subagent-panel', property: 'runs' },
  { tag: 'lr-test-results', property: 'statusFilter' },
  { tag: 'lr-tool-call-block', property: 'redactedFields' },
  { tag: 'lr-tool-select-dialog', property: 'tools' },
  { tag: 'lr-tool-select-dialog', property: 'selectedToolIds' },
  { tag: 'lr-lite-chart', property: 'labels' },
  { tag: 'lr-lite-chart', property: 'datasets' },
  { tag: 'lr-lite-chart', property: 'selectedIndices' },
  { tag: 'lr-histogram', property: 'values' },
  { tag: 'lr-box-plot', property: 'labels' },
  { tag: 'lr-box-plot', property: 'datasets' },
  { tag: 'lr-box-plot', property: 'hiddenDatasets' },
  { tag: 'lr-message-actions', property: 'controls' },
  { tag: 'lr-message-parts', property: 'parts' },
  { tag: 'lr-model-select', property: 'catalog', limit: 1024 },
  { tag: 'lr-model-settings-panel', property: 'catalog' },
  { tag: 'lr-prompt-input', property: 'attachments' },
  { tag: 'lr-prompt-input', property: 'attachmentCapabilities' },
  { tag: 'lr-prompt-input', property: 'mentionItems' },
  { tag: 'lr-prompt-input', property: 'commandItems' },
  { tag: 'lr-prompt-input', property: 'modelCatalog' },
  { tag: 'lr-prompt-input', property: 'voiceCatalog' },
  { tag: 'lr-prompt-input', property: 'sources' },
  { tag: 'lr-prompt-input', property: 'selectedSourceIds' },
  { tag: 'lr-realtime-session', property: 'entries' },
  { tag: 'lr-selection-toolbar', property: 'actions' },
  { tag: 'lr-suggestion-chips', property: 'suggestions' },
  { tag: 'lr-thread-list', property: 'groupOrder' },
  { tag: 'lr-thread-list', property: 'collapsedGroupIds' },
  { tag: 'lr-thread-list', property: 'rowActions' },
  { tag: 'lr-transcript-feed', property: 'entries' },
  { tag: 'lr-transcript-minimap', property: 'items' },
  { tag: 'lr-context-meter', property: 'segments' },
  { tag: 'lr-heatmap', property: 'annotations' },
  { tag: 'lr-heatmap', property: 'legendStops' },
  { tag: 'lr-heatmap', property: 'colorSteps' },
  { tag: 'lr-multi-split', property: 'sizes' },
  { tag: 'lr-multi-split', property: 'defaultSizes' },
  { tag: 'lr-multi-split', property: 'panelConstraints' },
  { tag: 'lr-virtual-list', property: 'groups' },
]);

/**
 * Top-level records whose legitimate public shapes contain arrays or keyed collections, and which
 * go through LyraElement's generic `ownedCollectionProperties` deep-freeze machinery. `schema`
 * (schema-viewer) and `data` (heatmap) are deliberately excluded: both opt out of the generic
 * machinery in favor of their own bespoke, colocated normalization -- see the JSDoc above
 * `snapshotSchemaNode` in schema-viewer.class.ts and above `identityCollectionObjectProperties`
 * in heatmap.class.ts for why. Per this file's own top comment, bespoke accessor-backed properties
 * have their contracts covered by their colocated component tests instead.
 */
export const APP_OWNED_RECORD_PROPERTY_CASES: readonly CollectionPropertyCase[] = Object.freeze([
  { tag: 'lr-agent-run', property: 'run' },
  { tag: 'lr-agent-run', property: 'statusLabels' },
  { tag: 'lr-agent-run', property: 'statusVariants' },
  { tag: 'lr-mcp-app', property: 'resource' },
  { tag: 'lr-message-feedback', property: 'detail' },
  { tag: 'lr-selection-toolbar', property: 'anchor' },
]);

/** The only sequence fields in this lane whose caller item identity is the public contract. */
export const APP_IDENTITY_ARRAY_PROPERTY_CASES: readonly CollectionPropertyCase[] = Object.freeze([
  { tag: 'lr-task-list', property: 'items' },
  { tag: 'lr-agent-trace', property: 'spans' },
  { tag: 'lr-span-waterfall', property: 'spans' },
  { tag: 'lr-tool-timeline', property: 'entries' },
  { tag: 'lr-prompt-queue', property: 'items' },
  { tag: 'lr-activity-feed', property: 'entries' },
  { tag: 'lr-eval-dataset', property: 'examples' },
  { tag: 'lr-eval-run', property: 'examples' },
  { tag: 'lr-thread-list', property: 'threads' },
  { tag: 'lr-command-palette', property: 'commands' },
  { tag: 'lr-test-results', property: 'suites' },
  { tag: 'lr-calendar', property: 'events' },
  { tag: 'lr-virtual-list', property: 'items' },
  { tag: 'lr-virtual-list', property: 'source' },
  { tag: 'lr-eval-dataset', property: 'examples' },
  { tag: 'lr-eval-run', property: 'examples' },
]);

/**
 * Identity collections not covered by {@link APP_IDENTITY_ARRAY_PROPERTY_CASES}; together the two
 * lists enroll every item-identity array property of the library (the `lr-map` markers and data
 * layers are covered by its own tests, and `lr-virtual-list` `source` is an opaque object source).
 */
export const APP_ADDITIONAL_IDENTITY_ARRAY_PROPERTY_CASES: readonly CollectionPropertyCase[] = Object.freeze([
  { tag: 'lr-trace-tree', property: 'spans' },
  { tag: 'lr-date-picker', property: 'presets' },
  { tag: 'lr-claim-evidence', property: 'claims' },
  { tag: 'lr-claim-evidence', property: 'citations' },
  { tag: 'lr-grounding-summary', property: 'citations' },
  { tag: 'lr-ingestion-queue', property: 'items' },
  { tag: 'lr-memory-panel', property: 'shortTerm' },
  { tag: 'lr-memory-panel', property: 'longTerm' },
  { tag: 'lr-node-palette', property: 'items' },
  { tag: 'lr-retrieval-results', property: 'chunks' },
  // Queue rows may carry opaque host metadata, so the composer retains each row's identity.
  { tag: 'lr-prompt-input', property: 'queue' },
]);

/** Accessor-backed collection properties with their component/domain-specific synchronous caps. */
export const APP_BESPOKE_ARRAY_PROPERTY_CASES: readonly BespokeCollectionPropertyCase[] =
  Object.freeze([
    { tag: 'lr-stat', property: 'rows', limit: 10_000, makeEntry: (index) => ({ label: String(index), value: String(index) }) },
    { tag: 'lr-stack-trace', property: 'internalPatterns', limit: 10_000, makeEntry: (index) => new RegExp(`vendor-${index}`) },
    { tag: 'lr-file-tree', property: 'nodes', limit: 10_000, makeEntry: (index) => ({ path: `/file-${index}` }) },
    { tag: 'lr-condition-builder', property: 'fields', limit: 200, makeEntry: (index) => ({ name: String(index), type: 'string' }) },
    { tag: 'lr-table', property: 'columns', limit: 10_000, makeEntry: (index) => ({ key: String(index), label: String(index), cell: () => '' }) },
    { tag: 'lr-table', property: 'rows', limit: 10_000, makeEntry: (index) => ({ id: index }) },
    { tag: 'lr-document-library', property: 'documents', limit: 10_000, makeEntry: (index) => ({ id: String(index), name: String(index) }) },
    { tag: 'lr-document-library', property: 'selectedDocumentIds', limit: 10_000, makeEntry: (index) => String(index) },
    { tag: 'lr-document-library', property: 'tagFilter', limit: 10_000, makeEntry: (index) => String(index) },
    { tag: 'lr-drilldown-panel', property: 'path', limit: 256, makeEntry: (index) => ({ nodeId: String(index), label: String(index) }) },
    { tag: 'lr-drilldown-panel', property: 'types', limit: 256, makeEntry: (index) => ({ id: String(index), label: String(index) }) },
    { tag: 'lr-filter-bar', property: 'filters', limit: 10_000, makeEntry: (index) => ({ filterId: String(index), label: String(index), type: 'text' }) },
    { tag: 'lr-env-list', property: 'entries', limit: 10_000, makeEntry: (index) => ({ name: String(index), value: String(index) }) },
    { tag: 'lr-segmented', property: 'items', limit: 256, makeEntry: (index) => ({ value: String(index), label: String(index) }) },
    { tag: 'lr-flow-canvas', property: 'nodes', limit: 10_000, makeEntry: (index) => ({ id: String(index) }) },
    { tag: 'lr-flow-canvas', property: 'edges', limit: 10_000, makeEntry: (index) => ({ id: String(index), source: 'a', target: 'b' }) },
    {
      tag: 'lr-flow-canvas',
      property: 'selectedNodeIds',
      limit: 10_000,
      makeEntry: (index) => String(index),
      prepare: (element) => {
        element['nodes'] = Array.from({ length: COLLECTION_LIMIT }, (_, index) => ({ id: String(index) }));
      },
    },
    {
      tag: 'lr-flow-canvas',
      property: 'selectedEdgeIds',
      limit: 10_000,
      makeEntry: (index) => String(index),
      prepare: (element) => {
        element['nodes'] = [{ id: 'a' }, { id: 'b' }];
        element['edges'] = Array.from({ length: COLLECTION_LIMIT }, (_, index) => ({
          id: String(index),
          source: 'a',
          target: 'b',
        }));
      },
    },
    { tag: 'lr-flow-node', property: 'inputs', limit: 10_000, makeEntry: (index) => ({ id: String(index) }) },
    { tag: 'lr-flow-node', property: 'outputs', limit: 10_000, makeEntry: (index) => ({ id: String(index) }) },
    { tag: 'lr-graph-query-builder', property: 'relationshipTypeOptions', limit: 500, makeEntry: (index) => ({ value: String(index) }) },
    { tag: 'lr-graph-query-builder', property: 'nodeTypeOptions', limit: 500, makeEntry: (index) => ({ value: String(index) }) },
    {
      tag: 'lr-graph-query-builder',
      property: 'savedQueries',
      limit: 200,
      makeEntry: (index) => ({
        id: String(index),
        name: String(index),
        query: { startId: 'a', endId: '', relationshipTypes: [], nodeTypes: [], direction: 'outgoing', minHops: 1, maxHops: 1 },
      }),
    },
    { tag: 'lr-sequence-strip', property: 'items', limit: 10_000, makeEntry: (index) => ({ id: String(index), categoryId: 'default' }) },
    { tag: 'lr-sequence-strip', property: 'categories', limit: 10_000, makeEntry: (index) => ({ id: String(index), color: 'red' }) },
    { tag: 'lr-stepper', property: 'steps', limit: 256, makeEntry: (index) => ({ stepId: String(index), label: String(index), state: 'pending' }) },
    { tag: 'lr-word-cloud', property: 'words', limit: 10_000, makeEntry: () => ({ text: 'w', weight: 1 }) },
    { tag: 'lr-word-cloud', property: 'palette', limit: 64, makeEntry: () => 'red' },
    { tag: 'lr-word-cloud', property: 'legend', limit: 100, makeEntry: (index) => ({ label: String(index), color: 'red' }) },
  ]);

type DynamicElement = HTMLElement & Record<string, unknown>;

function createDynamicElement(tagName: `lr-${string}`): DynamicElement {
  return document.createElement(tagName) as DynamicElement;
}

describe('visible notices for discarded records', () => {
  const entity = { id: 'm', label: 'Marie' };
  const widget = { id: 'score', type: 'stat', props: { value: { $bind: '/score' } } };
  const cases = [
    ['lr-community-card', 'community', { id: 'c', label: 'Group' }, {}],
    ['lr-entity-dossier', 'entity', entity, {}],
    ['lr-entity-dossier', 'confidence', { label: 'Confidence', value: '90%' }, { entity }],
    ['lr-message-parts', 'widgetBindingState', { score: '90' }, { parts: [{ type: 'data', id: 'p', widget }] }],
    ['lr-agent-workspace', 'run', { id: 'r', status: { kind: 'done' }, steps: [] }, { withoutComposer: true }],
    ['lr-agent-workspace', 'groundingAssessment', { supportedClaims: 1, unsupportedClaims: 0, coverage: 1 }, { withoutComposer: true }],
  ] as const;

  for (const [tag, property, valid, setup] of cases) {
    it(`${tag} shows the lost field count for ${property} and clears it on replacement`, async () => {
      expectDevWarning(collectionTruncationWarningKey(tag, property));
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const host = document.createElement(tag);
      let tailReads = 0;
      let metadata: object = new Proxy({}, { ownKeys() { tailReads += 1; return []; } });
      for (let depth = 0; depth < 257; depth++) metadata = { next: metadata };
      const record = { ...valid, metadata };
      const source = Object.keys(record).length;
      Object.assign(host, { lang: 'en-US' }, setup, { [property]: record });
      box.append(host);
      await host.updateComplete;
      const notices = () => host.shadowRoot!.querySelectorAll<HTMLElement>('[part~="limit"][role="note"], [part~="input-limit"][role="note"]');
      expect(publicCollectionTruncation(host, property)).to.include({ source, retained: 0 });
      expect(tailReads, 'work beyond the nesting limit').to.equal(0);
      expect(notices().length).to.equal(1);
      expect(notices()[0]!.getClientRects().length).to.be.greaterThan(0);
      expect(notices()[0]!.textContent).to.contain(`0 of ${source} entries`);

      if (host.localName === 'lr-agent-workspace') {
        host.setAttribute('without-details', '');
        await host.updateComplete;
        expect(notices().length, 'details disabled').to.equal(0);
        const custom = document.createElement('div');
        custom.slot = 'details';
        custom.textContent = 'Other details';
        host.append(custom);
        host.removeAttribute('without-details');
        await nextFrame();
        await host.updateComplete;
        expect(notices().length, 'details replaced').to.equal(0);
        custom.remove();
        await nextFrame();
        await host.updateComplete;
        expect(notices().length, 'built-in details restored').to.equal(1);
      }

      Object.assign(host, { [property]: valid });
      await host.updateComplete;
      expect(notices().length).to.equal(0);
    });
  }
});

describe('original component collection ownership contracts', () => {
  // Every loop below deliberately assigns past the public limits, which warns once per property.
  before(() => {
    const cases = [
      ...APP_OWNED_ARRAY_PROPERTY_CASES,
      ...APP_OWNED_RECORD_PROPERTY_CASES,
      ...APP_IDENTITY_ARRAY_PROPERTY_CASES,
      ...APP_ADDITIONAL_IDENTITY_ARRAY_PROPERTY_CASES,
      ...APP_BESPOKE_ARRAY_PROPERTY_CASES,
      ...(['selectedRowKeys', 'expandedRowKeys'] as const).map((property) => ({ tag: 'lr-table', property })),
      ...['lr-flow-canvas', 'lr-flow-run-status'].map((tag) => ({ tag, property: 'decorations' })),
      { tag: 'lr-filter-bar', property: 'value' },
      { tag: 'lr-tool-param-form', property: 'value' },
      { tag: 'lr-voice-picker', property: 'catalog' },
    ];
    for (const { tag, property } of cases) expectDevWarning(collectionTruncationWarningKey(tag, property));
  });

  for (const { tag, property, limit = COLLECTION_LIMIT } of APP_OWNED_ARRAY_PROPERTY_CASES) {
    it(`${tag}.${property} owns a bounded, recursively frozen array snapshot`, () => {
      const element = createDynamicElement(tag);
      // `data` keeps this shared adversarial row valid for the two chart-series accessors. Their
      // domain normalizers correctly reject a record with no array payload before the ownership
      // assertions can observe it.
      const source = [{ label: 'first', data: [1, 2], nested: { values: [1, 2] } }];

      element[property] = source;
      source[0]!.label = 'changed';
      source[0]!.data.push(3);
      source[0]!.nested.values.push(3);
      source.push({ label: 'later', data: [], nested: { values: [] } });

      const snapshot = element[property] as readonly {
        readonly label: string;
        readonly data: readonly number[];
        readonly nested: { readonly values: readonly number[] };
      }[];
      expect(snapshot).not.to.equal(source);
      expect(snapshot.map((entry) => entry.label)).to.deep.equal(['first']);
      expect(snapshot[0]!.data).to.deep.equal([1, 2]);
      expect(snapshot[0]!.nested.values).to.deep.equal([1, 2]);
      expect(Object.isFrozen(snapshot)).to.equal(true);
      expect(Object.isFrozen(snapshot[0])).to.equal(true);
      expect(Object.isFrozen(snapshot[0]!.data)).to.equal(true);
      expect(Object.isFrozen(snapshot[0]!.nested)).to.equal(true);
      expect(Object.isFrozen(snapshot[0]!.nested.values)).to.equal(true);

      expectDevWarning(collectionTruncationWarningKey(tag, property));
      element[property] = Array.from(
        { length: COLLECTION_LIMIT + 5 },
        (_, index) => property === 'datasets'
          ? { label: String(index), data: [index] }
          : index,
      );
      expect((element[property] as readonly unknown[]).length).to.equal(limit);
      expect(Object.isFrozen(element[property])).to.equal(true);
    });
  }

  for (const { tag, property } of APP_OWNED_RECORD_PROPERTY_CASES) {
    it(`${tag}.${property} owns and freezes nested record collections`, () => {
      const element = createDynamicElement(tag);
      const source = {
        label: 'first',
        nested: { values: [1, 2] },
      };

      element[property] = source;
      source.label = 'changed';
      source.nested.values.push(3);

      const snapshot = element[property] as {
        readonly label: string;
        readonly nested: { readonly values: readonly number[] };
      };
      expect(snapshot).not.to.equal(source);
      expect(snapshot.label).to.equal('first');
      expect(snapshot.nested.values).to.deep.equal([1, 2]);
      expect(Object.isFrozen(snapshot)).to.equal(true);
      expect(Object.isFrozen(snapshot.nested)).to.equal(true);
      expect(Object.isFrozen(snapshot.nested.values)).to.equal(true);

      expectDevWarning(collectionTruncationWarningKey(tag, property));
      element[property] = {
        label: 'oversized',
        nested: {
          values: Array.from(
            { length: COLLECTION_LIMIT + 5 },
            (_, index) => index
          ),
        },
      };
      expect(element[property]).to.deep.equal({});
      expect(Object.isFrozen(element[property])).to.equal(true);
    });
  }

  const identityCases = [...APP_IDENTITY_ARRAY_PROPERTY_CASES, ...APP_ADDITIONAL_IDENTITY_ARRAY_PROPERTY_CASES]
    .filter((entry, index, all) => all.findIndex((other) => other.tag === entry.tag && other.property === entry.property) === index);

  for (const { tag, property } of identityCases.filter((entry) => !(entry.tag === 'lr-virtual-list' && entry.property === 'source'))) {
    it(`${tag}.${property} ignores a same-array or round-trip assignment and takes a new array`, () => {
      const element = createDynamicElement(tag);
      const ctor = customElements.get(tag) as unknown as { identityCollectionProperties: readonly string[] };
      expect(ctor.identityCollectionProperties, 'the property is enrolled').to.include(property);
      const item = { id: 'first', nested: { values: [1, 2] } };
      const source = [item];

      element[property] = source;
      const first = element[property] as readonly unknown[];
      source.push({ id: 'later', nested: { values: [] } });
      element[property] = source;
      expect(element[property] === first, 'same array is a no-op').to.equal(true);
      element[property] = first;
      expect(element[property] === first, 'round-tripped snapshot is a no-op').to.equal(true);
      expect(first.length).to.equal(1);

      element[property] = [...source];
      expect(element[property] === first, 'a new array replaces the snapshot').to.equal(false);
      expect((element[property] as readonly unknown[]).length).to.equal(2);
      expect((element[property] as readonly unknown[])[0]).to.equal(item);
    });
  }

  for (const { tag, property } of identityCases) {
    it(`${tag}.${property} owns its bounded sequence while retaining item identity`, () => {
      const element = createDynamicElement(tag);
      const item = { id: 'first', nested: { values: [1, 2] } };
      const source = [item];

      element[property] = source;
      source.push({ id: 'later', nested: { values: [] } });

      const snapshot = element[property] as readonly typeof item[];
      expect(snapshot).not.to.equal(source);
      expect(snapshot.length).to.equal(1);
      expect(snapshot[0]).to.equal(item);
      expect(Object.isFrozen(snapshot)).to.equal(true);
      expect(Object.isFrozen(item)).to.equal(false);

      expectDevWarning(collectionTruncationWarningKey(tag, property));
      element[property] = Array.from({ length: COLLECTION_LIMIT + 5 }, () => item);
      expect((element[property] as readonly unknown[]).length).to.equal(COLLECTION_LIMIT);
    });
  }

  for (const { tag, property, limit, makeEntry, prepare } of APP_BESPOKE_ARRAY_PROPERTY_CASES) {
    it(`${tag}.${property} owns a frozen sequence within its domain cap`, () => {
      const element = createDynamicElement(tag);
      prepare?.(element);
      const source = [makeEntry(0)];

      element[property] = source;
      source.push(makeEntry(1));

      const snapshot = element[property] as readonly unknown[];
      expect(snapshot).not.to.equal(source);
      expect(snapshot.length).to.equal(1);
      expect(Object.isFrozen(snapshot)).to.equal(true);

      element[property] = Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => makeEntry(index));
      expect((element[property] as readonly unknown[]).length).to.equal(limit);
      expect(Object.isFrozen(element[property])).to.equal(true);
    });
  }

  for (const property of ['selectedRowKeys', 'expandedRowKeys'] as const) {
    it(`lr-table.${property} returns a bounded frozen array for any iterable`, () => {
      const element = createDynamicElement('lr-table');
      const source = new Set<string>(['first']);

      element[property] = source;
      source.add('later');

      const snapshot = element[property] as readonly string[];
      expect(Array.isArray(snapshot)).to.equal(true);
      expect(snapshot).to.deep.equal(['first']);
      expect(Object.isFrozen(snapshot)).to.equal(true);

      element[property] = new Set(
        Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => String(index)),
      );
      expect((element[property] as readonly string[]).length).to.equal(COLLECTION_LIMIT);
    });
  }

  for (const tag of ['lr-flow-canvas', 'lr-flow-run-status'] as const) {
    it(`${tag}.decorations owns a bounded deeply frozen record`, () => {
      const element = createDynamicElement(tag);
      const source = { first: { status: 'running', detail: 'before' } };

      element['decorations'] = source;
      source.first.detail = 'changed';

      const snapshot = element['decorations'] as Readonly<Record<string, { readonly detail: string }>>;
      expect(snapshot).not.to.equal(source);
      expect(snapshot['first']!.detail).to.equal('before');
      expect(Object.isFrozen(snapshot)).to.equal(true);
      expect(Object.isFrozen(snapshot['first'])).to.equal(true);

      element['decorations'] = Object.fromEntries(
        Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => [String(index), { status: 'running' }]),
      );
      expect(Object.keys(element['decorations'] as object).length).to.equal(COLLECTION_LIMIT);
    });
  }

  it('bounds and freezes condition-builder and graph-query nested value arrays', () => {
    const conditionBuilder = createDynamicElement('lr-condition-builder');
    const conditionValues = Array.from({ length: 505 }, (_, index) => String(index));
    const conditions = Array.from({ length: 205 }, (_, index) => ({
      id: String(index),
      field: '',
      operator: 'in',
      value: index === 0 ? conditionValues : [],
    }));
    conditionBuilder['value'] = { combinator: 'and', conditions };
    conditionValues.push('later');
    conditions.push({ id: 'later', field: '', operator: 'in', value: [] });

    const conditionSnapshot = conditionBuilder['value'] as {
      readonly conditions: readonly { readonly value?: readonly string[] }[];
    };
    expect(conditionSnapshot.conditions.length).to.equal(200);
    expect(conditionSnapshot.conditions[0]!.value!.length).to.equal(500);
    expect(Object.isFrozen(conditionSnapshot)).to.equal(true);
    expect(Object.isFrozen(conditionSnapshot.conditions)).to.equal(true);
    expect(Object.isFrozen(conditionSnapshot.conditions[0])).to.equal(true);
    expect(Object.isFrozen(conditionSnapshot.conditions[0]!.value)).to.equal(true);

    const graphQuery = createDynamicElement('lr-graph-query-builder');
    const relationshipTypes = Array.from({ length: 505 }, (_, index) => `r${index}`);
    const nodeTypes = Array.from({ length: 505 }, (_, index) => `n${index}`);
    graphQuery['value'] = {
      startId: 'start',
      endId: '',
      relationshipTypes,
      nodeTypes,
      direction: 'both',
      minHops: 1,
      maxHops: 2,
    };
    relationshipTypes.push('later');
    nodeTypes.push('later');

    const querySnapshot = graphQuery['value'] as {
      readonly relationshipTypes: readonly string[];
      readonly nodeTypes: readonly string[];
    };
    expect(querySnapshot.relationshipTypes.length).to.equal(500);
    expect(querySnapshot.nodeTypes.length).to.equal(500);
    expect(Object.isFrozen(querySnapshot)).to.equal(true);
    expect(Object.isFrozen(querySnapshot.relationshipTypes)).to.equal(true);
    expect(Object.isFrozen(querySnapshot.nodeTypes)).to.equal(true);
  });

  it('owns and bounds filter-bar definitions and nested value arrays', () => {
    const element = createDynamicElement('lr-filter-bar');
    const options = [{ value: 'first', label: 'First' }];
    const filters = [{ filterId: 'tags', label: 'Tags', type: 'combobox', multiple: true, options }];
    element['filters'] = filters;
    options[0]!.label = 'Changed';
    filters.push({ filterId: 'later', label: 'Later', type: 'combobox', multiple: true, options: [] });

    const filterSnapshot = element['filters'] as readonly {
      readonly options: readonly { readonly label: string }[];
    }[];
    expect(filterSnapshot.length).to.equal(1);
    expect(filterSnapshot[0]!.options[0]!.label).to.equal('First');
    expect(Object.isFrozen(filterSnapshot)).to.equal(true);
    expect(Object.isFrozen(filterSnapshot[0])).to.equal(true);
    expect(Object.isFrozen(filterSnapshot[0]!.options)).to.equal(true);
    expect(Object.isFrozen(filterSnapshot[0]!.options[0])).to.equal(true);

    const values = Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => String(index));
    element['value'] = { tags: values };
    values.push('later');
    const valueSnapshot = element['value'] as Readonly<Record<string, readonly string[]>>;
    expect(valueSnapshot['tags']!.length).to.equal(COLLECTION_LIMIT);
    expect(Object.isFrozen(valueSnapshot)).to.equal(true);
    expect(Object.isFrozen(valueSnapshot['tags'])).to.equal(true);
  });

  it('owns and bounds tool-param schema and value collection paths', () => {
    const element = createDynamicElement('lr-tool-param-form') as unknown as LyraToolParamForm;
    const choices = Array.from({ length: 505 }, (_, index) => String(index));
    const properties: Record<string, {
      type: ToolParamFormProperty['type'];
      enum?: string[];
    }> = Object.fromEntries(
      Array.from({ length: 105 }, (_, index) => [
        `field-${index}`,
        { type: 'string', ...(index === 0 ? { enum: choices } : {}) },
      ]),
    );
    const required = Array.from({ length: 105 }, (_, index) => `field-${index}`);
    element.schema = { type: 'object', properties, required };
    choices.push('later');
    required.push('later');
    properties['field-0']!.type = 'number';

    expect(Object.keys(element.schema.properties).length).to.equal(100);
    expect(element.schema.properties['field-0']!.type).to.equal('string');
    expect(element.schema.properties['field-0']!.enum!.length).to.equal(500);
    expect(element.schema.required!.length).to.equal(100);
    expect(Object.isFrozen(element.schema)).to.equal(true);
    expect(Object.isFrozen(element.schema.properties)).to.equal(true);
    expect(Object.isFrozen(element.schema.properties['field-0'])).to.equal(true);
    expect(Object.isFrozen(element.schema.properties['field-0']!.enum)).to.equal(true);
    expect(Object.isFrozen(element.schema.required)).to.equal(true);

    const nestedValues = Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => index);
    const value = { nested: { values: nestedValues } };
    element.value = value;
    nestedValues.push(COLLECTION_LIMIT + 6);
    const valueSnapshot = element.value as {
      readonly nested: { readonly values: readonly number[] };
    };
    expect(valueSnapshot.nested.values.length).to.equal(COLLECTION_LIMIT);
    expect(Object.isFrozen(valueSnapshot)).to.equal(true);
    expect(Object.isFrozen(valueSnapshot.nested)).to.equal(true);
    expect(Object.isFrozen(valueSnapshot.nested.values)).to.equal(true);
  });

  it('passes a virtual-list indexed source through by identity', () => {
    const element = createDynamicElement('lr-virtual-list') as unknown as LyraVirtualList;
    const source: LyraVirtualListIndexedSource<{ readonly id: string }> = {
      count: 1,
      itemAt: () => ({ id: 'first' }),
    };

    element.source = source;

    expect(element.source).to.equal(source);
    expect(Object.isFrozen(source)).to.equal(false);
  });

  it('owns and bounds the bespoke voice catalog accessor snapshot', () => {
    const element = createDynamicElement('lr-voice-picker') as unknown as LyraVoicePicker;
    const source = [{ id: 'aria', label: 'Aria', language: 'en-US' }];

    element.catalog = source;
    source[0]!.label = 'Changed';
    source.push({ id: 'later', label: 'Later', language: 'en-GB' });

    const snapshot = element.catalog as readonly { readonly id: string; readonly label: string }[];
    expect(snapshot).not.to.equal(source);
    expect(snapshot.map((entry) => entry.label)).to.deep.equal(['Aria']);
    expect(Object.isFrozen(snapshot)).to.equal(true);
    expect(Object.isFrozen(snapshot[0])).to.equal(true);

    // Catalog admission owns only the first 1,024 source rows.
    expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));
    element.catalog = Array.from({ length: COLLECTION_LIMIT + 5 }, (_, index) => String(index));
    expect(element.catalog!.length).to.equal(1024);
    expect(element.catalog!.at(-1)).to.equal('1023');
  });

  it('detaches and recursively freezes schema records and arrays in emitted details', async () => {
    const schema = {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: ['string', 'null'] },
      },
    };
    const element = (await fixture(
      html`<lr-json-schema-viewer .schema=${schema}></lr-json-schema-viewer>`,
    )) as LyraJsonSchemaViewer;
    schema.required.push('later');
    schema.properties['query'].type.push('number');

    const pending = oneEvent(element, 'lr-schema-select');
    (element.shadowRoot!.querySelector('[data-path="/properties/query"]') as HTMLButtonElement).click();
    const event = (await pending) as CustomEvent<{
      readonly schemaPath: string;
      readonly schema: { readonly type: readonly string[] };
    }>;

    expect(event.detail.schemaPath).to.equal('/properties/query');
    expect(event.detail.schema.type).to.deep.equal(['string', 'null']);
    // The node already belongs to the element's frozen snapshot, so the event carries it by identity
    // (still detached from the caller's mutated source above).
    expect(event.detail.schema === element.schema!.properties!['query']).to.equal(true);
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(Object.isFrozen(event.detail.schema)).to.equal(true);
    expect(Object.isFrozen(event.detail.schema.type)).to.equal(true);
  });

  it('detaches and freezes arrays in feedback event details', async () => {
    const reasons = [{ id: 'wrong', label: 'Factually wrong' }];
    const element = (await fixture(
      html`<lr-message-feedback .detail=${{ reasons }}></lr-message-feedback>`,
    )) as LyraMessageFeedback;
    reasons.push({ id: 'later', label: 'Added after assignment' });
    (element.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement).click();
    await element.updateComplete;
    (element.shadowRoot!.querySelector('[part="reasons"] lr-chip') as HTMLElement).dispatchEvent(
      new CustomEvent('lr-change-request', {
        detail: { selected: true },
        bubbles: true,
        composed: true,
      }),
    );
    await element.updateComplete;

    const pending = oneEvent(element, 'lr-feedback-submit-request');
    (element.shadowRoot!.querySelector('[part="submit-button"]') as HTMLButtonElement).click();
    const event = (await pending) as CustomEvent<{
      readonly rating: 'down';
      readonly reasonIds: readonly string[];
      readonly comment: string;
    }>;

    expect(event.detail.reasonIds).to.deep.equal(['wrong']);
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(Object.isFrozen(event.detail.reasonIds)).to.equal(true);
  });
});
