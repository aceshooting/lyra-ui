import { claimDocumentRuntime } from './runtime-diagnostics.js';
import { getActiveNativeModal, isPageHelperRegion } from './native-modal-context.js';
import { activateNonmodalOverlay } from './nonmodal-overlay-manager.js';
import {
  scheduleDeferredFocusReturn,
  type DeferredFocusReturnPass,
  type DeferredFocusReturnRequest,
} from './deferred-focus-return.js';
import type { RenderedStateController } from './rendered-state.js';
import { acquireScrollLock } from './scroll-lock.js';
import {
  acquireOverlayRoutingSuspension,
  activateOverlayStack,
  observeOverlayStack,
  type OverlayStackEntrySnapshot,
  type OverlayStackSnapshot,
} from './overlay-stack.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import { isShadowRootNode } from './dom-guards.js';
import {
  assignedSlotOf,
  childrenOf,
  getRootNodeOf,
  hasAttributeOf,
  nodeTypeOf,
  parentNodeOf,
  toggleAttributeOf,
} from './safe-dom-read.js';

/** A fixed return target or a live target resolved after modal resources have been released. */
export type OverlayRestoreFocusTarget = HTMLElement | null | (() => HTMLElement | null);

export interface OverlayActivationOptions {
  /** The custom-element host that owns this overlay. */
  host: HTMLElement;
  /** Resolves the current dialog/panel element after each render. */
  panel: () => HTMLElement | null;
  /**
   * Resolves the subtree that remains interactive while this entry is modal. Defaults to `host`.
   * Use this when the stack-owning host also contains application siblings outside the panel.
   */
  modalRoot?: (() => HTMLElement | null) | undefined;
  /** Additional component-owned helper roots that share the panel's inert and focus scope. */
  auxiliaryRoots?: (() => readonly HTMLElement[]) | undefined;
  /** Dismisses the overlay with its component-specific Escape reason/event. */
  onEscape: () => void;
  /** Dismisses the overlay with its component-specific backdrop reason/event. */
  onBackdrop?: (() => void) | undefined;
  /** Optional component-specific initial target, such as an intentionally safe default action. */
  preferredInitialFocus?: (() => HTMLElement | null) | undefined;
  /** One-shot veto immediately before the manager's first automatic focus movement. */
  beforeInitialFocus?: (() => boolean) | undefined;
  /** Override the captured focus-return target with a fixed element or post-cleanup resolver. */
  restoreFocusTo?: OverlayRestoreFocusTarget | undefined;
  /** Defaults to true. Nonmodal popups share ordering without inerting the page. */
  modal?: boolean | undefined;
  /** Defaults to true. Set false for popups that allow native Tab to leave. */
  trapFocus?: boolean | undefined;
  /** Optional non-trapping Tab lifecycle, called without preventing the event. */
  onTab?: (() => void) | undefined;
  /** Temporarily releases stack ownership while the resolved panel generates no layout box. */
  suspendWhenUnrendered?: boolean | undefined;
  /** Ref-counts a document scroll lock for exactly as long as this entry is registered. */
  lockScroll?: boolean | undefined;
  /** With `lockScroll`: the document's scrollbar width in pixels (`innerWidth` minus the root
   *  element's `clientWidth`), when the caller already read it earlier in the same task. It saves a
   *  second layout on the first lock; a later registration reads it again. */
  scrollbarWidth?: number | undefined;
  /** Resolved after the synchronous focus return of a restoring close: the deferred pass for a
   *  target the host only re-shows afterward, or `undefined` to skip it. A pass still pending for
   *  the host is abandoned by every activation and deactivation. */
  deferredReturn?: (() => DeferredFocusReturnPass | undefined) | undefined;
}

/** What the components of this library can add to the options of {@link activateOverlay}. */
interface OwnedOverlayActivationOptions extends OverlayActivationOptions {
  /** Asked before `preferredInitialFocus`, for a target that the caller has just found focusable. */
  availableInitialFocus?: (() => HTMLElement | null) | undefined;
}

export interface OverlayDeactivateOptions {
  /** Defaults to true. Explicit outside-pointer paths can suppress restoration. With `false`, a
   *  topmost entry that closes hands focus to the surviving top overlay only when its own panel held
   *  focus, or when that overlay traps focus; focus that sat elsewhere is left where it is. */
  restoreFocus?: boolean | undefined;
  /** Defaults to false. Skips releasing this entry's scroll lock as part of deactivation and
   *  returns the release function instead, so a component with a visible exit animation can hold
   *  the lock until that animation actually finishes rather than the instant it starts closing.
   *  Ignored (returns `undefined`) when this entry never requested `lockScroll`. */
  deferScrollLockRelease?: boolean | undefined;
}

export interface OverlayHandle {
  /** Moves focus inside unless focus is already within the current panel. */
  focusInitial(): void;
  /** Moves focus only when the panel contains an `[autofocus]` target. Returns whether it did, so
   *  a nonmodal overlay that deliberately leaves focus alone can still honour an explicit
   *  `autofocus` in its content without stealing focus in every other case. */
  focusAutofocus(): boolean;
  /** Replaces the eventual focus-return target without unregistering or reordering the overlay. */
  updateRestoreFocusTo(target: OverlayRestoreFocusTarget): void;
  /** Removes the overlay permanently. Safe to call repeatedly. Returns the deferred scroll-lock
   *  release function when `deferScrollLockRelease` was requested and a lock was actually held. */
  deactivate(options?: OverlayDeactivateOptions): (() => void) | undefined;
  /** Temporarily unregisters during disconnect, preserving the original return target. */
  suspend(): void;
  /** Re-registers a suspended overlay in its current `ownerDocument`. */
  resume(): void;
  /** Whether this overlay currently owns Escape, Tab, and backdrop dismissal. */
  isTopmost(): boolean;
  /** Whether this handle still represents an active or temporarily suspended overlay. */
  isActive(): boolean;
  /** Runs the backdrop callback only when this overlay is topmost. */
  dismissBackdrop(): boolean;
}

interface ExternalModalSuspensionEntry {
  root: HTMLElement;
  active: boolean;
  releaseRouting: () => void;
  state: ModalDocumentState;
}

interface ModalDocumentState {
  document: Document;
  snapshot: OverlayStackSnapshot;
  registrations: number;
  externalModalSuspensions: Set<ExternalModalSuspensionEntry>;
  inerted: Map<HTMLElement, boolean>;
  pendingInertWrites: Map<HTMLElement, boolean[]>;
  observer?: MutationObserver;
  observerCtor?: typeof MutationObserver;
  observedRoots: Set<Document | ShadowRoot>;
  onSlotChange: (event: Event) => void;
  /** Parents whose direct children the last pass classified; a childList record elsewhere is irrelevant. */
  allowedParents: Set<ParentNode>;
  inertUpdateQueued: boolean;
  started: boolean;
  unsubscribeStack?: () => void;
  idleCancel?: () => void;
}

interface RenderedStateSlot {
  controller?: RenderedStateController;
  panel: () => HTMLElement | null;
  onChange?: (rendered: boolean) => void;
  active: boolean;
  lastRendered?: boolean;
}

type RenderedStateCtor = typeof import('./rendered-state.js')['RenderedStateController'];
let renderedStateCtor: RenderedStateCtor | undefined;
let renderedStateLoad: Promise<RenderedStateCtor | undefined> | undefined;

function loadRenderedStateController(): Promise<RenderedStateCtor | undefined> {
  renderedStateLoad ??= import('./rendered-state.js').then(
    (mod) => (renderedStateCtor = mod.RenderedStateController),
    () => {
      renderedStateLoad = undefined;
      return undefined;
    },
  );
  return renderedStateLoad;
}

function hasRenderedLayoutBoxSync(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (typeof element.checkVisibility === 'function' && element.checkVisibility()) return true;
  return element.getClientRects().length > 0;
}

const EMPTY_STACK: OverlayStackSnapshot = {
  entries: [],
};
const modalStates = new WeakMap<Document, ModalDocumentState>();
const renderedStateSlots = new WeakMap<HTMLElement, RenderedStateSlot>();

/** The host's authored inert state, excluding this manager's temporary background lease. */
export function authoredOverlayInert(host: HTMLElement): boolean {
  const state = modalStates.get(host.ownerDocument);
  if (!state || !state.started) return host.inert;
  const records = state.observer?.takeRecords();
  if (records?.length) handleMutations(state, records);
  return state.inerted.get(host) ?? host.inert;
}

function modalStateFor(doc: Document): ModalDocumentState {
  claimDocumentRuntime(doc);
  const existing = modalStates.get(doc);
  if (existing) return existing;
  const state: ModalDocumentState = {
    document: doc,
    snapshot: EMPTY_STACK,
    registrations: 0,
    externalModalSuspensions: new Set(),
    inerted: new Map(),
    pendingInertWrites: new Map(),
    observedRoots: new Set(),
    // A slot can lose its modal to a renamed or manually assigned slot without any
    // change to the light DOM. Only slots on the previous interactive path matter.
    onSlotChange: (event) => {
      if (state.allowedParents.has(event.target as ParentNode)) scheduleInertUpdate(state);
    },
    allowedParents: new Set(),
    inertUpdateQueued: false,
    started: false,
  };
  modalStates.set(doc, state);
  return state;
}

function scheduleInertUpdate(state: ModalDocumentState): void {
  if (state.inertUpdateQueued) return;
  state.inertUpdateQueued = true;
  queueMicrotask(() => {
    state.inertUpdateQueued = false;
    if (!state.started) return;
    applyTopmostInert(state);
  });
}

function pruneExternalModalSuspensions(state: ModalDocumentState): boolean {
  let changed = false;
  for (const entry of state.externalModalSuspensions) {
    if (entry.root.isConnected && entry.root.ownerDocument === state.document) continue;
    entry.active = false;
    state.externalModalSuspensions.delete(entry);
    entry.releaseRouting();
    changed = true;
  }
  return changed;
}

/**
 * Collects every active overlay root and its composed ancestors once per mutation batch, stopping
 * at already-visited nodes so K stacked overlays cost O(K + depth) rather than O(K * M * depth).
 */
function buildStackRootAncestors(state: ModalDocumentState): Set<Node> {
  const ancestors = new Set<Node>();
  const addChain = (root: Element | null | undefined): void => {
    for (let current = root; current && !ancestors.has(current); current = flattenedParentElement(current)) {
      ancestors.add(current);
    }
  };
  for (const entry of state.snapshot.entries) {
    addChain(entry.host);
    addChain(entry.modalRoot?.());
    for (const auxiliary of entry.auxiliaryRoots?.() ?? []) addChain(auxiliary);
  }
  return ancestors;
}

/** Whether a childList record added or removed an element holding an active overlay's roots. */
function movesStackHost(ancestors: ReadonlySet<Node>, record: MutationRecord): boolean {
  if (ancestors.size === 0) return false;
  for (let index = 0; index < record.addedNodes.length; index++) {
    const node = record.addedNodes[index]!;
    if (nodeTypeOf(node) === 1 && ancestors.has(node)) return true;
  }
  for (let index = 0; index < record.removedNodes.length; index++) {
    const node = record.removedNodes[index]!;
    if (nodeTypeOf(node) === 1 && ancestors.has(node)) return true;
  }
  return false;
}

/**
 * Links each `inert` attribute record to the next `inert` record for the same target in a single
 * reverse pass so `recordInertChange` resolves intermediate writes in O(1) instead of O(R).
 */
function buildNextInertRecords(records: readonly MutationRecord[]): Map<number, MutationRecord> | undefined {
  let nextByIndex: Map<number, MutationRecord> | undefined;
  let latestByTarget: Map<Node, MutationRecord> | undefined;
  for (let index = records.length - 1; index >= 0; index--) {
    const record = records[index];
    if (!record || record.type !== 'attributes' || record.attributeName !== 'inert') continue;
    latestByTarget ??= new Map();
    const next = latestByTarget.get(record.target);
    if (next) {
      nextByIndex ??= new Map();
      nextByIndex.set(index, next);
    }
    latestByTarget.set(record.target, record);
  }
  return nextByIndex;
}

function handleMutations(state: ModalDocumentState, records: MutationRecord[]): void {
  if (!state.started) return;
  const prunedExternalModal = pruneExternalModalSuspensions(state);
  let needsInertUpdate = prunedExternalModal;
  let stackRootAncestors: Set<Node> | undefined;
  let nextInertBuilt = false;
  let nextInertRecords: Map<number, MutationRecord> | undefined;
  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    if (record.type === 'childList') {
      if (needsInertUpdate) continue;
      if (state.allowedParents.has(record.target as ParentNode)) {
        needsInertUpdate = true;
        continue;
      }
      stackRootAncestors ??= buildStackRootAncestors(state);
      if (movesStackHost(stackRootAncestors, record)) needsInertUpdate = true;
      continue;
    }
    if (record.attributeName === 'open') {
      // Only a native `<dialog>` opening or closing can change native modal isolation; reflected
      // `open` attributes on custom elements or `<details>` need no background inert recompute.
      if (!needsInertUpdate && (record.target as Element).localName === 'dialog') {
        needsInertUpdate = true;
      }
      continue;
    }
    if (record.attributeName === 'slot') {
      // A light-DOM child reassigned into or out of a slot on a modal's path changes its siblings.
      if (!needsInertUpdate && state.allowedParents.has(parentNodeOf(record.target) as ParentNode)) {
        needsInertUpdate = true;
      }
      continue;
    }
    if (!nextInertBuilt) {
      nextInertBuilt = true;
      nextInertRecords = buildNextInertRecords(records);
    }
    if (recordInertChange(state, record, nextInertRecords?.get(index))) needsInertUpdate = true;
  }
  if (needsInertUpdate) {
    if (prunedExternalModal) applyTopmostInert(state);
    else scheduleInertUpdate(state);
  }
  stopModalStateIfIdle(state);
}

/** Applies one `inert` attribute record to the authored baselines. Returns whether a managed
 *  element's authored state changed. Our own writes are matched against `pendingInertWrites`. */
function recordInertChange(
  state: ModalDocumentState,
  record: MutationRecord,
  nextRecord: MutationRecord | undefined,
): boolean {
  const element = record.target as HTMLElement;
  const newValue = nextRecord ? nextRecord.oldValue !== null : hasAttributeOf(element, 'inert');
  const pending = state.pendingInertWrites.get(element);
  if (pending?.[0] === newValue) {
    pending.shift();
    if (pending.length === 0) state.pendingInertWrites.delete(element);
    return false;
  }
  if (!state.inerted.has(element)) return false;
  state.inerted.set(element, newValue);
  return true;
}

/** Folds author `inert` writes still queued in the observer into the baselines before they are
 *  restored or recomputed; otherwise a write made right before a modal closes would be undone. */
function absorbPendingInertRecords(state: ModalDocumentState): void {
  const records = state.observer?.takeRecords();
  if (!records?.length) return;
  // The observer callback will not see these records: keep its external-modal pruning too.
  pruneExternalModalSuspensions(state);
  const nextInertRecords = buildNextInertRecords(records);
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    if (record?.type === 'attributes' && record.attributeName === 'inert') {
      recordInertChange(state, record, nextInertRecords?.get(index));
    }
  }
}

const mutationObserverOptions: MutationObserverInit = {
  attributeFilter: ['inert', 'open', 'slot'],
  attributeOldValue: true,
  attributes: true,
  childList: true,
  subtree: true,
};

function observeMutationRoot(state: ModalDocumentState, root: Document | ShadowRoot): void {
  if (!state.observer || state.observedRoots.has(root)) return;
  const target = root === state.document ? state.document.documentElement : root;
  if (!target) return;
  state.observer.observe(target, mutationObserverOptions);
  if (isShadowRootNode(root)) root.addEventListener('slotchange', state.onSlotChange, true);
  state.observedRoots.add(root);
}

function cancelIdleCleanup(state: ModalDocumentState): void {
  const cancel = state.idleCancel;
  state.idleCancel = undefined;
  cancel?.();
}

function disposeModalObserver(state: ModalDocumentState): void {
  cancelIdleCleanup(state);
  state.unsubscribeStack?.();
  state.unsubscribeStack = undefined;
  state.observer?.disconnect();
  state.observer = undefined;
  state.observerCtor = undefined;
  for (const root of state.observedRoots) {
    if (isShadowRootNode(root)) root.removeEventListener('slotchange', state.onSlotChange, true);
  }
  state.observedRoots.clear();
  state.pendingInertWrites.clear();
}

function startModalState(state: ModalDocumentState): void {
  if (state.started) return;
  cancelIdleCleanup(state);
  const Observer = state.document.defaultView?.MutationObserver ?? MutationObserver;
  if (state.observer && state.observerCtor !== Observer) {
    disposeModalObserver(state);
  }
  state.started = true;
  if (!state.observer) {
    state.observerCtor = Observer;
    state.observer = new Observer((records) => handleMutations(state, records));
    observeMutationRoot(state, state.document);
  }
  if (!state.unsubscribeStack) {
    state.unsubscribeStack = observeOverlayStack(state.document, (snapshot) => {
      state.snapshot = snapshot;
      if (state.started) applyTopmostInert(state);
    });
  }
}

function stopModalState(state: ModalDocumentState): void {
  state.started = false;
  absorbPendingInertRecords(state);
  for (const [element, intended] of state.inerted) toggleAttributeOf(element, 'inert', intended);
  state.inerted.clear();
  state.allowedParents = new Set();
  state.pendingInertWrites.clear();
  state.observer?.takeRecords();
  // Retain the document-wide observer across one macrotask turn so rapid modal open/close cycles
  // reuse it instead of allocating and attaching a new subtree observer on every toggle, while
  // idle pages and post-teardown checks still settle with zero active observers.
  const timerHost = state.document.defaultView ?? globalThis;
  const id = timerHost.setTimeout(() => {
    state.idleCancel = undefined;
    if (!state.started) {
      disposeModalObserver(state);
      state.snapshot = EMPTY_STACK;
    }
  }, 0);
  state.idleCancel = () => timerHost.clearTimeout(id);
}

function stopModalStateIfIdle(state: ModalDocumentState): void {
  if (state.registrations === 0 && state.externalModalSuspensions.size === 0) {
    stopModalState(state);
  }
}

function retainModalState(doc: Document): () => void {
  const state = modalStateFor(doc);
  state.registrations++;
  startModalState(state);
  return () => {
    state.registrations--;
    stopModalStateIfIdle(state);
  };
}

function setInertByManager(state: ModalDocumentState, element: HTMLElement, value: boolean): void {
  if (hasAttributeOf(element, 'inert') === value) return;
  if (state.observer && state.observedRoots.has(getRootNodeOf(element) as Document | ShadowRoot)) {
    let pending = state.pendingInertWrites.get(element);
    if (!pending) {
      pending = [];
      state.pendingInertWrites.set(element, pending);
    }
    pending.push(value);
  } else {
    state.pendingInertWrites.delete(element);
  }
  toggleAttributeOf(element, 'inert', value);
}

function inertElement(state: ModalDocumentState, element: Element, desired: Set<HTMLElement>): void {
  if (!('inert' in element)) return;
  // A modal escapes ancestor inertness, but never its own inert attribute. Let the platform own
  // native modal isolation and restore any previous library write on the dialog itself below.
  if (element.localName === 'dialog' && element.matches(':modal')) return;
  // Shared announcement sinks and toast stacks stay exposed, as they are inside a native modal;
  // their background producers are silenced at the source by this same inertness.
  if (isPageHelperRegion(element)) return;
  const htmlElement = element as HTMLElement;
  desired.add(htmlElement);
  if (!state.inerted.has(htmlElement)) state.inerted.set(htmlElement, hasAttributeOf(htmlElement, 'inert'));
  setInertByManager(state, htmlElement, true);
}

function pathParent(element: Element): ParentNode | null {
  return assignedSlotOf(element) ?? parentNodeOf(element);
}

function parentPathElement(parent: ParentNode): Element | null {
  if (nodeTypeOf(parent) === Node.ELEMENT_NODE) return parent as Element;
  return (parent as ShadowRoot).host ?? null;
}

function composedChildren(parent: ParentNode): Element[] {
  if ((parent as Element).localName === 'slot') {
    return (parent as HTMLSlotElement).assignedElements({ flatten: true });
  }
  return Array.from(nodeTypeOf(parent) === Node.ELEMENT_NODE ? childrenOf(parent) : parent.children);
}

function addAllowedPath(
  allowed: Map<ParentNode, Set<Element>>,
  host: HTMLElement,
  doc: Document,
): void {
  let current: Element | null = host;
  while (current && current !== doc.body && current !== doc.documentElement) {
    const parent = pathParent(current);
    if (!parent) break;
    let children = allowed.get(parent);
    if (!children) {
      children = new Set();
      allowed.set(parent, children);
    }
    children.add(current);
    current = parentPathElement(parent);
  }
}

/** Modals that wait for their first render, and whether each is going to open with it. */
const openingModals = new Map<HTMLElement, () => boolean>();

/**
 * Keeps a new modal usable while another one is open. A modal joins the stack only once it has
 * rendered, and until then it would be inert as part of the background. Returns the release function.
 */
export function trackOpeningModal(host: HTMLElement, opens: () => boolean): () => void {
  openingModals.set(host, opens);
  return () => openingModals.delete(host);
}

function modalAllowedRoot(entry: OverlayStackEntrySnapshot, doc: Document): HTMLElement {
  const explicit = entry.modalRoot?.() ?? null;
  return explicit?.isConnected && explicit.ownerDocument === doc ? explicit : entry.host;
}

function applyTopmostInert(state: ModalDocumentState): void {
  absorbPendingInertRecords(state);
  let modalIndex = -1;
  for (let index = state.snapshot.entries.length - 1; index >= 0; index--) {
    if (state.snapshot.entries[index]?.modal) {
      modalIndex = index;
      break;
    }
  }
  const desired = new Set<HTMLElement>();
  state.allowedParents = new Set();
  if (state.externalModalSuspensions.size > 0) {
    const allowed = new Map<ParentNode, Set<Element>>();
    for (const suspension of state.externalModalSuspensions) {
      addAllowedPath(allowed, suspension.root, state.document);
    }
    inertOutsideAllowedPaths(state, allowed, desired);
  } else if (modalIndex !== -1) {
    const allowed = new Map<ParentNode, Set<Element>>();
    const interactiveRoots: HTMLElement[] = [];
    for (const entry of state.snapshot.entries.slice(modalIndex)) {
      if (!entry.host.isConnected) continue;
      // A nonmodal popup (a keyboard-opened tooltip) rendered inside an already-allowed root adds
      // nothing: allowing only its own path would inert every sibling control around it.
      if (interactiveRoots.some((root) => composedContains(root, entry.host))) continue;
      const modalRoot = modalAllowedRoot(entry, state.document);
      addAllowedPath(allowed, modalRoot, state.document);
      interactiveRoots.push(modalRoot);
      for (const root of entry.auxiliaryRoots?.() ?? []) {
        if (root.isConnected && root.ownerDocument === state.document) {
          addAllowedPath(allowed, root, state.document);
          interactiveRoots.push(root);
        }
      }
    }
    for (const [host, opens] of openingModals) {
      if (host.isConnected && host.ownerDocument === state.document && opens()) {
        addAllowedPath(allowed, host, state.document);
      }
    }
    // Native modal dialogs can open above this stack. Its own explicit inert attribute must not
    // remain library-owned, even though the browser also enforces native modal inertness.
    const nativeModal = getActiveNativeModal(state.document);
    if (nativeModal) addAllowedPath(allowed, nativeModal, state.document);
    inertOutsideAllowedPaths(state, allowed, desired);
  }
  for (const [element, intended] of state.inerted) {
    if (desired.has(element)) continue;
    setInertByManager(state, element, intended);
    state.inerted.delete(element);
  }
}

function inertOutsideAllowedPaths(
  state: ModalDocumentState,
  allowed: Map<ParentNode, Set<Element>>,
  desired: Set<HTMLElement>,
): void {
  for (const [parent, children] of allowed) {
    state.allowedParents.add(parent);
    // A slot lists what other slots forward to it, so an allowed slot also covers what it holds.
    // The pass over that slot makes everything else in it inert.
    const forwarded = (parent as Element).localName === 'slot' ? [...children] : [];
    if (forwarded.length > 0) {
      // A slot's children are its assigned nodes: a sibling appended to the light-DOM host that
      // distributes them is recorded against that host, so watch it too.
      for (const child of children) {
        const owner = parentNodeOf(child);
        if (owner) state.allowedParents.add(owner);
      }
    }
    if (isShadowRootNode(parent)) observeMutationRoot(state, parent);
    for (const child of composedChildren(parent)) {
      if (children.has(child) || forwarded.some((slot) => composedContains(slot, child))) continue;
      inertElement(state, child, desired);
    }
  }
}

/** The stack calls this on its own copy of the options, so a caller may reuse and change its object. */
function onFocusReturn(this: OverlayActivationOptions, landed: boolean): void {
  const pass = this.deferredReturn?.();
  if (!pass) return;
  scheduleDeferredFocusReturn({
    ...pass,
    host: this.host as DeferredFocusReturnRequest['host'],
    landedIsFallback: pass.landedIsFallback ?? landed,
  });
}

/**
 * Adds an overlay to the document stack. Modal entries load inerting, rendered-state tracking, and
 * optional scroll locking; `modal: false` retains the historical API while using the lean adapter.
 */
export function activateOverlay(options: OwnedOverlayActivationOptions): OverlayHandle {
  if (
    options.modal === false &&
    options.trapFocus === false &&
    !options.suspendWhenUnrendered &&
    !options.lockScroll
  ) {
    return activateNonmodalOverlay({ ...options, onFocusReturn });
  }

  const modal = options.modal !== false;
  let releaseModalState: (() => void) | undefined;
  let releaseScrollLock: (() => void) | undefined;
  let renderedStateSlot: RenderedStateSlot | undefined;
  let explicitlySuspended = false;
  // The caller may reuse and change its object while this overlay is suspended.
  const { host, lockScroll } = options;
  let { scrollbarWidth } = options;
  const coreHandle = activateOverlayStack({
    ...options,
    onFocusReturn,
    initiallySuspended: options.suspendWhenUnrendered === true,
    modal,
    trapFocus: options.trapFocus !== false,
    onRegistered: (doc) => {
      if (modal) releaseModalState = retainModalState(doc);
      if (lockScroll) releaseScrollLock = acquireScrollLock(doc, scrollbarWidth);
      scrollbarWidth = undefined;
    },
    onUnregistered: (_doc, deferResourceRelease) => {
      const releaseModal = releaseModalState;
      releaseModalState = undefined;
      const release = releaseScrollLock;
      releaseScrollLock = undefined;
      // Clear and settle the lock before modal-state teardown mutates inert attributes. Those DOM
      // writes can synchronously flush a queued custom-element reconnect and acquire fresh
      // resources for this same handle; retaining either old closure until afterward would let the
      // reentrant registration overwrite it.
      const deferredRelease = release && deferResourceRelease ? release : undefined;
      if (release && !deferResourceRelease) release();
      releaseModal?.();
      return deferredRelease;
    },
    onDeactivate: () => {
      if (renderedStateSlot) {
        renderedStateSlot.active = false;
        renderedStateSlot.onChange = undefined;
        renderedStateSlot.lastRendered = undefined;
        renderedStateSlot.controller?.stop();
      }
    },
  });

  // Lit's SSR renderer constructs component instances without a browser-owned `ownerDocument`.
  // The stack returns an inert handle for that environment; do not create a rendered-state
  // controller whose first synchronous check would otherwise dereference the absent document.
  if (!coreHandle.isActive()) return coreHandle;

  if (options.suspendWhenUnrendered) {
    let slot = renderedStateSlots.get(options.host);
    if (!slot) {
      slot = {
        panel: options.panel,
        active: false,
      };
      renderedStateSlots.set(options.host, slot);
    }
    slot.panel = options.panel;
    slot.onChange = (rendered) => {
      if (!rendered || explicitlySuspended) {
        coreHandle.suspend();
        return;
      }
      const wasTopmost = coreHandle.isTopmost();
      coreHandle.resume();
      if (!wasTopmost && coreHandle.isTopmost()) queueMicrotask(() => coreHandle.focusInitial());
    };
    slot.active = true;
    renderedStateSlot = slot;
    const attachController = (Ctor: RenderedStateCtor): void => {
      if (!slot.active) return;
      if (!slot.controller) {
        slot.controller = new Ctor(
          host,
          () => slot.panel(),
          (rendered) => {
            if (!slot.active) return;
            const changed = slot.lastRendered !== rendered;
            slot.lastRendered = rendered;
            if (changed) slot.onChange!(rendered);
          },
        );
      }
      slot.controller.start();
    };
    if (slot.controller) {
      slot.lastRendered = undefined;
      slot.controller.start();
    } else if (renderedStateCtor) {
      slot.lastRendered = undefined;
      attachController(renderedStateCtor);
    } else {
      const panel = slot.panel();
      const rendered = Boolean(panel && hasRenderedLayoutBoxSync(panel));
      slot.lastRendered = rendered;
      slot.onChange(rendered);
      void loadRenderedStateController().then((Ctor) => {
        if (Ctor) attachController(Ctor);
      });
    }
  }
  // Only a registration within this call may use the reading: the page can change before a later one.
  scrollbarWidth = undefined;

  const checkRendered = (): boolean => {
    if (!renderedStateSlot) return true;
    if (renderedStateSlot.controller) return renderedStateSlot.controller.check();
    const panel = renderedStateSlot.panel();
    const rendered = Boolean(panel && hasRenderedLayoutBoxSync(panel));
    if (rendered !== renderedStateSlot.lastRendered) {
      renderedStateSlot.lastRendered = rendered;
      if (renderedStateSlot.active) renderedStateSlot.onChange?.(rendered);
    }
    return rendered;
  };

  return {
    focusInitial: () => {
      checkRendered();
      coreHandle.focusInitial();
    },
    focusAutofocus: () => {
      checkRendered();
      return coreHandle.focusAutofocus();
    },
    updateRestoreFocusTo: (target) => coreHandle.updateRestoreFocusTo(target),
    deactivate: (deactivateOptions) => coreHandle.deactivate(deactivateOptions),
    suspend: () => {
      explicitlySuspended = true;
      coreHandle.suspend();
    },
    resume: () => {
      explicitlySuspended = false;
      if (renderedStateSlot && !checkRendered()) return;
      coreHandle.resume();
    },
    isTopmost: () => {
      checkRendered();
      return coreHandle.isTopmost();
    },
    isActive: () => coreHandle.isActive(),
    dismissBackdrop: () => {
      checkRendered();
      return coreHandle.dismissBackdrop();
    },
  };
}

/**
 * Temporarily yields Lyra's modal stack to a third-party modal rooted at `externalModal`.
 * The returned release function is idempotent and scoped to the root's current document.
 */
export function suspendLyraModalsFor(externalModal: HTMLElement): () => void {
  if (!externalModal.isConnected) return () => undefined;
  const state = modalStateFor(externalModal.ownerDocument);
  startModalState(state);
  const entry: ExternalModalSuspensionEntry = {
    root: externalModal,
    active: true,
    releaseRouting: acquireOverlayRoutingSuspension(state.document),
    state,
  };
  state.externalModalSuspensions.add(entry);
  applyTopmostInert(state);

  return () => {
    if (!entry.active) return;
    entry.active = false;
    entry.state.externalModalSuspensions.delete(entry);
    entry.releaseRouting();
    applyTopmostInert(entry.state);
    stopModalStateIfIdle(entry.state);
  };
}
