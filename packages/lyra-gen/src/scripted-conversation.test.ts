import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog } from './catalog.js';
import {
  connectScriptedConversation, createScriptedConversation, resolveScriptedPath, validateScriptedTree,
  type LyraGenScriptedBuildResult, type LyraGenScriptedPath, type LyraGenScriptedSnapshot, type LyraGenScriptedTree,
} from './scripted-conversation.js';
import type { JsonValue, LyraGenCatalog } from './types.js';

const catalog: LyraGenCatalog = createCatalog({ id: 'scripted', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: {}, text: true },
} });
type Copy = { readonly key: string };
const tree: LyraGenScriptedTree<Copy> = {
  start: 'intro',
  steps: {
    intro: { id: 'intro', copy: { key: 'intro' }, choices: [
      { id: 'markets', next: 'markets', copy: { key: 'pick-markets' } },
      { id: 'weather', next: 'weather', copy: { key: 'pick-weather' } },
    ] },
    markets: { id: 'markets', choices: [
      { id: 'focus', next: 'done' },
      { id: 'compare', next: 'done' },
    ] },
    weather: { id: 'weather', choices: [
      { id: 'dry', next: 'done' },
      { id: 'warm', next: 'done' },
    ] },
    done: { id: 'done', choices: [] },
  },
};
const body = (path: LyraGenScriptedPath, controls: Readonly<Record<string, JsonValue>>): LyraGenScriptedBuildResult => ({
  root: { id: 'root', type: 'stack', children: [{ id: 'step', type: 'text', text: `${path.step}:${JSON.stringify(controls)}` }] },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test('the tree validator rejects unknown targets, cycles, duplicate ids, unreachable steps and lone follow-ups', () => {
  assert.equal(validateScriptedTree(tree).ok, true);
  const codes = (input: unknown) => { const result = validateScriptedTree(input); return result.ok ? [] : result.diagnostics.map(item => item.code); };
  assert.ok(codes({ ...tree, start: 'missing' }).includes('scripted.start'));
  assert.ok(codes({ start: 'a', steps: { a: { id: 'a', choices: [{ id: 'x', next: 'b' }, { id: 'y', next: 'c' }] }, b: { id: 'b', choices: [] } } }).includes('scripted.size'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, done: { id: 'done', choices: [{ id: 'again', next: 'intro' }, { id: 'other', next: 'markets' }] } } }).includes('scripted.cycle'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, markets: { id: 'markets', choices: [{ id: 'focus', next: 'done' }, { id: 'focus', next: 'done' }] } } }).includes('scripted.duplicate'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, markets: { id: 'markets', choices: [{ id: 'focus', next: 'nowhere' }, { id: 'compare', next: 'done' }] } } }).includes('scripted.target'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, markets: { id: 'markets', choices: [{ id: 'focus', next: 'done' }] } } }).includes('scripted.choices'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, orphan: { id: 'orphan', choices: [] } } }).includes('scripted.unreachable'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, done: { id: 'other', choices: [] } } }).includes('scripted.identity'));
  assert.ok(codes({ ...tree, steps: { ...tree.steps, done: { id: 'done', choices: [{ id: 'bad id', next: 'x' }] } } }).includes('scripted.identity'));
  assert.throws(() => createScriptedConversation({ tree: { ...tree, start: 'missing' }, catalog, surfaceId: 's', buildStep: body }), TypeError);
  assert.throws(() => createScriptedConversation({ tree, catalog, surfaceId: 'bad id', buildStep: body }), TypeError);
});

test('paths resolve only through declared follow-up choices', () => {
  const ok = resolveScriptedPath(tree, ['weather', 'dry']);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value, { choices: ['weather', 'dry'], steps: ['intro', 'weather', 'done'], step: 'done' });
  assert.equal(resolveScriptedPath(tree, ['weather', 'focus']).ok, false);
  assert.equal(resolveScriptedPath(tree, ['weather', 'dry', 'more']).ok, false);
});

test('choose, back and restart publish strictly increasing revisions on one surface and never reuse one', async () => {
  const seen: number[] = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: body });
  conversation.subscribe(snapshot => { if (snapshot.document && seen.at(-1) !== snapshot.document.revision) seen.push(snapshot.document.revision); });
  assert.equal(conversation.snapshot.status, 'idle');
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(conversation.snapshot.document?.surfaceId, 'guided');
  assert.deepEqual(conversation.snapshot.choices.map(choice => choice.id), ['markets', 'weather']);
  assert.equal(conversation.choose('markets'), 'accepted'); await settle();
  assert.equal(conversation.choose('dry'), 'unknown');
  assert.equal(conversation.choose('focus'), 'accepted'); await settle();
  assert.equal(conversation.snapshot.terminal, true);
  assert.equal(conversation.back(), 'accepted'); await settle();
  assert.equal(conversation.snapshot.step.id, 'markets');
  assert.equal(conversation.back(), 'accepted'); await settle();
  assert.equal(conversation.back(), 'unavailable');
  assert.equal(conversation.choose('weather'), 'accepted'); await settle();
  conversation.restart(); await settle();
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(conversation.snapshot.path, []);
});

test('the transcript pairs application-owned prompt and answer copy without adding text', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: body });
  conversation.restart(); conversation.choose('markets'); await settle();
  assert.deepEqual(conversation.snapshot.transcript.map(entry => [entry.kind, entry.id, entry.copy?.key ?? null]), [
    ['prompt', 'prompt:0:intro', 'intro'], ['answer', 'answer:0:markets', 'pick-markets'], ['prompt', 'prompt:1:markets', null],
  ]);
});

test('a superseded build and a late render report for an old revision never land', async () => {
  const gates = new Map<string, ReturnType<typeof deferred<LyraGenScriptedBuildResult>>>();
  const aborted: string[] = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: (path, controls, context) => {
    const gate = deferred<LyraGenScriptedBuildResult>();
    gates.set(path.step, gate);
    context.signal.addEventListener('abort', () => aborted.push(path.step));
    return gate.promise.then(() => body(path, controls));
  } });
  conversation.restart();
  gates.get('intro')!.resolve(body({ choices: [], steps: ['intro'], step: 'intro' }, {})); await settle();
  const first = conversation.snapshot.document!.revision;
  conversation.choose('markets');
  conversation.back();
  assert.deepEqual(aborted, ['markets']);
  gates.get('markets')!.resolve(body({ choices: [], steps: [], step: 'markets' }, {})); await settle();
  assert.equal(conversation.snapshot.status, 'building');
  assert.equal(conversation.snapshot.document!.revision, first);
  gates.get('intro')!.resolve(body({ choices: [], steps: ['intro'], step: 'intro' }, {})); await settle();
  const current = conversation.snapshot.document!.revision;
  assert.equal(current, first + 2, 'the superseded build consumed its own revision');
  assert.equal(conversation.markRendered('guided', first), false);
  assert.equal(conversation.markRendered('elsewhere', current), false);
  assert.equal(conversation.snapshot.rendered, false);
  assert.equal(conversation.markRendered('guided', current), true);
  assert.equal(conversation.snapshot.rendered, true);
  assert.deepEqual(conversation.snapshot.focusTarget, { reason: 'back', choiceId: 'markets' });
});

test('control edits coalesce into one in-flight revision and the latest values win', async () => {
  const builds: string[] = [];
  const gates: Array<ReturnType<typeof deferred<void>>> = [];
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', controls: { nights: 1 }, buildStep: async (path, controls) => {
    builds.push(JSON.stringify(controls));
    const gate = deferred<void>(); gates.push(gate); await gate.promise;
    return body(path, controls);
  } });
  conversation.restart(); gates[0]!.resolve(); await settle();
  assert.equal(conversation.markRendered('guided', 1), true);
  assert.deepEqual(conversation.snapshot.focusTarget, { reason: 'restart', choiceId: 'markets' });
  conversation.setControls({ nights: 2 });
  assert.equal(conversation.snapshot.focusTarget, undefined);
  conversation.setControls({ nights: 3 });
  conversation.setControls({ nights: 4 });
  assert.deepEqual(conversation.snapshot.controls, { nights: 4 });
  assert.equal(builds.length, 2);
  gates[1]!.resolve(); await settle();
  assert.equal(builds.length, 3);
  assert.equal(conversation.snapshot.document!.revision, 2);
  gates[2]!.resolve(); await settle();
  assert.deepEqual(builds, ['{"nights":1}', '{"nights":2}', '{"nights":4}']);
  assert.equal(conversation.snapshot.document!.revision, 3);
  assert.equal(conversation.snapshot.status, 'ready');
  conversation.markRendered('guided', 3);
  assert.equal(conversation.snapshot.focusTarget, undefined, 'a control edit never asks to move focus');
  assert.throws(() => conversation.setControls({ nights: undefined as unknown as JsonValue }), TypeError);
});

test('patch results apply to the committed view and are restamped to the controller revision', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: (path, _controls, context) => context.previous
    ? { operations: [{ op: 'replace', nodeId: 'step', node: { id: 'step', type: 'text', text: path.step } }] }
    : body(path, {}) });
  conversation.restart(); await settle();
  const first = conversation.snapshot.document!;
  conversation.choose('weather'); conversation.back(); conversation.choose('markets'); await settle();
  const next = conversation.snapshot.document!;
  assert.equal(next.revision, 4);
  assert.equal(next.root.children![0]!.text, 'markets');
  assert.notEqual(next, first);
});

test('invalid views and thrown builds fail closed with generic diagnostics; retry recovers', async () => {
  let fail: 'throw' | 'invalid' | undefined = 'throw';
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: path => {
    if (fail === 'throw') throw new Error('secret detail');
    if (fail === 'invalid') return { root: { id: 'root', type: 'script', text: 'x' } };
    return body(path, {});
  } });
  const snapshots: LyraGenScriptedSnapshot<Copy>[] = [];
  conversation.subscribe(snapshot => snapshots.push(snapshot));
  conversation.restart(); await settle();
  assert.equal(conversation.snapshot.status, 'error');
  assert.equal(conversation.snapshot.diagnostics[0]!.code, 'scripted.build');
  assert.ok(!JSON.stringify(conversation.snapshot.diagnostics).includes('secret'));
  fail = 'invalid'; conversation.retry(); await settle();
  assert.equal(conversation.snapshot.status, 'error');
  assert.equal(conversation.snapshot.document, undefined);
  fail = undefined; conversation.retry(); await settle();
  assert.equal(conversation.snapshot.status, 'ready');
  assert.equal(conversation.snapshot.document!.revision, 3);
  assert.ok(snapshots.every(snapshot => Object.isFrozen(snapshot)));
  conversation.dispose();
  assert.equal(conversation.choose('markets'), 'disposed');
  assert.equal(conversation.snapshot.status, 'disposed');
});

test('goTo restores a validated path and rejects an undeclared one', async () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', revisionStart: 40, buildStep: body });
  assert.equal(conversation.goTo(['weather', 'focus']), 'unknown');
  assert.equal(conversation.goTo(['weather', 'warm']), 'accepted'); await settle();
  assert.equal(conversation.snapshot.document!.revision, 40);
  assert.deepEqual(conversation.snapshot.steps, ['intro', 'weather', 'done']);
  assert.equal(conversation.snapshot.canGoBack, true);
});

const stepDefaults: LyraGenScriptedTree<Copy> = {
  ...tree,
  steps: { ...tree.steps, weather: { ...tree.steps['weather']!, controls: { unit: 'celsius', nights: 5 } } },
};

test('controls keep their edited values across navigation when controlsOnNavigate is unset', async () => {
  const builds: string[] = [];
  const conversation = createScriptedConversation({ tree: stepDefaults, catalog, surfaceId: 'guided', controls: { nights: 1 }, buildStep: (path, controls) => {
    builds.push(`${path.step}:${JSON.stringify(controls)}`);
    return body(path, controls);
  } });
  conversation.restart(); await settle();
  conversation.setControls({ nights: 2 }); await settle();
  conversation.choose('weather'); await settle();
  conversation.back(); await settle();
  conversation.restart(); await settle();
  // Step defaults apply only with controlsOnNavigate: 'reset'.
  assert.deepEqual(builds, ['intro:{"nights":1}', 'intro:{"nights":2}', 'weather:{"nights":2}', 'intro:{"nights":2}', 'intro:{"nights":2}']);
  assert.deepEqual(conversation.snapshot.controls, { nights: 2 });
});

test('controlsOnNavigate reset rebuilds the controls from the initial values and the entered step defaults', async () => {
  const builds: string[] = [];
  const conversation = createScriptedConversation({ tree: stepDefaults, catalog, surfaceId: 'guided', controls: { nights: 1, unit: 'kelvin' }, controlsOnNavigate: 'reset', buildStep: (path, controls) => {
    builds.push(`${path.step}:${JSON.stringify(controls)}`);
    return body(path, controls);
  } });
  assert.deepEqual(conversation.snapshot.controls, { nights: 1, unit: 'kelvin' });
  conversation.restart(); await settle();
  conversation.setControls({ nights: 2 }); await settle();
  conversation.choose('weather'); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 5, unit: 'celsius' });
  conversation.setControls({ nights: 7 }); await settle();
  conversation.retry(); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 7, unit: 'celsius' }, 'retry rebuilds the same step with its edits');
  conversation.choose('dry'); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 1, unit: 'kelvin' });
  conversation.back(); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 5, unit: 'celsius' }, 'Back re-enters the step from its defaults');
  conversation.setControls({ nights: 9 }); await settle();
  conversation.restart(); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 1, unit: 'kelvin' });
  conversation.goTo(['weather']); await settle();
  assert.deepEqual(conversation.snapshot.controls, { nights: 5, unit: 'celsius' });
  assert.deepEqual(builds, [
    'intro:{"nights":1,"unit":"kelvin"}', 'intro:{"nights":2,"unit":"kelvin"}',
    'weather:{"nights":5,"unit":"celsius"}', 'weather:{"nights":7,"unit":"celsius"}', 'weather:{"nights":7,"unit":"celsius"}',
    'done:{"nights":1,"unit":"kelvin"}', 'weather:{"nights":5,"unit":"celsius"}', 'weather:{"nights":9,"unit":"celsius"}',
    'intro:{"nights":1,"unit":"kelvin"}', 'weather:{"nights":5,"unit":"celsius"}',
  ]);
  assert.ok(Object.isFrozen(conversation.snapshot.controls));
});

test('with controlsOnNavigate reset, edits on one step still coalesce and navigation drops a queued edit', async () => {
  const builds: string[] = [];
  const gates: Array<ReturnType<typeof deferred<void>>> = [];
  const conversation = createScriptedConversation({ tree: stepDefaults, catalog, surfaceId: 'guided', controls: { nights: 1 }, controlsOnNavigate: 'reset', buildStep: async (path, controls) => {
    builds.push(`${path.step}:${JSON.stringify(controls)}`);
    const gate = deferred<void>(); gates.push(gate); await gate.promise;
    return body(path, controls);
  } });
  conversation.restart(); gates[0]!.resolve(); await settle();
  conversation.setControls({ nights: 2 });
  conversation.setControls({ nights: 3 });
  conversation.setControls({ nights: 4 });
  assert.equal(builds.length, 2);
  gates[1]!.resolve(); await settle();
  gates[2]!.resolve(); await settle();
  assert.deepEqual(builds, ['intro:{"nights":1}', 'intro:{"nights":2}', 'intro:{"nights":4}']);
  assert.equal(conversation.snapshot.document!.revision, 3);
  conversation.setControls({ nights: 6 });
  conversation.setControls({ nights: 8 });
  conversation.choose('weather');
  assert.deepEqual(conversation.snapshot.controls, { nights: 5, unit: 'celsius' });
  for (const gate of gates.slice(3)) gate.resolve();
  await settle();
  gates.at(-1)!.resolve(); await settle();
  assert.deepEqual(builds.slice(3), ['intro:{"nights":6}', 'weather:{"nights":5,"unit":"celsius"}']);
  assert.equal(conversation.snapshot.status, 'ready');
  assert.deepEqual(conversation.snapshot.controls, { nights: 5, unit: 'celsius' });
});

test('invalid step controls and an unknown controlsOnNavigate are rejected', () => {
  const bad = { ...tree, steps: { ...tree.steps, weather: { ...tree.steps['weather']!, controls: [1] } } };
  const result = validateScriptedTree(bad);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.diagnostics[0]!.code, 'scripted.controls');
  const tooMany = Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`k${index}`, index]));
  assert.equal(validateScriptedTree({ ...tree, steps: { ...tree.steps, done: { id: 'done', choices: [], controls: tooMany } } }).ok, false);
  assert.throws(() => createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: body, controlsOnNavigate: 'clear' as 'reset' }), TypeError);
  const initial = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`a${index}`, index]));
  const step = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`b${index}`, index]));
  const wide = { ...tree, steps: { ...tree.steps, done: { id: 'done', choices: [], controls: step } } };
  assert.throws(() => createScriptedConversation({ tree: wide, catalog, surfaceId: 'guided', buildStep: body, controls: initial, controlsOnNavigate: 'reset' }), TypeError);
  assert.doesNotThrow(() => createScriptedConversation({ tree: wide, catalog, surfaceId: 'guided', buildStep: body, controls: initial }));
});

test('connect restores focus through a capability check, so a view from another realm still counts as containing focus', async () => {
  const inner = { shadowRoot: null, isConnected: true };
  const body_ = {};
  class FakeView extends EventTarget {
    document?: import('./types.js').LyraGenView;
    catalog = catalog;
    contains(node: unknown): boolean { return node === inner; }
  }
  const view = new FakeView();
  let focused = 0;
  const target = { ownerDocument: { activeElement: inner, body: body_ }, focus: () => { focused++; } } as unknown as HTMLElement;
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'realm', buildStep: body });
  const connection = connectScriptedConversation(conversation, view, { resolveFocus: () => target });
  conversation.restart(); await settle();
  const document = view.document!;
  assert.doesNotThrow(() => view.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: { surfaceId: document.surfaceId, revision: document.revision } })));
  await settle();
  assert.equal(focused, 1);
  connection.disconnect();
});

test('reentrant disposal in a subscriber does not resurrect a queued control build and empty steps clear view.document', async () => {
  const gates: Array<ReturnType<typeof deferred<void>>> = [];
  let buildCalls = 0;
  const conversation = createScriptedConversation({
    tree, catalog, surfaceId: 'guided', controls: { nights: 1 },
    buildStep: async (path, controls) => {
      buildCalls++;
      const gate = deferred<void>();
      gates.push(gate);
      await gate.promise;
      return body(path, controls);
    },
  });
  conversation.restart();
  conversation.setControls({ nights: 2 });
  conversation.subscribe(snapshot => {
    if (snapshot.status === 'ready') conversation.dispose();
  });
  gates[0]!.resolve();
  await settle();
  assert.equal(buildCalls, 1);
  assert.equal(conversation.snapshot.status, 'disposed');

  const emptyConv = createScriptedConversation({
    tree, catalog, surfaceId: 'guided',
    buildStep: path => path.step === 'intro' ? body(path, {}) : null,
  });
  class FakeView extends EventTarget {
    document?: import('./types.js').LyraGenView;
    catalog = catalog;
  }
  const view = new FakeView();
  const conn = connectScriptedConversation(emptyConv, view);
  emptyConv.restart();
  await settle();
  assert.ok(view.document !== undefined);
  emptyConv.choose('weather');
  await settle();
  assert.equal(emptyConv.snapshot.document, undefined);
  assert.equal(view.document, undefined);
  conn.disconnect();
  emptyConv.dispose();
});

test('a tree or option that is no script is refused before anything runs', () => {
  for (const input of [null, { steps: {} }, { start: 'a', steps: [] }, { start: 'a', steps: { a: 7 } }, { start: 'a', steps: { a: { id: 'a', choices: 'x' } } }, { start: 'a', steps: { a: { id: 'a', choices: [{ id: 'x' }] } } }]) {
    assert.ok(validateScriptedTree(input).diagnostics.some(({ code }) => code === 'scripted.tree'), JSON.stringify(input));
  }
  assert.throws(() => createScriptedConversation({ surfaceId: 's', catalog, tree: { steps: {} } as never, buildStep: body as never }), /scripted\.tree at \//u);
  assert.throws(() => createScriptedConversation({ surfaceId: 's', catalog, tree } as never), /buildStep/u);
  assert.throws(() => createScriptedConversation({ surfaceId: 's', catalog, tree, buildStep: body as never, revisionStart: -1 } as never), /revisionStart/u);
});

test('a build that rejects after a listener ended its run is not an unhandled rejection', async () => {
  const unhandled: unknown[] = [];
  const record = (reason: unknown): void => { unhandled.push(reason); };
  process.on('unhandledRejection', record);
  try {
    for (const end of ['dispose', 'choose'] as const) {
      let builds = 0;
      const conversation = createScriptedConversation({ tree, catalog, surfaceId: 's', buildStep: path => ++builds === 1 ? Promise.reject(new Error('offline')) : body(path, {}) });
      conversation.subscribe(snapshot => { if (snapshot.status === 'building' && builds === 1) { if (end === 'dispose') conversation.dispose(); else conversation.choose('markets'); } });
      conversation.restart();
      await settle();
      assert.equal(conversation.snapshot.status, end === 'dispose' ? 'disposed' : 'ready');
    }
    assert.deepEqual(unhandled, []);
  } finally { process.off('unhandledRejection', record); }
});

test('an abort listener that disposes or navigates wins over the run that aborted it', async () => {
  for (const end of ['dispose', 'choose'] as const) {
    const built: string[] = [];
    const conversation = createScriptedConversation({ tree, catalog, surfaceId: 's', buildStep: (path, _controls, { signal }) => {
      built.push(path.step);
      if (built.length > 1) return body(path, {});
      signal.addEventListener('abort', () => { if (end === 'dispose') conversation.dispose(); else conversation.goTo(['weather']); }, { once: true });
      return new Promise<never>(() => {});
    } });
    conversation.restart();
    conversation.choose('markets');
    await settle();
    assert.deepEqual(built, end === 'dispose' ? ['intro'] : ['intro', 'weather']);
    assert.equal(conversation.snapshot.status, end === 'dispose' ? 'disposed' : 'ready');
    if (end === 'dispose') assert.equal(conversation.restart(), 'disposed');
    else assert.equal(conversation.snapshot.step.id, 'weather');
  }
});

test('a subscriber that publishes again or unsubscribes another leaves each listener with the newest state once', () => {
  const conversation = createScriptedConversation({ tree, catalog, surfaceId: 'guided', buildStep: () => new Promise<LyraGenScriptedBuildResult>(() => {}) });
  const seen: string[] = [];
  let left = 0;
  conversation.subscribe(snapshot => { offLeft(); if (snapshot.status !== 'disposed') conversation.dispose(); });
  conversation.subscribe(snapshot => { seen.push(snapshot.status); });
  const offLeft = conversation.subscribe(() => { left++; });
  conversation.restart();
  assert.deepEqual([seen, left], [['disposed'], 0]);
});
