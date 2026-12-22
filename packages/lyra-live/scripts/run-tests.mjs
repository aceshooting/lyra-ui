import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectPackageNodeTests, runPackageNodeTests } from '../../../scripts/lib/companion/package-scripts.mjs';
import { packageDirectory, runCommand } from './build.mjs';

/** Browser suites under test/browser run through web-test-runner (test:browser), not node --test. */
export function collectNodeTests(directory = packageDirectory) {
  return collectPackageNodeTests(directory, { excludeTestDirs: ['browser'] });
}

/** Removed source tests cannot survive in the compiled test inventory. */
export function runNodeTests(directory = packageDirectory, run = runCommand) {
  runPackageNodeTests(directory, { run, excludeTestDirs: ['browser'] });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) runNodeTests();
