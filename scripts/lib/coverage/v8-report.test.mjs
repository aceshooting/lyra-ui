import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertCoverageTarget,
  combineCollectors,
  convertMappedV8Entry,
  coverageGaps,
  enrollUnloadedMapped,
  libCoverage,
  tsSourceInventory,
  writeCoverageReports,
} from './v8-report.mjs';

function makeSourceMap(sourceName, sourceContent) {
  return JSON.stringify({
    version: 3,
    file: sourceName.replace(/\.ts$/u, '.js'),
    sources: [sourceName],
    sourcesContent: [sourceContent],
    names: [],
    mappings: 'AAAA;AACA',
  });
}

test('assertCoverageTarget gates exact line and statement counts and rejects incomplete runs', () => {
  const passing = {
    complete: true,
    fullMetricEnumeration: { lines: true, statements: true },
    total: { lines: { total: 10, covered: 10 }, statements: { total: 10, covered: 10 } },
  };
  assertCoverageTarget(passing, 100);
  assert.throws(() => assertCoverageTarget({ ...passing, complete: false }, 100), /Incomplete test runs/u);
  assert.throws(
    () => assertCoverageTarget({ ...passing, fullMetricEnumeration: { lines: true, statements: false } }, 100),
    /Incomplete statements/u,
  );
  assert.throws(
    () =>
      assertCoverageTarget(
        { ...passing, total: { lines: { total: 1000, covered: 999 }, statements: { total: 1000, covered: 1000 } } },
        100,
      ),
    /99\.900% is below 100%/u,
  );
});

test('combineCollectors adds statements across collectors without duplicating offset-shifted functions or branches', () => {
  const file = '/repo/src/widget.ts';
  const unitMap = libCoverage.createCoverageMap({
    [file]: {
      path: file,
      statementMap: {
        0: { start: { line: 1, column: 0 }, end: { line: 1, column: 20 } },
        1: { start: { line: 2, column: 0 }, end: { line: 2, column: 20 } },
      },
      s: { 0: 1, 1: 0 },
      fnMap: {
        0: {
          name: 'render',
          decl: { start: { line: 1, column: 7 }, end: { line: 1, column: 13 } },
          loc: { start: { line: 1, column: 7 }, end: { line: 3, column: 1 } },
        },
      },
      f: { 0: 1 },
      branchMap: {
        0: {
          type: 'branch',
          locations: [{ start: { line: 2, column: 2 }, end: { line: 2, column: 15 } }],
        },
      },
      b: { 0: [1] },
    },
  });
  // Vite shifts function/branch column offsets (e.g. without `export` prefix), which raw map.merge()
  // would treat as a distinct uncovered function/branch.
  const browserMap = libCoverage.createCoverageMap({
    [file]: {
      path: file,
      statementMap: {
        0: { start: { line: 1, column: 0 }, end: { line: 1, column: 20 } },
        1: { start: { line: 2, column: 0 }, end: { line: 2, column: 20 } },
      },
      s: { 0: 2, 1: 3 },
      fnMap: {
        0: {
          name: 'render',
          decl: { start: { line: 1, column: 0 }, end: { line: 1, column: 6 } },
          loc: { start: { line: 1, column: 0 }, end: { line: 3, column: 1 } },
        },
      },
      f: { 0: 0 },
      branchMap: {
        0: {
          type: 'branch',
          locations: [{ start: { line: 2, column: 0 }, end: { line: 2, column: 15 } }],
        },
      },
      b: { 0: [0] },
    },
    '/repo/src/browser-only.ts': {
      path: '/repo/src/browser-only.ts',
      statementMap: { 0: { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } } },
      s: { 0: 1 },
      fnMap: {
        0: {
          name: 'mount',
          decl: { start: { line: 1, column: 0 }, end: { line: 1, column: 5 } },
          loc: { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } },
        },
      },
      f: { 0: 1 },
      branchMap: {},
      b: {},
    },
  });

  const combined = combineCollectors(unitMap, browserMap);
  const widget = combined.fileCoverageFor(file).toJSON();
  assert.deepEqual(widget.s, { 0: 3, 1: 3 }, 'statement counters sum across Node and Chromium');
  assert.equal(Object.keys(widget.fnMap).length, 1, 'unit function is not duplicated by shifted browser column');
  assert.deepEqual(widget.f, { 0: 1 }, 'unit function hits are preserved');
  assert.equal(Object.keys(widget.branchMap).length, 1, 'unit branch is not duplicated by shifted browser column');
  assert.deepEqual(widget.b, { 0: [1] });

  const browserOnly = combined.fileCoverageFor('/repo/src/browser-only.ts').toJSON();
  assert.equal(browserOnly.f[0], 1, 'browser-only module keeps its Chromium functions');
});

test('tsSourceInventory, convertMappedV8Entry, enrollUnloadedMapped, and writeCoverageReports work end-to-end', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lyra-v8-report-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, '.cov-out'), { recursive: true });

  const coveredSrc = 'export const a = 1;\nexport const b = 2;\n';
  const unloadedSrc = 'export const c = 3;\n';
  const coveredJs = `${coveredSrc}//# sourceMappingURL=covered.js.map\n`;
  const unloadedJs = `${unloadedSrc}//# sourceMappingURL=unloaded.js.map\n`;
  await writeFile(join(root, 'src/covered.ts'), coveredSrc);
  await writeFile(join(root, 'src/unloaded.ts'), unloadedSrc);
  await writeFile(join(root, 'src/types.ts'), 'export type X = string;\n');
  await writeFile(join(root, 'src/ambient.d.ts'), 'export declare const z: number;\n');
  await writeFile(join(root, 'src/covered.test.ts'), 'export const t = 1;\n');

  await writeFile(join(root, '.cov-out/covered.js'), coveredJs);
  await writeFile(join(root, '.cov-out/covered.js.map'), makeSourceMap('../src/covered.ts', coveredSrc));
  await writeFile(join(root, '.cov-out/unloaded.js'), unloadedJs);
  await writeFile(join(root, '.cov-out/unloaded.js.map'), makeSourceMap('../src/unloaded.ts', unloadedSrc));
  await writeFile(join(root, '.cov-out/types.js'), 'export {};\n//# sourceMappingURL=types.js.map\n');
  await writeFile(join(root, '.cov-out/types.js.map'), makeSourceMap('../src/types.ts', 'export type X = string;\n'));

  const inventory = await tsSourceInventory({
    root,
    buildDir: '.cov-out',
    excludeTestFiles: true,
  });
  assert.deepEqual(
    inventory.included.map((item) => item.source),
    [join(root, 'src/covered.ts'), join(root, 'src/unloaded.ts')],
  );
  assert.deepEqual(inventory.excluded, [
    { source: 'src/ambient.d.ts', reason: 'type declaration' },
    { source: 'src/covered.test.ts', reason: 'test' },
    { source: 'src/types.ts', reason: 'no emitted runtime code' },
  ]);

  const eligible = new Set(inventory.included.map((item) => item.source));
  const converted = await convertMappedV8Entry(
    {
      source: coveredJs,
      functions: [
        {
          functionName: '',
          isBlockCoverage: true,
          ranges: [{ startOffset: 0, endOffset: coveredJs.length, count: 1 }],
        },
      ],
    },
    join(root, '.cov-out/covered.js'),
    eligible,
  );
  const map = libCoverage.createCoverageMap(converted);
  const unloaded = await enrollUnloadedMapped(map, inventory.included, eligible, root);
  assert.deepEqual(unloaded, ['src/unloaded.ts']);
  assert.deepEqual(map.files().sort(), [...eligible].sort());

  const gaps = coverageGaps(map, root);
  assert.deepEqual(gaps['src/covered.ts'].uncoveredLines, []);
  assert.deepEqual(gaps['src/unloaded.ts'].uncoveredLines, ['1']);
  assert.deepEqual(gaps['src/unloaded.ts'].uncoveredFunctions, [], 'empty-report sentinel is stripped');

  await writeCoverageReports(map, join(root, 'coverage'), ['json-summary']);
  await assert.rejects(
    convertMappedV8Entry(
      { source: 'stale', functions: [] },
      join(root, '.cov-out/covered.js'),
      eligible,
    ),
    /Stale captured script/u,
  );
});
