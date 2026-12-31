import { scheduleFrameOrHidden } from './owner-animation-frame.js';
import { getActiveNativeModal } from './native-modal-context.js';
import { activeFocusFromHost, isFocusLost, recordOverlayFocus } from './active-element.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import {
  cancelDeferredFocusReturn,
  closedOverlayTargetsFor,
  focusOutsideFrame,
  recordClosedOverlayTargets,
  recordOpenerSurroundings,
  registerOverlayOpenerHooks,
  targetNearRemoved,
} from './deferred-focus-return.js';
import { isComposedFocusAvailable } from './focus-navigation.js';
import {
  collectComposedAutofocusElements,
  collectComposedFocusTargets,
  collectFocusableElements,
  hasComposedFocusableElement,
} from './focus-traversal.js';
import { isHtmlElement } from './dom-guards.js';
import { childrenOf, isConnectedOf, localNameOf, ownerDocumentOf, shadowRootOf } from './safe-dom-read.js';
import {
  createEntry,
  hostEntries,
  installOverlayFocusSupport,
  mayTakeFocus,
  openEntry,
  retireEntry,
  stateFor,
  states,
  type OverlayDocumentState,
  type OverlayEntry,
  type OverlayStackActivationOptions,
  type OverlayStackHandle,
} from './overlay-stack-core.js';

export { observeOverlayStack } from './overlay-stack-core.js';
export type {
  OverlayStackActivationOptions,
  OverlayStackEntrySnapshot,
  OverlayStackHandle,
  OverlayStackSnapshot,
} from './overlay-stack-core.js';

function createInactiveOverlayHandle(): OverlayStackHandle {
  const nothing = (): undefined => undefined;
  const no = (): boolean => false;
  return {
    focusInitial: nothing,
    focusAutofocus: no,
    updateRestoreFocusTo: nothing,
    deactivate: nothing,
    suspend: nothing,
    resume: nothing,
    isTopmost: no,
    isActive: no,
    dismissBackdrop: no,
  };
}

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
    focusRoots(entry, panel).some((root) => composedContains(root, active));
}

function focusRoots(entry: OverlayEntry, panel: HTMLElement): HTMLElement[] {
  return [panel, ...auxiliaryRoots(entry)];
}

/**
 * The trap's Tab order: the panel's stops, then each auxiliary root's, each listed once. Unlike
 * initial focus, this follows the browser's own sequential navigation, so an `aria-disabled`
 * control or content skipped by `content-visibility: auto` at a panel edge is reached instead of
 * being wrapped past.
 */
function entryTabStops(entry: OverlayEntry, panel: HTMLElement): HTMLElement[] {
  return [...new Set(focusRoots(entry, panel).flatMap((root) =>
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
  return entry.options.passesPress === true && (!panel || !hasComposedFocusableElement(panel));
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

/** Whether `entry` may still move the focus after a callback, which can close or cover it. */
function stillOwnsFocus(entry: OverlayEntry, panel: HTMLElement): boolean {
  return mayTakeFocus(entry) && entry.options.panel() === panel && !focusOwnedAbove(entry, panel);
}

function focusEntry(entry: OverlayEntry, preserveCurrent = true): void {
  const panel = entry.options.panel();
  if (!panel) return;
  if (preserveCurrent && entryContainsFocus(entry, panel)) return;

  if (entry.initialFocusDecision === undefined) {
    entry.initialFocusDecision = entry.options.beforeInitialFocus?.() !== false;
    if (!stillOwnsFocus(entry, panel)) return;
  }
  if (!entry.initialFocusDecision) return;

  const candidates = collectAutofocusElements(panel);
  if (focusAutofocusTarget(panel, candidates)) return;
  const known = entry.options.availableInitialFocus?.() ?? null;
  const preferred = known ?? entry.options.preferredInitialFocus?.() ?? null;
  if (entry.options.preferredInitialFocus && !stillOwnsFocus(entry, panel)) return;
  let focusedDescendant = false;
  if (preferred && composedContains(panel, preferred) && tryFocus(preferred, known !== null)) {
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
  const scanAll = candidates.length === 0;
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
    if (active && focusRoots(entry, panel).some((root) => composedContains(root, active))) {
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

function highestTrappingEntry(state: OverlayDocumentState): OverlayEntry | undefined {
  for (let index = state.stack.length - 1; index >= 0; index -= 1) {
    const entry = state.stack[index];
    if (entry?.trapTab) return entry;
  }
  return undefined;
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

/** The topmost overlay whose host or panel the event passed through. */
function overlayAt(state: OverlayDocumentState, event: Event): OverlayEntry | undefined {
  const path = event.composedPath();
  for (let index = state.stack.length - 1; index >= 0; index -= 1) {
    const entry = state.stack[index]!;
    const panel = entry.options.panel();
    if (path.includes(entry.options.host) || (panel && path.includes(panel))) return entry;
  }
  return undefined;
}

function onStackTab(state: OverlayDocumentState, entry: OverlayEntry, event: KeyboardEvent): void {
  if (entry.trapTab) {
    entry.trapTab(entry, event);
    return;
  }
  entry.options.onTab?.();
  // A nontrapping popup above a focus-trapping overlay (a keyboard-opened tooltip, an open
  // listbox) must not suspend that overlay's wrap while focus is still inside it. Focus held
  // by the popup outside the trapping panel is left alone.
  // `onTab` can close the popup, which leaves that overlay on top.
  const trapping = state.routingSuspensions.size === 0 ? highestTrappingEntry(state) : undefined;
  const trappingPanel = trapping?.options.panel();
  const nativeModal = getActiveNativeModal(state.document);
  if (
    trapping && trappingPanel && !event.defaultPrevented &&
    (!nativeModal || composedContains(nativeModal, trappingPanel)) &&
    entryContainsFocus(trapping, trappingPanel)
  ) {
    trapping.trapTab?.(trapping, event);
  }
}

function trackPress(state: OverlayDocumentState): void {
  const view = state.document.defaultView;
  if (state.stopPress || !view) return;
  // Ends the press that is under way now, never a later one that starts before the timer runs.
  const endPress = (delay?: number): void => {
    const { press } = state;
    if (press) setTimeout(() => { if (state.press === press) state.press = undefined; }, delay);
  };
  const onPress = (event: Event): void => {
    const { button, isPrimary } = event as PointerEvent;
    // Scripted presses and further fingers leave the press that is under way alone.
    if (!event.isTrusted || isPrimary === false) return;
    const inside = overlayAt(state, event);
    // A second press finds the focus where the first one left it.
    state.insidePress = inside && {
      entry: inside, before: activeFocusFromHost(inside.options.host), landed: state.insidePress?.landed,
    };
    // Only the main button makes a click.
    state.press = button > 0 ? undefined : { owner: pressOwner(state) };
  };
  // A mouse moves the focus before `pointerup`, a tap only before `click`.
  const noteLanding = (): void => {
    const pressed = state.insidePress;
    if (!pressed) return;
    const { host } = pressed.entry.options;
    const active = activeFocusFromHost(host);
    if (active !== pressed.before) {
      pressed.landed = active && active !== host && composedContains(active, host) ? active : undefined;
    }
  };
  const onPressEnd = (event: Event): void => {
    const { buttons, isPrimary } = event as PointerEvent;
    if (!event.isTrusted || isPrimary === false || (event.type === 'pointerover' && buttons > 0)) return;
    if (event.type === 'pointerup') noteLanding();
    if (event.type === 'pointercancel') state.press = undefined;
    // No click follows a release outside the window. The click of a tap can take 350 ms to arrive.
    else endPress(PRESS_CLICK_WAIT_MS);
  };
  const onClick = (event: Event): void => {
    if (event.isTrusted) {
      noteLanding();
      endPress();
      return;
    }
    state.scriptedClicks.add(event);
    // `click()` returns before any microtask runs, so the event is let go right after its dispatch.
    queueMicrotask(() => { state.scriptedClicks.delete(event); });
  };
  // On the window, ahead of every popup's own outside-press listener on the document.
  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    ['pointerdown', onPress], ...PRESS_END_EVENTS.map((type) => [type, onPressEnd] as const), ['click', onClick],
  ];
  for (const [type, listener] of listeners) view.addEventListener(type, listener, true);
  state.stopPress = () => {
    for (const [type, listener] of listeners) view.removeEventListener(type, listener, true);
    state.stopPress = undefined;
    state.press = undefined;
    state.insidePress = undefined;
  };
}

/** Suspends Escape/Tab ownership while an external modal owns the document. */
export function acquireOverlayRoutingSuspension(doc: Document): () => void {
  ensureOverlayFocusSupport();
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

function validRestoreFocusElement(value: unknown, doc: Document): HTMLElement | null {
  return isHtmlElement(value) && ownerDocumentOf(value) === doc ? value : null;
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

/** The overlays, open or closed, whose panel holds `element`, innermost first. */
function ownersOf(element: Element, excludeHost: HTMLElement | null): OverlayEntry[] {
  const owners: OverlayEntry[] = [];
  for (let node = flattenedParentElement(element); node; node = flattenedParentElement(node)) {
    const owner = node === excludeHost ? undefined : hostEntries.get(node);
    const panel = owner?.options.panel();
    if (owner && panel && composedContains(panel, element)) owners.push(owner);
  }
  return owners;
}

/** Where the closed ones of `owners` return the focus, and the closed overlays around those places. */
function closedReturnTargets(opener: HTMLElement, owners: readonly OverlayEntry[]): HTMLElement[] {
  const results: HTMLElement[] = [];
  const seen = new Set<unknown>([opener]);
  const visit = (entries: readonly OverlayEntry[]): void => {
    for (const owner of entries) {
      if (owner.active || seen.has(owner)) continue;
      seen.add(owner);
      const target = resolveRestoreFocusTarget(owner);
      if (!target || seen.has(target)) continue;
      seen.add(target);
      results.push(target);
      visit(ownersOf(target, owner.options.host));
    }
  };
  visit(owners);
  return results;
}

/** Remembers the overlays whose popup holds `opener`, so a row whose menu has closed (or that was
 *  removed since) can hand the focus return to that menu's trigger. An overlay that is still open
 *  is skipped at close time: focus then stays in it. */
function recordOpenerOwners(opener: HTMLElement | null, host: HTMLElement): void {
  if (!opener) return;
  recordOpenerSurroundings(opener);
  const owners = ownersOf(opener, host);
  recordClosedOverlayTargets(opener, owners.length === 0 ? undefined : () => closedReturnTargets(opener, owners));
}

let focusSupportInstalled = false;

function ensureOverlayFocusSupport(): void {
  if (focusSupportInstalled) return;
  focusSupportInstalled = true;
  installOverlayFocusSupport({ onTab: onStackTab, trackPress, deactivate: deactivateEntry });
  registerOverlayOpenerHooks({
    recordOwners: recordOpenerOwners,
    resolveDynamicOwners: (opener) => closedReturnTargets(opener, ownersOf(opener, null)),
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
  pressLanding: Element | undefined,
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
  // A press on plain content inside the overlay put the focus on a focusable ancestor of it.
  const landed = pressLanding !== undefined && active === pressLanding && composedContains(pressLanding, host);
  const lost =
    insideClosing ||
    landed ||
    isFocusLost(active, doc) ||
    staleInertFocus ||
    !isComposedFocusAvailable(active!);
  const next = focusSuccessor(entry.state);
  if (!lost) {
    // Focus already sits on a connected, focusable control outside the closing overlay (an
    // outside click or a synchronous close-listener focus move). Never yank it back; only a
    // surviving focus-trapping overlay beneath reclaims focus that lies outside its trap.
    if (next?.trapTab) focusEntry(next, true);
    return 'preserved';
  }
  const target = resolveRestoreFocusTarget(entry);
  if (activeFocusFromHost(host) !== active || focusOutsideFrame(doc)) return 'preserved';
  if (tryFocus(target)) return 'moved';
  const fallbacks = closedOverlayTargetsFor(target);
  if (activeFocusFromHost(host) !== active || focusOutsideFrame(doc)) return 'preserved';
  if (fallbacks.some((fallback) => tryFocus(fallback))) return 'fallback';
  if (target && !isConnectedOf(target)) {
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
  deferResourceRelease: boolean,
): (() => void) | undefined {
  if (!entry.active) return undefined;
  cancelDeferredFocusReturn(entry.options.host);
  const { release, outcome } = deactivateActiveEntry(entry, restoreFocus, deferResourceRelease);
  if (restoreFocus && outcome !== 'preserved') entry.options.onFocusReturn?.(outcome !== 'none');
  return release;
}

/** Whether every overlay above `entry` is a popup inside it, such as the list of a combobox whose
 *  choice closes the popover around it before the list itself has closed. They vanish with it. */
function onlyOwnPopupsAbove(entry: OverlayEntry): boolean {
  const { stack } = entry.state;
  const index = stack.indexOf(entry);
  return index >= 0 && stack.slice(index + 1).every(
    (above) => !above.options.modal && composedContains(entry.options.host, above.options.host),
  );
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
    activeBeforeCleanup !== null && !isFocusLost(activeBeforeCleanup, docBeforeCleanup) &&
    // Only focus outside the closing overlay asks whether its inerting had covered it.
    (composedContains(entry.options.host, activeBeforeCleanup) || isComposedFocusAvailable(activeBeforeCleanup));
  const panel = entry.options.panel();
  const heldFocus = panel !== null && entryContainsFocus(entry, panel);
  // Retiring the last overlay of the document forgets its presses.
  const pressLanding = entry.state.insidePress?.landed;
  rebaseReturnTargets(entry);
  const ownedFocus =
    focusSuccessor(entry.state) === entry || (restoreFocus && heldFocus && onlyOwnPopupsAbove(entry));
  const { release, wasTopmost } = retireEntry(entry, deferResourceRelease);
  // A tooltip that only shows text can be open above an overlay that still owns the focus.
  if (!wasTopmost && !ownedFocus) return { release, outcome: 'none' };
  if (focusOutsideFrame(docBeforeCleanup)) return { release, outcome: 'preserved' };
  if (restoreFocus) {
    const outcome = restoreEntryFocus(entry, activeBeforeCleanup, availableBeforeCleanup, pressLanding);
    return { release, outcome };
  }
  // Hand focus to the surviving top overlay only when the closing one held it. An overlay that closes
  // while focus sits elsewhere (a hover-closed tooltip or panel, with focus in an unrelated field) must
  // leave that focus alone rather than pull it into an unrelated overlay beneath. A focus-trapping
  // overlay beneath still reclaims focus, since keeping focus inside it is its contract.
  const next = focusSuccessor(entry.state);
  if (!next) return { release, outcome: 'none' };
  if (heldFocus) {
    focusEntry(next);
  } else if (next.trapTab) {
    const doc = entry.state.document;
    const active = activeFocusFromHost(entry.options.host);
    if (!entry.options.host.isConnected || !isFocusLost(active, doc)) {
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
  return { release, outcome: 'none' };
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
  ensureOverlayFocusSupport();
  const active = activeFocusFromHost(options.host);
  const captured = active && typeof (active as HTMLElement).focus === 'function' ? (active as HTMLElement) : null;
  const restoreFocusTo =
    options.restoreFocusTo !== undefined ? options.restoreFocusTo : (inheritedReturnTarget ?? captured);
  // A surface that presented itself first already moved focus, so its recorded opener wins.
  recordOpenerOwners(
    typeof restoreFocusTo === 'function' ? captured : validRestoreFocusElement(restoreFocusTo, doc),
    options.host,
  );
  const entry = createEntry(options, doc, restoreFocusTo);
  entry.trapTab = trapTab;
  const handle: OverlayStackHandle = {
    ...entry.handle,
    focusInitial: () => {
      if (handle.isTopmost()) focusEntry(entry);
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
    dismissBackdrop: () => {
      if (!handle.isTopmost() || !entry.options.onBackdrop) return false;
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

  openEntry(entry);
  return handle;
}
