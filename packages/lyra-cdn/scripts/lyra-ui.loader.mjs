// Entry of the single-script-tag build (`dist/lyra-ui.loader.js`). Bundled by
// scripts/build.mjs; the imports below resolve against the workspace `dist` trees.
import { installAutoloaderIntegrations } from '../../lyra-ui/dist/internal/autoloader-integrations.js';
import { start } from '../../lyra-ui/dist/autoloader.js';
import { tag } from '../../lyra-ui/dist/utilities/prefix.js';
import { loadLyraLocale } from '../../lyra-ui/dist/locale-loader.js';
import { getFlagResolverGeneration } from '../../lyra-ui/dist/components/media/flag/flag-url-resolver.js';

/** Entries unique to this distribution, resolved once when an instance is discovered. */
const INTEGRATIONS = [
  ['gen-view', () => import('../../lyra-gen/dist/gen-view.js')],
  ['gen-devtools', () => import('../../lyra-gen/dist/devtools.js')],
  ['docx-editor', () => import('../../lyra-docs/dist/docx/editor.js')],
  ['flag', () => import('../../lyra-ui/dist/components/media/flag/flag-peer.js')],
];

const CLOAK = 'lr-cloak';
const DEFAULT_CLOAK_TIMEOUT_MS = 2000;

/**
 * The loader's own `<script>`: the one marked `data-lyra-loader`, else the script whose `src` is
 * this module's URL. A CDN may redirect an unpinned URL to a versioned one, so the module URL then
 * differs from the tag's `src`; the only module script loaded from this module's origin is taken
 * in that case.
 */
function ownScript() {
  const moduleUrl = new URL(import.meta.url);
  const sameOrigin = [];
  for (const script of document.scripts) {
    if (script.hasAttribute('data-lyra-loader')) return script;
    if (!script.src) continue;
    let url;
    try {
      url = new URL(script.src, document.baseURI);
    } catch {
      // A malformed src on an unrelated script is not ours.
      continue;
    }
    if (url.href === moduleUrl.href) return script;
    if (script.type === 'module' && url.origin === moduleUrl.origin) sameOrigin.push(script);
  }
  return sameOrigin.length === 1 ? sameOrigin[0] : undefined;
}

function registerIntegrations() {
  installAutoloaderIntegrations(document, new Map(INTEGRATIONS.map(([name, load]) => {
    const tagName = tag(name);
    let pending;
    const discover = () => {
      if (name !== 'flag' && customElements.get(tagName)) return Promise.resolve();
      // The flag entry only installs the bundled artwork resolver; a resolver the page registered
      // first is kept.
      if (name === 'flag' && pending === undefined && getFlagResolverGeneration() > 0) return Promise.resolve();
      pending ??= load().then(() => {}).catch((error) => {
        pending = undefined;
        console.error(`[lr-loader] Unable to load <${tagName}>.`, error);
      });
      return pending;
    };
    return [tagName, discover];
  })));
}

/**
 * Every optional peer is bundled, so every component is enabled by default. A page may still
 * narrow the set with `data-lyra-optional-peers="dompurify,marked"`; `none` disables them all.
 */
function optionalPeers(script) {
  const value = script?.dataset.lyraOptionalPeers?.trim();
  if (!value || value === 'all') return 'all';
  if (value === 'none') return [];
  return value.split(',').map((peer) => peer.trim()).filter(Boolean);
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

/**
 * Loads the bundled catalog for the document's `lang`, now and whenever it changes: the first
 * shipped candidate from `localeCandidates()` (`fr-FR` uses `fr`). English and unshipped languages
 * keep the built-in English strings.
 */
function watchDocumentLocale() {
  const root = document.documentElement;
  if (!root) return Promise.resolve();
  const load = async () => {
    const lang = root.lang.trim();
    if (!lang) return;
    for (const tag of localeCandidates(lang)) {
      try {
        await loadLyraLocale(tag);
        return;
      } catch {
        // Not shipped; try the next candidate.
      }
    }
  };
  new MutationObserver(() => void load()).observe(root, { attributes: true, attributeFilter: ['lang'] });
  return load();
}

function cloakTimeout(script) {
  const raw = script?.dataset.lyraCloakTimeout?.trim();
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_CLOAK_TIMEOUT_MS;
}

function uncloak() {
  for (const element of document.querySelectorAll(`.${CLOAK}, [${CLOAK}]`)) {
    element.classList.remove(CLOAK);
    element.removeAttribute(CLOAK);
  }
}

function run() {
  const script = ownScript();
  // The companion and flag entries apply to a manual `start()`/`discover()` too.
  registerIntegrations();
  // Opt out with `data-lyra-autoload="false"` (or `data-lyra-no-autoload`) and drive
  // `start()`/`discover()` yourself from the module's exports.
  if (script?.dataset.lyraAutoload === 'false' || script?.hasAttribute('data-lyra-no-autoload')) return;
  const locale = watchDocumentLocale();
  const core = start(document, {
    optionalPeers: optionalPeers(script),
    events: script?.hasAttribute('data-lyra-autoload-events') === true,
  }).catch((error) => {
    console.error('[lr-loader] Unable to load a discovered component.', error);
  });
  const finished = Promise.all([core, locale]);
  // Reveal cloaked content once the first scan settles, or after a short cap (`data-lyra-cloak-timeout`, default 2000 ms) so a slow chunk
  // cannot hold the page hidden.
  let timer;
  const cap = new Promise((resolve) => { timer = setTimeout(resolve, cloakTimeout(script)); });
  void Promise.race([finished, cap]).then(() => {
    clearTimeout(timer);
    uncloak();
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}

export { start, stop, discover } from '../../lyra-ui/dist/autoloader.js';
export { loadLyraLocale };
