#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  evaluateCompanionPeerFloors,
  exportsSubpath,
  moduleSpecifiers,
  pendingChangesetPackages,
  raiseCompanionPeerFloors,
  raisedRange,
  rangeFloors,
  specifierSubpath,
} from './check-companion-peer-floors.mjs';

const UI = '@aceshooting/lyra-ui';
const FLAGS = '@aceshooting/lyra-flags';
const released = { exports: { '.': './index.js', './compact': './compact.js', './flags/*': './flags/*' } };
const current = { name: FLAGS, version: '2.3.2', exports: { ...released.exports, './compact/bulk': './compact-bulk.js' } };
const packages = new Map([[FLAGS, { directory: 'lyra-flags', manifest: current }]]);
const imported = new Map([[FLAGS, new Map([
  ['.', ['src/flag-peer.ts']],
  ['./flags/fr.svg', ['src/flag.ts']],
  ['./compact/bulk', ['src/flag-peer-bulk-compact.ts']],
])]]);
const evaluate = (overrides = {}) => evaluateCompanionPeerFloors({
  imported,
  peers: { [FLAGS]: 'workspace:^2.3.1' },
  packages,
  readFloor: (directory, version) => (directory === 'lyra-flags' && version === '2.3.1' ? released : undefined),
  pending: new Set(),
  uiName: UI,
  ...overrides,
});

test('a floor that lacks an imported subpath fails without a pending release of both packages', () => {
  for (const pending of [[], [FLAGS], [UI]]) {
    const { errors, deferred } = evaluate({ pending: new Set(pending) });
    assert.equal(deferred.length, 0);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /compact\/bulk.*lyra-flags@2\.3\.1.*does not export/u);
  }
});

test('a pending companion and lyra-ui release defers the raise to release preparation', () => {
  const { errors, deferred } = evaluate({ pending: new Set([FLAGS, UI]) });
  assert.deepEqual(errors, []);
  assert.deepEqual(deferred.map(({ subpath, floor }) => [subpath, floor.floor]), [['./compact/bulk', '2.3.1']]);
});

test('a subpath that the workspace companion does not export always fails', () => {
  const missing = new Map([[FLAGS, new Map([['./absent', ['src/x.ts']]])]]);
  const { errors } = evaluate({ imported: missing, pending: new Set([FLAGS, UI]) });
  assert.match(errors[0], /the workspace .*2\.3\.2 does not export/u);
});

test('a missing release tag fails closed and an unreleased future floor is rejected', () => {
  assert.match(evaluate({ readFloor: () => undefined }).errors[0], /Release tag lyra-flags@2\.3\.1 is missing/u);
  assert.match(evaluate({ peers: { [FLAGS]: 'workspace:^2.4.0' } }).errors[0], /newer than the workspace 2\.3\.2/u);
});

test('a floor may name the next major only while a major changeset releases it', () => {
  const next = (range, pendingMajors) => evaluate({
    imported: new Map([[FLAGS, new Map([['.', ['src/flag-peer.ts']]])]]),
    peers: { [FLAGS]: range },
    pendingMajors: new Set(pendingMajors),
  }).errors;
  assert.deepEqual(next('workspace:^2.3.1 || ^3.0.0', [FLAGS]), []);
  for (const [range, majors] of [['^2.3.1 || ^3.0.0', [UI]], ['^2.3.1 || ^3.1.0', [FLAGS]], ['^2.3.1 || ^4.0.0', [FLAGS]]]) {
    assert.match(next(`workspace:${range}`, majors)[0], /newer than the workspace 2\.3\.2/u, range);
  }
});

test('the current workspace version and bare workspace ranges resolve against the working tree', () => {
  assert.deepEqual(evaluate({ peers: { [FLAGS]: 'workspace:^2.3.2' } }).errors, []);
  assert.deepEqual(evaluate({ peers: { [FLAGS]: 'workspace:^' } }).errors, []);
});

test('range floors, subpaths and export patterns', () => {
  assert.deepEqual(rangeFloors('workspace:^1.5.2 || ^2.0.0', '2.0.3').map(({ floor }) => floor), ['1.5.2', '2.0.0']);
  assert.deepEqual(rangeFloors('^1.0.0', '1.0.0'), []);
  assert.throws(() => rangeFloors('workspace:latest', '1.0.0'), /Unsupported/u);
  assert.equal(specifierSubpath(`${FLAGS}/flags/fr.svg?url`, FLAGS), './flags/fr.svg');
  assert.equal(specifierSubpath(FLAGS, FLAGS), '.');
  assert.equal(specifierSubpath(`${FLAGS}-extra`, FLAGS), undefined);
  assert.equal(exportsSubpath(released, './flags/fr.svg'), true);
  assert.equal(exportsSubpath(released, './compact/bulk'), false);
  assert.equal(exportsSubpath({ exports: { '.': './a.js', './hidden': null } }, './hidden'), false);
  const closed = { exports: { './flags/*': './flags/*', './flags/*.js': null } };
  assert.equal(exportsSubpath(closed, './flags/fr.svg'), true);
  assert.equal(exportsSubpath(closed, './flags/generated.js'), false);
  assert.equal(exportsSubpath({ exports: './index.js' }, './x'), false);
});

test('raises keep the release line and refuse a cross-major guess', () => {
  const raise = alternative => [{ floor: { alternative } }];
  assert.equal(raisedRange('workspace:^2.3.1', raise('^2.3.1'), '2.4.0'), 'workspace:^2.4.0');
  assert.equal(raisedRange('workspace:^1.5.2 || ^2.0.0', raise('^2.0.0'), '2.1.0'), 'workspace:^1.5.2 || ^2.1.0');
  assert.throws(() => raisedRange('workspace:^1.5.2 || ^2.0.0', raise('^1.5.2'), '2.1.0'), /release line/u);
  assert.throws(() => raisedRange('workspace:^0.0.1', raise('^0.0.1'), '0.0.2'), /release line/u);
  assert.throws(() => raisedRange('workspace:>=2.0.0 <3', raise('>=2.0.0 <3'), '2.1.0'), /release line/u);
});

test('pending changeset packages come from frontmatter only', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-companion-floors-'));
  try {
    mkdirSync(join(root, '.changeset'));
    writeFileSync(join(root, '.changeset/README.md'), "---\n'ignored': minor\n---\n");
    writeFileSync(join(root, '.changeset/a.md'), `---\n'${FLAGS}': minor\n"${UI}": patch\n---\n\n'not-a-package': major\n`);
    assert.deepEqual([...pendingChangesetPackages(root)].sort(), [FLAGS, UI]);
    assert.deepEqual([...pendingChangesetPackages(root, 'patch')], [UI]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('module specifiers ignore comments and include type, re-export and dynamic imports', async () => {
  const source = [
    `/** \`import('${FLAGS}/<entry>')\` */`,
    `import type { A } from '${FLAGS}/compact';`,
    `export * from '${FLAGS}/standard';`,
    `const load = () => import('${FLAGS}/compact/bulk');`,
  ].join('\n');
  assert.deepEqual(await moduleSpecifiers('fixture.ts', source), [`${FLAGS}/compact`, `${FLAGS}/standard`, `${FLAGS}/compact/bulk`]);
});

test('release preparation raises the floor in place after the companion version bump', async () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-companion-floors-'));
  const git = args => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  const write = (file, value) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
  };
  try {
    write('packages/lyra-flags/package.json', { name: FLAGS, version: '2.3.1', exports: released.exports });
    write('packages/lyra-ui/package.json', {
      name: UI, version: '34.0.0', peerDependencies: { [FLAGS]: 'workspace:^2.3.1' }, devDependencies: { [FLAGS]: 'workspace:^2.3.1' },
    });
    write('packages/lyra-ui/src/peer.ts', `export const load = () => import('${FLAGS}/compact/bulk');\n`);
    git(['init', '--initial-branch=main']);
    git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'add', '.']);
    git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', 'Fixture']);
    git(['-c', 'tag.gpgSign=false', 'tag', 'lyra-flags@2.3.1']);
    write('packages/lyra-flags/package.json', { name: FLAGS, version: '2.4.0', exports: current.exports });
    const uiFile = join(root, 'packages/lyra-ui/package.json');
    const before = readFileSync(uiFile, 'utf8');
    await assert.rejects(raiseCompanionPeerFloors(root), /Add a changeset releasing both/u);
    assert.equal(readFileSync(uiFile, 'utf8'), before);
    write('packages/lyra-ui/package.json', { ...JSON.parse(before), version: '35.0.0' });
    await assert.rejects(raiseCompanionPeerFloors(root, new Set([UI])), /Add a changeset releasing both/u);
    const changes = await raiseCompanionPeerFloors(root);
    assert.deepEqual(changes, [{ name: FLAGS, from: 'workspace:^2.3.1', to: 'workspace:^2.4.0' }]);
    const ui = JSON.parse(readFileSync(join(root, 'packages/lyra-ui/package.json'), 'utf8'));
    assert.equal(ui.peerDependencies[FLAGS], 'workspace:^2.4.0');
    assert.equal(ui.devDependencies[FLAGS], 'workspace:^2.3.1', 'only the peer floor is rewritten');
    assert.deepEqual(await raiseCompanionPeerFloors(root), [], 'a raised floor is stable');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
