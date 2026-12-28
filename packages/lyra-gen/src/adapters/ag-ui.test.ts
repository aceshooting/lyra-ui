import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSurfaceState } from '../runtime.js';
import type { LyraGenCatalog, LyraGenView } from '../types.js';
import { createAgUiViewReducer } from './ag-ui.js';
import { applyJsonPatch } from './json-patch.js';

const catalog: LyraGenCatalog = { id: 'agui', version: '1', components: {
  panel: { tag: 'section', properties: { title: { type: 'string', maxLength: 32 } }, children: true },
  field: { tag: 'input', properties: { value: { type: 'string', maxLength: 8 } }, bindings: { value: { event: 'input', property: 'value' } } },
  metric: { tag: 'span', text: true, properties: { value: { type: 'number' } } },
} };
const view = (revision = 0, title = 'Board'): LyraGenView => ({ version: '1', catalog: { id: 'agui', version: '1' }, surfaceId: 'board', revision, root: {
  id: 'root', type: 'panel', props: { title }, children: [
    { id: 'name', type: 'field', props: { value: '' }, bindings: { value: '/name' } },
    { id: 'load', type: 'metric', text: 'Load', liveReads: { value: '/load' } },
  ] } });
const reducer = () => createAgUiViewReducer({ catalog, surfaceId: 'board' });
const snapshot = (lyraGen: unknown, extra: Record<string, unknown> = {}) => ({ type: 'STATE_SNAPSHOT', snapshot: { ...extra, lyraGen } });

test('a state snapshot admits the view, live data and bound state; other state keys are ignored', () => {
  const { initial, reduce } = reducer();
  const state = reduce(initial, snapshot({ view: view(), liveData: { load: 3 }, bindingState: { name: 'Ada', unbound: 'drop' } }, { chat: { long: 'x' } }));
  assert.equal(state.status, 'ready');
  assert.equal(state.view?.surfaceId, 'board');
  assert.deepEqual(state.liveData, { load: 3 });
  assert.deepEqual(state.bindingState, { name: 'Ada' });
  assert.equal(reduce(state, { type: 'TEXT_MESSAGE_CONTENT', delta: 'hi' }), state);
  assert.equal(reduce(state, null), state);
  assert.equal(reduce(state, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/chat/long', value: 'y' }] }), state);
  const replay = reduce(state, snapshot({ view: structuredClone(view()), liveData: { load: 3 } }));
  assert.equal(replay.view, state.view);
});

test('state deltas inside the view go through the identity-addressed patch adapter', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(), liveData: { load: 1 } }));
  const next = reduce(ready, { type: 'STATE_DELTA', delta: [
    { op: 'replace', path: '/lyraGen/view/root/children/1/text', value: 'Live load' },
    { op: 'replace', path: '/lyraGen/liveData/load', value: 7 },
    { op: 'add', path: '/lyraGen/bindingState', value: { name: 'Lin' } },
  ] });
  assert.equal(next.status, 'ready', JSON.stringify(next.diagnostics));
  assert.equal(next.view?.revision, 1);
  assert.equal(next.view?.root.children?.[1]?.text, 'Live load');
  assert.equal(next.view?.root.children?.[0], ready.view?.root.children?.[0]);
  assert.deepEqual(next.liveData, { load: 7 });
  assert.deepEqual(next.bindingState, { name: 'Lin' });
  const appended = reduce(next, { type: 'STATE_DELTA', delta: [
    { op: 'add', path: '/lyraGen/view/root/children/-', value: { id: 'extra', type: 'metric', text: 'Extra' } },
    { op: 'replace', path: '/lyraGen/view/revision', value: 2 },
  ] });
  assert.deepEqual(appended.view?.root.children?.map(child => child.id), ['name', 'load', 'extra']);
  assert.equal(appended.view?.revision, 2);
});

test('only a snapshot or a delta that writes the binding state replaces its object', () => {
  const { initial, reduce } = reducer();
  const delta = (...operations: unknown[]) => ({ type: 'STATE_DELTA', delta: operations });
  const ready = reduce(initial, snapshot({ view: view(), liveData: { load: 1 }, bindingState: { name: 'Ada' } }));
  const unrelated = [
    delta({ op: 'replace', path: '/lyraGen/liveData/load', value: 2 }),
    delta({ op: 'replace', path: '/lyraGen/view/root/props/title', value: 'Renamed' }),
    delta({ op: 'replace', path: '/lyraGen/view', value: view(5, 'Replaced') }),
    delta({ op: 'test', path: '/lyraGen/bindingState/name', value: 'Ada' }, { op: 'copy', from: '/lyraGen/bindingState/name', path: '/lyraGen/liveData/name' }),
  ];
  for (const event of unrelated) {
    const next = reduce(ready, event);
    assert.equal(next.status, 'ready', JSON.stringify(next.diagnostics));
    assert.equal(next.bindingState, ready.bindingState, JSON.stringify(event).slice(0, 120));
  }
  const written = [
    delta({ op: 'replace', path: '/lyraGen/bindingState/name', value: 'Ada' }),
    delta({ op: 'replace', path: '/lyraGen/bindingState', value: { name: 'Ada' } }),
    delta({ op: 'replace', path: '/lyraGen', value: { view: view(5), bindingState: { name: 'Ada' } } }),
    snapshot({ view: view(), liveData: { load: 1 }, bindingState: { name: 'Ada' } }),
  ];
  for (const event of written) {
    const next = reduce(ready, event);
    assert.deepEqual(next.bindingState, { name: 'Ada' });
    assert.notEqual(next.bindingState, ready.bindingState, JSON.stringify(event).slice(0, 120));
  }
  const moved = reduce(ready, delta({ op: 'move', from: '/lyraGen/bindingState/name', path: '/lyraGen/liveData/name' }));
  assert.deepEqual(moved.bindingState, {});
});

test('a default the agent never supplied stays a default, so a later revision can change it', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(), bindingState: {} }));
  assert.deepEqual(ready.bindingState, {});
  const next = reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/children/0/props/value', value: 'Lin' }] });
  assert.equal(next.status, 'ready', JSON.stringify(next.diagnostics));
  assert.deepEqual(createSurfaceState(next.view!, next.bindingState).values, { name: 'Lin' });
});

test('invalid deltas and snapshots are rejected with diagnostics and keep the previous valid values', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(2), liveData: { load: 1 }, bindingState: { name: 'Ada' } }));
  const cases: unknown[] = [
    { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/children/0/type', value: 'script' }] },
    { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/surfaceId', value: 'other' }] },
    { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/revision', value: 7 }] },
    { type: 'STATE_DELTA', delta: [{ op: 'add', path: '/lyraGen/view/root/props/__proto__', value: 1 }] },
    { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/bindingState/name', value: 'far too long' }] },
    { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '', value: {} }] },
    { type: 'STATE_DELTA', delta: [{ op: 'move', from: '/elsewhere', path: '/lyraGen/liveData' }] },
    { type: 'STATE_DELTA', delta: [{ op: 'test', path: '/lyraGen/liveData/load', value: 9 }, { op: 'remove', path: '/lyraGen/liveData' }] },
    { type: 'STATE_DELTA', delta: Array.from({ length: 129 }, () => ({ op: 'test', path: '/x', value: 1 })) },
    { type: 'STATE_DELTA', delta: 'not a patch' },
    snapshot({ view: view(1) }),
    snapshot({ view: view(2, 'Changed without a revision') }),
    snapshot({ view: { ...view(3), surfaceId: 'another' } }),
    snapshot({ view: { ...view(3), root: { id: 'root', type: 'lyra-gen:isolated' } } }),
    snapshot('not an object'),
  ];
  for (const event of cases) {
    const rejected = reduce(ready, event);
    assert.equal(rejected.status, 'rejected', JSON.stringify(event).slice(0, 120));
    assert.ok(rejected.diagnostics.length > 0);
    assert.equal(rejected.view, ready.view);
    assert.equal(rejected.liveData, ready.liveData);
    assert.equal(rejected.bindingState, ready.bindingState);
  }
  const fresh = reduce(initial, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/props/title', value: 'x' }] });
  assert.equal(fresh.status, 'rejected');
  assert.equal(fresh.diagnostics[0]?.code, 'ag-ui.baseline');
});

test('wholesale view replacement through a delta must advance the revision', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(0) }));
  const replaced = reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view', value: view(5, 'Replaced') }] });
  assert.equal(replaced.view?.revision, 5);
  assert.equal(reduce(replaced, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen', value: { view: view(4) } }] }).status, 'rejected');
  const cleared = reduce(replaced, { type: 'STATE_SNAPSHOT', snapshot: { other: true } });
  assert.equal(cleared.status, 'idle');
  assert.equal(cleared.view, undefined);
});

test('activity events of the configured type carry the container for one message', () => {
  const { initial, reduce } = createAgUiViewReducer({ catalog, surfaceId: 'board', activityType: 'lyra-gen', statePath: '' });
  assert.equal(reduce(initial, { type: 'ACTIVITY_SNAPSHOT', messageId: 'm1', activityType: 'other', content: { view: view() } }), initial);
  const ready = reduce(initial, { type: 'ACTIVITY_SNAPSHOT', messageId: 'm1', activityType: 'lyra-gen', content: { view: view() } });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.activityMessageId, 'm1');
  assert.equal(reduce(ready, { type: 'ACTIVITY_DELTA', messageId: 'm2', activityType: 'lyra-gen', patch: [{ op: 'add', path: '/liveData', value: {} }] }), ready);
  const next = reduce(ready, { type: 'ACTIVITY_DELTA', messageId: 'm1', activityType: 'lyra-gen', patch: [{ op: 'remove', path: '/view/root/children/1' }] });
  assert.deepEqual(next.view?.root.children?.map(child => child.id), ['name']);
  assert.equal(reduce(next, { type: 'ACTIVITY_SNAPSHOT', messageId: 'm1', activityType: 'lyra-gen', replace: false, content: { view: view(9) } }), next);
  const whole = reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: { view: view(), liveData: { load: 2 } } });
  assert.deepEqual(whole.liveData, { load: 2 });
});

test('the reducer needs a surface identity and a safe state path', () => {
  assert.throws(() => createAgUiViewReducer({ catalog, surfaceId: '' }), TypeError);
  assert.throws(() => createAgUiViewReducer({ catalog, surfaceId: 'board', statePath: '/__proto__' }), TypeError);
});

test('revoked or throwing proxies are ignored instead of escaping the reducer', () => {
  const { initial, reduce } = reducer();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(reduce(initial, revoked.proxy), initial);
  const hostile = new Proxy({ type: 'STATE_SNAPSHOT' }, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(reduce(initial, hostile), initial);
  const inner = Proxy.revocable({}, {});
  inner.revoke();
  assert.doesNotThrow(() => reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: inner.proxy }));
});

test('events with a missing, malformed or refused payload keep the last admitted view', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(), liveData: { load: 1 } }));
  for (const event of [{ type: 'STATE_SNAPSHOT' }, { type: 'STATE_DELTA' }, { type: 'ACTIVITY_SNAPSHOT' }, { type: 'ACTIVITY_DELTA' }]) assert.equal(reduce(ready, event), ready, event.type);
  assert.equal(reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: null }), initial);
  const cleared = reduce(ready, { type: 'STATE_SNAPSHOT', snapshot: 'text' });
  assert.deepEqual([cleared.status, cleared.view, cleared.liveData], ['idle', undefined, undefined]);
  for (const payload of ['text', { view: { version: '9' } }, { view: view(), liveData: () => 1 }]) {
    const refused = reduce(ready, snapshot(payload));
    assert.equal(refused.view, ready.view);
    assert.ok(refused.diagnostics.length > 0, JSON.stringify(payload));
  }
  const missing = reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'remove', path: '/lyraGen/view/root/children/9' }] });
  assert.equal(missing.view, ready.view);
  assert.ok(missing.diagnostics.length > 0);
  const moved = reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'move', from: '/lyraGen/view/root/children/1', path: '/lyraGen/view/root/children/0' }] });
  assert.deepEqual(moved.view?.root.children?.map(({ id }) => id), ['load', 'name'], JSON.stringify(moved.diagnostics));
});

test('containers without a view, contained parts and events that do not fit leave a usable state', () => {
  const { initial, reduce } = reducer();
  const liveOnly = reduce(initial, snapshot({ liveData: { load: 1 } }));
  assert.deepEqual([liveOnly.status, liveOnly.view, liveOnly.liveData], ['idle', undefined, { load: 1 }]);
  const patchedLive = reduce(liveOnly, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/liveData/load', value: 2 }] });
  assert.deepEqual([patchedLive.status, patchedLive.liveData], ['idle', { load: 2 }]);
  const ready = reduce(initial, snapshot({ view: view(), liveData: { load: 1 } }));
  for (const [event, code] of [
    [snapshot({ view: view(), bindingState: { name: 'far too long a name' } }), 'schema.length'],
    [{ type: 'STATE_DELTA', delta: [{ op: 'test', path: '/lyraGen/liveData/load', value: 9 }] }, 'patch.test'],
    [{ type: 'STATE_DELTA', delta: [{ op: 'add', path: '/lyraGen/bindingState', value: { name: 'far too long a name' } }] }, 'schema.length'],
    [{ type: 'STATE_DELTA', delta: [{ op: 'move', from: '/chat', path: '/lyraGen/liveData/load' }] }, 'ag-ui.delta-scope'],
    [{ type: 'STATE_DELTA', delta: [{ op: 'copy', from: '/chat', path: '/lyraGen/liveData/load' }] }, 'ag-ui.delta-scope'],
  ] as const) {
    const next = reduce(ready, event);
    assert.deepEqual([next.status, next.diagnostics[0]?.code], ['rejected', code], JSON.stringify(event));
    assert.deepEqual([next.view, next.liveData], [ready.view, ready.liveData], 'the previous view stays');
  }
  assert.equal(reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'copy', from: '/lyraGen/liveData/load', path: '/chat' }] }), ready);
});

test('an isolating reducer reports the parts it contained, also after a delta', () => {
  const { initial, reduce } = createAgUiViewReducer({ catalog, surfaceId: 'board', recovery: 'isolate' });
  const broken = view(); const children = [...broken.root.children!, { id: 'bad', type: 'metric', props: { value: 'text' } }];
  const first = reduce(initial, snapshot({ view: { ...broken, root: { ...broken.root, children } } }));
  assert.deepEqual([first.status, first.isolated?.length], ['ready', 1]);
  const next = reduce(first, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/children/0/props/value', value: 'Next' }] });
  assert.equal(next.view?.root.children?.[0]?.props?.['value'], 'Next', JSON.stringify(next.diagnostics));
  assert.equal(next.isolated?.length, 1);
  const input = snapshot({ view: { ...broken, root: { ...broken.root, children } } });
  const allBad = snapshot({ view: { ...broken, root: { ...broken.root, children: children.slice(-1) } } });
  for (const [budget, event, code] of [[{ maxIsolated: 0 }, input, 'isolation.limit'], [{ requireIntactSection: true }, allBad, 'isolation.no-intact-section']] as const) {
    const bounded = createAgUiViewReducer({ catalog, surfaceId: 'board', recovery: 'isolate', ...budget });
    const result = bounded.reduce(bounded.initial, event);
    assert.deepEqual([result.status, result.diagnostics.some(item => item.code === code)], ['rejected', true], code);
  }
});

test('activity events need a message, a patch and a patch that parses', () => {
  const { initial, reduce } = createAgUiViewReducer({ catalog, surfaceId: 'board', activityType: 'VIEW' });
  const activity = (type: string, extra: object) => ({ type, activityType: 'VIEW', ...extra });
  assert.equal(reduce(initial, activity('ACTIVITY_SNAPSHOT', { content: { view: view() } })), initial);
  const ready = reduce(initial, activity('ACTIVITY_SNAPSHOT', { messageId: 'm', content: { view: view(), liveData: { load: 1 } } }));
  assert.deepEqual([ready.status, ready.activityMessageId], ['ready', 'm']);
  assert.equal(reduce(ready, activity('ACTIVITY_DELTA', { messageId: 'm' })), ready);
  const rejected = reduce(ready, activity('ACTIVITY_DELTA', { messageId: 'm', patch: [{ op: 'launch', path: '' }] }));
  assert.deepEqual([rejected.status, rejected.diagnostics[0]?.code, rejected.view], ['rejected', 'patch.invalid', ready.view]);
  const cleared = reduce(ready, { type: 'STATE_SNAPSHOT', snapshot: { other: 1 } });
  assert.deepEqual([cleared.status, cleared.activityMessageId], ['idle', 'm']);
});

test('a delta that moves a value which is not there is rejected and keeps the shown view', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(), liveData: { load: 1 } }));
  const next = reduce(ready, { type: 'STATE_DELTA', delta: [{ op: 'move', from: '/lyraGen/liveData/none', path: '/lyraGen/view/root/props/title' }] });
  assert.equal(next.status, 'rejected');
  assert.deepEqual(next.diagnostics.map(item => item.code), ['patch.path']);
  assert.equal(next.view, ready.view);
});

test('removing a bound node via STATE_DELTA or ACTIVITY_DELTA prunes stale unowned bindingState entries', () => {
  const twoInputs = (revision = 0): LyraGenView => ({
    version: '1',
    catalog: { id: 'agui', version: '1' },
    surfaceId: 'board',
    revision,
    root: {
      id: 'root',
      type: 'panel',
      props: { title: 'Board' },
      children: [
        { id: 'first', type: 'field', props: { value: '' }, bindings: { value: '/a' } },
        { id: 'second', type: 'field', props: { value: '' }, bindings: { value: '/b' } },
      ],
    },
  });
  const oneInput = (revision: number): LyraGenView => ({
    ...twoInputs(revision),
    root: { ...twoInputs(revision).root, children: [twoInputs(revision).root.children![0]!] },
  });

  // Scoped STATE_DELTA removing a bound child without touching /bindingState.
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: twoInputs(1), bindingState: { a: '1', b: 'stale' } }));
  assert.deepEqual(ready.bindingState, { a: '1', b: 'stale' });
  const pruned = reduce(ready, {
    type: 'STATE_DELTA',
    delta: [
      { op: 'replace', path: '/lyraGen/view/revision', value: 2 },
      { op: 'remove', path: '/lyraGen/view/root/children/1' },
    ],
  });
  assert.equal(pruned.status, 'ready', JSON.stringify(pruned.diagnostics));
  assert.deepEqual(pruned.bindingState, { a: '1' });

  // Unscoped wholesale /view replacement via STATE_DELTA also prunes dropped owners.
  const replaced = reduce(ready, {
    type: 'STATE_DELTA',
    delta: [{ op: 'replace', path: '/lyraGen/view', value: oneInput(2) }],
  });
  assert.equal(replaced.status, 'ready', JSON.stringify(replaced.diagnostics));
  assert.deepEqual(replaced.bindingState, { a: '1' });

  // ACTIVITY_DELTA removing a bound child prunes bindingState too.
  const activity = createAgUiViewReducer({ catalog, surfaceId: 'board', activityType: 'lyra-gen', statePath: '' });
  const actReady = activity.reduce(activity.initial, {
    type: 'ACTIVITY_SNAPSHOT',
    messageId: 'm1',
    activityType: 'lyra-gen',
    content: { view: twoInputs(1), bindingState: { a: '1', b: 'stale' } },
  });
  const actPruned = activity.reduce(actReady, {
    type: 'ACTIVITY_DELTA',
    messageId: 'm1',
    activityType: 'lyra-gen',
    patch: [{ op: 'remove', path: '/view/root/children/1' }],
  });
  assert.equal(actPruned.status, 'ready', JSON.stringify(actPruned.diagnostics));
  assert.deepEqual(actPruned.bindingState, { a: '1' });
});

test('a delta that removes the whole lyra-gen state clears it, as a snapshot without it does', () => {
  const { initial, reduce } = reducer();
  const ready = reduce(initial, snapshot({ view: view(3), liveData: { load: 1 }, bindingState: { name: 'Ada' } }));
  const delta = (...operations: unknown[]) => ({ type: 'STATE_DELTA', delta: operations });
  const removed = reduce(ready, delta({ op: 'remove', path: '/lyraGen' }));
  assert.deepEqual(removed, reduce(ready, { type: 'STATE_SNAPSHOT', snapshot: {} }));
  assert.deepEqual([removed.status, removed.view, removed.liveData, removed.diagnostics], ['idle', undefined, undefined, []]);
  // Adding it again in the same delta is a replacement, which `lr-gen-view` accepts only with a higher revision.
  const again = (revision: number) => reduce(ready, delta({ op: 'remove', path: '/lyraGen' }, { op: 'add', path: '/lyraGen', value: { view: view(revision, 'Next') } }, { op: 'replace', path: '/lyraGen/view/root/props/title', value: 'Last' }));
  const replaced = again(4);
  assert.deepEqual([replaced.status, replaced.view?.revision, replaced.view?.root.props?.['title'], replaced.liveData, replaced.bindingState], ['ready', 4, 'Last', undefined, undefined]);
  const behind = again(0);
  assert.deepEqual([behind.status, behind.view, behind.diagnostics.map(item => item.code)], ['rejected', ready.view, ['revision.conflict']]);
  assert.equal(reduce(removed, delta({ op: 'add', path: '/lyraGen', value: { view: view(0) } })).view?.revision, 0, 'A cleared state starts anew.');
  // Every refused delta is one that JSON Patch refuses on the whole state too.
  for (const operations of [
    [{ op: 'remove', path: '/lyraGen' }, { op: 'add', path: '/lyraGen/liveData', value: 2 }],
    [{ op: 'remove', path: '/lyraGen' }, { op: 'remove', path: '/lyraGen' }],
    [{ op: 'remove', path: '/lyraGen' }, { op: 'replace', path: '/lyraGen', value: {} }],
    [{ op: 'remove', path: '/lyraGen' }, { op: 'replace', path: '/lyraGen/liveData/load', value: 2 }],
    [{ op: 'test', path: '/lyraGen/liveData/load', value: 9 }, { op: 'remove', path: '/lyraGen' }],
  ]) {
    assert.equal(applyJsonPatch({ lyraGen: { view: view(3), liveData: { load: 1 } } } as never, operations).ok, false);
    const refused = reduce(ready, delta(...operations));
    assert.deepEqual([refused.status, refused.view, refused.liveData], ['rejected', ready.view, ready.liveData]);
  }
});
