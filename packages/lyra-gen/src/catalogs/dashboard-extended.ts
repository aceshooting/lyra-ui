import { literalAdapter } from '../literal-adapter.js';
import type { LyraGenComponent, LyraGenNode, LyraGenSchema } from '../types.js';
import { array, boolean, choice, count, documentation, label, number, object, scalar, string } from './shared.js';

/**
 * Extended dashboard visualizations, viewers, layout, conversation and driving control roles.
 * Kept outside `liveDashboardCatalog` so lean live-chat bundles stay compact.
 */
const example = (id: string, type: string, props: Record<string, unknown>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type, props, ...extra } as LyraGenNode);
const identity: LyraGenSchema = { type: 'string', minLength: 1, maxLength: 128 };
const nonNegative: LyraGenSchema = { type: 'number', minimum: 0, maximum: 1e12 };
const timestampMs: LyraGenSchema = { type: 'number', minimum: 0, maximum: 8.64e15 };
const minItems = (schema: LyraGenSchema, minimum: number): LyraGenSchema => ({ ...schema, minItems: minimum } as LyraGenSchema);
const hint = string(512);
const fieldSize = choice('s', 'm', 'l');
const labelDisplay = choice('visible', 'hidden');
const controlName = { required: true, properties: ['label'] } as const;
const openScalarFields: LyraGenSchema = {
  type: 'object',
  properties: {},
  additionalProperties: scalar,
  maxProperties: 32,
  propertyNames: { type: 'string', maxLength: 128 },
};

const waterfallStep = object({
  id: identity,
  label,
  value: number,
  kind: choice('delta', 'subtotal', 'total'),
  note: string(256),
}, ['label', 'value']);

const flameFields = {
  id: identity,
  name: label,
  value: nonNegative,
  selfValue: nonNegative,
  baselineValue: nonNegative,
  category: string(64),
  detail: string(256),
} as const;
const flameLeaf = object(flameFields, ['name', 'value']);
const flameBranch = object({ ...flameFields, children: array(flameLeaf, 40) }, ['name', 'value']);
const flameMid = object({ ...flameFields, children: array(flameBranch, 40) }, ['name', 'value']);
const flameRoot = object({ ...flameFields, children: array(flameMid, 40) }, ['name', 'value']);

const logLevel = choice('trace', 'debug', 'info', 'warn', 'error', 'fatal');
const logEntry = object({
  id: identity,
  timestamp: { anyOf: [string(64), timestampMs] },
  level: logLevel,
  source: string(128),
  message: string(2048),
  note: string(256),
  fields: openScalarFields,
}, ['message']);

const commentReaction = object({
  emoji: string(16),
  label: string(128),
  count: count(1_000_000),
  reacted: boolean,
}, ['emoji', 'count']);
const commentEntry = object({
  id: identity,
  parentId: { anyOf: [identity, { type: 'null' }] },
  author: label,
  authorBadge: string(64),
  avatarInitials: string(4),
  timestamp: string(64),
  body: string(4096),
  edited: boolean,
  reactions: array(commentReaction, 16),
}, ['id', 'author', 'body']);

const treeNodeFields = {
  id: identity,
  label,
  value: string(128),
  disabled: boolean,
  selectable: boolean,
  description: string(256),
} as const;
const treeSelectLeaf = object(treeNodeFields, ['id', 'label']);
const treeSelectBranch = object({ ...treeNodeFields, children: array(treeSelectLeaf, 50) }, ['id', 'label']);
const treeSelectRoot = object({ ...treeNodeFields, children: array(treeSelectBranch, 50) }, ['id', 'label']);

const searchOperator = choice(':', '!=', '>', '>=', '<', '<=');
const searchFacetOption = object({ value: string(128), label, description: string(256) }, ['value']);
const searchFacet = object({
  key: identity,
  label,
  description: string(256),
  operators: array(searchOperator, 6),
  options: array(searchFacetOption, 50),
  negated: boolean,
}, ['key']);

const keyValueEntry = object({
  id: identity,
  key: string(128),
  value: string(1024),
  enabled: boolean,
  description: string(256),
  readonly: boolean,
}, ['key', 'value']);

/**
 * The edited entries without the `secret: false` the control reports on every entry. `secret` is not
 * part of the schema, so an entry that is marked secret keeps its flag and is refused.
 */
const nonSecretEntries = (event: Event): unknown => {
  const entries: unknown = (event.currentTarget as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(entries)) return undefined;
  return entries.map((entry: Readonly<Record<string, unknown>>) => {
    if (entry?.['secret'] !== false) return entry;
    const { secret: _secret, ...rest } = entry;
    return rest;
  });
};

const transferItem = object({
  value: identity,
  label,
  description: string(256),
  group: string(128),
  disabled: boolean,
}, ['value', 'label']);

export const dashboardExtendedRoles: Readonly<Record<string, LyraGenComponent>> = Object.freeze({
  'waterfall-chart': {
    tag: 'lr-waterfall-chart',
    properties: {
      label,
      steps: minItems(array(waterfallStep, 200), 1),
      orientation: choice('vertical', 'horizontal'),
      withoutConnectors: boolean,
      withoutValues: boolean,
      withDataTable: boolean,
      selectedId: string(128),
      emptyLabel: label,
    },
    elementProperties: { selectedId: 'selectedKey' },
    required: ['label', 'steps'],
    accessibleName: controlName,
    minimumBlockSize: '14rem',
    useWhen: 'Show a sequential bridge of positive and negative deltas into subtotal and total bars, such as variance or attribution.',
    examples: [example('arr-bridge', 'waterfall-chart', {
      label: 'Quarterly ARR bridge',
      steps: [
        { id: 'open', label: 'Opening', value: 1200, kind: 'total' },
        { id: 'new', label: 'New', value: 420, kind: 'delta' },
        { id: 'churn', label: 'Churn', value: -165, kind: 'delta' },
        { id: 'close', label: 'Ending', value: 1455, kind: 'total' },
      ],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-waterfall-chart.js'),
    documentation: documentation('lr-waterfall-chart'),
  },
  'flame-graph': {
    tag: 'lr-flame-graph',
    properties: {
      label,
      data: flameRoot,
      mode: choice('flame', 'icicle'),
      unit: string(32),
      search: string(128),
      differential: boolean,
      focusedId: string(128),
      withDataTable: boolean,
    },
    elementProperties: { search: 'query' },
    required: ['label', 'data'],
    accessibleName: controlName,
    minimumBlockSize: '16rem',
    useWhen: 'Show hierarchical CPU, latency, token or cost profiles up to four levels deep as a zoomable flame or icicle graph.',
    examples: [example('trace-flame', 'flame-graph', {
      label: 'Agent latency profile',
      unit: 'ms',
      data: {
        id: 'root',
        name: 'agentRun',
        value: 420,
        children: [
          { id: 'plan', name: 'planSteps', value: 120, category: 'llm' },
          { id: 'tools', name: 'executeTools', value: 280, category: 'tool' },
        ],
      },
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-flame-graph.js'),
    documentation: documentation('lr-flame-graph'),
  },
  'log-viewer': {
    tag: 'lr-log-viewer',
    properties: {
      label,
      entries: array(logEntry, 500),
      levels: array(logLevel, 6),
      search: string(256),
      regex: boolean,
      follow: boolean,
      wrap: boolean,
      timestampFormat: choice('time', 'datetime'),
      withoutTimestamps: boolean,
      withoutSources: boolean,
      withoutToolbar: boolean,
      withoutCopy: boolean,
      withoutExport: boolean,
      emptyLabel: label,
    },
    elementProperties: { search: 'query' },
    required: ['label', 'entries'],
    accessibleName: controlName,
    minimumBlockSize: '16rem',
    useWhen: 'Display up to 500 structured log entries with severity filters, search and expandable scalar fields.',
    examples: [example('runtime-logs', 'log-viewer', {
      label: 'Worker logs',
      entries: [
        { id: 'e1', timestamp: '2026-11-24T09:00:00Z', level: 'info', source: 'worker', message: 'Job started', fields: { jobId: 'job-42' } },
        { id: 'e2', timestamp: '2026-11-24T09:00:03Z', level: 'warn', source: 'worker', message: 'Retrying upstream request', fields: { attempt: 2 } },
      ],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-log-viewer.js'),
    documentation: documentation('lr-log-viewer'),
  },
  'diagram-viewer': {
    tag: 'lr-diagram-viewer',
    properties: {
      label,
      code: string(16384),
      format: choice('auto', 'mermaid', 'flowchart', 'sequence'),
      zoom: { type: 'number', minimum: 0.25, maximum: 4 },
      showSource: boolean,
      withoutToolbar: boolean,
    },
    elementProperties: { showSource: 'withSource' },
    required: ['label', 'code'],
    accessibleName: controlName,
    minimumBlockSize: '14rem',
    useWhen: 'Render sanitized flowchart or sequence diagrams from Mermaid-style text with pan, zoom and source toggle.',
    examples: [example('deploy-flow', 'diagram-viewer', {
      label: 'Deploy workflow',
      format: 'flowchart',
      code: 'flowchart TD\n  A[Build] --> B{Tests pass?}\n  B -->|Yes| C(Deploy)\n  B -->|No| D[Alert]',
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-diagram-viewer.js'),
    documentation: documentation('lr-diagram-viewer'),
  },
  barcode: {
    tag: 'lr-barcode',
    properties: {
      label,
      value: { type: 'string', minLength: 1, maxLength: 256 },
      format: choice('code128', 'ean13', 'ean8', 'upca', 'code39', 'itf14', 'codabar'),
      withoutValueText: boolean,
      width: { type: 'number', minimum: 1, maximum: 20 },
      height: { type: 'number', minimum: 16, maximum: 600 },
      margin: { type: 'number', minimum: 0, maximum: 50 },
      checkDigit: boolean,
      bearerBars: boolean,
    },
    required: ['label', 'value'],
    accessibleName: controlName,
    useWhen: 'Encode an identifier or SKU as a crisp inline SVG 1D barcode (Code 128, EAN, UPC, Code 39, ITF-14 or Codabar).',
    examples: [example('sku-code', 'barcode', { label: 'Invoice barcode', format: 'code128', value: 'INV-2026-0042' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-barcode.js'),
    documentation: documentation('lr-barcode'),
  },
  masonry: {
    tag: 'lr-masonry',
    properties: {
      label,
      columns: { anyOf: [choice('auto'), count(12, 1)] },
      minColumnWidth: { type: 'number', minimum: 80, maximum: 1200 },
      packing: choice('balanced', 'sequential'),
    },
    children: true,
    useWhen: 'Arrange variable-height cards or summaries into responsive balanced or sequential masonry columns.',
    examples: [example('notes-wall', 'masonry', { label: 'Highlights', minColumnWidth: 240 }, {
      children: [
        example('note-1', 'card', {}, { children: [{ id: 'n1-t', type: 'text', text: 'Latency dropped 18%.' }] }),
        example('note-2', 'card', {}, { children: [{ id: 'n2-t', type: 'text', text: 'Cache hit ratio reached 94%.' }] }),
      ],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-masonry.js'),
    documentation: documentation('lr-masonry'),
  },
  'comment-thread': {
    tag: 'lr-comment-thread',
    properties: {
      label,
      comments: array(commentEntry, 200),
      resolved: boolean,
      maxDepth: count(10),
    },
    required: ['label', 'comments'],
    accessibleName: controlName,
    hostProperties: ['withoutReply', 'readonly'],
    // Generated comment threads are read-only transcripts; replying and mutating stay host-owned.
    prepareProperties: literalAdapter(props => ({ ...props, withoutReply: true, readonly: true })),
    useWhen: 'Show a read-only discussion or review transcript of up to 200 threaded comments linked by parentId.',
    examples: [example('review-thread', 'comment-thread', {
      label: 'Design review',
      comments: [
        { id: 'c1', author: 'Ada Lovelace', timestamp: '2026-11-24T10:15:00Z', body: 'Should we bound the cache size?' },
        { id: 'c2', parentId: 'c1', author: 'Grace Hopper', timestamp: '2026-11-24T10:20:00Z', body: 'Added an LRU ceiling of 256 entries.' },
      ],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-comment-thread.js'),
    documentation: documentation('lr-comment-thread'),
  },
  'tree-select': {
    tag: 'lr-tree-select',
    properties: {
      label,
      hint,
      errorText: hint,
      nodes: minItems(array(treeSelectRoot, 50), 1),
      // With `multiple` the control reports an array here, also through a state binding.
      value: { anyOf: [string(128), array(string(128), 50)] },
      values: array(string(128), 50),
      multiple: boolean,
      cascade: choice('none', 'down', 'both'),
      leafOnly: boolean,
      searchable: boolean,
      clearable: boolean,
      placeholder: string(256),
      maxTagCount: count(20),
      required: boolean,
      disabled: boolean,
      readonly: boolean,
      labelDisplay,
      size: fieldSize,
    },
    required: ['label', 'nodes'],
    hostState: ['errorText'],
    interactive: true,
    accessibleName: controlName,
    bindings: {
      value: { event: 'lr-change', property: 'value' },
      values: { event: 'lr-change', property: 'values' },
    },
    // The mounted control keeps one value until `multiple` is on, so that is set before the selection.
    prepareProperties: literalAdapter(props => (props['multiple'] === undefined ? props : { multiple: props['multiple'], ...props })),
    fieldPurpose: 'general',
    useWhen: 'Pick one or more values from a hierarchy up to three levels deep, such as departments or categories.',
    examples: [example('dept-picker', 'tree-select', {
      label: 'Department',
      searchable: true,
      nodes: [{ id: 'eng', label: 'Engineering', children: [{ id: 'eng-fe', label: 'Frontend' }, { id: 'eng-be', label: 'Backend' }] }],
      value: 'eng-fe',
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-tree-select.js'),
    documentation: documentation('lr-tree-select'),
  },
  'search-query-input': {
    tag: 'lr-search-query-input',
    properties: {
      label,
      hint,
      errorText: hint,
      value: string(1024),
      facets: array(searchFacet, 24),
      placeholder: string(256),
      clearable: boolean,
      maxTokens: count(200, 1),
      required: boolean,
      disabled: boolean,
      readonly: boolean,
      labelDisplay,
      size: fieldSize,
    },
    required: ['label'],
    hostState: ['errorText'],
    interactive: true,
    accessibleName: controlName,
    events: ['lr-search'],
    bindings: { value: { event: 'lr-change', property: 'value' } },
    fieldPurpose: 'general',
    useWhen: 'Enter a tokenized facet search query (such as status:open latency:>=250) with autocomplete facets.',
    examples: [example('record-filter', 'search-query-input', {
      label: 'Filter records',
      placeholder: 'status:open latency:>=250',
      clearable: true,
      facets: [{ key: 'status', label: 'Status', options: [{ value: 'open' }, { value: 'closed' }] }],
      value: 'status:open',
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-search-query-input.js'),
    documentation: documentation('lr-search-query-input'),
  },
  'key-value-input': {
    tag: 'lr-key-value-input',
    properties: {
      label,
      hint,
      errorText: hint,
      entries: array(keyValueEntry, 100),
      value: string(16384),
      valueFormat: choice('json', 'env'),
      allowDuplicates: boolean,
      allowDisable: boolean,
      allowReorder: boolean,
      maxEntries: count(100, 1),
      keyPlaceholder: string(128),
      valuePlaceholder: string(128),
      required: boolean,
      disabled: boolean,
      readonly: boolean,
      labelDisplay,
      size: fieldSize,
    },
    elementProperties: { allowReorder: 'reorderable' },
    required: ['label'],
    hostState: ['errorText'],
    interactive: true,
    accessibleName: controlName,
    bindings: {
      value: { event: 'lr-change', property: 'value' },
      entries: { event: 'lr-change', property: 'entries', fromEvent: nonSecretEntries },
    },
    fieldPurpose: 'general',
    useWhen: 'Edit non-secret key-value configuration pairs such as tags, headers or parameters.',
    examples: [example('headers-input', 'key-value-input', {
      label: 'Request parameters',
      entries: [{ id: 'p1', key: 'region', value: 'eu-west' }, { id: 'p2', key: 'tier', value: 'standard' }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-key-value-input.js'),
    documentation: documentation('lr-key-value-input'),
  },
  'transfer-list': {
    tag: 'lr-transfer-list',
    properties: {
      label,
      hint,
      errorText: hint,
      items: minItems(array(transferItem, 500), 1),
      value: array(identity, 500),
      searchable: boolean,
      allowReorder: boolean,
      availableLabel: label,
      selectedLabel: label,
      withoutCounts: boolean,
      required: boolean,
      disabled: boolean,
      readonly: boolean,
      labelDisplay,
    },
    elementProperties: { allowReorder: 'reorderable' },
    required: ['label', 'items'],
    hostState: ['errorText'],
    interactive: true,
    accessibleName: controlName,
    bindings: { value: { event: 'lr-change', property: 'value' } },
    fieldPurpose: 'general',
    useWhen: 'Move items between Available and Selected lists, such as visible columns or assigned roles.',
    examples: [example('column-picker', 'transfer-list', {
      label: 'Visible columns',
      searchable: true,
      items: [
        { value: 'region', label: 'Region', group: 'Dimensions' },
        { value: 'revenue', label: 'Revenue', group: 'Metrics' },
        { value: 'margin', label: 'Margin', group: 'Metrics' },
      ],
      value: ['region', 'revenue'],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-transfer-list.js'),
    documentation: documentation('lr-transfer-list'),
  },
} satisfies Record<string, LyraGenComponent>);
