import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { read, job } from './ci-workflow-policy-fixtures.mjs';

test('the coverage shard step runs under the strict console gate', () => {
  const step = read('.github/workflows/ci.yml');
  const at = step.indexOf('name: Run coverage shard');
  assert(at >= 0);
  assert.match(step.slice(at, at + 400), /WTR_STRICT_CONSOLE: "1"/u);
});

test('companion coverage limits runner occupancy while retaining every complete coverage gate', () => {
  const workflow = read('.github/workflows/ci.yml');
  const producer = job(workflow, 'companion_coverage');
  assert.match(producer, /^ {6}max-parallel: 2$/mu);
  assert.match(producer, /^ {6}fail-fast: false$/mu);
  assert.match(producer, /^ {4}needs: \[build_and_coverage_build, long_jobs_queued\]$/mu);
  const packages = producer.match(/^ {8}package: \[([^\]]+)\]$/mu)?.[1].split(',').map(name => name.trim());
  assert.deepEqual(packages, ['lyra-3d', 'lyra-map', 'lyra-flags', 'lyra-ide', 'lyra-translations', 'lyra-cdn']);
  assert.match(producer, /name: Run complete companion coverage and its floors/u);
  assert.match(producer, /^ {8}run: pnpm --filter "@aceshooting\/\$COVERAGE_PACKAGE" test:coverage$/mu);
  assert.doesNotMatch(producer, /continue-on-error|allow-lower|COVERAGE_BROWSER: ['"]?0/u);
  for (const name of ['build_and_coverage_coverage_shard', 'build_and_coverage_coverage', 'platform-contracts']) {
    assert.doesNotMatch(job(workflow, name), /\bcompanion_coverage\b/u, `${name} does not wait for companion coverage`);
  }
});

test('selectively skipped UI coverage retains its last complete report in Codecov', () => {
  const workflow = read('.github/workflows/ci.yml');
  for (const name of ['build_and_coverage_coverage_shard', 'build_and_coverage_coverage']) {
    assert.match(job(workflow, name), /needs\.changes\.outputs\.runtime != 'false'/u);
  }
  const config = read('codecov.yml');
  const uiFlag = config.match(/^ {2}lyra-ui:\n((?: {4}[^\n]*\n| {6}[^\n]*\n)+)/mu)?.[1];
  assert.ok(uiFlag);
  assert.match(uiFlag, /^ {4}carryforward: true$/mu, 'an unchanged UI must remain in partial commit reports');
  assert.match(uiFlag, /^ {6}- packages\/lyra-ui\/src\/\*\*$/mu);
  assert.match(config, /^ {2}show_carryforward_flags: true$/mu, 'PR reports disclose reused coverage');
});

test('each of the ten coverage flags owns one complete package report and a scoped README badge', () => {
  const packages = ['lyra-ui', 'lyra-3d', 'lyra-map', 'lyra-docs', 'lyra-gen', 'lyra-live', 'lyra-flags', 'lyra-ide', 'lyra-translations', 'lyra-cdn'];
  const config = read('codecov.yml');
  const flags = config.slice(config.indexOf('\nflags:\n'), config.indexOf('\n# Separate product'));
  const entries = [...flags.matchAll(/^ {2}([\w-]+):\n {4}paths:\n((?: {6}- [^\n]+\n)+)/gmu)];
  assert.deepEqual(entries.map(([, name]) => name).sort(), [...packages].sort());
  for (const [, name, paths] of entries) {
    assert.equal(paths.trim(), `- packages/${name}/${name === 'lyra-ui' ? 'src/' : ''}**`, `${name} cannot absorb another package's data`);
    // GitHub's image proxy gives up after about four seconds and Codecov's flag badge takes longer, so the badge is a
    // shields.io endpoint over the file deploy-docs.yml publishes for the flag; the link still opens the Codecov report.
    // The target stays unencoded: a URL is valid inside a query string as long as it holds no `&`, `#`, `%`, `+` or
    // space, and the package READMEs ship in tarballs whose size ceilings leave only a few bytes of headroom.
    const target = `https://aceshooting.github.io/lyra-ui/badges/coverage-${name}.json`;
    assert.doesNotMatch(target, /[&#%+\s]/u, `${name}: the unencoded endpoint target must need no escaping`);
    const badge = `https://img.shields.io/endpoint?url=${target}`;
    for (const file of [`packages/${name}/README.md`, ...(name === 'lyra-ui' ? ['README.md'] : [])]) {
      const readme = read(file);
      const urls = [...readme.matchAll(/https:\/\/img\.shields\.io\/endpoint\?url=[^\s)]+\/badges\/coverage-[^\s)]+/gu)].map(([url]) => url);
      assert.deepEqual(urls, [badge], `${file} must show exactly its own flag`);
      assert.ok(readme.includes(`[![Coverage](${badge})](https://codecov.io/gh/aceshooting/lyra-ui)`), `${file} keeps its alt text and Codecov link`);
      assert.doesNotMatch(readme, /codecov\.io\/[^\s)]*\/graph\/badge\.svg/u, `${file} must not request Codecov's own badge image`);
    }
  }

  const workflow = read('.github/workflows/ci.yml');
  const producer = job(workflow, 'companion_coverage');
  const matrix = producer.match(/^ {8}package: \[([^\]]+)\]$/mu)?.[1].split(',').map((name) => name.trim());
  assert.deepEqual(matrix, ['lyra-3d', 'lyra-map', 'lyra-flags', 'lyra-ide', 'lyra-translations', 'lyra-cdn']);
  assert.deepEqual(['lyra-ui', ...matrix, 'lyra-docs', 'lyra-gen', 'lyra-live'].sort(), [...packages].sort(), 'one coverage producer per flag');
  assert.match(workflow, /# release-qualification: matrix\n {2}companion_coverage:/u);
  assert.match(producer, /^ {4}needs: \[build_and_coverage_build, long_jobs_queued\]$/mu);
  assert.match(producer, /fail-fast: false/u);
  assert.match(producer, /node-version-file: \.nvmrc/u);
  // The browser-driving Map, 3D and CDN reports run in the pinned Playwright image as root; the Node-only
  // reports run on the hosted VM with its own home, so they pay no container pull or teardown.
  const expression = (pattern) => producer.match(pattern)?.[1];
  const image = expression(/^ {6}image: \$\{\{ (.+) \}\}$/mu);
  const home = expression(/^ {6}HOME: \$\{\{ (.+) \}\}$/mu);
  assert.ok(image && home, 'companion coverage selects its container and home per package');
  const functions = { contains: (list, value) => list.includes(value), fromJSON: JSON.parse };
  for (const name of matrix) {
    const browser = ['lyra-3d', 'lyra-map', 'lyra-cdn'].includes(name);
    const context = { ...functions, matrix: { package: name } };
    const selected = runInNewContext(image, context);
    if (browser) assert.match(selected, /^mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble$/u, `${name} container`);
    else assert.equal(selected, '', `${name} runs without a container`);
    assert.equal(runInNewContext(home, context), browser ? '/root' : '/home/runner', `${name} home`);
  }
  assert.match(producer, /^ {6}options: --shm-size=2g$/mu);
  assert.match(producer, /pnpm --filter "@aceshooting\/\$COVERAGE_PACKAGE" test:coverage/u);
  assert.match(producer, /node scripts\/prepare-codecov-lcov\.mjs "\$COVERAGE_PACKAGE"/u);
  assert.doesNotMatch(producer, /continue-on-error|COVERAGE_BROWSER: ['"]?0|test:coverage --/u, 'the existing complete browser and 100% floor commands stay enabled');
  assert.match(producer, /LYRA_MAP_COVERAGE_BROWSER: '1'/u);
  assert.match(producer, /LYRA_3D_COVERAGE_BROWSER: '1'/u);
  assert.match(producer, /name: lyra-ui-dist\n {10}path: packages\/lyra-ui\/dist/u);
  assert.match(producer, /name: Archive companion coverage\n {8}if: always\(\)/u);
  assert.match(producer, /if-no-files-found: error/u);
  for (const report of ['coverage-summary.json', 'coverage-metadata.json', 'lcov.info', 'codecov.lcov']) {
    assert.ok(producer.includes('packages/${{ matrix.package }}/coverage/' + report), `${report} is archived per package`);
  }

  const local = read('scripts/ci.sh');
  assert.match(local, /for coverage_package in lyra-3d lyra-map lyra-docs lyra-gen lyra-live lyra-flags lyra-ide lyra-translations lyra-cdn; do/u);
  assert.match(local, /pnpm --filter "@aceshooting\/\$coverage_package" test:coverage/u);
  assert.match(local, /LYRA_MAP_COVERAGE_BROWSER=1 LYRA_3D_COVERAGE_BROWSER=1 pnpm/u);
  assert.match(local, /node scripts\/prepare-codecov-lcov\.mjs "\$coverage_package"/u);
  assert.match(job(workflow, 'static-checks'), /pnpm --filter '!@aceshooting\/lyra-ui' --filter '!@aceshooting\/lyra-cdn' -r test/u, 'ordinary companion test gates remain');
  const floors = JSON.parse(read('packages/lyra-ui/scripts/coverage-floors.json'));
  assert.ok(floors.lines >= 99.74 && floors.statements >= 99.74, 'the flagged UI report retains its coverage floor');
});

test('Codecov uploads only the canonical report matching its one explicit flag', () => {
  const workflow = read('.github/workflows/ci.yml');
  const allUploads = workflow.split(/\n(?= {6}- )/u).filter((step) => /uses: codecov\/codecov-action@/u.test(step));
  assert.equal(allUploads.length, 6, 'five coverage uploads and one separate JUnit upload');
  const uploads = allUploads.filter((step) => !/report_type: test_results/u.test(step));
  assert.equal(uploads.length, 5, 'UI, six-leg companion matrix and the three Chromium platform reports');
  const actual = uploads.map((step) => {
    assert.match(step, /disable_search: true/u, 'do not discover other packages or duplicate reports');
    assert.match(step, /disable_file_fixes: true/u, 'keep the locally measured line counters');
    assert.match(step, /plugins: noop/u, 'LCOV is already complete');
    assert.match(step, /fail_ci_if_error: false/u, 'Codecov availability is informational; coverage commands are blocking');
    const file = step.match(/^ {10}files: (.+)$/mu)?.[1];
    const flag = step.match(/^ {10}flags: (.+)$/mu)?.[1];
    return { file, flag };
  });
  assert.deepEqual(actual, [
    { file: 'packages/lyra-ui/coverage/codecov.lcov', flag: 'lyra-ui' },
    { file: 'packages/${{ matrix.package }}/coverage/codecov.lcov', flag: '${{ matrix.package }}' },
    { file: 'packages/lyra-gen/coverage/codecov.lcov', flag: 'lyra-gen' },
    { file: 'packages/lyra-live/coverage/codecov.lcov', flag: 'lyra-live' },
    { file: 'packages/lyra-docs/coverage/codecov.lcov', flag: 'lyra-docs' },
  ]);
  assert.match(uploads[0], /steps\.prepare_ui_coverage\.outcome == 'success'/u, 'a failed path preparation cannot upload a stale UI report');
  const platform = job(workflow, 'platform-contracts');
  const qualification = platform.slice(platform.indexOf('- name: Qualify the experimental DOCX editor'), platform.indexOf('- name: Upload DOCX coverage'));
  assert.match(qualification, /if \[ "\$DOCX_BROWSERS" = 'chromium' \]; then\n {12}pnpm --filter @aceshooting\/lyra-docs test:coverage\n {12}node scripts\/prepare-codecov-lcov\.mjs lyra-docs\n {10}else/u);
  for (const [name, step, title] of [['lyra-gen', 'Qualify generated views and the saved-dashboard host', 'generated-view'], ['lyra-live', 'Qualify the live chat companion', 'live chat']]) {
    const suite = platform.slice(platform.indexOf(`- name: ${step}`)).split(/\n(?= {6}- )/u)[0];
    assert.match(suite, new RegExp(`if \\[ "\\$WTR_BROWSER" = 'chromium' \\]; then\\n {12}pnpm --filter @aceshooting/${name} test:coverage\\n {12}node scripts/prepare-codecov-lcov\\.mjs ${name}\\n {10}else`, 'u'));
    assert.match(platform, new RegExp(`name: Archive ${title} coverage\\n {8}if: always\\(\\) && matrix\\.install_browser == 'chromium' && matrix\\.shard_index == 1`, 'u'));
  }
  for (const upload of uploads.slice(2)) assert.match(upload, /^ {8}if: matrix\.install_browser == 'chromium' && matrix\.shard_index == 1$/mu);
  assert.match(platform, /name: Archive DOCX coverage\n {8}if: always\(\) && matrix\.install_browser == 'chromium' && matrix\.shard_index == 1/u);
  const merged = job(workflow, 'build_and_coverage_coverage');
  assert.ok(merged.indexOf('name: Prepare the lyra-ui Codecov report') > merged.indexOf('name: Check merged coverage floors'));
  assert.match(merged, /node scripts\/prepare-codecov-lcov\.mjs lyra-ui/u);
});

test('Codecov test analytics uploads only merged JUnit through the supported pinned action', () => {
  const workflow = read('.github/workflows/ci.yml');
  assert.doesNotMatch(workflow, /uses: codecov\/test-results-action@/u);
  const merged = job(workflow, 'build_and_coverage_coverage');
  const uploads = merged.split(/\n(?= {6}- )/u).filter((step) => /uses: codecov\/codecov-action@/u.test(step));
  assert.equal(uploads.length, 2, 'coverage and test analytics remain separate uploads');
  const [coverage, analytics] = uploads;
  assert.match(analytics, /name: Upload test results to Codecov/u);
  const ref = (step) => step.match(/uses: codecov\/codecov-action@([0-9a-f]{40})\b/u)?.[1];
  assert.ok(ref(coverage), 'coverage action uses a complete immutable commit');
  assert.equal(ref(analytics), ref(coverage), 'analytics reuses the approved coverage action pin');
  assert.match(analytics, /^ {8}if: \$\{\{ !cancelled\(\) && steps\.merge_coverage\.outcome == 'success' \}\}$/mu);
  assert.match(analytics, /^ {10}report_type: test_results$/mu);
  assert.match(analytics, /^ {10}files: packages\/lyra-ui\/coverage\/junit\.xml$/mu);
  assert.match(analytics, /^ {10}disable_search: true$/mu);
  assert.match(analytics, /^ {10}flags: lyra-ui$/mu);
  assert.match(analytics, /^ {10}fail_ci_if_error: false$/mu);
  assert.match(analytics, /CODECOV_TOKEN: \$\{\{ secrets\.CODECOV_TOKEN \}\}/u);
  assert.doesNotMatch(analytics, /^ {10}(?:file|use_oidc):/mu, 'no obsolete singular file input or authentication change');
  assert.doesNotMatch(coverage, /report_type: test_results/u, 'LCOV stays a coverage report');
});

test('coverage merges only when the shards produced reports, and a skipped merge still fails the required check', () => {
  const workflow = read('.github/workflows/ci.yml');
  const merge = job(workflow, 'build_and_coverage_coverage');
  const condition = merge.match(/\n {4}if: >-\n((?: {6}.+\n)+)/u)[1].replace(/\s+/gu, ' ').trim().replace(/^\$\{\{ | \}\}$/gu, '');
  const shards = 'needs.build_and_coverage_coverage_shard.result';
  const runs = ({ cancelled = false, changes = 'success', runtime = 'true', shard = 'success' } = {}) => runInNewContext(
    condition.replaceAll(shards, 'shard').replaceAll('needs.changes.result', 'changes').replaceAll('needs.changes.outputs.runtime', 'runtime'),
    { cancelled: () => cancelled, changes, runtime, shard },
  );
  assert.equal(runs(), true);
  assert.equal(runs({ shard: 'failure' }), true, 'failed shards keep their diagnostics');
  for (const scope of [{ shard: 'skipped' }, { shard: 'cancelled' }, { cancelled: true }, { changes: 'failure', runtime: '' }, { runtime: 'false', shard: 'skipped' }]) {
    assert.equal(runs(scope), false, JSON.stringify(scope));
  }
  for (const step of merge.split(/\n(?= {6}- )/u).filter((text) => text.includes('actions/download-artifact@'))) {
    assert.match(step, /\n {8}if: \$\{\{ !cancelled\(\) \}\}\n/u, 'one missing report must not hide the others');
  }
  const aggregate = job(workflow, 'build-and-coverage');
  const script = aggregate.slice(aggregate.indexOf('run: |\n') + 7).replace(/^ {10}/gmu, '');
  for (const [runtime, accepted] of [['true', false], ['false', true]]) {
    const result = spawnSync('bash', ['-c', script.replace(/\$\{\{ needs\.(\w+)\.result \}\}/gu, (_, id) => id === 'build_and_coverage_coverage' ? 'skipped' : 'success')], {
      env: { PATH: process.env.PATH, CHANGES_RUNTIME: runtime }, encoding: 'utf8',
    });
    assert.equal(result.status === 0, accepted, result.stdout + result.stderr);
  }
});
