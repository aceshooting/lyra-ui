// Node-only Vite plugin for the classic no-flash theme bootstrap. Published as
// `@aceshooting/lyra-ui/vite/theme-bootstrap.js`; browser modules never import it, and Vite stays
// an application dependency: the plugin uses only the hook shapes it needs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const AXES = ['look', 'surface', 'density', 'mode', 'accent', 'contrast', 'motion', 'shape', 'elevation', 'typography', 'chartPalette'];
const OPTIONAL_LOOKS = ['material', 'data', 'terminal', 'high-contrast'];
const LOOK_DIRECTORY = 'lyra-optional-looks/';

function escapeAttribute(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The restore policy as the bootstrap's attribute value, or undefined to keep its default. */
function restoreAttribute(restore) {
  const tokens = Array.isArray(restore) ? restore : typeof restore === 'string' ? restore.trim().split(/\s+/) : [];
  if (tokens.includes('all')) return 'all';
  const axes = AXES.filter((axis) => tokens.includes(axis));
  return axes.length ? axes.join(' ') : undefined;
}

/**
 * The SHA-256 integrity value (`sha256-<base64>`) of a classic script's exact text: an SRI
 * `integrity` value, and a CSP hash source when wrapped in single quotes.
 */
export function lyraThemeBootstrapIntegrity(source) {
  return `sha256-${createHash('sha256').update(String(source), 'utf8').digest('base64')}`;
}

/**
 * Runs one part of the composed classic script in its own block, so an exception in an
 * application hook or helper never skips the remaining parts. The error is still reported.
 */
function isolate(part) {
  return `try{\n${part}\n}catch(error){typeof reportError==='function'?reportError(error):setTimeout(function(){throw error})}`;
}

function defaultSource() {
  return createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/theme-bootstrap.js');
}

/** Locate active head metadata while preserving the original HTML byte for byte. */
function bootstrapOffset(html) {
  const tags = /<!--[\s\S]*?-->|<(script|style|title|noscript)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<(\/?)([a-z][\w:-]*)(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  let end;
  let templateDepth = 0;
  for (const match of html.matchAll(tags)) {
    const name = match[3]?.toLowerCase();
    if (name === 'template') {
      templateDepth = match[2] ? Math.max(0, templateDepth - 1) : templateDepth + 1;
      continue;
    }
    if (templateDepth || !name) continue;
    if (name === 'body' || (name === 'head' && match[2])) break;
    if (name === 'head') end ??= match.index + match[0].length;
    if (name !== 'meta' || match[2]) continue;
    const attributes = match[4].matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g);
    for (const [, attribute, doubleQuoted, singleQuoted, unquoted] of attributes) {
      const key = attribute.toLowerCase();
      const value = doubleQuoted ?? singleQuoted ?? unquoted ?? '';
      // An entity-encoded pragma can also decode to a CSP policy. Keep it ahead of the script.
      if (key === 'charset' || (key === 'http-equiv' && (value.toLowerCase() === 'content-security-policy' || value.includes('&')))) {
        end = match.index + match[0].length;
        break;
      }
    }
  }
  return end;
}

/**
 * Places the classic theme bootstrap after the page's charset and policy declarations.
 */
export function lyraThemeBootstrapPlugin({ storage, before, after, storageKey, defaults, restore, modeAttributes, themeColorMeta, optionalLooks = false, optionalSheets = false, inline = false, integrity = false, src, fileName } = {}) {
  let base = '/';
  let ssr = false;
  let nonce;
  // Final build names; until a client bundle is generated (and on the dev server) the fixed routes apply.
  let emittedScript;
  let emittedSheets;
  const name = String(fileName ?? 'lyra-theme-bootstrap.js').replace(/^\/+/, '');
  const axes = ['look', 'surface', 'density', 'accent'].filter(axis => optionalSheets === true || (Array.isArray(optionalSheets) && optionalSheets.includes(axis)));
  const assets = new Map();
  if (optionalLooks || axes.includes('look')) {
    for (const look of OPTIONAL_LOOKS) assets.set(look, `looks/${look}.css`);
  }
  if (axes.includes('look')) assets.set('shadcn', 'looks/shadcn.css');
  if (axes.includes('surface')) assets.set('glass', 'surfaces/glass.css');
  if (axes.includes('density')) assets.set('density', 'density.css');
  if (axes.includes('accent')) assets.set('accents', 'accents.css');
  const attributes = {};
  if (storage?.type === 'cookie') attributes['data-lr-theme-storage'] = 'cookie';
  if (storageKey !== undefined) attributes['data-lr-theme-storage-key'] = String(storageKey);
  if (defaults !== undefined) attributes['data-lr-theme-defaults'] = JSON.stringify(defaults);
  const policy = restoreAttribute(restore);
  if (policy) attributes['data-lr-theme-restore'] = policy;
  if (modeAttributes?.length) attributes['data-lr-theme-attributes'] = [...modeAttributes].join(' ');
  // Strings and file URLs identify local classic scripts; only the Vite process reads them.
  // Each part runs in its own block: `before`, the bootstrap, the chrome color sync, the
  // optional sheet loader, then `after`.
  const compose = () => {
    const source = src ?? defaultSource();
    const parts = [];
    if (before !== undefined) parts.push(readFileSync(before, 'utf8'));
    parts.push(readFileSync(source instanceof URL ? fileURLToPath(source) : source, 'utf8'));
    if (themeColorMeta) parts.push(readFileSync(createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/theme-color-bootstrap.js'), 'utf8'));
    if (assets.size) parts.push(readFileSync(new URL('../theme/optional-look-bootstrap.mjs', import.meta.url), 'utf8'));
    if (after !== undefined) parts.push(readFileSync(after, 'utf8'));
    return parts.map(isolate).join('\n');
  };
  const readAsset = key => readFileSync(new URL(`../${assets.get(key)}`, import.meta.url), 'utf8');
  const scriptAttributes = () => ({
    ...(inline ? (nonce ? { nonce } : {}) : { src: `${base}${emittedScript ?? name}`, ...(integrity ? { integrity: lyraThemeBootstrapIntegrity(compose()) } : {}) }),
    ...attributes,
    ...(axes.length ? { 'data-lr-optional-sheets': axes.join(' ') } : {}),
    ...(optionalLooks && axes.length ? { 'data-lr-optional-looks': '' } : {}),
    ...(assets.size ? { 'data-lr-look-styles-base': `${base}${LOOK_DIRECTORY}` } : {}),
    ...(emittedSheets ? { 'data-lr-optional-sheet-files': JSON.stringify(emittedSheets) } : {}),
  });
  return {
    name: 'lyra-theme-bootstrap',
    api: {
      /** The composed classic script's `sha256-<base64>` value, identical for inline and external delivery. */
      scriptIntegrity: () => lyraThemeBootstrapIntegrity(compose()),
    },
    configResolved(config) {
      emittedScript = undefined;
      emittedSheets = undefined;
      base = typeof config.base === 'string' && config.base ? config.base : '/';
      if (!base.endsWith('/')) base += '/';
      ssr = Boolean(config.build?.ssr);
      nonce = config.html?.cspNonce;
    },
    configureServer(server) {
      if (inline && !assets.size) return;
      // The dev server serves an absolute base; a relative build base still serves from its root.
      const path = `${base.startsWith('/') ? base : '/'}${name}`;
      server.middlewares.use((request, response, next) => {
        const requestPath = request.url?.split('?')[0];
        if (assets.size) {
          const look = [...assets.keys()].find(value => requestPath === `${base.startsWith('/') ? base : '/'}${LOOK_DIRECTORY}${value}.css`);
          if (look) {
            response.setHeader('Content-Type', 'text/css; charset=utf-8');
            response.end(readAsset(look));
            return;
          }
        }
        if (inline || requestPath !== path) return next();
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(compose());
      });
    },
    transformIndexHtml(html) {
      const attrs = scriptAttributes();
      const children = inline ? compose() : '';
      // The generated scripts are HTML-safe. Reject an override that would change the
      // HTML parser's raw-text state, since rewriting JavaScript could change its meaning.
      if (inline && /<(?:!--|\/?script(?=[\s/>]|$))/i.test(children)) {
        throw new Error('The theme bootstrap source contains markup that is unsafe to inline.');
      }
      const tag = `<script${Object.entries(attrs).map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join('')}>${children}</script>`;
      const end = bootstrapOffset(html);
      if (end === undefined) return { html, tags: [{ tag: 'script', attrs, ...(inline ? { children } : {}), injectTo: 'head-prepend' }] };
      return html.slice(0, end) + tag + html.slice(end);
    },
    // Runs before Vite applies transformIndexHtml to the built pages, so the tags can name the
    // final files. A default name follows the application's assetFileNames pattern (content
    // hashed by default); an explicit fileName stays fixed.
    generateBundle() {
      if (ssr) return;
      if (!inline) {
        const source = compose();
        const reference = this.emitFile(fileName === undefined ? { type: 'asset', name, source } : { type: 'asset', fileName: name, source });
        emittedScript = this.getFileName(reference);
      }
      if (!assets.size) return;
      emittedSheets = {};
      for (const look of assets.keys()) {
        const reference = this.emitFile({ type: 'asset', name: `lyra-${look}.css`, source: readAsset(look) });
        emittedSheets[look] = `${base}${this.getFileName(reference)}`;
      }
    },
  };
}
