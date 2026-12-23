import {
  DOCUMENT_TOKEN_LAYER_ID,
  DOCUMENT_TOKEN_SCOPE_SELECTOR,
  DOCUMENT_TOKEN_SENTINEL,
} from './document-tokens.generated.js';
import { isRegisteredLyraElement } from './prefix.js';
import { isShadowRootNode } from './dom-guards.js';

/**
 * Delivery of the document token layer (RFC 0002). The shared --lr-* outputs are declared once per
 * tree scope that needs them instead of on every component host.
 *
 * **Providers.** A tree scope (a document or an application shadow root) gets the layer from one
 * provider: a static stylesheet that carries it (`theme.css` or `tokens-root.css`, linked or
 * imported, or a `<link>` inside a declarative shadow root), another Lyra copy's adopted sheet with
 * the same content hash, or this copy's own constructed sheet. A provider is identified by its sheet
 * object, found by reading each stylesheet for the `@layer lr-theme` block that declares the
 * layer's sentinel (the tail first, where the generated `tokens-root.css` puts it; anywhere else,
 * for the built `theme.css`, whose minifier merges same-named layer blocks, and for a bundler that
 * inlined the import mid-file), and re-validated cheaply (still adopted, or owner
 * node still connected, enabled, owning that sheet object, and its media matching) instead of being
 * assumed present for the life of the page. When the provider disappears, the constructed copy is adopted;
 * when a static provider turns up after the constructed copy went in (a stylesheet that loaded
 * late), the constructed copy is withdrawn. Only this copy's own sheet is ever removed.
 *
 * **When.** At registration (`primeLyraTokens()`, from `customElements.define()`); on every Lyra
 * connect, synchronously and before the first update, at most once per tree scope per microtask
 * checkpoint; once after the document's `load` event, to find a static provider that was still
 * loading; and through the public `adoptLyraTokens()`, which always looks again.
 *
 * **Application shadow roots** receive the layer on demand, as an unlayered copy whose selectors
 * have zero specificity (`:where()`): cascade layers repeated in hundreds of shadow roots made every
 * root's style resolution markedly slower in Chromium, and with zero specificity the application's
 * own rules in that root still win, as they did over the layered copy. They receive it when a connecting Lyra element is a
 * scope or sits below one in that root, unless the root holds its own static provider. "Below"
 * follows the flat tree: an element slotted into an application component is below the scopes
 * around that slot, so its assigned slot's tree is checked too (once more after the next microtask
 * when the host has not rendered its slots yet, as Lit components do). Library components' own
 * roots never receive it: none of their templates contains a scope.
 *
 * **Layer text.** This module carries the layer's identity, not its text. The text
 * (`document-token-css.generated.ts`, byte-identical to `tokens-root.css`'s body) is imported
 * dynamically the first time this copy constructs a sheet, so a page whose stylesheet provides the
 * layer never downloads it. The constructed sheet is created and adopted synchronously as before,
 * empty, and filled when the text arrives; `LyraElement` holds its first update until then, so a
 * component never paints without its tokens. Once loaded, sheets are filled synchronously.
 *
 * **Several copies of Lyra.** A copy whose layer has the same content hash reuses whichever provider
 * is present. A copy with a different layer adopts its own sheet, which comes later and wins where
 * values differ (the development build warns). The shared adopter that `applyLyraStyleScope()`
 * calls belongs to the copy whose layer was adopted last, for the same reason.
 */

interface ScopeState {
  /** A provider other than this copy's constructed sheet, while it is known to apply. */
  provider?: CSSStyleSheet;
}

interface DocumentLayerState extends ScopeState {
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
}

const documentStates = new WeakMap<Document, DocumentLayerState>();
const rootStates = new WeakMap<ShadowRoot, ScopeState>();
/** Tree scopes already verified since the last microtask checkpoint. */
const verifiedSinceCheckpoint = new WeakSet<Document | ShadowRoot>();
/**
 * Whether a sheet carries this layer; explicit adoption refreshes in-place CSSOM edits.
 * `'tail'`: only the tail was read, and it does not carry the layer.
 */
const carrierCache = new WeakMap<CSSStyleSheet, boolean | 'tail'>();
const libraryRoots = new WeakMap<ShadowRoot, boolean>();
const LAYER_NAME = 'lr-theme';
/** Slot hops followed from one connecting element (nested slot forwarding). */
const MAX_SLOT_HOPS = 8;
const mediaLists = new WeakMap<Window, Map<string, MediaQueryList>>();
/**
 * `var()` references to the live theme inputs and mode/preference/motion switches the document
 * layer reads (see {@link rootKeySheet}). Excludes static `--lr-theme-size-*`, specialist
 * `--lr-theme-terminal-*`/`--lr-theme-graph-*`, and private theme-resolver intermediates so
 * `--_lr-root-inputs` stays compact and avoids hashing hundreds of private slots per toggle.
 */
const INPUT_REFERENCE = /var\((--lr-theme-(?!size-|terminal-|graph-)[\w-]+|--_lr-(?:dark-on|light-on|subtle-mix|preference-[\w-]+|motion-[\w-]+))/g;

/** The layer text, once its module has loaded. */
let layerCss: string | undefined;
/** The pending load of the layer text; cleared when it fails, so the next connect asks again. */
let layerCssLoad: Promise<void> | undefined;
/** Constructed sheets waiting for the layer text, each with the text it derives from it. */
const unfilled: [CSSStyleSheet, (css: string) => string][] = [];

function fill(sheet: CSSStyleSheet, derive: (css: string) => string, css: string): void {
  try {
    sheet.replaceSync(derive(css));
  } catch {
    // A sheet whose document lost its browsing context cannot be filled; it no longer applies.
  }
}

function requestLayerCss(): void {
  layerCssLoad ??= import('./document-token-css.generated.js').then((module) => {
    layerCss = module.DOCUMENT_TOKEN_CSS;
    for (const [sheet, derive] of unfilled.splice(0)) fill(sheet, derive, layerCss);
  }, () => {
    layerCssLoad = undefined;
  });
}

/** Fills one of this copy's sheets with text derived from the layer, now or once it has loaded. */
function fillFromLayer(sheet: CSSStyleSheet, derive: (css: string) => string): void {
  if (layerCss !== undefined) {
    fill(sheet, derive, layerCss);
    return;
  }
  unfilled.push([sheet, derive]);
  requestLayerCss();
}

/**
 * Settles once the layer text has loaded (or failed to), while one of this copy's adopted sheets
 * waits for it; `undefined` otherwise, which is always the case beside a static provider.
 *
 * @internal Awaited by `LyraElement` before its first update.
 */
export function lyraTokenLayerPending(): Promise<void> | undefined {
  return layerCss === undefined ? layerCssLoad : undefined;
}

function onceSinceCheckpoint(scope: Document | ShadowRoot): boolean {
  if (verifiedSinceCheckpoint.has(scope)) return false;
  verifiedSinceCheckpoint.add(scope);
  // A batch insert connects every element before the next checkpoint; reading the style sheet lists
  // (observable arrays in WebKit) for each of them would be wasted work.
  queueMicrotask(() => verifiedSinceCheckpoint.delete(scope));
  return true;
}

/** True when a style rule declares this layer's sentinel (a property lookup, no serialization). */
function styleDeclaresSentinel(rule: CSSRule | undefined): boolean {
  const style = (rule as CSSStyleRule | undefined)?.style;
  return !!style && style.getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() === DOCUMENT_TOKEN_LAYER_ID;
}

/**
 * True when a rule declares this layer's sentinel. The generated layer puts it first in its last
 * `@layer` block; `anywhere` also reads every other rule of the block, because a minifier that
 * merges same-named layer blocks (the built `theme.css`) moves it to the middle of one block.
 */
function declaresSentinel(rule: CSSRule, anywhere = false): boolean {
  const nested = (rule as CSSGroupingRule).cssRules;
  if (!nested) return styleDeclaresSentinel(rule);
  const count = anywhere ? nested.length : Math.min(1, nested.length);
  for (let index = 0; index < count; index++) if (styleDeclaresSentinel(nested[index])) return true;
  return false;
}

/**
 * True when an `@layer lr-theme` block in `rules` declares this layer's sentinel. Layer blocks are
 * searched at any position and inside other layer blocks (`@import … layer(vendor)` inlined by a
 * bundler nests it), never inside conditional rules.
 */
function containsLayerBlock(rules: CSSRuleList, depth: number): boolean {
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index] as CSSLayerBlockRule;
    // A layer block has no legacy type constant (0); keyframes (7) also have a name and rules.
    if (rule.type !== 0 || typeof rule.name !== 'string' || !rule.cssRules) continue;
    if (rule.name === LAYER_NAME ? declaresSentinel(rule, true) : depth < 2 && containsLayerBlock(rule.cssRules, depth + 1)) return true;
  }
  return false;
}

/**
 * The sheet providing this layer, including active imports. Unreadable sheets do not. The tail
 * is read first (`theme.css`, `tokens-root.css`); `thorough` also reads every other top-level rule,
 * for a stylesheet that inlined one of them mid-file (Vite, Sass, postcss-import).
 */
function layerProvider(sheet: CSSStyleSheet, view: Window, thorough: boolean, depth = 0, refresh = false): CSSStyleSheet | undefined {
  if (refresh) carrierCache.delete(sheet);
  if (sheet.disabled) return undefined;
  const known = carrierCache.get(sheet);
  if (known === true || known === false || (known === 'tail' && !thorough)) return known === true ? sheet : undefined;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return undefined; // cross-origin, or still loading: not cached, so a later look can succeed
  }
  let found = false;
  if (known !== 'tail') {
    // The layer is the tail of theme.css and tokens-root.css: its sentinel opens the last @layer block.
    for (let index = rules.length - 1; !found && index >= Math.max(0, rules.length - 3); index--) {
      found = declaresSentinel(rules[index]!);
    }
  }
  let hasImports = false;
  for (let index = 0; !found && depth < 3 && index < rules.length; index++) {
    const rule = rules[index] as CSSImportRule;
    if (rule.type === 0 && 'nameList' in rule) continue; // layer-order statements may precede imports
    if (rule.type !== 3) break;
    hasImports = true;
    if (rule.styleSheet && importApplies(rule, view)) {
      const imported = layerProvider(rule.styleSheet, view, thorough, depth + 1, refresh);
      if (imported) return imported;
    }
  }
  if (!found && thorough) found = containsLayerBlock(rules, 0);
  // Import media can change without replacing either sheet, so never cache their applicability.
  if (found || !hasImports) carrierCache.set(sheet, found ? true : thorough ? false : 'tail');
  return found ? sheet : undefined;
}

/** The outermost sheet of an imported one: the one an owner node or an adopted list holds. */
function topSheet(sheet: CSSStyleSheet): CSSStyleSheet {
  let current = sheet;
  while (current.parentStyleSheet) current = current.parentStyleSheet;
  return current;
}

/** Whether a media query list matches now, through one live `MediaQueryList` per window and text. */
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
  // The rule's own realm answers; a realm without CSS.supports cannot rule the import out.
  const css = (view as Window & typeof globalThis).CSS;
  return typeof css?.supports !== 'function' || css.supports(`(${rule.supportsText})`);
}

/**
 * A static sheet applies: enabled, its owner connected and still owning this sheet object (CSS hot
 * replacement gives a `<style>` a new one), and its media matching now (`print`, or a
 * `(prefers-color-scheme: dark)` link in light mode, does not).
 */
function staticSheetApplies(sheet: CSSStyleSheet): boolean {
  if (sheet.disabled) return false;
  const owner = sheet.ownerNode as (Node & { readonly sheet?: StyleSheet | null }) | null;
  if (!owner || !owner.isConnected) return false;
  if ('sheet' in owner && owner.sheet !== sheet) return false;
  return mediaApplies(sheet.media.mediaText, owner.ownerDocument?.defaultView);
}

function providerApplies(scope: Document | ShadowRoot, provider: CSSStyleSheet): boolean {
  // A document that lost its browsing context (a removed iframe's) applies no stylesheet.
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

/** Finds a provider of this layer in a tree scope, other than `own`. Reads no computed style. */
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

/** The sentinel value the document root resolves (one computed-style read). */
function resolvedSentinel(doc: Document): string {
  try {
    return doc.documentElement ? doc.defaultView!.getComputedStyle(doc.documentElement).getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() : '';
  } catch {
    return '';
  }
}

function layerState(doc: Document): DocumentLayerState | undefined {
  // A document without a browsing context (a template's, one made by DOMParser, or a removed
  // iframe's) cannot construct stylesheets. It is skipped, and checked again when the element
  // connects to a real document; a known state is kept for the document regaining one.
  const view = doc.defaultView;
  if (!view) return undefined;
  const known = documentStates.get(doc);
  if (known) return known;
  if (typeof view.CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in doc)) return undefined;
  const state: DocumentLayerState = { unreadableProvider: false, arrivedLate: false };
  state.provider = findProvider(doc, undefined, false);
  if (!state.provider) {
    // One computed-style read per document, before anything is adopted: a static copy that is not
    // the tail of its stylesheet, a provider whose rules cannot be read (a cross-origin stylesheet),
    // or a different layer from another release. Every rule is read only when a copy applies.
    const found = resolvedSentinel(doc);
    if (found === DOCUMENT_TOKEN_LAYER_ID) {
      state.provider = findProvider(doc, undefined, true);
      state.unreadableProvider = !state.provider;
    } else if (found) state.foreignLayer = found;
  }
  documentStates.set(doc, state);
  if (doc.readyState !== 'complete') {
    // A stylesheet that was still loading (async CSS, a module script that did not wait for it,
    // CSS injected by a bundler, possibly inlined mid-file) is looked for once more, in every rule,
    // when the document has loaded.
    view.addEventListener('load', () => verifyDocument(doc, state, 'load'), { once: true });
  }
  return state;
}

function layerSheet(doc: Document, state: DocumentLayerState): CSSStyleSheet {
  if (!state.sheet) {
    // Constructed through the document's own realm: a sheet made in another document cannot be
    // adopted, and an element moved into an iframe has to get the iframe's own copy.
    const sheet = new doc.defaultView!.CSSStyleSheet();
    fillFromLayer(sheet, (css) => css);
    carrierCache.set(sheet, true);
    state.sheet = sheet;
  }
  return state.sheet;
}

/**
 * The layer for application shadow roots: the same declarations without cascade layers, without the
 * `:root` selectors that never match there, every selector list wrapped in `:where()`, and the
 * sentinel last (so another copy's tail look recognises it). Derived once per document from the
 * generated text, whose shape the generator fixes (`@layer` statement, blocks, one rule per line).
 */
function shadowRootLayerCss(css: string): string {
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
  if (!add.length) return;
  const sheets = root.adoptedStyleSheets;
  if (add.length === 1) {
    const sheet = add[0]!;
    if (!sheets.includes(sheet)) root.adoptedStyleSheets = [...sheets, sheet];
    return;
  }
  const missing = add.filter((sheet) => !sheets.includes(sheet));
  // Appended, never replacing: the array belongs to the application.
  if (missing.length) root.adoptedStyleSheets = [...sheets, ...missing];
}

/** Removes this copy's own sheet from a tree scope; never touches an application sheet. */
function withdraw(root: Document | ShadowRoot, sheet: CSSStyleSheet | undefined): boolean {
  if (!sheet) return false;
  const sheets = root.adoptedStyleSheets;
  if (!sheets.includes(sheet)) return false;
  root.adoptedStyleSheets = sheets.filter((entry) => entry !== sheet);
  return true;
}

/**
 * Chromium only: a private custom property on the root whose value concatenates every input and
 * switch the layer reads (`--lr-theme-*`, `--_lr-*`; `0` for one that is not set). Blink compares an element's custom
 * properties by hash first and walks them only when the hashes match. Its property tree keeps the
 * value a slot held before the slot was split, and the root's tree is built from scratch, so a
 * root re-derivation leaves values behind that differ between two equal states. Every element then
 * compares unequal after the full walk and is restyled anyway; this key makes the hashes differ,
 * so the comparison fails at once. WebKit and Firefox compare by value and stop at a scope whose
 * values are unchanged, which this key would defeat, so they never receive it. Engines are told
 * apart by the Chromium brand of `navigator.userAgentData` (no brand: no key).
 *
 * Adopting the key restyles every element once, which is cheap while the document is small but not
 * when the first look comes late (a lazily loaded route on a large page that links `theme.css`).
 * So beside a static provider it waits for the root to change: the first attribute change on the
 * document element (an inline input, a mode or look attribute, a class). A mutation observer runs
 * before the next rendering, so the key goes in with that change. A system color-scheme change
 * re-derives the root too, but is not watched (a media listener per document would be observable
 * to the application); it costs only the comparison the key would have saved.
 * It goes in at once with this copy's layer sheet, which restyles every element anyway.
 *
 * Its text is derived when it first goes in: from the static provider's own rules beside one (so the
 * layer text is never downloaded for it), otherwise from the layer text.
 */
function rootKeySheet(doc: Document, state: DocumentLayerState): CSSStyleSheet | null {
  if (state.rootKey === undefined) {
    const view = doc.defaultView!;
    const brands = (view.navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } }).userAgentData?.brands;
    state.rootKey = null;
    if (brands?.some((entry) => entry.brand === 'Chromium')) {
      state.rootKey = new view.CSSStyleSheet();
      const sheet = state.rootKey;
      // Without an existing provider the key is adopted immediately with the layer below.
      if (state.provider || state.unreadableProvider) awaitRootChange(doc, state, sheet);
    }
  }
  return state.rootKey;
}

/** The key's text: every input referenced in `text`, concatenated. */
function rootKeyCss(text: string): string {
  const names = new Set(Array.from(text.matchAll(INPUT_REFERENCE), (match) => match[1]));
  return `:root{--_lr-root-inputs:${Array.from(names, (name) => `var(${name},0)`).join('')}}`;
}

/** The serialized rules of a sheet and its imports, skipping preset/base layers that only carry intermediates. */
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

const filledKeys = new WeakSet<CSSStyleSheet>();

/** Gives the key its text once, from the readable provider or else from the layer text. */
function fillRootKey(state: DocumentLayerState, key: CSSStyleSheet): void {
  if (filledKeys.has(key)) return;
  filledKeys.add(key);
  const text = state.provider && sheetText(state.provider);
  if (text) fill(key, rootKeyCss, text);
  else fillFromLayer(key, rootKeyCss);
}

/** Adopts the key at the first change that re-derives the root (see {@link rootKeySheet}). */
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

/**
 * Why the document is verified: a connect or registration (`'connect'`), the one look after the
 * document's `load` event (`'load'`), or `adoptLyraTokens(document)` (`'explicit'`).
 */
type DocumentCheck = 'connect' | 'load' | 'explicit';

/**
 * Leaves the document with exactly one provider of this layer. The `load` check and explicit
 * adoption also look, in every rule, for a provider that appeared since the last look.
 */
function verifyDocument(doc: Document, state: DocumentLayerState, check: DocumentCheck): void {
  if (!doc.defaultView) return;
  // The key goes in with the layer copy, and once live on the load and explicit checks too: a
  // connect that finds the static provider reads the adopted list no further.
  const key = rootKeySheet(doc, state);
  const keyNow = key && state.rootKeyLive && check !== 'connect' ? [key] : [];
  if (check === 'explicit') state.provider = undefined;
  if (state.provider && !providerApplies(doc, state.provider)) state.provider = undefined;
  if (!state.provider && check !== 'connect') state.provider = findProvider(doc, state.sheet, true, check === 'explicit');
  if (state.provider) {
    state.unreadableProvider = false;
    // Only a static stylesheet that applied late is worth a warning; an application that adopts
    // theme.css as a constructed sheet after registering Lyra chose that order.
    if (withdraw(doc, state.sheet) && topSheet(state.provider).ownerNode) state.arrivedLate = true;
    if (keyNow.length) {
      fillRootKey(state, key!);
      adopt(doc, ...keyNow);
    }
    return;
  }
  if (state.unreadableProvider) {
    // A provider that cannot be read cannot be validated cheaply. It is trusted on every implicit
    // check: a shadow root that needed this copy's sheet says nothing about the document's provider.
    // Explicit adoption re-reads the sentinel (this copy's sheet is not in the document meanwhile).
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
  if (refresh || local.provider && !providerApplies(root, local.provider)) local.provider = undefined;
  // A declarative root's own <link> may finish loading after the first connect, so look each time;
  // the carrier cache keeps that to reading list lengths.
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

/**
 * Adopts the layer where `element` needs it: its document always, and each enclosing application
 * shadow root in which `element`, or the host it belongs to, is a theme scope or sits below one.
 *
 * @internal Called by `LyraElement` on connect and when one of its own scope attributes changes.
 */
export function ensureLyraTokens(element: Element): void {
  if (!adopterShared) shareAdopter();
  // A load that failed (a missing chunk) is retried while a sheet still waits for the text.
  if (unfilled.length) requestLayerCss();
  const doc = element.ownerDocument;
  const state = layerState(doc);
  if (!state) return;
  if (onceSinceCheckpoint(doc)) verifyDocument(doc, state, 'connect');
  ensureAlongTrees(element, doc, state, 0);
}

/**
 * Walks from `start` through each enclosing tree (node tree, then the host), verifying every
 * application shadow root in which the walked node is or sits below a scope. At each step the
 * node's assigned slot is followed as well, since inheritance takes the flat tree.
 */
function ensureAlongTrees(start: Element, doc: Document, state: DocumentLayerState, hops: number): void {
  let node: Element = start;
  for (;;) {
    const root = node.getRootNode();
    const shadow = isShadowRootNode(root);
    if (shadow && isLibraryRoot(root)) return;
    followAssignedSlot(node, doc, state, hops);
    if (!shadow) return;
    if (!verifiedSinceCheckpoint.has(root) && node.closest(DOCUMENT_TOKEN_SCOPE_SELECTOR)) {
      onceSinceCheckpoint(root);
      verifyRoot(root, doc, state);
    }
    node = root.host;
  }
}

/**
 * Continues the walk from the slot `node` is assigned to, when its parent is an application
 * component with an open shadow root. A slot inside a library component leads only to library
 * roots, which never receive the layer, so the common slotted case costs two property reads. A host
 * that renders its slots after connecting (Lit renders in a microtask) is looked at once more after
 * the next microtask; a slot that appears later still needs `adoptLyraTokens(root)`.
 */
function followAssignedSlot(node: Element, doc: Document, state: DocumentLayerState, hops: number): void {
  const slotRoot = node.parentElement?.shadowRoot;
  if (!slotRoot || hops >= MAX_SLOT_HOPS || isLibraryRoot(slotRoot)) return;
  const slot = node.assignedSlot;
  if (slot) {
    ensureAlongTrees(slot, doc, state, hops + 1);
    return;
  }
  queueMicrotask(() => {
    const late = node.isConnected && node.ownerDocument === doc && doc.defaultView ? node.assignedSlot : null;
    if (late) ensureAlongTrees(late, doc, state, hops + 1);
  });
}

let primed = false;

/**
 * Adopts the layer into the global document when the first Lyra class is registered, unless a
 * static provider already carries it. Registration often happens while an application's document
 * is still small (before a client-rendered app renders). A deferred module on a large
 * server-rendered page, or a lazily loaded route, registers later and then pays a one-off
 * whole-document invalidation unless the page links `theme.css` or `tokens-root.css`. Does nothing
 * without a browsing context (server rendering).
 *
 * @internal Called by `LyraElement.observedAttributes`, which `customElements.define()` reads.
 */
export function primeLyraTokens(): void {
  if (primed || typeof document === 'undefined') return;
  primed = true;
  const doc = document;
  const state = layerState(doc);
  if (state && onceSinceCheckpoint(doc)) verifyDocument(doc, state, 'connect');
}

const ADOPTER_KEY = Symbol.for('@aceshooting/lyra-ui.adopt-lyra-tokens.v1');
let adopterShared = false;
type SharedAdopter = ((root: Document | ShadowRoot) => void) & { readonly layerId?: string };

/**
 * Publishes `adoptLyraTokens` on a shared symbol, on the first connect rather than at import, so
 * `applyLyraStyleScope()` (theme.js, which imports nothing) can adopt the layer into the shadow root
 * of an element it turns into a scope. Ownership policy: a copy with the same layer leaves the
 * published adopter alone (it adopts the same text); a copy with a different layer replaces it,
 * because its own sheet is adopted later and is the one that wins.
 */
function shareAdopter(): void {
  if (adopterShared) return;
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

function documentOf(root: Document | ShadowRoot): Document {
  return root.nodeType === 9 ? (root as Document) : (root as ShadowRoot).ownerDocument;
}

/** True when the layer applies at `root`'s own scope (adopted there, or provided statically). */
export function hasLyraTokens(root: Document | ShadowRoot): boolean {
  const doc = documentOf(root);
  const state = documentStates.get(doc);
  if (!state) return false;
  const local = root === doc ? state : rootStates.get(root as ShadowRoot);
  if (local?.provider && providerApplies(root, local.provider)) return true;
  if (root === doc && state.unreadableProvider) return true;
  const own = root === doc ? state.sheet : state.rootSheet;
  return !!own && root.adoptedStyleSheets.includes(own);
}

/**
 * Adopts the document token layer into `root`, or confirms that a stylesheet already provides it
 * there. Idempotent, and it always looks again, so it also repairs a root whose provider was
 * removed and withdraws this copy's sheet where a static provider arrived later. Needed for a
 * shadow root whose theme scopes appear after its Lyra elements connected, a root that has scopes
 * but no Lyra element yet, or a document (an iframe) that holds application elements only. Does
 * nothing during server rendering.
 */
export function adoptLyraTokens(root: Document | ShadowRoot): void {
  if (typeof document === 'undefined' || !root) return;
  if (unfilled.length) requestLayerCss();
  const doc = documentOf(root);
  const state = layerState(doc);
  if (!state) return;
  if (root === doc) verifyDocument(doc, state, 'explicit');
  else if (isShadowRootNode(root)) verifyRoot(root, doc, state, true);
}

/**
 * The sentinel of a different token layer found in `doc` before this copy adopted its own, if any.
 *
 * @internal Read by the development diagnostic.
 */
export function foreignLyraTokenLayer(doc: Document): string | undefined {
  return documentStates.get(doc)?.foreignLayer;
}

/**
 * True when a static provider of the layer appeared after this copy had adopted its own (which was
 * then withdrawn): the page should load `theme.css` before Lyra registers.
 *
 * @internal Read by the development diagnostic.
 */
export function lyraTokenLayerArrivedLate(doc: Document): boolean {
  return documentStates.get(doc)?.arrivedLate ?? false;
}
