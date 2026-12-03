// Node-only Vite plugin for the classic no-flash theme bootstrap. Published as
// `@aceshooting/lyra-ui/vite/theme-bootstrap.js`; browser modules never import it, and Vite stays
// an application dependency: the plugin uses only the hook shapes it needs.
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
export function lyraThemeBootstrapPlugin({ storage, before, after, storageKey, defaults, restore, modeAttributes, themeColorMeta, optionalLooks = false, optionalSheets = false, inline = false, src, fileName = 'lyra-theme-bootstrap.js' } = {}) {
  let base = '/';
  let ssr = false;
  let nonce;
  const name = String(fileName).replace(/^\/+/, '');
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
  const read = () => {
    const source = src ?? defaultSource();
    const bootstrap = readFileSync(source instanceof URL ? fileURLToPath(source) : source, 'utf8');
    const chrome = themeColorMeta ? readFileSync(createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/theme-color-bootstrap.js'), 'utf8') : '';
    return assets.size ? bootstrap + chrome + ';\n' + readFileSync(new URL('../theme/optional-look-bootstrap.mjs', import.meta.url), 'utf8') : bootstrap + chrome;
  };
  // Strings and file URLs identify local classic scripts; only the Vite process reads them.
  const compose = () => {
    const parts = [];
    if (before !== undefined) parts.push(readFileSync(before, 'utf8'));
    parts.push(read());
    if (after !== undefined) parts.push(readFileSync(after, 'utf8'));
    return parts.join('\n;\n');
  };
  const readAsset = key => readFileSync(createRequire(import.meta.url).resolve(`@aceshooting/lyra-ui/${assets.get(key)}`), 'utf8');
  const scriptAttributes = () => ({
    ...(inline ? (nonce ? { nonce } : {}) : { src: `${base}${name}` }),
    ...attributes,
    ...(axes.length ? { 'data-lr-optional-sheets': axes.join(' ') } : {}),
    ...(optionalLooks && axes.length ? { 'data-lr-optional-looks': '' } : {}),
    ...(assets.size ? { 'data-lr-look-styles-base': `${base}${LOOK_DIRECTORY}` } : {}),
  });
  return {
    name: 'lyra-theme-bootstrap',
    configResolved(config) {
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
    generateBundle() {
      if (ssr) return;
      if (!inline) this.emitFile({ type: 'asset', fileName: name, source: compose() });
      for (const look of assets.keys()) {
        this.emitFile({ type: 'asset', fileName: `${LOOK_DIRECTORY}${look}.css`, source: readAsset(look) });
      }
    },
  };
}
