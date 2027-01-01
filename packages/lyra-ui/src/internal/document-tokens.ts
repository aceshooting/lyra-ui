import { shadowRootOf } from './safe-dom-read.js';
import {
  DOCUMENT_TOKEN_LAYER_ID,
  DOCUMENT_TOKEN_SCOPE_SELECTOR,
  DOCUMENT_TOKEN_SENTINEL,
} from './document-tokens.generated.js';
import { DEV_DIAGNOSTICS } from './dev-warning.js';
import { isRegisteredLyraElement } from './prefix.js';
import { isShadowRootNode } from './dom-guards.js';
import type {
  DocumentLayerState,
  DocumentTokenRuntime,
  ScopeState,
  TokenReaders,
  TokenSharedStore,
} from './document-tokens-fallback.js';

/**
 * Lean static-provider fast-path for the document token layer (RFC 0002).
 *
 * Pages linking `theme.css` or `tokens-root.css` satisfy the tail/sentinel probe here and never
 * download `document-tokens-fallback.js` or `document-token-css.generated.js` during initial load.
 * Zero-CSS pages, application shadow-root scopes, explicit `adoptLyraTokens()` calls, and
 * Chromium's post-mutation root key dynamically load the fallback runtime while holding first
 * paint via `lyraTokenLayerPending()`.
 */

const ADOPTER_KEY = Symbol.for('@aceshooting/lyra-ui.adopt-lyra-tokens.v1');
type SharedAdopter = ((root: Document | ShadowRoot) => void) & { readonly layerId?: string };

const documentStates = new WeakMap<Document, DocumentLayerState>();
const rootStates = new WeakMap<ShadowRoot, ScopeState>();
const verifiedSinceCheckpoint = new WeakSet<Document | ShadowRoot>();
const unfilled: [CSSStyleSheet, (css: string) => string][] = [];
const rootKeyWatched = new WeakSet<Document>();
const pendingTasks: Array<(rt: DocumentTokenRuntime) => void> = [];

let runtime: DocumentTokenRuntime | undefined;
let runtimeLoad: Promise<DocumentTokenRuntime | undefined> | undefined;
let pendingLayerPromise: Promise<void> | undefined;
let primed = false;
let adopterShared = false;

function onceSinceCheckpoint(scope: Document | ShadowRoot): boolean {
  if (verifiedSinceCheckpoint.has(scope)) return false;
  verifiedSinceCheckpoint.add(scope);
  queueMicrotask(() => verifiedSinceCheckpoint.delete(scope));
  return true;
}

/** Fills `sheet` from the layer text, or once that text has loaded. */
function fillFromLayer(sheet: CSSStyleSheet, derive: (css: string) => string): void {
  if (store.layerCss === undefined) {
    unfilled.push([sheet, derive]);
    return;
  }
  try {
    sheet.replaceSync(derive(store.layerCss));
  } catch {
    // A sheet whose document lost its browsing context cannot be filled.
  }
}

function requestLayerCss(): Promise<void> {
  return (store.layerCssLoad ??= import('./document-token-css.generated.js').then((module) => {
    store.layerCss = module.DOCUMENT_TOKEN_CSS;
    for (const [sheet, derive] of unfilled.splice(0)) fillFromLayer(sheet, derive);
  }, () => {
    store.layerCssLoad = undefined;
  }));
}

const store: TokenSharedStore = {
  documentStates,
  rootStates,
  verifiedSinceCheckpoint,
  unfilled,
  layerCss: undefined,
  layerCssLoad: undefined,
  requestLayerCss,
  onceSinceCheckpoint,
};

function loadFallback(task?: (rt: DocumentTokenRuntime) => void): Promise<DocumentTokenRuntime | undefined> {
  if (task) pendingTasks.push(task);
  return (runtimeLoad ??= import('./document-tokens-fallback.js').then((module) => {
    runtime = module.createDocumentTokenRuntime(store, tokenReaders);
    for (const queued of pendingTasks.splice(0)) queued(runtime);
    return runtime;
  }, () => {
    runtimeLoad = undefined;
    pendingTasks.length = 0;
    return undefined;
  }));
}

function schedulePending(withCss: boolean, task?: (rt: DocumentTokenRuntime) => void): void {
  const fb = loadFallback(task);
  if (!withCss) return;
  const css = requestLayerCss();
  if (pendingLayerPromise) return;
  const combined = Promise.all([fb, css]).then(() => {
    if (pendingLayerPromise === combined) pendingLayerPromise = undefined;
  });
  pendingLayerPromise = combined;
}

/** Slot hops followed when checking enclosing application roots (matches the fallback runtime). */
const MAX_SLOT_HOPS = 8;

function sheetUnfilled(sheet: CSSStyleSheet | undefined): boolean {
  if (!sheet) return false;
  try {
    return sheet.cssRules.length === 0;
  } catch {
    return false;
  }
}

function docNeedsPending(doc: Document, state: DocumentLayerState | undefined): boolean {
  return (
    !!state?.sheet &&
    !state.provider &&
    !state.unreadableProvider &&
    doc.adoptedStyleSheets.includes(state.sheet) &&
    (store.layerCss === undefined || !runtime)
  );
}

function rootReady(root: ShadowRoot, state: DocumentLayerState | undefined): boolean {
  if (rootStates.get(root)?.provider) return true;
  if (state?.rootSheet && root.adoptedStyleSheets.includes(state.rootSheet) && !sheetUnfilled(state.rootSheet)) {
    return true;
  }
  return !!fastFindProvider(root);
}

function rootNeedsPending(root: ShadowRoot, state: DocumentLayerState | undefined, scoped: boolean): boolean {
  if (state?.rootSheet && root.adoptedStyleSheets.includes(state.rootSheet) && sheetUnfilled(state.rootSheet)) {
    return true;
  }
  return scoped && !rootReady(root, state);
}

/** Whether `start`, or an enclosing application shadow root or assigned slot around it, needs the fallback layer. */
function appTreeNeedsPending(start: Element, state: DocumentLayerState | undefined, hops = 0): boolean {
  for (let node: Element = start; ;) {
    const root = node.getRootNode();
    const shadow = isShadowRootNode(root);
    const isLibrary = shadow && isRegisteredLyraElement(root.host);
    if (!isLibrary) {
      const parent = node.parentElement;
      const slotRoot = parent && shadowRootOf(parent);
      if (slotRoot && hops < MAX_SLOT_HOPS && !isRegisteredLyraElement(slotRoot.host)) {
        const slot = node.assignedSlot;
        if (slot && appTreeNeedsPending(slot, state, hops + 1)) return true;
      }
    }
    if (!shadow) return false;
    if (!isLibrary && rootNeedsPending(root, state, !!node.closest(DOCUMENT_TOKEN_SCOPE_SELECTOR))) return true;
    node = root.host;
  }
}

/**
 * Settles once the layer text has loaded (or failed to), while a sheet needed by `target` (or any
 * copy when `target` is omitted) waits for it; `undefined` otherwise, including whenever `target`'s
 * own document and enclosing roots are already satisfied by a static provider.
 *
 * @internal Awaited by `LyraElement` before its first update.
 */
export function lyraTokenLayerPending(target?: Element | Document | ShadowRoot): Promise<void> | undefined {
  const pending = pendingLayerPromise ?? (store.layerCss === undefined ? store.layerCssLoad : undefined);
  if (!pending || !target) return pending;
  const isDoc = target.nodeType === 9;
  const doc = isDoc ? (target as Document) : target.ownerDocument;
  const state = doc ? documentStates.get(doc) : undefined;
  if (!doc || !state) return undefined;
  if (isDoc) return docNeedsPending(doc, state) ? pending : undefined;
  if (isShadowRootNode(target)) {
    if (!isRegisteredLyraElement(target.host) && rootNeedsPending(target, state, true)) return pending;
    if (appTreeNeedsPending(target.host, state)) return pending;
    return docNeedsPending(doc, state) ? pending : undefined;
  }
  if (appTreeNeedsPending(target as Element, state)) return pending;
  return docNeedsPending(doc, state) ? pending : undefined;
}

function documentOf(root: Document | ShadowRoot): Document {
  return root.nodeType === 9 ? (root as Document) : (root as ShadowRoot).ownerDocument;
}

/** Whether `rule` puts the sentinel on the root, by the first entry of its selector. Any other selector may match less than the root. */
function isSentinelRule(rule: CSSRule | undefined): boolean {
  const { selectorText, style } = (rule ?? {}) as CSSStyleRule;
  return /^(:root|:where\(:root\))(,|$)/.test(selectorText) &&
    style.getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() === DOCUMENT_TOKEN_LAYER_ID;
}

/**
 * The quick look at a sheet: whether one of its last three rules, or the first rule of a named cascade
 * layer among them, carries the sentinel, which is where the generator puts it. The runtime judges
 * every other place.
 */
function tailDeclaresSentinel(rules: CSSRuleList): boolean {
  for (let index = rules.length - 1; index >= Math.max(0, rules.length - 3); index--) {
    const rule = rules[index] as CSSLayerBlockRule;
    if (isSentinelRule(rule) || (!rule.type && rule.name && isSentinelRule(rule.cssRules?.[0]))) return true;
  }
  return false;
}

function mediaApplies(
  mediaText: string,
  view: Window | null | undefined,
  matches = (target: Window, media: string): boolean => target.matchMedia(media).matches,
): boolean {
  const media = mediaText.trim();
  if (media === '' || media === 'all') return true;
  return view && typeof view.matchMedia === 'function' ? matches(view, media) : /\bscreen\b/.test(media);
}

/** The media condition of a sheet; happy-dom keeps it as a plain string. */
function sheetMedia(sheet: CSSStyleSheet): string {
  const media: MediaList | string = sheet.media;
  return typeof media === 'string' ? media : media.mediaText;
}

/** Whether a top-level sheet applies in `scope`, as the sheet of a connected element or as an adopted one. */
function sheetApplies(scope: Document | ShadowRoot, sheet: CSSStyleSheet, matches?: Parameters<typeof mediaApplies>[2]): boolean {
  if (sheet.disabled) return false;
  const owner = sheet.ownerNode as (Node & { readonly sheet?: StyleSheet | null }) | null;
  if (owner ? !owner.isConnected || ('sheet' in owner && owner.sheet !== sheet) : !scope.adoptedStyleSheets.includes(sheet)) return false;
  return mediaApplies(sheetMedia(sheet), (owner?.ownerDocument ?? documentOf(scope)).defaultView, matches);
}

function fastProvides(scope: Document | ShadowRoot, sheet: CSSStyleSheet): boolean {
  try {
    return sheetApplies(scope, sheet) && tailDeclaresSentinel(sheet.cssRules);
  } catch {
    // The rules of a cross-origin sheet cannot be read.
    return false;
  }
}

function fastFindProvider(scope: Document | ShadowRoot): CSSStyleSheet | undefined {
  for (const sheets of [scope.styleSheets, scope.adoptedStyleSheets]) {
    for (let index = sheets.length - 1; index >= 0; index--) {
      const sheet = sheets[index] as CSSStyleSheet;
      if (fastProvides(scope, sheet)) return sheet;
    }
  }
  return undefined;
}

function resolvedSentinel(doc: Document): string {
  try {
    return doc.documentElement ? doc.defaultView!.getComputedStyle(doc.documentElement).getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() : '';
  } catch {
    return '';
  }
}

/**
 * `var()` references to the live theme inputs and mode/preference/motion switches the document
 * layer reads (see {@link rootKeyCss}). Excludes static `--lr-theme-size-*`, specialist
 * `--lr-theme-terminal-*`/`--lr-theme-graph-*`, and private theme-resolver intermediates so
 * `--_lr-root-inputs` stays compact and avoids hashing hundreds of private slots per toggle.
 */
const INPUT_REFERENCE = /var\((--lr-theme-(?!size-|terminal-|graph-)[\w-]+|--_lr-(?:dark-on|light-on|subtle-mix|preference-[\w-]+|motion-[\w-]+))/g;

/** The rule text of a provider without its base and preset layers. Imports go to `importText`, or leave the result undefined. */
function sheetText(sheet: CSSStyleSheet, importText?: (sheet: CSSStyleSheet) => string): string | undefined {
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return undefined;
  }
  let text = '';
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index]!;
    const imported = (rule as CSSImportRule).styleSheet;
    if (imported) {
      if (!importText) return undefined;
      text += importText(imported);
      continue;
    }
    const layerName = (rule as { name?: string }).name;
    if (typeof layerName === 'string' && (layerName === 'lr-base' || layerName.startsWith('lr-theme-preset'))) continue;
    text += rule.cssText;
  }
  return text;
}

function rootKeyCss(text: string): string {
  const names = new Set(Array.from(text.matchAll(INPUT_REFERENCE), (match) => match[1]));
  return `:root{--_lr-root-inputs:${Array.from(names, (name) => `var(${name},0)`).join('')}}`;
}

function activateRootKeyFast(doc: Document, state: DocumentLayerState): void {
  if (!doc.defaultView || state.rootKeyLive) return;
  const text = state.provider && sheetText(state.provider);
  if (!text) {
    void loadFallback((rt) => {
      state.rootKeyLive = true;
      rt.verifyDocument(doc, state, 'load');
    });
    return;
  }
  const key = (state.rootKey ??= new doc.defaultView.CSSStyleSheet());
  key.replaceSync(rootKeyCss(text));
  state.rootKeyLive = true;
  adopt(doc, key);
}

function isChromiumView(view: Window): boolean {
  const brands = (view.navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((entry) => entry.brand === 'Chromium');
}

/**
 * Calls `onChange` once, at the first root attribute change that can alter a token, or at once when
 * the root cannot be observed. A style change without custom properties before or after is ignored.
 */
function onRootChange(doc: Document, onChange: () => void): void {
  const view = doc.defaultView!;
  const root = doc.documentElement;
  if (!root || typeof view.MutationObserver !== 'function') {
    onChange();
    return;
  }
  const hasVar = () => (root.getAttribute('style') ?? '').includes('--');
  const hadCustomProp = hasVar();
  const observer = new view.MutationObserver((records) => {
    if (!hadCustomProp && records.every((record) => record.attributeName === 'style') && !hasVar()) return;
    observer.disconnect();
    onChange();
  });
  observer.observe(root, { attributes: true });
}

/** Adds the sheets that `root` does not have yet. */
function adopt(root: Document | ShadowRoot, ...add: CSSStyleSheet[]): void {
  const sheets = root.adoptedStyleSheets;
  const missing = add.filter((sheet) => !sheets.includes(sheet));
  if (missing.length) root.adoptedStyleSheets = [...sheets, ...missing];
}

/**
 * The functions that the runtime shares, in the order in which it names them. A module of their own
 * would enlarge every first load, and so would their names as properties.
 *
 * @internal
 */
export const tokenReaders: TokenReaders = [
  documentOf,
  isSentinelRule,
  mediaApplies,
  sheetApplies,
  resolvedSentinel,
  sheetText,
  rootKeyCss,
  isChromiumView,
  onRootChange,
  adopt,
  shadowRootOf,
  isRegisteredLyraElement,
  isShadowRootNode,
  DOCUMENT_TOKEN_LAYER_ID,
  DOCUMENT_TOKEN_SCOPE_SELECTOR,
  DOCUMENT_TOKEN_SENTINEL,
  DEV_DIAGNOSTICS,
];

function watchChromiumRootChange(doc: Document, state: DocumentLayerState): void {
  if (rootKeyWatched.has(doc)) return;
  const view = doc.defaultView!;
  if (!isChromiumView(view)) {
    state.rootKey = null;
    return;
  }
  rootKeyWatched.add(doc);
  onRootChange(doc, () => activateRootKeyFast(doc, state));
}

function adoptFastFallbackSheet(doc: Document, state: DocumentLayerState): void {
  const view = doc.defaultView!;
  if (!state.sheet) {
    const sheet = new view.CSSStyleSheet();
    fillFromLayer(sheet, (css) => css);
    state.sheet = sheet;
  }
  if (state.rootKey === undefined) {
    if (isChromiumView(view)) {
      const key = new view.CSSStyleSheet();
      fillFromLayer(key, rootKeyCss);
      state.rootKey = key;
      state.rootKeyLive = true;
    } else {
      state.rootKey = null;
    }
  }
  adopt(doc, state.sheet, ...(state.rootKey ? [state.rootKey] : []));
  // The search also finds a sheet whose media query does not match yet, and watches that query.
  schedulePending(true, (rt) => rt.verifyDocument(doc, state, 'load'));
}

function probeStatic(doc: Document, state: DocumentLayerState, initial: boolean): void {
  const sheet = fastFindProvider(doc);
  if (sheet) {
    state.provider = sheet;
    state.unreadableProvider = false;
    // The runtime watches the media query, which can stop to match.
    if (!/^(?:all)?$/.test(sheetMedia(sheet))) void loadFallback((rt) => rt.verifyDocument(doc, state, 'load'));
    return;
  }
  const found = resolvedSentinel(doc);
  state.unreadableProvider = found === DOCUMENT_TOKEN_LAYER_ID;
  if (state.unreadableProvider) {
    void loadFallback((rt) => rt.verifyDocument(doc, state, 'explicit'));
  } else if (initial && DEV_DIAGNOSTICS && found) {
    state.foreignLayer = found;
  }
}

function fastVerifyDocument(doc: Document, explicit = false): DocumentLayerState | undefined {
  const view = doc.defaultView;
  if (!view || typeof view.CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in doc)) return undefined;
  let state = documentStates.get(doc);
  if (!state) {
    state = { unreadableProvider: false, arrivedLate: false };
    probeStatic(doc, state, true);
    documentStates.set(doc, state);
    if (doc.readyState !== 'complete') {
      view.addEventListener('load', () => {
        if (!doc.defaultView) return;
        if (runtime) runtime.verifyDocument(doc, state!, 'load');
        else if (state!.sheet) void loadFallback((rt) => rt.verifyDocument(doc, state!, 'load'));
      }, { once: true });
    }
  }
  if (!explicit && !onceSinceCheckpoint(doc)) return state;
  if (state.provider && !fastProvides(doc, state.provider)) state.provider = undefined;
  if (explicit && !state.provider) probeStatic(doc, state, false);
  if (state.provider || state.unreadableProvider) {
    watchChromiumRootChange(doc, state);
    return state;
  }
  adoptFastFallbackSheet(doc, state);
  return state;
}

function shareAdopter(): void {
  adopterShared = true;
  const scope = globalThis as unknown as Record<symbol, unknown>;
  const existing = scope[ADOPTER_KEY] as SharedAdopter | undefined;
  if (typeof existing === 'function' && existing.layerId === DOCUMENT_TOKEN_LAYER_ID) return;
  const adopter: SharedAdopter = Object.assign((root: Document | ShadowRoot) => adoptLyraTokens(root), { layerId: DOCUMENT_TOKEN_LAYER_ID });
  try {
    Object.defineProperty(scope, ADOPTER_KEY, { configurable: true, enumerable: false, writable: false, value: adopter });
  } catch {
    // A frozen global keeps explicit adoption working; only the theme.js convenience is lost.
  }
}

/**
 * Adopts the layer where `element` needs it: its document always, and each enclosing application
 * shadow root in which `element`, or the host it belongs to, is a theme scope or sits below one.
 *
 * @internal Called by `LyraElement` on connect and when one of its own scope attributes changes.
 */
export function ensureLyraTokens(element: Element): void {
  if (!adopterShared) shareAdopter();
  if (runtime) {
    runtime.ensureLyraTokens(element);
    return;
  }
  const doc = element.ownerDocument;
  const state = fastVerifyDocument(doc);
  if (!state) return;
  const root = element.getRootNode();
  const inAppShadow = isShadowRootNode(root) && !isRegisteredLyraElement(root.host);
  const parent = element.parentElement;
  const slotRoot = parent && shadowRootOf(parent);
  const inAppSlot = !!slotRoot && !isRegisteredLyraElement(slotRoot.host);
  if (!inAppShadow && !inAppSlot) return;
  schedulePending(appTreeNeedsPending(element, state), (rt) => rt.ensureAlongTrees(element, doc, state));
}

/**
 * Adopts the layer into the global document when the first Lyra class is registered, unless a
 * static provider already carries it.
 *
 * @internal Called by `LyraElement.observedAttributes`, which `customElements.define()` reads.
 */
export function primeLyraTokens(): void {
  if (primed || typeof document === 'undefined') return;
  primed = true;
  fastVerifyDocument(document);
}

/** True when the layer applies at `root`'s own scope (adopted there, or provided statically). */
export function hasLyraTokens(root: Document | ShadowRoot): boolean {
  if (runtime) return runtime.hasLyraTokens(root);
  const doc = documentOf(root);
  const state = documentStates.get(doc);
  if (!state) return false;
  if (root === doc) {
    if (state.provider && fastProvides(doc, state.provider)) return true;
    if (state.unreadableProvider) return true;
    return !!state.sheet && doc.adoptedStyleSheets.includes(state.sheet);
  }
  return !!fastFindProvider(root) || (!!state.rootSheet && root.adoptedStyleSheets.includes(state.rootSheet));
}

/**
 * Adopts the document token layer into `root`, or confirms that a stylesheet already provides it
 * there. Idempotent, and always re-validates providers. Does nothing during server rendering.
 */
export function adoptLyraTokens(root: Document | ShadowRoot): void {
  if (typeof document === 'undefined' || !root) return;
  if (runtime) {
    runtime.adoptLyraTokens(root);
    return;
  }
  const doc = documentOf(root);
  const state = fastVerifyDocument(doc, root === doc);
  if (!state) return;
  if (root === doc) {
    if (state.provider || state.unreadableProvider) {
      schedulePending(false, (rt) => rt.verifyDocument(doc, state, 'explicit'));
    }
    return;
  }
  if (!isShadowRootNode(root)) return;
  if (fastFindProvider(root)) {
    schedulePending(false, (rt) => rt.adoptLyraTokens(root));
    return;
  }
  const sheet = (state.rootSheet ??= new doc.defaultView!.CSSStyleSheet());
  adopt(root, sheet);
  schedulePending(true, (rt) => rt.adoptLyraTokens(root));
}

/**
 * The sentinel of a different token layer found in `doc` before this copy adopted its own, if any.
 *
 * @internal Read by the development diagnostic.
 */
export function foreignLyraTokenLayer(doc: Document): string | undefined {
  return DEV_DIAGNOSTICS ? documentStates.get(doc)?.foreignLayer : undefined;
}

/**
 * True when a static provider of the layer appeared after this copy had adopted its own (which was
 * then withdrawn): the page should load `theme.css` before Lyra registers.
 *
 * @internal Read by the development diagnostic.
 */
export function lyraTokenLayerArrivedLate(doc: Document): boolean {
  return DEV_DIAGNOSTICS ? (documentStates.get(doc)?.arrivedLate ?? false) : false;
}
