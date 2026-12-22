import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const provenance = JSON.parse(await readFile(resolve(root, 'dist/provenance.json'), 'utf8'));
assert.equal(manifest.name, '@aceshooting/lyra-map');
assert.equal(provenance.version, JSON.parse(await readFile(resolve(root, 'UPSTREAM.json'), 'utf8')).version);
// The reviewed changed-file list is a tracked fixture the build rewrites, so a source change shows in the diff.
assert.deepEqual(provenance.changedSourceFiles, JSON.parse(await readFile(resolve(root, 'scripts/changed-source-files.json'), 'utf8')));
assert.ok(provenance.modules.length < 700);
for (const module of provenance.modules) {
  assert.ok(!module.file.includes('node_modules'));
  assert.ok(!module.file.includes('..'));
  const code = await readFile(resolve(root, 'dist', module.file), 'utf8');
  assert.ok(!code.includes('sourceMappingURL='));
  assert.ok(!/\/(?:home|mnt|Users)\//.test(code), 'Generated modules must not contain workspace paths');
}
for (const entry of Object.values(manifest.exports)) {
  for (const path of typeof entry === 'string' ? [entry] : Object.values(entry)) await readFile(resolve(root, path));
}
const actual = await import(new URL('../dist/index.mjs', import.meta.url));
const upstream = await import('maplibre-gl');
for (const name of Object.keys(upstream)) assert.ok(name in actual, `Missing upstream runtime export ${name}`);
assert.equal(typeof actual.Map.prototype.prepareFeatures, 'function');
assert.equal(typeof actual.Map.prototype.addPreparedFeatures, 'function');
assert.equal(typeof actual.prepareStyle, 'function');
for (const [key, entry] of Object.entries(manifest.exports)) {
  if (typeof entry === 'object' && 'import' in entry) assert.equal(entry.default, entry.import, `Export ${key} needs a default condition beside import`);
}
assert.deepEqual(manifest.exports['./scene'], { types: './dist/scene.d.ts', import: './dist/scene.mjs', default: './dist/scene.mjs' });
assert.deepEqual(manifest.exports['./pmtiles'], { types: './dist/pmtiles.d.ts', import: './dist/pmtiles.mjs', default: './dist/pmtiles.mjs' });
const scene = await import(new URL('../dist/scene.mjs', import.meta.url));
assert.deepEqual(Object.keys(scene), ['createSceneBridge', 'createSceneLayer']);
assert.equal(typeof scene.createSceneBridge, 'function');
assert.equal(typeof scene.createSceneLayer, 'function');
const pmtiles = await import(new URL('../dist/pmtiles.mjs', import.meta.url));
assert.equal(typeof pmtiles.parsePmtilesUrl, 'function');
assert.equal(typeof pmtiles.createPmtilesProtocolHandler, 'function');
assert.equal(typeof pmtiles.registerPmtilesProtocol, 'function');
for (const name of ['createSceneBridge', 'withNativeTerrainHookScope', 'captureNativeTerrainAuthority', 'assertNativeTerrainAuthority', 'registerPmtilesProtocol', 'createPmtilesProtocolHandler', 'parsePmtilesUrl'])
  assert.ok(!Object.hasOwn(actual, name), `Unexpected default map export ${name}`);
for (const file of ['scene.d.ts', 'scene-entry.d.ts']) await readFile(resolve(root, 'dist/types', file));
assert.ok((await readdir(resolve(root, 'dist'))).includes('map.css'));
// The renderer also bundles dependencies that can change on a lockfile-only update.
const notices = await readFile(resolve(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
const renderer = import.meta.resolve('maplibre-gl');
const readManifest = async (name) => JSON.parse(await readFile(findPackageJSON(name, renderer), 'utf8'));
const packages = Object.entries(manifest.dependencies).filter(([, version]) => /^\d+\.\d+\.\d+$/.test(version));
const map = await readManifest('maplibre-gl');
packages.push([map.name, map.version]);
for (const name of Object.keys(map.dependencies)) {
  if (!name.startsWith('@types/')) packages.push([name, (await readManifest(name)).version]);
}
for (const [name, version] of packages) {
  const heading = new RegExp(`^## ${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} (\\S+)$`, 'm').exec(notices);
  assert.equal(heading?.[1], version, `THIRD_PARTY_NOTICES.md must name ${name} ${version}`);
}
console.log('Map package exports, provenance, and generated module checks passed.');
