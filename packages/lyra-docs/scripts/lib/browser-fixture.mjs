import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { prepareBrowserOutputPaths } from './browser-output.mjs';
import { filesUnder, serveStatic } from './static-files.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const index = '/test/browser.html';
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json',
};

export function buildFixture(outDir, { manifest = false, sourcemap = false, page = index } = {}) {
  return build({
    root, configFile: false, publicDir: false, base: '/', logLevel: 'warn',
    build: { outDir, emptyOutDir: true, manifest, sourcemap, rollupOptions: { input: join(root, page) } },
  });
}

export async function serveFixture(output, use, page = index) {
  const server = serveStatic(output, { index: page, mime });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    return await use(`http://127.0.0.1:${server.address().port}${page}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

// Keep each probe's working files outside the served tree, including Writer profiles.
export async function runProbe(name, measure) {
  const { outputDirectory } = await prepareBrowserOutputPaths({ packageRoot: root, repositoryRoot: resolve(root, '../..') });
  await mkdir(outputDirectory, { recursive: true });
  const directory = await mkdtemp(join(outputDirectory, name + '-'));
  try {
    const output = join(directory, 'web');
    await buildFixture(output);
    const bundle = createHash('sha256');
    for (const file of await filesUnder(output)) {
      bundle.update(relative(output, file)).update(createHash('sha256').update(await readFile(file)).digest());
    }
    const result = await serveFixture(output, url => measure(url, directory));
    return { ...result, bundleSha256: bundle.digest('hex') };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
