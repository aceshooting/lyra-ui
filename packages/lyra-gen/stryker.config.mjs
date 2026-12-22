// Mutation testing for lyra-gen's pure security, schema, parser, binding, and recovery modules.
// Run from the monorepo root so the sandbox retains shared tooling and workspace node_modules:
//   packages/lyra-map/node_modules/.bin/stryker run packages/lyra-gen/stryker.config.mjs
// The score is advisory (`thresholds.break: null`); surviving mutants form a hardening worklist.
const TEST_FILES = [
  'packages/lyra-gen/.test-output/src/content-policy.test.js',
  'packages/lyra-gen/.test-output/src/schema.test.js',
  'packages/lyra-gen/.test-output/src/schema-pattern.test.js',
  'packages/lyra-gen/.test-output/src/parser.test.js',
  'packages/lyra-gen/.test-output/src/references.test.js',
  'packages/lyra-gen/.test-output/src/repair.test.js',
  'packages/lyra-gen/.test-output/src/recovery.test.js',
  'packages/lyra-gen/.test-output/src/isolation.test.js',
];

export default {
  testRunner: 'command',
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
    '/packages/!(lyra-gen|lyra-ui|lyra-map)',
  ],
  buildCommand: 'pnpm --filter @aceshooting/lyra-gen exec tsc -p tsconfig.test.json',
  commandRunner: {
    command: `node --test ${TEST_FILES.join(' ')}`,
  },
  mutate: [
    'packages/lyra-gen/src/content-policy.ts',
    'packages/lyra-gen/src/schema.ts',
    'packages/lyra-gen/src/schema-pattern.ts',
    'packages/lyra-gen/src/json-admission.ts',
    'packages/lyra-gen/src/references.ts',
    'packages/lyra-gen/src/isolation.ts',
  ],
  coverageAnalysis: 'off',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'packages/lyra-gen/reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'packages/lyra-gen/reports/mutation/mutation.html' },
  thresholds: { high: 85, low: 65, break: null },
  timeoutMS: 30000,
  timeoutFactor: 3,
  concurrency: 2,
  tempDirName: '.stryker-tmp-gen',
  cleanTempDir: true,
  disableTypeChecks: 'packages/lyra-gen/src/**/*.ts',
  incremental: true,
  incrementalFile: 'packages/lyra-gen/reports/stryker-incremental.json',
};
