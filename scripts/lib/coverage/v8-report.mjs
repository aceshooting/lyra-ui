import assert from 'node:assert/strict';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { libCoverage, libReport, reports, v8ToIstanbul } from './libraries.mjs';
import { coverageGaps } from './node-coverage.mjs';

export { coverageGaps, libCoverage };

export const DEFAULT_COVERAGE_REPORTERS = Object.freeze([
  'json',
  'json-summary',
  'lcovonly',
  'html',
  'text',
]);

/** Sorted regular files under `directory`. */
export async function filesUnder(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name))
    .sort();
}

/**
 * The verified whole-source target gates exact line and V8 statement counts, never rounded or
 * supplied percentages.
 */
export function assertCoverageTarget(metadata, floor) {
  assert.equal(metadata.complete, true, 'Incomplete test runs cannot satisfy the coverage target');
  for (const metric of ['lines', 'statements']) {
    assert.equal(metadata.fullMetricEnumeration?.[metric], true, `Incomplete ${metric} source census`);
    const counts = metadata.total?.[metric];
    assert.ok(
      counts &&
        Number.isSafeInteger(counts.total) &&
        counts.total > 0 &&
        Number.isSafeInteger(counts.covered) &&
        counts.covered >= 0 &&
        counts.covered <= counts.total,
      `Invalid ${metric} coverage counts`,
    );
    const percentage = (counts.covered / counts.total) * 100;
    assert.ok(percentage >= floor, `${metric} coverage ${percentage.toFixed(3)}% is below ${floor}%`);
  }
}

/**
 * Enumerate every emitted runtime TypeScript module under `sourceDir`. The compiler decides which
 * modules are type-only: a module whose emitted JavaScript has no runtime statements is excluded.
 * Each included module must have a current compiled file and matching single-source map.
 */
export async function tsSourceInventory({
  root,
  buildDir,
  sourceDir = 'src',
  excludeTestFiles = false,
}) {
  const base = resolve(root);
  const sourceRoot = resolve(base, sourceDir);
  const outputRoot = resolve(base, buildDir);
  const included = [];
  const excluded = [];
  for (const source of await filesUnder(sourceRoot)) {
    if (!source.endsWith('.ts')) continue;
    const name = relative(base, source).replaceAll(sep, '/');
    const reason = source.endsWith('.d.ts')
      ? 'type declaration'
      : excludeTestFiles && source.endsWith('.test.ts')
        ? 'test'
        : null;
    if (reason) {
      excluded.push({ source: name, reason });
      continue;
    }
    const generated = resolve(outputRoot, relative(sourceRoot, source).replace(/\.ts$/u, '.js'));
    const javascript = await readFile(generated, 'utf8');
    // An unmapped or stale module must fail rather than silently shrink the denominator.
    const sourceMap = JSON.parse(await readFile(`${generated}.map`, 'utf8'));
    assert.equal(sourceMap.sources.length, 1, `Expected one original source for ${name}`);
    assert.equal(resolve(dirname(generated), sourceMap.sources[0]), source, `Source map mismatch: ${name}`);
    assert.equal(sourceMap.sourcesContent?.[0], await readFile(source, 'utf8'), `Stale source map: ${name}`);
    const runtime = javascript
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu, '')
      .replace(/\bexport\s*\{\s*\}\s*;?/gu, '')
      .trim();
    if (!runtime) {
      excluded.push({ source: name, reason: 'no emitted runtime code' });
      continue;
    }
    included.push({ source, generated, javascript });
  }
  assert.ok(included.length, 'Coverage source inventory is empty');
  return { included, excluded };
}

/**
 * Validate a captured V8 script entry against its emitted JS and source map on disk, then convert
 * its ranges to an Istanbul coverage map filtered to `eligible` original TypeScript paths.
 */
export async function convertMappedV8Entry(
  entry,
  script,
  eligible,
  { staleMessagePrefix = 'Stale captured script' } = {},
) {
  const emitted = await readFile(script, 'utf8');
  const source = entry.source ?? emitted;
  assert.equal(source, emitted, `${staleMessagePrefix}: ${script}`);
  const sourceMap = JSON.parse(await readFile(`${script}.map`, 'utf8'));
  const canonicalSource = (file) =>
    isAbsolute(file) ? resolve(file) : resolve(dirname(script), sourceMap.sourceRoot ?? '', file);
  for (const [index, file] of sourceMap.sources.entries()) {
    const original = canonicalSource(file);
    if (!eligible.has(original)) continue;
    assert.equal(
      sourceMap.sourcesContent?.[index],
      await readFile(original, 'utf8'),
      `Stale coverage source map: ${original}`,
    );
  }
  assert.ok(Array.isArray(entry.functions) && entry.functions.length, `Missing V8 functions: ${script}`);
  for (const block of entry.functions) {
    assert.equal(typeof block.functionName, 'string', `Invalid V8 function: ${script}`);
    assert.equal(typeof block.isBlockCoverage, 'boolean', `Invalid V8 block coverage: ${script}`);
    assert.ok(Array.isArray(block.ranges) && block.ranges.length, `Missing V8 ranges: ${script}`);
    for (const range of block.ranges) {
      assert.ok(Number.isSafeInteger(range.count) && range.count >= 0, `Invalid V8 count: ${script}`);
      assert.ok(
        Number.isSafeInteger(range.startOffset) &&
          Number.isSafeInteger(range.endOffset) &&
          range.startOffset >= 0 &&
          range.endOffset >= range.startOffset &&
          range.endOffset <= source.length,
        `Invalid V8 range: ${script}`,
      );
    }
  }
  const converter = v8ToIstanbul(script, 0, { source }, (file) => !eligible.has(canonicalSource(file)));
  await converter.load();
  converter.applyCoverage(entry.functions);
  return converter.toIstanbul();
}

/**
 * Combine Node (`tsc`) and Chromium (`vite`) Istanbul maps without duplicating functions/branches.
 * Both collectors count physical source lines, so their statement counters share keys and add up;
 * differing compiler column offsets would otherwise double-list functions/branches and report one
 * collector's unexecuted copy as uncovered. Functions and branches come from `unitMap`, and from
 * `browserMap` only for modules no unit test loaded.
 */
export function combineCollectors(unitMap, browserMap) {
  const combined = libCoverage.createCoverageMap({});
  const statementsOnly = (coverage) =>
    libCoverage.createFileCoverage({
      ...structuredClone(coverage.toJSON()),
      fnMap: {},
      f: {},
      branchMap: {},
      b: {},
    });
  const collectors = [unitMap, browserMap].map((collected) => ({ collected, files: new Set(collected.files()) }));
  for (const file of new Set(collectors.flatMap(({ files }) => [...files]))) {
    const sources = collectors
      .filter(({ files }) => files.has(file))
      .map(({ collected }) => collected.fileCoverageFor(file));
    const statements = sources
      .map(statementsOnly)
      .reduce((total, next) => {
        total.merge(next);
        return total;
      })
      .toJSON();
    combined.addFileCoverage(
      libCoverage.createFileCoverage({
        ...structuredClone(sources[0].toJSON()),
        statementMap: statements.statementMap,
        s: statements.s,
      }),
    );
  }
  return combined;
}

/**
 * Enroll runtime TypeScript modules no test loaded at zero statements and lines. The synthetic
 * `(empty-report)` sentinel is stripped from `fnMap`/`branchMap` so it never counts as a source
 * function or branch.
 */
export async function enrollUnloadedMapped(map, included, eligible, root) {
  const base = resolve(root);
  const loaded = new Set(map.files());
  const unloaded = [];
  for (const entry of included) {
    if (loaded.has(entry.source)) continue;
    unloaded.push(relative(base, entry.source).replaceAll(sep, '/'));
    const converter = v8ToIstanbul(entry.generated, 0, undefined, (file) => !eligible.has(resolve(file)));
    await converter.load();
    converter.applyCoverage([
      {
        functionName: '(empty-report)',
        isBlockCoverage: false,
        ranges: [{ startOffset: 0, endOffset: entry.javascript.length, count: 0 }],
      },
    ]);
    const empty = converter.toIstanbul();
    for (const coverage of Object.values(empty)) {
      coverage.fnMap = {};
      coverage.f = {};
      coverage.branchMap = {};
      coverage.b = {};
    }
    map.merge(empty);
  }
  return unloaded;
}

/** Write Istanbul reports (`json`, `json-summary`, `lcovonly`, `html`, `text`) to `directory`. */
export async function writeCoverageReports(map, directory, reporters = DEFAULT_COVERAGE_REPORTERS) {
  await mkdir(directory, { recursive: true });
  const context = libReport.createContext({ dir: directory, coverageMap: map });
  for (const reporter of reporters) reports.create(reporter).execute(context);
}
