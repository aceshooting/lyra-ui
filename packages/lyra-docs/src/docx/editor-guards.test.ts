import assert from 'node:assert/strict';
import test from 'node:test';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { editor, flush, refusal, session, type EditorState } from '../../test/docx-editor-harness.js';
import { settleCommand } from './editor-tools.js';
import { innerEvents } from './editor-keyboard.js';
import type { DocxRefusalCode, DocxResult, DocxRevision } from './types.js';

/**
 * The editor's failure and race guards, driven in Node on a real, unconnected element. Each test replaces
 * only the collaborators its guard reads and asserts what the guard does: which refusal is reported, what is
 * released, and which focus or announcement is withheld. The browser suites cover the same flows end to end;
 * these cover the refusals they cannot provoke from the outside.
 */

test('a command that rejects settles as an engine failure instead of escaping', async () => {
  const accepted: DocxResult<DocxRevision> = { ok: true, value: { documentId: 'document', value: 3 } };
  assert.equal(await settleCommand(async () => accepted), accepted);
  assert.deepEqual(await settleCommand(async () => { throw new Error('private engine diagnostics'); }), refusal('engine-failed'));
  assert.deepEqual(await settleCommand(() => Promise.reject(new Error('rejected'))), refusal('engine-failed'));
});

test('the insertion picker opens for a valid, enabled insertion and otherwise cancels without touching the file input', () => {
  const cases: [string, unknown, boolean][] = [
    ['no captured intent', null, true],
    ['a stale intent', { valid: () => false }, true],
    ['insertion unavailable', { valid: () => true }, false],
  ];
  for (const [name, intent, enabled] of cases) {
    const cancels: boolean[] = [];
    const { i, stub } = editor({ phase: 'idle', insertionIntent: intent, session: session() });
    stub('prepareImageInsertion', () => {});
    stub('canInsertImage', () => ({ enabled }));
    stub('cancelImageInsertion', (returnFocus: boolean) => { cancels.push(returnFocus); });
    i.renderRoot = { querySelector: () => { throw new Error('the file input must not be looked up'); } };
    i.insertion.openImageInsertionPicker();
    assert.deepEqual(cancels, [false], name);
    assert.equal(i.insertion.phase, 'idle', name);
  }
  const input = { value: 'previous.png', clicks: 0, click() { this.clicks++; } };
  const { i, stub } = editor({ phase: 'idle', insertionIntent: { valid: () => true }, session: session() });
  stub('prepareImageInsertion', () => {});
  stub('canInsertImage', () => ({ enabled: true }));
  i.renderRoot = { querySelector: () => input };
  i.insertion.openImageInsertionPicker();
  assert.deepEqual([input.value, input.clicks, i.insertion.phase, i.insertion.awaitingPicker], ['', 1, 'reading', true]);
});

test('a cancelled insertion returns focus to its trigger only while the same editor, session and popover remain', async () => {
  const changes = ['none', 'disconnected', 'another session', 'another generation', 'popover reopened'] as const;
  for (const change of changes) {
    const owner = session({ snapshot: () => ({ selection: { version: 1 }, activity: null }) });
    const popover = { open: false, hide: async () => {} };
    const trace = { cancelled: 0, lookups: 0, focused: 0 };
    const focus = { cancelled: false, cancel() { trace.cancelled++; this.cancelled = true; } };
    const trigger = { isConnected: true, updateComplete: Promise.resolve(true), focus: () => { trace.focused++; } };
    const { i, stub } = editor({ phase: 'reading', insertionIntent: {}, insertionGeneration: 4, session: owner });
    stub('popover', () => popover);
    stub('resetImageInsertion', () => {});
    stub('beginFocusReturn', () => focus);
    i.renderRoot = { querySelector: () => { trace.lookups++; return trigger; }, contains: () => true };
    i.insertion.cancelImageInsertion(true);
    if (change === 'disconnected') i.isConnected = false;
    if (change === 'another session') i.session = session({ snapshot: () => ({ selection: { version: 1 }, activity: null }) });
    if (change === 'another generation') i.insertion.insertionGeneration = 5;
    if (change === 'popover reopened') popover.open = true;
    await flush();
    // A changed editor is abandoned before its trigger is even looked up; an unchanged one gets its focus back.
    const unchanged = change === 'none';
    assert.deepEqual(trace, { cancelled: 1, lookups: unchanged ? 1 : 0, focused: unchanged ? 1 : 0 }, change);
  }
});

test('a picked image whose size changes while it is read is refused as over the limit', async () => {
  const limit = 4 * 1024 * 1024;
  const reads: [string, unknown][] = [
    ['emptied', new ArrayBuffer(0)], ['grown past the limit', new ArrayBuffer(limit + 1)], ['not an ArrayBuffer', new Uint8Array(8)],
  ];
  for (const [name, buffer] of reads) {
    const owner = session();
    const refusals: [unknown, unknown, unknown][] = [];
    const { i, stub } = editor({ session: owner, insertionIntent: { valid: () => true }, insertionGeneration: 2,
      awaitingPicker: true, phase: 'reading' });
    stub('popover', () => ({ show: async () => {}, open: true }));
    stub('refuseImageInsertion', (code: DocxRefusalCode, by: unknown, generation: number) => { refusals.push([code, by, generation]); });
    const input = { value: 'photo.png', files: { item: () => ({ size: 1024, arrayBuffer: async () => buffer }) } };
    await i.insertion.readImageInsertionFile({ currentTarget: input } as unknown as Event);
    assert.deepEqual(refusals, [['resource-limit', owner, 2]], name);
    assert.equal(input.value, '', `${name}: the input is cleared so the same file can be chosen again`);
  }
});

test('image navigation clears a stale error, announces an empty document politely once armed, and reports other refusals', () => {
  for (const armed of [false, true]) {
    const trace: string[] = [];
    const { i, stub } = editor({ announcementsArmed: armed, editError: 'stale-selection',
      politeSink: { announce: (message: string) => { trace.push(`announce:${message}`); } } });
    let next: DocxResult<void> = { ok: true, value: undefined };
    stub('selectImage', () => next);
    stub('localize', (key: string) => `[${key}]`);
    stub('reportEditRefusal', (code: DocxRefusalCode) => { trace.push(`refuse:${code}`); });
    i.images.navigateImage('next');
    assert.deepEqual([i.images.imageNavigationEmpty, i.editError, trace], [false, null, []], 'a selected image');
    next = refusal('no-selection');
    i.images.navigateImage('previous');
    assert.deepEqual([i.images.imageNavigationEmpty, trace], [true, armed ? ['announce:[docxEditorNoImage]'] : []], armed ? 'armed' : 'not armed');
    trace.length = 0;
    next = refusal('busy');
    i.images.navigateImage('next');
    assert.deepEqual([i.images.imageNavigationEmpty, trace], [false, ['refuse:busy']], 'another refusal is reported, never announced as empty');
  }
});

test('the description dialog is refused, and its image intent released, when the description cannot be read', () => {
  const calls: string[] = [];
  const { i, stub } = editor({ session: session(), imageIntent: { valid: () => true, description: () => refusal('unsupported') } });
  stub('releaseImageIntent', () => { calls.push('release'); });
  stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
  i.images.openImageDialog({ preventDefault: () => { calls.push('prevent'); } } as unknown as Event, 'description');
  assert.deepEqual(calls, ['prevent', 'release', 'refuse:unsupported']);
});

test('the image dialogs do not open for a missing or stale image intent, and the intent is released', () => {
  for (const kind of ['resize', 'description'] as const) {
    for (const [name, stale] of [['no intent was captured', false], ['the intent went stale', true]] as const) {
      const calls: string[] = [];
      const intent = stale ? { valid: () => false, release: () => { calls.push('release'); } } : null;
      const { i } = editor({ session: session(), imageIntent: intent, imageDialog: null, imageDialogGeneration: 4 });
      i.images.openImageDialog({ preventDefault: () => { calls.push('prevent'); } } as unknown as Event, kind);
      // The dialog stays closed: the popover is told not to open and no dialog generation is started.
      assert.deepEqual([calls, i.images.imageIntent, i.images.imageDialog, i.images.imageDialogGeneration], [stale ? ['prevent', 'release'] : ['prevent'], null, null, 4], `${kind}: ${name}`);
    }
  }
});

test('an image edit without a captured intent is refused as stale, once', async () => {
  for (const fromDialog of [false, true]) {
    const calls: string[] = [];
    const { i, stub } = editor({ session: session(), sourceReadSequence: 7, imageDialogGeneration: 2, imageIntent: null });
    stub('syncSession', () => { calls.push('sync'); });
    stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
    stub('releaseImageIntent', () => { calls.push('release'); });
    stub('closeImageDialog', () => { calls.push('close'); });
    stub('focusEditor', () => { calls.push('focus'); });
    await i.images.runImageEdit({ type: 'delete-image' }, fromDialog);
    assert.deepEqual(calls, fromDialog ? ['sync', 'refuse:stale-selection'] : ['sync', 'refuse:stale-selection', 'release'], String(fromDialog));
  }
});

test('a refused image edit reports the refusal, keeps focus where it was and drops a toolbar intent', async () => {
  for (const fromDialog of [false, true]) {
    const calls: string[] = [];
    const owner = session();
    const intent = { execute: async () => refusal('stale-selection') };
    const { i, stub } = editor({ session: owner, sourceReadSequence: 7, imageDialogGeneration: 2, imageIntent: intent });
    stub('syncSession', () => { calls.push('sync'); });
    stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
    stub('releaseImageIntent', () => { calls.push('release'); i.images.imageIntent = null; });
    stub('closeImageDialog', () => { calls.push('close'); });
    stub('focusEditor', () => { calls.push('focus'); });
    await i.images.runImageEdit({ type: 'delete-image' }, fromDialog);
    assert.deepEqual(calls, fromDialog ? ['sync', 'refuse:stale-selection'] : ['sync', 'refuse:stale-selection', 'release'], String(fromDialog));
  }
});

test('an image edit that finishes after the document or intent changed reports nothing', async () => {
  const changes = ['document replaced', 'intent replaced', 'dialog reopened'] as const;
  for (const phase of ['while the command runs', 'while the session synchronizes'] as const) {
    for (const change of changes) {
      const calls: string[] = [];
      const intent = { execute: async () => refusal('stale-selection') };
      const { i, stub } = editor({ session: session(), sourceReadSequence: 1, imageDialogGeneration: 0, imageIntent: intent });
      const alter = () => {
        if (change === 'document replaced') i.sourceReadSequence++;
        if (change === 'intent replaced') i.images.imageIntent = {};
        if (change === 'dialog reopened') i.images.imageDialogGeneration++;
      };
      stub('syncSession', () => { calls.push('sync'); if (phase === 'while the session synchronizes') alter(); });
      stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
      stub('releaseImageIntent', () => { calls.push('release'); });
      const pending = i.images.runImageEdit({ type: 'delete-image' });
      if (phase === 'while the command runs') alter();
      await pending;
      // The session only synchronizes for an edit that still belongs to the current document.
      assert.deepEqual(calls, phase === 'while the command runs' ? [] : ['sync'], `${change} ${phase}`);
    }
  }
});

test('a refused drag resize reports the refusal once and leaves focus where it was', async () => {
  const calls: string[] = [];
  const intent = {
    image: { widthPoints: 100, heightPoints: 50 },
    execute: async () => refusal('stale-revision'),
    release: () => { calls.push('release'); },
  };
  const { i, stub } = editor({ session: session(), sourceReadSequence: 1, imageDrag: { pointerId: 5, intent },
    imagePreview: { widthPoints: 200, heightPoints: 100 } });
  stub('syncSession', () => { calls.push('sync'); });
  stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
  stub('focusEditor', () => { calls.push('focus'); });
  await i.overlays.endImageDrag({ pointerId: 5, preventDefault: () => { calls.push('prevent'); } } as unknown as PointerEvent);
  assert.deepEqual(calls, ['prevent', 'sync', 'refuse:stale-revision']);
  assert.equal(i.overlays.imageDrag, null);
  assert.equal(i.overlays.imagePreview, null);
});

test('a drag that ends without a preview or back at the original size releases its intent and runs no command', async () => {
  const original = { widthPoints: 100, heightPoints: 50 };
  const box = { left: 0, top: 0, width: 40, height: 20 };
  const cases: [string, unknown][] = [
    ['without a preview', null],
    ['at the original size', { ...box, ...original }],
    // Sizes are stored in whole EMUs, so a difference below one EMU is no change at all.
    ['within the same stored size', { ...box, widthPoints: 100.00001, heightPoints: 50.00001 }],
  ];
  for (const [name, preview] of cases) {
    const calls: string[] = [];
    const intent = { image: original, execute: async () => { calls.push('execute'); return refusal('stale-revision'); }, release: () => { calls.push('release'); } };
    const { i, stub } = editor({ session: session(), sourceReadSequence: 1, imageDrag: { pointerId: 5, intent }, imagePreview: preview });
    stub('syncSession', () => { calls.push('sync'); });
    stub('reportEditRefusal', (code: DocxRefusalCode) => { calls.push(`refuse:${code}`); });
    stub('focusEditor', () => { calls.push('focus'); });
    await i.overlays.endImageDrag({ pointerId: 5, preventDefault: () => { calls.push('prevent'); } } as unknown as PointerEvent);
    assert.deepEqual(calls, ['prevent', 'release'], name);
    assert.deepEqual([i.overlays.imageDrag, i.overlays.imagePreview], [null, null], name);
  }
});

test('only history commands stay available without a text selection', () => {
  const snapshot = { status: 'ready', readOnly: false, activity: null, composing: false };
  for (const lease of [null, {}]) {
    const { i, stub } = editor({ currentSnapshot: snapshot, openInProgress: false, commandIntent: { lease } });
    stub('commandIntentValid', () => true);
    stub('can', () => ({ enabled: true }));
    const availability = (action: string) => i.commands.commandAvailability({ action });
    assert.deepEqual(availability('bold'), lease ? { enabled: true } : { enabled: false, reason: 'no-selection' }, `bold with${lease ? '' : 'out'} a selection`);
    assert.deepEqual(availability('undo'), { enabled: true });
    assert.deepEqual(availability('redo'), { enabled: true });
  }
});

test('commands are held back while a document opens or an operation runs, and while text is composed', () => {
  const ready = { status: 'ready', readOnly: false, activity: null, composing: false };
  const busy = { enabled: false, reason: 'busy' }, composing = { enabled: false, reason: 'composing' };
  const cases: [string, Record<string, unknown>, boolean, boolean, unknown, unknown][] = [
    // name, snapshot, document opening, selection still current, command, expected availability
    ['a document is opening', ready, true, true, { action: 'bold' }, busy],
    ['an operation is running', { ...ready, activity: 'saving' }, false, true, { action: 'bold' }, busy],
    ['text is being composed', { ...ready, composing: true }, false, true, { action: 'bold' }, composing],
    ['an operation outranks composition', { ...ready, activity: 'saving', composing: true }, false, true, { action: 'bold' }, busy],
    ['New waits for the operation too', { ...ready, activity: 'saving' }, false, true, { intent: 'new' }, busy],
    ['Open waits for composition', { ...ready, composing: true }, false, true, { intent: 'open' }, composing],
    ['a moved selection outranks both', { ...ready, activity: 'saving', composing: true }, true, false, { action: 'bold' }, { enabled: false, reason: 'stale-selection' }],
    ['an idle editor offers New', ready, false, true, { intent: 'new' }, { enabled: true }],
  ];
  for (const [name, snapshot, openInProgress, current, item, expected] of cases) {
    let consulted = 0;
    const { i, stub } = editor({ currentSnapshot: snapshot, openInProgress });
    stub('commandIntentValid', () => current);
    stub('can', () => { consulted++; return { enabled: true }; });
    assert.deepEqual(i.commands.commandAvailability(item), expected, name);
    assert.equal(consulted, 0, `${name}: the document is not asked`);
  }
});

test('a refused New returns focus to the New button, an accepted one to the document, a superseded one to neither', async () => {
  const outcomes: [string, DocxResult<unknown>, number, string[]][] = [
    ['refused', refusal('open-failed'), 1, ['[part="new-button"]']],
    ['accepted', { ok: true, value: { documentId: 'document', value: 0 } }, 1, ['editor']],
    ['superseded', refusal('open-failed'), 2, []],
  ];
  for (const [name, result, reads, focused] of outcomes) {
    const calls: string[] = [];
    const { i, stub } = editor({ sourceReadSequence: 0 });
    stub('newDocument', async () => { i.sourceReadSequence += reads; return result; });
    stub('focusEditor', () => { calls.push('editor'); });
    i.renderRoot = { querySelector: (selector: string) => ({ focus: () => { calls.push(selector); } }) };
    i.newFromToolbar();
    await flush();
    assert.deepEqual(calls, focused, name);
  }
});

test('a selection lease taken for an image that cannot be replaced is released at once, and a usable one is kept', () => {
  const cases: [string, { image: unknown; enabled: boolean; leased: boolean }, 'kept' | 'released' | 'none'][] = [
    ['no image selected', { image: null, enabled: true, leased: true }, 'released'],
    ['replacement unavailable', { image: {}, enabled: false, leased: true }, 'released'],
    ['no lease granted', { image: {}, enabled: true, leased: false }, 'none'],
    ['replaceable image', { image: {}, enabled: true, leased: true }, 'kept'],
  ];
  for (const [name, { image, enabled, leased }, outcome] of cases) {
    let released = 0;
    const lease = { release: () => { released++; } };
    const owner = session({
      retainSelection: () => leased ? { ok: true, value: lease } : refusal('no-selection'),
      snapshot: () => ({ image, revision: { documentId: 'document', value: 1 }, selection: { version: 3 } }),
    });
    const { i, stub } = editor({ session: owner, imageReplacementIntent: null });
    stub('intentValid', () => false);
    stub('resetImageReplacement', () => {});
    stub('releaseToolbarSelection', () => {});
    stub('canReplaceImage', () => ({ enabled }));
    i.images.prepareImageReplacement();
    assert.equal(released, outcome === 'released' ? 1 : 0, name);
    assert.equal(i.images.imageReplacementIntent !== null, outcome === 'kept', name);
    if (outcome === 'kept') assert.equal((i.images.imageReplacementIntent as { lease: unknown }).lease, lease, name);
  }
});

test('replacement feedback names limit, invalid and unsupported causes, and otherwise a stale or generic refusal', () => {
  const { i, stub } = editor();
  stub('localize', (key: string) => key);
  const expected: [DocxRefusalCode, string][] = [
    ['stale-selection', 'docxEditorReplaceImageStale'], ['stale-revision', 'docxEditorReplaceImageStale'],
    ['resource-limit', 'docxEditorImageInsertLimit'], ['invalid-document', 'docxEditorImageInsertInvalid'],
    ['unsupported', 'docxEditorImageInsertUnsupported'],
    ['engine-failed', 'docxEditorReplaceImageRefused'], ['busy', 'docxEditorReplaceImageRefused'],
  ];
  assert.deepEqual(expected.map(([code]) => i.images.replacementFeedback(code)), expected.map(([, key]) => key));
});

// --- Keyboard and toolbar event handlers -------------------------------------------------------------
//
// These handlers read DOM classes and nodes. The doubles below stand in for exactly the surface each handler
// touches, and the page globals they rely on are installed for one test and restored afterwards.

class DoubleNode {}
class DoubleElement extends DoubleNode {
  constructor(readonly attributes: Record<string, string> = {}, readonly localName = 'div') { super(); }
  getAttribute(name: string): string | null { return this.attributes[name] ?? null; }
  hasAttribute(name: string): boolean { return name in this.attributes; }
  contains(node: unknown): boolean { return node === this; }
}

function withPageGlobals(context: { after(callback: () => void): void }) {
  const names = ['Node', 'HTMLElement'] as const;
  const saved = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  Object.defineProperty(globalThis, 'Node', { value: DoubleNode, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: DoubleElement, configurable: true, writable: true });
  context.after(() => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete (globalThis as Record<string, unknown>)[name];
    }
  });
}

interface KeyInit {
  key?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; repeat?: boolean;
  isComposing?: boolean; keyCode?: number; defaultPrevented?: boolean;
}

function keyEvent(init: KeyInit, path: unknown[] = []) {
  const trace = { prevented: 0, stopped: 0 };
  const event = {
    key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, keyCode: 0, defaultPrevented: false,
    ...init,
    composedPath: () => path,
    preventDefault() { trace.prevented++; },
    stopPropagation() { trace.stopped++; },
  } as unknown as KeyboardEvent;
  return { event, trace };
}

const idle = { composing: false, activity: null, status: 'ready', readOnly: false };

/** An editor whose commands, find and save entry points only record that they were reached. */
function chordEditor(snapshot: Record<string, unknown> = idle, state: EditorState = {}) {
  const mount = new DoubleElement();
  const reached: string[] = [];
  const { i, stub } = editor({ currentSnapshot: snapshot, mount, commandsOpen: false,
    renderRoot: { querySelector: () => null, contains: () => false }, ...state });
  stub('ownFocus', () => null);
  stub('openCommands', () => { reached.push('commands'); });
  stub('showFind', () => { reached.push('find'); });
  stub('save', async () => { reached.push('save'); return refusal('busy'); });
  stub('handoffImageInsertion', () => { reached.push('handoff'); });
  const tools = new DoubleElement({ part: 'commands-button' });
  return { i, stub, mount, tools, reached, keydown: (event: KeyboardEvent) => { i.keyboard.onHostKeyDown(event); } };
}

test('a key that is composing, repeating, modified or already handled never starts a document chord', context => {
  withPageGlobals(context);
  const unfit: [string, KeyInit][] = [
    ['already handled', { defaultPrevented: true }], ['composing', { isComposing: true }], ['IME keycode', { keyCode: 229 }],
    ['auto-repeat', { repeat: true }], ['with Shift', { shiftKey: true }], ['with Alt', { altKey: true }],
    ['with both Control and Meta', { ctrlKey: true, metaKey: true }],
  ];
  for (const key of ['k', 'f', 's']) {
    for (const [name, init] of unfit) {
      const { i, mount, reached, keydown } = chordEditor();
      const { event, trace } = keyEvent({ key, ctrlKey: true, ...init }, [mount]);
      assert.equal(i.commands.commandsOpen, false);
      keydown(event);
      assert.deepEqual([reached, trace], [[], { prevented: 0, stopped: 0 }], `${key} ${name}`);
    }
  }
});

test('Control or Meta+K opens the commands from the document or the commands button, never mid-activity', context => {
  withPageGlobals(context);
  const cases: [string, KeyInit, 'document' | 'button' | 'elsewhere', Record<string, unknown>, boolean][] = [
    ['Control in the document', { ctrlKey: true }, 'document', idle, true],
    ['Meta in the document', { metaKey: true }, 'document', idle, true],
    ['Control on the commands button', { ctrlKey: true }, 'button', idle, true],
    ['Control with upper-case K', { ctrlKey: true, key: 'K' }, 'document', idle, true],
    ['Control outside the editor surface', { ctrlKey: true }, 'elsewhere', idle, false],
    ['Control while an operation runs', { ctrlKey: true }, 'document', { ...idle, activity: 'saving' }, false],
    ['Control while composing text', { ctrlKey: true }, 'document', { ...idle, composing: true }, false],
  ];
  for (const [name, init, origin, snapshot, opens] of cases) {
    const { mount, tools, reached, keydown } = chordEditor(snapshot);
    const path = origin === 'document' ? [new DoubleElement(), mount] : origin === 'button' ? [tools] : [new DoubleElement()];
    const { event, trace } = keyEvent({ key: 'k', ...init }, path);
    keydown(event);
    assert.deepEqual([reached, trace], opens ? [['commands'], { prevented: 1, stopped: 1 }] : [[], { prevented: 0, stopped: 0 }], name);
  }
});

test('Control+F and Control+S act on the document only while the editor is idle and no palette is open', context => {
  withPageGlobals(context);
  const cases: [string, string, 'document' | 'button', Record<string, unknown>, boolean, string[]][] = [
    ['find in the document', 'f', 'document', idle, false, ['find']],
    ['save in the document', 's', 'document', idle, false, ['save']],
    ['find on the commands button', 'f', 'button', idle, false, []],
    ['save on the commands button', 's', 'button', idle, false, []],
    ['find with the palette open', 'f', 'document', idle, true, []],
    ['save with the palette open', 's', 'document', idle, true, []],
    ['find while an operation runs', 'f', 'document', { ...idle, activity: 'saving' }, false, []],
    ['save while composing', 's', 'document', { ...idle, composing: true }, false, []],
    ['save before a document is ready', 's', 'document', { ...idle, status: 'idle' }, false, []],
  ];
  for (const [name, key, origin, snapshot, commandsOpen, expected] of cases) {
    const { mount, tools, reached, keydown } = chordEditor(snapshot, { commandsOpen });
    const { event, trace } = keyEvent({ key, ctrlKey: true }, origin === 'document' ? [mount] : [tools]);
    keydown(event);
    assert.deepEqual([reached, trace], expected.length ? [expected, { prevented: 1, stopped: 1 }] : [[], { prevented: 0, stopped: 0 }], name);
  }
});

test('Alt+F10 holds the selection and focuses Bold, else the first enabled tool, else the first file or navigation button', context => {
  withPageGlobals(context);
  const tool = (key: string, focused: string[]) => ({ getAttribute: () => key, focus: () => { focused.push(key); } });
  const cases: [string, string[], string[], string][] = [
    ['Bold among others', ['italic', 'bold', 'underline'], ['bold'], 'bold'],
    ['no Bold', ['italic', 'underline'], ['italic'], 'italic'],
    ['no enabled tool', [], ['first-button'], 'bold'],
  ];
  for (const [name, keys, focusedExpected, toolbarKey] of cases) {
    const focused: string[] = [];
    const { i, stub, keydown } = chordEditor(idle, { toolbarKey: 'bold' });
    let retained = 0;
    stub('retainToolbarSelection', () => { retained++; });
    const buttons = [tool('first-button', focused), tool('second-button', focused)];
    const queried: string[] = [];
    // Only the fallback passes its own candidates.
    stub('enabledToolbarButtons', ((candidates?: unknown[]) => candidates ?? keys.map(key => tool(key, focused))) as never);
    i.renderRoot = { querySelector: () => null, querySelectorAll: (selector: string) => { queried.push(selector); return buttons; } };
    const { event, trace } = keyEvent({ key: 'F10', altKey: true });
    keydown(event);
    assert.deepEqual([focused, i.tools.toolbarKey, retained, trace], [focusedExpected, toolbarKey, 1, { prevented: 1, stopped: 1 }], name);
    if (!keys.length) assert.match(queried.join(), /file-actions.*navigation-tools/u);
  }
});

test('Alt+F10 on a first tool that has no readable key hands the roving stop to Bold', context => {
  withPageGlobals(context);
  const focused: string[] = [];
  const { i, stub, keydown } = chordEditor(idle, { toolbarKey: 'italic' });
  stub('retainToolbarSelection', () => {});
  stub('enabledToolbarButtons', () => [{ getAttribute: () => null, focus: () => { focused.push('keyless'); } }]);
  const { event, trace } = keyEvent({ key: 'F10', altKey: true });
  keydown(event);
  assert.deepEqual([focused, i.tools.toolbarKey, trace], [['keyless'], 'bold', { prevented: 1, stopped: 1 }]);
});

/** A toolbar tool that records being focused. */
class Tool extends DoubleElement {
  constructor(readonly key: string, private readonly focused: string[]) { super({ 'data-tool-key': key }); }
  focus() { this.focused.push(this.key); }
}

/** A toolbar editor whose focus sits on a tool of its own toolbar, in the given reading direction. */
function toolbarEditor(direction: 'ltr' | 'rtl', enabled: () => unknown[]) {
  const { i, stub, keydown } = chordEditor(idle, { toolbarKey: 'b', renderRoot: { querySelector: () => null, contains: () => true } });
  Object.defineProperty(i, 'effectiveDirection', { value: direction, configurable: true });
  stub('enabledToolbarButtons', enabled);
  return { i, keydown };
}

test('arrow keys, Home and End move focus between the enabled tools, wrap around and mirror under right-to-left', context => {
  withPageGlobals(context);
  const cases: [string, string, 'ltr' | 'rtl', number, string][] = [
    // name, key, reading direction, index of the focused tool, key of the tool that receives focus
    ['ArrowRight moves forward', 'ArrowRight', 'ltr', 1, 'c'],
    ['ArrowLeft moves back', 'ArrowLeft', 'ltr', 1, 'a'],
    ['ArrowRight wraps from the last tool', 'ArrowRight', 'ltr', 2, 'a'],
    ['ArrowLeft wraps from the first tool', 'ArrowLeft', 'ltr', 0, 'c'],
    ['Home goes to the first tool', 'Home', 'ltr', 1, 'a'],
    ['End goes to the last tool', 'End', 'ltr', 1, 'c'],
    ['ArrowLeft moves forward under right-to-left', 'ArrowLeft', 'rtl', 1, 'c'],
    ['ArrowRight moves back under right-to-left', 'ArrowRight', 'rtl', 1, 'a'],
  ];
  for (const [name, key, direction, from, expected] of cases) {
    const focused: string[] = [];
    const tools = ['a', 'b', 'c'].map(toolKey => new Tool(toolKey, focused));
    const { i, keydown } = toolbarEditor(direction, () => tools);
    const { event, trace } = keyEvent({ key }, [tools[from]!]);
    keydown(event);
    assert.deepEqual([focused, i.tools.toolbarKey, trace.prevented], [[expected], expected, 1], name);
  }
});

test('modified arrow keys leave the toolbar focus and shortcut available', context => {
  withPageGlobals(context);
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
    const focused: string[] = [];
    const tools = ['a', 'b', 'c'].map(key => new Tool(key, focused));
    const { i, keydown } = toolbarEditor('ltr', () => tools);
    const { event, trace } = keyEvent({ key: 'ArrowLeft', [modifier]: true }, [tools[1]!]);
    keydown(event);
    assert.deepEqual([focused, i.tools.toolbarKey, trace], [[], 'b', { prevented: 0, stopped: 0 }], modifier);
  }
});

test('arrow keys on a toolbar tool keep their default action while no tool is enabled', context => {
  withPageGlobals(context);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
    const focused: string[] = [];
    const { i, keydown } = toolbarEditor('ltr', () => []);
    const { event, trace } = keyEvent({ key }, [new Tool('b', focused)]);
    keydown(event);
    assert.deepEqual([focused, i.tools.toolbarKey, trace], [[], 'b', { prevented: 0, stopped: 0 }], key);
  }
});

test('arrow navigation onto a tool without a readable key hands the roving stop to Bold', context => {
  withPageGlobals(context);
  const focused: string[] = [];
  const keyless = { getAttribute: () => null, focus: () => { focused.push('keyless'); } };
  const { i, keydown } = toolbarEditor('ltr', () => [keyless]);
  const { event, trace } = keyEvent({ key: 'ArrowRight' }, [new Tool('italic', focused)]);
  keydown(event);
  assert.deepEqual([focused, i.tools.toolbarKey, trace.prevented], [['keyless'], 'bold', 1]);
});

test('Escape is claimed by an active image drag, and by the open insertion dialog, before anything else', context => {
  withPageGlobals(context);
  const drag = chordEditor(idle, { imageDrag: { pointerId: 1 } });
  const cancelled: string[] = [];
  drag.stub('cancelImageDrag', () => { cancelled.push('drag'); });
  const dragKey = keyEvent({ key: 'Escape' });
  drag.keydown(dragKey.event);
  assert.deepEqual([cancelled, dragKey.trace], [['drag'], { prevented: 1, stopped: 1 }]);

  for (const phase of ['reading', 'draft']) {
    const dialog = new DoubleElement({ part: 'image-insert-dialog' });
    const insertion = chordEditor(idle, { phase });
    const returned: boolean[] = [];
    insertion.stub('cancelImageInsertion', (returnFocus: boolean) => { returned.push(returnFocus); });
    const inside = keyEvent({ key: 'Escape' }, [dialog]);
    insertion.keydown(inside.event);
    assert.deepEqual([returned, inside.trace], [[true], { prevented: 1, stopped: 1 }], `${phase} inside the dialog`);
    const outside = keyEvent({ key: 'Escape' }, [new DoubleElement()]);
    returned.length = 0;
    insertion.keydown(outside.event);
    assert.deepEqual(returned, [], `${phase} outside the dialog leaves the insertion open`);
  }

  const idleIntent = chordEditor(idle, { phase: 'idle', insertionIntent: {} });
  const released: boolean[] = [];
  idleIntent.stub('cancelImageInsertion', (returnFocus: boolean) => { released.push(returnFocus); });
  const quiet = keyEvent({ key: 'Escape' });
  idleIntent.keydown(quiet.event);
  assert.deepEqual([released, quiet.trace], [[false], { prevented: 0, stopped: 0 }], 'a captured but unopened insertion is dropped without claiming the key');
});

test('Enter and Space hand the key to image insertion only when they activate a tool outside composition', context => {
  withPageGlobals(context);
  const cases: [string, KeyInit, string[]][] = [
    ['Enter', { key: 'Enter' }, ['handoff']], ['Space', { key: ' ' }, ['handoff']],
    ['another key', { key: 'a' }, []], ['Tab', { key: 'Tab' }, []],
    ['Enter while composing', { key: 'Enter', isComposing: true }, []],
    ['Enter with the IME keycode', { key: 'Enter', keyCode: 229 }, []],
  ];
  for (const [name, init, expected] of cases) {
    const { reached, keydown } = chordEditor();
    keydown(keyEvent(init).event);
    assert.deepEqual(reached, expected, name);
  }
});

test('the activation key is the same for every tool that prepares an intent', () => {
  const activation: [string, KeyInit, boolean][] = [
    ['Enter', { key: 'Enter', keyCode: 13 }, true], ['Space', { key: ' ', keyCode: 32 }, true],
    ['letter', { key: 'a', keyCode: 65 }, false], ['composing Enter', { key: 'Enter', isComposing: true }, false],
    ['IME Enter', { key: 'Enter', keyCode: 229 }, false],
  ];
  for (const method of ['onImageInsertionKey', 'onImageActivationKey']) {
    for (const [name, init, activates] of activation) {
      const { i, stub } = editor();
      let prepared = 0;
      stub(method === 'onImageInsertionKey' ? 'prepareImageInsertion' : 'prepareImageIntent', () => { prepared++; });
      if (method === 'onImageInsertionKey') i.insertion.onImageInsertionKey(keyEvent(init).event);
      else i.images.onImageActivationKey(keyEvent(init).event);
      assert.equal(prepared, activates ? 1 : 0, `${method} ${name}`);
    }
  }
});

test('scroll and layout changes schedule one frame that refreshes the image frame and charts', () => {
  const frames: (() => void)[] = [];
  const trace: string[] = [];
  const { i, stub } = editor({ ownerDocument: { defaultView: { requestAnimationFrame: (callback: () => void) => frames.push(callback) } } as never });
  stub('syncImageFrame', () => { trace.push('image'); });
  stub('syncCharts', () => { trace.push('charts'); });
  const schedule = () => { i.overlays.scheduleImageFrame(); };
  schedule(); schedule(); schedule();
  assert.equal(frames.length, 1, 'repeated requests before the frame coalesce');
  assert.deepEqual(trace, []);
  frames[0]!();
  assert.deepEqual(trace, ['image', 'charts']);
  assert.equal(i.overlays.imageFrameRequest, 0, 'the request is released so the next change can schedule again');
  schedule();
  assert.equal(frames.length, 2);
});

test('a detached editor has no window to schedule a frame on', () => {
  const { i } = editor({ ownerDocument: { defaultView: null } } as never);
  i.overlays.scheduleImageFrame();
  assert.equal(i.overlays.imageFrameRequest, 0);
});

test('choosing a palette command keeps it only while it is known and still available', () => {
  const known = { id: 'bold' };
  for (const [name, command, enabled, selected] of [
    ['available command', 'known', true, known], ['unavailable command', 'known', false, null], ['unknown command', 'other', true, null],
  ] as const) {
    const { i, stub } = editor();
    i.commands.commandSources = new Map([['known', known]]) as never;
    i.commands.selectedCommand = null;
    stub('commandAvailability', () => ({ enabled }));
    let stopped = 0;
    i.commands.onCommandSelected({ stopPropagation: () => { stopped++; }, detail: { command } });
    assert.deepEqual([i.commands.selectedCommand, stopped], [selected, 1], name);
  }
});

test('an open tool panel silences its trigger tooltips, and closing it forgets the trigger', context => {
  withPageGlobals(context);
  const popover = tag('popover');
  const panel = (id: string | null, localName = popover) => ({ localName, querySelector: () => id === null ? null : { id } });
  const tooltips = (open: boolean[], hidden: number[]) => open.map((isOpen, index) => ({ open: isOpen, hide: async () => { hidden.push(index); } }));
  const hidden: number[] = [];
  const { i } = editor({ renderRoot: { querySelectorAll: () => tooltips([true, false, true], hidden) } });
  const show = (event: unknown) => { i.keyboard.onToolbarPanelShow(event); };
  const hide = (event: unknown) => { i.keyboard.onToolbarPanelHidden(event); };

  show({ target: panel('tool-text-color'), defaultPrevented: true });
  show({ target: panel('tool-text-color', 'div'), defaultPrevented: false });
  show({ target: null, defaultPrevented: false });
  assert.deepEqual([i.tools.openPanelTrigger, hidden], [null, []], 'foreign, null and refused panels change nothing');

  show({ target: panel('tool-text-color'), defaultPrevented: false });
  assert.deepEqual([i.tools.openPanelTrigger, hidden], ['tool-text-color', [0, 2]], 'only open tooltips are hidden');
  show({ target: panel(null), defaultPrevented: false });
  assert.equal(i.tools.openPanelTrigger, null, 'a panel without a trigger records none');

  i.tools.openPanelTrigger = 'tool-text-color';
  hide({ target: panel('tool-highlight') });
  hide({ target: panel('tool-text-color', 'div') });
  assert.equal(i.tools.openPanelTrigger, 'tool-text-color', 'another panel closing keeps the recorded trigger');
  hide({ target: panel('tool-text-color') });
  assert.equal(i.tools.openPanelTrigger, null);
});

test('focus entering the toolbar remembers the focused tool for the roving tab stop', context => {
  withPageGlobals(context);
  const inside = new DoubleElement({ 'data-tool-key': 'italic' });
  const outside = new DoubleElement({ 'data-tool-key': 'underline' });
  const plain = new DoubleElement();
  const { i } = editor({ toolbarKey: 'bold', renderRoot: { contains: (node: unknown) => node !== outside } });
  const focusIn = (event: unknown) => { i.keyboard.onToolbarFocusIn(event); };
  focusIn({ composedPath: () => [plain, inside] });
  assert.equal(i.tools.toolbarKey, 'italic', 'the first tool in the path inside the toolbar wins');
  focusIn({ composedPath: () => [plain] });
  focusIn({ composedPath: () => [outside] });
  assert.equal(i.tools.toolbarKey, 'italic', 'focus on a non-tool or on a tool outside this toolbar keeps the stop');
});

test('focus entering a tool whose key cannot be read hands the roving stop to Bold', context => {
  withPageGlobals(context);
  // Tools are found by their key attribute; this one claims the attribute but has no value to read.
  class UnreadableTool extends DoubleElement {
    override hasAttribute(): boolean { return true; }
    override getAttribute(): string | null { return null; }
  }
  const { i } = editor({ toolbarKey: 'italic', renderRoot: { contains: () => true } });
  i.keyboard.onToolbarFocusIn({ composedPath: () => [new UnreadableTool()] });
  assert.equal(i.tools.toolbarKey, 'bold');
});

test('a picked document file opens once, then focuses the document or the Open button, unless superseded', async () => {
  const outcomes: [string, DocxResult<unknown>, number, string[]][] = [
    ['accepted', { ok: true, value: { documentId: 'document', value: 0 } }, 0, ['editor']],
    ['refused', refusal('invalid-document'), 0, ['[part="open-button"]']],
    ['superseded', refusal('invalid-document'), 1, []],
  ];
  for (const [name, result, supersededBy, focused] of outcomes) {
    const calls: unknown[] = [];
    const file = { name: 'report.docx' };
    const { i, stub } = editor({ sourceReadSequence: 0 });
    // Opening a file always starts a new source read; a superseded one is followed by yet another.
    stub('open', async (picked: unknown) => { calls.push(picked); i.sourceReadSequence += 1 + supersededBy; return result; });
    stub('focusEditor', () => { calls.push('editor'); });
    i.renderRoot = { querySelector: (selector: string) => ({ focus: () => { calls.push(selector); } }) };
    const input = { value: 'C:\\fakepath\\report.docx', files: { item: () => file } };
    i.onFileSelected({ currentTarget: input });
    assert.equal(input.value, '', `${name}: the input is cleared so the same file can be picked again`);
    await flush();
    assert.deepEqual(calls, [file, ...focused], name);
  }
  const none = editor({ sourceReadSequence: 0 });
  let opened = 0;
  none.stub('recoverLostFocus', () => {});
  none.stub('open', async () => { opened++; return refusal('invalid-option'); });
  const cancelled = { value: 'x', files: { item: () => null } };
  none.i.onFileSelected({ currentTarget: cancelled });
  await flush();
  assert.deepEqual([opened, cancelled.value], [0, ''], 'cancelling the picker opens nothing');
  // With or without an event of its own, an abandoned picker looks for focus the page dropped.
  const lost = editor({ sourceReadSequence: 0 });
  const recoveries: [string, boolean][] = [];
  lost.stub('recoverLostFocus', ((selectors: string[], still: () => boolean) => { recoveries.push([selectors[0]!, still()]); }) as never);
  lost.i.onFileSelected({ currentTarget: { value: '', files: { item: () => null } } });
  (lost.i['onFilePickerDismissed'] as () => void)();
  lost.i['pendingAction'] = 'open';
  (lost.i['onFilePickerDismissed'] as () => void)();
  assert.deepEqual(recoveries.map(([, still]) => still), [true, true, false], 'a new prompt keeps its own focus');
  assert.match(recoveries[0]![0], /open-button/u);
});

// --- Edits that settle asynchronously ------------------------------------------------------------------

/** An editor whose public execution waits on the returned gate, recording refusals and closed panels. */
function settlingEditor(editError: DocxRefusalCode | null) {
  const owner = session();
  const gate = { resolve: (_result: DocxResult<unknown>) => {} };
  const trace = { refusals: [] as DocxRefusalCode[], hidden: 0, linkClosed: 0, focused: 0 };
  const { i, stub } = editor({ session: owner, editError });
  stub('execute', () => new Promise<DocxResult<unknown>>(resolve => { gate.resolve = resolve; }));
  stub('reportEditRefusal', (code: DocxRefusalCode) => { trace.refusals.push(code); i.editError = code; });
  stub('focusEditor', () => { trace.focused++; });
  stub('trackFocusReturn', () => {
    let cancelled = false;
    return { get cancelled() { return cancelled; }, cancel() { cancelled = true; } };
  });
  const popover = { open: true, hide: async () => { trace.hidden++; popover.open = false; } };
  stub('findEditorPopover', () => popover);
  stub('closeLinkEditor', () => { trace.linkClosed++; });
  return { i, gate, trace, popover };
}
const applied: DocxResult<unknown> = { ok: true, value: { documentId: 'document', value: 2 } };

test('a palette edit updates its swatch and closes only once the edit has applied', async () => {
  const success = settlingEditor('unsupported');
  const pending = (success.i.formatting['settlePopoverEdit'] as (edit: unknown, close: string | null) => Promise<void>)(
    { type: 'text-color', color: '#112233' }, 'text-color-popover');
  assert.notEqual(success.i.formatting['lastTextColor'], '#112233');
  success.gate.resolve(applied); await pending;
  assert.deepEqual([success.i.formatting['lastTextColor'], success.trace.hidden, success.i.editError], ['#112233', 1, null]);

  const failure = settlingEditor(null), before = failure.i.formatting['lastHighlight'];
  const refused = (failure.i.formatting['settlePopoverEdit'] as (edit: unknown, close: string | null) => Promise<void>)(
    { type: 'highlight', color: 'yellow' }, 'highlight-popover');
  failure.gate.resolve(refusal('stale-selection')); await refused;
  assert.deepEqual([failure.i.formatting['lastHighlight'], failure.trace.hidden, failure.trace.refusals], [before, 0, ['stale-selection']]);
});

test('applying or removing a link closes its editor only after the edit applied', async () => {
  for (const [edit, result, closed] of [[{ type: 'link', href: 'https://example.com/' }, applied, 1], [{ type: 'link', href: 'https://example.com/' }, refusal('unsupported'), 0],
    [{ type: 'remove-link' }, applied, 1], [{ type: 'remove-link' }, refusal('unsupported'), 0]] as const) {
    const { i, gate, trace } = settlingEditor(closed ? 'unsupported' : null);
    const pending = (i.formatting['settleLink'] as (edit: unknown) => Promise<void>)(edit);
    assert.equal(trace.linkClosed, 0, edit.type);
    gate.resolve(result); await pending;
    assert.equal(trace.linkClosed, closed, `${edit.type} ${result.ok}`);
  }
});

test('the review toggle closes its open panel, except for the click that follows the press that opened it', () => {
  for (const [openedByPointer, closes] of [[false, 1], [true, 0]] as const) {
    const trace = { closed: 0, shown: 0, focused: [] as string[] };
    const { i, stub } = editor({ documentPanel: 'review', reviewOpenedByPointer: openedByPointer });
    i.renderRoot = { querySelector: (selector: string) => ({ focus: () => { trace.focused.push(selector); } }) };
    stub('closeDocumentPanel', () => { trace.closed++; });
    stub('showDocumentPanel', () => { trace.shown++; });
    (i.panels['toggleDocumentPanel'] as (panel: string) => void)('review');
    assert.deepEqual([trace.closed, trace.shown, i.panels['reviewOpenedByPointer']], [closes, 0, false], String(openedByPointer));
    assert.deepEqual(trace.focused, openedByPointer ? ['[part="document-panel-heading"]'] : [], 'the press leaves focus on the toggle');
    (i.panels['toggleDocumentPanel'] as (panel: string) => void)('outline');
    assert.equal(trace.shown, 1);
  }
});

test('Escape inside the document panel closes it and returns focus to its toggle', context => {
  withPageGlobals(context);
  const trace = { closed: 0, focused: [] as string[] };
  const { i, stub } = chordEditor(idle, { documentPanel: 'checks' } as EditorState);
  i.renderRoot = { querySelector: (selector: string) => ({ focus: () => { trace.focused.push(selector); } }), contains: () => false };
  stub('closeDocumentPanel', () => { trace.closed++; });
  const { event, trace: keys } = keyEvent({ key: 'Escape', keyCode: 27 }, [new DoubleElement({ part: 'document-panel' })]);
  i.keyboard.onHostKeyDown(event);
  assert.deepEqual([trace.closed, trace.focused, keys.prevented], [1, ['#tool-checks'], 1]);
});

test('a stale replacement intent whose picker never reported back is released and re-enables replacement', () => {
  const next = { status: 'ready', revision: { documentId: 'document', value: 2 }, selection: { version: 4, kind: 'caret' }, activity: null };
  const owner = session({ snapshot: () => next });
  for (const [phase, resets] of [['reading', 1], ['idle', 1], ['replacing', 0]] as const) {
    let resetCount = 0;
    const { i, stub } = editor({ session: owner, currentSnapshot: null, replacementPhase: phase,
      imageReplacementIntent: { session: owner, revision: { documentId: 'document', value: 1 }, selectionVersion: 3, lease: { release() {} } } });
    stub('resetImageReplacement', () => { resetCount++; });
    stub('releaseToolbarSelection', () => {});
    i.isConnected = false;
    (i['syncSession'] as () => void)();
    assert.equal(resetCount, resets, phase);
  }
});

test('turning the resize ratio back on fits the height to the current width', () => {
  const { i } = editor({ imageIntent: { image: { widthPoints: 200, heightPoints: 100 } }, imageWidth: '50', imageHeight: '80', imageKeepRatio: false });
  (i.images['changeImageKeepRatio'] as (checked: boolean) => void)(true);
  assert.deepEqual([i.images['imageKeepRatio'], i.images['imageHeight']], [true, '25']);
  i.images['imageHeight'] = '70';
  (i.images['changeImageKeepRatio'] as (checked: boolean) => void)(false);
  assert.deepEqual([i.images['imageKeepRatio'], i.images['imageHeight']], [false, '70']);
});

test('an editor error announces the same specific explanation the error region shows', () => {
  const announced: string[] = [];
  const { i } = editor({ announcementsArmed: true, assertiveSink: { announce: (text: string) => { announced.push(text); } } });
  (i['reportError'] as (code: DocxRefusalCode) => void)('resource-limit');
  assert.equal(announced.length, 1);
  assert.equal(announced[0], (i['errorMessage'] as () => string)());
  assert.notEqual(announced[0], (i['localize'] as (key: string) => string)('docxEditorError'));
});

test('remembered command availability stays bounded however many distinct drafts are checked', () => {
  const { i } = editor({ currentSnapshot: { activity: null } });
  const usable = i.tools['usable'] as (key: string, availability: { enabled: boolean }) => boolean;
  for (let index = 0; index < 2000; index++) usable.call(i.tools, JSON.stringify({ type: 'link', href: 'x'.repeat(index) }), { enabled: true });
  assert.ok((i.tools['lastUsable'] as Map<string, boolean>).size <= 256);
});

test('activating another tool or pressing Escape resets idle or reading image replacement intents', context => {
  withPageGlobals(context);
  for (const [phase, resets] of [['idle', 1], ['reading', 1], ['replacing', 0]] as const) {
    let handoffResets = 0;
    const tool = new DoubleElement({ 'data-tool-key': 'bold' });
    const handoff = editor({
      replacementPhase: phase,
      imageReplacementIntent: { session: null, revision: null, selectionVersion: 1, lease: { release() {} } },
    });
    handoff.i.renderRoot = { contains: (node: unknown) => node === tool };
    handoff.stub('resetImageReplacement', () => { handoffResets++; });
    handoff.i.keyboard.handoffImageInsertion({ composedPath: () => [tool] } as unknown as Event);
    assert.equal(handoffResets, resets, `handoff ${phase}`);

    let escapeResets = 0;
    const escaped = editor({
      replacementPhase: phase,
      imageReplacementIntent: { session: null, revision: null, selectionVersion: 1, lease: { release() {} } },
    });
    escaped.i.renderRoot = { contains: () => false, querySelector: () => null };
    escaped.stub('resetImageReplacement', () => { escapeResets++; });
    escaped.i.keyboard.onHostKeyDown(keyEvent({ key: 'Escape' }).event);
    assert.equal(escapeResets, resets, `Escape ${phase}`);
  }
  const nonTool = editor({
    replacementPhase: 'reading',
    imageReplacementIntent: { session: null, revision: null, selectionVersion: 1, lease: { release() {} } },
  });
  let nonToolResets = 0;
  nonTool.i.renderRoot = { contains: () => true };
  nonTool.stub('resetImageReplacement', () => { nonToolResets++; });
  nonTool.i.keyboard.handoffImageInsertion({ composedPath: () => [new DoubleElement()] } as unknown as Event);
  assert.equal(nonToolResets, 0, 'non-tool pointerdown preserves replacement intent');
});

test('Escape belongs to an open popup before it dismisses the discard prompt', context => {
  withPageGlobals(context);
  for (const [name, commandsOpen, popupOpen, dismissed] of [['nothing open', false, false, true], ['a closed popup', false, false, true],
    ['an open tooltip', false, true, false], ['the open command palette', true, false, false]] as const) {
    const { i, stub } = chordEditor(idle, { pendingAction: 'new', commandsOpen,
      renderRoot: { querySelector: () => null, querySelectorAll: () => [{ open: popupOpen }], contains: () => false } } as EditorState);
    let focused = 0;
    stub('focusEditor', () => { focused++; });
    const { event, trace } = keyEvent({ key: 'Escape' }, [new DoubleElement()]);
    i.keyboard.onHostKeyDown(event);
    assert.deepEqual([i['pendingAction'], focused, trace.prevented], dismissed ? [null, 1, 1] : ['new', 0, 0], name);
  }
});

test('a held or modified Escape leaves the prompt, find bar, panel, link editor and toolbar alone', context => {
  withPageGlobals(context);
  const part = (name: string, state: object = {}) => Object.assign(new DoubleElement({ part: name }), state);
  for (const init of [{}, { repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }] as const) {
    const plain = Object.keys(init).length === 0;
    for (const [name, state, path] of [
      ['prompt', { pendingAction: 'new' }, []], ['find', { findOpen: true }, [part('find')]],
      ['panel', { documentPanel: 'checks' }, [part('document-panel')]], ['link', {}, [part('link-popover', { open: true })]],
      ['toolbar', {}, []],
    ] as [string, EditorState, unknown[]][]) {
      const { i, stub } = chordEditor(idle, { ...state,
        renderRoot: { querySelector: () => null, querySelectorAll: () => [], contains: () => false } } as EditorState);
      const handled: string[] = [];
      for (const method of ['focusEditor', 'closeDocumentPanel', 'closeLinkEditor', 'releaseToolbarSelection']) stub(method, () => { handled.push(method); });
      if (name === 'toolbar') stub('ownFocus', () => ({ closest: () => ({}) }));
      const { event, trace } = keyEvent({ key: 'Escape', ...init }, path);
      i.keyboard.onHostKeyDown(event);
      assert.deepEqual([handled.length > 0, trace.prevented], [plain, plain ? 1 : 0], `${name} ${JSON.stringify(init)}`);
    }
  }
  // Shift resizes a picture from its centre, so it can be down when Escape ends the drag.
  const drag = chordEditor(idle, { imageDrag: { pointerId: 1 } });
  let cancelled = 0;
  drag.stub('cancelImageDrag', () => { cancelled++; });
  drag.keydown(keyEvent({ key: 'Escape', shiftKey: true }).event);
  assert.equal(cancelled, 1);
});

test('Escape on the trigger of a closed link editor is left to its tooltip, then to the toolbar', context => {
  withPageGlobals(context);
  for (const tooltip of [true, false]) {
    const { i, stub } = chordEditor(idle, {
      renderRoot: { querySelector: () => null, querySelectorAll: () => [{ open: tooltip }], contains: () => false } } as EditorState);
    const handled: string[] = [];
    stub('closeLinkEditor', () => { handled.push('link'); }); stub('focusEditor', () => { handled.push('editor'); });
    stub('releaseToolbarSelection', () => {}); stub('ownFocus', () => ({ closest: () => ({}) }));
    const { event, trace } = keyEvent({ key: 'Escape' }, [new DoubleElement({ part: 'link-trigger' }), Object.assign(new DoubleElement({ part: 'link-popover' }), { open: false })]);
    i.keyboard.onHostKeyDown(event);
    assert.deepEqual([handled, trace.prevented], tooltip ? [[], 0] : [['editor'], 1]);
  }
});

test('Alt+F10 ignores auto-repeat and any further modifier', context => {
  withPageGlobals(context);
  for (const init of [{ repeat: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }] as const) {
    const { i, stub } = chordEditor();
    let retained = 0;
    stub('retainToolbarSelection', () => { retained++; });
    const { event, trace } = keyEvent({ key: 'F10', altKey: true, ...init }, [new DoubleElement()]);
    i.keyboard.onHostKeyDown(event);
    assert.deepEqual([retained, trace.prevented], [0, 0], JSON.stringify(init));
  }
});

test('a refused palette pick leaves no pending focus return; an applied one returns focus as its panel closes', async () => {
  for (const [result, expectedFocus] of [[applied, 1], [refusal('unsupported'), 0]] as const) {
    const { i, gate, trace } = settlingEditor(result.ok ? null : 'unsupported');
    const settled = (i.formatting['settlePopoverEdit'] as (edit: unknown, close: string) => Promise<void>)({ type: 'highlight', color: '#FFFF00' }, 'highlight-popover');
    gate.resolve(result); await settled;
    await flush();
    assert.equal(trace.focused, expectedFocus, String(result.ok));
    assert.equal(i.formatting['pickerFocusReturn'], false, 'settlePopoverEdit never leaks pickerFocusReturn');
  }
});

test('a palette applies only from an enabled swatch, by click or a plain Enter or Space', () => {
  const swatch = new DoubleElement({ part: 'swatch selected' }), disabled = new DoubleElement({ part: 'swatch', disabled: '' });
  const gap = new DoubleElement({ part: 'base' });
  const cases: [string, string, KeyInit, DoubleElement, boolean, boolean][] = [
    ['a click on a swatch', 'click', {}, swatch, false, true], ['a click on the padding', 'click', {}, gap, false, false],
    ['a click on a disabled swatch', 'click', {}, disabled, false, false], ['a click on a disabled picker', 'click', {}, swatch, true, false],
    ['Enter', 'keydown', { key: 'Enter' }, swatch, false, true], ['Space', 'keydown', { key: ' ' }, swatch, false, true],
    ['an arrow key', 'keydown', { key: 'ArrowRight' }, swatch, false, false], ['a repeated Enter', 'keydown', { key: 'Enter', repeat: true }, swatch, false, false],
    ['Control+Enter', 'keydown', { key: 'Enter', ctrlKey: true }, swatch, false, false], ['a composing Enter', 'keydown', { key: 'Enter', isComposing: true }, swatch, false, false],
  ];
  for (const [name, type, init, target, pickerDisabled, applies] of cases) {
    const { i } = editor();
    const picks: string[] = [];
    const { event } = keyEvent(init, [target, gap]);
    Object.assign(event, { type, currentTarget: { value: '#FF0000', disabled: pickerDisabled } });
    (i.formatting['onSwatchActivation'] as (event: Event, apply: (value: string) => void) => void)(event, value => { picks.push(value); });
    assert.deepEqual(picks, applies ? ['#FF0000'] : [], name);
  }
});

test('a closed link editor returns focus only for the same document and while the user has not moved it', async () => {
  for (const [change, expected] of [['none', 1], ['another document', 0], ['focus moved', 0], ['reopened', 0]] as const) {
    const popover = { open: false, hide: async () => {} };
    const { i, stub } = editor({ session: session() });
    const focus = { cancelled: false, cancel() { this.cancelled = true; } };
    let focused = 0;
    stub('findEditorPopover', () => popover);
    stub('trackFocusReturn', () => focus);
    stub('releaseToolbarSelection', () => {});
    stub('focusEditor', () => { focused++; });
    (i.formatting['closeLinkEditor'] as () => void)();
    if (change === 'another document') { i.session = session(); i.sourceReadSequence++; }
    if (change === 'focus moved') focus.cancelled = true;
    if (change === 'reopened') popover.open = true;
    await flush();
    assert.equal(focused, expected, change);
  }
});

test('a new document closes every tool panel and forgets the panel trigger', () => {
  const hidden: string[] = [];
  const { i, stub } = editor({ openPanelTrigger: 'tool-highlight', renderRoot: { querySelector: () => null } });
  stub('findEditorPopover', (part: string) => ({ hide: async () => { hidden.push(part); } }));
  (i['clearEditingDrafts'] as () => void)();
  for (const part of ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'link-popover']) assert.ok(hidden.includes(part), part);
  assert.equal(i.tools.openPanelTrigger, null);
});

test('an edit refused by an already lost session does not report the loss again', () => {
  for (const [status, code, events] of [['destroyed', 'destroyed', 0], ['ready', 'destroyed', 1], ['destroyed', 'unsupported', 1]] as const) {
    const { i, stub } = editor({ announcementsArmed: false });
    let emitted = 0;
    stub('snapshot', () => ({ status }));
    stub('emit', () => { emitted++; });
    (i['reportEditRefusal'] as (code: DocxRefusalCode) => void)(code);
    assert.deepEqual([emitted, i.editError], [events, code], `${status} ${code}`);
  }
});

test('events of the editor\'s own controls are contained, those of slotted content are not', () => {
  for (const nativeEvent of ['input', 'change', 'beforeinput', 'invalid'] as const) {
    assert.equal((innerEvents as readonly string[]).includes(nativeEvent), true, `innerEvents contains native ${nativeEvent}`);
  }
  const { i } = editor();
  const stop = i.keyboard.stopInnerEvent as ((event: unknown) => void) | undefined;
  assert.equal(typeof stop, 'function');
  const page = {}, inner = { host: { getRootNode: () => i.renderRoot } };
  for (const [name, root, stops] of [['own control', () => i.renderRoot, 1], ['nested in an own control', () => inner, 1], ['slotted', () => page, 0]] as const) {
    let stopped = 0;
    stop!({ composedPath: () => [{ getRootNode: root }], stopPropagation: () => { stopped++; } });
    assert.equal(stopped, stops, name);
  }
});

test('New that the application cancels returns focus to its button', async () => {
  const focused: string[] = [];
  const { i } = editor({ sourceReadSequence: 0, isConnected: true, openInProgress: false });
  (i as unknown as { hasUnsavedContent(): boolean }).hasUnsavedContent = () => true;
  (i as unknown as { emit(name: string): unknown }).emit = () => ({ defaultPrevented: true });
  i.renderRoot = { querySelector: (selector: string) => ({ hasAttribute: () => false, focus: () => { focused.push(selector); } }) };
  i.newFromToolbar();
  await flush();
  assert.equal(i.sourceReadSequence, 0);
  assert.deepEqual(focused, ['[part="new-button"]']);
});

test('refused New or Open falls back to commands-button when file-actions hides file buttons', async () => {
  const focused: string[] = [];
  const { i, stub } = editor({ sourceReadSequence: 0 });
  stub('newDocument', async () => { i.sourceReadSequence += 1; return refusal('open-failed'); });
  i.renderRoot = {
    querySelector: (selector: string) => selector === '[part="commands-button"]:not([disabled])'
      ? { hasAttribute: () => false, focus: () => { focused.push(selector); } }
      : null,
  };
  i.newFromToolbar();
  await flush();
  assert.deepEqual(focused, ['[part="commands-button"]:not([disabled])']);

  focused.length = 0;
  stub('open', async () => { i.sourceReadSequence += 1; return refusal('invalid-document'); });
  i.onFileSelected({ currentTarget: { value: 'a.docx', files: { item: () => ({ name: 'a.docx' }) } } });
  await flush();
  assert.deepEqual(focused, ['[part="commands-button"]:not([disabled])']);
});
