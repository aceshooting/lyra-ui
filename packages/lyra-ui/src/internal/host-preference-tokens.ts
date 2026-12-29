import { HOST_PREFERENCE_TOKEN_CSS } from './host-preference-tokens.generated.js';

const HOST_PREFERENCE_QUERY =
  '(forced-colors: active), (prefers-contrast: more), (prefers-reduced-motion: reduce)';

// Capture the native binding once so CSS-engine media probes never trip consumer or test spies on
// `window.matchMedia` while still evaluating against each document's own `defaultView`.
const nativeMatchMedia = (globalThis as { readonly matchMedia?: typeof window.matchMedia }).matchMedia;

interface DocumentPreferenceState {
  readonly roots: Set<ShadowRoot>;
  readonly mql?: MediaQueryList;
  /** Stays set: the sheet carries its own media queries, and an engine may skip the event of a quick change. */
  active: boolean;
  sheet?: CSSStyleSheet;
}

const docStates = /* @__PURE__ */ new WeakMap<Document, DocumentPreferenceState>();
const rootDocs = /* @__PURE__ */ new WeakMap<ShadowRoot, Document>();
const ownedSheets = /* @__PURE__ */ new WeakSet<CSSStyleSheet>();

function queryPreferences(view: Window): MediaQueryList | undefined {
  try {
    return nativeMatchMedia!.call(view, HOST_PREFERENCE_QUERY);
  } catch {
    // Fall through for non-standard Window shims or realms without global matchMedia.
  }
  return typeof view.matchMedia === 'function' ? view.matchMedia(HOST_PREFERENCE_QUERY) : undefined;
}

/** Adopts the document's shared preference sheet, created on first use, directly after `hostTokens`. */
function adoptPreferenceSheet(root: ShadowRoot, doc: Document, state: DocumentPreferenceState): void {
  const view = doc.defaultView as (Window & typeof globalThis) | null;
  if (!view || !('adoptedStyleSheets' in root)) return;
  try {
    let sheet = state.sheet;
    if (!sheet) {
      sheet = new view.CSSStyleSheet();
      sheet.replaceSync(HOST_PREFERENCE_TOKEN_CSS);
      ownedSheets.add(sheet);
      state.sheet = sheet;
    }
    const current = root.adoptedStyleSheets;
    if (!current.includes(sheet)) root.adoptedStyleSheets = [...current.slice(0, 1), sheet, ...current.slice(1)];
  } catch {
    // A cross-realm rejection during an in-flight document move is repaired on adoption.
  }
}

function getDocState(doc: Document): DocumentPreferenceState | undefined {
  const view = doc.defaultView;
  if (!view || typeof view.CSSStyleSheet !== 'function') return undefined;
  let state = docStates.get(doc);
  if (state) return state;
  const mql = queryPreferences(view);
  state = { roots: new Set(), mql, active: false };
  docStates.set(doc, state);
  if (mql && typeof mql.addEventListener === 'function') {
    const onChange = (event: MediaQueryListEvent): void => {
      if (!doc.defaultView) {
        mql.removeEventListener('change', onChange);
        return;
      }
      if (!event.matches && !mql.matches) return;
      state!.active = true;
      for (const root of state!.roots) adoptPreferenceSheet(root, doc, state!);
    };
    mql.addEventListener('change', onChange);
  }
  return state;
}

/**
 * Reports whether `sheet` is a host preference sheet so cross-document style restoration skips
 * cloning it as a caller-retained sheet.
 *
 * @internal
 */
export function isHostPreferenceSheet(sheet: CSSStyleSheet): boolean {
  return ownedSheets.has(sheet);
}

/**
 * Registers a component shadow root and adopts the preference arms at once while one of them
 * matches, so the first paint already has them.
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
  // The document's one live query list: this runs for every root.
  state.active ||= state.mql?.matches === true;
  if (state.active) adoptPreferenceSheet(root, doc, state);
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
