import { runCompanionCoverage } from '../../../scripts/lib/coverage/companion-coverage.mjs';
import { packageDirectory } from './build.mjs';
import { collectNodeTests } from './run-tests.mjs';

// The Node suite and the Chromium suite, measured together.
process.exitCode = await runCompanionCoverage({
  root: packageDirectory, label: 'lyra-live', floor: 99.4,
  nodeTests: () => collectNodeTests(),
  programs: {
    directories: ['bin'], include: ['bin/check-server.mjs', 'bin/init.mjs', 'bin/lyra-live.mjs'],
    exclude: [{ pattern: /^bin\/templates\//u, reason: 'file copied into a new application' }],
  },
});
