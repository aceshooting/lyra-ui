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
 * Serves, emits and references the package's classic `theme-bootstrap.js` asset, so a strict
 * Content-Security-Policy page loads it after its charset and policy declarations.
 */
export function lyraThemeBootstrapPlugin({ storageKey, defaults, restore, modeAttributes, themeColorMeta, optionalLooks = false, src, fileName = 'lyra-theme-bootstrap.js' } = {}) {
  let base = '/';
  let ssr = false;
  const name = String(fileName).replace(/^\/+/, '');
  const attributes = { src: '' };
  if (storageKey !== undefined) attributes['data-lr-theme-storage-key'] = String(storageKey);
  if (defaults !== undefined) attributes['data-lr-theme-defaults'] = JSON.stringify(defaults);
  const policy = restoreAttribute(restore);
  if (policy) attributes['data-lr-theme-restore'] = policy;
  if (modeAttributes?.length) attributes['data-lr-theme-attributes'] = [...modeAttributes].join(' ');
  const read = () => {
    const source = src ?? defaultSource();
    const bootstrap = readFileSync(source instanceof URL ? fileURLToPath(source) : source, 'utf8');
    const chrome = themeColorMeta ? readFileSync(createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/theme-color-bootstrap.js'), 'utf8') : '';
    return optionalLooks ? bootstrap + chrome + ';\n' + readFileSync(new URL('../theme/optional-look-bootstrap.mjs', import.meta.url), 'utf8') : bootstrap + chrome;
  };
  const lookAsset = look => readFileSync(createRequire(import.meta.url).resolve(`@aceshooting/lyra-ui/looks/${look}.css`), 'utf8');
  const scriptAttributes = () => ({
    ...attributes,
    src: `${base}${name}`,
    ...(optionalLooks ? { 'data-lr-look-styles-base': `${base}${LOOK_DIRECTORY}` } : {}),
  });
  return {
    name: 'lyra-theme-bootstrap',
    configResolved(config) {
      base = typeof config.base === 'string' && config.base ? config.base : '/';
      if (!base.endsWith('/')) base += '/';
      ssr = Boolean(config.build?.ssr);
    },
    configureServer(server) {
      // The dev server serves an absolute base; a relative build base still serves from its root.
      const path = `${base.startsWith('/') ? base : '/'}${name}`;
      server.middlewares.use((request, response, next) => {
        const requestPath = request.url?.split('?')[0];
        if (optionalLooks) {
          const look = OPTIONAL_LOOKS.find(value => requestPath === `${base.startsWith('/') ? base : '/'}${LOOK_DIRECTORY}${value}.css`);
          if (look) {
            response.setHeader('Content-Type', 'text/css; charset=utf-8');
            response.end(lookAsset(look));
            return;
          }
        }
        if (requestPath !== path) return next();
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(read());
      });
    },
    transformIndexHtml(html) {
      const tag = `<script${Object.entries(scriptAttributes()).map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join('')}></script>`;
      const end = bootstrapOffset(html);
      if (end === undefined) return { html, tags: [{ tag: 'script', attrs: scriptAttributes(), injectTo: 'head-prepend' }] };
      return html.slice(0, end) + tag + html.slice(end);
    },
    generateBundle() {
      if (ssr) return;
      this.emitFile({ type: 'asset', fileName: name, source: read() });
      if (optionalLooks) for (const look of OPTIONAL_LOOKS) {
        this.emitFile({ type: 'asset', fileName: `${LOOK_DIRECTORY}${look}.css`, source: lookAsset(look) });
      }
    },
  };
}
