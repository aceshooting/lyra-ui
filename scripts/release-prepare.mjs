#!/usr/bin/env node
// Local release preparation: consumes every pending changeset and regenerates the version-derived
// artifacts, then stops. It never lints, tests, packs, commits, tags, or pushes -- the bumped tree
// is left for review and a normal commit to main. Qualification (CI, Test All Browsers, the full
// browser-engine suite, and Quality tools on the exact pushed commit), tagging, the GitHub Release,
// and the npm publish all run on GitHub through .github/workflows/release.yml.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { raiseCompanionPeerFloors } from '../packages/lyra-ui/scripts/check-companion-peer-floors.mjs';
import {
  COMPANION_MANIFESTS,
  stampCompanionManifestsSource,
} from '../packages/lyra-ui/scripts/companion-manifests.mjs';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { checkNodeVersionAtRoot } from './check-node-version.mjs';
import { parseReleaseTag } from './release-integrity.mjs';

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PRIMARY_PACKAGE = '@aceshooting/lyra-ui';
const CDN_PACKAGE = '@aceshooting/lyra-cdn';
const GENERATED_UI_PACKAGE = '@aceshooting/lyra-gen';
const LIVE_PACKAGE = '@aceshooting/lyra-live';
const TRANSLATIONS_PACKAGE = '@aceshooting/lyra-translations';
const MANIFEST_COMPANION_PACKAGES = new Set(COMPANION_MANIFESTS.map((companion) => companion.package));
// Build prerequisites include public declaration and artifact inputs: UI compiles against the map
// companion, translations assembles from UI's dist/translations, docs compiles against UI, live
// chat compiles against UI and Gen, and CDN bundles every companion's built dist.
const BUILD_PREREQUISITES = {
  [CDN_PACKAGE]: [
    GENERATED_UI_PACKAGE,
    '@aceshooting/lyra-docs',
    LIVE_PACKAGE,
    TRANSLATIONS_PACKAGE,
    '@aceshooting/lyra-3d',
  ],
  [PRIMARY_PACKAGE]: ['@aceshooting/lyra-map'],
  [TRANSLATIONS_PACKAGE]: [PRIMARY_PACKAGE],
  '@aceshooting/lyra-docs': [PRIMARY_PACKAGE],
  [GENERATED_UI_PACKAGE]: [PRIMARY_PACKAGE],
  [LIVE_PACKAGE]: [PRIMARY_PACKAGE, GENERATED_UI_PACKAGE],
};

/**
 * Per-package post-bump generators, in dependency order. The bump stamps `since: 'unreleased'`
 * deprecation records with the new version. The metadata history refresh retains immutable
 * published-release snapshots from the fetched tags before regenerating the manifest and inventory.
 * Registration aliases are generated from the initial inventory and analyzed before metadata
 * predicts the final manifest hash. Full registrations then consumes the refreshed export metadata;
 * final analysis and inventory record the stamped surface.
 * The component inventory records each stamped deprecation. LLM
 * references read the regenerated manifest and package metadata, and the built component-quality
 * evidence measures the build that embeds the new version.
 */
export const PACKAGE_GENERATORS = Object.freeze([
  'archive-changelog',
  'package-metadata',
  'manifest',
  'component-inventory',
  'tag-aliases',
  'manifest',
  'component-metadata:history',
  'registrations',
  'manifest',
  'component-inventory',
  'visual-manifest',
  'autoloader-manifest',
  'registration-graph',
  'scoped-definitions',
  'events',
  'testing-event-registry',
  'default-string-slices',
  'translation-slices',
  'locale-manifest',
  'framework-types',
  'design-tokens',
  'manifest:companions',
  'generate-editor-data',
  'build',
  'component-quality',
]);

/**
 * Every generator command, in order, for the packages whose version the bump changed. Released
 * prerequisites run their generators first; unchanged prerequisites only build their existing
 * sources, so a clean checkout works without regenerating unrelated release metadata. A release
 * that includes lyra-ui also synchronizes the plugin versions and regenerates the packaged skill
 * references from the measured component integration ledger. A companion-only release leaves the
 * lyra-ui plugin untouched.
 */
export function releasePreparationSteps(releasedPackageNames) {
  const steps = [];
  const released = new Set(releasedPackageNames);
  const prepared = new Set();
  function prepare(name) {
    if (prepared.has(name)) return;
    for (const prerequisite of BUILD_PREREQUISITES[name] ?? []) prepare(prerequisite);
    if (released.has(name)) {
      for (const script of PACKAGE_GENERATORS) {
        steps.push(['pnpm', ['--filter', name, '--if-present', 'run', script]]);
      }
    } else {
      steps.push(['pnpm', ['--filter', name, 'run', 'build']]);
    }
    prepared.add(name);
  }
  // Prepare the CDN after its bundled packages, Gen after its UI inputs and live chat after Gen.
  const deferred = new Set([GENERATED_UI_PACKAGE, LIVE_PACKAGE, CDN_PACKAGE]);
  for (const name of releasedPackageNames) {
    if (!deferred.has(name)) prepare(name);
  }
  if (releasedPackageNames.includes(PRIMARY_PACKAGE)) {
    steps.push(['node', ['scripts/update-framework-recipe-versions.mjs']]);
    steps.push(['node', ['scripts/sync-plugin-version.mjs']]);
    steps.push(['./package.sh', []]);
  }
  if (released.has(PRIMARY_PACKAGE) || released.has(GENERATED_UI_PACKAGE)) {
    prepare(GENERATED_UI_PACKAGE);
    steps.push(['node', ['packages/lyra-gen/scripts/measure-bundles.mjs', '--refresh-versions']]);
  }
  if (released.has(LIVE_PACKAGE)) prepare(LIVE_PACKAGE);
  if (released.has(CDN_PACKAGE)) prepare(CDN_PACKAGE);
  if (
    !released.has(PRIMARY_PACKAGE) &&
    releasedPackageNames.some((name) => MANIFEST_COMPANION_PACKAGES.has(name))
  ) {
    steps.push(['pnpm', ['--filter', PRIMARY_PACKAGE, '--if-present', 'run', 'manifest:companions']]);
  }
  steps.push(['node', ['scripts/update-readme-status.mjs']]);
  return steps;
}

/** Release preparation must start from a clean tree so the bump commit holds only its own output. */
export function assertCleanWorktree(porcelainStatus) {
  if (porcelainStatus.trim() !== '') {
    throw new Error(
      'Working tree is not clean; refusing to mix unrelated changes into a release commit:\n' +
        `${porcelainStatus.trimEnd()}\nCommit or discard them, then run pnpm release:prepare again.`,
    );
  }
}

/** Publishable packages whose version the bump changed, with their release tags. */
export function releasedPackages(before, after) {
  return after
    .filter((pkg) => !pkg.private && before.get(pkg.directory) !== pkg.version)
    .map((pkg) => ({
      ...pkg,
      previousVersion: before.get(pkg.directory),
      tag: parseReleaseTag(`${path.posix.basename(pkg.directory)}@${pkg.version}`).tag,
    }));
}

export function releaseCommitSubject(packages) {
  return `chore(release): ${packages.map(({ name, version }) => `${name}@${version}`).join(', ')}`;
}

/** What to do after the bump: budgets, the release commit, the qualification dispatches, then Release. */
export function releaseNextSteps(released) {
  return (
    '\nConfirm the version-stamped build still fits every size budget before committing:\n' +
    '  pnpm release:budgets\n' +
    'Review the diff, then commit and push to main:\n' +
    `  git add -A && git commit -m "${releaseCommitSubject(released)}"\n` +
    'Push CI runs on that commit. Dispatch the other three qualification workflows for the same commit\n' +
    '(default inputs; Quality tools must include the A/B benchmark), while origin/main is still that commit:\n' +
    '  gh workflow run test-all-browsers.yml --ref main\n' +
    '  gh workflow run full-engine.yml --ref main\n' +
    '  gh workflow run quality-tools.yml --ref main\n' +
    'Repeat the quick benchmark on this commit with the preceding published UI version and verified archive digest:\n' +
    '  gh workflow run release-quick-benchmark.yml --ref main -f baseline_version="$BASELINE_VERSION" -f baseline_sha256="$BASELINE_SHA256"\n' +
    'After CI, Test All Browsers, the Full browser-engine suite, and Quality tools pass on that commit, run:\n' +
    '  gh workflow run release.yml --ref main'
  );
}

/** Remove Changesets' indentation on blank lines only within the newly generated release. */
export function normalizeReleaseChangelog(text, version) {
  const headings = [...text.matchAll(/^## ([^\r\n]+)\r?$/gmu)];
  const matching = headings.filter((heading) => heading[1] === version);
  if (matching.length !== 1) {
    throw new Error(`Expected exactly one changelog heading for ${version}; found ${matching.length}.`);
  }
  const heading = matching[0];
  const start = heading.index;
  const end = headings[headings.indexOf(heading) + 1]?.index ?? text.length;
  const release = text.slice(start, end).replace(/^[\t ]+(?=\r?$)/gmu, '');
  return text.slice(0, start) + release + text.slice(end);
}

function readWorkspacePackages(root = repoRoot) {
  const packagesRoot = path.join(root, 'packages');
  return readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => existsSync(path.join(packagesRoot, entry.name, 'package.json')))
    .map((entry) => {
      const packageJson = JSON.parse(
        readFileSync(path.join(packagesRoot, entry.name, 'package.json'), 'utf8'),
      );
      return {
        directory: path.posix.join('packages', entry.name),
        name: packageJson.name,
        version: packageJson.version,
        private: packageJson.private === true,
        scripts: packageJson.scripts ?? {},
      };
    });
}

/**
 * Whether a step has anything to run. pnpm needs a full start to find out that an `--if-present` script is
 * absent, and most packages have few of the generators. Asked right before each step, because an earlier
 * one may rewrite a manifest.
 */
export function stepHasScript(args, packages = readWorkspacePackages()) {
  if (!args.includes('--if-present')) return true;
  const name = args[args.indexOf('--filter') + 1];
  const pkg = packages.find((candidate) => candidate.name === name);
  if (!pkg) throw new Error(`Release preparation names an unknown package ${name}.`);
  return Object.hasOwn(pkg.scripts, args.at(-1));
}

function git(args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
}

function run(command, args) {
  console.log(`\n==> ${[command, ...args].join(' ')}`);
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${[command, ...args].join(' ')} exited with status ${result.status}.`);
  }
}

async function main(argv) {
  if (argv.length > 0) throw new Error('usage: pnpm release:prepare');
  // Generated metadata and measured gzip output depend on the exact Node patch.
  await checkNodeVersionAtRoot(repoRoot);
  assertCleanWorktree(git(['status', '--porcelain']));

  git(['fetch', 'origin', 'main', '--tags', '--quiet']);
  const upToDate = spawnSync('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], {
    cwd: repoRoot,
  });
  if (upToDate.status !== 0) {
    throw new Error('HEAD does not contain origin/main; rebase onto origin/main first.');
  }

  const pending = readdirSync(path.join(repoRoot, '.changeset')).filter(
    (file) => file.endsWith('.md') && file !== 'README.md',
  );
  if (pending.length === 0) {
    throw new Error('No pending changesets in .changeset/; run pnpm changeset first.');
  }
  // Parses the pending changesets with Changesets itself and fails closed on a malformed plan.
  run('node', ['scripts/changeset-release-plan.mjs']);

  const before = new Map(readWorkspacePackages().map((pkg) => [pkg.directory, pkg.version]));
  run('pnpm', ['changeset', 'version']);
  const released = releasedPackages(before, readWorkspacePackages());
  if (released.length === 0) {
    throw new Error('pnpm changeset version did not change any publishable package version.');
  }
  for (const { tag } of released) {
    const remoteTag = git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]).trim();
    const localTag = spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], {
      cwd: repoRoot,
    });
    if (remoteTag !== '' || localTag.status === 0) {
      throw new Error(`Release tag '${tag}' already exists; restore the bumped files and investigate.`);
    }
  }

  for (const { directory, version } of released) {
    const changelogPath = path.join(repoRoot, directory, 'CHANGELOG.md');
    const changelog = readFileSync(changelogPath, 'utf8');
    const normalized = normalizeReleaseChangelog(changelog, version);
    if (normalized !== changelog) writeFileSync(changelogPath, normalized);
  }

  // Changesets keeps an in-range companion peer floor, so raise each floor that does not export a
  // companion subpath lyra-ui imports to the bumped companion version (resolvable only now).
  const raisedFloors = await raiseCompanionPeerFloors(repoRoot, new Set(released.map(({ name }) => name)));
  for (const { name, from, to } of raisedFloors) console.log(`\n==> Raised ${name} peer floor: ${from} -> ${to}`);

  // Stamp any `since: 'unreleased'` companion element entries for companions bumped in this release
  // before `manifest:companions`, `generate-editor-data`, and `./package.sh` project them.
  const companionManifestsPath = path.join(repoRoot, 'packages/lyra-ui/scripts/companion-manifests.mjs');
  const companionSource = readFileSync(companionManifestsPath, 'utf8');
  const stampedCompanionSource = stampCompanionManifestsSource(
    companionSource,
    new Map(released.map(({ name, version }) => [name, version])),
  );
  if (stampedCompanionSource !== companionSource) {
    writeFileSync(companionManifestsPath, stampedCompanionSource);
    console.log('\n==> Stamped unreleased companion manifest `since` versions');
  }

  run('pnpm', ['install']);
  for (const [command, args] of releasePreparationSteps(released.map(({ name }) => name))) {
    if (stepHasScript(args)) run(command, args);
  }

  console.log('\n==> Release prepared');
  for (const pkg of released) {
    console.log(`  ${pkg.name}: ${pkg.previousVersion} -> ${pkg.version} (tag ${pkg.tag})`);
  }
  console.log(`\n${git(['status', '--short']).trimEnd()}`);
  console.log(releaseNextSteps(released));
}

if (isMainModule(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(`Release preparation failed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
