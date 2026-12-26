#!/usr/bin/env node
// Emitted-artifact gate: `dist/` must contain no build-only fixtures, source maps, or map
// references. Native ESM graphs also enforce payload boundaries and reject tooling-only tokens.
// package.json#files publishes `dist` and NOT `src`, so every `.js.map` / `.d.ts.map` tsc used to
// emit pointed at a `../../../../src/**/*.ts` path that does not exist in an install and carried no
// `sourcesContent`. That was 2070 files and ~13 MB of the tarball (32M -> 19M `dist`) which no
// consumer could ever use, and `declarationMap` was actively harmful: it routes an editor's
// Go-to-Definition at the missing `.ts` and fails there instead of falling back to the readable
// `.d.ts` beside it.
// `tsconfig.build.json` turns both flags off, but a config file is easy to lose: a future
// `extends` reshuffle, a `--sourceMap` on some other build path, or `scripts/build.mjs` reverting
// to `tsconfig.json` would silently regrow all of it, and nothing else in the repository looks at
// what tsc actually emitted. This does, on the emitted bytes rather than on the config that
// produced them, so the assertion survives any change in how the build is spelled.
// Two independent signals, because either can appear without the other: a stray `*.map` file
// (emit turned back on), and a `sourceMappingURL` comment inside an emitted file (a map that was
// referenced but pruned afterwards, which leaves consumers' devtools chasing a 404).
// Runs as the second half of `pnpm run build` — the only point where `dist/` is guaranteed to be
// both present and current — which also covers `prepack` and therefore every published tarball.
// Run it standalone with `pnpm run check:build-artifacts` after any build.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { findDeclarationFindings } from './check-declaration-links.mjs';
import { publishedDeclarationRoots } from './prune-build-declarations.mjs';
import { findNativePayloadFindings } from './check-native-payloads.mjs';
import { findUnguardedPeerImports, optionalPeerNames } from './guard-optional-peer-imports.mjs';
import { findUnsafeDynamicJsonImports } from './lib/json-imports.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Emitted text files worth reading; anything else in `dist` is a copied asset. */
const TEXT_EXTENSIONS = ['.js', '.mjs', '.cjs', '.ts', '.css'];

/** Both comment spellings tsc emits (`//# ...` for JS/d.ts, `/*# ... *\/` for CSS). */
const MAP_REFERENCE = /(?:\/\/|\/\*)#\s*sourceMappingURL=/;
const FIXTURE_DIRECTORY = /(?:^|[\\/])fixtures(?:[\\/]|$)/;

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

/**
 * @param {string[]} files absolute paths of every emitted file
 * @param {(file: string) => string} read
 * @param {{ packageDirectory?: string, exports?: Record<string, unknown>, imports?: Record<string, unknown>, publicOptionEntries?: Iterable<string> }} [options]
 * @returns {string[]} findings, one per offending file
 */
export function findBuildArtifactFindings(files, read, { packageDirectory, exports = {}, imports = {}, optionalPeers = [], publicOptionEntries = [] } = {}) {
  const findings = [];
  if (packageDirectory) {
    const emitted = new Set(files.map((file) => path.resolve(file)));
    for (const [route, target] of Object.entries(exports)) {
      if (!route.endsWith('.css') || route.includes('*')) continue;
      const stylesheet = typeof target === 'string' ? target : target?.default;
      if (typeof stylesheet !== 'string' || !emitted.has(path.resolve(packageDirectory, stylesheet))) {
        findings.push(`${route}: exported stylesheet is missing: ${String(stylesheet)}`);
      }
    }
  }
  findings.push(...findDeclarationFindings(files, read, publicOptionEntries));
  findings.push(...findNativePayloadFindings(files, read, { packageDirectory, imports }));

  for (const file of files.slice().sort()) {
    if (FIXTURE_DIRECTORY.test(file)) {
      findings.push(`${file}: build-only fixture emitted into dist`);
      continue;
    }
    if (file.endsWith('.map')) {
      findings.push(`${file}: source map emitted into dist -- package.json#files ships dist without src, so its \`sources\` paths do not exist in an install`);
      continue;
    }
    if (!TEXT_EXTENSIONS.includes(path.extname(file))) continue;
    if (file.endsWith('.js')) {
      for (const { specifier } of findUnguardedPeerImports(read(file), optionalPeers)) {
        findings.push(`${file}: imports optional peer ${specifier} outside a try block -- a bundler then requires the peer to be installed`);
      }
    }
    if (file.endsWith('.js') && findUnsafeDynamicJsonImports(read(file)).length > 0) {
      findings.push(`${file}: imports JSON without \`with { type: 'json' }\` -- native ESM loaders (Node, browsers) reject it`);
    }
    if (MAP_REFERENCE.test(read(file))) {
      findings.push(`${file}: carries a sourceMappingURL comment -- the referenced map is not published, so a consumer's devtools 404s on it`);
    }
  }
  return findings;
}

function run() {
  const distDir = path.join(packageDir, 'dist');
  let stats;
  try {
    stats = statSync(distDir);
  } catch {
    stats = undefined;
  }
  if (!stats?.isDirectory()) {
    console.error('No dist/ directory. Run `pnpm run build` first -- this gate reads what the build emitted.');
    process.exitCode = 1;
    return;
  }

  const files = walk(distDir);
  const manifest = JSON.parse(readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
  const findings = findBuildArtifactFindings(files, (file) => readFileSync(file, 'utf8'), {
    publicOptionEntries: publishedDeclarationRoots(packageDir, manifest, files.filter((file) => file.endsWith('.d.ts'))),
    packageDirectory: packageDir, exports: manifest.exports, imports: manifest.imports, optionalPeers: optionalPeerNames(manifest),
  }).map((finding) =>
    finding.replace(`${packageDir}${path.sep}`, ''),
  );

  if (findings.length > 0) {
    console.error(`Build artifacts failed with ${findings.length} finding(s):`);
    for (const finding of findings) console.error(`- ${finding}`);
    console.error(
      'Restore missing exported assets and declaration dependencies in the build. Build-only fixtures, token records and source maps are excluded by tsconfig.build.json. Restore those exclusions and map settings rather than deleting emitted files by hand. Native ESM payload findings require restoring the family/shared and specialist module boundaries.',
    );
    process.exitCode = 1;
    return;
  }

  const bytes = files.reduce((total, file) => total + statSync(file).size, 0);
  console.log(
    `Build artifacts passed: ${files.length} emitted file(s), ${(bytes / 1024 / 1024).toFixed(1)} MiB, no build-only fixtures, source maps, or map references.`,
  );
}

if (isMainModule(import.meta.url)) run();

export { run };
