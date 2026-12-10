import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ARTIFACT_SCHEMA_VERSION, buildArtifacts, findStaleArtifacts, writeArtifacts } from './build-artifacts.mjs';

const expected = await buildArtifacts();
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('committed artifacts match the built catalogs', () => {
  assert.deepEqual(findStaleArtifacts(expected), [], 'Run pnpm --filter @aceshooting/lyra-gen artifacts after pnpm build.');
});

test('artifacts are versioned, indexed, exported and packed', () => {
  const index = JSON.parse(expected.get('index.json'));
  assert.equal(index.format, 'lyra-gen-artifacts');
  assert.equal(index.schemaVersion, ARTIFACT_SCHEMA_VERSION);
  const listed = ['index.json', index.savedDashboardTemplate, ...index.catalogs.flatMap(entry => Object.values(entry.files))].sort();
  assert.deepEqual(listed, [...expected.keys()].sort());
  for (const entry of index.catalogs) {
    const prompt = JSON.parse(expected.get(entry.files.prompt));
    assert.equal(prompt.schemaVersion, ARTIFACT_SCHEMA_VERSION);
    assert.deepEqual(prompt.catalog, entry.catalog);
    assert.deepEqual(JSON.parse(expected.get(entry.files.catalog)).id, entry.catalog.id);
  }
  assert.ok(manifest.files.includes('artifacts'));
  const exported = Object.entries(manifest.exports).filter(([name]) => name.startsWith('./artifacts/'));
  assert.deepEqual(exported.map(([name]) => name).sort(), [...expected.keys()].map(name => `./artifacts/${name}`).sort(), 'Export every artifact explicitly and nothing else.');
  for (const [name, target] of exported) assert.equal(target, name);
});

test('freshness detects changed, missing and unexpected files', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'lyra-gen-artifacts-'));
  try {
    writeArtifacts(expected, directory);
    assert.deepEqual(findStaleArtifacts(expected, directory), []);
    writeFileSync(path.join(directory, 'full.prompt.json'), '{}\n');
    rmSync(path.join(directory, 'chat.schema.json'));
    writeFileSync(path.join(directory, 'stray.json'), '{}\n');
    assert.deepEqual(findStaleArtifacts(expected, directory).sort(), ['chat.schema.json', 'full.prompt.json', 'stray.json']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
