import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  replaceDirectory,
  assertAssetsBesideReferences,
  assertNoSourceMaps,
  assertSelfContained,
  assertWasmAssetsBesideReferences,
  buildCdn,
  buildMissingCompanions,
  compareVersions,
  owningPackage,
  renderNotices,
  vendorFlags,
  vendoredFlagsPath,
} from './build.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const uiDir = join(packageDir, '..', 'lyra-ui');

test('vendoredFlagsPath maps published subpaths and wildcards and rejects traversal or unmapped specifiers', () => {
  const exportsMap = {
    '.': { types: './index.d.ts', default: './index.js' },
    './standard/bulk': { types: './standard-bulk.d.ts', default: './standard-bulk.js' },
    './compact/bulk': { types: './compact-bulk.d.ts', default: './compact-bulk.js' },
    './flags/*.js': null,
    './flags/*': './flags/*',
    './obj/*': { default: './obj/*' },
    './multi/*': './multi/*/file-*.js',
    './bad': 'not-relative.js',
  };
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags', exportsMap), '../vendor/lyra-flags/index.js');
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags/standard/bulk', exportsMap), '../vendor/lyra-flags/standard-bulk.js');
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags/compact/bulk', exportsMap), '../vendor/lyra-flags/compact-bulk.js');
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags/flags/fr.svg', exportsMap), '../vendor/lyra-flags/flags/fr.svg');
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags/obj/a.js', exportsMap), '../vendor/lyra-flags/obj/a.js');
  assert.equal(vendoredFlagsPath('@aceshooting/lyra-flags/multi/a$&b', exportsMap), '../vendor/lyra-flags/multi/a$&b/file-a$&b.js');
  for (const invalid of [
    '@aceshooting/lyra-flags/unknown',
    '@aceshooting/lyra-flags/flags/',
    '@aceshooting/lyra-flags/flags/generated.js',
    '@aceshooting/lyra-flags/flags/../secret.svg',
    '@aceshooting/lyra-flags/bad',
  ]) {
    assert.throws(() => vendoredFlagsPath(invalid, exportsMap), /no vendored mapping/u, invalid);
  }
});

test('owningPackage locates scoped and unscoped npm packages and ignores workspace files', () => {
  assert.equal(owningPackage('/repo/packages/lyra-ui/dist/index.js'), undefined);
  assert.equal(owningPackage('/repo/node_modules/tslib/tslib.es6.js'), '/repo/node_modules/tslib');
  assert.equal(owningPackage('/repo/node_modules/@lit/reactive-element/index.js'), '/repo/node_modules/@lit/reactive-element');
  assert.equal(owningPackage('/repo/node_modules/a/node_modules/@scope/pkg/sub/file.js'), '/repo/node_modules/a/node_modules/@scope/pkg');
});

test('compareVersions orders numeric segments before lexicographic tie-breaks', () => {
  assert.ok(compareVersions('2.3.0', '2.9.1') < 0);
  assert.ok(compareVersions('2.9.1', '2.10.0') < 0);
  assert.ok(compareVersions('2.10.0', '2.9.1') > 0);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  assert.equal(compareVersions(), 0);
  assert.ok(compareVersions('1.0.0-alpha', '1.0.0-beta') < 0);
  assert.ok(compareVersions('1.0.0-beta', '1.0.0-alpha') > 0);
  assert.ok(compareVersions('1.0', '1.0.1') < 0);
});

test('assertNoSourceMaps rejects .map files and sourceMappingURL references in JS outputs', async context => {
  const dir = mkdtempSync(join(tmpdir(), 'lyra-cdn-maps-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'nested'), { recursive: true });
  writeFileSync(join(dir, 'nested', 'ok.js'), 'export const x = 1;\n');
  writeFileSync(join(dir, 'readme.txt'), 'sourceMappingURL=ignored\n');
  await assert.doesNotReject(() => assertNoSourceMaps(dir));

  writeFileSync(join(dir, 'nested', 'leak.mjs'), 'export const y = 2;\n//# sourceMappingURL=leak.mjs.map\n');
  await assert.rejects(() => assertNoSourceMaps(dir), /must not reference a source map/u);
  rmSync(join(dir, 'nested', 'leak.mjs'));

  writeFileSync(join(dir, 'nested', 'leak.js.map'), '{}');
  await assert.rejects(() => assertNoSourceMaps(dir), /must contain no source maps/u);
});

test('assertSelfContained and assertAssetsBesideReferences enforce bundle isolation and worker colocation', () => {
  const okMeta = {
    outputs: {
      'dist/chunks/flag-1.js': {
        inputs: { 'lyra-cdn-shim:pdfjs-dist': {} },
        imports: [
          { external: false, path: './other.js' },
          { external: true, path: '../vendor/lyra-flags/index.js' },
        ],
      },
      'dist/lyra-ui.loader.js': {
        inputs: { 'scripts/lyra-ui.loader.mjs': {} },
        imports: [{ external: false, path: './chunks/flag-1.js' }],
      },
    },
  };
  const outputPath = (file) => file.replace(/^dist\//u, '');
  assert.doesNotThrow(() => assertSelfContained(okMeta, outputPath));
  assert.doesNotThrow(() => assertAssetsBesideReferences(okMeta, outputPath));

  assert.throws(() => assertSelfContained({
    outputs: { 'dist/chunks/a.js': { imports: [{ external: true, path: 'bare-pkg' }] } },
  }, outputPath), /every dependency must be bundled/u);
  assert.throws(() => assertSelfContained({
    outputs: { 'dist/root.js': { imports: [{ external: true, path: '../vendor/lyra-flags/index.js' }] } },
  }, outputPath), /every dependency must be bundled/u);
  assert.throws(() => assertAssetsBesideReferences({
    outputs: { 'dist/root.js': { inputs: { 'lyra-cdn-shim:pdfjs-dist': {} } } },
  }, outputPath), /worker shim landed outside chunks/u);
});

test('assertWasmAssetsBesideReferences verifies every relative .wasm URL resolves to a valid binary', async context => {
  const dir = mkdtempSync(join(tmpdir(), 'lyra-cdn-wasm-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const chunks = join(dir, 'chunks');
  mkdirSync(chunks, { recursive: true });
  writeFileSync(join(chunks, 'note.txt'), 'new URL("ignored.wasm", import.meta.url)\n');
  writeFileSync(join(chunks, 'shaper.js'), 'export const u = new URL("harfbuzz.wasm", import.meta.url);\n');
  await assert.rejects(() => assertWasmAssetsBesideReferences(dir), /asset is missing beside it/u);

  writeFileSync(join(chunks, 'harfbuzz.wasm'), 'corrupted-utf8');
  await assert.rejects(() => assertWasmAssetsBesideReferences(dir), /not a valid WebAssembly binary/u);

  writeFileSync(join(chunks, 'harfbuzz.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
  await assert.doesNotReject(() => assertWasmAssetsBesideReferences(dir));

  writeFileSync(join(chunks, 'escape.js'), 'export const u = new URL("../../outside.wasm", import.meta.url);\n');
  await assert.rejects(() => assertWasmAssetsBesideReferences(dir), /asset is missing beside it/u);
});

test('vendorFlags fails closed when any generated flag loader directory is missing or empty', async context => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-cdn-flags-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const outdir = join(root, 'out');
  const packagesDir = join(root, 'packages');
  const flagsDir = join(packagesDir, 'lyra-flags');
  mkdirSync(join(flagsDir, 'flags', 'loaders'), { recursive: true });
  await assert.rejects(() => vendorFlags(outdir, packagesDir), /generated lyra-flags loaders/u);

  writeFileSync(join(flagsDir, 'flags', 'loaders', 'fr.js'), 'export default "";\n');
  mkdirSync(join(flagsDir, 'flags', 'detailed', 'loaders'), { recursive: true });
  await assert.rejects(() => vendorFlags(outdir, packagesDir), /generated lyra-flags loaders/u);

  writeFileSync(join(flagsDir, 'flags', 'detailed', 'loaders', 'fr.js'), 'export default "";\n');
  await assert.rejects(() => vendorFlags(outdir, packagesDir), /generated lyra-flags loaders/u);
});

test('renderNotices skips internal packages and shims, escapes code fences, and falls back without a license file', context => {
  const dir = mkdtempSync(join(tmpdir(), 'lyra-cdn-notices-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const nm = join(dir, 'node_modules');
  const fenced = join(nm, 'alpha');
  const bare = join(nm, 'beta');
  const internal = join(nm, '@aceshooting', 'helper');
  for (const pkg of [fenced, bare, internal]) mkdirSync(pkg, { recursive: true });
  writeFileSync(join(fenced, 'package.json'), JSON.stringify({ name: 'alpha', version: '1.0.0', license: 'MIT' }));
  writeFileSync(join(fenced, 'LICENSE.md'), 'MIT ```code``` text\n');
  writeFileSync(join(bare, 'package.json'), JSON.stringify({ name: 'beta', version: '2.0.0', license: { type: 'Custom' } }));
  writeFileSync(join(internal, 'package.json'), JSON.stringify({ name: '@aceshooting/helper', version: '1.0.0', license: 'MIT' }));

  const text = renderNotices({
    inputs: {
      'lyra-cdn-shim:pdfjs-dist': {},
      'node_modules/alpha/index.js': {},
      'node_modules/alpha/other.js': {},
      'node_modules/@aceshooting/helper/index.js': {},
    },
  }, dir, [bare]);
  assert.match(text, /## alpha 1\.0\.0\n\nLicense: MIT\n\n```text\nMIT '''code''' text\n```/u);
  assert.match(text, /## beta 2\.0\.0\n\nLicense: see the package\n\n```text\nNo license file ships with this package; its declared license is see the package\.\n```/u);
  assert.equal(text.includes('@aceshooting/helper'), false);
});

test('buildCdn produces a self-contained single-tslib bundle atomically and cleans staging on failure', async context => {
  const scratch = mkdtempSync(join(tmpdir(), 'lyra-cdn-build-'));
  context.after(() => rmSync(scratch, { recursive: true, force: true }));
  symlinkSync(join(packageDir, 'scripts'), join(scratch, 'scripts'), 'junction');

  const summary = await buildCdn(scratch, uiDir);
  assert.ok(summary.chunks > 0 && summary.bytes > 0);
  assert.equal(summary.relative, 'dist');
  assert.equal(existsSync(join(scratch, 'dist', 'lyra-live.js')), true);
  assert.equal(existsSync(join(scratch, 'dist', 'lyra-docs-xlsx.js')), true);
  for (const sheet of ['looks/material.css', 'surfaces/glass.css', 'preferences.css', 'reservations.css', 'palette.css', 'tokens-root.css']) {
    assert.equal(existsSync(join(scratch, 'dist', sheet)), true, `dist/${sheet} must ship`);
  }
  assert.equal(existsSync(join(scratch, 'dist', 'vendor', 'lyra-flags', 'standard-bulk.js')), true);
  const wasm = readFileSync(join(scratch, 'dist', 'chunks', 'harfbuzz.wasm'));
  assert.deepEqual([...wasm.subarray(0, 4)], [0x00, 0x61, 0x73, 0x6d], 'harfbuzz.wasm must be copied as binary');
  const notices = readFileSync(join(scratch, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  assert.equal(notices.match(/^## tslib /gmu)?.length, 1, 'tslib must be bundled once');

  // SSR/Node safety: importing the bundled loader without a DOM resolves cleanly.
  assert.equal(typeof globalThis.document, 'undefined');
  const loader = await import(pathToFileURL(join(scratch, 'dist', 'lyra-ui.loader.js')).href);
  assert.deepEqual(await loader.discover(), []);
  assert.deepEqual(await loader.start(), []);
  assert.doesNotThrow(() => loader.stop());

  // A failed build cleans up its staging directory and preserves the existing dist.
  const broken = mkdtempSync(join(tmpdir(), 'lyra-cdn-fail-'));
  context.after(() => rmSync(broken, { recursive: true, force: true }));
  mkdirSync(join(broken, 'dist'));
  writeFileSync(join(broken, 'dist', 'sentinel.txt'), 'kept');
  await assert.rejects(() => buildCdn(broken, uiDir));
  assert.equal(readFileSync(join(broken, 'dist', 'sentinel.txt'), 'utf8'), 'kept');
  assert.deepEqual(readdirSync(broken), ['dist'], 'no staging directory or notices remain');

  // The catalogs are the compact ones npm consumers get, never lyra-ui's raw build output.
  const chunks = readdirSync(join(scratch, 'dist', 'chunks'))
    .filter(name => name.endsWith('.js'))
    .map(name => readFileSync(join(scratch, 'dist', 'chunks', name), 'utf8'));
  const tables = readdirSync(join(scratch, 'dist', 'chunks')).filter(name => name.startsWith('catalog-keys-'));
  assert.ok(tables.some(name => chunks.filter(source => source.includes(name)).length > 1),
    'several locale slices should reference the same key table');
  const bundled = chunks.filter(text => text.includes('Kopiraj'));
  assert.ok(chunks.some(text => text.includes('複製')), 'the Traditional Chinese catalog uses literal UTF-8');
  assert.ok(bundled.length > 0, 'the Serbian Latin catalog is bundled');
  assert.ok(bundled.some(text => /\.split\((["'`]) \1\)/u.test(text)), 'in its compact form');
  assert.deepEqual(readdirSync(scratch).sort(), ['THIRD_PARTY_NOTICES.md', 'dist', 'scripts']);
});

test('buildMissingCompanions builds only companions whose dist directory is absent and generates missing flag loaders', context => {
  const dir = mkdtempSync(join(tmpdir(), 'lyra-cdn-companions-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'lyra-gen', 'dist'), { recursive: true });
  mkdirSync(join(dir, 'lyra-map', 'dist'), { recursive: true });
  const built = [];
  buildMissingCompanions(dir, (cmd, args) => built.push([cmd, ...args]));
  assert.deepEqual(built, [
    ['pnpm', '--filter', '@aceshooting/lyra-translations', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-docs', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-live', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-3d', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-flags', 'generate'],
  ]);

  for (const rel of ['flags/loaders', 'flags/detailed/loaders', 'flags/compact/loaders']) {
    const full = join(dir, 'lyra-flags', rel);
    mkdirSync(full, { recursive: true });
    writeFileSync(join(full, 'fr.js'), 'export default "";\n');
  }
  const second = [];
  buildMissingCompanions(dir, (cmd, args) => second.push([cmd, ...args]));
  assert.deepEqual(second, [
    ['pnpm', '--filter', '@aceshooting/lyra-translations', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-docs', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-live', 'build'],
    ['pnpm', '--filter', '@aceshooting/lyra-3d', 'build'],
  ]);
});

test('a build of another checkout reads nothing from this workspace', async context => {
  const other = mkdtempSync(join(tmpdir(), 'lyra-cdn-other-'));
  context.after(() => rmSync(other, { recursive: true, force: true }));
  const packages = join(other, 'packages');
  const ui = join(packages, 'lyra-ui');
  const root = join(packages, 'lyra-cdn');
  for (const directory of [ui, root]) mkdirSync(directory, { recursive: true });
  writeFileSync(join(ui, 'package.json'), '{}');
  const built = [];
  await assert.rejects(() => buildCdn(root, ui, { run: (_command, args, { cwd }) => built.push([args[1], cwd]) }),
    error => error.code === 'ENOENT' && error.path === join(packages, 'lyra-flags', 'package.json'));
  assert.deepEqual([...new Set(built.map(([, cwd]) => cwd))], [packages], 'missing companions are built beside that checkout');
  assert.equal(built.length, 7);

  mkdirSync(join(packages, 'lyra-flags'));
  writeFileSync(join(packages, 'lyra-flags', 'package.json'), '{"exports":{}}');
  assert.throws(() => createRequire(join(ui, 'package.json')).resolve('tslib/package.json'));
  await assert.rejects(() => buildCdn(root, ui, { run: () => {} }), { code: 'MODULE_NOT_FOUND' }, 'npm packages resolve from that checkout');
  assert.deepEqual(readdirSync(root), []);
});

test('build CLI builds the named package directory and leaves the workspace package alone', context => {
  const scratch = mkdtempSync(join(tmpdir(), 'lyra-cdn-cli-'));
  context.after(() => rmSync(scratch, { recursive: true, force: true }));
  symlinkSync(join(packageDir, 'scripts'), join(scratch, 'scripts'), 'junction');
  const stamp = () => ['dist', 'THIRD_PARTY_NOTICES.md'].map(name => {
    const file = join(packageDir, name);
    return existsSync(file) ? `${statSync(file).ino}:${statSync(file).mtimeMs}` : undefined;
  });
  const before = stamp();
  const out = execFileSync(process.execPath, [join(packageDir, 'scripts', 'build.mjs'), scratch], { encoding: 'utf8' });
  assert.match(out, /^Single-script CDN build: \d+ JavaScript files, [\d,]+ bytes in dist\.\n$/mu);
  assert.equal(existsSync(join(scratch, 'dist', 'lyra-ui.loader.js')), true);
  assert.deepEqual(stamp(), before);
});

test('a failed swap puts the previous output back', async context => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-cdn-swap-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = join(root, 'staging'), target = join(root, 'dist');
  mkdirSync(staging);
  const refuse = (from, to) => { if (from === staging) throw new Error('swap refused'); renameSync(from, to); };
  await assert.rejects(replaceDirectory(staging, target, refuse), /swap refused/u);
  assert.equal(existsSync(target), false, 'nothing to put back');
  mkdirSync(target);
  writeFileSync(join(target, 'kept.js'), '');
  await assert.rejects(replaceDirectory(staging, target, refuse), /swap refused/u);
  assert.deepEqual(readdirSync(target), ['kept.js']);
  await replaceDirectory(staging, target);
  assert.deepEqual(readdirSync(root), ['dist']);
  assert.deepEqual(readdirSync(target), []);
});
