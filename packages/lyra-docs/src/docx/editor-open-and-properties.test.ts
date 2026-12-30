import assert from 'node:assert/strict';
import test from 'node:test';
import { editor, flush, session } from '../../test/docx-editor-harness.js';
import { DOCX_LIMITS } from './commands.js';
import { LyraDocxEditor } from './docx-editor.class.js';
import { fileActionsConverter } from './editor-chrome.js';
import { styles } from './docx-editor.styles.js';
import type { DocxRefusalCode, DocxResult, DocxRevision } from './types.js';

function openableEditor() {
  let disposed = 0;
  const activeRevision: DocxRevision = { documentId: 'live', value: 3 };
  const liveSession = session({
    snapshot: () => ({ status: 'ready', revision: activeRevision, dirty: false, selection: { kind: 'caret', version: 1 } }),
    destroy: () => { disposed++; },
  });
  const reported: DocxRefusalCode[] = [];
  const { i, stub } = editor({
    mount: {},
    session: liveSession,
    currentSnapshot: { status: 'ready', revision: activeRevision, dirty: false, selection: { kind: 'caret', version: 1 } },
  });
  stub('reportError', (code: DocxRefusalCode) => { reported.push(code); });
  return { i, stub, liveSession, reported, disposed: () => disposed };
}

test('newDocument and open refuse invalid signals and hostile options without destroying a ready document', async () => {
  const throwingSignal = Object.defineProperty({}, 'aborted', { enumerable: true, get() { throw new Error('getter'); } });
  const lookAlikeFalse = { aborted: false, addEventListener() { throw new Error('must not attach'); }, removeEventListener() {} };
  const lookAlikeTrue = { aborted: true };

  for (const [label, options] of [
    ['look-alike signal (aborted: false)', { signal: lookAlikeFalse }],
    ['look-alike signal (aborted: true)', { signal: lookAlikeTrue }],
    ['throwing aborted getter', { signal: throwingSignal }],
    ['null options', null],
    ['unknown option key', { extra: 1 }],
  ] as const) {
    const h = openableEditor();
    const beforeSeq = h.i.sourceReadSequence;
    const newResult = await (h.i['newDocument'] as (opts?: unknown) => Promise<DocxResult<DocxRevision>>).call(h.i, options);
    assert.deepEqual(newResult, { ok: false, code: 'invalid-option' }, `newDocument ${label}`);
    assert.equal(h.i.session, h.liveSession, `newDocument ${label}: live session preserved`);
    assert.equal(h.disposed(), 0, `newDocument ${label}: live session not destroyed`);
    assert.equal(h.i.sourceReadSequence, beforeSeq, `newDocument ${label}: active source not superseded`);

    const openResult = await (h.i['open'] as (input: unknown, opts?: unknown) => Promise<DocxResult<DocxRevision>>).call(
      h.i, new Uint8Array([1, 2]), options,
    );
    assert.deepEqual(openResult, { ok: false, code: 'invalid-option' }, `open ${label}`);
    assert.equal(h.i.session, h.liveSession, `open ${label}: live session preserved`);
    assert.equal(h.disposed(), 0, `open ${label}: live session not destroyed`);
    assert.equal(h.i.sourceReadSequence, beforeSeq, `open ${label}: active source not superseded`);
  }

  // Non-string name option is refused without destroying session or superseding active source.
  const named = openableEditor();
  const seq = named.i.sourceReadSequence;
  assert.deepEqual(
    await (named.i['open'] as (input: unknown, opts?: unknown) => Promise<DocxResult<DocxRevision>>).call(
      named.i, new Uint8Array([1, 2]), { name: 123 },
    ),
    { ok: false, code: 'invalid-option' },
  );
  assert.equal(named.i.session, named.liveSession);
  assert.equal(named.i.sourceReadSequence, seq);
});

test('open refuses invalid file-like inputs and non-ArrayBuffer payloads without cancelling an active openUrl', async () => {
  let resolveFetch!: (response: Response) => void;
  const fetchPromise = new Promise<Response>(done => { resolveFetch = done; });
  const requests: AbortSignal[] = [];
  const { i, stub } = editor({ mount: {} });
  Object.defineProperty(i, 'ownerDocument', {
    value: {
      baseURI: 'https://host.test/app/',
      defaultView: {
        fetch: (_url: string, init: RequestInit) => { requests.push(init.signal!); return fetchPromise; },
      },
    },
    configurable: true,
  });
  const reported: DocxRefusalCode[] = [];
  stub('load', async () => ({ ok: true, value: { documentId: 'remote', value: 0 } }));
  stub('reportError', (code: DocxRefusalCode) => { reported.push(code); });

  const remotePending = (i['openUrl'] as (url: string) => Promise<DocxResult<DocxRevision>>).call(i, 'https://host.test/a.docx');
  await flush();
  assert.equal(i['openingFile'], true);
  assert.equal(requests[0]!.aborted, false);

  // Invalid open() calls must NOT cancel the active openUrl() download or clear openingFile.
  assert.deepEqual(await (i['open'] as (input: unknown) => Promise<DocxResult<DocxRevision>>).call(i, null), { ok: false, code: 'invalid-option' });
  assert.deepEqual(
    await (i['open'] as (input: unknown) => Promise<DocxResult<DocxRevision>>).call(i, { size: NaN, arrayBuffer: async () => new ArrayBuffer(1) }),
    { ok: false, code: 'invalid-option' },
  );
  assert.equal(requests[0]!.aborted, false, 'invalid open() did not abort in-flight openUrl()');
  assert.equal(i['openingFile'], true, 'invalid open() kept loading indicator active');

  resolveFetch(new Response(new Uint8Array([1, 2, 3])));
  assert.deepEqual(await remotePending, { ok: true, value: { documentId: 'remote', value: 0 } });

  // A file-like returning a non-ArrayBuffer from arrayBuffer() fails cleanly with open-failed.
  const badBuffer = await (i['open'] as (input: unknown) => Promise<DocxResult<DocxRevision>>).call(i, {
    size: 4,
    name: 'bad.docx',
    arrayBuffer: async () => ({ byteLength: 4 }),
  });
  assert.deepEqual(badBuffer, { ok: false, code: 'open-failed' });

  // A file-like whose actual ArrayBuffer grows past the input byte ceiling fails with resource-limit.
  const oversizedBuffer = await (i['open'] as (input: unknown) => Promise<DocxResult<DocxRevision>>).call(i, {
    size: 4,
    name: 'grown.docx',
    arrayBuffer: async () => new ArrayBuffer(DOCX_LIMITS.inputBytes + 1),
  });
  assert.deepEqual(oversizedBuffer, { ok: false, code: 'resource-limit' });
  assert.equal(reported.at(-1), 'resource-limit');
});

test('a file whose editor code does not load leaves the open document in place', async () => {
  const { i, liveSession, reported, disposed } = openableEditor();
  const load = (i as unknown as { load(source: unknown, name: string, signal?: AbortSignal, confirmed?: boolean): Promise<DocxResult<DocxRevision>> }).load.bind(i);
  const controllers = i['controllers'] as unknown as { ensureToolbar(): Promise<void> };
  controllers.ensureToolbar = () => Promise.reject(new Error('chunk failure'));
  assert.deepEqual(await load({ kind: 'blank' }, 'next.docx', undefined, true), { ok: false, code: 'open-failed' });
  assert.deepEqual([i.session === liveSession, disposed(), i.openInProgress, reported], [true, 0, false, ['open-failed']]);

  // An older request says nothing once a newer one runs.
  controllers.ensureToolbar = () => { i.sourceReadSequence += 1; return Promise.reject(new Error('chunk failure')); };
  assert.deepEqual(await load({ kind: 'blank' }, 'next.docx', undefined, true), { ok: false, code: 'open-failed' });
  assert.deepEqual([i.session === liveSession, disposed(), reported], [true, 0, ['open-failed']]);
});

test('render handles null or undefined fileActions without throwing', () => {
  const { i, stub } = editor({
    currentSnapshot: { status: 'ready', revision: { documentId: 'd', value: 0 }, dirty: false, readOnly: false, composing: false, activity: null,
      selection: { kind: 'caret', version: 0 },
      formatting: { paragraphStyleId: null, alignment: null, fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false },
      table: null, image: null,
      commands: {
        bold: { enabled: true }, italic: { enabled: true }, underline: { enabled: true },
        strikethrough: { enabled: true }, superscript: { enabled: true }, subscript: { enabled: true },
        undo: { enabled: false }, redo: { enabled: false },
      }, error: null },
  });
  stub('localize', (key: string) => key);
  stub('can', () => ({ enabled: true }));
  stub('canReplaceImage', () => ({ enabled: false }));
  stub('canInsertImage', () => ({ enabled: false }));
  i['fileActions'] = null;
  assert.doesNotThrow(() => i.render(), 'null fileActions must not crash render()');
  i['fileActions'] = undefined;
  assert.doesNotThrow(() => i.render(), 'undefined fileActions must not crash render()');
});

test('reflected layout enums and zoom normalize invalid attribute and property writes to declared defaults', () => {
  const { i } = editor();
  const attrs = new Map<string, string>();
  const element = i as unknown as {
    toolbarPlacement: string;
    toolbarLayout: string;
    density: string;
    documentToolsPlacement: string;
    zoom: number | 'fit';
    setAttribute(name: string, value: string): void;
    getAttribute(name: string): string | null;
    attributeChangedCallback(name: string, old: string | null, value: string | null): void;
    willUpdate(changed: Map<PropertyKey, unknown>): void;
  };
  element.setAttribute = (name: string, value: string) => {
    const old = attrs.get(name) ?? null;
    attrs.set(name, value);
    element.attributeChangedCallback(name, old, value);
  };
  element.getAttribute = (name: string) => attrs.get(name) ?? null;

  element.setAttribute('density', 'bogus');
  assert.equal(element.density, 'default');
  assert.equal(element.getAttribute('density'), 'default');

  element.setAttribute('toolbar-placement', 'bogus');
  assert.equal(element.toolbarPlacement, 'inline');
  assert.equal(element.getAttribute('toolbar-placement'), 'inline');

  element.setAttribute('toolbar-layout', 'wide');
  assert.equal(element.toolbarLayout, 'auto');
  assert.equal(element.getAttribute('toolbar-layout'), 'auto');

  element.setAttribute('document-tools-placement', 'bottom');
  assert.equal(element.documentToolsPlacement, 'separate');
  assert.equal(element.getAttribute('document-tools-placement'), 'separate');

  element.setAttribute('zoom', 'bogus');
  assert.equal(element.zoom, 1);
  assert.equal(element.getAttribute('zoom'), '1');

  // Out-of-range JS assignments normalize during willUpdate before reflection.
  element.zoom = 10;
  element.density = 'bogus';
  element.toolbarLayout = 'wide';
  element.toolbarPlacement = 'floating';
  element.documentToolsPlacement = 'bottom';
  element.willUpdate(new Map<PropertyKey, unknown>([['zoom', 1], ['density', 'default'], ['toolbarLayout', 'auto'], ['toolbarPlacement', 'inline'], ['documentToolsPlacement', 'separate']]));
  assert.equal(element.zoom, 1);
  assert.equal(element.density, 'default');
  assert.equal(element.toolbarLayout, 'auto');
  assert.equal(element.toolbarPlacement, 'inline');
  assert.equal(element.documentToolsPlacement, 'separate');
});

test('open refuses detached Uint8Array without destroying live document or setting localError', async () => {
  const h = openableEditor();
  const ab = new ArrayBuffer(8);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  const beforeSeq = h.i.sourceReadSequence;
  const result = await (h.i['open'] as (input: Uint8Array) => Promise<DocxResult<DocxRevision>>).call(h.i, detached);
  assert.deepEqual(result, { ok: false, code: 'invalid-option' });
  assert.equal(h.i.session, h.liveSession, 'live session must remain intact');
  assert.equal(h.disposed(), 0, 'live session must not be destroyed');
  assert.equal(h.i.sourceReadSequence, beforeSeq, 'active source must not be superseded');
  assert.deepEqual(h.reported, [], 'detached buffer refusal must not clobber live error state');
});

test('removing file-actions attribute restores default new open save while empty attribute hides group', () => {
  assert.equal(fileActionsConverter.fromAttribute(null), 'new open save');
  assert.equal(fileActionsConverter.fromAttribute('save'), 'save');
  assert.equal(fileActionsConverter.fromAttribute(''), '');

  assert.ok(LyraDocxEditor.observedAttributes.includes('file-actions'));
  const { i } = editor();
  const element = i as unknown as {
    fileActions: string;
    attributeChangedCallback(name: string, old: string | null, value: string | null): void;
  };
  element.attributeChangedCallback('file-actions', null, 'save');
  assert.equal(element.fileActions, 'save');
  element.attributeChangedCallback('file-actions', 'save', null);
  assert.equal(element.fileActions, 'new open save');
  element.attributeChangedCallback('file-actions', null, '');
  assert.equal(element.fileActions, '');
});

test('syncSession clears openInProgress, openingFile and applies pending filename before emitting lr-ready', () => {
  const readyRevision: DocxRevision = { documentId: 'doc-ready', value: 0 };
  const readySnapshot = {
    status: 'ready', activity: null, revision: readyRevision, dirty: false, readOnly: false, composing: false,
    formatting: { paragraphStyleId: null, alignment: null, fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false },
    table: null, image: null, selection: { kind: 'caret', version: 0 }, commands: {}, error: null,
  };
  const owner = session({ snapshot: () => readySnapshot });
  const observed: { event: string; openInProgress: boolean; openingFile: boolean; filename: string }[] = [];
  const { i, stub } = editor({
    session: owner,
    currentSnapshot: { ...readySnapshot, status: 'opening', revision: null },
    openInProgress: true,
    openingFile: true,
    filename: '',
    pendingFilename: 'Quarterly.docx',
  } as never);
  stub('emit', (name: string) => {
    observed.push({
      event: name,
      openInProgress: i.openInProgress,
      openingFile: Boolean(i['openingFile']),
      filename: String(i['filename']),
    });
    return { defaultPrevented: false };
  });
  (i['syncSession'] as () => void)();
  assert.deepEqual(observed.filter(entry => entry.event === 'lr-change' || entry.event === 'lr-ready'), [
    { event: 'lr-change', openInProgress: false, openingFile: false, filename: 'Quarterly.docx' },
    { event: 'lr-ready', openInProgress: false, openingFile: false, filename: 'Quarterly.docx' },
  ]);
});

test('a part of the editor that fails to follow a state holds up neither the others nor lr-change', () => {
  const at = (value: number, status = 'ready') => ({
    status, activity: null, revision: { documentId: 'doc', value }, dirty: true, readOnly: false, composing: false,
    table: null, image: null, selection: { kind: 'caret', version: 0 }, commands: {}, error: null,
  });
  const failure = new Error('step'), fail = () => { throw failure; }, paint = { refresh() {}, disconnect() {} };
  type Harness = ReturnType<typeof editor>;
  for (const [step, status, prepare] of [
    ['toolbar selection', 'ready', ({ i }: Harness) => { i['toolbarSelection'] = { release: fail } as never; }],
    ['stale intents', 'ready', ({ i }: Harness) => { i.controllers['syncStaleIntents'] = fail; }],
    ['paint refresh', 'ready', ({ i }: Harness) => { i['paragraphPaint'] = { ...paint, refresh: fail }; }],
    ['paint start', 'ready', ({ i }: Harness) => { i['paragraphPaint'] = null; i['observeParagraphPaintFn'] = fail; }],
    ['paint end', 'error', ({ i }: Harness) => { i['paragraphPaint'] = { ...paint, disconnect: fail }; }],
    ['commands', 'ready', ({ i }: Harness) => { (i.controllers['commands'] as Record<string, unknown>)['refresh'] = fail; }],
  ] as const) {
    const next = at(2, status), told: string[] = [], reported: unknown[] = [];
    const harness = editor({ session: session({ snapshot: () => next }), currentSnapshot: at(1), mount: {}, editError: 'content-left-out' } as never), { i, stub } = harness;
    const search = i.controllers['search'] as { results: unknown }, panels = i.controllers['panels'] as { outlineReport: unknown };
    search.results = {};
    panels.outlineReport = {};
    i['observeParagraphPaintFn'] = () => paint;
    Object.defineProperty(i, 'ownerDocument', { configurable: true, value: { defaultView: { reportError: (error: unknown) => { reported.push(error); } } } });
    stub('emit', (name: string) => { told.push(name); return { defaultPrevented: false }; });
    prepare(harness);
    (i['syncSession'] as () => void)();
    assert.equal(told[0], 'lr-change', step);
    assert.equal(i.currentSnapshot === (next as unknown), true, step);
    assert.deepEqual([search.results, panels.outlineReport, i.editError], [null, null, null], step);
    assert.equal(reported.length === 1 && reported[0] === failure, true, step);
    if (step === 'paint end') assert.equal(i['paragraphPaint'], null, step);
  }
});

test('the notice about left-out content goes away with the next change of the document', () => {
  const at = (value: number, version: number, status = 'ready') => ({
    status, activity: null, revision: { documentId: 'doc', value }, dirty: true, readOnly: false, composing: false,
    formatting: { paragraphStyleId: null, alignment: null, fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false },
    table: null, image: null, selection: { kind: 'caret', version }, commands: {}, error: null,
  });
  for (const [error, next, expected] of [
    ['content-left-out', at(2, 0), null],
    ['content-left-out', at(1, 1), 'content-left-out'],
    ['read-only', at(2, 0), 'read-only'],
  ] as const) {
    const { i, stub } = editor({ session: session({ snapshot: () => next }), currentSnapshot: at(1, 0), editError: error } as never);
    stub('emit', () => ({ defaultPrevented: false }));
    (i['syncSession'] as () => void)();
    assert.equal(i.editError, expected);
  }
});

test('disconnectedCallback releases sinks before emitting lr-change so synchronous reconnect keeps fresh sinks', () => {
  const released: string[] = [];
  const freshPolite = { announce() {}, release() { released.push('fresh-polite'); } };
  const freshAssertive = { announce() {}, release() { released.push('fresh-assertive'); } };
  const oldPolite = { announce() {}, release() { released.push('old-polite'); } };
  const oldAssertive = { announce() {}, release() { released.push('old-assertive'); } };
  const { i, stub } = editor({
    politeSink: oldPolite,
    assertiveSink: oldAssertive,
    announcementsArmed: true,
    renderRoot: { removeEventListener() {}, querySelector: () => null },
  });
  stub('removeEventListener', () => {});
  stub('disposeSession', () => {});
  stub('emit', () => {
    // Simulate synchronous re-attach during lr-change: fresh sinks and armed flag are installed.
    i.politeSink = freshPolite;
    i.assertiveSink = freshAssertive;
    i.announcementsArmed = true;
    return { defaultPrevented: false };
  });
  (i['disconnectedCallback'] as () => void)();
  assert.deepEqual(released, ['old-polite', 'old-assertive'], 'only prior sinks are released');
  assert.equal(i.politeSink, freshPolite, 'reconnected polite sink survives');
  assert.equal(i.assertiveSink, freshAssertive, 'reconnected assertive sink survives');
  assert.equal(i.announcementsArmed, true, 'reconnected announcements stay armed');
});

test('blank aria-label falls back to localized editor label, error banners have forced-colors cue, and filename uses bdi', () => {
  const { i, stub } = editor();
  stub('localize', (key: string) => key === 'docxEditorLabel' ? 'Document editor' : key);
  let attr: string | null = null;
  (i as unknown as { getAttribute(name: string): string | null }).getAttribute = () => attr;
  const editorLabel = () => (i['editorLabel'] as () => string)();
  assert.equal(editorLabel(), 'Document editor');
  attr = '';
  assert.equal(editorLabel(), 'Document editor');
  attr = '   ';
  assert.equal(editorLabel(), 'Document editor');
  attr = '  Contract draft  ';
  assert.equal(editorLabel(), 'Contract draft');

  // Verify forced-colors error banner rule exists in styles.
  assert.match(styles.cssText, /@media \(forced-colors: active\)[\s\S]*\[part='error'\],\s*\[part='edit-error'\][\s\S]*border-inline-start/u);

  // Verify filename wraps non-empty names in <bdi> during render().
  stub('can', () => ({ enabled: true }));
  stub('canReplaceImage', () => ({ enabled: false }));
  stub('canInsertImage', () => ({ enabled: false }));
  i['filename'] = 'report.docx';
  const rendered = JSON.stringify(i.render());
  assert.equal(rendered.includes('<bdi>'), true, 'non-empty filename is wrapped in <bdi>');
});

test('a file requested by an lr-before-open listener is not replaced by the request that asked', async () => {
  const h = openableEditor();
  h.stub('hasUnsavedContent', () => true);
  h.stub('emit', () => { h.i.sourceReadSequence++; return { defaultPrevented: false }; });
  const newer = h.i.sourceReadSequence + 1;
  const result = await (h.i['open'] as (input: unknown) => Promise<DocxResult<DocxRevision>>).call(h.i, new Uint8Array([1, 2]));
  assert.deepEqual(result, { ok: false, code: 'aborted' });
  assert.equal(h.i.sourceReadSequence, newer, 'the newer request still owns the source');
  assert.equal(h.i.session, h.liveSession);
});

test('readonly and the locale are read when a document is opened, not after the editor code loaded', () => {
  const { i, stub } = editor({ mount: {}, controllers: { ensureToolbar: () => new Promise(() => {}) } });
  stub('disposeSession', () => {});
  const read: string[] = [];
  for (const [name, state] of [['readonly', true], ['effectiveLocale', 'de']] as const) {
    Object.defineProperty(i, name, { configurable: true, get() { read.push(name); return state; } });
  }
  void (i['load'] as (source: unknown, filename: string) => Promise<unknown>).call(i, { kind: 'blank' }, '');
  assert.deepEqual(read, ['readonly', 'effectiveLocale']);
});
