import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  COVERAGE_SHARD_TOTAL,
  coverageShardDirectory,
  executeCoverageCommand,
  mergeCoverageReports,
  relocateCoverageSources,
  parseCoverageArguments,
  runCoverageShard,
  validateCoverageShardManifests,
} from './coverage-shard-runner.mjs';
import { MAX_FILES_PER_COVERAGE_SESSION, readCosts } from './ci-costs.mjs';
import { discoverTestFiles, shardTestFiles } from './full-engine-shard.mjs';
import { normalizeLcov } from '../../../scripts/prepare-codecov-lcov.mjs';

const inventory = Array.from({ length: 12 }, (_value, index) =>
  `src/component-${String(index + 1).padStart(2, '0')}.test.ts`,
);

function fileCoverage(sourcePath, hits = 1) {
  return {
    path: sourcePath,
    statementMap: {
      0: {
        start: { line: 1, column: 0 },
        end: { line: 1, column: 1 },
      },
    },
    fnMap: {},
    branchMap: {},
    s: { 0: hits },
    f: {},
    b: {},
  };
}

function constructorAndMethodCoverage(sourcePath, invoked) {
  const coverage = fileCoverage(sourcePath);
  const location = (start, end) => ({ start: { line: 1, column: start }, end: { line: 1, column: end } });
  const constructor = location(0, 100), method = location(20, 80);
  coverage.fnMap = {
    0: { name: 'Example', line: 1, loc: constructor, decl: constructor },
    1: { name: 'method', line: 1, loc: method, decl: method },
  };
  coverage.f = { 0: 1, 1: invoked ? 1 : 0 };
  const ranges = invoked ? [[0, 100, 1], [20, 80, 1], [30, 50, 0], [60, 70, 1]] : [[0, 100, 1]];
  for (const [id, [start, end, count]] of ranges.entries()) {
    const loc = location(start, end);
    coverage.branchMap[id] = { type: 'branch', line: 1, loc, locations: [loc] };
    coverage.b[id] = [count];
  }
  return coverage;
}

async function writeShardFixture(coverageDirectory, shardIndex, testFiles = inventory) {
  const directory = coverageShardDirectory(coverageDirectory, shardIndex);
  const selectedFiles = shardTestFiles(testFiles, shardIndex, COVERAGE_SHARD_TOTAL);
  await mkdir(directory, { recursive: true });
  await Promise.all([
    writeFile(
      join(directory, 'test-files.json'),
      `${JSON.stringify({
        schemaVersion: 1,
        shardIndex,
        shardTotal: COVERAGE_SHARD_TOTAL,
        testFiles: selectedFiles,
      }, null, 2)}\n`,
    ),
    writeFile(
      join(directory, 'coverage-final.json'),
      `${JSON.stringify({
        [`/workspace/src/source-${shardIndex}.ts`]: fileCoverage(
          `/workspace/src/source-${shardIndex}.ts`,
        ),
      })}\n`,
    ),
    writeFile(
      join(directory, 'junit.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites><testsuite name="shard-${shardIndex}" tests="1" failures="0" /></testsuites>\n`,
    ),
  ]);
  return directory;
}

async function writeCompleteFixture(coverageDirectory, testFiles = inventory) {
  await Promise.all(
    Array.from({ length: COVERAGE_SHARD_TOTAL }, (_value, index) =>
      writeShardFixture(coverageDirectory, index + 1, testFiles),
    ),
  );
}

test('parses only the full, single-shard, and merge coverage commands', () => {
  assert.deepEqual(parseCoverageArguments([]), { mode: 'all' });
  assert.deepEqual(parseCoverageArguments(['--shard', '2']), {
    mode: 'shard',
    shardIndex: 2,
  });
  assert.deepEqual(parseCoverageArguments(['--shard', String(COVERAGE_SHARD_TOTAL)]), {
    mode: 'shard',
    shardIndex: COVERAGE_SHARD_TOTAL,
  });
  assert.deepEqual(parseCoverageArguments(['--merge']), { mode: 'merge' });

  for (const args of [
    ['--shard'],
    ['--shard', '0'],
    ['--shard', String(COVERAGE_SHARD_TOTAL + 1)],
    ['--shard', '2.5'],
    ['--merge', '1'],
    ['--unknown'],
  ]) {
    assert.throws(() => parseCoverageArguments(args), /coverage|shard|usage/iu);
  }
});

test('dispatches one selected shard without merging or cleaning other shard artifacts', async () => {
  const actions = [];
  const result = await executeCoverageCommand(
    { mode: 'shard', shardIndex: 3 },
    {
      discover: async () => inventory,
      runShard: (shardIndex, testFiles) => {
        actions.push(['run', shardIndex, testFiles]);
        return 0;
      },
      merge: () => actions.push(['merge']),
      cleanup: () => actions.push(['cleanup']),
    },
  );

  assert.equal(result, 0);
  assert.deepEqual(actions, [['run', 3, inventory]]);
});

test('keeps the default command sequential, exhaustive, merged, and cleaned', async () => {
  const actions = [];
  const result = await executeCoverageCommand(
    { mode: 'all' },
    {
      discover: async () => inventory,
      runShard: (shardIndex) => {
        actions.push(`run-${shardIndex}`);
        return shardIndex === 2 ? 1 : 0;
      },
      runSsr: async () => actions.push('ssr'),
      merge: () => actions.push('merge'),
      cleanup: () => actions.push('cleanup'),
    },
  );

  assert.equal(result, 1);
  assert.deepEqual(actions, [...Array.from({ length: COVERAGE_SHARD_TOTAL }, (_, index) => `run-${index + 1}`), 'ssr', 'merge', 'cleanup']);
});

test('the merge command performs no browser work and retains downloaded artifacts', async () => {
  const actions = [];
  const result = await executeCoverageCommand(
    { mode: 'merge' },
    {
      discover: async () => inventory,
      runShard: () => actions.push('run'),
      merge: (testFiles) => actions.push(['merge', testFiles]),
      cleanup: () => actions.push('cleanup'),
    },
  );

  assert.equal(result, 0);
  assert.deepEqual(actions, [['merge', inventory]]);
});

test('command execution fails closed on a mode that bypassed argument parsing', async () => {
  await assert.rejects(
    executeCoverageCommand(
      { mode: 'unexpected' },
      { discover: async () => inventory },
    ),
    /unsupported coverage command/iu,
  );
});

test('runs exactly the deterministic shard selection and writes its manifest before WTR', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-shard-runner-'));
  try {
    const calls = [];
    const packageDirectory = join(fixture, 'package');
    const result = runCoverageShard(2, inventory, {
      coverageDirectory: fixture,
      environment: { SENTINEL: 'preserved' },
      packageDirectory,
      spawn: (executable, files, options) => {
        calls.push({ executable, files, options });
        return { status: 0 };
      },
    });

    assert.equal(result, 0);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].executable,
      join(
        packageDirectory,
        'node_modules',
        '.bin',
        process.platform === 'win32' ? 'wtr.cmd' : 'wtr',
      ),
    );
    assert.deepEqual(calls[0].files, shardTestFiles(inventory, 2, COVERAGE_SHARD_TOTAL));
    assert.equal(calls[0].options.env.SENTINEL, 'preserved');
    assert.equal(calls[0].options.env.WTR_COVERAGE, '1');
    assert.equal(
      calls[0].options.env.WTR_COVERAGE_REPORT_DIR,
      coverageShardDirectory(fixture, 2),
    );

    const manifest = JSON.parse(
      await readFile(join(coverageShardDirectory(fixture, 2), 'test-files.json'), 'utf8'),
    );
    assert.deepEqual(manifest, {
      schemaVersion: 1,
      shardIndex: 2,
      shardTotal: COVERAGE_SHARD_TOTAL,
      testFiles: shardTestFiles(inventory, 2, COVERAGE_SHARD_TOTAL),
    });
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('cost-balances the live coverage matrix from the measured coverage timings', async () => {
  // test-file-costs.json is measured from these coverage shards (the merge job's
  // lyra-ui-test-timing artifact), so the coverage matrix is balanced by its own timings.
  const { costs, fallback } = readCosts('tests');
  const files = await discoverTestFiles();
  const shards = Array.from({ length: COVERAGE_SHARD_TOTAL }, (_value, index) =>
    shardTestFiles(files, index + 1, COVERAGE_SHARD_TOTAL));
  assert.deepEqual(shards.flat().sort(), [...files].sort());
  assert.equal(new Set(shards.flat()).size, files.length);
  const loads = shards.map((shard) => shard.reduce((sum, file) => sum + (costs.get(file) ?? fallback), 0));
  assert.ok(Math.max(...loads) / Math.min(...loads) < 1.02, loads.map(Math.round).join('/'));
  // A file-count split would not be balanced: the cost partition must differ from round-robin
  // whenever the measured costs are uneven, which they are (a 60 s file next to sub-second ones).
  const roundRobin = Array.from({ length: COVERAGE_SHARD_TOTAL }, (_value, index) =>
    [...files].sort().filter((_file, position) => position % COVERAGE_SHARD_TOTAL === index));
  const roundRobinLoads = roundRobin.map((shard) => shard.reduce((sum, file) => sum + (costs.get(file) ?? fallback), 0));
  assert.ok(Math.max(...loads) < Math.max(...roundRobinLoads));
});

test('runs and propagates the owner native verification outside coverage', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-native-scrollbar-'));
  try {
    const owner = ['src/components/data/data-grid/data-grid.test.ts'];
    const nativeCalls = [];
    const status = runCoverageShard(1, owner, {
      coverageDirectory: fixture,
      environment: { WTR_BROWSER: 'webkit', SENTINEL: 'preserved' },
      packageDirectory: join(fixture, 'package'),
      spawn: () => ({ status: 0 }),
      runNativeScrollbarVerification: (files, options) => {
        nativeCalls.push({ files, options });
        return 7;
      },
    });

    assert.equal(status, 7);
    assert.equal(nativeCalls.length, 1);
    assert.deepEqual(nativeCalls[0].files, owner);
    assert.equal(nativeCalls[0].options.browser, 'webkit');
    assert.equal(nativeCalls[0].options.environment.SENTINEL, 'preserved');

    let ranNative = false;
    const failed = runCoverageShard(1, owner, {
      coverageDirectory: fixture,
      packageDirectory: join(fixture, 'package'),
      spawn: () => ({ status: 2 }),
      runNativeScrollbarVerification: () => {
        ranNative = true;
        return 0;
      },
    });
    assert.equal(failed, 2);
    assert.equal(ranNative, false);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('validates deterministic, disjoint, exhaustive shard manifests', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-manifests-'));
  try {
    await writeCompleteFixture(fixture);
    assert.deepEqual(
      validateCoverageShardManifests(inventory, { coverageDirectory: fixture }),
      Array.from({ length: COVERAGE_SHARD_TOTAL }, (_value, index) => index + 1),
    );

    const firstManifestPath = join(coverageShardDirectory(fixture, 1), 'test-files.json');
    const secondManifestPath = join(coverageShardDirectory(fixture, 2), 'test-files.json');
    const first = JSON.parse(await readFile(firstManifestPath, 'utf8'));
    const second = JSON.parse(await readFile(secondManifestPath, 'utf8'));
    second.testFiles.push(first.testFiles[0]);
    await writeFile(secondManifestPath, `${JSON.stringify(second, null, 2)}\n`);
    assert.throws(
      () => validateCoverageShardManifests(inventory, { coverageDirectory: fixture }),
      /duplicate|disjoint/iu,
    );

    await writeCompleteFixture(fixture);
    const missing = JSON.parse(await readFile(firstManifestPath, 'utf8'));
    missing.testFiles.shift();
    await writeFile(firstManifestPath, `${JSON.stringify(missing, null, 2)}\n`);
    assert.throws(
      () => validateCoverageShardManifests(inventory, { coverageDirectory: fixture }),
      /exhaustive|missing/iu,
    );

    await writeCompleteFixture(fixture);
    const swappedFirst = JSON.parse(await readFile(firstManifestPath, 'utf8'));
    const swappedSecond = JSON.parse(await readFile(secondManifestPath, 'utf8'));
    const firstFile = swappedFirst.testFiles.shift();
    const secondFile = swappedSecond.testFiles.shift();
    swappedFirst.testFiles.push(secondFile);
    swappedSecond.testFiles.push(firstFile);
    swappedFirst.testFiles.sort();
    swappedSecond.testFiles.sort();
    await Promise.all([
      writeFile(firstManifestPath, `${JSON.stringify(swappedFirst, null, 2)}\n`),
      writeFile(secondManifestPath, `${JSON.stringify(swappedSecond, null, 2)}\n`),
    ]);
    assert.throws(
      () => validateCoverageShardManifests(inventory, { coverageDirectory: fixture }),
      /deterministic|assignment/iu,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('merges all raw coverage and junit reports into the established top-level outputs', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-merge-'));
  try {
    await writeCompleteFixture(fixture);
    assert.throws(() => mergeCoverageReports(inventory, { coverageDirectory: fixture }), /provenance|ENOENT/iu);
    assert.equal(existsSync(join(fixture, 'lcov.info')), false, 'missing SSR evidence cannot publish a browser-only aggregate');
    mergeCoverageReports(inventory, { coverageDirectory: fixture, loadSsrCoverage: () => ({}) });

    const summary = JSON.parse(await readFile(join(fixture, 'coverage-summary.json'), 'utf8'));
    assert.equal(summary.total.statements.total, COVERAGE_SHARD_TOTAL);
    assert.equal(summary.total.statements.covered, COVERAGE_SHARD_TOTAL);
    assert.equal(existsSync(join(fixture, 'lcov.info')), true);

    const junit = await readFile(join(fixture, 'junit.xml'), 'utf8');
    assert.equal((junit.match(/<testsuite name=/gu) ?? []).length, COVERAGE_SHARD_TOTAL);
    assert.match(junit, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<testsuites>/u);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

for (const invokedFirst of [true, false]) {
  test(`shard merging preserves an unexecuted method branch with the ${invokedFirst ? 'invoked' : 'idle'} method first`, async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-function-boundary-'));
    try {
      await writeCompleteFixture(fixture);
      const source = '/workspace/src/shared-class.ts';
      const inputs = [];
      for (const [index, invoked] of [invokedFirst, !invokedFirst].entries()) {
        const filename = join(coverageShardDirectory(fixture, index + 1), 'coverage-final.json');
        const contents = JSON.stringify({ [source]: constructorAndMethodCoverage(source, invoked) });
        await writeFile(filename, contents);
        inputs.push({ filename, contents });
      }
      mergeCoverageReports(inventory, { coverageDirectory: fixture, loadSsrCoverage: () => ({}) });
      const summary = JSON.parse(await readFile(join(fixture, 'coverage-summary.json'), 'utf8'));
      assert.equal(summary.total.branches.total, 4, 'all observed branch ranges survive');
      assert.equal(summary.total.branches.covered, 3, 'a constructor hit cannot execute a method fallback');
      const lcov = await readFile(join(fixture, 'lcov.info'), 'utf8');
      assert.match(lcov, /BRDA:1,\d+,\d+,0\n/u, 'the unexecuted branch retains zero hits');
      for (const input of inputs) assert.equal(await readFile(input.filename, 'utf8'), input.contents);
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  });
}

test('shard merging retains implicit branch execution inside the same invoked method', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-implicit-branch-'));
  try {
    await writeCompleteFixture(fixture);
    const source = '/workspace/src/shared-class.ts';
    const partial = constructorAndMethodCoverage(source, true);
    const complete = constructorAndMethodCoverage(source, true);
    delete complete.branchMap[2]; delete complete.b[2];
    delete complete.branchMap[3]; delete complete.b[3];
    for (const [index, coverage] of [partial, complete].entries()) {
      await writeFile(join(coverageShardDirectory(fixture, index + 1), 'coverage-final.json'), JSON.stringify({ [source]: coverage }));
    }
    mergeCoverageReports(inventory, { coverageDirectory: fixture, loadSsrCoverage: () => ({}) });
    const summary = JSON.parse(await readFile(join(fixture, 'coverage-summary.json'), 'utf8'));
    assert.equal(summary.total.branches.total, 4);
    assert.equal(summary.total.branches.covered, 4, 'a containing hit within the method still covers its implicit arms');
    const lcov = await readFile(join(fixture, 'lcov.info'), 'utf8');
    assert.doesNotMatch(lcov, /BRDA:1,\d+,\d+,0\n/u);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('merge fails closed when any raw coverage, junit, or shard manifest is absent', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-missing-'));
  try {
    await writeCompleteFixture(fixture);
    await unlink(join(coverageShardDirectory(fixture, 2), 'coverage-final.json'));
    assert.throws(
      () => mergeCoverageReports(inventory, { coverageDirectory: fixture }),
      /shard 2\/10.*coverage-final\.json/iu,
    );

    await writeShardFixture(fixture, 2);
    await unlink(join(coverageShardDirectory(fixture, COVERAGE_SHARD_TOTAL), 'junit.xml'));
    assert.throws(
      () => mergeCoverageReports(inventory, { coverageDirectory: fixture }),
      /shard 10\/10.*junit\.xml/iu,
    );

    await writeShardFixture(fixture, COVERAGE_SHARD_TOTAL);
    await unlink(join(coverageShardDirectory(fixture, 3), 'test-files.json'));
    assert.throws(
      () => mergeCoverageReports(inventory, { coverageDirectory: fixture }),
      /shard 3\/10.*test-files\.json/iu,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('rejects an old eight-shard run rather than publishing a partial ten-shard report', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-old-shards-'));
  try {
    await writeCompleteFixture(fixture);
    for (let index = 9; index <= COVERAGE_SHARD_TOTAL; index += 1) {
      await rm(coverageShardDirectory(fixture, index), { recursive: true });
    }
    assert.throws(
      () => mergeCoverageReports(inventory, { coverageDirectory: fixture }),
      /shard 9\/10.*coverage-final\.json/iu,
    );
    assert.equal(existsSync(join(fixture, 'lcov.info')), false);
    assert.equal(existsSync(join(fixture, 'coverage-summary.json')), false);

    await writeCompleteFixture(fixture);
    const manifestPath = join(coverageShardDirectory(fixture, 1), 'test-files.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.shardTotal = 8;
    await writeFile(manifestPath, `${JSON.stringify(manifest)}\n`);
    assert.throws(
      () => mergeCoverageReports(inventory, { coverageDirectory: fixture }),
      /invalid test-files\.json contract/iu,
    );
    assert.equal(existsSync(join(fixture, 'lcov.info')), false);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('splits an oversized shard into bounded sessions and merges their raw reports', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-sessions-'));
  try {
    const many = Array.from({ length: MAX_FILES_PER_COVERAGE_SESSION * COVERAGE_SHARD_TOTAL * 2 + 10 }, (_value, index) =>
      `src/many-${String(index).padStart(4, '0')}.test.ts`,
    );
    const calls = [];
    const status = runCoverageShard(1, many, {
      coverageDirectory: fixture,
      packageDirectory: fixture,
      runNativeScrollbarVerification: () => 0,
      spawn: (_executable, files, options) => {
        const directory = options.env.WTR_COVERAGE_REPORT_DIR;
        calls.push({ files, directory });
        mkdirSync(directory, { recursive: true });
        writeFileSync(
          join(directory, 'coverage-final.json'),
          JSON.stringify({ [`/src/part-${calls.length}.ts`]: fileCoverage(`/src/part-${calls.length}.ts`) }),
        );
        writeFileSync(
          join(directory, 'junit.xml'),
          `<?xml version="1.0"?><testsuites><testsuite name="part-${calls.length}"/></testsuites>`,
        );
        return { status: 0 };
      },
    });
    assert.equal(status, 0);
    const shardFiles = shardTestFiles(many, 1, COVERAGE_SHARD_TOTAL);
    assert.ok(calls.length >= 2, 'an oversized shard runs in more than one session');
    assert.ok(calls.every((call) => call.files.length <= MAX_FILES_PER_COVERAGE_SESSION));
    assert.deepEqual(calls.flatMap((call) => call.files), shardFiles);
    const directory = coverageShardDirectory(fixture, 1);
    const merged = JSON.parse(await readFile(join(directory, 'coverage-final.json'), 'utf8'));
    assert.equal(Object.keys(merged).length, calls.length);
    const junit = await readFile(join(directory, 'junit.xml'), 'utf8');
    assert.equal((junit.match(/<testsuite name=/gu) ?? []).length, calls.length);
    assert.equal(existsSync(join(directory, 'part-1')), false, 'session directories are folded away');
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

for (const sessionsPerShard of [1, 2]) {
  test(`runs the files of a browser that died in two halves, with ${sessionsPerShard} session(s) in the shard`, async (context) => {
    const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-dead-browser-'));
    const logs = [];
    context.mock.method(console, 'log', (message) => logs.push(message));
    try {
      const many = Array.from({ length: MAX_FILES_PER_COVERAGE_SESSION * COVERAGE_SHARD_TOTAL * sessionsPerShard }, (_value, index) =>
        `src/many-${String(index).padStart(4, '0')}.test.ts`,
      );
      const calls = [];
      const status = runCoverageShard(1, many, {
        coverageDirectory: fixture,
        environment: { WTR_TIMING_REPORT: 'timing.jsonl' },
        packageDirectory: fixture,
        runNativeScrollbarVerification: () => 0,
        spawn: (_executable, files, options) => {
          const session = calls.push(files);
          const directory = options.env.WTR_COVERAGE_REPORT_DIR;
          const dead = session === sessionsPerShard;
          appendFileSync(join(fixture, 'timing.jsonl'), files.slice(dead ? 1 : 0).map((file) => `${file}\n`).join(''));
          const source = `/src/${dead ? 'dead' : session}.ts`;
          writeFileSync(join(directory, 'coverage-final.json'), JSON.stringify({ [source]: fileCoverage(source) }));
          if (dead) return { status: 1 };
          writeFileSync(join(directory, 'junit.xml'), `<testsuites><testsuite name="${session}"/></testsuites>`);
          return { status: 0 };
        },
      });
      assert.equal(status, 0);
      assert.equal(calls.length, sessionsPerShard + 2);
      const dead = calls.splice(sessionsPerShard - 1, 1)[0];
      assert.deepEqual(calls.slice(-2).flat(), dead);
      assert.ok(Math.abs(calls.at(-1).length - calls.at(-2).length) <= 1);
      assert.equal(logs.filter((line) => /^::warning::.*ended without a report.*two halves/u.test(line)).length, 1);
      const directory = coverageShardDirectory(fixture, 1);
      const manifest = JSON.parse(await readFile(join(directory, 'test-files.json'), 'utf8'));
      assert.equal('failedFiles' in manifest, false);
      const merged = JSON.parse(await readFile(join(directory, 'coverage-final.json'), 'utf8'));
      assert.equal(Object.keys(merged).length, calls.length);
      assert.equal('/src/dead.ts' in merged, false, 'a partial report of the dead browser is not counted');
      const junit = await readFile(join(directory, 'junit.xml'), 'utf8');
      assert.equal((junit.match(/<testsuite name=/gu) ?? []).length, calls.length);
      assert.deepEqual((await readFile(join(fixture, 'timing.jsonl'), 'utf8')).trim().split('\n'), calls.flat());
      assert.deepEqual((await readdir(directory)).sort(), ['coverage-final.json', 'junit.xml', 'test-files.json']);
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  });
}

test('runs every session after a failed one, names the failed files and never accepts the totals', async (context) => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-failed-session-'));
  const errors = [];
  context.mock.method(console, 'error', (message) => errors.push(message));
  try {
    const many = Array.from({ length: MAX_FILES_PER_COVERAGE_SESSION * COVERAGE_SHARD_TOTAL * 3 }, (_value, index) =>
      `src/many-${String(index).padStart(4, '0')}.test.ts`,
    );
    await writeCompleteFixture(fixture, many);
    const calls = [];
    let nativeRan = false;
    const status = runCoverageShard(1, many, {
      coverageDirectory: fixture,
      packageDirectory: fixture,
      runNativeScrollbarVerification: () => { nativeRan = true; return 0; },
      spawn: (_executable, files, options) => {
        const directory = options.env.WTR_COVERAGE_REPORT_DIR;
        const session = calls.push(files);
        mkdirSync(directory, { recursive: true });
        // The second session and its first half die without a report; the first session has one failing
        // file and one that never loaded, and is not repeated.
        if (session === 2 || session === 3) return { status: 3 };
        const source = `/workspace/src/session-${session}.ts`;
        writeFileSync(join(directory, 'coverage-final.json'), JSON.stringify({ [source]: fileCoverage(source) }));
        const cases = files.slice(session === 1 ? 1 : 0).map((file, index) =>
          `<testcase name="a &gt; b" file="${file}"${session === 1 && index === 0 ? '><failure message="no"/></testcase>' : '/>'}`);
        writeFileSync(join(directory, 'junit.xml'), `<testsuites><testsuite name="s">${cases.join('')}</testsuite></testsuites>`);
        return { status: session === 1 ? 1 : 0 };
      },
    });
    const shardFiles = shardTestFiles(many, 1, COVERAGE_SHARD_TOTAL);
    assert.equal(status, 1, 'the shard fails with its first failing status');
    assert.equal(calls.length, 5);
    assert.deepEqual([calls[0], calls[1], calls[4]].flat(), shardFiles, 'no file is skipped');
    assert.deepEqual([...calls[2], ...calls[3]], calls[1], 'the halves are the dead session');
    assert.equal(nativeRan, false);

    const directory = coverageShardDirectory(fixture, 1);
    const failed = [calls[0][0], calls[0][1], ...calls[2]];
    const manifest = JSON.parse(await readFile(join(directory, 'test-files.json'), 'utf8'));
    assert.deepEqual(manifest.testFiles, shardFiles);
    assert.deepEqual(manifest.failedFiles, failed);
    for (const file of failed) assert.ok(errors.at(-1).includes(file), file);
    assert.equal(errors.at(-1).includes(calls[3][0]), false);
    const merged = JSON.parse(await readFile(join(directory, 'coverage-final.json'), 'utf8'));
    assert.deepEqual(Object.keys(merged).sort(), ['/workspace/src/session-1.ts', '/workspace/src/session-4.ts', '/workspace/src/session-5.ts']);

    // The report is still written for diagnosis, and the merge command fails.
    const merge = (testFiles) => mergeCoverageReports(testFiles, {
      coverageDirectory: fixture, repositoryRoot: '/workspace', loadSsrCoverage: () => ({}),
    });
    assert.equal(await executeCoverageCommand({ mode: 'merge' }, { discover: async () => many, merge }), 1);
    assert.ok(existsSync(join(fixture, 'coverage-summary.json')));
    assert.ok(errors.at(-1).startsWith('Coverage shards 1 had failing tests'));
    await writeCompleteFixture(fixture, many);
    assert.equal(await executeCoverageCommand({ mode: 'merge' }, { discover: async () => many, merge }), 0);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

for (const invokedFirst of [true, false]) {
  test(`split-session merging preserves an unexecuted method branch with the ${invokedFirst ? 'invoked' : 'idle'} method first`, async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-session-boundary-'));
    try {
      const files = Array.from({ length: (MAX_FILES_PER_COVERAGE_SESSION + 1) * COVERAGE_SHARD_TOTAL }, (_, index) =>
        `src/boundary-${String(index).padStart(4, '0')}.test.ts`);
      const source = '/workspace/src/shared-class.ts';
      let sessions = 0;
      const status = runCoverageShard(1, files, {
        coverageDirectory: fixture,
        packageDirectory: fixture,
        runNativeScrollbarVerification: () => 0,
        spawn: (_executable, _files, options) => {
          const directory = options.env.WTR_COVERAGE_REPORT_DIR;
          const invoked = sessions++ === 0 ? invokedFirst : !invokedFirst;
          writeFileSync(join(directory, 'coverage-final.json'), JSON.stringify({
            [source]: constructorAndMethodCoverage(source, invoked),
          }));
          writeFileSync(join(directory, 'junit.xml'), '<testsuites><testsuite name="session"/></testsuites>');
          return { status: 0 };
        },
      });
      assert.equal(status, 0);
      assert.equal(sessions, 2);
      const coverage = JSON.parse(await readFile(join(coverageShardDirectory(fixture, 1), 'coverage-final.json'), 'utf8'))[source];
      const fallback = Object.entries(coverage.branchMap).find(([, branch]) => branch.loc.start.column === 30);
      assert.ok(fallback, 'the fallback branch must remain in the report');
      assert.deepEqual(coverage.b[fallback[0]], [0], 'an idle method cannot borrow constructor hits');
      assert.equal(Object.keys(coverage.branchMap).length, 4);
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  });
}

function detailedCoverage(source, hits) {
  const location = { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } };
  return {
    ...fileCoverage(source, hits),
    fnMap: { 0: { name: 'run', line: 1, decl: location, loc: location } },
    branchMap: { 0: { type: 'if', line: 1, loc: location, locations: [location, location] } },
    f: { 0: hits },
    b: { 0: [hits, 0] },
  };
}

test('declared checkout relocation preserves counters, maps and inputs, and rejects duplicate identities', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-checkout-'));
  try {
    const local = join(fixture, 'packages/lyra-ui/src');
    await mkdir(local, { recursive: true });
    const target = join(local, 'shared.ts');
    await writeFile(target, 'export {};\n');
    const sourceRepositoryRoot = '/__w/lyra-ui/lyra-ui';
    const source = `${sourceRepositoryRoot}/packages/lyra-ui/src/shared.ts`;
    const entry = detailedCoverage(source, 7);
    const original = JSON.stringify(entry);
    const options = { sourceRepositoryRoot, repositoryRoot: fixture };
    assert.deepEqual(
      relocateCoverageSources({ [source]: entry }, options),
      { [target]: { ...entry, path: target } },
    );
    assert.equal(JSON.stringify(entry), original, 'input report is untouched');
    const localEntry = { ...entry, path: target };
    assert.deepEqual(relocateCoverageSources({ [target]: localEntry }, options), { [target]: localEntry });
    assert.throws(
      () => relocateCoverageSources({ [source]: entry, [target]: localEntry }, options),
      /Duplicate mapped/u,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('declared checkout relocation rejects traversal, wrong roots, missing sources and symlink aliases', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-checkout-reject-'));
  try {
    const local = join(fixture, 'packages/lyra-ui/src');
    await mkdir(local, { recursive: true });
    await writeFile(join(local, 'shared.ts'), 'export {};\n');
    const outside = join(fixture, 'outside.ts');
    await writeFile(outside, 'export {};\n');
    symlinkSync(outside, join(local, 'escape.ts'));
    symlinkSync(join(local, 'shared.ts'), join(local, 'alias.ts'));
    const sourceRepositoryRoot = '/__w/lyra-ui/lyra-ui';
    const options = { sourceRepositoryRoot, repositoryRoot: fixture };
    for (const source of [
      '../../../../../../../__w/lyra-ui/lyra-ui/packages/lyra-ui/src/shared.ts',
      `${sourceRepositoryRoot}/packages/lyra-ui/src/../src/shared.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/./shared.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src//shared.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/shared.ts/`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/sha\\red.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/sha\0red.ts`,
      `${sourceRepositoryRoot}/packages/lyra-map/src/shared.ts`,
      '/unrelated/packages/lyra-ui/src/shared.ts',
      `${sourceRepositoryRoot}-other/packages/lyra-ui/src/shared.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui-other/src/shared.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/missing.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/escape.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src/alias.ts`,
      `${sourceRepositoryRoot}/packages/lyra-ui/src`,
    ]) {
      assert.throws(() => relocateCoverageSources({ [source]: fileCoverage(source) }, options), undefined, source);
    }
    const source = `${sourceRepositoryRoot}/packages/lyra-ui/src/shared.ts`;
    assert.throws(
      () => relocateCoverageSources({ [source]: fileCoverage(source + '.different') }, options),
      /match its map key/u,
    );
    const coverage = { [source]: fileCoverage(source) };
    for (const badRoot of ['/', '../checkout', '/__w/lyra-ui/../lyra-ui/lyra-ui', `${sourceRepositoryRoot}/`]) {
      assert.throws(
        () => relocateCoverageSources(coverage, { ...options, sourceRepositoryRoot: badRoot }),
        /canonical/u,
      );
    }
    for (const repositoryRoot of ['.', `${fixture}/`, `${fixture}/../${fixture.split('/').at(-1)}`]) {
      assert.throws(
        () => relocateCoverageSources(coverage, { ...options, repositoryRoot }),
        /canonical/u,
      );
    }
    symlinkSync(fixture, join(fixture, 'checkout-alias'));
    assert.throws(
      () => relocateCoverageSources(coverage, { ...options, repositoryRoot: join(fixture, 'checkout-alias') }),
      /canonical/u,
    );
    for (const malformed of [null, [], 'coverage']) {
      assert.throws(() => relocateCoverageSources(malformed, options), /Invalid coverage map/u);
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test('host merge rebases container sources before LCOV emission and sums shared-source counters', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'lyra-coverage-checkout-merge-'));
  try {
    const repositoryRoot = join(fixture, 'checkout');
    const coverageDirectory = join(fixture, 'coverage');
    const sourceRepositoryRoot = '/__w/lyra-ui/lyra-ui';
    const local = join(repositoryRoot, 'packages/lyra-ui/src');
    await mkdir(local, { recursive: true });
    await writeCompleteFixture(coverageDirectory);
    await writeFile(join(local, 'shared.ts'), 'export {};\n');
    const sharedSource = `${sourceRepositoryRoot}/packages/lyra-ui/src/shared.ts`;
    for (let shard = 1; shard <= COVERAGE_SHARD_TOTAL; shard += 1) {
      await writeFile(join(local, `source-${shard}.ts`), 'export {};\n');
      const source = `${sourceRepositoryRoot}/packages/lyra-ui/src/source-${shard}.ts`;
      await writeFile(
        join(coverageShardDirectory(coverageDirectory, shard), 'coverage-final.json'),
        JSON.stringify({
          [source]: fileCoverage(source, shard),
          [sharedSource]: detailedCoverage(sharedSource, shard),
        }),
      );
    }
    mergeCoverageReports(inventory, { coverageDirectory, repositoryRoot, sourceRepositoryRoot, loadSsrCoverage: () => ({}) });
    const lcov = await readFile(join(coverageDirectory, 'lcov.info'), 'utf8');
    const upload = normalizeLcov(lcov, { packageName: 'lyra-ui', repositoryRoot });
    assert.equal((upload.match(/^SF:packages\/lyra-ui\/src\/source-\d+\.ts$/gmu) ?? []).length, COVERAGE_SHARD_TOTAL);
    assert.equal((upload.match(/^SF:packages\/lyra-ui\/src\/shared\.ts$/gmu) ?? []).length, 1);
    assert.equal(
      upload.replace(/^SF:[^\r\n]+/gmu, 'SF:<source>'),
      lcov.replace(/^SF:[^\r\n]+/gmu, 'SF:<source>'),
    );
    const sharedRecord = upload.split('end_of_record').find((record) => record.includes('SF:packages/lyra-ui/src/shared.ts'));
    const hits = COVERAGE_SHARD_TOTAL * (COVERAGE_SHARD_TOTAL + 1) / 2;
    assert.ok(sharedRecord.split('\n').includes(`DA:1,${hits}`));
    assert.ok(sharedRecord.split('\n').includes(`FNDA:${hits},run`));
    assert.ok(sharedRecord.split('\n').includes(`BRDA:1,0,0,${hits}`));
    assert.ok(sharedRecord.split('\n').includes('BRDA:1,0,1,0'));
    const summary = JSON.parse(await readFile(join(coverageDirectory, 'coverage-summary.json'), 'utf8'));
    assert.equal(summary.total.statements.total, COVERAGE_SHARD_TOTAL + 1);
    assert.equal(summary.total.statements.covered, COVERAGE_SHARD_TOTAL + 1);
    assert.equal(summary.total.functions.total, 1);
    assert.equal(summary.total.functions.covered, 1);
    assert.equal(summary.total.branches.total, 2);
    assert.equal(summary.total.branches.covered, 1);
    const raw = JSON.parse(await readFile(join(coverageShardDirectory(coverageDirectory, 1), 'coverage-final.json'), 'utf8'));
    assert.deepEqual(raw[sharedSource], detailedCoverage(sharedSource, 1), 'downloaded reports are untouched');
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
