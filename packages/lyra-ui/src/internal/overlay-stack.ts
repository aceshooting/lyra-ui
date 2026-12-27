import { scheduleFrameOrHidden } from './owner-animation-frame.js';
import { claimDocumentRuntime } from './runtime-diagnostics.js';
import { getActiveNativeModal } from './native-modal-context.js';
import { takeOverlayOrder, type OverlayOrderReservation } from './overlay-order.js';
import { activeFocusFromHost, deepActiveElementIn, recordOverlayFocus } from './active-element.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import {
  cancelDeferredFocusReturn,
  closedOverlayTargetsFor,
  recordClosedOverlayTargets,
  recordOpenerSurroundings,
  registerOverlayOpenerHooks,
  scheduleDeferredFocusReturn,
  targetNearRemoved,
  type DeferredFocusReturnPass,
} from './deferred-focus-return.js';
import {
  collectComposedAutofocusElements,
  collectComposedFocusTargets,
  collectFocusableElements,
  isComposedFocusAvailable,
} from './focus-navigation.js';
import { isHtmlElement } from './dom-guards.js';
import { shouldIgnoreNavigationKey } from './key-guards.js';
import { childrenOf, localNameOf, shadowRootOf } from './safe-dom-read.js';
import {
  leaseInlineStyleProperty,
  type InlineStylePropertyLease,
} from './style-property-lease.js';

const STACK_PROPERTY = '--lr-overlay-stack-index';
const STACK_BASE_PROPERTY = '--lr-overlay-stack-base';
const STACK_BASE = 1000;
const STACK_STEP = 2;

type DeferredHost = Parameters<typeof scheduleDeferredFocusReturn>[0]['host'];

type OverlayResourceRelease = () => void;

type OverlayStackRestoreFocusTarget = HTMLElement | null | (() => HTMLElement | null);

interface OverlayStackDeactivateOptions {
  restoreFocus?: boolean;
  deferScrollLockRelease?: boolean;
}

export interface OverlayStackHandle {
  focusInitial(): void;
  focusAutofocus(): boolean;
  updateRestoreFocusTo(target: OverlayStackRestoreFocusTarget): void;
  deactivate(options?: OverlayStackDeactivateOptions): (() => void) | undefined;
  suspend(): void;
  resume(): void;
  isTopmost(): boolean;
  isActive(): boolean;
  dismissBackdrop(): boolean;
}

export interface OverlayStackActivationOptions {
  host: HTMLElement;
  panel: () => HTMLElement | null;
  modalRoot?: () => HTMLElement | null;
  auxiliaryRoots?: () => readonly HTMLElement[];
  onEscape: () => void;
  onBackdrop?: () => void;
  /** The target may be passed to `markAvailable` when the caller has just found it focusable. */
  preferredInitialFocus?: (markAvailable: (target: HTMLElement) => void) => HTMLElement | null;
  beforeInitialFocus?: () => boolean;
  restoreFocusTo?: OverlayStackRestoreFocusTarget;
  onTab?: () => void;
  initiallySuspended?: boolean;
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
  /** Resolved right after the synchronous focus return of a deactivation that restores focus: the
   *  deferred pass for a target the host only re-shows afterward, or `undefined` to skip it. Any
   *  pass still pending for the host is abandoned by every activation and deactivation. */
  deferredReturn?: () => DeferredFocusReturnPass | undefined;
}

interface OverlayEntry {
  options: OverlayStackActivationOptions;
  trapTab?: typeof handleTab;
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
  cachedStackBase?: number;
  cachedStackBaseInline?: string;
  lastStackIndex?: string;
  deferredResourceRelease?: OverlayResourceRelease;
  handle: OverlayStackHandle;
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

interface OverlayDocumentState {
  document: Document;
  stack: OverlayEntry[];
  routingSuspensions: Set<symbol>;
  observers: Set<OverlayStackObserver>;
  started: boolean;
  onKeyDown: (event: KeyboardEvent) => void;
  onPress: (event: Event) => void;
  onClick: (event: Event) => void;
  /** The view {@link onPress} and {@link onClick} listen on. */
  pressView?: Window | null | undefined;
  /** The current press and the topmost overlay when it began. A popup closes on `pointerdown`, so by
   *  the `click` of that press a backdrop below it is topmost, but the press was not meant for it. */
  press?: { readonly owner: OverlayEntry | undefined } | undefined;
  onPressEnd: (event: Event) => void;
  /** Scripted clicks being dispatched: a listener of one can make another. */
  scriptedClicks: Set<Event>;
  flushDepth: number;
  flushing: boolean;
  needsFlush: boolean;
  pendingRestores: Set<OverlayEntry>;
  /** Bases read ahead of the current registration change; see {@link readStackBases}. */
  stackBases?: Map<OverlayEntry, number>;
}

const states = /* @__PURE__ */ new WeakMap<Document, OverlayDocumentState>();
/** Each host's latest entry. It stays after deactivation so an opener inside a popup that already
 *  closed still leads to that popup's return target. */
const hostEntries = /* @__PURE__ */ new WeakMap<Element, OverlayEntry>();

function createInactiveOverlayHandle(): OverlayStackHandle {
  return {
    focusInitial: () => undefined,
    focusAutofocus: () => false,
    updateRestoreFocusTo: () => undefined,
    deactivate: () => undefined,
    suspend: () => undefined,
    resume: () => undefined,
    isTopmost: () => false,
    isActive: () => false,
    dismissBackdrop: () => false,
  };
}

/** Returns the deepest focused descendant across open shadow roots, or `null` when no document
 * exists in the current realm. */
export function deepActiveElement(
  doc: Document | null | undefined = (globalThis as { readonly document?: Document }).document,
): Element | null {
  return deepActiveElementIn(doc);
}

export { composedContains, collectFocusableElements };

/**
 * Collects every `[autofocus]` element inside `root`, walking slots and nested open shadow roots
 * exactly as the focusable collector does. `autofocus` is a global attribute, so it is honoured on
 * a custom element host as readily as on a native control.
 */
export function collectAutofocusElements(root: Element | ShadowRoot): HTMLElement[] {
  return collectComposedAutofocusElements(root).elements;
}

function tryFocus(target: HTMLElement | null, available = false): boolean {
  if (!target || !(available || isComposedFocusAvailable(target))) return false;
  target.focus();
  const active = activeFocusFromHost(target);
  if (!active || !composedContains(target, active)) return false;
  recordOverlayFocus(active);
  return true;
}

/** Focuses the first of `targets`, just collected as available, that takes focus. A failed attempt
 *  can run page code, so every later target is checked again. */
function focusFirstOf(targets: readonly HTMLElement[]): boolean {
  return targets.some((target, index) => tryFocus(target, index === 0));
}

/**
 * Focuses the first `[autofocus]` target inside `panel`, honouring the author's explicit choice
 * over the "first focusable element" default. A marked custom element that is not itself focusable
 * (no `tabindex`, no `delegatesFocus`) hands focus to its own first focusable descendant, so
 * `<lr-input autofocus>` behaves like `<input autofocus>` rather than doing nothing.
 */
function focusAutofocusTarget(panel: HTMLElement, candidates = collectAutofocusElements(panel)): boolean {
  for (const candidate of candidates) {
    if (tryFocus(candidate)) return true;
    if (focusFirstOf(collectFocusableElements(candidate))) return true;
  }
  return false;
}

function auxiliaryRoots(entry: OverlayEntry): HTMLElement[] {
  const panel = entry.options.panel();
  return [...new Set(entry.options.auxiliaryRoots?.() ?? [])].filter(
    (root) => root.isConnected && root.ownerDocument === entry.state.document &&
      (!panel || !composedContains(panel, root)),
  );
}

function entryContainsFocus(entry: OverlayEntry, panel: HTMLElement): boolean {
  const active = activeFocusFromHost(panel);
  if (!entry.options.auxiliaryRoots) return composedContains(panel, active);
  return active !== null && isComposedFocusAvailable(active) &&
    [panel, ...auxiliaryRoots(entry)].some((root) => composedContains(root, active));
}

/**
 * The trap's Tab order: the panel's stops, then each auxiliary root's, each listed once. Unlike
 * initial focus, this follows the browser's own sequential navigation, so an `aria-disabled`
 * control or content skipped by `content-visibility: auto` at a panel edge is reached instead of
 * being wrapped past.
 */
function entryTabStops(entry: OverlayEntry, panel: HTMLElement): HTMLElement[] {
  const roots = entry.options.auxiliaryRoots ? [panel, ...auxiliaryRoots(entry)] : [panel];
  return [...new Set(roots.flatMap((root) =>
    collectComposedFocusTargets(root, { browserTabOrder: true }).elements))];
}

/** `element` and its flattened-tree ancestors, outermost first. */
function composedPath(element: Element): Element[] {
  const path: Element[] = [];
  for (let current: Element | null = element; current; current = flattenedParentElement(current)) path.unshift(current);
  return path;
}

/** Whether the element at the end of `first` precedes the one ending `second` in composed order. */
function precedes(first: readonly Element[], second: readonly Element[]): boolean {
  let index = 0;
  while (first[index] && first[index] === second[index]) index += 1;
  if (!first[index]) return Boolean(second[index]);
  // DOCUMENT_POSITION_FOLLOWING: the branches are siblings in one tree at the first divergence.
  return Boolean(second[index] && first[index]!.compareDocumentPosition(second[index]!) & 4);
}

/** A tooltip with nothing in it that can take the focus. */
function isTextTooltip(entry: OverlayEntry): boolean {
  const panel = entry.options.panel();
  return entry.options.passesPress === true && (!panel || collectFocusableElements(panel).length === 0);
}

/** Whether nothing outside the stack, such as a native modal dialog, keeps the focus from `entry`. */
function mayTakeFocus(entry: OverlayEntry): boolean {
  return entry.active && entry.registered && entry.state.routingSuspensions.size === 0 && ownsNativeModalContext(entry);
}

/** The open overlay that takes over the focus: the topmost one, past tooltips that only show text. */
function focusSuccessor(state: OverlayDocumentState): OverlayEntry | undefined {
  for (let index = state.stack.length - 1; index >= 0; index -= 1) {
    const entry = state.stack[index]!;
    if (!isTextTooltip(entry)) return entry;
  }
  return undefined;
}

/** Whether an overlay above `entry` owns the focus, also while it leaves it on its trigger. A tooltip
 *  owns the focus only while it holds it. An overlay that contains the panel does not count. */
function focusOwnedAbove(entry: OverlayEntry, panel: HTMLElement): boolean {
  return entry.state.stack.some((above) => {
    if (above.stackOrder <= entry.stackOrder) return false;
    const root = above.options.panel();
    if (root && composedContains(root, panel)) return false;
    return !above.options.passesPress || (root !== null && entryContainsFocus(above, root));
  });
}

function focusEntry(entry: OverlayEntry, preserveCurrent = true): void {
  const panel = entry.options.panel();
  if (!panel) return;
  if (preserveCurrent && entryContainsFocus(entry, panel)) return;

  if (entry.initialFocusDecision === undefined) {
    entry.initialFocusDecision = entry.options.beforeInitialFocus?.() !== false;
  }
  if (!entry.initialFocusDecision) return;

  const candidates = collectAutofocusElements(panel);
  if (focusAutofocusTarget(panel, candidates)) return;
  let known: HTMLElement | undefined;
  const preferred = entry.options.preferredInitialFocus?.((target) => { known = target; }) ?? null;
  let focusedDescendant = false;
  if (preferred && composedContains(panel, preferred) && tryFocus(preferred, preferred === known)) {
    focusedDescendant = preferred !== panel;
  } else if (focusFirstOf(collectFocusableElements(panel))) {
    focusedDescendant = true;
  } else {
    panel.focus();
  }

  // A just-connected custom control can have no shadow focus target on the first pass.
  // Skip the subtree scan when synchronous focus already landed on an interactive descendant
  // and no pending `[autofocus]` candidates remain.
  if (candidates.length > 0 || !focusedDescendant) {
    retryPendingAutofocus(entry, panel, candidates);
  }
}

const MAX_PENDING_SCAN_NODES = 2_000;

/** Custom elements in `panel`'s flattened tree: slotted content and open shadow roots included,
 *  since a shadow panel's consumer content is assigned through a slot. Bounded. */
function composedCustomElements(panel: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  const visited = new Set<Element>();
  const pending: Element[] = [...childrenOf(panel), ...(panel.shadowRoot?.children ?? [])];
  let budget = MAX_PENDING_SCAN_NODES;
  while (pending.length > 0 && budget > 0) {
    const element = pending.pop()!;
    if (visited.has(element)) continue;
    visited.add(element);
    budget -= 1;
    if (localNameOf(element).includes('-') && isHtmlElement(element)) found.push(element);
    if (localNameOf(element) === 'slot' && 'assignedElements' in element) {
      const assigned = (element as HTMLSlotElement).assignedElements({ flatten: true });
      pending.push(...(assigned.length > 0 ? assigned : childrenOf(element)));
    } else {
      pending.push(...(shadowRootOf(element)?.children ?? []));
      pending.push(...childrenOf(element));
    }
  }
  return found;
}

/** A just-connected custom control, or one whose controls render after its first update, can have
 *  no focus target on the first pass: retry once next frame while this opening still owns focus. */
function retryPendingAutofocus(
  entry: OverlayEntry,
  panel: HTMLElement,
  candidates: readonly HTMLElement[],
  requireTopmost = true,
): void {
  const pending = candidates.filter(candidate => localNameOf(candidate).includes('-'));
  const scanAll = pending.length === 0 && candidates.length === 0;
  if (!pending.length && !scanAll) return;
  const doc = entry.state.document;
  const fallback = activeFocusFromHost(panel);
  const generation = entry.suspendGeneration;
  const customElementsInPanel = scanAll ? composedCustomElements(panel) : pending;
  if (scanAll && customElementsInPanel.length === 0) return;
  const waitUpdates: Promise<unknown>[] = [];
  for (const el of customElementsInPanel) {
    const uc = (el as HTMLElement & { updateComplete?: unknown }).updateComplete;
    if (uc && typeof (uc as PromiseLike<unknown>).then === 'function') {
      waitUpdates.push(Promise.resolve(uc).catch(() => undefined));
    }
  }
  const attempt = (): void => {
    if (!mayTakeFocus(entry) || (requireTopmost ? !entry.handle.isTopmost() : focusOwnedAbove(entry, panel)) ||
        generation !== entry.suspendGeneration ||
        entry.options.panel() !== panel || activeFocusFromHost(panel) !== fallback) return;
    const nextCandidates = collectAutofocusElements(panel);
    const targets = pending.length
      ? nextCandidates.filter(candidate => pending.includes(candidate))
      : nextCandidates;
    focusAutofocusTarget(panel, targets);
  };
  if (waitUpdates.length > 0) {
    void Promise.all(waitUpdates).then(() => {
      scheduleFrameOrHidden(doc, attempt);
    });
  } else {
    scheduleFrameOrHidden(doc, attempt);
  }
}

function handleTab(entry: OverlayEntry, event: KeyboardEvent): void {
  const panel = entry.options.panel();
  if (!panel) return;
  const focusable = entryTabStops(entry, panel);
  if (focusable.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }

  const active = activeFocusFromHost(panel);
  // safe: focusable.length === 0 returns early above, so both ends exist.
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  const activeIndex = active ? focusable.indexOf(active as HTMLElement) : -1;
  if (activeIndex === -1) {
    let target: HTMLElement | undefined;
    const roots = entry.options.auxiliaryRoots ? [panel, ...auxiliaryRoots(entry)] : [panel];
    if (active && roots.some((root) => composedContains(root, active))) {
      // Focus inside the entry that is not itself a stop (an error summary or heading at
      // tabindex="-1", a host whose controls sit in a closed shadow root) continues from its own
      // position; only focus outside the entry, or past either end, wraps.
      const activePath = composedPath(active);
      if (event.shiftKey) {
        for (let index = focusable.length - 1; index >= 0 && !target; index -= 1) {
          if (precedes(composedPath(focusable[index]!), activePath)) target = focusable[index];
        }
      } else {
        target = focusable.find((stop) => precedes(activePath, composedPath(stop)));
      }
      // Native Tab already reaches a natively tabbable neighbour (and enters a closed root first).
      if (target && target.tabIndex >= 0 && !entry.options.auxiliaryRoots) return;
    }
    event.preventDefault();
    (target ?? (event.shiftKey ? last : first)).focus();
  } else if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  } else {
    const next = focusable[activeIndex + (event.shiftKey ? -1 : 1)];
    // Overflowing scroll regions join the managed order even with tabindex="-1".
    // Native sequential navigation would skip these interior stops.
    if (next && (next.tabIndex < 0 || auxiliaryRoots(entry).length > 0)) {
      event.preventDefault();
      next.focus();
    }
  }
}

function nearestTrappingEntryBelowTop(state: OverlayDocumentState): OverlayEntry | undefined {
  for (let index = state.stack.length - 2; index >= 0; index -= 1) {
    const entry = state.stack[index];
    if (entry?.trapTab) return entry;
  }
  return undefined;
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

/** How long after its release a press can still be followed by its click. */
const PRESS_CLICK_WAIT_MS = 500;

/** A pointer that comes back with no button down was released outside, which not every browser reports. */
const PRESS_END_EVENTS = ['pointerup', 'pointercancel', 'pointerover'] as const;

/** The topmost overlay that reacts to presses. */
function pressOwner(state: OverlayDocumentState): OverlayEntry | undefined {
  for (let index = state.stack.length - 1; index >= 0; index -= 1) {
    if (!state.stack[index]!.options.passesPress) return state.stack[index];
  }
  return undefined;
}

function startState(state: OverlayDocumentState): void {
  if (state.started) return;
  state.started = true;
  state.document.addEventListener('keydown', state.onKeyDown);
  state.pressView = state.document.defaultView;
  // On the window, ahead of every popup's own outside-press listener on the document.
  state.pressView?.addEventListener('pointerdown', state.onPress, true);
  for (const type of PRESS_END_EVENTS) state.pressView?.addEventListener(type, state.onPressEnd, true);
  state.pressView?.addEventListener('click', state.onClick, true);
}

function stopState(state: OverlayDocumentState): void {
  state.started = false;
  state.document.removeEventListener('keydown', state.onKeyDown);
  state.pressView?.removeEventListener('pointerdown', state.onPress, true);
  for (const type of PRESS_END_EVENTS) state.pressView?.removeEventListener(type, state.onPressEnd, true);
  state.pressView?.removeEventListener('click', state.onClick, true);
  state.pressView = undefined;
  state.press = undefined;
}

/** Whether no native modal dialog covers the entry: either none is open, or the entry's panel is
 *  inside it. A panel behind a native modal is inert there and cannot own keys, focus or clicks. */
function ownsNativeModalContext(entry: OverlayEntry): boolean {
  const nativeModal = getActiveNativeModal(entry.state.document);
  if (!nativeModal) return true;
  const panel = entry.options.panel();
  return panel !== null && composedContains(nativeModal, panel);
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
    } else if (event.key === 'Tab') {
      if (entry.trapTab) {
        entry.trapTab(entry, event);
        return;
      }
      entry.options.onTab?.();
      // A nontrapping popup above a focus-trapping overlay (a keyboard-opened tooltip, an open
      // listbox) must not suspend that overlay's wrap while focus is still inside it. Focus held
      // by the popup outside the trapping panel is left alone.
      const trapping = nearestTrappingEntryBelowTop(state);
      const trappingPanel = trapping?.options.panel();
      const nativeModal = getActiveNativeModal(doc);
      if (
        trapping && trappingPanel && !event.defaultPrevented &&
        (!nativeModal || composedContains(nativeModal, trappingPanel)) &&
        entryContainsFocus(trapping, trappingPanel)
      ) {
        trapping.trapTab?.(trapping, event);
      }
    }
  };
  // Ends the press that is under way now, never a later one that starts before the timer runs.
  const endPress = (delay?: number): void => {
    const { press } = state;
    if (press) setTimeout(() => { if (state.press === press) state.press = undefined; }, delay);
  };
  state.onPress = (event: Event) => {
    const { button, isPrimary } = event as PointerEvent;
    // Scripted presses and further fingers leave the press that is under way alone.
    if (!event.isTrusted || isPrimary === false) return;
    // Only the main button makes a click.
    state.press = button > 0 ? undefined : { owner: pressOwner(state) };
  };
  state.onPressEnd = (event: Event) => {
    const { buttons, isPrimary } = event as PointerEvent;
    if (!event.isTrusted || isPrimary === false || (event.type === 'pointerover' && buttons > 0)) return;
    if (event.type === 'pointercancel') state.press = undefined;
    // No click follows a release outside the window. The click of a tap can take 350 ms to arrive.
    else endPress(PRESS_CLICK_WAIT_MS);
  };
  state.onClick = (event: Event) => {
    if (event.isTrusted) {
      endPress();
      return;
    }
    state.scriptedClicks.add(event);
    // `click()` returns before any microtask runs, so the event is let go right after its dispatch.
    queueMicrotask(() => { state.scriptedClicks.delete(event); });
  };
  states.set(doc, state);
  return state;
}

function stateFor(doc: Document): OverlayDocumentState {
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

/** Suspends Escape/Tab ownership while an external modal owns the document. */
export function acquireOverlayRoutingSuspension(doc: Document): () => void {
  ensureOverlayOpenerHooks();
  const state = stateFor(doc);
  const token = Symbol();
  let active = true;
  state.routingSuspensions.add(token);
  return () => {
    if (!active) return;
    active = false;
    state.routingSuspensions.delete(token);
  };
}
function restoreStackStyle(entry: OverlayEntry): void {
  const lease = entry.stackStyleLease;
  entry.stackStyleLease = undefined;
  entry.lastStackIndex = undefined;
  lease?.release();
}

function resolveEntryStackBase(entry: OverlayEntry, doc: Document): number {
  const inline = entry.options.host.style.getPropertyValue(STACK_BASE_PROPERTY).trim();
  if (entry.cachedStackBase !== undefined && entry.cachedStackBaseInline === inline) {
    return entry.cachedStackBase;
  }
  const base = resolveStackBase(entry.options.host, doc);
  entry.cachedStackBase = base;
  entry.cachedStackBaseInline = inline;
  return base;
}

function resolveStackBase(host: HTMLElement, doc: Document): number {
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
    // Respect an enclosing non-managed overlay's inherited stack index when no explicit base is set.
    const parent = host.isConnected ? flattenedParentElement(host) : null;
    if (parent) {
      const inherited = parent.ownerDocument.defaultView
        ?.getComputedStyle(parent)
        .getPropertyValue(STACK_PROPERTY)
        .trim();
      if (inherited) {
        const parsed = Number(inherited);
        if (Number.isFinite(parsed)) return Math.max(STACK_BASE, Math.trunc(parsed));
      }
    }
    return STACK_BASE;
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
  state.stackBases = new Map(entries.map((entry) => [entry, resolveEntryStackBase(entry, state.document)]));
}

function updateStackStyles(state: OverlayDocumentState): void {
  // Read all custom-property bases before writing inline styles to avoid read-write-read layout thrashing.
  const snapshot = [...state.stack];
  const known = state.stackBases;
  state.stackBases = undefined;
  const bases = snapshot.map((entry) => known?.get(entry) ?? resolveEntryStackBase(entry, state.document));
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
  entry.cachedStackBase = undefined;
  entry.cachedStackBaseInline = undefined;
  entry.lastStackIndex = undefined;
  readStackBases(state, state.stack);
  state.flushDepth += 1;
  try {
    // Release resources before any DOM-facing work. Restoring the stack style or notifying an
    // observer can synchronously flush a custom element's queued reconnect callback and re-register
    // this entry. Running the old release afterward would then overwrite or release the new
    // registration's resource handle instead of the one being removed.
    entry.deferredResourceRelease = entry.options.onUnregistered?.(state.document, deferResourceRelease);
    if (!entry.registered && entry.stackStyleLease) state.pendingRestores.add(entry);
    state.needsFlush = true;
  } finally {
    state.flushDepth -= 1;
  }
  flushStackState(state);
  return wasTopmost;
}

function syncEntryRegistration(entry: OverlayEntry): void {
  if (!entry.active || entry.manuallySuspended) {
    unregisterEntry(entry);
    return;
  }
  const state = stateFor(entry.options.host.ownerDocument);
  registerEntry(entry, state, entry.state === state);
}

function validRestoreFocusElement(value: unknown, doc: Document): HTMLElement | null {
  return isHtmlElement(value) && value.ownerDocument === doc ? value : null;
}

function resolveRestoreFocusTarget(entry: OverlayEntry): HTMLElement | null {
  const source = entry.restoreFocusTo;
  if (typeof source !== 'function') return validRestoreFocusElement(source, entry.state.document);
  try {
    return validRestoreFocusElement(source(), entry.state.document);
  } catch {
    // A consumer resolver must not interrupt overlay cleanup or strand the surviving stack.
    return null;
  }
}

function rebaseReturnTargets(entry: OverlayEntry): void {
  for (const candidate of entry.state.stack) {
    if (candidate === entry || candidate.stackOrder <= entry.stackOrder) continue;
    // Do not invoke a live resolver while overlay resources are still active. Explicit live resolvers
    // already own their structural fallback; ordinary captured/fixed targets retain legacy rebase
    // behavior and can inherit this entry's resolver for evaluation after final cleanup.
    const candidateTarget = typeof candidate.restoreFocusTo === 'function'
      ? null
      : validRestoreFocusElement(candidate.restoreFocusTo, entry.state.document);
    if (candidateTarget && composedContains(entry.options.host, candidateTarget)) {
      candidate.restoreFocusTo = entry.restoreFocusTo;
    }
  }
}

function appendClosedOwnerTargets(
  owners: readonly OverlayEntry[],
  results: HTMLElement[],
  seenElements: Set<HTMLElement>,
  seenEntries: Set<OverlayEntry>,
): void {
  for (const owner of owners) {
    if (owner.active || seenEntries.has(owner)) continue;
    seenEntries.add(owner);
    const target = resolveRestoreFocusTarget(owner);
    if (!target || seenElements.has(target)) continue;
    seenElements.add(target);
    results.push(target);
    appendClosedAncestorsOf(target, owner.options.host, results, seenElements, seenEntries);
  }
}

function appendClosedAncestorsOf(
  element: Element,
  excludeHost: HTMLElement | null,
  results: HTMLElement[],
  seenElements: Set<HTMLElement>,
  seenEntries: Set<OverlayEntry>,
): void {
  for (let node = flattenedParentElement(element); node; node = flattenedParentElement(node)) {
    if (node === excludeHost) continue;
    const owner = hostEntries.get(node);
    if (!owner || owner.active || seenEntries.has(owner)) continue;
    const panel = owner.options.panel();
    if (panel && composedContains(panel, element)) {
      appendClosedOwnerTargets([owner], results, seenElements, seenEntries);
    }
  }
}

function resolveDynamicClosedOverlayTargets(opener: HTMLElement): readonly HTMLElement[] {
  const results: HTMLElement[] = [];
  const seenElements = new Set<HTMLElement>([opener]);
  const seenEntries = new Set<OverlayEntry>();
  appendClosedAncestorsOf(opener, null, results, seenElements, seenEntries);
  return results;
}

/** Remembers the overlays whose popup holds `opener`, so a row whose menu has closed (or that was
 *  removed since) can hand the focus return to that menu's trigger. An overlay that is still open
 *  is skipped at close time: focus then stays in it. */
function recordOpenerOwners(opener: HTMLElement | null, host: HTMLElement): void {
  if (!opener) return;
  recordOpenerSurroundings(opener);
  const owners: OverlayEntry[] = [];
  for (let node = flattenedParentElement(opener); node; node = flattenedParentElement(node)) {
    const owner = node === host ? undefined : hostEntries.get(node);
    const panel = owner?.options.panel();
    if (owner && panel && composedContains(panel, opener)) owners.push(owner);
  }
  recordClosedOverlayTargets(opener, owners.length === 0 ? undefined : () => {
    const results: HTMLElement[] = [];
    const seenElements = new Set<HTMLElement>([opener]);
    const seenEntries = new Set<OverlayEntry>();
    appendClosedOwnerTargets(owners, results, seenElements, seenEntries);
    return results;
  });
}

let openerHooksRegistered = false;

function ensureOverlayOpenerHooks(): void {
  if (openerHooksRegistered) return;
  openerHooksRegistered = true;
  registerOverlayOpenerHooks({
    recordOwners: recordOpenerOwners,
    resolveDynamicOwners: resolveDynamicClosedOverlayTargets,
    claims: (doc) => {
      const state = states.get(doc);
      const stack = state?.stack ?? [];
      return {
        modals: [...(state?.routingSuspensions ?? []), ...stack.filter((entry) => entry.options.modal)],
        popups: stack.filter((entry) => !isTextTooltip(entry)),
      };
    },
  });
}

type FocusReturnOutcome = 'preserved' | 'moved' | 'fallback' | 'none';

function restoreEntryFocus(
  entry: OverlayEntry,
  activeBeforeCleanup: Element | null,
  availableBeforeCleanup: boolean,
): FocusReturnOutcome {
  const doc = entry.state.document;
  const { host } = entry.options;
  const active = activeFocusFromHost(host);
  const panel = entry.options.panel();
  const insideClosing =
    active !== null &&
    (composedContains(host, active) ||
      (panel !== null && entryContainsFocus(entry, panel)));
  // A control that only became focus-available because `unregisterEntry` lifted this modal's
  // inerting was unavailable while the overlay was active, so treat it as lost rather than an
  // intentional outside focus move.
  const staleInertFocus = active !== null && active === activeBeforeCleanup && !availableBeforeCleanup;
  // Focus inside the closing overlay is returned either way, so its availability is not read.
  const lost =
    insideClosing ||
    !active ||
    active === doc.body ||
    active === doc.documentElement ||
    !active.isConnected ||
    staleInertFocus ||
    !isComposedFocusAvailable(active);
  const next = focusSuccessor(entry.state);
  if (!lost) {
    // Focus already sits on a connected, focusable control outside the closing overlay (an
    // outside click or a synchronous close-listener focus move). Never yank it back; only a
    // surviving focus-trapping overlay beneath reclaims focus that lies outside its trap.
    if (next?.trapTab) focusEntry(next, true);
    return 'preserved';
  }
  const target = resolveRestoreFocusTarget(entry);
  if (activeFocusFromHost(host) !== active) return 'preserved';
  if (tryFocus(target)) return 'moved';
  const fallbacks = closedOverlayTargetsFor(target);
  if (activeFocusFromHost(host) !== active) return 'preserved';
  if (fallbacks.some((fallback) => tryFocus(fallback))) return 'fallback';
  if (target && !target.isConnected) {
    // When another overlay still sits beneath this one, never escape into document siblings
    // outside that overlay's panel; recover inside its panel or fall through to `focusEntry(next)`.
    const scope = next ? next.options.panel() : null;
    if (!next || scope) {
      const neighbor = targetNearRemoved(target, entry.options.host, scope);
      if (tryFocus(neighbor)) return 'fallback';
    }
  }
  if (next) {
    focusEntry(next, false);
    return 'fallback';
  }
  return 'none';
}

function deactivateEntry(
  entry: OverlayEntry,
  restoreFocus: boolean,
  deferResourceRelease = false,
): (() => void) | undefined {
  if (!entry.active) return undefined;
  const host = entry.options.host;
  cancelDeferredFocusReturn(host);
  const { release, outcome } = deactivateActiveEntry(entry, restoreFocus, deferResourceRelease);
  if (restoreFocus && outcome !== 'preserved') {
    const pass = entry.options.deferredReturn?.();
    if (pass) {
      scheduleDeferredFocusReturn({
        ...pass,
        host: host as DeferredHost,
        landedIsFallback: pass.landedIsFallback ?? (outcome === 'moved' || outcome === 'fallback'),
      });
    }
  }
  return release;
}

function deactivateActiveEntry(
  entry: OverlayEntry,
  restoreFocus: boolean,
  deferResourceRelease: boolean,
): { readonly release: (() => void) | undefined; readonly outcome: FocusReturnOutcome } {
  // Read before any cleanup: unregistering can run consumer hooks, lift inerting, and move focus.
  const docBeforeCleanup = entry.state.document;
  const activeBeforeCleanup = activeFocusFromHost(entry.options.host);
  const availableBeforeCleanup =
    activeBeforeCleanup !== null &&
    activeBeforeCleanup !== docBeforeCleanup.body &&
    activeBeforeCleanup !== docBeforeCleanup.documentElement &&
    activeBeforeCleanup.isConnected &&
    // Only focus outside the closing overlay asks whether its inerting had covered it.
    (composedContains(entry.options.host, activeBeforeCleanup) || isComposedFocusAvailable(activeBeforeCleanup));
  const heldFocus = panelHoldsFocus(entry);
  rebaseReturnTargets(entry);
  const ownedFocus = focusSuccessor(entry.state) === entry;
  const wasTopmost = unregisterEntry(entry, deferResourceRelease);
  const deferredResourceRelease = entry.deferredResourceRelease;
  entry.deferredResourceRelease = undefined;
  entry.active = false;
  entry.manuallySuspended = false;
  entry.suspendGeneration++;
  entry.options.onDeactivate?.();
  // A tooltip that only shows text can be open above an overlay that still owns the focus.
  if (!wasTopmost && !ownedFocus) return { release: deferredResourceRelease, outcome: 'none' };
  if (restoreFocus) {
    const outcome = restoreEntryFocus(entry, activeBeforeCleanup, availableBeforeCleanup);
    return { release: deferredResourceRelease, outcome };
  }
  // Hand focus to the surviving top overlay only when the closing one held it. An overlay that closes
  // while focus sits elsewhere (a hover-closed tooltip or panel, with focus in an unrelated field) must
  // leave that focus alone rather than pull it into an unrelated overlay beneath. A focus-trapping
  // overlay beneath still reclaims focus, since keeping focus inside it is its contract.
  const next = focusSuccessor(entry.state);
  if (!next) return { release: deferredResourceRelease, outcome: 'none' };
  if (heldFocus) {
    focusEntry(next);
  } else if (next.trapTab) {
    const doc = entry.state.document;
    const active = activeFocusFromHost(entry.options.host);
    if (!entry.options.host.isConnected || (active && active !== doc.body && active !== doc.documentElement)) {
      focusEntry(next);
    } else {
      // Focus is momentarily nowhere while the closing host is still attached: a keyboard-opened
      // hint closing on the trigger's blur runs before the browser lands focus on the next
      // control. Reclaiming now would yank focus to the trap's first stop and defeat that Tab;
      // wait out the move, then reclaim only if focus really was lost.
      const reclaim = (): void => {
        if (mayTakeFocus(next) && focusSuccessor(next.state) === next) focusEntry(next);
      };
      const view = doc.defaultView;
      if (view) view.setTimeout(reclaim, 0);
      else setTimeout(reclaim, 0);
    }
  }
  return { release: deferredResourceRelease, outcome: 'none' };
}

function panelHoldsFocus(entry: OverlayEntry): boolean {
  const panel = entry.options.panel();
  return panel !== null && entryContainsFocus(entry, panel);
}

/**
 * Adds an overlay to a stack scoped to its own `ownerDocument`. One document
 * listener routes Escape and Tab only to the top entry, while modal inerting,
 * visual stack depth, and focus return are recomputed as entries move.
 */
export function activateOverlayStack(options: OverlayStackActivationOptions): OverlayStackHandle {
  return activateEntry(options, options.trapFocus !== false ? handleTab : undefined);
}

/** Leave the Tab traversal code out of bundles that only register nonmodal popups. A popup
 *  above a modal still hands Tab to that modal's own trap in the shared stack. */
export function activateNonmodalStackEntry(
  options: OverlayStackActivationOptions & { modal: false; trapFocus: false },
): OverlayStackHandle {
  return activateEntry(options);
}

function activateEntry(options: OverlayStackActivationOptions, trapTab?: typeof handleTab): OverlayStackHandle {
  cancelDeferredFocusReturn(options.host);
  const previous = hostEntries.get(options.host);
  const inheritedReturnTarget = previous?.active ? previous.restoreFocusTo : undefined;
  if (previous?.active) previous.handle.deactivate({ restoreFocus: false });

  const doc = (options.host as unknown as { readonly ownerDocument?: Document | null }).ownerDocument;
  if (!doc) return createInactiveOverlayHandle();
  ensureOverlayOpenerHooks();
  const active = activeFocusFromHost(options.host);
  const captured = active && typeof (active as HTMLElement).focus === 'function' ? (active as HTMLElement) : null;
  const entry = {} as OverlayEntry;
  entry.options = options;
  entry.trapTab = trapTab;
  entry.restoreFocusTo =
    options.restoreFocusTo !== undefined ? options.restoreFocusTo : (inheritedReturnTarget ?? captured);
  // A surface that presented itself first already moved focus, so its recorded opener wins.
  recordOpenerOwners(
    typeof entry.restoreFocusTo === 'function' ? captured : validRestoreFocusElement(entry.restoreFocusTo, doc),
    options.host,
  );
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
    focusInitial: () => {
      if (entry.handle.isTopmost()) focusEntry(entry);
    },
    focusAutofocus: () => {
      const panel = entry.options.panel();
      if (!panel || !mayTakeFocus(entry) || focusOwnedAbove(entry, panel)) return false;
      if (entryContainsFocus(entry, panel)) {
        // A native dialog has already moved the focus to its autofocus control.
        recordOverlayFocus(activeFocusFromHost(panel)!);
        return false;
      }
      const candidates = collectAutofocusElements(panel);
      if (focusAutofocusTarget(panel, candidates)) return true;
      retryPendingAutofocus(entry, panel, candidates, false);
      return false;
    },
    updateRestoreFocusTo: (target) => {
      if (!entry.active) return;
      entry.restoreFocusTo = target;
      if (typeof target !== 'function') {
        recordOpenerOwners(validRestoreFocusElement(target, entry.state.document), entry.options.host);
      }
    },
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
        syncEntryRegistration(entry);
      }
      queueMicrotask(() => {
        if (entry.active && !entry.registered && entry.suspendGeneration === generation && !entry.options.host.isConnected) {
          const doc = entry.state.document;
          const active = deepActiveElement(doc);
          const focusMoved = Boolean(
            active && active.isConnected && active !== doc.body && active !== doc.documentElement,
          );
          deactivateEntry(entry, !focusMoved);
        }
      });
    },
    resume: () => {
      if (!entry.active || !entry.manuallySuspended) return;
      entry.suspendGeneration++;
      entry.manuallySuspended = false;
      syncEntryRegistration(entry);
    },
    isTopmost: () => {
      return (
        mayTakeFocus(entry) &&
        entry.state.stack[entry.state.stack.length - 1] === entry
      );
    },
    isActive: () => entry.active,
    dismissBackdrop: () => {
      if (!entry.handle.isTopmost() || !entry.options.onBackdrop) return false;
      // A scripted click has no press of its own. It leaves the owner of a real press that is still
      // under way to the click of that press; its event phase is 0 again once its dispatch has ended.
      // A press that began while this overlay was still opening belongs to one below it.
      const owner = entry.state.press?.owner;
      if (owner && owner.stackOrder > entry.stackOrder &&
        ![...entry.state.scriptedClicks].some((click) => click.eventPhase !== 0)) return false;
      entry.options.onBackdrop();
      return true;
    },
  };

  hostEntries.set(options.host, entry);
  if (!entry.manuallySuspended) {
    registerEntry(entry, entry.state, true);
  }
  return entry.handle;
}
