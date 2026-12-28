import { isMainModule } from './is-main-module.mjs';

import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCosts } from './ci-costs.mjs';

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NATIVE_SCROLLBAR_TEST_SUFFIX = '.native-scrollbar.test.ts';
export const NATIVE_SCROLLBAR_TEST_FILE =
  'src/components/data/data-grid/data-grid.native-scrollbar.test.ts';
const NATIVE_SCROLLBAR_OWNER_FILE = 'src/components/data/data-grid/data-grid.test.ts';

// Measured per-file seconds (scripts/fixtures/test-file-costs.json) balance shards by time.
const { costs: TEST_FILE_COSTS, fallback: UNMEASURED_TEST_FILE_COST } = readCosts('tests');
const testFileCost = (file) => TEST_FILE_COSTS.get(file) ?? UNMEASURED_TEST_FILE_COST;

function comparePaths(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function toPosixPath(value) {
  return value.split(sep).join('/');
}

async function collectTestFiles(directory, root, files) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => comparePaths(left.name, right.name));

  for (const entry of entries) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await collectTestFiles(absolutePath, root, files);
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith(NATIVE_SCROLLBAR_TEST_SUFFIX)
    ) {
      files.push(toPosixPath(relative(root, absolutePath)));
    }
  }
}

function parseTestFileList(environment) {
  const source = environment.WTR_TEST_FILES;
  if (!source) {
    return null;
  }
  const normalized = String(source).trim();
  if (!normalized) {
    return null;
  }
  try {
    const parsed = JSON.parse(normalized);
    if (Array.isArray(parsed)) {
      return parsed.map((entry) => String(entry).trim()).filter(Boolean);
    }
  } catch {
    // Fallback to whitespace-delimited test file paths.
  }
  return normalized.split(/\s+/).filter(Boolean);
}

async function collectPlatformTestFiles(root = packageDirectory) {
  const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const platformScript = packageJson?.scripts?.['test:platform'];
  if (typeof platformScript !== 'string') {
    throw new Error('No test:platform script found in package.json');
  }
  const normalized = platformScript.trim().replace(/^\s*wtr\s+/, '').trim();
  if (!normalized) {
    return [];
  }
  return normalized.split(/\s+/).filter(Boolean);
}

async function collectTestFilesForShard(root = packageDirectory, environment = process.env) {
  const explicit = parseTestFileList(environment);
  if (explicit) {
    return explicit;
  }

  const suite = String(environment.WTR_TEST_SUITE ?? '').trim().toLowerCase();
  if (suite === 'platform') {
    return collectPlatformTestFiles(root);
  }

  return discoverTestFiles(root);
}

/** Returns every TypeScript test below src/ in deterministic lexical order. */
export async function discoverTestFiles(root = packageDirectory) {
  const files = [];
  await collectTestFiles(resolve(root, 'src'), root, files);
  return files.sort(comparePaths);
}

function positiveInteger(value, name) {
  const normalized = String(value ?? '');
  if (!/^[1-9]\d*$/.test(normalized)) {
    throw new Error(`${name} must be a positive integer; received ${JSON.stringify(value)}.`);
  }
  const integer = Number(normalized);
  if (!Number.isSafeInteger(integer)) {
    throw new Error(`${name} must be a safe positive integer; received ${JSON.stringify(value)}.`);
  }
  return integer;
}

export function readShardConfiguration(environment = process.env) {
  const shardIndex = positiveInteger(environment.WTR_SHARD_INDEX, 'WTR_SHARD_INDEX');
  const shardTotal = positiveInteger(environment.WTR_SHARD_TOTAL, 'WTR_SHARD_TOTAL');
  if (shardIndex > shardTotal) {
    throw new Error(`WTR_SHARD_INDEX (${shardIndex}) cannot exceed WTR_SHARD_TOTAL (${shardTotal}).`);
  }
  return { shardIndex, shardTotal };
}

/** Assigns test paths deterministically: longest measured file first, onto the least-loaded shard. */
export function shardTestFiles(testFiles, shardIndex, shardTotal) {
  const index = positiveInteger(shardIndex, 'shardIndex');
  const total = positiveInteger(shardTotal, 'shardTotal');
  if (index > total) {
    throw new Error(`shardIndex (${index}) cannot exceed shardTotal (${total}).`);
  }

  const shards = Array.from({ length: total }, () => []);
  const costs = Array.from({ length: total }, () => 0);
  const ordered = [...testFiles].sort((left, right) => {
    const costDifference = testFileCost(right) - testFileCost(left);
    return costDifference || comparePaths(left, right);
  });

  for (const file of ordered) {
    let target = 0;
    for (let candidate = 1; candidate < total; candidate += 1) {
      if (costs[candidate] < costs[target]) target = candidate;
    }
    shards[target].push(file);
    costs[target] += testFileCost(file);
  }

  return shards[index - 1].sort(comparePaths);
}

export function shouldRunNativeScrollbarVerification(testFiles) {
  return testFiles.includes(NATIVE_SCROLLBAR_OWNER_FILE);
}

function headedBrowserCommand(executable, args, { sessionBus = false } = {}) {
  return {
    command: 'xvfb-run',
    args: ['-a', ...(sessionBus ? ['dbus-run-session', '--'] : []), executable, ...args],
  };
}

export function nativeScrollbarVerificationCommand(
  browser,
  { executable = process.platform === 'win32' ? 'wtr.cmd' : 'wtr' } = {},
) {
  const product = String(browser ?? 'chromium').toLowerCase();
  if (product === 'webkit' || product === 'safari') {
    return headedBrowserCommand(executable, [NATIVE_SCROLLBAR_TEST_FILE], { sessionBus: true });
  }
  if (product === 'firefox') {
    return headedBrowserCommand(executable, [NATIVE_SCROLLBAR_TEST_FILE]);
  }
  return { command: executable, args: [NATIVE_SCROLLBAR_TEST_FILE] };
}

export function runNativeScrollbarVerification(
  testFiles,
  {
    browser = process.env.WTR_BROWSER ?? 'chromium',
    environment = process.env,
    packageDirectory: directory = packageDirectory,
    spawn = spawnSync,
  } = {},
) {
  if (!shouldRunNativeScrollbarVerification(testFiles)) return 0;

  const executable = resolve(
    directory,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'wtr.cmd' : 'wtr',
  );
  const { command, args } = nativeScrollbarVerificationCommand(browser, { executable });
  const nativeEnvironment = {
    ...environment,
    WTR_NATIVE_SCROLLBAR: '1',
  };
  delete nativeEnvironment.WTR_COVERAGE;
  delete nativeEnvironment.WTR_COVERAGE_REPORT_DIR;
  // Its row would shift the session boundaries that the timing costs are split at.
  delete nativeEnvironment.WTR_TIMING_REPORT;

  console.log(`Native scrollbar verification: ${NATIVE_SCROLLBAR_TEST_FILE}`);
  const result = spawn(command, args, {
    cwd: directory,
    env: nativeEnvironment,
    stdio: 'inherit',
  });
  if (result.error) {
    if (command === 'xvfb-run' && result.error.code === 'ENOENT') {
      throw new Error(`Native ${String(browser).toLowerCase()} scrollbar verification requires xvfb-run.`);
    }
    throw result.error;
  }
  if (result.signal) {
    throw new Error(`Native scrollbar verification was terminated by signal ${result.signal}.`);
  }
  return result.status ?? 1;
}

export function runShard(
  testFiles,
  { shardIndex, shardTotal },
  environment = process.env,
  {
    spawn = spawnSync,
    platform = process.platform,
    runNativeScrollbarVerification: runNative = runNativeScrollbarVerification,
  } = {},
) {
  const selectedFiles = shardTestFiles(testFiles, shardIndex, shardTotal);
  if (testFiles.length === 0) {
    throw new Error('No test files were discovered.');
  }
  if (selectedFiles.length === 0) {
    throw new Error(
      `Test shard ${shardIndex}/${shardTotal} is empty for ${testFiles.length} test files.`,
    );
  }

  console.log(
    `Test shard ${shardIndex}/${shardTotal}: ` +
      `${selectedFiles.length} of ${testFiles.length} sorted test files.`,
  );
  for (const file of selectedFiles) console.log(`  ${file}`);

  const executable = platform === 'win32' ? 'wtr.cmd' : 'wtr';
  // Linux Firefox needs a headed display for software WebGL2, including native map peers. That
  // display is what provides WebGL2, so the run also requires it: a missing context fails the
  // WebGL2-dependent cases (test/webgl2.ts) instead of letting them skip.
  const platformSuite = String(environment.WTR_TEST_SUITE ?? '').trim().toLowerCase() === 'platform';
  const headedFirefox = platform === 'linux' && !platformSuite &&
    String(environment.WTR_BROWSER ?? 'chromium').toLowerCase() === 'firefox';
  const { command, args } = headedFirefox
    ? headedBrowserCommand(executable, selectedFiles)
    : { command: executable, args: selectedFiles };
  const result = spawn(command, args, {
    cwd: packageDirectory,
    env: headedFirefox
      ? { ...environment, WTR_HEADED: '1', WTR_REQUIRE_WEBGL2: environment.WTR_REQUIRE_WEBGL2 ?? '1' }
      : environment,
    stdio: 'inherit',
  });
  if (result.error) {
    if (headedFirefox && result.error.code === 'ENOENT') {
      throw new Error('Firefox full-engine tests require xvfb-run on Linux.');
    }
    throw result.error;
  }
  if (result.signal) {
    throw new Error(`Web Test Runner was terminated by signal ${result.signal}.`);
  }
  const status = result.status ?? 1;
  if (status !== 0) return status;
  return runNative(selectedFiles, {
    browser: environment.WTR_BROWSER,
    environment,
    packageDirectory,
    spawn,
  });
}

async function main() {
  const configuration = readShardConfiguration();
  const testFiles = await collectTestFilesForShard();
  process.exitCode = runShard(testFiles, configuration);
}

if (isMainModule(import.meta.url)) {
  await main();
}
