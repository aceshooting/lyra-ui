import type { ReactiveControllerHost } from 'lit';
import { getActiveNativeModal } from './native-modal-context.js';
import { claimDocumentRuntime } from './runtime-diagnostics.js';
import { takeOverlayOrder, type OverlayOrderReservation } from './overlay-order.js';
import { deepActiveElementIn, isFocusLost } from './active-element.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import { shouldIgnoreNavigationKey } from './key-guards.js';
import {
  leaseInlineStyleProperty,
  type InlineStylePropertyLease,
} from './style-property-lease.js';
import { ownerDocumentOf } from './safe-dom-read.js';

/**
 * The document's stack of open overlays: order, stacking index, Escape and native modals. It is all
 * that a popup needs whose panel can never hold the focus. Overlays that move, trap or return the
 * focus come from `overlay-stack.ts`, which adds that work here through {@link OverlayFocusSupport}.
 */
const STACK_PROPERTY = '--lr-overlay-stack-index';
const STACK_BASE_PROPERTY = '--lr-overlay-stack-base';
const STACK_BASE = 1000;
const STACK_STEP = 2;

type OverlayResourceRelease = () => void;

export type OverlayStackRestoreFocusTarget = HTMLElement | null | (() => HTMLElement | null);

interface OverlayStackDeactivateOptions {
  restoreFocus?: boolean;
  deferScrollLockRelease?: boolean;
}

/** The handle of a popup whose panel can never hold the focus. */
export interface PassiveOverlayHandle {
  deactivate(options?: OverlayStackDeactivateOptions): (() => void) | undefined;
  suspend(): void;
  resume(): void;
  isTopmost(): boolean;
  isActive(): boolean;
}

export interface OverlayStackHandle extends PassiveOverlayHandle {
  focusInitial(): void;
  focusAutofocus(): boolean;
  updateRestoreFocusTo(target: OverlayStackRestoreFocusTarget): void;
  dismissBackdrop(): boolean;
}

export interface OverlayStackActivationOptions {
  host: HTMLElement;
  panel: () => HTMLElement | null;
  modalRoot?: () => HTMLElement | null;
  auxiliaryRoots?: () => readonly HTMLElement[];
  onEscape: () => void;
  onBackdrop?: () => void;
  /** Asked before `preferredInitialFocus`, for a target that the caller has just found focusable. */
  availableInitialFocus?: () => HTMLElement | null;
  preferredInitialFocus?: () => HTMLElement | null;
  beforeInitialFocus?: () => boolean;
  restoreFocusTo?: OverlayStackRestoreFocusTarget;
  onTab?: () => void;
  initiallySuspended?: boolean;
  /** Not together with `onBackdrop`: opened during a press on a passive popup, the overlay would take that press's click as its own. */
  orderReservation?: OverlayOrderReservation;
  modal: boolean;
  trapFocus: boolean;
  onRegistered?: (document: Document) => void;
  onUnregistered?: (
    document: Document,
    deferResourceRelease: boolean,
  ) => OverlayResourceRelease | undefined;
  onDeactivate?: () => void;
  /** The popup does not consume an outside press (a tooltip): the overlay below still reacts to it. */
  passesPress?: boolean;
  /** Runs right after the synchronous focus return of a deactivation that restores focus, unless
   *  focus was left where the user had moved it. `landed` tells whether anything took the focus. A
   *  deferred pass scheduled here is abandoned by every later activation and deactivation. */
  onFocusReturn?: (landed: boolean) => void;
}

export interface OverlayEntry {
  options: OverlayStackActivationOptions;
  trapTab?: (entry: OverlayEntry, event: KeyboardEvent) => void;
  restoreFocusTo: OverlayStackRestoreFocusTarget;
  active: boolean;
  registered: boolean;
  manuallySuspended: boolean;
  initialFocusDecision?: boolean;
  wasTopmostOnSuspend: boolean;
  suspendGeneration: number;
  stackOrder: number;
  state: OverlayDocumentState;
  stackStyleLease?: InlineStylePropertyLease;
  /** Kept while registered: an enclosing host that opens later leases an index that already counts
   *  this entry, so reading it again would raise both at every stack change. */
  inheritedStackBase?: number;
  lastStackIndex?: string;
  deferredResourceRelease?: OverlayResourceRelease;
  stopWatchingMoves?: () => void;
  handle: PassiveOverlayHandle;
}

export interface OverlayStackEntrySnapshot {
  readonly host: HTMLElement;
  readonly order: number;
  readonly modal: boolean;
  readonly modalRoot?: () => HTMLElement | null;
  readonly auxiliaryRoots?: () => readonly HTMLElement[];
}

export interface OverlayStackSnapshot {
  readonly entries: readonly OverlayStackEntrySnapshot[];
}

type OverlayStackObserver = (snapshot: OverlayStackSnapshot) => void;

export interface OverlayDocumentState {
  document: Document;
  stack: OverlayEntry[];
  routingSuspensions: Set<symbol>;
  observers: Set<OverlayStackObserver>;
  started: boolean;
  onKeyDown: (event: KeyboardEvent) => void;
  /** Set while the presses of the document are followed, for {@link OverlayStackHandle.dismissBackdrop}. */
  stopPress?: (() => void) | undefined;
  /** The current press and the topmost overlay when it began. A popup closes on `pointerdown`, so by
   *  the `click` of that press a backdrop below it is topmost, but the press was not meant for it. */
  press?: { readonly owner: OverlayEntry | undefined } | undefined;
  /** Set by a press inside an overlay: the focus before it and, when the browser moved the focus to a
   *  focusable ancestor of that overlay, the ancestor. Nobody chose it, so closing returns the focus. */
  insidePress?: { readonly entry: OverlayEntry; readonly before: Element | null; landed: Element | undefined } | undefined;
  /** Scripted clicks being dispatched: a listener of one can make another. */
  scriptedClicks: Set<Event>;
  flushDepth: number;
  flushing: boolean;
  needsFlush: boolean;
  pendingRestores: Set<OverlayEntry>;
  /** Bases read ahead of the current registration change; see {@link readStackBases}. */
  stackBases?: Map<OverlayEntry, number>;
  /** Bases read in the current task, each with the inline value it was read for. */
  recentBases?: Map<OverlayEntry, { readonly inline: string; readonly base: number }> | undefined;
  /** Whether a change of the current task used a base that an earlier one had read. */
  reusedBases?: boolean;
}

export const states = /* @__PURE__ */ new WeakMap<Document, OverlayDocumentState>();
/** Each host's latest entry. It stays after deactivation so an opener inside a popup that already
 *  closed still leads to that popup's return target. */
export const hostEntries = /* @__PURE__ */ new WeakMap<Element, OverlayEntry>();

/** The work of overlays that can hold the focus. */
interface OverlayFocusSupport {
  /** Handles Tab for the top entry, or for a trap below it. */
  onTab(state: OverlayDocumentState, entry: OverlayEntry, event: KeyboardEvent): void;
  /** Starts to follow presses, unless that has begun. */
  trackPress(state: OverlayDocumentState): void;
  /** Closes an active entry and settles where the focus goes. */
  deactivate(entry: OverlayEntry, restoreFocus: boolean, deferResourceRelease: boolean): OverlayResourceRelease | undefined;
}
let focusSupport: OverlayFocusSupport | undefined;

/** Called before the first overlay that can hold the focus opens. */
export function installOverlayFocusSupport(support: OverlayFocusSupport): void {
  focusSupport = support;
}

function snapshotFor(state: OverlayDocumentState): OverlayStackSnapshot {
  return {
    entries: state.stack.map((entry) => ({
      host: entry.options.host,
      order: entry.stackOrder,
      modal: entry.options.modal,
      modalRoot: entry.options.modalRoot,
      auxiliaryRoots: entry.options.auxiliaryRoots,
    })),
  };
}

function notifyStackObservers(state: OverlayDocumentState): void {
  if (state.observers.size === 0) return;
  const snapshot = snapshotFor(state);
  for (const observer of state.observers) observer(snapshot);
}

function startState(state: OverlayDocumentState): void {
  if (!state.started) {
    state.started = true;
    state.document.addEventListener('keydown', state.onKeyDown);
  }
  focusSupport?.trackPress(state);
}

function stopState(state: OverlayDocumentState): void {
  state.started = false;
  state.document.removeEventListener('keydown', state.onKeyDown);
  state.stopPress?.();
}

/** Whether no native modal dialog covers the entry: either none is open, or the entry's panel is
 *  inside it. A panel behind a native modal is inert there and cannot own keys, focus or clicks. */
function ownsNativeModalContext(entry: OverlayEntry): boolean {
  const nativeModal = getActiveNativeModal(entry.state.document);
  if (!nativeModal) return true;
  const panel = entry.options.panel();
  return panel !== null && composedContains(nativeModal, panel);
}

/** Whether nothing outside the stack, such as a native modal dialog, keeps the focus from `entry`. */
export function mayTakeFocus(entry: OverlayEntry): boolean {
  return entry.active && entry.registered && entry.state.routingSuspensions.size === 0 && ownsNativeModalContext(entry);
}

function stopStateIfIdle(state: OverlayDocumentState): void {
  if (state.stack.length === 0) stopState(state);
}

function createState(doc: Document): OverlayDocumentState {
  const state = {} as OverlayDocumentState;
  state.document = doc;
  state.stack = [];
  state.routingSuspensions = new Set();
  state.observers = new Set();
  state.started = false;
  state.flushDepth = 0;
  state.flushing = false;
  state.needsFlush = false;
  state.pendingRestores = new Set();
  state.scriptedClicks = new Set();
  state.onKeyDown = (event: KeyboardEvent) => {
    if (shouldIgnoreNavigationKey(event) || state.routingSuspensions.size > 0) return;
    const entry = state.stack[state.stack.length - 1];
    if (!entry || (event.key !== 'Escape' && event.key !== 'Tab')) return;
    if (!ownsNativeModalContext(entry)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      entry.options.onEscape();
    } else focusSupport?.onTab(state, entry, event);
  };
  states.set(doc, state);
  return state;
}

export function stateFor(doc: Document): OverlayDocumentState {
  claimDocumentRuntime(doc);
  return states.get(doc) ?? createState(doc);
}

/** Observes the shared stack without making modal machinery part of a nonmodal import graph. */
export function observeOverlayStack(
  doc: Document,
  observer: OverlayStackObserver,
): () => void {
  const state = stateFor(doc);
  state.observers.add(observer);
  observer(snapshotFor(state));
  return () => {
    state.observers.delete(observer);
  };
}

function restoreStackStyle(entry: OverlayEntry): void {
  const lease = entry.stackStyleLease;
  entry.stackStyleLease = undefined;
  entry.lastStackIndex = undefined;
  lease?.release();
}

/** Reads each base once per task, so that many overlays opened together stay linear in style reads. */
function resolveEntryStackBase(entry: OverlayEntry, state: OverlayDocumentState): number {
  const inline = entry.options.host.style.getPropertyValue(STACK_BASE_PROPERTY).trim();
  const recent = state.recentBases?.get(entry);
  if (recent?.inline === inline) {
    state.reusedBases = true;
    return recent.base;
  }
  const base = resolveStackBase(entry, state.document);
  if (!state.recentBases) {
    state.recentBases = new Map();
    queueMicrotask(() => { settleStackBases(state); });
  }
  state.recentBases.set(entry, { inline, base });
  return base;
}

/** A theme can change an inherited base between two changes of one task, which only a new reading
 *  shows. One for all of them follows before the next paint, and only where a base was reused. */
function settleStackBases(state: OverlayDocumentState): void {
  const reused = state.reusedBases;
  state.recentBases = undefined;
  state.reusedBases = false;
  if (!reused) return;
  state.flushing = true;
  try {
    updateStackStyles(state);
  } finally {
    state.flushing = false;
  }
  flushStackState(state);
}

/** The index of an overlay around `host`, which counts when no explicit base is set. */
function inheritedStackIndex(host: HTMLElement): number {
  const parent = flattenedParentElement(host);
  const inherited = parent && ownerDocumentOf(parent)?.defaultView
    ?.getComputedStyle(parent)
    .getPropertyValue(STACK_PROPERTY)
    .trim();
  const parsed = inherited ? Number(inherited) : NaN;
  return Number.isFinite(parsed) ? Math.max(STACK_BASE, Math.trunc(parsed)) : STACK_BASE;
}

function resolveStackBase(entry: OverlayEntry, doc: Document): number {
  const { host } = entry.options;
  const view = doc.defaultView;
  if (!view) return STACK_BASE;
  try {
    const target = host.isConnected ? host : doc.documentElement;
    if (!target) return STACK_BASE;
    const raw = view.getComputedStyle(target).getPropertyValue(STACK_BASE_PROPERTY).trim();
    if (raw) {
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? Math.trunc(parsed) : STACK_BASE;
    }
    if (!host.isConnected) return STACK_BASE;
    return entry.inheritedStackBase ??= inheritedStackIndex(host);
  } catch {
    return STACK_BASE;
  }
}

/**
 * Reads the stacking bases the next flush needs while the page's style is still as the caller left
 * it. Acquiring or releasing an entry's resources writes the root's `overflow` and siblings'
 * `inert`; the same reading after those writes recalculates the style of the whole page. Neither
 * write sets a base. A nested change reads for itself during the flush, as every later flush does.
 */
function readStackBases(state: OverlayDocumentState, entries: readonly OverlayEntry[]): void {
  if (state.flushing || state.flushDepth > 0) return;
  state.stackBases = new Map(entries.map((entry) => [entry, resolveEntryStackBase(entry, state)]));
}

function updateStackStyles(state: OverlayDocumentState): void {
  // Read all custom-property bases before writing inline styles to avoid read-write-read layout thrashing.
  const snapshot = [...state.stack];
  const known = state.stackBases;
  state.stackBases = undefined;
  const bases = snapshot.map((entry) => known?.get(entry) ?? resolveEntryStackBase(entry, state));
  let previous = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < snapshot.length; index += 1) {
    const entry = snapshot[index]!;
    const candidate = bases[index]! + index * STACK_STEP;
    const resolved = candidate > previous ? candidate : previous + STACK_STEP;
    previous = resolved;
    const value = String(resolved);
    if (entry.stackStyleLease) {
      if (entry.lastStackIndex !== value) {
        entry.lastStackIndex = value;
        entry.stackStyleLease.set(value);
      }
    } else {
      entry.lastStackIndex = value;
      entry.stackStyleLease = leaseInlineStyleProperty(entry.options.host, STACK_PROPERTY, value);
    }
    // Stop early if a [CEReactions] callback mutated the stack during style writes; the outer
    // flush loop will drain pending restores and recompute indices once for the resulting stack.
    if (state.pendingRestores.size > 0 || state.needsFlush) return;
  }
}

/**
 * Reconciles style restorations, stack indices, observers, and idle listener teardown iteratively.
 * CSSOM mutations and observer DOM writes carry `[CEReactions]` and can synchronously invoke
 * queued `disconnectedCallback`/`connectedCallback` handlers for sibling custom elements; running
 * them behind a single re-entrancy guard keeps bulk disconnect/connect work flat in stack depth
 * and linear in work instead of recursing O(N) deep and O(N^2) in style writes.
 */
function flushStackState(state: OverlayDocumentState): void {
  if (state.flushing || state.flushDepth > 0) return;
  state.flushing = true;
  try {
    while (state.pendingRestores.size > 0 || state.needsFlush) {
      while (state.pendingRestores.size > 0) {
        const entry = state.pendingRestores.values().next().value!;
        state.pendingRestores.delete(entry);
        if (!entry.registered) restoreStackStyle(entry);
      }
      state.needsFlush = false;
      updateStackStyles(state);
      if (state.pendingRestores.size > 0 || state.needsFlush) continue;
      notifyStackObservers(state);
      if (state.pendingRestores.size > 0 || state.needsFlush) continue;
      stopStateIfIdle(state);
    }
  } finally {
    state.flushing = false;
    state.stackBases = undefined;
  }
}

function registerEntry(entry: OverlayEntry, state: OverlayDocumentState, preserveStackOrder = false): void {
  entry.state.pendingRestores.delete(entry);
  startState(state);
  if (!preserveStackOrder || entry.state !== state) entry.stackOrder = takeOverlayOrder(state.document);
  entry.state = state;
  entry.registered = true;
  readStackBases(state, [...state.stack, entry]);
  state.flushDepth += 1;
  try {
    entry.options.onRegistered?.(state.document);
    if (entry.registered && entry.state === state) {
      const nextIndex = state.stack.findIndex((candidate) => candidate.stackOrder > entry.stackOrder);
      if (nextIndex === -1) state.stack.push(entry);
      else state.stack.splice(nextIndex, 0, entry);
      state.needsFlush = true;
    }
  } finally {
    state.flushDepth -= 1;
  }
  flushStackState(state);
}

const deferredStyleRestores = new Set<OverlayEntry>();

function unregisterEntry(entry: OverlayEntry, deferResourceRelease = false): boolean {
  if (!entry.registered) {
    const hasHigherEntry = entry.state.stack.some((candidate) => candidate.stackOrder > entry.stackOrder);
    return entry.state.routingSuspensions.size === 0 && entry.wasTopmostOnSuspend && !hasHigherEntry;
  }
  const state = entry.state;
  const index = state.stack.indexOf(entry);
  const wasTopmost = state.routingSuspensions.size === 0 && index === state.stack.length - 1;
  if (index !== -1) state.stack.splice(index, 1);
  entry.registered = false;
  entry.wasTopmostOnSuspend = wasTopmost;
  state.recentBases?.delete(entry);
  entry.inheritedStackBase = undefined;
  entry.lastStackIndex = undefined;
  readStackBases(state, state.stack);
  state.flushDepth += 1;
  try {
    // Release resources before any DOM-facing work. Restoring the stack style or notifying an
    // observer can synchronously flush a custom element's queued reconnect callback and re-register
    // this entry. Running the old release afterward would then overwrite or release the new
    // registration's resource handle instead of the one being removed.
    entry.deferredResourceRelease = entry.options.onUnregistered?.(state.document, deferResourceRelease);
    if (!entry.registered && entry.stackStyleLease && !deferredStyleRestores.has(entry)) {
      state.pendingRestores.add(entry);
    }
    state.needsFlush = true;
  } finally {
    state.flushDepth -= 1;
  }
  flushStackState(state);
  return wasTopmost;
}

/** Takes an active entry off the stack for good. */
export function retireEntry(entry: OverlayEntry, deferResourceRelease: boolean): {
  readonly release: OverlayResourceRelease | undefined;
  readonly wasTopmost: boolean;
} {
  const wasTopmost = unregisterEntry(entry, deferResourceRelease);
  const release = entry.deferredResourceRelease;
  entry.deferredResourceRelease = undefined;
  entry.active = false;
  entry.manuallySuspended = false;
  entry.suspendGeneration++;
  entry.stopWatchingMoves?.();
  entry.options.onDeactivate?.();
  return { release, wasTopmost };
}

function deactivateEntry(
  entry: OverlayEntry,
  restoreFocus: boolean,
  deferResourceRelease = false,
): OverlayResourceRelease | undefined {
  if (!entry.active) return undefined;
  if (focusSupport) {
    // Keep a nonmodal overlay's `--lr-overlay-stack-index` restoration until after synchronous
    // focus return so clearing that inherited custom property on the host does not force a style
    // recalc across the closing overlay before `restoreEntryFocus()` checks trigger availability.
    // Modal overlays and stack-base reads stay untouched so inert cleanup and ordering hold.
    const deferRestore = restoreFocus && !entry.options.modal && entry.stackStyleLease !== undefined;
    if (deferRestore) deferredStyleRestores.add(entry);
    try {
      return focusSupport.deactivate(entry, restoreFocus, deferResourceRelease);
    } finally {
      if (deferRestore) {
        deferredStyleRestores.delete(entry);
        if (!entry.registered && entry.stackStyleLease) {
          entry.state.pendingRestores.add(entry);
          flushStackState(entry.state);
        }
      }
    }
  }
  return retireEntry(entry, deferResourceRelease).release;
}

/** Creates the entry of `options.host`, which {@link openEntry} then puts on the stack. */
export function createEntry(
  options: OverlayStackActivationOptions,
  doc: Document,
  restoreFocusTo: OverlayStackRestoreFocusTarget,
): OverlayEntry {
  const entry = {} as OverlayEntry;
  entry.options = options;
  entry.restoreFocusTo = restoreFocusTo;
  entry.active = true;
  entry.registered = false;
  entry.manuallySuspended = options.initiallySuspended === true;
  entry.initialFocusDecision = undefined;
  entry.wasTopmostOnSuspend = false;
  entry.suspendGeneration = 0;
  entry.state = stateFor(doc);
  // Reserve order at logical activation time, even when the panel begins unrendered and therefore
  // cannot join the live stack yet. Otherwise multiple lifecycle-controlled entries all carry the
  // same sentinel order and a restored lower entry can incorrectly jump above a newer overlay.
  entry.stackOrder = takeOverlayOrder(doc, options.orderReservation);
  entry.handle = {
    deactivate: (deactivateOptions = {}) =>
      deactivateEntry(
        entry,
        deactivateOptions.restoreFocus !== false,
        deactivateOptions.deferScrollLockRelease === true,
      ),
    suspend: () => {
      if (!entry.active) return;
      // An already-suspended entry (one whose panel never rendered) still needs the disconnect
      // check below: a host removed for good must release the entry and its observers.
      let generation = entry.suspendGeneration;
      if (!entry.manuallySuspended) {
        entry.manuallySuspended = true;
        generation = ++entry.suspendGeneration;
        unregisterEntry(entry);
      }
      queueMicrotask(() => {
        if (entry.active && !entry.registered && entry.suspendGeneration === generation && !entry.options.host.isConnected) {
          const doc = entry.state.document;
          deactivateEntry(entry, isFocusLost(deepActiveElementIn(doc), doc));
        }
      });
    },
    resume: () => {
      if (!entry.active || !entry.manuallySuspended) return;
      entry.suspendGeneration++;
      entry.manuallySuspended = false;
      const state = stateFor(entry.options.host.ownerDocument);
      registerEntry(entry, state, entry.state === state);
    },
    isTopmost: () => {
      return (
        mayTakeFocus(entry) &&
        entry.state.stack[entry.state.stack.length - 1] === entry
      );
    },
    isActive: () => entry.active,
  };
  return entry;
}

export function openEntry(entry: OverlayEntry): void {
  const host = entry.options.host as HTMLElement & Partial<ReactiveControllerHost>;
  hostEntries.set(host, entry);
  // Some components keep an open panel during a move. Renew its document and shadow
  // ancestors, preserving the original order and focus when it stays in the same document.
  // A component that suspended its panel already owns the corresponding resume.
  if (!entry.options.modal && typeof host.addController === 'function' && typeof host.removeController === 'function') {
    let disconnectedAt: number | undefined;
    const watcher = {
      hostDisconnected() { disconnectedAt = entry.suspendGeneration; },
      hostConnected() {
        if (!entry.registered || entry.suspendGeneration !== disconnectedAt) return;
        // Both steps settle the stack once: in between, a modal below would make the panel inert,
        // which takes the focus from it.
        const { state } = entry;
        const stays = host.ownerDocument === state.document;
        if (stays) state.flushDepth += 1;
        try {
          entry.handle.suspend();
          entry.handle.resume();
        } finally {
          if (stays) {
            state.flushDepth -= 1;
            flushStackState(state);
          }
        }
      },
    };
    entry.stopWatchingMoves = () => host.removeController?.(watcher);
    host.addController(watcher);
  }
  if (!entry.manuallySuspended) registerEntry(entry, entry.state, true);
}
