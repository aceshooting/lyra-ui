import { isMainModule } from './is-main-module.mjs';

import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUIRED_GEN_FILES } from '../../../scripts/packed-gen-consumer.mjs';
import { packedManifestFindings, publishedManifest, serializeManifest } from './packed-manifest.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const budgetsPath = join(packageDir, 'scripts', 'package-budgets.json');
const FIXTURE_PATH = /(?:^|\/)fixtures(?:\/|$)/u;
const REQUIRED_TARBALL_FILES = Object.freeze([
  'llms.txt',
  'llms/index.md',
  'llms/shared.md',
  'llms/shared/forms-and-accessibility.md',
  'llms/tokens.md',
  'llms/peers.md',
  'llms/migration.md',
  'llms/components/lr-table.md',
  'skills/lyra-ui/SKILL.md',
  'skills/compose-lyra-interfaces/SKILL.md',
  'dist/cli/lyra-ui.mjs',
  'dist/cli/init-agents.mjs',
  'custom-elements.slim.json',
]);
const REPOSITORY_ONLY_TARBALL_FILES = Object.freeze(['llms-full.txt']);
// Published by @aceshooting/lyra-ide and @aceshooting/lyra-translations instead; the pseudo-locales stay.
const COMPANION_TARBALL_FILE = /^(?:custom-elements\.json|web-types\.json|vscode-(?:html|css)-data\.json|dist\/translations\/(?!pseudo\/).+)$/u;
const COMPANIONS = Object.freeze({
  '@aceshooting/lyra-flags': { directory: 'lyra-flags', required: [
    'index.js', 'standard-bulk.js', 'compact-bulk.js', 'flags/generated.js', 'flags/eager.js', 'flags/fr.svg', 'README.md', 'THIRD_PARTY_NOTICES.md',
  ] },
  '@aceshooting/lyra-gen': { directory: 'lyra-gen', required: REQUIRED_GEN_FILES },
  '@aceshooting/lyra-live': { directory: 'lyra-live', required: ['dist/index.js', 'dist/index.d.ts', 'dist/live-chat.js', 'bin/lyra-live.mjs', 'custom-elements.json', 'README.md', 'LICENSE', 'CHANGELOG.md'] },
  '@aceshooting/lyra-translations': { directory: 'lyra-translations', required: ['dist/side-effect-only.d.ts', 'dist/fr.js', 'dist/fr/forms.js', 'dist/fr/xlsx-editor.js', 'dist/fr/live-chat.js'] },
  '@aceshooting/lyra-ide': { directory: 'lyra-ide', required: ['custom-elements.json', 'web-types.json', 'vscode-html-data.json', 'vscode-css-data.json'] },
  '@aceshooting/lyra-map': { directory: 'lyra-map', required: ['dist/index.mjs', 'dist/index.d.ts', 'dist/worker.mjs', 'dist/vite.mjs', 'dist/map.css', 'dist/provenance.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'UPSTREAM.json'] },
  '@aceshooting/lyra-cdn': { directory: 'lyra-cdn', required: [
    'dist/lyra-ui.loader.js', 'dist/lyra-gen.js', 'dist/lyra-docs.js', 'dist/lyra-docs-xlsx.js', 'dist/lyra-live.js', 'dist/phone-numbers.js',
    'dist/theme.css', 'dist/utilities.css', 'dist/docx-editor.css',
    'dist/chunks/pdf.worker.min.mjs', 'dist/chunks/maplibre-gl-worker.mjs', 'dist/chunks/lyra-map.worker.js',
    'dist/chunks/layout.worker.js', 'dist/chunks/model.worker.js', 'dist/chunks/harfbuzz.wasm', 'dist/vendor/lyra-flags/index.js',
    'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  ] },
  '@aceshooting/lyra-3d': { directory: 'lyra-3d', required: [
    'dist/core/index.js', 'dist/core/index.d.ts',
    'dist/graph/index.js', 'dist/graph/index.d.ts',
    'dist/points/index.js', 'dist/points/index.d.ts',
    'dist/panorama/index.js', 'dist/panorama/index.d.ts',
    'dist/model/index.js', 'dist/model/index.d.ts', 'dist/model/model.worker.js',
    'dist/graph-gl2/index.js', 'dist/graph-gl2/index.d.ts',
    'dist/graph-layout/index.js', 'dist/graph-layout/index.d.ts',
    'dist/map/index.js', 'dist/map/index.d.ts',
    'dist/xr/index.js', 'dist/xr/index.d.ts',
    'dist/graph/layout.worker.js', 'README.md', 'CHANGELOG.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  ] },
  '@aceshooting/lyra-docs': { directory: 'lyra-docs', required: [
    'dist/index.js', 'dist/index.d.ts',
    'dist/docx/index.js', 'dist/docx/index.d.ts',
    'dist/docx/editor.js', 'dist/docx/editor.d.ts',
    'dist/docx/docx-editor.class.js', 'dist/docx/docx-editor.class.d.ts',
    'dist/docx/editor.css',
    'dist/xlsx/index.js', 'dist/xlsx/index.d.ts',
    'dist/xlsx/editor.js', 'dist/xlsx/editor.d.ts',
    'dist/xlsx/xlsx-editor.class.js', 'dist/xlsx/xlsx-editor.class.d.ts',
    'dist/engine/core.js', 'dist/engine/store.js', 'dist/engine/harfbuzz.wasm', 'dist/engine/provenance.json',
    'custom-elements.json', 'README.md', 'CHANGELOG.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md',
  ] },
});
// The trailing segment is matched with a single unbounded class after the literal marker rather
// than `[^/]+(?:\.[^/]+)+$`: those two quantifiers can both consume the same dots, so a path like
// `a.test.` followed by many `..` backtracks exponentially (CodeQL js/redos). One class each side
// of the literal is linear and, since `[^/]` already admits dots, matches exactly the same paths.
const TEST_PATH = /(?:^|\/)(?:tests?(?:\/|$)|[^/]*\.test\.[^/]+$)/u;
const STORY_PATH = /(?:^|\/)(?:stories(?:\/|$)|[^/]*\.stories\.[^/]+$)/u;

function percentReduction(baseline, current) {
  return ((baseline - current) / baseline) * 100;
}

function formatBytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function normalizedPackagePath(file) {
  return typeof file?.path === 'string' ? file.path.replaceAll('\\', '/') : '';
}

export function validatePackageBudgets(budgets) {
  assert.equal(
    budgets?.minimumUnpackedByteReductionPercent,
    25,
    'package budget minimumUnpackedByteReductionPercent must remain the approved 25%',
  );
  for (const metric of ['packedBytes', 'unpackedBytes', 'fileCount']) {
    assert.ok(Number.isInteger(budgets?.baseline?.[metric]) && budgets.baseline[metric] > 0,
      `package budget baseline.${metric} must be a positive integer`);
    assert.ok(Number.isInteger(budgets?.maximum?.[metric]) && budgets.maximum[metric] > 0,
      `package budget maximum.${metric} must be a positive integer`);
  }
  const reductionFactor = 1 - budgets.minimumUnpackedByteReductionPercent / 100;
  const unpackedTarget = Math.floor(budgets.baseline.unpackedBytes * reductionFactor);
  const unpackedBudget = budgets.unpackedBudgetPolicy;
  if (unpackedBudget === undefined) {
    assert.ok(
      budgets.maximum.unpackedBytes <= unpackedTarget,
      'package budget maximum.unpackedBytes must enforce at least a 25% reduction from its baseline',
    );
  } else {
    // The unpacked exception applies only while the complete required package exceeds its
    // reduction target, bound to an exact reviewed measurement with tight headroom.
    assert.equal(
      unpackedBudget.strategy,
      'measured-required-artifact-exception',
      'package budget unpacked strategy must name the reviewed required-artifact exception',
    );
    assert.equal(
      unpackedBudget.exceptionReason,
      'required-public-artifacts-exceed-25-percent-target',
      'package budget unpacked exception must retain its measured infeasibility reason',
    );
    for (const field of ['reviewedMeasurementBytes', 'headroomBytes', 'targetAt25PercentBytes']) {
      assert.ok(
        Number.isInteger(unpackedBudget[field]) && unpackedBudget[field] > 0,
        `package budget unpackedBudgetPolicy.${field} must be a positive integer`,
      );
    }
    assert.equal(
      unpackedBudget.targetAt25PercentBytes,
      unpackedTarget,
      'package budget unpackedBudgetPolicy.targetAt25PercentBytes must match the baseline calculation',
    );
    assert.ok(
      unpackedBudget.reviewedMeasurementBytes > unpackedTarget,
      'package budget unpacked exception is only allowed while the reviewed measurement exceeds the 25% target',
    );
    assert.ok(
      unpackedBudget.headroomBytes <= Math.ceil(unpackedBudget.reviewedMeasurementBytes * 0.005),
      'package budget unpacked headroom must remain at or below 0.5% of the reviewed measurement',
    );
    assert.equal(
      budgets.maximum.unpackedBytes,
      unpackedBudget.reviewedMeasurementBytes + unpackedBudget.headroomBytes,
      'package budget maximum.unpackedBytes must equal the reviewed measurement plus tight headroom',
    );
    // The unpacked ceiling may pass the pre-8 baseline only through a named
    // maintainer review bound to its own byte ceiling (21.2.0: deprecated-alias metadata that
    // 23.0.0 removes).
    if (budgets.maximum.unpackedBytes >= budgets.baseline.unpackedBytes) {
      const review = unpackedBudget.baselineExceptionReview;
      assert.ok(
        typeof review?.approvedBy === 'string' &&
          review.approvedBy.length > 0 &&
          typeof review?.approvedOn === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(review.approvedOn) &&
          typeof review?.reason === 'string' &&
          review.reason.length >= 40 &&
          Number.isInteger(review?.approvedMaximumUnpackedBytes),
        'package budget maximum.unpackedBytes at or above the pre-8 baseline requires unpackedBudgetPolicy.baselineExceptionReview with approvedBy, approvedOn, a substantive reason and an approvedMaximumUnpackedBytes ceiling',
      );
      assert.ok(
        budgets.maximum.unpackedBytes <= review.approvedMaximumUnpackedBytes,
        'package budget maximum.unpackedBytes must stay at or below the approved baseline-exception ceiling',
      );
    }
  }

  const packedBudget = budgets.packedBudgetPolicy;
  assert.equal(
    packedBudget?.strategy,
    'absolute-download-ceiling',
    'package budget packed strategy must enforce the absolute compressed download ceiling',
  );
  assert.equal(
    packedBudget?.exclusiveMaximumBytes,
    10_000_000,
    'package budget packed limit must remain strictly below 10,000,000 bytes (10 MB decimal)',
  );
  assert.equal(
    budgets.maximum.packedBytes,
    packedBudget.exclusiveMaximumBytes - 1,
    'package budget maximum.packedBytes must enforce the exclusive download limit',
  );
  const fileBudget = budgets.fileCountBudget;
  for (const field of [
    'baseArtifactCeiling',
    'stableTagAliasCount',
    'emittedFilesPerAlias',
    'measuredEntrypointRemainder',
    'nextComponentArtifactHeadroom',
    'entrypointHeadroom',
  ]) {
    assert.ok(Number.isInteger(fileBudget?.[field]) && fileBudget[field] >= 0,
      `package budget fileCountBudget.${field} must be a non-negative integer`);
  }
  assert.ok(
    fileBudget.nextComponentArtifactHeadroom > 0,
    'package budget fileCountBudget.nextComponentArtifactHeadroom must reserve real scaffold headroom',
  );
  assert.equal(
    fileBudget.entrypointHeadroom,
    fileBudget.measuredEntrypointRemainder + fileBudget.nextComponentArtifactHeadroom,
    'package budget fileCountBudget.entrypointHeadroom must include the measured remainder plus next-component allowance',
  );
  assert.equal(
    budgets.maximum.fileCount,
    fileBudget.baseArtifactCeiling +
      fileBudget.stableTagAliasCount * fileBudget.emittedFilesPerAlias +
      fileBudget.entrypointHeadroom,
    'package budget maximum.fileCount must match the reviewed stable-alias derivation',
  );
  assert.ok(
    budgets.maximum.fileCount < budgets.baseline.fileCount,
    'package budget maximum.fileCount must remain below the pre-8 baseline',
  );
  return budgets;
}

export function packageBudgetFindings(metrics, budgets) {
  validatePackageBudgets(budgets);
  const findings = [];
  const packagePaths = metrics.files.map(normalizedPackagePath);
  const packagedFiles = new Set(packagePaths);
  for (const requiredFile of REQUIRED_TARBALL_FILES) {
    if (!packagedFiles.has(requiredFile)) {
      findings.push(`published tarball is missing required file: ${requiredFile}`);
    }
  }
  const misplaced = packagePaths.filter((file) => COMPANION_TARBALL_FILE.test(file));
  if (misplaced.length > 0) {
    findings.push(
      `published tarball contains ${misplaced.length} file(s) that ship in a companion package: ${misplaced.slice(0, 3).join(', ')}`,
    );
  }
  for (const repositoryOnlyFile of REPOSITORY_ONLY_TARBALL_FILES) {
    if (packagedFiles.has(repositoryOnlyFile)) {
      findings.push(
        `published tarball contains repository-only archive: ${repositoryOnlyFile}`,
      );
    }
  }
  for (const metric of ['packedBytes', 'unpackedBytes', 'fileCount']) {
    if (metrics[metric] > budgets.maximum[metric]) {
      findings.push(
        `${metric} ${metrics[metric].toLocaleString('en')} exceeds hard budget ` +
          budgets.maximum[metric].toLocaleString('en'),
      );
    }
  }
  const maps = packagePaths.filter((file) => /(?:\.js|\.d\.ts)\.map$/.test(file));
  if (maps.length > 0) {
    findings.push(`published tarball contains ${maps.length} dangling JavaScript/declaration map(s)`);
  }
  const sources = packagePaths.filter((file) => /^src\/.*\.(?:[cm]?ts|tsx)$/.test(file));
  if (sources.length > 0) {
    findings.push(`published tarball contains ${sources.length} unnecessary TypeScript source file(s)`);
  }
  const fixtures = packagePaths.filter((file) => FIXTURE_PATH.test(file));
  if (fixtures.length > 0) {
    findings.push(`published tarball contains ${fixtures.length} build-only fixture path(s)`);
  }
  const tests = packagePaths.filter((file) => TEST_PATH.test(file));
  if (tests.length > 0) {
    findings.push(`published tarball contains ${tests.length} test path(s)`);
  }
  const stories = packagePaths.filter((file) => STORY_PATH.test(file));
  if (stories.length > 0) {
    findings.push(`published tarball contains ${stories.length} story path(s)`);
  }
  return findings;
}

/** Hard ceilings and required contents for a companion package archive. */
export function companionBudgetFindings(metrics, packageName, budgets) {
  const companion = COMPANIONS[packageName];
  const maximum = budgets?.companions?.[packageName]?.maximum;
  assert.ok(companion && maximum, `no companion package budget for ${packageName}`);
  const findings = [];
  const packagePaths = new Set(metrics.files.map(normalizedPackagePath));
  for (const requiredFile of companion.required) {
    if (!packagePaths.has(requiredFile)) findings.push(`published tarball is missing required file: ${requiredFile}`);
  }
  assert.ok(
    maximum.packedBytes < companionExclusiveMaximumPackedBytes(packageName, budgets),
    `${packageName} budget maximum.packedBytes must stay below its exclusive packed ceiling`,
  );
  for (const metric of ['packedBytes', 'unpackedBytes', 'fileCount']) {
    assert.ok(Number.isInteger(maximum[metric]) && maximum[metric] > 0, `${packageName} budget maximum.${metric} must be a positive integer`);
    if (metrics[metric] > maximum[metric]) {
      findings.push(`${metric} ${metrics[metric].toLocaleString('en')} exceeds hard budget ${maximum[metric].toLocaleString('en')}`);
    }
  }
  const stray = [...packagePaths].filter((file) => /(?:\.map$|^src\/|(?:^|\/)[^/]*\.test\.[^/]+$)/u.test(file));
  if (stray.length > 0) findings.push(`published tarball contains ${stray.length} source map, source or test file(s)`);
  return findings;
}

export function metricsFromPackResult(result) {
  assert.equal(typeof result?.size, 'number', 'npm pack result must report packed size');
  assert.equal(typeof result?.unpackedSize, 'number', 'npm pack result must report unpacked size');
  assert.ok(Array.isArray(result.files), 'npm pack result must report its file inventory');
  return {
    measurement: 'estimate',
    packedBytes: result.size,
    unpackedBytes: result.unpackedSize,
    fileCount: result.files.length,
    files: result.files,
  };
}

/** The dry run skips `prepack`, so it lists the contributor package.json; count the published one. */
export function withPublishedManifestSize(metrics, manifest) {
  const listed = metrics.files.find((file) => normalizedPackagePath(file) === 'package.json');
  assert.equal(typeof listed?.size, 'number', 'npm pack result must report the size of package.json');
  const size = Buffer.byteLength(serializeManifest(publishedManifest(manifest)));
  return {
    ...metrics,
    unpackedBytes: metrics.unpackedBytes - listed.size + size,
    files: metrics.files.map((file) => (file === listed ? { ...file, size } : file)),
  };
}

export function formatPackageSummary(metrics, budgets) {
  const packedReduction = percentReduction(budgets.baseline.packedBytes, metrics.packedBytes);
  const unpackedReduction = percentReduction(budgets.baseline.unpackedBytes, metrics.unpackedBytes);
  return (
    `package: ${formatBytes(metrics.packedBytes)} packed ${metrics.measurement === 'archive' ? 'archive' : 'estimate'} ` +
    `(${packedReduction.toFixed(1)}% reduction from historical baseline; download limit <10 MB decimal), ` +
    `${formatBytes(metrics.unpackedBytes)} unpacked (${unpackedReduction.toFixed(1)}% reduction` +
    `${budgets.unpackedBudgetPolicy ? '; reviewed exception to the 25% target' : ''}), ` +
    `${metrics.fileCount.toLocaleString('en')} files`
  );
}

function readPackedMetrics() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packed = spawnSync(
    npm,
    ['pack', '--dry-run', '--json', '--ignore-scripts'],
    { cwd: packageDir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (packed.status !== 0) {
    throw new Error(`npm pack --dry-run failed:\n${packed.stderr || packed.stdout}`);
  }
  const result = JSON.parse(packed.stdout);
  const packedMetrics = Array.isArray(result)
    ? result
    : typeof result === 'object' && result !== null
      ? Object.values(result)
      : [];
  assert.equal(packedMetrics.length, 1, 'npm pack must report exactly one package');
  return withPublishedManifestSize(
    metricsFromPackResult(packedMetrics[0]),
    JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')),
  );
}

export function parsePackageSizeArguments(args) {
  if (args.length === 0) return {};
  const usage = () => new TypeError('Usage: check-package-size.mjs [--package <name>] [--tarball <archive.tgz>]');
  const valid = (value) => typeof value === 'string' && value.trim() && !value.startsWith('--') && !/[\u0000\r\n]/u.test(value);
  const options = {};
  let rest = args;
  if (rest[0] === '--package') {
    if (rest.length < 2 || !Object.hasOwn(COMPANIONS, rest[1])) throw usage();
    options.package = rest[1];
    rest = rest.slice(2);
  }
  if (rest.length === 0 && options.package) throw usage();
  if (rest.length > 0) {
    if (rest.length !== 2 || rest[0] !== '--tarball' || !valid(rest[1])) throw usage();
    options.tarball = rest[1];
  }
  return options;
}

/** The download ceiling every archive stays strictly below unless its budget declares its own. */
export const DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES = 10_000_000;
/** No declared ceiling may exceed what the archive inspector itself admits. */
const INSPECTABLE_PACKED_BYTES = 64 * 1024 * 1024;

/**
 * A companion's own exclusive packed ceiling. Only a package whose archive no browser downloads
 * whole (a CDN mirror serving individual lazy files) declares one, with the reason beside it.
 */
export function companionExclusiveMaximumPackedBytes(packageName, budgets) {
  const declared = budgets?.companions?.[packageName]?.exclusiveMaximumPackedBytes;
  if (declared === undefined) return DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES;
  assert.ok(
    Number.isSafeInteger(declared) && declared > DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES && declared <= INSPECTABLE_PACKED_BYTES,
    `${packageName} exclusiveMaximumPackedBytes must be an integer above the default ceiling and at most ${INSPECTABLE_PACKED_BYTES}`,
  );
  assert.ok(
    typeof budgets.companions[packageName].$comment === 'string' && budgets.companions[packageName].$comment.length > 40,
    `${packageName} exclusiveMaximumPackedBytes requires a $comment stating why browsers never download the archive whole`,
  );
  return declared;
}

/** Inspect the already-produced archive; its download size is never inferred from a dry run. */
export async function readTarballMetrics(
  tarball,
  expectedPackage = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')),
  { exclusiveMaximumPackedBytes = DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES } = {},
) {
  const file = resolve(tarball);
  const metadata = lstatSync(file);
  if (!metadata.isFile()) throw new TypeError('Package tarball must be a regular file.');
  if (metadata.size >= exclusiveMaximumPackedBytes) {
    throw new Error(
      `packedBytes ${metadata.size.toLocaleString('en')} exceeds hard budget ${(exclusiveMaximumPackedBytes - 1).toLocaleString('en')}`,
    );
  }
  const bytes = readFileSync(file);
  assert.equal(bytes.length, metadata.size, 'Package tarball changed while being measured.');
  const { inspectPeerTarballArchive } = await import('../../../scripts/check-peer-compatibility.mjs');
  const archive = inspectPeerTarballArchive(bytes, { expectedPackage });
  return {
    measurement: 'archive',
    packedBytes: metadata.size,
    unpackedBytes: archive.files.reduce((total, entry) => total + entry.size, 0),
    fileCount: archive.files.length,
    files: archive.files,
    sha256: archive.sha256,
  };
}

function readArchiveManifest(tarball) {
  const extracted = spawnSync('tar', ['-xOf', resolve(tarball), 'package/package.json'], { encoding: 'utf8', maxBuffer: 1024 * 1024 });
  if (extracted.status !== 0) throw new Error(`Could not read package/package.json from ${tarball}: ${extracted.stderr}`);
  return JSON.parse(extracted.stdout);
}

function reportMeasurement({ name, version }, { measurement, packedBytes, unpackedBytes, fileCount, sha256 }) {
  console.log(`Package size measurement: ${JSON.stringify({
    name, version, measurement, packedBytes, unpackedBytes, fileCount, sha256,
  })}`);
}

async function main() {
  const options = parsePackageSizeArguments(process.argv.slice(2));
  const budgets = validatePackageBudgets(JSON.parse(readFileSync(budgetsPath, 'utf8')));
  if (options.package) {
    // A companion archive is always inspected as produced; there is no dry-run estimate for it.
    const companionDir = join(packageDir, '..', COMPANIONS[options.package].directory);
    const manifest = JSON.parse(readFileSync(join(companionDir, 'package.json'), 'utf8'));
    const metrics = await readTarballMetrics(options.tarball, manifest, {
      exclusiveMaximumPackedBytes: companionExclusiveMaximumPackedBytes(options.package, budgets),
    });
    reportMeasurement(manifest, metrics);
    console.log(`Package archive SHA-256: ${metrics.sha256}`);
    const findings = [
      ...companionBudgetFindings(metrics, options.package, budgets),
      // Every companion's prepack ends by stripping the contributor-only manifest fields.
      ...packedManifestFindings(readArchiveManifest(options.tarball), manifest),
    ];
    const summary = `${options.package}: ${formatBytes(metrics.packedBytes)} packed archive, ${formatBytes(metrics.unpackedBytes)} unpacked, ${metrics.fileCount.toLocaleString('en')} files`;
    if (findings.length > 0) {
      console.error(`${summary}\n${findings.join('\n')}`);
      process.exitCode = 1;
      return;
    }
    console.log(`${summary} — within hard package budgets`);
    return;
  }
  const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  const metrics = options.tarball ? await readTarballMetrics(options.tarball, manifest) : readPackedMetrics();
  reportMeasurement(manifest, metrics);
  if (metrics.sha256) console.log(`Package archive SHA-256: ${metrics.sha256}`);
  const findings = packageBudgetFindings(metrics, budgets);
  // A real pack runs prepack, whose last step strips the contributor-only manifest fields.
  if (options.tarball) findings.push(...packedManifestFindings(readArchiveManifest(options.tarball), manifest));
  const summary = formatPackageSummary(metrics, budgets);
  if (findings.length > 0) {
    console.error(`${summary}\n${findings.join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`${summary} — within hard package budgets`);
}

if (isMainModule(import.meta.url)) main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
