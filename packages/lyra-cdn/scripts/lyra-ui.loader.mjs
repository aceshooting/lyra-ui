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
const FRAME_PROBE_POLLS = 10;
const FRAME_ERROR_MS = 1000;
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

let integrationEntries;
const pendingIntegrations = new Map();
const pendingFrames = new WeakMap();

const delay = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

/** True for the document of a frame or another window; a document without a window is scanned here. */
const inOtherWindow = (doc) => typeof window !== 'undefined' && Boolean(doc?.defaultView) && doc.defaultView !== window;

/** The loader functions of the window of `doc`, which may show a page of another origin meanwhile. */
function apiOf(doc) {
  try {
    return doc.defaultView?.[WINDOW_API];
  } catch {
    return undefined;
  }
}

/** True once the frame was removed, or shows another document. */
function isGone(doc) {
  try {
    return doc.defaultView?.document !== doc;
  } catch {
    // Firefox keeps the window, which now belongs to another origin.
    return true;
  }
}

/**
 * After a failed load: true when `doc` goes away now. A frame that starts to navigate cancels its
 * loads a moment before it shows the next page. Ends early once `isKnown()`.
 */
async function leaves(doc, isKnown = () => false) {
  for (const end = Date.now() + FRAME_ERROR_MS; !isKnown() && !isGone(doc) && Date.now() < end;) await delay(FRAME_POLL_MS);
  return isGone(doc);
}

/**
 * The result of `scan` in the window of `doc`, or undefined when the document goes away or the
 * caller stops its watch. A frame's pending imports can outlive either event.
 */
async function whilePresent(doc, scan, isCancelled = () => false) {
  let settled = false;
  const finished = (async () => {
    while (!settled && !isCancelled() && !isGone(doc)) await delay(FRAME_POLL_MS);
  })();
  try {
    const result = await Promise.race([scan(), finished]);
    return isCancelled() || isGone(doc) ? undefined : result;
  } catch (error) {
    if (await leaves(doc, isCancelled) || isCancelled()) return undefined;
    throw error;
  } finally {
    settled = true;
  }
}

/**
 * The functions of the loader inside the window of `doc`. A browser may refuse an element whose class
 * comes from another window, so that window runs its own copy: the one it already has, or this same
 * script appended to it. Resolves to undefined when the document goes away meanwhile, or when every
 * caller has given up before the script is added.
 */
function loaderOf(doc, isCancelled = () => false) {
  let pending = pendingFrames.get(doc);
  if (!pending) {
    const callers = [];
    pending = { callers, loaded: loadInto(doc, () => callers.every((cancelled) => cancelled())).finally(() => pendingFrames.delete(doc)) };
    pendingFrames.set(doc, pending);
  }
  pending.callers.push(isCancelled);
  return pending.loaded;
}

/** The address, integrity and nonce to load this same file with, taken from the loader's own tag. */
function ownSource() {
  const own = ownScript();
  let url;
  try {
    url = own?.src ? new URL(own.src, document.baseURI) : undefined;
  } catch {
    // A tag marked as the loader's may still have a malformed address.
  }
  const sameFile = url !== undefined && fileName(url) === fileName(new URL(import.meta.url));
  return { own, src: sameFile ? url.href : import.meta.url, integrity: sameFile ? own.integrity : '' };
}

/**
 * Which scripts `doc` runs: 'module', 'classic' (WebKit runs no module script in a document that is
 * not HTML) or 'none' (a sandbox). A script with an empty address loads nothing, and fires `error`
 * exactly where scripts of its kind run.
 */
async function scriptSupport(doc, append) {
  let modules = false;
  let classic = false;
  const probes = [
    append((script) => { script.type = 'module'; script.src = ''; }, () => { modules = true; }),
    append((script) => { script.src = ''; }, () => { classic = true; }),
  ];
  // Both answers come at once; a document that runs scripts but no modules gives only the second.
  for (let turn = 0; turn < FRAME_PROBE_POLLS && !modules && !isGone(doc); turn++) await delay(FRAME_POLL_MS);
  for (const probe of probes) probe.remove();
  if (modules) return 'module';
  return classic ? 'classic' : 'none';
}

async function loadInto(doc, isCancelled) {
  // `loaderOf()` adds its caller first.
  await undefined;
  // The frame may load the library itself; its own copy is used then.
  for (const end = Date.now() + FRAME_READY_MS; !isCancelled() && !isGone(doc) && !apiOf(doc) && doc.readyState !== 'complete' && Date.now() < end;) await delay(FRAME_POLL_MS);
  if (isCancelled() || isGone(doc)) return undefined;
  if (apiOf(doc)) return apiOf(doc);

  const { own, src, integrity } = ownSource();
  const failure = (reason, cause) => new Error(`[lr-loader] Unable to load ${src} in the frame: ${reason}`, { cause });
  const append = (prepare, onError) => {
    const script = doc.createElementNS('http://www.w3.org/1999/xhtml', 'script');
    script.addEventListener('error', onError);
    try {
      prepare(script);
    } catch (error) {
      throw failure('the frame does not accept the script address (Trusted Types).', error);
    }
    (doc.head ?? doc.documentElement ?? doc).append(script);
    return script;
  };

  const support = await scriptSupport(doc, append);
  if (isCancelled() || isGone(doc)) return undefined;
  if (apiOf(doc)) return apiOf(doc);
  if (support === 'none') throw failure('its sandbox attribute does not allow scripts. The sandbox may also come from an outer frame or from its Content-Security-Policy.');
  if (support === 'classic' && integrity) throw failure('this browser runs no module scripts in a document that is not HTML, so it cannot check the integrity of the file.');

  let outcome;
  let refused = false;
  const onViolation = (event) => { refused ||= String(event.effectiveDirective || event.violatedDirective || '').startsWith('script-src'); };
  doc.addEventListener('securitypolicyviolation', onViolation);
  let script;
  try {
    const address = src.replace(/#.*$/, '') + FRAME_SCAN_HASH;
    script = append((element) => {
      element.addEventListener('load', () => { outcome = 'load'; });
      element.setAttribute(FRAME_SCAN, '');
      if (own?.nonce) element.nonce = own.nonce;
      if (support === 'classic') {
        element.textContent = `{ const script = document.currentScript; import(${JSON.stringify(address)}).then(() => script.dispatchEvent(new Event('load')), () => script.dispatchEvent(new Event('error'))); }`;
        return;
      }
      element.type = 'module';
      if (own?.crossOrigin != null) element.crossOrigin = own.crossOrigin;
      if (integrity) element.integrity = integrity;
      element.src = address;
    }, () => { outcome = 'error'; });
    // A document that goes away fires no event, and neither does a refused inline script.
    const ended = () => outcome !== undefined || isGone(doc) || (support === 'classic' && refused);
    for (const end = Date.now() + FRAME_LOAD_MS; !ended() && Date.now() < end;) await delay(FRAME_POLL_MS);
    // The report of a refused script may follow the error event too.
    if (outcome === 'error') await leaves(doc, () => refused);
    if (isGone(doc)) return undefined;
    if (apiOf(doc)) return apiOf(doc);
    if (refused) throw failure('its Content-Security-Policy refuses the script. Allow the address or the nonce of the page in script-src.');
    throw failure(outcome ? 'the file did not load or did not run.' : 'it did not answer in time.');
  } finally {
    script?.remove();
    doc.removeEventListener('securitypolicyviolation', onViolation);
  }
}

/**
 * The document a scan of `root` belongs to, which may be the one of a frame; the page's own without a
 * root. `null`, the `contentDocument` of a frame of another origin, has none.
 */
function documentOf(root) {
  if (root === undefined) return typeof document === 'undefined' ? undefined : document;
  return root?.nodeType === 9 ? root : root?.ownerDocument ?? undefined;
}

/**
 * Offers every companion and flag entry to the scans of `doc`. Each scan applies the peers it
 * names; one that names none follows the loader tag, so a narrow scan never strips a running one.
 */
function registerIntegrations(script = ownScript(), doc = documentOf()) {
  if (!doc) return;
  const peers = optionalPeers(script);
  integrationEntries ??= new Map(INTEGRATIONS.map(([name, peer, load]) => {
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
  }));
  installAutoloaderIntegrations(doc, integrationEntries, peers === 'all' ? 'all' : new Set(peers));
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

/** A copy of `options`, which the caller may change while a frame loads. The core refuses an invalid peer list. */
function resolveScanOptions(script, options) {
  let peers = options?.optionalPeers;
  if (peers === undefined) peers = optionalPeers(script);
  else if (Array.isArray(peers) || (typeof peers?.has === 'function' && typeof peers[Symbol.iterator] === 'function')) peers = [...peers];
  return { ...options, optionalPeers: peers };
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
const frameScanOnly = import.meta.url.endsWith(FRAME_SCAN_HASH) || typeof document !== 'undefined' && document.querySelector(`script[${FRAME_SCAN}]`) !== null && !ownScript();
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
  const doc = documentOf(root);
  if (!doc) return [];
  stop();
  const script = ownScript();
  const scan = resolveScanOptions(script, options);
  if (inOtherWindow(doc)) {
    let stopped = false;
    let watching;
    let discovered;
    let end;
    const ended = new Promise((resolve) => { end = resolve; });
    // One handle from the first moment: a listener may call `stop()` or `start()` while the watch begins.
    const handle = { stop() { stopped = true; end(); watching?.stop(); } };
    watchedFrame = handle;
    try {
      const frame = await Promise.race([loaderOf(doc, () => stopped), ended]);
      if (!frame || stopped) return [];
      watching = frame.watch(root, scan);
      if (stopped) watching.stop();
      discovered = await whilePresent(doc, () => watching.found, () => stopped);
      return [...(discovered ?? [])];
    } finally {
      if (!discovered) {
        handle.stop();
        if (watchedFrame === handle) watchedFrame = undefined;
      }
    }
  }
  registerIntegrations(script, doc);
  // Before the scan, whose listeners may call `stop()` or `start()`.
  const catalog = watchDocumentLocale(doc);
  const locale = localeWatch;
  try {
    const [discovered] = await Promise.all([startCore(root, scan), catalog]);
    return discovered;
  } catch (error) {
    if (localeWatch === locale) stopLocale();
    throw error;
  }
}

/**
 * Scans `root` once, as `discover` of `@aceshooting/lyra-ui/autoloader.js` does. The document of a
 * same-origin frame is scanned by a copy of this module inside that frame.
 */
export async function discover(root, options) {
  const script = ownScript();
  const doc = documentOf(root);
  if (!doc) return [];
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
