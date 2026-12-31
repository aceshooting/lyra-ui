import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dependencies, indexPath, newestRelease, raiseRequirement, upgradeManifest } from './upgrade-rust-packages.mjs';

test('crate names map to their place in the sparse index', () => {
  assert.deepEqual(['a', 'ab', 'abc', 'Serde_json'].map(indexPath), ['1/a', '2/ab', '3/a/abc', 'se/rd/serde_json']);
});

test('the newest release is stable, not withdrawn and supports the Rust version', () => {
  const releases = [
    { vers: '1.9.0', yanked: false, rust_version: '1.70' }, { vers: '1.10.0', yanked: false, rust_version: '1.89.0' },
    { vers: '1.11.0', yanked: true }, { vers: '2.0.0-rc.1', yanked: false }, { vers: '1.12.0', yanked: false, rust_version: '1.90' },
  ];
  assert.equal(newestRelease(releases, '1.89'), '1.10.0');
  assert.equal(newestRelease(releases, undefined), '1.12.0');
  assert.equal(newestRelease([], '1.89'), undefined);
});

test('a requirement changes only when it excludes the newest release, and keeps its precision', () => {
  for (const [requirement, latest, expected] of [
    ['1', '1.55.1', '1'], ['1', '2.3.4', '2'], ['1.2', '2.3.4', '2.3'], ['1.2.3', '1.9.0', '1.2.3'],
    ['0.8', '0.8.9', '0.8'], ['0.8', '0.9.2', '0.9'], ['0.8', '1.0.0', '1.0'], ['0.0.3', '0.0.4', '0.0.4'],
    ['0', '0.9.0', '0'], ['1', '0.9.0', '1'], ['3', '3.0.0', '3'],
  ]) assert.equal(raiseRequirement(requirement, latest), expected, `${requirement} with ${latest}`);
});

const manifest = `[package]
rust-version = "1.89"
version = "0.1.0"

[dependencies]
plain = "0.8" # comment
table = { version = "1", features = ["version"] }
late = { default-features = false, version = "0.2" }
renamed = { package = "real-name", version = "1" }
pinned = "=1.0.0"
local = { path = "../local" }

[target.'cfg(unix)'.dev-dependencies]
unixy = "1"

[features]
plain = []
`;

test('every direct dependency is upgraded in place; pins, local crates and other sections stay', async () => {
  const asked = [];
  const { source, changes } = await upgradeManifest(manifest, async (name) => {
    asked.push(name);
    return [{ vers: '2.5.0', yanked: false }];
  });
  assert.deepEqual(asked.toSorted(), ['late', 'plain', 'real-name', 'table', 'unixy']);
  assert.deepEqual(changes, ['plain 0.8 -> 2.5', 'table 1 -> 2', 'late 0.2 -> 2.5', 'real-name 1 -> 2', 'unixy 1 -> 2']);
  assert.equal(source, manifest
    .replace('plain = "0.8"', 'plain = "2.5"').replace('{ version = "1", f', '{ version = "2", f')
    .replace('version = "0.2"', 'version = "2.5"').replace('"real-name", version = "1"', '"real-name", version = "2"')
    .replace('unixy = "1"', 'unixy = "2"'));
});

test('a dependency that cannot be read stops the upgrade instead of being skipped', () => {
  assert.throws(() => dependencies('[dependencies.serde]\nversion = "1"\n'), /as one line/u);
  assert.throws(() => dependencies('[dependencies]\nserde = {\n'), /Cannot read/u);
});

test('every dependency of the Rust server is readable', () => {
  const source = readFileSync(new URL('../packages/lyra-live/server-rust/Cargo.toml', import.meta.url), 'utf8');
  const names = dependencies(source).map(({ name }) => name);
  for (const name of ['axum', 'serde_json', 'uuid', 'jsonschema']) assert.ok(names.includes(name), name);
});
