/** What the dashboard store makes of records, revisions and definitions an adapter or a caller got wrong. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DashboardError, DashboardStore, diffDashboardDefinitions, validateDashboardDefinition } from './persistence.js';
import type { DashboardContext, DashboardDefinition, DashboardHostAdapter, DashboardPage, DashboardRecord, DashboardSavedInstance, DashboardStoreOptions } from './persistence.js';
import type { LyraGenCatalog } from './types.js';

const catalog: LyraGenCatalog = { id: 'test', version: '1', components: { text: { tag: 'p', properties: {}, text: true } } };
const context: DashboardContext = { actorId: 'owner', tenantId: 'tenant', workspaceId: 'workspace' };
const definition = (extra: object = {}): DashboardDefinition => ({ format: 'lyra-dashboard', version: 1, title: 'Dashboard', dataSources: [],
  view: { version: '1', catalog: { id: 'test', version: '1' }, surfaceId: 'surface', revision: 0, root: { id: 'root', type: 'text', text: 'x' } }, ...extra }) as DashboardDefinition;

function setup(options: Partial<DashboardStoreOptions> = {}) {
  const records = new Map<string, DashboardRecord>();
  const instances = new Map<string, DashboardSavedInstance>();
  const adapter: DashboardHostAdapter = {
    async readInstance(_context, id, instanceId) { return instances.get(`${id}/${instanceId}`); },
    async compareAndSwapInstance(_context, id, instanceId, _expected, next) { instances.set(`${id}/${instanceId}`, next); return { ok: true }; },
    async read(_context, id) { return records.get(id); },
    async list() { return { records: [...records.values()], cursor: 'next' }; },
    async compareAndSwap(_context, id, _expected, next) { if (next) records.set(id, next); else records.delete(id); return { ok: true }; },
  };
  let sequence = 0;
  return { records, store: new DashboardStore({ adapter, catalog, authorize: () => true, createId: () => `document-${++sequence}`, allowState: () => true, ...options }) };
}
const refused = (code: string) => (error: unknown): boolean => error instanceof DashboardError && error.code === code;

test('a definition with a wrong title, sources or shape is refused', () => {
  class Custom { format = 'lyra-dashboard'; }
  const source = { id: 'sales', source: 'warehouse' };
  for (const input of [null, [], new Custom(), definition({ version: 2 }), definition({ title: 7 }), definition({ title: 'x'.repeat(513) }), definition({ dataSources: 'none' }),
    definition({ dataSources: Array.from({ length: 129 }, (_, index) => ({ ...source, id: `s${index}` })) }), definition({ dataSources: [source, source] })]) {
    assert.throws(() => validateDashboardDefinition(input, catalog), refused('invalid'));
  }
  assert.equal(validateDashboardDefinition(definition({ dataSources: [source] }), catalog).dataSources.length, 1);
});

test('a stored record that is incomplete, foreign or malformed is refused when read', async () => {
  const { store, records } = setup();
  const { metadata } = await store.create(context, definition());
  const record = records.get(metadata.id)!;
  const { publications: _, ...incomplete } = record;
  const revision = record.history[0]!;
  class Revisions extends Array<unknown> {}
  const broken: [unknown, string][] = [
    [incomplete, 'invalid'], ['text', 'invalid'], [Object.assign(new (class Stored {})(), record), 'invalid'], [{ ...record, history: 'none' }, 'invalid'], [{ ...record, history: Revisions.from([revision]) }, 'invalid'],
    [{ ...record, history: [{ ...revision, revision: 0 }] }, 'invalid'], [{ ...record, history: [{ ...revision, revision: '1' }] }, 'invalid'], [{ ...record, definition: 7 }, 'invalid'],
    [{ ...record, metadata: { ...metadata, tenantId: 'other' } }, 'denied'], [{ ...record, metadata: { ...metadata, id: 'other' } }, 'denied'],
  ];
  for (const [value, code] of broken) {
    records.set(metadata.id, value as DashboardRecord);
    await assert.rejects(store.read(context, metadata.id), refused(code));
  }
  records.set(metadata.id, Object.assign(Object.create(null) as object, record) as DashboardRecord);
  assert.equal((await store.read(context, metadata.id)).metadata.id, metadata.id);
  records.clear();
  await assert.rejects(store.delete(context, metadata.id, 1), refused('missing'));
});

test('writes and rollbacks name a revision that exists', async () => {
  const { store } = setup();
  const { metadata: { id } } = await store.create(context, definition());
  for (const revision of [0, 1.5, Number.MAX_SAFE_INTEGER]) await assert.rejects(store.delete(context, id, revision), DashboardError);
  await store.publish(context, id, 1);
  await assert.rejects(store.rollback(context, id, 1, 2), refused('conflict'));
  await assert.rejects(store.rollback(context, id, 2, 9), refused('unpublished'));
  await assert.rejects(store.instanceState(context, id, { version: 2, values: {} }), refused('invalid'));
  await assert.rejects(store.instanceState(context, id, { version: 1 }), refused('invalid'));
});

test('a list passes its cursor on, leaves out what the caller may not read and reports a check that breaks', async () => {
  let answer: () => boolean = () => true;
  const { store } = setup({ authorize: ({ operation }) => (operation === 'read' ? answer() : true) });
  await store.create(context, definition());
  const { items, cursor } = await store.list(context);
  assert.deepEqual([items.length, cursor], [1, 'next']);
  answer = () => false;
  assert.equal((await store.list(context)).items.length, 0);
  answer = () => { throw new TypeError('policy server'); };
  await assert.rejects(store.list(context), TypeError);
});

test('source parameters need the permission of the host, also for revisions already stored', async () => {
  let allow: DashboardStoreOptions['allowSourceParameters'] = () => true;
  const { store } = setup({ allowSourceParameters: (reference, who) => allow!(reference, who) });
  const input = definition({ dataSources: [{ id: 'sales', source: 'warehouse', parameters: { year: 2026 } }] });
  await assert.rejects(setup().store.create(context, input), refused('invalid'));
  const { metadata: { id } } = await store.create(context, input);
  allow = () => false;
  assert.match((await store.history(context, id))[0]!.problem ?? '', /explicit host permission/u);
  allow = () => { throw new TypeError('policy server'); };
  await assert.rejects(store.history(context, id), TypeError);
});

test('a migration sees any stored view, and a difference says what was added or removed', async () => {
  const seen: unknown[] = [];
  const { store } = setup({ migrateCatalog: input => { seen.push((input as { view?: unknown }).view); return definition(); } });
  for (const view of [null, 'text', [1]]) assert.equal((await store.create(context, { ...definition(), view })).definition.view.surfaceId, 'surface');
  assert.deepEqual(seen, [null, 'text', [1]]);
  const source = { id: 'sales', source: 'warehouse' };
  const before = definition({ dataSources: [source], view: { ...definition().view, root: { id: 'root', type: 'text', text: 'x', slot: 'a' } } });
  const after = definition({ view: { ...definition().view, root: { id: 'root', type: 'text', text: 'x', a11y: { description: 'd' } } } });
  assert.deepEqual(diffDashboardDefinitions(before, after).map(({ path, kind }) => [path, kind]), [['/dataSources', 'changed'], ['/view/root/a11y', 'added'], ['/view/root/slot', 'removed']]);
});

test('saved instance state needs an adapter that keeps it, a usable revision and a complete record', async () => {
  const { records, store } = setup();
  const { metadata: { id } } = await store.create(context, definition());
  const state = { version: 1, values: { filters: 'mine' } };
  for (const revision of [0, 1.5, Number.MAX_SAFE_INTEGER]) await assert.rejects(store.saveState(context, id, 'i', revision, state), refused('invalid'));
  assert.equal(await store.loadState(context, id, 'i'), undefined);
  assert.equal((await store.saveState(context, id, 'i', null, state)).revision, 1);
  assert.deepEqual((await store.loadState(context, id, 'i'))!.state, state);
  const stored = (saved: unknown) => new DashboardStore({ catalog, authorize: () => true, createId: () => 'x', allowState: () => true,
    adapter: { async read() { return records.get(id); }, async list() { return { records: [...records.values()] }; }, async compareAndSwap() { return { ok: true }; }, ...(saved === undefined ? {} : { async readInstance() { return saved as DashboardSavedInstance; } }) } });
  await assert.rejects(stored(undefined).saveState(context, id, 'i', null, state), refused('invalid'));
  for (const saved of [undefined, 'text', { state }, { revision: 1 }, { revision: 0, state }, { revision: '1', state }]) await assert.rejects(stored(saved).loadState(context, id, 'i'), refused('invalid'));
  assert.equal('cursor' in await stored(undefined).list(context), false);
});

test('data is resolved only for a source the published definition names', async () => {
  const { store } = setup();
  const { metadata: { id } } = await store.create(context, definition({ dataSources: [{ id: 'sales', source: 'warehouse' }] }));
  await store.publish(context, id, 1);
  assert.equal(await store.data(context, id, 'sales', async reference => reference.source), 'warehouse');
  await assert.rejects(store.data(context, id, 'other', async () => 1), refused('missing'));
});

test('a definition that is stored is also returned, however deep it is', async () => {
  const { store, records } = setup({ allowSourceParameters: () => true });
  const parameters = Array.from({ length: 45 }).reduce<unknown>(inner => ({ a: inner }), null);
  const input = definition({ dataSources: [{ id: 'sales', source: 'warehouse', parameters }] });
  const created = await store.create(context, input);
  const { id } = created.metadata;
  assert.deepEqual(created.definition, input);
  assert.ok(Object.isFrozen(created) && Object.isFrozen(created.definition.view));
  const revisions = [await store.update(context, id, 1, input), await store.publish(context, id, 2), await store.rollback(context, id, 3, 3)].map(document => document.metadata.revision);
  assert.deepEqual(revisions, [2, 3, 4]);
  assert.equal(records.get(id)?.metadata.revision, 4);
});

test('a rollback to a publication that cannot be opened any more changes nothing', async () => {
  let allow = true;
  const { store } = setup({ allowSourceParameters: () => allow });
  const { metadata: { id } } = await store.create(context, definition({ dataSources: [{ id: 'sales', source: 'warehouse', parameters: { year: 2026 } }] }));
  await store.publish(context, id, 1);
  await store.update(context, id, 2, definition());
  await store.publish(context, id, 3);
  allow = false;
  await assert.rejects(store.rollback(context, id, 4, 2), refused('invalid'));
  assert.equal((await store.resolve(context, id)).selectedRevision, 4);
  allow = true;
  assert.equal((await store.rollback(context, id, 4, 2)).metadata.publishedRevision, 2);
});

test('a class page with a removed record and no cursor lists after the documented conversion', async () => {
  const { store, records } = setup();
  await store.create(context, definition());
  const { metadata } = await store.create(context, definition());
  class Page {
    readonly records: readonly DashboardRecord[];
    readonly cursor: string | undefined;
    constructor(rows: DashboardRecord[]) { this.records = rows; }
  }
  const rows = [...records.values()];
  delete rows[0];
  const convert = (page: Page): DashboardPage => {
    const records = [...page.records].filter((record) => record !== undefined);
    return page.cursor === undefined ? { records } : { records, cursor: page.cursor };
  };
  const adapter = { list: async () => convert(new Page(rows)) } as unknown as DashboardHostAdapter;
  const listed = await new DashboardStore({ adapter, catalog, authorize: () => true, createId: () => 'x' }).list(context);
  assert.deepEqual(listed, { items: [metadata] });
});
