import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assertSelfContained, validatePackedCdnManifest } from './packed-cdn-consumer.mjs';

const source = JSON.parse(await readFile(new URL('../packages/lyra-cdn/package.json', import.meta.url), 'utf8'));
const packed = () => { const { devDependencies, scripts, ...manifest } = structuredClone(source); return manifest; };
const FILES = ['package.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  ...Object.values(source.exports).flatMap(route => typeof route === 'string' ? [route] : Object.values(route))
    .map(target => target.slice(2)).filter(file => file !== 'package.json')];

test('the packed CDN manifest is self-contained and serves only files it ships', () => {
  validatePackedCdnManifest(packed(), FILES, source.version);
  for (const [name, edit, message] of [
    ['a workspace range', (manifest) => { manifest.devDependencies = { '@aceshooting/lyra-ui': 'workspace:*' }; }, /leaks workspace: ranges/u],
    ['a runtime dependency', (manifest) => { manifest.dependencies = { lit: '^3.0.0' }; }, /has no dependencies/u],
    ['a peer', (manifest) => { manifest.peerDependencies = { lit: '^3.0.0' }; }, /has no peerDependencies/u],
    ['another jsdelivr entry', (manifest) => { manifest.jsdelivr = './dist/index.js'; }, /jsdelivr serves the loader/u],
    ['no unpkg entry', (manifest) => { delete manifest.unpkg; }, /unpkg serves the loader/u],
    ['an unshipped export', (manifest) => { manifest.exports['./gone.js'] = './dist/gone.js'; }, /exports \.\/gone\.js but does not ship/u],
    ['another version', (manifest) => { manifest.version = '0.0.1'; }, /versioned with the lyra-ui/u],
  ]) {
    const manifest = packed(); edit(manifest);
    assert.throws(() => validatePackedCdnManifest(manifest, FILES, source.version), message, name);
  }
  for (const missing of ['dist/lyra-ui.loader.js', 'dist/theme.css', 'dist/side-effect-only.d.ts', 'THIRD_PARTY_NOTICES.md']) {
    assert.throws(() => validatePackedCdnManifest(packed(), FILES.filter((file) => file !== missing), source.version), /does not ship|omits/u, missing);
  }
  assert.throws(() => validatePackedCdnManifest(packed(), [...FILES, 'dist/chunks/a.js.map'], source.version), /no source maps/u);
});

test('a missing chunk or a leftover bare import fails the closed import graph', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-cdn-graph-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const requireFromUi = createRequire(new URL('../packages/lyra-ui/package.json', import.meta.url));
  const esbuild = createRequire(requireFromUi.resolve('@web/dev-server-esbuild'))('esbuild');
  const entry = join(directory, 'entry.js');
  await writeFile(join(directory, 'chunk.js'), 'export default 1;');
  for (const [text, message] of [["import('./chunk.js');", null], ["import('./gone.js');", /gone\.js/u], ["import 'lit-not-bundled';", /lit-not-bundled/u]]) {
    await writeFile(entry, text);
    const checked = assertSelfContained([entry], esbuild);
    if (message) await assert.rejects(checked, message); else await checked;
  }
});

test('every companion tarball reaches its packed check', async () => {
  const checker = await readFile(new URL('check-packed-consumer.mjs', import.meta.url), 'utf8');
  const { PACKED_TARBALL_ENVIRONMENT } = await import('./packed-tarball-input.mjs');
  for (const key of Object.keys(PACKED_TARBALL_ENVIRONMENT)) assert.ok(checker.includes(`PACKED_TARBALL_ENVIRONMENT.${key},`), key);
  assert.match(checker, /await verifyPackedCdnPackage\(\{/u);
  const local = await readFile(new URL('ci-local.mjs', import.meta.url), 'utf8');
  for (const variable of Object.values(PACKED_TARBALL_ENVIRONMENT)) assert.ok(local.includes(`export ${variable}=`), variable);
});
