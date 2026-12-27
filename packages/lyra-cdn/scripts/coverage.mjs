// Runs this package's `test` script under native V8 coverage and reports its original Node tooling sources.
//
// Scope rule: `scripts/build.mjs`, `scripts/check-package.mjs`, and this runner are the package's
// Node tooling code. `dist/` is the bundled build output of `scripts/build.mjs`. The six `.entry.mjs` /
// `.loader.mjs` files are browser entry points bundled into `dist/` and exercised in Chromium by
// `scripts/smoke.mjs`. Test files (`scripts/smoke.mjs`, `scripts/smoke-frames.mjs`, `scripts/*.test.mjs`) are excluded as tests.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runNodeCoverage } from '../../../scripts/lib/coverage/node-coverage.mjs';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SCOPE = Object.freeze({
  label: '@aceshooting/lyra-cdn',
  floor: 100,
  include: ['scripts/build.mjs', 'scripts/check-package.mjs', 'scripts/coverage.mjs'],
  exclude: [
    { pattern: /^dist\//u, reason: 'bundled CDN output of scripts/build.mjs' },
    { pattern: /^scripts\/(?:smoke(?:-frames)?\.mjs|.+\.test\.mjs)$/u, reason: 'test' },
    {
      pattern: /^scripts\/(?:lyra-ui\.loader|lyra-gen\.entry|lyra-docs\.entry|lyra-docs-xlsx\.entry|lyra-live\.entry|phone-numbers\.entry)\.mjs$/u,
      reason: 'browser entry bundled by scripts/build.mjs and exercised in Chromium by scripts/smoke.mjs',
    },
  ],
});

if (isMainModule(import.meta.url)) {
  process.exitCode = (await runNodeCoverage({ root: ROOT, ...SCOPE })).exitCode;
}
