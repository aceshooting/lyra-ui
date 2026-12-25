import { scheduleFrameOrHidden } from './owner-animation-frame.js';
import { firstComposedFocusTarget, focusFirstAvailable } from './focus-navigation.js';
import { composedContains, flattenedParentElement } from './composed-tree.js';
import { isHtmlElement } from './dom-guards.js';
import { deepActiveElementIn } from './active-element.js';

const deepActiveElement = (doc: Document): Element | null => deepActiveElementIn(doc);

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
  return (opener && closedOverlayTargets.get(opener)?.()) ?? [];
}

interface OpenerSurroundings {
  readonly parent: Element;
  readonly next: Element | null;
  readonly previous: Element | null;
}
const openerSurroundings = new WeakMap<HTMLElement, readonly OpenerSurroundings[]>();

function recordOpenerSurroundings(opener: HTMLElement): void {
  const { body, documentElement } = opener.ownerDocument;
  const surroundings: OpenerSurroundings[] = [];
  let child: Element = opener;
  for (let parent = flattenedParentElement(child); parent && parent !== body && parent !== documentElement;
    parent = flattenedParentElement(child)) {
    surroundings.push({ parent, next: child.nextElementSibling, previous: child.previousElementSibling });
    child = parent;
  }
  openerSurroundings.set(opener, surroundings);
}

/** For an opener that was removed while its surface was open: the control that took its place, else
 *  the nearest one around it. */
function targetNearRemoved(opener: HTMLElement, host: HTMLElement): HTMLElement | null {
  for (const { parent, next, previous } of openerSurroundings.get(opener) ?? []) {
    for (const root of [next, previous, parent]) {
      if (!root?.isConnected || root.ownerDocument !== host.ownerDocument || composedContains(host, root)) continue;
      const target = firstComposedFocusTarget(root);
      if (target && !composedContains(host, target)) return target;
    }
  }
  return null;
}

/** The element that held focus outside `host` when it opened -- the component's return target --
 *  or `null` when focus was on nothing focusable or already inside `host`. */
export function captureFocusReturnOpener(host: HTMLElement): HTMLElement | null {
  const doc = host.ownerDocument;
  const active = deepActiveElement(doc) as HTMLElement | null;
  if (
    !active ||
    active === doc.body ||
    active === doc.documentElement ||
    typeof active.focus !== 'function' ||
    composedContains(host, active)
  ) return null;
  recordOpenerSurroundings(active);
  return active;
}

/** One close's deferred focus return -- see `DeferredFocusReturn.schedule()`. */
export interface DeferredFocusReturnRequest {
  /** The closing component. Its update must complete before the pass runs, and a disconnected host
   *  abandons it. */
  host: HTMLElement & { readonly updateComplete: Promise<unknown> };
  /** Return targets in priority order, resolved when the pass runs rather than when it is
   *  scheduled, so a target the host re-shows or re-creates in the meantime is seen. The first one
   *  that can actually hold focus receives it; for lost focus, the return targets of the closed
   *  overlays that held a candidate follow. `<body>` and `<html>` are skipped: a component that
   *  recorded one as its opener (nothing held focus when it opened) has no opener candidate. */
  candidates: () => readonly FocusReturnCandidate[];
  /** Whether focus sitting on `active` is stranded by the close (typically: inside the component or
   *  its now-closed panel). Defaults to composed containment in `host`. Focus that has fallen to
   *  `<body>`, and focus still on the element the close's own synchronous return left it on, always
   *  count as stranded. */
  stranded?: (active: Element) => boolean;
  /** Additional settle point awaited after the host's update, such as an exit animation whose end
   *  the host may be waiting on before it re-shows its trigger. */
  settled?: Promise<unknown>;
  /** Extra validity check evaluated before the pass acts (for example "still closed"). */
  isCurrent?: () => boolean;
  /** Final component-owned target step, invoked once every ordinary return candidate is
   *  unavailable. */
  fallback?: () => void;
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
 * lost to `<body>`, still on whatever the synchronous return landed on, or inside the region
 * `stranded` names. Focus the user or host deliberately moved elsewhere in the meantime is never
 * taken back. It then focuses the first candidate that can hold focus -- never `<body>` or the
 * document element, where lost focus already sits -- or invokes the optional component-owned
 * fallback when none can. Without such a fallback, an opener that was removed hands lost focus to the
 * control nearest to where it was. One bounded pass, not a poll.
 *
 * `cancel()` -- and a later `schedule()` -- abandons a pending pass. Call it when the overlay
 * reopens, closes again, or the component disconnects.
 */
class DeferredFocusReturn {
  private generation = 0;
  private cancelFrame?: () => void;

  /** Abandons any pending pass. */
  cancel(): void {
    this.generation++;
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
    const landed = deepActiveElement(doc);
    // An adopted host belongs to another document now; this pass must not move focus in either.
    const current = (): boolean =>
      generation === this.generation && host.isConnected && host.ownerDocument === doc &&
      (request.isCurrent?.() ?? true);
    const run = (): void => {
      this.cancelFrame = undefined;
      if (!current()) return;
      const active = deepActiveElement(doc);
      const stranded =
        !active ||
        active === doc.body ||
        active === doc.documentElement ||
        active === landed ||
        (request.stranded ? request.stranded(active) : composedContains(host, active));
      if (!stranded) return;
      let candidates: readonly FocusReturnCandidate[];
      // Focus that landed on an unrelated control is not pulled to a closed overlay's trigger.
      const lost = !active || active === doc.body || active === doc.documentElement || composedContains(host, active);
      try {
        const own = request.candidates();
        candidates = lost ? [...own, ...own.flatMap(closedOverlayTargetsFor)] : own;
      } catch {
        // A resolver must not throw out of a deferred frame callback.
        return;
      }
      if (!current() || deepActiveElement(doc) !== active) return;
      // `<body>` and the document element are where lost focus already sits, never a place to return
      // it to -- and focusing either reads back as success, since every focused element is inside it.
      const returnable = candidates.filter((c) =>
        c !== doc.body && c !== doc.documentElement && (!c || c.ownerDocument === doc));
      // Focus already sits on the preferred target: nothing to repair.
      if (active && returnable.find(Boolean) === active) return;
      if (focusFirstAvailable(returnable)) return;
      if (request.fallback) request.fallback();
      else if (lost) {
        const removed = candidates.find((candidate) => candidate && !candidate.isConnected);
        if (removed) focusFirstAvailable(targetNearRemoved(removed, host));
      }
    };
    void (async () => {
      // A failed update still ends the close; the pass then decides on the live state.
      await Promise.resolve(host.updateComplete).catch(() => undefined);
      if (request.settled) await request.settled.catch(() => undefined);
      if (!current()) return;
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

/** Abandons the host's pending deferred pass: call on reopen and disconnect. */
export function cancelDeferredFocusReturn(host: HTMLElement): void {
  passes.get(host)?.cancel();
}
