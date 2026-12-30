import assert from 'node:assert/strict';
import test from 'node:test';
import { LyraDocxEditor } from './docx-editor.class.js';
import { provideDocumentControls } from './editor-controls.js';
import type { EditorControllers } from './editor-controllers.js';
import type { EditorKeyboard } from './editor-keyboard.js';
import type { EditorTools } from './editor-tools.js';
import { flush, session } from '../../test/docx-editor-harness.js';
import type { DocxSession } from './types.js';

interface LazyHost {
  isConnected: boolean;
  openInProgress: boolean;
  session: DocxSession | null;
  currentSnapshot: unknown;
  sourceReadSequence: number;
  renderRoot: unknown;
  mount: unknown;
  controllers: EditorControllers;
  keyboard: EditorKeyboard;
  tools: EditorTools;
}

function lazyEditor(overrides: Partial<LazyHost> = {}): LazyHost {
  const element = new LyraDocxEditor();
  Object.defineProperty(element, 'isConnected', { value: true, writable: true, configurable: true });
  Object.defineProperty(element, 'updateComplete', { get: () => Promise.resolve(true), configurable: true });
  Object.defineProperty(element, 'ownerDocument', {
    value: {
      addEventListener() {},
      removeEventListener() {},
      defaultView: { addEventListener() {}, removeEventListener() {} },
    },
    configurable: true,
  });
  const host = element as unknown as LazyHost;
  host.renderRoot = { querySelector: () => null, querySelectorAll: () => [] };
  Object.assign(host, overrides);
  return host;
}

test('EditorControllers lazily loads search, panels and commands and caches loaded instances', async () => {
  provideDocumentControls({
    'command-palette': async () => {},
    input: async () => {},
    checkbox: async () => {},
    textarea: async () => {},
  });
  const host = lazyEditor();
  const { controllers } = host;
  assert.equal(controllers.panels, null);
  assert.equal(controllers.search, null);
  assert.equal(controllers.commands, null);

  const [p1, s1, c1] = await Promise.all([controllers.ensurePanels(), controllers.ensureSearch(), controllers.ensureCommands()]);
  assert.equal(await controllers.ensurePanels(), p1);
  assert.equal(await controllers.ensureSearch(), s1);
  assert.equal(await controllers.ensureCommands(), c1);
});

test('EditorControllers lazy openCommands enforces guards, handles stale owners/rejections, and opens once loaded', async () => {
  provideDocumentControls({ 'command-palette': async () => {} });
  let releases = 0;
  const makeLease = () => {
    let done = false;
    return { release() { if (!done) { done = true; releases++; } } };
  };
  const makeSession = () => session({
    can: () => ({ enabled: true }),
    snapshot: () => ({ status: 'ready', revision: { documentId: 'doc', value: 1 }, selection: { kind: 'caret', version: 2 }, composing: false, activity: null, readOnly: false }),
    retainSelection: () => ({ ok: true, value: makeLease() }),
  });

  // Early returns when disconnected, composing, busy, or openInProgress.
  const blocked = lazyEditor({
    isConnected: false,
    session: makeSession(),
    currentSnapshot: { status: 'ready', composing: false, activity: null },
  });
  blocked.controllers.openCommands();
  assert.equal(blocked.controllers.commands, null);

  // Immediately stale owner releases retained lease without starting async load.
  const owner = makeSession();
  const staleImmediate = lazyEditor({
    session: owner,
    currentSnapshot: { status: 'ready', composing: false, activity: null },
  });
  staleImmediate.tools.doc.commandOwnerCurrent = () => false;
  staleImmediate.controllers.openCommands();
  assert.equal(releases, 1);

  // Successful lazy open calls commands.openCommands(intent).
  const okHost = lazyEditor({
    session: owner,
    currentSnapshot: { status: 'ready', composing: false, activity: null },
  });
  okHost.controllers.openCommands();
  await flush();
  await flush();
  assert.ok(okHost.controllers.commands);

  // Stale generation during async load releases retained lease and does not open.
  const staleAsync = lazyEditor({
    session: owner,
    currentSnapshot: { status: 'ready', composing: false, activity: null },
  });
  const beforeStale = releases;
  staleAsync.controllers.openCommands();
  staleAsync.controllers.clearDrafts();
  await flush();
  await flush();
  assert.equal(releases, beforeStale + 1);

  // Rejected ensureCommands releases retained lease cleanly.
  const rejectedHost = lazyEditor({
    session: owner,
    currentSnapshot: { status: 'ready', composing: false, activity: null },
  });
  const beforeReject = releases;
  rejectedHost.controllers.ensureCommands = () => Promise.reject(new Error('chunk failed'));
  rejectedHost.controllers.openCommands();
  await flush();
  assert.equal(releases, beforeReject + 1);
});

test('EditorControllers lazy showFind and showDocumentPanel cover pointer handoff, guards, stale owners, and rejections', async () => {
  provideDocumentControls({ input: async () => {}, checkbox: async () => {}, textarea: async () => {} });
  let releases = 0;
  const makeLease = () => {
    let done = false;
    return { release() { if (!done) { done = true; releases++; } } };
  };
  const readySnapshot = { status: 'ready', revision: { documentId: 'doc', value: 1 }, selection: { kind: 'text', version: 3 }, composing: false, activity: null, readOnly: false };
  const owner = session({
    snapshot: () => readySnapshot,
    retainSelection: () => ({ ok: true, value: makeLease() }),
    outline: () => ({ ok: true, value: { revision: readySnapshot.revision, items: [], truncated: false } }),
    inspectDocument: () => ({ ok: true, value: { revision: readySnapshot.revision, issues: [], truncated: false } }),
    review: () => ({ ok: true, value: { revision: readySnapshot.revision, items: [], truncated: false, hasUnsupported: false, trackingSupported: true, enabled: false, author: null } }),
  });

  // showFind returns early when cannot navigate, then lazily loads and opens search when ready.
  const findHost = lazyEditor({ session: null, currentSnapshot: null });
  findHost.controllers.showFind();
  assert.equal(findHost.controllers.search, null);
  findHost.session = owner;
  findHost.currentSnapshot = readySnapshot;
  findHost.controllers.showFind();
  await flush();
  await flush();
  assert.ok((findHost.controllers.search as unknown as { findOpen: boolean } | null)?.findOpen);

  // showDocumentPanel releases original lease when cannot navigate.
  const noNav = lazyEditor({ session: null, currentSnapshot: null });
  const beforeNoNav = releases;
  noNav.controllers.showDocumentPanel('review', { session: owner, revision: readySnapshot.revision, selectionVersion: 3, lease: makeLease() });
  assert.equal(releases, beforeNoNav + 1);

  // showDocumentPanel for review releases lease when owner immediately changes.
  const staleOwner = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  staleOwner.tools.doc.commandOwnerCurrent = () => false;
  const beforeStaleOwner = releases;
  staleOwner.controllers.showDocumentPanel('review');
  assert.equal(releases, beforeStaleOwner + 1);

  // showDocumentPanel for non-review releases original intent lease and opens outline lazily.
  const outlineHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  const beforeOutline = releases;
  outlineHost.controllers.showDocumentPanel('outline', { session: owner, revision: readySnapshot.revision, selectionVersion: 3, lease: makeLease() });
  assert.equal(releases, beforeOutline + 1);
  await flush();
  await flush();
  assert.equal(outlineHost.controllers.panels?.documentPanel, 'outline');

  // onPanelPointerDown + onTogglePanel before panels loads records pendingReviewPointer and hands it off.
  const pointerHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  pointerHost.controllers.onPanelPointerDown('review');
  pointerHost.controllers.onTogglePanel('review');
  pointerHost.controllers.onTogglePanel('review');
  await flush();
  await flush();
  assert.ok(pointerHost.controllers.panels);

  // onPanelPointerDown('review') alone preserves pendingReviewPointer until ensurePanels resolves, and subsequent calls forward to loaded panels.
  const pointerOnly = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  pointerOnly.controllers.onPanelPointerDown('review');
  await flush();
  await flush();
  assert.equal(pointerOnly.controllers.panels?.reviewOpenedByPointer, true);
  pointerOnly.controllers.onPanelPointerDown('outline');
  assert.equal(pointerOnly.controllers.panels?.documentPanel, 'outline');

  // Stale generation and rejected ensurePanels release the pending review intent lease.
  const stalePanel = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  const beforeStalePanel = releases;
  stalePanel.controllers.showDocumentPanel('review');
  stalePanel.controllers.clearDrafts();
  await flush();
  await flush();
  assert.equal(releases, beforeStalePanel + 1);

  const rejectPanel = lazyEditor({ session: owner, currentSnapshot: readySnapshot });
  const beforeRejectPanel = releases;
  rejectPanel.controllers.ensurePanels = () => Promise.reject(new Error('offline'));
  rejectPanel.controllers.showDocumentPanel('review');
  await flush();
  assert.equal(releases, beforeRejectPanel + 1);
});

test('a command palette that still loads can be canceled, before and after its code arrives', async () => {
  let deliver = () => {};
  const control = new Promise<void>(resolve => { deliver = resolve; });
  provideDocumentControls({ 'command-palette': () => control });
  let releases = 0;
  const snapshot = { status: 'ready', revision: { documentId: 'doc', value: 1 }, selection: { kind: 'caret', version: 2 }, composing: false, activity: null, readOnly: false };
  const owner = session({
    can: () => ({ enabled: true }),
    snapshot: () => snapshot,
    retainSelection: () => ({ ok: true, value: { release() { releases++; } } }),
  });
  let opened = 0;
  const palette = { open: false, openPalette() { opened++; this.open = true; }, close() { this.open = false; } };
  const { controllers } = lazyEditor({ session: owner, currentSnapshot: snapshot,
    renderRoot: { querySelector: (selector: string) => selector.includes('command-palette') ? palette : null, querySelectorAll: () => [] } });
  assert.equal(controllers.cancelCommandsOpening(), false, 'nothing was asked for');

  // Canceled while the code of the commands loads.
  controllers.openCommands();
  assert.equal(controllers.cancelCommandsOpening(), true);
  assert.equal(releases, 1);
  assert.equal(controllers.cancelCommandsOpening(), false, 'a request is canceled once');

  // Canceled while only the palette loads.
  await controllers.ensureCommands();
  controllers.openCommands();
  assert.equal(controllers.cancelCommandsOpening(), true);
  assert.equal(releases, 2);

  deliver();
  for (let turn = 0; turn < 4; turn++) await flush();
  assert.equal(opened, 0, 'a canceled palette stays closed');

  controllers.openCommands();
  for (let turn = 0; turn < 4; turn++) await flush();
  assert.equal(opened, 1, 'the next request opens it');
  assert.equal(controllers.cancelCommandsOpening(), false, 'an open palette closes itself');
});

test('a tool whose controls or code do not load stays closed, is announced, and opens on the next request', async () => {
  let online = false;
  const control = () => online ? Promise.resolve() : Promise.reject(new Error('offline'));
  provideDocumentControls({ 'command-palette': control, input: control, checkbox: control, textarea: control });
  const spoken: string[] = [];
  const snapshot = { status: 'ready', revision: { documentId: 'doc', value: 1 }, selection: { kind: 'text', version: 3 }, composing: false, activity: null, readOnly: false };
  const owner = session({
    snapshot: () => snapshot,
    can: () => ({ enabled: true }),
    retainSelection: () => ({ ok: true, value: { release() {} } }),
    review: () => ({ ok: true, value: { revision: snapshot.revision, items: [], truncated: false, hasUnsupported: false, trackingSupported: true, enabled: false, author: null } }),
  });
  const host = lazyEditor({ session: owner, currentSnapshot: snapshot });
  Object.assign(host, { announcementsArmed: true, assertiveSink: { announce: (text: string) => { spoken.push(text); return true; }, release() {} } });
  const { controllers } = host;
  const settle = async () => { for (let turn = 0; turn < 4; turn++) await flush(); };

  controllers.openCommands();
  await settle();
  assert.equal(spoken.length, 1);
  assert.ok(spoken[0]);
  // The palette's own controller loaded, so ask through it as the next request does.
  controllers.showFind();
  await settle();
  assert.equal(spoken.length, 2);
  assert.equal((controllers.search as unknown as { findOpen: boolean }).findOpen, false);
  controllers.onPanelPointerDown('review');
  await settle();
  assert.equal(spoken.length, 3);
  assert.equal(controllers.panels?.documentPanel ?? null, null);
  assert.equal(controllers.panels?.reviewOpenedByPointer ?? false, false);

  online = true;
  controllers.showFind();
  await settle();
  assert.equal((controllers.search as unknown as { findOpen: boolean }).findOpen, true);
  assert.equal(spoken.length, 3);
});

test('ensureToolbar loads only visible toolbar controllers and supports preloading before attaching', async () => {
  const host = lazyEditor();
  await host.controllers.ensureToolbar(false);
  assert.equal(host.controllers.formatting, null, 'preload defers controller instantiation until attachToolbar');
  assert.equal(host.controllers.tables, null, 'tables stay unattached until attachToolbar');
  assert.equal(host.controllers.images, null, 'images stay unattached until attachToolbar');
  assert.equal(host.controllers.insertion, null, 'insertion stays unattached until attachToolbar');

  host.controllers.attachToolbar();
  assert.ok(host.controllers.formatting, 'formatting attached');
  assert.ok(host.controllers.tables, 'tables attached');
  assert.ok(host.controllers.images, 'images attached');
  assert.ok(host.controllers.insertion, 'insertion attached');
  assert.equal(host.controllers.panels, null, 'panels stay lazy until requested');
  assert.equal(host.controllers.search, null, 'search stays lazy until requested');
  assert.equal(host.controllers.commands, null, 'commands stay lazy until requested');
});

test('shortcuts and clicks arriving before panels, search, or commands load are never lost and load deferred controls', async () => {
  const loadedControls: string[] = [];
  const trackControl = (name: string) => async () => { loadedControls.push(name); };
  provideDocumentControls({
    'command-palette': trackControl('command-palette'),
    input: trackControl('input'),
    checkbox: trackControl('checkbox'),
    textarea: trackControl('textarea'),
  });

  const readySnapshot = {
    status: 'ready',
    revision: { documentId: 'doc', value: 1 },
    selection: { kind: 'text', version: 3 },
    composing: false,
    activity: null,
    readOnly: false,
    image: { widthPoints: 120, heightPoints: 80 },
  };
  const owner = session({
    can: () => ({ enabled: true }),
    snapshot: () => readySnapshot,
    retainSelection: () => ({ ok: true, value: { release() {} } }),
    outline: () => ({ ok: true, value: { revision: readySnapshot.revision, items: [], truncated: false } }),
    inspectDocument: () => ({ ok: true, value: { revision: readySnapshot.revision, diagnostics: [], capabilities: [], truncated: false } }),
    review: () => ({ ok: true, value: { revision: readySnapshot.revision, items: [], truncated: false, hasUnsupported: false, trackingSupported: true, enabled: false, author: null } }),
    imageDescription: () => ({ ok: true, value: { title: 'Chart', description: 'Quarterly chart' } }),
  });

  // 1) Ctrl+F shortcut dispatched before search loads opens Find and loads checkbox.
  class FakeNode {}
  class FakeElement extends FakeNode {
    getAttribute(): string | null { return null; }
  }
  const prevNode = Object.getOwnPropertyDescriptor(globalThis, 'Node');
  const prevHtml = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
  Object.defineProperty(globalThis, 'Node', { value: FakeNode, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: FakeElement, configurable: true, writable: true });
  try {
    const mount = Object.assign(new FakeElement(), { contains: () => false });
    const shortcutFindHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot, mount });
    await shortcutFindHost.controllers.ensureToolbar();
    assert.equal(shortcutFindHost.controllers.search, null);
    let findPrevented = false;
    shortcutFindHost.keyboard.onHostKeyDown({
      key: 'f',
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      isComposing: false,
      keyCode: 70,
      defaultPrevented: false,
      composedPath: () => [mount],
      preventDefault() { findPrevented = true; },
      stopPropagation() {},
    } as unknown as KeyboardEvent);
    assert.equal(findPrevented, true, 'Ctrl+F is handled before search loads');
    for (let turn = 0; turn < 4; turn++) await flush();
    assert.equal((shortcutFindHost.controllers.search as { findOpen?: boolean } | null)?.findOpen, true, 'Ctrl+F opens Find after lazy load');
    assert.equal(loadedControls.includes('checkbox'), true, 'Find loads checkbox on demand');

    // 2) Ctrl+K shortcut dispatched before commands loads opens command palette.
    const palette = { open: false, openPalette() { this.open = true; }, close() { this.open = false; } };
    const shortcutCmdHost = lazyEditor({
      session: owner,
      currentSnapshot: readySnapshot,
      mount,
      renderRoot: { querySelector: (selector: string) => selector.includes('command-palette') ? palette : null, querySelectorAll: () => [] },
    });
    await shortcutCmdHost.controllers.ensureToolbar();
    assert.equal(shortcutCmdHost.controllers.commands, null);
    let cmdPrevented = false;
    shortcutCmdHost.keyboard.onHostKeyDown({
      key: 'k',
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      isComposing: false,
      keyCode: 75,
      defaultPrevented: false,
      composedPath: () => [mount],
      preventDefault() { cmdPrevented = true; },
      stopPropagation() {},
    } as unknown as KeyboardEvent);
    assert.equal(cmdPrevented, true, 'Ctrl+K is handled before commands loads');
    for (let turn = 0; turn < 6; turn++) await flush();
    assert.equal((shortcutCmdHost.controllers.commands as { commandsOpen?: boolean } | null)?.commandsOpen, true, 'Ctrl+K opens commands after lazy load');
    assert.equal(palette.open, true, 'command palette opened');

    // 3) Click on Find toggle before search loads is not lost.
    const clickFindHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot, mount });
    await clickFindHost.controllers.ensureToolbar();
    assert.equal(clickFindHost.controllers.search, null);
    const formattingSearch = (clickFindHost.controllers.formatting as unknown as { search: { showFind(): void } }).search;
    formattingSearch.showFind();
    for (let turn = 0; turn < 4; turn++) await flush();
    assert.equal((clickFindHost.controllers.search as { findOpen?: boolean } | null)?.findOpen, true, 'Find click opens Find after lazy load');

    // 4) Pointerdown + click on Commands button arriving while commands load is not lost.
    const clickCmdPalette = { open: false, openPalette() { this.open = true; }, close() { this.open = false; } };
    let deliverCommands!: () => void;
    const commandsGate = new Promise<void>(resolve => { deliverCommands = resolve; });
    const clickCmdHost = lazyEditor({
      session: owner,
      currentSnapshot: readySnapshot,
      mount,
      renderRoot: { querySelector: (selector: string) => selector.includes('command-palette') ? clickCmdPalette : null, querySelectorAll: () => [] },
    });
    await clickCmdHost.controllers.ensureToolbar();
    const realEnsureCommands = clickCmdHost.controllers.ensureCommands.bind(clickCmdHost.controllers);
    clickCmdHost.controllers.ensureCommands = async () => { await commandsGate; return realEnsureCommands(); };
    clickCmdHost.controllers.openCommands();
    clickCmdHost.controllers.openCommands();
    deliverCommands();
    for (let turn = 0; turn < 6; turn++) await flush();
    assert.equal(clickCmdPalette.open, true, 'Commands pointerdown+click opens palette after lazy load');

    // 5) Pointerdown + click on Review panel arriving while panels load opens Review and loads textarea.
    loadedControls.length = 0;
    provideDocumentControls({ input: trackControl('input'), textarea: trackControl('textarea'), checkbox: trackControl('checkbox') });
    let deliverPanels!: () => void;
    const panelsGate = new Promise<void>(resolve => { deliverPanels = resolve; });
    const clickPanelHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot, mount });
    await clickPanelHost.controllers.ensureToolbar();
    assert.equal(clickPanelHost.controllers.panels, null);
    const realEnsurePanels = clickPanelHost.controllers.ensurePanels.bind(clickPanelHost.controllers);
    clickPanelHost.controllers.ensurePanels = async () => { await panelsGate; return realEnsurePanels(); };
    clickPanelHost.controllers.onPanelPointerDown('review');
    clickPanelHost.controllers.onTogglePanel('review');
    deliverPanels();
    for (let turn = 0; turn < 6; turn++) await flush();
    assert.equal((clickPanelHost.controllers.panels as { documentPanel?: string | null } | null)?.documentPanel, 'review', 'Review pointerdown+click opens panel after lazy load');
    assert.equal(loadedControls.includes('textarea'), true, 'Review loads textarea on demand');

    // 6) Outline and Checks panel clicks arriving before panels load open cleanly.
    const outlineHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot, mount });
    await outlineHost.controllers.ensureToolbar();
    assert.equal(outlineHost.controllers.panels, null);
    outlineHost.controllers.onTogglePanel('outline');
    for (let turn = 0; turn < 4; turn++) await flush();
    assert.equal((outlineHost.controllers.panels as { documentPanel?: string | null } | null)?.documentPanel, 'outline', 'Outline click opens panel after lazy load');

    const checksHost = lazyEditor({ session: owner, currentSnapshot: readySnapshot, mount });
    await checksHost.controllers.ensureToolbar();
    checksHost.controllers.onTogglePanel('checks');
    for (let turn = 0; turn < 4; turn++) await flush();
    assert.equal((checksHost.controllers.panels as { documentPanel?: string | null } | null)?.documentPanel, 'checks', 'Checks click opens panel after lazy load');
  } finally {
    if (prevNode) Object.defineProperty(globalThis, 'Node', prevNode);
    else delete (globalThis as { Node?: unknown }).Node;
    if (prevHtml) Object.defineProperty(globalThis, 'HTMLElement', prevHtml);
    else delete (globalThis as { HTMLElement?: unknown }).HTMLElement;
  }
});
