// Entry of the single-script-tag build (`dist/lyra-ui.loader.js`). Bundled by
// scripts/build.mjs; the imports below resolve against the workspace `dist` trees.
import { INDEPENDENT_WATCH, installAutoloaderIntegrations } from '../../lyra-ui/dist/internal/autoloader-integrations.js';
import { discover as discoverCore, start as startCore, stop as stopCore } from '../../lyra-ui/dist/autoloader.js';
import { tag } from '../../lyra-ui/dist/utilities/prefix.js';
import { loadLyraLocale } from '../../lyra-ui/dist/locale-loader.js';
import { getFlagResolverGeneration } from '../../lyra-ui/dist/components/media/flag/flag-url-resolver.js';

/** Entries unique to this distribution: the component, the optional peer it needs, and its module. */
const INTEGRATIONS = [
  ['gen-view', '@aceshooting/lyra-gen', () => import('../../lyra-gen/dist/gen-view.js')],
  ['gen-devtools', '@aceshooting/lyra-gen', () => import('../../lyra-gen/dist/devtools.js')],
  ['docx-editor', '@aceshooting/lyra-docs', () => import('../../lyra-docs/dist/docx/editor.js')],
  ['xlsx-editor', '@aceshooting/lyra-docs', () => import('../../lyra-docs/dist/xlsx/editor.js')],
  ['live-chat', '@aceshooting/lyra-live', () => import('../../lyra-live/dist/live-chat.js')],
  ['flag', '@aceshooting/lyra-flags', () => import('../../lyra-ui/dist/components/media/flag/flag-peer.js')],
];

const CLOAK = 'lr-cloak';
const DEFAULT_CLOAK_TIMEOUT_MS = 2000;

const LOADER_ATTRIBUTES = [
  'data-lyra-autoload', 'data-lyra-no-autoload', 'data-lyra-autoload-events', 'data-lyra-cloak-timeout', 'data-lyra-optional-peers',
];
const fileName = (url) => url.pathname.slice(url.pathname.lastIndexOf('/') + 1);

/** Marks the script tag that a page appends to a frame in order to scan it. */
const FRAME_SCAN = 'data-lyra-frame-scan';
/**
 * Ends the address of that script. The same file under another address is a module of its own, so a
 * normal script tag of the loader that the frame adds later still runs.
 */
const FRAME_SCAN_HASH = '#lyra-frame-scan';
/** Where each window keeps the functions of its own copy of this module. */
const WINDOW_API = Symbol.for('@aceshooting/lyra-cdn/loader');
const FRAME_POLL_MS = 50;
const FRAME_READY_MS = 5000;
const FRAME_LOAD_MS = 30_000;

/**
 * The loader's own `<script>`: the one marked `data-lyra-loader`, else the module script whose `src`
 * is this module's URL. A CDN may redirect an unpinned URL to a versioned one, so the module URL then
 * differs from the tag's `src`; a single module script of this origin that names the loader file or
 * carries a loader attribute is taken in that case. Where several tags match the URL, one that
 * configures the loader wins over a bare one.
 */
/** The script tag of this loader. Read its attributes, not `dataset`: a script of an XML document has none. */
function ownScript() {
  if (typeof document === 'undefined') return undefined;
  const marked = document.querySelector('script[data-lyra-loader]');
  if (marked) return marked;
  const moduleUrl = new URL(import.meta.url);
  const configured = (script) => LOADER_ATTRIBUTES.some((name) => script.hasAttribute(name));
  const exact = [];
  const redirected = [];
  for (const script of document.scripts) {
    if (script.type.trim().toLowerCase() !== 'module' || !script.src || script.hasAttribute(FRAME_SCAN)) continue;
    let url;
    try {
      url = new URL(script.src, document.baseURI);
    } catch {
      // A malformed src on an unrelated script is not ours.
      continue;
    }
    if (url.href === moduleUrl.href) exact.push(script);
    else if (url.origin === moduleUrl.origin && (fileName(url) === fileName(moduleUrl) || configured(script))) redirected.push(script);
  }
  if (exact.length > 0) return exact.find(configured) ?? exact[0];
  return redirected.length === 1 ? redirected[0] : undefined;
}

const pendingIntegrations = new Map();
const pendingFrames = new WeakMap();

const delay = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

/** True for the document of a frame or another window; a document without a window is scanned here. */
const inOtherWindow = (doc) => typeof window !== 'undefined' && Boolean(doc?.defaultView) && doc.defaultView !== window;

/** True once the frame was removed, or shows another document. */
const isGone = (doc) => doc.defaultView?.document !== doc;

/**
 * The result of `scan`, which runs in the window of `doc`, or undefined once that document goes away:
 * the promises of a removed frame may reject, stay pending or resolve to an outdated list.
 */
async function whilePresent(doc, scan) {
  let settled = false;
  const gone = (async () => {
    while (!settled && !isGone(doc)) await delay(FRAME_POLL_MS);
  })();
  try {
    const result = await Promise.race([scan(), gone]);
    return isGone(doc) ? undefined : result;
  } catch (error) {
    if (isGone(doc)) return undefined;
    throw error;
  } finally {
    settled = true;
  }
}

/**
 * The functions of the loader inside the window of `doc`. A browser may refuse an element whose class
 * comes from another window, so that window runs its own copy: the one it already has, or this same
 * script appended to it. Resolves to undefined when the document goes away meanwhile.
 */
function loaderOf(doc) {
  let pending = pendingFrames.get(doc);
  if (!pending) {
    pending = loadInto(doc).finally(() => pendingFrames.delete(doc));
    pendingFrames.set(doc, pending);
  }
  return pending;
}

async function loadInto(doc) {
  const api = () => doc.defaultView?.[WINDOW_API];
  // The frame may load the library itself; its own copy is used then.
  for (const end = Date.now() + FRAME_READY_MS; !isGone(doc) && !api() && doc.readyState !== 'complete' && Date.now() < end;) await delay(FRAME_POLL_MS);
  if (isGone(doc)) return undefined;
  if (api()) return api();

  const own = ownScript();
  const sameFile = Boolean(own?.src) && fileName(new URL(own.src, document.baseURI)) === fileName(new URL(import.meta.url));
  const src = sameFile ? new URL(own.src, document.baseURI).href : import.meta.url;
  const failure = (reason, cause) => new Error(`[lr-loader] Unable to load ${src} in the frame: ${reason}`, { cause });
  const sandbox = doc.defaultView.frameElement?.getAttribute('sandbox');
  if (typeof sandbox === 'string' && !/(?:^|\s)allow-scripts(?:\s|$)/i.test(sandbox)) throw failure('its sandbox attribute does not allow scripts.');

  let outcome;
  let refused = false;
  const onViolation = (event) => { refused ||= String(event.effectiveDirective || event.violatedDirective || '').startsWith('script-src'); };
  doc.addEventListener('securitypolicyviolation', onViolation);
  const script = doc.createElementNS('http://www.w3.org/1999/xhtml', 'script');
  try {
    script.addEventListener('load', () => { outcome = 'load'; });
    script.addEventListener('error', () => { outcome = 'error'; });
    script.setAttribute(FRAME_SCAN, '');
    script.type = 'module';
    if (own?.crossOrigin != null) script.crossOrigin = own.crossOrigin;
    if (own?.nonce) script.nonce = own.nonce;
    if (sameFile && own.integrity) script.integrity = own.integrity;
    try {
      script.src = src.replace(/#.*$/, '') + FRAME_SCAN_HASH;
    } catch (error) {
      throw failure('the frame does not accept the script address (Trusted Types).', error);
    }
    (doc.head ?? doc.documentElement ?? doc).append(script);
    // A document that goes away fires no event, so it is checked as well.
    for (const end = Date.now() + FRAME_LOAD_MS; !outcome && !isGone(doc) && Date.now() < end;) await delay(FRAME_POLL_MS);
    if (isGone(doc)) return undefined;
    if (api()) return api();
    // The report of a refused script may follow the error event.
    if (outcome === 'error' && !refused) await delay(FRAME_POLL_MS);
    if (refused) throw failure('its Content-Security-Policy refuses the script. Allow the address or the nonce of the page in script-src.');
    throw failure(outcome ? 'the file did not load or did not run.' : 'it did not answer in time.');
  } finally {
    script.remove();
    doc.removeEventListener('securitypolicyviolation', onViolation);
  }
}

/** The document a scan of `root` belongs to, which may be the one of a frame; the page's own without a root. */
function documentOf(root) {
  if (root?.nodeType === 9) return root;
  return root?.ownerDocument ?? (typeof document === 'undefined' ? undefined : document);
}

/**
 * Offers every companion and flag entry to the scans of `doc`. Each scan applies the peers it
 * names; one that names none follows the loader tag, so a narrow scan never strips a running one.
 */
function registerIntegrations(script = ownScript(), doc = documentOf()) {
  if (!doc) return;
  const peers = optionalPeers(script);
  installAutoloaderIntegrations(doc, new Map(INTEGRATIONS.map(([name, peer, load]) => {
    const tagName = tag(name);
    const discover = () => {
      if (name !== 'flag' && customElements.get(tagName)) return Promise.resolve();
      // The flag entry only installs the bundled artwork resolver; a resolver the page registered
      // first is kept.
      if (name === 'flag' && !pendingIntegrations.has(name) && getFlagResolverGeneration() > 0) return Promise.resolve();
      if (!pendingIntegrations.has(name)) {
        pendingIntegrations.set(name, load().then(() => {}).catch((error) => {
          pendingIntegrations.delete(name);
          console.error(`[lr-loader] Unable to load <${tagName}>.`, error);
        }));
      }
      return pendingIntegrations.get(name);
    };
    return [tagName, { peer, load: discover }];
  })), peers === 'all' ? 'all' : new Set(peers));
}

/**
 * Every optional peer is bundled, so every component is enabled by default. A page may still
 * narrow the set with `data-lyra-optional-peers="dompurify,marked"`; `none` disables them all. The
 * two keywords ignore case, and a value that names no peer keeps the default.
 */
function optionalPeers(script) {
  const value = script?.getAttribute('data-lyra-optional-peers')?.trim();
  const keyword = value?.toLowerCase();
  if (!keyword || keyword === 'all') return 'all';
  if (keyword === 'none') return [];
  const peers = value.split(',').map((peer) => peer.trim()).filter(Boolean);
  return peers.length > 0 ? peers : 'all';
}

function resolveScanOptions(script, options) {
  if (options?.optionalPeers !== undefined) return options;
  return { ...options, optionalPeers: optionalPeers(script) };
}

/**
 * Catalog tags to try for a document language, best first: the tag and its truncations (extensions
 * dropped), then the shipped regional and script forms of its likely script (`zh-Hant` and
 * `zh-Hant-TW` use `zh-TW`, `zh` uses `zh-CN`, `pt` uses `pt-BR`). A candidate written in another
 * script than the language's is skipped, so `sr-Latn-RS` never loads the Cyrillic `sr` catalog.
 */
function localeCandidates(lang) {
  let locale;
  try {
    locale = new Intl.Locale(lang.replaceAll('_', '-'));
  } catch {
    const base = lang.split(/[-_]/)[0];
    return base && base !== lang ? [lang, base] : [lang];
  }
  const likely = (tag) => {
    try {
      return new Intl.Locale(tag).maximize();
    } catch {
      return undefined;
    }
  };
  const target = locale.maximize();
  const tags = [];
  for (let parts = locale.baseName.split('-'); parts.length > 0; parts = parts.slice(0, -1)) tags.push(parts.join('-'));
  if (target.region) tags.push(`${target.language}-${target.region}`);
  if (target.script) {
    const scriptRegion = likely(`${target.language}-${target.script}`)?.region;
    if (scriptRegion) tags.push(`${target.language}-${scriptRegion}`);
    tags.push(`${target.language}-${target.script}`);
  }
  return [...new Set(tags)].filter((tag) => !target.script || likely(tag)?.script === target.script);
}

let localeWatch;

function stopLocale() {
  localeWatch?.stop();
  localeWatch = undefined;
}

async function loadCatalogOf(root, isCurrent = () => true) {
  // The root of an XML document has no `lang` property.
  const lang = (root?.lang ?? root?.getAttribute('lang') ?? '').trim();
  if (!lang) return;
  for (const tag of localeCandidates(lang)) {
    try {
      await loadLyraLocale(tag);
      return;
    } catch (error) {
      // A tag no catalog ships for is refused with a RangeError before any request; anything else
      // is a catalog that failed to load. Either way the next candidate is tried.
      if (!(error instanceof RangeError)) console.error(`[lr-loader] Unable to load the "${tag}" catalog.`, error);
    }
    if (!isCurrent()) return;
  }
}

/**
 * Loads the bundled catalog for the document's `lang`, now and whenever it changes: the first
 * shipped candidate from `localeCandidates()` (`fr-FR` uses `fr`). English and unshipped languages
 * keep the built-in English strings. A newer language, or `stop()`, ends an older load before its
 * next candidate.
 */
function observeLocale(doc) {
  const root = doc?.documentElement;
  if (!root) return { loaded: Promise.resolve(), stop() {} };
  let generation = 0;
  const load = () => {
    const current = ++generation;
    return loadCatalogOf(root, () => current === generation);
  };
  const observer = new MutationObserver(() => void load());
  observer.observe(root, { attributes: true, attributeFilter: ['lang'] });
  return {
    loaded: load(),
    stop() {
      generation++;
      observer.disconnect();
    },
  };
}

/** Follows the language of `doc` until `stop()`, or until another call replaces it. */
function watchDocumentLocale(doc = documentOf()) {
  stopLocale();
  localeWatch = observeLocale(doc);
  return localeWatch.loaded;
}

function cloakTimeout(script) {
  const raw = script?.getAttribute('data-lyra-cloak-timeout')?.trim();
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_CLOAK_TIMEOUT_MS;
}

function uncloak() {
  for (const element of document.querySelectorAll(`.${CLOAK}, [${CLOAK}]`)) {
    element.classList.remove(CLOAK);
    element.removeAttribute(CLOAK);
  }
}

let cloakTimer;
let runGeneration = 0;

function cancelPendingRun() {
  runGeneration++;
  if (typeof document !== 'undefined') document.removeEventListener('DOMContentLoaded', run);
  clearTimeout(cloakTimer);
  cloakTimer = undefined;
}

function run() {
  const script = ownScript();
  // Opt out with `data-lyra-autoload="false"` (or `data-lyra-no-autoload`) and drive
  // `start()`/`discover()` yourself from the module's exports.
  if (script?.getAttribute('data-lyra-autoload') === 'false' || script?.hasAttribute('data-lyra-no-autoload')) return;
  cancelPendingRun();
  const generation = runGeneration;
  registerIntegrations(script);
  const locale = watchDocumentLocale();
  const core = startCore(document, {
    optionalPeers: optionalPeers(script),
    events: script?.hasAttribute('data-lyra-autoload-events') === true,
  }).catch((error) => {
    console.error('[lr-loader] Unable to load a discovered component.', error);
  });
  const finished = Promise.all([core, locale]);
  // Reveal cloaked content once the first scan settles, or after a short cap (`data-lyra-cloak-timeout`, default 2000 ms) so a slow chunk
  // cannot hold the page hidden.
  const cap = new Promise((resolve) => { cloakTimer = setTimeout(resolve, cloakTimeout(script)); });
  void Promise.race([finished, cap]).then(() => {
    if (generation !== runGeneration) return;
    clearTimeout(cloakTimer);
    cloakTimer = undefined;
    uncloak();
  });
}

// A copy that a page loaded into this frame only for its scans does not start by itself.
const frameScanOnly = typeof document !== 'undefined' && document.querySelector(`script[${FRAME_SCAN}]`) !== null && !ownScript();
if (typeof document !== 'undefined' && !frameScanOnly) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}

// The companion and flag entries apply to a manual scan too, also one that runs before the document is ready.

/** The watch that `start()` of this window runs inside a frame. */
let watchedFrame;

/**
 * Watches `root` for another window, beside any watch that this window runs itself: each one has its
 * own options and ends alone.
 */
function watchForParent(root, options) {
  const doc = documentOf(root);
  const controller = new AbortController();
  registerIntegrations(ownScript(), doc);
  const locale = observeLocale(doc);
  const stopWatch = () => {
    controller.abort();
    locale.stop();
  };
  const found = Promise.all([startCore(root, { ...options, [INDEPENDENT_WATCH]: controller.signal }), locale.loaded]).then(
    ([discovered]) => discovered,
    (error) => {
      stopWatch();
      throw error;
    },
  );
  return { found, stop: stopWatch };
}

/**
 * Scans `root` and keeps watching it, including the document's `lang` attribute. The document of a
 * same-origin frame is scanned by a copy of this module inside that frame.
 */
export async function start(root, options) {
  stop();
  const script = ownScript();
  const doc = documentOf(root);
  const scan = resolveScanOptions(script, options);
  if (inOtherWindow(doc)) {
    const generation = runGeneration;
    const frame = await loaderOf(doc);
    if (!frame || generation !== runGeneration) return [];
    const watching = frame.watch(root, scan);
    watchedFrame = watching;
    const discovered = await whilePresent(doc, () => watching.found);
    if (!discovered) {
      watching.stop();
      if (watchedFrame === watching) watchedFrame = undefined;
    }
    return [...(discovered ?? [])];
  }
  registerIntegrations(script, doc);
  const [discovered] = await Promise.all([startCore(root, scan), watchDocumentLocale(doc)]);
  return discovered;
}

/**
 * Scans `root` once, as `discover` of `@aceshooting/lyra-ui/autoloader.js` does. The document of a
 * same-origin frame is scanned by a copy of this module inside that frame.
 */
export async function discover(root, options) {
  const script = ownScript();
  const doc = documentOf(root);
  const scan = resolveScanOptions(script, options);
  if (inOtherWindow(doc)) {
    const frame = await loaderOf(doc);
    if (!frame) return [];
    const results = await whilePresent(doc, () => Promise.all([frame.discover(root, scan), frame.loadCatalog()]));
    return [...(results?.[0] ?? [])];
  }
  registerIntegrations(script, doc);
  return discoverCore(root, scan);
}

/** Stops watching the document, its language included, and drops pending discovery work. */
export function stop() {
  cancelPendingRun();
  stopLocale();
  stopCore();
  const frame = watchedFrame;
  watchedFrame = undefined;
  frame?.stop();
}

if (typeof window !== 'undefined') window[WINDOW_API] ??= { discover, watch: watchForParent, loadCatalog: () => loadCatalogOf(document.documentElement) };

export { loadLyraLocale };
