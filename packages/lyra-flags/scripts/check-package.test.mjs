import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkFlagsPackage } from './check-package.mjs';
import { packageDir, put } from './test-support.mjs';

const real = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));

function repository(context, edit = () => {}, missing) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-flags-contract-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = structuredClone(real);
  const own = join(root, 'packages/lyra-flags');
  edit(manifest, own);
  put(join(root, 'package.json'), JSON.stringify({ packageManager: real.packageManager }));
  put(join(own, 'package.json'), JSON.stringify(manifest));
  for (const file of [...real.files, 'README.md']) if (file !== missing) put(join(own, file), '');
  return root;
}

test('the committed package meets the contract through the API and the command line', context => {
  checkFlagsPackage();
  checkFlagsPackage(repository(context));
  assert.equal(execFileSync(process.execPath, [join(packageDir, 'scripts/check-package.mjs')], { encoding: 'utf8' }),
    'lyra-flags package contract passed.\n');
});

for (const [label, edit, expected] of [
  ['a private package', manifest => { manifest.private = true; }, /must be publishable/u],
  ['a runtime dependency', manifest => { manifest.dependencies = { svgo: '4' }; }, /plain modules only/u],
  ['an artwork entry that refuses a query', manifest => { delete manifest.exports['./flags/*']; manifest.exports['./flags/*.svg'] = './flags/*.svg'; }, /Every entry names/u],
  ['a removed entry', manifest => { delete manifest.exports['./standard/bulk']; }, /Every entry names/u],
  ['an entry pointing at another tier', manifest => { manifest.exports['./standard/bulk'].default = './standard.js'; }, /Every entry names/u],
  ['a pack that keeps contributor scripts', manifest => { manifest.scripts.prepack = 'pnpm run generate'; }, /packed-manifest/u],
  ['an unpublished module', (_manifest, own) => put(join(own, 'stray.js'), ''), /Every root module is published/u],
]) {
  test(`refuses ${label}`, context => assert.throws(() => checkFlagsPackage(repository(context, edit)), expected));
}

test('Node resolves the artwork with and without a query, and refuses the loader modules', () => {
  const resolve = subpath => import.meta.resolve(`@aceshooting/lyra-flags/flags/${subpath}`);
  for (const file of ['fr.svg', 'detailed/es.svg', 'compact/es.webp']) {
    for (const query of ['', '?url']) assert.ok(resolve(file + query).endsWith(`/lyra-flags/flags/${file}${query}`), file + query);
  }
  for (const file of [
    'generated.js',
    'generated.d.ts',
    'generated-compact.js',
    'eager.js',
    'eager-compact.js',
    'loaders/fr.js',
    'compact/loaders/es.js',
    'detailed/loaders/es.js',
  ]) {
    for (const query of ['', '?url', '?raw']) {
      assert.throws(() => resolve(file + query), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }, file + query);
    }
  }
});

test('refuses a listed file that does not exist', context => {
  assert.throws(() => checkFlagsPackage(repository(context, undefined, 'standard-bulk.d.ts')), /standard-bulk\.d\.ts is published but missing/u);
});
