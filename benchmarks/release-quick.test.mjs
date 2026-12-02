import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validatePublishedManifest } from '../scripts/release-integrity.mjs';
import { validateBaselineArchive, validateCandidateVersion } from './release-quick.mjs';

test('quick benchmark reads the stable candidate version from the committed UI manifest', () => {
  const name = '@aceshooting/lyra-ui';
  for (const version of ['1.2.3', '2.0.0']) {
    const source = { name, version };
    assert.equal(validateCandidateVersion(source, { ...source }), version);
  }
  const bumped = { name, version: '2.0.0' };
  assert.throws(() => validateCandidateVersion(bumped, { name, version: '1.2.3' }), /version/u);
  assert.throws(() => validateCandidateVersion({ ...bumped, name: 'other' }, bumped), /package name/u);
  assert.throws(() => validateCandidateVersion(bumped, { ...bumped, name: 'other' }), /package name/u);
  assert.throws(() => validateCandidateVersion({ name, version: '2.0.0-beta.1' }, bumped), /stable/u);
});

test('quick benchmark verifies the published archive against the preceding release tag', (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'lyra-quick-baseline-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const repository = join(scratch, 'repo');
  const staged = join(scratch, 'staged');
  const sourceManifest = join(repository, 'packages/lyra-ui/package.json');
  const archive = join(scratch, 'baseline.tgz');
  mkdirSync(join(repository, 'packages/lyra-ui'), { recursive: true });
  mkdirSync(join(staged, 'package'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim();
  const packed = {
    name: '@aceshooting/lyra-ui', version: '1.2.3', description: 'Fixture package', license: 'MIT',
    type: 'module', repository: { type: 'git', url: 'https://example.invalid/package.git' },
    engines: { node: '>=22' }, files: ['dist'], exports: { '.': './dist/index.js' },
  };
  const tagged = { ...packed, scripts: { build: 'node build.mjs' } };
  git('init', '--quiet');
  git('config', 'user.name', 'Benchmark Test');
  git('config', 'user.email', 'benchmark@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgSign', 'false');
  writeFileSync(sourceManifest, JSON.stringify(tagged));
  git('add', '.');
  git('commit', '--quiet', '-m', 'Published source');
  const tagCommit = git('rev-parse', 'HEAD');
  git('tag', '-a', 'lyra-ui@1.2.3', '-m', 'Published release');
  const candidate = { ...tagged, exports: { ...tagged.exports, './new': './dist/new.js' } };
  writeFileSync(sourceManifest, JSON.stringify(candidate));
  git('commit', '-am', 'Add an export', '--quiet');
  const candidateCommit = git('rev-parse', 'HEAD');

  const pack = (manifest) => {
    writeFileSync(join(staged, 'package/package.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
    execFileSync('tar', ['-czf', archive, '-C', staged, 'package/package.json']);
    return createHash('sha256').update(readFileSync(archive)).digest('hex');
  };
  const validate = (digest, overrides) => validateBaselineArchive(archive, {
    version: '1.2.3', digest, candidateCommit, repository, ...overrides,
  });
  const digest = pack(packed);
  assert.throws(() => validatePublishedManifest(packed, candidate), /exports/u);
  assert.equal(validate(digest), tagCommit);
  assert.throws(() => validate('0'.repeat(64)), /does not match the verified published tarball/u);
  assert.throws(() => validate(digest, { candidateCommit: tagCommit }), /must precede the candidate/u);
  const unrelated = git('commit-tree', 'HEAD^{tree}', '-m', 'Unrelated history');
  assert.throws(() => validate(digest, { candidateCommit: unrelated }), /merge-base --is-ancestor/u);
  assert.throws(() => validate(pack({ ...packed, version: '4.5.6' })), /does not match tag version/u);
  assert.throws(() => validate(pack(candidate)), /not the published manifest/u);
  assert.throws(() => validate(pack('{invalid JSON')), /invalid JSON/u);
  git('tag', '-d', 'lyra-ui@1.2.3');
  git('tag', 'lyra-ui@1.2.3', tagCommit);
  assert.throws(() => validate(pack(packed)), /must have an annotated release tag/u);
});
