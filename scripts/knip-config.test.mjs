import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import knipConfig from '../knip.config.js';

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const knipBin = path.join(repoRoot, 'node_modules', 'knip', 'bin', 'knip.js');

const SOURCE_WORKSPACES = [
  'packages/lyra-ui',
  'packages/lyra-docs',
  'packages/lyra-gen',
  'packages/lyra-live',
  'packages/lyra-map',
  'packages/lyra-3d',
];

function parseWorkspaceProjectPaths(debugOutput, workspaceName) {
  const header = `[${workspaceName}] Finding project paths`;
  const start = debugOutput.indexOf(header);
  if (start === -1) return null;
  const nextSection = debugOutput.indexOf('\n[', start + header.length);
  const block = nextSection === -1 ? debugOutput.slice(start) : debugOutput.slice(start, nextSection);
  const countMatch = /paths:\s*Set\((\d+)\)/u.exec(block);
  if (!countMatch) return null;
  const patternsMatch = /patterns:\s*\[([\s\S]*?)\]/u.exec(block);
  const patterns = patternsMatch
    ? [...patternsMatch[1].matchAll(/'([^']+)'/gu)].map((match) => match[1])
    : [];
  return { count: Number(countMatch[1]), patterns };
}

test('parseWorkspaceProjectPaths reads resolved counts and patterns from knip debug output', () => {
  const empty = parseWorkspaceProjectPaths(
    "[packages/lyra-ui] Finding project paths\n{\n  patterns: [\n    '!src/**/*.ts'\n  ],\n  paths: Set(0) {}\n}\n",
    'packages/lyra-ui',
  );
  assert.deepEqual(empty, { count: 0, patterns: ['!src/**/*.ts'] });

  const populated = parseWorkspaceProjectPaths(
    "[packages/lyra-ui] Finding project paths\n{\n  patterns: [\n    'src/**/*.ts',\n    '!src/**/*.test.ts'\n  ],\n  paths: Set(3830) {\n    'a'\n  }\n}\n[packages/lyra-flags] Finding entry paths\n",
    'packages/lyra-ui',
  );
  assert.deepEqual(populated, { count: 3830, patterns: ['src/**/*.ts', '!src/**/*.test.ts'] });
  assert.equal(parseWorkspaceProjectPaths('unrelated output', 'packages/lyra-ui'), null);
});

test('every source workspace enables production project analysis over src/ with trailing ! markers', () => {
  for (const workspace of SOURCE_WORKSPACES) {
    const config = knipConfig.workspaces[workspace];
    assert.ok(config, `knip.config.js must define workspace ${workspace}`);
    const project = config.project ?? [];
    const hasProductionSrc = project.some(
      (pattern) => !pattern.startsWith('!') && pattern.startsWith('src/') && pattern.endsWith('!'),
    );
    assert.equal(
      hasProductionSrc,
      true,
      `${workspace} project must include a positive production src/ pattern ending with !`,
    );
  }

  const lyraUi = knipConfig.workspaces['packages/lyra-ui'];
  for (const excluded of ['!src/**/*.test.ts!', '!src/**/*.stories.ts!', '!src/**/fixtures/**/*.ts!']) {
    assert.ok(
      lyraUi.project.includes(excluded),
      `packages/lyra-ui project must exclude ${excluded} in production mode`,
    );
  }

  for (const entry of lyraUi.entry) {
    if (!entry.endsWith('!')) continue;
    const relativePath = entry.slice(0, -1);
    if (/[*{}[\]?]/u.test(relativePath)) continue;
    assert.equal(
      existsSync(path.join(repoRoot, 'packages/lyra-ui', relativePath)),
      true,
      `packages/lyra-ui production entry must exist on disk: ${relativePath}`,
    );
  }

  const lyraUiIgnores = Object.keys(knipConfig.ignoreIssues ?? {}).filter((key) =>
    key.startsWith('packages/lyra-ui/'),
  );
  assert.deepEqual(
    lyraUiIgnores,
    [],
    'packages/lyra-ui should not suppress exports or files via knip ignoreIssues',
  );
});

test('knip --production analyzes a non-empty set of packages/lyra-ui/src/ files', () => {
  const result = spawnSync(
    process.execPath,
    [knipBin, '--production', '--workspace', 'packages/lyra-ui', '--include', 'files', '--debug', '--no-progress', '--no-exit-code'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  assert.equal(result.error, undefined, `knip failed to spawn: ${result.error?.message}`);
  assert.equal(result.status, 0, `knip exited with ${result.status}: ${result.stderr}`);

  const parsed = parseWorkspaceProjectPaths(`${result.stdout}\n${result.stderr}`, 'packages/lyra-ui');
  assert.ok(parsed, 'knip --debug output must include [packages/lyra-ui] Finding project paths');
  assert.ok(
    parsed.patterns.includes('src/**/*.ts'),
    `expected positive src/**/*.ts pattern in production mode, got: ${parsed.patterns.join(', ')}`,
  );
  assert.equal(
    parsed.patterns.includes('!src/**/*.ts'),
    false,
    'src/**/*.ts must not be negated in production mode (missing trailing !)',
  );
  assert.ok(
    parsed.count >= 1000,
    `expected knip --production to analyze packages/lyra-ui/src/ files, got ${parsed.count}`,
  );
});
