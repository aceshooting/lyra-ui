import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { packedManifest } from './packed-tarball-input.mjs';

/** The manifest and archive a CDN serves file by file: self-contained, versioned with lyra-ui, and complete. */
export function validatePackedCdnManifest(manifest, files, uiVersion) {
  assert.equal(manifest.name, '@aceshooting/lyra-cdn');
  assert.equal(manifest.version, uiVersion, 'lyra-cdn must be versioned with the lyra-ui packed beside it');
  const ranges = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
    .flatMap((section) => Object.values(manifest[section] ?? {}));
  assert.deepEqual(ranges.filter((range) => String(range).startsWith('workspace:')), [], 'lyra-cdn leaks workspace: ranges');
  for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.deepEqual(Object.keys(manifest[section] ?? {}), [], `lyra-cdn bundles everything, so it has no ${section}`);
  }
  const shipped = new Set(files);
  const loader = './dist/lyra-ui.loader.js';
  for (const field of ['jsdelivr', 'unpkg']) assert.equal(manifest[field], loader, `${field} serves the loader`);
  assert.equal(manifest.exports['./lyra-ui.loader.js'], loader);
  for (const [entry, route] of Object.entries(manifest.exports)) {
    const stylesheet = entry.endsWith('.css');
    if (stylesheet) assert.deepEqual(Object.keys(route), ['types', 'default']);
    for (const target of stylesheet ? Object.values(route) : [route]) {
      assert.ok(typeof target === 'string' && shipped.has(target.replace(/^\.\//u, '')), `lyra-cdn exports ${entry} but does not ship ${target}`);
    }
  }
  for (const file of ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']) assert.ok(shipped.has(file), `lyra-cdn omits ${file}`);
  assert.deepEqual(files.filter((file) => file.endsWith('.map')), [], 'lyra-cdn publishes no source maps');
}

/** Bundles installed entries: a chunk missing from the archive or a bare import left in it fails. */
export async function assertSelfContained(entryPoints, esbuild) {
  await esbuild.build({ entryPoints, bundle: true, write: false, splitting: true, outdir: 'out', format: 'esm', platform: 'browser', logLevel: 'silent' });
}

/** lyra-cdn as a CDN mirrors it: publint, every served file present, and an import graph that closes inside the package. */
export async function verifyPackedCdnPackage({ workspace, uiTarball, cdnTarball, run, pnpm, root }) {
  const files = execFileSync('tar', ['-tzf', cdnTarball], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim().split('\n')
    .filter((file) => !file.endsWith('/')).map((file) => file.replace(/^package\//u, ''));
  const manifest = packedManifest(cdnTarball);
  validatePackedCdnManifest(manifest, files, packedManifest(uiTarball).version);
  await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', cdnTarball], root, 'lyra-cdn publint package check');
  const fixture = join(workspace, 'cdn-consumer');
  await mkdir(fixture, { recursive: true });
  await writeFile(join(fixture, 'package.json'), JSON.stringify({
    name: 'lr-packed-cdn-consumer', private: true, type: 'module',
    dependencies: { '@aceshooting/lyra-cdn': `file:${relative(fixture, cdnTarball)}` },
  }));
  // A standalone root, so nothing resolves from this checkout's workspace.
  await writeFile(join(fixture, 'pnpm-workspace.yaml'), 'packages: []\n');
  await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], fixture, 'lyra-cdn fixture install');
  const installed = join(fixture, 'node_modules', '@aceshooting', 'lyra-cdn');
  assert.equal(JSON.parse(await readFile(join(installed, 'package.json'), 'utf8')).version, manifest.version);
  // The bundler lyra-cdn itself builds with.
  const requireFromUi = createRequire(join(root, 'packages', 'lyra-ui', 'package.json'));
  const esbuild = createRequire(requireFromUi.resolve('@web/dev-server-esbuild'))('esbuild');
  await assertSelfContained(Object.values(manifest.exports).filter((target) => typeof target === 'string' && target.endsWith('.js')).map((target) => join(installed, target)), esbuild);
}
