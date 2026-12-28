import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  blockedJobs, ciJobs, criticalPathRanks, hostCores, jobMatcher, parseCpuMax, pickReady, selectJobs, settleJobProcess, treePids, validateJobs,
} from './ci-local.mjs';
import { COVERAGE_SHARD_TOTAL } from '../packages/lyra-ui/scripts/coverage-shard-runner.mjs';
import { buildLintInventory, readPackageScripts } from '../packages/lyra-ui/scripts/lint-ci-shard.mjs';

const job = (id, extra = {}) => ({ id, cost: 10, cores: 1, needs: [], mutex: [], order: 0, ...extra });

test('cgroup quotas cap the core budget, keeping two cores back', () => {
  assert.equal(parseCpuMax('max 100000'), undefined);
  assert.equal(parseCpuMax('1600000 100000'), 16);
  assert.equal(parseCpuMax(''), undefined);
  assert.equal(hostCores({ cpuMax: '1600000 100000', cores: 128 }), 14);
  assert.equal(hostCores({ cpuMax: 'max 100000', cores: 128 }), 126);
  assert.equal(hostCores({ cpuMax: undefined, cores: 2 }), 1);
});

test('critical-path ranks add the longest dependent chain', () => {
  const jobs = [job('a', { cost: 5 }), job('b', { cost: 7, needs: ['a'] }), job('c', { cost: 1, needs: ['a'] }), job('d', { cost: 3, needs: ['b'] })];
  const ranks = criticalPathRanks(jobs);
  assert.deepEqual([...ranks].sort(), [['a', 15], ['b', 10], ['c', 1], ['d', 3]]);
  assert.throws(() => criticalPathRanks([job('x', { needs: ['y'] }), job('y', { needs: ['x'] })]), /cycle/u);
});

test('validation rejects duplicate ids, unknown needs and non-positive weights', () => {
  assert.throws(() => validateJobs([job('a'), job('a')]), /duplicate/u);
  assert.throws(() => validateJobs([job('a', { needs: ['missing'] })]), /unknown job/u);
  assert.throws(() => validateJobs([job('a', { cores: 0 })]), /positive/u);
});

test('ready jobs start highest rank first while their cores and mutexes fit', () => {
  const jobs = [
    job('wide', { cores: 8, order: 0 }), job('long', { cores: 4, order: 1 }), job('small', { cores: 2, order: 2 }),
    job('locked', { cores: 1, order: 3, mutex: ['tree'] }), job('waiting', { needs: ['wide'], order: 4 }),
  ];
  const ranks = new Map([['wide', 50], ['long', 90], ['small', 10], ['locked', 5], ['waiting', 1]]);
  const state = new Map(jobs.map(({ id }) => [id, 'pending']));
  const picked = pickReady({ pending: jobs, state, ranks, freeCores: 7, budget: 16, heldMutexes: ['tree'], running: 1 });
  assert.deepEqual(picked.map(({ id }) => id), ['long', 'small']);
  // A job wider than the budget still runs alone on an idle pool.
  const alone = pickReady({ pending: [job('huge', { cores: 64 })], state: new Map(), ranks: new Map([['huge', 1]]), freeCores: 16, budget: 16, heldMutexes: [], running: 0 });
  assert.deepEqual(alone.map(({ id }) => id), ['huge']);
});

test('two jobs sharing a mutex never start together', () => {
  const jobs = [job('a', { mutex: ['pkg'] }), job('b', { mutex: ['pkg'], order: 1 })];
  const picked = pickReady({ pending: jobs, state: new Map(), ranks: new Map([['a', 2], ['b', 1]]), freeCores: 10, budget: 10, heldMutexes: [], running: 0 });
  assert.deepEqual(picked.map(({ id }) => id), ['a']);
});

test('dependents of a failed or skipped job are blocked', () => {
  const pending = [job('x', { needs: ['a'] }), job('y', { needs: ['b'] }), job('z', { needs: ['c'] })];
  const state = new Map([['a', 'failed'], ['b', 'skipped'], ['c', 'passed']]);
  assert.deepEqual(blockedJobs(pending, state).map(({ id }) => id), ['x', 'y']);
});

test('process trees follow parent links, including detached descendants', () => {
  const table = new Map([[1, { ppid: 0 }], [10, { ppid: 1 }], [11, { ppid: 10 }], [12, { ppid: 11 }], [20, { ppid: 1 }]]);
  assert.deepEqual(treePids(table, 10).sort(), [10, 11, 12]);
  assert.deepEqual(treePids(table, 99), []);
});

test('selection keeps the dependencies of every selected job', () => {
  const jobs = [job('build'), job('coverage:1', { needs: ['build'] }), job('lint:1', { needs: ['snapshot'] }), job('snapshot')];
  assert.deepEqual(selectJobs(jobs, /^coverage/u).map(({ id }) => id), ['build', 'coverage:1']);
});

test('--only names jobs by prefix or exact id without compiling a regex', () => {
  const ids = ['build', 'lint:1', 'lint-extra', 'snapshot:lint', 'coverage:1'];
  const pick = (pattern) => ids.filter((id) => jobMatcher(pattern).test(id));
  assert.deepEqual(pick('^(build|lint)'), ['build', 'lint:1', 'lint-extra']);
  assert.deepEqual(pick('coverage, snapshot:lint'), ['snapshot:lint', 'coverage:1']);
  assert.deepEqual(pick('lint:1$|build$'), ['build', 'lint:1']);
  assert.deepEqual(pick('.*'), []);
});

test('--only without a matching job fails instead of passing an empty run', () => {
  for (const args of [['--only'], ['--only', 'coverage:999$'], ['--list', '--only', 'typo']]) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('ci-local.mjs', import.meta.url)), ...args], { encoding: 'utf8' });
    assert.equal(result.status, 2, `${args}: ${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /--only names no job/u);
  }
});

test('the Rust server job runs where cargo is, and its absence is said', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ci-local-cargo-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const list = (only) => spawnSync(process.execPath, [fileURLToPath(new URL('ci-local.mjs', import.meta.url)), '--list', '--only', only],
    { encoding: 'utf8', env: { ...process.env, PATH: directory } });
  const without = list('rust:');
  assert.equal(without.status, 0, without.stderr);
  assert.match(without.stdout, /rust:assets/u);
  assert.doesNotMatch(without.stdout, /rust:server/u);
  assert.match(without.stderr, /NOT CHECKED: rust:server .*cargo is not installed/u);
  assert.equal(list('rust:server$').status, 2, 'asked for alone, it cannot pass');
  assert.doesNotMatch(list('docs:build').stderr, /rust/u, 'a selection without it says nothing');
  writeFileSync(join(directory, 'cargo'), '#!/bin/sh\n', { mode: 0o755 });
  const found = list('rust:');
  assert.match(found.stdout, /rust:server/u);
  assert.equal(found.stderr, '');
});

test('the catalogue is a valid graph that schedules every lint inventory command', async () => {
  const jobs = validateJobs(await ciJobs({ coveragePages: 4, firefoxShards: 6, platformPages: 4 }));
  const commands = new Set(jobs.filter(({ workspace }) => workspace === 'lint').map(({ command }) => command));
  for (const item of buildLintInventory(readPackageScripts())) {
    assert.ok([...commands].some((command) => command.endsWith(` && ${item.command}`)), item.command);
  }
  for (let shard = 1; shard <= COVERAGE_SHARD_TOTAL; shard += 1) assert.ok(jobs.some(({ id }) => id === `coverage:${shard}`));
  assert.equal(jobs.filter(({ id }) => id.startsWith('platform:firefox:')).length, 6);
  assert.ok(jobs.every((entry) => entry.workspace === 'main' || entry.workspace === 'host' || entry.needs.length > 0));
});

test('idle detection counts per-process progress, so a reaped subtree never reads as idleness', async () => {
  const { cpuProgress } = await import('./ci-local.mjs');
  const before = new Map([[1, 100], [2, 5000]]);
  // Process 2 (a browser with a large total) is gone; 1 advanced by 3 ticks; 3 is new.
  const table = new Map([[1, { ticks: 103 }], [3, { ticks: 7 }]]);
  assert.equal(cpuProgress(before, table, [1, 3]), 10);
  assert.equal(cpuProgress(new Map([[1, 103]]), new Map([[1, { ticks: 103 }]]), [1]), 0);
});

test('the pool overcommits declared weights only while measured CPU use is low', async () => {
  const { capacityFor } = await import('./ci-local.mjs');
  assert.equal(capacityFor({ budget: 62, overcommit: 1.5, utilization: undefined }), 62);
  assert.equal(capacityFor({ budget: 62, overcommit: 1.5, utilization: 0.5 }), 93);
  assert.equal(capacityFor({ budget: 62, overcommit: 1.5, utilization: 0.95 }), 62);
});

test('a job whose process cannot be started settles once, with a complete log', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'ci-local-settle-'));
  try {
    for (const [name, command, args, expected] of [
      ['missing', 'lyra-missing-command', [], (result) => assert.equal(result.error.code, 'ENOENT')],
      ['passing', process.execPath, ['-e', ''], (result) => assert.equal(result.code, 0)],
      ['failing', process.execPath, ['-e', 'process.exit(7)'], (result) => assert.equal(result.code, 7)],
    ]) {
      const log = join(directory, name);
      const output = createWriteStream(log);
      const child = spawn(command, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout?.pipe(output, { end: false });
      child.stderr?.pipe(output, { end: false });
      const results = [];
      await new Promise((resolve) => settleJobProcess(child, output, (result) => { results.push(result); resolve(); }, 10));
      assert.equal(output.writableFinished, true, name);
      assert.equal(results.length, 1, name);
      expected(results[0]);
      if (name === 'missing') {
        assert.match(readFileSync(log, 'utf8'), /ENOENT/u);
        child.emit('error', new Error('again'));
        await new Promise((resolve) => setTimeout(resolve, 30));
        assert.equal(results.length, 1, 'a later event must not settle the job twice');
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('no job command embeds the checkout path, which may contain shell metacharacters', async () => {
  const repositoryRoot = fileURLToPath(new URL('..', import.meta.url)).replace(/[/]$/u, '');
  const jobs = await ciJobs();
  const companions = jobs.find(({ id }) => id === 'pack:companions');
  assert.match(companions.command, /cp -a "\$CI_LOCAL_REPOSITORY\/packages\/lyra-ui\/dist"/u);
  for (const { id, command } of jobs) assert.equal(command.includes(repositoryRoot), false, id);
});

test('the local run includes the file-size and live-chat bundle checks of the workflow', async () => {
  const commands = (await ciJobs({ includeLint: false })).map((entry) => entry.command);
  for (const command of ['pnpm check:file-sizes', 'pnpm --filter @aceshooting/lyra-live check:bundles']) {
    assert.ok(commands.includes(command), command);
  }
});
