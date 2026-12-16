import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { parseNvmrcVersion } from './check-node-version.mjs';

const checkout = fileURLToPath(new URL('../', import.meta.url));

function git(args, cwd) {
  const env = { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' };
  // Hooks may inherit Git's repository selection. Each query must use its own cwd.
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  return run('git', args, cwd, env);
}

function run(file, args, cwd, env = process.env) {
  try {
    return execFileSync(file, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`IDE archive check requires ${file} on PATH or in the pinned Node installation.`, { cause: error });
    throw new Error([error.message, error.stdout].filter(Boolean).join('\n'), { cause: error });
  }
}

/** Run CI's IDE sync, pack and size validator against the tree named by a local commit. */
export async function checkPushIdeBudget({ root, sha, trustedRevision = false }) {
  if (process.platform === 'win32') return 'Skipped IDE archive check on Windows. The packed-companions CI job checks this archive.';
  const commit = git(['rev-parse', '--verify', '--end-of-options', `${sha}^{commit}`], root);
  if (!trustedRevision && commit !== git(['rev-parse', '--verify', 'HEAD^{commit}'], checkout)) {
    return `Skipped IDE archive check for ${commit.slice(0, 12)} because it is outside the hook checkout. After reviewing its tools and config, run node scripts/check-push-ide-budget.mjs --trusted-revision ${commit}.`;
  }
  const scratch = mkdtempSync(join(tmpdir(), 'lyra-ide-budget-'));
  try {
    // Include the tooling directories' top-level modules and data together so checker imports
    // come from this commit. Large nested fixture collections are unnecessary for packing.
    const inputs = [
      '.nvmrc', 'package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'packages/lyra-ide',
      ':(glob)packages/*/package.json', ':(glob)packages/*/custom-elements.json',
      'packages/lyra-ui/web-types.json', ':(glob)packages/lyra-ui/vscode-*-data.json',
      ':(glob)scripts/*.mjs', ':(glob)scripts/*.json',
      ':(glob)packages/lyra-ui/scripts/*.mjs', ':(glob)packages/lyra-ui/scripts/*.json',
    ];
    const config = git(['ls-tree', '--name-only', commit, '--', '.npmrc', '.pnpmfile.cjs', 'pnpmfile.cjs',
      'packages/lyra-ide/.npmrc', 'packages/lyra-ide/.pnpmfile.cjs'], root);
    if (config) return 'Skipped IDE archive check because the revision has extra package-manager configuration. Use the packed-companions CI job.';
    const snapshot = join(scratch, 'snapshot.tar');
    git(['archive', '--format=tar', '--output', snapshot, commit, '--', ...inputs], root);
    if (run('tar', ['-tvf', snapshot], scratch).split('\n').some((line) => !/^[-d]/u.test(line))) {
      throw new Error('IDE archive inputs must be regular files and directories.');
    }
    run('tar', ['-xf', snapshot, '-C', scratch], scratch);
    const nodeVersion = parseNvmrcVersion(readFileSync(join(scratch, '.nvmrc'), 'utf8'));
    const bin = process.versions.node === nodeVersion ? dirname(process.execPath)
      : join(process.env.NVM_DIR ?? join(process.env.HOME, '.nvm'), 'versions', 'node', `v${nodeVersion}`, 'bin');
    const env = { ...process.env, PATH: bin + delimiter + process.env.PATH, COREPACK_ENABLE_NETWORK: '0', npm_config_offline: 'true' };
    const node = join(bin, 'node');
    if (run(node, ['--version'], scratch, env) !== `v${nodeVersion}`) throw new Error(`Select Node ${nodeVersion} and retry.`);
    const manager = JSON.parse(readFileSync(join(scratch, 'package.json'), 'utf8')).packageManager;
    if (`pnpm@${run('pnpm', ['--version'], scratch, env)}` !== manager) throw new Error(`Select ${manager} and retry.`);

    const ide = join(scratch, 'packages', 'lyra-ide');
    const scope = join(ide, 'node_modules', '@aceshooting');
    mkdirSync(scope, { recursive: true });
    symlinkSync(join(scratch, 'packages', 'lyra-ui'), join(scope, 'lyra-ui'), 'dir');
    const out = join(scratch, 'out');
    mkdirSync(out);
    const manifest = JSON.parse(readFileSync(join(ide, 'package.json'), 'utf8'));
    if (manifest.scripts?.sync !== 'node scripts/sync.mjs') {
      return 'Skipped IDE archive check because the sync command changed. Use the packed-companions CI job.';
    }
    run(node, ['scripts/sync.mjs'], ide, env);
    // The scratch copy is discarded, so the published manifest needs no restore here.
    run(node, ['packages/lyra-ui/scripts/packed-manifest.mjs', 'strip', '--dir', ide], scratch, env);
    run('pnpm', ['--config.ignore-scripts=true', 'pack', '--pack-destination', out], ide, env);
    const archives = readdirSync(out).filter((name) => name.endsWith('.tgz'));
    if (archives.length !== 1) throw new Error(`Expected one IDE archive, found ${archives.length}.`);
    const archive = join(out, archives[0]);
    const result = run(node, ['packages/lyra-ui/scripts/check-package-size.mjs', '--package', '@aceshooting/lyra-ide',
      '--tarball', archive], scratch, env);
    const budgets = JSON.parse(readFileSync(join(scratch, 'packages/lyra-ui/scripts/package-budgets.json'), 'utf8'));
    const limit = budgets.companions['@aceshooting/lyra-ide'].maximum.packedBytes;
    const packed = statSync(archive).size;
    return `${result}
IDE archive: ${packed.toLocaleString('en')} packed bytes, ${(limit - packed).toLocaleString('en')} bytes below the limit.`;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (isMainModule(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const trustedRevision = args[0] === '--trusted-revision';
    if (trustedRevision) args.shift();
    if (args.length > 1 || (trustedRevision && !args.length)) {
      throw new Error('Usage: node scripts/check-push-ide-budget.mjs [--trusted-revision] [commit]');
    }
    console.log(await checkPushIdeBudget({ root: process.cwd(), sha: args[0] ?? 'HEAD', trustedRevision }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
