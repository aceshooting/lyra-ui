import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectSourcePolicyFindings,
  findDoubleQuotedStringLiterals,
  findNulByteLines,
  findBareGlobalIsNaNCalls,
} from '../../lyra-ui/scripts/check-source-policy.mjs';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';
import { filesUnderSync as files } from './lib/static-files.mjs';
import { renderedControlTags } from './lib/editor-tags.mjs';
import { eagerEngineImports } from './lib/engine-imports.mjs';
import { findBuildArtifactFindings } from '../../lyra-ui/scripts/check-build-artifacts.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const repoRoot = path.resolve(packageRoot, '../..');
const read = (file) => readFileSync(path.join(repoRoot, file), 'utf8');
const manifest = JSON.parse(read('packages/lyra-docs/package.json'));
const engineCapabilityImports = new Map([
  ['docx/engine-core-capabilities', '#lyra-docx-engine/core'],
  ['docx/engine-store-capabilities', '#lyra-docx-engine/store'],
]);
const capabilityImport = (file, directory) => engineCapabilityImports.get(
  path.relative(directory, file).split(path.sep).join('/').replace(/\.(?:ts|js)$/u, ''),
);
assert.equal(manifest.name, '@aceshooting/lyra-docs');
assert.match(manifest.version, /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u);
assert.equal(manifest.private, undefined, 'The Docs package must be publishable');
assert.equal(manifest.type, 'module');
assert.equal(manifest.engines.node, '>=22');
assert.equal(manifest.packageManager, JSON.parse(read('package.json')).packageManager);
// The side-effect set is derived from the exports map; the source twins of the registration entries
// stay so workspace source resolution (tests, Storybook) is not tree-shaken away.
const registrations = ['./docx/editor', './xlsx/editor'].map((entry) => {
  const built = manifest.exports[entry].default, twin = built.replace('./dist/', './src/').replace(/\.js$/u, '.ts');
  assert(existsSync(path.join(packageRoot, twin)), `Missing ${twin}`);
  return [built, twin];
});
assert.deepEqual(manifest.sideEffects, [...registrations[0], manifest.exports['./docx/editor.css'].default, ...registrations[1]]);
assert.deepEqual(manifest.publishConfig, { access: 'public' });
assert.equal(manifest.repository.directory, 'packages/lyra-docs');
assert.equal(manifest.scripts.prepack, 'pnpm --filter @aceshooting/lyra-ui build && pnpm build && node ../lyra-ui/scripts/packed-manifest.mjs strip');
assert.equal(manifest.scripts.postpack, 'node ../lyra-ui/scripts/packed-manifest.mjs restore', 'the published manifest omits scripts and the checkout gets them back');
assert.deepEqual(manifest.exports, {
  '.': { types: './dist/index.d.ts', default: './dist/index.js' },
  './custom-elements.json': './custom-elements.json',
  './docx': { types: './dist/docx/index.d.ts', default: './dist/docx/index.js' },
  './docx/editor': { types: './dist/docx/editor.d.ts', default: './dist/docx/editor.js' },
  './docx/editor.class': { types: './dist/docx/docx-editor.class.d.ts', default: './dist/docx/docx-editor.class.js' },
  './docx/editor.css': { types: './dist/side-effect-only.d.ts', default: './dist/docx/editor.css' },
  './xlsx': { types: './dist/xlsx/index.d.ts', default: './dist/xlsx/index.js' },
  './xlsx/editor': { types: './dist/xlsx/editor.d.ts', default: './dist/xlsx/editor.js' },
  './xlsx/editor.class': { types: './dist/xlsx/xlsx-editor.class.d.ts', default: './dist/xlsx/xlsx-editor.class.js' },
  './package.json': './package.json',
});
assert.deepEqual(manifest.files, ['dist', 'docs', 'custom-elements.json', 'CHANGELOG.md', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES', 'NOTICE', 'scripts/engine-source.lock.json', 'scripts/engine', '!scripts/engine/*.test.mjs', 'scripts/build-engine.mjs']);
const changelog = read('packages/lyra-docs/CHANGELOG.md');
assert.match(changelog, /^# @aceshooting\/lyra-docs\s/mu);
assert(changelog.split(/\r?\n/u).includes(`## ${manifest.version}`), 'Changelog lacks current version');
// package.json is the single source of versions; the docs and shipped notices must follow it.
assert.deepEqual(Object.keys(manifest.dependencies).sort(), ['fflate', 'lit', 'saxes']);
assert.equal(Object.keys(manifest.optionalDependencies ?? {}).length, 0);
const engine = manifest.devDependencies['@docx-editor.dev/core'];
assert.match(engine, /^\d+\.\d+\.\d+$/u, 'The maintainer engine input is one exact version');
assert.deepEqual(manifest.peerDependencies, { '@aceshooting/lyra-ui': 'workspace:^' });
assert.equal(manifest.peerDependenciesMeta, undefined);
assert.deepEqual(manifest.imports, {
  '#lyra-docx-engine/core': './dist/engine/core.js',
  '#lyra-docx-engine/store': './dist/engine/store.js',
});
assert.equal(manifest.devDependencies['@aceshooting/lyra-ui'], 'workspace:*');
assert(read('packages/lyra-docs/README.md').includes(`@docx-editor.dev/core@${engine}`), 'README names the engine version');
const notices = read('packages/lyra-docs/THIRD_PARTY_NOTICES.md');
const { commit } = JSON.parse(readFileSync(path.join(packageRoot, 'scripts/engine-source.lock.json'), 'utf8')).upstream;
assert.deepEqual(notices.match(/\b[0-9a-f]{40}(?=\/packages\/core\)|`)/gu), [commit, commit], 'THIRD_PARTY_NOTICES.md names the locked engine source commit');
assert(read('packages/lyra-docs/NOTICE').includes(`Commit: ${commit}\n`), 'NOTICE names the locked engine source commit');
const installed = name => path.join(packageRoot, 'node_modules', name);
for (const name of ['@docx-editor.dev/core', 'fflate', 'lit', 'saxes']) {
  const { version } = JSON.parse(readFileSync(path.join(installed(name), 'package.json'), 'utf8'));
  assert(notices.includes(`${name}@${version}`), `THIRD_PARTY_NOTICES.md names the installed ${name}@${version}`);
}
for (const [, target] of notices.matchAll(/\]\((THIRD_PARTY_LICENSES\/[^)]+)\)/gu)) assert(existsSync(path.join(packageRoot, target)), `Missing ${target}`);
for (const [shipped, upstream] of [['Apache-2.0.txt', 'LICENSE'], ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md']]) {
  assert.equal(readFileSync(path.join(packageRoot, `THIRD_PARTY_LICENSES/docx-editor-core-${engine}-${shipped}`), 'utf8'),
    readFileSync(path.join(installed('@docx-editor.dev/core'), upstream), 'utf8'), `Engine ${upstream} differs from the shipped copy`);
}
assert(!JSON.parse(read('.changeset/config.json')).ignore.includes(manifest.name));
const forbidden = /@aceshooting\/lyra-docs|@docx-editor\.dev\/|(?:\.\.\/)+lyra-docs\//u;
const coreManifest = JSON.parse(read('packages/lyra-ui/package.json'));
for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies']) {
  for (const name of Object.keys(coreManifest[field] ?? {})) assert(!forbidden.test(name));
}
for (const file of files(path.join(repoRoot, 'packages/lyra-ui/src'))) {
  assert(!forbidden.test(readFileSync(file, 'utf8')), `Core editor dependency: ${file}`);
}
// lyra-ui's per-file source policies; findings beyond these reviewed counts fail.
const SOURCE_POLICY_BASELINE = new Map([
  ['src/docx/docx-editor.styles.ts [physical-css]', 9], // geometry-positioned image handles
  ['src/xlsx/number-display.ts [intl-outside-cache]', 2], // cached per session, for use without components
]);
const stringKeys = new Set(['docx', 'xlsx'].flatMap((format) => {
  const source = read(`packages/lyra-docs/src/${format}/strings.ts`), name = `${format.toUpperCase()}_EDITOR_STRINGS`;
  const body = source.slice(source.indexOf(name));
  const keys = [...body.slice(0, body.indexOf('});')).matchAll(/^\s+([A-Za-z_$][\w$]*)\s*:/gmu)].map((match) => match[1]);
  assert(keys.length > 10, `${name} keys could not be read for the source policies`);
  return keys;
}));
const sourcePolicyCounts = new Map();
const sourcePolicyFindings = [];
const controlTags = { docx: [], xlsx: [] };
for (const file of files(path.join(packageRoot, 'src'))) {
  if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
  const source = readFileSync(file, 'utf8');
  controlTags[path.relative(path.join(packageRoot, 'src'), file).split(path.sep)[0]]?.push(...renderedControlTags(source));
  for (const finding of collectSourcePolicyFindings({
    file,
    source,
    knownKeys: stringKeys,
  })) {
    const rule = finding.match(/ \[([a-z0-9-]+)\]/u)?.[1] ?? 'unknown';
    const key = `${path.relative(packageRoot, file).split(path.sep).join('/')} [${rule}]`;
    sourcePolicyCounts.set(key, (sourcePolicyCounts.get(key) ?? 0) + 1);
    sourcePolicyFindings.push(finding);
  }
}
const beyondBaseline = [...sourcePolicyCounts]
  .filter(([key, count]) => count > (SOURCE_POLICY_BASELINE.get(key) ?? 0));
assert.deepEqual(
  beyondBaseline,
  [],
  `Shared source policy findings beyond the reviewed baseline:\n${sourcePolicyFindings.join('\n')}`,
);
for (const [key, allowed] of SOURCE_POLICY_BASELINE) {
  const actual = sourcePolicyCounts.get(key) ?? 0;
  if (actual < allowed) console.warn(`Source policy baseline can be lowered: ${key} ${allowed} -> ${actual}`);
}
// The companion shares source policies while retaining an independent component inventory.
for (const file of files(path.join(packageRoot, 'src'))) {
  const source = readFileSync(file, 'utf8');
  assert.deepEqual(findDoubleQuotedStringLiterals(source, file), [], `String literal policy: ${file}`);
  assert.deepEqual(findNulByteLines(source), [], `NUL byte: ${file}`);
  assert.deepEqual(findBareGlobalIsNaNCalls(source, file), [], `Finite number policy: ${file}`);
  assert(!/(?:\.\.\/)+lyra-ui\//u.test(source), `Private core import: ${file}`);
  assert(!/@docx-editor\.dev\/(?!core(?:['"/]))/u.test(source), `Unqualified engine package: ${file}`);
  assert(!/@docx-editor\.dev\/core\/src\//u.test(source), `Private engine import: ${file}`);
  for (const match of source.matchAll(/import\s+(?!type\b)[^;\n]*from\s+['"](@docx-editor\.dev\/[^'"]+|#lyra-docx-engine\/[^'"]+)['"]/gu)) {
    assert.equal(match[1], capabilityImport(file, path.join(packageRoot, 'src')),
      `Unexpected static document engine import: ${file}: ${match[1]}`);
  }
}
for (const [format, rendered] of Object.entries(controlTags)) {
  const registered = [...read(`packages/lyra-docs/src/${format}/editor.ts`).matchAll(/\bimport\s*\(?'@aceshooting\/lyra-ui\/components\/lr-([a-z][a-z0-9-]*)\.js'/gu)]
    .map((match) => match[1]);
  assert(rendered.length > 0, `The ${format} editor has no Lyra control tag inventory`);
  assert.equal(new Set(rendered).size, rendered.length, `Duplicate ${format} editor control tag`);
  assert.equal(new Set(registered).size, registered.length, `Duplicate ${format} editor control registration`);
  assert.deepEqual(registered.sort(), rendered.sort(),
    'Editor entry must register exactly its rendered Lyra controls through granular tag imports');
}
// Each format is usable on its own: neither may reach the other's modules, only the shared ones.
for (const file of files(path.join(packageRoot, 'src'))) {
  const source = readFileSync(file, 'utf8'), [folder] = path.relative(path.join(packageRoot, 'src'), file).split(path.sep);
  if (folder === 'docx') assert(!source.includes('\'../xlsx/'), `Import across formats: ${file}`);
  if (folder === 'xlsx' || folder === 'shared') {
    assert(!source.includes('\'../docx/'), `Import across formats: ${file}`);
    assert(!/@docx-editor\.dev\/|#lyra-docx-engine\//u.test(source), `Document engine import: ${file}`);
  }
  if (folder === 'shared') assert(!source.includes('\'../xlsx/'), `Shared module depends on a format: ${file}`);
}
// Only documented subpaths are public; implementations remain behind the export map.
const dist = path.join(packageRoot, 'dist');
if (!existsSync(dist)) {
  assert(!process.env.CI, 'dist/ is missing: build @aceshooting/lyra-docs before its package checks');
  console.warn('WARNING: dist/ is missing; the emitted-package checks did not run.');
}
if (existsSync(dist)) {
  const provenance = JSON.parse(readFileSync(path.join(dist, 'engine/provenance.json'), 'utf8'));
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  assert.equal(provenance.sourceLockSha256, digest(readFileSync(path.join(packageRoot, 'scripts/engine-source.lock.json'))),
    'Generated engine source lock differs');
  assert.deepEqual(provenance.buildInputs?.map(input => input.file),
    ['build-engine.mjs', 'engine/metafile-chunks.mjs', 'engine/source.mjs', 'engine/entries/core.ts', 'engine/entries/store.ts'],
    'Generated engine build input inventory differs');
  for (const input of provenance.buildInputs) {
    assert.equal(input.sha256, digest(readFileSync(path.join(packageRoot, 'scripts', input.file))),
      `Generated engine build input differs: ${input.file}`);
  }
  for (const asset of provenance.assets) {
    assert(!path.isAbsolute(asset.file) && asset.file.split('/').every(part => part && part !== '..' && part !== '.'),
      'Invalid engine asset path');
    const bytes = readFileSync(path.join(dist, 'engine', asset.file));
    assert.equal(bytes.length, asset.bytes, `Engine asset size differs: ${asset.file}`);
    assert.equal(digest(bytes), asset.sha256, `Engine asset digest differs: ${asset.file}`);
  }
  for (const dependency of provenance.bundledPackages)
    assert(notices.includes(`${dependency.name}@${dependency.version}`), `Missing bundled engine notice: ${dependency.name}`);
  // Only the two dynamically loaded capability modules may import the engine statically.
  for (const file of files(dist).filter((candidate) => candidate.endsWith('.js'))) {
    const eager = staticModuleSpecifiers(file, readFileSync(file, 'utf8'))
      .filter((specifier) => specifier.startsWith('@docx-editor.dev/') || specifier.startsWith('#lyra-docx-engine/'));
    const expected = capabilityImport(file, dist);
    assert.deepEqual(eager, expected ? [expected] : [],
      `Unexpected static document engine import in emitted ${path.relative(packageRoot, file)}`);
  }
  const publicEntries = Object.values(manifest.exports)
    .filter(route => typeof route === 'object' && route.default.endsWith('.js'))
    .map(route => path.join(packageRoot, route.default));
  assert.deepEqual(eagerEngineImports(publicEntries, file => readFileSync(file, 'utf8')), [],
    'No public entry may reach the document engine through static imports or reexports');
  assert.deepEqual(findBuildArtifactFindings(files(dist), file => readFileSync(file, 'utf8'),
    { packageDirectory: packageRoot, exports: manifest.exports }), []);
  for (const file of files(dist)) {
    assert(/\.(?:js|d\.ts|css|wasm)$/u.test(file) || file === path.join(dist, 'engine/provenance.json'), `Unexpected build artifact: ${file}`);
    assert(!/\.test\./u.test(file), `Test build artifact: ${file}`);
    if (file.endsWith('.wasm')) continue;
    const source = readFileSync(file, 'utf8');
    if (/(?:index|types|create-session|(?:docx|xlsx)-editor(?:\.class)?)\.d\.ts$/u.test(file)) {
      assert(!/@docx-editor\.dev\//u.test(source), `Public engine type leaked: ${file}`);
    }
  }
  for (const route of Object.values(manifest.exports)) {
    const targets = typeof route === 'string' ? [route] : Object.values(route);
    for (const target of targets) {
      assert(existsSync(path.join(packageRoot, target)), `Missing package export target: ${target}`);
    }
  }
  for (const key of ['.', './docx', './xlsx']) {
    const publicEntry = path.join(packageRoot, manifest.exports[key].default);
    assert(!/@docx-editor\.dev|(?:docx|xlsx)-editor\.class/u.test(readFileSync(publicEntry, 'utf8')), `Eager public entry: ${key}`);
  }
  assert(existsSync(path.join(dist, 'docx/editor.css')));
}
console.log('Document companion public/export/dependency checks passed');
