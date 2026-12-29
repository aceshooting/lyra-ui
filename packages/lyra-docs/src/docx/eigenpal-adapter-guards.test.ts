import assert from 'node:assert/strict';
import test from 'node:test';
import type { EigenpalReviewReport } from './eigenpal-review.js';
import type { DocxEngineEvent, DocxEnginePort } from './engine-port.js';
import type { DocxReviewAction } from './review-types.js';
import {
  deferred, documentToolsHarness, failEngine, found, harness, holdNativeInput, imageHarness, openSubscribed, reached, sessionStates, settled,
  type SessionControl, type StateArrangement,
} from '../../test/eigenpal-adapter-harness.js';

type DocumentHarness = Awaited<ReturnType<typeof documentToolsHarness>>;

const addComment = { type: 'add-comment', text: 'Note', author: 'Editor' } as const;
const matchOptions = { matchCase: false, wholeWord: false, limit: 1 };
const control = (h: DocumentHarness): SessionControl => ({ ...h, loseOwnership: () => { h.state.owned = false; } });
// Every state in which the session cannot take a new request, with the refusal it must give.
const refusalStates = sessionStates('teardown', 'ownership loss', 'engine failure', 'composition', 'native input dispatching', 'save in flight', 'command in flight');

test('search navigation and replacement refuse while a native input event is still dispatching', async () => {
  const h = harness(), port = await openSubscribed(h);
  let selections = 0;
  const select = h.engine.selectMatch.bind(h.engine);
  h.engine.selectMatch = match => { selections++; return select(match); };
  const match = found(port.find('a', matchOptions)).matches[0]!;
  const release = holdNativeInput(h.child);
  assert.deepEqual(port.selectMatch(match.token), { ok: false, code: 'busy' });
  assert.deepEqual(port.replaceMatch(match.token, 'replacement'), { ok: false, code: 'busy' });
  assert.equal(selections, 0); assert.equal(h.executions(), 0);
  release();
  for (let turn = 0; turn < 2; turn++) await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(port.selectMatch(match.token), { ok: true, value: undefined });
  assert.equal(selections, 1);
  port.destroy();
});

test('replacement stops at the write gate when the session changes during its selection step', async () => {
  type Context = { h: ReturnType<typeof harness>; port: DocxEnginePort; loseOwnership(): void };
  const changes: [name: string, code: string, change: (context: Context) => void | (() => Promise<unknown>)][] = [
    ['teardown', 'destroyed', ({ port }) => port.destroy()],
    ['engine failure', 'engine-failed', ({ h }) => failEngine(h)],
    ['composition', 'composing', ({ h }) => { h.child.dispatchEvent(new Event('compositionstart')); }],
    ['ownership loss', 'destroyed', ({ loseOwnership }) => loseOwnership()],
    ['native input dispatching', 'busy', ({ h }) => { holdNativeInput(h.child); }],
    ['command in flight', 'busy', ({ h, port }) => {
      const gate = deferred<void>();
      h.prepareWith(() => gate.promise);
      const running = port.execute('bold', undefined, settled);
      return async () => { gate.resolve(); await running; };
    }],
  ];
  for (const [name, code, change] of changes) {
    const h = harness();
    let owned = true, changed = false, release: (() => Promise<unknown>) | undefined;
    const port = await openSubscribed(h, { owned: () => owned });
    const match = found(port.find('a', matchOptions)).matches[0]!;
    port.subscribe(event => {
      if (event !== 'user-selection' || changed) return;
      changed = true;
      const leave = change({ h, port, loseOwnership: () => { owned = false; } });
      release = typeof leave === 'function' ? leave : undefined;
    });
    assert.deepEqual(port.replaceMatch(match.token, 'replacement'), { ok: false, code }, name);
    assert.equal(h.executions(), 0, name);
    await release?.();
    port.destroy();
  }
});

test('replacement in a read-only session never reaches the write step', async () => {
  const h = harness(), port = await openSubscribed(h, { readOnly: true });
  const match = found(port.find('a', matchOptions)).matches[0]!;
  assert.deepEqual(port.replaceMatch(match.token, 'replacement'), { ok: false, code: 'read-only' });
  assert.equal(h.executions(), 0);
  port.destroy();
});

test('document tools refuse with the session state before reading the document', async () => {
  const operations: [string, (port: DocxEnginePort) => unknown][] = [
    ['outline', port => port.outline!()],
    ['document inspection', port => port.inspectDocument!()],
    ['review report', port => port.review!()],
    ['review navigation', port => port.selectReviewItem!({})],
    ['document navigation', port => port.selectDocumentTarget!({})],
  ];
  const settling: StateArrangement = async h => {
    h.child.dispatchEvent(new Event('beforeinput', { cancelable: true }));
    return async () => {};
  };
  for (const [state, code, arrange] of [...refusalStates, ['native input settling', 'busy', settling] as const]) {
    const h = await documentToolsHarness(), release = await arrange(control(h)), flushes = h.state.flushes;
    for (const [operation, run] of operations) assert.deepEqual(run(h.port), { ok: false, code }, `${operation} during ${state}`);
    assert.deepEqual(h.port.canReview!({ type: 'track-changes', enabled: false, author: 'Editor' }),
      { enabled: false, reason: code }, `review capability during ${state}`);
    assert.equal(h.state.flushes, flushes, state); assert.equal(h.state.navigations, 0, state);
    await release(); h.port.destroy();
  }
});

test('document navigation refuses when the session changes while its guard is being captured', async () => {
  const changes: [name: string, code: string, change: (h: DocumentHarness) => void][] = [
    ['ownership loss', 'destroyed', h => { h.state.owned = false; }],
    ['engine failure', 'engine-failed', h => failEngine(h)],
    ['composition', 'composing', h => { h.child.dispatchEvent(new Event('compositionstart')); }],
    ['revision change', 'stale-revision', h => { h.state.revision++; }],
    ['mount replacement', 'stale-revision', h => { Object.assign(h.engine, { mountGeneration: 1 }); }],
  ];
  for (const [name, code, change] of changes) {
    const h = await documentToolsHarness(), events: DocxEngineEvent[] = [];
    h.port.subscribe(event => { events.push(event); });
    const session = h.engine.surface!.session, readRevision = session.packageRevision;
    let reads = 0;
    // The first read belongs to the capture; the change lands right after it.
    Object.assign(session, { packageRevision: () => { const revision = readRevision(); if (++reads === 1) change(h); return revision; } });
    assert.deepEqual(h.port.selectDocumentTarget!({}), { ok: false, code }, name);
    assert.equal(h.state.navigations, 0, name);
    // The guard was released: selection is published again and native input is not held back.
    events.length = 0;
    h.emit('selectionChange');
    assert.deepEqual(events, ['focus-selection'], name);
    const input = new Event('beforeinput', { cancelable: true }); h.child.dispatchEvent(input);
    assert.equal(input.defaultPrevented, false, name);
    h.port.destroy();
  }
});

test('document navigation reports a teardown during the move as destroyed', async () => {
  const h = await documentToolsHarness(), report = h.port.review!();
  assert(report.ok);
  const target = report.value.items.find(item => item.navigable)!;
  h.engine.setActiveReviewItem = (() => { h.port.destroy(); return { ok: true, changed: false }; }) as unknown as typeof h.engine.setActiveReviewItem;
  assert.deepEqual(h.port.selectReviewItem!(target.token), { ok: false, code: 'destroyed' });
});

test('document navigation reports a session or selection that an observer changed after the move', async () => {
  const changes: [name: string, code: string, change: (h: DocumentHarness) => void][] = [
    ['teardown', 'destroyed', h => h.port.destroy()],
    ['ownership loss', 'destroyed', h => { h.state.owned = false; }],
    ['selection moved', 'stale-selection', h => h.emit('selectionChange')],
  ];
  for (const [name, code, change] of changes) {
    const h = await documentToolsHarness(), report = h.port.review!();
    assert(report.ok);
    const target = report.value.items.find(item => item.navigable)!;
    let changed = false;
    h.port.subscribe(event => {
      if (event !== 'user-selection' || changed) return;
      changed = true; change(h);
    });
    assert.deepEqual(h.port.selectReviewItem!(target.token), { ok: false, code }, name);
    assert.equal(h.state.navigations, 1, 'the engine moved before the observers ran');
    h.port.destroy();
  }
});

test('document tools and review actions are unsupported when the engine exposes no surface', async () => {
  const h = await documentToolsHarness();
  Object.assign(h.engine, { surface: null });
  assert.deepEqual(h.port.selectDocumentTarget!({}), { ok: false, code: 'unsupported' });
  assert.deepEqual(await h.port.executeReview!({ type: 'track-changes', enabled: true, author: 'Editor' }, undefined, undefined, settled),
    { ok: false, code: 'unsupported' });
  const input = new Event('beforeinput', { cancelable: true }); h.child.dispatchEvent(input);
  assert.equal(input.defaultPrevented, false, 'no guard was left holding native input');
  h.port.destroy();
});

test('review operations are unsupported when the engine offers no review capability', async () => {
  const h = harness(), port = await openSubscribed(h);
  assert.deepEqual(port.review!(), { ok: false, code: 'unsupported' });
  assert.deepEqual(port.selectReviewItem!({}), { ok: false, code: 'unsupported' });
  assert.deepEqual(port.canReview!({ type: 'track-changes', enabled: false, author: 'Editor' }), { enabled: false, reason: 'unsupported' });
  assert.deepEqual(await port.executeReview!(addComment, undefined, undefined, settled), { ok: false, code: 'unsupported' });
  port.destroy();
});

test('a review action without the facade settlement check is unsupported and never settles the document', async () => {
  const h = await documentToolsHarness();
  assert.deepEqual(await h.port.executeReview!(addComment, undefined, undefined), { ok: false, code: 'unsupported' });
  assert.equal(h.state.flushes, 0); assert.equal(h.state.comments, 0);
  h.port.destroy();
});

test('review actions that are not valid are refused before the document is settled', async () => {
  const h = await documentToolsHarness();
  const invalid = [{ type: 'add-comment', text: '   ', author: 'Editor' }, { type: 'add-comment', text: 'Note' },
    { type: 'track-changes', enabled: 'yes', author: 'Editor' }, { type: 'review-decision', id: 'c', decision: 'archive' }];
  for (const action of invalid) {
    assert.deepEqual(await h.port.executeReview!(action as unknown as DocxReviewAction, undefined, undefined, settled), { ok: false, code: 'invalid-option' });
  }
  assert.deepEqual(await h.port.executeReview!({ type: 'merge-comments' } as unknown as DocxReviewAction, undefined, undefined, settled), { ok: false, code: 'unsupported' });
  assert.equal(h.state.flushes, 0); assert.equal(h.state.comments, 0);
  h.port.destroy();
});

test('review actions are refused by the session state before the document is touched', async () => {
  for (const [state, code, arrange] of refusalStates) {
    const h = await documentToolsHarness(), release = await arrange(control(h)), flushes = h.state.flushes;
    assert.deepEqual(await h.port.executeReview!(addComment, undefined, undefined, settled), { ok: false, code }, state);
    assert.equal(h.state.flushes, flushes, state); assert.equal(h.state.comments, 0, state);
    await release(); h.port.destroy();
  }
  const readOnly = await documentToolsHarness(true);
  assert.deepEqual(await readOnly.port.executeReview!(addComment, undefined, undefined, settled), { ok: false, code: 'read-only' });
  assert.equal(readOnly.state.flushes, 0); assert.equal(readOnly.state.comments, 0);
  readOnly.port.destroy();
});

test('a review action stops at the first moment its owner, engine or selection stops matching', async () => {
  type Disturb = (h: DocumentHarness, pin: object) => void;
  const disturbances: [name: string, code: string, disturb: Disturb][] = [
    ['teardown', 'destroyed', h => h.port.destroy()],
    ['ownership loss', 'destroyed', h => { h.state.owned = false; }],
    ['engine failure', 'engine-failed', h => failEngine(h)],
    ['selection moved', 'stale-selection', h => h.emit('selectionChange')],
    ['retained selection released', 'stale-selection', (h, pin) => h.port.releaseSelection(pin)],
  ];
  type Phase = (h: DocumentHarness, pin: object, disturb: Disturb) => Promise<(running: unknown) => Promise<void>>;
  const phases: [name: string, arrange: Phase][] = [
    ['while pending input settles', async (h, pin, disturb) => { h.state.onFlush = () => disturb(h, pin); return async () => {}; }],
    ['while the comment feature loads', async (h, pin, disturb) => {
      const gate = deferred<void>(), entered = deferred<void>();
      h.prepareWith(async features => { assert.deepEqual([...features], ['comments']); entered.resolve(); await gate.promise; });
      return async running => {
        assert(await reached(entered.promise, running), 'the action reached its feature preparation');
        disturb(h, pin); gate.resolve();
      };
    }],
    ['while the capability is read', async (h, pin, disturb) => {
      const session = h.engine.surface!.session, parts = session.storyParts();
      let armed = true;
      Object.assign(session, { storyParts: () => { if (armed) { armed = false; disturb(h, pin); } return parts; } });
      return async () => {};
    }],
  ];
  for (const [phase, arrange] of phases) for (const [name, code, disturb] of disturbances) {
    const h = await documentToolsHarness(), pin = h.port.retainSelection();
    const proceed = await arrange(h, pin, disturb);
    const pending = h.port.executeReview!(addComment, undefined, pin, settled);
    await proceed(pending);
    assert.deepEqual(await pending, { ok: false, code }, `${name} ${phase}`);
    assert.equal(h.state.comments, 0, `${name} ${phase}`);
    h.port.destroy();
  }
});

test('a review action refuses a composition that begins while it is being captured', async () => {
  const h = await documentToolsHarness(), session = h.engine.surface!.session, readPackage = session.currentPackage;
  let armed = true;
  Object.assign(session, { currentPackage: () => {
    const pkg = readPackage();
    if (armed) { armed = false; h.child.dispatchEvent(new Event('compositionstart')); }
    return pkg;
  } });
  assert.deepEqual(await h.port.executeReview!(addComment, undefined, undefined, settled), { ok: false, code: 'composing' });
  assert.equal(h.state.comments, 0);
  h.port.destroy();
});

test('a navigation attempted from inside a running review action is refused and does not disturb it', async () => {
  const h = await documentToolsHarness(), attempts: unknown[] = [];
  const validateSettled = () => {
    attempts.push(h.port.selectDocumentTarget!({}), h.port.selectReviewItem!({}));
    return settled();
  };
  assert.deepEqual(await h.port.executeReview!(addComment, undefined, undefined, validateSettled), { ok: true, value: undefined });
  assert(attempts.length > 0, 'the settlement check ran');
  assert.deepEqual(attempts, attempts.map(() => ({ ok: false, code: 'busy' })));
  assert.equal(h.state.comments, 1, 'the action still wrote its comment');
  h.port.destroy();
});

test('review replies and decisions without a live target are refused as stale before any write', async () => {
  const h = await documentToolsHarness();
  const actions = [{ type: 'reply-comment', id: 'c', text: 'Reply', author: 'Editor' }, { type: 'review-decision', id: 'c', decision: 'resolve' }] as const;
  for (const action of actions) for (const target of [undefined, {}]) {
    assert.deepEqual(await h.port.executeReview!(action, target, undefined, settled), { ok: false, code: 'stale-revision' }, `${action.type} ${target ? 'with a forged target' : 'without a target'}`);
  }
  assert.equal(h.state.comments, 0);
  h.port.destroy();
});

test('a composition that restarts before the previous one has finished ending stays composing', async () => {
  const h = harness(), port = await openSubscribed(h), events: DocxEngineEvent[] = [];
  port.subscribe(event => { events.push(event); });
  h.child.dispatchEvent(new Event('compositionstart'));
  h.child.dispatchEvent(new Event('compositionend'));
  h.child.dispatchEvent(new Event('compositionstart'));
  await Promise.resolve();
  assert.equal(port.inspect().composing, true, 'the first ending cannot end the second composition');
  assert.deepEqual(events, ['composition', 'composition']);
  h.child.dispatchEvent(new Event('compositionend'));
  await Promise.resolve();
  assert.equal(port.inspect().composing, false);
  assert.deepEqual(events, ['composition', 'composition', 'composition']);
  port.destroy();
});

test('a composition end without a composition publishes nothing', async () => {
  const h = harness(), port = await openSubscribed(h), events: DocxEngineEvent[] = [];
  port.subscribe(event => { events.push(event); });
  h.child.dispatchEvent(new Event('compositionend'));
  await Promise.resolve();
  assert.equal(port.inspect().composing, false);
  assert.deepEqual(events, []);
  port.destroy();
});

test('review replies and decisions on a live item reach the engine with that item and report its outcome', async () => {
  type Item = EigenpalReviewReport['items'][number];
  const cases: [name: string, action: DocxReviewAction, pick: (item: Item) => boolean, method: string, extra: unknown[]][] = [
    ['reply', { type: 'reply-comment', id: 'c', text: 'Reply', author: 'Editor' }, item => item.kind === 'comment', 'replyToReviewItem', ['Reply', 'Editor']],
    ['resolve', { type: 'review-decision', id: 'c', decision: 'resolve' }, item => item.kind === 'comment', 'setCommentResolved', [true]],
    ['reopen', { type: 'review-decision', id: 'c', decision: 'reopen' }, item => item.kind === 'comment', 'setCommentResolved', [false]],
    ['delete', { type: 'review-decision', id: 'c', decision: 'delete' }, item => item.kind === 'comment', 'deleteReviewItem', []],
    ['accept', { type: 'review-decision', id: 'c', decision: 'accept' }, item => item.kind === 'insert', 'acceptReviewItem', []],
    ['reject', { type: 'review-decision', id: 'c', decision: 'reject' }, item => item.kind === 'delete', 'rejectReviewItem', []],
  ];
  for (const [name, action, pick, method, extra] of cases) for (const outcome of [true, false]) {
    const h = await documentToolsHarness(), calls: unknown[][] = [];
    Object.assign(h.engine, { [method]: (...args: unknown[]) => { calls.push(args); return { ok: outcome, changed: outcome }; } });
    const report = h.port.review!(); assert(report.ok);
    const item = report.value.items.find(pick)!;
    const result = await h.port.executeReview!(action, item.token, undefined, settled);
    assert.deepEqual(result, outcome ? { ok: true, value: undefined } : { ok: false, code: 'unsupported' }, `${name} ${outcome ? 'accepted' : 'refused'} by the engine`);
    assert.equal(calls.length, 1, name);
    assert.equal(typeof calls[0]![0], 'string', `${name}: addressed by the item key`); assert(String(calls[0]![0]).length > 0, name);
    assert.deepEqual(calls[0]!.slice(1), extra, name);
    h.port.destroy();
  }
});

test('a review decision the item does not allow is refused before the engine is asked', async () => {
  const h = await documentToolsHarness(), calls: string[] = [];
  for (const method of ['setCommentResolved', 'deleteReviewItem', 'acceptReviewItem', 'rejectReviewItem']) {
    Object.assign(h.engine, { [method]: () => { calls.push(method); return { ok: true, changed: true }; } });
  }
  const report = h.port.review!(); assert(report.ok);
  const comment = report.value.items.find(item => item.kind === 'comment')!, insertion = report.value.items.find(item => item.kind === 'insert')!;
  assert.deepEqual(await h.port.executeReview!({ type: 'review-decision', id: 'c', decision: 'accept' }, comment.token, undefined, settled), { ok: false, code: 'unsupported' });
  assert.deepEqual(await h.port.executeReview!({ type: 'review-decision', id: 'c', decision: 'resolve' }, insertion.token, undefined, settled), { ok: false, code: 'unsupported' });
  assert.deepEqual(calls, []);
  h.port.destroy();
});

test('outline, document inspection and target selection are served once the session is ready', async () => {
  const h = await documentToolsHarness();
  assert.deepEqual(h.port.outline!(), { ok: true, value: { items: [], truncated: false } });
  const inspected = h.port.inspectDocument!(); assert(inspected.ok);
  assert.equal(inspected.value.scope, 'body'); assert.equal(inspected.value.truncated, false);
  assert.deepEqual(h.port.selectDocumentTarget!({}), { ok: false, code: 'stale-selection' }, 'a target the adapter never issued');
  assert.equal(h.state.navigations, 0);
  h.port.destroy();
});

test('focus reports an engine refusal and keeps selection notifications flowing', async () => {
  const h = harness(), port = await openSubscribed(h), events: DocxEngineEvent[] = [];
  port.subscribe(event => { events.push(event); });
  h.engine.focus = () => ({ ok: false }) as ReturnType<typeof h.engine.focus>;
  assert.throws(() => port.focus(), /Focus refused/);
  h.document.activeElement = h.child;
  h.emit('selectionChange');
  assert.equal(events.at(-1), 'user-selection', 'selection is no longer suppressed');
  port.destroy();
});

test('retaining a selection is refused and releases the pin when the session changes while the engine acquires it', async () => {
  const pin = Symbol('pin') as unknown as ReturnType<ReturnType<typeof harness>['engine']['retainSelection']>;
  type Change = (context: { h: ReturnType<typeof harness>; port: DocxEnginePort }) => void;
  const changes: [name: string, released: boolean, change: Change][] = [
    ['selection moved', true, ({ h }) => h.emit('selectionChange')],
    ['teardown', false, ({ port }) => port.destroy()],
  ];
  for (const [name, released, change] of changes) {
    const h = harness(), port = await openSubscribed(h), releases: unknown[] = [];
    h.engine.retainSelection = () => { change({ h, port }); return pin; };
    h.engine.releaseSelection = given => { releases.push(given); };
    assert.throws(() => port.retainSelection(), /Selection changed/, name);
    assert.deepEqual(releases, released ? [pin] : [], name);
    port.destroy();
  }
  const image = await imageHarness(), releases: unknown[] = [];
  image.engine.retainSelection = () => { image.f.offset++; return pin; };
  image.engine.releaseSelection = given => { releases.push(given); };
  assert.throws(() => image.port.retainSelection(), /Selection changed/, 'the selected image moved without a notification');
  assert.deepEqual(releases, [pin]);
  image.port.destroy();
});

test('retaining a selection fails when the engine holds none and works again once it does', async () => {
  const h = harness(), port = await openSubscribed(h), retain = h.engine.retainSelection;
  h.engine.retainSelection = () => null;
  assert.throws(() => port.retainSelection(), /No selection/);
  h.engine.retainSelection = retain;
  const token = port.retainSelection();
  assert.deepEqual(await port.execute('bold', token, settled), { ok: true, value: undefined });
  port.releaseSelection(token);
  port.destroy();
});

test('save is refused before touching the engine when cancelled, composing, already saving or mid-command', async () => {
  const h = harness();
  let saves = 0;
  h.saveWith(() => { saves++; return Promise.resolve(new ArrayBuffer(0)); });
  const port = await openSubscribed(h), signal = new AbortController().signal;
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(port.save(cancelled.signal), /Save unavailable/);

  h.child.dispatchEvent(new Event('compositionstart'));
  await assert.rejects(port.save(signal), /Save unavailable/);
  h.child.dispatchEvent(new Event('compositionend'));
  await Promise.resolve();

  const pending = deferred<ArrayBuffer>();
  h.saveWith(() => { saves++; return pending.promise; });
  const first = port.save(signal);
  await assert.rejects(port.save(signal), /Save unavailable/);
  assert.equal(saves, 1, 'only the first save reached the engine');
  pending.resolve(new ArrayBuffer(0)); await first;

  const gate = deferred<void>(), entered = deferred<void>();
  h.prepareWith(async () => { entered.resolve(); await gate.promise; });
  const running = port.execute('bold', undefined, settled);
  assert(await reached(entered.promise, running), 'the command reached its feature preparation');
  await assert.rejects(port.save(signal), /Save unavailable/);
  assert.equal(saves, 1);
  gate.resolve(); await running;
  assert.equal(h.child.inert, false, 'refused saves left native input as they found it');
  port.destroy();
});

test('paste and drop handlers sanitize HTML synchronously and asynchronously while guarding revision, selection, and lifecycle', async () => {
  const h = harness();
  let revision = 1;
  let anchorOffset = 0;
  let headOffset = 0;
  const pasted: { kind: 'prepared' | 'sync'; plain: string; html: string | null; at: [number, number] }[] = [];
  let usePrepared = true;
  let engineQueue = Promise.resolve();
  Object.defineProperty(h.engine, 'surface', {
    configurable: true,
    value: {
      session: { packageRevision: () => revision, part: () => ({}) },
      flushPendingInput() {},
      preparedInputSettled: () => engineQueue,
      activeScope: () => ({ kind: 'body' }),
      state: () => ({
        selection: { anchor: { paragraphId: 'p1', offset: anchorOffset }, head: { paragraphId: 'p1', offset: headOffset } },
        cellSelection: null,
      }),
      setSelection(next: { anchor: { offset: number }; head: { offset: number } }) { anchorOffset = next.anchor.offset; headOffset = next.head.offset; },
      get pasteRichPrepared() {
        return usePrepared ? async (plain: string, html: string | null) => { pasted.push({ kind: 'prepared', plain, html, at: [anchorOffset, headOffset] }); } : undefined;
      },
      pasteRich(plain: string, html: string | null) { pasted.push({ kind: 'sync', plain, html, at: [anchorOffset, headOffset] }); },
    },
  });
  Object.assign(h.engine, { mountGeneration: 0 });
  const port = await openSubscribed(h);

  const inserted = async () => { while (port.pendingInput!()) await port.pendingInput!(); };

  const makeClipboardEvent = (type: 'paste' | 'drop', entries: Record<string, string> | null) => {
    const event = new Event(type, { cancelable: true }) as Event & { clipboardData?: unknown; dataTransfer?: unknown };
    const bag = entries ? { getData: (mime: string) => entries[mime] ?? '' } : null;
    if (type === 'paste') event.clipboardData = bag;
    else event.dataTransfer = bag;
    return event;
  };
  // The engine resolves the drop point and reports the drop before it inserts anything.
  const drop = (target: typeof h, event: Event, offset = 7) => {
    let reached = false;
    const engineDrop = () => { reached = true; target.emit('drop', { event, position: { part: '/word/document.xml', paragraphId: 'p1', offset } }); };
    target.child.addEventListener('drop', engineDrop);
    target.child.dispatchEvent(event);
    target.child.removeEventListener('drop', engineDrop);
    return reached;
  };

  // Provide a minimal inert DOMParser double in Node so clipboard HTML sanitization exercises DOM removal paths.
  const savedDomParser = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser');
  const parseMiniHtml = (html: string) => {
    interface NodeStub {
      tagName: string;
      attrs: Map<string, string>;
      removed: boolean;
      hasAttribute(name: string): boolean;
      getAttribute(name: string): string | null;
      removeAttribute(name: string): void;
      remove(): void;
    }
    const elements: NodeStub[] = [];
    const tagRe = /<([a-z][a-z0-9-]*)([^>]*)>/gi;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(html)) !== null) {
      const attrs = new Map<string, string>();
      const attrRe = /([a-z0-9:-]+)(?:\s*=\s*(?:\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|([^\s>]+)))?/gi;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(m[2] ?? '')) !== null) attrs.set(am[1]!.toLowerCase(), am[2] ?? am[3] ?? am[4] ?? '');
      elements.push({
        tagName: m[1]!.toLowerCase(),
        attrs,
        removed: false,
        hasAttribute: name => attrs.has(name.toLowerCase()),
        getAttribute: name => attrs.get(name.toLowerCase()) ?? null,
        removeAttribute: name => { attrs.delete(name.toLowerCase()); },
        remove() { this.removed = true; },
      });
    }
    const text = html.replace(/<[^>]*>/g, '');
    const matches = (el: NodeStub, sel: string) => !el.removed && sel.split(',').some(raw => {
      const part = raw.trim();
      if (part === '*') return true;
      const b = /^([a-z0-9-]*)?\[([^\]]+)\]$/i.exec(part);
      return b ? (!b[1] || el.tagName === b[1].toLowerCase()) && el.attrs.has(b[2]!.toLowerCase()) : el.tagName === part.toLowerCase();
    });
    const body = {
      get textContent() { return text; },
      get innerHTML() {
        return elements.filter(el => !el.removed).map(el => `<${el.tagName}${[...el.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}>`).join('') + text;
      },
      querySelector: (sel: string) => elements.find(el => matches(el, sel)) ?? null,
      querySelectorAll: (sel: string) => elements.filter(el => matches(el, sel)),
    };
    return { head: { children: [] }, body, documentElement: { get outerHTML() { return body.innerHTML; } }, querySelectorAll: body.querySelectorAll };
  };
  Object.defineProperty(globalThis, 'DOMParser', {
    configurable: true,
    value: class { parseFromString(html: string) { return parseMiniHtml(html); } },
  });
  try {
    // Ignored paste events: missing clipboardData or empty text/html.
    const noBag = makeClipboardEvent('paste', null);
    h.child.dispatchEvent(noBag);
    assert.equal(noBag.defaultPrevented, false);
    const plainOnly = makeClipboardEvent('paste', { 'text/plain': 'hello' });
    h.child.dispatchEvent(plainOnly);
    assert.equal(plainOnly.defaultPrevented, false);

    const canceled = makeClipboardEvent('paste', { 'text/plain': 'skip', 'text/html': '<p>skip</p>' });
    canceled.preventDefault();
    h.child.dispatchEvent(canceled);
    await inserted();
    assert.equal(pasted.length, 0);

    // Ordinary HTML paste without docx fragment is cleaned at once and inserted before the next task.
    const htmlPaste = makeClipboardEvent('paste', { 'text/plain': 'hi', 'text/html': '<svg></svg><p>hi</p>' });
    const events: string[] = [];
    const stop = port.subscribe(event => { events.push(event); });
    h.child.dispatchEvent(htmlPaste);
    assert.equal(htmlPaste.defaultPrevented, true);
    await inserted();
    assert.deepEqual(events.filter(event => event === 'content-left-out'), ['content-left-out'], 'the drawing was not inserted');
    stop();
    assert.equal(pasted.length, 1);
    assert.equal(pasted[0]!.kind, 'prepared');
    assert.equal(pasted[0]!.html?.includes('<svg'), false);

    // Fallback to surface.pasteRich when pasteRichPrepared is absent.
    usePrepared = false;
    const fallbackPaste = makeClipboardEvent('paste', { 'text/plain': 'fb', 'text/html': '<svg></svg><p>fb</p>' });
    h.child.dispatchEvent(fallbackPaste);
    await inserted();
    assert.equal(pasted.length, 2);
    assert.equal(pasted[1]!.kind, 'sync');

    // Drop events: missing dataTransfer, empty html, unchanged safe HTML pass through; unsafe HTML sanitizes and pastes.
    const dropNoBag = makeClipboardEvent('drop', null);
    drop(h, dropNoBag);
    assert.equal(dropNoBag.defaultPrevented, false);
    const dropEmptyHtml = makeClipboardEvent('drop', { 'text/plain': 'only' });
    drop(h, dropEmptyHtml);
    assert.equal(dropEmptyHtml.defaultPrevented, false);
    const dropSafe = makeClipboardEvent('drop', { 'text/plain': 'safe', 'text/html': '<p>safe</p>' });
    drop(h, dropSafe);
    assert.equal(dropSafe.defaultPrevented, false);
    const dropDirty = makeClipboardEvent('drop', { 'text/plain': 'dirty', 'text/html': '<svg></svg><p>dirty</p>' });
    anchorOffset = 1; headOffset = 4; // The reader's own selection, away from the drop point.
    assert.equal(drop(h, dropDirty), true, 'the engine still sees the drop, so it can clear its drop caret');
    assert.equal(dropDirty.defaultPrevented, true);
    await inserted();
    assert.equal(pasted.length, 3);
    assert.deepEqual(pasted[2]!.at, [7, 7], 'content lands at the drop point and the selected text stays');
    assert.equal(pasted[2]!.html?.includes('<svg'), false);

    // Docx-fragment HTML paste/drop runs async sanitization and commits when revision and selection remain unchanged.
    const fragHtml = '<div data-docx-fragment="1"><p>frag</p></div>';
    const fragPaste = makeClipboardEvent('paste', { 'text/plain': 'frag', 'text/html': fragHtml });
    h.child.dispatchEvent(fragPaste);
    assert.equal(fragPaste.defaultPrevented, true);
    assert(port.pendingInput!(), 'a save can wait for the paste');
    await assert.rejects(port.save(new AbortController().signal), 'bytes without the paste are not offered');
    await inserted();
    assert.equal(pasted.length, 4);

    // A dropped fragment is inserted at its drop point too, after the async admission.
    anchorOffset = 1; headOffset = 4;
    const fragDropped = makeClipboardEvent('drop', { 'text/plain': 'frag', 'text/html': fragHtml });
    drop(h, fragDropped, 9);
    assert.equal(fragDropped.defaultPrevented, true);
    await inserted();
    assert.deepEqual(pasted.pop()?.at, [9, 9]);
    assert.equal(pasted.length, 4);

    // Drop with data-docx-fragment also enters async dispatchSanitizedHtml; a change of the document does not lose it.
    const fragDrop = makeClipboardEvent('drop', { 'text/plain': 'stale', 'text/html': fragHtml });
    drop(h, fragDrop);
    revision++;
    await inserted();
    assert.deepEqual(pasted.pop()?.at, [7, 7]);

    // A caret that moves on does not take the paste with it, and stays where the reader put it.
    const movedPaste = makeClipboardEvent('paste', { 'text/plain': 'moved', 'text/html': fragHtml });
    h.child.dispatchEvent(movedPaste);
    anchorOffset = 5; headOffset = 5;
    await inserted();
    assert.deepEqual(pasted.pop()?.at, [7, 7]);
    assert.deepEqual([anchorOffset, headOffset], [5, 5]);
    assert.equal(pasted.length, 4);

    // Plain text joins the queue only while something waits before it.
    h.child.dispatchEvent(makeClipboardEvent('paste', { 'text/plain': 'first', 'text/html': fragHtml }));
    const plainAfter = makeClipboardEvent('paste', { 'text/plain': 'second' });
    h.child.dispatchEvent(plainAfter);
    assert.equal(plainAfter.defaultPrevented, true);
    await inserted();
    assert.deepEqual(pasted.splice(4).map(({ plain, html }) => [plain, html === null]), [['first', false], ['second', true]]);

    // Input that the engine queues itself is waited for once.
    let release!: () => void;
    engineQueue = new Promise(resolve => { release = resolve; });
    const waiting = port.pendingInput!();
    assert(waiting);
    release();
    await waiting;
    assert.equal(port.pendingInput!(), null);

    // Empty plain text + stripped fragment HTML skips invokeSurfacePaste cleanly.
    const emptySanitized = makeClipboardEvent('paste', { 'text/plain': '', 'text/html': '<svg data-docx-fragment="1"></svg>' });
    h.child.dispatchEvent(emptySanitized);
    await inserted();
    assert.equal(port.takeLostInput!(), false, 'content that holds nothing safe is not a loss');
    assert.equal(pasted.length, 4);

    // Destroyed or readOnly ports ignore paste/drop.
    port.destroy();
    const afterDestroy = makeClipboardEvent('paste', { 'text/plain': 'x', 'text/html': '<p>x</p>' });
    h.child.dispatchEvent(afterDestroy);
    assert.equal(pasted.length, 4);

    const ro = harness(), roPort = await openSubscribed(ro, { readOnly: true });
    const roPaste = makeClipboardEvent('paste', { 'text/plain': 'x', 'text/html': '<p>x</p>' });
    ro.child.dispatchEvent(roPaste);
    assert.equal(roPaste.defaultPrevented, false);
    const roDrop = makeClipboardEvent('drop', { 'text/plain': 'x', 'text/html': '<svg></svg><p>x</p>' });
    drop(ro, roDrop);
    assert.equal(roDrop.defaultPrevented, false);
    roPort.destroy();
  } finally {
    if (savedDomParser) Object.defineProperty(globalThis, 'DOMParser', savedDomParser);
    else delete (globalThis as Record<string, unknown>)['DOMParser'];
  }
});

test('a command never runs at the place that a paste has selected for itself, and finished input no longer counts as pending', async () => {
  const h = harness(), gate = deferred<void>(), entered = deferred<void>(), check = deferred<void>();
  let at = 5, revision = 1, engineQueue = Promise.resolve();
  Object.defineProperty(h.engine, 'surface', { configurable: true, value: {
    session: { packageRevision: () => revision, part: () => ({}) }, flushPendingInput() {}, preparedInputSettled: () => engineQueue, activeScope: () => ({ kind: 'body' }),
    state: () => ({ selection: { anchor: { paragraphId: 'p1', offset: at }, head: { paragraphId: 'p1', offset: at } }, cellSelection: null }),
    setSelection(next: { anchor: { offset: number } }) { at = next.anchor.offset; },
    async pasteRichPrepared() { entered.resolve(); await gate.promise; revision++; return true; },
  } });
  Object.assign(h.engine, { mountGeneration: 0 });
  const prepared: number[] = [];
  h.prepareWith(async () => { prepared.push(at); await check.promise; });
  const port = await openSubscribed(h);
  const event = Object.assign(new Event('paste', { cancelable: true }), { clipboardData: { getData: (mime: string) => mime === 'text/html' ? '<b>x</b>' : 'x' } });
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser');
  Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: class { parseFromString() { return { querySelectorAll: () => [], body: { innerHTML: '<b>x</b>' } }; } } });
  try {
    h.child.dispatchEvent(event);
    at = 2;
    check.resolve();
    assert(await reached(entered.promise, port.pendingInput!()!), 'the paste reached the engine');
    assert.equal(at, 5, 'the paste has selected its own place');
    const before = prepared.length;
    assert.deepEqual(await port.execute('bold', undefined, settled), { ok: false, code: 'busy' });
    assert.equal(prepared.length, before, 'the command did not start');
    gate.resolve();
    while (port.pendingInput!()) await port.pendingInput!();
    assert.equal(at, 2, 'the selection of the user is back');

    const typed = deferred<void>();
    engineQueue = typed.promise;
    h.emit('change', { source: null });
    assert.ok(port.pendingInput!());
    typed.resolve();
    await typed.promise;
    assert.equal(port.pendingInput!(), null);

    const unasked = deferred<void>();
    engineQueue = unasked.promise;
    h.emit('change', { source: null });
    unasked.resolve();
    await unasked.promise;
    assert.equal(port.pendingInput!(), null, 'also when nobody asked while the input was waiting');
  } finally {
    port.destroy();
    if (saved) Object.defineProperty(globalThis, 'DOMParser', saved); else delete (globalThis as { DOMParser?: unknown }).DOMParser;
  }
});
