import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_COVERAGE_REPORTERS as REPORTERS,
  assertCoverageTarget as assertSharedCoverageTarget,
  combineCollectors,
  convertMappedV8Entry,
  coverageGaps,
  enrollUnloadedMapped,
  filesUnder,
  libCoverage,
  tsSourceInventory,
  writeCoverageReports,
} from '../../../scripts/lib/coverage/v8-report.mjs';

/** Line and statement floor for a complete run: the Node unit tests, plus the Chromium suite unless it was left out. */
export const LYRA_3D_COVERAGE_FLOOR = 100;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The verified whole-source target gates lines and their V8 statement counters. */
export function assertCoverageTarget(metadata) {
  assertSharedCoverageTarget(metadata, LYRA_3D_COVERAGE_FLOOR);
}

/**
 * Every runtime module of the package source. The compiler decides which modules are type-only:
 * a module whose emitted JavaScript has no runtime statement cannot be measured and is listed as
 * excluded. Each included module must have a current compilation with source maps.
 */
export async function sourceInventory(base) {
  return tsSourceInventory({ root: base, buildDir: 'coverage/build/dist' });
}

async function convert(entry, script, eligible) {
  return convertMappedV8Entry(entry, script, eligible);
}

/**
 * Merges native Node V8 ranges, and Chromium ranges when the browser pass ran, onto the original
 * TypeScript, enrolling modules no test loaded at zero so the denominator is the whole source.
 */
export async function reportCoverage({ base = root, unitStatus = 0, browserStatus, reporters = REPORTERS } = {}) {
  base = resolve(base);
  const output = resolve(base, 'coverage');
  const inventory = await sourceInventory(base);
  const eligible = new Set(inventory.included.map((entry) => entry.source));
  const unitMap = libCoverage.createCoverageMap({});
  const browserMap = libCoverage.createCoverageMap({});

  const nodeBuild = resolve(base, 'coverage/build/dist');
  const nodeFiles = (await filesUnder(resolve(output, 'node-v8'))).filter((file) => file.endsWith('.json'));
  assert.ok(nodeFiles.length, 'Missing Node V8 coverage');
  let nodeModules = 0;
  for (const file of nodeFiles) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    assert.ok(Array.isArray(data.result), `Invalid Node coverage: ${file}`);
    for (const entry of data.result) {
      if (!entry.url.startsWith('file:')) continue;
      const script = fileURLToPath(entry.url);
      if (!script.startsWith(`${nodeBuild}${sep}`) || !script.endsWith('.js')) continue;
      const original = resolve(base, 'src', relative(nodeBuild, script).replace(/\.js$/u, '.ts'));
      if (!eligible.has(original)) continue;
      unitMap.merge(await convert(entry, script, eligible));
      nodeModules += 1;
    }
  }
  assert.ok(nodeModules, 'Node coverage did not measure any engine modules');

  let browserModules = 0;
  const browserPages = [];
  if (browserStatus !== undefined) {
    const directory = resolve(output, 'browser-v8');
    const pages = (await filesUnder(directory)).filter((file) => file.endsWith('.json'));
    assert.ok(pages.length, 'Missing Chromium V8 coverage');
    const assets = resolve(base, 'coverage/browser-scratch/out');
    for (const file of pages) {
      const entries = JSON.parse(await readFile(file, 'utf8'));
      assert.ok(Array.isArray(entries), `Invalid Chromium coverage: ${file}`);
      browserPages.push(relative(output, file).replaceAll(sep, '/'));
      for (const entry of entries) {
        if (!entry.url.startsWith('http:')) continue;
        const pathname = decodeURIComponent(new URL(entry.url).pathname);
        const script = resolve(assets, `.${pathname}`);
        assert.ok(script.startsWith(`${assets}${sep}`), 'Browser script escapes test output');
        if (!script.endsWith('.js')) continue;
        const converted = await convert(entry, script, eligible);
        if (!Object.keys(converted).length) continue;
        browserMap.merge(converted);
        browserModules += 1;
      }
    }
    assert.ok(browserModules, 'Chromium coverage did not measure any engine modules');
  }

  const map = combineCollectors(unitMap, browserMap);
  const unloaded = await enrollUnloadedMapped(map, inventory.included, eligible, base);
  assert.deepEqual(map.files().sort(), [...eligible].sort(), 'Coverage omits or adds source modules');

  await writeCoverageReports(map, output, reporters);
  const metadata = {
    generatedAt: new Date().toISOString(),
    // Complete means every pass this run included succeeded; a unit-only run states that in browserStatus.
    complete: unitStatus === 0 && (browserStatus === undefined || browserStatus === 0),
    coverageFloor: LYRA_3D_COVERAGE_FLOOR,
    unitStatus, browserStatus: browserStatus ?? null, nodeModules, browserModules,
    browserPages: browserPages.length,
    method: 'Node and Chromium native V8 coverage remapped to the original TypeScript with v8-to-istanbul. Statements are V8 line counters, summed across both collectors; branches and functions are V8 observed ranges, not Istanbul AST instrumentation, and come from the Node unit run (Chromium supplies a module only when no unit test loads it).',
    missingModuleNote: 'Unloaded runtime modules contribute zero statements and lines. V8 cannot enumerate their function or branch ranges before execution.',
    included: inventory.included.map((entry) => relative(base, entry.source).replaceAll(sep, '/')),
    excluded: inventory.excluded, unloaded,
    fullMetricEnumeration: { statements: true, lines: true, branches: unloaded.length === 0, functions: unloaded.length === 0 },
    total: map.getCoverageSummary().toJSON(),
    // The collectors alone, so a gate or a reader can tell what the unit tests prove by themselves.
    collectors: { unit: unitMap.getCoverageSummary().toJSON(), browser: browserMap.getCoverageSummary().toJSON() },
  };
  if (unloaded.length) console.error(`Coverage includes ${unloaded.length} unloaded runtime module(s) at zero lines. Function and branch percentages describe loaded modules only; consult coverage-metadata.json.`);
  await writeFile(resolve(output, 'coverage-metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  await writeFile(resolve(output, 'coverage-gaps.json'), `${JSON.stringify(coverageGaps(map, base), null, 2)}\n`);
  return metadata;
}
