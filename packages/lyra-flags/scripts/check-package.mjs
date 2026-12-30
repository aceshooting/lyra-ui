// Publishable package contract for @aceshooting/lyra-flags.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

const defaultRepoRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)), '../..');

/** Every typed entry: its export subpath and the module stem that implements and declares it. */
const ENTRIES = Object.freeze({
  '.': 'index',
  './standard': 'standard',
  './standard/bulk': 'standard-bulk',
  './compact': 'compact',
  './compact/bulk': 'compact-bulk',
  './detailed': 'detailed',
});

export function checkFlagsPackage(repoRoot = defaultRepoRoot) {
  const own = path.join(repoRoot, 'packages/lyra-flags');
  const json = (file) => JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8'));
  const manifest = json('packages/lyra-flags/package.json');

  assert.equal(manifest.name, '@aceshooting/lyra-flags');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.license, 'SEE LICENSE IN README.md');
  assert.equal(manifest.private, undefined, 'The flags package must be publishable');
  assert.equal(manifest.engines?.node, '>=22');
  assert.equal(manifest.packageManager, json('package.json').packageManager);
  assert.deepEqual(manifest.publishConfig, { access: 'public' });
  assert.equal(manifest.repository?.directory, 'packages/lyra-flags');
  assert.equal(manifest.sideEffects, false);
  assert.equal(manifest.dependencies, undefined, 'The flags package ships assets and plain modules only');
  assert.equal(manifest.main, './index.js');
  assert.equal(manifest.types, './index.d.ts');
  assert.equal(manifest.scripts?.prepack, 'pnpm run generate && node ../lyra-ui/scripts/packed-manifest.mjs strip');
  assert.equal(manifest.scripts?.postpack, 'node ../lyra-ui/scripts/packed-manifest.mjs restore');

  // webpack and Node match an entry with the query in place, so `./flags/*.svg` would refuse `fr.svg?url`.
  // Prefix-blocking the internal loader and generated modules keeps query strings from falling through to `./flags/*`.
  const expected = {
    './flags/loaders/*': null,
    './flags/compact/loaders/*': null,
    './flags/detailed/loaders/*': null,
    './flags/generated*': null,
    './flags/eager*': null,
    './flags/*.js': null,
    './flags/*.d.ts': null,
    './flags/*': './flags/*',
    './package.json': './package.json',
  };
  for (const [subpath, stem] of Object.entries(ENTRIES)) expected[subpath] = { types: `./${stem}.d.ts`, default: `./${stem}.js` };
  assert.deepEqual(manifest.exports, expected, 'Every entry names its own module and declaration');

  const published = [
    'flags', 'bulk-loader.js', 'CHANGELOG.md', 'THIRD_PARTY_NOTICES.md',
    ...Object.values(ENTRIES).flatMap((stem) => [`${stem}.js`, `${stem}.d.ts`]),
  ];
  assert.deepEqual([...manifest.files].sort(), published.sort());
  for (const file of [...published, 'README.md']) assert.ok(existsSync(path.join(own, file)), `${file} is published but missing`);
  const modules = readdirSync(own).filter((name) => name.endsWith('.js'));
  assert.deepEqual(modules.filter((name) => !manifest.files.includes(name)), [], 'Every root module is published');
}

if (isMainModule(import.meta.url)) {
  checkFlagsPackage();
  console.log('lyra-flags package contract passed.');
}
