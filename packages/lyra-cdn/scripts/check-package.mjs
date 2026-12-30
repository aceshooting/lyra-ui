// Publishable package contract for @aceshooting/lyra-cdn.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';
import { CDN_COMPANIONS, CDN_STYLESHEETS } from './build.mjs';

const defaultRepoRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)), '../..');

export function checkCdnPackage(repoRoot = defaultRepoRoot) {
  const read = (file) => readFileSync(path.join(repoRoot, file), 'utf8');
  const manifest = JSON.parse(read('packages/lyra-cdn/package.json'));
  const ui = JSON.parse(read('packages/lyra-ui/package.json'));
  const root = JSON.parse(read('package.json'));

  assert.equal(manifest.name, '@aceshooting/lyra-cdn');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.private, undefined, 'The CDN package must be publishable');
  assert.equal(manifest.engines?.node, '>=22');
  assert.equal(manifest.packageManager, root.packageManager);
  assert.deepEqual(manifest.publishConfig, { access: 'public' });
  assert.equal(manifest.repository?.directory, 'packages/lyra-cdn');
  assert.equal(manifest.sideEffects, true);
  assert.equal(manifest.jsdelivr, './dist/lyra-ui.loader.js');
  assert.equal(manifest.unpkg, './dist/lyra-ui.loader.js');
  assert.deepEqual(manifest.files, ['dist', 'README.md', 'CHANGELOG.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']);
  assert.equal(manifest.version, ui.version, 'Versions move with lyra-ui through the changeset fixed group');
  assert.equal(manifest.dependencies, undefined, 'The CDN build bundles its runtime dependencies into dist');
  assert.equal(manifest.devDependencies?.esbuild, undefined, 'Reuses workspace esbuild without declaring a separate copy');
  for (const name of ['lyra-ui', 'lyra-flags', ...CDN_COMPANIONS]) {
    assert.equal(
      manifest.devDependencies?.[`@aceshooting/${name}`],
      'workspace:*',
      `devDependencies must declare @aceshooting/${name}: workspace:* so recursive workspace builds order it before lyra-cdn`,
    );
  }
  const uiCssExports = Object.entries(ui.exports ?? {})
    .filter(([specifier]) => specifier.endsWith('.css'))
    .map(([specifier, target]) => [(target.default ?? target).replace(/^\.\/dist\//u, ''), specifier.slice(2)])
    .sort(([a], [b]) => a.localeCompare(b));
  assert.deepEqual(
    [...CDN_STYLESHEETS].sort(([a], [b]) => a.localeCompare(b)),
    uiCssExports,
    'CDN_STYLESHEETS must mirror every public CSS export of @aceshooting/lyra-ui',
  );
  const expectedExports = [
    './lyra-ui.loader.js',
    './lyra-gen.js',
    './lyra-docs.js',
    './lyra-docs-xlsx.js',
    './lyra-live.js',
    './phone-numbers.js',
    ...CDN_STYLESHEETS.map(([, to]) => `./${to}`),
    './docx-editor.css',
    './package.json',
  ];
  assert.deepEqual(Object.keys(manifest.exports ?? {}).sort(), [...expectedExports].sort());
  for (const entry of expectedExports.filter(name => name.endsWith('.css'))) {
    assert.deepEqual(manifest.exports[entry], { types: './dist/side-effect-only.d.ts', default: `./dist/${entry.slice(2)}` });
  }
  assert.equal(manifest.exports['./package.json'], './package.json');
  assert.ok(read('packages/lyra-cdn/README.md').includes('lyra-ui.loader.js'), 'README documents the loader entry');
}

if (isMainModule(import.meta.url)) {
  checkCdnPackage();
  console.log('lyra-cdn package contract passed.');
}
