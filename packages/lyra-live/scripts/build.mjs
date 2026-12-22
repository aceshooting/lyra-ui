import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { buildTsPackage, runCommand } from '../../../scripts/lib/companion/package-scripts.mjs';

export { runCommand };
export const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Remove only this package's emitted output, then compile every module present under src/.
 * Subpaths listed in package.json exports whose source does not exist yet are simply not emitted.
 */
export function buildPackage(directory = packageDirectory, { run = runCommand } = {}) {
  buildTsPackage(directory, { run, transform: transformSync });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) buildPackage();
