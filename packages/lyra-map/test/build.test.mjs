import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as buildVite, createLogger } from 'vite';
import { createScratchPackage } from '../scripts/scratch-package.mjs';
import { CHANGED_SOURCE_FILES, upstreamRoot } from './pinned-upstream.mjs';
import { relocateUpstream } from './relocated-upstream.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const exists = (file) => access(file).then(() => true, () => false);
const text = (directory, file) => readFile(join(directory, file), 'utf8');
const pin = JSON.parse(await text(packageRoot, 'UPSTREAM.json'));
const controls = {
  attribution: 'AttributionControl',
  navigation: 'NavigationControl',
  geolocate: 'GeolocateControl',
  scale: 'ScaleControl',
  fullscreen: 'FullscreenControl',
  terrain: 'TerrainControl',
  globe: 'GlobeControl',
  logo: 'LogoControl',
};

function build(directory) {
  return spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: directory, encoding: 'utf8' });
}

let built;
let result;
let provenance;
before(async () => {
  built = await createScratchPackage();
  result = build(built.directory);
  assert.equal(result.status, 0, result.stderr);
  provenance = JSON.parse(await text(built.directory, 'dist/provenance.json'));
});
after(() => built?.remove());

test('builds the engine from the pinned source and reports what it generated', () => {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `Built ${provenance.modules.length} engine modules from MapLibre ${pin.version}.\n`);
});

test('the root and worker entries point into the content-addressed module graph', async () => {
  const files = new Set(provenance.modules.map((module) => module.file));
  const root = /^export \* from '\.\/(modules\/index-[\w-]+\.mjs)';\n$/u.exec(await text(built.directory, 'dist/index.mjs'));
  assert.ok(root && files.has(root[1]), 'the root re-exports a generated module');
  const worker = /^import '\.\/(modules\/worker-[\w-]+\.mjs)';\n$/u.exec(await text(built.directory, 'dist/worker.mjs'));
  assert.ok(worker && files.has(worker[1]), 'the worker entry imports a generated module');
});

test('an unused renderer loader needs no worker plugin and emits no asset warnings', async () => {
  const consumerRoot = await mkdtemp(join(tmpdir(), 'lyra-map-unused-consumer-'));
  try {
    const scope = join(consumerRoot, 'node_modules/@aceshooting');
    await mkdir(scope, { recursive: true });
    await symlink(built.directory, join(scope, 'lyra-map'), 'dir');
    await writeFile(join(consumerRoot, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    await writeFile(join(consumerRoot, 'index.html'), '<script type="module" src="/main.js"></script>');
    await writeFile(join(consumerRoot, 'renderer.js'),
      "export const loadRenderer = () => import('@aceshooting/lyra-map');\n");
    await writeFile(join(consumerRoot, 'main.js'),
      "import { loadRenderer } from './renderer.js';\nglobalThis.unusedRendererProbe = true;\n");
    const warnings = [];
    const logger = createLogger('silent');
    logger.warn = logger.warnOnce = message => warnings.push(message);
    const consumer = await buildVite({
      configFile: false, root: consumerRoot, customLogger: logger,
      build: { write: false },
    });
    assert.deepEqual(warnings, [], 'an unconfigured, unused renderer has no asset request to resolve');
    assert.ok(!Array.isArray(consumer) && consumer.output);
    assert.deepEqual(consumer.output.filter(item => item.type === 'asset').map(item => item.fileName), ['index.html']);
    const entry = consumer.output.find(item => item.type === 'chunk' && item.isEntry);
    assert.ok(entry, 'the consumer entry is emitted');
    assert.match(entry.code, /unusedRendererProbe/u);
    assert.deepEqual(entry.imports, [], 'the entry does not load a renderer or worker');
    assert.deepEqual(entry.dynamicImports, [], 'the unused loader is removed from the entry');
    assert.ok(!entry.code.includes('__LYRA_MODULAR_WORKER_BRIDGE__'));
  } finally {
    await rm(consumerRoot, { recursive: true, force: true });
  }
});

test('importing only createSceneLayer from @aceshooting/lyra-map/scene tree-shakes bridge, glyph, gl-state and completion', async () => {
  const consumerRoot = await mkdtemp(join(tmpdir(), 'lyra-map-scene-layer-consumer-'));
  try {
    const scope = join(consumerRoot, 'node_modules/@aceshooting');
    await mkdir(scope, { recursive: true });
    await symlink(built.directory, join(scope, 'lyra-map'), 'dir');
    await writeFile(join(consumerRoot, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    await writeFile(join(consumerRoot, 'entry.js'),
      "export const loadLayer = () => import('@aceshooting/lyra-map/scene').then(({ createSceneLayer }) => createSceneLayer);\n");
    const consumer = await buildVite({
      configFile: false, root: consumerRoot, logLevel: 'silent',
      build: {
        write: false,
        minify: false,
        rolldownOptions: {
          input: join(consumerRoot, 'entry.js'),
          preserveEntrySignatures: 'strict',
        },
      },
    });
    assert.ok(!Array.isArray(consumer) && consumer.output);
    const allCode = consumer.output.filter(item => item.type === 'chunk').map(chunk => chunk.code).join('\n');
    assert.match(allCode, /createSceneLayer/u);
    for (const forbidden of ['createSceneBridge', 'createSceneGlyphRenderer', 'createTerrainNativeBatch', 'createSceneCompletionOwner', 'three-model']) {
      assert.equal(allCode.includes(forbidden), false, `scene layer bundle must tree-shake ${forbidden}`);
    }
  } finally {
    await rm(consumerRoot, { recursive: true, force: true });
  }
});

test('each control has a granular entry and a declaration that reuses the root types', async () => {
  const files = new Set(provenance.modules.map((module) => module.file));
  assert.deepEqual((await readdir(join(built.directory, 'dist/controls'))).sort(),
    Object.keys(controls).flatMap((name) => [`${name}.d.ts`, `${name}.mjs`]).sort());
  for (const [name, exported] of Object.entries(controls)) {
    const entry = new RegExp(`^export \\{${exported}\\} from '\\.\\./(modules/control-${name}-[\\w-]+\\.mjs)';\\n$`, 'u')
      .exec(await text(built.directory, `dist/controls/${name}.mjs`));
    assert.ok(entry && files.has(entry[1]), `${name} entry loads its own module`);
    assert.equal(await text(built.directory, `dist/controls/${name}.d.ts`), `export {${exported}} from '../index.js';\n`);
  }
});

test('geolocation keeps marker camera math without importing tile transfer or projection preparation', () => {
  const modules = new Map(provenance.modules.map(module => [module.file, module]));
  const pending = [...modules.keys()].filter(name => name.startsWith('modules/control-geolocate-'));
  assert.equal(pending.length, 1);
  const reached = new Set();
  while (pending.length) {
    const name = pending.pop();
    if (reached.has(name)) continue;
    reached.add(name);
    const module = modules.get(name);
    pending.push(...module.imports, ...module.dynamicImports);
  }
  const names = [...reached];
  assert.ok(names.some(name => name.startsWith('modules/mercator_camera_math-')));
  for (const feature of ['web_worker_transfer', 'covering_tiles_details_provider_factory',
    'vertical_perspective_camera_motions', 'vertical_perspective_camera_solver']) {
    assert.ok(!names.some(name => name.startsWith(`modules/${feature}-`)), feature);
  }
});

test('marker world wrapping agrees with the rendered projection, including both sides of the globe transition', async () => {
  async function loadModule(name) {
    const module = provenance.modules.find(module => module.file.startsWith(`modules/${name}-`));
    return import(pathToFileURL(join(built.directory, 'dist', module.file)).href);
  }
  const { smartWrap } = await loadModule('smart_wrap');
  const { getCoveringTilesDetailsProvider } = await loadModule('covering_tiles_details_provider_factory');
  const { LngLat } = await loadModule('lng_lat');
  const location = new LngLat(540, 10);
  const mercator = { projection: 'mercator', center: location };
  const verticalPerspective = { projection: 'vertical-perspective', center: location };
  const globe = { projection: 'globe', mercator, verticalPerspective, center: location };
  for (const camera of [mercator, verticalPerspective, { ...globe, globeness: 1 },
    { ...globe, globeness: 0.5 }, { ...globe, globeness: 0 }]) {
    const expected = getCoveringTilesDetailsProvider(camera).allowWorldCopies() ? location : location.wrap();
    assert.equal(smartWrap(location, null, camera, {}).lng, expected.lng);
    assert.equal(smartWrap(location, null, camera, {}, true).lng, location.wrap().lng);
  }
});

test('publishes declarations that describe the asynchronous preparation API', async () => {
  const declarations = await text(built.directory, 'dist/index.d.ts');
  assert.ok(declarations.startsWith('/// <reference types="geojson" />\n'), 'consumers need no ambient GeoJSON setup');
  for (const signature of [
    'setState(nextState: StyleSpecification, options?: StyleSwapOptions & StyleSetterOptions): Promise<boolean>;',
    '_load(json: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions, previousStyle?: StyleSpecification): Promise<void>;',
    '_updateDiff(style: StyleSpecification, options?: StyleSwapOptions & StyleOptions): Promise<void>;',
    'prepareFeatures(requirements: MapFeatureRequirements, options?: MapFeaturePreparationOptions): Promise<void>;',
    'addPreparedFeatures(descriptors: MapPreparedFeatures, options?: MapFeaturePreparationOptions): Promise<this>;',
  ]) assert.ok(declarations.includes(signature), signature);
  for (const replaced of [
    'setState(nextState: StyleSpecification, options?: StyleSwapOptions & StyleSetterOptions): boolean;',
    '_load(json: StyleSpecification, options: StyleSwapOptions & StyleSetterOptions, previousStyle?: StyleSpecification): void;',
    '_updateDiff(style: StyleSpecification, options?: StyleSwapOptions & StyleOptions): void;',
  ]) assert.ok(!declarations.includes(replaced), `the synchronous signature ${replaced} is replaced`);
  assert.ok(declarations.endsWith(await text(packageRoot, 'types/features.d.ts')), 'the package declarations close the file');
});

test('vendors the declaration packages that use extensionless relative imports', async () => {
  const declarations = await text(built.directory, 'dist/index.d.ts');
  assert.deepEqual((await readdir(join(built.directory, 'dist/types'))).sort(),
    ['geojson-vt.d.ts', 'scene-entry.d.ts', 'scene.d.ts', 'vt-pbf.d.ts']);
  for (const { package: name } of pin.declarationSources) {
    const file = name.split('/').at(-1);
    assert.ok(!declarations.includes(`from "${name}"`), `${name} is no longer imported by name`);
    assert.ok(declarations.includes(`from "./types/${file}.js"`), `${name} is imported from the vendored copy`);
    assert.doesNotMatch(await text(built.directory, `dist/types/${file}.d.ts`), /sourceMappingURL/u);
  }
});

test('copies the stylesheet and the Vite plugin without change', async () => {
  assert.equal(await text(built.directory, 'dist/map.css'), await text(upstreamRoot, 'dist/maplibre-gl.css'));
  for (const file of ['vite.mjs', 'vite.d.ts', 'testing.mjs', 'testing.d.ts', 'pmtiles.mjs', 'pmtiles.d.ts']) {
    assert.equal(await text(built.directory, `dist/${file}`), await text(packageRoot, `src/${file}`));
  }
});

test('records provenance that matches the pin and the generated files', async () => {
  assert.equal(provenance.upstream, pin.upstream);
  assert.equal(provenance.version, pin.version);
  assert.equal(provenance.sourceTreeSha256, pin.sourceTreeSha256);
  assert.deepEqual(provenance.changedSourceFiles, CHANGED_SOURCE_FILES);
  assert.equal(provenance.generatedFeatureModules, 32);
  assert.ok(provenance.modules.length > 0 && provenance.modules.length < 700);
  const listed = new Set(provenance.modules.map((module) => module.file));
  assert.equal(listed.size, provenance.modules.length, 'module files are unique');
  const onDisk = (await readdir(join(built.directory, 'dist/modules'))).map((name) => `modules/${name}`);
  assert.deepEqual([...listed].sort(), onDisk.sort(), 'every generated module is listed and nothing else is shipped');
  for (const module of provenance.modules) {
    const code = await readFile(join(built.directory, 'dist', module.file));
    assert.equal(code.length, module.bytes, module.file);
    assert.equal(sha256(code), module.sha256, module.file);
    for (const dependency of [...module.imports, ...module.dynamicImports]) assert.ok(listed.has(dependency), `${module.file} -> ${dependency}`);
  }
});

test('the geometry code of a layer type is not part of the initial download', async () => {
  const modules = new Map(provenance.modules.map((module) => [module.file, module]));
  const geometry = /^modules\/(?:circle|fill|fill_extrusion|heatmap|line|symbol)_bucket/u;
  assert.ok([...modules.keys()].filter((file) => geometry.test(file)).length >= 6, 'each layer type has its own module');
  for (const entry of ['dist/index.mjs', 'dist/worker.mjs']) {
    const pending = [...(await text(built.directory, entry)).matchAll(/'\.\/(modules\/[^']+)'/gu)].map((match) => match[1]);
    const loaded = new Set();
    for (let file = pending.pop(); file; file = pending.pop()) {
      if (loaded.has(file)) continue;
      loaded.add(file);
      pending.push(...modules.get(file).imports);
    }
    assert.ok(loaded.size > 50, `${entry} was followed`);
    assert.deepEqual([...loaded].filter((file) => geometry.test(file)), [], entry);
  }
});

test('generated modules carry no source maps and no build machine paths', async () => {
  for (const module of provenance.modules) {
    const code = await text(built.directory, `dist/${module.file}`);
    assert.ok(!code.includes('sourceMappingURL='), module.file);
    assert.ok(!code.includes(built.directory), module.file);
    assert.ok(!code.includes(upstreamRoot), module.file);
    assert.ok(!code.includes('node_modules/'), module.file);
  }
});

// Tampering with the reviewed pin must stop the build before it writes anything that looks complete.
const refusals = [
  ['an upstream version other than the reviewed one', (record) => { record.version = '0.0.0'; }, /MapLibre package differs from the reviewed source pin\./u],
  ['a package manifest that is not the reviewed one', (record) => { record.packageJsonSha256 = '0'.repeat(64); }, /MapLibre package differs from the reviewed source pin\./u],
  ['a source tree that is not the reviewed one', (record) => { record.sourceTreeSha256 = '0'.repeat(64); }, /MapLibre source tree differs from the reviewed source pin\./u],
  ['a license that is not the reviewed one', (record) => { record.license.sha256 = '0'.repeat(64); }, /MapLibre license differs from the reviewed source pin\./u],
];
for (const [name, tamper, message] of refusals) {
  test(`refuses ${name} before generating any output`, async () => {
    const scratch = await createScratchPackage();
    try {
      const record = structuredClone(pin);
      tamper(record);
      await writeFile(join(scratch.directory, 'UPSTREAM.json'), JSON.stringify(record));
      const failed = build(scratch.directory);
      assert.notEqual(failed.status, 0);
      assert.match(failed.stderr, message);
      assert.equal(await exists(join(scratch.directory, 'dist')), false, 'no distribution directory is created');
    } finally {
      await scratch.remove();
    }
  });
}

test('refuses declaration sources that changed after review without publishing provenance', async () => {
  const scratch = await createScratchPackage();
  try {
    const record = structuredClone(pin);
    record.declarationSources[0].sha256 = '0'.repeat(64);
    await writeFile(join(scratch.directory, 'UPSTREAM.json'), JSON.stringify(record));
    const failed = build(scratch.directory);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /Declaration source changed: @maplibre\/geojson-vt/u);
    for (const file of ['dist/index.d.ts', 'dist/provenance.json']) {
      assert.equal(await exists(join(scratch.directory, file)), false, `${file} is not published`);
    }
  } finally {
    await scratch.remove();
  }
});

// The bundler runs against a private copy of upstream source that is re-pinned after one edit, so the
// pin accepts it and only the build's own checks on the upstream's shape can refuse it.
const drift = [
  ['moved worker URL source anchor', 'src/util/web_worker.ts',
    (code) => code.replace('function defaultWorkerUrl(): string {', 'function defaultWorkerLocation(): string {'), /Worker URL source anchor changed\./u],
  ['moved declaration anchor', 'dist/maplibre-gl.d.ts',
    (code) => code.replace('setState(nextState: StyleSpecification,', 'setStateNow(nextState: StyleSpecification,'),
    /Declaration anchor changed: setState\(nextState: StyleSpecification/u],
  ['bundler warning about an unresolvable import', 'src/util/dom.ts',
    (code) => `import 'a-package-that-is-not-installed';\n${code}`, /Engine build warning UNRESOLVED_IMPORT/u],
  ['bundler warning about direct eval', 'src/util/dom.ts',
    (code) => `${code}\nexport const evaluated = eval('1');\n`, /Engine build warning EVAL/u],
];
for (const [name, file, change, message] of drift) {
  test(`refuses upstream source with a ${name}`, async () => {
    const scratch = await createScratchPackage();
    try {
      const relocated = await relocateUpstream(scratch.directory, packageRoot);
      await relocated.edit(file, change);
      await relocated.repin();
      const failed = build(scratch.directory);
      assert.notEqual(failed.status, 0);
      assert.match(failed.stderr, message);
      assert.equal(await exists(join(scratch.directory, 'dist/provenance.json')), false, 'no provenance is published');
    } finally {
      await scratch.remove();
    }
  });
}

test('refuses a generated module whose file name looks like a dependency path', async () => {
  const scratch = await createScratchPackage();
  try {
    const relocated = await relocateUpstream(scratch.directory, packageRoot);
    await writeFile(join(relocated.upstream, 'src/util/node_modules.ts'), 'export const marker = 1;\n');
    await relocated.edit('src/util/dom.ts', (code) => `import './node_modules.ts';\n${code}`);
    await relocated.repin();
    const failed = build(scratch.directory);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /Unsafe generated module path\./u);
    assert.equal(await exists(join(scratch.directory, 'dist/provenance.json')), false);
  } finally {
    await scratch.remove();
  }
});

test('an unedited private copy of upstream builds the same engine, so refusals come from the edits', async () => {
  const scratch = await createScratchPackage();
  try {
    const relocated = await relocateUpstream(scratch.directory, packageRoot);
    const repinned = await relocated.repin();
    assert.equal(repinned.sourceTreeSha256, pin.sourceTreeSha256, 'the copy is byte-identical to the reviewed tree');
    const copy = build(scratch.directory);
    assert.equal(copy.status, 0, copy.stderr);
    const record = JSON.parse(await text(scratch.directory, 'dist/provenance.json'));
    assert.deepEqual(record.changedSourceFiles, CHANGED_SOURCE_FILES);
    assert.equal(record.modules.length, provenance.modules.length);
  } finally {
    await scratch.remove();
  }
});
