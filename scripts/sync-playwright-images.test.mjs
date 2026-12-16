import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { WORKFLOW_NAMES as WORKFLOWS, pinnedPlaywright, syncPlaywrightImages } from './sync-playwright-images.mjs';

function image(version, conditional) {
  const reference = `mcr.microsoft.com/playwright:v${version}-noble`;
  const value = conditional ? `\${{ inputs.mode == 'release' && '${reference}' || '' }}` : reference;
  return `container:\n  image: ${value}\n`;
}

function fixtureRoot({ pinned = '1.64.0', images = '1.63.0', versionFile = '1.63.0' } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-playwright-images-'));
  mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
  writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ devDependencies: { playwright: `^${pinned}` } }),
  );
  for (const name of WORKFLOWS) writeFileSync(path.join(root, '.github/workflows', name), image(images, name === 'prepare-artifacts.yml'));
  writeFileSync(path.join(root, '.github/playwright-version.txt'), `${versionFile}\n`);
  return root;
}

test('reads the concrete pinned playwright version and rejects a missing pin', () => {
  const root = fixtureRoot();
  try {
    assert.equal(pinnedPlaywright(root), '1.64.0');
    writeFileSync(path.join(root, 'package.json'), '{}');
    assert.throws(() => pinnedPlaywright(root), /concrete playwright version/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('check mode reports stale images without writing; write mode updates every file', () => {
  const root = fixtureRoot();
  try {
    const checked = syncPlaywrightImages({ write: false, repoRoot: root });
    assert.equal(checked.version, '1.64.0');
    assert.deepEqual(checked.stale, [
      ...WORKFLOWS.map((name) => path.join('.github/workflows', name)),
      path.join('.github', 'playwright-version.txt'),
    ]);
    assert.equal(readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8'), image('1.63.0'));

    syncPlaywrightImages({ write: true, repoRoot: root });
    for (const name of WORKFLOWS) {
      assert.equal(readFileSync(path.join(root, '.github/workflows', name), 'utf8'), image('1.64.0', name === 'prepare-artifacts.yml'));
    }
    assert.equal(readFileSync(path.join(root, '.github/playwright-version.txt'), 'utf8'), '1.64.0\n');
    assert.deepEqual(syncPlaywrightImages({ write: false, repoRoot: root }).stale, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('every workflow that uses the Playwright image is synchronized', () => {
  const directory = fileURLToPath(new URL('../.github/workflows/', import.meta.url));
  const users = readdirSync(directory)
    .filter((name) => /\.ya?ml$/u.test(name))
    .filter((name) => readFileSync(path.join(directory, name), 'utf8').includes('mcr.microsoft.com/playwright:v'));
  assert.deepEqual([...WORKFLOWS].sort(), users.sort());
});

test('the command requires exactly one known mode, so a bare call cannot look like a passed check', () => {
  const script = fileURLToPath(new URL('./sync-playwright-images.mjs', import.meta.url));
  for (const args of [[], ['--wrong'], ['--check', '--write'], ['']]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.match(result.stderr, /^usage:/u);
  }
  assert.equal(spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' }).status, 0);
});
