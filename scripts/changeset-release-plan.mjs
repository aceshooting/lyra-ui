#!/usr/bin/env node

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RELEASE_TYPES = new Set(['major', 'minor', 'patch']);
const CHANGESET_ID = /^[^\s/\\]+$/u;
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u;
const CORE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;

function parseCoreSemver(version) {
  const match = CORE_SEMVER.exec(String(version ?? ''));
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function isBreakingVersionBump(oldVersion, newVersion) {
  const before = parseCoreSemver(oldVersion);
  const after = parseCoreSemver(newVersion);
  if (!before || !after) return false;
  if (before.major >= 1) return after.major > before.major;
  return after.major > 0 || after.minor > before.minor;
}

/**
 * Fails closed when a publishable package with a non-optional `"workspace:^"` peer dependency on a
 * package taking a breaking release is itself planned for a non-breaking bump. Packing rewrites
 * `"workspace:^"` to `"^<newVersion>"`, dropping compatibility with the previous major line.
 */
export function validateCompanionPeerBumps(status, workspacePackages) {
  if (!status || !Array.isArray(status.releases)) return;
  const releasesByName = new Map(status.releases.map((release) => [release.name, release]));
  const violations = [];
  for (const pkg of workspacePackages ?? []) {
    if (!pkg || pkg.private === true) continue;
    const peers = pkg.peerDependencies ?? {};
    const peerMeta = pkg.peerDependenciesMeta ?? {};
    for (const [peerName, range] of Object.entries(peers)) {
      if (range !== 'workspace:^' || peerMeta[peerName]?.optional === true) continue;
      const peerRelease = releasesByName.get(peerName);
      if (!peerRelease || !isBreakingVersionBump(peerRelease.oldVersion, peerRelease.newVersion)) continue;
      const pkgRelease = releasesByName.get(pkg.name);
      if (!pkgRelease) continue;
      if (!isBreakingVersionBump(pkgRelease.oldVersion, pkgRelease.newVersion)) {
        const current = parseCoreSemver(pkgRelease.oldVersion);
        const required = current && current.major >= 1 ? 'major' : 'minor';
        violations.push(
          `${pkg.name} (${pkgRelease.oldVersion} -> ${pkgRelease.newVersion}, ${pkgRelease.type}) ` +
            `declares peerDependencies["${peerName}"] = "workspace:^" while ${peerName} advances ` +
            `${peerRelease.oldVersion} -> ${peerRelease.newVersion}; bump ${pkg.name} as ${required}.`,
        );
      }
    }
  }
  if (violations.length > 0) {
    throw new Error(
      `Breaking workspace:^ peer range jumps require a breaking companion release:\n- ${violations.join('\n- ')}`,
    );
  }
}

/** Package directories that hold shipped sources; dist/ and the generated root files follow them. */
const SHIPPED_SOURCE_DIRS = ['src', 'types', 'bin', 'flags', 'protocol'];
/** Files of single packages that their build turns into, or their tarball ships as, published code. */
const PACKAGE_SHIPPED_SOURCES = {
  'lyra-cdn': ['scripts/build.mjs', 'scripts/*.entry.mjs', 'scripts/*.loader.mjs'],
  'lyra-docs': ['scripts/engine', 'scripts/build-engine.mjs', 'scripts/engine-source.lock.json'],
  'lyra-flags': ['*.js', '*.d.ts'],
  'lyra-map': [
    'UPSTREAM.json', 'scripts/build.mjs', 'scripts/*-transform.mjs', 'scripts/transform-utils.mjs', 'scripts/code-serialization.mjs',
    'scripts/feature-requirements.mjs', 'scripts/preparation-runtime.mjs', 'scripts/prepared-mutations.mjs',
  ],
  'lyra-translations': ['scripts/build.mjs', 'scripts/package-exports.mjs'],
};
const UNSHIPPED_SOURCE = /\.(?:test|stories|test-helpers?)\.[cm]?[jt]s$|(?:^|\/)(?:test|fixtures)\//u;

/**
 * Fails closed when a publishable package's shipped source changed since its last release tag but no
 * changeset plans a release for it: its fixes would stay unpublished without anyone noticing.
 * `changedSources(tag, pathspecs)` lists the changed repository paths, or null without the tag.
 */
export function validateUnreleasedSources(status, workspacePackages, changedSources) {
  if (!status || !Array.isArray(status.releases)) return;
  const planned = new Set(status.releases.filter((release) => release.type !== 'none').map((release) => release.name));
  const violations = [];
  for (const pkg of workspacePackages ?? []) {
    if (!pkg?.name || pkg.private === true || planned.has(pkg.name)) continue;
    const directory = pkg.name.replace(/^@[^/]+\//u, '');
    const tag = `${directory}@${pkg.version}`;
    const changed = changedSources(tag, [...SHIPPED_SOURCE_DIRS, ...PACKAGE_SHIPPED_SOURCES[directory] ?? []].map((name) => `packages/${directory}/${name}`))
      ?.filter((file) => !UNSHIPPED_SOURCE.test(file));
    if (!changed) violations.push(`${pkg.name}: release tag ${tag} is missing, so its changes cannot be checked; fetch the tags.`);
    else if (changed.length > 0) violations.push(`${pkg.name}: ${changed.length} shipped source file(s) changed since ${tag}, for example ${changed[0]}.`);
  }
  if (violations.length > 0) {
    throw new Error(`Packages with unreleased changes need a changeset:\n- ${violations.join('\n- ')}`);
  }
}

/** Changed tracked files since `tag`; a file that only stopped being tracked is still generated. */
function changedSourcesSince(root, tag, directories) {
  const git = (args, options = {}) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, ...options });
  if (git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]).status !== 0) return null;
  const diff = git(['diff', '--name-only', '--no-renames', '-z', `refs/tags/${tag}`, '--', ...directories]);
  if (diff.status !== 0) throw new Error(`git diff against ${tag} failed: ${diff.stderr}`);
  if (!diff.stdout) return [];
  const ignored = new Set(git(['check-ignore', '--no-index', '-z', '--stdin'], { input: diff.stdout }).stdout.split('\0'));
  return diff.stdout.split('\0').filter((file) => file && !ignored.has(file));
}

function readWorkspaceManifests(root) {
  const packagesRoot = path.join(root, 'packages');
  if (!existsSync(packagesRoot)) return [];
  return readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(packagesRoot, entry.name, 'package.json'))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * Validates the JSON emitted by `changeset status --output` and returns the package names owned
 * by each individual changeset. Using Changesets' own YAML parser keeps release discovery aligned
 * with the CLI that will later consume the same files.
 */
export function changesetPackagePlan(status) {
  if (!status || !Array.isArray(status.changesets)) {
    throw new Error('Changesets status JSON has no changesets array.');
  }

  const seenIds = new Set();
  return status.changesets.map((changeset, index) => {
    const id = changeset?.id;
    if (typeof id !== 'string' || !CHANGESET_ID.test(id)) {
      throw new Error(`Changesets status entry ${index + 1} has an invalid id.`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Changesets status contains duplicate id '${id}'.`);
    }
    seenIds.add(id);

    if (!Array.isArray(changeset.releases)) {
      throw new Error(`Changeset '${id}' has no releases array.`);
    }

    const packages = [];
    const seenPackages = new Set();
    for (const release of changeset.releases) {
      const name = release?.name;
      if (typeof name !== 'string' || !PACKAGE_NAME.test(name)) {
        throw new Error(`Changeset '${id}' has an invalid package name.`);
      }
      if (!RELEASE_TYPES.has(release.type)) {
        throw new Error(`Changeset '${id}' has invalid release type '${release?.type}'.`);
      }
      if (seenPackages.has(name)) {
        throw new Error(`Changeset '${id}' lists package '${name}' more than once.`);
      }
      seenPackages.add(name);
      packages.push(name);
    }

    return { id, packages };
  });
}

export function renderChangesetPackagePlan(plan) {
  return plan.map(({ id, packages }) => `${id}\t${packages.join(' ')}`).join('\n');
}

function loadChangesetPackagePlan(root = repoRoot) {
  const workspace = mkdtempSync(path.join(tmpdir(), 'lyra-changeset-status-'));
  const output = path.join(workspace, 'status.json');
  const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  try {
    try {
      execFileSync(pnpm, ['changeset', 'status', '--output', output], {
        cwd: root,
        stdio: ['ignore', 'pipe', 'inherit'],
      });
    } catch (error) {
      // Changesets also prints failures to stdout; keep successful TSV output machine-readable.
      if (error.stdout?.length) process.stderr.write(error.stdout);
      throw error;
    }
    const status = JSON.parse(readFileSync(output, 'utf8'));
    const plan = changesetPackagePlan(status);
    const manifests = readWorkspaceManifests(root);
    validateCompanionPeerBumps(status, manifests);
    validateUnreleasedSources(status, manifests, (tag, directories) => changedSourcesSince(root, tag, directories));
    return plan;
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

if (isMainModule(import.meta.url)) {
  try {
    console.log(renderChangesetPackagePlan(loadChangesetPackagePlan()));
  } catch (error) {
    console.error(
      `Changeset release plan failed: ${error instanceof Error ? error.message : error}`,
    );
    process.exitCode = 1;
  }
}
