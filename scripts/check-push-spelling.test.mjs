import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkPushSpelling } from './check-push-spelling.mjs';
import { pinnedToolPath } from './lib/pinned-tool.mjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-push-spelling-'));
  t.after(() => rmSync(cwd, { recursive: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const edit = (path, contents) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), contents);
  };
  const commit = () => {
    git('add', '--all', '--force');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgSign=false',
      'commit', '--quiet', '--no-verify', '-m', 'Test');
    return git('rev-parse', 'HEAD');
  };
  git('init', '--quiet', '--template=');
  return { cwd, edit, commit };
}

test('a cold spelling tool is never downloaded by the push check', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-push-spelling-'));
  t.after(() => rmSync(cwd, { recursive: true }));
  const binary = await pinnedToolPath('typos', {
    allowDownload: false,
    cacheDir: cwd,
    probe: () => '',
    fetchImpl: () => assert.fail('Unexpected download'),
  });
  assert.equal(binary, null);
  const script = new URL('./check-push-spelling.mjs', import.meta.url).href;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { checkPushSpelling } from ${JSON.stringify(script)};
    process.exitCode = await checkPushSpelling({
      cwd: process.cwd(), commit: 'HEAD', paths: ['README.md'], report: console.log,
    });
  `], { cwd, env: { ...process.env, PATH: cwd, LYRA_TOOLS_CACHE: cwd }, encoding: 'utf8' });
  assert.match(output, /Skipping local spelling check.*CI runs the full check/u);
});

test('push spelling uses committed content, configuration and ignore rules', async t => {
  if (!(await pinnedToolPath('typos', { allowDownload: false }))) {
    t.skip('The pinned spelling tool is not installed or cached.');
    return;
  }
  const { cwd, edit, commit } = fixture(t);
  edit('_typos.toml', '[files]\nignore-hidden = false\nextend-exclude = ["excluded.md"]\n');
  edit('.gitattributes', 'locale.test.ts export-ignore\n');
  edit('.gitignore', 'ignored.md\n');
  edit('sub/.ignore', 'hidden.md\n');
  const localized = 'Sie';
  edit('locale.test.ts', localized);
  edit('excluded.md', localized);
  edit('ignored.md', localized);
  edit('sub/hidden.md', localized);
  const bad = commit();
  edit('locale.test.ts', 'English');
  edit('_typos.toml', '[default.extend-words]\n' + localized + ' = "' + localized + '"\n');
  edit('.gitignore', '');
  edit('sub/.ignore', '');

  const warnings = [];
  const check = (sha, paths) => checkPushSpelling({ cwd, commit: sha, paths, report: message => warnings.push(message) });
  assert.equal(await check(bad, ['ignored.md', 'excluded.md', 'sub/hidden.md', 'deleted.md']), 0);
  assert.equal(await check(bad, ['locale.test.ts']), 2);
  assert.match(warnings.join('\n'), /locale\.test\.ts:1: error:/u);
  assert.equal(await check(bad, ['_typos.toml']), 2);

  const good = commit();
  edit('locale.test.ts', localized);
  const allowed = commit();
  assert.equal(await check(allowed, ['locale.test.ts']), 0);
  assert.equal(await check(good, ['_typos.toml']), 0);
});
