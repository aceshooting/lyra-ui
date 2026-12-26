import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { normalizeBrowserInput } from './plan-test-browsers.mjs';
import { WORKFLOW_NAMES as PLAYWRIGHT_WORKFLOW_NAMES } from './sync-playwright-images.mjs';
import { repoRoot } from './release-integrity-fixtures.mjs';

test('normalizes the manually dispatched browser matrix through a closed allowlist', () => {
  assert.deepEqual(
    [
      ...normalizeBrowserInput(
        ' chromium,firefox,chrome,edge,safari,chromium '
      ),
    ],
    ['chromium', 'firefox', 'chrome', 'edge', 'safari']
  );

  for (const input of [
    '',
    'chromium,',
    'chromium,,firefox',
    'Chromium',
    'webkit',
    'chromium; touch /tmp/unsafe',
    'chromium,$(touch /tmp/unsafe)',
    'chromium\nfirefox',
  ]) {
    assert.throws(() => normalizeBrowserInput(input), /browser/iu, input);
  }
});

test('keeps workflow-dispatch browser input out of shell source after allowlist validation', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/test-all-browsers.yml'),
    'utf8'
  );
  const planJob = workflow.slice(
    workflow.indexOf('  plan:'),
    workflow.indexOf('\n  test:')
  );
  const testJob = workflow.slice(workflow.indexOf('\n  test:'));

  assert.match(planJob, /BROWSERS_INPUT: \$\{\{ inputs\.browsers \}\}/u);
  assert.match(
    planJob,
    /node scripts\/plan-test-browsers\.mjs >> "\$GITHUB_OUTPUT"/u
  );
  assert.doesNotMatch(planJob, /<<<\s*"\$\{\{ inputs\.browsers \}\}"/u);
  assert.match(testJob, /TEST_BROWSER: \$\{\{ matrix\.browser \}\}/u);
  assert.match(testJob, /shard: \[1, 2, 3, 4\]/u);
  assert.match(testJob, /TEST_SHARD: \$\{\{ matrix\.shard \}\}/u);
  assert.match(testJob, /--browsers "\$TEST_BROWSER"/u);
  assert.match(testJob, /--shards "\$TEST_SHARD"/u);
  assert.doesNotMatch(testJob, /--browsers\s+"\$\{\{ matrix\.browser \}\}"/u);
  assert.match(testJob, /# release-qualification: matrix[\s\S]*\n  qualification:/u);
});

test('full browser sweep scripts remove their temporary lane logs on every exit', () => {
  for (const relativePath of ['scripts/test.sh', 'scripts/test_all_browsers.sh']) {
    const source = readFileSync(path.join(repoRoot, relativePath), 'utf8');
    const sourceIndex = source.indexOf('source scripts/lib/lane-runner.sh');
    const initIndex = source.indexOf('init_lane_runner');
    assert.ok(sourceIndex >= 0, `${relativePath} must source scripts/lib/lane-runner.sh`);
    assert.ok(initIndex > sourceIndex, `${relativePath} must initialize lane logging after sourcing the helper`);
  }

  const helper = readFileSync(path.join(repoRoot, 'scripts/lib/lane-runner.sh'), 'utf8');
  const cleanupIndex = helper.indexOf('cleanup_logs()');
  const initIndex = helper.indexOf('init_lane_runner()');
  const tempDirectoryIndex = helper.indexOf('LOG_DIR="$(mktemp -d)"', initIndex);
  const trapIndex = helper.indexOf('trap cleanup_logs EXIT', initIndex);
  const cleanup = helper.slice(cleanupIndex, initIndex);

  assert.ok(cleanupIndex >= 0, 'scripts/lib/lane-runner.sh must define cleanup_logs');
  assert.ok(initIndex > cleanupIndex, 'scripts/lib/lane-runner.sh must define init_lane_runner after cleanup_logs');
  assert.ok(tempDirectoryIndex > initIndex, 'scripts/lib/lane-runner.sh must create isolated lane logs');
  assert.ok(trapIndex > tempDirectoryIndex, 'scripts/lib/lane-runner.sh must install its cleanup trap after mktemp');
  assert.match(cleanup, /local exit_status=\$\?/u);
  assert.match(cleanup, /trap - EXIT/u);
  assert.match(cleanup, /rm -rf -- "\$LOG_DIR"/u);
  assert.match(cleanup, /exit "\$exit_status"/u);
});

test('every Playwright container image tracks the pinned playwright dependency', () => {
  const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const pinned = (pkg.devDependencies?.playwright ?? pkg.dependencies?.playwright ?? '').replace(
    /[^0-9.]/g,
    ''
  );
  assert.match(pinned, /^\d+\.\d+\.\d+$/, 'root package.json must pin a concrete playwright version');

  // The browser jobs no longer run `playwright install`; they inherit the binaries baked into the
  // image. A version skew there is silent and total -- Playwright would look for a browser build
  // the image does not carry -- so the tag is gated rather than trusted.
  for (const name of PLAYWRIGHT_WORKFLOW_NAMES) {
    const file = `.github/workflows/${name}`;
    const src = readFileSync(path.join(repoRoot, file), 'utf8');
    const tags = [...src.matchAll(/mcr\.microsoft\.com\/playwright:v([0-9.]+)-/g)].map((m) => m[1]);
    assert.ok(tags.length > 0, `${file} must run its browser jobs in the pinned Playwright image`);
    for (const tag of tags) {
      assert.equal(tag, pinned, `${file} pins a Playwright image that package.json no longer matches`);
    }
  }

  // Drives the browser cache key for the two VM-only legs.
  const cacheVersion = readFileSync(path.join(repoRoot, '.github/playwright-version.txt'), 'utf8').trim();
  assert.equal(cacheVersion, pinned, '.github/playwright-version.txt must match the pinned playwright version');
});

test('CI phase logging preserves failed commands and literal arguments', () => {
  const result = spawnSync('bash', [
    path.join(repoRoot, 'scripts/ci-phase.sh'),
    'consumer build',
    'bash',
    '-c',
    'printf "%s\\n" "$1"; exit 17',
    '--',
    'literal $(touch never)',
  ], { encoding: 'utf8' });
  assert.equal(result.status, 17, result.stderr);
  assert.match(result.stdout, /literal \$\(touch never\)/u);
  assert.match(result.stdout, /phase-start.*UTC.*consumer build/u);
  assert.match(result.stdout, /phase-end.*UTC.*consumer build.*elapsed=[0-9]+s.*status=17/u);
});

test('CI phase logging streams output before the command finishes', { timeout: 10000 }, async () => {
  const child = spawn('bash', [
    path.join(repoRoot, 'scripts/ci-phase.sh'),
    'live tests',
    'bash',
    '-c',
    'printf "live-output\\n"; read -r; printf "finished\\n"',
  ], { timeout: 5000, killSignal: 'SIGKILL' });
  let stdout = '';
  let stderr = '';
  let sawLiveBeforeFinished = false;
  child.stdout.on('data', (chunk) => {
    stdout += chunk.toString();
    if (!sawLiveBeforeFinished && stdout.includes('live-output') && !stdout.includes('finished')) {
      sawLiveBeforeFinished = true;
      child.stdin.write('\n');
    }
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  try {
    const status = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    assert.equal(status, 0, stderr);
    assert.equal(sawLiveBeforeFinished, true, stdout);
    assert.match(stdout, /finished/u);
    assert.match(stdout, /phase-end.*status=0/u);
  } finally {
    child.stdin.end();
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
});

test('CI browser provisioning preserves requested rows, native engines and real channels', () => {
  const source = readFileSync(path.join(repoRoot, '.github/workflows/test-all-browsers.yml'), 'utf8');
  const testJob = source.slice(source.indexOf('\n  test:'), source.indexOf('\n  qualification:'));
  assert.match(testJob, /browser: \$\{\{ fromJSON\(needs.plan.outputs.browsers\) \}\}/u);
  assert.doesNotMatch(testJob, /include:/u);
  assert.match(testJob, /image:.*chromium.*firefox.*safari.*mcr\.microsoft\.com\/playwright:v[0-9.]+-noble.*\|\| ''/u);
  assert.match(testJob, /options: --shm-size=2g -v \/usr\/share\/fonts:\/usr\/share\/host-fonts:ro/u);
  assert.match(testJob, /HOME:.*'\/root'.*'\/home\/runner'/u);
  assert.match(testJob, /DejaVu/u);
  // Chromium-family shards are budgeted near their measured length; Firefox and Safari four-way shards get more.
  const timeout = testJob.match(/^ {4}timeout-minutes: \$\{\{ (.+) \}\}$/mu)?.[1];
  assert.ok(timeout, 'the shard timeout is a per-browser expression');
  const fromJSON = (value) => JSON.parse(value);
  const contains = (list, value) => list.includes(value);
  const minutes = Object.fromEntries(['chromium', 'chrome', 'edge', 'firefox', 'safari'].map((browser) =>
    [browser, runInNewContext(timeout, { fromJSON, contains, matrix: { browser } }, { timeout: 100 })]));
  assert.deepEqual(minutes, { chromium: 25, chrome: 25, edge: 25, firefox: 45, safari: 45 });
  assert.equal([...testJob.matchAll(/timeout-minutes:/gu)].length, 1);
  assert.match(testJob, /channel-os \.\/scripts\/ci-install-browser-deps\.sh "\$INSTALL_BROWSER"/u);
  assert.match(testJob, /channel-binary.*ci-install-browser\.sh "\$INSTALL_BROWSER"/u);
  assert.match(testJob, /matrix.browser == 'chrome' \|\| matrix.browser == 'edge'/u);
  assert.match(testJob, /matrix.browser == 'edge' && 'msedge' \|\| 'chrome'/u);
  assert.match(testJob, /TEST_ALL_BROWSERS_SKIP_INSTALL: '1'/u);
  assert.match(testJob, /test_all_browsers\.sh --serial --browsers "\$TEST_BROWSER" --shards "\$TEST_SHARD"/u);
  assert.doesNotMatch(testJob, /pkill|killall|continue-on-error|install --with-deps/u);
  const ci = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const packed = ci.slice(ci.indexOf('\n  packed_consumer_contract:'), ci.indexOf('\n  packed_consumer_attw:'));
  assert.match(packed, /image: mcr\.microsoft\.com\/playwright:v[0-9.]+-noble/u);
  assert.match(packed, /HOME: \/root/u);
  assert.match(packed, /\/usr\/share\/host-fonts/u);
  assert.doesNotMatch(packed, /playwright install/u);
  assert.match(packed, /timeout-minutes: 25/u);
});

test('serial browser sweep keeps shard failures fatal with a mocked actual runner', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-browser-sweep-contract-'));
  try {
    const pnpmVersion = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).packageManager.replace(/^pnpm@/u, '');
    const executable = path.join(root, 'pnpm');
    const calls = path.join(root, 'calls');
    writeFileSync(executable, `#!/usr/bin/env bash\nset -euo pipefail\nif [[ "$1" == --version ]]; then echo '${pnpmVersion}'; exit; fi\nprintf '%s %s\\n' "\${WTR_SHARD_INDEX:-build}" "$*" >> "$MOCK_CALLS"\nif [[ "$*" == *test:full-engine-shard* ]]; then echo live-shard; exit 17; fi\n`);
    chmodSync(executable, 0o755);
    const result = spawnSync('bash', [
      path.join(repoRoot, 'scripts/test_all_browsers.sh'),
      '--serial',
      '--browser',
      'safari',
      '--shards',
      '1,2',
    ], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${root}:${process.env.PATH}`,
        MOCK_CALLS: calls,
        TEST_ALL_BROWSERS_SKIP_INSTALL: '1',
      },
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /live-shard/u);
    assert.match(result.stdout, /FAIL.*safari/u);
    const commands = readFileSync(calls, 'utf8').trim().split('\n');
    assert.equal(commands.length, 2, commands.join('\n'));
    assert.match(commands[0], /^build build$/u);
    assert.match(commands[1], /^1 .*test:full-engine-shard$/u);
    const kept = result.stderr.match(/^lane logs kept for inspection: (.+)$/mu)?.[1];
    assert.ok(kept, result.stderr);
    try {
      assert.match(result.stdout, new RegExp(`log: ${kept.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}/safari\\.log`, 'u'));
      assert.match(readFileSync(path.join(kept, 'safari.log'), 'utf8'), /live-shard/u);
    } finally {
      rmSync(kept, { recursive: true, force: true });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

{
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/release-feed-freshness.yml'), 'utf8');
  const body = workflow.match(/        run: \|\n([\s\S]*)$/u)?.[1];
  assert.ok(body, 'freshness shell step exists');
  const script = body.replace(/^          /gmu, '');

  function execute({ event = 'workflow_dispatch', tag = 'lyra-ui@28.1.4', requested = '', latest = '28.1.3', feed = latest, npmStatus = '0' } = {}) {
    const root = mkdtempSync(path.join(tmpdir(), 'lyra-feed-version-'));
    try {
      writeFileSync(path.join(root, 'npm'), `#!/bin/bash\nprintf '%s\\n' "$*" >> "$CALLS/npm.log"\n[[ "$*" == 'view @aceshooting/lyra-ui dist-tags.latest' ]] || exit 90\nprintf '%s\\n' "$LATEST"\nexit "$NPM_STATUS"\n`);
      writeFileSync(path.join(root, 'node'), `#!/bin/bash\nprintf '%s\\n' "$@" > "$CALLS/node.log"\n[[ "$1" == scripts/release-integrity.mjs && "$2" == verify-site-freshness ]] || exit 91\nshift 2\nwhile [[ $# -gt 0 ]]; do\n  if [[ "$1" == --version ]]; then version="$2"; fi\n  shift\ndone\n[[ "$version" == "$LATEST" && "$version" == "$FEED" ]]\n`);
      for (const name of ['npm', 'node']) chmodSync(path.join(root, name), 0o755);
      const result = spawnSync('bash', ['-c', script], { encoding: 'utf8', timeout: 5000,
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, CALLS: root, GITHUB_EVENT_NAME: event,
          PUBLISHED_TAG: tag, REQUESTED_VERSION: requested, LATEST: latest, FEED: feed, NPM_STATUS: npmStatus } });
      assert.equal(result.error, undefined, result.error?.message);
      const read = (name) => { try { return readFileSync(path.join(root, name), 'utf8'); } catch { return ''; } };
      return { status: result.status, output: result.stdout + result.stderr, npm: read('npm.log'), node: read('node.log') };
    } finally { rmSync(root, { recursive: true, force: true }); }
  }

  test('UI tag fixes the expected version even while registry and feed both lag', () => {
    const result = execute();
    assert.notEqual(result.status, 0, result.output);
    assert.match(result.node, /--version\n28\.1\.4\n/u);
    assert.equal(result.npm, '');
  });
  test('UI completion requires both registry and feed to catch up', () => {
    for (const [latest, feed, success] of [['28.1.4', '28.1.3', false], ['28.1.3', '28.1.4', false], ['28.1.4', '28.1.4', true]]) {
      const result = execute({ latest, feed });
      assert.equal(result.status === 0, success, result.output);
      assert.match(result.node, /--version\n28\.1\.4\n/u);
    }
  });
  test('manual explicit version selects the requested target and never consults npm for selection', () => {
    const result = execute({ event: 'workflow_dispatch', tag: '', requested: '27.0.0', latest: '27.0.0' });
    assert.equal(result.status, 0, result.output);
    assert.match(result.node, /--version\n27\.0\.0\n/u);
    assert.equal(result.npm, '');
  });
  test('flags publication checks current UI latest, not the flags version', () => {
    const result = execute({ tag: 'lyra-flags@2.3.0' });
    assert.equal(result.status, 0, result.output);
    assert.match(result.node, /--version\n28\.1\.3\n/u);
    assert.notEqual(result.npm, '');
  });
  test('invalid or absent tags fail before checking the feed or querying npm', () => {
    for (const tag of ['', 'main', 'lyra-ui@28.1.4-beta.1', 'lyra-ui@028.1.4', 'lyra-ui@28.1.4+meta', 'lyra-docs@0.1.0', 'lyra-ide@28.1.4', 'lyra-translations@28.1.4', 'other@1.0.0', 'lyra-flags@2.03.0']) {
      const result = execute({ tag });
      assert.notEqual(result.status, 0, tag);
      assert.equal(result.node, '', tag);
      assert.equal(result.npm, '', tag);
    }
  });
  test('empty or malformed manual versions fail closed without registry fallback', () => {
    for (const requested of ['', '28.1.4-beta.1', '28.01.4', '$(touch forbidden)', '28.1.4\n']) {
      const result = execute({ event: 'workflow_dispatch', tag: '', requested });
      assert.notEqual(result.status, 0, requested);
      assert.equal(result.node, '');
      assert.equal(result.npm, '');
    }
  });
  test('manual version and published tag cannot both select the target', () => {
    const result = execute({ requested: '28.1.4' });
    assert.notEqual(result.status, 0);
    assert.equal(result.npm, '');
    assert.equal(result.node, '');
  });
  test('unexpected event fails before npm or feed execution', () => {
    const result = execute({ event: 'push' });
    assert.notEqual(result.status, 0);
    assert.equal(result.npm, '');
    assert.equal(result.node, '');
  });
  test('flags fallback fails closed on unavailable or malformed registry metadata', () => {
    for (const overrides of [{ latest: '' }, { latest: 'not-a-version' }, { npmStatus: '1' }]) {
      const result = execute({ tag: 'lyra-flags@2.3.0', ...overrides });
      assert.notEqual(result.status, 0, result.output);
      assert.equal(result.node, '');
    }
  });
}

test('coverage dependency installation retries a bounded attempt and fails closed on exhaustion', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const job = workflow.split('\n  build_and_coverage_coverage_shard:')[1].split('\n  build_and_coverage_coverage:')[0];
  const step = job.match(/^      - (?:name: Install coverage dependencies\n        run: \|\n((?:          .*\n)+)|run: (pnpm install --frozen-lockfile)\n)/m);
  assert.ok(step, 'The coverage dependency step must remain executable.');
  const commands = step[1] ? step[1].replace(/^          /gm, '') : step[2];
  const scratch = mkdtempSync(path.join(tmpdir(), 'lyra-coverage-install-'));
  try {
    const stub = (name, body) => {
      const file = path.join(scratch, name);
      writeFileSync(file, `#!/bin/bash\nset -euo pipefail\n${body}\n`);
      chmodSync(file, 0o755);
    };
    stub('pnpm', '[[ "$*" == "install --frozen-lockfile" ]] || exit 91\ncount=0; [[ ! -f "$ATTEMPT_FILE" ]] || read -r count < "$ATTEMPT_FILE"\ncount=$((count + 1)); echo "$count" > "$ATTEMPT_FILE"\n[[ "$MODE" == transient && "$count" == 2 ]]');
    stub('timeout', '[[ "$1 $2 $3 $4" == "--signal=TERM --kill-after=10s 180s pnpm" ]] || exit 92\nprintf "bounded\\n" >> "$TIMEOUT_FILE"\nshift 3\nexec "$@"');
    stub('sleep', '[[ "$*" == 10 ]] || exit 93\nprintf "delay\\n" >> "$SLEEP_FILE"');
    for (const mode of ['transient', 'persistent']) {
      const env = { ...process.env, PATH: `${scratch}:${process.env.PATH}`, MODE: mode,
        ATTEMPT_FILE: path.join(scratch, `${mode}-attempts`), TIMEOUT_FILE: path.join(scratch, `${mode}-timeouts`), SLEEP_FILE: path.join(scratch, `${mode}-sleeps`) };
      const result = spawnSync('sh', ['-eu', '-c', commands], { env, encoding: 'utf8', timeout: 5000 });
      assert.equal(result.status === 0, mode === 'transient', result.stderr);
      assert.equal(readFileSync(env.ATTEMPT_FILE, 'utf8').trim(), '2');
      assert.equal(readFileSync(env.TIMEOUT_FILE, 'utf8'), 'bounded\nbounded\n');
      assert.equal(readFileSync(env.SLEEP_FILE, 'utf8'), 'delay\n');
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
