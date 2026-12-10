// Bundles test/bundlers/app.mjs with each documented bundler configuration against the packed
// archive, serves the output, and requires a real browser to load the worker and render a feature.
// Usage: node test/bundlers/verify.mjs [esbuild|webpack|rspack ...]   (run `pnpm build` first)
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, realpath, readdir, rm, symlink } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const packageRoot = resolve(here, '../..');
const requested = process.argv.slice(2);
const bundlers = {
  esbuild: async () => import(pathToFileURL(resolve('esbuild.build.mjs')).href),
  async webpack() {
    const { default: webpack } = await import('webpack');
    const { default: config } = await import(pathToFileURL(resolve('webpack.config.mjs')).href);
    await run(webpack, config);
  },
  async rspack() {
    const { rspack } = await import('@rspack/core');
    const { default: config } = await import(pathToFileURL(resolve('rspack.config.mjs')).href);
    await run(rspack, config);
  }
};
const selected = requested.length ? requested : Object.keys(bundlers);
for (const name of selected) if (!bundlers[name]) throw new Error(`Unknown bundler ${name}`);

function run(compile, config) {
  return new Promise((done, fail) => {
    compile(config, (error, stats) => {
      if (error) return fail(error);
      if (stats.hasErrors()) return fail(new Error(stats.toString({ colors: false })));
      // Size-limit and dynamic-import notices are expected for a worker bundle and do not affect loading.
      for (const warning of stats.toJson({ all: false, warnings: true }).warnings)
        console.log(`  note: ${String(warning.message ?? warning).split('\n')[0]}`);
      done();
    });
  });
}

function serve(root) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    requests.push(path);
    try {
      if (path === '/') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(
          '<!doctype html><link rel="icon" href="data:,"><div id="map" style="width:640px;height:480px"></div>' +
            '<script type="module" src="/app.js"></script>'
        );
        return;
      }
      const file = resolve(root, 'dist', '.' + path);
      if (!file.startsWith(resolve(root, 'dist') + '/')) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, requests })));
}

const scratch = await mkdtemp(resolve(tmpdir(), 'lyra-map-bundlers-'));
const cwd = process.cwd();
let failed = false;
try {
  const packed = spawnSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch], {
    cwd: packageRoot,
    encoding: 'utf8'
  });
  if (packed.status !== 0) throw new Error(`npm pack failed: ${packed.stderr}`);
  const archive = resolve(scratch, JSON.parse(packed.stdout)[0].filename);
  const installed = resolve(scratch, 'node_modules/@aceshooting/lyra-map');
  await mkdir(installed, { recursive: true });
  const untar = spawnSync('tar', ['-xzf', archive, '--strip-components=1', '-C', installed]);
  if (untar.status !== 0) throw new Error('tar failed');
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const name of selected) {
      const root = resolve(scratch, name);
      await mkdir(root, { recursive: true });
      // The bundler resolves the package from the scratch project, as a consumer's build would.
      await mkdir(resolve(root, 'node_modules/@aceshooting'), { recursive: true });
      await rm(resolve(root, 'node_modules/@aceshooting/lyra-map'), { recursive: true, force: true });
      await symlink(await realpath(resolve(packageRoot, 'node_modules/esbuild')), resolve(root, 'node_modules/esbuild'), 'dir');
      await symlink(installed, resolve(root, 'node_modules/@aceshooting/lyra-map'), 'dir');
      for (const file of await readdir(here))
        if (file === 'app.mjs' || file.startsWith(name === 'esbuild' ? 'esbuild.' : name + '.'))
          await copyFile(resolve(here, file), resolve(root, file));
      process.chdir(root);
      try {
        await bundlers[name]();
        const emitted = await readdir(resolve(root, 'dist'));
        if (!emitted.includes('map-worker.js')) throw new Error(`No map-worker.js in ${emitted.join(', ')}`);
        const { server, requests } = await serve(root);
        const context = await browser.newContext();
        const page = await context.newPage();
        const problems = [];
        const workers = [];
        page.on('pageerror', (error) => problems.push(error.message));
        page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
        page.on('worker', (worker) => workers.push(worker.url()));
        try {
          await page.goto(`http://127.0.0.1:${server.address().port}/`);
          await page.waitForFunction(() => globalThis.__mapReady || globalThis.__mapError, undefined, { timeout: 30000 });
          const error = await page.evaluate(() => globalThis.__mapError);
          if (error) problems.push(error);
          if (!requests.includes('/map-worker.js')) problems.push('map-worker.js was never requested');
          if (!workers.some((url) => url.endsWith('/map-worker.js'))) problems.push('no worker started from map-worker.js');
          if (requests.some((path) => path !== '/' && !emitted.includes(path.slice(1)) && path !== '/favicon.ico'))
            problems.push(`unexpected requests: ${requests.join(', ')}`);
          if (problems.length) throw new Error(problems.join('\n'));
          console.log(`ok ${name}: worker ${workers.join(', ')}; ${requests.length} requests`);
        } finally {
          server.close();
          await context.close();
        }
      } catch (error) {
        failed = true;
        console.error(`FAIL ${name}: ${error.message}`);
      } finally {
        process.chdir(cwd);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  process.chdir(cwd);
  await rm(scratch, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
