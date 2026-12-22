import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectPackageNodeTests, runPackageNodeTests } from '../../../scripts/lib/companion/package-scripts.mjs';
import { packageDirectory, runCommand } from './build.mjs';

/** Browser-backed host scenarios have their own explicit test:saved-dashboard invocation. */
export function collectNodeTests(directory = packageDirectory) {
  return collectPackageNodeTests(directory, { excludeTestDirs: ['host'] });
}

/** Removed source tests cannot survive in the compiled test inventory. */
export function runNodeTests(directory = packageDirectory, run = runCommand) {
  runPackageNodeTests(directory, { run, excludeTestDirs: ['host'] });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) runNodeTests();
