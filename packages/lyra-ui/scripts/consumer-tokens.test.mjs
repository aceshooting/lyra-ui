import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./lyra-ui.mjs', import.meta.url));

test('checks component, global and retained token names within the requested source paths', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-tokens-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, 'check-tokens', ...args], { cwd, encoding: 'utf8' });
  const put = (path, content) => writeFileSync(join(cwd, path), content);
  mkdirSync(join(cwd, 'app', 'nested'), { recursive: true });
  mkdirSync(join(cwd, 'app', 'node_modules'));
  put('app/good.css', `:root {
    --lr-activity-feed-bg: var(--lr-theme-color-brand-fill-loud);
    padding: var(--lr-size-0-02em);
    color: var(--lr-color-text, var(--_lr-private));
    /* --lr-ignored-comment: var(--lr-unknown); */
  }`);
  put('app/nested/style.ts', 'const sheet = css`p { color: var(\n  --lr-color-texts, red); }`;');
  put('app/view.html', '<p style="--lr-typo: transparent"></p>');
  put('app/notes.md', 'var(--lr-unscanned)');
  put('app/node_modules/vendor.css', 'x { color: var(--lr-vendor); }');
  put('outside.css', 'x { color: var(--lr-outside); }');
  const clean = run('app/**/*.css');
  assert.equal(clean.status, 0, clean.stderr);
  const selected = run('app/**/*.{ts,html}');
  assert.equal(selected.status, 1, selected.stderr);
  assert.match(selected.stderr, /style\.ts:2:3: Unknown token --lr-color-texts\. Did you mean --lr-color-text\?/);
  assert.match(selected.stderr, /view\.html:1:11: Unknown token --lr-typo/);
  const directory = run('app', 'app/good.css');
  assert.match(directory.stdout, /Checked 3 file\(s\), found 2 unknown/);
  assert.doesNotMatch(directory.stderr, /vendor|outside|unscanned/);
  assert.equal(run('app/missing*.ts').status, 2);
  assert.equal(run('app/good.css', 'missing').status, 2);
  assert.equal(run('--help').status, 0);
});

test('scans the current directory by default and handles static CSSOM operations and object declarations', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'lyra-token-cssom-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, 'widget.tsx'), [
    "style.setProperty('--lr-color-text', 'red');",
    "const sheet = { '--lr-color-texts': 'red' };",
    "style.getPropertyValue('--lr-color-texts');",
    "style.removeProperty('--lr-color-texts');",
    "// style.setProperty('--lr-ignored', 'red');",
  ].join('\n'));
  const scan = spawnSync(process.execPath, [cli, 'check-tokens'], { cwd, encoding: 'utf8' });
  assert.equal(scan.status, 1, scan.stderr);
  assert.match(scan.stdout, /Checked 1 file\(s\), found 3 unknown/);
  assert.deepEqual([...scan.stderr.matchAll(/widget\.tsx:(\d+):\d+: Unknown token --lr-color-texts/g)].map(match => Number(match[1])), [2, 3, 4]);
  assert.doesNotMatch(scan.stderr, /--lr-ignored/);
  const option = spawnSync(process.execPath, [cli, 'check-tokens', '--unknown'], { cwd, encoding: 'utf8' });
  assert.equal(option.status, 2);
  assert.match(option.stderr, /Unknown option --unknown/);
});
