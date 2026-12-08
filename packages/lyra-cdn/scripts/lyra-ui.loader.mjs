// Entry of the single-script-tag build (`dist/lyra-ui.loader.js`). Bundled by
// scripts/build.mjs; the imports below resolve against the workspace `dist` trees.
import { installAutoloaderIntegrations } from '../../lyra-ui/dist/internal/autoloader-integrations.js';
import { start } from '../../lyra-ui/dist/autoloader.js';
import { tag } from '../../lyra-ui/dist/utilities/prefix.js';
import { loadLyraLocale } from '../../lyra-ui/dist/locale-loader.js';

/** Entries unique to this distribution, resolved once when an instance is discovered. */
const INTEGRATIONS = [
  ['gen-view', () => import('../../lyra-gen/dist/gen-view.js')],
  ['gen-devtools', () => import('../../lyra-gen/dist/devtools.js')],
  ['docx-editor', () => import('../../lyra-docs/dist/docx/editor.js')],
  ['flag', () => import('../../lyra-ui/dist/components/media/flag/flag-peer.js')],
];

const CLOAK = 'lr-cloak';
const DEFAULT_CLOAK_TIMEOUT_MS = 2000;

/** The loader's own `<script>`: `document.currentScript` for classic tags, a URL match for modules. */
function ownScript() {
  const moduleUrl = new URL(import.meta.url).href;
  for (const script of document.scripts) {
    if (script.hasAttribute('data-lyra-loader')) return script;
    try {
      if (script.src && new URL(script.src, document.baseURI).href === moduleUrl) return script;
    } catch {
      // A malformed src on an unrelated script is not ours.
    }
  }
  return undefined;
}

function registerIntegrations() {
  installAutoloaderIntegrations(document, new Map(INTEGRATIONS.map(([name, load]) => {
    const tagName = tag(name);
    let pending;
    const discover = () => {
      if (name !== 'flag' && customElements.get(tagName)) return Promise.resolve();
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
 * Loads the bundled catalog for the document's `lang`, now and whenever it changes: the exact tag
 * when one ships, else its base language (`fr-FR` uses `fr`). English and unshipped languages keep
 * the built-in English strings.
 */
function watchDocumentLocale() {
  const root = document.documentElement;
  const load = () => {
    const lang = root.lang.trim();
    if (!lang) return Promise.resolve();
    const base = lang.split(/[-_]/)[0];
    return loadLyraLocale(lang)
      .catch(() => (base && base !== lang ? loadLyraLocale(base) : undefined))
      .catch(() => undefined);
  };
  new MutationObserver(() => void load()).observe(root, { attributes: true, attributeFilter: ['lang'] });
  return load();
}

function cloakTimeout(script) {
  const value = Number(script?.dataset.lyraCloakTimeout);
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
  // Opt out with `data-lyra-autoload="false"` (or `data-lyra-no-autoload`) and drive
  // `start()`/`discover()` yourself from the module's exports.
  if (script?.dataset.lyraAutoload === 'false' || script?.hasAttribute('data-lyra-no-autoload')) return;
  registerIntegrations();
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
  void Promise.race([finished, new Promise((resolve) => setTimeout(resolve, cloakTimeout(script)))]).then(uncloak);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}

export { start, stop, discover } from '../../lyra-ui/dist/autoloader.js';
export { loadLyraLocale };
