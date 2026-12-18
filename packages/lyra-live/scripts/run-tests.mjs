import { existsSync, readdirSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageDirectory, runCommand } from './build.mjs';

function collect(directory, suffix, excluded = new Set()) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (excluded.has(path)) return [];
    return entry.isDirectory() ? collect(path, suffix, excluded) : path.endsWith(suffix) ? [path] : [];
  });
}

/** Browser suites under test/browser run through web-test-runner (test:browser), not node --test. */
export function collectNodeTests(directory = packageDirectory) {
  const files = [
    ...collect(join(directory, '.test-output/src'), '.test.js'),
    ...collect(join(directory, 'test'), '.test.mjs', new Set([join(directory, 'test/browser')])),
    ...collect(join(directory, 'scripts'), '.test.mjs'),
  ].sort();
  if (!files.length) throw new Error('No Node tests were discovered.');
  return files;
}

/** Removed source tests cannot survive in the compiled test inventory. */
export function runNodeTests(directory = packageDirectory, run = runCommand) {
  rmSync(join(directory, '.test-output'), { recursive: true, force: true });
  run(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['exec', 'tsc', '-p', 'tsconfig.test.json'], directory);
  run(process.execPath, ['--test', ...collectNodeTests(directory)], directory);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) runNodeTests();
