import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

function resolveTapRunner() {
  for (const anchor of [import.meta.url, new URL('../lyra-map/package.json', import.meta.url)]) {
    try {
      return pathToFileURL(createRequire(anchor).resolve('@stryker-mutator/tap-runner')).href;
    } catch {
      // Try next workspace package anchor.
    }
  }
  return '@stryker-mutator/tap-runner';
}

// Mutation testing for lyra-3d's pure geometry, policy, validation, and model-parsing modules.
// Run from the monorepo root so the sandbox retains shared tooling and workspace node_modules:
//   packages/lyra-map/node_modules/.bin/stryker run packages/lyra-3d/stryker.config.mjs
// The score is advisory (`thresholds.break: null`); surviving mutants form a hardening worklist.
export default {
  testRunner: 'tap',
  plugins: [resolveTapRunner()],
  // Skip unrelated repo directories and directory links outside the package sandbox.
  ignorePatterns: [
    '/.agents',
    '/.github',
    '/.storybook',
    '/benchmarks',
    '/coverage',
    '/docs',
    '/plugins',
    '/skills',
    '/storybook-static',
    '/packages/!(lyra-3d|lyra-map)',
  ],
  buildCommand: 'pnpm --filter @aceshooting/lyra-3d exec tsc -p tsconfig.json',
  tap: {
    testFiles: [
      'packages/lyra-3d/test/context-epoch.test.mjs',
      'packages/lyra-3d/test/core.test.mjs',
      'packages/lyra-3d/test/core-edges.test.mjs',
      'packages/lyra-3d/test/style.test.mjs',
      'packages/lyra-3d/test/model-descriptor-validation.test.mjs',
      'packages/lyra-3d/test/model-descriptor-boundaries.test.mjs',
      'packages/lyra-3d/test/model-format-policy.test.mjs',
      'packages/lyra-3d/test/model-hostile-inputs.test.mjs',
      'packages/lyra-3d/test/model-json-chunks.test.mjs',
      'packages/lyra-3d/test/model-parse-edges.test.mjs',
      'packages/lyra-3d/test/model-parse-failures.test.mjs',
      'packages/lyra-3d/test/model-parsers.test.mjs',
      'packages/lyra-3d/test/model-policy-batching.test.mjs',
    ],
    nodeArgs: ['--disable-warning=ExperimentalWarning', '--test-reporter=tap'],
    forceBail: true,
  },
  mutate: [
    'packages/lyra-3d/src/core/context-epoch.ts',
    'packages/lyra-3d/src/core/orbit.ts',
    'packages/lyra-3d/src/core/picking.ts',
    'packages/lyra-3d/src/core/style.ts',
    'packages/lyra-3d/src/core/typed-arrays.ts',
    'packages/lyra-3d/src/model/model-admission-policy.ts',
    'packages/lyra-3d/src/model/model-descriptor-validation.ts',
    'packages/lyra-3d/src/model/model-format-policy.ts',
    'packages/lyra-3d/src/model/model-gltf-layout.ts',
    'packages/lyra-3d/src/model/model-gltf-policy.ts',
    'packages/lyra-3d/src/model/model-json-string.ts',
    'packages/lyra-3d/src/model/model-validation.ts',
  ],
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'packages/lyra-3d/reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'packages/lyra-3d/reports/mutation/mutation.html' },
  thresholds: { high: 85, low: 65, break: null },
  timeoutMS: 30000,
  timeoutFactor: 3,
  tempDirName: '.stryker-tmp-3d',
  cleanTempDir: true,
  disableTypeChecks: 'packages/lyra-3d/src/**/*.ts',
  incremental: true,
  incrementalFile: 'packages/lyra-3d/reports/stryker-incremental.json',
};
