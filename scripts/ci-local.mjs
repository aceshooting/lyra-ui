#!/usr/bin/env node
// Runs the CI-equivalent workload of .github/workflows/ci.yml on one large host as ONE scheduled job
// pool instead of sequential phases: every lint command, the coverage shards, the platform browser
// legs, the companion suites, the docs/Storybook checks and the packed-consumer contracts become
// jobs with a core weight, a measured or estimated cost and explicit dependencies. Ready jobs start
// longest-critical-path first whenever their cores fit, so a 128-core host stays busy until the
// last job ends.
//
// Generated-artifact writers never share a tree with readers. The main checkout builds once and
// runs the read-only suites; four detached worktree snapshots of the same content (HEAD plus the
// working-tree overlay) host what CI runs on separate runners: `lint` (the lint inventory and the
// static hygiene checks, with no library build, as CI's lint lanes), `static` (regenerate-and-diff
// of registrations and the packaged skills), `pack` (the real prepack tarball, the packed-consumer
// contracts and the package tests that rebuild packages) and `companions` (the companion tarballs,
// packed from the main build as CI's companion job downloads it).
//
// A job that exceeds three times its cost, or whose process tree uses no CPU for two minutes, is
// killed and reported by name, so a hang never idles the host.
//
// Usage: node scripts/ci-local.mjs [--list] [--only <regex>] [--fail-fast] [--keep-worktrees]
// Environment: CI_LOCAL_CORES (core budget; default: cgroup quota or every core but two),
// CI_LOCAL_OVERCOMMIT (weighted cores the pool may commit while measured use is low; default 1.5),
// CI_LOCAL_DIR (logs + snapshots; default ../<checkout>_worktrees/ci-local-<stamp>),
// CI_LOCAL_COVERAGE_PAGES, CI_LOCAL_FIREFOX_SHARDS, CI_LOCAL_IDLE_SECONDS, CI_LOCAL_SKIP_FONT_CHECK.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COVERAGE_SHARD_TOTAL } from '../packages/lyra-ui/scripts/coverage-shard-runner.mjs';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CORES_PER_PAGE = 2;
const MIN_TIMEOUT_SECONDS = 240;
const TIMEOUT_FACTOR = 3;
const DEFAULT_IDLE_SECONDS = 120;
const SAMPLE_SECONDS = 10;
// CPU a live job must burn per idle window: a tenth of a second is far below any real test, build
// or browser page, and far above a process blocked forever on a pipe, a socket or a dead page.
const IDLE_CPU_SECONDS = 0.1;

/** Cores this process may use: the cgroup v2 quota when one is set, else every core but two. */
export function hostCores({ cpuMax = readCpuMax(), cores = availableParallelism() } = {}) {
  const quota = parseCpuMax(cpuMax);
  const available = quota === undefined ? cores : Math.min(cores, quota);
  return Math.max(1, available - 2);
}

/** `cpu.max` ("max 100000" or "<quota> <period>") as whole cores, or undefined when unlimited. */
export function parseCpuMax(text) {
  const match = String(text ?? '').trim().match(/^(max|\d+)\s+(\d+)$/u);
  if (!match || match[1] === 'max') return undefined;
  return Math.max(1, Math.floor(Number(match[1]) / Number(match[2])));
}

function readCpuMax() {
  try { return readFileSync('/sys/fs/cgroup/cpu.max', 'utf8'); } catch { return undefined; }
}

/**
 * Critical-path rank per job: its own cost plus the longest chain of dependents behind it. Starting
 * the highest rank first keeps long chains (pack -> packed contracts) from starting last.
 */
export function criticalPathRanks(jobs) {
  const dependents = new Map(jobs.map((job) => [job.id, []]));
  for (const job of jobs) for (const need of job.needs) dependents.get(need)?.push(job.id);
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const ranks = new Map();
  const visit = (id, trail = new Set()) => {
    if (ranks.has(id)) return ranks.get(id);
    if (trail.has(id)) throw new Error(`ci-local: dependency cycle through ${id}`);
    trail.add(id);
    const tail = Math.max(0, ...dependents.get(id).map((next) => visit(next, trail)));
    trail.delete(id);
    const rank = byId.get(id).cost + tail;
    ranks.set(id, rank);
    return rank;
  };
  for (const job of jobs) visit(job.id);
  return ranks;
}

/**
 * Weighted cores the pool may hand out. Declared weights are ceilings (two cores per page), and
 * suites spend much of their time waiting on pages, so while the pool's measured CPU use stays
 * under `threshold` of the budget it may commit up to `overcommit` times the budget.
 */
export function capacityFor({ budget, overcommit, utilization, threshold = 0.8 }) {
  return utilization !== undefined && utilization < threshold ? Math.floor(budget * overcommit) : budget;
}

/** This process's cgroup CPU usage in microseconds (cgroup v2), or undefined. */
function cgroupUsageMicros() {
  try {
    const path = readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.*)$/mu)?.[1];
    if (path === undefined) return undefined;
    const stat = readFileSync(join('/sys/fs/cgroup', path, 'cpu.stat'), 'utf8');
    const usage = stat.match(/^usage_usec (\d+)$/mu)?.[1];
    return usage === undefined ? undefined : Number(usage);
  } catch {
    return undefined;
  }
}

/** Validates ids, dependencies and mutexes; returns the jobs unchanged. */
export function validateJobs(jobs) {
  const ids = new Set();
  for (const job of jobs) {
    if (ids.has(job.id)) throw new Error(`ci-local: duplicate job ${job.id}`);
    ids.add(job.id);
    if (!(job.cores >= 1) || !(job.cost > 0)) throw new Error(`ci-local: ${job.id} needs positive cores and cost`);
  }
  for (const job of jobs) {
    for (const need of job.needs) if (!ids.has(need)) throw new Error(`ci-local: ${job.id} needs unknown job ${need}`);
  }
  criticalPathRanks(jobs);
  return jobs;
}

/**
 * Picks the jobs to start now: ready (every need passed, no held mutex), highest rank first, while
 * their cores fit. A job wider than the whole budget still starts once nothing else runs.
 */
export function pickReady({ pending, state, ranks, freeCores, budget, heldMutexes, running }) {
  const ready = pending
    .filter((job) => job.needs.every((need) => state.get(need) === 'passed'))
    .sort((left, right) => ranks.get(right.id) - ranks.get(left.id) || left.order - right.order);
  const picked = [];
  const held = new Set(heldMutexes);
  let free = freeCores;
  for (const job of ready) {
    if (job.mutex.some((name) => held.has(name))) continue;
    const cores = Math.min(job.cores, budget);
    if (cores > free && !(running === 0 && picked.length === 0)) continue;
    picked.push(job);
    free -= cores;
    for (const name of job.mutex) held.add(name);
  }
  return picked;
}

/** Jobs whose dependencies can no longer pass. */
export function blockedJobs(pending, state) {
  return pending.filter((job) => job.needs.some((need) => ['failed', 'skipped'].includes(state.get(need))));
}

/** `{ pid: { ppid, ticks } }` for every process, from /proc. */
function processTable() {
  const table = new Map();
  let entries = [];
  try { entries = readdirSync('/proc'); } catch { return table; }
  for (const entry of entries) {
    if (!/^\d+$/u.test(entry)) continue;
    let stat;
    try { stat = readFileSync(`/proc/${entry}/stat`, 'utf8'); } catch { continue; }
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    // fields[0] is state (field 3); ppid is field 4, utime..cstime are fields 14..17.
    table.set(Number(entry), {
      ppid: Number(fields[1]),
      ticks: Number(fields[11]) + Number(fields[12]) + Number(fields[13]) + Number(fields[14]),
    });
  }
  return table;
}

/** Every pid in the tree rooted at `root` (by parent links, so detached browsers count too). */
export function treePids(table, root) {
  const children = new Map();
  for (const [pid, { ppid }] of table) {
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }
  const pids = [];
  const queue = table.has(root) ? [root] : [];
  while (queue.length > 0) {
    const pid = queue.pop();
    pids.push(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return pids;
}

const CLOCK_TICKS = 100;

/** CPU ticks the processes `pids` used since `seen` (pid -> ticks) was sampled; new pids count whole. */
export function cpuProgress(seen, table, pids) {
  let progress = 0;
  for (const pid of pids) progress += Math.max(0, table.get(pid).ticks - (seen.get(pid) ?? 0));
  return progress;
}

function killTree(root, signal) {
  for (const pid of treePids(processTable(), root).reverse()) {
    try { process.kill(pid, signal); } catch { /* already gone */ }
  }
  try { process.kill(-root, signal); } catch { /* group already gone */ }
}

// ---------------------------------------------------------------------------------------------
// The job catalogue, mirroring .github/workflows/ci.yml job by job.
// ---------------------------------------------------------------------------------------------

const UI = 'pnpm --filter @aceshooting/lyra-ui';
// Replaced in job environments by the run's directory once it exists.
const RUN_DIRECTORY = '@RUN_DIRECTORY@';

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

async function lintJobs() {
  const shard = await import('../packages/lyra-ui/scripts/lint-ci-shard.mjs');
  const scripts = shard.readPackageScripts(join(repositoryRoot, 'packages/lyra-ui'));
  return shard.buildLintInventory(scripts).map((item) => ({
    id: `lint:${item.ordinal}:${item.command.replace(/^pnpm run /u, '').replace(/^node scripts\//u, '')}`,
    workspace: 'lint',
    // As under `pnpm run lint:ci-shard`, bare executables (tsc) resolve from the package's bin dir.
    command: `cd packages/lyra-ui && export PATH="$PWD/node_modules/.bin:$PATH" && ${item.command}`,
    cost: shard.lintCommandWeight(item.command),
    cores: /^tsc |test:types|check:test-types|check:oxlint/u.test(item.command) ? 3 : 1,
  }));
}

/** Read-only static-checks steps; they share the lint snapshot (no library build there). */
const STATIC_READ_ONLY = [
  ['static:workflows', 'pnpm check:workflows', 20],
  ['static:workflow-security', 'pnpm check:workflow-security', 15],
  ['static:spelling', 'pnpm check:spelling', 15],
  ['static:push-checks', 'pnpm test:push-checks', 15],
  ['static:file-sizes', 'pnpm check:file-sizes', 15],
  ['static:links', 'pnpm check:links', 20],
  ['static:shell', 'pnpm check:shell', 15],
  ['static:workspace-deps', 'pnpm check:workspace-deps', 10],
  ['static:lockfile', 'pnpm check:lockfile', 20],
  ['static:sbom', 'pnpm check:sbom', 20],
  ['static:release-qualification', 'pnpm check:release-qualification', 20],
  ['static:release-tooling', 'pnpm check:release-tooling', 30],
  ['static:dependency-security', 'pnpm check:dependency-security', 20],
  ['static:ci-tooling', 'node --test scripts/ci-change-scope.test.mjs scripts/ci-local.test.mjs', 10],
  ['static:coverage-tooling', 'pnpm test:coverage-tooling', 30],
  ['static:benchmarks', 'pnpm test:benchmarks', 30],
  ['static:pinned-upstream-manifests', `${UI} check:pinned-upstream-manifests`, 40],
  ['static:readme', 'pnpm readme:check', 10],
  ['static:skill-check', 'pnpm skill:check', 20],
  ['static:storybook-theme', 'pnpm storybook:check-theme', 20],
  ['static:secrets', 'pnpm run check:secrets', 20],
];

const REGISTRATION_PATHS = 'packages/lyra-ui/src/all.ts packages/lyra-ui/src/ssr/all.ts packages/lyra-ui/src/components/lr-*.ts '
  + 'packages/lyra-ui/src/internal/root-registration-allowlist.ts packages/lyra-ui/package.json';
const SKILL_PATHS = 'plugins/lyra-ui/skills/lyra-ui/CHANGELOG.md plugins/lyra-ui/skills/lyra-ui/references/ packages/lyra-ui/skills/';

const COMPANION_PACK = [
  'set -euo pipefail',
  'mkdir -p artifacts/packed-companions',
  '(cd packages/lyra-flags && pnpm pack --pack-destination ../../artifacts/packed-companions)',
  'pnpm --filter @aceshooting/lyra-map build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-map',
  '(cd packages/lyra-map && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-map',
  'pnpm --filter @aceshooting/lyra-3d build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-3d',
  '(cd packages/lyra-3d && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-3d',
  'pnpm --filter @aceshooting/lyra-gen build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-gen',
  '(cd packages/lyra-gen && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-gen',
  'pnpm --filter @aceshooting/lyra-docs build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-docs',
  '(cd packages/lyra-docs && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-docs',
  'pnpm --filter @aceshooting/lyra-live build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-live',
  '(cd packages/lyra-live && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-live',
  'pnpm --filter @aceshooting/lyra-translations assemble',
  'pnpm --filter @aceshooting/lyra-translations lint',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-translations',
  '(cd packages/lyra-translations && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-translations',
  'pnpm --filter @aceshooting/lyra-ide sync',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-ide',
  '(cd packages/lyra-ide && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-ide',
  'pnpm --filter @aceshooting/lyra-cdn build',
  'node packages/lyra-ui/scripts/packed-manifest.mjs strip --dir packages/lyra-cdn',
  '(cd packages/lyra-cdn && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)',
  'node packages/lyra-ui/scripts/packed-manifest.mjs restore --dir packages/lyra-cdn',
  'git diff --exit-code',
  'node scripts/check-companion-package-sizes.mjs --packed-dir artifacts/packed-companions',
  'cd artifacts/packed-companions && tarballs=(*.tgz) && test "${#tarballs[@]}" -eq 9 && sha256sum "${tarballs[@]}" > SHA256SUMS',
].join('\n');

const PACKED_ENV = [
  'set -euo pipefail',
  '(cd artifacts/packed-attw && sha256sum --check SHA256SUMS)',
  '(cd "$COMPANION_TARBALLS" && sha256sum --check SHA256SUMS)',
  'pick() { local found=($1/aceshooting-$2-[0-9]*.tgz); test "${#found[@]}" -eq 1; echo "${found[0]}"; }',
  'export LYRA_PACKED_UI_TARBALL="$(pick "$PWD/artifacts/packed-attw" lyra-ui)"',
  'export LYRA_PACKED_FLAGS_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-flags)"',
  'export LYRA_PACKED_DOCS_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-docs)"',
  'export LYRA_PACKED_GEN_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-gen)"',
  'export LYRA_PACKED_LIVE_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-live)"',
  'export LYRA_PACKED_MAP_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-map)"',
  'export LYRA_PACKED_3D_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-3d)"',
  'export LYRA_PACKED_TRANSLATIONS_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-translations)"',
  'export LYRA_PACKED_IDE_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-ide)"',
  'export LYRA_PACKED_CDN_TARBALL="$(pick "$COMPANION_TARBALLS" lyra-cdn)"',
].join('\n');

function browserEnv(browser, pages, extra = {}) {
  return { WTR_BROWSER: browser, WTR_STRICT_CONSOLE: '1', WTR_CONCURRENCY: String(pages), ...extra };
}

const RUST_SERVER_JOB = 'rust:server';

/** Builds the complete job list (before workspace and port wiring). */
export async function ciJobs({
  coveragePages = 1,
  firefoxShards = 2,
  platformPages = 2,
  includeLint = true,
  cargo = true,
} = {}) {
  const jobs = [];
  const add = (job) => jobs.push({ workspace: 'main', needs: [], mutex: [], env: {}, cores: 1, ...job });

  // Snapshots and the single main build.
  add({ id: 'snapshot:lint', workspace: 'host', snapshot: 'lint', cost: 60, cores: 4,
    command: 'pnpm --filter @aceshooting/lyra-map --filter @aceshooting/lyra-3d build && pnpm --filter @aceshooting/lyra-gen build:types' });
  add({ id: 'snapshot:static', workspace: 'host', snapshot: 'static', cost: 45, cores: 2, command: 'true' });
  add({ id: 'snapshot:pack', workspace: 'host', snapshot: 'pack', cost: 45, cores: 2, command: 'true' });
  add({ id: 'snapshot:companions', workspace: 'host', snapshot: 'companions', cost: 45, cores: 2, command: 'true' });
  add({ id: 'build', cost: 110, cores: 8, command: 'pnpm build && pnpm --filter @aceshooting/lyra-translations assemble' });
  const built = ['build'];

  // lint lanes + read-only static checks (lint snapshot, as CI: no lyra-ui build).
  if (includeLint) for (const job of await lintJobs()) add({ ...job, needs: ['snapshot:lint'] });
  for (const [id, command, cost] of STATIC_READ_ONLY) add({ id, workspace: 'lint', command, cost, needs: ['snapshot:lint'] });

  // static-checks writers: regenerate and diff in their own snapshot.
  add({ id: 'static:registrations', workspace: 'static', cost: 40, needs: ['snapshot:static'], mutex: ['static-tree'],
    command: `pnpm registrations && git diff --exit-code -- ${REGISTRATION_PATHS}` });
  add({ id: 'static:package-skills', workspace: 'static', cost: 90, cores: 2, needs: ['snapshot:static'], mutex: ['static-tree'],
    command: `./package.sh && git diff --exit-code -- ${SKILL_PATHS} && node scripts/check-skill-bundles.mjs skills/lyra-ui.skill skills/compose-lyra-interfaces.skill` });

  // build-and-coverage
  add({ id: 'build:optional-looks', cost: 40, needs: built, command: `${UI} test:optional-looks && pnpm test:theme-builder` });
  add({ id: 'quality', cost: 140, cores: 2, needs: built,
    command: `${UI} check:component-quality:built && ${UI} check:bundle-size` });
  add({ id: 'scale-budgets', cost: 230, cores: 4, needs: built, env: browserEnv('chromium', 2),
    command: `${UI} test:scale && ${UI} check:scale-budgets` });
  add({ id: 'ssr', cost: 120, cores: 2, needs: built, mutex: ['coverage-ssr'],
    command: `${UI} test:ssr && ${UI} test:coverage:ssr` });
  // Three engines at once driving keyboard focus: give them headroom, a busy host drops key events.
  add({ id: 'hydration', cost: 120, cores: 12, needs: built, env: { WTR_STRICT_CONSOLE: '1' },
    command: `${UI} test:hydration && ${UI} test:hydration-fixtures` });
  const shards = [];
  for (let shard = 1; shard <= COVERAGE_SHARD_TOTAL; shard += 1) {
    shards.push(`coverage:${shard}`);
    add({ id: `coverage:${shard}`, cost: Math.ceil(1100 / coveragePages), cores: coveragePages * CORES_PER_PAGE, needs: built,
      env: { WTR_COVERAGE_CONCURRENCY: String(coveragePages) },
      command: `cd packages/lyra-ui && node scripts/coverage-shard-runner.mjs --shard ${shard}` });
  }
  add({ id: 'coverage:merge', cost: 70, cores: 2, needs: [...shards, 'ssr'], mutex: ['coverage-ssr'],
    command: `cd packages/lyra-ui && node scripts/coverage-shard-runner.mjs --merge && cd ../.. && ${UI} check:coverage-floors && node scripts/prepare-codecov-lcov.mjs lyra-ui` });

  // companion coverage (one package tree each: coverage/ and test-results/ are per package)
  for (const name of ['lyra-3d', 'lyra-map', 'lyra-flags', 'lyra-ide', 'lyra-translations', 'lyra-cdn']) {
    add({ id: `companion-coverage:${name}`, cost: name === 'lyra-3d' ? 220 : name === 'lyra-map' ? 100 : 40,
      cores: ['lyra-3d', 'lyra-map'].includes(name) ? 4 : 2, needs: built,
      // The CDN smoke job rebuilds the same dist.
      ...(name === 'lyra-cdn' ? { mutex: ['pkg:lyra-cdn'] } : {}),
      env: { LYRA_MAP_COVERAGE_BROWSER: '1', LYRA_3D_COVERAGE_BROWSER: '1' },
      command: `pnpm --filter @aceshooting/${name} test:coverage && node scripts/prepare-codecov-lcov.mjs ${name}` });
  }

  // platform legs, as ci.yml's browser matrix; companion qualification runs once per channel.
  const legs = [
    { browser: 'chromium', install: 'chromium', total: 1, docx: 'chromium', gen: true },
    { browser: 'chrome', install: 'chrome', total: 1 },
    { browser: 'edge', install: 'msedge', total: 1 },
    { browser: 'firefox', install: 'firefox', total: firefoxShards, docx: 'firefox', gen: true },
    { browser: 'safari', install: 'webkit', total: 1, docx: 'webkit', gen: true },
  ];
  for (const leg of legs) {
    const pages = leg.browser === 'firefox' ? 1 : platformPages;
    for (let index = 1; index <= leg.total; index += 1) {
      const base = leg.browser === 'firefox' ? 480 * 2 : leg.browser === 'chromium' ? 450 : 340;
      const shardEnv = browserEnv(leg.browser, pages, { WTR_TEST_SUITE: 'platform', WTR_SHARD_INDEX: String(index), WTR_SHARD_TOTAL: String(leg.total) });
      const run = `${UI} test:platform-shard`;
      add({ id: `platform:${leg.browser}:${index}/${leg.total}`, cost: Math.ceil(base / leg.total / Math.max(1, pages / 2)),
        cores: pages * CORES_PER_PAGE, needs: built, env: shardEnv,
        command: leg.browser === 'edge'
          ? `node --test packages/lyra-ui/scripts/edge-platform-diagnostics.test.mjs && mkdir -p test-results && node packages/lyra-ui/scripts/edge-platform-diagnostics.mjs test-results/edge-startup.log ${run}`
          : run });
    }
    for (const name of ['lyra-map', 'lyra-3d']) {
      // Each channel writes test-results/<channel>*.json from its own scratch directory, and
      // coverage stays in coverage/, so the channels and the coverage run proceed together.
      add({ id: `companion:${name}:${leg.install}`, cost: name === 'lyra-3d' ? 120 : 60, cores: 2, needs: built,
        env: { WTR_BROWSER: leg.install }, command: `pnpm --filter @aceshooting/${name} test:browser` });
    }
    if (leg.docx) {
      // The coverage run rebuilds lyra-docs, so it runs in the companion snapshot, whose build no
      // main-tree reader depends on. The other engines bundle into their own run directories
      // outside the checkout (DOCX_BROWSER_RUN_DIR) from the main build, so all three run at once.
      const coverage = leg.docx === 'chromium';
      add({ id: `docx:${leg.docx}`, workspace: coverage ? 'companions' : 'main', cost: coverage ? 300 : 250, cores: 2,
        needs: coverage ? ['pack:companions'] : built,
        env: coverage
          ? { DOCX_BROWSERS: leg.docx }
          : { DOCX_BROWSERS: leg.docx, DOCX_BROWSER_RUN_DIR: `${RUN_DIRECTORY}/docx-${leg.docx}` },
        command: leg.docx === 'chromium'
          ? 'pnpm --filter @aceshooting/lyra-docs test:coverage && node scripts/prepare-codecov-lcov.mjs lyra-docs'
          : 'pnpm --filter @aceshooting/lyra-docs test:browser' });
    }
    if (leg.gen) {
      // Like the DOCX coverage run, the Chromium runs rebuild their package, so they use the companion snapshot.
      const chromium = leg.install === 'chromium';
      const place = { workspace: chromium ? 'companions' : 'main', needs: chromium ? ['pack:companions'] : built };
      const coverage = (name) => `pnpm --filter @aceshooting/${name} test:coverage && node scripts/prepare-codecov-lcov.mjs ${name}`;
      add({ id: `gen:${leg.install}`, ...place, cost: chromium ? 180 : 120, cores: 4, mutex: [chromium ? 'companions:lyra-gen' : 'pkg:lyra-gen'],
        env: browserEnv(leg.install, 2),
        command: chromium
          ? `${coverage('lyra-gen')} && mkdir -p artifacts/gen-recorded-visual && pnpm --filter @aceshooting/lyra-gen test:visual --output=../../artifacts/gen-recorded-visual/report.json`
          : 'pnpm --filter @aceshooting/lyra-gen test:browser && pnpm --filter @aceshooting/lyra-gen test:saved-dashboard' });
      // Live chat imports Gen, so its Chromium run waits until Gen is rebuilt; the other engines read the sources.
      add({ id: `live:${leg.install}`, ...place, cost: chromium ? 90 : 40, cores: 2, ...(chromium ? { mutex: ['companions:lyra-gen'] } : {}), env: browserEnv(leg.install, 1),
        command: chromium ? coverage('lyra-live') : 'pnpm --filter @aceshooting/lyra-live test:browser' });
    }
  }

  // static-checks steps that consume the build; read-only in the main tree.
  for (const name of ['lyra-flags', 'lyra-cdn', 'lyra-map', 'lyra-3d', 'lyra-docs', 'lyra-gen', 'lyra-live', 'lyra-ide', 'lyra-translations']) {
    add({ id: `companion-lint:${name}`, cost: 40, cores: 2, needs: built, command: `pnpm --filter @aceshooting/${name} lint` });
  }
  for (const check of ['catalog', 'examples', 'bundles', 'api']) {
    add({ id: `gen-check:${check}`, cost: 30, cores: 2, needs: built, command: `pnpm --filter @aceshooting/lyra-gen check:${check}` });
  }
  add({ id: 'live-check:bundles', cost: 30, cores: 2, needs: built, command: 'pnpm --filter @aceshooting/lyra-live check:bundles' });
  // The Rust server: its embedded assets need only Node; the crate needs cargo with CI's toolchain
  // (plain cargo without rustup ignores the variable).
  add({ id: 'rust:assets', cost: 10, needs: built, command: 'node packages/lyra-live/server-rust/scripts/generate-assets.mjs --check' });
  if (cargo) {
    const toolchain = /RUST_TOOLCHAIN: (\S+)/u.exec(readFileSync(join(repositoryRoot, '.github/workflows/ci.yml'), 'utf8'))?.[1];
    if (!toolchain) throw new Error('ci.yml names no RUST_TOOLCHAIN for the Rust server job');
    add({ id: RUST_SERVER_JOB, cost: 400, cores: 4, needs: built, env: { RUSTUP_TOOLCHAIN: toolchain, CARGO_BUILD_JOBS: '4', CARGO_TERM_COLOR: 'never' },
      command: [
        'set -euo pipefail',
        'cd packages/lyra-live/server-rust',
        'cargo fmt --check',
        'cargo clippy --locked --all-targets --all-features -- -D warnings',
        'cargo test --locked',
        'cargo build --locked --release',
        'scripts/check-binary.sh',
      ].join('\n') });
  }
  add({ id: 'gen-profile', cost: 40, cores: 2, needs: built, command: 'pnpm test:gen-profile' });
  add({ id: 'dead-code', cost: 60, cores: 2, needs: built, command: 'pnpm run check:dead-code' });
  add({ id: 'public-api', cost: 130, cores: 2, needs: built,
    command: `${UI} check:public-api && pnpm --filter @aceshooting/lyra-flags check:public-api` });
  add({ id: 'package-size', cost: 30, needs: built, command: `${UI} check:package-size` });
  add({ id: 'cdn-smoke', cost: 60, cores: 2, needs: built, mutex: ['pkg:lyra-cdn'], command: 'pnpm --filter @aceshooting/lyra-cdn test' });

  // docs-and-storybook + visual regression
  add({ id: 'docs:build', cost: 190, cores: 8, needs: built, env: { LYRA_DOCS_BASE_URL: 'https://www.lyra-ui.com/docs/' },
    command: 'pnpm docs:build && git diff --exit-code -- .storybook/sitemap.xml' });
  const docs = ['docs:build'];
  add({ id: 'docs:storybook', cost: 120, cores: 2, needs: docs, command: 'pnpm docs:check && pnpm storybook:check' });
  for (const index of [1, 2]) {
    add({ id: `docs:show-code:${index}/2`, cost: 260, cores: 4, needs: docs,
      env: { DOCS_CHECK_SHARD_INDEX: String(index), DOCS_CHECK_SHARD_TOTAL: '2' }, command: 'pnpm docs:check-show-code' });
  }
  for (const browser of ['chromium', 'firefox', 'webkit']) {
    // The builder serves Storybook on one fixed port, as on CI's separate runners.
    add({ id: `docs:theme-builder:${browser}`, cost: 90, cores: 2, needs: docs, mutex: ['theme-builder-port'],
      command: `pnpm check:theme-builder --browser ${browser}` });
  }
  for (const shard of [1, 2, 3]) {
    const legend = shard === 3 ? '' : ` && MAP_LEGEND_BROWSER=${shard === 1 ? 'chromium' : 'webkit'} ${UI} test:map-legend-compositor`;
    add({ id: `visual:${shard}/3`, cost: 210, cores: 4, needs: docs,
      env: { VISUAL_SHARD_INDEX: String(shard), VISUAL_SHARD_TOTAL: '3' }, command: `${UI} test:visual${legend}` });
  }

  // packed-consumer: real prepack and companion packing rebuild packages, so they run in the pack
  // snapshot, followed there by the workspace package tests whose own `test` scripts rebuild too.
  add({ id: 'pack:ui', workspace: 'pack', cost: 450, cores: 8, needs: ['snapshot:pack'], mutex: ['pack-tree'],
    command: [
      'set -euo pipefail',
      'mkdir -p artifacts/packed-attw',
      '(cd packages/lyra-ui && pnpm pack --pack-destination ../../artifacts/packed-attw)',
      'git diff --exit-code',
      'tarballs=(artifacts/packed-attw/*.tgz) && test "${#tarballs[@]}" -eq 1 && node packages/lyra-ui/scripts/check-package-size.mjs --tarball "${tarballs[0]}"',
      'cd artifacts/packed-attw && tarballs=(*.tgz) && sha256sum "${tarballs[0]}" > SHA256SUMS',
    ].join('\n') });
  // As CI's companion job downloads the library build, this snapshot takes the main tree's dist,
  // so the companion tarballs no longer wait for the library's own prepack.
  add({ id: 'pack:companions', workspace: 'companions', cost: 120, cores: 4, needs: ['snapshot:companions', 'build'],
    command: `rm -rf packages/lyra-ui/dist && cp -a "$CI_LOCAL_REPOSITORY/packages/lyra-ui/dist" packages/lyra-ui/dist\n${COMPANION_PACK}` });
  const packed = ['pack:ui', 'pack:companions'];
  const companionTarballs = { COMPANION_TARBALLS: `${RUN_DIRECTORY}/companions/artifacts/packed-companions` };
  add({ id: 'packed:contract', workspace: 'pack', cost: 360, cores: 4, needs: packed, env: companionTarballs,
    command: `${PACKED_ENV}\npnpm check:packed-consumer:contracts` });
  add({ id: 'packed:frameworks', workspace: 'pack', cost: 200, cores: 4, needs: packed, env: companionTarballs,
    command: `${PACKED_ENV}\npnpm check:packed-consumer:frameworks\nnode scripts/check-peer-compatibility.mjs --tarball "$LYRA_PACKED_UI_TARBALL"` });
  for (let shard = 1; shard <= 4; shard += 1) {
    add({ id: `packed:attw:${shard}/4`, workspace: 'pack', cost: 170, cores: 4, needs: ['pack:ui'],
      command: `(cd artifacts/packed-attw && sha256sum --check SHA256SUMS) && node scripts/check-packed-attw.mjs --shard-index ${shard} --shard-total 4 --workers 4 --tarball artifacts/packed-attw/aceshooting-lyra-ui-*.tgz` });
  }
  for (const name of workspacePackagesWithTests()) {
    add({ id: `workspace-test:${name}`, workspace: 'pack', cost: 90, cores: 2, needs: packed, mutex: ['pack-rebuild'],
      command: `pnpm --filter @aceshooting/${name} --if-present run test` });
  }
  return jobs.map((job, order) => ({ ...job, order }));
}

/** Workspace packages CI tests in static-checks: all but lyra-ui itself and the CDN smoke test. */
function workspacePackagesWithTests() {
  return readdirSync(join(repositoryRoot, 'packages'))
    .filter((name) => !['lyra-ui', 'lyra-cdn'].includes(name))
    .filter((name) => existsSync(join(repositoryRoot, 'packages', name, 'package.json')))
    .filter((name) => typeof readJson(join(repositoryRoot, 'packages', name, 'package.json')).scripts?.test === 'string')
    .sort();
}

// ---------------------------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------------------------

/**
 * Calls `done` exactly once with how a job's process ended, after its log is complete. A process that
 * could not be started (`error` without a pid) never emits `exit`, so it settles here too.
 */
export function settleJobProcess(child, output, done, graceMs = 500) {
  let settled = false;
  const settle = (result) => {
    if (settled) return;
    settled = true;
    setTimeout(() => {
      if (child.pid !== undefined) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group already empty */ }
      }
      child.stdout?.unpipe(output);
      child.stderr?.unpipe(output);
      // Reported once flushed: a failure prints the tail of this file.
      output.end(() => done(result));
    }, graceMs);
  };
  // `exit`, not `close`: a leaked grandchild holding the pipes open must not keep the job alive.
  // Whatever is left in the job's process group once its shell exits is a leak and is killed.
  child.once('exit', (code, signal) => settle({ code, signal }));
  child.on('error', (error) => {
    output.write(`${error.message}\n`);
    // With a pid the process runs and its `exit` follows (for example a failed kill()).
    if (child.pid === undefined) settle({ error });
  });
}

function git(args, cwd = repositoryRoot) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

/**
 * Shell that creates a detached worktree of HEAD carrying the working tree's uncommitted state.
 * The repository root and snapshot directory reach the shell only as the `CI_LOCAL_REPOSITORY`
 * and `CI_LOCAL_SNAPSHOT` environment variables, never as text spliced into the script.
 */
function snapshotCommand() {
  const changed = git(['diff', '--name-only', '--no-renames', '-z', 'HEAD']).split('\0').filter(Boolean);
  // A dotfile at the root that git does not know (an install stamp, an editor lock) is host state,
  // not source under test.
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
    .filter((path) => path && !/^\.[^/]+$/u.test(path));
  const present = [...new Set([...changed, ...untracked])].filter((path) => existsSync(join(repositoryRoot, path)));
  const removed = changed.filter((path) => !existsSync(join(repositoryRoot, path)));
  const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
  const lines = [
    'set -euo pipefail',
    // A rerun into the same directory replaces whatever an interrupted run left there.
    'git -C "$CI_LOCAL_REPOSITORY" worktree remove --force "$CI_LOCAL_SNAPSHOT" >/dev/null 2>&1 || true',
    'rm -rf -- "$CI_LOCAL_SNAPSHOT"',
    'git -C "$CI_LOCAL_REPOSITORY" worktree prune',
    'git -C "$CI_LOCAL_REPOSITORY" worktree add --detach "$CI_LOCAL_SNAPSHOT" HEAD >/dev/null',
  ];
  if (present.length > 0) {
    lines.push(`(cd "$CI_LOCAL_REPOSITORY" && printf '%s\\0' ${present.map(quote).join(' ')} | xargs -0 cp --parents -a -t "$CI_LOCAL_SNAPSHOT")`);
  }
  for (const path of removed) lines.push(`rm -f -- "$CI_LOCAL_SNAPSHOT"/${quote(path)}`);
  // The snapshot's own index records the overlay, so a regenerate-and-diff there compares against
  // exactly the content under test.
  lines.push('cd "$CI_LOCAL_SNAPSHOT" && git add -A');
  lines.push('pnpm install --frozen-lockfile --prefer-offline >/dev/null');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------------------------

function parseArguments(argv) {
  const options = { list: false, only: undefined, failFast: false, keepWorktrees: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--list') options.list = true;
    else if (argument === '--fail-fast') options.failFast = true;
    else if (argument === '--keep-worktrees') options.keepWorktrees = true;
    else if (argument === '--only') options.only = jobMatcher(argv[++index] ?? '');
    else throw new Error(`ci-local: unknown argument ${argument}`);
  }
  return options;
}

/**
 * Matcher for `--only`: job-id names separated by `|` or `,`, each matching job ids that start with
 * it, optionally wrapped as `^(a|b)` (the regex spelling earlier runs used, which means the same).
 * A name ending in `$` matches only that exact id. Plain text, never compiled as a regex.
 */
export function jobMatcher(pattern) {
  const names = pattern.trim().replace(/^\^/u, '').replace(/^\((.*)\)$/u, '$1')
    .split(/[|,]/u).map((name) => name.trim()).filter(Boolean);
  return {
    test: (id) => names.some((name) => (name.endsWith('$') ? id === name.slice(0, -1) : id.startsWith(name))),
  };
}

/** Keeps the jobs matching `pattern` plus everything they need. */
export function selectJobs(jobs, pattern) {
  if (!pattern) return jobs;
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const keep = new Set();
  const queue = jobs.filter((job) => pattern.test(job.id)).map((job) => job.id);
  while (queue.length > 0) {
    const id = queue.pop();
    if (keep.has(id)) continue;
    keep.add(id);
    queue.push(...byId.get(id).needs);
  }
  return jobs.filter((job) => keep.has(job.id));
}

const formatClock = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

async function runCiLocal(argv = process.argv.slice(2), environment = process.env) {
  const options = parseArguments(argv);
  const budget = Number(environment.CI_LOCAL_CORES) || hostCores();
  const bigHost = budget >= 48;
  const coveragePages = Number(environment.CI_LOCAL_COVERAGE_PAGES) || (bigHost ? 4 : 1);
  const firefoxShards = Number(environment.CI_LOCAL_FIREFOX_SHARDS) || (bigHost ? 6 : 2);
  const platformPages = bigHost ? 4 : 2;
  const idleSeconds = Number(environment.CI_LOCAL_IDLE_SECONDS) || DEFAULT_IDLE_SECONDS;
  const cargo = spawnSync('cargo', ['--version'], { env: environment }).status === 0;
  const leftOut = !cargo && (!options.only || options.only.test(RUST_SERVER_JOB))
    ? `ci-local: NOT CHECKED: ${RUST_SERVER_JOB} (format, lints, tests and release binary of the Rust server), because cargo is not installed. CI runs it.`
    : undefined;
  if (leftOut) console.error(leftOut);
  const jobs = validateJobs(selectJobs(await ciJobs({ coveragePages, firefoxShards, platformPages, cargo }), options.only));
  if (jobs.length === 0) {
    console.error('ci-local: --only names no job; run with --list to see the job ids.');
    return 2;
  }
  const ranks = criticalPathRanks(jobs);
  if (options.list) {
    for (const job of [...jobs].sort((left, right) => ranks.get(right.id) - ranks.get(left.id))) {
      console.log(`${String(Math.round(ranks.get(job.id))).padStart(5)} s path  ${String(job.cost).padStart(4)} s  ${String(job.cores).padStart(2)} cores  ${job.workspace.padEnd(6)} ${job.id}`);
    }
    return 0;
  }

  // CI pins sans-serif to DejaVu before every browser job, because text metrics and visual
  // baselines depend on it; a host resolving another face fails those jobs for reasons that are not
  // in the code. Point FONTCONFIG_FILE at a configuration that adds DejaVu if the host lacks it.
  const fontMatch = spawnSync('fc-match', ['sans-serif'], { encoding: 'utf8', env: environment });
  if (!environment.CI_LOCAL_SKIP_FONT_CHECK && fontMatch.status === 0 && !/DejaVu/u.test(fontMatch.stdout)) {
    console.error(`ci-local: sans-serif resolves to ${fontMatch.stdout.trim()}, not DejaVu as on CI. Install DejaVu `
      + '(fonts-dejavu-core and fonts-dejavu-mono) or set FONTCONFIG_FILE to a configuration that adds it; '
      + 'CI_LOCAL_SKIP_FONT_CHECK=1 runs anyway.');
    return 2;
  }

  const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
  const runDirectory = resolve(environment.CI_LOCAL_DIR
    ?? join(dirname(repositoryRoot), `${basename(repositoryRoot)}_worktrees`, `ci-local-${stamp}`));
  const logDirectory = join(runDirectory, 'logs');
  mkdirSync(logDirectory, { recursive: true });
  const workspaces = { main: repositoryRoot, host: repositoryRoot };
  for (const name of ['lint', 'static', 'pack', 'companions']) workspaces[name] = join(runDirectory, name);
  const timings = join(logDirectory, 'timings.jsonl');
  console.log(`ci-local: ${jobs.length} jobs, ${budget} cores, coverage ${coveragePages} page(s)/shard, firefox ${firefoxShards} shard(s); logs ${logDirectory}`);

  const state = new Map(jobs.map((job) => [job.id, 'pending']));
  let pending = [...jobs];
  const running = new Map();
  const failures = [];
  let usedCores = 0;
  const overcommit = Number(environment.CI_LOCAL_OVERCOMMIT) || 1.5;
  let utilization;
  let lastUsage = { at: performance.now(), micros: cgroupUsageMicros() };
  let nextPort = 21000;
  const started = performance.now();
  const elapsed = () => (performance.now() - started) / 1000;
  let stopping = false;
  const createdSnapshots = [];

  const finish = (job, status, reason) => {
    const entry = running.get(job.id);
    running.delete(job.id);
    usedCores -= entry.cores;
    const seconds = Math.round((performance.now() - entry.started) / 100) / 10;
    state.set(job.id, status === 0 ? 'passed' : 'failed');
    appendFileSync(timings, `${JSON.stringify({ job: job.id, seconds, status, reason })}\n`);
    const line = `[${formatClock(elapsed())}] ${status === 0 ? 'ok  ' : 'FAIL'} ${job.id} (${seconds} s${reason ? `, ${reason}` : ''})`;
    console.log(line);
    if (status !== 0) {
      failures.push({ id: job.id, reason: reason ?? `exit ${status}`, log: entry.log });
      let tail = '';
      try { tail = readFileSync(entry.log, 'utf8').split('\n').slice(-40).join('\n'); } catch { /* no log */ }
      console.log(tail.split('\n').map((text) => `    | ${text}`).join('\n'));
      if (options.failFast) stopping = true;
    }
  };

  const start = (job) => {
    const cores = Math.min(job.cores, budget);
    usedCores += cores;
    const log = join(logDirectory, `${job.id.replace(/[^A-Za-z0-9._-]+/gu, '_')}.log`);
    let command = job.command;
    let cwd = workspaces[job.workspace];
    let snapshotEnvironment = {};
    if (job.snapshot) {
      createdSnapshots.push(workspaces[job.snapshot]);
      command = `${snapshotCommand()}\ncd "$CI_LOCAL_SNAPSHOT"\n${job.command}`;
      snapshotEnvironment = { CI_LOCAL_SNAPSHOT: workspaces[job.snapshot] };
      cwd = repositoryRoot;
    }
    const port = nextPort;
    nextPort += 10;
    const output = createWriteStream(log);
    const child = spawn('bash', ['-c', command], {
      cwd,
      detached: true,
      // Rust tools (pnpm, oxlint, typos, zizmor) size their thread pools to the whole host; a
      // hundred of them at once exhausts the thread limit, so each job's pools follow its cores.
      env: {
        ...environment, CI: 'true', CI_LOCAL_REPOSITORY: repositoryRoot, WTR_PORT: String(port),
        TOKIO_WORKER_THREADS: String(Math.max(2, cores)), RAYON_NUM_THREADS: String(Math.max(2, cores)),
        UV_THREADPOOL_SIZE: String(Math.max(4, cores)),
        ...snapshotEnvironment,
        ...Object.fromEntries(Object.entries(job.env).map(([name, value]) => [name, value.replaceAll(RUN_DIRECTORY, runDirectory)])),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout?.pipe(output, { end: false });
    child.stderr?.pipe(output, { end: false });
    const timeout = Math.max(MIN_TIMEOUT_SECONDS, TIMEOUT_FACTOR * job.cost);
    const entry = { job, child, cores, log, started: performance.now(), timeout, cpu: [], killedFor: undefined };
    running.set(job.id, entry);
    console.log(`[${formatClock(elapsed())}] start ${job.id} (${cores} cores, ${job.workspace})`);
    settleJobProcess(child, output, ({ code, signal, error }) => {
      const reason = entry.killedFor ?? (error ? `could not start: ${error.code ?? error.message}` : signal ? `signal ${signal}` : undefined);
      finish(job, reason === undefined ? code ?? 1 : 1, reason);
      schedule();
    });
  };

  let resolveDone;
  const done = new Promise((resolveRun) => { resolveDone = resolveRun; });

  function schedule() {
    for (const job of blockedJobs(pending, state)) {
      state.set(job.id, 'skipped');
      console.log(`[${formatClock(elapsed())}] skip ${job.id} (a dependency failed)`);
    }
    pending = pending.filter((job) => state.get(job.id) === 'pending');
    if (!stopping) {
      const heldMutexes = [...running.values()].flatMap((entry) => entry.job.mutex);
      const freeCores = capacityFor({ budget, overcommit, utilization }) - usedCores;
      for (const job of pickReady({ pending, state, ranks, freeCores, budget, heldMutexes, running: running.size })) {
        state.set(job.id, 'running');
        pending = pending.filter((candidate) => candidate !== job);
        start(job);
      }
    }
    if (running.size === 0 && (pending.length === 0 || stopping)) resolveDone();
  }

  const kill = (entry, reason) => {
    if (entry.killedFor || entry.child.pid === undefined) return;
    entry.killedFor = reason;
    console.log(`[${formatClock(elapsed())}] KILL ${entry.job.id}: ${reason}`);
    killTree(entry.child.pid, 'SIGTERM');
    setTimeout(() => killTree(entry.child.pid, 'SIGKILL'), 10_000).unref();
  };

  // Watchdog: per-job wall-clock ceilings and CPU-idle detection over each job's process tree.
  const watchdog = setInterval(() => {
    const table = processTable();
    const now = performance.now();
    for (const entry of running.values()) {
      if (entry.child.pid === undefined) continue; // never started; its `error` event ends the job
      const age = (now - entry.started) / 1000;
      if (age > entry.timeout) {
        kill(entry, `exceeded ${Math.round(entry.timeout)} s (${TIMEOUT_FACTOR}x its ${entry.job.cost} s cost)`);
        continue;
      }
      // Progress is summed per process: a tree's total can fall when a browser's children are
      // reaped outside the tree, which must never read as idleness.
      const pids = treePids(table, entry.child.pid);
      entry.busy = (entry.busy ?? 0) + cpuProgress(entry.seen ?? new Map(), table, pids);
      entry.seen = new Map(pids.map((pid) => [pid, table.get(pid).ticks]));
      const ticks = entry.busy;
      entry.cpu.push({ at: now, ticks });
      while (entry.cpu.length > 0 && now - entry.cpu[0].at > idleSeconds * 1000) entry.cpu.shift();
      const window = entry.cpu[0];
      if (age > idleSeconds && window && now - window.at >= (idleSeconds - SAMPLE_SECONDS) * 1000
        && (ticks - window.ticks) / CLOCK_TICKS < IDLE_CPU_SECONDS) {
        kill(entry, `no CPU use for ${idleSeconds} s (${((ticks - window.ticks) / CLOCK_TICKS).toFixed(2)} s CPU in ${pids.length} processes since ${Math.round((now - window.at) / 1000)} s ago)`);
      }
    }
  }, SAMPLE_SECONDS * 1000);
  // Samples the pool's own CPU use and re-plans, so idle cores are offered to queued jobs.
  const sampler = setInterval(() => {
    const now = { at: performance.now(), micros: cgroupUsageMicros() };
    if (now.micros !== undefined && lastUsage.micros !== undefined && now.at > lastUsage.at) {
      utilization = (now.micros - lastUsage.micros) / ((now.at - lastUsage.at) * 1000) / (budget + 2);
    }
    lastUsage = now;
    schedule();
  }, 5_000);
  const heartbeat = setInterval(() => {
    const names = [...running.values()].sort((left, right) => left.started - right.started).map((entry) => entry.job.id);
    const finished = [...state.values()].filter((value) => value === 'passed' || value === 'failed').length;
    console.log(`[${formatClock(elapsed())}] ${finished}/${jobs.length} done, ${failures.length} failed, ${running.size} running on ${usedCores}/${budget} weighted cores${utilization === undefined ? '' : ` (${Math.round(utilization * 100)}% CPU)`}, ${pending.length} queued; oldest: ${names.slice(0, 6).join(', ')}`);
  }, 30_000);

  const interrupt = () => {
    stopping = true;
    for (const entry of running.values()) kill(entry, 'interrupted');
  };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);

  schedule();
  await done;
  clearInterval(watchdog);
  clearInterval(sampler);
  clearInterval(heartbeat);
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);

  if (!options.keepWorktrees) {
    for (const directory of createdSnapshots) {
      if (existsSync(directory)) spawnSync('git', ['worktree', 'remove', '--force', directory], { cwd: repositoryRoot });
    }
    spawnSync('git', ['worktree', 'prune'], { cwd: repositoryRoot });
  }

  const skipped = [...state].filter(([, value]) => value === 'skipped' || value === 'pending').map(([id]) => id);
  console.log(`\nci-local: ${formatClock(elapsed())} wall, ${jobs.length - failures.length - skipped.length}/${jobs.length} passed`);
  for (const failure of failures) console.log(`  FAIL ${failure.id}: ${failure.reason} (${failure.log})`);
  if (skipped.length > 0) console.log(`  not run: ${skipped.join(', ')}`);
  if (leftOut) console.log(leftOut);
  return failures.length > 0 || skipped.length > 0 ? 1 : 0;
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await runCiLocal();
}
