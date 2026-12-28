import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FULL_SCOPE, changeScope, changedPaths } from './ci-change-scope.mjs';

test('lyra-docs sources skip the lyra-ui runtime lanes, and the docs site unless its editor stories change', () => {
  assert.deepEqual(
    changeScope(['packages/lyra-docs/src/docx/session.test.ts', 'packages/lyra-docs/scripts/browser-test.mjs', '.changeset/x.md']),
    { runtime: false, packages: true, docsSite: false, publicApi: true },
  );
  for (const path of [
    'packages/lyra-docs/test/xlsx-editor.stories.js',
    'packages/lyra-docs/test/editor.stories.js',
    'packages/lyra-docs/test/xlsx-editor-fixtures.js',
    'packages/lyra-docs/test/corpus.js',
    'packages/lyra-docs/src/xlsx/editor.ts',
    'packages/lyra-docs/src/docx/editor.css',
  ]) {
    assert.deepEqual(changeScope([path, '.changeset/x.md']), { runtime: false, packages: true, docsSite: true, publicApi: true }, path);
  }
});

test('a lyra-docs source alone needs no public API lane, which compares only lyra-ui and lyra-flags', () => {
  assert.deepEqual(changeScope(['packages/lyra-docs/src/xlsx/editor.ts']), { runtime: false, packages: true, docsSite: true, publicApi: false });
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const compared = [...workflow.matchAll(/--filter (\S+) check:public-api/gu)].map((match) => match[1]);
  assert.deepEqual([...new Set(compared)].sort(), ['@aceshooting/lyra-flags', '@aceshooting/lyra-ui'],
    'a package that joins the comparison must also set publicApi when its sources change');
});

test('contributor text skips the runtime and packed lanes but keeps the docs site', () => {
  for (const path of ['docs/agents/testing.md', 'plugins/lyra-ui/skills/lyra-ui/SKILL.md', 'skills/lyra-ui.skill', 'README.md', 'CONTRIBUTING.md']) {
    assert.deepEqual(changeScope([path]), { runtime: false, packages: false, docsSite: true, publicApi: false }, path);
  }
  assert.deepEqual(changeScope(['.changeset/only.md']), { runtime: false, packages: false, docsSite: false, publicApi: true },
    'a changeset decides the version bump that the public API check verifies');
  assert.equal(changeScope(['.changeset/only.md'], { event: 'push' }).docsSite, true, 'the head of main must have a site to deploy');
  assert.equal(changeScope(['.changeset/only.md'], { event: 'pull_request' }).docsSite, false);
  assert.match(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'), /ci-change-scope\.mjs .*--event "\$GITHUB_EVENT_NAME"/u);
});

test('anything else runs every lane', () => {
  for (const path of [
    'packages/lyra-ui/src/components/forms/input/input.class.ts',
    'packages/lyra-ui/README.md',
    'packages/lyra-docs/package.json',
    'packages/lyra-flags/index.js',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.github/workflows/ci.yml',
    'scripts/ci.sh',
    'scripts/lib/coverage/node-coverage.mjs',
    'scripts/lib/coverage/staged-script.mjs',
    'scripts/lib/coverage/libraries.mjs',
    'scripts/coverage-tooling.mjs',
    '.storybook/main.js',
    'docs.md/odd-directory-name.ts',
    '.nvmrc',
  ]) {
    assert.deepEqual(changeScope(['docs/notes.md', path]), FULL_SCOPE, path);
  }
  assert.deepEqual(changeScope([]), FULL_SCOPE, 'an empty or unknown change set runs everything');
  assert.deepEqual(changeScope(undefined), FULL_SCOPE);
});

test('an unusable base or an unreadable diff yields no change set', () => {
  const head = 'a'.repeat(40);
  const calls = [];
  const git = (args) => { calls.push(args); return 'docs/a.md\nREADME.md\n'; };
  assert.equal(changedPaths('0'.repeat(40), head, { git }), null, 'a new branch has no base');
  assert.equal(changedPaths('', head, { git }), null);
  assert.equal(changedPaths('not-a-sha', head, { git }), null);
  assert.equal(calls.length, 0);
  assert.deepEqual(changedPaths('b'.repeat(40), head, { git }), ['docs/a.md', 'README.md']);
  assert.deepEqual(calls.at(-1), ['diff', '--no-renames', '--name-only', 'b'.repeat(40), head]);
  assert.equal(changedPaths('b'.repeat(40), head, { git: () => { throw new Error('unreachable'); } }), null);
});

test('map companion sources retain every dependent qualification lane', () => {
  for (const source of ['packages/lyra-map/src/index.ts', 'packages/lyra-map/scripts/build.mjs', 'packages/lyra-map/package.json']) {
    assert.deepEqual(changeScope([source]), FULL_SCOPE);
  }
});
