import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkPushProvenance } from './check-push-provenance.mjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-push-provenance-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--template=');
  const commit = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), text);
    }
    git('add', '--all', '--force');
    git('-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgSign=false', 'commit', '--quiet', '--no-verify', '-m', 'T');
    return git('rev-parse', 'HEAD');
  };
  return { cwd, commit };
}

test('a pushed commit carrying a request id or id-named changeset fails with file:line and the rule', async (t) => {
  const { cwd, commit } = fixture(t);
  const id = `fr_${'a'.repeat(22)}`;
  const bad = commit({
    '.changeset/x-fr-UWBC.md': 'ok\n',
    'docs/a.md': `fine\nSee ${id} here.\n`,
    'logo.png': id,
  });
  const lines = [];
  assert.equal(await checkPushProvenance({ cwd, commit: bad, paths: null, report: (m) => lines.push(m) }), 2);
  const text = lines.join('\n');
  assert.match(text, /docs\/a\.md:2: internal issue reference/u);
  assert.match(text, /\.changeset\/x-fr-UWBC\.md:1: internal issue reference in file name/u);
  assert.match(text, /keep request ids in commit messages or private notes, not in tracked files/iu);
  assert.doesNotMatch(text, /logo\.png/u);
});

test('only the files a commit changed are read, and deletions are skipped', async (t) => {
  const { cwd, commit } = fixture(t);
  const bad = commit({ 'docs/a.md': `fr_${'b'.repeat(22)}\n`, 'docs/b.md': 'clean\n' });
  const lines = [];
  assert.equal(await checkPushProvenance({ cwd, commit: bad, paths: ['docs/b.md', 'gone.md'], report: (m) => lines.push(m) }), 0);
  assert.equal(await checkPushProvenance({ cwd, commit: bad, paths: ['docs/a.md'], report: (m) => lines.push(m) }), 2);
});
