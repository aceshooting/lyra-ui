import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkCdnPackage } from './check-package.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = dirname(dirname(packageDir));

function scratchRepo(context, mutate) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-cdn-pkg-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    'package.json': JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')),
    'packages/lyra-ui/package.json': JSON.parse(readFileSync(join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')),
    'packages/lyra-cdn/package.json': JSON.parse(readFileSync(join(repoRoot, 'packages/lyra-cdn/package.json'), 'utf8')),
  };
  mutate?.(files);
  for (const [rel, data] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, JSON.stringify(data));
  }
  writeFileSync(join(root, 'packages/lyra-cdn/README.md'), readFileSync(join(packageDir, 'README.md'), 'utf8'));
  return root;
}

test('the committed manifest passes the CDN package contract on CLI and API', () => {
  assert.doesNotThrow(() => checkCdnPackage());
  const out = execFileSync(process.execPath, [join(packageDir, 'scripts', 'check-package.mjs')], { encoding: 'utf8' });
  assert.equal(out, 'lyra-cdn package contract passed.\n');
});

for (const [label, mutate] of [
  ['wrong name', (f) => { f['packages/lyra-cdn/package.json'].name = '@aceshooting/other'; }],
  ['private flag', (f) => { f['packages/lyra-cdn/package.json'].private = true; }],
  ['older node floor', (f) => { f['packages/lyra-cdn/package.json'].engines.node = '>=20'; }],
  ['runtime dependency', (f) => { f['packages/lyra-cdn/package.json'].dependencies = { lit: '^3' }; }],
  ['phantom esbuild devDependency', (f) => { f['packages/lyra-cdn/package.json'].devDependencies.esbuild = '^0.25.0'; }],
  ['missing lyra-live workspace devDependency', (f) => { delete f['packages/lyra-cdn/package.json'].devDependencies['@aceshooting/lyra-live']; }],
  ['version drift from lyra-ui', (f) => { f['packages/lyra-cdn/package.json'].version = '0.0.1'; }],
  ['missing exports field', (f) => { delete f['packages/lyra-cdn/package.json'].exports; }],
  ['missing stylesheet export', (f) => { delete f['packages/lyra-cdn/package.json'].exports['./theme.css']; }],
  ['unmirrored lyra-ui stylesheet', (f) => { f['packages/lyra-ui/package.json'].exports['./extra.css'] = './dist/extra.css'; }],
  ['missing lyra-ui exports', (f) => { delete f['packages/lyra-ui/package.json'].exports; }],
]) {
  test(`refuses ${label}`, context => {
    const root = scratchRepo(context, mutate);
    assert.throws(() => checkCdnPackage(root), { name: 'AssertionError' });
  });
}
