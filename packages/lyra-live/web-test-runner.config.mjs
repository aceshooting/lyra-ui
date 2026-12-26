import { fileURLToPath } from 'node:url';
import uiConfig from '../lyra-ui/web-test-runner.config.js';
import { esbuildPlugin } from '@web/dev-server-esbuild';
import liveSsrFixturePlugin from './test/ssr-plugin.mjs';
import { createCompanionWtrConfig } from '../../scripts/lib/companion/package-scripts.mjs';

// Reuse the repository's trusted-input and media emulation commands across engines.
export default createCompanionWtrConfig({
  uiConfig,
  esbuildPlugin,
  repoRoot: fileURLToPath(new URL('../../', import.meta.url)),
  pluginName: 'lyra-live-source-exports',
  packages: [
    ['@aceshooting/lyra-live', 'lyra-live'],
    ['@aceshooting/lyra-gen', 'lyra-gen'],
  ],
  extraPlugins: [liveSsrFixturePlugin()],
});
