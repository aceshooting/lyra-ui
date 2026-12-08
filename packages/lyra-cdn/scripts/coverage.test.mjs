import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { sourceInventory } from '../../../scripts/lib/coverage/node-coverage.mjs';
import { stageScripts } from '../../../scripts/lib/coverage/staged-script.mjs';
import { ROOT, SCOPE } from './coverage.mjs';

test('every JavaScript file of the package is either measured or excluded for a stated reason', async () => {
  const { included, excluded } = await sourceInventory({ root: ROOT, include: SCOPE.include, exclude: SCOPE.exclude });
  assert.deepEqual(included.map(entry => entry.name), [...SCOPE.include].sort());
  const reasons = excluded.map(entry => entry.reason);
  assert.ok(reasons.includes('test'));
  assert.ok(reasons.includes('browser entry bundled by scripts/build.mjs and exercised in Chromium by scripts/smoke.mjs'));
});

test('a script nobody classified stops the coverage measurement', async () => {
  await assert.rejects(
    sourceInventory({ root: ROOT, include: SCOPE.include.filter(name => name !== 'scripts/check-package.mjs'), exclude: SCOPE.exclude }),
    /Unclassified JavaScript source: scripts\/check-package\.mjs/u,
  );
});

test('the coverage CLI measures its own package and fails when the floor is missed', context => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-cdn-runner-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const own = join(root, 'packages', 'lyra-cdn');
  mkdirSync(join(root, 'packages'));
  symlinkSync(join(ROOT, '../..', 'scripts'), join(root, 'scripts'), 'junction');
  stageScripts({ from: join(ROOT, '..', 'lyra-ui'), to: join(root, 'packages', 'lyra-ui'), files: ['scripts/is-main-module.mjs'] });
  const staged = stageScripts({ from: ROOT, to: own, files: SCOPE.include });
  writeFileSync(join(own, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node --test scripts/partial.test.mjs' } }));
  writeFileSync(join(own, 'scripts/partial.test.mjs'),
    "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { SCOPE } from './coverage.mjs';\ntest('reads scope', () => assert.equal(SCOPE.label, '@aceshooting/lyra-cdn'));\n");
  const result = spawnSync(process.execPath, [staged[SCOPE.include.indexOf('scripts/coverage.mjs')]], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /@aceshooting\/lyra-cdn coverage - lines \d+(?:\.\d+)?% \(\d+\/\d+\)/u);
  const metadata = JSON.parse(readFileSync(join(own, 'coverage/coverage-metadata.json'), 'utf8'));
  assert.equal(metadata.package, '@aceshooting/lyra-cdn');
  assert.equal(metadata.complete, true);
});
