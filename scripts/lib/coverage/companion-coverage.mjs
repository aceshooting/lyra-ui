import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redirectOptions, writeInstrumentedScope } from './instrumented-build.mjs';
import { mergeV8Captures } from './merged-v8.mjs';
import { convertScript, enrollUnloaded, sourceInventory } from './node-coverage.mjs';
import {
  DEFAULT_COVERAGE_REPORTERS, convertMappedV8Entry, coverageGaps, enrollUnloadedMapped, filesUnder, libCoverage,
  tsSourceInventory, writeCoverageReports,
} from './v8-report.mjs';

/** The instrumented build: where the package's `test` script compiles to, so its tests run unchanged. */
const BUILD = '.test-output/src';

/** Lines Codecov counts as covered: executed, with every branch that starts on them taken. */
export function fullyCoveredLines(map) {
  let total = 0;
  let covered = 0;
  for (const file of map.files()) {
    const coverage = map.fileCoverageFor(file);
    const partial = new Set(Object.entries(coverage.data.b)
      .filter(([, counts]) => counts.includes(0)).map(([id]) => coverage.data.branchMap[id].loc.start.line));
    for (const [line, count] of Object.entries(coverage.getLineCoverage())) {
      total += 1;
      if (count > 0 && !partial.has(Number(line))) covered += 1;
    }
  }
  return { total, covered, pct: covered / total * 100 };
}

/** All captures of every script under the package, by file, from the dumps of Node and of the browser. */
async function readCaptures(directories, root) {
  const captures = new Map();
  for (const directory of directories) {
    const dumps = (await filesUnder(directory)).filter((file) => file.endsWith('.json'));
    assert.ok(dumps.length, `Missing V8 coverage: ${relative(root, directory)}`);
    for (const dump of dumps) {
      const { result } = JSON.parse(await readFile(dump, 'utf8'));
      assert.ok(Array.isArray(result), `Invalid V8 coverage: ${relative(root, dump)}`);
      for (const { url, functions } of result) {
        if (!url.startsWith('file:')) continue;
        const script = fileURLToPath(url);
        if (!script.startsWith(`${root}${sep}`)) continue;
        const runs = captures.get(script);
        if (runs) runs.push(functions);
        else captures.set(script, [functions]);
      }
    }
  }
  return captures;
}

/**
 * Merges the Node and Chromium captures onto the original source: every runtime TypeScript module
 * under `src/` and the shipped programs named by `programs` (a `sourceInventory` census). A module
 * nothing loaded counts at zero.
 */
export async function reportCompanionCoverage({ root, programs, floor, statuses, reporters = DEFAULT_COVERAGE_REPORTERS }) {
  root = resolve(root);
  const output = resolve(root, 'coverage');
  const modules = await tsSourceInventory({ root, buildDir: BUILD, excludeTestFiles: true });
  const scripts = await sourceInventory({ root, ...programs });
  const eligible = new Set(modules.included.map(({ source }) => source));
  const captures = await readCaptures([resolve(output, 'node-v8'), resolve(output, 'browser-v8')], root);
  const map = libCoverage.createCoverageMap({});
  for (const { generated, javascript } of modules.included) {
    const runs = captures.get(generated);
    if (runs) map.merge(await convertMappedV8Entry({ functions: mergeV8Captures(runs, javascript) }, generated, eligible));
  }
  for (const { source, text } of scripts.included) {
    const runs = captures.get(source);
    if (runs) map.merge(await convertScript({ functions: mergeV8Captures(runs, text) }, source, text));
  }
  const unloaded = [
    ...await enrollUnloadedMapped(map, modules.included, eligible, root),
    ...await enrollUnloaded(map, scripts.included.filter(({ source }) => !map.files().includes(source))),
  ];
  const included = [...eligible, ...scripts.included.map(({ source }) => source)].sort();
  assert.deepEqual(map.files().sort(), included, 'Coverage omits or adds source modules');
  await writeCoverageReports(map, output, reporters);
  const metadata = {
    generatedAt: new Date().toISOString(),
    complete: Object.values(statuses).every((status) => status === 0), statuses,
    coverageFloor: floor,
    method: 'Node and Chromium native V8 coverage of one instrumented build, merged over its raw ranges and remapped to the original source with v8-to-istanbul. Statements are V8 line counters; branches and functions are V8 observed ranges, not Istanbul AST instrumentation.',
    missingModuleNote: 'Unloaded modules contribute zero statements and lines. V8 cannot enumerate their function or branch ranges before execution.',
    included: included.map((file) => relative(root, file).split(sep).join('/')),
    excluded: [...modules.excluded, ...scripts.excluded], unloaded,
    fullyCoveredLines: fullyCoveredLines(map),
    total: map.getCoverageSummary().toJSON(),
  };
  await writeFile(resolve(output, 'coverage-metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  await writeFile(resolve(output, 'coverage-gaps.json'), `${JSON.stringify(coverageGaps(map, root), null, 2)}\n`);
  return metadata;
}

function runCommand(command, args, options) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  return result.signal ? 1 : result.status;
}

/**
 * Runs a companion's complete Node suite, its Node-driven browser suites (`hostTests`) and its
 * Chromium suite over one instrumented build, writes the merged report and returns the exit code.
 * The floor gates the lines Codecov counts as covered.
 */
export async function runCompanionCoverage({ root, label, floor, nodeTests, hostTests = [], programs, run = runCommand, report = reportCompanionCoverage }) {
  root = resolve(root);
  const output = resolve(root, 'coverage');
  const build = resolve(root, BUILD);
  const scratch = resolve(output, 'tmp');
  await rm(output, { recursive: true, force: true });
  await rm(resolve(root, '.test-output'), { recursive: true, force: true });
  // Scratch files stay inside the package: the system temporary directory may be memory backed.
  await mkdir(scratch, { recursive: true });
  const { NODE_TEST_CONTEXT: _, WTR_COVERAGE: __, ...inherited } = process.env;
  const base = { ...inherited, TMPDIR: scratch, WTR_BROWSER: 'chromium' };
  for (const args of [
    ['run', 'build'],
    ['exec', 'tsc', '-p', 'tsconfig.test.json', '--sourceMap', '--inlineSources', '--importHelpers'],
  ]) {
    const status = run('pnpm', args, { cwd: root, env: base });
    if (status !== 0) return status;
  }
  await writeInstrumentedScope(root, build);
  const measured = { ...base, NODE_V8_COVERAGE: resolve(output, 'node-v8'), NODE_OPTIONS: redirectOptions(root, build) };
  const suite = (files) => files.length ? run(process.execPath, ['--test', ...files], { cwd: root, env: measured }) : 0;
  const statuses = {
    node: suite(nodeTests()),
    host: suite(hostTests),
    browser: run('pnpm', ['exec', 'web-test-runner', '--config', 'web-test-runner.config.mjs'], {
      cwd: root, env: { ...base, LYRA_COMPANION_COVERAGE: '1' },
    }),
  };
  const metadata = await report({ root, programs, floor, statuses });
  await rm(scratch, { recursive: true, force: true });
  const { fullyCoveredLines: full, total } = metadata;
  console.log(`${label} coverage: ${full.pct.toFixed(3)}% of lines fully covered (${full.covered}/${full.total}), `
    + `lines ${total.lines.pct}%, functions ${total.functions.pct}%, branches ${total.branches.pct}%. HTML report: coverage/index.html`);
  if (!metadata.complete) {
    console.error(`${label}: a suite failed, so this coverage is diagnostic only (${JSON.stringify(statuses)})`);
    return 1;
  }
  if (full.pct >= floor) return 0;
  console.error(`${label}: ${full.pct.toFixed(3)}% of lines fully covered is below ${floor}%`);
  return 1;
}
