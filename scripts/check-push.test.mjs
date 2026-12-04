import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { planPushChecks, readHookUpdates } from './check-push.mjs';

const zero = '0'.repeat(40);
const missing = 'f'.repeat(40);
const manifest = 'packages/lyra-ide/package.json';
const budget = 'packages/lyra-ui/scripts/package-budgets.json';

function repository(context) {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-check-push-test-'));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--initial-branch=main', '--object-format=sha1');
  git('config', 'user.name', 'Push check test');
  git('config', 'user.email', 'push-check@example.test');
  git('config', 'core.fileMode', 'true');
  const write = (path, content) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  };
  const commit = (files = {}) => {
    for (const [path, content] of Object.entries(files)) {
      if (content === null) rmSync(join(cwd, path));
      else write(path, content);
    }
    git('add', '-A');
    git('-c', 'core.hooksPath=/dev/null', 'commit', '--allow-empty', '-m', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  return { cwd, git, write, commit };
}

test('hook input keeps branch and tag tips, ignores deletions and other refs', () => {
  const first = 'a'.repeat(40);
  const second = 'b'.repeat(40);
  assert.deepEqual(readHookUpdates([
    `refs/heads/a ${first} refs/heads/b ${second}`,
    `HEAD ${second} refs/tags/v1 ${zero}`,
    `(delete) ${zero} refs/heads/old ${first}`,
    `refs/notes/local ${first} refs/notes/remote ${second}`,
    '',
  ].join('\n')), [
    { local: first, remote: second, isTag: false },
    { local: second, remote: zero, isTag: true },
  ]);
  assert.throws(() => readHookUpdates('malformed'), /Unexpected Git pre-push input/u);
});

test('two ref updates with one tip check the union of both exact committed diffs once', (context) => {
  const { cwd, git, write, commit } = repository(context);
  const docs = 'docs/a\nname.md';
  const base = commit({ [manifest]: '{}', [budget]: '{}', [docs]: 'first' });
  const next = commit({ [manifest]: '{"name":"ide"}' });
  const head = commit({ [docs]: 'second' });

  git('switch', '--detach', base);
  write(docs, 'uncommitted');
  write('irrelevant.md', 'untracked');
  git('add', '--', docs);

  assert.deepEqual(planPushChecks(cwd, [{ local: head, remote: next }]), [
    { commit: head, paths: [docs], spelling: true, ide: false, provenance: true },
  ]);
  const plans = planPushChecks(cwd, [
    { local: head, remote: next },
    { local: head, remote: base },
    { local: head, remote: next },
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].ide, true);
  assert.deepEqual(new Set(plans[0].paths), new Set([docs, manifest]));
});

test('an unknown or missing remote base takes the full snapshot without relying on the parent', (context) => {
  const { cwd, commit } = repository(context);
  const parent = commit({ [manifest]: '{}', [budget]: '{}', 'old.md': 'old' });
  const tip = commit({ 'new.md': 'new' });
  for (const remote of [zero, missing]) {
    assert.deepEqual(planPushChecks(cwd, [{ local: tip, remote: parent }, { local: tip, remote }]), [
      { commit: tip, paths: null, spelling: true, ide: true, provenance: true },
    ]);
  }
});

test('compares tag targets, detects removed inputs, and ignores same trees', (context) => {
  const { cwd, git, commit } = repository(context);
  const historical = commit({ [budget]: '{}' });
  const base = commit({ [manifest]: '{}' });
  const tip = commit();
  const removed = commit({ [manifest]: null });
  git('tag', '-a', 'sample', '-m', 'sample', tip);
  assert.deepEqual(planPushChecks(cwd, [{ local: git('rev-parse', 'sample'), remote: base, isTag: true }]), []);
  const blob = git('rev-parse', `${base}:${manifest}`);
  assert.deepEqual(planPushChecks(cwd, [{ local: blob, remote: zero, isTag: true }]), []);
  assert.deepEqual(planPushChecks(cwd, [{ local: removed, remote: tip }]), [
    { commit: removed, paths: [manifest], spelling: true, ide: true, provenance: true },
  ]);
  assert.deepEqual(planPushChecks(cwd, [{ local: historical, remote: zero }]), [
    { commit: historical, paths: null, spelling: true, ide: false, provenance: true },
  ]);
  assert.deepEqual(planPushChecks(cwd, [{ local: tip, remote: base }], 'ide'), [
    { commit: tip, paths: null, spelling: false, ide: true, provenance: false },
  ]);
});

test('same contents with a changed executable bit can change the archive', (context) => {
  const { cwd, commit } = repository(context);
  const license = 'packages/lyra-ide/LICENSE';
  const base = commit({ [manifest]: '{}', [budget]: '{}', [license]: 'license' });
  chmodSync(join(cwd, license), 0o755);
  const tip = commit();
  assert.deepEqual(planPushChecks(cwd, [{ local: tip, remote: base }]), [
    { commit: tip, paths: [license], spelling: true, ide: true, provenance: true },
  ]);
});

test('the provenance check can be selected alone', (context) => {
  const { cwd, commit } = repository(context);
  const base = commit({ 'a.md': 'a' });
  const tip = commit({ 'b.md': 'b' });
  assert.deepEqual(planPushChecks(cwd, [{ local: tip, remote: base }], 'provenance'), [
    { commit: tip, paths: null, spelling: false, ide: false, provenance: true },
  ]);
});
