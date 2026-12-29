import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const requested = process.env.WTR_BROWSER ?? process.env.LYRA_3D_BROWSER ?? 'chromium';
const channel = requested === 'edge' ? 'msedge' : requested;
if (!['chromium', 'firefox', 'webkit', 'chrome', 'msedge'].includes(channel)) throw new Error(`Unknown browser ${requested}`);
// Coverage mode bundles the TypeScript sources with source maps instead of the packed archive and
// records Chromium's native V8 ranges for scripts/coverage.mjs. Its consumer build stays in the
// package's coverage directory because the source maps refer to the sources by relative path.
const coverage = process.env.LYRA_3D_COVERAGE === '1';
if (coverage && channel !== 'chromium') throw new Error('Coverage collection needs Chromium');
await mkdir(resolve(root, coverage ? 'coverage' : 'test-results'), { recursive: true });
const scratch = coverage ? resolve(root, 'coverage/browser-scratch') : await mkdtemp(resolve(tmpdir(), 'lyra-3d-browser-'));
if (coverage) {
  await rm(scratch, { recursive: true, force: true });
  await mkdir(scratch, { recursive: true });
}
function command(binary, args, cwd = scratch) {
  const result = spawnSync(binary, args, {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, npm_config_cache: resolve(scratch, 'npm-cache') },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${binary} failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}
try {
  // Exercise the published archive through a consumer build: package exports, the worker URL
  // pattern and tree shaking all go through the application bundler as they would in the field.
  if (!coverage) {
    const packed = JSON.parse(command('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch], root));
    const installed = resolve(scratch, 'node_modules/@aceshooting/lyra-3d');
    await mkdir(installed, { recursive: true });
    command('tar', ['-xzf', resolve(scratch, packed[0].filename), '--strip-components=1', '-C', installed]);
  }
  // The archive's runtime dependency, linked from this workspace's install instead of the registry.
  await mkdir(resolve(scratch, 'node_modules'), { recursive: true });
  await symlink(await realpath(resolve(root, 'node_modules/three')), resolve(scratch, 'node_modules/three'), 'dir');
  await writeFile(resolve(scratch, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  for (const name of ['fixture.mjs', 'kernel.mjs', 'kernel.worker.mjs', 'viewport.mjs', 'graph.mjs', 'graph-gl2.mjs', 'graph-spatial.mjs', 'points.mjs', 'panorama.mjs', 'model.mjs', 'model-async.mjs', 'model-async-fixtures.mjs']) {
    await copyFile(resolve(root, 'test/browser', name), resolve(scratch, name));
  }
  await copyFile(resolve(root, '../lyra-ui/src/components/media/media-card/fixtures/sample.mp4'), resolve(scratch, 'panorama-video.mp4'));
  await copyFile(resolve(root, 'test/graph-spatial-curves.browser.mjs'), resolve(scratch, 'graph-spatial-curves.browser.mjs'));
  await copyFile(resolve(root, 'test/graph-spatial-node-meshes.browser.mjs'), resolve(scratch, 'graph-spatial-node-meshes.browser.mjs'));
  await copyFile(resolve(root, 'test/graph-glow.browser.mjs'), resolve(scratch, 'graph-glow.browser.mjs'));
  await writeFile(resolve(scratch, 'index.html'),
    '<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><script type="module" src="./fixture.mjs"></script></body>');
  const output = resolve(scratch, 'out');
  await build({
    configFile: false,
    root: scratch,
    base: './',
    logLevel: 'warn',
    worker: { format: 'es' },
    resolve: coverage ? { alias: Object.fromEntries(['core', 'graph', 'graph-gl2', 'points', 'panorama', 'model']
      .map((name) => [`@aceshooting/lyra-3d/${name}`, resolve(root, 'src', name, 'index.ts')])) } : {},
    build: {
      outDir: output,
      minify: !coverage,
      sourcemap: coverage,
      modulePreload: false,
      // The browser fixture imports every 3D engine and shares Three.js in one ~920 kB entry.
      // Vite sends its chunk-size warning through onwarn, so use a bounded fixture-specific limit.
      chunkSizeWarningLimit: 930,
      rolldownOptions: {
        onwarn(warning) {
          throw new Error(`Consumer build warning ${warning.code}: ${warning.message}`);
        },
      },
    },
  });
  const run = spawnSync(process.execPath, [resolve(root, 'test/browser/runtime.mjs'), channel], {
    stdio: 'inherit',
    timeout: 300000,
    env: {
      ...process.env,
      LYRA_3D_TEST_ASSETS: output,
      ...(coverage ? { LYRA_3D_COVERAGE_OUTPUT: resolve(root, 'coverage/browser-v8') } : {}),
      LYRA_3D_TEST_RESULT: coverage ? resolve(root, 'coverage/browser-results.json')
        : resolve(root, `test-results/${channel}${process.env.LYRA_3D_GPU ? `-gpu-${process.env.LYRA_3D_GPU}` : ''}.json`),
    },
  });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
  // These checks build a consumer of their own around the archive installed above. The model cases run
  // in each engine; the request check reads Chromium's requests only.
  if (!coverage && !process.env.LYRA_3D_TEST_CASES && ['chromium', 'firefox', 'webkit'].includes(channel)) {
    const files = ['model-async.browser.mjs', ...(channel === 'chromium' ? ['model-parser-loading.browser.mjs'] : [])];
    const models = spawnSync(process.execPath, ['--test', ...files.map((name) => resolve(root, 'test', name))], {
      stdio: 'inherit',
      timeout: 600000,
      env: {
        ...process.env,
        LYRA_3D_BROWSER: channel,
        LYRA_3D_MODEL_PACKAGE_ROOT: resolve(scratch, 'node_modules/@aceshooting/lyra-3d'),
        LYRA_3D_MODEL_ASYNC_RESULT: resolve(root, `test-results/model-async-${channel}.json`),
        LYRA_3D_MODEL_LOADING_RESULT: resolve(root, `test-results/model-loading-${channel}.json`),
      },
    });
    if (models.error) throw models.error;
    if (models.status !== 0) process.exitCode = models.status ?? 1;
  }
} finally {
  if (!coverage) await rm(scratch, { recursive: true, force: true });
}
