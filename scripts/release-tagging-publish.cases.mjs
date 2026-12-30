import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  parseReleaseTag,
  planReleaseTags,
  selectReleaseTarball,
  validateAnnotatedTag,
  validatePublishedManifest,
  validateRebuiltTarballBytes,
  validateTarballIdentity,
  validateWorkflowSource,
  evaluateSiteFreshness,
} from './release-integrity.mjs';
import { changesetPackagePlan, renderChangesetPackagePlan } from './changeset-release-plan.mjs';
import { repoRoot, sha } from './release-integrity-fixtures.mjs';

test('derives per-file package ownership from validated Changesets status JSON', () => {
  const plan = changesetPackagePlan({
    changesets: [
      {
        id: 'single-quoted-frontmatter',
        releases: [
          { name: '@aceshooting/lyra-ui', type: 'major' },
          { name: '@aceshooting/lyra-flags', type: 'patch' },
        ],
      },
      {
        id: 'flags-only',
        releases: [{ name: '@aceshooting/lyra-flags', type: 'minor' }],
      },
      { id: 'valid-empty-changeset', releases: [] },
    ],
  });

  assert.deepEqual(plan, [
    {
      id: 'single-quoted-frontmatter',
      packages: ['@aceshooting/lyra-ui', '@aceshooting/lyra-flags'],
    },
    { id: 'flags-only', packages: ['@aceshooting/lyra-flags'] },
    { id: 'valid-empty-changeset', packages: [] },
  ]);
  assert.equal(
    renderChangesetPackagePlan(plan),
    'single-quoted-frontmatter\t@aceshooting/lyra-ui @aceshooting/lyra-flags\n' +
      'flags-only\t@aceshooting/lyra-flags\n' +
      'valid-empty-changeset\t',
  );
});

test('fails closed on malformed or ambiguous Changesets status entries', () => {
  assert.throws(() => changesetPackagePlan({}), /no changesets array/u);
  assert.throws(
    () =>
      changesetPackagePlan({
        changesets: [
          { id: 'duplicate', releases: [{ name: '@aceshooting/lyra-ui', type: 'major' }] },
          { id: 'duplicate', releases: [{ name: '@aceshooting/lyra-flags', type: 'patch' }] },
        ],
      }),
    /duplicate id/u,
  );
  assert.throws(
    () =>
      changesetPackagePlan({
        changesets: [
          { id: 'bad-type', releases: [{ name: '@aceshooting/lyra-ui', type: 'breaking' }] },
        ],
      }),
    /invalid release type/u,
  );
});

test('hosted release planning retains committed changesets in an exact detached checkout', () => {
  const workspace = mkdtempSync(path.join(tmpdir(), 'lyra-detached-release-plan-'));
  const checkout = path.join(workspace, 'checkout');
  const bin = path.join(workspace, 'bin');
  const git = (args) => {
    const result = spawnSync('git', args, { cwd: checkout, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    for (const directory of ['scripts', 'packages/lyra-ui/scripts', 'packages/fixture', '.changeset']) {
      mkdirSync(path.join(checkout, directory), { recursive: true });
    }
    mkdirSync(bin);
    for (const file of ['scripts/changeset-release-plan.mjs', 'packages/lyra-ui/scripts/is-main-module.mjs']) {
      copyFileSync(path.join(repoRoot, file), path.join(checkout, file));
    }
    writeFileSync(path.join(checkout, 'package.json'), JSON.stringify({ name: 'release-fixture', private: true }));
    writeFileSync(path.join(checkout, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    writeFileSync(path.join(checkout, 'packages/fixture/package.json'), JSON.stringify({
      name: 'release-fixture-package', version: '1.0.0',
    }));
    writeFileSync(path.join(checkout, '.changeset/config.json'), JSON.stringify({
      baseBranch: 'main', changelog: false, commit: false, fixed: [], linked: [],
      access: 'public', updateInternalDependencies: 'patch', ignore: [],
    }));
    writeFileSync(path.join(checkout, '.changeset/already-committed.md'),
      "---\n'release-fixture-package': minor\n---\n\nCommitted pending release.\n");
    const changesetCli = fileURLToPath(import.meta.resolve('@changesets/cli/bin.js'));
    // Run the installed Changesets CLI, stopping release:prepare before any version or build writes.
    writeFileSync(path.join(bin, 'pnpm'), `#!/usr/bin/env node
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const command = args[0] === 'changeset'
  ? [${JSON.stringify(changesetCli)}, ...args.slice(1)]
  : args.length === 1 && args[0] === 'release:prepare'
    ? ['scripts/changeset-release-plan.mjs'] : null;
if (!command) process.exit(72);
const result = spawnSync(process.execPath, command, { stdio: 'inherit' });
process.exit(result.status ?? 1);
`, { mode: 0o755 });
    git(['init', '--initial-branch=main']);
    git(['config', 'user.name', 'Release fixture']);
    git(['config', 'user.email', 'release@example.invalid']);
    git(['add', '.']);
    git(['commit', '-m', 'Committed pending release']);
    const dispatchSha = git(['rev-parse', 'HEAD']);
    git(['update-ref', 'refs/remotes/origin/main', dispatchSha]);
    git(['checkout', '--detach', dispatchSha]);
    git(['branch', '-D', 'main']);
    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, GITHUB_SHA: dispatchSha };
    const missingBase = spawnSync(process.execPath, ['scripts/changeset-release-plan.mjs'], {
      cwd: checkout, env, encoding: 'utf8',
    });
    assert.equal(missingBase.status, 1);
    assert.equal(missingBase.stdout, '', 'failure diagnostics must not become TSV output');
    assert.match(missingBase.stderr, /Failed to find where HEAD diverged from "main"/u);

    const workflow = readFileSync(path.join(repoRoot, '.github/workflows/prepare-artifacts.yml'), 'utf8');
    const releaseStep = /      - name: Prepare release source from pending changesets\n        if: inputs.mode == 'release' && inputs.candidateSha == ''\n        run: \|\n(?<commands>(?:          .*\n)+)/u.exec(workflow);
    assert.ok(releaseStep, 'the hosted release step must expose its exact checkout preparation');
    const commands = releaseStep.groups.commands.replace(/^          /gmu, '');
    const runReleaseStep = (sourceSha) => spawnSync('bash', ['-euo', 'pipefail', '-c', commands], {
      cwd: checkout, env: { ...env, GITHUB_SHA: sourceSha }, encoding: 'utf8',
    });
    for (const existingMain of [false, true]) {
      const prepared = runReleaseStep(dispatchSha);
      assert.equal(prepared.status, 0, prepared.stderr);
      assert.equal(prepared.stdout, 'already-committed\trelease-fixture-package\n',
        `all pending changesets remain visible with existing main=${existingMain}`);
      assert.equal(git(['rev-parse', 'HEAD']), dispatchSha);
      assert.equal(git(['rev-parse', 'refs/heads/main']), dispatchSha);
      assert.equal(git(['branch', '--show-current']), '', 'HEAD remains detached');
      assert.equal(git(['status', '--porcelain']), '', 'planning does not mutate tracked source');
    }

    git(['commit', '--allow-empty', '-m', 'Different source commit']);
    const otherSha = git(['rev-parse', 'HEAD']);
    for (const requestedSha of [dispatchSha, otherSha]) {
      const rejected = runReleaseStep(requestedSha);
      assert.notEqual(rejected.status, 0, 'mismatched HEAD or existing main must fail');
      assert.equal(rejected.stdout, '', 'rejected source must not reach release planning');
      assert.equal(git(['rev-parse', 'HEAD']), otherSha);
      assert.equal(git(['rev-parse', 'refs/heads/main']), dispatchSha, 'existing main is never overwritten');
      assert.equal(git(['status', '--porcelain']), '');
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('resolves only supported release tags', () => {
  assert.deepEqual(parseReleaseTag('lyra-ui@8.1.0'), {
    tag: 'lyra-ui@8.1.0',
    directory: 'packages/lyra-ui',
    packageName: '@aceshooting/lyra-ui',
    version: '8.1.0',
  });
  assert.deepEqual(parseReleaseTag('lyra-flags@1.4.1'), {
    tag: 'lyra-flags@1.4.1',
    directory: 'packages/lyra-flags',
    packageName: '@aceshooting/lyra-flags',
    version: '1.4.1',
  });
  assert.deepEqual(parseReleaseTag('lyra-docs@0.1.0'), {
    tag: 'lyra-docs@0.1.0',
    directory: 'packages/lyra-docs',
    packageName: '@aceshooting/lyra-docs',
    version: '0.1.0',
  });
  assert.deepEqual(parseReleaseTag('lyra-gen@0.1.0'), {
    tag: 'lyra-gen@0.1.0', directory: 'packages/lyra-gen',
    packageName: '@aceshooting/lyra-gen', version: '0.1.0',
  });
  assert.deepEqual(parseReleaseTag('lyra-live@0.1.0'), {
    tag: 'lyra-live@0.1.0', directory: 'packages/lyra-live',
    packageName: '@aceshooting/lyra-live', version: '0.1.0',
  });
  assert.throws(
    () => parseReleaseTag('other@1.0.0'),
    /Unsupported release tag/
  );
  assert.throws(() => parseReleaseTag('lyra-ui@8'), /Unsupported release tag/);
  assert.throws(() => parseReleaseTag('lyra-ui@8.1.0-beta.1'), /stable/);
  assert.throws(() => parseReleaseTag('lyra-ui@8.1.0+rebuild.1'), /stable/);
});

test('release workflows accept the document companion and reject unsupported tag forms', () => {
  const release = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(release, /options:\n(?:          - [^\n]+\n)*          - lyra-docs\n/u);
  const verification = readFileSync(path.join(repoRoot, '.github/workflows/release-verification.yml'), 'utf8');
  const resolveStep = verification.match(/- name: Resolve release tag[\s\S]*?        run: \|\n([\s\S]*?)(?=\n      - name: Checkout)/u)?.[1];
  assert.ok(resolveStep, 'the pre-checkout tag guard must exist');
  const script = resolveStep.replace(/^          /gmu, '');
  for (const [tag, accepted] of [
    ['lyra-ui@25.6.1', true],
    ['lyra-flags@2.3.0', true],
    ['lyra-docs@0.1.0', true],
    ['lyra-gen@0.1.0', true],
    ['lyra-gen@0.1.0-beta.1', false],
    ['lyra-gen@0.1.0+meta', false],
    ['lyra-gen@00.1.0', false],
    ['lyra-live@0.1.0', true],
    ['lyra-live@0.1.0-beta.1', false],
    ['lyra-ide@27.0.0', true],
    ['lyra-translations@27.0.0', true],
    ['lyra-map@1.0.0', true],
    ['lyra-map@1.0.0-beta.1', false],
    ['lyra-map@1.0.0+meta', false],
    ['lyra-map@01.0.0', false],
    ['lyra-3d@1.0.0', true],
    ['lyra-3d@1.0.0-beta.1', false],
    ['lyra-3d@01.0.0', false],
    ['lyra-docs@0.1.0-beta.1', false],
    ['lyra-docs@0.1.0+rebuild.1', false],
    ['lyra-docs@00.1.0', false],
    ['lyra-other@0.1.0', false],
    ['refs/tags/lyra-docs@0.1.0', false],
  ]) {
    const result = spawnSync('bash', ['-c', script], {
      env: { ...process.env, REQUESTED_TAG: tag, GITHUB_OUTPUT: '/dev/null' },
      encoding: 'utf8',
    });
    assert.equal(result.status === 0, accepted, `${tag}: ${result.stdout}${result.stderr}`);
    if (accepted) assert.equal(parseReleaseTag(tag).tag, tag);
    else assert.throws(() => parseReleaseTag(tag), /Unsupported release tag/u);
  }
});

test('initial document release selects its existing version without releasing another package', () => {
  const docs = { directory: 'packages/lyra-docs', name: '@aceshooting/lyra-docs', version: '0.1.0' };
  const packages = [
    { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '25.6.1' },
    docs,
  ];
  const plan = planReleaseTags({ packages, existingTags: [], selection: 'lyra-docs' });
  assert.deepEqual(plan, [parseReleaseTag('lyra-docs@0.1.0')]);
  assert.deepEqual(validateTarballIdentity(docs, plan[0]), { name: docs.name, version: docs.version });
  assert.throws(() => validateTarballIdentity({ ...docs, version: '0.1.1' }, plan[0]), /does not match tag version/u);
  assert.throws(() => validateTarballIdentity({ ...docs, name: '@aceshooting/lyra-ui' }, plan[0]), /does not match tag package/u);
  assert.throws(() => planReleaseTags({ packages, existingTags: ['lyra-docs@0.1.0'], selection: 'lyra-docs' }), /already exists/u);
});

test('every release tarball manifest must be the published manifest of its tagged package', () => {
  for (const directory of readdirSync(path.join(repoRoot, 'packages'))) {
    const file = path.join(repoRoot, 'packages', directory, 'package.json');
    if (!existsSync(file)) continue;
    const source = JSON.parse(readFileSync(file, 'utf8'));
    const { scripts, devDependencies, packageManager, ...published } = source;
    assert.ok(scripts && devDependencies && packageManager, `${directory} declares contributor-only fields`);
    assert.equal(validatePublishedManifest(published, source), published);
    assert.throws(() => validatePublishedManifest(source, source), /contributor-only 'scripts'/u, directory);
    const { exports: _exports, ...withoutExports } = published;
    assert.throws(() => validatePublishedManifest(withoutExports, source), /lacks required 'exports'/u, directory);
  }
});

test('initial generated-UI release selects its existing independent version only', () => {
  const gen = { directory: 'packages/lyra-gen', name: '@aceshooting/lyra-gen', version: '0.1.0' };
  const packages = [gen, { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '30.2.0' }];
  const plan = planReleaseTags({ packages, existingTags: [], selection: 'lyra-gen' });
  assert.deepEqual(plan, [parseReleaseTag('lyra-gen@0.1.0')]);
  assert.deepEqual(validateTarballIdentity(gen, plan[0]), { name: gen.name, version: gen.version });
  assert.throws(() => validateTarballIdentity({ ...gen, version: '0.1.1' }, plan[0]), /does not match tag version/u);
  assert.throws(() => planReleaseTags({ packages, existingTags: ['lyra-gen@0.1.0'], selection: 'lyra-gen' }), /already exists/u);
  const release = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(release, /options:\n(?:          - [^\n]+\n)*          - lyra-gen\n/u);
});

test('initial live-chat release selects its existing independent version only', () => {
  const live = { directory: 'packages/lyra-live', name: '@aceshooting/lyra-live', version: '0.1.0' };
  const packages = [live, { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '38.0.0' }];
  const plan = planReleaseTags({ packages, existingTags: [], selection: 'lyra-live' });
  assert.deepEqual(plan, [parseReleaseTag('lyra-live@0.1.0')]);
  assert.deepEqual(validateTarballIdentity(live, plan[0]), { name: live.name, version: live.version });
  assert.throws(() => validateTarballIdentity({ ...live, name: '@aceshooting/lyra-gen' }, plan[0]), /does not match tag package/u);
  assert.throws(() => planReleaseTags({ packages, existingTags: ['lyra-live@0.1.0'], selection: 'lyra-live' }), /already exists/u);
  const release = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(release, /options:\n(?:          - [^\n]+\n)*          - lyra-live\n/u);
});

test('initial map release selects and validates only its own stable package', () => {
  const map = { directory: 'packages/lyra-map', name: '@aceshooting/lyra-map', version: '1.0.0' };
  const packages = [map, { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '29.0.0' }];
  const plan = planReleaseTags({ packages, existingTags: [], selection: 'lyra-map' });
  assert.deepEqual(plan, [{ tag: 'lyra-map@1.0.0', directory: map.directory, packageName: map.name, version: map.version }]);
  assert.deepEqual(validateTarballIdentity(map, plan[0]), { name: map.name, version: map.version });
  assert.throws(() => validateTarballIdentity({ ...map, version: '1.0.1' }, plan[0]), /does not match tag version/u);
  assert.throws(() => validateTarballIdentity({ ...map, name: '@aceshooting/lyra-ui' }, plan[0]), /does not match tag package/u);
  assert.throws(() => planReleaseTags({ packages, existingTags: ['lyra-map@1.0.0'], selection: 'lyra-map' }), /already exists/u);
  const release = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(release, /options:\n(?:          - [^\n]+\n)*          - lyra-map\n/u);
});

test('initial 3D release selects and validates only its own stable package', () => {
  const engines = { directory: 'packages/lyra-3d', name: '@aceshooting/lyra-3d', version: '1.0.0' };
  const packages = [engines, { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '30.0.0' }];
  const plan = planReleaseTags({ packages, existingTags: [], selection: 'lyra-3d' });
  assert.deepEqual(plan, [{ tag: 'lyra-3d@1.0.0', directory: engines.directory, packageName: engines.name, version: engines.version }]);
  assert.deepEqual(validateTarballIdentity(engines, plan[0]), { name: engines.name, version: engines.version });
  assert.throws(() => validateTarballIdentity({ ...engines, name: '@aceshooting/lyra-map' }, plan[0]), /does not match tag package/u);
  assert.throws(() => planReleaseTags({ packages, existingTags: ['lyra-3d@1.0.0'], selection: 'lyra-3d' }), /already exists/u);
  assert.throws(
    () => planReleaseTags({ packages: [{ ...engines, version: '1.0.0-unreleased' }], existingTags: [], selection: 'all' }),
    /Unsupported release tag/u,
  );
  const release = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(release, /options:\n(?:          - [^\n]+\n)*          - lyra-3d\n/u);
});

test('freshness dispatch is isolated and only follows real UI or flags publication', () => {
  const publish = readFileSync(path.join(repoRoot, '.github/workflows/publish.yml'), 'utf8');
  const dispatch = publish.slice(publish.indexOf('\n  dispatch-freshness:'));
  assert.match(dispatch, /needs: \[verify, confirm-registry\]/u);
  assert.match(dispatch, /needs\['confirm-registry'\]\.result == 'success'/u);
  assert.match(dispatch, /github\.event_name == 'release' \|\| inputs\.dry_run != true/u);
  assert.match(dispatch, /startsWith\(needs\.verify\.outputs\.tag, 'lyra-ui@'\) \|\| startsWith\(needs\.verify\.outputs\.tag, 'lyra-flags@'\)/u);
  const condition = dispatch.match(/    if: \$\{\{ (.*) \}\}/u)[1];
  const shouldDispatch = new Function('needs', 'github', 'inputs', 'startsWith', `return (${condition});`);
  for (const event of ['release', 'workflow_dispatch']) {
    for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
      for (const tag of ['lyra-ui@28.1.4', 'lyra-flags@2.3.0', 'lyra-docs@0.5.1', 'lyra-ide@28.1.4', 'lyra-translations@28.1.4']) {
        for (const dryRun of [false, true]) {
          assert.equal(shouldDispatch({ 'confirm-registry': { result }, verify: { outputs: { tag } } }, { event_name: event }, { dry_run: dryRun }, (value, prefix) => value.startsWith(prefix)),
            result === 'success' && (event === 'release' || !dryRun) && /^(?:lyra-ui|lyra-flags)@/u.test(tag));
        }
      }
    }
  }
  assert.match(dispatch, /permissions:\n      actions: write\n    steps:/u);
  assert.doesNotMatch(dispatch, /checkout@|npm |pnpm|id-token|contents:|secrets\.|environment:|download-artifact/u);
  const freshness = readFileSync(path.join(repoRoot, '.github/workflows/release-feed-freshness.yml'), 'utf8');
  assert.doesNotMatch(freshness, /workflow_run|id-token|actions: write|secrets\./u);
  assert.match(freshness, /permissions:\n  contents: read/u);
  assert.match(freshness, /ref: main\n          persist-credentials: false/u);
});

test('binds privileged workflow context to the requested peeled tag', () => {
  assert.deepEqual(
    validateWorkflowSource({
      tag: 'lyra-ui@8.1.0',
      eventName: 'workflow_dispatch',
      githubRef: 'refs/tags/lyra-ui@8.1.0',
      githubSha: sha,
      tagCommitSha: sha,
    }),
    {
      tag: 'lyra-ui@8.1.0',
      commitSha: sha,
      ref: 'refs/tags/lyra-ui@8.1.0',
      eventName: 'workflow_dispatch',
    }
  );
  assert.throws(
    () =>
      validateWorkflowSource({
        tag: 'lyra-ui@8.1.0',
        eventName: 'workflow_dispatch',
        githubRef: 'refs/heads/main',
        githubSha: sha,
        tagCommitSha: sha,
      }),
    /Dispatch the workflow with --ref 'lyra-ui@8.1.0'/
  );
  assert.throws(
    () =>
      validateWorkflowSource({
        tag: 'lyra-ui@8.1.0',
        eventName: 'workflow_dispatch',
        githubRef: 'refs/tags/lyra-ui@8.1.0',
        githubSha: 'f'.repeat(40),
        tagCommitSha: sha,
      }),
    /does not match tag/
  );
  assert.throws(
    () =>
      validateWorkflowSource({
        tag: 'lyra-ui@8.1.0',
        eventName: 'pull_request',
        githubRef: 'refs/tags/lyra-ui@8.1.0',
        githubSha: sha,
        tagCommitSha: sha,
      }),
    /not permitted/
  );
});

test('requires an annotated tag whose peeled commit is the checkout', () => {
  assert.deepEqual(
    validateAnnotatedTag({
      tag: 'lyra-ui@8.1.0',
      objectType: 'tag',
      checkoutSha: sha,
      tagCommitSha: sha,
    }),
    { tag: 'lyra-ui@8.1.0', commitSha: sha }
  );
  assert.throws(
    () =>
      validateAnnotatedTag({
        tag: 'lyra-ui@8.1.0',
        objectType: 'commit',
        checkoutSha: sha,
        tagCommitSha: sha,
      }),
    /must be annotated/
  );
  assert.throws(
    () =>
      validateAnnotatedTag({
        tag: 'lyra-ui@8.1.0',
        objectType: 'tag',
        checkoutSha: sha,
        tagCommitSha: 'f'.repeat(40),
      }),
    /does not match tag/
  );
});

test('requires exactly one release tarball and verifies its package identity', () => {
  assert.equal(selectReleaseTarball(['/tmp/a.tgz']), '/tmp/a.tgz');
  assert.throws(() => selectReleaseTarball([]), /exactly one/);
  assert.throws(
    () => selectReleaseTarball(['/tmp/a.tgz', '/tmp/b.tgz']),
    /exactly one/
  );

  const expected = parseReleaseTag('lyra-ui@8.1.0');
  assert.deepEqual(
    validateTarballIdentity(
      { name: '@aceshooting/lyra-ui', version: '8.1.0' },
      expected
    ),
    { name: '@aceshooting/lyra-ui', version: '8.1.0' }
  );
  assert.throws(
    () =>
      validateTarballIdentity(
        { name: '@aceshooting/lyra-flags', version: '8.1.0' },
        expected
      ),
    /package name/
  );
  assert.throws(
    () =>
      validateTarballIdentity(
        { name: '@aceshooting/lyra-ui', version: '8.0.0' },
        expected
      ),
    /package version/
  );
});

test('requires the downloaded release tarball to byte-match a tagged-source rebuild', () => {
  assert.deepEqual(
    validateRebuiltTarballBytes(
      Buffer.from('same tarball'),
      Buffer.from('same tarball')
    ),
    { byteLength: 12 }
  );
  assert.throws(
    () =>
      validateRebuiltTarballBytes(
        Buffer.from('release'),
        Buffer.from('rebuilt')
      ),
    /does not byte-match the exact tagged-source rebuild/
  );
  assert.throws(
    () => validateRebuiltTarballBytes('release', Buffer.from('rebuilt')),
    /requires two Buffer values/
  );
});

test('release workflows verify tagged-source bytes without exposing protected credentials', () => {
  const reusableVerification = readFileSync(
    path.join(repoRoot, '.github/workflows/release-verification.yml'),
    'utf8'
  );
  const publishWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/publish.yml'),
    'utf8'
  );
  const signWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/sign-release.yml'),
    'utf8'
  );

  const protectedPublish = publishWorkflow.slice(
    publishWorkflow.indexOf('\n  publish:\n')
  );
  const protectedSign = signWorkflow.slice(signWorkflow.indexOf('\n  sign:\n'));

  for (const caller of [publishWorkflow, signWorkflow]) {
    const workflow = `${reusableVerification}\n${caller}`;
    assert.match(workflow, /persist-credentials: false/);
    assert.match(workflow, /validate-workflow-source/);
    assert.match(workflow, /wait-ci/);
    assert.match(workflow, /wait-test-all-browsers/);
    assert.match(workflow, /wait-full-engine/);
    assert.match(workflow, /wait-quality-tools/);
    assert.match(workflow, /validate-tarball/);
    assert.match(workflow, /compare-rebuild/);
    assert.match(workflow, /Upload byte-verified tarball/);
    assert.match(workflow, /Download byte-verified tarball/);
    assert.match(workflow, /EXPECTED_SHA256/);
    assert.match(workflow, /tag_sha:/);
    assert.match(workflow, /git ls-remote --tags/);
    assert.match(
      workflow,
      /gh release upload "\$TAG" "\$TARBALL"[^\n]+--clobber/
    );
    assert.match(workflow, /release-roundtrip/);
    assert.match(workflow, /retention-days: 14/);
    assert.match(workflow, /\.sigstore\.json/);
    assert.match(workflow, /intoto="\$TARBALL\.intoto\.jsonl"/);
    assert.match(
      workflow,
      /gh release upload "\$TAG" "\$provenance" "\$intoto"[^\n]+--clobber/
    );
    assert.ok(
      workflow.indexOf('compare-rebuild') <
        workflow.indexOf('actions/upload-artifact@')
    );
    assert.ok(
      workflow.indexOf('Rebind release tag and tarball after approval') <
        workflow.indexOf('actions/attest@')
    );
    assert.ok(
      workflow.indexOf('Verify transferred artifact digest') <
        workflow.indexOf('actions/attest@')
    );
  }

  for (const protectedJob of [protectedPublish, protectedSign]) {
    assert.match(protectedJob, /environment: npm-publish/);
    assert.doesNotMatch(
      protectedJob,
      /actions\/checkout@|pnpm\/action-setup|pnpm install/
    );
    assert.doesNotMatch(protectedJob, /scripts\/release-integrity\.mjs/);
  }

  assert.match(
    publishWorkflow,
    /npm publish "\$TARBALL" --access public --dry-run/
  );
  assert.match(publishWorkflow, /npm publish "\$TARBALL" --access public\n/);
  assert.ok(
    publishWorkflow.indexOf('actions/attest@') <
      publishWorkflow.indexOf('npm publish "$TARBALL"')
  );
});

test('checkout-free publishing uses the Node version exported by tagged-source verification', () => {
  const verification = readFileSync(
    path.join(repoRoot, '.github/workflows/release-verification.yml'), 'utf8',
  );
  const publish = readFileSync(path.join(repoRoot, '.github/workflows/publish.yml'), 'utf8');
  const protectedPublish = publish.slice(publish.indexOf('\n  publish:\n'));
  const workflowOutputs = verification.slice(0, verification.indexOf('\njobs:'));
  const verificationJob = verification.slice(verification.indexOf('\n  verify:\n'));

  assert.match(workflowOutputs, /node_version:\n\s+description: [^\n]+\n\s+value: \$\{\{ jobs\.verify\.outputs\.node_version \}\}/u);
  assert.match(verificationJob, /node_version: \$\{\{ steps\.node\.outputs\['node-version'\] \}\}/u);
  assert.match(verificationJob, /- uses: actions\/setup-node@[^\n]+\n\s+id: node\n\s+with:\n\s+node-version-file: \.nvmrc/u);
  assert.ok(verificationJob.indexOf('actions/checkout@') < verificationJob.indexOf('actions/setup-node@'));
  assert.match(protectedPublish, /node-version: \$\{\{ needs\.verify\.outputs\.node_version \}\}/u);
  assert.doesNotMatch(protectedPublish, /node-version-file:|actions\/checkout@|pnpm\/action-setup|pnpm install/u);
  assert.doesNotMatch(protectedPublish, /node-version: ['"]?v?\d/u,
    'publishing must inherit the verified runtime, not duplicate the repository version pin');
});

test('release packing gates every budgeted archive before collecting assets', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  const pack = workflow.slice(workflow.indexOf('\n  pack:\n'), workflow.indexOf('\n  release:\n'));
  const gate = /            case "\$name" in\n[\s\S]*?\n            esac\n/u.exec(pack)?.[0];
  assert.ok(gate, 'the archive gates must be scoped to the actual package identity');
  assert.ok(pack.indexOf(gate) > pack.indexOf('if [[ "${#tarballs[@]}" -ne 1'),
    'the gate must consume the uniquely selected archive');
  assert.ok(pack.indexOf(gate) < pack.indexOf('validate-tarball --tag "$tag"'),
    'archive budgets must pass before identity confirmation and asset collection');
  assert.ok(pack.indexOf(gate) < pack.indexOf('Upload release assets'),
    'rejected archives must never reach upload');

  const script = [
    'node() { printf \'%s\\n\' "$@"; return "$CHECKER_STATUS"; }',
    'name="$PACKAGE_NAME"',
    'tarballs=("archive with spaces.tgz")',
    gate,
    'printf \'assets-allowed\\n\'',
  ].join('\n');
  const budgeted = [...readFileSync(path.join(repoRoot, 'scripts/check-companion-package-sizes.mjs'), 'utf8')
    .matchAll(/\{ name: '(@aceshooting\/[^']+)', directory: '[^']+', prepare:/gu)].map((match) => match[1]);
  const published = readdirSync(path.join(repoRoot, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(repoRoot, 'packages', entry.name, 'package.json')))
    .map((entry) => JSON.parse(readFileSync(path.join(repoRoot, 'packages', entry.name, 'package.json'), 'utf8')))
    .filter((manifest) => !manifest.private).map((manifest) => manifest.name);
  assert.ok(budgeted.length >= 6);
  for (const packageName of [...published, '@aceshooting/lyra-unknown']) {
    for (const checkerStatus of [0, 1]) {
      const result = spawnSync('bash', ['-euo', 'pipefail', '-c', script], {
        env: { ...process.env, PACKAGE_NAME: packageName, CHECKER_STATUS: String(checkerStatus) },
        encoding: 'utf8',
      });
      const isUi = packageName === '@aceshooting/lyra-ui';
      if (!published.includes(packageName)) {
        assert.equal(result.status, 1, 'a package without a size rule must stop the release');
        assert.doesNotMatch(result.stdout, /assets-allowed/u);
        continue;
      }
      const gated = isUi || budgeted.includes(packageName);
      const expectedStatus = gated ? checkerStatus : 0;
      assert.equal(result.status, expectedStatus, `${packageName}: ${result.stdout}${result.stderr}`);
      const checked = gated
        ? `packages/lyra-ui/scripts/check-package-size.mjs\n${isUi ? '' : `--package\n${packageName}\n`}--tarball\narchive with spaces.tgz\n`
        : '';
      assert.equal(result.stdout, checked + (expectedStatus === 0 ? 'assets-allowed\n' : ''),
        'the exact selected archive must be checked once, and any rejection must stop asset collection');
    }
  }
});

test('release workflow qualifies the exact main commit before tagging, releasing, and publishing', () => {
  const releaseWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/release.yml'),
    'utf8'
  );
  const job = (name, next) =>
    releaseWorkflow.slice(
      releaseWorkflow.indexOf(`\n  ${name}:\n`),
      next ? releaseWorkflow.indexOf(`\n  ${next}:\n`) : undefined
    );
  const plan = job('plan', 'pack');
  const pack = job('pack', 'release');
  const release = job('release');

  const triggers = releaseWorkflow.slice(
    releaseWorkflow.indexOf('\non:\n'),
    releaseWorkflow.indexOf('\npermissions:\n')
  );
  assert.match(triggers, /^\non:\n  workflow_dispatch:\n/);
  assert.doesNotMatch(triggers, /\n  (push|release|schedule|pull_request|workflow_run):/);
  assert.match(releaseWorkflow, /\npermissions:\n  contents: read\n/);
  for (const uses of releaseWorkflow.match(/uses: \S+/g) ?? []) {
    assert.match(uses, /@[0-9a-f]{40}$/u, `${uses} must be pinned to a commit SHA`);
  }

  // Plan: main only, unreleased tags from committed versions, all four gates on the exact SHA.
  assert.match(plan, /"\$GITHUB_REF" != "refs\/heads\/main"/);
  assert.match(plan, /release-integrity\.mjs plan-release/);
  assert.match(
    plan,
    /wait-ci[\s\S]*--sha "\$SHA" --workflow ci\.yml[\s\S]*wait-test-all-browsers[\s\S]*--sha "\$SHA" --workflow test-all-browsers\.yml[\s\S]*wait-full-engine[\s\S]*--sha "\$SHA" --workflow full-engine\.yml[\s\S]*wait-quality-tools[\s\S]*--sha "\$SHA" --workflow quality-tools\.yml/
  );
  assert.doesNotMatch(plan, /contents: write|actions: write/);

  // Pack: credential-free, pinned toolchain, the same pack command the publish rebuild compares.
  assert.match(pack, /persist-credentials: false/);
  assert.match(pack, /node-version-file: \.nvmrc/);
  assert.match(pack, /pnpm install --frozen-lockfile/);
  assert.match(pack, /pnpm --filter "\$name" --fail-if-no-match pack --pack-destination/);
  assert.match(pack, /check:component-quality:built/);
  assert.match(pack, /validate-tarball --tag "\$tag"/);
  assert.match(pack, /collect-release-assets[\s\S]*--sha "\$GITHUB_SHA"/);
  const assetHelper = readFileSync(path.join(repoRoot, 'scripts/release-artifacts.mjs'), 'utf8');
  assert.match(assetHelper, /'lyra-ui': \['custom-elements\.json', 'llms\.txt', 'llms-full\.txt'\]/);
  assert.match(assetHelper, /\['CHANGELOG\.md', \.\.\.releaseReferenceFiles\(packageDirectory\)\]/);
  assert.match(pack, /git diff --exit-code/);
  assert.doesNotMatch(pack, /contents: write|GH_TOKEN/);

  // Release: no checkout or repository script under the write token; atomic annotated tags on
  // the qualified SHA, then releases, then an explicit publish dispatch on each tag.
  assert.match(release, /needs: \[plan, pack\]/);
  assert.doesNotMatch(release, /actions\/checkout@|pnpm |scripts\//);
  const tag = release.indexOf('git tag -a "$tag" -m "Release $tag" "$SHA"');
  const pushTags = release.indexOf('git push --atomic origin');
  const createRelease = release.indexOf('gh release create "$tag"');
  const dispatch = release.indexOf(
    'gh workflow run publish.yml --repo "$GITHUB_REPOSITORY" --ref "$tag" -f tag="$tag"'
  );
  assert.ok(tag > 0 && tag < pushTags);
  assert.ok(pushTags < createRelease);
  assert.ok(createRelease < dispatch);
  assert.match(release, /--verify-tag/);

  const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /`@aceshooting\/lyra-ui` is published at/);
  assert.match(readme, /source is versioned at/);

  const ciWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  // The lint lanes run the tag-reading component-metadata gate.
  const lintLanes = ciWorkflow.slice(
    ciWorkflow.indexOf('\n  lint_lane:'),
    ciWorkflow.indexOf('\n  lint:')
  );
  assert.match(lintLanes, /fetch-depth: 0/);
});

test('release planning tags only unreleased stable package versions', () => {
  const packages = [
    { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '22.0.0', private: false },
    { directory: 'packages/lyra-flags', name: '@aceshooting/lyra-flags', version: '2.3.0', private: false },
    { directory: 'packages/tooling', name: 'tooling', version: '1.0.0', private: true },
  ];
  const existingTags = ['lyra-ui@21.2.0', 'lyra-flags@2.3.0'];
  assert.deepEqual(
    planReleaseTags({ packages, existingTags }).map(({ tag }) => tag),
    ['lyra-ui@22.0.0']
  );
  assert.deepEqual(
    planReleaseTags({ packages, existingTags, selection: 'lyra-ui' }).map(({ tag }) => tag),
    ['lyra-ui@22.0.0']
  );
  assert.throws(
    () => planReleaseTags({ packages, existingTags, selection: 'lyra-flags' }),
    /'lyra-flags@2\.3\.0' already exists/u
  );
  assert.throws(
    () => planReleaseTags({ packages, existingTags: [...existingTags, 'lyra-ui@22.0.0'] }),
    /nothing to release/u
  );
  assert.throws(
    () => planReleaseTags({ packages, existingTags, selection: 'tooling' }),
    /Unknown release package/u
  );
  assert.throws(
    () =>
      planReleaseTags({
        packages: [{ ...packages[0], version: '22.0.0-next.1' }],
        existingTags,
      }),
    /Unsupported release tag/u
  );
  assert.throws(
    () =>
      planReleaseTags({
        packages: [{ ...packages[0], name: '@aceshooting/other' }],
        existingTags,
      }),
    /does not match tag package/u
  );
});

// The published upgrade feed lagging npm was reported twice, from two different consumer projects,
// on two consecutive releases. Both shapes are pinned here because they fail differently: a stale
// `latest` misleads a reader who diffs from it, while a missing `releases` entry defeats even a
// reader who ignores `latest` and scans the array. The real 11.1.0 report hit BOTH at once.
test('treats a published upgrade feed that lags npm as an incomplete release', () => {
  const fresh = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.3.0',
    npmDistTagLatest: '11.3.0',
    changelog: { latest: '11.3.0', releases: [{ version: '11.3.0' }, { version: '11.2.0' }] },
  });
  assert.deepEqual(fresh, { fresh: true, problems: [] });

  // The exact shape reported for 11.1.0: absent from `latest` AND from `releases`.
  const lagging = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.1.0',
    npmDistTagLatest: '11.1.0',
    changelog: { latest: '11.0.0', releases: [{ version: '11.0.0' }] },
  });
  assert.equal(lagging.fresh, false);
  assert.equal(lagging.problems.length, 2);
  assert.match(lagging.problems[0], /"latest" is 11\.0\.0, expected 11\.1\.0/);
  assert.match(lagging.problems[1], /"releases" contains no entry for 11\.1\.0/);

  // A feed whose `latest` is right but whose array is missing the entry is still not fresh --
  // a consumer reading release notes between two versions finds nothing to read.
  const partial = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.3.0',
    npmDistTagLatest: '11.3.0',
    changelog: { latest: '11.3.0', releases: [{ version: '11.2.0' }] },
  });
  assert.equal(partial.fresh, false);
  assert.equal(partial.problems.length, 1);

  // npm itself not having the version yet is reported distinctly from the feed being stale, so a
  // maintainer can tell "publish CI has not finished" from "the site was never deployed".
  const npmBehind = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.3.0',
    npmDistTagLatest: '11.2.0',
    changelog: { latest: '11.3.0', releases: [{ version: '11.3.0' }] },
  });
  assert.equal(npmBehind.fresh, false);
  assert.match(npmBehind.problems[0], /npm dist-tags\.latest .* is 11\.2\.0, expected 11\.3\.0/);

  // The component catalog rides the same deploy and was caught a release behind npm at the same
  // time -- the third instance of one root cause. Checked here so it is not reported a fourth time.
  const staleCatalog = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.3.0',
    npmDistTagLatest: '11.3.0',
    changelog: { latest: '11.3.0', releases: [{ version: '11.3.0' }] },
    catalogVersion: '11.2.0+sha256.51be72f509780516',
  });
  assert.equal(staleCatalog.fresh, false);
  assert.match(staleCatalog.problems[0], /catalog_version is 11\.2\.0\+sha256/);

  // The build-fingerprint suffix is not part of the version comparison.
  assert.equal(
    evaluateSiteFreshness({
      packageName: '@aceshooting/lyra-ui',
      expectedVersion: '11.3.0',
      npmDistTagLatest: '11.3.0',
      changelog: { latest: '11.3.0', releases: [{ version: '11.3.0' }] },
      catalogVersion: '11.3.0+sha256.51be72f509780516',
    }).fresh,
    true
  );

  // An unreachable catalog endpoint must not block an otherwise-valid release: it is optional
  // infrastructure, unlike the changelog feed the upgrade workflow actually instructs readers to use.
  assert.equal(
    evaluateSiteFreshness({
      packageName: '@aceshooting/lyra-ui',
      expectedVersion: '11.3.0',
      npmDistTagLatest: '11.3.0',
      changelog: { latest: '11.3.0', releases: [{ version: '11.3.0' }] },
      catalogVersion: undefined,
    }).fresh,
    true
  );

  // An unreachable or non-JSON feed fails closed rather than being read as fresh.
  const unreachable = evaluateSiteFreshness({
    packageName: '@aceshooting/lyra-ui',
    expectedVersion: '11.3.0',
    npmDistTagLatest: '11.3.0',
    changelog: null,
  });
  assert.equal(unreachable.fresh, false);
  assert.match(unreachable.problems[0], /could not be fetched/);
});

test('post-publish dispatch validates the tag and propagates scheduling failure', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/publish.yml'), 'utf8');
  const job = workflow.slice(workflow.indexOf('\n  dispatch-freshness:'));
  const script = job.match(/        run: \|\n([\s\S]*)$/u)[1].replace(/^          /gmu, '');
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-feed-dispatch-'));
  try {
    writeFileSync(path.join(root, 'gh'), '#!/bin/bash\nprintf "%s\\n" "$@" > "$CALLS"\nexit "$GH_STATUS"\n');
    chmodSync(path.join(root, 'gh'), 0o755);
    for (const [tag, status, expected] of [['lyra-ui@28.1.4', '0', true], ['lyra-flags@2.3.0', '0', true], ['lyra-ui@28.1.4', '1', false], ['lyra-docs@0.5.1', '0', false], ['lyra-ide@28.1.4', '0', false], ['lyra-translations@28.1.4', '0', false], ['lyra-ui@028.1.4', '0', false], ['lyra-ui@28.1.4-beta.1', '0', false], ['', '0', false]]) {
      const calls = path.join(root, 'calls');
      rmSync(calls, { force: true });
      const result = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...process.env, PATH: `${root}:${process.env.PATH}`, CALLS: calls, GH_STATUS: status, PUBLISHED_TAG: tag, GITHUB_REPOSITORY: 'example/components' } });
      assert.equal(result.status === 0, expected, tag);
      if (tag === 'lyra-ui@28.1.4' || tag === 'lyra-flags@2.3.0') {
        assert.equal(readFileSync(calls, 'utf8'), `workflow\nrun\nrelease-feed-freshness.yml\n--repo\nexample/components\n--ref\nmain\n-f\npublished_tag=${tag}\n`);
      } else assert.equal(existsSync(calls), false);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

/** The `run` script of a named step of release.yml. */
function releaseStep(name) {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  const step = workflow.slice(workflow.indexOf(`      - name: ${name}\n`)).split(/\n(?=      - )/u)[0];
  return step.slice(step.indexOf('        run: |\n') + '        run: |\n'.length).replace(/^ {10}/gmu, '');
}

test('a re-run release job continues with its own tags, and refuses any other tag of that name', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-release-tags-'));
  try {
    const git = (cwd, ...args) => {
      const result = spawnSync('git', ['-c', 'user.name=Somebody', '-c', 'user.email=somebody@example.com', ...args], { cwd, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const remote = path.join(root, 'example', 'components.git');
    mkdirSync(remote, { recursive: true });
    git(remote, 'init', '--quiet', '--bare');
    git(remote, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    const tree = git(remote, 'hash-object', '-t', 'tree', '-w', '/dev/null');
    const commit = git(remote, 'commit-tree', tree, '-m', 'release');
    const other = git(remote, 'commit-tree', tree, '-m', 'other');
    let runs = 0;
    const push = (attempt, tags = 'lyra-ui@1.0.0 lyra-map@1.0.0', target = commit) => {
      const scratch = path.join(root, `run-${runs += 1}`);
      mkdirSync(scratch);
      const env = {
        ...process.env, RUNNER_TEMP: scratch, GITHUB_REPOSITORY: 'example/components',
        GH_TOKEN: 'unused', SHA: target, TAGS: tags,
        GIT_COMMITTER_DATE: `2026-01-01T00:00:${String(runs).padStart(2, '0')}Z`,
        GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${root}/.insteadOf`, GIT_CONFIG_VALUE_0: 'https://github.com/',
      };
      if (attempt === undefined) delete env.GITHUB_RUN_ATTEMPT;
      else env.GITHUB_RUN_ATTEMPT = String(attempt);
      // GitHub accepts a push from a shallow clone; a local repository does not.
      return spawnSync('bash', ['-c', releaseStep('Push annotated release tags atomically').replaceAll(' --depth=1', '')], {
        encoding: 'utf8',
        env,
      });
    };
    const first = push(undefined);
    assert.equal(first.status, 0, first.stderr);
    const tags = git(remote, 'show-ref', '--tags');
    assert.notEqual(push(1).status, 0, 'a first attempt never accepts an existing tag');
    const again = push(2);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout, /earlier attempt is in place/u);
    assert.notEqual(push(2, undefined, other).status, 0, 'the tags must be on the released commit');
    assert.notEqual(push(2, 'lyra-ui@1.0.0 lyra-gen@1.0.0').status, 0, 'a partial set is not our atomic push');
    assert.equal(git(remote, 'show-ref', '--tags'), tags, 'no tag was moved or added');
    git(remote, 'tag', 'lyra-3d@1.0.0', commit);
    git(remote, 'tag', '-a', 'lyra-ide@1.0.0', '-m', 'Release lyra-ide@1.0.0', commit);
    for (const foreign of ['lyra-3d@1.0.0', 'lyra-ide@1.0.0']) assert.match(push(2, foreign).stdout, /is not the tag this run created/u);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a re-run release job creates only missing GitHub Releases and dispatches only missing publications', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-release-resume-'));
  try {
    const digest = createHash('sha256').update('archive').digest('hex');
    const tags = ['lyra-ui', 'lyra-map', 'lyra-3d'];
    for (const name of tags) {
      mkdirSync(path.join(root, 'release-assets', name), { recursive: true });
      writeFileSync(path.join(root, 'release-assets', name, 'package.tgz'), 'archive');
    }
    // lyra-ui is released and dispatched, lyra-map is an interrupted draft, lyra-3d is missing.
    writeFileSync(path.join(root, 'gh'), `#!/bin/bash
case "$1 $2 $3 $*" in
  'release view lyra-ui@'*isDraft*) echo false ;;
  'release view lyra-ui@'*assets*) echo "package.tgz sha256:$DIGEST"; echo 'package.sigstore.json sha256:00' ;;
  'release view lyra-map@'*) echo true ;;
  'release view '*) exit 1 ;;
  'run list '*'--branch lyra-ui@'*) echo 1 ;;
  'run list '*) echo 0 ;;
  *) echo "$*" >> "$CALLS" ;;
esac
`);
    chmodSync(path.join(root, 'gh'), 0o755);
    const run = (step, attempt, served = digest) => {
      const calls = path.join(root, 'calls');
      writeFileSync(calls, '');
      const env = {
        ...process.env, PATH: `${root}:${process.env.PATH}`, CALLS: calls, DIGEST: served, RUNNER_TEMP: root,
        GITHUB_REPOSITORY: 'example/components', GITHUB_STEP_SUMMARY: path.join(root, 'summary'), BOOTSTRAP: 'false', TOKEN_AUTH_PACKAGE: '',
        TAGS: tags.map((name) => `${name}@1.0.0`).join(' '),
      };
      if (attempt === undefined) delete env.GITHUB_RUN_ATTEMPT;
      else env.GITHUB_RUN_ATTEMPT = String(attempt);
      const result = spawnSync('bash', ['-c', releaseStep(step)], {
        encoding: 'utf8',
        env,
      });
      const log = readFileSync(calls, 'utf8').split('\n').filter(Boolean)
        .map((line) => `${/release create|release delete|workflow run/u.exec(line)[0]} ${/lyra-\w+@1\.0\.0/u.exec(line)[0]}`);
      return { status: result.status, stdout: result.stdout, log };
    };
    const createAll = tags.map((name) => `release create ${name}@1.0.0`);
    assert.deepEqual(run('Create GitHub Releases', undefined).log, createAll);
    assert.deepEqual(run('Create GitHub Releases', 1).log, createAll);
    assert.deepEqual(run('Create GitHub Releases', 2).log, ['release delete lyra-map@1.0.0', ...createAll.slice(1)]);
    const wrong = run('Create GitHub Releases', 2, '0'.repeat(64));
    assert.equal(wrong.status, 1);
    assert.match(wrong.stdout, /does not hold this run's package\.tgz/u);
    assert.deepEqual(wrong.log, []);
    const dispatchAll = tags.map((name) => `workflow run ${name}@1.0.0`);
    assert.deepEqual(run('Dispatch npm publish for each tag', undefined).log, dispatchAll);
    assert.deepEqual(run('Dispatch npm publish for each tag', 1).log, dispatchAll);
    assert.deepEqual(run('Dispatch npm publish for each tag', 2).log, dispatchAll.slice(1));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
