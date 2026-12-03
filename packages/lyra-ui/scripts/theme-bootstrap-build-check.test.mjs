// Post-build verification: unlike `generate-theme-bootstrap.test.mjs` (which only exercises the
// generator against a synthetic tmp fixture), this asserts the byte-exact claim against the
// PACKAGE'S OWN real `dist/theme/theme-bootstrap.js` and `dist/theme/theme.js` -- the actual files
// a published tarball ships. It therefore requires a prior `pnpm run build` and, like
// `ai-compile-contract.test.mjs`, is deliberately chained only into `check:build-artifacts` (the
// second half of the `build` script, run after `scripts/build.mjs` has already produced `dist/`)
// and NOT into `test:tooling`/`contract-policy`, which `pnpm lint` runs without building first.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

import {
  checkThemeBootstrapAsset,
  measureThemeBootstrap,
  readBuiltThemeBootstrap,
  themeBootstrapSafetyFindings,
} from './generate-theme-bootstrap.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const builtModule = join(packageDir, 'dist', 'theme', 'theme.js');
const asset = join(packageDir, 'dist', 'theme', 'theme-bootstrap.js');

test('dist/theme/theme-bootstrap.js is byte-identical to dist/theme/theme.js\'s lyraThemeBootstrap export', async () => {
  assert.equal(existsSync(builtModule), true, `${builtModule} must exist -- run \`pnpm run build\` before this check.`);

  const expected = await readBuiltThemeBootstrap(packageDir);
  const actualAssetBytes = readFileSync(asset, 'utf8');
  assert.equal(actualAssetBytes, expected, 'the published static asset must equal the built lyraThemeBootstrap export exactly, byte for byte');

  const { findings } = await checkThemeBootstrapAsset(packageDir);
  assert.deepEqual(findings, []);
});

test('the published Vite plugin serves the optional loader and emits the bundled looks', async () => {
  const { lyraThemeBootstrapPlugin } = await import('@aceshooting/lyra-ui/vite/theme-bootstrap.js');
  const plugin = lyraThemeBootstrapPlugin({ optionalLooks: true, themeColorMeta: 'surface' });
  plugin.configResolved({ base: '/dashboard/', build: {} });
  const html = plugin.transformIndexHtml('<html><head><meta charset="utf-8"></head><body></body></html>');
  assert.match(html, /data-lr-look-styles-base="\/dashboard\/lyra-optional-looks\/"/);
  const outputs = new Map();
  const emit = target => ({
    emitFile: file => { target.set(file.name, file.source); return file.name; },
    getFileName: name => `assets/${name}`,
  });
  plugin.generateBundle.call(emit(outputs));
  const bootstrap = outputs.get('lyra-theme-bootstrap.js');
  const { createLyraThemeBootstrap } = await import('@aceshooting/lyra-ui/theme.js');
  const ordinary = readFileSync(asset, 'utf8');
  const chrome = readFileSync(join(packageDir, 'dist', 'theme', 'theme-color-bootstrap.js'), 'utf8');
  assert.match(chrome, /data-lr-theme-color/);
  assert.doesNotMatch(ordinary, /data-lr-theme-color/);
  assert.equal(ordinary + chrome, createLyraThemeBootstrap({ themeColorMeta: true }));
  // Each part runs in its own block, in order: bootstrap, chrome color sync, optional loader.
  assert.ok(bootstrap.startsWith(`try{\n${ordinary}\n}catch(`));
  assert.ok(bootstrap.includes(`try{\n${chrome}\n}catch(`));
  assert.ok(bootstrap.indexOf(chrome) < bootstrap.indexOf('optional-look-loader.v1'));
  assert.deepEqual([...outputs.keys()].slice(1).sort(), [
    'lyra-data.css',
    'lyra-high-contrast.css',
    'lyra-material.css',
    'lyra-terminal.css',
  ]);
  assert.match(plugin.transformIndexHtml('<html><head><meta charset="utf-8"></head><body></body></html>'),
    /src="\/dashboard\/assets\/lyra-theme-bootstrap\.js"[^>]* data-lr-optional-sheet-files="\{&quot;material&quot;:&quot;\/dashboard\/assets\/lyra-material\.css&quot;/);

  let serve;
  plugin.configureServer({ middlewares: { use: middleware => { serve = middleware; } } });
  const request = url => {
    const headers = new Map();
    let body;
    serve({ url }, {
      setHeader: (name, value) => headers.set(name, value),
      end: value => { body = value; },
    }, () => assert.fail(`Unserved asset: ${url}`));
    return { headers, body };
  };
  const served = request('/dashboard/lyra-optional-looks/terminal.css?v=1');
  assert.equal(served.headers.get('Content-Type'), 'text/css; charset=utf-8');
  assert.match(served.body, /data-lr-look=["']?terminal/);
  assert.equal(served.body, outputs.get('lyra-terminal.css'));
  assert.equal(request('/dashboard/lyra-theme-bootstrap.js').body, bootstrap);

  const inline = lyraThemeBootstrapPlugin({ inline: true, optionalLooks: true, themeColorMeta: 'surface' });
  inline.configResolved({ base: '/dashboard/', build: {} });
  const embedded = inline.transformIndexHtml('<html><head><meta charset="utf-8"></head><body></body></html>');
  assert.equal(embedded, '<html><head><meta charset="utf-8">'
    + `<script data-lr-look-styles-base="/dashboard/lyra-optional-looks/">${bootstrap}</script>`
    + '</head><body></body></html>');
  const inlineOutputs = new Map();
  inline.generateBundle.call(emit(inlineOutputs));
  outputs.delete('lyra-theme-bootstrap.js');
  assert.deepEqual(inlineOutputs, outputs);
  inline.configureServer({ middlewares: { use: middleware => { serve = middleware; } } });
  assert.equal(request('/dashboard/lyra-optional-looks/terminal.css').body, served.body);
  let passed = false;
  serve({ url: '/dashboard/lyra-theme-bootstrap.js' }, {}, () => { passed = true; });
  assert.equal(passed, true);
});

test('the real built lyraThemeBootstrap is within scripts/theme-bootstrap-budget.json and inline-script safe', async () => {
  const bootstrap = await readBuiltThemeBootstrap(packageDir);
  const budget = JSON.parse(readFileSync(join(packageDir, 'scripts', 'theme-bootstrap-budget.json'), 'utf8'));
  const { rawBytes, gzipBytes } = measureThemeBootstrap(bootstrap);
  assert.ok(rawBytes <= budget.maxRawBytes, `${rawBytes} raw bytes exceeds ${budget.maxRawBytes}`);
  assert.ok(gzipBytes <= budget.maxGzipBytes, `${gzipBytes} gzip bytes exceeds ${budget.maxGzipBytes}`);
  assert.doesNotMatch(bootstrap, /<\/|<!--|<script/i);
  assert.equal(bootstrap.includes(String.fromCharCode(0x2028)), false);
  assert.equal(bootstrap.includes(String.fromCharCode(0x2029)), false);
  assert.deepEqual(themeBootstrapSafetyFindings(bootstrap, budget), []);
});

test('the opted-in bootstrap and runtime remain usable in a document-less server realm', async () => {
  const { createLyraThemeBootstrap, setLyraStyle, startLyraStyle } = await import('@aceshooting/lyra-ui/theme.js');
  const bootstrap = createLyraThemeBootstrap({ themeColorMeta: 'surface' });
  assert.doesNotThrow(() => vm.runInNewContext(bootstrap, {}));
  assert.doesNotThrow(() => startLyraStyle({ themeColorMeta: true }));
  assert.doesNotThrow(() => setLyraStyle({}, { themeColorMeta: false }));
});
