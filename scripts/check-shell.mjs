// Lints every tracked shell script with shellcheck: files named *.sh or *.bash, plus extensionless
// files that start with an sh or bash shebang (git hooks, wrappers). Any finding fails the check;
// a justified exception is an inline `# shellcheck disable=SCxxxx` with its reason beside it.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { runPinnedTool } from './lib/pinned-tool.mjs';
import { trackedFiles } from './lib/tracked-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const SHELL_SHEBANG = /^#!\s*(?:\/usr\/bin\/env\s+(?:-S\s+)?)?(?:\S*\/)?(?:ba|da|k|z)?sh\b/u;

/** Tracked shell scripts, repository-relative and sorted. */
export function shellScripts(root = ROOT) {
  const named = trackedFiles(root, ['*.sh', '*.bash']);
  // Cheap pre-filter: only files with a line starting `#!` can have a shebang.
  let withShebangLine = [];
  try {
    withShebangLine = execFileSync('git', ['grep', '-l', '-I', '-z', '-e', '^#!', '--', '.'], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    }).split('\0').filter(Boolean);
  } catch (error) {
    if (error.status !== 1) throw error; // `git grep` exits 1 when nothing matches
  }
  const shebang = withShebangLine.filter((file) => {
    try {
      return SHELL_SHEBANG.test(readFileSync(join(root, file), 'utf8').split('\n', 1)[0]);
    } catch {
      return false;
    }
  });
  return [...new Set([...named, ...shebang])].sort();
}

/** Lints every tracked shell script of `root` and returns the process exit status. */
export async function checkShell({ root = ROOT, options } = {}) {
  const scripts = shellScripts(root);
  if (scripts.length === 0) {
    console.error('shellcheck: git lists no tracked shell scripts, so nothing was checked.');
    return 1;
  }
  console.error(`shellcheck: ${scripts.length} tracked shell scripts`);
  // `--`: a file name that starts with a dash is a file, not an option.
  return runPinnedTool('shellcheck', ['--external-sources', '--', ...scripts], { cwd: root, options });
}

if (isMainModule(import.meta.url)) process.exitCode = await checkShell();
