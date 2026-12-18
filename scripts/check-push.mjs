#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

const USAGE = 'Usage: node scripts/check-push.mjs [--base <commit>] [--commit <commit>] [--check ide|provenance|spelling]';
const OBJECT_ID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const ZERO_ID = /^0+$/u;
const IDE_PACKAGE = 'packages/lyra-ide/package.json';
const BUDGETS = 'packages/lyra-ui/scripts/package-budgets.json';
const IDE_INPUTS = new Set([
  '.gitattributes',
  '.gitignore',
  '.npmignore',
  '.npmrc',
  '.nvmrc',
  '.pnpmfile.cjs',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'scripts/check-push.mjs',
  'scripts/check-push-ide-budget.mjs',
  'scripts/check-companion-package-sizes.mjs',
  'scripts/check-node-version.mjs',
  'packages/lyra-ui/package.json',
  'packages/lyra-ui/custom-elements.json',
  'packages/lyra-ui/web-types.json',
  'packages/lyra-ui/vscode-html-data.json',
  'packages/lyra-ui/vscode-css-data.json',
  'packages/lyra-docs/custom-elements.json',
  'packages/lyra-gen/custom-elements.json',
  'packages/lyra-live/custom-elements.json',
  'packages/lyra-ui/scripts/check-package-size.mjs',
  'packages/lyra-ui/scripts/is-main-module.mjs',
  'packages/lyra-ui/scripts/packed-manifest.mjs',
  BUDGETS,
]);

const affectsIde = (path) => path.startsWith('packages/lyra-ide/') || IDE_INPUTS.has(path);

function gitOptions(cwd) {
  return {
    cwd,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  };
}

function git(cwd, args) {
  return execFileSync('git', args, { ...gitOptions(cwd), stdio: ['ignore', 'pipe', 'pipe'] });
}

function resolveCommit(cwd, ref) {
  const result = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], gitOptions(cwd));
  if (result.error) throw result.error;
  if (result.status === 0) return result.stdout.trim();
  if (result.status === 1) return null;
  throw new Error(result.stderr.trim() || `Git could not resolve ${ref}.`);
}

export function readHookUpdates(stdin) {
  const updates = [];
  for (const line of stdin.split('\n').filter(Boolean)) {
    const [, local, remoteRef, remote, extra] = line.split(' ');
    if (extra !== undefined || !remoteRef || !OBJECT_ID.test(local ?? '') ||
        !OBJECT_ID.test(remote ?? '') || local.length !== remote.length) {
      throw new Error('Unexpected Git pre-push input.');
    }
    if (!ZERO_ID.test(local) && /^refs\/(?:heads|tags)\//u.test(remoteRef)) {
      updates.push({ local, remote, isTag: remoteRef.startsWith('refs/tags/') });
    }
  }
  return updates;
}

function manualUpdate(cwd, commit, base) {
  const local = resolveCommit(cwd, commit);
  if (!local) throw new Error(`Commit ${commit} is unavailable.`);
  const remote = resolveCommit(cwd, base ?? `${local}^1`);
  if (base !== undefined && !remote) throw new Error(`Base commit ${base} is unavailable.`);
  return { local, remote };
}

function pathDiff(cwd, base, commit) {
  return git(cwd, [
    'diff-tree', '-r', '--no-commit-id', '--no-renames', '--ignore-submodules=none',
    '--name-only', '-z', base, commit, '--',
  ])
    .split('\0').filter(Boolean);
}

function hasIdeInputs(cwd, commit) {
  const paths = git(cwd, ['ls-tree', '-r', '--name-only', '-z', commit, '--', IDE_PACKAGE, BUDGETS])
    .split('\0');
  // The package alone predates its archive budget. A budget without an IDE manifest
  // is checked when this update removes the manifest from an enrolled base.
  return paths.includes(IDE_PACKAGE) && paths.includes(BUDGETS);
}

export function planPushChecks(cwd, updates, check) {
  const byCommit = new Map();
  for (const { local, remote, isTag } of updates) {
    const commit = resolveCommit(cwd, local);
    if (!commit) {
      if (isTag) continue;
      throw new Error(`Pushed commit ${local} is unavailable.`);
    }
    const base = !remote || ZERO_ID.test(remote) ? null : resolveCommit(cwd, remote);
    if (!byCommit.has(commit)) byCommit.set(commit, new Set());
    byCommit.get(commit).add(base);
  }

  return [...byCommit].flatMap(([commit, bases]) => {
    const paths = check || bases.has(null) ? null : [...new Set(
      [...bases].flatMap((base) => base === commit ? [] : pathDiff(cwd, base, commit)),
    )];
    const spelling = (check === undefined || check === 'spelling') && (paths === null || paths.length > 0);
    const ide = (check === undefined || check === 'ide') &&
      (paths === null || paths.some(affectsIde)) &&
      (hasIdeInputs(cwd, commit) || [...bases].some((base) => base && hasIdeInputs(cwd, base)));
    const provenance = (check === undefined || check === 'provenance') && (paths === null || paths.length > 0);
    return spelling || ide || provenance ? [{ commit, paths, spelling, ide, provenance }] : [];
  });
}

function parseOptions(args) {
  if (args.length === 1 && args[0] === '--hook') return { hook: true };
  const options = {};
  const flags = new Map([['--base', 'base'], ['--commit', 'commit'], ['--check', 'check']]);
  for (let index = 0; index < args.length; index += 2) {
    const key = flags.get(args[index]);
    const value = args[index + 1];
    if (!key || key in options || !value || value.startsWith('--') ||
        (key === 'check' && value !== 'ide' && value !== 'provenance' && value !== 'spelling')) throw new Error(USAGE);
    options[key] = value;
  }
  return options;
}

async function main(args) {
  const { hook, commit = 'HEAD', base, check } = parseOptions(args);
  const cwd = git(process.cwd(), ['rev-parse', '--show-toplevel']).replace(/\n$/u, '');
  const updates = hook ? readHookUpdates(readFileSync(0, 'utf8')) : [manualUpdate(cwd, commit, base)];
  const plans = planPushChecks(cwd, updates, check);
  let status = 0;

  for (const plan of plans) {
    const label = plan.commit.slice(0, 12);
    if (plan.ide) {
      try {
        const { checkPushIdeBudget } = await import('./check-push-ide-budget.mjs');
        const summary = await checkPushIdeBudget({ root: cwd, sha: plan.commit });
        console.error(`pre-push ${label}: ${summary}`);
      } catch (error) {
        console.error(`pre-push ${label} IDE: ${error.message}`);
        status = 1;
      }
    }
    if (plan.provenance) {
      try {
        const { checkPushProvenance } = await import('./check-push-provenance.mjs');
        if (await checkPushProvenance({ cwd, commit: plan.commit, paths: plan.paths }) !== 0) {
          console.error(`pre-push ${label}: provenance check failed.`);
          status = 1;
        }
      } catch (error) {
        console.error(`pre-push ${label} provenance: ${error.message}`);
        status = 1;
      }
    }
    if (plan.spelling) {
      try {
        const { checkPushSpelling } = await import('./check-push-spelling.mjs');
        if (await checkPushSpelling({ cwd, commit: plan.commit, paths: plan.paths }) !== 0) {
          console.error(`pre-push ${label}: spelling check failed.`);
          status = 1;
        }
      } catch (error) {
        console.error(`pre-push ${label} spelling: ${error.message}`);
        status = 1;
      }
    }
  }

  if (check === 'ide' && plans.length === 0) {
    throw new Error('No IDE package and archive budget were found for the selected commit.');
  }
  if (!hook && plans.length === 0) console.error('No pre-push checks apply.');
  return status;
}

if (isMainModule(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`pre-push: ${error.message}`);
    process.exitCode = 1;
  }
}
