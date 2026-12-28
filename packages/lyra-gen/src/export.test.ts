import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalogExportPolicy, exportLyraTemplate } from './export.js';
import type { DashboardExportPolicy } from './export.js';
import type { JsonValue, LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = { id: 'public', version: '1', components: {
  text: { tag: 'p', properties: {}, text: true },
  card: { tag: 'lr-card', properties: { appearance: { type: 'string' }, data: { type: 'array', items: { type: 'number' } } }, children: true },
} };
const policy: DashboardExportPolicy = {
  components: { text: { tag: 'p', properties: [] }, card: { tag: 'lr-card', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: ['appearance', 'data'] } },
  allowProperty: (_node, name) => name !== 'data', allowText: () => true,
};
const view: LyraGenView = { version: '1', catalog: { id: 'public', version: '1' }, surfaceId: 'dashboard', revision: 1, root: { id: 'panel', type: 'card', props: { appearance: 'outlined', data: [42] }, children: [{ id: 'label', type: 'text', text: 'Hello <script>danger</script> ${alert(1)} `world`' }] } };
test('export contains public imports and only individually approved literal values', () => {
  const result = exportLyraTemplate(view, catalog, policy);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.imports, ['@aceshooting/lyra-ui/components/lr-card.js']);
  assert.match(result.value.code, /\.appearance=\$\{"outlined"\}/);
  assert.ok(result.value.code.includes('\\u003cscript>danger\\u003c/script>'));
  assert.ok(result.value.code.includes('\\u003cscript>'));
  assert.ok(!result.value.code.includes('<script>'));
  assert.ok(!result.value.code.includes('[42]'));
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === 'export.redacted'));
});
test('export rejects arbitrary imports, unsafe tags, undeclared props and incompatible catalog versions', () => {
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, components: { ...policy.components, card: { tag: 'lr-card', import: 'https://example.test/code.js', properties: ['appearance'] } } }).ok, false);
  assert.equal(exportLyraTemplate({ ...view, catalog: { id: 'public', version: '2' } }, catalog, policy).ok, false);
  assert.equal(exportLyraTemplate({ ...view, root: { id: 'x', type: 'card', props: { onclick: 'alert(1)' } } }, catalog, policy).ok, false);
  assert.equal(exportLyraTemplate(view, { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, tag: 'script' } } }, { ...policy, components: { ...policy.components, card: { tag: 'script', properties: [] } } }).ok, false);
});
test('text is omitted unless the host approves it, and accessors are never invoked', () => {
  const result = exportLyraTemplate(view, catalog, { ...policy, allowText: () => false });
  assert.equal(result.ok, true);
  if (result.ok) assert.ok(!result.value.code.includes('Hello'));
  let getterCalls = 0;
  const malicious = { ...view, get revision() { getterCalls++; return 2; } };
  assert.equal(exportLyraTemplate(malicious, catalog, policy).ok, false);
  assert.equal(getterCalls, 0);
});
test('bounded export rejects a deeply nested or duplicate-identity input', () => {
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, maxNodes: 1 }).ok, false);
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, maxBytes: 10 }).ok, false);
  assert.equal(exportLyraTemplate({ ...view, root: { id: 'panel', type: 'card', children: [{ id: 'panel', type: 'text', text: 'Duplicate' }] } }, catalog, policy).ok, false);
});
test('export preserves trusted structural styles and rejects redacted required accessible names', () => {
  const namedCatalog: LyraGenCatalog = { ...catalog, components: { ...catalog.components, text: { ...catalog.components['text']!, accessibleName: { required: true, text: true } } } };
  assert.equal(exportLyraTemplate(view, namedCatalog, { ...policy, allowText: () => false }).ok, false);
  const result = exportLyraTemplate(view, catalog, policy);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.value.code.includes('export const dashboardStyles = css`'));
    assert.ok(result.value.code.includes('gap: var(--lr-space-m)'));
    assert.ok(result.value.code.includes('data-gen-type=${"card"}'));
  }
});
test('only the reviewed public table adapter is emitted; arbitrary host adapters reject', () => {
  const adaptedCatalog: LyraGenCatalog = { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, prepareProperties: props => props } } };
  const result = exportLyraTemplate(view, adaptedCatalog, policy);
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes('no qualified static export')));
});


test('formatted table export refuses silently different locale presentation', async () => {
  const { initialCatalog } = await import('./catalog.js');
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'formatted', revision: 0, root: { id: 'records', type: 'table', props: { caption: 'Records', columns: [{ key: 'c0', label: 'Count', format: { kind: 'number' } }], rows: [{ c0: 1234.5 }] } } };
  const result = exportLyraTemplate(document, initialCatalog, { components: { table: { tag: 'lr-table', import: '@aceshooting/lyra-ui/components/lr-table.js', properties: ['caption', 'columns', 'rows'] } }, allowText: () => true, allowProperty: () => true });
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes('host locale')));
});

test('data-grid export keeps unformatted columns and refuses formatted ones', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const grid = (column: Record<string, unknown>): LyraGenView => ({ version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'grid', revision: 0, root: { id: 'orders', type: 'data-grid', props: { label: 'Orders', columns: [column], data: [{ c0: 1234.5 }] } } } as LyraGenView);
  const gridPolicy: DashboardExportPolicy = { components: { 'data-grid': { tag: 'lr-data-grid', import: '@aceshooting/lyra-ui/components/lr-data-grid.js', properties: ['label', 'columns', 'data'] } }, allowText: () => true, allowProperty: () => true };
  const plain = exportLyraTemplate(grid({ field: 'c0', label: 'Total', width: 120 }), overlay, gridPolicy);
  assert.equal(plain.ok, true, JSON.stringify(plain.diagnostics));
  const formatted = exportLyraTemplate(grid({ field: 'c0', label: 'Total', format: { kind: 'number', style: 'currency', currency: 'EUR' } }), overlay, gridPolicy);
  assert.equal(formatted.ok, false);
  assert.ok(formatted.diagnostics.some(diagnostic => diagnostic.message.includes('host locale')));
});

test('a computed format-date time zone passes the export allowlist and policy', async () => {
  const { answerBlocksCatalog, dashboardCatalog, initialCatalog } = await import('./catalog.js');
  const find = (role: string) => [initialCatalog, answerBlocksCatalog(), dashboardCatalog()].map(source => source.components[role]).find(Boolean)!;
  const catalog: LyraGenCatalog = { id: 'dates', version: '1', components: { 'format-date': find('format-date') } };
  const document: LyraGenView = { version: '1', catalog: { id: 'dates', version: '1' }, surfaceId: 'dates', revision: 0, root: { id: 'due', type: 'format-date', props: { date: '2026-12-01' } } };
  const component = { tag: 'lr-format-date', import: '@aceshooting/lyra-ui/components/lr-format-date.js' };
  const denied = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date', 'timeZone'] } }, allowText: () => true, allowProperty: (_node, name) => name !== 'timeZone' });
  assert.equal(denied.ok, true);
  assert.doesNotMatch(denied.ok ? denied.value.code : '', /timeZone/u);
  const unlisted = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date'] } }, allowText: () => true, allowProperty: () => true });
  assert.doesNotMatch(unlisted.ok ? unlisted.value.code : '', /timeZone/u);
  const allowed = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date', 'timeZone'] } }, allowText: () => true, allowProperty: () => true });
  assert.match(allowed.ok ? allowed.value.code : '', /\.timeZone=/u);
});

test('exports write the element name of a mapped property and are approved by its schema name', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const source = dashboardCatalog();
  const document: LyraGenView = { version: '1', catalog: { id: source.id, version: source.version }, surfaceId: 'mapped', revision: 0, root: { id: 'root', type: 'stack', children: [
    { id: 'bars', type: 'bar-list', props: { label: 'Regions', selectable: true, selected: 'eu', items: [{ key: 'eu', label: 'Europe', value: 3 }] } },
    { id: 'ask', type: 'chat-composer', props: { accessibleLabel: 'Ask', readOnly: true, maxLength: 80 } },
  ] } };
  const names: string[] = [];
  const allowProperty = (_node: unknown, name: string): boolean => { names.push(name); return true; };
  for (const [format, members, old] of [
    ['lit', ['.selectedKey=', '.readonly=', '.maxlength='], /\.(?:selected|readOnly|maxLength)=/u],
    ['html', ['"selectedKey": "eu"', '"readonly": true', '"maxlength": 80'], /"(?:selected|readOnly|maxLength)":/u],
  ] as const) {
    const result = exportLyraTemplate(document, source, createCatalogExportPolicy(source, { format, allowProperty }));
    assert.ok(result.ok, JSON.stringify(result.diagnostics));
    for (const member of members) assert.ok(result.value.code.includes(member), `${format} ${member}`);
    assert.doesNotMatch(result.value.code, old);
  }
  assert.ok(['selected', 'readOnly', 'maxLength'].every(name => names.includes(name)) && !names.includes('selectedKey'));
  const unsafe = { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, elementProperties: { appearance: 'innerHTML' } } } };
  assert.equal(exportLyraTemplate(view, unsafe, policy).ok, false);
});

test('a tracker category naming both a variant and a colour is not exported as written', async () => {
  const { answerBlocksCatalog, dashboardCatalog, initialCatalog } = await import('./catalog.js');
  const tracker = [initialCatalog, answerBlocksCatalog(), dashboardCatalog()].map(source => source.components['tracker']).find(Boolean)!;
  const catalog: LyraGenCatalog = { id: 'strip', version: '1', components: { tracker } };
  const document: LyraGenView = { version: '1', catalog: { id: 'strip', version: '1' }, surfaceId: 'strip', revision: 0, root: { id: 'uptime', type: 'tracker', props: { label: 'Uptime', categories: [{ id: 'up', variant: 'success', color: 'var(--lr-color-danger)', label: 'Up' }], items: [{ id: 'd1', categoryId: 'up', label: 'Day 1' }] } } };
  const result = exportLyraTemplate(document, catalog, { components: { tracker: { tag: 'lr-sequence-strip', import: '@aceshooting/lyra-ui/components/lr-sequence-strip.js', properties: ['label', 'categories', 'items'] } }, allowText: () => true, allowProperty: () => true });
  assert.equal(result.ok, false);
});

test('a role that always sets extra properties exports them, or says what the host has to approve', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const { isLiteralAdapter } = await import('./literal-adapter.js');
  const overlay = dashboardCatalog();
  const adapted = Object.entries(overlay.components).filter(([, component]) => isLiteralAdapter(component.prepareProperties));
  assert.deepEqual(adapted.map(([role]) => role).sort(), ['alert', 'comment-thread', 'entity-card', 'generation-metrics', 'graph', 'markdown', 'number-input', 'panel', 'period-picker', 'rating', 'stream-status', 'tree-select']);
  const mapping = (without?: string): DashboardExportPolicy['components'] => Object.fromEntries(Object.entries(overlay.components).map(([role, component]) => [role, {
    tag: component.tag, ...(component.tag.startsWith('lr-') ? { import: `@aceshooting/lyra-ui/components/${component.tag}.js` } : {}),
    properties: [...Object.keys(component.properties), ...(component.hostProperties ?? [])].filter(name => name !== without),
  }]));
  const permissive: DashboardExportPolicy = { components: mapping(), allowText: () => true, allowProperty: () => true };
  for (const [role, component] of adapted) {
    const props = component.examples![0]!.props ?? {};
    const document: LyraGenView = { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'fixed', revision: 0, root: { ...component.examples![0]!, props } };
    const exported = exportLyraTemplate(document, overlay, permissive);
    assert.equal(exported.ok, true, `${role}: ${JSON.stringify(exported.diagnostics)}`);
    const added = Object.keys(component.prepareProperties!(props)).filter(name => !Object.hasOwn(props, name));
    for (const name of added) {
      assert.ok(exported.ok && exported.value.code.includes(`.${name}=`), `${role} exports ${name}`);
      for (const strict of [{ ...permissive, components: mapping(name) }, { ...permissive, allowProperty: (_node: unknown, property: string) => property !== name }]) {
        const refused = exportLyraTemplate(document, overlay, strict);
        assert.equal(refused.ok, false, `${role} without ${name}`);
        assert.ok(refused.diagnostics.some(diagnostic => diagnostic.path.endsWith(`/props/${name}`) && diagnostic.message.startsWith('The component always sets this property')));
      }
    }
  }
});

test('an entity-card mapping written with the earlier property name still exports', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const document: LyraGenView = { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'card', revision: 0, root: overlay.components['entity-card']!.examples![0]! };
  const run = (listed: readonly string[], denied?: string) => {
    const asked: string[] = [];
    const result = exportLyraTemplate(document, overlay, {
      components: { 'entity-card': { tag: 'lr-entity-card', import: '@aceshooting/lyra-ui/components/lr-entity-card.js', properties: ['entity', 'communityLabel', 'headingLevel', ...listed] } },
      allowText: () => true, allowProperty: (_node, name) => { asked.push(name); return name !== denied; },
    });
    return { result, asked };
  };
  for (const [listed, name] of [[['withoutFocusButton'], 'withoutFocusButton'], [['withoutFocus'], 'withoutFocus'], [['withoutFocus', 'withoutFocusButton'], 'withoutFocus']] as const) {
    const { result, asked } = run(listed);
    assert.ok(result.ok && result.value.code.includes('.withoutFocus=${true}'), JSON.stringify(result.diagnostics));
    assert.deepEqual(asked.filter(item => item.startsWith('withoutFocus')), [name]);
    assert.equal(run(listed, name).result.ok, false);
  }
  assert.equal(run([]).result.ok, false);
});

test('createCatalogExportPolicy exports full dashboard boards, panel spans, runnable Lit elements and all seven planning roles', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const basePolicy = createCatalogExportPolicy(overlay, { elementTag: 'ops-dashboard' });
  const boardDoc: LyraGenView = {
    version: '1',
    catalog: { id: overlay.id, version: overlay.version },
    surfaceId: 'ops',
    revision: 1,
    root: {
      id: 'board',
      type: 'board',
      children: [
        { id: 'metrics', type: 'metric-row', children: [{ id: 's1', type: 'stat', props: { label: 'Orders', value: '142' } }] },
        {
          id: 'p1',
          type: 'panel',
          props: { label: 'Revenue', span: 2 },
          children: [overlay.components['data-view']!.examples![0]!],
        },
        {
          id: 'p2',
          type: 'panel',
          props: { label: 'Schedule', span: 'full' },
          children: [overlay.components['gantt']!.examples![0]!],
        },
      ],
    },
  };
  const litOut = exportLyraTemplate(boardDoc, overlay, basePolicy);
  assert.equal(litOut.ok, true, JSON.stringify(litOut.diagnostics));
  if (!litOut.ok) return;
  assert.ok(litOut.value.code.includes("import { LitElement, css, html } from 'lit';"));
  assert.ok(litOut.value.code.includes('@container lr-gen-board'));
  assert.ok(litOut.value.code.includes('<div data-gen-board-grid>'));
  assert.ok(litOut.value.code.includes('data-gen-panel-span=${"2"}'));
  assert.ok(litOut.value.code.includes('data-gen-panel-span=${"full"}'));
  assert.ok(!litOut.value.code.includes('.span='));
  assert.ok(litOut.value.code.includes("customElements.define('ops-dashboard'"));
  assert.ok(litOut.value.imports.includes('@aceshooting/lyra-ui/components/lr-widget.js'));
  assert.ok(litOut.value.imports.includes('@aceshooting/lyra-ui/components/lr-data-view.js'));
  assert.ok(litOut.value.imports.includes('@aceshooting/lyra-ui/components/lr-gantt.js'));

  // Reject invalid or lr-prefixed elementTag.
  assert.equal(exportLyraTemplate(boardDoc, overlay, createCatalogExportPolicy(overlay, { elementTag: 'lr-reserved' })).ok, false);
  assert.equal(exportLyraTemplate(boardDoc, overlay, createCatalogExportPolicy(overlay, { elementTag: 'notcustom' })).ok, false);
  for (const elementTag of ['font-face', 'annotation-xml', 'missing-glyph']) assert.equal(exportLyraTemplate(boardDoc, overlay, createCatalogExportPolicy(overlay, { elementTag })).ok, false, elementTag);

  // All 7 new roles export cleanly in both Lit and standalone HTML modes.
  for (const role of ['pivot-table', 'kanban', 'gantt', 'scheduler', 'time-strip', 'data-view', 'openapi-viewer']) {
    const sample = overlay.components[role]!.examples![0]!;
    const doc: LyraGenView = { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: role, revision: 0, root: sample };
    const lit = exportLyraTemplate(doc, overlay, createCatalogExportPolicy(overlay));
    assert.equal(lit.ok, true, `${role} lit: ${JSON.stringify(lit.diagnostics)}`);
    const htmlDoc = exportLyraTemplate(doc, overlay, createCatalogExportPolicy(overlay, { format: 'html', title: 'Export <script> & "Test"' }));
    assert.equal(htmlDoc.ok, true, `${role} html: ${JSON.stringify(htmlDoc.diagnostics)}`);
    if (htmlDoc.ok) {
      assert.ok(htmlDoc.value.code.startsWith('<!doctype html>'));
      assert.ok(htmlDoc.value.code.includes('<title>Export &lt;script&gt; &amp; &quot;Test&quot;</title>'));
      assert.ok(htmlDoc.value.code.includes(`<${overlay.components[role]!.tag}`));
      assert.ok(htmlDoc.value.code.includes(`import '@aceshooting/lyra-ui/components/${overlay.components[role]!.tag}.js';`));
    }
  }
});

test('HTML export safely escapes hostile text, attributes, slots and script payloads', () => {
  const htmlResult = exportLyraTemplate(view, catalog, { ...policy, format: 'html', title: 'Host </title><script>alert(1)</script>' });
  assert.equal(htmlResult.ok, true, JSON.stringify(htmlResult.diagnostics));
  if (!htmlResult.ok) return;
  assert.ok(htmlResult.value.code.startsWith('<!doctype html>'));
  assert.ok(!htmlResult.value.code.includes('<script>alert(1)</script>'));
  assert.ok(!htmlResult.value.code.includes('<script>danger</script>'));
  assert.ok(htmlResult.value.code.includes('&lt;script&gt;danger&lt;/script&gt;'));
  assert.ok(htmlResult.value.code.includes('<script type="module">'));
});

test('an export refuses what its policy, budgets or static form cannot carry, and says which', () => {
  const card = policy.components['card']!;
  const root = (extra: Partial<LyraGenView['root']>): LyraGenView => ({ ...view, root: { ...view.root, ...extra } as LyraGenView['root'] });
  const wide: LyraGenCatalog = { ...catalog, actions: { save: { payload: { type: 'object', properties: {} } } }, components: { ...catalog.components,
    card: { ...catalog.components['card']!, slots: ['', 'aside'], events: ['click'], properties: { ...catalog.components['card']!.properties, meta: { type: 'array', items: { type: 'array', items: { type: 'string' } } } } } } };
  const cases: [LyraGenView, LyraGenCatalog, DashboardExportPolicy, RegExp][] = [
    [view, catalog, { ...policy, format: 'pdf' as never }, /Unsupported export format/u],
    [view, catalog, { ...policy, maxNodes: 0 }, /export contract/u],
    [view, catalog, { ...policy, components: { text: policy.components['text']! } }, /not approved/u],
    [view, catalog, { ...policy, components: { ...policy.components, card: { ...card, tag: 'lr-other' } } }, /not approved/u],
    [view, catalog, { ...policy, components: { ...policy.components, text: { tag: 'p', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: [] } } }, /Structural elements/u],
    [view, { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, required: ['data'] } } }, policy, /Required property/u],
    [view, catalog, { ...policy, allowText: () => { throw new Error('host /srv/policy'); } }, /host policy failed/u],
  ];
  for (const [document, types, rules, message] of cases) {
    const result = exportLyraTemplate(document, types, rules);
    assert.equal(result.ok, false);
    assert.match(result.diagnostics.map(diagnostic => diagnostic.message).join(), message);
  }
  const open = { ...policy, components: { ...policy.components, card: { ...card, properties: [...card.properties, 'meta'] } }, allowProperty: () => true, allowText: (_node: unknown, text: string) => text !== 'Private' };
  const nested = exportLyraTemplate(root({ props: { meta: [['x']] } }), wide, open);
  assert.equal(nested.ok, true, JSON.stringify(nested.diagnostics));
  const result = exportLyraTemplate(root({ a11y: { description: 'Private' }, action: { name: 'save', payload: {} }, props: {}, children: [{ id: 'inner', type: 'card', slot: '' }, { id: 'aside', type: 'card', slot: 'aside' }] }), wide, { ...open, format: 'html' });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics.map(diagnostic => diagnostic.code).sort(), ['export.effects-omitted', 'export.redacted']);
  assert.match(result.ok ? result.value.code : '', / slot="aside"/u);
  const described = exportLyraTemplate(root({ a11y: { description: 'A "public" card' } }), wide, { ...open, format: 'html' });
  assert.ok(described.ok && described.value.code.includes('aria-description="A &quot;public&quot; card"'));
});

test('standalone HTML carries panel spans, table columns and only the scripts it needs', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const html = (root: LyraGenView['root']): string => {
    const result = exportLyraTemplate({ version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'ops', revision: 1, root }, overlay, createCatalogExportPolicy(overlay, { format: 'html', maxNodes: 50, maxBytes: 100_000 }));
    assert.ok(result.ok, JSON.stringify(result.diagnostics));
    return result.value.code;
  };
  const board = html({ id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'Days', span: 2 }, children: [{ id: 't', type: 'table', props: { caption: 'Days', columns: [{ key: 'c0', label: 'Day' }], rows: [{ c0: 'Mon' }] } }] }] });
  assert.match(board, /data-gen-panel-span="2"/u);
  assert.match(board, /function dashboardTableColumns/u);
  assert.doesNotMatch(html({ id: 'only', type: 'text', text: 'Plain' }), /<script/u);
  const date = overlay.components['format-date'];
  if (date) assert.match(html({ id: 'due', type: 'format-date', props: { date: '2026-12-01', timeZone: 'UTC' } }), /"UTC"/u);
});
test('export refuses values it would have to vouch for: unknown roles and names lost to redaction', () => {
  const strict: LyraGenCatalog = { id: 'public', version: '1', components: {
    link: { tag: 'lr-card', properties: { tone: { type: 'string' }, label: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] } },
  } };
  const allowed = (hidden?: string): DashboardExportPolicy => ({ components: { link: { tag: 'lr-card', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: ['tone', 'label'] } }, allowProperty: (_node, name) => name !== hidden, allowText: () => true });
  const run = (props: Record<string, unknown>, hidden?: string) => exportLyraTemplate({ ...view, root: { id: 'a', type: 'link', props: { label: 'Named', ...props } as never } }, strict, allowed(hidden));
  assert.equal(run({ tone: 'calm' }).ok, true);
  assert.match(run({}, 'label').diagnostics.at(-1)!.message, /Accessible name/u);
  assert.equal(exportLyraTemplate({ ...view, root: { id: 'a', type: 'gone' } }, strict, { ...allowed(), components: { gone: { tag: 'p', properties: [] } } }).ok, false);
});

test('a name that comes from visible text is exported with it, and values that need a live locale are not', async () => {
  const named: LyraGenCatalog = { id: 'public', version: '1', components: { button: { tag: 'lr-card', properties: { target: { type: 'string' } }, text: true, accessibleName: { required: true, text: true } } } };
  const rules: DashboardExportPolicy = { components: { button: { tag: 'lr-card', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: ['target'] } }, allowProperty: () => true, allowText: () => true };
  const result = exportLyraTemplate({ ...view, root: { id: 'a', type: 'button', text: 'Save', props: { target: 'main' } } }, named, rules);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  assert.ok(result.ok && result.value.code.includes('Save') && result.value.code.includes('main'));
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const stat = (props: Record<string, JsonValue>) => exportLyraTemplate({ version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'ops', revision: 1, root: { id: 's', type: 'stat', props: { label: 'Orders', ...props } } }, overlay, createCatalogExportPolicy(overlay));
  for (const props of [{ value: 1200 }, { value: '12', format: { style: 'percent' } }] as Record<string, JsonValue>[]) assert.match(stat(props).diagnostics.map(item => item.message).join(), /host locale/u);
});

test('data-grid export maps sortKey and sortDir onto sort without emitting nonexistent properties', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const makeView = (props: Record<string, JsonValue>): LyraGenView => ({
    version: '1',
    catalog: { id: overlay.id, version: overlay.version },
    surfaceId: 'grid-sort',
    revision: 0,
    root: { id: 'orders', type: 'data-grid', props: { label: 'Orders', columns: [{ field: 'c0', label: 'A', sortable: true }], data: [{ c0: 1 }], ...props } },
  });
  const lit = exportLyraTemplate(makeView({ sortKey: 'c0', sortDir: 'desc' }), overlay, createCatalogExportPolicy(overlay));
  assert.equal(lit.ok, true, JSON.stringify(lit.diagnostics));
  if (lit.ok) {
    assert.ok(lit.value.code.includes('.sort=${[{"id":"c0","desc":true}]}'));
    assert.doesNotMatch(lit.value.code, /\.(?:sortKey|sortDir)=/u);
  }
  const htmlDoc = exportLyraTemplate(makeView({ sortKey: 'c0', sortDir: 'asc' }), overlay, createCatalogExportPolicy(overlay, { format: 'html' }));
  assert.equal(htmlDoc.ok, true, JSON.stringify(htmlDoc.diagnostics));
  if (htmlDoc.ok) {
    assert.ok(htmlDoc.value.code.includes('"sort": [{"id":"c0","desc":false}]'));
    assert.doesNotMatch(htmlDoc.value.code, /"(?:sortKey|sortDir)":/u);
  }
  // Unknown sortKey drops initial sort cleanly without emitting sortKey or sort.
  const unknown = exportLyraTemplate(makeView({ sortKey: 'c9', sortDir: 'desc' }), overlay, createCatalogExportPolicy(overlay));
  assert.equal(unknown.ok, true, JSON.stringify(unknown.diagnostics));
  if (unknown.ok) assert.doesNotMatch(unknown.value.code, /\.(?:sort|sortKey|sortDir)=/u);
  // Policy denying sortKey redacts it instead of deriving sort.
  const deniedSortKey = exportLyraTemplate(makeView({ sortKey: 'c0', sortDir: 'desc' }), overlay, createCatalogExportPolicy(overlay, { allowProperty: (_node, name) => name !== 'sortKey' }));
  assert.equal(deniedSortKey.ok, true, JSON.stringify(deniedSortKey.diagnostics));
  if (deniedSortKey.ok) {
    assert.doesNotMatch(deniedSortKey.value.code, /\.sort=/u);
    assert.ok(deniedSortKey.diagnostics.some(item => item.code === 'export.redacted' && item.path.endsWith('/props/sortKey')));
  }
  // A policy that omits `sort` fails closed when initial sort is present rather than silently dropping it.
  const noSortPolicy: DashboardExportPolicy = {
    components: { 'data-grid': { tag: 'lr-data-grid', import: '@aceshooting/lyra-ui/components/lr-data-grid.js', properties: ['label', 'columns', 'data'] } },
    allowText: () => true,
    allowProperty: () => true,
  };
  assert.equal(exportLyraTemplate(makeView({ sortKey: 'c0', sortDir: 'desc' }), overlay, noSortPolicy).ok, false);
});

test('export admits telemetry token properties while still blocking auth tokens and secrets', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const makePolicy = () => createCatalogExportPolicy(overlay);
  const runView = (root: LyraGenView['root']) => exportLyraTemplate({ version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'tok', revision: 0, root }, overlay, makePolicy());

  const metricsExample = overlay.components['generation-metrics']!.examples![0]!;
  const metrics = runView(metricsExample);
  assert.equal(metrics.ok, true, JSON.stringify(metrics.diagnostics));
  if (metrics.ok) {
    assert.ok(metrics.value.code.includes('.tokenCount=${1840}'));
    assert.ok(metrics.value.code.includes('.tokensPerSecond=${42}'));
  }

  const traceBase = overlay.components['trace-tree']!.examples![0]!;
  const trace = runView({ ...traceBase, props: { ...traceBase.props, withTokens: true } });
  assert.equal(trace.ok, true, JSON.stringify(trace.diagnostics));
  if (trace.ok) assert.ok(trace.value.code.includes('.withTokens=${true}'));

  const benignJson = runView({ id: 'j1', type: 'json-viewer', props: { data: { tokenCount: 512, tokenizer: 'cl100k', maxTokens: 4096 } } });
  assert.equal(benignJson.ok, true, JSON.stringify(benignJson.diagnostics));
  if (benignJson.ok) assert.ok(benignJson.value.code.includes('"tokenizer":"cl100k"'));

  for (const key of ['tokens', 'inputTokens', 'cachedInputTokens', 'max_tokens', 'token_usage', 'costPerToken', 'tokenized']) {
    assert.equal(runView({ id: 'j1', type: 'json-viewer', props: { data: { [key]: 7 } } }).ok, true, `expected ${key} to be exported`);
  }

  for (const key of ['githubToken', 'gitlab_token', 'botToken', 'deployToken', 'webhookToken', 'npm-token', 'readToken', 'inputToken', 'GITHUB_TOKEN', 'APIToken', 'accesstoken', 'authtoken',
    'githubTokens', 'refreshTokens', 'botTokenValue', 'tokenSecretCount', 'tokenString', 'userTokenCount', 'token2', 'token', 'accessToken', 'refresh_token', 'csrfToken', 'api_token', 'bearerToken', 'idToken', 'tokenValue', 'password', 'secret', 'authorization', 'cookie']) {
    const redacted = runView({ id: 'j2', type: 'json-viewer', props: { data: { [key]: 'sensitive' } } });
    // `json-viewer.data` is required, so redacting it causes export to reject rather than emit the secret.
    assert.equal(redacted.ok, false, `expected secret key ${key} to be blocked`);
  }
});

test('unformatted time-range exports statically while formatted time-range refuses without host locale', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const exportRange = (props: Record<string, JsonValue>, format: 'lit' | 'html' = 'lit') => exportLyraTemplate(
    { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'tr', revision: 0, root: { id: 'tr', type: 'time-range', props } },
    overlay,
    createCatalogExportPolicy(overlay, { format }),
  );
  const plainLit = exportRange({ min: 0, max: 100, start: 10, end: 90, startLabel: 'Start', endLabel: 'End' }, 'lit');
  assert.equal(plainLit.ok, true, JSON.stringify(plainLit.diagnostics));
  if (plainLit.ok) assert.ok(plainLit.value.code.includes('<lr-time-range'));
  const plainHtml = exportRange({ min: 0, max: 100, startLabel: 'Start', endLabel: 'End' }, 'html');
  assert.equal(plainHtml.ok, true, JSON.stringify(plainHtml.diagnostics));

  for (const fmt of [{ style: 'unit', unit: 'hour' }, { kind: 'date', timeZone: 'UTC' }] as readonly JsonValue[]) {
    const formatted = exportRange({ min: 0, max: 100, startLabel: 'Start', endLabel: 'End', format: fmt });
    assert.equal(formatted.ok, false);
    assert.ok(formatted.diagnostics.some(item => item.message.includes('host locale')));
  }

  // sortKey without sortDir still exports ascending sort cleanly.
  const ascGrid = exportLyraTemplate(
    {
      version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'g-asc', revision: 0,
      root: { id: 'g', type: 'data-grid', props: { label: 'Items', columns: [{ field: 'c0', label: 'A' }], data: [{ c0: 1 }], sortKey: 'c0' } },
    },
    overlay,
    createCatalogExportPolicy(overlay),
  );
  assert.equal(ascGrid.ok, true, JSON.stringify(ascGrid.diagnostics));
  if (ascGrid.ok) assert.ok(ascGrid.value.code.includes('.sort=${[{"id":"c0","desc":false}]}'));

  // Unsafe URL values mapped onto element href/src/url properties are rejected at export time.
  const rawUrlCatalog: LyraGenCatalog = {
    id: 'link-test', version: '1',
    components: {
      link: { tag: 'lr-button', properties: { dest: { type: 'string' }, label: { type: 'string' } }, elementProperties: { dest: 'href' }, required: ['label'] },
    },
  };
  const badHref = exportLyraTemplate(
    { version: '1', catalog: { id: 'link-test', version: '1' }, surfaceId: 'l', revision: 0, root: { id: 'r', type: 'link', props: { label: 'Go', dest: 'javascript:alert(1)' } } },
    rawUrlCatalog,
    createCatalogExportPolicy(rawUrlCatalog),
  );
  assert.equal(badHref.ok, false);
  assert.ok(badHref.diagnostics.some(item => item.message.includes('Unsafe URL')));
  // A browser reads a backslash as a slash and drops tabs and line breaks, so these leave the page's own host.
  for (const [dest, ok] of [['/\\evil.example', false], ['/\t/evil.example', false], ['/\n/evil.example', false], ['//evil.example', false], ['/orders', true], ['https://shop.example/a', true]] as const) {
    const result = exportLyraTemplate(
      { version: '1', catalog: { id: 'link-test', version: '1' }, surfaceId: 'l', revision: 0, root: { id: 'r', type: 'link', props: { label: 'Go', dest } } },
      rawUrlCatalog,
      createCatalogExportPolicy(rawUrlCatalog),
    );
    assert.equal(result.ok, ok, JSON.stringify(dest));
  }
});

test('a name that a component takes from its panel is exported, unless the policy withheld it', () => {
  const label = { type: 'string' } as const;
  const inherits: LyraGenCatalog = { id: 'public', version: '1', components: {
    panel: { tag: 'section', properties: { heading: label }, children: true, accessibleName: { required: true, properties: ['heading'] } },
    row: { tag: 'div', properties: {}, children: true },
    heatmap: { tag: 'lr-heatmap', properties: { label }, required: ['label'], accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
  } };
  const nested: LyraGenView = { ...view, root: { id: 'p', type: 'panel', props: { heading: 'Load' }, children: [{ id: 'r', type: 'row', children: [{ id: 'h', type: 'heatmap' }] }] } };
  const result = exportLyraTemplate(nested, inherits, createCatalogExportPolicy(inherits));
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  assert.match(result.value.code, /<lr-heatmap[^>]*\.label=\$\{"Load"\}/u);
  const withheld = exportLyraTemplate(nested, { ...inherits, components: { ...inherits.components, panel: { ...inherits.components['panel']!, accessibleName: { required: true, properties: ['heading'] } } } }, createCatalogExportPolicy(inherits, { allowProperty: (_node, name) => name !== 'heading' }));
  assert.equal(withheld.ok, false);
  assert.ok(!JSON.stringify(withheld).includes('Load'));
});
