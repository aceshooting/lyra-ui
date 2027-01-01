import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyPackedCdnPackage } from './packed-cdn-consumer.mjs';
import { attwCommandArguments, declaredTypeEntrypoints, parsePackedConsumerArguments } from './packed-attw.mjs';
import { PACKED_TARBALL_ENVIRONMENT, packedManifest, suppliedPackedTarball } from './packed-tarball-input.mjs';
import { checkPublishedCompatibilitySync, readCurrentCompatibilityContext } from '../packages/lyra-ui/scripts/check-published-compatibility.mjs';
import { checkPublishedFieldHistorySync } from '../packages/lyra-ui/scripts/published-field-compatibility-io.mjs';
import { preservePackedTarball, runMigrationProcess, verifyPackedMigrationConsumers, writeResolvedMigrationEntry, verifyResolvedMigrationBrowser } from './packed-migration-consumer.mjs';
import { verifyPacked3dConsumer } from './packed-3d-consumer.mjs';
import { verifyPackedMapConsumer } from './packed-map-consumer.mjs';
import { verifyPackedGenConsumer } from './packed-gen-consumer.mjs';
import { verifyPackedLiveConsumer } from './packed-live-consumer.mjs';
import { verifyPackedShikiConsumer } from './packed-shiki-consumer.mjs';
import { verifyPackedRuntimeSingletonConsumer } from './packed-runtime-singleton-consumer.mjs';
import {
  parsePerformanceQualificationOptions,
  runPackedHydrationSmoke,
  runPackedPerformanceQualification,
} from './packed-performance.mjs';
import {
  verifyPackedDocsPackage,
  verifyPackedIdePackage,
  verifyPackedTranslationsPackage,
} from './packed-companion-consumer.mjs';
import { writeBundleEntries } from './packed-bundle-entries.mjs';
import { writeImportContracts } from './packed-import-contracts.mjs';
import { verifyPackedBundles } from './packed-bundle-consumer.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const uiPackage = join(root, 'packages', 'lyra-ui');
const flagsPackage = join(root, 'packages', 'lyra-flags');
const docsPackage = join(root, 'packages', 'lyra-docs');
const mapPackage = join(root, 'packages', 'lyra-map');
const translationsPackage = join(root, 'packages', 'lyra-translations');
const idePackage = join(root, 'packages', 'lyra-ide');
const cdnPackage = join(root, 'packages', 'lyra-cdn');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const binName = (name) => (process.platform === 'win32' ? `${name}.cmd` : name);

const uiPackageJson = JSON.parse(await readFile(join(uiPackage, 'package.json'), 'utf8'));
const optionalPeers = Object.keys(uiPackageJson.peerDependencies ?? {})
  .filter((name) => uiPackageJson.peerDependenciesMeta?.[name]?.optional === true)
  .sort();
// The peer-compatibility authority records the exact toolchain the workspace lockfile resolves;
// dependency refreshes rewrite it, so the fixtures below never drift onto an older bundler.
const { toolchain: fixtureToolchain, currentVersions: qualifiedPeers } = JSON.parse(
  await readFile(join(root, 'scripts', 'peer-compatibility-profiles.json'), 'utf8'),
);

/**
 * Optional peers the npm `--strict-peer-deps` fixture actually installs, so their declared ranges
 * are resolved against the real registry and verified with `npm ls` rather than merely being
 * syntactically valid in `package.json`.
 *
 * An optional-peer range can be perfectly well-formed and still operationally unusable: it can
 * conflict with an otherwise-unused installed major, or name a version the public registry does
 * not carry. Only a real install proves otherwise, and previously exactly one peer
 * (`maplibre-gl`) got that treatment while the other 28 were taken on faith.
 */
const FIXTURE_OPTIONAL_PEERS = Object.freeze({
  '@sgratzl/chartjs-chart-boxplot': '^4.4.5',
  'chart.js': '^4.5.1',
  'chartjs-plugin-zoom': '^2.2.0',
  'd3-drag': '^3.0.0',
  'd3-force': '^3.0.0',
  'd3-selection': '^3.0.0',
  'd3-zoom': '^3.0.0',
  dompurify: '^3.4.12',
  fflate: '^0.8.4',
  marked: '^18.0.6',
  'prosemirror-commands': '^1.7.2',
  'prosemirror-history': '^1.5.3',
  'prosemirror-inputrules': '^1.7.0',
  'prosemirror-keymap': '^1.2.3',
  'prosemirror-model': '^1.25.13',
  'prosemirror-schema-list': '^1.6.1',
  'prosemirror-state': '^1.4.4',
  'prosemirror-view': '^1.44.0',
  saxes: '^6.0.0',
  shiki: '^4.3.1',
});

/**
 * Optional peers deliberately NOT installed by the fixture, each with the reason. Anything absent
 * from both this map and `FIXTURE_OPTIONAL_PEERS` fails the coverage assertion below, so adding a
 * new optional peer forces an explicit decision instead of silently landing uncovered.
 */
// Covered by verifyPacked3dConsumer using a local tarball and an actually absent peer.
// This does not qualify the unpublished companion against its registry peer range.
const PACKED_LOCAL_OPTIONAL_PEERS = ['@aceshooting/lyra-3d'];

const OPTIONAL_PEER_COVERAGE_EXEMPTIONS = Object.freeze({
  '@aceshooting/lyra-map': 'installed from the packed workspace tarball, not the registry',
  '@aceshooting/lyra-flags': 'installed from the packed workspace tarball, not the registry',
  '@aceshooting/lyra-translations': 'installed from the packed workspace tarball, not the registry',
  xlsx: 'the supported >=0.20.3 range is published only on the SheetJS CDN, not the public npm registry',
  'maplibre-gl': 'installed with an explicit version by the dedicated v5/v6 fixtures below',
  react: 'framework declaration peer; type-only, exercised by the packed type-consumer checks',
  svelte: 'framework declaration peer; type-only, exercised by the packed type-consumer checks',
  vue: 'framework declaration peer; type-only, exercised by the packed type-consumer checks',
  '@aiden0z/pptx-renderer': 'heavy viewer peer; range verified by resolution, not installed in CI',
  epubjs: 'heavy viewer peer; range verified by resolution, not installed in CI',
  'ical.js': 'heavy viewer peer; range verified by resolution, not installed in CI',
  katex: 'heavy render peer; range verified by resolution, not installed in CI',
  mammoth: 'heavy viewer peer; range verified by resolution, not installed in CI',
  'pdfjs-dist': 'heavy viewer peer; range verified by resolution, not installed in CI',
  papaparse: 'parser peer; range verified by resolution, not installed in CI',
  'postal-mime': 'parser peer; range verified by resolution, not installed in CI',
  qrcode: 'generator peer; range verified by resolution, not installed in CI',
  'libphonenumber-js': 'data peer; range verified by resolution, not installed in CI',
  'emoji-picker-element-data': 'data peer; range verified by resolution, not installed in CI',
  'chartjs-plugin-annotation': 'chart plugin peer; range verified by resolution, not installed in CI',
  'chartjs-plugin-datalabels': 'chart plugin peer; range verified by resolution, not installed in CI',
});

{
  const covered = new Set([
    ...Object.keys(FIXTURE_OPTIONAL_PEERS),
    ...PACKED_LOCAL_OPTIONAL_PEERS,
    ...Object.keys(OPTIONAL_PEER_COVERAGE_EXEMPTIONS),
  ]);
  const uncovered = optionalPeers.filter((name) => !covered.has(name));
  if (uncovered.length > 0) {
    throw new Error(
      `Optional peers with no install coverage and no documented exemption: ${uncovered.join(', ')}. ` +
        'Add each to FIXTURE_OPTIONAL_PEERS so its range is really installed and verified, or to ' +
        'OPTIONAL_PEER_COVERAGE_EXEMPTIONS with the reason it cannot be.',
    );
  }
  const stale = Object.keys(OPTIONAL_PEER_COVERAGE_EXEMPTIONS).filter(
    (name) => !optionalPeers.includes(name),
  );
  if (stale.length > 0) {
    throw new Error(
      `OPTIONAL_PEER_COVERAGE_EXEMPTIONS names peers that are no longer optional peers: ${stale.join(', ')}.`,
    );
  }
}

function run(command, args, cwd, label) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, CI: 'true' },
      stdio: 'inherit',
    });
    child.once('error', rejectRun);
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolveRun();
      } else {
        rejectRun(new Error(`${label} failed${signal ? ` (${signal})` : ` with exit code ${code}`}`));
      }
    });
  });
}

async function pack(packageDir, destination) {
  const before = new Set((await readdir(destination)).filter((entry) => entry.endsWith('.tgz')));
  await run(pnpm, ['pack', '--pack-destination', destination], packageDir, `packing ${packageDir}`);
  const packed = (await readdir(destination)).filter(
    (entry) => entry.endsWith('.tgz') && !before.has(entry),
  );
  if (packed.length !== 1) {
    throw new Error(`Expected one new package tarball from ${packageDir}, found ${packed.join(', ') || 'none'}`);
  }
  return join(destination, packed[0]);
}

// pnpm substitutes every workspace: specifier for a real semver range when `pnpm pack` runs, so
// this has never actually leaked -- but nothing asserted that, and a future pnpm/config change or
// a hand-edited fixture could silently break it for real npm/yarn consumers, who cannot resolve
// the workspace: protocol at all. Reads the fixture's own installed copy (already `pnpm pack`'d
// and `pnpm install`'d by the time this runs), not the monorepo source package.json.
async function verifyNoWorkspaceProtocolLeaked(fixtureDir) {
  const packageRoot = join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui');
  const packedPackageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const leaked = [];
  for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, range] of Object.entries(packedPackageJson[section] ?? {})) {
      if (typeof range === 'string' && range.startsWith('workspace:')) {
        leaked.push(`${section}.${name}: ${range}`);
      }
    }
  }
  if (leaked.length > 0) {
    throw new Error(
      `Packed package.json must not retain the pnpm-only workspace: protocol -- real npm/yarn ` +
        `consumers cannot resolve it: ${leaked.join(', ')}`,
    );
  }
}

async function verifyPackedMigrationCli(fixtureDir) {
  const packageRoot = join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui');
  const cliFiles = (await readdir(join(packageRoot, 'dist', 'cli'))).sort();
  const expectedCliFiles = [
    'init-agents.mjs', 'lyra-ui.mjs', 'migrate-wa.mjs', 'migration-contract.json.gz',
  ];
  if (JSON.stringify(cliFiles) !== JSON.stringify(expectedCliFiles)) {
    throw new Error(
      `Packed migration runtime must contain only ${expectedCliFiles.join(', ')}; found ${cliFiles.join(', ') || 'none'}`,
    );
  }

  const migrationFixture = join(fixtureDir, 'migration-cli');
  await mkdir(migrationFixture, { recursive: true });
  const registration = join(migrationFixture, 'registration.ts');
  const markup = join(migrationFixture, 'component.html');
  const stylesheet = join(migrationFixture, 'component.css');
  await Promise.all([
    writeFile(
      registration,
      "import '@awesome.me/webawesome/dist/components/accordion-item/accordion-item.js';\n",
    ),
    writeFile(markup, '<wa-accordion-item>Panel</wa-accordion-item>\n'),
    writeFile(stylesheet, 'wa-accordion-item::part(base) { color: currentColor; }\n'),
  ]);

  const executable = join(fixtureDir, 'node_modules', '.bin', binName('lyra-ui-migrate'));
  await run(executable, [migrationFixture], fixtureDir, 'packed migration CLI apply check');
  await run(executable, ['--check', migrationFixture], fixtureDir, 'packed migration CLI idempotence check');
  // The Lyra rename profile must load from the packed projection alone; the migrated fixture uses
  // only current names, so it has nothing to rewrite or report.
  await run(
    executable,
    ['--origin=lyra-v21', '--check', migrationFixture],
    fixtureDir,
    'packed migration CLI Lyra rename profile check',
  );
  // The newest profile must also be packed and rewrite. The version is named, because before the
  // release bump the installed one is older; a new default counts from its major, a rename only
  // from the release that stamps it.
  const defaultsFixture = join(fixtureDir, 'migration-cli-v38');
  await mkdir(defaultsFixture, { recursive: true });
  const defaults = join(defaultsFixture, 'component.html');
  await writeFile(defaults, '<lr-html-viewer></lr-html-viewer>\n');
  await writeFile(join(defaultsFixture, 'grid.html'), '<lr-data-grid (request)="load($event.detail.page)"></lr-data-grid>\n');
  const defaultsReport = join(fixtureDir, 'migration-cli-v38.json');
  await run(
    executable,
    ['--origin=lyra-v38', '--lyra-version=39.0.0', `--report=${defaultsReport}`, defaultsFixture],
    fixtureDir,
    'packed migration CLI lyra-v38 profile apply check',
  );
  const defaultsMarkup = await readFile(defaults, 'utf8');
  if (defaultsMarkup !== '<lr-html-viewer links="off"></lr-html-viewer>\n') {
    throw new Error(`Packed lyra-v38 migration profile did not keep an old default: ${defaultsMarkup}`);
  }
  const { warnings: defaultsWarnings } = JSON.parse(await readFile(defaultsReport, 'utf8'));
  if (!defaultsWarnings.some((entry) => entry.upstreamTag === 'lr-data-grid' && entry.upstreamMember === 'request' && entry.message.includes('1-based'))) {
    throw new Error(`Packed lyra-v38 migration profile did not report the page numbering of a grid request: ${JSON.stringify(defaultsWarnings)}`);
  }

  const migrated = await Promise.all([
    readFile(registration, 'utf8'),
    readFile(markup, 'utf8'),
    readFile(stylesheet, 'utf8'),
  ]);
  const expected = [
    "import '@aceshooting/lyra-ui/components/lr-accordion-item.js';\n",
    '<lr-accordion-item>Panel</lr-accordion-item>\n',
    'lr-accordion-item::part(accordion-item) { color: currentColor; }\n',
  ];
  if (JSON.stringify(migrated) !== JSON.stringify(expected)) {
    throw new Error(`Packed migration CLI produced unexpected output:\n${migrated.join('\n')}`);
  }
}

async function verifyPackedTokenCli(fixtureDir) {
  const project = join(fixtureDir, 'token-cli');
  const executable = join(fixtureDir, 'node_modules', '.bin', binName('lyra-ui'));
  await mkdir(project, { recursive: true });
  await writeFile(join(project, 'theme.css'), 'p { --lr-activity-feed-bg: var(--lr-color-text); }');
  await run(executable, ['check-tokens', '*.css'], project, 'packed token CLI inventories');
  await writeFile(join(project, 'theme.css'), 'p { color: var(--lr-color-texts, red); }');
  const { stderr } = await runMigrationProcess(executable, ['check-tokens', '.'], project, 1);
  assert.match(stderr, /theme\.css:1:\d+: Unknown token --lr-color-texts\. Did you mean --lr-color-text\?/);
}

async function verifyPackedInitAgents(fixtureDir) {
  const projectDir = join(fixtureDir, 'init-agents-project');
  await mkdir(projectDir, { recursive: true });
  const executable = join(fixtureDir, 'node_modules', '.bin', binName('lyra-ui'));
  const packageRoot = join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui');
  for (const skill of ['lyra-ui', 'compose-lyra-interfaces']) {
    await stat(join(packageRoot, 'skills', skill, 'SKILL.md'));
  }
  await stat(join(packageRoot, 'skills', 'lyra-ui', 'commands', 'review.md'));
  // The bundled references must resolve inside the installed package, not the plugin.
  const skillText = await readFile(join(packageRoot, 'skills', 'lyra-ui', 'SKILL.md'), 'utf8');
  if (!skillText.includes('node_modules/@aceshooting/lyra-ui/llms/components/') && !skillText.includes('node_modules/@aceshooting/lyra-ui/llms/index.md')) {
    throw new Error('Bundled lyra-ui skill does not point at the package llms/ directory.');
  }
  await stat(join(packageRoot, 'llms', 'index.md'));
  await run(executable, ['init-agents', '--yes', '--dir', projectDir], fixtureDir, 'packed init-agents apply');
  for (const skill of ['lyra-ui', 'compose-lyra-interfaces']) {
    await stat(join(projectDir, '.agents', 'skills', skill, 'SKILL.md'));
  }
  const agents = await readFile(join(projectDir, 'AGENTS.md'), 'utf8');
  if (!agents.includes('<!-- lyra-ui:start -->') || !agents.includes('node_modules/@aceshooting/lyra-ui/llms.txt')) {
    throw new Error('Packed init-agents did not write its AGENTS.md block.');
  }
  await run(executable, ['init-agents', '--yes', '--dir', projectDir], fixtureDir, 'packed init-agents idempotence');
  if ((await readFile(join(projectDir, 'AGENTS.md'), 'utf8')) !== agents) {
    throw new Error('Packed init-agents is not idempotent for AGENTS.md.');
  }
}

async function writeFixture(
  fixtureDir,
  packageTarball,
  flagsTarball,
  withOptionalPeers,
  // Keep the measured v6 graph on the exact engine resolved by the workspace.
  maplibreVersion = '6.23.1',
  performanceBaselineTarball,
  translationsTarball,
  mapTarball,
) {
  const dependencies = {
    '@aceshooting/lyra-ui': `file:${relative(fixtureDir, packageTarball)}`,
    '@aceshooting/lyra-translations': `file:${relative(fixtureDir, translationsTarball)}`,
    '@aceshooting/lyra-map': `file:${relative(fixtureDir, mapTarball)}`,
    lit: uiPackageJson.dependencies.lit,
  };
  if (performanceBaselineTarball) {
    dependencies['lyra-ui-v23'] = `file:${relative(fixtureDir, performanceBaselineTarball)}`;
  }
  if (withOptionalPeers) dependencies['@aceshooting/lyra-flags'] = `file:${relative(fixtureDir, flagsTarball)}`;

  const devDependencies = {
    // These fixtures intentionally use npm as well as pnpm. Floating either edge can make npm
    // resolve a newly-published, mutually-incompatible Vite/TypeScript pair before any Lyra
    // declaration or bundle assertion runs, turning this contract test into an upstream
    // resolver lottery. Pin the exact toolchain already exercised by this repository's lockfile.
    typescript: fixtureToolchain.typescript,
    vite: fixtureToolchain.vite,
    '@types/node': fixtureToolchain['@types/node'],
  };
  if (withOptionalPeers) {
    Object.assign(devDependencies, {
      ...FIXTURE_OPTIONAL_PEERS,
      'maplibre-gl': maplibreVersion,
    });
    // The v6 size measurement includes the lazy sanitizer chunk. Leave the v5 npm fixture
    // on the registry range so it still checks compatibility with a fresh resolution.
    if (!maplibreVersion.startsWith('^5')) devDependencies.dompurify = qualifiedPeers.dompurify;
  }

  await writeFile(
    join(fixtureDir, 'package.json'),
    `${JSON.stringify(
      {
        name: withOptionalPeers
          ? `lr-packed-consumer-with-maplibre-${maplibreVersion.startsWith('^5') ? 'v5' : 'v6'}`
          : 'lr-packed-consumer-core',
        private: true,
        type: 'module',
        dependencies,
        devDependencies,
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(join(fixtureDir, '.npmrc'), 'auto-install-peers=false\n');

  await writeImportContracts(fixtureDir, withOptionalPeers);
  await writeBundleEntries(fixtureDir, optionalPeers, maplibreVersion);
}

async function main() {
  const { runAttw } = parsePackedConsumerArguments(process.argv.slice(2));
  const fieldMode = process.env.LYRA_PACKED_FIELD_MODE ?? 'retirement';
  assert.ok(['retirement', 'pre-removal'].includes(fieldMode), 'Invalid installed field proof mode');
  const performanceOptions = parsePerformanceQualificationOptions(process.env);
  let performanceBaselineSha256;
  if (performanceOptions) {
    assert.ok(
      process.execArgv.includes('--experimental-import-meta-resolve'),
      'opt-in packed production performance requires --experimental-import-meta-resolve',
    );
    performanceBaselineSha256 = createHash('sha256')
      .update(await readFile(performanceOptions.baselineTarballPath))
      .digest('hex');
    assert.equal(
      performanceBaselineSha256,
      'b2d8e4155e9d4265a95e28357c1ad3402505d150205203251d9f16a1a4bd88da',
      'the baseline must be the exact archived public @aceshooting/lyra-ui@23.0.0 tarball',
    );
  }
  const migrationArtifactsDir = process.env.LYRA_PACKED_MIGRATION_ARTIFACTS
    ? resolve(process.env.LYRA_PACKED_MIGRATION_ARTIFACTS)
    : undefined;
  const workspace = await mkdtemp(join(tmpdir(), 'lr-packed-consumer-'));
  try {
    const tarballDir = join(workspace, 'packages');
    const coreFixture = join(workspace, 'core');
    const optionalFixture = join(workspace, 'optional');
    const maplibreV5Fixture = join(workspace, 'maplibre-v5');
    await Promise.all([
      writeFile(join(workspace, '.keep'), ''),
      mkdir(tarballDir, { recursive: true }),
      mkdir(join(coreFixture, 'src'), { recursive: true }),
      mkdir(join(optionalFixture, 'src'), { recursive: true }),
      mkdir(join(maplibreV5Fixture, 'src'), { recursive: true }),
    ]);

    const uiTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.ui, {
      packageDir: uiPackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(uiPackage, tarballDir);
    if (migrationArtifactsDir) await preservePackedTarball({ tarballPath: uiTarball, artifactsDir: join(migrationArtifactsDir, 'packages') });
    const candidateTarballSha256 = createHash('sha256').update(await readFile(uiTarball)).digest('hex');
    const flagsTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.flags, {
      packageDir: flagsPackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(flagsPackage, tarballDir);
    if (migrationArtifactsDir) await preservePackedTarball({ tarballPath: flagsTarball, artifactsDir: join(migrationArtifactsDir, 'packages') });
    const mapTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.map, {
      packageDir: mapPackage, destination: tarballDir, compareExports: true,
    })) ?? await pack(mapPackage, tarballDir);
    const engine3dTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.engine3d, {
      packageDir: join(root, 'packages', 'lyra-3d'), destination: tarballDir, compareExports: true,
    })) ?? await pack(join(root, 'packages', 'lyra-3d'), tarballDir);
    const docsTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.docs, {
      packageDir: docsPackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(docsPackage, tarballDir);
    const genTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.gen, {
      packageDir: join(root, 'packages', 'lyra-gen'), destination: tarballDir, compareExports: true,
    })) ?? await pack(join(root, 'packages', 'lyra-gen'), tarballDir);
    const liveTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.live, {
      packageDir: join(root, 'packages', 'lyra-live'), destination: tarballDir, compareExports: true,
    })) ?? await pack(join(root, 'packages', 'lyra-live'), tarballDir);
    const translationsTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.translations, {
      packageDir: translationsPackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(translationsPackage, tarballDir);
    const ideTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.ide, {
      packageDir: idePackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(idePackage, tarballDir);
    const cdnTarball = (await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.cdn, {
      packageDir: cdnPackage,
      destination: tarballDir,
      compareExports: true,
    })) ?? await pack(cdnPackage, tarballDir);

    await run(
      pnpm,
      ['exec', 'publint', 'run', '--strict', '--pack=false', uiTarball],
      root,
      'publint package check',
    );
    await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', flagsTarball], root, 'lyra-flags publint package check');
    await run(pnpm, attwCommandArguments(declaredTypeEntrypoints(packedManifest(flagsTarball)), flagsTarball), root, 'lyra-flags Are The Types Wrong check');
    if (runAttw) {
      await run(
        process.execPath,
        [join(root, 'scripts', 'check-packed-attw.mjs'), '--tarball', uiTarball],
        root,
        'Are The Types Wrong package check',
      );
    } else {
      console.log('Skipping only ATTW; packed install, runtime, declaration, and bundle contracts remain enabled.');
    }
    await verifyPackedMapConsumer({ workspace, mapTarball, run, pnpm, root });
    await verifyPackedDocsPackage({ workspace, uiTarball, docsTarball, run, pnpm, root });
    await verifyPackedGenConsumer({ workspace, uiTarball, genTarball, run, pnpm, root });
    await verifyPackedLiveConsumer({ workspace, uiTarball, genTarball, liveTarball, run, pnpm, root });
    await verifyPackedTranslationsPackage({ workspace, uiTarball, translationsTarball, run, pnpm, root });
    await verifyPackedIdePackage({ workspace, uiTarball, ideTarball, run, pnpm, root });
    await verifyPackedCdnPackage({ workspace, uiTarball, cdnTarball, run, pnpm, root });

    await writeFixture(
      coreFixture,
      uiTarball,
      flagsTarball,
      false,
      undefined,
      performanceOptions?.baselineTarballPath,
      translationsTarball,
      mapTarball,
    );
    await writeFixture(optionalFixture, uiTarball, flagsTarball, true, undefined, undefined, translationsTarball, mapTarball);
    await writeFixture(maplibreV5Fixture, uiTarball, flagsTarball, true, '^5.24.0', undefined, translationsTarball, mapTarball);
    await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], coreFixture, 'core fixture install');
    await run(
      pnpm,
      ['install', '--ignore-scripts', '--config.auto-install-peers=false'],
      optionalFixture,
      'optional-peer fixture install',
    );
    await run(
      npm,
      ['install', '--ignore-scripts', '--strict-peer-deps'],
      maplibreV5Fixture,
      'MapLibre v5 npm fixture install',
    );
    await run(
      npm,
      ['ls', 'maplibre-gl', '--all'],
      maplibreV5Fixture,
      'MapLibre v5 peer tree check',
    );

    // Every optional peer the strict fixture installs gets its own resolved-tree check, not just
    // MapLibre. `npm install --strict-peer-deps` above already fails on an unsatisfiable range;
    // `npm ls <name>` additionally proves the package resolved to a real tree entry rather than
    // being quietly skipped, which is the failure mode an optional peer is most prone to.
    for (const peer of Object.keys(FIXTURE_OPTIONAL_PEERS)) {
      await run(npm, ['ls', peer, '--all'], maplibreV5Fixture, `${peer} peer tree check`);
    }

    await verifyNoWorkspaceProtocolLeaked(coreFixture);
    await verifyNoWorkspaceProtocolLeaked(maplibreV5Fixture);

    await verifyPackedShikiConsumer({ fixtureDir: coreFixture, withShiki: false });
    await verifyPackedShikiConsumer({ fixtureDir: optionalFixture, withShiki: true });

    await verifyPackedMigrationCli(coreFixture);
    await verifyPackedInitAgents(coreFixture);
    await verifyPackedTokenCli(coreFixture);
    const compatibilityHistoryDirectory = join(uiPackage, 'scripts/fixtures/compatibility-history');
    const publishedHistory = checkPublishedCompatibilitySync(compatibilityHistoryDirectory);
    const migrationProof = await verifyPackedMigrationConsumers({
      fixtureDir: coreFixture,
      compatibilityContext: await readCurrentCompatibilityContext(uiPackage),
      fieldAuthority: checkPublishedFieldHistorySync(compatibilityHistoryDirectory, { captures: publishedHistory.captures }),
      fieldMode,
      tarballPath: uiTarball,
      artifactsDir: migrationArtifactsDir ? join(migrationArtifactsDir, 'cli') : undefined,
    });
    await writeResolvedMigrationEntry({ fixtureDir: optionalFixture, proof: migrationProof });

    await run(
      process.execPath,
      ['src/node-autoloader-import.mjs'],
      coreFixture,
      'server-safe autoloader import check',
    );
    await run(
      process.execPath,
      ['src/node-localization-import.mjs'],
      coreFixture,
      'side-effect-free localization import check',
    );
    await run(
      process.execPath,
      ['src/node-gemstones-data-import.mjs'],
      coreFixture,
      'Lit-free gemstone data import check',
    );
    await run(process.execPath, ['src/node-imports.mjs'], coreFixture, 'Node ESM import check');
    // Its own process: the three stages need a module registry no earlier check has warmed.
    await run(
      process.execPath,
      ['src/node-registration-contract.mjs'],
      coreFixture,
      'packed registration-split contract check',
    );
    await run(
      join(coreFixture, 'node_modules', '.bin', binName('tsc')),
      ['--noEmit', '--skipLibCheck', 'false', '-p', 'tsconfig.json'],
      coreFixture,
      'consumer declaration check',
    );
    // A standalone TypeScript consumer may have no bundler declarations for CSS.
    const styles = Object.keys(packedManifest(uiTarball).exports).filter(path => path.endsWith('.css'));
    assert.ok(styles.includes('./theme.css'));
    const unexported = 'missing.css';
    assert.ok(!styles.includes(`./${unexported}`));
    await writeFile(join(coreFixture, 'src', 'styles.ts'), [
      ...styles.map(path => `import '@aceshooting/lyra-ui/${path.slice(2)}';`),
      '// @ts-expect-error An unexported stylesheet must still fail resolution.',
      `import '@aceshooting/lyra-ui/${unexported}';`,
    ].join('\n'));
    for (const [module, moduleResolution] of [['ESNext', 'Bundler'], ['NodeNext', 'NodeNext']]) {
      await writeFile(join(coreFixture, 'tsconfig.styles.json'), JSON.stringify({
        extends: './tsconfig.json',
        compilerOptions: { module, moduleResolution, types: [], noUncheckedSideEffectImports: true },
        include: ['src/styles.ts'],
      }));
      await run(
        join(coreFixture, 'node_modules', '.bin', binName('tsc')),
        ['-p', 'tsconfig.styles.json'], coreFixture, `stylesheet declarations for ${moduleResolution}`,
      );
    }
    // Compile each entry alone so another import cannot supply its WindowEventMap augmentation.
    for (const route of ['theme/chart-palette.js', 'theme/options/charts.js']) {
      await writeFile(join(coreFixture, 'src', 'palette-events.ts'), `import '@aceshooting/lyra-ui/${route}';
window.addEventListener('lr-style-change', event => {
  const mode: 'light' | 'dark' | null = event.detail.style.resolvedMode;
  void mode;
});
`);
      await writeFile(join(coreFixture, 'tsconfig.palette.json'), JSON.stringify({
        extends: './tsconfig.json',
        compilerOptions: { types: [], noUncheckedSideEffectImports: true },
        include: ['src/palette-events.ts'],
      }));
      await run(
        join(coreFixture, 'node_modules', '.bin', binName('tsc')),
        ['-p', 'tsconfig.palette.json'],
        coreFixture,
        `palette event declarations for ${route}`,
      );
    }
    await run(
      join(maplibreV5Fixture, 'node_modules', '.bin', binName('tsc')),
      ['--noEmit', '--skipLibCheck', 'false', '-p', 'tsconfig.json'],
      maplibreV5Fixture,
      'MapLibre v5 consumer declaration check',
    );

    await verifyPackedBundles({
      coreFixture, optionalFixture, maplibreV5Fixture, optionalPeers, run, binName,
    });
    await verifyResolvedMigrationBrowser({
      bundleDir: join(optionalFixture, 'bundle', 'migratedX'),
      proof: migrationProof,
      artifactsDir: migrationArtifactsDir ? join(migrationArtifactsDir, 'browser') : undefined,
    });

    if (performanceOptions) {
      const installedPackages = [
          {
            key: 'baseline',
            role: 'baseline',
            installPath: 'lyra-ui-v23',
            expectedVersion: '23.0.0',
            tarballPath: performanceOptions.baselineTarballPath,
            tarballSha256: performanceBaselineSha256,
          },
          {
            key: 'candidate',
            role: 'candidate',
            installPath: '@aceshooting/lyra-ui',
            expectedVersion: uiPackageJson.version,
            tarballPath: uiTarball,
            tarballSha256: candidateTarballSha256,
          },
        ];
      if (performanceOptions.mode === 'hydration-smoke') {
        await runPackedHydrationSmoke({
          fixtureDir: coreFixture,
          packages: installedPackages,
          artifactsPath: join(performanceOptions.artifactsDir, 'packed-hydration-smoke.json'),
        });
      } else {
        await runPackedPerformanceQualification({
          fixtureDir: coreFixture,
          packages: installedPackages,
          artifactsDir: join(performanceOptions.artifactsDir, 'packed-performance.json'),
        });
      }
    }

    // Reuse the disposable optional fixture after its current-peer checks are complete.
    const shikiFloor = /^\^(\d+\.\d+\.\d+)$/.exec(uiPackageJson.peerDependencies.shiki)?.[1];
    assert.ok(shikiFloor, 'Update the Shiki floor fixture for the declared peer range');
    await run(pnpm, ['add', '--save-dev', '--save-exact', `shiki@${shikiFloor}`, '--ignore-scripts', '--config.auto-install-peers=false'],
      optionalFixture, 'Shiki peer-floor install');
    await verifyPackedShikiConsumer({ fixtureDir: optionalFixture, withShiki: true, expectedShikiVersion: shikiFloor });

    await verifyPacked3dConsumer({ coreFixture, optionalFixture, engine3dTarball, optionalPeers, run, pnpm });

    let runtimeFailed = false;
    let runtimeError;
    try {
      await verifyPackedRuntimeSingletonConsumer({
        workspace, uiTarball, expectedSha256: candidateTarballSha256, run, pnpm,
        modes: 'all', browsers: 'chromium,firefox,webkit',
      });
    } catch (error) {
      runtimeFailed = true;
      runtimeError = error;
    }
    if (migrationArtifactsDir) {
      try {
        const report = await readFile(join(workspace, 'runtime-singleton-consumer', 'report.json'));
        const destination = join(migrationArtifactsDir, 'runtime-singleton');
        await mkdir(destination, { recursive: true });
        await writeFile(join(destination, 'report.json'), report);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          if (runtimeFailed) console.error('Could not retain runtime singleton evidence:', error);
          else throw error;
        }
      }
    }
    if (runtimeFailed) throw runtimeError;

    console.log('Packed-consumer checks passed.');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
