/**
 * Full document-token-layer runtime loaded dynamically when a page lacks a readable static
 * provider (zero-CSS mode), uses application shadow-root scopes, invokes explicit
 * `adoptLyraTokens()`, or triggers Chromium's root re-derivation key.
 */

export interface ScopeState {
  /** A provider other than this copy's constructed sheet, while it is known to apply. */
  provider?: CSSStyleSheet;
  /** The one weak reference to an application shadow root whose sheets have media queries. */
  root?: WeakRef<ShadowRoot>;
}

export interface DocumentLayerState extends ScopeState {
  /** This copy's constructed sheet for the document. */
  sheet?: CSSStyleSheet;
  /** This copy's constructed sheet for application shadow roots (see {@link shadowRootLayerCss}). */
  rootSheet?: CSSStyleSheet;
  /**
   * The sentinel resolves to this layer from a sheet whose rules cannot be read (cross-origin). It
   * is trusted while all those sheets apply. It is read again when one does not, when a media query changes,
   * and on `adoptLyraTokens(document)`.
   */
  unreadableProvider: boolean;
  /** The sheets that could not be judged when the sentinel resolved: one of them carries it. */
  unjudged?: readonly CSSStyleSheet[];
  /** The sentinel value found before the first adoption, when it named a different layer. */
  foreignLayer?: string;
  /** A static provider was found after the constructed copy had been adopted. */
  arrivedLate: boolean;
  /** The root re-derivation key sheet (Chromium), `null` where the engine does not need it. */
  rootKey?: CSSStyleSheet | null;
  /** The key applies: the root has changed since the first look, or the key went in with this copy's layer. */
  rootKeyLive?: boolean;
  /** Application shadow roots to check again when a media query changes. */
  responsiveRoots?: Set<WeakRef<ShadowRoot>>;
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

/** The functions that `document-tokens.ts` shares with this runtime, which names them by their order. */
export type TokenReaders = readonly [
  documentOf: (root: Document | ShadowRoot) => Document,
  isSentinelRule: (rule: CSSRule | undefined) => boolean,
  mediaApplies: (mediaText: string, view: Window | null | undefined, matches?: (target: Window, media: string) => boolean) => boolean,
  sheetApplies: (scope: Document | ShadowRoot, sheet: CSSStyleSheet, matches?: (target: Window, media: string) => boolean) => boolean,
  resolvedSentinel: (doc: Document) => string,
  sheetText: (sheet: CSSStyleSheet, importText?: (sheet: CSSStyleSheet) => string) => string | undefined,
  rootKeyCss: (text: string) => string,
  isChromiumView: (view: Window) => boolean,
  onRootChange: (doc: Document, onChange: () => void) => void,
  adopt: (root: Document | ShadowRoot, ...add: CSSStyleSheet[]) => void,
  shadowRootOf: (node: Element) => ShadowRoot | null,
  isRegisteredLyraElement: (element: Element) => boolean,
  isShadowRootNode: (node: Node | ParentNode | null | undefined) => node is ShadowRoot,
  documentTokenLayerId: string,
  documentTokenScopeSelector: string,
  documentTokenSentinel: string,
  devDiagnostics: boolean,
];

type DocumentCheck = 'connect' | 'load' | 'media' | 'explicit';

export interface DocumentTokenRuntime {
  verifyDocument(doc: Document, state: DocumentLayerState, check: DocumentCheck): void;
  ensureLyraTokens(element: Element): void;
  ensureAlongTrees(element: Element, doc: Document, state: DocumentLayerState): void;
  hasLyraTokens(root: Document | ShadowRoot): boolean;
  adoptLyraTokens(root: Document | ShadowRoot): void;
}

/** Slot hops followed from one connecting element (nested slot forwarding). */
const MAX_SLOT_HOPS = 8;
/**
 * The layer for application shadow roots: the same declarations without cascade layers, without the
 * `:root` selectors that never match there, every selector list wrapped in `:where()`, and the
 * sentinel last (so another copy's tail look recognises it). Derived once per document from the
 * generated text, whose shape the generator fixes (`@layer` statement, blocks, one rule per line).
 */
function shadowRootLayerCss(css: string, sentinelName: string, layerId: string): string {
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
  const sentinel = `${sentinelName}:${layerId}`;
  text = unwrapped.replace(`:root{${sentinel}}`, '').replaceAll(':where(:root),', '').replaceAll(':root,', '');
  text = text.replace(/(^|[{}\n])([^@{}\n][^{}]*)\{/g, (_, lead: string, selector: string) => `${lead}:where(${selector.trim()}){`);
  return `${text}\n:where(:root){${sentinel}}\n`;
}

/** The rules of a cascade layer block. `@keyframes`, `@container` and others are no such block, whatever their name. */
function layerRules(rule: CSSRule): CSSRuleList | undefined {
  return Object.prototype.toString.call(rule) === '[object CSSLayerBlockRule]' ? (rule as CSSLayerBlockRule).cssRules : undefined;
}

export function createDocumentTokenRuntime(store: TokenSharedStore, readers: TokenReaders): DocumentTokenRuntime {
  const { documentStates, rootStates, verifiedSinceCheckpoint, unfilled } = store;
  const [
    documentOf, isSentinelRule, mediaApplies, sheetApplies, resolvedSentinel, sheetText, rootKeyCss,
    isChromiumView, onRootChange, adopt, shadowRootOf, isRegisteredLyraElement, isShadowRootNode,
    DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SCOPE_SELECTOR, DOCUMENT_TOKEN_SENTINEL, DEV_DIAGNOSTICS,
  ] = readers;
  /** The place in a sheet or group of the rule that carried the sentinel last. Only a shortcut: every check reads that rule again. */
  const lastIndex = new WeakMap<CSSStyleSheet | CSSRule, number>();
  /**
   * The number of rules of a sheet without the sentinel, until the next check that is not a mere
   * connect. Out of date it costs a second copy, never the tokens.
   */
  let withoutLayer = new WeakMap<CSSStyleSheet, number>();
  /** This library's own sheets, which may still wait for their text. */
  const ownSheets = new WeakSet<CSSStyleSheet>();
  const libraryRoots = new WeakMap<ShadowRoot, boolean>();
  /** By document: a frame keeps its window object when it navigates. */
  const mediaLists = new WeakMap<Document, Map<string, MediaQueryList>>();
  const filledKeys = new WeakSet<CSSStyleSheet>();
  /** Whether a media query was read since the check of a root began. */
  let askedMedia = false;
  /** Sheets the last search could not judge: the rules cannot be read, or an import is disabled, which some engines still apply. */
  let unjudged: CSSStyleSheet[] = [];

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

  /**
   * Whether `rule`, or one inside it, puts the sentinel on the root now. A group other than a layer,
   * `@media` and `@supports` may apply to less than the root, or stop to apply unseen, so what it holds
   * does not count: then this copy supplies its own layer. A condition is read, and so watched, only
   * around the sentinel.
   */
  function ruleCarriesLayer(rule: CSSRule | undefined, view: Window): boolean {
    if (!rule || rule.type === 1) return isSentinelRule(rule);
    const layer = layerRules(rule);
    const rules = layer ?? (rule.type === 4 || rule.type === 12 ? (rule as CSSGroupingRule).cssRules : undefined);
    return !!rules && listCarriesLayer(rule, rules, view) && (!!layer || groupApplies(rule, view));
  }

  function listCarriesLayer(owner: CSSStyleSheet | CSSRule, rules: CSSRuleList, view: Window): boolean {
    if (ruleCarriesLayer(rules[lastIndex.get(owner) ?? -1], view)) return true;
    let index = rules.length - 1;
    while (index >= 0 && !ruleCarriesLayer(rules[index], view)) index--;
    lastIndex.set(owner, index);
    return index >= 0;
  }

  function mediaMatches(view: Window, media: string): boolean {
    askedMedia = true;
    const doc = view.document;
    let lists = mediaLists.get(doc);
    if (!lists) mediaLists.set(doc, (lists = new Map()));
    let list = lists.get(media);
    if (!list) {
      lists.set(media, (list = view.matchMedia(media)));
      // A sheet that starts to apply comes before this copy's, which has to make room for it.
      list.addEventListener?.('change', () => {
        const state = documentStates.get(doc);
        if (!state || !doc.defaultView) return;
        verifyDocument(doc, state, 'media');
        for (const entry of state.responsiveRoots ?? []) {
          const root = entry.deref();
          if (!root || documentOf(root) !== doc) state.responsiveRoots!.delete(entry);
          else if (root.isConnected) verifyRoot(root, doc, state, true);
        }
      });
    }
    return list.matches;
  }

  function groupApplies(rule: CSSRule, view: Window): boolean {
    if (rule.type === 4) return mediaApplies((rule as CSSMediaRule).media.mediaText, view, mediaMatches);
    return rule.type === 12 && (view as Window & typeof globalThis).CSS.supports((rule as CSSSupportsRule).conditionText);
  }

  function importApplies(rule: CSSImportRule, view: Window): boolean {
    if (!mediaApplies(rule.media.mediaText, view, mediaMatches)) return false;
    if (!rule.supportsText) return true;
    const css = (view as Window & typeof globalThis).CSS;
    return typeof css?.supports !== 'function' || css.supports(`(${rule.supportsText})`);
  }

  /** Whether the rules of `sheet` itself, without its imports, put the sentinel on the root now. */
  function carriesLayer(sheet: CSSStyleSheet, view: Window): boolean {
    const rules = sheet.cssRules;
    if (!rules.length) return ownSheets.has(sheet);
    if (withoutLayer.get(sheet) === rules.length) return false;
    const asked = askedMedia;
    askedMedia = false;
    const carries = listCarriesLayer(sheet, rules, view);
    // A query around the sentinel can match later, also while nobody checks this root.
    if (!carries && !askedMedia) withoutLayer.set(sheet, rules.length);
    askedMedia ||= asked;
    return carries;
  }

  function importChainApplies(scope: Document | ShadowRoot, sheet: CSSStyleSheet, view: Window): boolean {
    let current = sheet;
    while (current.parentStyleSheet) {
      if (current.disabled || !importApplies(current.ownerRule as CSSImportRule, view)) return false;
      current = current.parentStyleSheet;
    }
    return sheetApplies(scope, current, mediaMatches);
  }

  function providerApplies(scope: Document | ShadowRoot, provider: CSSStyleSheet): boolean {
    const view = documentOf(scope).defaultView;
    return !!view && importChainApplies(scope, provider, view) && carriesLayer(provider, view);
  }

  function layerProvider(sheet: CSSStyleSheet, view: Window, depth = 0): CSSStyleSheet | undefined {
    if (sheet.disabled) {
      unjudged.push(sheet);
      return undefined;
    }
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      unjudged.push(sheet);
      return undefined;
    }
    if (carriesLayer(sheet, view)) return sheet;
    for (let index = 0; depth < 3 && index < rules.length; index++) {
      const rule = rules[index] as CSSImportRule;
      if (rule.type === 0 && 'nameList' in rule) continue;
      if (rule.type !== 3) break;
      const imported = rule.styleSheet && importApplies(rule, view) ? layerProvider(rule.styleSheet, view, depth + 1) : undefined;
      if (imported) return imported;
    }
    return undefined;
  }

  function topSheet(sheet: CSSStyleSheet): CSSStyleSheet {
    let current = sheet;
    while (current.parentStyleSheet) current = current.parentStyleSheet;
    return current;
  }

  function findProvider(scope: Document | ShadowRoot, own: CSSStyleSheet | undefined): CSSStyleSheet | undefined {
    unjudged = [];
    const view = documentOf(scope).defaultView!;
    for (const sheets of [scope.styleSheets, scope.adoptedStyleSheets]) {
      for (let index = sheets.length - 1; index >= 0; index--) {
        const sheet = sheets[index] as CSSStyleSheet;
        const provider = sheet !== own && sheetApplies(scope, sheet, mediaMatches) ? layerProvider(sheet, view) : undefined;
        if (provider) return provider;
      }
    }
    return undefined;
  }

  /**
   * After a search without a result and while this copy is not adopted: whether the root resolves the
   * sentinel from a place that the search could not judge. A rule that it read and did not count may
   * stop to apply at any time.
   */
  function trustsUnjudged(doc: Document, state: DocumentLayerState): boolean {
    if (resolvedSentinel(doc) !== DOCUMENT_TOKEN_LAYER_ID || !(unjudged.length || inlineSentinel(doc))) return false;
    state.unjudged = unjudged;
    return true;
  }

  function inlineSentinel(doc: Document): boolean {
    return !!(doc.documentElement as HTMLElement | null)?.style?.getPropertyValue(DOCUMENT_TOKEN_SENTINEL);
  }

  /** Whether nothing has changed since the root resolved the sentinel from a place that cannot be judged. */
  function stillTrusted(doc: Document, state: DocumentLayerState): boolean {
    const sheets = state.unjudged ?? [];
    return inlineSentinel(doc) || (sheets.length > 0 && sheets.every((sheet) => importChainApplies(doc, sheet, doc.defaultView!)));
  }

  function layerState(doc: Document): DocumentLayerState | undefined {
    const view = doc.defaultView;
    if (!view) return undefined;
    const known = documentStates.get(doc);
    if (known) return known;
    if (typeof view.CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in doc)) return undefined;
    const state: DocumentLayerState = { unreadableProvider: false, arrivedLate: false };
    state.provider = findProvider(doc, undefined);
    if (!state.provider) {
      const found = resolvedSentinel(doc);
      if (found === DOCUMENT_TOKEN_LAYER_ID) state.unreadableProvider = trustsUnjudged(doc, state);
      else if (DEV_DIAGNOSTICS && found) state.foreignLayer = found;
    }
    documentStates.set(doc, state);
    if (doc.readyState !== 'complete') {
      view.addEventListener('load', () => verifyDocument(doc, state, 'load'), { once: true });
    }
    return state;
  }

  function layerSheet(doc: Document, state: DocumentLayerState): CSSStyleSheet {
    if (!state.sheet) fillFromLayer((state.sheet = new doc.defaultView!.CSSStyleSheet()), (css) => css);
    ownSheets.add(state.sheet);
    return state.sheet;
  }

  function rootLayerSheet(doc: Document, state: DocumentLayerState): CSSStyleSheet {
    const sheet = (state.rootSheet ??= new doc.defaultView!.CSSStyleSheet());
    if (!ownSheets.has(sheet)) {
      fillFromLayer(sheet, (css) => shadowRootLayerCss(css, DOCUMENT_TOKEN_SENTINEL, DOCUMENT_TOKEN_LAYER_ID));
      ownSheets.add(sheet);
    }
    return sheet;
  }

  function withdraw(root: Document | ShadowRoot, sheet: CSSStyleSheet | undefined): boolean {
    if (!sheet) return false;
    const sheets = root.adoptedStyleSheets;
    if (!sheets.includes(sheet)) return false;
    root.adoptedStyleSheets = sheets.filter((entry) => entry !== sheet);
    return true;
  }

  function importText(sheet: CSSStyleSheet, depth = 1): string {
    return sheetText(sheet, (nested) => (depth < 3 ? importText(nested, depth + 1) : '')) ?? '';
  }

  function fillRootKey(state: DocumentLayerState, key: CSSStyleSheet): void {
    if (filledKeys.has(key) || key.cssRules.length > 0 || unfilled.some(([sheet]) => sheet === key)) return;
    filledKeys.add(key);
    const text = state.provider && sheetText(state.provider, importText);
    if (text) fill(key, rootKeyCss, text);
    else fillFromLayer(key, rootKeyCss);
  }

  function rootKeySheet(doc: Document, state: DocumentLayerState): CSSStyleSheet | null {
    if (state.rootKey === undefined) {
      const view = doc.defaultView!;
      state.rootKey = isChromiumView(view) ? new view.CSSStyleSheet() : null;
      if (state.rootKey && (state.provider || state.unreadableProvider)) {
        const key = state.rootKey;
        onRootChange(doc, () => {
          if (state.rootKeyLive) return;
          state.rootKeyLive = true;
          fillRootKey(state, key);
          adopt(doc, key);
        });
      }
    }
    return state.rootKey;
  }

  function verifyDocument(doc: Document, state: DocumentLayerState, check: DocumentCheck): void {
    if (!doc.defaultView) return;
    const key = rootKeySheet(doc, state);
    const adoptKey = (): void => {
      if (key && state.rootKeyLive && check !== 'connect') {
        fillRootKey(state, key);
        adopt(doc, key);
      }
    };
    if (check === 'connect' && state.unreadableProvider && !stillTrusted(doc, state)) check = 'load';
    if (check !== 'connect') withoutLayer = new WeakMap();
    if (check === 'explicit') state.provider = undefined;
    if (state.provider && !providerApplies(doc, state.provider)) state.provider = undefined;
    if (!state.provider && check !== 'connect') state.provider = findProvider(doc, state.sheet);
    if (state.provider) {
      state.unreadableProvider = false;
      if (withdraw(doc, state.sheet) && DEV_DIAGNOSTICS && topSheet(state.provider).ownerNode) state.arrivedLate = true;
      adoptKey();
      return;
    }
    if (state.unreadableProvider) {
      if (check === 'connect' || trustsUnjudged(doc, state)) {
        adoptKey();
        return;
      }
      state.unreadableProvider = false;
    } else if (check !== 'connect' && (inlineSentinel(doc) || unjudged.some((sheet) => state.unjudged?.includes(sheet))) && withdraw(doc, state.sheet)) {
      // The sheet that carried the sentinel before applies again. The own copy hides whether it does so now.
      if (trustsUnjudged(doc, state)) {
        state.unreadableProvider = true;
        adoptKey();
        return;
      }
    }
    if (key) {
      state.rootKeyLive = true;
      fillRootKey(state, key);
    }
    adopt(doc, layerSheet(doc, state), ...(key ? [key] : []));
  }

  function verifyRoot(root: ShadowRoot, doc: Document, state: DocumentLayerState, refresh = false): void {
    let local = rootStates.get(root);
    if (!local) rootStates.set(root, (local = {}));
    askedMedia = false;
    if (refresh) withoutLayer = new WeakMap();
    if (refresh || (local.provider && !providerApplies(root, local.provider))) local.provider = undefined;
    if (!local.provider) local.provider = findProvider(root, state.rootSheet);
    if (askedMedia) (state.responsiveRoots ??= new Set()).add((local.root ??= new WeakRef(root)));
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
    const parent = node.parentElement;
    const slotRoot = parent && shadowRootOf(parent);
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
    const isDoc = root === doc;
    const local = isDoc ? state : rootStates.get(root as ShadowRoot);
    if (local?.provider && providerApplies(root, local.provider)) return true;
    if (isDoc && state.unreadableProvider) return true;
    const own = isDoc ? state.sheet : state.rootSheet;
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
