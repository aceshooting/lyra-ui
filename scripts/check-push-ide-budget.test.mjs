import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkPushIdeBudget } from './check-push-ide-budget.mjs';
import { COMPANION_MANIFESTS } from '../packages/lyra-ui/scripts/companion-manifests.mjs';

const source = fileURLToPath(new URL('../', import.meta.url));

test('packs a reviewed fixture commit and checks its own budget', { skip: process.platform === 'win32' }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-ide-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' }).trim();
  const write = (path, value) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  };
  const copy = (path) => write(path, readFileSync(join(source, path)));
  git('init', '--quiet');
  // Exercise the actual sync and archive validator, with small editor inputs independent of release headroom.
  for (const directory of ['scripts', 'packages/lyra-ui/scripts']) {
    for (const file of readdirSync(join(source, directory))) {
      if (/\.(?:mjs|json)$/u.test(file)) copy(join(directory, file));
    }
  }
  for (const file of ['.nvmrc', 'packages/lyra-ide/package.json', 'packages/lyra-ide/scripts/sync.mjs']) copy(file);
  const ide = JSON.parse(readFileSync(join(root, 'packages/lyra-ide/package.json'), 'utf8'));
  write('package.json', JSON.stringify({ private: true, packageManager: ide.packageManager }));
  write('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n");
  write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
  write('packages/lyra-ui/package.json', JSON.stringify({ name: '@aceshooting/lyra-ui', version: ide.version }));
  for (const name of ['lyra-ui', ...COMPANION_MANIFESTS.map((companion) => companion.directory)]) write(`packages/${name}/custom-elements.json`, '{"modules":[]}');
  write('packages/lyra-ui/web-types.json', JSON.stringify({ version: ide.version }));
  write('packages/lyra-ui/vscode-html-data.json', '{"tags":[]}');
  write('packages/lyra-ui/vscode-css-data.json', '{"properties":[]}');
  const budgetFile = 'packages/lyra-ui/scripts/package-budgets.json';
  const budgets = JSON.parse(readFileSync(join(root, budgetFile), 'utf8'));
  const maximum = budgets.companions['@aceshooting/lyra-ide'].maximum;
  Object.assign(maximum, { packedBytes: 100_000, unpackedBytes: 100_000, fileCount: 20 });
  write(budgetFile, JSON.stringify(budgets));
  git('add', '.');
  git('commit', '--quiet', '-m', 'Fixture archive');
  const sha = git('rev-parse', 'HEAD');
  assert.match(await checkPushIdeBudget({ root, sha }), /Skipped IDE archive check/u);
  const report = await checkPushIdeBudget({ root, sha, trustedRevision: true });
  assert.match(report, /within hard package budgets/u);
  const { packedBytes } = JSON.parse(report.split('\n')[0].slice('Package size measurement: '.length));
  assert.ok(packedBytes > 1);
  maximum.packedBytes = packedBytes - 1;
  write(budgetFile, JSON.stringify(budgets));
  git('commit', '-qam', 'Tight fixture budget');
  await assert.rejects(checkPushIdeBudget({ root, sha: 'HEAD', trustedRevision: true }), {
    message: new RegExp(`packedBytes ${packedBytes.toLocaleString('en')} exceeds hard budget ${maximum.packedBytes.toLocaleString('en')}`, 'u'),
  });
});
