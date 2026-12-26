import {
  DOCUMENT_TOKEN_LAYER_ID,
  DOCUMENT_TOKEN_SCOPE_SELECTOR,
  DOCUMENT_TOKEN_SENTINEL,
} from './document-tokens.generated.js';
import { DEV_DIAGNOSTICS } from './dev-warning.js';
import { isRegisteredLyraElement } from './prefix.js';
import { isShadowRootNode } from './dom-guards.js';

/**
 * Full document-token-layer runtime loaded dynamically when a page lacks a readable static
 * provider (zero-CSS mode), uses application shadow-root scopes, invokes explicit
 * `adoptLyraTokens()`, or triggers Chromium's root re-derivation key.
 */

export interface ScopeState {
  /** A provider other than this copy's constructed sheet, while it is known to apply. */
  provider?: CSSStyleSheet;
}

export interface DocumentLayerState extends ScopeState {
  /** This copy's constructed sheet for the document. */
  sheet?: CSSStyleSheet;
  /** This copy's constructed sheet for application shadow roots (see {@link shadowRootLayerCss}). */
  rootSheet?: CSSStyleSheet;
  /**
   * The sentinel resolves to this layer from a sheet whose rules cannot be read (cross-origin). It
   * is trusted on every implicit check; only an explicit `adoptLyraTokens(document)` re-reads it.
   */
  unreadableProvider: boolean;
  /** The sentinel value found before the first adoption, when it named a different layer. */
  foreignLayer?: string;
  /** A static provider was found after the constructed copy had been adopted. */
  arrivedLate: boolean;
  /** The root re-derivation key sheet (Chromium), `null` where the engine does not need it. */
  rootKey?: CSSStyleSheet | null;
  /** The key applies: the root has changed since the first look, or the key went in with this copy's layer. */
  rootKeyLive?: boolean;
  /** True once a load listener has been attached while the document is still loading. */
  loadWatched?: boolean;
}

export interface TokenSharedStore {
  readonly documentStates: WeakMap<Document, DocumentLayerState>;
  readonly rootStates: WeakMap<ShadowRoot, ScopeState>;
  readonly verifiedSinceCheckpoint: WeakSet<Document | ShadowRoot>;
  readonly unfilled: [CSSStyleSheet, (css: string) => string][];
  layerCss: string | undefined;
  layerCssLoad: Promise<void> | undefined;
  requestLayerCss(): Promise<void>;
  onceSinceCheckpoint(scope: Document | ShadowRoot): boolean;
}

export type DocumentCheck = 'connect' | 'load' | 'explicit';

export interface DocumentTokenRuntime {
  verifyDocument(doc: Document, state: DocumentLayerState, check: DocumentCheck): void;
  ensureLyraTokens(element: Element): void;
  ensureAlongTrees(element: Element, doc: Document, state: DocumentLayerState): void;
  hasLyraTokens(root: Document | ShadowRoot): boolean;
  adoptLyraTokens(root: Document | ShadowRoot): void;
}

const LAYER_NAME = 'lr-theme';
/** Slot hops followed from one connecting element (nested slot forwarding). */
const MAX_SLOT_HOPS = 8;
/**
 * `var()` references to the live theme inputs and mode/preference/motion switches the document
 * layer reads (see {@link rootKeySheet}). Excludes static `--lr-theme-size-*`, specialist
 * `--lr-theme-terminal-*`/`--lr-theme-graph-*`, and private theme-resolver intermediates so
 * `--_lr-root-inputs` stays compact and avoids hashing hundreds of private slots per toggle.
 */
const INPUT_REFERENCE = /var\((--lr-theme-(?!size-|terminal-|graph-)[\w-]+|--_lr-(?:dark-on|light-on|subtle-mix|preference-[\w-]+|motion-[\w-]+))/g;

/**
 * The layer for application shadow roots: the same declarations without cascade layers, without the
 * `:root` selectors that never match there, every selector list wrapped in `:where()`, and the
 * sentinel last (so another copy's tail look recognises it). Derived once per document from the
 * generated text, whose shape the generator fixes (`@layer` statement, blocks, one rule per line).
 */
export function shadowRootLayerCss(css: string): string {
  let text = css.replace(/@layer [^{;]*;/g, '');
  let unwrapped = '';
  const layerOpen = /@layer [^{;]*\{/y;
  for (let index = 0; index < text.length;) {
    layerOpen.lastIndex = index;
    const open = layerOpen.exec(text);
    if (!open) {
      unwrapped += text[index++];
      continue;
    }
    let depth = 1;
    const start = (index += open[0].length);
    while (index < text.length && depth) {
      const char = text[index++];
      if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    unwrapped += text.slice(start, index - 1);
  }
  const sentinel = `${DOCUMENT_TOKEN_SENTINEL}:${DOCUMENT_TOKEN_LAYER_ID}`;
  text = unwrapped.replace(`:root{${sentinel}}`, '').replaceAll(':where(:root),', '').replaceAll(':root,', '');
  text = text.replace(/(^|[{}\n])([^@{}\n][^{}]*)\{/g, (_, lead: string, selector: string) => `${lead}:where(${selector.trim()}){`);
  return `${text}\n:where(:root){${sentinel}}\n`;
}

export function createDocumentTokenRuntime(store: TokenSharedStore): DocumentTokenRuntime {
  const { documentStates, rootStates, verifiedSinceCheckpoint, unfilled } = store;
  const carrierCache = new WeakMap<CSSStyleSheet, boolean | 'tail'>();
  const libraryRoots = new WeakMap<ShadowRoot, boolean>();
  const mediaLists = new WeakMap<Window, Map<string, MediaQueryList>>();
  const filledKeys = new WeakSet<CSSStyleSheet>();

  function documentOf(root: Document | ShadowRoot): Document {
    return root.nodeType === 9 ? (root as Document) : (root as ShadowRoot).ownerDocument;
  }

  function fill(sheet: CSSStyleSheet, derive: (css: string) => string, css: string): void {
    try {
      sheet.replaceSync(derive(css));
    } catch {
      // A sheet whose document lost its browsing context cannot be filled; it no longer applies.
    }
  }

  function fillFromLayer(sheet: CSSStyleSheet, derive: (css: string) => string): void {
    if (store.layerCss !== undefined) {
      fill(sheet, derive, store.layerCss);
      return;
    }
    unfilled.push([sheet, derive]);
    void store.requestLayerCss();
  }

  function styleDeclaresSentinel(rule: CSSRule | undefined): boolean {
    const style = (rule as CSSStyleRule | undefined)?.style;
    return !!style && style.getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() === DOCUMENT_TOKEN_LAYER_ID;
  }

  function declaresSentinel(rule: CSSRule, anywhere = false): boolean {
    const nested = (rule as CSSGroupingRule).cssRules;
    if (!nested) return styleDeclaresSentinel(rule);
    const count = anywhere ? nested.length : Math.min(1, nested.length);
    for (let index = 0; index < count; index++) if (styleDeclaresSentinel(nested[index])) return true;
    return false;
  }

  function containsLayerBlock(rules: CSSRuleList, depth: number): boolean {
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index] as CSSLayerBlockRule;
      if (rule.type !== 0 || typeof rule.name !== 'string' || !rule.cssRules) continue;
      if (rule.name === LAYER_NAME ? declaresSentinel(rule, true) : depth < 2 && containsLayerBlock(rule.cssRules, depth + 1)) return true;
    }
    return false;
  }

  function mediaMatches(view: Window, media: string): boolean {
    let lists = mediaLists.get(view);
    if (!lists) mediaLists.set(view, (lists = new Map()));
    let list = lists.get(media);
    if (!list) lists.set(media, (list = view.matchMedia(media)));
    return list.matches;
  }

  function mediaApplies(mediaText: string, view: Window | null | undefined): boolean {
    const media = mediaText.trim();
    if (media === '' || media === 'all') return true;
    return view && typeof view.matchMedia === 'function'
      ? mediaMatches(view, media)
      : /\bscreen\b/.test(media);
  }

  function importApplies(rule: CSSImportRule, view: Window): boolean {
    if (!mediaApplies(rule.media.mediaText, view)) return false;
    if (!rule.supportsText) return true;
    const css = (view as Window & typeof globalThis).CSS;
    return typeof css?.supports !== 'function' || css.supports(`(${rule.supportsText})`);
  }

  function staticSheetApplies(sheet: CSSStyleSheet): boolean {
    if (sheet.disabled) return false;
    const owner = sheet.ownerNode as (Node & { readonly sheet?: StyleSheet | null }) | null;
    if (!owner || !owner.isConnected) return false;
    if ('sheet' in owner && owner.sheet !== sheet) return false;
    return mediaApplies(sheet.media.mediaText, owner.ownerDocument?.defaultView);
  }

  function providerApplies(scope: Document | ShadowRoot, provider: CSSStyleSheet): boolean {
    const view = documentOf(scope).defaultView;
    if (!view) return false;
    let current = provider;
    while (current.parentStyleSheet) {
      if (current.disabled || !importApplies(current.ownerRule as CSSImportRule, view)) return false;
      current = current.parentStyleSheet;
    }
    const top = current;
    return top.ownerNode ? staticSheetApplies(top) : !top.disabled && scope.adoptedStyleSheets.includes(top);
  }

  function layerProvider(sheet: CSSStyleSheet, view: Window, thorough: boolean, depth = 0, refresh = false): CSSStyleSheet | undefined {
    if (refresh) carrierCache.delete(sheet);
    if (sheet.disabled) return undefined;
    const known = carrierCache.get(sheet);
    if (known === true || known === false || (known === 'tail' && !thorough)) return known === true ? sheet : undefined;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return undefined;
    }
    let found = false;
    if (known !== 'tail') {
      for (let index = rules.length - 1; !found && index >= Math.max(0, rules.length - 3); index--) {
        found = declaresSentinel(rules[index]!);
      }
    }
    let hasImports = false;
    for (let index = 0; !found && depth < 3 && index < rules.length; index++) {
      const rule = rules[index] as CSSImportRule;
      if (rule.type === 0 && 'nameList' in rule) continue;
      if (rule.type !== 3) break;
      hasImports = true;
      if (rule.styleSheet && importApplies(rule, view)) {
        const imported = layerProvider(rule.styleSheet, view, thorough, depth + 1, refresh);
        if (imported) return imported;
      }
    }
    if (!found && thorough) found = containsLayerBlock(rules, 0);
    if (found || !hasImports) carrierCache.set(sheet, found ? true : thorough ? false : 'tail');
    return found ? sheet : undefined;
  }

  function topSheet(sheet: CSSStyleSheet): CSSStyleSheet {
    let current = sheet;
    while (current.parentStyleSheet) current = current.parentStyleSheet;
    return current;
  }

  function findProvider(scope: Document | ShadowRoot, own: CSSStyleSheet | undefined, thorough: boolean, refresh = false): CSSStyleSheet | undefined {
    const view = documentOf(scope).defaultView!;
    const linked = scope.styleSheets;
    for (let index = linked.length - 1; index >= 0; index--) {
      const sheet = linked[index] as CSSStyleSheet;
      if (staticSheetApplies(sheet)) {
        const provider = layerProvider(sheet, view, thorough, 0, refresh);
        if (provider) return provider;
      }
    }
    const adopted = scope.adoptedStyleSheets;
    for (let index = adopted.length - 1; index >= 0; index--) {
      const sheet = adopted[index]!;
      if (sheet !== own) {
        const provider = layerProvider(sheet, view, thorough, 0, refresh);
        if (provider) return provider;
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

  function layerState(doc: Document): DocumentLayerState | undefined {
    const view = doc.defaultView;
    if (!view) return undefined;
    const known = documentStates.get(doc);
    if (known) return known;
    if (typeof view.CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in doc)) return undefined;
    const state: DocumentLayerState = { unreadableProvider: false, arrivedLate: false };
    state.provider = findProvider(doc, undefined, false);
    if (!state.provider) {
      const found = resolvedSentinel(doc);
      if (found === DOCUMENT_TOKEN_LAYER_ID) {
        state.provider = findProvider(doc, undefined, true);
        state.unreadableProvider = !state.provider;
      } else if (DEV_DIAGNOSTICS && found) {
        state.foreignLayer = found;
      }
    }
    documentStates.set(doc, state);
    if (doc.readyState !== 'complete') {
      state.loadWatched = true;
      view.addEventListener('load', () => verifyDocument(doc, state, 'load'), { once: true });
    }
    return state;
  }

  function layerSheet(doc: Document, state: DocumentLayerState): CSSStyleSheet {
    if (!state.sheet) {
      const sheet = new doc.defaultView!.CSSStyleSheet();
      fillFromLayer(sheet, (css) => css);
      carrierCache.set(sheet, true);
      state.sheet = sheet;
    } else {
      carrierCache.set(state.sheet, true);
    }
    return state.sheet;
  }

  function rootLayerSheet(doc: Document, state: DocumentLayerState): CSSStyleSheet {
    if (!state.rootSheet) {
      const sheet = new doc.defaultView!.CSSStyleSheet();
      fillFromLayer(sheet, shadowRootLayerCss);
      carrierCache.set(sheet, true);
      state.rootSheet = sheet;
    }
    return state.rootSheet;
  }

  function adopt(root: Document | ShadowRoot, ...add: CSSStyleSheet[]): void {
    const sheets = root.adoptedStyleSheets;
    if (add.length === 1) {
      const sheet = add[0]!;
      if (!sheets.includes(sheet)) root.adoptedStyleSheets = [...sheets, sheet];
      return;
    }
    const missing = add.filter((sheet) => !sheets.includes(sheet));
    if (missing.length) root.adoptedStyleSheets = [...sheets, ...missing];
  }

  function withdraw(root: Document | ShadowRoot, sheet: CSSStyleSheet | undefined): boolean {
    if (!sheet) return false;
    const sheets = root.adoptedStyleSheets;
    if (!sheets.includes(sheet)) return false;
    root.adoptedStyleSheets = sheets.filter((entry) => entry !== sheet);
    return true;
  }

  function rootKeyCss(text: string): string {
    const names = new Set(Array.from(text.matchAll(INPUT_REFERENCE), (match) => match[1]));
    return `:root{--_lr-root-inputs:${Array.from(names, (name) => `var(${name},0)`).join('')}}`;
  }

  function sheetText(sheet: CSSStyleSheet, depth = 0): string | undefined {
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
        if (depth < 3) text += sheetText(imported, depth + 1) ?? '';
        continue;
      }
      const layerName = (rule as { name?: string }).name;
      if (typeof layerName === 'string' && (layerName === 'lr-base' || layerName.startsWith('lr-theme-preset'))) {
        continue;
      }
      text += rule.cssText;
    }
    return text;
  }

  function fillRootKey(state: DocumentLayerState, key: CSSStyleSheet): void {
    if (filledKeys.has(key) || key.cssRules.length > 0 || unfilled.some(([sheet]) => sheet === key)) return;
    filledKeys.add(key);
    const text = state.provider && sheetText(state.provider);
    if (text) fill(key, rootKeyCss, text);
    else fillFromLayer(key, rootKeyCss);
  }

  function awaitRootChange(doc: Document, state: DocumentLayerState, key: CSSStyleSheet): void {
    const view = doc.defaultView!;
    const root = doc.documentElement;
    if (!root || typeof view.MutationObserver !== 'function') {
      state.rootKeyLive = true;
      return;
    }
    const hasVar = () => (root.getAttribute('style') ?? '').includes('--');
    const hadCustomProp = hasVar();
    const observer = new view.MutationObserver((records) => {
      if (!hadCustomProp && records.every((r) => r.attributeName === 'style') && !hasVar()) return;
      observer.disconnect();
      if (state.rootKeyLive) return;
      state.rootKeyLive = true;
      fillRootKey(state, key);
      adopt(doc, key);
    });
    observer.observe(root, { attributes: true });
  }

  function rootKeySheet(doc: Document, state: DocumentLayerState): CSSStyleSheet | null {
    if (state.rootKey === undefined) {
      const view = doc.defaultView!;
      const brands = (view.navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } }).userAgentData?.brands;
      state.rootKey = null;
      if (brands?.some((entry) => entry.brand === 'Chromium')) {
        state.rootKey = new view.CSSStyleSheet();
        const sheet = state.rootKey;
        if (state.provider || state.unreadableProvider) awaitRootChange(doc, state, sheet);
      }
    }
    return state.rootKey;
  }

  function verifyDocument(doc: Document, state: DocumentLayerState, check: DocumentCheck): void {
    if (!doc.defaultView) return;
    const key = rootKeySheet(doc, state);
    const keyNow = key && state.rootKeyLive && check !== 'connect' ? [key] : [];
    if (check === 'explicit') state.provider = undefined;
    if (state.provider && !providerApplies(doc, state.provider)) state.provider = undefined;
    if (!state.provider && check !== 'connect') state.provider = findProvider(doc, state.sheet, true, check === 'explicit');
    if (state.provider) {
      state.unreadableProvider = false;
      if (withdraw(doc, state.sheet) && DEV_DIAGNOSTICS && topSheet(state.provider).ownerNode) state.arrivedLate = true;
      if (keyNow.length) {
        fillRootKey(state, key!);
        adopt(doc, ...keyNow);
      }
      return;
    }
    if (state.unreadableProvider) {
      if (check !== 'explicit' || resolvedSentinel(doc) === DOCUMENT_TOKEN_LAYER_ID) {
        if (keyNow.length) {
          fillRootKey(state, key!);
          adopt(doc, ...keyNow);
        }
        return;
      }
      state.unreadableProvider = false;
    }
    if (key) {
      state.rootKeyLive = true;
      fillRootKey(state, key);
    }
    adopt(doc, layerSheet(doc, state), ...(key ? [key] : []));
  }

  function verifyRoot(root: ShadowRoot, doc: Document, state: DocumentLayerState, refresh = false): void {
    if (!doc.defaultView) return;
    let local = rootStates.get(root);
    if (!local) rootStates.set(root, (local = {}));
    if (refresh || (local.provider && !providerApplies(root, local.provider))) local.provider = undefined;
    if (!local.provider) local.provider = findProvider(root, state.rootSheet, true, refresh);
    if (local.provider) withdraw(root, state.rootSheet);
    else adopt(root, rootLayerSheet(doc, state));
  }

  function isLibraryRoot(root: ShadowRoot): boolean {
    let known = libraryRoots.get(root);
    if (known === undefined) {
      known = isRegisteredLyraElement(root.host);
      libraryRoots.set(root, known);
    }
    return known;
  }

  function followAssignedSlot(node: Element, doc: Document, state: DocumentLayerState, hops: number): void {
    const slotRoot = node.parentElement?.shadowRoot;
    if (!slotRoot || hops >= MAX_SLOT_HOPS || isLibraryRoot(slotRoot)) return;
    const slot = node.assignedSlot;
    if (slot) {
      ensureAlongTreesInternal(slot, doc, state, hops + 1);
      return;
    }
    queueMicrotask(() => {
      const late = node.isConnected && node.ownerDocument === doc && doc.defaultView ? node.assignedSlot : null;
      if (late) ensureAlongTreesInternal(late, doc, state, hops + 1);
    });
  }

  function ensureAlongTreesInternal(start: Element, doc: Document, state: DocumentLayerState, hops: number): void {
    let node: Element = start;
    for (;;) {
      const root = node.getRootNode();
      const shadow = isShadowRootNode(root);
      if (shadow && isLibraryRoot(root)) return;
      followAssignedSlot(node, doc, state, hops);
      if (!shadow) return;
      if (!verifiedSinceCheckpoint.has(root) && node.closest(DOCUMENT_TOKEN_SCOPE_SELECTOR)) {
        store.onceSinceCheckpoint(root);
        verifyRoot(root, doc, state);
      }
      node = root.host;
    }
  }

  function ensureAlongTrees(element: Element, doc: Document, state: DocumentLayerState): void {
    if (!doc.defaultView) return;
    ensureAlongTreesInternal(element, doc, state, 0);
  }

  function ensureLyraTokens(element: Element): void {
    if (unfilled.length) void store.requestLayerCss();
    const doc = element.ownerDocument;
    const state = layerState(doc);
    if (!state) return;
    if (store.onceSinceCheckpoint(doc)) verifyDocument(doc, state, 'connect');
    ensureAlongTreesInternal(element, doc, state, 0);
  }

  function hasLyraTokens(root: Document | ShadowRoot): boolean {
    const doc = documentOf(root);
    const state = documentStates.get(doc);
    if (!state) return false;
    const local = root === doc ? state : rootStates.get(root as ShadowRoot);
    if (local?.provider && providerApplies(root, local.provider)) return true;
    if (root === doc && state.unreadableProvider) return true;
    const own = root === doc ? state.sheet : state.rootSheet;
    return !!own && root.adoptedStyleSheets.includes(own);
  }

  function adoptLyraTokens(root: Document | ShadowRoot): void {
    if (typeof document === 'undefined' || !root) return;
    if (unfilled.length) void store.requestLayerCss();
    const doc = documentOf(root);
    const state = layerState(doc);
    if (!state) return;
    if (root === doc) verifyDocument(doc, state, 'explicit');
    else if (isShadowRootNode(root)) verifyRoot(root, doc, state, true);
  }

  return {
    verifyDocument,
    ensureLyraTokens,
    ensureAlongTrees,
    hasLyraTokens,
    adoptLyraTokens,
  };
}
