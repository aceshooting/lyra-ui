import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { claimBrowserRun, childBrowserRun } from './lib/browser-output.mjs';

/**
 * Runs browser scripts one after the other until one fails, and returns its exit code. With `DOCX_BROWSER_RUN_DIR`
 * the directory is claimed once, here, and each script gets its own new directory inside.
 */
export async function runBrowserScripts(scripts, { packageRoot, repositoryRoot, environment = process.env, spawn = spawnSync }) {
  const run = await claimBrowserRun({ packageRoot, repositoryRoot, environment });
  for (const script of scripts) {
    const { status, signal, error } = spawn(process.execPath, [script], { cwd: packageRoot, stdio: 'inherit', env: childBrowserRun(run, script, environment) });
    if (error) throw error;
    if (signal || status !== 0) return status || 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const packageRoot = fileURLToPath(new URL('../', import.meta.url));
  process.exitCode = await runBrowserScripts(process.argv.slice(2), { packageRoot, repositoryRoot: resolve(packageRoot, '../..') });
}
