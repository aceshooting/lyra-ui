import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compactBuildCss } from '../packages/lyra-ui/scripts/compact-build-css.mjs';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { declaredTypeEntrypoints } from './packed-attw.mjs';
import { writeBundleEntries } from './packed-bundle-entries.mjs';
import { suppliedPackedTarball, writePackedUiOverride } from './packed-tarball-input.mjs';

const checkerSource = await readFile(
  new URL('check-packed-consumer.mjs', import.meta.url),
  'utf8',
);
const entrySource = await readFile(new URL('packed-bundle-entries.mjs', import.meta.url), 'utf8');
const bundleSource = await readFile(new URL('packed-bundle-consumer.mjs', import.meta.url), 'utf8');
const importSource = await readFile(new URL('packed-import-contracts.mjs', import.meta.url), 'utf8');
const companionSource = await readFile(new URL('packed-companion-consumer.mjs', import.meta.url), 'utf8');
const bundleBudgets = JSON.parse(
  await readFile(
    new URL('../packages/lyra-ui/scripts/bundle-budgets.json', import.meta.url),
    'utf8',
  ),
);

test('the installed pnpm reads the packed UI override for a standalone companion consumer', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-packed-ui-override-'));
  try {
    const uiSpecifier = 'file:../reviewed packages/lyra-ui.tgz';
    await writeFile(join(directory, 'package.json'), JSON.stringify({ name: 'packed-ui-override-test', private: true }));
    await writePackedUiOverride(directory, uiSpecifier);
    const effective = execFileSync('pnpm', ['config', 'get', 'overrides', '--json'], {
      cwd: directory, encoding: 'utf8',
    });
    assert.deepEqual(JSON.parse(effective), { '@aceshooting/lyra-ui': uiSpecifier });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('the migrated consumer configures its modular worker without changing native map or core builds', async () => {
  const start = entrySource.indexOf("  await writeFile(\n    join(fixtureDir, 'vite.config.mjs'),");
  const end = entrySource.indexOf('\n\n  const bundleSources =', start);
  assert.ok(start >= 0 && end > start);
  let config;
  await new Function('writeFile', 'join', 'fixtureDir', 'optionalPeers',
    `return (async () => { ${entrySource.slice(start, end)} })();`
  )(async (_path, source) => { config = source; }, join, '/fixture', []);
  const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  config = config
    .replace("from 'vite'", `from '${moduleUrl('export const defineConfig = value => value;')}'`)
    .replace("import('@aceshooting/lyra-map/vite')",
      `import('${moduleUrl("export const lyraMapWorkerPlugin = () => ({ name: 'modular-worker' });")}')`);
  const previous = process.env.LYRA_BUNDLE_ENTRY;
  try {
    for (const entry of ['migratedX', 'map', 'core']) {
      process.env.LYRA_BUNDLE_ENTRY = entry;
      const { default: result } = await import(moduleUrl(`${config}\n// ${entry}`));
      assert.deepEqual(result.plugins.map(plugin => plugin.name),
        entry === 'migratedX' ? ['modular-worker', 'packed-consumer-graph'] : ['packed-consumer-graph']);
      if (entry === 'map') assert.deepEqual(result.build.rollupOptions.external, ['@aceshooting/lyra-map']);
    }
  } finally {
    if (previous === undefined) delete process.env.LYRA_BUNDLE_ENTRY;
    else process.env.LYRA_BUNDLE_ENTRY = previous;
  }
});

test('the measured map fixture resolves the qualified workspace engine and sanitizer', async () => {
  const start = checkerSource.indexOf('async function writeFixture(');
  const end = checkerSource.indexOf("  await writeFile(join(fixtureDir, '.npmrc')", start);
  const optionalCall = checkerSource.match(/^    await (writeFixture\(optionalFixture,[^\n]+\));$/mu)?.[1];
  assert.ok(start >= 0 && end > start && optionalCall);
  let fixtureManifest;
  const { toolchain, currentVersions } = JSON.parse(await readFile(new URL('peer-compatibility-profiles.json', import.meta.url), 'utf8'));
  const peers = { dompurify: '^3' };
  const writeFixture = new Function('writeFile', 'join', 'relative', 'uiPackageJson', 'FIXTURE_OPTIONAL_PEERS', 'fixtureToolchain', 'qualifiedPeers',
    `return (${checkerSource.slice(start, end)}});`
  )(async (_file, content) => { fixtureManifest = JSON.parse(content); }, join, relative, { dependencies: { lit: '3.3.3' } }, peers, toolchain, currentVersions);
  await new Function('writeFixture', 'optionalFixture', 'uiTarball', 'flagsTarball', 'translationsTarball', 'mapTarball',
    `return ${optionalCall};`
  )(writeFixture, '/fixture', '/ui.tgz', '/flags.tgz', '/translations.tgz', '/map.tgz');

  const workspaceRequire = createRequire(new URL('../packages/lyra-ui/package.json', import.meta.url));
  const { version: workspaceVersion } = workspaceRequire('maplibre-gl/package.json');
  assert.match(workspaceVersion, /^6\.\d+\.\d+$/u);
  assert.equal(fixtureManifest.devDependencies['maplibre-gl'], workspaceVersion,
    'the measured packed graph must use the exact same engine as the frozen workspace');
  assert.equal(fixtureManifest.devDependencies.dompurify, workspaceRequire('dompurify').version,
    'the measured lazy sanitizer chunk must use the workspace version');
  // The bundler shapes the measured chunk graph, so it must be the one the lockfile resolves too.
  const rootRequire = createRequire(new URL('../package.json', import.meta.url));
  assert.equal(fixtureManifest.devDependencies.vite, rootRequire('vite/package.json').version,
    'the packed fixture must build with the workspace-resolved Vite');
  assert.equal(fixtureManifest.devDependencies.typescript, workspaceRequire('typescript/package.json').version,
    'the packed fixture must type-check with the workspace-resolved TypeScript');
  await writeFixture('/fixture', '/ui.tgz', '/flags.tgz', true, '^5.24.0', undefined, '/translations.tgz', '/map.tgz');
  assert.equal(fixtureManifest.devDependencies.dompurify, peers.dompurify,
    'the npm compatibility fixture still exercises the peer range');
});

test('caps measured core and optional graphs without an implicit binary allowance', () => {
  const block = entrySource.match(/const coreRawBudget = \{(?<body>[\s\S]*?)\n\};/u);
  assert.ok(block?.groups?.body, 'coreRawBudget must remain an inspectable measured budget');

  const terms = Object.fromEntries(
    [...block.groups.body.matchAll(/^\s*(?<name>[A-Za-z][A-Za-z0-9]*):\s*(?<value>[\d_]+),$/gmu)]
      .map((match) => [match.groups.name, Number(match.groups.value.replaceAll('_', ''))]),
  );
  assert.deepEqual(terms, {
    reviewedCoreMeasurementBytes: 10_614_238,
    reviewedRequiredShikiAssetBytes: 466_610,
    selectedRegressionHeadroomBytes: 34,
  });
  const nonAssetCeiling = terms.reviewedCoreMeasurementBytes + terms.selectedRegressionHeadroomBytes;
  const ceiling = nonAssetCeiling;
  assert.equal(nonAssetCeiling, 10_614_272);
  assert.equal(ceiling, 10_614_272);
  assert.equal(ceiling, Math.ceil(terms.reviewedCoreMeasurementBytes / 64) * 64,
    'the measured full graph receives only the next 64-byte boundary');
  assert.ok(terms.selectedRegressionHeadroomBytes / terms.reviewedCoreMeasurementBytes < 0.005,
    'the selected raw regression headroom must remain below 0.5%');
  assert.match(
    entrySource,
    /maxRawBytes:\s*coreRawBudget\.reviewedCoreMeasurementBytes\s*\+\s*coreRawBudget\.selectedRegressionHeadroomBytes\s*,/u,
    'the core bundle entry must use the exact reviewed measurement and selected headroom',
  );
  assert.match(entrySource,
    /maxNonAssetRawBytes:\s*coreRawBudget\.reviewedCoreMeasurementBytes\s*\+\s*coreRawBudget\.selectedRegressionHeadroomBytes\s*,/u);
  assert.match(entrySource,
    /codeBlock:\s*\{[^}]*maxRawBytes:\s*600_000,[^}]*forbidShikiWasm:\s*true,/u);
  const overageGate = bundleSource.match(/if \(config\.maxRawBytes != null && output\.rawBytes > config\.maxRawBytes\) \{[\s\S]*?\n  \}/u)?.[0];
  assert.ok(overageGate, 'the packed raw-byte gate must remain inspectable');
  const inspectOverage = new Function('output', 'config', 'formatBytes', `const violations = []; ${overageGate}\nreturn violations;`);
  assert.deepEqual(inspectOverage({ rawBytes: ceiling }, { maxRawBytes: ceiling }, String), []);
  const overage = inspectOverage({ rawBytes: ceiling + 1 }, { maxRawBytes: ceiling }, String);
  assert.equal(overage.length, 1, 'one byte above the reviewed raw ceiling must fail');
  assert.match(overage[0], /exceeds budget/u);

  for (const [entry, measurement, expectedCeiling] of [
    ['map', 2_888_625, 2_888_640],
    ['graph', 736_449, 736_512],
  ]) {
    const entryBlock = entrySource.match(new RegExp(`^  ${entry}: \\{([\\s\\S]*?)^  \\},`, 'mu'))?.[1];
    assert.ok(entryBlock, `${entry} must retain its packed bundle canary`);
    const actualCeiling = Number(entryBlock.match(/maxRawBytes:\s*([\d_]+),/u)?.[1].replaceAll('_', ''));
    assert.equal(actualCeiling, expectedCeiling, `${entry} retains its exact reviewed ceiling`);
    assert.equal(actualCeiling, Math.ceil(measurement / 64) * 64,
      `${entry} receives only the next 64-byte boundary`);
    assert.deepEqual(inspectOverage({ rawBytes: measurement }, { maxRawBytes: actualCeiling }, String), []);
    assert.deepEqual(inspectOverage({ rawBytes: actualCeiling }, { maxRawBytes: actualCeiling }, String), []);
    const optionalOverage = inspectOverage({ rawBytes: actualCeiling + 1 }, { maxRawBytes: actualCeiling }, String);
    assert.equal(optionalOverage.length, 1, `${entry} must fail one byte above its reviewed raw ceiling`);
    assert.match(optionalOverage[0], /exceeds budget/u);
  }
});

test('the asset allowance rejects missing, duplicate, corrupt, or resized binaries and cannot fund JavaScript growth', () => {
  const source = bundleSource.match(/function requiredShikiAssetFindings\([^]*?\n\}/u)?.[0];
  assert.ok(source, 'required asset accounting must remain independently testable');
  assert.match(bundleSource, /violations\.push\(\.\.\.requiredShikiAssetFindings\(/u,
    'the packed bundle gate must enforce the required asset findings');
  const inspect = new Function('createHash', `return (${source});`)(createHash);
  const requiredBytes = 466_610;
  const packagedWasm = Buffer.alloc(requiredBytes, 7);
  const originalCap = 4_993_154;
  const input = {
    rawBytes: originalCap + requiredBytes,
    wasmFiles: [{ bytes: Buffer.from(packagedWasm) }],
    packagedWasm, requiredBytes, maxNonAssetRawBytes: originalCap,
  };
  assert.deepEqual(inspect(input), [], 'the exact asset plus original non-asset ceiling fits');
  assert.ok(inspect({ ...input, wasmFiles: [] }).some(message => message.includes('exactly one')));
  assert.ok(inspect({ ...input, wasmFiles: [...input.wasmFiles, ...input.wasmFiles] })
    .some(message => message.includes('exactly one')));
  const corrupt = Buffer.from(packagedWasm);
  corrupt[0] ^= 1;
  assert.ok(inspect({ ...input, wasmFiles: [{ bytes: corrupt }] })
    .some(message => message.includes('differs')));
  assert.ok(inspect({ ...input, wasmFiles: [{ bytes: packagedWasm.subarray(1) }] })
    .some(message => message.includes('differs')));
  assert.ok(inspect({ ...input, packagedWasm: packagedWasm.subarray(1) })
    .some(message => message.includes('reviewed asset allowance')));
  assert.ok(inspect({ ...input, rawBytes: input.rawBytes + 1 })
    .some(message => message.includes('non-asset raw')));
  // Without the binary, excess JS could fit beneath the aggregate ceiling alone.
  const hiddenGrowth = { ...input, rawBytes: originalCap + 1, wasmFiles: [] };
  assert.ok(hiddenGrowth.rawBytes < input.rawBytes);
  assert.ok(inspect(hiddenGrowth).some(message => message.includes('non-asset raw')));
  const smallBinary = Buffer.alloc(1);
  assert.ok(inspect({ ...hiddenGrowth, wasmFiles: [{ bytes: smallBinary }] })
    .some(message => message.includes('non-asset raw')));
  // The same allowance leaves the separate code-block JavaScript limit unchanged.
  assert.deepEqual(inspect({ ...input, rawBytes: 600_000 + requiredBytes, maxNonAssetRawBytes: 600_000 }), []);
  assert.ok(inspect({ ...input, rawBytes: 600_001 + requiredBytes, maxNonAssetRawBytes: 600_000 })
    .some(message => message.includes('non-asset raw')));
});

test('keeps the packed button canary aligned with the authoritative granular hard budget', () => {
  const budgetPath = 'dist/components/lr-button.js';
  const ceilingBytes = bundleBudgets[budgetPath] * 1024;
  assert.ok(Number.isSafeInteger(ceilingBytes) && ceilingBytes > 0,
    'the granular button entry must retain an exact positive byte ceiling');
  assert.ok(ceilingBytes >= bundleBudgets.$reviewedGzipBytes[budgetPath],
    'the reviewed button measurement remains within the authoritative ceiling');
  assert.match(
    entrySource,
    /const buttonGranularBudgetKilobytes = granularBundleBudgets\[BUTTON_GRANULAR_ENTRY\];/u,
    'the packed canary must read the granular entry instead of copying its value',
  );
  assert.match(
    entrySource,
    /button:\s*\{[\s\S]*?maxGzipBytes:\s*buttonGranularBudgetBytes,[\s\S]*?\n\s*\},/u,
    'the packed button entry must derive its byte ceiling from the authoritative granular budget',
  );
  assert.doesNotMatch(
    entrySource,
    /button:\s*\{[\s\S]*?maxGzipBytes:\s*\d+\s*\*\s*1024,[\s\S]*?\n\s*\},/u,
    'the packed canary must not reintroduce a second literal KiB ceiling',
  );
  const guard = entrySource.match(/const buttonGranularBudgetKilobytes = [\s\S]*?\n\}/u)?.[0];
  assert.ok(guard, 'the authority validation must remain inspectable');
  const validate = new Function('granularBundleBudgets', 'BUTTON_GRANULAR_ENTRY', `${guard}\nreturn buttonGranularBudgetBytes;`);
  assert.equal(validate(bundleBudgets, budgetPath), ceilingBytes);
  for (const invalid of [undefined, null, '30', NaN, Infinity, 0, -1, 30 + 0.5 / 1024]) {
    assert.throws(() => validate({ [budgetPath]: invalid }, budgetPath), TypeError,
      `invalid authority ${String(invalid)} must fail closed`);
  }
  const overageGate = bundleSource.match(/if \(config\.maxGzipBytes != null && output\.gzipBytes > config\.maxGzipBytes\) \{[\s\S]*?\n  \}/u)?.[0];
  assert.ok(overageGate, 'the actual packed-byte gate must remain inspectable');
  const inspectOverage = new Function('output', 'config', 'formatBytes', `const violations = []; ${overageGate}\nreturn violations;`);
  assert.deepEqual(inspectOverage({ gzipBytes: ceilingBytes }, { maxGzipBytes: ceilingBytes }, String), []);
  const overage = inspectOverage({ gzipBytes: ceilingBytes + 1 }, { maxGzipBytes: ceilingBytes }, String);
  assert.equal(overage.length, 1, 'one byte over the authoritative ceiling must fail');
  assert.match(overage[0], /exceeds budget/u);
});

test('gates packed form-label retention without modal overlay infrastructure', () => {
  assert.match(
    entrySource,
    /formControlLabel:\s*\{\s*fixture:\s*'core',\s*\}/u,
    'a dedicated packed form-label graph must be built',
  );
  assert.match(
    bundleSource,
    /the packed form-control label installer was tree-shaken/u,
    'the packed graph must fail if the installer disappears',
  );
  assert.match(
    bundleSource,
    /the form-control label graph retained modal overlay modules/u,
    'the packed graph must reject modal overlay dependencies',
  );
});

test('gates packed anchored surfaces on a lean initial graph and a real first-open chunk', () => {
  for (const entry of ['anchoredPopover', 'anchoredCombobox']) {
    assert.match(
      entrySource,
      new RegExp(`${entry}:\\s*\\{\\s*fixture:\\s*'core',\\s*\\}`, 'u'),
      `${entry} must have a dedicated packed graph`,
    );
  }
  assert.match(
    bundleSource,
    /initial graph eagerly retained the positioning runtime/u,
    'the packed graph must reject Floating UI in an anchored surface entry closure',
  );
  assert.match(
    bundleSource,
    /bundle lost its first-open positioning chunk/u,
    'the packed graph must require the deferred runtime chunk to remain reachable',
  );
  assert.match(
    bundleSource,
    /graph retained modal overlay modules/u,
    'the packed anchored graph must reject modal machinery',
  );
});

test('gates first-interaction registration without charging Lyra to the static shell', () => {
  for (const entry of ['firstInteractionPopover', 'firstInteractionCombobox']) {
    assert.match(
      entrySource,
      new RegExp(`${entry}:\\s*\\{[\\s\\S]*?maxInitialGzipBytes:\\s*3_700,`, 'u'),
      `${entry} must preserve the reviewed 3.7 KiB shell ceiling`,
    );
  }
  assert.match(
    bundleSource,
    /pulled Lyra into the initial shell/u,
    'the packed graph must reject any eager Lyra module in this adoption shape',
  );
  assert.match(
    bundleSource,
    /lost its deferred registration/u,
    'the packed graph must still contain the requested component registration',
  );
  assert.match(
    bundleSource,
    /emitted no dynamic registration edge/u,
    'the packed graph must prove the registration stays behind first interaction',
  );
  assert.match(
    bundleSource,
    /lost its functional native fallback markup/u,
    'the packed fixture must retain a real pre-JavaScript disclosure or form control',
  );
  assert.match(
    entrySource,
    /<details id="fallback-popover">/u,
    'the popover fixture must use a native disclosure fallback',
  );
  assert.match(
    entrySource,
    /<datalist id="country-options">/u,
    'the combobox fixture must use a native datalist fallback',
  );
});

/** The checker's shadcnTheme marker table, evaluated from its source (importing it runs the gate). */
function shadcnThemeRetentionMarkers() {
  const declaration = bundleSource.match(
    /const SHADCN_THEME_RETENTION_MARKERS = (?<body>Object\.freeze\(\{[\s\S]*?\n\}\));/u,
  );
  assert.ok(declaration?.groups?.body, 'SHADCN_THEME_RETENTION_MARKERS must remain an inspectable top-level table');
  const markers = new Function(`return ${declaration.groups.body};`)();
  assert.ok(markers.preset.length > 0 && markers.baseTheme.length > 0, 'both marker lists must be non-empty');
  for (const marker of [...markers.preset, ...markers.baseTheme]) assert.ok(marker instanceof RegExp);
  return markers;
}

test('gates the shadcn look canary on exact installed stylesheet provenance and retained content', async () => {
  assert.match(
    entrySource,
    /shadcnTheme: `import '@aceshooting\/lyra-ui\/looks\/shadcn\.css';\\nimport '@aceshooting\/lyra-ui\/theme\.css';/u,
    'the canary imports the look first, then the base theme',
  );
  const branch = bundleSource.match(/if \(entry === 'shadcnTheme'\) \{(?<body>[\s\S]*?)\n {2}\}\n/u)?.groups?.body;
  assert.ok(branch, 'the shadcnTheme bundle assertion must remain inspectable');
  assert.match(branch, /SHADCN_THEME_RETENTION_MARKERS\.preset/u);
  assert.match(branch, /SHADCN_THEME_RETENTION_MARKERS\.baseTheme/u);
  assert.match(branch, /bundledModuleIds/u, 'the shared default look requires emitted module provenance');
  assert.match(branch, /realpath/u, 'stylesheet identity must resolve the installed package path');

  const markers = shadcnThemeRetentionMarkers();
  const packageDir = fileURLToPath(new URL('../packages/lyra-ui/', import.meta.url));
  const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//gu, '');
  const sources = {
    preset: stripComments(await readFile(join(packageDir, 'src', 'looks', 'shadcn.css'), 'utf8')),
    baseTheme: stripComments(await readFile(join(packageDir, 'src', 'theme.css'), 'utf8')),
  };
  // The tarball ships the build's minified copies, so check those forms too.
  const scratch = await mkdtemp(join(tmpdir(), 'lyra-packed-theme-markers-'));
  const minified = {};
  try {
    await copyFile(join(packageDir, 'src', 'looks', 'shadcn.css'), join(scratch, 'shadcn.css'));
    await copyFile(join(packageDir, 'src', 'theme.css'), join(scratch, 'theme.css'));
    await compactBuildCss(scratch);
    minified.preset = await readFile(join(scratch, 'shadcn.css'), 'utf8');
    minified.baseTheme = await readFile(join(scratch, 'theme.css'), 'utf8');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  const inspect = new Function('output', 'readFile', 'SHADCN_THEME_RETENTION_MARKERS', 'bundledModuleIds', 'fixtureDir', 'join', 'realpath', `
    return (async () => {
      const violations = [];
      ${branch}
      return violations;
    })();
  `);
  for (const [form, texts] of [['source', sources], ['minified', minified]]) {
    const installed = '/consumer/node_modules/@aceshooting/lyra-ui/dist';
    const inspectFiles = (files, moduleIds = files.map(file => `${installed}/${file === 'preset.css' ? 'looks/shadcn.css' : 'theme.css'}`)) => inspect(
      { files },
      async (file) => texts[file === 'preset.css' ? 'preset' : 'baseTheme'],
      markers,
      moduleIds,
      '/consumer',
      join,
      async path => path,
    );
    assert.deepEqual(await inspectFiles(['preset.css', 'base.css']), [], `${form}: both stylesheets retained`);
    const withoutPreset = await inspectFiles(['base.css']);
    assert.equal(withoutPreset.length, 1, `${form}: missing preset fails independently`);
    assert.match(withoutPreset[0], /no retained look/u);
    const withoutBase = await inspectFiles(['preset.css']);
    assert.equal(withoutBase.length, 1, `${form}: missing base fails independently`);
    assert.match(withoutBase[0], /no retained base theme/u);
    assert.equal((await inspectFiles([])).length, 2, `${form}: neither stylesheet retained`);
    assert.equal((await inspectFiles(['preset.css', 'base.css'], [`${installed}/theme.css`])).length, 1,
      `${form}: combined default content cannot substitute for the explicit look module`);
    assert.equal((await inspectFiles(['preset.css', 'base.css'], [`${installed}/looks/shadcn.css`])).length, 1,
      `${form}: both content streams cannot substitute for the explicit base module`);
    assert.equal((await inspectFiles(['preset.css', 'base.css'], [
      `/foreign${installed}/looks/shadcn.css`, `${installed}/theme.css`,
    ])).length, 1, `${form}: a matching foreign path suffix cannot substitute for the installed look`);
    assert.equal((await inspect(
      { files: ['combined.css'] }, async () => '', markers,
      [`${installed}/looks/shadcn.css`, `${installed}/theme.css`], '/consumer', join, async path => path,
    )).length, 2, `${form}: module provenance cannot substitute for emitted stylesheet content`);
    for (const owner of ['preset', 'baseTheme']) {
      for (const marker of markers[owner]) {
        assert.match(texts[owner], marker, `${form} ${owner}: ${marker} must occur in the file it vouches for`);
      }
    }
  }
});


test('packed migration inventory requires the complete bundled runtime and rejects additions or omissions', async () => {
  const preflight = checkerSource.match(
    /async function verifyPackedMigrationCli\(fixtureDir\) \{(?<body>[\s\S]*?)\n  const migrationFixture =/u,
  )?.groups?.body;
  assert.ok(preflight, 'the real CLI inventory preflight must be exercised');
  const inspect = new Function('fixtureDir', 'readdir', 'join', `return (async () => {${preflight}})();`);
  const files = [
    'init-agents.mjs', 'lyra-ui.mjs', 'migrate-wa.mjs', 'migration-contract.json.gz',
  ];
  const check = (entries) => inspect('/fixture', async () => [...entries], join);
  await check([...files].reverse());
  for (const missing of files) {
    await assert.rejects(check(files.filter((file) => file !== missing)), /Packed migration runtime must contain only/u, missing);
  }
  for (const extra of ['unexpected.mjs', 'fixtures', 'migrate-wa.mjs']) {
    await assert.rejects(check([...files, extra]), /Packed migration runtime must contain only/u, extra);
  }
});

test('declares Lit directly for consumer-authored migration templates', () => {
  assert.match(checkerSource, /lit:\s*uiPackageJson\.dependencies\.lit/u);
  assert.match(checkerSource, /const uiTarball = \(await suppliedPackedTarball\(PACKED_TARBALL_ENVIRONMENT\.ui, \{[^}]*\}\)\) \?\? await pack\(uiPackage, tarballDir\);\s*if \(migrationArtifactsDir\) await preservePackedTarball/u);
  assert.match(checkerSource, /const flagsTarball = \(await suppliedPackedTarball\(PACKED_TARBALL_ENVIRONMENT\.flags, \{[^}]*\}\)\) \?\? await pack\(flagsPackage, tarballDir\);\s*if \(migrationArtifactsDir\) await preservePackedTarball/u);
});

test('every typed lyra-flags entry gets the packed type check', async () => {
  const manifest = JSON.parse(await readFile(new URL('../packages/lyra-flags/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(declaredTypeEntrypoints(manifest), ['.', './compact', './compact/bulk', './detailed', './standard', './standard/bulk']);
  assert.match(checkerSource, /attwCommandArguments\(declaredTypeEntrypoints\(packedManifest\(flagsTarball\)\), flagsTarball\)/u);
});

test('a supplied tarball must be this checkout\'s package before any check uses it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-supplied-tarball-'));
  try {
    const packageDir = join(directory, 'workspace');
    const destination = join(directory, 'destination');
    await mkdir(join(directory, 'stage', 'package'), { recursive: true });
    await mkdir(packageDir, { recursive: true });
    await mkdir(destination, { recursive: true });
    const workspace = { name: '@example/ui', version: '1.2.3', exports: { '.': './index.js' } };
    await writeFile(join(packageDir, 'package.json'), JSON.stringify(workspace));
    const pack = async (manifest, name) => {
      await writeFile(join(directory, 'stage', 'package', 'package.json'), JSON.stringify(manifest));
      const tarball = join(directory, name);
      execFileSync('tar', ['-czf', tarball, '-C', join(directory, 'stage'), 'package']);
      return tarball;
    };
    const environment = (tarball) => ({ LYRA_PACKED_UI_TARBALL: tarball });
    const options = { packageDir, destination, compareExports: true };

    assert.equal(await suppliedPackedTarball('LYRA_PACKED_UI_TARBALL', { ...options, environment: {} }), undefined);
    const good = await pack(workspace, 'good.tgz');
    const used = await suppliedPackedTarball('LYRA_PACKED_UI_TARBALL', { ...options, environment: environment(good) });
    assert.equal(used, join(destination, 'good.tgz'));
    assert.deepEqual(await readFile(used), await readFile(good));
    for (const [manifest, pattern] of [
      [{ ...workspace, version: '1.2.4' }, /version/u],
      [{ ...workspace, name: '@example/other' }, /name/u],
      [{ ...workspace, exports: { '.': './other.js' } }, /exports/u],
    ]) {
      const foreign = await pack(manifest, 'foreign.tgz');
      await assert.rejects(
        suppliedPackedTarball('LYRA_PACKED_UI_TARBALL', { ...options, environment: environment(foreign) }),
        pattern,
      );
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('map companion tarballs preserve identity and contain their runtime without workspace protocols', async () => {
  const { validatePackedMapManifest } = await import('./packed-map-consumer.mjs');
  const manifest = { name: '@aceshooting/lyra-map', version: '1.0.0' };
  assert.doesNotThrow(() => validatePackedMapManifest(manifest));
  assert.throws(() => validatePackedMapManifest({ ...manifest, name: '@example/other' }), /@aceshooting/u);
  for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.throws(() => validatePackedMapManifest({ ...manifest, [section]: { example: 'workspace:*' } }), /workspace:/u);
  }
  assert.throws(() => validatePackedMapManifest({ ...manifest, dependencies: { 'maplibre-gl': '^6.0.0' } }), /own its runtime/u);
});

test('map companion uses verified supplied tarballs and keeps native map fixtures distinct', async () => {
  assert.match(checkerSource, /suppliedPackedTarball\(PACKED_TARBALL_ENVIRONMENT\.map/u);
  assert.match(checkerSource, /verifyPackedMapConsumer\(\{ workspace, mapTarball, run, pnpm, root \}\)/u);
  assert.match(entrySource, /external: entry === 'map'\s*\? \['@aceshooting\/lyra-map'\]/u);
  assert.match(checkerSource, /MapLibre v5 consumer declaration check/u);
  assert.match(checkerSource, /await writeBundleEntries\(fixtureDir, optionalPeers, maplibreVersion\)/u);
  assert.match(checkerSource, /await verifyPackedBundles\(/u);
  const directory = await mkdtemp(join(tmpdir(), 'lyra-packed-map-'));
  try {
    await mkdir(join(directory, 'src'));
    const mapEntry = join(directory, 'src', 'bundle-map.ts');
    await writeBundleEntries(directory, [], '^5.0.0');
    assert.doesNotMatch(await readFile(mapEntry, 'utf8'), /setWorkerUrl/u);
    await writeBundleEntries(directory, [], '6.0.0');
    assert.match(await readFile(mapEntry, 'utf8'), /setWorkerUrl\(workerUrl\)/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

// Enroll the paired optional 3D consumer graph contracts in the existing tooling gate.
import './packed-3d-consumer.test.mjs';

test('default graphs reject unrequested WASM and encoded copies while explicit ownership keeps its allowance', () => {
  const source = bundleSource.match(/function unrequestedShikiAssetFindings\([^]*?\n\}/u)?.[0];
  assert.ok(source);
  const inspect = new Function(`return (${source});`)();
  const packagedWasm = Buffer.alloc(466_610, 7);
  const input = { wasmFiles: [], javascript: 'export const ready = true;', packagedWasm };
  assert.deepEqual(inspect(input), []);
  assert.equal(inspect({ ...input, wasmFiles: ['orphan.wasm'] }).length, 1);
  assert.equal(inspect({ ...input, javascript: packagedWasm.toString('base64') }).length, 1);
  for (const entry of ['core', 'codeBlock', 'autoloaderTreeShaken']) {
    const block = entrySource.slice(entrySource.indexOf(`  ${entry}: {`)).split('\n  },')[0];
    assert.match(block, /forbidShikiWasm: true/u, entry);
    assert.doesNotMatch(block, /requiredShikiWasmBytes:/u, entry);
  }
  const optIn = entrySource.slice(entrySource.indexOf('  shikiOniguruma: {')).split('\n  },')[0];
  assert.match(optIn, /requiredShikiWasmBytes: coreRawBudget.reviewedRequiredShikiAssetBytes/u);
});

test('bundle graphs with Windows separators describe the same initial modules and chunks', () => {
  const start = bundleSource.indexOf('/** Module ids and relative output paths with forward slashes');
  const end = bundleSource.indexOf('\nfunction optionalPeerForModuleId', start);
  assert.ok(start >= 0 && end > start);
  const { describeBundleGraph, toPosixPath } = new Function(
    `${bundleSource.slice(start, end)}\nreturn { describeBundleGraph, toPosixPath };`,
  )();
  const graph = {
    chunks: [
      { fileName: 'assets/index.js', isEntry: true, imports: ['assets/shared.js'], modules: ['C:\\app\\dist\\theme\\gemstones.js'] },
      { fileName: 'assets/shared.js', isEntry: false, imports: ['assets/index.js'], modules: ['C:\\app\\shared.js'] },
      { fileName: 'assets/lazy.js', isEntry: false, imports: [], modules: ['C:\\app\\flags\\loaders\\us.js'] },
    ],
  };
  const result = describeBundleGraph(graph);
  assert.deepEqual([...result.initialChunkNames].sort(), ['assets/index.js', 'assets/shared.js']);
  assert.ok(result.initialChunkNames.has(toPosixPath('assets\\index.js')));
  assert.deepEqual(result.initialModuleIds, ['C:/app/dist/theme/gemstones.js', 'C:/app/shared.js']);
  assert.ok(result.bundledModuleIds.some((id) => id.includes('/flags/loaders/')));
  assert.doesNotMatch(
    [checkerSource, entrySource, bundleSource, importSource, companionSource].join('\n'),
    /replaceAll\('\\\\\\\\'/u,
    'a doubled escape never matches a Windows separator',
  );
});
