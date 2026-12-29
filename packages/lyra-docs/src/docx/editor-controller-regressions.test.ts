import assert from 'node:assert/strict';
import test from 'node:test';
import { editor, flush, refusal, session } from '../../test/docx-editor-harness.js';
import { pngFile } from '../../test/png-fixtures.js';
import { opened } from '../../test/session-fixture.js';
import { DOCX_EDITOR_STRINGS } from './strings.js';
import { onInternalDocxContentLeftOut } from './session-bridge.js';
import { loadDocumentControls, provideDocumentControls } from './editor-controls.js';
import { fileActionsConverter, zoomConverter } from './editor-chrome.js';
import { isSignalAborted, listenAbortSignal } from '../shared/realm-brands.js';
import type { DocxChartModel } from './chart-model.js';
import type { DocxRefusalCode, DocxResult, DocxRevision } from './types.js';

interface Template { strings: readonly string[]; values: readonly unknown[] }

function templateValues(template: Template, match: (staticChunk: string) => boolean): unknown[] {
  const found: unknown[] = [];
  for (let index = 0; index < template.values.length; index++) {
    if (match(template.strings[index]!)) found.push(template.values[index]);
  }
  return found;
}

function liveValue(binding: unknown): unknown {
  assert.ok(binding && typeof binding === 'object' && '_$litDirective$' in binding, 'expected a Lit directive binding');
  const values = (binding as { values?: readonly unknown[] }).values;
  assert.ok(Array.isArray(values) && values.length === 1);
  return values[0];
}

function resolveEnglish(key: string, _fallback?: string, values?: Record<string, string | number>): string {
  const entry = (DOCX_EDITOR_STRINGS as Record<string, string | Readonly<Record<string, string>>>)[key];
  let template: string;
  if (typeof entry === 'string') template = entry;
  else if (entry) {
    const count = Number(values?.['pluralCount'] ?? values?.['count'] ?? 0);
    template = (count === 1 ? entry['one'] : entry['other']) ?? entry['other'] ?? key;
  } else template = key;
  return template.replace(/\{(\w+)\}/gu, (token, name: string) =>
    values && Object.hasOwn(values, name) ? String(values[name]) : token);
}

test('moveImageDrag clamps zero and negative proportional drags to 1 pt without NaN or 1440 pt explosion', () => {
  const start = { left: 10, top: 20, width: 100, height: 50 };
  const image = { widthPoints: 100, heightPoints: 50 };
  const intent = { image, valid: () => true, release: () => {} };
  const drag = { pointerId: 1, handle: 'se', x: 200, y: 200, start, intent };
  const { i } = editor({ imageDrag: drag, session: session() });
  const move = (dx: number, dy: number, handle = 'se', shiftKey = false) => {
    drag.handle = handle;
    (i.overlays as unknown as { moveImageDrag(event: PointerEvent): void }).moveImageDrag({
      pointerId: 1, clientX: 200 + dx, clientY: 200 + dy, shiftKey, preventDefault() {},
    } as unknown as PointerEvent);
    return i.overlays.imagePreview as { width: number; height: number; widthPoints: number; heightPoints: number };
  };

  const atZero = move(-100, -50);
  assert.equal(Number.isFinite(atZero.widthPoints), true, 'zero drag widthPoints must be finite');
  assert.equal(Number.isFinite(atZero.heightPoints), true, 'zero drag heightPoints must be finite');
  assert.equal(atZero.heightPoints, 1, 'shorter axis clamps to 1 pt floor');
  assert.equal(atZero.widthPoints, 2, 'longer axis preserves 2:1 aspect ratio at minimum');

  const pastZero = move(-110, -60);
  assert.equal(Number.isFinite(pastZero.widthPoints), true);
  assert.equal(pastZero.heightPoints, 1, 'negative drag clamps to 1 pt instead of exploding to 1440 pt');
  assert.equal(pastZero.widthPoints, 2, 'negative drag preserves aspect ratio');

  const edgeShiftPastZero = move(-150, 0, 'e', true);
  assert.equal(edgeShiftPastZero.heightPoints, 1);
  assert.equal(edgeShiftPastZero.widthPoints, 2);

  // An extreme aspect ratio (> 1440:1) has disjoint proportional bounds and clamps each axis independently.
  const extremeStart = { left: 10, top: 20, width: 1500, height: 1 };
  const extremeDrag = {
    pointerId: 2, handle: 'se', x: 200, y: 200, start: extremeStart,
    intent: { image: { widthPoints: 1500, heightPoints: 1 }, valid: () => true, release: () => {} },
  };
  const { i: extremeEditor } = editor({ imageDrag: extremeDrag, session: session() });
  (extremeEditor.overlays as unknown as { moveImageDrag(event: PointerEvent): void }).moveImageDrag({
    pointerId: 2, clientX: 300, clientY: 200, shiftKey: false, preventDefault() {},
  } as unknown as PointerEvent);
  const clamped = extremeEditor.overlays.imagePreview as { widthPoints: number; heightPoints: number };
  assert.equal(clamped.widthPoints, 1440);
  assert.equal(clamped.heightPoints, 1.07);
});

test('syncCharts observes document container and viewport alongside surface on ResizeObserver', async () => {
  const chart: DocxChartModel = {
    type: 'bar', stacked: false, title: 'Q1', labels: ['A'], series: [{ label: 'S1', data: [1] }],
  };
  const { session: liveSession, engine } = await opened();
  engine.charts = () => [{ drawingId: 'd1', model: chart }];
  const observed: unknown[] = [];
  let disconnects = 0;
  class FakeResizeObserver {
    observe(target: unknown) { observed.push(target); }
    disconnect() { disconnects++; }
  }
  const rect = { left: 0, top: 0, width: 400, height: 300 };
  const documentPart = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0 };
  const viewport = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, clientWidth: 400, clientHeight: 300 };
  const surface = { tag: 'surface' };
  const drawing = { getAttribute: () => 'd1', getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 80 }) };
  const { i } = editor({
    session: liveSession,
    currentSnapshot: liveSession.snapshot(),
    mount: {
      querySelector: (selector: string) => selector === '[data-lr-docx-surface]' ? surface
        : selector === '[data-lr-docx-viewport]' ? viewport : null,
      querySelectorAll: (selector: string) => selector === '[data-drawing-node-id]' ? [drawing] : [],
    },
    renderRoot: {
      querySelector: (selector: string) => selector === '[part="document"]' ? documentPart : null,
      querySelectorAll: () => [],
    },
  });
  Object.defineProperty(i, 'ownerDocument', { value: { defaultView: { ResizeObserver: FakeResizeObserver } }, configurable: true });
  (globalThis as Record<string, unknown>)['customElements'] ??= { get: () => class {} };

  (i.overlays as unknown as { syncCharts(): void }).syncCharts();
  assert.equal(observed.includes(surface), true, 'observes surface');
  assert.equal(observed.includes(documentPart), true, 'observes [part="document"] so container resizes update chart clip');
  assert.equal(observed.includes(viewport), true, 'observes [data-lr-docx-viewport]');
  assert.equal(disconnects, 0);
  liveSession.destroy();
});

test('EditorFormatting binds live() on style, font-family and font-size without per-render array allocation', () => {
  const { i, stub } = editor({
    currentSnapshot: {
      status: 'ready', readOnly: false, composing: false, activity: null,
      formatting: { paragraphStyleId: 'Normal', fontFamily: null, fontSizePoints: 12, alignment: 'left', color: null, bulletList: false, numberedList: false },
      commands: {
        bold: { enabled: true }, italic: { enabled: true }, underline: { enabled: true },
        strikethrough: { enabled: true }, superscript: { enabled: true }, subscript: { enabled: true },
        undo: { enabled: false }, redo: { enabled: false },
      },
    },
  });
  stub('localize', resolveEnglish);
  stub('can', () => ({ enabled: true }));
  const render = () => (i.formatting as { renderEditingTools(): Template }).renderEditingTools();
  const first = render();
  const second = render();
  const firstBound = templateValues(first, chunk => chunk.trimEnd().endsWith('.value='));
  const secondBound = templateValues(second, chunk => chunk.trimEnd().endsWith('.value='));
  // First three `.value=` bindings in renderEditingTools are paragraph-style, font-family, font-size.
  assert.equal(liveValue(firstBound[0]), 'Normal', 'paragraph-style uses live()');
  assert.equal(liveValue(firstBound[1]), '', 'font-family uses live(\'\') instead of allocating []');
  assert.equal(liveValue(firstBound[2]), '12', 'font-size uses live()');
  assert.equal(liveValue(secondBound[1]), liveValue(firstBound[1]), 'null fontFamily keeps identical primitive across renders');
});

test('the editor says when pasted content was left out and when a picker does not list everything', async () => {
  const { f, session: live } = await opened();
  let reports = 0;
  onInternalDocxContentLeftOut(live, () => { reports++; });
  f.emit('content-left-out');
  assert.equal(reports, 1);

  const { i, stub } = editor({ editError: 'content-left-out' });
  stub('localize', (key: string, _fallback?: string, values?: Record<string, string | number>) => `[${key} ${values?.['count'] ?? ''}]`);
  stub('can', () => ({ enabled: true }));
  assert.equal(JSON.stringify((i.render() as Template).values).includes('[richTextEditorContentFiltered ]'), true);

  const formatting = i.formatting as unknown as { loadParagraphStyles(): void; loadFontFamilies(): void; renderEditingTools(): Template };
  const notes = (truncated: boolean): number => {
    stub('paragraphStyles', () => ({ ok: true, value: { items: [{ id: 'a', label: 'A' }], truncated } }));
    stub('fontFamilies', () => ({ ok: true, value: { items: ['Serif', 'Mono'], truncated } }));
    formatting.loadParagraphStyles();
    formatting.loadFontFamilies();
    const text = JSON.stringify(formatting.renderEditingTools().values);
    return ['[treeLimit 1]', '[treeLimit 2]'].filter(note => text.includes(note)).length;
  };
  assert.deepEqual([notes(true), notes(false)], [2, 0]);
});

test('EditorFormatting does not leak pickerFocusReturn across closed popovers or steal moved focus', async () => {
  let resolveEdit!: (applied: boolean) => void;
  let popoverOpen = true;
  let hides = 0;
  let focused = 0;
  let cancelReturn!: () => void;
  const owner = session();
  const { i, stub } = editor({ session: owner, sourceReadSequence: 1, renderRoot: { querySelector: () => null } });
  stub('focusEditor', () => { focused++; });
  stub('releaseToolbarSelection', () => {});
  stub('findEditorPopover', () => ({ open: popoverOpen, hide: async () => { hides++; popoverOpen = false; } }));
  const formatting = i.formatting as unknown as {
    pickerFocusReturn: boolean;
    actions: { runEdit(): Promise<boolean> };
    settlePopoverEdit(edit: unknown, close: string | null): Promise<void>;
    onPickerClosed(): void;
  };
  formatting.actions = { runEdit: () => new Promise<boolean>(done => { resolveEdit = done; }) };

  // Popover closes while runEdit is pending -> settlePopoverEdit must NOT leak pickerFocusReturn or call hide().
  const pending = formatting.settlePopoverEdit({ type: 'text-color', color: '#FF0000' }, 'text-color-popover');
  popoverOpen = false;
  resolveEdit(true);
  await pending;
  assert.equal(hides, 0, 'closed popover is not hidden again');
  assert.equal(formatting.pickerFocusReturn, false, 'pickerFocusReturn does not leak after closed popover');

  // Guarded onPickerClosed: if user focus moved before the microtask runs, focusEditor() must NOT fire.
  let focusCancelled = false;
  stub('trackFocusReturn', () => {
    const tracker = { get cancelled() { return focusCancelled; }, cancel() { focusCancelled = true; } };
    cancelReturn = () => { focusCancelled = true; };
    return tracker;
  });
  formatting.pickerFocusReturn = true;
  formatting.onPickerClosed();
  cancelReturn();
  await flush();
  assert.equal(focused, 0, 'cancelled focus return must not steal focus');

  // When session changes before microtask runs, focusEditor() must NOT fire either.
  focusCancelled = false;
  formatting.pickerFocusReturn = true;
  formatting.onPickerClosed();
  i.session = session();
  await flush();
  assert.equal(focused, 0, 'stale session must not steal focus');
});

test('table formatting and image replacement never reuse leases revoked by sibling controls', async () => {
  const { session: liveSession, engine, f } = await opened();
  engine.inspect = () => ({
    selection: 'caret', composing: false,
    formatting: { paragraphStyleId: null, alignment: null, fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false },
    table: { rows: 2, columns: 2, rowIndex: 0, columnIndex: 0 },
    image: { widthPoints: 100, heightPoints: 50 },
    imageReady: true,
  });
  f.emit('state');
  const { i, stub } = editor({ session: liveSession, currentSnapshot: liveSession.snapshot(), renderRoot: { querySelector: () => null } });
  stub('canReplaceImage', () => ({ enabled: true }));
  const tables = i.tables as unknown as {
    formattingIntent: { valid(s: unknown): boolean } | null;
    prepareFormatting(): void;
    prepareInsertIntent(): void;
  };
  tables.prepareFormatting();
  const firstTableIntent = tables.formattingIntent;
  assert.ok(firstTableIntent, 'formatting intent captured');
  // Sibling table button focuses and retains selection, revoking the prior session lease.
  tables.prepareInsertIntent();
  assert.equal(firstTableIntent.valid(liveSession), false, 'revoked lease must no longer read as valid');
  tables.prepareFormatting();
  assert.notEqual(tables.formattingIntent, firstTableIntent, 'prepareFormatting reacquires a fresh live lease');
  assert.equal(tables.formattingIntent?.valid(liveSession), true);

  // Same check for image replacement + status preservation on focus + focus recovery on cancel.
  const images = i.images as unknown as {
    imageReplacementIntent: { lease: unknown } | null;
    replacementPhase: string;
    replacementError: DocxRefusalCode | null;
    prepareImageReplacement(): void;
    prepareImageIntent(): void;
    cancelImageReplacement(): void;
  };
  images.prepareImageReplacement();
  const firstReplaceLease = images.imageReplacementIntent?.lease;
  assert.ok(firstReplaceLease);
  images.prepareImageIntent();
  assert.equal(i.tools['intentValid'] && (i.tools as unknown as { intentValid(v: unknown): boolean }).intentValid(images.imageReplacementIntent), false);
  images.prepareImageReplacement();
  assert.notEqual(images.imageReplacementIntent?.lease, firstReplaceLease, 'prepareImageReplacement acquires a fresh live lease');

  // Focusing image-replace-trigger after done/error must preserve replacement status.
  images.imageReplacementIntent = null;
  images.replacementPhase = 'done';
  images.replacementError = null;
  images.prepareImageReplacement();
  assert.equal(images.replacementPhase, 'done', 'focusing trigger must not wipe completed status');
  images.imageReplacementIntent = null;
  images.replacementPhase = 'error';
  images.replacementError = 'unsupported';
  images.prepareImageReplacement();
  assert.equal(images.replacementPhase, 'error', 'focusing trigger must not wipe error status');
  assert.equal(images.replacementError, 'unsupported');

  // Cancelling file picker calls recoverLostFocus.
  let recovered = 0;
  stub('recoverLostFocus', () => { recovered++; });
  images.cancelImageReplacement();
  assert.equal(recovered, 1, 'picker cancel recovers lost focus');
  liveSession.destroy();
});

test('EditorDocumentPanels clears spent reviewIntent.lease after refused add-comment', async () => {
  let released = 0;
  const lease = { release() { released++; } };
  const revision: DocxRevision = { documentId: 'doc', value: 1 };
  const owner = session({
    snapshot: () => ({ status: 'ready', revision, selection: { kind: 'text', version: 2 }, composing: false, readOnly: false, activity: null }),
  });
  const { i, stub } = editor({
    session: owner,
    currentSnapshot: { status: 'ready', revision, selection: { kind: 'text', version: 2 }, composing: false, readOnly: false, activity: null },
  });
  stub('can', () => ({ enabled: true }));
  stub('localize', resolveEnglish);
  stub('execute', async (): Promise<DocxResult<DocxRevision>> => refusal('unsupported'));
  stub('reportEditRefusal', () => {});
  const panels = i.panels as unknown as {
    documentPanel: string | null;
    reviewReport: object | null;
    reviewAuthor: string;
    reviewText: string;
    reviewHadTextSelection: boolean;
    reviewIntent: { session: unknown; revision: DocxRevision; selectionVersion: number; lease: unknown } | null;
    reviewActionAvailable(action: unknown): boolean;
    runReviewAction(action: unknown): Promise<void>;
    renderReviewPanel(): Template;
  };
  panels.documentPanel = 'review';
  panels.reviewReport = { revision, items: [], truncated: false, hasUnsupported: false, trackingSupported: true, enabled: false, author: null };
  panels.reviewAuthor = 'Ada';
  panels.reviewText = 'Check this';
  panels.reviewHadTextSelection = true;
  panels.reviewIntent = { session: owner, revision, selectionVersion: 2, lease };

  const addAction = { type: 'add-comment', author: 'Ada', text: 'Check this' };
  assert.equal(panels.reviewActionAvailable(addAction), true);
  await panels.runReviewAction(addAction);
  assert.equal(released, 1, 'consumed lease is released');
  assert.equal(panels.reviewIntent?.lease, null, 'spent lease is cleared even when revision/selection did not advance');
  assert.equal(panels.reviewActionAvailable(addAction), false, 'submit disables immediately after spent lease');
  const rendered = panels.renderReviewPanel();
  const texts = JSON.stringify(rendered.values);
  assert.equal(texts.includes(DOCX_EDITOR_STRINGS.docxEditorReviewStale), true, 'stale-selection guidance renders');
});

test('a review action clears a comment draft only when it submitted exactly that text', async () => {
  const revision: DocxRevision = { documentId: 'doc', value: 1 };
  const snapshot = { status: 'ready', revision, selection: { kind: 'text', version: 2 }, composing: false, readOnly: false, activity: null };
  const run = async (action: Record<string, unknown>, typed = 'Check this') => {
    const owner = session({ snapshot: () => snapshot });
    const { i, stub } = editor({ session: owner, currentSnapshot: snapshot });
    const panels = i.panels as unknown as Record<string, unknown> & { runReviewAction(action: unknown): Promise<void> };
    stub('can', () => ({ enabled: true }));
    stub('localize', resolveEnglish);
    stub('execute', async (): Promise<DocxResult<DocxRevision>> => { panels['reviewText'] = typed; return { ok: true, value: revision }; });
    Object.assign(panels, { documentPanel: 'review', reviewAuthor: 'Ada', reviewText: 'Check this',
      reviewReport: { revision, items: [], truncated: false, hasUnsupported: false, trackingSupported: true, enabled: false, author: null },
      reviewIntent: { session: owner, revision, selectionVersion: 2, lease: { release() {} } } });
    await panels.runReviewAction(action);
    return panels['reviewText'];
  };
  const comment = { author: 'Ada', text: 'Check this' };
  assert.equal(await run({ type: 'track-changes', enabled: true, author: 'Ada' }), 'Check this');
  assert.equal(await run({ type: 'review-decision', id: 'r1', decision: 'accept' }), 'Check this');
  assert.equal(await run({ type: 'add-comment', ...comment }), '');
  assert.equal(await run({ type: 'reply-comment', id: 'r1', ...comment }), '');
  assert.equal(await run({ type: 'add-comment', ...comment }, 'Check this too'), 'Check this too');
});

test('table context pluralizes 1x1 dimensions and avoids <bdi> sentence concatenation', () => {
  const make = (rows: number, columns: number, rowIndex: number | null, columnIndex: number | null) => {
    const { i, stub } = editor({
      currentSnapshot: {
        status: 'ready', readOnly: false, composing: false, activity: null,
        table: { rows, columns, rowIndex, columnIndex },
      },
    });
    stub('localize', resolveEnglish);
    stub('can', () => ({ enabled: true }));
    return (i.tables as { render(): Template }).render();
  };
  const oneByOne = make(1, 1, 0, 0);
  const serialized = JSON.stringify(oneByOne);
  assert.equal(serialized.includes('<bdi>'), false, 'no <bdi> sentence concatenation in table-context');
  assert.equal(serialized.includes('1 row, 1 column. Row 1, column 1.'), true, `expected singular 1x1 text, got ${serialized}`);

  const threeByTwo = make(3, 2, 1, 0);
  assert.equal(JSON.stringify(threeByTwo).includes('3 rows, 2 columns. Row 2, column 1.'), true);
});

test('runImageEdit and runTableEdit return focus to the editor after successful toolbar actions', async () => {
  const imageCalls: string[] = [];
  const imageOwner = session();
  const imageIntent = {
    execute: async (): Promise<DocxResult<DocxRevision>> => ({ ok: true, value: { documentId: 'doc', value: 2 } }),
    release: () => { imageCalls.push('release'); },
  };
  const { i: imageEditor, stub: stubImage } = editor({
    session: imageOwner, sourceReadSequence: 3, imageDialogGeneration: 1, imageIntent, editError: 'stale-selection',
  });
  stubImage('syncSession', () => { imageCalls.push('sync'); });
  stubImage('focusEditor', () => { imageCalls.push('focus'); });
  await imageEditor.images.runImageEdit({ type: 'delete-image' }, false);
  assert.deepEqual(imageCalls, ['sync', 'focus', 'release']);
  assert.equal(imageEditor.editError, null);
  assert.equal(imageEditor.images.imageIntent, null);

  const tableCalls: string[] = [];
  const tableOwner = session();
  const tableIntent = {
    execute: async (): Promise<DocxResult<DocxRevision>> => ({ ok: true, value: { documentId: 'doc', value: 2 } }),
    release: () => { tableCalls.push('release'); },
  };
  const { i: tableEditor, stub: stubTable } = editor({
    session: tableOwner, sourceReadSequence: 4, editError: 'stale-selection',
  });
  const tables = tableEditor.tables as unknown as {
    insertIntent: unknown;
    runTableEdit(action: unknown, fromDialog?: boolean): Promise<void>;
  };
  tables.insertIntent = tableIntent;
  stubTable('syncSession', () => { tableCalls.push('sync'); });
  stubTable('focusEditor', () => { tableCalls.push('focus'); });
  await tables.runTableEdit({ type: 'insert-table-row', where: 'below' }, false);
  assert.deepEqual(tableCalls, ['sync', 'focus', 'release']);
  assert.equal(tableEditor.editError, null);
  assert.equal(tables.insertIntent, null);
});

test('readReplacementFile reports refusal and recovers focus when replaceImage refuses', async () => {
  const png = pngFile();
  const buffer = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength);
  let released = 0;
  let recovered = 0;
  const reported: DocxRefusalCode[] = [];
  const revision: DocxRevision = { documentId: 'doc', value: 1 };
  const owner = session({
    snapshot: () => ({ status: 'ready', revision, selection: { kind: 'image', version: 4 }, image: { widthPoints: 100, heightPoints: 50 } }),
  });
  const intent = { session: owner, revision, selectionVersion: 4, lease: { release: () => { released++; } } };
  const { i, stub } = editor({ session: owner, imageReplacementIntent: intent });
  const images = i.images as unknown as {
    replacementPhase: string;
    replacementError: DocxRefusalCode | null;
    readReplacementFile(event: Event): Promise<void>;
  };
  images.replacementPhase = 'reading';
  stub('intentValid', () => true);
  stub('replaceImage', async (): Promise<DocxResult<DocxRevision>> => refusal('stale-revision'));
  stub('reportEditRefusal', (code: DocxRefusalCode) => { reported.push(code); });
  stub('recoverLostFocus', () => { recovered++; });
  const input = { value: 'replacement.png', files: { item: () => ({ size: png.byteLength, arrayBuffer: async () => buffer }) } };
  await images.readReplacementFile({ currentTarget: input } as unknown as Event);
  assert.equal(released, 1);
  assert.equal(i.images.imageReplacementIntent, null);
  assert.equal(images.replacementPhase, 'error');
  assert.equal(images.replacementError, 'stale-revision');
  assert.deepEqual(reported, ['stale-revision']);
  assert.equal(recovered, 1);
});

test('EditorOverlays skips scroll frames without overlays and reuses measured chart chrome at unchanged widths', async () => {
  const chart: DocxChartModel = {
    type: 'bar', stacked: false, title: 'Q1', labels: ['A'], series: [{ label: 'S1', data: [1] }],
  };
  const { session: liveSession, engine } = await opened();
  let charts: { drawingId: string; model: DocxChartModel }[] = [];
  engine.charts = () => charts;
  let scheduled = 0;
  let titleMeasures = 0;
  let drawingTop = 10;
  const rect = { left: 0, top: 0, width: 400, height: 300 };
  const documentPart = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0 };
  const viewport = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, clientWidth: 400, clientHeight: 300 };
  const surface = { tag: 'surface' };
  const drawing = { getAttribute: () => 'd1', getBoundingClientRect: () => ({ left: 10, top: drawingTop, width: 100, height: 80 }) };
  const chartHost = {
    getAttribute: () => 'd1',
    querySelector: (selector: string) => selector === '.chart-title'
      ? { getBoundingClientRect: () => { titleMeasures++; return { height: 22 }; } } : null,
  };
  const { i } = editor({
    session: liveSession,
    currentSnapshot: liveSession.snapshot(),
    mount: {
      querySelector: (selector: string) => selector === '[data-lr-docx-surface]' ? surface
        : selector === '[data-lr-docx-viewport]' ? viewport : null,
      querySelectorAll: (selector: string) => selector === '[data-drawing-node-id]' ? [drawing] : [],
    },
    renderRoot: {
      querySelector: (selector: string) => selector === '[part="document"]' ? documentPart : null,
      querySelectorAll: (selector: string) => selector === '[part="chart"][data-drawing-id]' ? [chartHost] : [],
    },
  });
  Object.defineProperty(i, 'ownerDocument', {
    value: { defaultView: { requestAnimationFrame: () => ++scheduled, cancelAnimationFrame: () => {} } },
    configurable: true,
  });
  (globalThis as Record<string, unknown>)['customElements'] ??= { get: () => class {} };

  const overlays = i.overlays as unknown as { onScroll(): void; syncCharts(): void };
  overlays.onScroll();
  assert.equal(scheduled, 0, 'scrolling a plain document schedules no overlay animation frame');

  charts = [{ drawingId: 'd1', model: chart }];
  overlays.onScroll();
  assert.equal(scheduled, 1, 'scrolling a document with charts schedules an overlay frame');

  overlays.syncCharts();
  assert.equal(titleMeasures, 1, 'initial chart sync measures title chrome once');
  drawingTop = 45;
  overlays.syncCharts();
  assert.equal(titleMeasures, 1, 'scroll reposition at unchanged width reuses cached chrome without re-measuring');
  liveSession.destroy();
});

test('EditorTables re-captures formatting intent on non-stale refusal and renders a cancel button with focus recovery', async () => {
  const { session: liveSession, engine, f } = await opened();
  engine.inspect = () => ({
    selection: 'caret', composing: false,
    formatting: { paragraphStyleId: null, alignment: null, fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false },
    table: { rows: 3, columns: 3, rowIndex: 0, columnIndex: 0 },
    image: null, imageReady: false,
  });
  f.emit('state');
  const refusals: DocxRefusalCode[] = [];
  let recovered = 0;
  const { i, stub } = editor({
    session: liveSession,
    currentSnapshot: liveSession.snapshot(),
    renderRoot: { querySelector: () => null },
  });
  stub('localize', resolveEnglish);
  stub('can', () => ({ enabled: true }));
  stub('reportEditRefusal', (code: DocxRefusalCode) => { refusals.push(code); });
  stub('recoverLostFocus', () => { recovered++; });
  const tables = i.tables as unknown as {
    formattingOpen: boolean;
    formattingIntent: { valid(s: unknown): boolean; execute(s: unknown, a: unknown): Promise<DocxResult<DocxRevision>> } | null;
    prepareFormatting(): void;
    runFormatting(action: unknown): Promise<void>;
    render(): Template;
  };
  tables.formattingOpen = true;
  tables.formattingIntent = {
    valid: () => true,
    execute: async () => refusal('unsupported'),
  };
  await tables.runFormatting({ type: 'table-width', widthPoints: 30 });
  assert.deepEqual(refusals, ['unsupported']);
  assert.equal(recovered, 1, 'focus recovery runs on refusal');
  assert.equal(tables.formattingIntent?.valid(liveSession), true, 'fresh intent is re-captured so open dialog stays interactive');
  assert.equal(JSON.stringify(tables.render()).includes('table-format-cancel'), true, 'explicit cancel button renders in formatting dialog');
  liveSession.destroy();
});

test('EditorDocumentPanels recovers focus after review actions and isolates review authors with bidi controls', async () => {
  const revision: DocxRevision = { documentId: 'doc', value: 1 };
  const owner = session({
    snapshot: () => ({ status: 'ready', revision, selection: { kind: 'caret', version: 1 }, composing: false, readOnly: false, activity: null }),
  });
  const recoveredSelectors: (readonly string[])[] = [];
  const { i, stub } = editor({
    session: owner,
    currentSnapshot: { status: 'ready', revision, selection: { kind: 'caret', version: 1 }, composing: false, readOnly: false, activity: null },
  });
  stub('can', () => ({ enabled: true }));
  stub('localize', resolveEnglish);
  stub('execute', async (): Promise<DocxResult<DocxRevision>> => ({ ok: true, value: { documentId: 'doc', value: 2 } }));
  stub('recoverLostFocus', (selectors: readonly string[]) => { recoveredSelectors.push(selectors); });
  const panels = i.panels as unknown as {
    documentPanel: string | null;
    reviewReport: unknown;
    reviewReplyId: string | null;
    runReviewAction(action: unknown): Promise<void>;
    renderReviewPanel(): Template;
  };
  panels.documentPanel = 'review';
  panels.reviewReplyId = 'c1';
  panels.reviewReport = {
    revision,
    items: [{ id: 'c1', kind: 'comment', text: 'Note', author: 'אדם', readOnly: false, orphaned: false, navigable: true }],
    truncated: false, hasUnsupported: false, trackingSupported: true, enabled: true, author: 'אדם',
  };

  const rendered = JSON.stringify(panels.renderReviewPanel());
  assert.equal(rendered.includes('\u2068אדם\u2069'), true, 'tracking and reply authors use FSI/PDI bidi isolation');

  await panels.runReviewAction({ type: 'review-decision', id: 'c1', decision: 'delete' });
  assert.equal(recoveredSelectors.length, 1, 'review action triggers focus recovery');
  assert.match(recoveredSelectors[0]![0]!, /review-decision/u);
});

test('disposeSession disconnects EditorOverlays, startImageDrag releases lease on setPointerCapture throw, and chartControlSession clears on disconnect', async () => {
  const { session: liveSession } = await opened();
  let disconnects = 0;
  let cancelledFrames = 0;
  const { i, stub } = editor({
    session: liveSession,
    imageFrameRequest: 9,
    chartLayer: { clip: { left: 0, top: 0, width: 10, height: 10 }, charts: [] },
    imageClip: { left: 0, top: 0, width: 10, height: 10, frame: { left: 0, top: 0, width: 10, height: 10 } },
  } as never);
  Object.defineProperty(i, 'ownerDocument', {
    value: { defaultView: { cancelAnimationFrame: () => { cancelledFrames++; } } },
    configurable: true,
  });
  const overlays = i.overlays as unknown as {
    imageFrameObserver: { disconnect(): void } | null;
    surfaceObserver: { disconnect(): void } | null;
    chartControlSession: unknown;
    imageDrag: unknown;
    startImageDrag(event: PointerEvent, handle: 'se'): void;
  };
  overlays.imageFrameObserver = { disconnect() { disconnects++; } };
  overlays.surfaceObserver = { disconnect() { disconnects++; } };
  overlays.chartControlSession = liveSession;
  stub('clearEditingDrafts', () => {});

  (i['disposeSession'] as () => void)();
  assert.equal(disconnects, 2, 'disposeSession disconnects both ResizeObservers');
  assert.equal(cancelledFrames, 1, 'disposeSession cancels pending animation frame');
  assert.equal(overlays.chartControlSession, null, 'disconnect releases retained session reference');
  assert.equal(i.overlays.chartLayer, null);

  // startImageDrag releases selection lease if setPointerCapture throws.
  let released = 0;
  const dragSession = session({
    snapshot: () => ({
      status: 'ready', readOnly: false, composing: false, activity: null,
      revision: { documentId: 'd', value: 1 }, selection: { kind: 'other', version: 1 },
      image: { widthPoints: 100, heightPoints: 50 },
    }),
    retainSelection: () => ({ ok: true, value: { release() { released++; } } }),
  });
  const dragHost = editor({
    session: dragSession,
    currentSnapshot: dragSession.snapshot(),
    imageClip: { left: 0, top: 0, width: 100, height: 50, frame: { left: 0, top: 0, width: 100, height: 50 } },
  } as never);
  dragHost.stub('can', () => ({ enabled: true }));
  const dragOverlays = dragHost.i.overlays as unknown as {
    imageDrag: unknown;
    startImageDrag(event: PointerEvent, handle: 'se'): void;
  };
  dragOverlays.startImageDrag({
    button: 0, isPrimary: true, pointerId: 7, clientX: 50, clientY: 50,
    preventDefault() {}, stopPropagation() {},
    currentTarget: { setPointerCapture() { throw new Error('NotFoundError'); } },
  } as unknown as PointerEvent, 'se');
  assert.equal(released, 1, 'selection lease released when setPointerCapture throws');
  assert.equal(dragOverlays.imageDrag, null, 'no active drag left behind');
});

test('EditorOverlays clears chartControlSession after a failed lite-chart chunk load so a later sync can retry', async () => {
  const { provideDocumentControls } = await import('./editor-controls.js');
  const chart: DocxChartModel = {
    type: 'bar', stacked: false, title: 'Q1', labels: ['A'], series: [{ label: 'S1', data: [1] }],
  };
  const { session: liveSession, engine } = await opened();
  engine.charts = () => [{ drawingId: 'd1', model: chart }];
  const savedCustomElements = Object.getOwnPropertyDescriptor(globalThis, 'customElements');
  Object.defineProperty(globalThis, 'customElements', { configurable: true, value: { get: () => undefined } });
  let attempts = 0;
  provideDocumentControls({
    'lite-chart': async () => {
      attempts++;
      if (attempts === 1) throw new Error('transient network error');
    },
  });
  try {
    const rect = { left: 0, top: 0, width: 400, height: 300 };
    const documentPart = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0 };
    const viewport = { getBoundingClientRect: () => rect, clientLeft: 0, clientTop: 0, clientWidth: 400, clientHeight: 300 };
    const drawing = { getAttribute: () => 'd1', getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 80 }) };
    const { i } = editor({
      session: liveSession,
      currentSnapshot: liveSession.snapshot(),
      mount: {
        querySelector: (selector: string) => selector === '[data-lr-docx-viewport]' ? viewport : null,
        querySelectorAll: (selector: string) => selector === '[data-drawing-node-id]' ? [drawing] : [],
      },
      renderRoot: {
        querySelector: (selector: string) => selector === '[part="document"]' ? documentPart : null,
        querySelectorAll: () => [],
      },
    });
    const overlays = i.overlays as unknown as { chartControlSession: unknown; syncCharts(): void };
    overlays.syncCharts();
    await flush();
    assert.equal(attempts, 1);
    assert.equal(overlays.chartControlSession, null, 'failed chart load clears chartControlSession for retry');
    overlays.syncCharts();
    await flush();
    assert.equal(attempts, 2, 'subsequent sync retries lite-chart load');
  } finally {
    provideDocumentControls({ 'lite-chart': async () => {} });
    if (savedCustomElements) Object.defineProperty(globalThis, 'customElements', savedCustomElements);
    else delete (globalThis as Record<string, unknown>)['customElements'];
    liveSession.destroy();
  }
});

test('EditorTables closeFormatting(false) returns focus to table-format-trigger and EditorCommands openCommands releases rejected initial intents', async () => {
  let triggerFocused = 0;
  const trigger = { focus() { triggerFocused++; } };
  const owner = session({
    snapshot: () => ({ status: 'ready', revision: { documentId: 'doc', value: 1 }, selection: { kind: 'caret', version: 1 }, composing: false, activity: null, readOnly: false }),
  });
  const { i, stub } = editor({
    session: owner,
    currentSnapshot: owner.snapshot(),
    renderRoot: { querySelector: (sel: string) => (sel === '[part="table-format-trigger"]' ? trigger : null) },
  });
  stub('findEditorPopover', () => ({ open: false, hide: async () => {} }));
  stub('trackFocusReturn', () => ({ cancelled: false, cancel() {} }));
  (i.tables as unknown as { formattingOpen: boolean; closeFormatting(returnToEditor: boolean): void }).formattingOpen = true;
  (i.tables as unknown as { closeFormatting(returnToEditor: boolean): void }).closeFormatting(false);
  await flush();
  assert.equal(triggerFocused, 1, 'closing table formatting without returning to editor focuses the trigger');

  // EditorCommands.openCommands releases initialIntent.lease when blocked or when intent.session mismatches.
  let released = 0;
  const lease = { release() { released++; } };
  i.commands.commandsOpen = true;
  (i.commands as unknown as { openCommands(intent?: unknown): void }).openCommands({ session: owner, revision: null, selectionVersion: 1, lease });
  assert.equal(released, 1, 'blocked openCommands releases initialIntent lease');

  i.commands.commandsOpen = false;
  (i.commands as unknown as { openCommands(intent?: unknown): void }).openCommands({ session: session(), revision: null, selectionVersion: 1, lease });
  assert.equal(released, 2, 'mismatched session initialIntent releases lease');
});

test('LyraDocxEditor load handles detached bytes, chunk load failure, aborted session open, and host event forwarders', async () => {
  const { i, stub } = editor({
    mount: { tag: 'mount', replaceChildren() {} },
    renderRoot: { querySelector: () => null, querySelectorAll: () => [] },
    currentSnapshot: null,
  });
  const reported: DocxRefusalCode[] = [];
  stub('reportError', (code: DocxRefusalCode) => { reported.push(code); });

  // Detached ArrayBuffer causes new Uint8Array(source.bytes) to throw -> invalid-option.
  const detachedBuffer = new ArrayBuffer(16);
  const detachedBytes = new Uint8Array(detachedBuffer);
  structuredClone(detachedBuffer, { transfer: [detachedBuffer] });
  const load = (i as unknown as { load(source: unknown, name: string, signal?: AbortSignal, confirmed?: boolean): Promise<DocxResult<DocxRevision>> }).load.bind(i);
  const badCopy = await load({ kind: 'docx', bytes: detachedBytes }, 'bad.docx', undefined, true);
  assert.deepEqual(badCopy, refusal('invalid-option'));

  // ensureToolbar rejection during load reports open-failed and clears openInProgress.
  const controllers = i['controllers'] as unknown as { ensureToolbar(): Promise<void> };
  const originalEnsure = controllers.ensureToolbar.bind(controllers);
  controllers.ensureToolbar = () => Promise.reject(new Error('chunk failure'));
  const failedLoad = await load({ kind: 'blank' }, 'blank.docx', undefined, true);
  assert.deepEqual(failedLoad, refusal('open-failed'));
  assert.equal(i.openInProgress, false);
  assert.deepEqual(reported, ['open-failed']);
  controllers.ensureToolbar = originalEnsure;

  // So does a control whose chunk fails, instead of a document with a control that never works.
  let online = false;
  provideDocumentControls({ select: async () => { if (!online) throw new Error('chunk failure'); } });
  assert.deepEqual(await load({ kind: 'blank' }, 'blank.docx', undefined, true), refusal('open-failed'));
  assert.equal(i.openInProgress, false);
  assert.deepEqual(reported.splice(1), ['open-failed']);
  online = true;
  assert.deepEqual(await loadDocumentControls('select'), [true]);

  // An overlay chunk that fails is asked for again by the next change; its rejection is handled.
  const lazy = i['controllers'] as unknown as { overlays: unknown; hasActiveOverlayContent(): boolean; ensureOverlays(): Promise<unknown>; scheduleOverlays(): void; onScroll(): void };
  const { ensureOverlays, overlays } = lazy;
  let asked = 0;
  lazy.overlays = null;
  lazy.hasActiveOverlayContent = () => true;
  lazy.ensureOverlays = () => { asked++; return Promise.reject(new Error('chunk failure')); };
  lazy.scheduleOverlays();
  lazy.onScroll();
  await flush();
  assert.equal(asked, 2);
  lazy.overlays = overlays;
  lazy.ensureOverlays = ensureOverlays;
  delete (lazy as { hasActiveOverlayContent?: unknown }).hasActiveOverlayContent;

  // An aborted signal leaves the document alone; an abort while the editor parts load ends the open and reports no document.
  const changes: unknown[] = [];
  (i as unknown as { emit(name: string, detail?: unknown): void }).emit = (name, detail) => { if (name === 'lr-change') changes.push(detail); };
  const mountNode = {
    ownerDocument: {
      createElement: () => ({ style: { setProperty() {} }, setAttribute() {}, append() {}, remove() {}, addEventListener() {}, removeEventListener() {} }),
      defaultView: null,
    },
    append() {},
    replaceChildren() {},
    isConnected: true,
  };
  i.mount = mountNode;
  const ac = new AbortController();
  ac.abort();
  const abortedOpen = await load({ kind: 'blank' }, 'cancel.docx', ac.signal, true);
  assert.deepEqual([abortedOpen, changes], [refusal('aborted'), []]);
  const during = new AbortController();
  const interrupted = load({ kind: 'blank' }, 'cancel.docx', during.signal, true);
  assert.equal(i.openInProgress, true);
  during.abort();
  assert.deepEqual([await interrupted, changes], [refusal('aborted'), [{ snapshot: null }]]);
  assert.deepEqual([i.openInProgress, i.session, reported], [false, null, ['open-failed']]);

  // Host callbacks: onDocumentPress, onHostScroll, keyboard showFind, and render onSave.
  let docPresses = 0;
  let scrolls = 0;
  let finds = 0;
  let saves = 0;
  (i.images as unknown as { onDocumentPress(): void }).onDocumentPress = () => { docPresses++; };
  (i.overlays as unknown as { onScroll(): void }).onScroll = () => { scrolls++; };
  (i.search as unknown as { showFind(): void }).showFind = () => { finds++; };
  stub('save', async () => { saves++; return refusal('not-ready'); });
  stub('localize', resolveEnglish);
  stub('can', () => ({ enabled: true }));
  (i as unknown as { onDocumentPress(): void }).onDocumentPress();
  (i as unknown as { onHostScroll(): void }).onHostScroll();
  (i['keyboard'] as unknown as { actions: { showFind(): void } }).actions.showFind();
  assert.deepEqual([docPresses, scrolls, finds], [1, 1, 1]);
  const rendered = i.render() as Template;
  const invokeButtons = (tpl: unknown): void => {
    if (!tpl || typeof tpl !== 'object') return;
    if (Array.isArray(tpl)) { for (const entry of tpl) invokeButtons(entry); return; }
    const values = (tpl as { values?: readonly unknown[] }).values;
    const strings = (tpl as { strings?: readonly string[] }).strings;
    if (!Array.isArray(values) || !Array.isArray(strings)) return;
    for (let idx = 0; idx < values.length; idx++) {
      const prefix = strings.slice(0, idx + 1).join('');
      const lastTag = prefix.lastIndexOf('<');
      if (lastTag >= 0 && prefix.slice(lastTag).includes('save-button') && strings[idx]?.includes('@click=') && typeof values[idx] === 'function') {
        (values[idx] as () => void)();
      } else invokeButtons(values[idx]);
    }
  };
  invokeButtons(rendered);
  assert.equal(saves, 1);

  // Exercise attribute converters, EditorImages field-focus/document-press guards, and abort-signal listeners.
  assert.equal(zoomConverter.fromAttribute('fit'), 'fit');
  assert.equal(fileActionsConverter.fromAttribute(null), 'new open save');
  const imageEditor = editor({ currentSnapshot: null });
  const realImages = imageEditor.i.images as unknown as {
    imageDialog: 'resize' | null;
    onImageFieldFocus(event: FocusEvent): void;
    onDocumentPress(): void;
  };
  const popoverUses: unknown[] = [];
  imageEditor.stub('findEditorPopover', ((name: string) => {
    popoverUses.push(name);
    return { hide: async (options: unknown) => { popoverUses.push(options); } };
  }) as never);
  realImages.onDocumentPress();
  realImages.imageDialog = 'resize';
  realImages.onImageFieldFocus({ isTrusted: false, currentTarget: null } as unknown as FocusEvent);
  assert.deepEqual(popoverUses, [], 'a press without a dialog and a scripted focus do nothing');
  realImages.onDocumentPress();
  assert.deepEqual(popoverUses, ['image-resize-popover', { focusTrigger: false }]);
  const sig = new AbortController();
  let abortedHits = 0;
  const unlisten = listenAbortSignal(sig.signal, () => { abortedHits++; });
  assert.equal(isSignalAborted(sig.signal), false);
  unlisten();
  sig.abort();
  assert.equal(isSignalAborted(sig.signal), true);
  assert.equal(abortedHits, 0);
});

test('a second click while an image or table edit runs neither uses the intent again nor replaces it', async () => {
  for (const kind of ['image', 'table'] as const) {
    let finish!: (result: DocxResult<DocxRevision>) => void;
    let runs = 0;
    const calls: string[] = [];
    const intent = {
      valid: () => runs === 0,
      execute: () => { runs += 1; return new Promise<DocxResult<DocxRevision>>(resolve => { finish = resolve; }); },
      release: () => { calls.push('release'); },
    };
    const { i, stub } = editor({ session: session(), sourceReadSequence: 3, editError: null });
    for (const name of ['syncSession', 'focusEditor', 'reportEditRefusal']) stub(name, () => { calls.push(name); });
    type Tools = Record<'prepareImageIntent' | 'prepareInsertIntent', () => void> & Record<'runImageEdit' | 'runTableEdit', (action: unknown) => Promise<void>> & Record<string, unknown>;
    const tools = (kind === 'image' ? i.images : i.tables) as unknown as Tools;
    tools[kind === 'image' ? 'imageIntent' : 'insertIntent'] = intent;
    const run = () => kind === 'image' ? tools.runImageEdit({ type: 'delete-image' }) : tools.runTableEdit({ type: 'insert-table-row', where: 'below' });
    const first = run();
    tools[kind === 'image' ? 'prepareImageIntent' : 'prepareInsertIntent']();
    const second = run();
    await second;
    assert.deepEqual([runs, calls], [1, []], kind);
    finish({ ok: true, value: { documentId: 'doc', value: 2 } });
    await first;
    assert.deepEqual(calls, ['syncSession', 'focusEditor', 'release'], kind);
  }
});
