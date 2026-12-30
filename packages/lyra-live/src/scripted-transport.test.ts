import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initialCatalog, liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenScriptedControls, LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import { scriptedTransport, type ScriptedStepContext } from './scripted-transport.js';
import type { LiveWireEvent } from './types.js';

const tree: LyraGenScriptedTree<string> = {
  start: 'start',
  steps: {
    start: { id: 'start', copy: 'Pick a topic', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
    sales: { id: 'sales', choices: [{ id: 'region', next: 'region', copy: 'By region' }, { id: 'month', next: 'month', copy: 'By month' }] },
    costs: { id: 'costs', choices: [] },
    region: { id: 'region', choices: [] },
    month: { id: 'month', choices: [] },
  },
};

interface Seen { step: string; controls: LyraGenScriptedControls; reason: ScriptedStepContext['reason'] }

function transport(opts: { wait?: boolean } = {}) {
  const seen: Seen[] = [];
  const t = scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 0,
    step: async (path, controls, ctx) => {
      seen.push({ step: path.step, controls, reason: ctx.reason });
      if (opts.wait && path.step !== 'start') {
        await new Promise<void>(resolve => ctx.signal.addEventListener('abort', () => resolve(), { once: true }));
      }
      return { reply: `Here is ${path.step}.`, title: `Title ${path.step}`, view: { root: { id: 'root', type: 'text', text: path.step } } };
    },
  });
  return { t, seen };
}

async function collect(events: AsyncIterable<LiveWireEvent>): Promise<LiveWireEvent[]> {
  const out: LiveWireEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const send = (t: ReturnType<typeof transport>['t'], prompt: string, signal = new AbortController().signal) =>
  collect(t.send({ prompt, history: [], conversationId: 'conversation-1' }, signal));

test('scripted transport walks a 2-level tree and choices() follows', async () => {
  const { t } = transport();
  assert.equal(t.mode, 'scripted');
  assert.deepEqual(t.choices(), [{ id: 'sales', label: 'Show sales' }, { id: 'costs', label: 'Show costs' }]);

  const first = await send(t, 'show SALES ');
  assert.deepEqual(first.map(event => event.type), ['text', 'dashboard', 'done']);
  assert.deepEqual(first[0], { type: 'text', text: 'Here is sales.' });
  const dashboard = first[1] as Extract<LiveWireEvent, { type: 'dashboard' }>;
  assert.equal(dashboard.title, 'Title sales');
  assert.equal((dashboard.view as { root: { text: string } }).root.text, 'sales');
  const done = first[2] as Extract<LiveWireEvent, { type: 'done' }>;
  assert.deepEqual(done.history, [
    { role: 'user', parts: [{ type: 'text', text: 'show SALES ' }] },
    { role: 'assistant', parts: [{ type: 'text', text: 'Here is sales.' }] },
  ]);
  assert.deepEqual(done.usage, { input: 0, output: 0 });
  assert.deepEqual(t.choices(), [{ id: 'region', label: 'By region' }, { id: 'month', label: 'By month' }]);
  assert.equal(t.canGoBack(), true);

  const second = await send(t, 'month');
  assert.equal((second[0] as { text: string }).text, 'Here is month.');
  assert.deepEqual(t.choices(), []);
});

test('labels that differ only in case stay apart, and a named choice wins over the label', async () => {
  const cased: LyraGenScriptedTree<string> = {
    start: 'start',
    steps: { start: { id: 'start', choices: [{ id: 'large', next: 'large', copy: 'MW' }, { id: 'small', next: 'small', copy: 'mW' }] }, large: { id: 'large', choices: [] }, small: { id: 'small', choices: [] } },
  };
  const reached = async (request: { prompt: string; choiceId?: string }) => {
    const t = scriptedTransport({ tree: cased, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: path.step, title: path.step, view: null }) });
    await collect(t.send({ history: [], ...request }, new AbortController().signal));
    return t.conversation.snapshot.step.id;
  };
  assert.deepEqual([await reached({ prompt: 'MW' }), await reached({ prompt: ' mW ' }), await reached({ prompt: 'mw' })], ['large', 'small', 'large']);
  assert.equal(await reached({ prompt: 'MW', choiceId: 'small' }), 'small');
  assert.equal(await reached({ prompt: 'mW', choiceId: 'gone' }), 'small');
});

test('the host names each choice once per typed text', async () => {
  const asked: string[] = [];
  const t = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, label: choice => { asked.push(choice.id); return choice.copy ?? ''; }, step: path => ({ reply: path.step, title: path.step, view: null }) });
  await collect(t.send({ history: [], prompt: 'SHOW COSTS' }, new AbortController().signal));
  assert.deepEqual([asked, t.conversation.snapshot.step.id], [['sales', 'costs'], 'costs']);
});

test('an unmatched prompt is a request error and does not move', async () => {
  const { t, seen } = transport();
  const events = await send(t, 'something else');
  assert.deepEqual(events, [{ type: 'error', code: 'request' }]);
  assert.equal(seen.length, 0);
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
});

test('revisions increase across sends', async () => {
  const { t } = transport();
  const a = (await send(t, 'sales'))[1] as unknown as { view: { revision: number } };
  const b = (await send(t, 'region'))[1] as unknown as { view: { revision: number } };
  assert.ok(b.view.revision > a.view.revision);
});

test('restart() shows the start step and back() undoes the latest choice', async () => {
  const { t, seen } = transport();
  const start = await t.restart();
  assert.ok(start.ok);
  assert.equal(start.ok && start.reply, 'Here is start.');
  await send(t, 'sales');
  const back = await t.back();
  assert.ok(back.ok);
  assert.equal(back.ok && back.title, 'Title start');
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
  assert.equal(t.canGoBack(), false);
  assert.deepEqual(await t.back(), { ok: false, code: 'request' });
  assert.deepEqual(seen.map(entry => entry.reason), ['restart', 'choose', 'back']);
});

test('scenario controls reach the step and rebuild the current view', async () => {
  const { t, seen } = transport();
  await send(t, 'sales');
  const result = await t.setControls({ period: 'q1' });
  assert.ok(result.ok);
  assert.equal(seen.at(-1)?.reason, 'controls');
  assert.deepEqual(seen.at(-1)?.controls, { period: 'q1' });
  assert.deepEqual(t.controls(), { period: 'q1' });
});

test('abort ends iteration with an aborted error and keeps the previous step', async () => {
  const { t } = transport({ wait: true });
  const controller = new AbortController();
  const pending = send(t, 'sales', controller.signal);
  setTimeout(() => controller.abort(), 10);
  const events = await pending;
  assert.deepEqual(events, [{ type: 'error', code: 'aborted' }]);
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
});

test('a step that fails to build is a failed turn', async () => {
  const t = scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 0,
    step: async () => ({ reply: 'x', title: 'x', view: { root: { id: 'root', type: 'no-such-role' } } }),
  });
  const events = await collect(t.send({ prompt: 'sales', history: [], conversationId: 'conversation-1' }, new AbortController().signal));
  assert.deepEqual(events, [{ type: 'error', code: 'failed' }]);
});

test('a null step view is an empty step: restart and back to it answer view null', async () => {
  const t = scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 0,
    step: path => ({ reply: '', title: '', view: path.step === 'start' ? null : { root: { id: 'root', type: 'text', text: path.step } } }),
  });
  assert.deepEqual(await t.restart(), { ok: true, reply: '', title: '', view: null });
  assert.equal((await send(t, 'sales'))[0]?.type, 'dashboard');
  assert.deepEqual(await t.back(), { ok: true, reply: '', title: '', view: null });
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
});

test('an aborted turn leaves the conversation where a later restart() put it', async () => {
  const { t } = transport();
  await send(t, 'sales');
  const controller = new AbortController();
  const turn = collect(t.send({ prompt: 'region', history: [], conversationId: 'conversation-1' }, controller.signal));
  await Promise.resolve();
  controller.abort();
  const restarted = t.restart();
  assert.deepEqual((await turn).at(-1), { type: 'error', code: 'aborted' });
  assert.equal((await restarted).ok, true);
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
  assert.equal(t.canGoBack(), false);
});

test('restart during thinkMs supersedes an already-settled step without yielding stale output', async () => {
  const t = scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 40,
    step: path => ({ reply: `reply-${path.step}`, title: `title-${path.step}`, view: { root: { id: 'root', type: 'text', text: path.step } } }),
  });
  const pending = collect(t.send({ prompt: 'sales', history: [], conversationId: 'conversation-1' }, new AbortController().signal));
  await new Promise(resolve => setTimeout(resolve, 10));
  const restarted = await t.restart();
  assert.equal(restarted.ok, true);
  const events = await pending;
  assert.deepEqual(events, [{ type: 'error', code: 'aborted' }]);
  assert.deepEqual(t.choices().map(choice => choice.id), ['sales', 'costs']);
});

test('labels come from the host, the copy or the id, and a step without copy says nothing', async () => {
  const start = { id: 'start', choices: [{ id: 'one', next: 'end', copy: { label: 'First' } }, { id: 'two', next: 'other', copy: { note: 'x' } }, { id: 'three', next: 'end' }] };
  const options = { tree: { start: 'start', steps: { start, end: { id: 'end', choices: [] }, other: { id: 'other', choices: [] } } }, catalog: initialCatalog, step: () => ({ view: null }) as never };
  const t = scriptedTransport<unknown>({ ...options, thinkMs: Number.NaN, controls: { unit: 'kg' }, controlsOnNavigate: 'keep' });
  assert.deepEqual(t.choices().map(choice => choice.label), ['First', 'two', 'three']);
  assert.deepEqual(t.controls(), { unit: 'kg' });
  assert.deepEqual(await t.setControls({ unit: 't' }), { ok: true, reply: '', title: '', view: null }, 'values set before the first step show it');
  const named = scriptedTransport<unknown>({ ...options, thinkMs: 0, label: (choice, step) => `${step.id}/${choice.id}` });
  assert.equal(named.choices()[0]!.label, 'start/one');
  assert.deepEqual((await collect(named.send({ prompt: 'START/ONE', history: [] }, new AbortController().signal))).map(event => event.type), ['done']);
});

test('a turn that is stopped or whose conversation is disposed ends without moving on', async () => {
  const aborted = [{ type: 'error', code: 'aborted' }];
  const { t, seen } = transport();
  assert.deepEqual(await send(t, 'sales', AbortSignal.abort()), aborted);
  assert.deepEqual(await t.restart(AbortSignal.abort()), { ok: false, code: 'aborted' });
  assert.deepEqual(await collect(t.send({ history: [] } as never, new AbortController().signal)), [{ type: 'error', code: 'request' }]);
  assert.equal(seen.length, 0);

  const controller = new AbortController();
  const stopping = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: () => { controller.abort(); return { reply: 'late', title: '', view: null }; } });
  assert.deepEqual(await send(stopping, 'sales', controller.signal), aborted);
  assert.equal(stopping.canGoBack(), false);

  t.conversation.subscribe(snapshot => { if (snapshot.status === 'building') t.conversation.dispose(); });
  assert.deepEqual(await send(t, 'sales'), aborted);
  assert.deepEqual(await send(t, 'costs'), [{ type: 'error', code: 'request' }]);

  // Rejected choose() on a matched choice ends with a request error.
  const { t: rejected } = transport();
  const origChoose = rejected.conversation.choose.bind(rejected.conversation);
  rejected.conversation.choose = () => 'rejected' as ReturnType<typeof origChoose>;
  assert.deepEqual(await send(rejected, 'sales'), [{ type: 'error', code: 'request' }]);
});

test('the scripted quickstart of the README runs as written', async () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  const code = /## Quickstart: scripted[\s\S]*?<script type="module">\n([\s\S]*?)<\/script>/u.exec(readme)?.[1];
  assert.ok(code, 'the README has a scripted quickstart');
  const element: { transport?: ReturnType<typeof scriptedTransport> } = {};
  const page = { querySelector: (selector: string) => (selector === 'lr-live-chat' ? element : null) };
  const run = new Function('liveDashboardCatalog', 'scriptedTransport', 'document', code.replace(/^\s*import .*$/gmu, ''));
  run(liveDashboardCatalog, (options: Parameters<typeof scriptedTransport>[0]) => scriptedTransport({ ...options, thinkMs: 0 }), page);
  const { transport: quickstart } = element;
  assert.ok(quickstart);
  assert.deepEqual(quickstart.choices().map(choice => choice.label), ['Show sales', 'Show costs']);
  const events = await collect(quickstart.send({ prompt: 'Show sales', history: [] }, new AbortController().signal));
  assert.deepEqual(events.map(event => event.type), ['text', 'dashboard', 'done']);
  assert.deepEqual(events[0], { type: 'text', text: 'Sales reached €420,000 in Q4, up 12% from Q3.' });
  assert.equal(events[1]?.type === 'dashboard' ? events[1].title : '', 'Q4 sales');
  assert.deepEqual(quickstart.choices(), []);
});

test('a prompt picks the choice with that label before one with that id', async () => {
  const swapped: LyraGenScriptedTree<string> = {
    start: 'start',
    steps: { ...tree.steps, start: { id: 'start', choices: [{ id: 'sales', next: 'sales', copy: 'Costs' }, { id: 'costs', next: 'costs', copy: 'Sales' }] } },
  };
  const reply = async (prompt: string) => {
    const t = scriptedTransport({ tree: swapped, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: path.step, title: path.step, view: null }), label: choice => (choice.id === 'region' ? 'By area' : String(choice.copy)) });
    return (await send(t, prompt))[0];
  };
  assert.deepEqual(await reply('Costs'), { type: 'text', text: 'sales' });
  assert.deepEqual(await reply('sales'), { type: 'text', text: 'costs' });
});
