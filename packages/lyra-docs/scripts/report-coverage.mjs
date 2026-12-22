import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enrollUnloaded, measureNodeCoverage, sourceInventory as scriptInventory } from '../../../scripts/lib/coverage/node-coverage.mjs';
import {
  assertCoverageTarget as assertSharedCoverageTarget,
  convertMappedV8Entry,
  coverageGaps,
  enrollUnloadedMapped,
  libCoverage,
  tsSourceInventory,
  writeCoverageReports,
} from '../../../scripts/lib/coverage/v8-report.mjs';
import { filesUnder } from './lib/static-files.mjs';

export const DOCX_LINE_COVERAGE_FLOOR = 100;
export const DOCX_TOOLING_COVERAGE_FLOOR = 100;

/** The verified whole-source target gates lines and their native V8 statement counters. */
export function assertCoverageTarget(metadata, floor = DOCX_LINE_COVERAGE_FLOOR) {
  assertSharedCoverageTarget(metadata, floor);
}

/** The original Node tooling has its own, lower floor over the same exact line and statement counters. */
export function assertToolingTarget(metadata) {
  assert.ok(metadata.tooling, 'Tooling coverage was not measured');
  assertCoverageTarget({ complete: metadata.complete, ...metadata.tooling }, DOCX_TOOLING_COVERAGE_FLOOR);
}

/** Count every emitted runtime module; the compiler decides which source is type-only. */
export async function sourceInventory(root) {
  return tsSourceInventory({
    root,
    buildDir: '.coverage-output/src',
    excludeTestFiles: true,
  });
}

async function convert(entry, script, eligible) {
  return convertMappedV8Entry(entry, script, eligible, {
    staleMessagePrefix: 'Stale captured browser script',
  });
}

/**
 * Measure the package's original Node tooling (plain JavaScript, no source maps) from the same V8 dumps
 * the TypeScript sources are measured from. `tooling` is a `sourceInventory` census of `scripts/`.
 */
async function measureScripts({ root, directory, tooling }) {
  const inventory = await scriptInventory({ root, ...tooling });
  const { map, modules, stagedRuns } = await measureNodeCoverage({ directory, included: inventory.included });
  assert.ok(modules > 0, 'Node coverage did not measure any tooling modules');
  const unloaded = await enrollUnloaded(map, inventory.included);
  return {
    map,
    metadata: {
      modules, stagedRuns, included: inventory.included.map(entry => relative(root, entry.source).replaceAll(sep, '/')),
      excluded: inventory.excluded, unloaded,
      fullMetricEnumeration: { statements: true, lines: true, branches: unloaded.length === 0, functions: unloaded.length === 0 },
      total: map.getCoverageSummary().toJSON(),
    },
  };
}

/**
 * Merge native Node and Chromium ranges onto original TypeScript, including untouched files. With
 * `tooling`, the original Node scripts are measured too and appear in the written reports, but
 * `total` (what the coverage target gates) stays the TypeScript runtime alone; the tooling and the
 * whole package are reported separately as `tooling` and `combined`.
 */
export async function reportCoverage({ root, unitStatus = 0, browserStatus = 0, tooling = null }) {
  root = resolve(root);
  const output = resolve(root, 'coverage');
  const inventory = await sourceInventory(root);
  const eligible = new Set(inventory.included.map(entry => entry.source));
  const map = libCoverage.createCoverageMap({});
  const nodeFiles = (await filesUnder(resolve(output, 'node-v8'))).filter(file => file.endsWith('.json'));
  assert.ok(nodeFiles.length, 'Missing Node V8 coverage');
  let nodeModules = 0;
  let browserModules = 0;
  const generatedBrowserHelpers = [];
  const generatedBrowserFacades = [];
  for (const file of nodeFiles) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    assert.ok(Array.isArray(data.result), `Invalid Node coverage: ${file}`);
    for (const entry of data.result) {
      if (!entry.url.startsWith('file:')) continue;
      const script = fileURLToPath(entry.url);
      if (!script.startsWith(`${resolve(root, '.coverage-output/src')}${sep}`) || !script.endsWith('.js')) continue;
      const original = resolve(root, 'src', relative(resolve(root, '.coverage-output/src'), script).replace(/\.js$/u, '.ts'));
      if (!eligible.has(original)) continue;
      map.merge(await convert(entry, script, eligible));
      nodeModules++;
    }
  }
  assert.ok(nodeModules, 'Node coverage did not measure any companion modules');
  const browserEntries = JSON.parse(await readFile(resolve(output, 'browser-v8.json'), 'utf8'));
  assert.ok(Array.isArray(browserEntries) && browserEntries.length, 'Missing Chromium V8 coverage');
  for (const entry of browserEntries) {
    if (!entry.url.startsWith('http:')) continue;
    const pathname = decodeURIComponent(new URL(entry.url).pathname);
    const script = resolve(root, '.browser-output', `.${pathname}`);
    assert.ok(script.startsWith(`${resolve(root, '.browser-output')}${sep}`), 'Browser script escapes test output');
    if (!script.endsWith('.js')) continue;
    // Vite emits its preload and bundler runtime helpers without original-source maps.
    if (/[/\\](?:preload-helper|rolldown-runtime)-[\w-]+\.js$/u.test(script)) {
      generatedBrowserHelpers.push(pathname);
      continue;
    }
    try { await readFile(`${script}.map`, 'utf8'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const source = await readFile(script, 'utf8');
      // The bundler also emits import/export-only facades for shared dynamic entries.
      const remainder = source
        .replace(/\bimport\s*\{[^{}]*\}\s*from\s*(['"])\.\/[^'"\n]+\1\s*;?/gu, '')
        .replace(/\bexport\s*\{[^{}]*\}\s*(?:from\s*(['"])\.\/[^'"\n]+\1\s*)?;?/gu, '').trim();
      assert.equal(remainder, '', `Executable browser chunk lacks source map: ${script}`);
      assert.ok(source.includes('export'), `Unmapped browser chunk is not an export facade: ${script}`);
      generatedBrowserFacades.push(pathname);
      continue;
    }
    const converted = await convert(entry, script, eligible);
    if (!Object.keys(converted).length) continue;
    map.merge(converted);
    browserModules++;
  }
  assert.ok(browserModules, 'Chromium coverage did not measure any companion modules');
  const unloaded = await enrollUnloadedMapped(map, inventory.included, eligible, root);
  assert.deepEqual(map.files().sort(), [...eligible].sort(), 'Coverage omits or adds source modules');
  const sourceTotal = map.getCoverageSummary().toJSON();
  const scripts = tooling ? await measureScripts({ root, directory: resolve(output, 'node-v8'), tooling }) : null;
  if (scripts) map.merge(scripts.map);
  await writeCoverageReports(map, output);
  const metadata = {
    generatedAt: new Date().toISOString(), complete: unitStatus === 0 && browserStatus === 0,
    lineCoverageFloor: DOCX_LINE_COVERAGE_FLOOR,
    unitStatus, browserStatus, nodeModules, browserModules, generatedBrowserHelpers, generatedBrowserFacades,
    method: 'Node + Chromium native V8 coverage remapped to original TypeScript with v8-to-istanbul. Statements are V8 line counters; branches and functions are V8 observed ranges, not Istanbul AST instrumentation.',
    missingModuleNote: 'Unloaded runtime modules contribute zero statements and lines. V8 cannot enumerate their function or branch ranges before execution.',
    included: inventory.included.map(entry => relative(root, entry.source).replaceAll(sep, '/')),
    excluded: inventory.excluded, unloaded,
    fullMetricEnumeration: { statements: true, lines: true, branches: unloaded.length === 0, functions: unloaded.length === 0 },
    total: sourceTotal,
    ...scripts ? { tooling: scripts.metadata, combined: map.getCoverageSummary().toJSON() } : {},
  };
  if (unloaded.length) console.error(`Coverage includes ${unloaded.length} unloaded runtime module(s) at zero lines. Function and branch percentages describe loaded modules only; consult coverage-metadata.json.`);
  await writeFile(resolve(output, 'coverage-metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  await writeFile(resolve(output, 'coverage-gaps.json'), `${JSON.stringify(coverageGaps(map, root), null, 2)}\n`);
  return metadata;
}
