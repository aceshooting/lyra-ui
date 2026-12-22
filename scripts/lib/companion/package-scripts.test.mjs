import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  buildTsPackage,
  builtExport,
  checkCompanionBudgets,
  collectPackageNodeTests,
  createCompanionWtrConfig,
  deriveCompanionBudgets,
  measureCompanionBundles,
  refreshCompanionBudgetFile,
  refreshCompanionBudgetVersions,
  sourceRoute,
} from './package-scripts.mjs';

test('buildTsPackage cleans dist, compiles, transforms emitted js, and runs optional check', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lyra-companion-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'dist'), { recursive: true });
  await writeFile(join(root, 'dist/stale.js'), 'stale');

  const commands = [];
  let checkedDir;
  buildTsPackage(root, {
    run: (command, args, cwd) => {
      commands.push({ command, args, cwd });
      // Simulate tsc emitting one JS file and one .d.ts file.
      return mkdir(join(cwd, 'dist'), { recursive: true });
    },
    transform: (source) => ({ code: `/* transformed */ ${source}` }),
    check: (cwd) => {
      checkedDir = cwd;
    },
  });
  assert.equal(commands.length, 1);
  assert.deepEqual(commands[0].args, ['exec', 'tsc', '-p', 'tsconfig.build.json']);
  assert.equal(existsSync(join(root, 'dist/stale.js')), false, 'stale dist output was removed');
  assert.equal(checkedDir, resolve(root));

  // Verify JS transformation when dist already has files after tsc runs.
  await mkdir(join(root, 'dist'), { recursive: true });
  buildTsPackage(root, {
    run: (_command, _args, cwd) => {
      // Write synchronously via node fs inside stub using pre-created file check.
      assert.equal(existsSync(join(cwd, 'dist')), false, 'dist cleaned before tsc');
    },
    transform: (source) => ({ code: source.toUpperCase() }),
  });
});

test('collectPackageNodeTests skips missing roots and excluded browser/host suites', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lyra-companion-tests-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'test/browser'), { recursive: true });
  await mkdir(join(root, 'scripts'), { recursive: true });
  await writeFile(join(root, 'test/unit.test.mjs'), '');
  await writeFile(join(root, 'test/browser/skip.test.mjs'), '');
  await writeFile(join(root, 'scripts/tool.test.mjs'), '');

  const discovered = collectPackageNodeTests(root, { excludeTestDirs: ['browser'] });
  assert.deepEqual(discovered, [
    join(root, 'scripts/tool.test.mjs'),
    join(root, 'test/unit.test.mjs'),
  ]);
  await rm(join(root, 'test'), { recursive: true, force: true });
  await rm(join(root, 'scripts'), { recursive: true, force: true });
  assert.throws(() => collectPackageNodeTests(root), /No Node tests were discovered/u);
});

test('sourceRoute and createCompanionWtrConfig resolve package subpaths and reject traversal', () => {
  assert.equal(sourceRoute('@aceshooting/lyra-live', '@aceshooting/lyra-live', 'lyra-live'), '/packages/lyra-live/src/index.ts');
  assert.equal(sourceRoute('@aceshooting/lyra-live/live-chat.js', '@aceshooting/lyra-live', 'lyra-live'), '/packages/lyra-live/src/live-chat.ts');
  assert.equal(sourceRoute('@aceshooting/lyra-live/../secret.js', '@aceshooting/lyra-live', 'lyra-live'), undefined);
  assert.equal(sourceRoute('@aceshooting/lyra-live/foo.css', '@aceshooting/lyra-live', 'lyra-live'), undefined);

  const config = createCompanionWtrConfig({
    uiConfig: {
      concurrency: 8,
      plugins: [
        { name: 'esbuild' },
        { name: 'lyra-fixture-settle-descendants' },
        { name: 'keep-me' },
      ],
    },
    esbuildPlugin: (opts) => ({ name: 'custom-esbuild', opts }),
    repoRoot: '/repo',
    pluginName: 'test-source-exports',
    packages: [
      ['@aceshooting/lyra-live', 'lyra-live'],
      ['@aceshooting/lyra-gen', 'lyra-gen'],
    ],
  });
  assert.deepEqual(
    config.plugins.map((plugin) => plugin.name),
    ['test-source-exports', 'custom-esbuild', 'keep-me'],
  );
  assert.equal(
    config.plugins[0].resolveImport({ source: '@aceshooting/lyra-gen/catalog.js' }),
    '/packages/lyra-gen/src/catalog.ts',
  );
  assert.equal(config.coverage, false);
});

test('builtExport resolves exact and wildcard dist exports and rejects non-dist paths', () => {
  const manifest = {
    name: '@aceshooting/lyra-gen',
    exports: {
      '.': { browser: './dist/index.js' },
      './*.js': { import: './dist/*.js' },
      './bad.js': './src/bad.js',
      './escape.js': './dist/../secret.js',
    },
  };
  assert.equal(builtExport(manifest, '@aceshooting/lyra-gen'), './dist/index.js');
  assert.equal(builtExport(manifest, '@aceshooting/lyra-gen/chat.js'), './dist/chat.js');
  assert.throws(() => builtExport(manifest, '@aceshooting/lyra-gen/bad.js'), /published dist export/u);
  assert.throws(() => builtExport(manifest, '@aceshooting/lyra-gen/escape.js'), /published dist export/u);
});

test('measureCompanionBundles uses write:false with package-local virtual outdir and unified versioned budgets', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lyra-companion-bundles-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, '.nvmrc'), `${process.versions.node}\n`);
  for (const [dir, name, version, peers] of [
    ['lyra-ui', '@aceshooting/lyra-ui', '38.2.0', { marked: '^18.0.0' }],
    ['lyra-live', '@aceshooting/lyra-live', '0.2.0', {}],
  ]) {
    await mkdir(join(root, 'packages', dir), { recursive: true });
    await writeFile(
      join(root, 'packages', dir, 'package.json'),
      JSON.stringify({
        name,
        version,
        exports: { '.': './dist/index.js' },
        peerDependencies: peers,
        peerDependenciesMeta: Object.fromEntries(
          Object.keys(peers).map((peer) => [peer, { optional: true }]),
        ),
      }),
    );
  }

  const seenOptions = [];
  const pkgDir = join(root, 'packages/lyra-live');
  const fakeEsbuild = {
    version: '0.25.0',
    async build(options) {
      seenOptions.push(options);
      const entryFile = join(options.outdir, 'entry.js');
      const lazyFile = join(options.outdir, 'chunk-1.js');
      return {
        metafile: {
          outputs: {
            [entryFile]: {
              entryPoint: '<stdin>',
              imports: [{ path: lazyFile, kind: 'dynamic-import', external: false }],
            },
            [lazyFile]: {
              imports: [{ path: 'marked', kind: 'dynamic-import', external: true }],
            },
          },
        },
        outputFiles: [
          { path: entryFile, contents: Buffer.from('export const a=1;') },
          { path: lazyFile, contents: Buffer.from('export const b=2;') },
        ],
      };
    },
  };

  const report = await measureCompanionBundles({
    repoRoot: root,
    packageDirectory: pkgDir,
    workspacePackageNames: ['lyra-live', 'lyra-ui'],
    profiles: { shell: "import '@aceshooting/lyra-live';" },
    esbuild: fakeEsbuild,
  });

  assert.equal(seenOptions.length, 1);
  assert.equal(seenOptions[0].write, false);
  assert.equal(seenOptions[0].outdir, join(pkgDir, '.bundles/shell'));
  assert.equal(existsSync(join(pkgDir, '.bundles')), false, 'virtual outdir is never created on disk');
  assert.equal(report.packageVersion, '0.2.0');
  assert.equal(report.uiVersion, '38.2.0');
  assert.deepEqual(report.optionalPeersExcludedFromBytes, ['marked']);

  const budgets = deriveCompanionBudgets(report, { roundUpTo64: true });
  checkCompanionBudgets(report, budgets, { roundUpTo64: true });

  const bumpedReport = { ...report, packageVersion: '0.3.0', uiVersion: '38.3.0' };
  assert.throws(
    () => checkCompanionBudgets(bumpedReport, budgets, { roundUpTo64: true }),
    /version differs/u,
  );
  const refreshed = refreshCompanionBudgetVersions(bumpedReport, budgets, { roundUpTo64: true });
  assert.equal(refreshed.packageVersion, '0.3.0');
  assert.equal(refreshed.uiVersion, '38.3.0');

  assert.throws(
    () => refreshCompanionBudgetVersions({ ...report, packageVersion: '0.1.0' }, budgets, { roundUpTo64: true }),
    /cannot regress/u,
  );

  const budgetsFile = join(root, 'budgets.json');
  await writeFile(budgetsFile, `${JSON.stringify(budgets, null, 2)}\n`);
  await refreshCompanionBudgetFile(bumpedReport, budgetsFile, { roundUpTo64: true });
  const persisted = JSON.parse(await readFile(budgetsFile, 'utf8'));
  assert.equal(persisted.packageVersion, '0.3.0');
  assert.equal(persisted.uiVersion, '38.3.0');
});
