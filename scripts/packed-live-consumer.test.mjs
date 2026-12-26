import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { REQUIRED_LIVE_FILES, validatePackedLiveManifest } from './packed-live-consumer.mjs';

const versions = { uiVersion: '38.0.0', genVersion: '0.3.0' };
const manifest = () => ({
  name: '@aceshooting/lyra-live', type: 'module', license: 'MIT',
  publishConfig: { access: 'public' },
  dependencies: { lit: '^3.3.3', tslib: '^2.9.1' },
  peerDependencies: { '@aceshooting/lyra-ui': '^38.0.0', '@aceshooting/lyra-gen': '^0.3.0' },
  sideEffects: ['./dist/live-chat.js'],
  bin: { 'lyra-live': './bin/lyra-live.mjs' },
  exports: {
    '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    './server.js': { types: './dist/server.d.ts', default: './dist/server.js' },
    './protocol.js': { types: './dist/protocol.d.ts', default: './dist/protocol.js' },
    './live-chat.js': { types: './dist/live-chat.d.ts', default: './dist/live-chat.js' },
    './custom-elements.json': './custom-elements.json',
    './package.json': './package.json',
  },
});
const files = [...REQUIRED_LIVE_FILES, 'protocol/fixtures/tool-turn.ndjson'];

test('a well-formed archive yields one typed entrypoint per export', () => {
  assert.deepEqual(validatePackedLiveManifest(manifest(), files, versions), ['.', './live-chat.js', './protocol.js', './server.js']);
});

test('packing rejects leaked workspace ranges, provider SDKs, wrong peers and erased side effects', () => {
  assert.throws(() => validatePackedLiveManifest({ ...manifest(), dependencies: { lit: 'workspace:*', tslib: '^2.9.1' } }, files, versions), /workspace/u);
  assert.throws(() => validatePackedLiveManifest({ ...manifest(), dependencies: { ...manifest().dependencies, openai: '^5.0.0' } }, files, versions), /provider SDK/u);
  assert.throws(() => validatePackedLiveManifest(manifest(), files, { ...versions, uiVersion: '39.0.0' }), /Lyra UI peer/u);
  assert.throws(() => validatePackedLiveManifest(manifest(), files, { ...versions, genVersion: '0.4.0' }), /lyra-gen peer/u);
  assert.throws(() => validatePackedLiveManifest({ ...manifest(), sideEffects: [] }, files, versions));
  assert.throws(() => validatePackedLiveManifest({ ...manifest(), bin: {} }, files, versions));
  assert.throws(() => validatePackedLiveManifest({ ...manifest(), publishConfig: undefined }, files, versions));
});

test('the archive keeps its CLI, guides, protocol and element, and nothing from development', () => {
  for (const required of ['bin/lyra-live.mjs', 'dist/live-chat.js', 'docs/protocol.md', 'protocol/event.schema.json']) {
    assert.throws(() => validatePackedLiveManifest(manifest(), files.filter(file => file !== required), versions), error => error instanceof Error && error.message.includes(required));
  }
  for (const leaked of ['src/loop.ts', 'test/fake-connector.ts', 'scripts/provider-smoke.mjs', 'dist/loop.test.js', 'dist/index.js.map', 'bin/templates/server/.env', 'test/fixtures/sse/openai-tool.txt']) {
    assert.throws(() => validatePackedLiveManifest(manifest(), [...files, leaked], versions), /development artifact|environment file|unreviewed fixture/u, leaked);
  }
  assert.throws(() => validatePackedLiveManifest(manifest(), [...files, 'docs/fixtures/private.json'], versions), /unreviewed fixture/u);
});

test('the workspace package declares what the packed check expects', async () => {
  const workspace = JSON.parse(await readFile(new URL('../packages/lyra-live/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(workspace.publishConfig, { access: 'public' });
  assert.ok(workspace.author?.name && workspace.homepage && workspace.bugs?.url);
  assert.ok(Array.isArray(workspace.keywords) && workspace.keywords.length > 0);
  assert.deepEqual(workspace.sideEffects, manifest().sideEffects);
  assert.equal(workspace.bin['lyra-live'], manifest().bin['lyra-live']);
  for (const entry of ['.', './server.js', './protocol.js', './live-chat.js']) assert.ok(workspace.exports[entry], entry);
  for (const listed of ['dist', 'bin', 'docs', 'protocol', 'custom-elements.json']) assert.ok(workspace.files.includes(listed), listed);
});
