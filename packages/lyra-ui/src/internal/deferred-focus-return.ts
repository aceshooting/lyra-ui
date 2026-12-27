import { scheduleFrameOrHidden } from './owner-animation-frame.js';
import {
  collectComposedFocusTargets,
  firstComposedFocusTarget,
  focusFirstAvailable,
} from './focus-navigation.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import { isHtmlElement } from './dom-guards.js';
import { activeFocusFromHost } from './active-element.js';

/** Focusing a control in an inactive frame takes focus back from the surrounding page.
 *  A top-level page still needs its return when its window is in the background. */
export function focusOutsideFrame(doc: Document): boolean {
  const view = doc.defaultView;
  return view !== null && view !== view.top && !doc.hasFocus();
}

type FocusReturnCandidate = HTMLElement | null | undefined;

/** An explicit element or a callback that finds its current replacement during focus return. */
export type FocusReturnTarget = HTMLElement | (() => HTMLElement | null | undefined);

/** Resolves a consumer target within the closing overlay's document. */
export function resolveFocusReturnTarget(target: FocusReturnTarget | undefined, document: Document): HTMLElement | null {
  let element: unknown;
  try {
    element = typeof target === 'function' ? target() : target;
  } catch {
    return null;
  }
  return isHtmlElement(element) &&
    element.isConnected && element.ownerDocument === document &&
    element !== document.body && element !== document.documentElement
    ? element
    : null;
}

const closedOverlayTargets = new WeakMap<HTMLElement, () => readonly HTMLElement[]>();
let openerOwnerRecorder: ((opener: HTMLElement, host: HTMLElement) => void) | undefined;
let dynamicClosedOverlayResolver: ((opener: HTMLElement) => readonly HTMLElement[]) | undefined;
/** What may own the focus of a document: modals, and popups other than tooltips that only show text. */
interface FocusClaims {
  readonly modals: readonly unknown[];
  readonly popups: readonly unknown[];
}
let focusClaims: (doc: Document) => FocusClaims = () => ({ modals: [], popups: [] });

/** Registers overlay-stack hooks so nonmodal and contained openers record closed-overlay owners
 *  without adding a circular import into this leaf module. */
export function registerOverlayOpenerHooks(hooks: {
  readonly recordOwners: (opener: HTMLElement, host: HTMLElement) => void;
  readonly resolveDynamicOwners: (opener: HTMLElement) => readonly HTMLElement[];
  readonly claims: (doc: Document) => FocusClaims;
}): void {
  openerOwnerRecorder = hooks.recordOwners;
  dynamicClosedOverlayResolver = hooks.resolveDynamicOwners;
  focusClaims = hooks.claims;
}

/** Records how to find the return targets of the overlays whose popup held `opener`, or forgets
 *  them. The overlay stack records this while the opener is still in place. */
export function recordClosedOverlayTargets(
  opener: HTMLElement,
  resolve: (() => readonly HTMLElement[]) | undefined,
): void {
  if (resolve) closedOverlayTargets.set(opener, resolve);
  else closedOverlayTargets.delete(opener);
}

/** Return targets of the overlays that held `opener` and have closed since, innermost first: the
 *  dropdown trigger for a menu row that opened a dialog. Use them once `opener` cannot take focus. */
export function closedOverlayTargetsFor(opener: HTMLElement | null | undefined): readonly HTMLElement[] {
  if (!opener) return [];
  const recorded = closedOverlayTargets.get(opener)?.() ?? [];
  if (recorded.length > 0) return recorded;
  return dynamicClosedOverlayResolver?.(opener) ?? [];
}

interface OpenerSurroundings {
  readonly parent: Element;
  readonly next: Element | null;
  readonly previous: Element | null;
}
const openerSurroundings = new WeakMap<HTMLElement, readonly OpenerSurroundings[]>();

/** Records the sibling/parent chain around `opener` (including direct `<body>` children) so focus
 *  can land on the nearest surviving control if `opener` is removed before the surface closes. */
export function recordOpenerSurroundings(opener: HTMLElement): void {
  const { documentElement } = opener.ownerDocument;
  const surroundings: OpenerSurroundings[] = [];
  let child: Element = opener;
  for (let parent = flattenedParentElement(child); parent && parent !== documentElement;
    parent = flattenedParentElement(child)) {
    surroundings.push({ parent, next: child.nextElementSibling, previous: child.previousElementSibling });
    child = parent;
  }
  openerSurroundings.set(opener, surroundings);
}

function firstTargetExcluding(
  root: Element,
  host: HTMLElement,
  scope?: HTMLElement | null,
): HTMLElement | null {
  const fast = firstComposedFocusTarget(root);
  if (fast && !composedContains(host, fast) && (!scope || composedContains(scope, fast))) {
    return fast;
  }
  if (!fast) return null;
  for (const candidate of collectComposedFocusTargets(root).elements) {
    if (!composedContains(host, candidate) && (!scope || composedContains(scope, candidate))) {
      return candidate;
    }
  }
  return null;
}

/** For an opener that was removed while its surface was open: the control that took its place, else
 *  the nearest one around it. When `scope` is supplied (a surviving overlay panel beneath), only
 *  openers that actually lived inside `scope` recover within it; outside openers return `null` so
 *  the surviving overlay can run its own focus handoff. */
export function targetNearRemoved(
  opener: HTMLElement,
  host: HTMLElement,
  scope?: HTMLElement | null,
): HTMLElement | null {
  const surroundings = openerSurroundings.get(opener) ?? [];
  if (scope && !surroundings.some(({ parent }) => composedContains(scope, parent))) {
    return null;
  }
  for (const { parent, next, previous } of surroundings) {
    for (const root of [next, previous, parent]) {
      if (!root?.isConnected || root.ownerDocument !== host.ownerDocument || composedContains(host, root)) continue;
      if (scope && !composedContains(scope, root) && !composedContains(root, scope)) continue;
      const target = firstTargetExcluding(root, host, scope);
      if (target) return target;
    }
  }
  return null;
}

/** The element that held focus outside `host` when it opened -- the component's return target --
 *  or `null` when focus was on nothing focusable or already inside `host`. */
export function captureFocusReturnOpener(host: HTMLElement): HTMLElement | null {
  const doc = host.ownerDocument;
  const active = activeFocusFromHost(host) as HTMLElement | null;
  if (
    !active ||
    active === doc.body ||
    active === doc.documentElement ||
    typeof active.focus !== 'function' ||
    composedContains(host, active)
  ) return null;
  recordOpenerSurroundings(active);
  openerOwnerRecorder?.(active, host);
  return active;
}

/** One close's deferred focus return -- see `DeferredFocusReturn.schedule()`. */
export interface DeferredFocusReturnRequest {
  /** The closing component. Its update must complete before the pass runs, and a disconnected host
   *  abandons it unless `surviveDisconnect` is set. */
  host: HTMLElement & { readonly updateComplete: Promise<unknown> };
  /** Return targets in priority order, resolved when the pass runs rather than when it is
   *  scheduled, so a target the host re-shows or re-creates in the meantime is seen. The first one
   *  that can actually hold focus receives it; for lost focus, the return targets of the closed
   *  overlays that held a candidate follow. `<body>` and `<html>` are skipped: a component that
   *  recorded one as its opener (nothing held focus when it opened) has no opener candidate. */
  candidates: () => readonly FocusReturnCandidate[];
  /** Whether focus sitting on `active` is stranded by the close (typically: inside the component or
   *  its now-closed panel). Defaults to composed containment in `host`. Focus that has fallen to
   *  `<body>` always counts as stranded; focus still on the element captured at schedule time only
   *  counts as stranded when `landedIsFallback` is true. */
  stranded?: (active: Element) => boolean;
  /** Additional settle point awaited after the host's update, such as an exit animation whose end
   *  the host may be waiting on before it re-shows its trigger. */
  settled?: Promise<unknown>;
  /** Extra validity check evaluated before the pass acts (for example "still closed"). */
  isCurrent?: () => boolean;
  /** Final component-owned target step, invoked once every ordinary return candidate is
   *  unavailable. */
  fallback?: () => void;
  /** Whether focus at schedule time was produced by the close's own synchronous fallback return,
   *  so a preferred candidate that becomes focusable a frame later may replace it. When false
   *  (default), external focus already sitting outside `host` is never treated as stranded. */
  landedIsFallback?: boolean;
  /** Whether this pass should survive host disconnect after a settled close (for transient helpers
   *  such as `confirm()`/`prompt()` that remove the closed dialog on `lr-after-hide`). Adoption
   *  into another document and reopen still abandon the pass. */
  surviveDisconnect?: boolean;
}

/**
 * Completes an overlay's focus return after the close has been published and the host has had a
 * chance to react to it.
 *
 * Overlay focus return runs synchronously inside the closing component's own update, which is
 * before a host that learns of the close through an event can re-render. A host commonly hides its
 * own trigger (`visibility: hidden`, `hidden`, `inert`) while the overlay is open and re-shows it in
 * response to the close event; the synchronous return then finds a target that cannot take focus,
 * and focus falls to `<body>` or to a component-specific fallback. Keep that synchronous attempt --
 * it preserves the established timing whenever the target can already take focus -- and call
 * `schedule()` right after it.
 *
 * The pass waits for the host's update to complete, then any `settled` promise, then one animation
 * frame, so a host render scheduled from the close event -- a microtask, a task, or a frame callback
 * registered during that event -- has already landed. It acts only while focus is still stranded:
 * lost to `<body>`, still on a close-produced fallback target, or inside the region `stranded`
 * names. Focus the user or host deliberately moved elsewhere in the meantime is never taken back.
 * A press outside the closed surface ends the pass too, as it takes the focus itself; so does focus that
 * left the surface's frame for the page around it.
 * A control that had the focus in between and lost it, for example because it was removed, ends the pass.
 * A modal that opened since also ends it, and a popup that opened since keeps the focus on
 * the fallback target it may have opened from.
 * It then focuses the first candidate that can hold focus -- never `<body>` or the document element,
 * where lost focus already sits -- or invokes the optional component-owned fallback when none can.
 * Without such a fallback, an opener that was removed hands lost focus to the control nearest to
 * where it was. One bounded pass, not a poll.
 *
 * `cancel()` -- and a later `schedule()` -- abandons a pending pass. Call it when the overlay
 * reopens, closes again, or the component disconnects.
 */
class DeferredFocusReturn {
  private generation = 0;
  private cancelFrame?: () => void;
  private stopWatching?: (() => void) | undefined;
  private survivesDisconnect = false;

  /** Abandons any pending pass. When `preserveSurviving` is set (host disconnect after a settled
   *  close), a pass opted into `surviveDisconnect` stays scheduled so transient dialog removal does
   *  not strand focus on `<body>`. */
  cancel(preserveSurviving = false): void {
    if (preserveSurviving && this.survivesDisconnect) return;
    this.generation++;
    this.survivesDisconnect = false;
    this.stopWatching?.();
    const cancel = this.cancelFrame;
    this.cancelFrame = undefined;
    cancel?.();
  }

  /** Schedules the deferred pass for one close, replacing any pass still pending. */
  schedule(request: DeferredFocusReturnRequest): void {
    this.cancel();
    const generation = this.generation;
    const { host } = request;
    const doc = host.ownerDocument;
    const view = doc.defaultView;
    const landed = activeFocusFromHost(host);
    // A host that was removed no longer leads to a closed shadow root around it; what had the focus still does.
    const origin = (): Element => (landed?.isConnected && !host.isConnected ? landed : host);
    const focusNow = (): Element | null => activeFocusFromHost(origin());
    const isStranded = (active: Element): boolean => request.stranded?.(active) ?? composedContains(host, active);
    let movedOn = false;
    const onFocusIn = (): void => {
      const active = focusNow();
      movedOn ||= active !== null && active !== landed && active !== doc.body && !isStranded(active);
    };
    // A move between two controls of one shadow root is not reported outside that root.
    const roots: Node[] = [];
    for (let node: Element | undefined = origin(); node;) {
      const root = node.getRootNode();
      roots.push(root);
      node = root.nodeType === 11 ? (root as ShadowRoot).host : undefined;
    }
    for (const root of roots) root.addEventListener('focusin', onFocusIn, true);
    // A press on plain text takes the focus away without a `focusin`. The focus moves with `mousedown`,
    // which a touch that scrolls never sends. A press that closed the surface began before.
    let press: Event | undefined;
    let outside = false;
    const onPress = (event: Event): void => {
      if (!event.isTrusted) return;
      if (event.type === 'mousedown') movedOn ||= outside;
      else {
        press = event;
        locatePress(event);
      }
    };
    // The window sees only the host of a closed shadow root around the surface; each root sees further in.
    const locatePress = (event: Event): void => {
      if (event === press) outside = !isStranded(event.composedPath()[0] as Element);
    };
    for (const type of ['pointerdown', 'mousedown']) view?.addEventListener(type, onPress, true);
    for (const root of roots) root.addEventListener('pointerdown', locatePress, true);
    const stopWatching = (): void => {
      for (const root of roots) {
        root.removeEventListener('focusin', onFocusIn, true);
        root.removeEventListener('pointerdown', locatePress, true);
      }
      for (const type of ['pointerdown', 'mousedown']) view?.removeEventListener(type, onPress, true);
    };
    this.stopWatching = stopWatching;
    const claimed = focusClaims(doc);
    const surviveDisconnect = request.surviveDisconnect === true;
    this.survivesDisconnect = surviveDisconnect;
    // An adopted host belongs to another document now; this pass must not move focus in either.
    const current = (): boolean =>
      generation === this.generation &&
      (surviveDisconnect || host.isConnected) &&
      host.ownerDocument === doc &&
      (request.isCurrent?.() ?? true);
    const run = (): void => {
      this.cancelFrame = undefined;
      stopWatching();
      if (generation === this.generation) this.survivesDisconnect = false;
      if (!current() || movedOn || focusOutsideFrame(doc)) return;
      const active = focusNow();
      const lost = !active || active === doc.body || active === doc.documentElement || !active.isConnected;
      const inHost = active !== null && isStranded(active);
      const claims = focusClaims(doc);
      if (claims.modals.some((modal) => !claimed.modals.includes(modal))) return;
      const stranded = lost || inHost || (request.landedIsFallback === true && active === landed &&
        claims.popups.every((popup) => claimed.popups.includes(popup)));
      if (!stranded) return;
      let candidates: readonly FocusReturnCandidate[];
      // Focus that landed on an unrelated control is not pulled to a closed overlay's trigger.
      const focusLost = lost || inHost;
      try {
        const own = request.candidates();
        candidates = focusLost ? [...own, ...own.flatMap(closedOverlayTargetsFor)] : own;
      } catch {
        // A resolver must not throw out of a deferred frame callback.
        return;
      }
      if (!current() || focusNow() !== active || focusOutsideFrame(doc)) return;
      // `<body>` and the document element are where lost focus already sits, never a place to return
      // it to -- and focusing either reads back as success, since every focused element is inside it.
      const returnable = candidates.filter((c) =>
        c !== doc.body && c !== doc.documentElement && (!c || c.ownerDocument === doc));
      // Focus already sits on the preferred target: nothing to repair.
      if (active && returnable.find(Boolean) === active) return;
      if (focusFirstAvailable(returnable)) return;
      if (request.fallback) request.fallback();
      else if (focusLost) {
        const removed = candidates.find((candidate) => candidate && !candidate.isConnected);
        if (removed) focusFirstAvailable(targetNearRemoved(removed, host));
      }
    };
    void (async () => {
      // A failed update still ends the close; the pass then decides on the live state.
      await Promise.resolve(host.updateComplete).catch(() => undefined);
      if (request.settled) await request.settled.catch(() => undefined);
      if (!current()) {
        stopWatching();
        if (generation === this.generation) this.survivesDisconnect = false;
        return;
      }
      if (view) this.cancelFrame = scheduleFrameOrHidden(doc, run);
      else run();
    })();
  }
}

/** A deferred pass minus its host, as an overlay supplies it through `deferredReturn`. */
export type DeferredFocusReturnPass = Omit<DeferredFocusReturnRequest, 'host'>;

const passes = new WeakMap<HTMLElement, DeferredFocusReturn>();

/** Schedules the host's deferred pass, replacing the one still pending for that host. */
export function scheduleDeferredFocusReturn(request: DeferredFocusReturnRequest): void {
  let pass = passes.get(request.host);
  if (!pass) passes.set(request.host, (pass = new DeferredFocusReturn()));
  pass.schedule(request);
}

/** Abandons the host's pending deferred pass: call on reopen, adoption, and disconnect. Pass
 *  `{ preserveSurviving: true }` on disconnect when the host has already settled closed. */
export function cancelDeferredFocusReturn(
  host: HTMLElement,
  options?: { readonly preserveSurviving?: boolean },
): void {
  passes.get(host)?.cancel(options?.preserveSurviving === true);
}
