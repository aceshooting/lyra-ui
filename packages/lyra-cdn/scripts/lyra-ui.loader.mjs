// Entry of the single-script-tag build (`dist/lyra-ui.loader.js`). Bundled by
// scripts/build.mjs; the imports below resolve against the workspace `dist` trees.
import { installAutoloaderIntegrations } from '../../lyra-ui/dist/internal/autoloader-integrations.js';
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
    if (script.type.trim().toLowerCase() !== 'module' || !script.src) continue;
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
    // The entry registers for this window; a frame gets the same class in its own registry.
    const define = (registry) => {
      const constructor = customElements.get(tagName);
      if (name !== 'flag' && registry && registry !== customElements && constructor && !registry.get(tagName)) registry.define(tagName, constructor);
    };
    const discover = (registry) => {
      if (name !== 'flag' && customElements.get(tagName)) return Promise.resolve().then(() => define(registry));
      // The flag entry only installs the bundled artwork resolver; a resolver the page registered
      // first is kept.
      if (name === 'flag' && !pendingIntegrations.has(name) && getFlagResolverGeneration() > 0) return Promise.resolve();
      if (!pendingIntegrations.has(name)) {
        pendingIntegrations.set(name, load().then(() => {}).catch((error) => {
          pendingIntegrations.delete(name);
          console.error(`[lr-loader] Unable to load <${tagName}>.`, error);
        }));
      }
      return pendingIntegrations.get(name).then(() => define(registry));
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

let localeObserver;
let localeGeneration = 0;

function stopLocale() {
  localeGeneration++;
  localeObserver?.disconnect();
  localeObserver = undefined;
}

/**
 * Loads the bundled catalog for the document's `lang`, now and whenever it changes: the first
 * shipped candidate from `localeCandidates()` (`fr-FR` uses `fr`). English and unshipped languages
 * keep the built-in English strings. A newer language, or `stop()`, ends an older load before its
 * next candidate.
 */
function watchDocumentLocale(doc = typeof document === 'undefined' ? undefined : document) {
  stopLocale();
  const root = doc?.documentElement;
  if (!root) return Promise.resolve();
  const load = async () => {
    const generation = ++localeGeneration;
    // The root of an XML document has no `lang` property.
    const lang = (root.lang ?? root.getAttribute('lang') ?? '').trim();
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
      if (generation !== localeGeneration) return;
    }
  };
  localeObserver = new MutationObserver(() => void load());
  localeObserver.observe(root, { attributes: true, attributeFilter: ['lang'] });
  return load();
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

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}

// The companion and flag entries apply to a manual scan too, also one that runs before the document is ready.

/** Scans `root` and keeps watching it, including the document's `lang` attribute. */
export async function start(root, options) {
  cancelPendingRun();
  const script = ownScript();
  const doc = documentOf(root);
  registerIntegrations(script, doc);
  const [discovered] = await Promise.all([
    startCore(root, resolveScanOptions(script, options)),
    watchDocumentLocale(doc),
  ]);
  return discovered;
}

/** Scans `root` once, as `discover` of `@aceshooting/lyra-ui/autoloader.js` does. */
export async function discover(root, options) {
  const script = ownScript();
  registerIntegrations(script, documentOf(root));
  return discoverCore(root, resolveScanOptions(script, options));
}

/** Stops watching the document, its language included, and drops pending discovery work. */
export function stop() {
  cancelPendingRun();
  stopLocale();
  stopCore();
}

export { loadLyraLocale };
