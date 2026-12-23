import assert from 'node:assert/strict';
import test from 'node:test';
import { editor, flush, session } from '../../test/docx-editor-harness.js';
import { DOCX_LIMITS } from './commands.js';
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
  return { i, liveSession, reported, disposed: () => disposed };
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
