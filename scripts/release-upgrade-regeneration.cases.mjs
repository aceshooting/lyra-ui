import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  exactShellCommandCount,
  exactTopLevelShellCommandIndex,
  repoRoot,
  shellFunctionRange,
  writeFakeNode,
} from './release-integrity-fixtures.mjs';
import { pruneReleaseAgeExcludes } from './prune-release-age-excludes.mjs';

function assertCanonicalRegenOrder(source) {
  const expectedCommands = [
    'pnpm --filter @aceshooting/lyra-ui package-metadata',
    'pnpm --filter @aceshooting/lyra-ui default-string-slices',
    'pnpm manifest',
    'pnpm --filter @aceshooting/lyra-ui component-inventory',
    'pnpm --filter @aceshooting/lyra-ui tag-aliases',
    'pnpm manifest',
    'pnpm --filter @aceshooting/lyra-ui component-metadata',
    'pnpm registrations',
    'pnpm manifest',
    'pnpm --filter @aceshooting/lyra-ui component-inventory',
    'pnpm --filter @aceshooting/lyra-ui autoloader-manifest',
    'pnpm --filter @aceshooting/lyra-ui events',
    'pnpm --filter @aceshooting/lyra-ui framework-types',
    'pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-palette.mjs',
    'pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-chart-palette.mjs',
    'pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-terminal-palette.mjs',
    'pnpm --filter @aceshooting/lyra-ui design-tokens',
    'pnpm --filter @aceshooting/lyra-ui generate-editor-data',
    'pnpm plugin:sync',
    'pnpm build',
    'pnpm --filter @aceshooting/lyra-ui exec node scripts/check-bundle-size.mjs --write-stats',
    'pnpm --filter @aceshooting/lyra-ui component-quality',
    './package.sh',
  ];
  let cursor = -1;
  for (const command of expectedCommands) {
    const next = source.indexOf(`\n${command}\n`, cursor + 1);
    assert.ok(next > cursor, `regen.sh must run in canonical order: ${command}`);
    cursor = next;
  }
  const expectedCounts = new Map([
    ['pnpm manifest', 3],
    ['pnpm --filter @aceshooting/lyra-ui component-inventory', 2],
  ]);
  for (const command of expectedCommands) {
    const expectedCount = expectedCounts.get(command) ?? 1;
    assert.equal(
      exactShellCommandCount(source, command),
      expectedCount,
      `regen.sh must run ${command} exactly ${expectedCount === 1 ? 'once' : `${expectedCount} times`}`,
    );
  }
  assert.equal(
    exactShellCommandCount(source, 'pnpm --filter @aceshooting/lyra-ui component-metadata:history'),
    1,
    'regen.sh must support --with-history reconciliation in place of component-metadata',
  );
  assert.equal(
    exactShellCommandCount(source, 'pnpm --filter @aceshooting/lyra-ui check:component-quality:built'),
    0,
    'regen.sh must not immediately re-measure every component right after component-quality writes it',
  );
  const finalQualityCommand = expectedCommands.at(-2);
  const finalQualityIndex = source.indexOf(`\n${finalQualityCommand}\n`);
  const afterFinalQuality = source.slice(finalQualityIndex + finalQualityCommand.length + 2);
  for (const command of expectedCommands.slice(0, -2)) {
    assert.equal(
      exactShellCommandCount(afterFinalQuality, command),
      0,
      `regen.sh may not run source writer ${command} after final component quality`,
    );
  }
  assert.doesNotMatch(source, /pnpm --filter @aceshooting\/lyra-ui (?:run )?llms(?:\s|$)/mu);
  assert.doesNotMatch(source, /--skip-build/u);
}

test('regen fails closed on the exact toolchain before the canonical complete generator order', () => {
  const regenScript = readFileSync(path.join(repoRoot, 'scripts/regen.sh'), 'utf8');
  const argumentParsing = regenScript.indexOf('\nRUN_VISUAL=0');
  assert.ok(argumentParsing > 0, 'regen.sh must retain parseable argument handling');
  const guard = regenScript.slice(0, argumentParsing);
  assert.match(guard, /\nnode scripts\/check-node-version\.mjs\n/u);
  assert.match(guard, /require\("\.\/package\.json"\)\.packageManager/u);
  assert.match(guard, /\^pnpm@\(\(\?:0\|\[1-9\]\\d\*\)/u);
  assert.doesNotMatch(guard, /EXPECTED_PNPM_VERSION='\d/u);
  assert.match(guard, /actual_pnpm_version="\$\(pnpm --version\)"/u);
  assert.match(
    guard,
    /if \[\[ "\$actual_pnpm_version" != "\$expected_pnpm_version" \]\]; then[\s\S]*?exit 1[\s\S]*?\n  fi/u,
  );
  const versionReader = shellFunctionRange(
    regenScript,
    'read_expected_pnpm_version',
    'verify_regen_pnpm',
  );
  const fixtureRoot = mkdtempSync(path.join(tmpdir(), 'lyra-regen-pnpm-authority-'));
  try {
    writeFileSync(
      path.join(fixtureRoot, 'package.json'),
      `${JSON.stringify({ packageManager: 'pnpm@9.8.7' })}\n`,
    );
    const derived = spawnSync(
      'bash',
      ['-c', `${versionReader}\nread_expected_pnpm_version`],
      { cwd: fixtureRoot, encoding: 'utf8' },
    );
    assert.equal(derived.status, 0, derived.stderr);
    assert.equal(derived.stdout, '9.8.7');
    for (const packageManager of ['pnpm@9.8', 'npm@9.8.7', 'pnpm@09.8.7']) {
      writeFileSync(
        path.join(fixtureRoot, 'package.json'),
        `${JSON.stringify({ packageManager })}\n`,
      );
      const malformed = spawnSync(
        'bash',
        ['-c', `${versionReader}\nread_expected_pnpm_version`],
        { cwd: fixtureRoot, encoding: 'utf8' },
      );
      assert.notEqual(malformed.status, 0, packageManager);
      assert.match(malformed.stderr, /must pin one exact pnpm patch/u);
    }
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
  assertCanonicalRegenOrder(regenScript);

  const finalQualityCommand =
    'pnpm --filter @aceshooting/lyra-ui component-quality';
  const duplicateLateWriter = regenScript.replace(
    `${finalQualityCommand}\n`,
    `${finalQualityCommand}\npnpm --filter @aceshooting/lyra-ui package-metadata\n`,
  );
  assert.throws(
    () => assertCanonicalRegenOrder(duplicateLateWriter),
    /exactly once|after final component quality/u,
    'a duplicated source writer after final quality must fail the canonical-order authority',
  );
  const packageCommand = './package.sh';
  const earlyPackaging = regenScript
    .replace(`\n${packageCommand}\n`, '\n')
    .replace('\npnpm build\n', `\n${packageCommand}\npnpm build\n`);
  assert.throws(
    () => assertCanonicalRegenOrder(earlyPackaging),
    /canonical order: \.\/package\.sh/u,
    'packaging before measurement would use stale sizes in the reference index',
  );
});

test('package freshness gates track the standalone skill changelog', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const ciScript = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const regenScript = readFileSync(path.join(repoRoot, 'scripts/regen.sh'), 'utf8');
  const changelogPath = 'plugins/lyra-ui/skills/lyra-ui/CHANGELOG.md';

  const packageFreshnessLine = workflow
    .split('\n')
    .find((line) => line.includes('git diff --exit-code -- plugins/lyra-ui/skills/lyra-ui/'));
  assert.ok(packageFreshnessLine, 'CI must retain the standalone skill freshness diff');
  assert.ok(packageFreshnessLine.includes(changelogPath));
  const packageFreshnessBlock = ciScript.slice(
    ciScript.indexOf('step "plugin reference sync"'),
    ciScript.indexOf('step "skill:check"')
  );
  assert.ok(packageFreshnessBlock.includes(changelogPath));
  const changedPathsBlock = regenScript.slice(
    regenScript.indexOf('CHANGED_PATHS=('),
    regenScript.indexOf('git status --short -- "${CHANGED_PATHS[@]}"')
  );
  assert.ok(changedPathsBlock.includes(changelogPath));
});

test('package lifecycle and root custom-elements metadata are clean-checkout safe', () => {
  const rootPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  );
  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')
  );
  // The manifest stays generated beside the sources; it publishes from @aceshooting/lyra-ide.
  const idePackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ide/package.json'), 'utf8')
  );
  // lyra-ui publishes only the slim discovery manifest derived from the full one.
  assert.equal(lyraPackage.customElements, 'custom-elements.slim.json');
  assert.equal(idePackage.customElements, 'custom-elements.json');
  const lyraManifestRelativePath = path.posix.join(
    'packages/lyra-ui',
    idePackage.customElements
  );
  const rootManifestPath = path.resolve(repoRoot, rootPackage.customElements);
  const lyraManifestPath = path.resolve(repoRoot, lyraManifestRelativePath);

  assert.equal(rootPackage.customElements, lyraManifestRelativePath);
  assert.equal(rootManifestPath, lyraManifestPath);
  const customElementsManifest = JSON.parse(
    readFileSync(rootManifestPath, 'utf8')
  );
  assert.equal(customElementsManifest.schemaVersion, '1.0.0');
  assert.ok(
    Array.isArray(customElementsManifest.modules) &&
      customElementsManifest.modules.length > 0,
    'the root customElements target must be a populated custom-elements manifest'
  );
  assert.equal(lyraPackage.scripts.pretest, 'pnpm run build');
  assert.match(lyraPackage.scripts.prepack, /^pnpm run archive-changelog && pnpm run package-metadata &&/);
});

test('editor data is generated only after its manifest and parity inventory inputs are fresh', () => {
  const regenScript = readFileSync(path.join(repoRoot, 'scripts/regen.sh'), 'utf8');
  const manifestIndex = regenScript.indexOf('\npnpm manifest\n');
  const inventoryIndex = regenScript.indexOf('\npnpm --filter @aceshooting/lyra-ui component-inventory\n');
  const editorDataIndex = regenScript.indexOf('\npnpm --filter @aceshooting/lyra-ui generate-editor-data\n');

  assert.ok(manifestIndex >= 0, 'regeneration must write the manifest');
  assert.ok(
    inventoryIndex > manifestIndex,
    'regeneration must refresh the parity inventory after the manifest'
  );
  assert.ok(
    editorDataIndex > inventoryIndex,
    'regeneration must refresh editor data after the parity inventory passes'
  );

  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')
  );
  const prepackManifestIndex = lyraPackage.scripts.prepack.indexOf('run manifest');
  const prepackEditorDataIndex = lyraPackage.scripts.prepack.indexOf(
    'run generate-editor-data'
  );
  assert.ok(
    prepackManifestIndex >= 0 && prepackEditorDataIndex > prepackManifestIndex,
    'prepack must refresh editor data only after regenerating its manifest input'
  );
});

test('upgrade delegates every generated artifact to the canonical regeneration script', () => {
  const upgradeScript = readFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), 'utf8');
  assert.equal(exactShellCommandCount(upgradeScript, './scripts/regen.sh'), 1);
  const beforeRegeneration = upgradeScript.slice(0, upgradeScript.indexOf('\n./scripts/regen.sh\n'));
  assert.match(beforeRegeneration, /if \[\[ "\$\{VERIFY:-1\}" == "0" \]\]; then[\s\S]*?exit 0\nfi\n/u, 'VERIFY=0 must stop before regeneration');
  // A second hand-kept copy of the generator list drifts in order and content.
  assert.doesNotMatch(
    upgradeScript,
    /^(?:pnpm (?:manifest|registrations|build|plugin:sync)|pnpm --filter @aceshooting\/lyra-ui |node packages\/lyra-ui\/scripts\/|\.\/package\.sh)/mu,
  );
});

test('package peer floors remain independent from current development pins', () => {
  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8'),
  );
  const expectedFloors = {
    'chart.js': '^4.0.1',
    '@sgratzl/chartjs-chart-boxplot': '^4.0.0',
    'chartjs-plugin-annotation': '^3.0.0',
    'chartjs-plugin-zoom': '^2.0.0 || ^3.0.0',
    katex: '^0.18.4 || ^0.19.0',
    mammoth: '^1.12.1',
  };

  for (const [name, floor] of Object.entries(expectedFloors)) {
    assert.equal(
      lyraPackage.peerDependencies[name],
      floor,
      `${name} must retain its reviewed consumer floor`,
    );
    assert.equal(
      lyraPackage.peerDependenciesMeta[name]?.optional,
      true,
      `${name} must remain an optional peer`,
    );
    assert.notEqual(
      lyraPackage.devDependencies[name],
      floor,
      `${name} development pin must remain independently current`,
    );
  }
  assert.equal(lyraPackage.peerDependencies['chartjs-plugin-datalabels'], '^2.2.0');
  assert.equal(lyraPackage.peerDependencies.dompurify, '^3.4.14');
  assert.equal(lyraPackage.peerDependencies.marked, '^18.0.11');
  assert.equal(lyraPackage.peerDependencies['pdfjs-dist'], '^6.3.289');
});

test('upgrade protects managed peer floors before synchronizing package-manager prose and installing', () => {
  const upgradeScript = readFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), 'utf8');
  const exactNodeIndex = upgradeScript.indexOf('\nnode scripts/check-node-version.mjs\n');
  const firstNcuIndex = upgradeScript.indexOf('node scripts/lib/pinned-tool.mjs npm-check-updates');
  const peerNcuIndex = upgradeScript.indexOf('  --dep peer \\');
  const authorityGuardIndex = upgradeScript.indexOf(
    'node scripts/check-peer-compatibility.mjs --check-managed-peer-rewrites',
  );
  const syncDocsIndex = upgradeScript.indexOf(
    'node scripts/sync-package-manager-docs.mjs --write',
  );
  const installIndex = upgradeScript.indexOf('pnpm install --no-prod --no-frozen-lockfile');

  assert.ok(exactNodeIndex >= 0, 'upgrade must fail closed on the exact Node authority');
  assert.doesNotMatch(upgradeScript, /\bpnpm\s+dlx\b|npm-check-updates@latest/u, 'upgrade must execute checksum-pinned npm-check-updates rather than unpinned pnpm dlx @latest');
  assert.ok(firstNcuIndex > exactNodeIndex, 'upgrade must invoke checksum-pinned npm-check-updates after checking Node');
  assert.ok(peerNcuIndex > firstNcuIndex, 'upgrade must retain separate non-peer and peer NCU passes');
  assert.ok(
    authorityGuardIndex > peerNcuIndex,
    'upgrade must inspect managed peer floors after the peer NCU pass',
  );
  assert.ok(
    syncDocsIndex > authorityGuardIndex && syncDocsIndex < installIndex,
    'upgrade must synchronize package-manager prose after the NCU passes and before install',
  );
  assert.ok(
    upgradeScript.indexOf('node scripts/check-peer-compatibility.mjs --write-current-versions') > installIndex,
    'upgrade must refresh the checked current-version authority only after the lockfile exists',
  );
});

test('release-age exclusions keep only the versions the lockfile resolves', () => {
  const lockfile = "---\npackages:\n\n  pnpm@1.0.0:\n    resolution: {}\n\n---\npackages:\n\n  '@scope/a@2.0.0':\n    resolution: {}\n\n  b@1.1.0:\n    resolution: {}\n\nsnapshots:\n\n  b@1.0.0:\n    dev: true\n";
  const workspace = (entries) => `packages:\n  - 'packages/*'\n${entries.length ? `minimumReleaseAgeExclude:\n${entries.join('\n')}\n` : ''}allowBuilds:\n  esbuild: true\n`;
  const pruned = pruneReleaseAgeExcludes(workspace([
    '  # Reviewed exclusion.',
    "  - '@scope/a@1.0.0 || 2.0.0'",
    '  - b@1.0.0 || 1.1.0',
    '  - gone@3.0.0',
    "  - '@trusted/*'",
  ]), lockfile);
  assert.equal(pruned, workspace(['  # Reviewed exclusion.', "  - '@scope/a@2.0.0'", '  - b@1.1.0', "  - '@trusted/*'"]));
  assert.equal(pruneReleaseAgeExcludes(pruned, lockfile), pruned);
  assert.equal(pruneReleaseAgeExcludes(workspace(['  - gone@3.0.0']), lockfile), workspace([]));
  assert.throws(() => pruneReleaseAgeExcludes(pruned, ''), /no packages section/u);
});

test('upgrade dependency-only mode refreshes and deduplicates transitive dependencies before synchronizing peers and fails closed', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-upgrade-mode-'));
  try {
    mkdirSync(path.join(root, 'scripts'), { recursive: true });
    mkdirSync(path.join(root, 'packages/lyra-ui'), { recursive: true });
    mkdirSync(path.join(root, 'bin'));
    copyFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), path.join(root, 'scripts/upgrade.sh'));
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');
    writeFileSync(path.join(root, 'packages/lyra-ui/package.json'), '{}\n');
    const commandLog = path.join(root, 'commands.log');
    for (const command of ['node', 'pnpm']) {
      const binary = path.join(root, 'bin', command);
      writeFileSync(binary, `#!/usr/bin/env bash\nif [[ "$1" == '-p' ]]; then echo '22.23.2'; exit 0; fi\nprintf '%s\\n' '${command} '"$*" >> "$UPGRADE_TEST_LOG"\nif [[ "\${UPGRADE_TEST_FAIL_REFRESH:-0}" == '1' && "$*" == '--recursive --include-workspace-root update --depth Infinity --no-save' ]]; then exit 42; fi\nif [[ "\${UPGRADE_TEST_FAIL_DEDUPE:-0}" == '1' && "$*" == 'dedupe' ]]; then exit 43; fi\n`);
      chmodSync(binary, 0o755);
    }
    writeFileSync(path.join(root, 'scripts/regen.sh'), '#!/usr/bin/env bash\necho "regen.sh $*" >> "$UPGRADE_TEST_LOG"\n');
    chmodSync(path.join(root, 'scripts/regen.sh'), 0o755);
    const run = (verify, failRefresh = false, failDedupe = false) => {
      writeFileSync(commandLog, '');
      const env = { ...process.env, PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`, UPGRADE_TEST_LOG: commandLog, UPGRADE_TEST_FAIL_REFRESH: failRefresh ? '1' : '0', UPGRADE_TEST_FAIL_DEDUPE: failDedupe ? '1' : '0' };
      delete env.VERIFY;
      if (verify !== undefined) env.VERIFY = verify;
      const result = spawnSync('bash', ['scripts/upgrade.sh'], { cwd: root, encoding: 'utf8', env });
      assert.equal(result.status, failRefresh ? 42 : failDedupe ? 43 : 0, result.stderr);
      return { output: result.stdout, commands: readFileSync(commandLog, 'utf8') };
    };
    const dependencyOnly = run('0');
    const dependencyPasses = dependencyOnly.commands.split('\n').filter((line) => line.includes('scripts/lib/pinned-tool.mjs npm-check-updates'));
    const generalPass = dependencyPasses.find((line) => line.includes('--target latest') && line.includes('--dep prod,dev,optional,packageManager'));
    const nodeTypesPass = dependencyPasses.find((line) => line.includes('--filter @types/node'));
    assert.match(generalPass ?? '', /--reject @types\/node,@docx-editor\.dev\/core,maplibre-gl,prosemirror-commands,prosemirror-keymap,prosemirror-model,prosemirror-state,prosemirror-transform,prosemirror-view,xlsx(?: |$)/u);
    assert.match(nodeTypesPass ?? '', /--target minor(?: |$)/u);
    assert.match(nodeTypesPass ?? '', /--dep prod,dev,optional(?: |$)/u);
    assert.match(nodeTypesPass ?? '', /--workspaces --root/u);
    assert.match(dependencyOnly.commands, /pnpm install --no-prod --no-frozen-lockfile/u);
    const refreshCommand = 'pnpm --recursive --include-workspace-root update --depth Infinity --no-save';
    const refreshIndex = dependencyOnly.commands.indexOf(refreshCommand);
    assert.ok(refreshIndex > dependencyOnly.commands.indexOf('pnpm install --no-prod --no-frozen-lockfile'));
    const dedupeIndex = dependencyOnly.commands.indexOf('pnpm dedupe\n');
    assert.equal(exactShellCommandCount(dependencyOnly.commands, 'pnpm dedupe'), 1);
    assert.ok(dedupeIndex > refreshIndex, 'dedupe must follow the transitive update');
    const pruneIndex = dependencyOnly.commands.indexOf('node scripts/prune-release-age-excludes.mjs');
    assert.ok(pruneIndex > dedupeIndex, 'prune release-age exclusions against the final lockfile');
    const docxToolchainIndex = dependencyOnly.commands.indexOf('lock.toolchain.vite = docsRequire("vite/package.json").version;');
    assert.ok(docxToolchainIndex > dedupeIndex, 'resolve the engine Vite pin from the final installed graph');
    const docxIndex = dependencyOnly.commands.indexOf('node scripts/sync-docx-engine-peer.mjs');
    assert.ok(docxIndex > docxToolchainIndex, 'the engine toolchain pin must be current before source metadata writers');
    assert.ok(dependencyOnly.commands.indexOf('check-peer-compatibility.mjs --write-current-versions') > docxIndex);
    assert.match(dependencyOnly.commands, /check-managed-peer-rewrites/u);
    assert.match(dependencyOnly.commands, /sync-package-manager-docs\.mjs --write/u);
    assert.match(dependencyOnly.commands, /check-peer-compatibility\.mjs --write-current-versions/u);
    assert.doesNotMatch(dependencyOnly.commands, /pnpm manifest|pnpm build|regen\.sh|generate-component-quality|run archive-changelog/u);
    assert.match(dependencyOnly.output, /skipped because VERIFY=0/u);
    for (const verify of ['0', undefined]) {
      const failed = run(verify, true);
      assert.match(failed.commands, /--recursive --include-workspace-root update --depth Infinity --no-save/u);
      assert.doesNotMatch(failed.commands, /pnpm dedupe|sync-docx-engine-peer|check-peer-compatibility\.mjs --write-current-versions|pnpm manifest|pnpm build|regen\.sh/u);
      assert.doesNotMatch(failed.output, /Dependencies upgraded|regeneration complete/u);
    }
    for (const verify of ['0', undefined]) {
      const failed = run(verify, false, true);
      assert.ok(failed.commands.indexOf('pnpm dedupe\n') > failed.commands.indexOf(refreshCommand));
      assert.equal(exactShellCommandCount(failed.commands, 'pnpm dedupe'), 1);
      assert.doesNotMatch(failed.commands, /lock\.toolchain\.vite/u);
      assert.doesNotMatch(failed.commands, /sync-docx-engine-peer|check-peer-compatibility\.mjs --write-current-versions|pnpm manifest|pnpm build|regen\.sh|generate-component-quality/u);
      assert.doesNotMatch(failed.output, /Dependencies upgraded|regeneration complete/u);
    }
    const full = run(undefined);
    assert.equal(exactShellCommandCount(full.commands, 'pnpm dedupe'), 1);
    assert.ok(full.commands.indexOf('pnpm dedupe\n') > full.commands.indexOf(refreshCommand));
    assert.ok(full.commands.indexOf('node scripts/sync-docx-engine-peer.mjs') > full.commands.indexOf('pnpm dedupe\n'));
    assert.equal(full.commands.split('\n').filter((line) => line === 'regen.sh ').length, 1, 'regeneration runs once, without visual promotion');
    assert.ok(full.commands.indexOf('regen.sh') > full.commands.indexOf('check-peer-compatibility.mjs --write-current-versions'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('upgrade preserves the source-locked DOCX input while refreshing ordinary dependencies', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-upgrade-docx-'));
  try {
    for (const directory of ['scripts', 'packages/lyra-ui', 'packages/lyra-docs', 'bin']) {
      mkdirSync(path.join(root, directory), { recursive: true });
    }
    copyFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), path.join(root, 'scripts/upgrade.sh'));
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');
    writeFileSync(path.join(root, 'packages/lyra-ui/package.json'), '{}\n');
    const manifestPath = path.join(root, 'packages/lyra-docs/package.json');
    writeFileSync(manifestPath, JSON.stringify({
      devDependencies: { '@docx-editor.dev/core': '2.30.0', 'happy-dom': '^21.0.1' },
    }));
    const nodeStub = path.join(root, 'bin/node');
    writeFileSync(nodeStub, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '-p') { console.log('22.23.2'); process.exit(0); }
if (args[0] === 'scripts/lib/pinned-tool.mjs' && args[1] === 'npm-check-updates' && args[args.indexOf('--dep') + 1] === 'prod,dev,optional,packageManager') {
  const file = 'packages/lyra-docs/package.json';
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rejected = args.includes('--reject') ? args[args.indexOf('--reject') + 1].split(',') : [];
  if (!rejected.includes('@docx-editor.dev/core')) manifest.devDependencies['@docx-editor.dev/core'] = '2.31.0';
  if (!rejected.includes('happy-dom')) manifest.devDependencies['happy-dom'] = '^21.0.3';
  fs.writeFileSync(file, JSON.stringify(manifest));
}
`);
    chmodSync(nodeStub, 0o755);
    const pnpmStub = path.join(root, 'bin/pnpm');
    writeFileSync(pnpmStub, '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(pnpmStub, 0o755);
    const result = spawnSync('bash', ['scripts/upgrade.sh'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`, VERIFY: '0' },
    });
    assert.equal(result.status, 0, result.stderr);
    const upgraded = JSON.parse(readFileSync(manifestPath, 'utf8'));
    assert.equal(upgraded.devDependencies['@docx-editor.dev/core'], '2.30.0');
    assert.equal(upgraded.devDependencies['happy-dom'], '^21.0.3');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('upgrade preserves the reviewed MapLibre source input and leaves ordinary dependencies upgradeable', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-upgrade-map-source-'));
  try {
    for (const directory of ['scripts', 'packages/lyra-ui', 'packages/lyra-map', 'bin']) {
      mkdirSync(path.join(root, directory), { recursive: true });
    }
    copyFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), path.join(root, 'scripts/upgrade.sh'));
    copyFileSync(path.join(repoRoot, '.nvmrc'), path.join(root, '.nvmrc'));
    const authority = JSON.parse(readFileSync(path.join(repoRoot, 'packages/lyra-map/UPSTREAM.json'), 'utf8'));
    copyFileSync(path.join(repoRoot, 'packages/lyra-map/UPSTREAM.json'), path.join(root, 'packages/lyra-map/UPSTREAM.json'));
    const manifests = ['package.json', 'packages/lyra-ui/package.json', 'packages/lyra-map/package.json'];
    const before = new Map(manifests.map(file => {
      const manifest = JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8'));
      copyFileSync(path.join(repoRoot, file), path.join(root, file));
      return [file, manifest];
    }));
    assert.equal(before.get('packages/lyra-map/package.json').devDependencies['maplibre-gl'], authority.version,
      'the actual maintainer dependency must equal the reviewed source authority');
    const nodeStub = path.join(root, 'bin/node');
    writeFileSync(nodeStub, `#!${process.execPath}
import fs from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === '-p') { process.stdout.write(fs.readFileSync('.nvmrc', 'utf8')); process.exit(0); }
if (args[0] === 'scripts/lib/pinned-tool.mjs' && args[1] === 'npm-check-updates') {
  const sections = args[args.indexOf('--dep') + 1].split(',');
  const rejected = args.includes('--reject') ? args[args.indexOf('--reject') + 1].split(',') : [];
  const filter = args.includes('--filter') ? args[args.indexOf('--filter') + 1] : undefined;
  const files = args.includes('--packageFile') ? [args[args.indexOf('--packageFile') + 1]] : ${JSON.stringify(manifests)};
  for (const file of files) {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const section of sections) {
      const key = { prod: 'dependencies', dev: 'devDependencies', optional: 'optionalDependencies', peer: 'peerDependencies' }[section];
      for (const name of Object.keys(manifest[key] ?? {})) {
        if ((!filter || filter === name) && !rejected.includes(name)) manifest[key][name] = '99.0.0';
      }
    }
    fs.writeFileSync(file, JSON.stringify(manifest));
  }
}
`);
    chmodSync(nodeStub, 0o755);
    const pnpmStub = path.join(root, 'bin/pnpm');
    writeFileSync(pnpmStub, '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(pnpmStub, 0o755);
    const result = spawnSync('bash', ['scripts/upgrade.sh'], {
      cwd: root, encoding: 'utf8',
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`, VERIFY: '0' },
    });
    assert.equal(result.status, 0, result.stderr);
    for (const file of manifests) {
      const upgraded = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
      assert.equal(upgraded.devDependencies['maplibre-gl'], file === 'packages/lyra-map/package.json' ? authority.version : '99.0.0', file);
    }
    const upgradedMap = JSON.parse(readFileSync(path.join(root, 'packages/lyra-map/package.json'), 'utf8'));
    assert.equal(upgradedMap.devDependencies['maplibre-gl'], authority.version);
    assert.equal(upgradedMap.devDependencies.rolldown, '99.0.0', 'ordinary development inputs remain upgradeable');
    const upgradedUi = JSON.parse(readFileSync(path.join(root, 'packages/lyra-ui/package.json'), 'utf8'));
    assert.equal(upgradedUi.peerDependencies['maplibre-gl'], before.get('packages/lyra-ui/package.json').peerDependencies['maplibre-gl']);
    assert.deepEqual(JSON.parse(readFileSync(path.join(root, 'packages/lyra-map/UPSTREAM.json'), 'utf8')), authority);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('MapLibre declaration overrides match the reviewed source owner and every declaration pin', () => {
  const authority = JSON.parse(readFileSync(path.join(repoRoot, 'packages/lyra-map/UPSTREAM.json'), 'utf8'));
  const workspace = readFileSync(path.join(repoRoot, 'pnpm-workspace.yaml'), 'utf8');
  const overrideBlock = workspace.split(/^overrides:\s*$/mu)[1]?.split(/^\S/mu)[0];
  assert.ok(overrideBlock, 'workspace overrides must exist');
  const overrides = new Map([...overrideBlock.matchAll(/^  '([^']+)': ([^\s#]+)\s*$/gmu)]
    .map(([, name, version]) => [name, version]));
  for (const source of authority.declarationSources) {
    assert.equal(overrides.get(`${authority.upstream}@${authority.version}>${source.package}`), source.version,
      `${source.package} declarations must resolve under the reviewed renderer source owner`);
    assert.equal(overrides.has(source.package), false, 'declaration pins must not constrain unrelated owners');
  }
});

for (const [dependency, supported, latest] of [
  ['shiki', '^4.4.3', '^4.5.0'],
  ['papaparse', '^5.7.0', '^5.7.1'],
]) test(`upgrade keeps the supported ${dependency} peer floor while refreshing its development version`, () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-upgrade-peer-floor-'));
  try {
    mkdirSync(path.join(root, 'scripts'), { recursive: true });
    mkdirSync(path.join(root, 'packages/lyra-ui'), { recursive: true });
    mkdirSync(path.join(root, 'bin'));
    copyFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), path.join(root, 'scripts/upgrade.sh'));
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');
    const manifestPath = path.join(root, 'packages/lyra-ui/package.json');
    writeFileSync(manifestPath, JSON.stringify({
      peerDependencies: { [dependency]: supported },
      devDependencies: { [dependency]: supported },
    }));
    const nodeStub = path.join(root, 'bin/node');
    writeFileSync(nodeStub, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '-p') { console.log('22.23.2'); process.exit(0); }
const dependency = ${JSON.stringify(dependency)};
const latest = ${JSON.stringify(latest)};
if (args[0] === 'scripts/lib/pinned-tool.mjs' && args[1] === 'npm-check-updates') {
  const manifest = JSON.parse(fs.readFileSync('packages/lyra-ui/package.json', 'utf8'));
  const section = args[args.indexOf('--dep') + 1];
  const rejected = args.includes('--reject') ? args[args.indexOf('--reject') + 1].split(',') : [];
  if (section === 'peer') {
    if (!rejected.includes(dependency)) manifest.peerDependencies[dependency] = latest;
  } else {
    manifest.devDependencies[dependency] = latest;
  }
  fs.writeFileSync('packages/lyra-ui/package.json', JSON.stringify(manifest));
}
`);
    chmodSync(nodeStub, 0o755);
    const pnpmStub = path.join(root, 'bin/pnpm');
    writeFileSync(pnpmStub, '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(pnpmStub, 0o755);
    const result = spawnSync('bash', ['scripts/upgrade.sh'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`, VERIFY: '0' },
    });
    assert.equal(result.status, 0, result.stderr);
    const upgraded = JSON.parse(readFileSync(manifestPath, 'utf8'));
    assert.equal(upgraded.devDependencies[dependency], latest);
    assert.equal(upgraded.peerDependencies[dependency], supported);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** Run one helper from upgrade.sh's exact-Node activation block against a fixture tree. The block
 *  is extracted rather than re-implemented so the test fails when the script's own resolution
 *  changes, and the ambient host's real version-manager directories are replaced by the fixture. */
function runUpgradeNodeHelper({ root, invocation, env = {} }) {
  const source = readFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), 'utf8');
  const blockStart = source.indexOf('\nread_exact_node_patch() {');
  const blockEnd = source.indexOf('\nactivate_exact_node\n', blockStart + 1);
  assert.ok(
    blockStart >= 0 && blockEnd > blockStart,
    'upgrade must define its exact-Node helpers ahead of the top-level activation call',
  );
  const helperSource = source.slice(blockStart + 1, blockEnd);
  const result = spawnSync(
    'bash',
    ['-c', `set -euo pipefail\nROOT_DIR="$PWD"\n${helperSource}\n${invocation}`, 'upgrade-fixture'],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`,
        HOME: root,
        NVM_DIR: path.join(root, 'nvm'),
        XDG_DATA_HOME: path.join(root, 'data'),
        ...env,
      },
    },
  );
  return result;
}

test('upgrade activates the exact .nvmrc Node before the fail-closed authority check', () => {
  const upgradeScript = readFileSync(path.join(repoRoot, 'scripts/upgrade.sh'), 'utf8');
  const activationIndex = exactTopLevelShellCommandIndex(upgradeScript, 'activate_exact_node');
  const authorityIndex = exactTopLevelShellCommandIndex(
    upgradeScript,
    'node scripts/check-node-version.mjs',
  );

  assert.ok(activationIndex >= 0, 'upgrade must activate the exact Node authority itself');
  assert.ok(
    authorityIndex > activationIndex,
    'the exact Node check must stay the fail-closed authority after activation',
  );
});

test('upgrade selects only an installed Node whose reported patch matches .nvmrc', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-upgrade-node-'));
  try {
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');
    const nvmExact = path.join(root, 'nvm/versions/node/v22.23.2/bin/node');
    writeFakeNode(nvmExact, '22.23.2');
    // A deterministic wrong-runtime shell: the ambient host's own node must not decide the result.
    writeFakeNode(path.join(root, 'bin/node'), '26.5.0');

    assert.equal(
      runUpgradeNodeHelper({ root, invocation: 'read_exact_node_patch' }).stdout.trim(),
      '22.23.2',
      'the pinned patch must be read from .nvmrc',
    );
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\r\n');
    assert.equal(
      runUpgradeNodeHelper({ root, invocation: 'read_exact_node_patch' }).stdout.trim(),
      '22.23.2',
      'a CRLF checkout must resolve the same pinned patch',
    );
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');

    assert.equal(
      runUpgradeNodeHelper({ root, invocation: 'find_exact_node_bin 22.23.2' }).stdout.trim(),
      nvmExact,
      'the installed exact patch must be selected from the version manager',
    );

    const override = path.join(root, 'override/node');
    writeFakeNode(override, '22.23.2');
    assert.equal(
      runUpgradeNodeHelper({
        root,
        invocation: 'find_exact_node_bin 22.23.2',
        env: { UPGRADE_SH_NODE_BIN: override },
      }).stdout.trim(),
      override,
      'an explicit override must preempt version-manager layouts',
    );
    assert.equal(
      runUpgradeNodeHelper({
        root,
        invocation: 'find_exact_node_bin 22.23.2',
        env: { UPGRADE_SH_NODE_BIN: path.join(root, 'missing/node') },
      }).stdout.trim(),
      nvmExact,
      'an override that is not installed must not shadow a real exact install',
    );

    rmSync(nvmExact);
    writeFakeNode(nvmExact, '22.24.0');
    assert.equal(
      runUpgradeNodeHelper({ root, invocation: 'find_exact_node_bin 22.23.2' }).stdout.trim(),
      '',
      'a directory named for the pinned patch must never outrank the version it reports',
    );

    const activation = runUpgradeNodeHelper({ root, invocation: 'activate_exact_node' });
    assert.equal(activation.status, 0, activation.stderr);
    assert.match(
      activation.stderr,
      /No installed Node 22\.23\.2 found to activate \(active: 26\.5\.0\)/u,
      'a host with no matching install must say so and leave the authority check to fail closed',
    );

    rmSync(nvmExact);
    writeFakeNode(nvmExact, '22.23.2');
    const selected = runUpgradeNodeHelper({ root, invocation: 'activate_exact_node; command -v node' });
    assert.equal(selected.status, 0, selected.stderr);
    assert.equal(
      selected.stdout.trim().split('\n').pop(),
      nvmExact,
      'activation must put the exact interpreter ahead of the wrong active runtime on PATH',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
