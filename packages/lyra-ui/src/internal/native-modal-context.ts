import { hasAttributeOf, localNameOf, shadowRootOf } from './safe-dom-read.js';
import { composedParentElement, deepActiveElementIn } from './active-element.js';
import { tag } from './prefix.js';
import { claimDocumentRuntime } from './runtime-diagnostics.js';

/** Marks a shared announcement sink; `announcer.ts` publishes it as `ANNOUNCEMENT_SINK_ATTRIBUTE`. */
export const SHARED_LIVE_REGION_ATTRIBUTE = `data-${tag('live-region')}`;

/**
 * Whether `element` is one of the library's page-level helper regions: a shared announcement sink
 * or a toast stack. They mount at the end of `<body>`, or inside an active native modal (see
 * {@link getNativeModalMountTarget}), so a library modal must leave them exposed exactly as a native
 * modal leaves the regions mounted inside it. Each producer is gated at its own source instead: a
 * source behind the modal is inert, so it is not accessibility-visible and announces nothing.
 */
export function isPageHelperRegion(element: Element): boolean {
  return localNameOf(element) === tag('toast') || hasAttributeOf(element, SHARED_LIVE_REGION_ATTRIBUTE);
}

interface NativeModalContext {
  contentHost: HTMLElement;
  mountTarget: HTMLElement;
}

const contexts = new WeakMap<HTMLDialogElement, NativeModalContext>();
/** Active library modal carriers per document, checked in O(1) without walking shadow trees. */
const registeredCarriers = new WeakMap<Document, Set<HTMLDialogElement>>();
/** Live `dialog` collections cached per document so the zero-dialog check stays O(1). */
const lightDialogs = new WeakMap<Document, HTMLCollectionOf<HTMLDialogElement>>();
/** Live element collections cached per document to detect non-Lyra open shadow roots without TreeWalker. */
const lightElements = new WeakMap<Document, HTMLCollectionOf<Element>>();
const LYRA_TAG_PREFIX = tag('x').slice(0, -1);
const MAX_LIGHT_SHADOW_HOST_SCAN = 4_096;

/** Associate a shadow-root modal carrier with the light-DOM host whose slots it renders. */
export function registerNativeModalContext(
  modal: HTMLDialogElement,
  contentHost: HTMLElement,
  mountTarget: HTMLElement = contentHost,
): () => void {
  const doc = modal.ownerDocument;
  claimDocumentRuntime(doc);
  const context = { contentHost, mountTarget };
  contexts.set(modal, context);
  let carriers = registeredCarriers.get(doc);
  if (!carriers) {
    carriers = new Set();
    registeredCarriers.set(doc, carriers);
  }
  carriers.add(modal);
  // A carrier registers right before `showModal()` and releases right before `close()`.
  forgetNativeModalProbe(doc);
  return () => {
    if (contexts.get(modal) === context) contexts.delete(modal);
    const current = registeredCarriers.get(doc);
    if (current) {
      current.delete(modal);
      if (current.size === 0) registeredCarriers.delete(doc);
    }
    forgetNativeModalProbe(doc);
  };
}

interface NativeModalProbe {
  readonly modal: HTMLDialogElement | null;
  /** Focus moving inside one shadow tree sends the document no event, so it is compared instead. */
  readonly active: Element | null;
  /** Modals known to be open when the answer was found; a source in another one proves it outdated. */
  readonly known: ReadonlySet<HTMLDialogElement>;
  readonly observer: MutationObserver | undefined;
  readonly cleanup: () => void;
}

/**
 * One probe per document per task. Every connecting sink owner, every announcement and every
 * keyboard routing decision asks the same question, and a list render connects many owners inside
 * one microtask; answering each with a document walk and three hit tests forced a layout per call.
 */
const probes = new WeakMap<Document, NativeModalProbe>();

function forgetNativeModalProbe(doc: Document | null | undefined): void {
  const existing = doc ? probes.get(doc) : undefined;
  if (!existing) return;
  probes.delete(doc!);
  existing.cleanup();
}

function isNativeModal(dialog: HTMLDialogElement): boolean {
  try {
    return dialog.isConnected && dialog.matches(':modal');
  } catch {
    return false;
  }
}

/** Mount helper-owned content in a carrier's slotted light DOM whenever available. */
export function getNativeModalMountTarget(modal: HTMLDialogElement): HTMLElement {
  return contexts.get(modal)?.mountTarget ?? modal;
}

/** The open native modal whose composed content holds `element`, without any geometry read. */
export function modalAncestor(element: Element | null): HTMLDialogElement | null {
  for (let current = element; current; current = composedParentElement(current)) {
    if (localNameOf(current) !== 'dialog') continue;
    try {
      if (current.matches(':modal')) return current as HTMLDialogElement;
    } catch {
      return null;
    }
  }
  return null;
}

/** Fast check when no light-DOM `<dialog>`, registered carrier, or non-Lyra open shadow root exists. */
function hasCandidateNativeModal(doc: Document): boolean {
  const carriers = registeredCarriers.get(doc);
  if (carriers) {
    for (const carrier of carriers) {
      if (isNativeModal(carrier)) return true;
    }
  }
  let dialogs = lightDialogs.get(doc);
  if (!dialogs && typeof doc.getElementsByTagName === 'function') {
    dialogs = doc.getElementsByTagName('dialog');
    lightDialogs.set(doc, dialogs);
  }
  if (dialogs) {
    for (let index = 0; index < dialogs.length; index += 1) {
      const dialog = dialogs[index];
      if (dialog && dialog.open && isNativeModal(dialog)) return true;
    }
  }
  let elements = lightElements.get(doc);
  if (!elements && typeof doc.getElementsByTagName === 'function') {
    elements = doc.getElementsByTagName('*');
    lightElements.set(doc, elements);
  }
  if (elements) {
    if (elements.length > MAX_LIGHT_SHADOW_HOST_SCAN) return true;
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements[index];
      // Every library modal registers its carrier above; only an external open shadow root can
      // hold an unregistered native `<dialog>` that is blurred out of `deepActiveElementIn(doc)`.
      if (element && shadowRootOf(element) !== null && !localNameOf(element).startsWith(LYRA_TAG_PREFIX)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Find the platform's current modal through top-layer hit testing, with focus as a fallback.
 * DOM order cannot identify which sibling dialog was shown last, and temporarily suppressing
 * native autofocus can leave focus in an older modal. Native modal backdrops participate in
 * hit testing even outside their dialog's content rectangle.
 *
 * When no native modal is open (no focused modal ancestor, no open light-DOM `<dialog>`, and no
 * registered modal carrier), returns `null` immediately without walking the DOM or attaching
 * temporary observers. Otherwise caches the probe, also one that found no modal, until the current
 * task's microtasks run, or until focus moves, an `open` attribute mutates, or a library carrier opens or closes.
 *
 * `own` is the {@link modalAncestor} of the element that asks. It proves that a modal is open where this
 * function alone sees none: blurred, inside the shadow tree of a library element or a new one.
 */
export function getActiveNativeModal(
  doc: Document | null | undefined,
  own: HTMLDialogElement | null = null,
): HTMLDialogElement | null {
  if (!doc) return null;
  if (own?.ownerDocument !== doc) own = null;
  claimDocumentRuntime(doc);
  const active = deepActiveElementIn(doc);
  const remembered = probes.get(doc);
  const known = new Set<HTMLDialogElement>();
  if (remembered) {
    let mutated = false;
    try {
      mutated = (remembered.observer?.takeRecords().length ?? 0) > 0;
    } catch {
      mutated = true;
    }
    if (!mutated && remembered.active === active && (remembered.modal === null || isNativeModal(remembered.modal))) {
      if (!own || remembered.known.has(own)) return remembered.modal;
      for (const modal of remembered.known) known.add(modal);
    }
    forgetNativeModalProbe(doc);
  }
  const focused = modalAncestor(active);
  if (!focused && !own && !hasCandidateNativeModal(doc)) return null;
  const modal = probeActiveNativeModal(doc, focused ?? own);
  if (own) known.add(own);
  if (modal) known.add(modal);
  // `showModal()` and `close()` toggle `open` and normally move focus synchronously, so capture
  // focus listeners plus a short-lived `open`-attribute observer invalidate the cache within the
  // same task and detach immediately once the cache clears at the microtask checkpoint.
  const forget = (): void => {
    if (probes.get(doc) === probe) forgetNativeModalProbe(doc);
  };
  let observer: MutationObserver | undefined;
  const Observer = doc.defaultView?.MutationObserver;
  if (Observer && doc.documentElement) {
    try {
      observer = new Observer(forget);
      observer.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ['open'],
        subtree: true,
      });
    } catch {
      try { observer?.disconnect(); } catch { /* The owner realm cannot observe mutations. */ }
      observer = undefined;
    }
  }
  doc.addEventListener('focusin', forget, true);
  doc.addEventListener('focusout', forget, true);
  const probe: NativeModalProbe = {
    modal,
    active,
    known,
    observer,
    cleanup: () => {
      doc.removeEventListener('focusin', forget, true);
      doc.removeEventListener('focusout', forget, true);
      try { observer?.disconnect(); } catch { /* The owner realm is no longer available. */ }
    },
  };
  probes.set(doc, probe);
  // A promise job, not the owner window's `queueMicrotask`: it runs at the same checkpoint whatever
  // the document's realm, and code that instruments that window's microtask queue never holds it.
  void Promise.resolve().then(forget);
  return probe.modal;
}

/**
 * The current modal by a hit test every time, also a blurred one in any open shadow tree. It can force
 * a layout, so it is for rare work without a source element, such as showing a toast.
 */
export function findActiveNativeModal(doc: Document): HTMLDialogElement | null {
  return probeActiveNativeModal(doc, modalAncestor(deepActiveElementIn(doc)));
}

function probeActiveNativeModal(doc: Document, focused: HTMLDialogElement | null): HTMLDialogElement | null {
  if (typeof doc.elementFromPoint !== 'function') return focused;
  const root = doc.documentElement;
  if (!root) return focused;
  const width = root.clientWidth;
  const height = root.clientHeight;
  const points: Array<[number, number]> = [
    [0, 0], [width / 2, height / 2], [Math.max(0, width - 1), Math.max(0, height - 1)],
  ];
  for (const [x, y] of points) {
    let hit = doc.elementFromPoint(x, y);
    const visited = new Set<Element>();
    while (hit && !visited.has(hit)) {
      visited.add(hit);
      const inner: Element | null | undefined = shadowRootOf(hit)?.elementFromPoint?.(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    const modal = modalAncestor(hit);
    if (modal) return modal;
  }
  return focused;
}

/** Whether a source participates in this modal's composed content rather than native inertness. */
export function isInNativeModalContext(source: Element, modal: HTMLDialogElement): boolean {
  if (source === contexts.get(modal)?.contentHost) return true;
  for (let current: Element | null = source; current; current = composedParentElement(current)) {
    if (current === modal) return true;
  }
  return false;
}
