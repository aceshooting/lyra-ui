// Static Storybook server and resource clean-up for visual-regression.mjs, kept apart from the
// capture script so both can be tested without a browser.
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const mimeTypes = {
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
};

/** A request handler serving `staticRoot`; a URL that cannot be decoded is the client's error (400). */
export function staticFileHandler(staticRoot) {
  return async function serve(request, response) {
    let requestPath;
    try {
      requestPath = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end('Bad request');
      return;
    }
    const relativePath = requestPath === '/' ? 'index.html' : requestPath.slice(1);
    const filePath = normalize(join(staticRoot, relativePath));
    if (filePath !== staticRoot && !filePath.startsWith(`${staticRoot}${sep}`)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) throw new Error('not a file');
      const body = await readFile(filePath);
      response.writeHead(200, { 'content-type': mimeTypes[extname(filePath)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  };
}

/**
 * Runs `body(defer)`, then every deferred clean-up in reverse order, whether `body` succeeded or
 * not. One failing clean-up never skips the others; its error surfaces only when `body` succeeded,
 * so it cannot hide the original failure.
 */
export async function withCleanups(body) {
  const cleanups = [];
  let outcome;
  try {
    outcome = { result: await body((cleanup) => cleanups.push(cleanup)) };
  } catch (error) {
    outcome = { error };
  }
  const errors = [];
  for (const cleanup of cleanups.reverse()) {
    try { await cleanup(); } catch (error) { errors.push(error); }
  }
  if ('error' in outcome) throw outcome.error;
  if (errors.length > 0) throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Clean-up failed');
  return outcome.result;
}
