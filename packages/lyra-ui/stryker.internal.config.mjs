// Mutation testing for lyra-ui's pure security, parser, guard, and snapshot internal modules.
// Run from the monorepo root so the sandbox retains shared tooling and workspace node_modules:
//   packages/lyra-map/node_modules/.bin/stryker run packages/lyra-ui/stryker.internal.config.mjs
// The score is advisory (`thresholds.break: null`); surviving mutants form a hardening worklist.
const INTERNAL_TEST_FILES = [
  'src/internal/safe-url.test.ts',
  'src/internal/safe-url.property.test.ts',
  'src/internal/safe-url-wrappers.test.ts',
  'src/internal/safe-css.test.ts',
  'src/internal/link-rel.test.ts',
  'src/internal/ooxml-part-guard.test.ts',
  'src/internal/zip-resource-guard.test.ts',
  'src/internal/csv.test.ts',
  'src/internal/csv.property.test.ts',
  'src/internal/structured-snapshot.test.ts',
  'src/internal/structured-snapshot.property.test.ts',
  'src/internal/collection-snapshot.test.ts',
  'src/internal/collection-snapshot-boundaries.test.ts',
  'src/internal/collection-snapshot-hostile-values.test.ts',
  'src/internal/object-guards.test.ts',
  'src/internal/object-guards.property.test.ts',
  'src/internal/numbers.test.ts',
  'src/internal/numbers.property.test.ts',
  'src/internal/converters.test.ts',
  'src/internal/converters.property.test.ts',
  'src/internal/veto-write-guard.test.ts',
];

const wtrCommand =
  'cd packages/lyra-ui && WTR_RETRIES=0 ./node_modules/.bin/wtr ' +
  INTERNAL_TEST_FILES.map((file) => `--files ${file}`).join(' ');

export default {
  testRunner: 'command',
  commandRunner: { command: wtrCommand },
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
    '/packages/!(lyra-ui|lyra-map)',
  ],
  mutate: [
    'packages/lyra-ui/src/internal/safe-url.ts',
    'packages/lyra-ui/src/internal/safe-css.ts',
    'packages/lyra-ui/src/internal/link-rel.ts',
    'packages/lyra-ui/src/internal/ooxml-part-guard.ts',
    'packages/lyra-ui/src/internal/zip-resource-guard.ts',
    'packages/lyra-ui/src/internal/csv.ts',
    'packages/lyra-ui/src/internal/structured-snapshot.ts',
    'packages/lyra-ui/src/internal/collection-snapshot.ts',
    'packages/lyra-ui/src/internal/object-guards.ts',
    'packages/lyra-ui/src/internal/numbers.ts',
    'packages/lyra-ui/src/internal/converters.ts',
    'packages/lyra-ui/src/internal/veto-write-guard.ts',
  ],
  coverageAnalysis: 'off',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'packages/lyra-ui/reports/mutation/internal-mutation.json' },
  htmlReporter: { fileName: 'packages/lyra-ui/reports/mutation/internal-mutation.html' },
  thresholds: { high: 85, low: 65, break: null },
  timeoutMS: 60000,
  timeoutFactor: 3,
  concurrency: 2,
  tempDirName: '.stryker-tmp-ui-internal',
  cleanTempDir: true,
  disableTypeChecks: 'packages/lyra-ui/src/internal/**/*.ts',
  incremental: true,
  incrementalFile: 'packages/lyra-ui/reports/stryker-internal-incremental.json',
};
