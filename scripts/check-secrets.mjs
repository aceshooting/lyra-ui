// Scans every git-tracked file for committed credentials (API keys, tokens, private keys, ...)
// using secretlint's recommended ruleset, and fails the build if any are found. Tracked files are
// exactly what could be published/leaked, and scanning them (rather than a `**/*` glob) skips
// node_modules/dist and keeps the run fast. Config lives in .secretlintrc.json.
//
// This guards against accidentally committing a live credential -- complementary to
// check-source-policy.mjs (which guards against internal process/client names reaching the tarball)
// and to the org's Scorecard/CodeQL scans. It checks the working tree, not git history.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { trackedFiles } from './lib/tracked-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BATCH = 400; // keep well under ARG_MAX while amortizing per-invocation startup

/**
 * Scans every tracked file of `root` and returns the process exit status. Fails closed: no tracked
 * files, or a scanner that could not run to completion, is a failed scan and never a clean one.
 */
export function scanForSecrets({ root = ROOT, bin = resolve(root, 'node_modules/.bin/secretlint') } = {}) {
  if (!existsSync(bin)) {
    console.error('secretlint is not installed (expected node_modules/.bin/secretlint). Run `pnpm install`.');
    return 1;
  }
  const files = trackedFiles(root);
  if (files.length === 0) {
    console.error('Secret scan FAILED: git lists no tracked files, so nothing was scanned.');
    return 1;
  }

  let findings = false;
  let unscanned = 0;
  for (let i = 0; i < files.length; i += BATCH) {
    // `./` keeps a file name that starts with a dash from being read as an option. The names are
    // exact paths, not globs: without --no-glob a name containing `[` or `(` would match nothing.
    const batch = files.slice(i, i + BATCH).map((file) => `./${file}`);
    const result = spawnSync(bin, ['--no-glob', ...batch], { cwd: root, stdio: 'inherit' });
    // 0: clean, 1: findings. Anything else did not scan the batch. Keep scanning the rest.
    if (result.status === 1) findings = true;
    else if (result.status !== 0) {
      unscanned += batch.length;
      console.error(`secretlint did not complete: ${result.error?.message ?? result.signal ?? `exit code ${result.status}`}`);
    }
  }

  if (findings) console.error('\nSecret scan FAILED: secretlint reported potential credentials above.');
  if (unscanned > 0) console.error(`\nSecret scan FAILED: ${unscanned} tracked files were not scanned.`);
  if (findings || unscanned > 0) return 1;
  console.log(`Secret scan passed: ${files.length} tracked files, no secrets detected.`);
  return 0;
}

if (isMainModule(import.meta.url)) process.exitCode = scanForSecrets();
