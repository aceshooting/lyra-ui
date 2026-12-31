import { supportsAdoptingStyleSheets, type CSSResult, type ReactiveElement } from 'lit';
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
/** Per component class, the sheets of a root created while a preference matches. */
const preferredSheets = /* @__PURE__ */ new WeakMap<object, CSSStyleSheet[]>();
const ownedSheets = /* @__PURE__ */ new WeakSet<CSSStyleSheet>();
/** Fast-path cache for the page's own document only; foreign documents stay WeakMap-only. */
let defaultDocState: DocumentPreferenceState | undefined;

function cachedDocState(doc: Document): DocumentPreferenceState | undefined {
  return doc === globalThis.document ? defaultDocState : docStates.get(doc);
}

function queryPreferences(view: Window): MediaQueryList | undefined {
  try {
    return nativeMatchMedia!.call(view, HOST_PREFERENCE_QUERY);
  } catch {
    // Fall through for non-standard Window shims or realms without global matchMedia.
  }
  return typeof view.matchMedia === 'function' ? view.matchMedia(HOST_PREFERENCE_QUERY) : undefined;
}

/** The document's shared preference sheet, created on first use. */
function preferenceSheet(state: DocumentPreferenceState, view: Window & typeof globalThis): CSSStyleSheet {
  if (!state.sheet) {
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync(HOST_PREFERENCE_TOKEN_CSS);
    ownedSheets.add(sheet);
    state.sheet = sheet;
  }
  return state.sheet;
}

/** The sheets of a root with the preference sheet directly after `hostTokens`. */
const withPreferences = (sheets: readonly CSSStyleSheet[], sheet: CSSStyleSheet): CSSStyleSheet[] =>
  [...sheets.slice(0, 1), sheet, ...sheets.slice(1)];

/** Adopts the document's shared preference sheet directly after `hostTokens`. */
function adoptPreferenceSheet(root: ShadowRoot, doc: Document, state: DocumentPreferenceState): void {
  const view = doc.defaultView as (Window & typeof globalThis) | null;
  if (!view || !('adoptedStyleSheets' in root)) return;
  try {
    const sheet = preferenceSheet(state, view);
    const current = root.adoptedStyleSheets;
    if (current[1] !== sheet && !current.includes(sheet)) root.adoptedStyleSheets = withPreferences(current, sheet);
  } catch {
    // A cross-realm rejection during an in-flight document move is repaired on adoption.
  }
}

function getDocState(doc: Document): DocumentPreferenceState | undefined {
  const isDefault = doc === globalThis.document;
  if (isDefault && defaultDocState) return defaultDocState;
  const view = doc.defaultView;
  if (!view || typeof view.CSSStyleSheet !== 'function') return undefined;
  let state = docStates.get(doc);
  if (!state) {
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
  }
  if (isDefault) defaultDocState = state;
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
 * Reports whether `doc` already has an active host-preference state without re-querying
 * `matchMedia`.
 *
 * @internal
 */
export function hasActiveHostPreferences(doc: Document): boolean {
  return cachedDocState(doc)?.active === true;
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
    cachedDocState(previousDoc)?.roots.delete(root);
    rootDocs.delete(root);
  }
  const state = getDocState(doc);
  if (!state) return;
  // The document's one live query list: this runs for every root.
  state.active ||= state.mql?.matches === true;
  if (state.active) adoptPreferenceSheet(root, doc, state);
  // Only a root not already tracked for this document waits for a preference to change.
  else if (track && previousDoc !== doc) {
    rootDocs.set(root, doc);
    state.roots.add(root);
  }
}

/**
 * Creates a component's shadow root with the preference arms among its first sheets while one of
 * them matches, because every further assignment makes the browser work out the root's styles again.
 * Always resolves and primes the owner document's preference state so `finishHostPreferenceRoot()`
 * can register or adopt the created root without a second `getDocState()` or `mql.matches` check.
 * Returns `undefined` when the usual creation applies.
 *
 * @internal
 */
export function attachPreferredRoot(host: ReactiveElement): ShadowRoot | undefined {
  const doc = host.ownerDocument;
  const state = doc ? getDocState(doc) : undefined;
  if (!state || !(state.active ||= state.mql?.matches === true)) return undefined;
  const { elementStyles, shadowRootOptions } = host.constructor as typeof ReactiveElement;
  // Another document's root cannot take the component's sheets.
  if (!supportsAdoptingStyleSheets || doc !== globalThis.document || host.shadowRoot ||
      shadowRootOptions.mode !== 'open') return undefined;
  const root = host.attachShadow(shadowRootOptions);
  let sheets = preferredSheets.get(elementStyles);
  if (!sheets) {
    preferredSheets.set(elementStyles, sheets = withPreferences(
      elementStyles.map(style => (style as CSSResult).styleSheet ?? (style as CSSStyleSheet)),
      preferenceSheet(state, window),
    ));
  }
  root.adoptedStyleSheets = sheets;
  return root;
}

/**
 * Completes host-preference registration or adoption for a newly created shadow root after
 * `attachPreferredRoot()` already resolved `doc`'s state and `matchMedia` status.
 *
 * @internal
 */
export function finishHostPreferenceRoot(
  root: ShadowRoot | null | undefined,
  doc: Document,
  track: boolean,
): void {
  if (!root) return;
  const state = cachedDocState(doc);
  if (!state) return;
  if (state.active) adoptPreferenceSheet(root, doc, state);
  else if (track) {
    rootDocs.set(root, doc);
    state.roots.add(root);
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
  if (doc) {
    cachedDocState(doc)?.roots.delete(root);
    rootDocs.delete(root);
  }
}
