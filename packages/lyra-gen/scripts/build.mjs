import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compactCssModule } from '../../lyra-ui/scripts/compact-build-css.mjs';
import { transformSync } from 'esbuild';
import { buildTsPackage, runCommand } from '../../../scripts/lib/companion/package-scripts.mjs';

export { runCommand };
export const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Remove only this package's emitted output before compiling, then verify the emitted boundary. */
export function buildPackage(
  directory = packageDirectory,
  { run = runCommand, check = cwd => runCommand(process.execPath, ['scripts/check-build-artifacts.mjs'], cwd) } = {},
) {
  buildTsPackage(directory, {
    run,
    check,
    transform(source, options) {
      // Preserve tree-shaking annotations that esbuild would discard when removing whitespace.
      const js = source.includes('css`') ? compactCssModule(source).code : source;
      return transformSync(js, { ...options, minifyWhitespace: !/[#@]__PURE__/u.test(js) });
    },
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) buildPackage();
