import type { DocumentPreferenceState } from './host-preference-runtime.js';

const HOST_PREFERENCE_QUERY =
  '(forced-colors: active), (prefers-contrast: more), (prefers-reduced-motion: reduce)';

// Capture the native binding once so CSS-engine media probes never trip consumer or test spies on
// `window.matchMedia` while still evaluating against each document's own `defaultView`.
const nativeMatchMedia = /* @__PURE__ */ (() =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia
    : undefined)();

type PreferenceRuntime = typeof import('./host-preference-runtime.js');

const docStates = /* @__PURE__ */ new WeakMap<Document, DocumentPreferenceState>();
const rootDocs = /* @__PURE__ */ new WeakMap<ShadowRoot, Document>();

let runtime: PreferenceRuntime | undefined;
let runtimeLoad: Promise<void> | undefined;
let pendingDocs: Set<Document> | undefined;

function queryPreferences(view: Window): MediaQueryList | undefined {
  if (nativeMatchMedia) {
    try {
      return nativeMatchMedia.call(view, HOST_PREFERENCE_QUERY);
    } catch {
      // Fall through for non-standard Window shims.
    }
  }
  return typeof view.matchMedia === 'function' ? view.matchMedia(HOST_PREFERENCE_QUERY) : undefined;
}

function activateDocument(doc: Document, state: DocumentPreferenceState): void {
  state.active = true;
  if (runtime) {
    runtime.applyHostPreferences(doc, state);
    return;
  }
  (pendingDocs ??= new Set()).add(doc);
  runtimeLoad ??= import('./host-preference-runtime.js').then(
    (mod) => {
      runtime = mod;
      const batch = pendingDocs;
      pendingDocs = undefined;
      if (batch) {
        for (const pendingDoc of batch) {
          const pendingState = docStates.get(pendingDoc);
          if (pendingState) mod.applyHostPreferences(pendingDoc, pendingState);
        }
      }
    },
    () => {
      runtimeLoad = undefined;
      pendingDocs = undefined;
    },
  );
}

function getDocState(doc: Document): DocumentPreferenceState | undefined {
  const view = doc.defaultView;
  if (!view || typeof view.CSSStyleSheet !== 'function') return undefined;
  let state = docStates.get(doc);
  if (state) return state;
  const mql = queryPreferences(view);
  state = {
    roots: new Set(),
    mql,
    active: mql?.matches === true,
    checked: false,
  };
  docStates.set(doc, state);
  if (mql && typeof mql.addEventListener === 'function') {
    const onChange = (event: MediaQueryListEvent): void => {
      if (!doc.defaultView) {
        mql.removeEventListener('change', onChange);
        return;
      }
      if (event.matches || mql.matches) activateDocument(doc, state!);
    };
    mql.addEventListener('change', onChange);
  }
  return state;
}

function preferenceMatches(doc: Document, state: DocumentPreferenceState): boolean {
  if (state.active || state.mql?.matches === true) return true;
  if (state.checked) return false;
  state.checked = true;
  queueMicrotask(() => {
    state.checked = false;
  });
  const view = doc.defaultView;
  return view ? queryPreferences(view)?.matches === true : false;
}

/**
 * Reports whether `sheet` is a lazily adopted host preference sheet so cross-document style
 * restoration skips cloning it as a caller-retained sheet.
 *
 * @internal
 */
export function isHostPreferenceSheet(sheet: CSSStyleSheet): boolean {
  return runtime ? runtime.isOwnedPreferenceSheet(sheet) : false;
}

/**
 * Registers a component shadow root for conditional host preference-arm adoption.
 *
 * @internal
 */
export function ensureHostPreferenceTokens(
  root: ShadowRoot | null | undefined,
  doc: Document | null | undefined,
  track = true,
): void {
  if (!root || !doc) return;
  const previousDoc = rootDocs.get(root);
  if (previousDoc && previousDoc !== doc) {
    docStates.get(previousDoc)?.roots.delete(root);
    rootDocs.delete(root);
  }
  const state = getDocState(doc);
  if (!state) return;
  if (track) {
    rootDocs.set(root, doc);
    state.roots.add(root);
  }
  if (preferenceMatches(doc, state)) {
    if (runtime && state.sheet) {
      state.active = true;
      runtime.insertPreferenceSheet(root, state.sheet);
    } else {
      activateDocument(doc, state);
      if (!track && runtime && state.sheet) runtime.insertPreferenceSheet(root, state.sheet);
    }
  }
}

/**
 * Stops tracking a disconnected shadow root so detached elements are not retained.
 *
 * @internal
 */
export function disconnectHostPreferenceTokens(root: ShadowRoot | null | undefined): void {
  if (!root) return;
  const doc = rootDocs.get(root);
  if (doc) docStates.get(doc)?.roots.delete(root);
}

/**
 * Settles once the lazy host preference-arm chunk finishes loading and adopting for `doc`, or
 * returns `undefined` immediately when no preference arm is active or the runtime is loaded.
 *
 * @internal
 */
export function hostPreferencePending(doc: Document | null | undefined): Promise<void> | undefined {
  if (runtime || !doc) return undefined;
  const state = docStates.get(doc);
  if (!state || !preferenceMatches(doc, state)) return undefined;
  activateDocument(doc, state);
  return runtimeLoad;
}
