import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MIGRATION_ORIGINS, parseArgs } from './migrate-wa.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const migrateCli = path.join(scriptDir, 'migrate-wa.mjs');
const lyraUiCli = path.join(scriptDir, 'lyra-ui.mjs');
const repoRoot = path.resolve(scriptDir, '..', '..', '..');

function collectMarkdown(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collectMarkdown(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) found.push(full);
  }
  return found;
}

test('migrate-wa CLI accepts --origin=lyra-v38, lists it in --help, and reports supported origins on error', () => {
  assert.ok(MIGRATION_ORIGINS.includes('lyra-v38'), 'MIGRATION_ORIGINS must include lyra-v38');
  assert.equal(parseArgs(['--origin=lyra-v38', 'src']).origin, 'lyra-v38');

  for (const [label, args] of [
    ['lyra-ui-migrate', [migrateCli, '--help']],
    ['lyra-ui migrate-wa', [lyraUiCli, 'migrate-wa', '--help']],
  ]) {
    const help = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.equal(help.status, 0, `${label}: ${help.stderr}`);
    assert.match(help.stdout, /--origin=[^\n]*lyra-v38/, `${label} usage synopsis must include lyra-v38`);
    assert.match(help.stdout, /--origin=lyra-v38\s+migrate names/, `${label} option list must describe lyra-v38`);
  }

  assert.throws(
    () => parseArgs(['--origin=lyra-v999', 'src']),
    /Unknown migration origin: lyra-v999\. Supported origins: .*lyra-v38/,
  );

  const badOrigin = spawnSync(process.execPath, [migrateCli, '--origin=lyra-v999', 'src'], { encoding: 'utf8' });
  assert.equal(badOrigin.status, 1);
  assert.match(badOrigin.stderr, /Unknown migration origin: lyra-v999\. Supported origins: .*lyra-v38/);
});

test('every --origin profile referenced in plugins/lyra-ui and authored migration docs is accepted by migrate-wa and listed in --help', () => {
  const help = spawnSync(process.execPath, [migrateCli, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);

  const docFiles = [
    ...collectMarkdown(path.join(repoRoot, 'plugins', 'lyra-ui')),
    ...collectMarkdown(path.join(repoRoot, 'packages', 'lyra-ui', 'llms', 'shared')),
    path.join(repoRoot, 'packages', 'lyra-ui', 'llms', '00-llms-txt-intro.md'),
    path.join(repoRoot, 'packages', 'lyra-ui', 'llms', '00-preamble.md'),
  ].filter((file) => fs.existsSync(file));

  assert.ok(docFiles.length > 0, 'expected plugin and authored migration markdown files');

  const referencedOrigins = new Set();
  for (const file of docFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(/--origin=([a-z0-9-]+)(?![a-z0-9*-])/g)) {
      const origin = match[1];
      referencedOrigins.add(origin);
      assert.ok(
        MIGRATION_ORIGINS.includes(origin),
        `${path.relative(repoRoot, file)} references unsupported --origin=${origin} (supported: ${MIGRATION_ORIGINS.join(', ')})`,
      );
      assert.equal(parseArgs([`--origin=${origin}`, 'src']).origin, origin);
      assert.ok(
        help.stdout.includes(`--origin=${origin}`),
        `migrate-wa --help is missing documented --origin=${origin} referenced by ${path.relative(repoRoot, file)}`,
      );
    }
  }
  assert.ok(referencedOrigins.has('lyra-v38'), 'expected plugin/docs references to include lyra-v38');
});
