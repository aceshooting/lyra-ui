import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildReleaseHistory,
  compareVersions,
  componentMetadataByTag,
  deriveSinceByTag,
  parseVersion,
  partitionReleaseHistoryAtCurrent,
  reconcileCurrentReleaseHistory,
  requireCompleteGitHistory,
  sha256,
  UNRELEASED_VERSION,
  validateComponentMetadata,
} from './component-metadata.mjs';
import { fixture } from './component-metadata-test-fixtures.mjs';

test('exact tag history derives the earliest release and leaves renamed prefixes distinct', () => {
  const history = {
    releases: [
      { version: '3.9.0', manifestPresent: true, tags: ['lyra-example'] },
      { version: '4.0.0', manifestPresent: true, tags: ['lr-example'] },
      {
        version: '4.1.0',
        manifestPresent: true,
        tags: ['lr-example', 'lr-later'],
      },
      { version: '5.0.0', manifestPresent: true, tags: ['lr-later'] },
    ],
    current: {
      version: '8.0.0',
      tags: ['lr-current', 'lr-example', 'lr-later'],
    },
  };

  assert.deepEqual(Object.fromEntries(deriveSinceByTag(history)), {
    'lyra-example': '3.9.0',
    'lr-example': '4.0.0',
    'lr-later': '4.1.0',
    'lr-current': '8.0.0',
  });
});

test('history provenance rejects malformed commit, blob, and digest evidence', () => {
  const state = fixture();
  const metadata = structuredClone(state.metadata);
  const release = metadata.history.releases.find(
    (entry) => entry.manifestPresent
  );
  release.sourceCommit = 'not-a-commit';
  release.manifestBlob = 'not-a-blob';
  release.manifestSha256 = 'not-a-digest';

  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(
    findings.includes(
      `${release.tag}: missing or invalid source commit provenance`
    )
  );
  assert.ok(
    findings.includes(`${release.tag}: manifest blob must be a Git object id`)
  );
  assert.ok(
    findings.includes(`${release.tag}: manifest digest must be SHA-256`)
  );
});

test('a proven current release tag is allowed, then rolls into history on the next version write', () => {
  const prior = {
    tag: 'lyra-ui@7.8.1',
    version: '7.8.1',
    sourceCommit: '1'.repeat(40),
    manifestPresent: true,
    manifestBlob: '2'.repeat(40),
    manifestSha256: '3'.repeat(64),
    tags: ['lr-a'],
  };
  const current = {
    version: '8.0.0',
    sourceCommit: null,
    manifestSha256: '4'.repeat(64),
    tags: ['lr-a', 'lr-new'],
  };
  const taggedCurrent = {
    tag: 'lyra-ui@8.0.0',
    version: '8.0.0',
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: current.manifestSha256,
    tags: current.tags,
  };
  const history = { releases: [prior], current };

  assert.deepEqual(
    partitionReleaseHistoryAtCurrent([prior, taggedCurrent], current),
    {
      releases: [prior],
      taggedCurrent,
      currentRelease: taggedCurrent,
    }
  );
  assert.deepEqual(
    reconcileCurrentReleaseHistory(history, [prior, taggedCurrent]),
    {
      releases: [prior],
      taggedCurrent,
      currentRelease: taggedCurrent,
    }
  );
  assert.deepEqual(
    reconcileCurrentReleaseHistory(history, [prior, taggedCurrent], {
      rolloverCurrent: true,
    }),
    {
      releases: [prior, taggedCurrent],
      taggedCurrent: null,
      currentRelease: taggedCurrent,
    }
  );
});

test('tagged snapshot stays immutable while same-version worktree current evolves, then rolls over', () => {
  const current = {
    version: '8.0.0',
    sourceCommit: null,
    manifestSha256: '8'.repeat(64),
    tags: ['lr-a', 'lr-unreleased'],
  };
  const taggedCurrent = {
    tag: 'lyra-ui@8.0.0',
    version: '8.0.0',
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: '4'.repeat(64),
    tags: ['lr-a'],
  };
  const history = { releases: [], taggedCurrent, current };

  assert.deepEqual(reconcileCurrentReleaseHistory(history, [taggedCurrent]), {
    releases: [],
    taggedCurrent,
    currentRelease: taggedCurrent,
  });
  assert.deepEqual(
    reconcileCurrentReleaseHistory(history, [taggedCurrent], {
      rolloverCurrent: true,
    }),
    {
      releases: [taggedCurrent],
      taggedCurrent: null,
      currentRelease: taggedCurrent,
    }
  );
  assert.deepEqual(Object.fromEntries(deriveSinceByTag(history)), {
    'lr-a': '8.0.0',
  });
});

test('full-history checks require a persisted snapshot once same-version current diverges', () => {
  const taggedCurrent = {
    tag: 'lyra-ui@8.0.0',
    version: '8.0.0',
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: '4'.repeat(64),
    tags: ['lr-a'],
  };
  const exactHistory = {
    releases: [],
    current: {
      version: '8.0.0',
      sourceCommit: null,
      manifestSha256: taggedCurrent.manifestSha256,
      tags: taggedCurrent.tags,
    },
  };
  assert.doesNotThrow(() =>
    reconcileCurrentReleaseHistory(exactHistory, [taggedCurrent], {
      requirePersistedTaggedCurrent: true,
    })
  );

  const evolvedHistory = structuredClone(exactHistory);
  evolvedHistory.current.manifestSha256 = '8'.repeat(64);
  evolvedHistory.current.tags.push('lr-unreleased');
  assert.throws(
    () =>
      reconcileCurrentReleaseHistory(evolvedHistory, [taggedCurrent], {
        requirePersistedTaggedCurrent: true,
      }),
    /history\.taggedCurrent must persist the immutable release snapshot/
  );
  assert.equal(
    reconcileCurrentReleaseHistory(evolvedHistory, [taggedCurrent])
      .taggedCurrent,
    taggedCurrent
  );
});

test('component metadata fails closed in a shallow clone', () => {
  const temp = fs.mkdtempSync(
    path.join(os.tmpdir(), 'lyra-component-metadata-')
  );
  const source = path.join(temp, 'source');
  const shallow = path.join(temp, 'shallow');
  try {
    fs.mkdirSync(source);
    execFileSync('git', ['init', '--quiet'], { cwd: source });
    execFileSync('git', ['config', 'user.email', 'test@example.invalid'], {
      cwd: source,
    });
    execFileSync('git', ['config', 'user.name', 'Lyra Test'], { cwd: source });
    fs.writeFileSync(path.join(source, 'README.md'), 'fixture\n');
    execFileSync('git', ['add', 'README.md'], { cwd: source });
    execFileSync('git', ['commit', '--quiet', '-m', 'fixture'], {
      cwd: source,
    });
    execFileSync('git', [
      'clone',
      '--quiet',
      '--depth',
      '1',
      `file://${source}`,
      shallow,
    ]);
    assert.throws(
      () => requireCompleteGitHistory(shallow),
      /requires a non-shallow clone with release tags/
    );
    assert.doesNotThrow(() => requireCompleteGitHistory(source));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('buildReleaseHistory hashes the exact committed manifest bytes, trailing newline included', () => {
  // custom-elements.json is always committed with a trailing newline (see writeJson in
  // generate-component-metadata.mjs). buildReleaseHistory must hash that file exactly as
  // committed -- not a version with the trailing newline stripped -- or its manifestSha256 can
  // never match history.current.manifestSha256, which is always hashed from the untrimmed bytes.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-release-history-'));
  try {
    execFileSync('git', ['init', '--quiet'], { cwd: temp });
    execFileSync('git', ['config', 'user.email', 'test@example.invalid'], {
      cwd: temp,
    });
    execFileSync('git', ['config', 'user.name', 'Lyra Test'], { cwd: temp });
    const manifestRelativePath = 'custom-elements.json';
    const manifestContent = '{"schemaVersion":"1.0.0","modules":[]}\n';
    fs.writeFileSync(path.join(temp, manifestRelativePath), manifestContent);
    execFileSync('git', ['add', manifestRelativePath], { cwd: temp });
    execFileSync('git', ['commit', '--quiet', '-m', 'fixture'], { cwd: temp });
    execFileSync('git', ['tag', 'lyra-ui@9.9.9'], { cwd: temp });

    const [release] = buildReleaseHistory(temp, manifestRelativePath);
    assert.equal(release.tag, 'lyra-ui@9.9.9');
    assert.equal(release.manifestPresent, true);
    assert.equal(release.manifestSha256, sha256(manifestContent));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('a post-tag component remains unreleased until the package version advances', () => {
  const state = fixture();
  const metadata = structuredClone(state.metadata);
  // Isolate this synthetic scenario from whatever real historical releases the checked-in
  // fixture happens to carry -- otherwise a component that has genuinely shipped before (like
  // the 'lr-page' this test strips from the synthetic taggedCurrent) still resolves a since
  // version from history.releases, defeating the "unreleased" assertion below.
  metadata.history.releases = [];
  const unreleasedTags = new Set([
    'lr-page',
    ...metadata.assignments['new-component-experimental'],
  ]);
  metadata.history.taggedCurrent = {
    tag: `lyra-ui@${state.packageJson.version}`,
    version: state.packageJson.version,
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: '7'.repeat(64),
    tags: metadata.history.current.tags.filter((tag) => !unreleasedTags.has(tag)),
  };

  assert.equal(deriveSinceByTag(metadata.history).has('lr-page'), false);
  assert.equal(
    componentMetadataByTag(metadata, {
      tags: ['lr-page'],
      packageVersion: state.packageJson.version,
    }).get('lr-page').since,
    UNRELEASED_VERSION
  );
});

test('current-tag history reconciliation fails closed on provenance and immutable tag drift', () => {
  const current = {
    version: '8.0.0',
    sourceCommit: null,
    manifestSha256: '8'.repeat(64),
    tags: ['lr-a', 'lr-unreleased'],
  };
  const taggedCurrent = {
    tag: 'lyra-ui@8.0.0',
    version: '8.0.0',
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: '4'.repeat(64),
    tags: ['lr-a'],
  };
  const history = { releases: [], taggedCurrent, current };

  assert.throws(
    () =>
      reconcileCurrentReleaseHistory(history, [
        {
          ...taggedCurrent,
          sourceCommit: 'not-a-commit',
          manifestBlob: 'not-a-blob',
        },
      ]),
    /source commit provenance.*manifest blob provenance/
  );
  assert.throws(
    () =>
      reconcileCurrentReleaseHistory(history, [
        {
          ...taggedCurrent,
          manifestSha256: '7'.repeat(64),
        },
      ]),
    /differs from immutable Git tag evidence/
  );
  assert.throws(
    () =>
      reconcileCurrentReleaseHistory(history, [
        {
          ...taggedCurrent,
          tags: ['lr-other'],
        },
      ]),
    /differs from immutable Git tag evidence/
  );
  assert.throws(
    () =>
      reconcileCurrentReleaseHistory(history, [
        {
          ...taggedCurrent,
          version: '8.0.1',
          tag: 'lyra-ui@8.0.1',
        },
      ]),
    /missing from Git history/
  );
});

test('version comparison is numeric and rejects malformed versions', () => {
  assert.ok(compareVersions('4.10.0', '4.9.0') > 0);
  assert.ok(compareVersions('8.0.0-beta.1', '8.0.0') < 0);
  assert.deepEqual(parseVersion('10.2.3'), {
    major: 10,
    minor: 2,
    patch: 3,
    prerelease: null,
  });
  assert.equal(parseVersion('v8'), null);
});
