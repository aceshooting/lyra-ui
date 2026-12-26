import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, dashboardRoleNames, initialCatalog, liveDashboardCatalog, liveDashboardRoles } from '../catalog.js';
import { validateView } from '../runtime.js';
import { resolveLimits, validateSchema } from '../schema.js';
import type { JsonValue, LyraGenNode } from '../types.js';

const EXTENDED_ROLES = [
  'waterfall-chart', 'flame-graph', 'log-viewer', 'diagram-viewer', 'barcode',
  'masonry', 'comment-thread', 'tree-select', 'search-query-input', 'key-value-input', 'transfer-list',
] as const;

const FOCUSABLE_EXTENDED_ROLES = [
  'waterfall-chart', 'flame-graph', 'log-viewer', 'diagram-viewer', 'comment-thread',
  'tree-select', 'search-query-input', 'key-value-input', 'transfer-list',
] as const;

const overlay = dashboardCatalog();
const view = (root: LyraGenNode) => ({
  version: '1' as const,
  catalog: { id: overlay.id, version: overlay.version },
  surfaceId: 'extended-test',
  revision: 0,
  root,
});
const accepts = (root: LyraGenNode): void => {
  const result = validateView(view(root), overlay);
  assert.ok(result.ok, `${root.type}: ${JSON.stringify(result.diagnostics)}`);
};
const rejects = (root: LyraGenNode): void => {
  assert.equal(validateView(view(root), overlay).ok, false, `expected reject: ${JSON.stringify(root)}`);
};
const node = (type: string, props: Record<string, JsonValue>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({
  id: 'n',
  type,
  props,
  ...extra,
});

test('all eleven extended roles exist in dashboardCatalog and stay out of initialCatalog and liveDashboardCatalog', () => {
  for (const role of EXTENDED_ROLES) {
    assert.ok(dashboardRoleNames.includes(role), `dashboardRoleNames includes ${role}`);
    assert.ok(Object.hasOwn(overlay.components, role), `dashboardCatalog includes ${role}`);
    assert.equal(Object.hasOwn(initialCatalog.components, role), false, `initialCatalog omits ${role}`);
    assert.equal(Object.hasOwn(liveDashboardCatalog.components, role), false, `liveDashboardCatalog omits ${role}`);
    assert.equal(liveDashboardRoles.includes(role), false, `liveDashboardRoles omits ${role}`);
    const component = overlay.components[role]!;
    assert.ok(component.useWhen && component.examples?.length, `${role} has useWhen and examples`);
    for (const example of component.examples!) accepts(example);
  }
});

test('extended roles enforce bounded schemas and refuse unsafe or host-owned members', () => {
  // waterfall-chart refuses raw color, formatValue callback, and deprecated aliases.
  rejects(node('waterfall-chart', { label: 'Bad', steps: [] }));
  rejects(node('waterfall-chart', { label: 'Bad', steps: [{ label: 'A', value: 1, color: 'red' }] }));
  rejects(node('waterfall-chart', { label: 'Bad', steps: [{ label: 'A', value: 1 }], formatValue: 'x => x' }));
  rejects(node('waterfall-chart', { label: 'Bad', steps: [{ label: 'A', value: 1 }], showConnectors: false }));

  // flame-graph refuses negative values and deprecated showTable.
  rejects(node('flame-graph', { label: 'Bad', data: { name: 'root', value: -1 } }));
  rejects(node('flame-graph', { label: 'Bad', data: { name: 'root', value: 10 }, showTable: true }));

  // log-viewer refuses deprecated aliases and oversized entries.
  rejects(node('log-viewer', { label: 'Bad', entries: [], showTimestamps: false }));
  rejects(node('log-viewer', { label: 'Bad', entries: [{ message: 'ok', fields: { href: 'https://evil.test' } }] }));

  // diagram-viewer refuses deprecated showToolbar and out-of-range zoom.
  rejects(node('diagram-viewer', { label: 'Bad', code: 'flowchart TD\n A-->B', showToolbar: false }));
  rejects(node('diagram-viewer', { label: 'Bad', code: 'flowchart TD\n A-->B', zoom: 10 }));

  // barcode refuses raw colors, empty value, and deprecated displayValue.
  rejects(node('barcode', { label: 'Bad', value: '' }));
  rejects(node('barcode', { label: 'Bad', value: '1234', fill: '#000' }));
  rejects(node('barcode', { label: 'Bad', value: '1234', displayValue: false }));

  // masonry refuses raw CSS gap and out-of-range column counts.
  accepts(node('masonry', { columns: 3, packing: 'sequential' }));
  rejects(node('masonry', { columns: 20 }));
  rejects(node('masonry', { gap: '10px' }));

  // comment-thread refuses avatarSrc, editable/deletable, and forces host-owned withoutReply/readonly.
  rejects(node('comment-thread', { label: 'Bad', comments: [{ id: 'c1', author: 'A', body: 'hi', avatarSrc: 'https://evil.test/a.png' }] }));
  rejects(node('comment-thread', { label: 'Bad', comments: [{ id: 'c1', author: 'A', body: 'hi', editable: true }] }));
  rejects(node('comment-thread', { label: 'Bad', comments: [], withoutReply: false }));
  const threadComp = overlay.components['comment-thread']!;
  const prepared = threadComp.prepareProperties!({ label: 'Review', comments: [] }, { locale: 'en' });
  assert.equal(prepared['withoutReply'], true);
  assert.equal(prepared['readonly'], true);

  // tree-select takes one value, or an array in multiple mode; it refuses loadChildren and empty nodes.
  const treeNodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  accepts(node('tree-select', { label: 'Good', nodes: treeNodes, value: 'a' }));
  accepts(node('tree-select', { label: 'Good', nodes: treeNodes, multiple: true, value: ['a', 'b'] }));
  rejects(node('tree-select', { label: 'Bad', nodes: treeNodes, value: 1 }));
  rejects(node('tree-select', { label: 'Bad', nodes: [] }));
  rejects(node('tree-select', { label: 'Bad', nodes: [{ id: 'a', label: 'A' }], loadChildren: 'fn' }));

  // search-query-input refuses invalid operators.
  rejects(node('search-query-input', { label: 'Bad', facets: [{ key: 's', operators: ['~=' as never] }] }));

  // key-value-input refuses allowSecret, secret entries, and keyPattern regex.
  rejects(node('key-value-input', { label: 'Bad', allowSecret: true }));
  rejects(node('key-value-input', { label: 'Bad', entries: [{ key: 'K', value: 'V', secret: true }] }));
  rejects(node('key-value-input', { label: 'Bad', keyPattern: '.*' }));

  // transfer-list refuses empty items and deprecated showCounts.
  rejects(node('transfer-list', { label: 'Bad', items: [] }));
  rejects(node('transfer-list', { label: 'Bad', items: [{ value: 'a', label: 'A' }], showCounts: false }));
});

test('a11y.hidden is stripped from ancestors containing any focusable extended role', () => {
  for (const role of FOCUSABLE_EXTENDED_ROLES) {
    const sample = overlay.components[role]!.examples![0]!;
    const result = validateView(view({ id: 'wrap', type: 'stack', a11y: { hidden: true }, children: [sample] }), overlay);
    assert.ok(result.ok, role);
    assert.equal(result.value.root.a11y?.hidden, undefined, `${role}: hidden stripped`);
    assert.ok(result.diagnostics.some(item => item.code === 'a11y.hidden-focus'), `${role}: warning emitted`);
  }
});

test('edited key-value entries fit their schema without the reported secret flag, and a secret entry never does', () => {
  const role = overlay.components['key-value-input']!;
  const edited = (entries: unknown): unknown => role.bindings!['entries']!.fromEvent!({ currentTarget: { entries } } as unknown as Event, undefined);
  const fits = (value: unknown): boolean => validateSchema(value, role.properties['entries']!, resolveLimits()).ok;
  const row = { id: 'p', key: 'region', value: 'eu', enabled: true };
  assert.deepEqual(edited([{ ...row, secret: false }]), [row]);
  assert.equal(fits(edited([{ ...row, secret: false }])), true);
  assert.equal(fits(edited([row, { ...row, id: 'q', secret: true }])), false);
  assert.equal(fits(edited([null])), false);
  assert.equal(edited(undefined), undefined);
});
