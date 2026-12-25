import { resolve } from 'node:path';
import { runCompanionCoverage } from '../../../scripts/lib/coverage/companion-coverage.mjs';
import { packageDirectory } from './build.mjs';
import { collectNodeTests } from './run-tests.mjs';

// The Node suite, the saved-dashboard host scenario and the Chromium suite, measured together.
process.exitCode = await runCompanionCoverage({
  root: packageDirectory, label: 'lyra-gen', floor: 99.4,
  nodeTests: () => collectNodeTests(),
  hostTests: [resolve(packageDirectory, 'test/host/saved-dashboard.test.mjs')],
  programs: {
    directories: ['bin'], include: ['bin/lyra-gen.mjs'],
    exclude: [{ pattern: /^bin\/templates\//u, reason: 'file copied into a new application' }],
  },
});
