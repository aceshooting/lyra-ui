import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog } from './catalog.js';
import {
  connectScriptedConversation, createScriptedConversation, resolveScriptedPath, validateScriptedTree,
  type LyraGenScriptedBuildResult, type LyraGenScriptedPath, type LyraGenScriptedTree,
} from './scripted-conversation.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = createCatalog({ id: 'scripted', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: {}, text: true },
} });
const tree: LyraGenScriptedTree = {
  start: 'intro',
  steps: {
    intro: { id: 'intro', choices: [{ id: 'markets', next: 'markets' }, { id: 'weather', next: 'weather' }] },
    markets: { id: 'markets', choices: [{ id: 'focus', next: 'done' }, { id: 'compare', next: 'done' }] },
    weather: { id: 'weather', choices: [{ id: 'dry', next: 'done' }, { id: 'warm', next: 'done' }] },
    done: { id: 'done', choices: [] },
  },
};
const body = (path: LyraGenScriptedPath): LyraGenScriptedBuildResult => ({ root: { id: 'root', type: 'stack', children: [{ id: 'step', type: 'text', text: path.step }] } });
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
const codes = (input: unknown): string[] => { const result = validateScriptedTree(input); return result.ok ? [] : result.diagnostics.map(item => item.code); };
/** A chain of `depth` continuing steps (two choices each, both to the next step) ending in a terminal one. */
function chain(depth: number): LyraGenScriptedTree {
  const steps: Record<string, LyraGenScriptedTree['steps'][string]> = {};
  for (let index = 0; index <= depth; index++) {
    const next = `s${index + 1}`;
    steps[`s${index}`] = { id: `s${index}`, choices: index === depth ? [] : [{ id: 'a', next }, { id: 'b', next }] };
  }
  return { start: 's0', steps };
}
/** A two-level tree of `count` steps: the start offers 16 middles, which share `count - 17` leaves. */
function wide(count: number): LyraGenScriptedTree {
  const leaves = count - 17;
  const steps: Record<string, LyraGenScriptedTree['steps'][string]> = {};
  steps['start'] = { id: 'start', choices: Array.from({ length: 16 }, (_, index) => ({ id: `m${index}`, next: `m${index}` })) };
  for (let middle = 0; middle < 16; middle++) {
    steps[`m${middle}`] = { id: `m${middle}`, choices: Array.from({ length: 16 }, (_, index) => ({ id: `c${index}`, next: `l${(middle * 16 + index) % leaves}` })) };
  }
  for (let leaf = 0; leaf < leaves; leaf++) steps[`l${leaf}`] = { id: `l${leaf}`, choices: [] };
  return { start: 'start', steps };
}

test('a tree has 3 to 256 steps; the 3-step minimum is the smallest real branch', () => {
  assert.deepEqual(codes(tree), []);
  assert.deepEqual(codes({ start: 'a', steps: { a: { id: 'a', choices: [{ id: 'x', next: 'b' }, { id: 'y', next: 'c' }] }, b: { id: 'b', choices: [] }, c: { id: 'c', choices: [] } } }), []);
  assert.deepEqual(codes({ start: 'a', steps: { a: { id: 'a', choices: [{ id: 'x', next: 'b' }, { id: 'y', next: 'b' }] }, b: { id: 'b', choices: [] } } }), ['scripted.size']);
  assert.equal(Object.keys(wide(256).steps).length, 256);
  assert.deepEqual(codes(wide(256)), []);
  assert.equal(Object.keys(wide(257).steps).length, 257);
  assert.deepEqual(codes(wide(257)), ['scripted.size']);
});

test('a continuing step offers 2 to 16 choices', () => {
  const offering = (count: number) => ({ start: 'a', steps: {
    a: { id: 'a', choices: Array.from({ length: count }, (_, index) => ({ id: `c${index}`, next: index % 2 ? 'b' : 'c' })) },
    b: { id: 'b', choices: [] }, c: { id: 'c', choices: [] },
  } });
  assert.deepEqual(codes(offering(16)), []);
  assert.deepEqual(codes(offering(17)), ['scripted.choices']);
});

test('a path takes at most 32 choices, in the tree and when resolving', () => {
  assert.deepEqual(codes(chain(32)), []);
  assert.deepEqual(codes(chain(33)), ['scripted.depth']);
  const deep = chain(32);
  assert.equal(resolveScriptedPath(deep, Array.from({ length: 32 }, () => 'a')).ok, true);
  const tooLong = resolveScriptedPath(deep, Array.from({ length: 33 }, () => 'a'));
  assert.deepEqual(!tooLong.ok && tooLong.diagnostics.map(item => item.code), ['scripted.path']);
});

test('a patch result without a committed view fails closed', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: () => ({ operations: [] }) });
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.status, 'error');
  assert.deepEqual(conversation.snapshot.diagnostics.map(item => item.code), ['scripted.patch']);
  assert.equal(conversation.snapshot.document, undefined);
});

test('a null result is an empty step: ready without a view, which a later patch cannot extend', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: path => (path.step === 'intro' ? null : path.step === 'markets' ? { operations: [] } : body(path)) });
  const shown = () => conversation.snapshot.document?.root.id;
  const issues = () => conversation.snapshot.diagnostics.map(item => item.code);
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(shown(), undefined);
  assert.deepEqual(issues(), []);
  conversation.choose('markets'); await settle();
  assert.deepEqual(issues(), ['scripted.patch']);
  conversation.goTo(['weather']); await settle();
  assert.equal(shown(), 'root');
  conversation.back(); await settle();
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(shown(), undefined, 'an empty step clears the committed view');
  assert.equal(conversation.snapshot.rendered, false);
});

test('a patch result keeps its revision when it matches and is restamped after a superseded build', async () => {
  const gates: ReturnType<typeof deferred<void>>[] = [];
  const seen: (number | undefined)[] = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: async (path, _controls, context) => {
    seen.push(context.previous?.revision);
    if (!context.previous) return body(path);
    const gate = deferred<void>(); gates.push(gate); await gate.promise;
    return { operations: [{ op: 'replace', nodeId: 'step', node: { id: 'step', type: 'text', text: path.step } }] };
  } });
  conversation.restart(); await settle();
  conversation.choose('markets');
  gates[0]!.resolve(); await settle();
  assert.equal(conversation.snapshot.document!.revision, 2, 'previous revision + 1 is the controller revision');
  conversation.choose('focus');
  conversation.back();
  gates[1]!.resolve(); await settle();
  assert.equal(conversation.snapshot.status, 'building', 'the superseded patch never lands');
  assert.equal(conversation.snapshot.document!.revision, 2);
  gates[2]!.resolve(); await settle();
  const document = conversation.snapshot.document!;
  assert.equal(document.revision, 4, 'restamped past the revision the superseded build consumed');
  assert.equal(document.root.children![0]!.text, 'markets');
  assert.deepEqual(seen, [undefined, 1, 2, 2]);
});

test('a render report for an older document does not take the newer navigation focus hint', async () => {
  const gates: ReturnType<typeof deferred<void>>[] = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: async path => {
    if (path.step !== 'intro') { const gate = deferred<void>(); gates.push(gate); await gate.promise; }
    return body(path);
  } });
  conversation.restart(); await settle();
  conversation.choose('weather');
  assert.equal(conversation.markRendered('guided', 1), true);
  assert.equal(conversation.snapshot.focusTarget, undefined, 'revision 1 belongs to the restart, not to the choice');
  gates[0]!.resolve(); await settle();
  assert.equal(conversation.markRendered('guided', 2), true);
  assert.deepEqual(conversation.snapshot.focusTarget, { reason: 'choose', choiceId: 'dry' });
});

class FakeView extends EventTarget {
  document?: LyraGenView;
  catalog = catalog;
  assignments = 0;
  constructor(private readonly inside: readonly unknown[] = []) { super(); }
  contains(node: unknown): boolean { return this.inside.includes(node); }
}
const ready = (view: EventTarget, surfaceId: string, revision: number) => view.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: { surfaceId, revision } }));

test('focus restores when it sits inside focusScope and stays put when it sits elsewhere', async () => {
  const scoped = { shadowRoot: null, isConnected: true };
  const outside = { shadowRoot: null, isConnected: true };
  const owner = { activeElement: scoped as unknown, body: {} };
  let focused = 0;
  const target = { ownerDocument: owner, focus: () => { focused++; } } as unknown as HTMLElement;
  const scope = { contains: (node: unknown) => node === scoped } as unknown as Element;
  const view = new FakeView();
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'scope', buildStep: body });
  const connection = connectScriptedConversation(conversation, view, { resolveFocus: () => target, focusScope: scope });
  conversation.restart(); await settle();
  ready(view, 'scope', view.document!.revision);
  assert.equal(focused, 1);
  owner.activeElement = outside;
  conversation.choose('markets'); await settle();
  ready(view, 'scope', view.document!.revision);
  assert.equal(focused, 1, 'focus outside the view and the scope is left alone');
  connection.disconnect();
});

test('with assign: false the host owns the view document; readiness follows the matching ready event', async () => {
  const view = new FakeView();
  const other = createCatalog({ id: 'other', version: '1', components: { text: { tag: 'p', properties: {}, text: true } } });
  view.catalog = other;
  const readies: number[] = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'hosted', buildStep: body });
  const connection = connectScriptedConversation(conversation, view, { assign: false, onReady: snapshot => readies.push(snapshot.document!.revision) });
  conversation.restart(); await settle();
  assert.equal(view.document, undefined, 'the helper never assigns the document');
  assert.equal(view.catalog, other, 'nor the catalog');
  const first = conversation.snapshot.document!;
  ready(view, 'elsewhere', first.revision);
  ready(view, 'hosted', first.revision + 7);
  assert.equal(conversation.snapshot.rendered, false);
  view.document = { ...first, revision: first.revision - 1 } as LyraGenView;
  ready(view, 'hosted', first.revision);
  assert.equal(conversation.snapshot.rendered, false, 'the view still shows another revision');
  view.document = first;
  ready(view, 'hosted', first.revision);
  assert.equal(conversation.snapshot.rendered, true);
  assert.deepEqual(readies, [first.revision]);
  connection.disconnect();
});

test('a disposed conversation answers every call with disposed and publishes nothing more', async () => {
  let aborted = 0, published = 0;
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'end', buildStep: (_path, _controls, { signal }) => { signal.addEventListener('abort', () => { aborted++; }); return new Promise(() => {}); } });
  conversation.subscribe(() => { published++; });
  assert.equal(conversation.setControls({ year: 1 }), 'accepted', 'controls set before the first step wait for it');
  assert.deepEqual([conversation.snapshot.status, conversation.snapshot.controls], ['idle', { year: 1 }]);
  conversation.restart(); conversation.dispose();
  const before = published; conversation.dispose();
  assert.deepEqual([aborted, published], [1, before]);
  for (const call of [() => conversation.choose('x'), () => conversation.back(), () => conversation.goTo([]), () => conversation.setControls({}), () => conversation.restart(), () => conversation.retry()]) assert.equal(call(), 'disposed');
  conversation.subscribe(() => { published++; })();
  await settle(); assert.equal(published, before);
});

test('a step that returns no view, or a patch that does not fit, fails and keeps the shown document', async () => {
  const answers: unknown[] = [{ root: { id: 'root', type: 'stack' } }, { operations: [{ op: 'remove', nodeId: 'gone' }] }, { something: 'else' }, 'text'];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'bad', buildStep: () => answers.shift() as never });
  conversation.restart(); await settle();
  const shown = conversation.snapshot.document; assert.ok(shown);
  for (const code of ['identity.conflict', 'scripted.build', 'scripted.build']) {
    conversation.setControls({ again: code }); await settle();
    assert.deepEqual([conversation.snapshot.status, conversation.snapshot.diagnostics[0]?.code], ['error', code]);
    assert.equal(conversation.snapshot.document, shown);
  }
});

test('a build that disposes or restarts its own conversation never lands', async () => {
  let builds = 0;
  const conversation: ReturnType<typeof createScriptedConversation> = createScriptedConversation({ tree, catalog, surfaceId: 'self', buildStep: () => { if (++builds === 1) conversation.restart(); return { root: { id: 'root', type: 'stack' } }; } });
  conversation.restart(); await settle();
  assert.deepEqual([builds, conversation.snapshot.status, conversation.snapshot.generation], [2, 'ready', 2]);
  let once = true;
  conversation.subscribe(snapshot => { if (snapshot.status === 'building' && once) { once = false; conversation.dispose(); } });
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.status, 'disposed');
});

test('a connection ignores events without a detail and can be ended twice', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'view', buildStep: () => ({ root: { id: 'root', type: 'stack' } }) });
  const view = Object.assign(new EventTarget(), { catalog }) as EventTarget & { catalog: typeof catalog; document?: LyraGenView };
  const connection = connectScriptedConversation(conversation, view);
  conversation.restart(); await settle();
  view.dispatchEvent(new Event('lr-gen-ready'));
  assert.equal(conversation.snapshot.rendered, false);
  connection.disconnect(); connection.disconnect();
  view.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: { surfaceId: 'view', revision: view.document!.revision } }));
  assert.equal(conversation.snapshot.rendered, false);
});

test('a patch that replaces a defective part keeps its warning when a failed build used up a revision', async () => {
  let build = 0;
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'repaired', validation: { recovery: 'isolate' }, buildStep: path => {
    if (++build === 1) return body(path);
    if (build === 2) throw new Error('lost');
    return { operations: [{ op: 'insert', parentId: 'root', node: { id: 'odd', type: 'gone' } }] };
  } });
  conversation.restart(); await settle();
  for (const status of ['error', 'ready']) { conversation.setControls({ again: status }); await settle(); assert.equal(conversation.snapshot.status, status); }
  assert.equal(conversation.snapshot.document?.revision, 3);
  assert.deepEqual(conversation.snapshot.diagnostics.map(item => [item.code, item.severity]), [['catalog.component', 'warning']]);
});

test('a build that ends its conversation before it throws stays disposed, and a listener may end the connection it feeds', async () => {
  const conversation: ReturnType<typeof createScriptedConversation> = createScriptedConversation({ tree, catalog, surfaceId: 'ended', buildStep: () => { conversation.dispose(); throw new Error('lost'); } });
  conversation.restart(); await settle();
  assert.deepEqual([conversation.snapshot.status, conversation.snapshot.diagnostics], ['disposed', []]);
  const running = createScriptedConversation({ tree, catalog, surfaceId: 'view', buildStep: body });
  const view = Object.assign(new EventTarget(), { catalog }) as EventTarget & { catalog: typeof catalog; document?: LyraGenView };
  let connection: { disconnect(): void } | undefined;
  running.subscribe(() => connection?.disconnect());
  connection = connectScriptedConversation(running, view);
  running.restart(); await settle();
  assert.deepEqual([running.snapshot.status, view.document], ['ready', undefined]);
});

test('a conversation whose revisions are used up reports it instead of repeating one', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'last', revisionStart: Number.MAX_SAFE_INTEGER, buildStep: body });
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.document?.revision, Number.MAX_SAFE_INTEGER);
  conversation.restart(); await settle();
  assert.deepEqual([conversation.snapshot.status, conversation.snapshot.diagnostics.map(item => item.code)], ['error', ['revision.exhausted']]);
});
