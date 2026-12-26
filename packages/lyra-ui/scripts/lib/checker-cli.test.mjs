import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  hasFlag,
  optionValue,
  parseCheckerCliOptions,
  resolvePackageSourceRoots,
  syncGeneratedFile,
} from './checker-cli.mjs';

test('optionValue, hasFlag, and parseCheckerCliOptions parse CLI flags consistently', () => {
  const argv = ['node', 'checker.mjs', '--package-dir', '/tmp/pkg', '--baseline', 'base.json', '--report'];
  assert.equal(optionValue('--package-dir', argv), '/tmp/pkg');
  assert.equal(optionValue('--missing', argv), undefined);
  assert.equal(hasFlag('--report', argv), true);
  assert.equal(hasFlag('--check', argv), false);

  const parsed = parseCheckerCliOptions('/default/pkg', argv);
  assert.equal(parsed.packageDir, path.resolve('/tmp/pkg'));
  assert.equal(parsed.baselinePath, path.resolve(process.cwd(), 'base.json'));
  assert.equal(parsed.writeBaselinePath, undefined);
  assert.equal(parsed.reportOnly, true);
});

test('resolvePackageSourceRoots uses components/internal for lyra-ui layout and src/ fallback for companions', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-checker-roots-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const corePkg = path.join(root, 'core');
  fs.mkdirSync(path.join(corePkg, 'src', 'components'), { recursive: true });
  fs.mkdirSync(path.join(corePkg, 'src', 'internal'), { recursive: true });
  fs.mkdirSync(path.join(corePkg, 'src', 'translations'), { recursive: true });
  assert.deepEqual(resolvePackageSourceRoots(corePkg), [
    path.join(corePkg, 'src', 'components'),
    path.join(corePkg, 'src', 'internal'),
  ]);

  const companionPkg = path.join(root, 'companion');
  fs.mkdirSync(path.join(companionPkg, 'src', 'editor'), { recursive: true });
  assert.deepEqual(resolvePackageSourceRoots(companionPkg), [path.join(companionPkg, 'src')]);
});

test('syncGeneratedFile supports write mode and fresh/stale check modes', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-sync-gen-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'nested', 'out.ts');

  assert.deepEqual(syncGeneratedFile(target, 'export const a = 1;\n', { check: true }), {
    fresh: false,
    message: `${target} is stale.`,
  });
  assert.throws(
    () => syncGeneratedFile(target, 'export const a = 1;\n', { check: true, staleMessage: 'stale!', throwOnStale: true }),
    /stale!/,
  );
  assert.deepEqual(syncGeneratedFile(target, 'export const a = 1;\n', { check: false }), { fresh: true });
  assert.deepEqual(syncGeneratedFile(target, 'export const a = 1;\n', { check: true }), { fresh: true });
});
