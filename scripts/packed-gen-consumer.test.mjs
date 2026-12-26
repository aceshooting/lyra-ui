import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPackedGenGuideLinks, copyPackedGuidedExamples, genTypedEntrypoints, REQUIRED_GEN_FILES, validatePackedGenManifest } from './packed-gen-consumer.mjs';

const manifest = () => ({
  name: '@aceshooting/lyra-gen', type: 'module', license: 'MIT',
  publishConfig: { access: 'public' },
  peerDependencies: { '@aceshooting/lyra-ui': '^30.2.0' },
  sideEffects: ['./dist/gen-view.js', './dist/dashboard-binding.js', './dist/devtools.js'],
  exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' }, './*.js': { types: './dist/*.d.ts', default: './dist/*.js' }, './package.json': './package.json' },
});
const files = [...REQUIRED_GEN_FILES, 'dist/runtime.js', 'dist/runtime.d.ts', 'dist/adapters/a2ui.js', 'dist/adapters/a2ui.d.ts', 'dist/dashboard-binding.js', 'dist/dashboard-binding.d.ts'];
test('every wildcard module, including nested adapters, receives a concrete typed entrypoint', () => {
  const entries = validatePackedGenManifest(manifest(), files, '30.2.0');
  assert.ok(entries.includes('./runtime.js'));
  assert.ok(entries.includes('./adapters/a2ui.js'));
  assert.ok(!entries.some(entry => entry.includes('*')));
  assert.equal(entries.length, new Set(entries).size);
});
test('a JSON metadata export resolves to its shipped file without a declaration pair', () => {
  const withMetadata = { ...manifest(), exports: { ...manifest().exports, './custom-elements.json': './custom-elements.json' } };
  const entries = validatePackedGenManifest(withMetadata, [...files, 'custom-elements.json'], '30.2.0');
  assert.ok(!entries.includes('./custom-elements.json'));
  assert.throws(() => genTypedEntrypoints(withMetadata, files), /custom-elements\.json has a missing emitted target/u);
  const redirected = { ...manifest(), exports: { ...manifest().exports, './custom-elements.json': './dist/other.json' } };
  assert.throws(() => genTypedEntrypoints(redirected, [...files, 'dist/other.json']), /own shipped file/u);
  const typedJson = { ...manifest(), exports: { ...manifest().exports, './data.json': { types: './dist/data.d.ts', default: './dist/data.json' } } };
  assert.throws(() => genTypedEntrypoints(typedJson, files), /own shipped file/u);
});
test('packing rejects leaked workspace ranges, missing docs/types, fixtures and erased side effects', () => {
  assert.throws(() => validatePackedGenManifest({ ...manifest(), dependencies: { lit: 'workspace:*' } }, files, '30.2.0'), /workspace/u);
  assert.throws(() => validatePackedGenManifest(manifest(), files.filter(file => file !== 'CHANGELOG.md'), '30.2.0'), /CHANGELOG/u);
  assert.throws(() => validatePackedGenManifest(manifest(), [...files, 'dist/runtime.test.js'], '30.2.0'), /development/u);
  assert.throws(() => validatePackedGenManifest(manifest(), [...files, 'examples/fixtures/private-case.json'], '30.2.0'), /unreviewed fixture/u);
  assert.throws(() => validatePackedGenManifest({ ...manifest(), sideEffects: [] }, files, '30.2.0'));
  assert.throws(() => genTypedEntrypoints(manifest(), files.filter(file => file !== 'dist/adapters/a2ui.d.ts')), /declaration/u);
  assert.throws(() => validatePackedGenManifest(manifest(), files, '31.0.0'), /peer/u);
  assert.throws(() => validatePackedGenManifest({ ...manifest(), publishConfig: undefined }, files, '30.2.0'));
});

test('the workspace lyra-gen package declares public registry metadata', async () => {
  const workspace = JSON.parse(await readFile(new URL('../packages/lyra-gen/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(workspace.publishConfig, { access: 'public' });
  assert.ok(workspace.author?.name && workspace.homepage && workspace.bugs?.url);
  assert.ok(Array.isArray(workspace.keywords) && workspace.keywords.length > 0);
});

test('guide links resolve relative to the installed file and cannot escape the archive', () => {
  const archive = new Set(['docs/catalog-presets.md', 'README.md']);
  checkPackedGenGuideLinks('docs/catalog-presets.md', '[package](../README.md#catalog) [source](https://example.org/source)', archive);
  for (const href of ['../../docs/ag-ui-adapter.md', '../scripts/fixtures/catalog-preset-prompts.json']) {
    assert.throws(() => checkPackedGenGuideLinks('docs/catalog-presets.md', `[reference](${href})`, archive), /does not resolve/u);
  }
});

test('the archive retains host guides and runnable examples', () => {
  for (const required of [
    'docs/approval.md', 'docs/rendering.md', 'docs/stored-answer-migrations.md',
    'docs/recovery-and-diagnostics.md', 'docs/threat-matrix.md',
    'docs/navigation.md', 'examples/navigation.ts',
    'docs/server-transport.md', 'examples/server-transport.mjs',
    'examples/guided-demo.ts', 'examples/guided-demo-host.ts',
    'examples/recordings/chat-review.v1.json', 'examples/saved-dashboard/README.md',
  ]) {
    assert.throws(() => validatePackedGenManifest(manifest(), files.filter(file => file !== required), '30.2.0'), error => error instanceof Error && error.message.includes(required));
  }
});

test('guided examples are copied from the installed package with their public and relative imports intact', async t => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-guided-consumer-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const installed = join(fixture, 'node_modules/@aceshooting/lyra-gen');
  await mkdir(join(installed, 'examples'), { recursive: true });
  await writeFile(join(fixture, 'package.json'), '{"type":"module"}');
  await writeFile(join(installed, 'package.json'), JSON.stringify({ name: '@aceshooting/lyra-gen', exports: { './package.json': './package.json' } }));
  const sources = {
    'guided-demo.ts': "import { createChatStream } from '@aceshooting/lyra-gen/chat.js';\nexport const demo = createChatStream;\n",
    'guided-demo-host.ts': "import { html } from 'lit';\nimport { demo } from './guided-demo.js';\nexport const host = [html, demo];\n",
  };
  for (const [name, source] of Object.entries(sources)) await writeFile(join(installed, 'examples', name), source);
  assert.deepEqual(await copyPackedGuidedExamples(fixture), ['guided-demo/guided-demo.ts', 'guided-demo/guided-demo-host.ts']);
  for (const [name, source] of Object.entries(sources)) assert.equal(await readFile(join(fixture, 'guided-demo', name), 'utf8'), source);
  await rm(join(installed, 'examples/guided-demo-host.ts'));
  await assert.rejects(copyPackedGuidedExamples(fixture), /guided-demo-host/u);
});
