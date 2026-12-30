import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { REQUIRED_GEN_FILES } from '../../../scripts/packed-gen-consumer.mjs';
import {
  companionBudgetFindings,
  formatPackageSummary,
  metricsFromPackResult,
  parsePackageSizeArguments,
  packageBudgetFindings,
  readTarballMetrics,
  companionExclusiveMaximumPackedBytes,
  DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES,
  validatePackageBudgets,
  withPublishedManifestSize,
} from './check-package-size.mjs';

const budgets = {
  baseline: { packedBytes: 1_000, unpackedBytes: 4_000, fileCount: 40 },
  minimumUnpackedByteReductionPercent: 25,
  packedBudgetPolicy: {
    strategy: 'absolute-download-ceiling',
    exclusiveMaximumBytes: 10_000_000,
  },
  maximum: { packedBytes: 9_999_999, unpackedBytes: 3_000, fileCount: 26 },
  fileCountBudget: {
    baseArtifactCeiling: 15,
    stableTagAliasCount: 4,
    emittedFilesPerAlias: 2,
    measuredEntrypointRemainder: 1,
    nextComponentArtifactHeadroom: 2,
    entrypointHeadroom: 3,
  },
};

test('generated UI uses the bounded archive parser and independent companion limits', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-gen-package-size-'));
  try {
    const companion = { name: '@aceshooting/lyra-gen', version: '0.1.0' };
    const tarball = join(directory, 'gen.tgz');
    const contents = {
      ...Object.fromEntries(requiredTarballFiles.map(file => [file, null])),
      ...Object.fromEntries(REQUIRED_GEN_FILES.filter(file => file !== 'package.json').map(file => [file, 'public content'])),
    };
    writeFileSync(tarball, archiveFixture(companion, contents));
    const metrics = await readTarballMetrics(tarball, companion);
    const fixtureBudgets = { companions: { [companion.name]: { maximum: {
      packedBytes: metrics.packedBytes, unpackedBytes: metrics.unpackedBytes, fileCount: metrics.fileCount,
    } } } };
    assert.deepEqual(companionBudgetFindings(metrics, companion.name, fixtureBudgets), []);
    assert.equal(companionBudgetFindings({ ...metrics, packedBytes: metrics.packedBytes + 1 }, companion.name, fixtureBudgets).length, 1);
    assert.ok(companionBudgetFindings({ ...metrics, files: metrics.files.filter(file => file.path !== 'docs/security.md') }, companion.name, fixtureBudgets).includes('published tarball is missing required file: docs/security.md'));
    assert.deepEqual(parsePackageSizeArguments(['--package', companion.name, '--tarball', tarball]), { package: companion.name, tarball });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

const requiredTarballFiles = [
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
];

const expectedPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function archiveFixture(manifest = expectedPackage, extraFiles = {}) {
  const entries = {
    ...Object.fromEntries(requiredTarballFiles.map((path) => [path, 'public documentation'])),
    'package.json': JSON.stringify(manifest),
    ...extraFiles,
  };
  const blocks = [];
  for (const [path, content] of Object.entries(entries)) {
    if (content === null) continue;
    const bytes = Buffer.from(content);
    const header = Buffer.alloc(512);
    header.write(`package/${path}`);
    for (const [offset, width, value] of [[100, 8, 0o644], [108, 8, 0], [116, 8, 0], [124, 12, bytes.length], [136, 12, 0]]) {
      header.write(value.toString(8).padStart(width - 1, '0'), offset);
    }
    header.fill(0x20, 148, 156);
    header[156] = 0x30;
    header.write('ustar\0', 257);
    header.write('00', 263);
    const checksum = header.reduce((total, byte) => total + byte, 0);
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

function withDownloadSize(archive, size) {
  // A valid gzip comment changes downloaded bytes without changing the contained tar inventory.
  const header = Buffer.from(archive.subarray(0, 10));
  header[3] |= 0x10;
  return Buffer.concat([header, Buffer.alloc(size - archive.length - 1, 0x61), Buffer.from([0]), archive.subarray(10)]);
}

function tarballFiles(...files) {
  return [
    ...requiredTarballFiles.map((path) => ({ path })),
    ...files.map((file) => (typeof file === 'string' ? { path: file } : file)),
  ];
}

test('enforces the absolute packed download limit while retaining unpacked and file-count policies', () => {
  assert.doesNotThrow(() => validatePackageBudgets(budgets));
  assert.throws(
    () => validatePackageBudgets({ ...budgets, minimumUnpackedByteReductionPercent: 24 }),
    /must remain the approved 25%/,
  );
  assert.throws(
    () => validatePackageBudgets({
      ...budgets,
      packedBudgetPolicy: { ...budgets.packedBudgetPolicy, strategy: 'ordinary-ceiling' },
    }),
    /must enforce the absolute compressed download ceiling/,
  );
  assert.throws(
    () => validatePackageBudgets({
      ...budgets,
      packedBudgetPolicy: { ...budgets.packedBudgetPolicy, exclusiveMaximumBytes: 10_000_001 },
    }),
    /must remain strictly below 10,000,000 bytes/,
  );
  assert.throws(
    () => validatePackageBudgets({ ...budgets, maximum: { ...budgets.maximum, unpackedBytes: 3_001 } }),
    /must enforce at least a 25% reduction/,
  );
  assert.throws(
    () => validatePackageBudgets({ ...budgets, maximum: { ...budgets.maximum, packedBytes: 10_000_000 } }),
    /must enforce the exclusive download limit/,
  );
  assert.throws(
    () => validatePackageBudgets({ ...budgets, maximum: { ...budgets.maximum, fileCount: 27 } }),
    /must match the reviewed stable-alias derivation/,
  );
  assert.throws(
    () => validatePackageBudgets({
      ...budgets,
      fileCountBudget: { ...budgets.fileCountBudget, entrypointHeadroom: 2 },
    }),
    /must include the measured remainder plus next-component allowance/,
  );
});

test('accepts 9,999,999 compressed bytes and rejects exactly 10,000,000 bytes', () => {
  const actualBudgets = JSON.parse(
    readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'),
  );
  for (const packedBytes of [9_999_999, 10_000_000]) {
    assert.deepEqual(
      packageBudgetFindings({
        packedBytes,
        unpackedBytes: 19_900_000,
        fileCount: requiredTarballFiles.length,
        files: tarballFiles(),
      }, actualBudgets),
      packedBytes === 9_999_999 ? [] : ['packedBytes 10,000,000 exceeds hard budget 9,999,999'],
    );
  }
});

test('the estimate counts package.json as it is published', () => {
  const manifest = { name: 'example', version: '1.0.0', scripts: { build: 'x'.repeat(500) }, devDependencies: { a: '1' } };
  const published = Buffer.byteLength(`${JSON.stringify({ name: 'example', version: '1.0.0' }, null, 2)}\n`);
  const metrics = metricsFromPackResult({
    size: 100, unpackedSize: 1_700, files: [{ path: 'package.json', size: 700 }, { path: 'llms.txt', size: 1_000 }],
  });
  const estimate = withPublishedManifestSize(metrics, manifest);
  assert.equal(estimate.unpackedBytes, 1_000 + published);
  assert.equal(estimate.fileCount, 2);
  assert.deepEqual(estimate.files.map((file) => file.size), [published, 1_000]);
  assert.throws(() => withPublishedManifestSize({ ...metrics, files: [] }, manifest), /size of package\.json/);
});

test('gates actual archive bytes even when the dry-run estimate is below the download limit', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  const archive = archiveFixture();
  const tarball = join(directory, 'package.tgz');
  try {
    const estimate = metricsFromPackResult({ size: archive.length, unpackedSize: 1_000, files: tarballFiles() });
    assert.deepEqual(packageBudgetFindings(estimate, actualBudgets), []);
    assert.match(formatPackageSummary(estimate, actualBudgets), /packed estimate/);

    writeFileSync(tarball, withDownloadSize(archive, 9_999_999));
    const actual = await readTarballMetrics(tarball);
    assert.equal(actual.packedBytes, 9_999_999);
    assert.equal(actual.fileCount, requiredTarballFiles.length + 1);
    assert.ok(actual.unpackedBytes > 0);
    assert.match(actual.sha256, /^[a-f0-9]{64}$/u);
    assert.match(formatPackageSummary(actual, actualBudgets), /packed archive/);
    assert.deepEqual(packageBudgetFindings(actual, actualBudgets), []);

    writeFileSync(tarball, withDownloadSize(archive, 10_000_000));
    await assert.rejects(readTarballMetrics(tarball), /packedBytes 10,000,000 exceeds hard budget 9,999,999/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('only a companion that declares and explains its own packed ceiling leaves the download limit', async () => {
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  assert.deepEqual(actualBudgets.companions['@aceshooting/lyra-gen'].maximum,
    { packedBytes: 687_296, unpackedBytes: 2_737_408, fileCount: 319 });
  assert.equal(companionExclusiveMaximumPackedBytes('@aceshooting/lyra-gen', actualBudgets), DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES);
  assert.ok(companionExclusiveMaximumPackedBytes('@aceshooting/lyra-cdn', actualBudgets) > DEFAULT_EXCLUSIVE_MAXIMUM_PACKED_BYTES);
  const unexplained = structuredClone(actualBudgets);
  delete unexplained.companions['@aceshooting/lyra-cdn'].$comment;
  assert.throws(() => companionExclusiveMaximumPackedBytes('@aceshooting/lyra-cdn', unexplained), /requires a \$comment/u);
  const uninspectable = structuredClone(actualBudgets);
  uninspectable.companions['@aceshooting/lyra-cdn'].exclusiveMaximumPackedBytes = 128 * 1024 * 1024;
  assert.throws(() => companionExclusiveMaximumPackedBytes('@aceshooting/lyra-cdn', uninspectable), /at most/u);

  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const tarball = join(directory, 'package.tgz');
  try {
    writeFileSync(tarball, withDownloadSize(archiveFixture(), 10_000_000));
    await assert.rejects(readTarballMetrics(tarball), /exceeds hard budget 9,999,999/u);
    const measured = await readTarballMetrics(tarball, undefined, { exclusiveMaximumPackedBytes: 20_000_000 });
    assert.equal(measured.packedBytes, 10_000_000);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('retains the exact archive measurement when the archive exceeds its file ceiling', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-measurement-'));
  try {
    const { maximum } = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
    const extraFiles = Object.fromEntries(Array.from({ length: maximum.fileCount }, (_, i) => [`dist/example-${i}.js`, '']));
    const bytes = archiveFixture(expectedPackage, extraFiles);
    const tarball = join(directory, 'package.tgz');
    writeFileSync(tarball, bytes);
    const result = spawnSync(process.execPath, [
      'check-package-size.mjs', '--tarball', tarball,
    ], { cwd: new URL('.', import.meta.url), encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /fileCount .* exceeds hard budget/u);
    const measurement = result.stdout.match(/^Package size measurement: (.+)$/mu)?.[1];
    assert.ok(measurement, result.stdout);
    assert.deepEqual(JSON.parse(measurement), {
      name: expectedPackage.name,
      version: expectedPackage.version,
      measurement: 'archive',
      packedBytes: bytes.length,
      unpackedBytes: Buffer.byteLength(JSON.stringify(expectedPackage))
        + requiredTarballFiles.length * Buffer.byteLength('public documentation'),
      fileCount: maximum.fileCount + requiredTarballFiles.length + 1,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the companion archive gate rejects contributor-only fields too', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-companion-'));
  try {
    const tarball = join(directory, 'package.tgz');
    const ide = JSON.parse(readFileSync(new URL('../../lyra-ide/package.json', import.meta.url), 'utf8'));
    const files = Object.fromEntries(ide.files.map((file) => [file, '{}']));
    const run = () => spawnSync(process.execPath, ['check-package-size.mjs', '--package', ide.name, '--tarball', tarball], {
      cwd: new URL('.', import.meta.url), encoding: 'utf8',
    });
    writeFileSync(tarball, archiveFixture(ide, files));
    const leaked = run();
    assert.equal(leaked.status, 1);
    assert.match(leaked.stderr, /contributor-only 'scripts'[\s\S]*contributor-only 'devDependencies'/u);
    const { scripts: _scripts, devDependencies: _dev, packageManager: _pm, ...published } = ide;
    writeFileSync(tarball, archiveFixture(published, files));
    assert.doesNotMatch(run().stderr, /contributor-only|lacks required|dropped consumer field|differs from the source/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an archive gate rejects a manifest that still carries contributor-only fields', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-manifest-'));
  try {
    const tarball = join(directory, 'package.tgz');
    const run = () => spawnSync(process.execPath, ['check-package-size.mjs', '--tarball', tarball], {
      cwd: new URL('.', import.meta.url), encoding: 'utf8',
    });
    writeFileSync(tarball, archiveFixture(expectedPackage));
    const leaked = run();
    assert.equal(leaked.status, 1);
    assert.match(leaked.stderr, /contributor-only 'scripts'/u);
    assert.match(leaked.stderr, /contributor-only 'devDependencies'/u);
    const { scripts: _scripts, devDependencies: _dev, packageManager: _pm, ...published } = expectedPackage;
    writeFileSync(tarball, archiveFixture(published));
    assert.doesNotMatch(run().stderr, /contributor-only|lacks required|dropped consumer field|differs from the source/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects malformed tarball inputs and mismatched package identity without repacking', async () => {
  assert.deepEqual(parsePackageSizeArguments([]), {});
  assert.deepEqual(parsePackageSizeArguments(['--tarball', 'archive.tgz']), { tarball: 'archive.tgz' });
  for (const args of [['--tarball'], ['--tarball', ''], ['--tarball', '--unknown'], ['--unknown', 'archive.tgz'],
    ['--tarball', 'archive.tgz', 'other.tgz'], ['--tarball', 'bad\0path']]) {
    assert.throws(() => parsePackageSizeArguments(args), /Usage:/u);
  }
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const tarball = join(directory, 'package.tgz');
  try {
    await assert.rejects(readTarballMetrics(join(directory, 'missing.tgz')), /ENOENT/u);
    await assert.rejects(readTarballMetrics(directory), /must be a regular file/u);
    writeFileSync(tarball, 'not a gzip archive');
    await assert.rejects(readTarballMetrics(tarball), /Invalid or oversized peer tarball/u);
    writeFileSync(tarball, archiveFixture({ ...expectedPackage, name: '@example/other' }));
    await assert.rejects(readTarballMetrics(tarball), /Tarball package name/u);
    writeFileSync(tarball, archiveFixture({ ...expectedPackage, version: '0.0.0' }));
    await assert.rejects(readTarballMetrics(tarball), /Tarball package version/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('uses the actual archive inventory for required-file and hygiene checks', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const tarball = join(directory, 'package.tgz');
  try {
    const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
    writeFileSync(tarball, archiveFixture(expectedPackage, { 'llms/tokens.md': null, 'dist/input.test.js': 'export {};' }));
    const metrics = await readTarballMetrics(tarball);
    assert.deepEqual(packageBudgetFindings(metrics, actualBudgets), [
      'published tarball is missing required file: llms/tokens.md',
      'published tarball contains 1 test path(s)',
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('checks a Map companion archive through the shared tarball validator and its own budget', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const tarball = join(directory, 'map.tgz');
  const map = JSON.parse(readFileSync(new URL('../../lyra-map/package.json', import.meta.url), 'utf8'));
  const contents = {
    ...Object.fromEntries(requiredTarballFiles.map((file) => [file, null])),
    ...Object.fromEntries([
      'dist/index.mjs', 'dist/index.d.ts', 'dist/worker.mjs', 'dist/vite.mjs',
      'dist/map.css', 'dist/provenance.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'UPSTREAM.json',
    ].map((file) => [file, 'public package content'])),
  };
  try {
    writeFileSync(tarball, archiveFixture(map, contents));
    const metrics = await readTarballMetrics(tarball, map);
    const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
    assert.deepEqual(companionBudgetFindings(metrics, map.name, actualBudgets), []);
    writeFileSync(tarball, archiveFixture({ ...map, name: '@aceshooting/other' }, contents));
    await assert.rejects(readTarballMetrics(tarball, map), /Tarball package name.*expected/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('checks the 3D companion archive against its own required files and budget', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-package-size-'));
  const tarball = join(directory, '3d.tgz');
  const companion = JSON.parse(readFileSync(new URL('../../lyra-3d/package.json', import.meta.url), 'utf8'));
  const engineFiles = [
    'dist/graph/index.js', 'dist/graph/index.d.ts',
    'dist/points/index.js', 'dist/points/index.d.ts',
    'dist/panorama/index.js', 'dist/panorama/index.d.ts',
    'dist/model/index.js', 'dist/model/index.d.ts', 'dist/model/model.worker.js',
    'dist/graph-gl2/index.js', 'dist/graph-gl2/index.d.ts',
    'dist/graph-layout/index.js', 'dist/graph-layout/index.d.ts',
    'dist/map/index.js', 'dist/map/index.d.ts',
    'dist/xr/index.js', 'dist/xr/index.d.ts',
    'dist/graph/layout.worker.js',
  ];
  const contents = {
    ...Object.fromEntries(requiredTarballFiles.map((file) => [file, null])),
    ...Object.fromEntries([
      'dist/core/index.js', 'dist/core/index.d.ts', ...engineFiles, 'README.md', 'CHANGELOG.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    ].map((file) => [file, 'public package content'])),
  };
  try {
    const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
    writeFileSync(tarball, archiveFixture(companion, contents));
    assert.deepEqual(companionBudgetFindings(await readTarballMetrics(tarball, companion), companion.name, actualBudgets), []);
    for (const file of engineFiles) {
      writeFileSync(tarball, archiveFixture(companion, { ...contents, [file]: null }));
      assert.deepEqual(companionBudgetFindings(await readTarballMetrics(tarball, companion), companion.name, actualBudgets), [
        `published tarball is missing required file: ${file}`,
      ]);
    }
    writeFileSync(tarball, archiveFixture(companion, { ...contents, 'dist/core/index.js': null, 'src/core/index.ts': 'source' }));
    assert.deepEqual(companionBudgetFindings(await readTarballMetrics(tarball, companion), companion.name, actualBudgets), [
      'published tarball is missing required file: dist/core/index.js',
      'published tarball contains 1 source file(s)',
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('accepts only an honest measured unpacked exception with tight headroom', () => {
  const withException = {
    ...budgets,
    unpackedBudgetPolicy: {
      strategy: 'measured-required-artifact-exception',
      exceptionReason: 'required-public-artifacts-exceed-25-percent-target',
      reviewedMeasurementBytes: 3_010,
      headroomBytes: 10,
      targetAt25PercentBytes: 3_000,
    },
    maximum: { ...budgets.maximum, unpackedBytes: 3_020 },
  };
  assert.doesNotThrow(() => validatePackageBudgets(withException));
  const withPolicy = (policy, maximumUnpackedBytes = withException.maximum.unpackedBytes) => ({
    ...withException,
    unpackedBudgetPolicy: { ...withException.unpackedBudgetPolicy, ...policy },
    maximum: { ...withException.maximum, unpackedBytes: maximumUnpackedBytes },
  });
  assert.throws(
    () => validatePackageBudgets(withPolicy({ strategy: 'trust-me' })),
    /unpacked strategy must name the reviewed required-artifact exception/,
  );
  assert.throws(
    () => validatePackageBudgets(withPolicy({ targetAt25PercentBytes: 2_999 })),
    /targetAt25PercentBytes must match the baseline calculation/,
  );
  // An exception is not a license: it exists only while the measurement really exceeds the target.
  assert.throws(
    () => validatePackageBudgets(withPolicy({ reviewedMeasurementBytes: 3_000, headroomBytes: 20 })),
    /only allowed while the reviewed measurement exceeds the 25% target/,
  );
  assert.throws(
    () => validatePackageBudgets(withPolicy({ headroomBytes: 17 }, 3_027)),
    /unpacked headroom must remain at or below 0\.5%/,
  );
  assert.throws(
    () => validatePackageBudgets(withPolicy({}, 3_021)),
    /maximum\.unpackedBytes must equal the reviewed measurement plus tight headroom/,
  );
  assert.throws(
    () => validatePackageBudgets(withPolicy({ reviewedMeasurementBytes: 3_999, headroomBytes: 1 }, 4_000)),
    /maximum\.unpackedBytes at or above the pre-8 baseline requires unpackedBudgetPolicy\.baselineExceptionReview/,
  );
  const review = {
    approvedBy: 'maintainer',
    approvedOn: '2026-09-28',
    reason: 'Deprecated-alias metadata that the next major removes, reviewed at an exact ceiling.',
    approvedMaximumUnpackedBytes: 4_000,
  };
  assert.doesNotThrow(() =>
    validatePackageBudgets(withPolicy({ reviewedMeasurementBytes: 3_999, headroomBytes: 1, baselineExceptionReview: review }, 4_000)),
  );
  assert.throws(
    () =>
      validatePackageBudgets(
        withPolicy(
          { reviewedMeasurementBytes: 3_999, headroomBytes: 1, baselineExceptionReview: { ...review, approvedMaximumUnpackedBytes: 3_999 } },
          4_000,
        ),
      ),
    /maximum\.unpackedBytes must stay at or below the approved baseline-exception ceiling/,
  );
  const summary = formatPackageSummary(
    { packedBytes: 884, unpackedBytes: 3_015, fileCount: 26, files: [] },
    withException,
  );
  assert.match(summary, /unpacked \(24\.6% reduction; reviewed exception to the 25% target\)/);
});

test('archive checks reject JavaScript sources and maps from CSS and module builds', () => {
  const files = tarballFiles('dist/theme.css.map', 'dist/index.mjs.map', 'dist/index.d.mts.map', 'src/theme.js');
  assert.deepEqual(packageBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: files.length, files }, budgets),
    ['published tarball contains 3 source map(s)', 'published tarball contains 1 source file(s)']);
});

test('reports byte, file-count, and dangling-map regressions', () => {
  assert.deepEqual(
    packageBudgetFindings(
      {
        packedBytes: 10_000_000,
        unpackedBytes: 3_001,
        fileCount: 27,
        files: tarballFiles(
          { path: 'dist/component.js.map' },
          { path: 'dist/component.js' },
          { path: 'src/component.ts' },
        ),
      },
      budgets,
    ),
    [
      'packedBytes 10,000,000 exceeds hard budget 9,999,999',
      'unpackedBytes 3,001 exceeds hard budget 3,000',
      'fileCount 27 exceeds hard budget 26',
      'published tarball contains 1 source map(s)',
      'published tarball contains 1 source file(s)',
    ],
  );
});

test('rejects packed fixture, test, and story paths without changing the ceilings', () => {
  assert.deepEqual(
    packageBudgetFindings(
      {
        packedBytes: 884,
        unpackedBytes: 3_000,
        fileCount: 26,
        files: tarballFiles(
          { path: 'dist/components/viewers/docx-viewer/fixtures/minimal-docx-fixture.d.ts' },
          { path: 'dist/components/viewers/docx-viewer/fixtures/minimal-docx-fixture.js' },
          { path: 'dist/components/viewers/ebook-viewer/fixtures/minimal-epub-fixture.d.ts' },
          { path: 'dist/components/viewers/ebook-viewer/fixtures/minimal-epub-fixture.js' },
          { path: 'dist/components/viewers/spreadsheet-viewer/fixtures/minimal-xlsx-fixture.d.ts' },
          { path: 'dist/components/viewers/spreadsheet-viewer/fixtures/minimal-xlsx-fixture.js' },
          { path: 'dist/components/forms/input/input.test.js' },
          { path: 'dist/components/forms/input/input.stories.d.ts' },
          { path: 'dist/components/forms/input/input.js' },
          { path: 'dist/components/agent-tools/test-results/test-results.js' },
          { path: 'dist/components/utility/storybook-link/storybook-link.js' },
          { path: 'dist/components/viewers/fixtures-browser/fixtures-browser.js' },
        ),
      },
      budgets,
    ),
    [
      'published tarball contains 6 build-only fixture path(s)',
      'published tarball contains 1 test path(s)',
      'published tarball contains 1 story path(s)',
    ],
  );
});

test('normalizes Windows archive paths without matching plural fixture near-misses', () => {
  assert.deepEqual(
    packageBudgetFindings(
      {
        packedBytes: 884,
        unpackedBytes: 3_000,
        fileCount: 26,
        files: tarballFiles(
          {
            path: 'dist\\components\\viewers\\spreadsheet-viewer\\fixtures\\minimal-xlsx-fixture.d.ts',
          },
          {
            path: 'dist\\components\\viewers\\fixtures-browser\\fixtures-browser.d.ts',
          },
        ),
      },
      budgets,
    ),
    ['published tarball contains 1 build-only fixture path(s)'],
  );
});

test('requires focused public docs in the tarball inventory and rejects repository archive', () => {
  const files = tarballFiles('llms-full.txt').filter(({ path }) => path !== 'llms/tokens.md');
  assert.deepEqual(
    packageBudgetFindings(
      { packedBytes: 884, unpackedBytes: 3_000, fileCount: files.length, files },
      budgets,
    ),
    [
      'published tarball is missing required file: llms/tokens.md',
      'published tarball contains repository-only archive: llms-full.txt',
    ],
  );
});

test('reports the download limit and labels historical packed reduction as informational', () => {
  const summary = formatPackageSummary(
    { packedBytes: 884, unpackedBytes: 3_000, fileCount: 26, files: [] },
    budgets,
  );
  assert.match(summary, /packed estimate \(11\.6% reduction from historical baseline; download limit <10 MB decimal\)/);
  assert.match(summary, /unpacked \(25\.0% reduction\)/);
});

test('derives metrics from npm pack JSON without trusting its entryCount alias', () => {
  assert.deepEqual(
    metricsFromPackResult({
      size: 10,
      unpackedSize: 20,
      entryCount: 999,
      files: [{ path: 'dist/a.js' }, { path: 'dist/a.d.ts' }],
    }),
    {
      measurement: 'estimate',
      packedBytes: 10,
      unpackedBytes: 20,
      fileCount: 2,
      files: [{ path: 'dist/a.js' }, { path: 'dist/a.d.ts' }],
    },
  );
});

test('retains room for new components above the reviewed required-artifact inventory', () => {
  const actualBudgets = JSON.parse(
    readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'),
  );
  const fileBudget = actualBudgets.fileCountBudget;
  assert.equal(
    fileBudget.stableTagAliasCount,
    367,
    'the normal tarball has 367 stable registration aliases',
  );
  assert.equal(
    fileBudget.baseArtifactCeiling +
      fileBudget.stableTagAliasCount * fileBudget.emittedFilesPerAlias +
      fileBudget.measuredEntrypointRemainder,
    4_216,
    'the derivation must bind the reviewed complete package inventory',
  );
  assert.equal(
    fileBudget.nextComponentArtifactHeadroom,
    5,
    'the reserve leaves room for the files of new components',
  );
  assert.equal(
    actualBudgets.maximum.fileCount,
    4_221,
    'the complete inventory plus the reserve',
  );
  assert.deepEqual(
    [actualBudgets.maximum.packedBytes, actualBudgets.maximum.unpackedBytes],
    [9_999_999, 34_996_224],
    'the split package keeps the absolute download ceiling and a tight unpacked ceiling',
  );

  assert.deepEqual(actualBudgets.unpackedBudgetPolicy, {
    strategy: 'measured-required-artifact-exception',
    exceptionReason: 'required-public-artifacts-exceed-25-percent-target',
    reviewedMeasurementBytes: 34_939_825,
    headroomBytes: 56_399,
    targetAt25PercentBytes: 28_882_563,
  });

  const requiredAdditions = [
    'dist/components/lr-audio-waveform.d.ts',
    'dist/components/lr-audio-waveform.js',
    'dist/components/media/audio-waveform/audio-waveform-decode.js',
    'dist/components/media/audio-waveform/audio-waveform.class.d.ts',
    'dist/components/media/audio-waveform/audio-waveform.class.js',
    'dist/components/media/audio-waveform/audio-waveform.styles.js',
    'dist/internal/waveform-peaks.js',
    'llms/components/lr-audio-waveform.md',
    'dist/components/viewers/pdf-viewer/pdf-annotation-model.d.ts',
    'dist/components/viewers/pdf-viewer/pdf-annotation-model.js',
    'dist/components/viewers/pdf-viewer/pdf-annotation-runtime.js',
    'dist/internal/history-shortcut.js',
    'dist/components/data/kanban/kanban-model.d.ts',
    'dist/components/data/kanban/kanban-model.js',
    'dist/components/data/kanban/kanban.class.d.ts',
    'dist/components/data/kanban/kanban.class.js',
    'dist/components/data/kanban/kanban.styles.js',
    'dist/internal/interval-layout.js',
    'dist/components/data/scheduler/scheduler.class.d.ts',
    'dist/components/data/scheduler/scheduler.class.js',
    'dist/components/data/scheduler/scheduler.styles.js',
    'dist/components/forms/markdown-editor/markdown-editor-format.d.ts',
    'dist/components/forms/markdown-editor/markdown-editor-format.js',
    'dist/components/forms/markdown-editor/markdown-editor.class.d.ts',
    'dist/components/forms/markdown-editor/markdown-editor.class.js',
    'dist/components/forms/markdown-editor/markdown-editor.styles.js',
    'dist/components/lr-kanban.d.ts',
    'dist/components/lr-kanban.js',
    'dist/components/lr-markdown-editor.d.ts',
    'dist/components/lr-markdown-editor.js',
    'dist/components/lr-scheduler.d.ts',
    'dist/components/lr-scheduler.js',
    'dist/internal/calendar-event-time.js',
    'dist/internal/text-caret-rect.js',
    'dist/internal/textarea-auto-size.js',
    'llms/components/lr-kanban.md',
    'llms/components/lr-markdown-editor.md',
    'llms/components/lr-scheduler.md',
    'dist/components/data/data-view/data-view-icons.js',
    'dist/components/data/data-view/data-view-model.js',
    'dist/components/data/data-view/data-view-workbook.js',
    'dist/components/data/data-view/data-view.class.js',
    'dist/components/data/data-view/data-view-model.d.ts',
    'dist/components/data/data-view/data-view.class.d.ts',
    'dist/components/lr-data-view.js',
    'dist/components/lr-data-view.d.ts',
    'llms/components/lr-data-view.md',
    'dist/components/charts/chart/chart-keyed-visibility.js',
    'dist/components/charts/chart/chart-snapshot-legend.js',
    'dist/components/charts/chart/chart-snapshot.js',
    'dist/components/charts/chart/chart-snapshot.d.ts',
    'dist/components/charts/chart/chart-sync.js',
    'dist/components/charts/chart/chart-sync.d.ts',
    'dist/components/charts/chart/chart-sync.styles.js',
    'dist/components/charts/chart/chart-sync.styles.d.ts',
    'dist/internal/opaque-content-border.styles.js',
    'dist/internal/opaque-content-border.styles.d.ts',
    'dist/components/data/todo-list/todo-list.class.d.ts',
    'dist/components/data/todo-list/todo-list.class.js',
    'dist/components/data/todo-list/todo-list.styles.js',
    'dist/components/lr-todo-list.d.ts',
    'dist/components/lr-todo-list.js',
    'llms/components/lr-todo-list.md',
    'dist/components/data/bar-list/bar-list-hints.js',
    'dist/components/data/time-strip/time-strip-range.js',
    'dist/components/data/time-strip/time-strip.class.d.ts',
    'dist/components/data/time-strip/time-strip.class.js',
    'dist/components/data/time-strip/time-strip.styles.js',
    'dist/components/lr-time-strip.d.ts',
    'dist/components/lr-time-strip.js',
    'llms/components/lr-time-strip.md',
    'dist/components/forms/period-picker/period-picker-value.d.ts',
    'dist/components/forms/period-picker/period-picker-value.js',
    'dist/components/forms/period-picker/period-picker.class.d.ts',
    'dist/components/forms/period-picker/period-picker.class.js',
    'dist/components/forms/period-picker/period-picker.styles.js',
    'dist/components/lr-period-picker.d.ts',
    'dist/components/lr-period-picker.js',
    'llms/components/lr-period-picker.md',
    'dist/components/media/image-editor/image-editor-markup-interaction.js',
    'dist/components/media/image-editor/image-editor-markup.d.ts',
    'dist/components/media/image-editor/image-editor-markup.js',
    'dist/components/utility/element-picker/element-picker-label.js',
    'dist/components/utility/element-picker/element-picker-tree.js',
    'dist/components/utility/element-picker/element-picker.class.d.ts',
    'dist/components/utility/element-picker/element-picker.class.js',
    'dist/components/lr-element-picker.d.ts',
    'dist/components/lr-element-picker.js',
    'dist/utilities/element-from-point.d.ts',
    'dist/utilities/element-from-point.js',
    'llms/components/lr-element-picker.md',
  ];
  for (const fileCount of [4_216, 4_221, 4_222]) {
    const extraFiles = Array.from(
      { length: fileCount - requiredTarballFiles.length - requiredAdditions.length },
      (_, index) => `dist/required-entrypoint-${index}.js`,
    );
    const metrics = metricsFromPackResult({
      size: 7_584_288,
      unpackedSize: 19_900_000,
      files: tarballFiles(...requiredAdditions, ...extraFiles),
    });
    const findings = packageBudgetFindings(metrics, actualBudgets);
    assert.deepEqual(
      findings,
      fileCount === 4_222 ? ['fileCount 4,222 exceeds hard budget 4,221'] : [],
      'the measured package and exact reserve pass, while one additional artifact fails',
    );
  }
});

test('keeps editor data and locale catalogs out of the lyra-ui tarball and gates each companion', () => {
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  const file = (path, size = 1) => ({ path, size });
  const uiMetrics = {
    packedBytes: 1, unpackedBytes: 1, fileCount: 3,
    files: [...requiredTarballFiles, 'custom-elements.json', 'dist/translations/fr.js', 'dist/translations/pseudo/en-XA.js'].map((path) => file(path)),
  };
  const findings = packageBudgetFindings(uiMetrics, actualBudgets);
  assert.equal(findings.length, 1);
  assert.match(findings[0], /2 file\(s\) that ship in a companion package: custom-elements\.json, dist\/translations\/fr\.js/u);

  assert.equal(actualBudgets.companions['@aceshooting/lyra-map'].maximum.packedBytes, 1_108_672);
  assert.equal(actualBudgets.companions['@aceshooting/lyra-map'].maximum.unpackedBytes, 4_502_080);
  assert.deepEqual(actualBudgets.companions['@aceshooting/lyra-flags'].maximum, { packedBytes: 4_332_928, unpackedBytes: 11_993_664, fileCount: 786 });
  assert.equal(actualBudgets.companions['@aceshooting/lyra-map'].maximum.fileCount, 698);
  assert.equal(actualBudgets.companions['@aceshooting/lyra-translations'].maximum.packedBytes, 2_608_640);
  assert.equal(actualBudgets.companions['@aceshooting/lyra-translations'].maximum.unpackedBytes, 11_285_184);
  assert.equal(actualBudgets.companions['@aceshooting/lyra-translations'].maximum.fileCount, 1_314);
  assert.deepEqual(
    [actualBudgets.companions['@aceshooting/lyra-ide'].maximum.packedBytes, actualBudgets.companions['@aceshooting/lyra-ide'].maximum.unpackedBytes],
    [2_198_592, 12_169_536],
  );

  assert.deepEqual(actualBudgets.companions['@aceshooting/lyra-cdn'].maximum, {
    packedBytes: 18_443_296, unpackedBytes: 67_995_520, fileCount: 3_020,
  });

  const ide = ['custom-elements.json', 'web-types.json', 'vscode-html-data.json', 'vscode-css-data.json'].map((path) => file(path));
  assert.deepEqual(companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: 4, files: ide }, '@aceshooting/lyra-ide', actualBudgets), []);
  assert.deepEqual(
    companionBudgetFindings({ packedBytes: 1, unpackedBytes: 99_000_000, fileCount: 3, files: ide.slice(1) }, '@aceshooting/lyra-ide', actualBudgets),
    ['published tarball is missing required file: custom-elements.json', 'unpackedBytes 99,000,000 exceeds hard budget 12,169,536'],
  );
  assert.throws(() => companionBudgetFindings({ files: [] }, '@example/other', actualBudgets), /no companion package budget/u);
  assert.deepEqual(parsePackageSizeArguments(['--package', '@aceshooting/lyra-translations', '--tarball', 'a.tgz']), { package: '@aceshooting/lyra-translations', tarball: 'a.tgz' });
  for (const args of [['--package', '@aceshooting/lyra-translations'], ['--package', 'x', '--tarball', 'a.tgz']]) {
    assert.throws(() => parsePackageSizeArguments(args), /Usage:/u);
  }
});

test('the live chat companion archive has a budget and required entries', () => {
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  const name = '@aceshooting/lyra-live';
  const files = ['package.json', 'dist/index.js', 'dist/index.d.ts', 'dist/live-chat.js', 'bin/lyra-live.mjs', 'custom-elements.json', 'README.md', 'LICENSE', 'CHANGELOG.md'].map(path => ({ path }));
  assert.deepEqual(companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: files.length, files }, name, actualBudgets), []);
  const withExtras = files.concat([
    'bin/templates/browser-smoke/tests/smoke.spec.ts', 'bin/templates/scripted-smoke/tests/smoke.spec.ts',
    'bin/templates/browser-smoke/tests/extra.spec.ts', 'bin/templates/other/tests/smoke.spec.ts',
    'protocol/fixtures/plain-text-turn.json', 'dist/testing.js', 'dist/fixtures-browser/index.js',
    'dist/fixtures/sample.json', 'dist/tests/helper.js', 'dist\\chat.stories.d.ts',
  ].map(path => ({ path })));
  assert.deepEqual(
    companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: withExtras.length, files: withExtras }, name, actualBudgets),
    [
      'published tarball contains 1 build-only fixture path(s)',
      'published tarball contains 3 test path(s)',
      'published tarball contains 1 story path(s)',
    ],
  );
  const missing = companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: 1, files: [{ path: 'README.md' }] }, name, actualBudgets);
  assert.ok(missing.includes('published tarball is missing required file: dist/index.js'));
  for (const required of ['dist/live-chat.js', 'bin/lyra-live.mjs', 'custom-elements.json']) assert.ok(missing.includes(`published tarball is missing required file: ${required}`), required);
  assert.equal(parsePackageSizeArguments(['--package', name, '--tarball', 'live.tgz']).package, name);
});

test('the CDN and translations companion gates require v39 companion outputs', () => {
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  const cdnMissing = companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: 1, files: [{ path: 'README.md' }] }, '@aceshooting/lyra-cdn', actualBudgets);
  for (const required of ['dist/lyra-live.js', 'dist/lyra-docs-xlsx.js', 'dist/chunks/harfbuzz.wasm']) {
    assert.ok(cdnMissing.includes(`published tarball is missing required file: ${required}`), required);
  }
  const transMissing = companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: 1, files: [{ path: 'dist/fr.js' }] }, '@aceshooting/lyra-translations', actualBudgets);
  for (const required of ['dist/fr/xlsx-editor.js', 'dist/fr/live-chat.js']) {
    assert.ok(transMissing.includes(`published tarball is missing required file: ${required}`), required);
  }
});

test('the docs companion archive has a budget, required entries, and stray-file protection', () => {
  const actualBudgets = JSON.parse(readFileSync(new URL('package-budgets.json', import.meta.url), 'utf8'));
  const name = '@aceshooting/lyra-docs';
  const requiredFiles = [
    'package.json', 'dist/index.js', 'dist/index.d.ts',
    'dist/docx/index.js', 'dist/docx/index.d.ts',
    'dist/docx/editor.js', 'dist/docx/editor.d.ts',
    'dist/docx/docx-editor.class.js', 'dist/docx/docx-editor.class.d.ts',
    'dist/docx/editor.css',
    'dist/xlsx/index.js', 'dist/xlsx/index.d.ts',
    'dist/xlsx/editor.js', 'dist/xlsx/editor.d.ts',
    'dist/xlsx/xlsx-editor.class.js', 'dist/xlsx/xlsx-editor.class.d.ts',
    'dist/engine/core.js', 'dist/engine/store.js', 'dist/engine/harfbuzz.wasm', 'dist/engine/provenance.json',
    'custom-elements.json', 'README.md', 'CHANGELOG.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md',
  ];
  const files = requiredFiles.map((path) => ({ path }));
  assert.deepEqual(companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: files.length, files }, name, actualBudgets), []);
  const missing = companionBudgetFindings({ packedBytes: 1, unpackedBytes: 1, fileCount: 1, files: [{ path: 'README.md' }] }, name, actualBudgets);
  for (const required of ['dist/docx/editor.js', 'dist/engine/harfbuzz.wasm', 'custom-elements.json']) {
    assert.ok(missing.includes(`published tarball is missing required file: ${required}`), required);
  }
  const withMap = companionBudgetFindings(
    { packedBytes: 1, unpackedBytes: 1, fileCount: files.length + 1, files: [...files, { path: 'dist/engine/core.js.map' }] },
    name,
    actualBudgets,
  );
  assert.ok(withMap.some((entry) => entry.includes('source map')), 'stray .map files in lyra-docs fail the budget check');
  assert.equal(parsePackageSizeArguments(['--package', name, '--tarball', 'docs.tgz']).package, name);
});
