import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { withNativeCoverage } from '../coverage/wtr-native.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Run a child command synchronously in `directory`, failing closed on signal or non-zero exit. */
export function runCommand(command, args, directory) {
  const result = spawnSync(command, args, { cwd: directory, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with ${result.status ?? result.signal}`);
  }
}

/** Resolve the workspace esbuild module through `@aceshooting/lyra-ui`'s dev toolchain. */
function resolveWorkspaceEsbuild(repoRoot) {
  const uiPackage = join(resolve(repoRoot), 'packages/lyra-ui/package.json');
  const fromUi = createRequire(uiPackage);
  return createRequire(fromUi.resolve('@web/dev-server-esbuild'))('esbuild');
}

/**
 * Clean `dist/`, compile `tsconfig.build.json`, normalize emitted `.js` to `es2022`, and optionally
 * verify build artifacts.
 */
export function buildTsPackage(
  directory,
  {
    run = runCommand,
    check,
    transform,
    repoRoot = resolve(directory, '../..'),
  } = {},
) {
  const target = resolve(directory);
  rmSync(join(target, 'dist'), { recursive: true, force: true });
  run(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['exec', 'tsc', '-p', 'tsconfig.build.json'],
    target,
  );
  const outputDirectory = join(target, 'dist');
  if (existsSync(outputDirectory)) {
    const transformJs = transform ?? resolveWorkspaceEsbuild(repoRoot).transformSync;
    for (const file of readdirSync(outputDirectory, { recursive: true })) {
      if (!String(file).endsWith('.js')) continue;
      const filePath = join(outputDirectory, String(file));
      const { code } = transformJs(readFileSync(filePath, 'utf8'), {
        target: 'es2022',
        legalComments: 'inline',
      });
      writeFileSync(filePath, code);
    }
  }
  check?.(target);
}

function collectFiles(directory, suffix, excluded = new Set()) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(directory, entry.name);
    if (excluded.has(entryPath)) return [];
    return entry.isDirectory()
      ? collectFiles(entryPath, suffix, excluded)
      : entryPath.endsWith(suffix)
        ? [entryPath]
        : [];
  });
}

/**
 * Discover Node test files across `.test-output/src`, `test/`, and `scripts/`, skipping
 * browser-only directories listed in `excludeTestDirs` (relative to `test/`).
 */
export function collectPackageNodeTests(directory, { excludeTestDirs = [] } = {}) {
  const base = resolve(directory);
  const excluded = new Set(excludeTestDirs.map((sub) => join(base, 'test', sub)));
  const files = [
    ...collectFiles(join(base, '.test-output/src'), '.test.js'),
    ...collectFiles(join(base, 'test'), '.test.mjs', excluded),
    ...collectFiles(join(base, 'scripts'), '.test.mjs'),
  ].sort();
  if (!files.length) throw new Error('No Node tests were discovered.');
  return files;
}

/** Clean `.test-output/`, compile `tsconfig.test.json`, and run every discovered Node test. */
export function runPackageNodeTests(
  directory,
  { run = runCommand, excludeTestDirs = [] } = {},
) {
  const base = resolve(directory);
  rmSync(join(base, '.test-output'), { recursive: true, force: true });
  run(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['exec', 'tsc', '-p', 'tsconfig.test.json'],
    base,
  );
  run(
    process.execPath,
    ['--test', ...collectPackageNodeTests(base, { excludeTestDirs })],
    base,
  );
}

/** Map a package root or subpath `.js` import onto its TypeScript source, rejecting traversal. */
export function sourceRoute(source, packageName, directory) {
  if (source === packageName) return `/packages/${directory}/src/index.ts`;
  const prefix = `${packageName}/`;
  if (!source.startsWith(prefix) || !source.endsWith('.js')) return undefined;
  const route = source.slice(prefix.length, -3);
  if (route.split('/').some((part) => !part || part === '.' || part === '..')) return undefined;
  return `/packages/${directory}/src/${route}.ts`;
}

/**
 * Build a companion package's `web-test-runner` configuration sharing lyra-ui's browser commands
 * while resolving listed workspace packages directly to `src/*.ts`. The first listed package is the
 * one under test, which a coverage run (`LYRA_COMPANION_COVERAGE=1`) measures.
 */
export function createCompanionWtrConfig({
  uiConfig,
  esbuildPlugin,
  repoRoot,
  pluginName,
  packages,
  extraPlugins = [],
  files = ['test/browser/**/*.test.ts'],
  tsconfig = 'tsconfig.json',
}) {
  const config = {
    ...uiConfig,
    rootDir: repoRoot,
    files,
    groups: [],
    concurrency: process.env.WTR_CONCURRENCY
      ? uiConfig.concurrency
      : Math.min(4, uiConfig.concurrency),
    plugins: [
      ...extraPlugins,
      {
        name: pluginName,
        resolveImport({ source }) {
          for (const [packageName, directory] of packages) {
            const resolved = sourceRoute(source, packageName, directory);
            if (resolved) return resolved;
          }
          return undefined;
        },
      },
      esbuildPlugin({ ts: true, json: true, target: 'es2022', tsconfig }),
      ...uiConfig.plugins.filter(
        (plugin) =>
          plugin.name !== 'esbuild' && plugin.name !== 'lyra-fixture-settle-descendants',
      ),
    ],
    coverage: false,
  };
  if (process.env.LYRA_COMPANION_COVERAGE !== '1') return config;
  const [[, directory]] = packages;
  return withNativeCoverage(config, {
    repoRoot, directory, build: '.test-output/src', output: resolve(repoRoot, 'packages', directory, 'coverage/browser-v8'),
  });
}

function exportTarget(value) {
  if (typeof value === 'string') return value;
  for (const condition of ['browser', 'import', 'default']) {
    const found = value && typeof value === 'object' ? exportTarget(value[condition]) : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Resolve a package specifier through its `exports` map and require a safe `./dist/` target. */
export function builtExport(metadata, specifier) {
  const subpath = specifier === metadata.name ? '.' : `.${specifier.slice(metadata.name.length)}`;
  let result = exportTarget(metadata.exports?.[subpath]);
  if (!result) {
    for (const [key, value] of Object.entries(metadata.exports ?? {})) {
      const star = key.indexOf('*');
      if (star < 0 || !subpath.startsWith(key.slice(0, star)) || !subpath.endsWith(key.slice(star + 1))) {
        continue;
      }
      const tail = key.length - star - 1;
      const middle = subpath.slice(star, tail ? -tail : undefined);
      result = exportTarget(value)?.replaceAll('*', middle);
      if (result) break;
    }
  }
  if (!result?.startsWith('./dist/') || result.split('/').includes('..')) {
    throw new Error('A measured import must resolve to a published dist export.');
  }
  return result;
}

/**
 * Partition an esbuild `write: false` metafile into eager vs lazy JS/CSS/asset byte and gzip
 * totals plus sorted external import edges.
 */
function summarizeOutputs(result, workingDirectory) {
  const outputs = new Map(
    Object.entries(result.metafile.outputs).map(([file, metadata]) => [
      resolve(workingDirectory, file),
      metadata,
    ]),
  );
  const eager = new Set();
  const edgePath = (owner, targetPath) =>
    outputs.has(resolve(workingDirectory, targetPath))
      ? resolve(workingDirectory, targetPath)
      : resolve(dirname(owner), targetPath);
  const visit = (file) => {
    if (eager.has(file)) return;
    const output = outputs.get(file);
    if (!output) throw new Error('Missing output in bundle dependency graph.');
    eager.add(file);
    if (output.cssBundle) visit(edgePath(file, output.cssBundle));
    for (const edge of output.imports) {
      if (!edge.external && edge.kind !== 'dynamic-import') visit(edgePath(file, edge.path));
    }
  };
  for (const [file, metadata] of outputs) {
    if (metadata.entryPoint === '<stdin>') visit(file);
  }
  if (!eager.size) throw new Error('Bundle has no measured entry point.');
  const totals = {
    eagerJsBytes: 0,
    eagerJsGzipBytes: 0,
    lazyJsBytes: 0,
    lazyJsGzipBytes: 0,
    eagerCssBytes: 0,
    eagerCssGzipBytes: 0,
    lazyCssBytes: 0,
    lazyCssGzipBytes: 0,
    assetBytes: 0,
  };
  const files = result.outputFiles
    .map((file) => {
      const kind = file.path.endsWith('.js') ? 'Js' : file.path.endsWith('.css') ? 'Css' : 'asset';
      const phase = eager.has(file.path) ? 'eager' : 'lazy';
      const bytes = file.contents.byteLength;
      const gzipBytes = gzipSync(file.contents, { level: 9 }).byteLength;
      if (kind === 'asset') totals.assetBytes += bytes;
      else {
        totals[`${phase}${kind}Bytes`] += bytes;
        totals[`${phase}${kind}GzipBytes`] += gzipBytes;
      }
      return {
        file: basename(file.path),
        kind: kind.toLowerCase(),
        phase,
        bytes,
        gzipBytes,
        sha256: hash(file.contents),
      };
    })
    .sort((left, right) => left.file.localeCompare(right.file));
  const externalImports = [
    ...new Set(
      [...outputs.values()].flatMap((output) =>
        output.imports
          .filter((edge) => edge.external)
          .map((edge) => `${edge.kind}:${edge.path}`),
      ),
    ),
  ].sort();
  return { totals, files, externalImports };
}

/** Create an esbuild plugin resolving workspace `@aceshooting/*` imports onto their built `./dist/`. */
function createPublishedExportsPlugin(workspacePackages) {
  const escaped = workspacePackages
    .map(([metadata]) => metadata.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
    .join('|');
  const filter = new RegExp(`^(?:${escaped})(?:/|$)`);
  return {
    name: 'published-package-exports',
    setup(build) {
      build.onResolve({ filter }, (args) => {
        const found = workspacePackages.find(
          ([metadata]) => args.path === metadata.name || args.path.startsWith(`${metadata.name}/`),
        );
        if (!found) return undefined;
        return { path: resolve(found[1], builtExport(found[0], args.path)) };
      });
    },
  };
}

const round64 = (bytes) => Math.ceil(bytes / 64) * 64;

/** Maximum allowed ceiling for a measured metric under repository JS (2%) / CSS (4%) headroom. */
export function ceilingForMetric(metric, bytes, { roundUpTo64 = false } = {}) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error('Invalid measured byte count.');
  const percent = metric.includes('Css') ? 4 : metric.includes('Js') ? 2 : 0;
  const scaled = Math.floor((bytes * (100 + percent)) / 100);
  return roundUpTo64 ? Math.max(round64(bytes), scaled) : scaled;
}

function stableVersionParts(version) {
  if (
    typeof version !== 'string' ||
    !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u.test(version)
  ) {
    throw new Error('Bundle budget package versions must be stable release versions.');
  }
  const parts = version.split('.').map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part))) {
    throw new Error('Bundle budget package version is out of range.');
  }
  return parts;
}

/**
 * Measure minified browser ESM profiles for a companion package using `write: false` and a
 * package-local virtual `outdir` (no `/tmp` scratch directories are created).
 */
export async function measureCompanionBundles({
  repoRoot,
  packageDirectory,
  workspacePackageNames,
  profiles: profileMap,
  esbuild,
  checkPinnedNode = true,
}) {
  const root = resolve(repoRoot);
  const pkgDir = resolve(packageDirectory);
  if (checkPinnedNode) {
    const pinned = (await readFile(join(root, '.nvmrc'), 'utf8')).trim();
    if (process.versions.node !== pinned) {
      throw new Error('Use the pinned .nvmrc Node version for bundle measurements.');
    }
  }
  const workspacePackages = await Promise.all(
    workspacePackageNames.map(async (dirName) => {
      const directory = join(root, 'packages', dirName);
      return [JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')), directory];
    }),
  );
  const ownManifest =
    workspacePackages.find(([, directory]) => directory === pkgDir)?.[0] ??
    JSON.parse(await readFile(join(pkgDir, 'package.json'), 'utf8'));
  const uiManifest =
    workspacePackages.find(([metadata]) => metadata.name === '@aceshooting/lyra-ui')?.[0] ??
    JSON.parse(await readFile(join(root, 'packages/lyra-ui/package.json'), 'utf8'));
  const optionalPeers = [
    ...new Set(
      workspacePackages.flatMap(([metadata]) =>
        Object.keys(metadata.peerDependencies ?? {}).filter(
          (name) => metadata.peerDependenciesMeta?.[name]?.optional,
        ),
      ),
    ),
  ].sort();
  const bundler = esbuild ?? resolveWorkspaceEsbuild(root);
  const plugin = createPublishedExportsPlugin(workspacePackages);
  const profiles = [];
  for (const [name, contents] of Object.entries(profileMap)) {
    const result = await bundler.build({
      absWorkingDir: pkgDir,
      stdin: { contents, resolveDir: pkgDir, sourcefile: '<stdin>' },
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      splitting: true,
      minify: true,
      sourcemap: false,
      write: false,
      metafile: true,
      // Pure virtual path for `write: false`: nothing is written to disk or RAM-backed tmpfs.
      outdir: join(pkgDir, '.bundles', name),
      entryNames: 'entry',
      chunkNames: 'chunk-[hash]',
      assetNames: 'asset-[hash]',
      conditions: ['browser', 'production'],
      define: { 'process.env.NODE_ENV': '"production"' },
      external: optionalPeers.flatMap((peer) => [peer, `${peer}/*`]),
      plugins: [plugin],
      logLevel: 'silent',
    });
    const measured = summarizeOutputs(result, pkgDir);
    const eagerExternal = measured.externalImports.filter(
      (edge) => !edge.startsWith('dynamic-import:'),
    );
    if (eagerExternal.length) throw new Error(`Unbundled eager dependency in ${name}.`);
    profiles.push({ name, ...measured });
  }
  return {
    schemaVersion: 1,
    packageVersion: ownManifest.version,
    uiVersion: uiManifest.version,
    nodeVersion: process.versions.node,
    esbuildVersion: bundler.version,
    optionalPeersExcludedFromBytes: optionalPeers,
    measurement:
      'Minified production browser ESM; built library exports; CSS-in-JS remains in JS; optional peer bytes are excluded and every external import is listed.',
    profiles,
  };
}

/** Derive version-stamped companion bundle budgets from a fresh measurement report. */
export function deriveCompanionBudgets(
  report,
  { roundUpTo64 = false, policy } = {},
) {
  stableVersionParts(report.packageVersion);
  stableVersionParts(report.uiVersion);
  return {
    schemaVersion: 1,
    packageVersion: report.packageVersion,
    uiVersion: report.uiVersion,
    nodeVersion: report.nodeVersion,
    esbuildVersion: report.esbuildVersion,
    policy:
      policy ?? {
        javascriptHeadroomPercent: 2,
        cssHeadroomPercent: 4,
        assetHeadroomPercent: 0,
        basis:
          'Companion ceilings use measured production bytes with floor(1.02 x JS) and floor(1.04 x CSS), following repository review limits; assets have no allowance. Gzip is summed per independently transferred file.',
      },
    profiles: Object.fromEntries(
      report.profiles.map((profile) => [
        profile.name,
        {
          measured: profile.totals,
          ceilings: Object.fromEntries(
            Object.entries(profile.totals).map(([metric, bytes]) => [
              metric,
              roundUpTo64 ? round64(bytes) : ceilingForMetric(metric, bytes),
            ]),
          ),
          externalImports: profile.externalImports,
        },
      ]),
    ),
  };
}

/** Validate measured bundle profiles against version-stamped budgets and headroom policy. */
export function checkCompanionBudgets(report, budgets, { roundUpTo64 = false } = {}) {
  for (const versions of [report, budgets]) {
    stableVersionParts(versions.packageVersion);
    stableVersionParts(versions.uiVersion);
  }
  if (
    budgets.schemaVersion !== 1 ||
    budgets.packageVersion !== report.packageVersion ||
    budgets.uiVersion !== report.uiVersion ||
    budgets.nodeVersion !== report.nodeVersion ||
    budgets.esbuildVersion !== report.esbuildVersion
  ) {
    throw new Error('Bundle budget toolchain or package version differs; remeasure and review.');
  }
  if (
    JSON.stringify(Object.keys(budgets.profiles).sort()) !==
    JSON.stringify(report.profiles.map((profile) => profile.name).sort())
  ) {
    throw new Error('Bundle budget profile set differs.');
  }
  for (const profile of report.profiles) {
    const budget = budgets.profiles[profile.name];
    if (JSON.stringify(profile.externalImports) !== JSON.stringify(budget.externalImports)) {
      throw new Error(`External dependency inventory changed: ${profile.name}`);
    }
    const metrics = Object.keys(profile.totals).sort();
    if (
      JSON.stringify(metrics) !== JSON.stringify(Object.keys(budget.measured).sort()) ||
      JSON.stringify(metrics) !== JSON.stringify(Object.keys(budget.ceilings).sort())
    ) {
      throw new Error(`Bundle metric inventory changed: ${profile.name}`);
    }
    for (const [metric, measured] of Object.entries(profile.totals)) {
      const baseline = budget.measured[metric];
      const ceiling = budget.ceilings[metric];
      if (
        !Number.isSafeInteger(measured) ||
        measured < 0 ||
        !Number.isSafeInteger(baseline) ||
        !Number.isSafeInteger(ceiling) ||
        ceiling < baseline ||
        ceiling > ceilingForMetric(metric, baseline, { roundUpTo64 }) ||
        measured > ceiling
      ) {
        throw new Error(`Bundle budget exceeded: ${profile.name}/${metric}`);
      }
    }
  }
}

/** Advance release stamps only after verifying non-regression and existing ceilings. */
export function refreshCompanionBudgetVersions(report, budgets, options = {}) {
  for (const key of ['packageVersion', 'uiVersion']) {
    const previous = stableVersionParts(budgets[key]);
    const next = stableVersionParts(report[key]);
    const difference = next.findIndex((part, index) => part !== previous[index]);
    if (difference >= 0 && next[difference] < previous[difference]) {
      throw new Error('Bundle budget package versions cannot regress.');
    }
  }
  const proposed = {
    ...budgets,
    packageVersion: report.packageVersion,
    uiVersion: report.uiVersion,
  };
  checkCompanionBudgets(report, proposed, options);
  return proposed;
}

/** Refresh one existing budget file in place after validating its current baseline. */
export async function refreshCompanionBudgetFile(report, budgetsFile, options = {}) {
  const handle = await open(budgetsFile, 'r+');
  try {
    const refreshed = refreshCompanionBudgetVersions(
      report,
      JSON.parse(await handle.readFile('utf8')),
      options,
    );
    const contents = Buffer.from(`${JSON.stringify(refreshed, null, 2)}\n`, 'utf8');
    let written = 0;
    while (written < contents.byteLength) {
      const result = await handle.write(contents, written, contents.byteLength - written, written);
      if (!result.bytesWritten) throw new Error('Could not write refreshed bundle budget versions.');
      written += result.bytesWritten;
    }
    await handle.truncate(contents.byteLength);
    return refreshed;
  } finally {
    await handle.close();
  }
}
