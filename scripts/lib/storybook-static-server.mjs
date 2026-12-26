// Shared static Storybook file server handler used by both scripts/check-storybook.mjs and
// packages/lyra-ui/scripts/visual-regression-session.mjs so response headers never drift.
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

export const STORYBOOK_MIME_TYPES = Object.freeze({
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

/**
 * Serve one static file under `directory`, setting `content-length` and immutable `cache-control`
 * on hashed `assets/` payloads so Chromium knows bundle byte lengths before caching them.
 */
export async function serveStaticFile(request, response, directory) {
  let requestPath;
  try {
    requestPath = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }
  const relativePath = requestPath === '/' ? 'index.html' : requestPath.slice(1);
  const filePath = normalize(join(directory, relativePath));
  if (filePath !== directory && !filePath.startsWith(`${directory}${sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    // Chromium must know a large bundle's size before deciding whether it fits its HTTP cache.
    // A cacheable chunked response can instead fail mid-stream with ERR_CACHE_WRITE_FAILURE.
    const headers = {
      'content-type': STORYBOOK_MIME_TYPES[extname(filePath)] ?? 'application/octet-stream',
      'content-length': body.byteLength,
    };
    if (relativePath.startsWith('assets/')) {
      headers['cache-control'] = 'public, max-age=31536000, immutable';
    }
    response.writeHead(200, headers);
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}

/** Create an HTTP request listener serving static Storybook files from `staticRoot`. */
export function createStaticFileHandler(staticRoot) {
  return (request, response) => serveStaticFile(request, response, staticRoot);
}
