import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { buildTsPackage, runCommand } from '../../../scripts/lib/companion/package-scripts.mjs';
import { compactBuildCss } from '../../lyra-ui/scripts/compact-build-css.mjs';
import { compactBuildDeclarations } from '../../lyra-ui/scripts/compact-build-declarations.mjs';
import { compactBuildJavaScript, pruneEmptyBuildJavaScript } from '../../lyra-ui/scripts/compact-build-js.mjs';
import { pruneUnreachableBuildDeclarations } from '../../lyra-ui/scripts/prune-build-declarations.mjs';
import { stripCssComments } from '../../lyra-ui/scripts/strip-css-comments.mjs';

export { runCommand };
export const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Compile the package, then compact the published copy using the UI build's passes. */
export async function buildPackage(directory = packageDirectory, { run = runCommand } = {}) {
  buildTsPackage(directory, { run, transform: transformSync });
  const dist = resolve(directory, 'dist');
  const manifest = JSON.parse(readFileSync(resolve(directory, 'package.json'), 'utf8'));
  pruneUnreachableBuildDeclarations(directory);
  await compactBuildDeclarations(dist);
  await compactBuildJavaScript(dist);
  await stripCssComments(dist);
  await compactBuildCss(dist);
  await pruneEmptyBuildJavaScript(dist, manifest);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await buildPackage();
