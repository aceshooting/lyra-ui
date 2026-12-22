// Mutation testing for lyra-live's pure protocol, framing, URL path, tool, and loop modules.
// Run from the monorepo root so the sandbox retains shared tooling and workspace node_modules:
//   packages/lyra-map/node_modules/.bin/stryker run packages/lyra-live/stryker.config.mjs
// The score is advisory (`thresholds.break: null`); surviving mutants form a hardening worklist.
const TEST_FILES = [
  'packages/lyra-live/.test-output/src/sse.test.js',
  'packages/lyra-live/.test-output/src/ndjson.test.js',
  'packages/lyra-live/.test-output/src/url-path.test.js',
  'packages/lyra-live/.test-output/src/protocol.test.js',
  'packages/lyra-live/.test-output/src/tools.test.js',
  'packages/lyra-live/.test-output/src/loop.test.js',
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
    '/packages/!(lyra-live|lyra-gen|lyra-ui|lyra-map)',
  ],
  buildCommand: 'pnpm --filter @aceshooting/lyra-live exec tsc -p tsconfig.test.json',
  commandRunner: {
    command: `node --test ${TEST_FILES.join(' ')}`,
  },
  mutate: [
    'packages/lyra-live/src/sse.ts',
    'packages/lyra-live/src/ndjson.ts',
    'packages/lyra-live/src/url-path.ts',
    'packages/lyra-live/src/protocol.ts',
    'packages/lyra-live/src/call-ids.ts',
    'packages/lyra-live/src/utf8.ts',
  ],
  coverageAnalysis: 'off',
  reporters: ['clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'packages/lyra-live/reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'packages/lyra-live/reports/mutation/mutation.html' },
  thresholds: { high: 85, low: 65, break: null },
  timeoutMS: 30000,
  timeoutFactor: 3,
  concurrency: 2,
  tempDirName: '.stryker-tmp-live',
  cleanTempDir: true,
  disableTypeChecks: 'packages/lyra-live/src/**/*.ts',
  incremental: true,
  incrementalFile: 'packages/lyra-live/reports/stryker-incremental.json',
};
