import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatStream, type LyraGenChatOptions } from './chat.js';
import type { LyraGenPartialView } from './partial-view.js';
import type { LyraGenCatalog } from './types.js';

const catalog: LyraGenCatalog = { id: 'chat-test', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: {}, text: true },
  citation: { tag: 'lr-citation-badge', properties: { sourceId: { type: 'string' }, label: { type: 'string' } },
    required: ['sourceId', 'label'], interactive: true, events: ['lr-citation-activate'] },
  'source-card': { tag: 'lr-source-card', properties: { sourceId: { type: 'string' }, heading: { type: 'string' } },
    required: ['sourceId', 'heading'], children: ['text'] },
} };
function options(extra: Partial<LyraGenChatOptions> = {}): LyraGenChatOptions {
  return { messageId: 'message', surfaceId: 'answer', catalog, strings: {
    loading: 'Loading view', invalid: 'Invalid view', incomplete: 'Retry this view', sourceUnavailable: 'Source unavailable',
  }, ...extra };
}
const ready = 'Intro\n```lyra\n<text id="result">Ready</text>\n```\n';

test('streamed islands use existing data parts, validate before mounting and retain identity through prose deltas', () => {
  const chat = createChatStream(options({ provenance: 'Generated answer' }));
  const pending = chat.push('Intro\n```lyra\n<text id="result">');
  assert.equal(pending.islands[0]?.status, 'loading');
  assert.equal(pending.islands[0]?.document, undefined);
  const first = chat.push('Ready</text>\n```\n');
  assert.equal(first.parts[1]?.type, 'data');
  assert.equal(first.islands[0]?.status, 'ready');
  assert.equal(first.islands[0]?.provenance, 'Generated answer');
  const island = first.islands[0];
  const part = first.parts[1];
  const next = chat.push('A following explanation');
  assert.equal(next.islands[0], island);
  assert.equal(next.parts[1], part);
  assert.equal(chat.islandForPart(part!.id), island);
  assert.equal(chat.finish().status, 'complete');
});

test('an unknown role falls back visibly and never publishes a generated document', () => {
  const chat = createChatStream(options());
  chat.push('```lyra\n<unknown id="bad">Unsafe</unknown>\n```\n');
  const snapshot = chat.finish();
  assert.equal(snapshot.islands[0]?.status, 'error');
  assert.equal(snapshot.islands[0]?.fallback, 'Invalid view');
  assert.equal(snapshot.islands[0]?.document, undefined);
  assert.ok(snapshot.diagnostics.length > 0);
});

test('interruption/resume retains completed islands and never completes a partial control', () => {
  const chat = createChatStream(options());
  chat.push(ready + '```lyra\n<text id="partial">');
  const readyIsland = chat.snapshot.islands[0];
  const interrupted = chat.interrupt(true, 'Connection interrupted');
  assert.equal(interrupted.status, 'interrupted');
  assert.equal(interrupted.islands[0], readyIsland);
  assert.equal(interrupted.islands[1]?.status, 'incomplete');
  assert.equal(interrupted.islands[1]?.document, undefined);
  assert.equal(interrupted.resumable, true);
  assert.equal(chat.push('Ignored while interrupted'), interrupted);
  chat.resume();
  chat.push('Finished</text>\n```\n');
  const complete = chat.finish();
  assert.equal(complete.islands[0], readyIsland);
  assert.deepEqual(complete.islands.map(island => island.status), ['ready', 'ready']);
});

test('permanent cancellation is inert until an explicit retry replaces only the unfinished tail', () => {
  const chat = createChatStream(options());
  chat.push(ready + '```lyra\n<text id="unfinished">Broken');
  const first = chat.snapshot.islands[0];
  const cancelled = chat.cancel();
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.islands[1]?.status, 'incomplete');
  assert.equal(chat.resume(), cancelled);
  assert.equal(chat.push('ignored'), cancelled);
  chat.retry();
  chat.push('```lyra\n<text id="replacement">New answer</text>\n```\n');
  const snapshot = chat.finish();
  assert.equal(snapshot.islands[0], first);
  assert.deepEqual(snapshot.islands.map(island => island.status), ['ready', 'ready']);
  assert.equal(snapshot.islands[1]?.document?.root.id, 'replacement');
});

test('viewer source registry supplies citation labels; missing and revoked sources become inert visible text', () => {
  const sources = new Map([['authorized', { id: 'authorized', label: 'Reviewed source' }]]);
  const chat = createChatStream(options({ sources }));
  chat.push('```lyra\n<stack id="root"><citation id="yes" sourceId="authorized" label="Model claim" />'
    + '<citation id="no" sourceId="private" label="Pretend verified" /></stack>\n```\n');
  const initial = chat.finish().islands[0]!.document!;
  assert.equal(initial.root.children![0]?.props?.['label'], 'Reviewed source');
  assert.equal(initial.root.children![1]?.type, 'text');
  assert.equal(initial.root.children![1]?.text, 'Source unavailable');
  assert.equal(initial.root.children![1]?.action, undefined);
  assert.equal(chat.resolveCitation(initial.surfaceId, 'yes')?.label, 'Reviewed source');
  assert.equal(chat.resolveCitation(initial.surfaceId, 'no'), undefined);
  sources.delete('authorized');
  assert.equal(chat.resolveCitation(initial.surfaceId, 'yes'), undefined);
  const revoked = chat.refreshSources().islands[0]!.document!;
  assert.equal(revoked.revision, initial.revision + 1);
  assert.equal(revoked.root.children![0]?.type, 'text');
});

test('host-configured ask suggestions dispatch exactly once per activation and honor host permission', async () => {
  let permitted = false;
  const received: unknown[] = [];
  const chat = createChatStream(options({
    suggestions: [{ id: 'ask:details', label: 'More', question: 'Explain the result.', context: { report: 'public' } }],
    canAsk: () => permitted,
    onAsk: request => { received.push(request); },
  }));
  assert.equal(await chat.requestSuggestion('ask:details', 'activation-1'), 'disabled');
  chat.finish();
  assert.equal(await chat.requestSuggestion('ask:details', 'activation-1'), 'disabled');
  permitted = true;
  const one = chat.requestSuggestion('ask:details', 'activation-1');
  const duplicate = chat.requestSuggestion('ask:details', 'activation-1');
  assert.equal(await one, 'accepted');
  assert.equal(await duplicate, 'duplicate');
  assert.equal(received.length, 1);
  assert.equal((received[0] as { question: string }).question, 'Explain the result.');
  assert.deepEqual((received[0] as { context: unknown }).context, { report: 'public' });
  assert.equal(await chat.requestSuggestion('ask:invented', 'activation-2'), 'unknown');
  chat.dispose();
  assert.equal(await chat.requestSuggestion('ask:details', 'activation-2'), 'disabled');
});

test('retry or disposal aborts an outstanding host request and never invokes it twice', async () => {
  let signal: AbortSignal | undefined;
  let settle!: () => void;
  const chat = createChatStream(options({
    suggestions: [{ id: 'ask:details', label: 'More', question: 'More detail' }],
    onAsk: request => { signal = request.signal; return new Promise<void>(resolve => { settle = resolve; }); },
  }));
  chat.finish();
  const pending = chat.requestSuggestion('ask:details', 'activation');
  chat.retry();
  assert.equal(signal?.aborted, true);
  settle();
  assert.equal(await pending, 'disabled');
  assert.equal(await chat.requestSuggestion('ask:details', 'activation'), 'duplicate');
});

test('disposal releases bounded long transport input and cannot resurrect a cancelled scanner', () => {
  const chat = createChatStream(options());
  const chunk = 'A'.repeat(1024);
  for (let index = 0; index < 100; index++) chat.push(chunk);
  assert.equal(chat.retainedSourceCharacters, 102400);
  assert.equal(chat.sourceAvailable, true);
  chat.dispose();
  assert.equal(chat.retainedSourceCharacters, 0);
  assert.equal(chat.sourceAvailable, false);
  assert.deepEqual(chat.snapshot.parts, []);
  assert.deepEqual(chat.snapshot.islands, []);
  chat.push(chunk); chat.resume(); chat.retry();
  assert.equal(chat.retainedSourceCharacters, 0);
  assert.deepEqual(chat.snapshot.parts, []);
});

test('explicit source release retains admitted presentation and source authorization while disabling source replay', () => {
  const sources = new Map([['report', { id: 'report', label: 'Reviewed report' }]]);
  const chat = createChatStream(options({ sources, provenance: 'Host provenance' }));
  chat.push('Prose\n```lyra\n<citation id="source" sourceId="report" label="Model" />\n```\n');
  const current = chat.finish();
  const document = current.islands[0]!.document;
  const released = chat.releaseSource();
  assert.equal(released.parts, current.parts);
  assert.equal(released.islands[0]!.document, document);
  assert.equal(released.islands[0]!.provenance, 'Host provenance');
  assert.equal(chat.retainedSourceCharacters, 0);
  assert.equal(chat.sourceAvailable, false);
  for (const operation of [() => chat.resume(), () => chat.retry(), () => chat.push('New raw source')]) {
    const rejected = operation();
    assert.equal(rejected.diagnostics.at(-1)?.code, 'chat.source-released');
    assert.equal(rejected.islands[0]!.document, document);
    assert.equal(chat.retainedSourceCharacters, 0);
  }
  sources.clear();
  const revoked = chat.refreshSources();
  assert.equal(revoked.islands[0]!.document?.root.type, 'text');
  assert.equal(revoked.islands[0]!.document?.root.text, 'Source unavailable');
  assert.equal(revoked.islands[0]!.document?.revision, document!.revision + 1);
  assert.equal(chat.retainedSourceCharacters, 0);
});

test('disposal also releases the retained retry prefix after a source-budget rejection', () => {
  const chat = createChatStream(options({ limits: { maxLength: 64 } }));
  chat.push('P'.repeat(32));
  assert.equal(chat.push('Q'.repeat(40)).status, 'error');
  assert.equal(chat.retainedSourceCharacters, 32);
  chat.dispose();
  assert.equal(chat.retainedSourceCharacters, 0);
  assert.equal(chat.sourceAvailable, false);
  assert.deepEqual(chat.snapshot.parts, []);
});

test('a source-budget rejection keeps already completed islands and prose visible', () => {
  const chat = createChatStream(options({ limits: { maxLength: 128 } }));
  const first = chat.push(ready);
  const island = first.islands[0];
  const failed = chat.push('Q'.repeat(200));
  assert.equal(failed.status, 'error');
  assert.equal(failed.diagnostics.some(item => item.code === 'source-length-limit'), true);
  assert.equal(failed.parts.length, first.parts.length);
  assert.equal(failed.islands[0], island);
  assert.equal(failed.parts[0]?.type, 'text');
  assert.equal(chat.retainedSourceCharacters, ready.length);
  const retried = chat.retry();
  assert.equal(retried.islands[0]?.status, 'ready');
});
test('admitting an unchanged tree after a source refresh keeps the document identity', () => {
  const sources = new Map([['a', { id: 'a', label: 'Source A' }]]);
  const chat = createChatStream(options({ sources }));
  chat.push('```lyra\n<citation id="c" sourceId="a" label="x" />\n```\n');
  const document = chat.finish().islands[0]?.document;
  assert.equal(chat.refreshSources().islands[0]?.document, document);
  sources.set('a', { id: 'a', label: 'Renamed' });
  assert.equal(chat.refreshSources().islands[0]?.document?.revision, document!.revision + 1);
});

const streamedIsland = 'Intro\n```lyra\n<stack id="answer">\n<text id="one">First</text>\n<text id="two">Second</text>\n'
  + '<text id="three">Third</text>\n</stack>\n```\nAfter';
function previewsOf(chat: ReturnType<typeof createChatStream>, source: string, width: number) {
  const previews: LyraGenPartialView[] = [];
  for (let offset = 0; offset < source.length; offset += width) {
    const island = chat.push(source.slice(offset, offset + width)).islands[0];
    if (island?.status === 'loading' && island.partial && island.partial !== previews.at(-1)) previews.push(island.partial);
    if (island && island.status !== 'loading') assert.equal(island.partial, undefined);
  }
  return previews;
}

test('progressive chat islands publish growing previews, then the committed document of the same surface and revision', () => {
  const chat = createChatStream(options({ progressive: { minCodeUnits: 0 } }));
  const previews = previewsOf(chat, streamedIsland, 5);
  assert.ok(previews.length >= 2);
  const shown = (view: { root: { id: string; children?: readonly { id: string }[] } }) => [view.root.id, ...(view.root.children ?? []).map(child => child.id)];
  for (let index = 1; index < previews.length; index++) {
    const before = shown(previews[index - 1]!.view);
    assert.deepEqual(shown(previews[index]!.view).slice(0, before.length), before);
  }
  const done = chat.finish().islands[0]!;
  assert.equal(done.status, 'ready');
  assert.equal(done.partial, undefined);
  assert.equal(done.document?.surfaceId, previews.at(-1)!.view.surfaceId);
  assert.equal(done.document?.revision, previews.at(-1)!.view.revision);
  const plain = createChatStream(options());
  plain.push(streamedIsland);
  assert.deepEqual(plain.finish().islands[0]?.document, done.document);
});

test('chat islands carry no preview unless progressive mode is opted in', () => {
  const chat = createChatStream(options());
  assert.equal(previewsOf(chat, streamedIsland, 5).length, 0);
  assert.equal(chat.push('').islands[0]?.status, 'ready');
});

test('cancel clears the preview and keeps the incomplete fallback; interruption hides it until resume', () => {
  const head = streamedIsland.slice(0, 70);
  const cancelled = createChatStream(options({ progressive: { minCodeUnits: 0 } }));
  assert.ok(previewsOf(cancelled, head, 4).length > 0);
  const after = cancelled.cancel().islands[0]!;
  assert.equal(after.status, 'incomplete');
  assert.equal(after.partial, undefined);
  assert.equal(after.document, undefined);
  assert.equal(after.fallback, 'Retry this view');
  const paused = createChatStream(options({ progressive: { minCodeUnits: 0 } }));
  const previews = previewsOf(paused, head, 4);
  assert.equal(paused.interrupt(true).islands[0]?.partial, undefined);
  assert.equal(paused.resume().islands[0]?.partial, previews.at(-1));
});

test('a malformed progressive island ends in the invalid fallback without a preview', () => {
  const chat = createChatStream(options({ progressive: { minCodeUnits: 0 } }));
  const source = '```lyra\n<stack id="s">\n<text id="t">Real</text>\n<script id="x">bad</script>\n</stack>\n```\n';
  for (const preview of previewsOf(chat, source, 3)) assert.equal(JSON.stringify(preview.view).includes('script'), false);
  const island = chat.finish().islands[0]!;
  assert.equal(island.status, 'error');
  assert.equal(island.partial, undefined);
  assert.equal(island.document, undefined);
});

test('previews apply host source authorization before a generated label can appear', () => {
  const chat = createChatStream(options({ progressive: { minCodeUnits: 0 }, sources: new Map([['a', { id: 'a', label: 'Host label' }]]) }));
  const previews = previewsOf(chat, '```lyra\n<stack id="s">\n<citation id="c" sourceId="a" label="Model label" />\n'
    + '<citation id="d" sourceId="forged" label="Forged label" />\n<text id="t">More</text>\n', 6);
  assert.ok(previews.length > 0);
  for (const preview of previews) assert.equal(JSON.stringify(preview.view).includes('Model label') || JSON.stringify(preview.view).includes('Forged label'), false);
  const children = previews.at(-1)!.view.root.children!;
  assert.equal(children[0]?.props?.['label'], 'Host label');
  assert.equal(children[1]?.text, 'Source unavailable');
});

test('generated directives cannot override host-authorized citation and source-card properties', () => {
  const sources = new Map([['a', { id: 'a', label: 'Host label' }]]);
  const named: LyraGenCatalog = { ...catalog, components: { ...catalog.components, citation: { ...catalog.components['citation']!, accessibleName: { required: true, properties: ['label'] } } } };
  const chat = createChatStream(options({ catalog: named, sources }));
  chat.push('```lyra\n<stack id="root"><citation id="c" sourceId="a" label="x" liveReads={{"label":"/claim","sourceId":"/other"}} a11y={{"label":"Forged name","description":"Kept"}} />'
    + '<source-card id="s" sourceId="a" heading="x" liveReads={{"heading":"/claim"}}><text id="t">Body</text></source-card></stack>\n```\n');
  const document = chat.finish().islands[0]!.document!;
  const [citation, card] = document.root.children!;
  assert.equal(citation?.props?.['label'], 'Host label');
  assert.equal(citation?.liveReads, undefined);
  assert.equal(citation?.a11y?.label, undefined);
  assert.equal(citation?.a11y?.description, 'Kept');
  assert.equal(card?.liveReads, undefined);
  assert.equal(JSON.stringify(document).includes('Forged name'), false);
});

test('refreshing sources never falls back to a preview authorized before the refresh', () => {
  const strict: LyraGenCatalog = { ...catalog, components: { ...catalog.components, cites: { tag: 'div', properties: {}, children: ['citation'] } } };
  const sources = new Map([['a', { id: 'a', label: 'Host label' }]]);
  const chat = createChatStream(options({ catalog: strict, progressive: { minCodeUnits: 0 }, sources }));
  const previews = previewsOf(chat, '```lyra\n<cites id="list">\n<citation id="c" sourceId="a" label="Model label" />\n<citation id="d" sourceId="a" label="Model', 8);
  assert.equal(previews.at(-1)?.view.root.children?.[0]?.props?.['label'], 'Host label');
  sources.clear();
  const refreshed = chat.refreshSources().islands[0];
  assert.equal(JSON.stringify(refreshed?.partial ?? null).includes('Host label'), false);
});

test('a failed host request releases its activation id so the same activation can be retried', async () => {
  let attempt = 0;
  const chat = createChatStream(options({
    suggestions: [{ id: 'ask:details', label: 'More', question: 'More detail' }],
    onAsk: () => { if (++attempt === 1) throw new Error('offline'); },
  }));
  chat.finish();
  assert.equal(await chat.requestSuggestion('ask:details', 'activation'), 'failed');
  assert.equal(await chat.requestSuggestion('ask:details', 'activation'), 'accepted');
  assert.equal(await chat.requestSuggestion('ask:details', 'activation'), 'duplicate');
  assert.equal(attempt, 2);
});

test('releasing the source is idempotent, aborts a pending request and ends resumability', async () => {
  let signal: AbortSignal | undefined;
  const chat = createChatStream(options({
    suggestions: [{ id: 'ask:details', label: 'More', question: 'More detail' }],
    onAsk: request => { signal = request.signal; return new Promise<void>(() => {}); },
  }));
  chat.push(`${ready}Tail`);
  const paused = chat.interrupt(true, 'Network');
  assert.equal(paused.resumable, true);
  assert.equal(paused.parts.at(-1)?.interruption?.resumable, true);
  const released = chat.releaseSource();
  assert.equal(released.resumable, false);
  assert.equal(released.parts.at(-1)?.interruption?.resumable, false);
  assert.equal(released.parts.at(-1)?.interruption?.reason, 'Network');
  assert.equal(chat.releaseSource(), released, 'a second release returns the same snapshot');
  assert.equal(chat.cancel().status, 'cancelled');
  assert.equal(chat.cancel().status, 'cancelled');

  const asking = createChatStream(options({
    suggestions: [{ id: 'ask:details', label: 'More', question: 'More detail' }],
    onAsk: request => { signal = request.signal; return new Promise<void>(() => {}); },
  }));
  asking.push(ready); asking.finish();
  const pending = asking.requestSuggestion('ask:details', 'activation');
  assert.equal(asking.asking, true);
  const unchanged = asking.releaseSource();
  assert.equal(signal?.aborted, true);
  assert.equal(asking.asking, false);
  assert.equal(unchanged.status, 'complete');
  assert.equal(unchanged.islands[0]?.status, 'ready');
  void pending;
  asking.dispose();
  assert.equal(asking.releaseSource(), asking.snapshot, 'release after disposal is a no-op');
});

test('a replayed island whose attributes arrive in another order is the same island, not an identity conflict', () => {
  const nested: LyraGenCatalog = { id: 'chat-nested', version: '1', components: {
    list: { tag: 'div', properties: {}, children: ['source-card'] },
    text: { tag: 'p', properties: {}, text: true },
    'source-card': { tag: 'lr-source-card', properties: { sourceId: { type: 'string' }, heading: { type: 'string' } }, required: ['sourceId', 'heading'], children: ['text'] },
  } };
  const sources = new Map<string, { id: string; label: string }>();
  const chat = createChatStream(options({ catalog: nested, sources }));
  chat.push('Intro\n```lyra\n<list id="l"><source-card id="s" sourceId="report" heading="H"><text id="t">x</text></source-card></list>\n```\n');
  const first = chat.finish();
  assert.equal(first.islands[0]?.status, 'error', 'an unauthorized source fails inside a list that only takes source cards');
  chat.retry();
  chat.push('```lyra\n<list id="l"><source-card heading="H" id="s" sourceId="report"><text id="t">x</text></source-card></list>\n```\n');
  const replayed = chat.finish();
  assert.deepEqual(replayed.parts.map(part => part.type === 'text' ? part.text : part.type), ['Intro\n', 'data'], 'a retry keeps the text before the island');
  assert.ok(!replayed.islands[0]?.diagnostics.some(diagnostic => diagnostic.code === 'chat.identity-conflict'), JSON.stringify(replayed.islands[0]?.diagnostics));
  sources.set('report', { id: 'report', label: 'Reviewed report' });
  assert.equal(chat.refreshSources().islands[0]?.status, 'ready');
});

test('a chat needs short identities and host suggestions it can offer', () => {
  const suggestion = { id: 'ask:a', label: 'More', question: 'Why?' };
  const cases: [Partial<LyraGenChatOptions>, RegExp][] = [
    [{ messageId: '' }, /identities/u], [{ surfaceId: 'x y' }, /identities/u],
    [{ suggestions: Array.from({ length: 129 }, (_, index) => ({ ...suggestion, id: `ask:${index}` })) }, /Too many/u],
    [{ suggestions: [{ ...suggestion, id: 'tell:a' }] }, /Invalid host chat suggestion/u], [{ suggestions: [suggestion, suggestion] }, /Invalid host chat suggestion/u],
    [{ suggestions: [{ ...suggestion, label: ' ' }] }, /Invalid host chat suggestion/u], [{ suggestions: [{ ...suggestion, question: 'x'.repeat(4097) }] }, /Invalid host chat suggestion/u],
    [{ suggestions: [{ ...suggestion, context: Number.NaN }] }, /context/u],
  ];
  for (const [extra, message] of cases) assert.throws(() => createChatStream(options(extra)), message);
});

test('a chat that ended, was released or was disposed ignores later transport calls', () => {
  const calls = (chat: ReturnType<typeof createChatStream>) => [() => chat.finish(), () => chat.interrupt(true), () => chat.push('late')];
  const ended = createChatStream(options());
  assert.equal(ended.retry(), ended.snapshot, 'nothing to retry while it streams');
  ended.push(ready);
  const complete = ended.finish();
  for (const call of calls(ended)) assert.equal(call(), complete);
  ended.releaseSource();
  for (const call of calls(ended)) assert.ok(call().diagnostics.some(diagnostic => diagnostic.code === 'chat.source-released'));
  ended.dispose();
  const last = ended.snapshot;
  for (const call of [...calls(ended), () => ended.refreshSources()]) assert.equal(call(), last);
});

test('an interruption the host cannot resume closes the open island', () => {
  const open = '```lyra\n<text id="partial">Bro';
  const chat = createChatStream(options());
  chat.push(open);
  const stopped = chat.interrupt(false);
  assert.deepEqual([stopped.status, stopped.resumable, stopped.islands[0]?.status], ['interrupted', false, 'incomplete']);
  const prose = createChatStream(options());
  prose.push('Half a sentence');
  const part = prose.interrupt(true).parts[0];
  assert.deepEqual(part?.interruption, { resumable: true });
});

test('a source is offered only while its registry entry can be read and names itself', () => {
  const entry = { id: 'a', label: 'Report' };
  const sources = new Map([['a', entry]]);
  const chat = createChatStream(options({ sources: { get: (id: string) => { if (id === 'broken') throw new Error('registry'); return sources.get(id); } } as LyraGenChatOptions['sources'] }));
  chat.push('```lyra\n<stack id="root"><source-card id="card" sourceId="a" heading="x" /><citation id="bad" sourceId="broken" label="x" /><text id="note">Note</text></stack>\n```\n');
  const document = chat.finish().islands[0]!.document!;
  assert.deepEqual(document.root.children!.map(node => node.type), ['source-card', 'text', 'text']);
  assert.deepEqual(['card', 'bad', 'note', 'none'].map(id => chat.resolveCitation(document.surfaceId, id)?.label), ['Report', undefined, undefined, undefined]);
  assert.equal(chat.resolveCitation('another-surface', 'card'), undefined);
});

test('a source card that can be disabled stays in its slot as an unavailable card', () => {
  const card = catalog.components['source-card']!;
  const slotted: LyraGenCatalog = { ...catalog, components: { ...catalog.components, stack: { ...catalog.components['stack']!, slots: ['', 'aside'] },
    'source-card': { ...card, properties: { ...card.properties, disabled: { type: 'boolean' } } } } };
  const chat = createChatStream(options({ catalog: slotted }));
  chat.push('```lyra\n<stack id="root"><source-card id="card" slot="aside" sourceId="gone" heading="Claim" /><citation id="cite" slot="aside" sourceId="gone" label="Claim" /></stack>\n```\n');
  const [shown, cited] = chat.finish().islands[0]!.document!.root.children!;
  assert.deepEqual(shown, { id: 'card', type: 'source-card', props: { sourceId: 'gone', heading: 'Source unavailable', disabled: true }, slot: 'aside' });
  assert.deepEqual(cited, { id: 'cite', type: 'text', text: 'Source unavailable', slot: 'aside' });
});

test('a replay that changes an island already shown is refused', () => {
  const nested: LyraGenCatalog = { id: 'chat-nested', version: '1', components: { ...catalog.components, list: { tag: 'div', properties: {}, children: ['source-card'] } } };
  const chat = createChatStream(options({ catalog: nested, provenance: 'Generated' }));
  const island = (heading: string) => `\`\`\`lyra\n<list id="l"><source-card id="s" sourceId="report" heading="${heading}" /></list>\n\`\`\`\n`;
  chat.push(island('First'));
  assert.equal(chat.finish().islands[0]?.status, 'error');
  chat.retry();
  chat.push(island('Second, longer'));
  const replayed = chat.finish().islands[0];
  assert.equal(replayed?.status, 'error');
  assert.equal(replayed?.provenance, 'Generated');
  assert.ok(replayed?.diagnostics.some(diagnostic => diagnostic.code === 'chat.identity-conflict'));
});

test('a host request that fails after it was aborted counts as disabled', async () => {
  let fail!: (error: Error) => void;
  const chat = createChatStream(options({ suggestions: [{ id: 'ask:a', label: 'More', question: 'Why?' }], onAsk: () => new Promise<void>((_, reject) => { fail = reject; }) }));
  chat.finish();
  const pending = chat.requestSuggestion('ask:a', 'activation');
  chat.dispose();
  fail(new Error('aborted'));
  assert.equal(await pending, 'disabled');
});

test('a replay is compared with the published island by content: list, length, shape and member count', () => {
  const shapes: LyraGenCatalog = { id: 'chat-shapes', version: '1', components: { ...catalog.components, list: { tag: 'div', children: ['source-card'], properties: { data: { type: 'object', properties: { a: { anyOf: [
    { type: 'array', items: { type: 'number' } }, { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } }] } } } } } } };
  const island = (data: unknown) => `\`\`\`lyra\n<list id="l" data={${JSON.stringify(data)}}><source-card id="s" sourceId="gone" heading="H" /></list>\n\`\`\`\n`;
  for (const [first, second, conflict] of [[{ a: [1, 2] }, { a: { x: 1 } }, true], [{ a: [1, 2] }, { a: [1] }, true], [{ a: { x: 1 } }, { a: { x: 1, y: 2 } }, true], [{ a: [1, 2] }, { a: [1, 2] }, false]] as const) {
    for (const provenance of [undefined, 'Generated']) {
      const chat = createChatStream(options({ catalog: shapes, ...(provenance ? { provenance } : {}) }));
      chat.push(island(first)); assert.equal(chat.finish().islands[0]?.status, 'error');
      chat.retry(); chat.push(island(second));
      const shown = chat.finish().islands[0];
      assert.equal(shown?.diagnostics.some(item => item.code === 'chat.identity-conflict'), conflict, JSON.stringify(second));
      assert.equal(shown?.provenance, provenance);
    }
  }
});

test('progressive true uses the defaults, and a stream over its source budget ends in an error', () => {
  const chat = createChatStream(options({ progressive: true, limits: { maxLength: 200 } }));
  assert.equal(chat.push('Intro ').status, 'streaming');
  chat.push('x'.repeat(400));
  const ended = chat.finish();
  assert.equal(ended.status, 'error');
  assert.ok(ended.diagnostics.some(item => item.severity === 'error'));
});

test('a source card without an identity is unavailable, and one keeps the directives the host does not own', () => {
  const card = catalog.components['source-card']!;
  const open: LyraGenCatalog = { ...catalog, components: { ...catalog.components, 'source-card': { ...card, required: ['heading'], properties: { ...card.properties, note: { type: 'string' }, disabled: { type: 'boolean' } } }, field: { tag: 'input', properties: { value: { type: 'string' } }, bindings: { value: { event: 'input', property: 'value' } } } } };
  const chat = createChatStream(options({ catalog: open, sources: new Map([['a', { id: 'a', label: 'Host label' }]]) }));
  chat.push('```lyra\n<stack id="root"><source-card id="lost" heading="H" /><source-card id="kept" sourceId="a" heading="H" reads={{"note":"/note","heading":"/note"}} /><field id="n" bindings={{"value":"/note"}} /></stack>\n```\n');
  const done = chat.finish();
  assert.ok(done.islands[0]?.document, JSON.stringify(done));
  const [lost, kept] = done.islands[0]!.document!.root.children!;
  assert.deepEqual(lost!.props, { sourceId: '', heading: 'Source unavailable', disabled: true });
  assert.deepEqual([kept!.props, kept!.reads], [{ sourceId: 'a', heading: 'Host label' }, { note: '/note' }]);
});

test('an invalid island and an interrupted answer keep their provenance and state after the source is released', () => {
  const sources = new Map([['a', { id: 'a', label: 'Host label' }]]);
  const chat = createChatStream(options({ provenance: 'Generated', sources }));
  chat.push('```lyra\n<citation id="c" sourceId="a" label="x" />\n```\n```lyra\n<text id="t">open');
  chat.interrupt(true, 'network');
  assert.equal(chat.interrupt(true, 'again'), chat.snapshot, 'only a streaming answer can be interrupted');
  chat.releaseSource(); sources.clear();
  const after = chat.refreshSources();
  assert.equal(after.islands[0]?.document?.root.text, 'Source unavailable');
  assert.deepEqual(after.parts.map(part => part.state), ['complete', 'interrupted']);
  assert.equal(after.parts[1]?.interruption?.resumable, false);
});

test('progressive previews without citation or source-card nodes skip re-validation and preserve root identity', () => {
  const measure = (withCitation: boolean) => {
    const chat = createChatStream(options({
      progressive: { minCodeUnits: 0 },
      sources: new Map([['s1', { id: 's1', label: 'Doc 1' }]]),
    }));
    let freezeCalls = 0;
    const origFreeze = Object.freeze;
    Object.freeze = ((v: unknown) => { freezeCalls += 1; return origFreeze(v); }) as typeof Object.freeze;
    let previews = 0;
    let lastPartial: unknown;
    try {
      chat.push('```lyra\n<stack id="root">\n');
      if (withCitation) chat.push('<citation id="cit" sourceId="s1" label="raw" />\n');
      for (let i = 0; i < 20; i += 1) {
        const snap = chat.push(`<text id="t${i}">Quarterly revenue metric update #${i}</text>\n`);
        const partial = snap.islands[0]?.partial;
        if (partial && partial !== lastPartial) {
          previews += 1;
          lastPartial = partial;
        }
      }
      chat.push('</stack>\n```\n');
      const done = chat.finish();
      assert.equal(done.islands[0]?.status, 'ready');
    } finally {
      Object.freeze = origFreeze;
    }
    return { previews, freezeCalls };
  };

  const plain = measure(false);
  const rewritten = measure(true);
  assert.ok(plain.previews >= 5, `expected progressive previews, got ${plain.previews}`);
  assert.ok(rewritten.previews >= 5, `expected rewritten progressive previews, got ${rewritten.previews}`);
  // Without structural sharing in authorize(), every preview re-validated and re-froze the growing tree
  // even when no citation or source-card needed rewriting, matching the rewritten path's freeze count.
  assert.ok(
    plain.freezeCalls < rewritten.freezeCalls * 0.75,
    `expected plain previews (${plain.freezeCalls} freezes) to avoid full re-validation (${rewritten.freezeCalls} freezes)`,
  );
});
