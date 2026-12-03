import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const provenance = JSON.parse(await readFile(resolve(root, 'dist/provenance.json'), 'utf8'));
assert.equal(manifest.name, '@aceshooting/lyra-map');
assert.equal(provenance.version, '6.20.0');
assert.deepEqual(provenance.changedSourceFiles, [
  'camera/camera_math_factory.ts',
  'camera/camera_motions_factory.ts',
  'camera/camera_solver_factory.ts',
  'camera/project_camera.ts',
  'data/bucket/symbol_bucket.ts',
  'geo/projection/projection_factory.ts',
  'render/image_atlas.ts',
  'render/image_manager.ts',
  'render/painter.ts',
  'render/subdivision.ts',
  'render/subdivision_granularity_settings.ts',
  'shaders/shaders.ts',
  'source/load_tilejson.ts',
  'source/protocol_crud.ts',
  'source/source.ts',
  'source/worker.ts',
  'source/worker_tile.ts',
  'style/create_style_layer.ts',
  'style/load_sprite.ts',
  'style/pauseable_placement.ts',
  'style/style.ts',
  'tile/tile.ts',
  'tile/tile_id.ts',
  'ui/control/geolocate_control.ts',
  'ui/map.ts',
  'util/actor_messages.ts',
  'util/config.ts',
  'util/smart_wrap.ts',
  'util/web_worker.ts',
  'util/web_worker_transfer.ts',
  'webgl/draw/draw_custom.ts',
  'webgl/draw/draw_layer_composite.ts',
  'webgl/draw/draw_terrain.ts',
  'webgl/draw/index.ts',
  'webgl/program/program_uniforms.ts',
  'webgl/render_to_texture.ts',
]);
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
assert.deepEqual(manifest.exports['./scene'], { types: './dist/scene.d.ts', import: './dist/scene.mjs' });
const scene = await import(new URL('../dist/scene.mjs', import.meta.url));
assert.deepEqual(Object.keys(scene), ['createSceneBridge', 'createSceneLayer']);
assert.equal(typeof scene.createSceneBridge, 'function');
assert.equal(typeof scene.createSceneLayer, 'function');
for (const name of ['createSceneBridge', 'withNativeTerrainHookScope', 'captureNativeTerrainAuthority', 'assertNativeTerrainAuthority'])
  assert.ok(!Object.hasOwn(actual, name), `Unexpected default map export ${name}`);
for (const file of ['scene.d.ts', 'scene-entry.d.ts']) await readFile(resolve(root, 'dist/types', file));
assert.ok((await readdir(resolve(root, 'dist'))).includes('map.css'));
// The shipped notices name each exactly pinned runtime dependency by version; a dependency bump
// that forgets the notice would misstate what the package installs.
const notices = await readFile(resolve(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
for (const [name, version] of Object.entries(manifest.dependencies)) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) continue;
  const heading = new RegExp(`^## ${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} (\\S+)$`, 'm').exec(notices);
  assert.equal(heading?.[1], version, `THIRD_PARTY_NOTICES.md must name ${name} ${version}`);
}
console.log('Map package exports, provenance, and generated module checks passed.');
