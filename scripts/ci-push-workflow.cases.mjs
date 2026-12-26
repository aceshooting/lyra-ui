import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { read, job } from './ci-workflow-policy-fixtures.mjs';

/** Hosted commands whose work scripts/ci.sh reaches through another command. */
const EQUIVALENT_LOCALLY = new Set([
  // ci.sh also runs the single-script-tag package's smoke test, which CI owns in another job.
  "pnpm --filter '!@aceshooting/lyra-ui' --filter '!@aceshooting/lyra-cdn' -r test",
  // Reports bundle sizes to a hosted service; it gates nothing.
  'pnpm --filter @aceshooting/lyra-ui codecov:bundle',
]);

test('local aggregate builds package artifacts before workspace lint', () => {
  const commands = read('scripts/ci.sh').split('\n').map(line => line.trim());
  const build = commands.indexOf('pnpm build');
  const lint = commands.indexOf('pnpm lint');
  assert.ok(build >= 0 && lint >= 0, 'the aggregate retains build and lint gates');
  assert.ok(build < lint, 'workspace lint needs generated provenance and package exports on a clean checkout');
  assert.equal(commands.filter(line => line === 'pnpm build').length, 1, 'reuse the build for later test gates');
});

function platformRows(platform) {
  const matrix = platform.slice(platform.indexOf('        include:\n'), platform.indexOf('    runs-on:'));
  return [...matrix.matchAll(/^ {10}- browser: ([^\n]+)\n([\s\S]*?)(?=^ {10}- browser:|$(?![\s\S]))/gmu)]
    .map(([, browser, body]) => ({
      browser,
      install_browser: body.match(/^ {12}install_browser: (\S+)$/mu)?.[1],
      docx_browser: body.match(/^ {12}docx_browser: (\S+)$/mu)?.[1].replace(/^'|'$/gu, ''),
      shard_index: Number(body.match(/^ {12}shard_index: (\d+)$/mu)?.[1]),
    }));
}

test('the complete DOCX group runs once per engine on the assigned platform runners', () => {
  const platform = job(read('.github/workflows/ci.yml'), 'platform-contracts');
  const rows = platformRows(platform);
  assert.deepEqual(rows.map(row => [`${row.browser}/${row.shard_index}`, row.docx_browser]), [
    ['chromium/1', 'chromium'], ['chrome/1', ''], ['edge/1', ''],
    ['firefox/1', 'webkit'], ['firefox/2', 'firefox'], ['safari/1', ''],
  ], 'retain every platform leg while assigning one DOCX engine per runner');
  assert.match(platform, /max-parallel: 6/u);
  const steps = platform.split(/\n(?= {6}- )/u);
  for (const name of ['Qualify the experimental DOCX editor', 'Archive DOCX editor qualification']) {
    const matches = steps.filter(step => step.startsWith(`      - name: ${name}\n`));
    assert.equal(matches.length, 1, `${name} exists exactly once`);
    const expression = matches[0].match(/^ {8}if: (.+)$/mu)?.[1];
    assert.ok(expression, `${name} has an explicit owner condition`);
    const owners = rows.filter(row => runInNewContext(expression, {
      matrix: row, always: () => true,
    }, { timeout: 100 }));
    assert.deepEqual(owners.map(row => row.docx_browser).sort(), ['chromium', 'firefox', 'webkit']);
    if (name.startsWith('Archive')) {
      assert.match(expression, /^always\(\) &&/u, 'failed DOCX runs still archive evidence');
      assert.match(matches[0], /name: docx-editor-\$\{\{ matrix\.docx_browser \}\}-\$\{\{ github\.run_attempt \}\}/u);
      for (const path of ['.browser-output/browser-evidence.json', '.browser-evidence',
        'coverage/coverage-summary.json', 'coverage/coverage-metadata.json', 'coverage/coverage-gaps.json', 'coverage/lcov.info']) {
        assert.ok(matches[0].includes(`packages/lyra-docs/${path}\n`), `retain ${path}`);
      }
      assert.match(matches[0], /if-no-files-found: warn\n {10}retention-days: 7/u);
    } else {
      assert.match(matches[0], /DOCX_BROWSERS: \$\{\{ matrix\.docx_browser \}\}/u);
      assert.match(matches[0], /if \[ "\$DOCX_BROWSERS" = 'chromium' \]; then\n {12}pnpm --filter @aceshooting\/lyra-docs test:coverage\n {12}node scripts\/prepare-codecov-lcov\.mjs lyra-docs\n {10}else\n {12}pnpm --filter @aceshooting\/lyra-docs build\n {12}pnpm --filter @aceshooting\/lyra-docs test:browser/u);
    }
  }
  const download = steps.find(step => step.startsWith("      - name: Download this run's lyra-ui build for the DOCX editor and generated views\n"));
  assert.ok(download);
  const condition = download.match(/^ {8}if: (.+)$/mu)?.[1];
  const owners = rows.filter(row => runInNewContext(condition, { matrix: row }, { timeout: 100 }));
  assert.deepEqual(owners.map(row => `${row.browser}/${row.shard_index}`), ['chromium/1', 'firefox/1', 'firefox/2', 'safari/1']);
  assert.match(download, /name: lyra-ui-dist\n {10}path: packages\/lyra-ui\/dist/u);
  assert.ok(steps.indexOf(download) < steps.findIndex(step => step.startsWith('      - name: Qualify the experimental DOCX editor\n')));
});

test('the existing docs runners exhaustively share Show Code and retain all three theme engines', () => {
  const workflow = read('.github/workflows/ci.yml');
  const allocations = [
    ['docs_theme_builder', 'docs-and-storybook / theme builder', '1', ['firefox']],
    ['docs_show_code', 'docs-and-storybook / show-code', '2', ['chromium', 'webkit']],
  ];
  const allEngines = [];
  for (const [id, name, shard, engines] of allocations) {
    const body = job(workflow, id);
    assert.ok(body.includes(`    name: ${name}\n`));
    assert.match(body, /^ {4}needs: docs_build$/mu);
    assert.match(body, /^ {4}timeout-minutes: 30$/mu);
    assert.match(body, /name: storybook-static\n {10}path: storybook-static/u);
    assert.match(body, /options: --shm-size=2g -v \/usr\/share\/fonts:\/usr\/share\/host-fonts:ro/u);
    assert.doesNotMatch(body, /continue-on-error:|DOCS_CHECK_CONCURRENCY|--concurrency/u);
    const steps = body.split(/\n(?= {6}- )/u);
    const crawl = steps.filter(step => /^ {8}run: pnpm docs:check-show-code$/mu.test(step));
    assert.equal(crawl.length, 1);
    assert.ok(crawl[0].includes(`          DOCS_CHECK_SHARD_INDEX: '${shard}'\n`));
    assert.match(crawl[0], /^ {10}DOCS_CHECK_SHARD_TOTAL: '2'$/mu);
    const themeSteps = steps.filter(step => step.includes('run: pnpm check:theme-builder --browser '));
    const actualEngines = themeSteps.map(step => step.match(/run: pnpm check:theme-builder --browser (\S+)/u)[1]);
    assert.deepEqual(actualEngines, engines);
    allEngines.push(...actualEngines);
    for (const step of themeSteps) {
      assert.match(step, /if: \$\{\{ !cancelled\(\) \}\}/u, 'independent theme checks run after a failed crawl');
      assert.ok(steps.indexOf(step) > steps.indexOf(crawl[0]), 'one browser workload runs at a time');
    }
  }
  assert.deepEqual(allEngines.sort(), ['chromium', 'firefox', 'webkit']);
  assert.equal((workflow.match(/run: pnpm docs:check-show-code\n/gu) ?? []).length, 2);
  assert.equal((workflow.match(/run: pnpm check:theme-builder --browser /gu) ?? []).length, 3);
  const aggregate = job(workflow, 'docs-and-storybook');
  assert.match(aggregate, /^ {4}if: \$\{\{ always\(\) \}\}$/mu);
  for (const [id] of allocations) {
    assert.ok(aggregate.includes(`      - ${id}\n`));
    assert.ok(aggregate.includes(`needs.${id}.result`));
  }
});

test('generated UI has one browser and durable-host qualification per engine plus built static contracts', () => {
  const workflow = read('.github/workflows/ci.yml');
  const platform = job(workflow, 'platform-contracts');
  const rows = platformRows(platform);
  assert.equal(rows.length, 6, 'test all real matrix legs, including branded channels and both Firefox shards');
  const steps = platform.split(/\n(?= {6}- )/u);
  const matches = steps.filter(step => step.startsWith('      - name: Qualify generated views and the saved-dashboard host\n'));
  assert.equal(matches.length, 1);
  const step = matches[0];
  const condition = step.match(/^ {8}if: (.+)$/mu)?.[1];
  assert.ok(condition);
  const owners = rows.filter(row => runInNewContext(condition, { matrix: row }, { timeout: 100 })).map(row => `${row.install_browser}/${row.shard_index}`);
  assert.deepEqual(owners, ['chromium/1', 'firefox/2', 'webkit/1']);
  const download = steps.find(candidate => candidate.includes("name: Download this run's lyra-ui build for the DOCX editor"));
  const downloadCondition = download.match(/^ {8}if: (.+)$/mu)?.[1];
  for (const row of rows.filter(row => runInNewContext(condition, { matrix: row }, { timeout: 100 }))) {
    assert.equal(runInNewContext(downloadCondition, { matrix: row }, { timeout: 100 }), true,
      `the shared UI declarations exist for ${row.browser}/${row.shard_index}`);
  }
  assert.ok(steps.indexOf(download) < steps.indexOf(step));
  assert.match(step, /WTR_BROWSER: \$\{\{ matrix\.install_browser \}\}/u);
  assert.match(step, /WTR_STRICT_CONSOLE: "1"/u);
  assert.ok(step.indexOf('lyra-translations assemble') >= 0, 'real locale catalog tests require the assembled companion');
  assert.ok(step.indexOf('lyra-translations assemble') < step.indexOf('lyra-gen test:browser'));
  assert.ok(step.indexOf('lyra-gen build') < step.indexOf('lyra-gen test:browser'));
  for (const command of ['test:browser', 'test:saved-dashboard']) assert.equal(platform.split(`pnpm --filter @aceshooting/lyra-gen ${command}`).length - 1, 1);
  assert.match(step, /if \[ "\$WTR_BROWSER" = 'chromium' \]; then\n {12}pnpm --filter @aceshooting\/lyra-gen test:coverage\n/u, 'Chromium runs both suites once, inside the coverage run');
  const live = steps.filter(candidate => candidate.startsWith('      - name: Qualify the live chat companion\n'));
  assert.equal(live.length, 1, 'the live chat companion runs its browser suite once per owner leg');
  assert.equal(live[0].match(/^ {8}if: (.+)$/mu)?.[1], condition, 'live chat qualifies on the generated-view owners');
  assert.match(live[0], /WTR_BROWSER: \$\{\{ matrix\.install_browser \}\}/u);
  assert.ok(steps.indexOf(live[0]) > steps.indexOf(step), 'live chat builds after the Gen declarations');
  assert.ok(live[0].indexOf('lyra-live build') >= 0 && live[0].indexOf('lyra-live build') < live[0].indexOf('lyra-live test:browser'));
  const visuals = steps.filter(candidate => candidate.startsWith('      - name: Compare recorded generated-view visual baselines\n'));
  assert.equal(visuals.length, 1);
  const visualCondition = visuals[0].match(/^ {8}if: (.+)$/mu)?.[1];
  const visualOwners = rows.filter(row => runInNewContext(visualCondition, { matrix: row }, { timeout: 100 })).map(row => `${row.install_browser}/${row.shard_index}`);
  assert.deepEqual(visualOwners, ['chromium/1']);
  assert.ok(steps.indexOf(visuals[0]) > steps.indexOf(step), 'visuals run after the companion build');
  assert.match(visuals[0], /lyra-gen test:visual --output=/u);
  assert.doesNotMatch(visuals[0], /\$\{\{ runner\.temp \}\}/u, 'a host temp expression is not a container filesystem path');
  assert.match(visuals[0], /mkdir -p artifacts\/gen-recorded-visual/u);
  assert.match(visuals[0], /--output=\.\.\/\.\.\/artifacts\/gen-recorded-visual\/report\.json/u);
  assert.ok(visuals[0].indexOf('mkdir -p') < visuals[0].indexOf('lyra-gen test:visual'));
  const visualArchive = steps.find(candidate => candidate.startsWith('      - name: Archive recorded generated-view visual evidence\n'));
  assert.match(visualArchive, /path: artifacts\/gen-recorded-visual/u);
  assert.equal(platform.split('pnpm --filter @aceshooting/lyra-gen test:visual').length - 1, 1);
  const staticJob = job(workflow, 'static-checks');
  const tests = staticJob.indexOf("pnpm --filter '!@aceshooting/lyra-ui' --filter '!@aceshooting/lyra-cdn' -r test");
  assert.ok(tests >= 0);
  const assemble = staticJob.indexOf('pnpm --filter @aceshooting/lyra-translations assemble');
  assert.ok(assemble > staticJob.indexOf('path: packages/lyra-ui/dist') && assemble < tests, 'static type checks have built locale package exports');
  for (const command of ['check:catalog', 'check:examples', 'check:bundles']) assert.ok(staticJob.indexOf(`pnpm --filter @aceshooting/lyra-gen ${command}`) > tests, `${command} follows the package build`);
  assert.doesNotMatch(staticJob, /lyra-gen test:(?:browser|saved-dashboard)/u);
  assert.ok(staticJob.indexOf('pnpm --filter @aceshooting/lyra-live lint') > tests, 'live chat types check after the package build');
  assert.ok(staticJob.indexOf('pnpm --filter @aceshooting/lyra-live check:bundles') > tests, 'live chat bundle budgets follow the package build');
  const local = read('scripts/ci.sh');
  const localAssemble = local.indexOf('pnpm --filter @aceshooting/lyra-translations assemble');
  assert.ok(localAssemble > local.indexOf('pnpm build') && localAssemble < local.indexOf('pnpm --filter @aceshooting/lyra-gen lint'), 'local checks assemble catalogs after the UI build');
  assert.match(local, /for gen_browser in firefox webkit; do/u, 'the coverage commands run these suites in Chromium');
  for (const command of ['check:catalog', 'check:examples', 'check:bundles', 'test:browser', 'test:saved-dashboard', 'test:visual']) assert.ok(local.includes(`pnpm --filter @aceshooting/lyra-gen ${command}`));
  for (const command of ['lint', 'check:bundles', 'test:browser']) assert.ok(local.includes(`pnpm --filter @aceshooting/lyra-live ${command}`), `local checks run lyra-live ${command}`);
});

test('complete browser suites receive the built Map and 3D companions before their shards run', () => {
  const library = JSON.parse(read('packages/lyra-ui/package.json'));
  assert.match(library.scripts.build, /@aceshooting\/lyra-map --filter @aceshooting\/lyra-3d run build/u);
  for (const [workflowPath, buildJob, testJob, buildCommand, testCommand] of [
    ['.github/workflows/ci.yml', 'build_and_coverage_build', 'build_and_coverage_coverage_shard',
      'run: pnpm build', 'name: Run coverage shard'],
    ['.github/workflows/ci.yml', 'build_and_coverage_build', 'scale_budgets_run',
      'run: pnpm build', 'run: pnpm --filter @aceshooting/lyra-ui test:scale'],
    ['.github/workflows/full-engine.yml', 'build', 'full-engine',
      'run: pnpm --filter @aceshooting/lyra-ui build', 'name: Run complete non-coverage test shard'],
    ['.github/workflows/test-all-browsers.yml', 'build', 'test',
      'run: pnpm --filter @aceshooting/lyra-ui build', 'name: Run complete browser shard'],
  ]) {
    const workflow = read(workflowPath);
    const build = job(workflow, buildJob);
    const shard = job(workflow, testJob);
    const builtAt = build.indexOf(buildCommand);
    const testedAt = shard.indexOf(testCommand);
    for (const [label, companion] of [['Map', 'lyra-map'], ['3D', 'lyra-3d']]) {
      const artifact = `name: ${companion}-dist\n          path: packages/${companion}/dist`;
      const uploadedAt = build.indexOf(artifact), downloadedAt = shard.indexOf(artifact);
      assert.ok(builtAt >= 0 && uploadedAt > builtAt, `${workflowPath} uploads built ${label} dist`);
      assert.ok(downloadedAt >= 0 && testedAt > downloadedAt, `${workflowPath} downloads ${label} dist before tests`);
    }
  }
});

test('ci.yml builds the map and 3D engines once and every consumer downloads that build', () => {
  const workflow = read('.github/workflows/ci.yml');
  // Lint runs beside the build job, and the publication-independent Storybook job has its own build.
  const rebuilds = [...workflow.matchAll(/^ {2}([\w-]+):\n(?: {4}[^\n]*\n|\n)+/gmu)]
    .filter(([body]) => /pnpm (?:--filter @aceshooting\/\S+ )*--filter @aceshooting\/lyra-(?:map|3d) (?:--filter @aceshooting\/\S+ )*build\b/u.test(body))
    .map(([, name]) => name);
  assert.deepEqual(rebuilds, ['lint_lane']);
  for (const [name, companions, consumer, guard = ''] of [
    ['static-checks', ['lyra-map'], "pnpm --filter '!@aceshooting/lyra-ui'"],
    ['build_and_coverage_ssr_hydration', ['lyra-map'], 'test:ssr'],
    ['packed_consumer_cdn_smoke', ['lyra-map', 'lyra-3d'], '@aceshooting/lyra-cdn build'],
    ['packed_consumer_companions', ['lyra-map'], '(cd packages/lyra-map &&'],
    ['packed_consumer_companions', ['lyra-3d'], '(cd packages/lyra-3d &&'],
    // Unguarded: Firefox qualifies generated maps on shard 2.
    ['platform-contracts', ['lyra-map'], 'lyra-map test:browser'],
    ['platform-contracts', ['lyra-map'], 'lyra-gen test:browser'],
    ['platform-contracts', ['lyra-3d'], 'lyra-3d test:browser', '        if: matrix.shard_index == 1\n'],
  ]) {
    const body = job(workflow, name);
    assert.match(body, /needs: (?:build_and_coverage_build|\[build_and_coverage_build\b[^\n]*\])\n/u);
    for (const companion of companions) {
      const download = body.indexOf(`actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2\n${guard}        with:\n          name: ${companion}-dist\n          path: packages/${companion}/dist\n`);
      assert.ok(download >= 0 && download < body.indexOf(consumer), `${name}: ${companion}`);
    }
  }
});

test('hosted runners install browser OS packages through the bounded, retried installer', () => {
  const workflows = readdirSync(new URL('../.github/workflows/', import.meta.url)).filter((name) => /\.ya?ml$/u.test(name));
  const users = [];
  for (const name of workflows) {
    const source = read(`.github/workflows/${name}`).replace(/^\s*#.*$/gmu, '');
    assert.doesNotMatch(source, /playwright install-deps|--with-deps/u, name);
    if (source.includes('./scripts/ci-install-browser-deps.sh')) users.push(name);
  }
  assert.deepEqual(users.sort(), ['check-regressions.yml', 'ci.yml', 'release-quick-benchmark.yml', 'test-all-browsers.yml']);

  const root = mkdtempSync(join(tmpdir(), 'lyra-install-deps-'));
  const calls = join(root, 'calls');
  try {
    writeFileSync(join(root, 'sudo'), '#!/usr/bin/env bash\nprintf "sudo %s\\n" "$*" >> "$CALLS"\nif [[ "$1" == tee ]]; then cat >> "$CALLS"; fi\nif [[ "$1" == pkill ]]; then exit 1; fi\n', { mode: 0o755 });
    writeFileSync(join(root, 'timeout'), '#!/usr/bin/env bash\nprintf "timeout %s\\n" "$1 $2" >> "$CALLS"\nshift 2\nexec "$@"\n', { mode: 0o755 });
    writeFileSync(join(root, 'pnpm'), '#!/usr/bin/env bash\nprintf "pnpm %s\\n" "$*" >> "$CALLS"\n[[ "$(grep -c "^pnpm " "$CALLS")" -ge "$SUCCEED_AT" ]]\n', { mode: 0o755 });
    const run = (browser, succeedAt) => {
      writeFileSync(calls, '');
      const result = spawnSync('bash', [fileURLToPath(new URL('ci-install-browser-deps.sh', import.meta.url)), ...browser], {
        encoding: 'utf8', timeout: 5000, env: { ...process.env, PATH: `${root}:${process.env.PATH}`, CALLS: calls, SUCCEED_AT: String(succeedAt) },
      });
      const log = readFileSync(calls, 'utf8');
      return { status: result.status, stderr: result.stderr, log, attempts: log.split('\n').filter((line) => line.startsWith('pnpm ')) };
    };
    for (const [succeedAt, status, attempts] of [[1, 0, 1], [3, 0, 3], [9, 1, 3]]) {
      const result = run(['chrome'], succeedAt);
      assert.equal(result.status, status, result.stderr);
      assert.deepEqual(result.attempts, Array(attempts).fill('pnpm --filter @aceshooting/lyra-ui exec playwright install-deps chrome'));
      assert.match(result.log, /Acquire::Retries "3";/u);
      assert.equal(result.log.split('timeout --kill-after=30s 420s').length - 1, attempts, 'every attempt is bounded');
      assert.equal(result.log.split('sudo pkill -9 -x apt-get').length - 1, status ? attempts : attempts - 1);
    }
    for (const invalid of [[], ['firefox; true'], ['chrome', 'msedge']]) {
      const result = run(invalid, 1);
      assert.equal(result.status, 2);
      assert.equal(result.log, '');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Storybook contract loads the Map Vite entry built by the docs producer', () => {
  const workflow = read('.github/workflows/ci.yml');
  const build = job(workflow, 'docs_build');
  const contract = job(workflow, 'docs_storybook_contract');
  const builtAt = build.indexOf('run: pnpm build');
  const uploadedAt = build.indexOf('name: storybook-lyra-map-dist\n          path: packages/lyra-map/dist');
  assert.ok(builtAt >= 0 && uploadedAt > builtAt);
  const downloadedAt = contract.indexOf('name: storybook-lyra-map-dist\n          path: packages/lyra-map/dist');
  assert.ok(downloadedAt >= 0 && downloadedAt < contract.indexOf('run: pnpm storybook:check'));
});

test('the local aggregate runs every blocking gate of the hosted workflow', () => {
  const runs = (source) => new Set(source.split('\n')
    .map((line) => line.trim().replace(/^- /u, '').replace(/^run: /u, '').replace(/^(?:[A-Z_0-9]+=\S+ )+/u, '').replace(/^pnpm run /u, 'pnpm '))
    .filter((line) => /^(?:pnpm |node |\.\/)/u.test(line)));
  const local = runs(read('scripts/ci.sh'));
  const workflow = read('.github/workflows/ci.yml');
  const missing = ['static-checks', 'build_and_coverage_build', 'build_and_coverage_quality', 'scale_budgets_run', 'visual-regression']
    .flatMap((name) => [...runs(job(workflow, name))])
    .filter((command) => !local.has(command) && !EQUIVALENT_LOCALLY.has(command));
  assert.deepEqual(missing, []);
});

test('static-checks does not repeat lint-owned contract gates', () => {
  const body = job(read('.github/workflows/ci.yml'), 'static-checks');
  assert.doesNotMatch(body, /^\s*- run: .*test:public-api/mu);
});

test('the browser sweeps reuse one build instead of rebuilding per lane', () => {
  assert.match(read('.github/workflows/test-all-browsers.yml'), /TEST_ALL_BROWSERS_SKIP_BUILD: '1'/u);
});

test('a failing browser sweep keeps its lane logs and prints their path', () => {
  const script = read('scripts/test_all_browsers.sh');
  assert.match(script, /^source scripts\/lib\/lane-runner\.sh$/mu);
  assert.match(script, /^init_lane_runner$/mu);
  const helper = read('scripts/lib/lane-runner.sh');
  assert.match(helper, /lane logs kept for inspection: \$LOG_DIR/u);
  assert.match(helper, /trap cleanup_logs EXIT/u);
});

// A stalled hosted job holds one of the account's 20 concurrent runners, which the qualification
// sweeps compete for, until its timeout. The two exceptions are deliberate: the reusable release
// verifier waits up to hours for qualification runs, and Scorecard's workflow stays minimal.
test('every hosted job declares a finite job timeout, budgeted from its measured length', () => {
  const untimed = new Set(['release-verification.yml/verify', 'scorecard.yml/analysis']);
  const missing = [];
  const budgets = new Map();
  for (const file of readdirSync(new URL('../.github/workflows/', import.meta.url)).filter((name) => name.endsWith('.yml'))) {
    const source = read(`.github/workflows/${file}`);
    const body = source.slice(source.indexOf('\njobs:\n'));
    for (const [, id] of body.matchAll(/^ {2}([A-Za-z0-9_-]+):$/gmu)) {
      const text = job(body, id);
      if (!/^ {4}runs-on:/mu.test(text)) continue;
      const timeout = text.match(/^ {4}timeout-minutes: (.+)$/mu)?.[1];
      if (timeout) budgets.set(`${file}/${id}`, timeout);
      else if (!untimed.has(`${file}/${id}`)) missing.push(`${file}/${id}`);
    }
  }
  assert.deepEqual(missing, [], 'jobs without timeout-minutes');
  for (const key of untimed) assert.equal(budgets.has(key), false, `${key} is listed as untimed`);
  // Release-qualification and publication budgets are about 2.5x their recent durations.
  assert.deepEqual(Object.fromEntries(['quality-tools.yml/flake-hunt', 'quality-tools.yml/mutation',
    'quality-tools.yml/bundle-composition', 'quality-tools.yml/ab-benchmark', 'codeql.yml/analyze',
    'publish.yml/publish', 'publish.yml/dispatch-freshness', 'sign-release.yml/sign',
    'deploy-docs.yml/build', 'deploy-docs.yml/deploy'].map((key) => [key, budgets.get(key)])), {
    'quality-tools.yml/flake-hunt': '25', 'quality-tools.yml/mutation': '15',
    'quality-tools.yml/bundle-composition': '10', 'quality-tools.yml/ab-benchmark': '20', 'codeql.yml/analyze': '30',
    'publish.yml/publish': '15', 'publish.yml/dispatch-freshness': '5', 'sign-release.yml/sign': '15',
    'deploy-docs.yml/build': '35', 'deploy-docs.yml/deploy': '10',
  });
});

test('the scale-budgets check passes only for a successful run or a reviewed change-scope skip', () => {
  const workflow = read('.github/workflows/ci.yml');
  const run = job(workflow, 'scale_budgets_run');
  assert.match(run, /\n {4}name: scale-budgets \/ run\n/u, 'the worker must not publish the required check name');
  assert.match(run, /test:scale\n[\s\S]*check:scale-budgets\n/u);
  assert.match(workflow, /# release-qualification: required\n {2}scale-budgets:\n {4}name: scale-budgets\n {4}if: \$\{\{ always\(\) \}\}\n {4}needs: \[scale_budgets_run, changes\]\n/u);
  const script = job(workflow, 'scale-budgets').split('run: |\n')[1].replace(/^ {10}/gmu, '');
  for (const result of ['success', 'failure', 'cancelled', 'skipped', '']) {
    for (const changes of ['success', 'failure', 'cancelled', 'skipped']) {
      for (const runtime of ['true', 'false', '']) {
        const { status } = spawnSync('bash', ['-c', script], {
          env: { PATH: process.env.PATH, SCALE_BUDGETS_RESULT: result, CHANGES_RESULT: changes, RUNTIME: runtime },
        });
        const accepted = result === 'success' || (result === 'skipped' && changes === 'success' && runtime === 'false');
        assert.equal(status === 0, accepted, JSON.stringify({ result, changes, runtime }));
      }
    }
  }
});

test('mocha retries stay at their default in the test lanes; only the flake hunt turns them off', () => {
  for (const file of ['ci.yml', 'full-engine.yml', 'test-all-browsers.yml']) {
    assert.doesNotMatch(read(`.github/workflows/${file}`), /WTR_RETRIES/u, `${file} keeps the retry`);
  }
  assert.match(job(read('.github/workflows/quality-tools.yml'), 'flake-hunt'), /scripts\/flake-hunt\.mjs/u);
});
