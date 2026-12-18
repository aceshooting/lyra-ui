import { fileURLToPath } from 'node:url';
import uiConfig from '../lyra-ui/web-test-runner.config.js';
import { esbuildPlugin } from '@web/dev-server-esbuild';

/** Map a package subpath import onto its TypeScript source, refusing empty or relative segments. */
function sourceRoute(source, packageName, directory) {
  if (source === packageName) return `/packages/${directory}/src/index.ts`;
  const prefix = `${packageName}/`;
  if (!source.startsWith(prefix) || !source.endsWith('.js')) return undefined;
  const route = source.slice(prefix.length, -3);
  if (route.split('/').some(part => !part || part === '.' || part === '..')) return undefined;
  return `/packages/${directory}/src/${route}.ts`;
}

// Reuse the repository's trusted-input and media emulation commands across engines.
export default {
  ...uiConfig,
  rootDir: fileURLToPath(new URL('../../', import.meta.url)),
  files: ['test/browser/**/*.test.ts'],
  groups: [],
  concurrency: process.env.WTR_CONCURRENCY ? uiConfig.concurrency : Math.min(4, uiConfig.concurrency),
  plugins: [
    {
      name: 'lyra-live-source-exports',
      resolveImport({ source }) {
        return sourceRoute(source, '@aceshooting/lyra-live', 'lyra-live') ?? sourceRoute(source, '@aceshooting/lyra-gen', 'lyra-gen');
      },
    },
    esbuildPlugin({ ts: true, json: true, target: 'es2022', tsconfig: 'tsconfig.json' }),
    // lyra-ui's fixture-settle rewrite is scoped to lyra-ui's own suite.
    ...uiConfig.plugins.filter(plugin => plugin.name !== 'esbuild' && plugin.name !== 'lyra-fixture-settle-descendants'),
  ],
  coverage: false,
};
