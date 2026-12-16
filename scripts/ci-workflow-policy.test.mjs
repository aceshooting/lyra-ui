import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import * as benchmarkCatalog from '../benchmarks/fixtures/catalog.mjs';
import { validateComparison, verifyMeasurement } from '../benchmarks/release-quick.mjs';

/** Hosted commands whose work scripts/ci.sh reaches through another command. */
const EQUIVALENT_LOCALLY = new Set([
  // ci.sh also runs the single-script-tag package's smoke test, which CI owns in another job.
  "pnpm --filter '!@aceshooting/lyra-ui' --filter '!@aceshooting/lyra-cdn' -r test",
  // Reports bundle sizes to a hosted service; it gates nothing.
  'pnpm --filter @aceshooting/lyra-ui codecov:bundle',
]);

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('local aggregate checks companion archive budgets before packed consumers', () => {
  const commands = read('scripts/ci.sh').split('\n').map(line => line.trim());
  const uiSize = commands.indexOf('pnpm --filter @aceshooting/lyra-ui check:package-size');
  const companionSizes = commands.indexOf('node scripts/check-companion-package-sizes.mjs');
  const packedConsumer = commands.indexOf('pnpm check:packed-consumer');
  assert.ok(uiSize >= 0 && packedConsumer >= 0, 'the aggregate retains package and consumer gates');
  assert.ok(companionSizes > uiSize && companionSizes < packedConsumer,
    'all companion archive ceilings must pass before packed-consumer qualification');
  assert.equal(commands.filter(line => line === 'node scripts/check-companion-package-sizes.mjs').length, 1);
});

for (const [includeUi, rejected] of [
  [false, ''],
  [false, '@aceshooting/lyra-map'],
  [true, ''],
  [true, 'estimate'],
  [true, '@aceshooting/lyra-ui'],
  [true, '@aceshooting/lyra-ide'],
]) {
  test(`archive size checks collect ${includeUi ? 'UI and companion' : 'companion'} evidence${rejected ? ` after ${rejected} fails` : ''}`, () => {
    const root = mkdtempSync(join(tmpdir(), 'lyra-companion-pack-options-'));
    const bin = join(root, 'bin');
    const calls = join(root, 'calls.jsonl');
    const ui = ['lyra-ui'];
    const companions = [
      ['lyra-flags', 'generate'], ['lyra-translations', 'assemble'], ['lyra-ide', 'sync'], ['lyra-map', 'build'],
      ['lyra-3d', 'build'], ['lyra-gen', 'build'], ['lyra-cdn', 'build'],
    ];
    try {
      mkdirSync(bin);
      mkdirSync(join(root, 'scripts'));
      mkdirSync(join(root, 'packages/lyra-ui/scripts'), { recursive: true });
      writeFileSync(join(root, 'scripts/check-companion-package-sizes.mjs'), read('scripts/check-companion-package-sizes.mjs'));
      for (const [name] of [ui, ...companions]) {
        const directory = join(root, 'packages', name);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: `@aceshooting/${name}`, version: '0.0.0', scripts: { prepack: 'strip' } }));
      }
      for (const file of ['packed-manifest.mjs', 'is-main-module.mjs']) {
        writeFileSync(join(root, 'packages/lyra-ui/scripts', file), read(`packages/lyra-ui/scripts/${file}`));
      }
      writeFileSync(join(bin, 'pnpm'), `#!${process.execPath}
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
appendFileSync(process.env.LYRA_COMPANION_TEST_LOG, JSON.stringify({ kind: args[0] === '--filter' ? 'prepare' : 'pack', args, cwd: process.cwd(), scripts: args[0] !== '--filter' && 'scripts' in JSON.parse(readFileSync('package.json', 'utf8')) }) + '\\n');
if (args[0] === '--filter') process.exit(0);
const metadata = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
const [command, option, destination, ...rest] = metadata.name === '@aceshooting/lyra-ui' ? args
  : args[0] === '--config.ignore-scripts=true' ? args.slice(1) : [];
if (command !== 'pack' || option !== '--pack-destination' || !destination || rest.length) process.exit(64);
const file = metadata.name.replace('@', '').replace('/', '-') + '-' + metadata.version + '.tgz';
writeFileSync(join(destination, file), 'fixture archive');
`, { mode: 0o755 });
      writeFileSync(join(root, 'packages/lyra-ui/scripts/check-package-size.mjs'), `import { appendFileSync, existsSync } from 'node:fs';
const args = process.argv.slice(2);
const name = args.includes('--package') ? args[args.indexOf('--package') + 1] : '@aceshooting/lyra-ui';
const archive = args.includes('--tarball') ? args[args.indexOf('--tarball') + 1] : undefined;
const kind = archive ? 'check' : 'estimate';
appendFileSync(process.env.LYRA_COMPANION_TEST_LOG, JSON.stringify({ kind, args, exists: !!archive && existsSync(archive) }) + '\\n');
process.exit((archive ? name : kind) === process.env.LYRA_COMPANION_TEST_REJECT ? 1 : 0);
`);
      const result = spawnSync(process.execPath, ['scripts/check-companion-package-sizes.mjs', ...(includeUi ? ['--include-ui'] : [])], {
        cwd: root,
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, LYRA_COMPANION_TEST_LOG: calls, LYRA_COMPANION_TEST_REJECT: rejected },
        encoding: 'utf8',
      });
      assert.equal(result.status, rejected ? 1 : 0, result.stderr);
      const events = readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line));
      const expected = [...(includeUi ? ['estimate', 'pack', 'check'] : []),
        ...companions.flatMap(() => ['prepare', 'pack', 'check'])];
      assert.deepEqual(events.map(event => event.kind), expected);
      if (includeUi) {
        const [estimate, pack, check] = events.splice(0, 3);
        assert.deepEqual(estimate.args, []);
        assert.deepEqual(pack.args.slice(0, 2), ['pack', '--pack-destination']);
        assert.equal(pack.cwd, join(root, 'packages', 'lyra-ui'));
        assert.deepEqual(check.args, ['--tarball', join(pack.args[2], 'aceshooting-lyra-ui-0.0.0.tgz')]);
        assert.equal(check.exists, true);
      }
      for (const [index, [name, prepare]] of companions.entries()) {
        const [preparation, pack, check] = events.slice(index * 3, index * 3 + 3);
        assert.deepEqual(preparation.args, ['--filter', `@aceshooting/${name}`, prepare]);
        assert.equal(preparation.cwd, root);
        assert.deepEqual(pack.args.slice(0, 3), ['--config.ignore-scripts=true', 'pack', '--pack-destination']);
        assert.equal(pack.cwd, join(root, 'packages', name));
        assert.equal(pack.scripts, false, `${name}: the archive carries the published manifest`);
        assert.ok(JSON.parse(readFileSync(join(root, 'packages', name, 'package.json'), 'utf8')).scripts, `${name}: the checkout manifest is restored`);
        assert.equal(check.exists, true, `${name}: gate consumes the produced archive`);
        assert.deepEqual(check.args, ['--package', `@aceshooting/${name}`, '--tarball',
          join(pack.args[3], `aceshooting-${name}-0.0.0.tgz`)]);
        assert.equal(existsSync(pack.args[3]), false, 'the orchestration cleans its temporary destination');
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('local aggregate builds package artifacts before workspace lint', () => {
  const commands = read('scripts/ci.sh').split('\n').map(line => line.trim());
  const build = commands.indexOf('pnpm build');
  const lint = commands.indexOf('pnpm lint');
  assert.ok(build >= 0 && lint >= 0, 'the aggregate retains build and lint gates');
  assert.ok(build < lint, 'workspace lint needs generated provenance and package exports on a clean checkout');
  assert.equal(commands.filter(line => line === 'pnpm build').length, 1, 'reuse the build for later test gates');
});

test('checks every prepared companion archive when two budgets fail and an archive is missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-prepared-companion-sizes-'));
  try {
    const destination = join(root, 'packed companions');
    mkdirSync(destination);
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'packages/lyra-ui/scripts'), { recursive: true });
    writeFileSync(join(root, 'scripts/check-companion-package-sizes.mjs'), read('scripts/check-companion-package-sizes.mjs'));
    const expected = ['flags', 'translations', 'ide', 'map', '3d', 'gen', 'cdn'];
    for (const name of expected.filter(name => name !== 'map')) {
      writeFileSync(join(destination, `aceshooting-lyra-${name}-0.0.0.tgz`), 'fixture archive');
    }
    writeFileSync(join(root, 'packages/lyra-ui/scripts/check-package-size.mjs'), `import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [option, name, tarballOption, archive, ...rest] = process.argv.slice(2);
assert.deepEqual([option, tarballOption, ...rest], ['--package', '--tarball']);
assert.equal(readFileSync(archive, 'utf8'), 'fixture archive');
console.log(name);
const findings = {
  '@aceshooting/lyra-translations': 'packedBytes 125 exceeds hard budget 100',
  '@aceshooting/lyra-ide': 'fileCount 208 exceeds hard budget 200',
};
if (findings[name]) {
  console.error(findings[name]);
  process.exitCode = 1;
}
`);
    const result = spawnSync(process.execPath, ['scripts/check-companion-package-sizes.mjs', '--packed-dir', 'packed companions'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(result.stdout.trim().split('\n'), expected.filter(name => name !== 'map').map(name => `@aceshooting/lyra-${name}`));
    assert.match(result.stderr, /packedBytes 125 exceeds hard budget 100[\s\S]*@aceshooting\/lyra-translations/u);
    assert.match(result.stderr, /fileCount 208 exceeds hard budget 200[\s\S]*@aceshooting\/lyra-ide/u);
    assert.match(result.stderr, /@aceshooting\/lyra-map: expected exactly one archive, found 0/u);
    assert.equal(readdirSync(destination).length, 6, 'check-only mode preserves the prepared tarballs');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Section of a top-level job body (up to the next sibling job).
function job(text, name) {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert(start >= 0, `job ${name} exists`);
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z][a-z0-9_-]*:\n/u);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

test('hosted companion packaging checks all prepared archives before recording and uploading checksums', () => {
  const steps = job(read('.github/workflows/ci.yml'), 'packed_consumer_companions');
  const command = 'node scripts/check-companion-package-sizes.mjs --packed-dir artifacts/packed-companions';
  assert.equal(steps.split('\n').filter(line => line.trim() === command).length, 1);
  const guards = ['git diff --exit-code', command, 'test "${#tarballs[@]}" -eq 8', 'sha256sum', 'name: packed-companion-tarballs'];
  let previous = steps.lastIndexOf(' pack --pack-destination ');
  for (const guard of guards) {
    const next = steps.indexOf(guard);
    assert.ok(next > previous, `${guard} follows the preceding check`);
    previous = next;
  }
  assert.doesNotMatch(steps, /continue-on-error|check-package-size\.mjs/u);
});

test('qualification and release Node setup never restores package-manager caches', () => {
  // Reviewed step counts; every other workflow is discovered, so a new one cannot escape the rule.
  const counts = new Map([
    ['ci.yml', 22],
    ['full-engine.yml', 2],
    ['test-all-browsers.yml', 2],
    ['quality-tools.yml', 4],
    ['release.yml', 2],
    ['release-verification.yml', 1],
    ['prepare-artifacts.yml', 1],
    ['release-quick-benchmark.yml', 1],
    ['publish.yml', 2],
    ['verify-delayed-publication.yml', 1],
    ['check-regressions.yml', 1],
    ['external-links.yml', 1],
    ['release-feed-freshness.yml', 1],
    ['upgrade-feed-canary.yml', 1],
    ['upstream-watch.yml', 1],
  ]);
  for (const name of readdirSync(new URL('../.github/workflows/', import.meta.url)).filter(file => /\.ya?ml$/u.test(file))) {
    const count = counts.get(name) ?? 0;
    const source = read(`.github/workflows/${name}`);
    const steps = source.split(/\n(?= {6}- )/u)
      .filter(step => /uses: actions\/setup-node@/u.test(step));
    assert.equal(steps.length, count, `${name}: inspect every Node setup step`);
    for (const step of steps) {
      assert.match(step, /uses: actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce\b/u);
      assert.match(step, /^ {10}package-manager-cache: false$/mu, `${name}: disable automatic caching`);
      assert.doesNotMatch(step, /^ {10}cache(?:-dependency-path)?:/mu, `${name}: explicit caching overrides automatic-cache disablement`);
      assert.doesNotMatch(step, /^ {8}continue-on-error:/mu, `${name}: Node setup must succeed`);
      assert.match(step, name === 'publish.yml'
        ? /^ {10}node-version: \$\{\{ needs\.verify\.outputs\.node_version \}\}$/mu
        : /^ {10}node-version-file: \.nvmrc$/mu);
    }
  }
});

test('release container trusts only its checkout for later Git commands', () => {
  const steps = job(read('.github/workflows/prepare-artifacts.yml'), 'prepare');
  const trust = steps.split(/\n(?= {6}- )/u).find(step => step.includes('name: Trust the release checkout in the container'));
  assert.ok(trust);
  assert.match(trust, /if: inputs\.mode == 'release'/u);
  assert.ok(steps.indexOf(trust) < steps.indexOf('name: Select immutable preparation source'));
  const script = trust.split('run: |\n')[1]?.replace(/^ {10}/gmu, '');
  assert.ok(script);
  const root = mkdtempSync(join(tmpdir(), 'lyra-release-git-ownership-'));
  try {
    const home = join(root, 'home');
    const checkout = join(root, 'checkout');
    const unrelated = join(root, 'unrelated');
    mkdirSync(home);
    const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GITHUB_WORKSPACE: checkout };
    for (const directory of [checkout, unrelated]) {
      const init = spawnSync('git', ['init', directory], { env, encoding: 'utf8' });
      assert.equal(init.status, 0, init.stderr);
    }
    const git = (directory) => spawnSync('git', ['-C', directory, 'rev-parse', '--show-toplevel'], { env, encoding: 'utf8' });
    const before = git(checkout);
    assert.notEqual(before.status, 0);
    assert.match(before.stderr, /dubious ownership/u);
    const setup = spawnSync('bash', ['-euc', script], { cwd: checkout, env, encoding: 'utf8' });
    assert.equal(setup.status, 0, setup.stderr);
    const after = git(checkout);
    assert.equal(after.status, 0, after.stderr);
    assert.equal(after.stdout.trim(), checkout);
    const other = git(unrelated);
    assert.notEqual(other.status, 0);
    assert.match(other.stderr, /dubious ownership/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('hosted release preparation checks prepared budgets before handing off generated source', () => {
  const steps = job(read('.github/workflows/prepare-artifacts.yml'), 'prepare');
  const image = steps.match(/^      image: \$\{\{ (.+) \}\}$/mu)?.[1];
  assert.ok(image);
  assert.equal(runInNewContext(image, { inputs: { mode: 'source' } }), '');
  assert.match(runInNewContext(image, { inputs: { mode: 'release' } }), /^mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble$/u);
  const runtimeHome = steps.match(/^      HOME: \$\{\{ (.+) \}\}$/mu)?.[1];
  assert.ok(runtimeHome);
  assert.equal(runInNewContext(runtimeHome, { inputs: { mode: 'source' } }), '/home/runner');
  assert.equal(runInNewContext(runtimeHome, { inputs: { mode: 'release' } }), '/root');
  assert.match(steps, /defaults:\n      run:\n        shell: bash/u);
  assert.match(steps, /- name: Ensure skill packaging tools are available\n        if: inputs\.mode == 'release'[\s\S]+for tool in python3 unzip/u);
  const prepare = steps.indexOf('run: |\n          set -euo pipefail\n          test "$(git rev-parse HEAD)" = "$GITHUB_SHA"');
  const version = steps.indexOf('pnpm release:prepare', prepare);
  const browsers = steps.indexOf('accessSync(browser.executablePath(), constants.X_OK)');
  const budgets = steps.indexOf('pnpm release:budgets 2>&1 | tee', version);
  const bundle = steps.indexOf('node scripts/prepare-artifacts.mjs bundle', budgets);
  assert.ok(browsers >= 0 && prepare > browsers && version > prepare && budgets > version && bundle > budgets);
  assert.match(steps, /- name: Verify provisioned browsers for release budgets\n        if: inputs\.mode == 'release'[\s\S]+\[chromium, firefox, webkit\]/u);
  assert.match(steps, /- name: Verify release budgets on prepared package versions\n        id: release_budgets\n        if: inputs\.mode == 'release'\n        run: \|\n          set -o pipefail\n          pnpm release:budgets/u);
  assert.match(steps, /steps\.release_budgets\.outcome == 'failure'[\s\S]+name: release-budget-measurements-/u);
  assert.doesNotMatch(steps, /continue-on-error|playwright install/u);
});

test('release browser preflight rejects launch failures even when executables are accessible', async () => {
  const steps = job(read('.github/workflows/prepare-artifacts.yml'), 'prepare');
  const preflight = steps.split(/\n(?= {6}- )/u).find(step => step.includes('name: Verify provisioned browsers for release budgets'));
  const script = preflight.match(/node --input-type=module <<'NODE'\n([\s\S]+?)\n          NODE/u)?.[1]
    .replace(/^ {10}/gmu, '').replace(/^import .+;\n/gmu, '');
  assert.ok(script);
  const engines = ['chromium', 'firefox', 'webkit'];
  for (const failedEngine of [null, ...engines]) {
    const calls = [];
    const context = { constants: { X_OK: 1 }, accessSync: path => calls.push(`access:${path}`) };
    for (const name of engines) {
      context[name] = {
        executablePath: () => name,
        launch: async () => {
          calls.push(`launch:${name}`);
          if (name === failedEngine) throw new Error(`launch refused: ${name}`);
          return { close: async () => calls.push(`close:${name}`) };
        },
      };
    }
    const result = runInNewContext(`(async () => { ${script} })()`, context);
    if (failedEngine) await assert.rejects(result, new RegExp(`launch refused: ${failedEngine}`, 'u'));
    else await result;
    const expected = [];
    for (const name of engines) {
      expected.push(`access:${name}`, `launch:${name}`);
      if (name === failedEngine) break;
      expected.push(`close:${name}`);
    }
    assert.deepEqual(calls, expected);
  }
});

test('hosted quick comparison uses immutable main inputs in one runner and retains its evidence', () => {
  const workflow = read('.github/workflows/release-quick-benchmark.yml');
  const compare = job(workflow, 'compare');
  assert.match(workflow, /workflow_dispatch:[\s\S]+baseline_version:[\s\S]+baseline_sha256:/u);
  assert.match(workflow, /permissions:\n  contents: read/u);
  assert.match(compare, /test "\$GITHUB_REF" = 'refs\/heads\/main'/u);
  assert.match(compare, /ref: \$\{\{ github\.sha \}\}[\s\S]+persist-credentials: false/u);
  assert.match(compare, /pnpm install --frozen-lockfile[\s\S]+ci-install-browser-deps\.sh chromium\n[^\n]+playwright install chromium\n[\s\S]+pnpm --filter @aceshooting\/lyra-ui build[\s\S]+run: node benchmarks\/release-quick\.mjs/u);
  assert.match(compare, /name: release-quick-\$\{\{ github\.sha \}\}-\$\{\{ github\.run_attempt \}\}[\s\S]+if-no-files-found: error/u);
  assert.doesNotMatch(compare, /continue-on-error/u);
});

test('hosted quick comparison distinguishes compatible timing observations from failed evidence', () => {
  const quick = benchmarkCatalog.SCENARIOS.filter(scenario => scenario.profiles.includes('quick'));
  const comparisons = Array.from({ length: quick.length * Object.keys(benchmarkCatalog.METRICS).length }, () => ({}));
  const output = {
    status: 'passed',
    compatibility: { overridden: false, mismatches: [] },
    thresholds: { relative: 0.15, absoluteMs: 1 },
    comparisons,
  };
  assert.equal(validateComparison(output, 0), 'passed');
  const regression = { ...output, status: 'regression' };
  assert.equal(validateComparison(regression, 1), 'regression');
  assert.throws(() => validateComparison(regression, 0));
  assert.throws(() => validateComparison({ ...regression, comparisons: [] }, 1));
  assert.throws(() => validateComparison({ ...regression, compatibility: { overridden: true, mismatches: ['environment'] } }, 1));
  assert.throws(() => validateComparison({ ...regression, thresholds: { relative: 0.20, absoluteMs: 1 } }, 1));
  for (const status of [2, 3, null]) assert.throws(() => validateComparison(regression, status));
});

test('hosted quick comparison requires the complete Chromium profile and exact source roles', () => {
  const commit = 'a'.repeat(40);
  const measurement = {
    status: 'passed',
    library: { publicCommit: commit, version: '31.2.0' },
    configuration: {
      browsers: ['chromium'],
      profile: 'quick',
      scenarioIds: benchmarkCatalog.SCENARIOS.filter(scenario => scenario.profiles.includes('quick')).map(scenario => scenario.id),
    },
  };
  verifyMeasurement(measurement, commit, '31.2.0');
  verifyMeasurement({ ...measurement, library: { ...measurement.library, publicCommit: null } }, null, '31.2.0');
  assert.throws(() => verifyMeasurement(measurement, null, '31.2.0'));
  assert.throws(() => verifyMeasurement(measurement, commit, '31.2.1'));
  assert.throws(() => verifyMeasurement({ ...measurement, status: 'incomplete' }, commit, '31.2.0'));
  assert.throws(() => verifyMeasurement({
    ...measurement, configuration: { ...measurement.configuration, scenarioIds: [] },
  }, commit, '31.2.0'));
});

test('real browser channels install independently of cache availability', () => {
  const ci = job(read('.github/workflows/ci.yml'), 'platform-contracts');
  const browsers = job(read('.github/workflows/test-all-browsers.yml'), 'test');
  const [ciInstall, channel] = [ci, browsers].map(source => {
    assert.doesNotMatch(source, /actions\/cache(?:\/[^@\s]+)?@|playwright-cache|cache-hit/u);
    assert.match(source, /pnpm install --frozen-lockfile/u);
    const install = source.split(/\n(?= {6}- )/u)
      .find(step => step.startsWith('      - name: Install real browser channel\n'));
    assert.ok(install);
    assert.match(install, /run: \.\/scripts\/ci-phase\.sh channel-binary \.\/scripts\/ci-install-browser\.sh "\$INSTALL_BROWSER"/u);
    return install;
  });
  const ciCondition = ciInstall.match(/^ {8}if: (.+)$/mu)?.[1];
  assert.ok(ciCondition);
  for (const container of ['', 'mcr.microsoft.com/playwright:v1.64.1-noble']) {
    assert.equal(runInNewContext(ciCondition, { matrix: { container } }), container === '');
  }
  assert.match(ciInstall, /INSTALL_BROWSER: \$\{\{ matrix\.install_browser \}\}/u);
  const condition = channel.match(/^ {8}if: (.+)$/mu)?.[1];
  assert.ok(condition);
  for (const browser of ['chromium', 'chrome', 'edge', 'firefox', 'safari']) {
    assert.equal(runInNewContext(condition, { matrix: { browser } }), ['chrome', 'edge'].includes(browser));
  }
  assert.match(channel, /INSTALL_BROWSER: \$\{\{ matrix\.browser == 'edge' && 'msedge' \|\| 'chrome' \}\}/u);
});

test('Chrome installation retries ordinary failures and preserves fatal exit statuses', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-ci-install-browser-'));
  const calls = join(root, 'calls');
  try {
    writeFileSync(join(root, 'timeout'), `#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == --signal=TERM && "$2" == --kill-after=10s && "$3" == 180s ]]
shift 3
exec "$@"
`, { mode: 0o755 });
    writeFileSync(join(root, 'pnpm'), `#!/usr/bin/env bash
set -euo pipefail
channel="\${!#}"
printf '%s\\n' "$*" >> "$INSTALL_TEST_CALLS"
case "$INSTALL_TEST_OUTCOME" in
  recover)
    if [[ "$(wc -l < "$INSTALL_TEST_CALLS")" -eq 2 ]]; then
      printf 'installed %s\\n' "$channel"
      exit 0
    fi
    echo 'browser installer download failure' >&2
    exit 1
    ;;
  fail)
    echo 'browser installer signature failure' >&2
    exit 42
    ;;
  signal) kill -TERM "$$" ;;
  timeout) exit 124 ;;
esac
`, { mode: 0o755 });
    writeFileSync(join(root, 'sleep'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });
    const install = fileURLToPath(new URL('ci-install-browser.sh', import.meta.url));
    const phase = fileURLToPath(new URL('ci-phase.sh', import.meta.url));
    for (const { outcome, channel, status, attempts, output } of [
      { outcome: 'recover', channel: 'chrome', status: 0, attempts: 2, output: 'browser installer download failure' },
      { outcome: 'fail', channel: 'chrome', status: 42, attempts: 3, output: 'browser installer signature failure' },
      { outcome: 'signal', channel: 'chrome', status: 143, attempts: 1 },
      { outcome: 'timeout', channel: 'chrome', status: 124, attempts: 1 },
    ]) {
      writeFileSync(calls, '');
      const result = spawnSync('bash', [phase, 'channel-binary', install, channel], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, INSTALL_TEST_CALLS: calls, INSTALL_TEST_OUTCOME: outcome },
        timeout: 5000,
      });
      assert.equal(result.status, status, `${outcome}\n${result.stdout}\n${result.stderr}`);
      assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'),
        Array(attempts).fill(`--filter @aceshooting/lyra-ui exec playwright install ${channel}`));
      assert.match(result.stdout, new RegExp(`phase-end.*channel-binary.*status=${status}`, 'u'));
      if (output) {
        const diagnostics = result.stderr.split('\n').filter(line => line === output);
        assert.equal(diagnostics.length, attempts - Number(status === 0));
      }
      if (status === 0) assert.ok(result.stdout.includes(`installed ${channel}`));
      else assert.match(result.stderr, /::error::/u);
      assert.equal((result.stderr.match(/::warning::/gu) ?? []).length, attempts - 1);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Edge installation requires a fresh signed stable package and cleans its isolated APT data', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-ci-edge-install-'));
  const calls = join(root, 'calls');
  try {
    writeFileSync(join(root, 'sudo'), `#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == -- ]]
shift
exec "$@"
`, { mode: 0o755 });
    writeFileSync(join(root, 'timeout'), `#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == --signal=TERM && "$2" == --kill-after=10s && "$3" == 180s ]]
shift 3
exec "$@"
`, { mode: 0o755 });
    writeFileSync(join(root, 'apt-get'), `#!${process.execPath}
const { appendFileSync, readFileSync, readdirSync } = require('node:fs');
const args = process.argv.slice(2);
const path = key => args.find(arg => arg.startsWith(key + '=')).slice(key.length + 1);
const source = readFileSync(path('Dir::Etc::sourcelist'), 'utf8').trim();
const key = readFileSync(source.match(/signed-by=([^,]+)/u)[1], 'utf8');
const command = args.includes('update') ? 'update' : 'install';
const lists = path('Dir::State::lists');
appendFileSync(process.env.INSTALL_TEST_CALLS, JSON.stringify({
  args, source, key, command, lists, entries: readdirSync(lists),
  extraSources: readdirSync(path('Dir::Etc::sourceparts')),
}) + '\\n');
if (process.env.INSTALL_TEST_OUTCOME === command) {
  console.error('APT could not verify ' + command);
  process.exit(100);
}
if (process.env.INSTALL_TEST_OUTCOME === 'timeout') process.exit(124);
if (process.env.INSTALL_TEST_OUTCOME === 'signal') process.kill(process.pid, 'SIGTERM');
`, { mode: 0o755 });
    writeFileSync(join(root, 'microsoft-edge-stable'), '#!/usr/bin/env bash\necho "Microsoft Edge 157.0.4341.60"\n', { mode: 0o755 });
    writeFileSync(join(root, 'pnpm'), '#!/usr/bin/env bash\necho "unexpected Playwright reinstall" >&2\nexit 99\n', { mode: 0o755 });
    const install = fileURLToPath(new URL('ci-install-browser.sh', import.meta.url));
    const phase = fileURLToPath(new URL('ci-phase.sh', import.meta.url));
    for (const [outcome, status, expectedCommands] of [
      ['success', 0, ['update', 'install']],
      ['update', 100, ['update']],
      ['install', 100, ['update', 'install']],
      ['timeout', 124, ['update']],
      ['signal', 143, ['update']],
    ]) {
      writeFileSync(calls, '');
      const result = spawnSync('bash', [phase, 'channel-binary', install, 'msedge'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, TMPDIR: root, INSTALL_TEST_CALLS: calls, INSTALL_TEST_OUTCOME: outcome },
        timeout: 5000,
      });
      assert.equal(result.status, status, `${outcome}\n${result.stdout}\n${result.stderr}`);
      const apt = readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line));
      assert.deepEqual(apt.map(({ command }) => command), expectedCommands);
      for (const { args, source, key, command, lists, entries, extraSources } of apt) {
        assert.match(source, /^deb \[arch=amd64 signed-by=[^,]+,BC528686B50D79E339D3721CEB3E94ADBE1229CF\] https:\/\/packages\.microsoft\.com\/repos\/edge stable main$/u);
        assert.equal(key, read('scripts/fixtures/microsoft-edge-release-signing.asc'));
        assert.deepEqual(extraSources, []);
        if (command === 'update') {
          assert.ok(args.includes('--error-on=any'));
          assert.deepEqual(entries, []);
        } else {
          assert.ok(args.includes('--reinstall'));
          assert.equal(args.at(-1), 'microsoft-edge-stable/stable');
        }
        assert.equal(existsSync(lists), false, 'temporary APT lists were removed');
      }
      assert.match(result.stdout, new RegExp(`phase-end.*channel-binary.*status=${status}`, 'u'));
      assert.equal(result.stdout.includes('Microsoft Edge'), status === 0, 'report the installed version only on success');
      if (outcome === 'update' || outcome === 'install') assert.ok(result.stderr.includes(`APT could not verify ${outcome}`));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the coverage shard step runs under the strict console gate', () => {
  const step = read('.github/workflows/ci.yml');
  const at = step.indexOf('name: Run coverage shard');
  assert(at >= 0);
  assert.match(step.slice(at, at + 400), /WTR_STRICT_CONSOLE: "1"/u);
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
  const local = read('scripts/ci.sh');
  const localAssemble = local.indexOf('pnpm --filter @aceshooting/lyra-translations assemble');
  assert.ok(localAssemble > local.indexOf('pnpm build') && localAssemble < local.indexOf('pnpm --filter @aceshooting/lyra-gen lint'), 'local checks assemble catalogs after the UI build');
  assert.match(local, /for gen_browser in chromium firefox webkit; do/u);
  for (const command of ['check:catalog', 'check:examples', 'check:bundles', 'test:browser', 'test:saved-dashboard', 'test:visual']) assert.ok(local.includes(`pnpm --filter @aceshooting/lyra-gen ${command}`));
});

test('companion coverage limits runner occupancy while retaining every complete coverage gate', () => {
  const workflow = read('.github/workflows/ci.yml');
  const producer = job(workflow, 'companion_coverage');
  assert.match(producer, /^ {6}max-parallel: 2$/mu);
  assert.match(producer, /^ {6}fail-fast: false$/mu);
  assert.match(producer, /^ {4}needs: build_and_coverage_build$/mu);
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

test('each of the eight coverage flags owns one complete package report and a scoped README badge', () => {
  const packages = ['lyra-ui', 'lyra-3d', 'lyra-map', 'lyra-docs', 'lyra-flags', 'lyra-ide', 'lyra-translations', 'lyra-cdn'];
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
  assert.deepEqual(['lyra-ui', ...matrix, 'lyra-docs'].sort(), [...packages].sort(), 'one coverage producer per flag');
  assert.match(workflow, /# release-qualification: matrix\n {2}companion_coverage:/u);
  assert.match(producer, /^ {4}needs: build_and_coverage_build$/mu);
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
  assert.match(local, /for coverage_package in lyra-3d lyra-map lyra-docs lyra-flags lyra-ide lyra-translations lyra-cdn; do/u);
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
  assert.equal(allUploads.length, 4, 'three coverage uploads and one separate JUnit upload');
  const uploads = allUploads.filter((step) => !/report_type: test_results/u.test(step));
  assert.equal(uploads.length, 3, 'UI, six-leg companion matrix and Chromium DOCX');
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
    { file: 'packages/lyra-docs/coverage/codecov.lcov', flag: 'lyra-docs' },
  ]);
  assert.match(uploads[0], /steps\.prepare_ui_coverage\.outcome == 'success'/u, 'a failed path preparation cannot upload a stale UI report');
  const platform = job(workflow, 'platform-contracts');
  const qualification = platform.slice(platform.indexOf('- name: Qualify the experimental DOCX editor'), platform.indexOf('- name: Upload DOCX coverage'));
  assert.match(qualification, /if \[ "\$DOCX_BROWSERS" = 'chromium' \]; then\n {12}pnpm --filter @aceshooting\/lyra-docs test:coverage\n {12}node scripts\/prepare-codecov-lcov\.mjs lyra-docs\n {10}else/u);
  const docxUpload = uploads.at(-1);
  assert.match(docxUpload, /^ {8}if: matrix\.install_browser == 'chromium' && matrix\.shard_index == 1$/mu);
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
    ['platform-contracts', ['lyra-map'], 'lyra-map test:browser', '        if: matrix.shard_index == 1\n'],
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
  assert.match(script, /lane logs kept for inspection: \$LOG_DIR/u);
  assert.match(script, /trap cleanup_logs EXIT/u);
});

test('quality-tools is release qualification: every job is required, dispatchable, complete by default and able to fail', () => {
  const workflow = read('.github/workflows/quality-tools.yml');
  assert.match(workflow, /^permissions:\n {2}contents: read\n/mu, 'read-only token');
  assert.doesNotMatch(workflow, /continue-on-error/u, 'a required job must be able to fail the run');
  assert.doesNotMatch(workflow, /not (?:a )?part of release qualification|outside release qualification/iu, 'the header must not claim the opposite of the manifest');
  // Another queued run replaces a pending one in the same concurrency group, which could cancel the
  // dispatch a release is waiting for; the other qualification workflows have no group either.
  assert.doesNotMatch(workflow, /^concurrency:/mu, 'no concurrency group can cancel a pending release-qualification dispatch');

  const jobIds = [...workflow.slice(workflow.indexOf('\njobs:\n')).matchAll(/^ {2}([a-z][a-z0-9_-]*):$/gmu)].map((match) => match[1]);
  assert.deepEqual(jobIds, ['flake-hunt', 'mutation', 'bundle-composition', 'ab-benchmark']);
  const names = [];
  for (const id of jobIds) {
    assert.match(workflow, new RegExp(`# release-qualification: required\\n {2}${id}:\\n`, 'u'), `${id} is required for a release`);
    assert.match(job(workflow, id), /\n {4}if: [^\n]*workflow_dispatch/u, `${id} can be started by hand`);
    names.push(job(workflow, id).match(/\n {4}name: (.+)\n/u)?.[1]);
  }
  const manifest = JSON.parse(read('.github/release-qualification.json')).workflows.qualityTools;
  assert.deepEqual(manifest, {
    name: 'Quality tools', path: '.github/workflows/quality-tools.yml', event: 'workflow_dispatch', headBranch: 'main',
    requiredJobs: [...names].sort(),
  });
  assert.equal(manifest.requiredJobs.length, 4, 'flake hunt, mutation, bundle composition and the A/B benchmark');

  // The release run is the complete one: the benchmark input defaults on (a run with it off has a skipped
  // job, which release-integrity rejects), and mutation always runs every mutant -- there is no input or
  // cache that could stand in for a run on this commit.
  assert.match(workflow, /ab_benchmark:\n(?: {8}[^\n]*\n)*? {8}default: true\n/u);
  assert.doesNotMatch(workflow, /mutation_full|stryker-incremental|actions\/cache@/u, 'no cached mutation result can stand in for a full run');
  assert.match(job(workflow, 'mutation'), /stryker run --force/u);
  assert.doesNotMatch(job(workflow, 'mutation'), /stryker run(?! --force)/u);

  // Real problems fail the job (the scripts own the rules; the workflow must not mute their exit status).
  for (const [id, script] of [['flake-hunt', 'scripts/flake-hunt.mjs'], ['bundle-composition', 'scripts/bundle-composition-report.mjs'], ['ab-benchmark', 'benchmarks/ab.mjs']]) {
    const body = job(workflow, id);
    const invocation = body.split('\n').find((line) => line.includes(script));
    assert.ok(invocation, `${id} runs ${script}`);
    // No `||`, pipe or `;` after the script: a swallowed exit status would turn the gate into a report.
    assert.doesNotMatch(invocation.slice(invocation.indexOf(script)), /\|\||\||;/u, `${id} keeps the exit status of ${script}`);
    assert.doesNotMatch(body, /--fail-on-failure|set \+e/u, `${id} keeps its exit status`);
  }
  assert.match(job(workflow, 'mutation'), /mutation-summary\.mjs/u, 'the mutation report is checked and summarized after the run');

  const crons = [...workflow.matchAll(/^ {4}- cron: '([^']+)'$/gmu)].map((match) => match[1]);
  assert.equal(crons.length, 2, 'one nightly and one weekly schedule');
  for (const cron of crons) {
    assert.ok(workflow.includes(`github.event.schedule == '${cron}'`), `a job runs on the schedule ${cron}`);
  }
  assert.doesNotMatch(job(workflow, 'ab-benchmark'), /github\.event\.schedule/u, 'the A/B benchmark never runs on a schedule');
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

test('the upgrade feed check runs only the reviewed workflow on main', () => {
  const steps = job(read('.github/workflows/release-feed-freshness.yml'), 'feed-matches-npm').split(/\n(?= {6}- )/u).slice(1);
  assert.match(steps[0], /name: Require main\n {8}run: test "\$GITHUB_REF" = 'refs\/heads\/main'/u);
});

test('mocha retries stay at their default in the test lanes; only the flake hunt turns them off', () => {
  for (const file of ['ci.yml', 'full-engine.yml', 'test-all-browsers.yml']) {
    assert.doesNotMatch(read(`.github/workflows/${file}`), /WTR_RETRIES/u, `${file} keeps the retry`);
  }
  assert.match(job(read('.github/workflows/quality-tools.yml'), 'flake-hunt'), /scripts\/flake-hunt\.mjs/u);
});

// The coverage badges deploy-docs.yml publishes beside the Storybook.
//
// The privileged deploy job checks nothing out, so waiting for Codecov and writing the badge files is inline shell and jq. The
// tests run the scripts the workflow really contains, under bash, against a scripted Codecov API and Pages site: a fake `curl`
// answers from a scenario while `sleep` and `date` drive a virtual clock, so the 15-minute bound costs milliseconds.

const DEPLOY_DOCS = '.github/workflows/deploy-docs.yml';
const WAIT_STEP = 'Wait for Codecov and read the coverage totals';
const WRITE_STEP = 'Write the coverage badges';
const HEAD_SHA = '0ac8355c5975ef41eeac3ca3514512dda410d104';
const CLOCK_START = 1_700_000_000;
const hasJq = spawnSync('jq', ['--version']).status === 0;
const needsJq = { skip: !hasJq && 'jq is not installed' };

test('upstream drift keeps one open issue per package across pin and release changes', needsJq, () => {
  const workflow = read('.github/workflows/upstream-watch.yml');
  const script = workflow.slice(workflow.indexOf('- name: Open or refresh the drift issues')).split('run: |\n')[1].replace(/^ {10}/gmu, '');
  const root = mkdtempSync(join(tmpdir(), 'lyra-upstream-watch-'));
  try {
    const issues = join(root, 'issues');
    mkdirSync(issues);
    writeFileSync(join(root, 'gh'), `#!/usr/bin/env bash
if [[ "$2" == list ]]; then
  if [[ " $* " == *' --jq '* ]]; then echo 'titles must reach jq as data, never as a program' >&2; exit 3; fi
  cat "$OPEN_ISSUES"; exit
fi
printf '%s\\n' "$*" >> "$CALLS"
`);
    chmodSync(join(root, 'gh'), 0o755);
    const run = (title, open) => {
      writeFileSync(join(issues, 'webawesome.title'), `${title}\n`);
      writeFileSync(join(issues, 'webawesome.md'), 'body');
      writeFileSync(join(root, 'open.json'), JSON.stringify(open));
      writeFileSync(join(root, 'calls'), '');
      const result = spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, ISSUE_DIR: issues, OPEN_ISSUES: join(root, 'open.json'), CALLS: join(root, 'calls') },
      });
      return { status: result.status, calls: readFileSync(join(root, 'calls'), 'utf8').trim(), stderr: result.stderr };
    };
    const body = `--body-file ${join(issues, 'webawesome.md')}`;
    const title = 'Upstream drift: @awesome.me/webawesome 3.2.0 → 3.4.0';
    const other = { number: 2, title: 'Upstream drift: @awesome.me/webawesome-pro 3.2.0 → 3.4.0' };
    assert.equal(run(title, [other]).calls, `issue create --title ${title} ${body}`);
    for (const previous of ['3.2.0 → 3.3.0', '3.1.0 → 3.2.0', '3.2.0 → 3.4.0']) {
      const open = [other, { number: 9, title: `Upstream drift: @awesome.me/webawesome ${previous}` }, { number: 7, title: `Upstream drift: @awesome.me/webawesome ${previous}` }];
      assert.equal(run(title, open).calls, `issue edit 7 --title ${title} ${body}`, previous);
    }
    const unusual = 'Upstream drift: @awesome.me/webawesome 3.2.0 → 3.4.0") | halt_error #';
    assert.equal(run(unusual, [other]).calls, `issue create --title ${unusual} ${body}`);
    assert.notEqual(run('Something else', []).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const deployFlags = () => job(read(DEPLOY_DOCS), 'build').match(/^ {6}BADGE_FLAGS: (.+)$/mu)?.[1].split(' ') ?? [];

// A step of the deploy build job: its text, its literal `run:` script and its `env:` values.
function stepText(workflow, name) {
  const matches = job(workflow, 'build').split(/\n(?= {6}- )/u).filter((step) => step.startsWith(`      - name: ${name}\n`));
  assert.equal(matches.length, 1, `${name} exists exactly once`);
  return matches[0];
}

function stepRun(step) {
  const lines = step.split('\n');
  const start = lines.indexOf('        run: |');
  assert.ok(start >= 0, 'the step has a literal run script');
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (line !== '' && !line.startsWith('          ')) break;
    body.push(line.slice(10));
  }
  return `${body.join('\n').replace(/\n+$/u, '')}\n`;
}

function stepEnv(step) {
  const lines = step.split('\n');
  const env = {};
  for (const line of lines.slice(lines.indexOf('        env:') + 1)) {
    const entry = /^ {10}([A-Z_]+): (.+)$/u.exec(line);
    if (!entry) break;
    env[entry[1]] = entry[2].replace(/^'(.*)'$/u, '$1');
  }
  return env;
}

// Runs as the `curl` of the scripts under test (serialized into the shim): answers from the scenario and records each request.
function fakeCurl() {
  const fs = process.getBuiltinModule('node:fs');
  const args = process.argv.slice(2);
  const url = args.at(-1);
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const scenario = JSON.parse(fs.readFileSync(process.env.BADGE_SCENARIO, 'utf8'));
  const at = Number(fs.readFileSync(process.env.BADGE_CLOCK, 'utf8'));
  fs.appendFileSync(process.env.BADGE_CALLS, `${JSON.stringify({ url, args: args.slice(0, -1), at })}\n`);
  const uploads = /^https:\/\/api\.codecov\.io\/api\/v2\/github\/aceshooting\/repos\/lyra-ui\/commits\/[0-9a-f]{40}\/uploads\/\?page_size=100$/u;
  const totals = /^https:\/\/api\.codecov\.io\/api\/v2\/github\/aceshooting\/repos\/lyra-ui\/totals\/\?sha=[0-9a-f]{40}&flag=([\w-]+)$/u.exec(url);
  const live = /^https:\/\/aceshooting\.github\.io\/lyra-ui\/badges\/coverage-([\w-]+)\.json$/u.exec(url);
  let reply = { status: 0 };
  if (uploads.test(url)) {
    const counter = `${process.env.BADGE_CALLS}.uploads`;
    const polled = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;
    fs.writeFileSync(counter, String(polled + 1));
    reply = scenario.uploads[Math.min(polled, scenario.uploads.length - 1)];
  } else if (totals) {
    reply = scenario.totals[totals[1]] ?? { status: 404, body: '' };
  } else if (live) {
    reply = scenario.live[live[1]] ?? { status: 404, body: '<html>Not Found</html>' };
  }
  if (reply.status === 0) {
    process.stderr.write('curl: (28) Operation timed out\n');
    if (args.includes('--write-out')) process.stdout.write('000');
    process.exit(28);
  }
  const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body);
  if (option('--output')) fs.writeFileSync(option('--output'), body);
  else process.stdout.write(body);
  if (args.includes('--write-out')) process.stdout.write(String(reply.status));
}

/**
 * Runs both badge steps in order, as the job does, in a scratch workspace that already holds a downloaded artifact.
 * `uploads` is the list of replies to successive polls of the commit's uploads (the last one repeats).
 */
function runBadgeSteps({ uploads, totals = {}, live = {}, sha = HEAD_SHA, waitEnv = {} }) {
  const workflow = read(DEPLOY_DOCS);
  const flags = deployFlags();
  const dir = mkdtempSync(join(tmpdir(), 'deploy-docs-badges-'));
  try {
    const paths = {
      bin: join(dir, 'bin'),
      runnerTemp: join(dir, 'runner-temp'),
      workspace: join(dir, 'workspace'),
      scenario: join(dir, 'scenario.json'),
      calls: join(dir, 'calls.jsonl'),
      sleeps: join(dir, 'sleeps.txt'),
      clock: join(dir, 'clock.txt'),
    };
    const badgeDirectory = join(paths.workspace, 'storybook-static', 'badges');
    mkdirSync(paths.bin);
    mkdirSync(paths.runnerTemp);
    mkdirSync(badgeDirectory, { recursive: true });
    writeFileSync(join(badgeDirectory, 'stale.txt'), 'left behind by the downloaded artifact');
    writeFileSync(paths.scenario, JSON.stringify({ uploads: Array.isArray(uploads) ? uploads : [uploads], totals, live }));
    writeFileSync(paths.calls, '');
    writeFileSync(paths.sleeps, '');
    writeFileSync(paths.clock, String(CLOCK_START));
    const shims = {
      curl: `#!${process.execPath}\n(${fakeCurl.toString()})();\n`,
      sleep: '#!/bin/sh\necho "$1" >> "$BADGE_SLEEPS"\necho $(( $(cat "$BADGE_CLOCK") + $1 )) > "$BADGE_CLOCK"\n',
      date: '#!/bin/sh\ncat "$BADGE_CLOCK"\n',
    };
    for (const [name, source] of Object.entries(shims)) {
      writeFileSync(join(paths.bin, name), source);
      chmodSync(join(paths.bin, name), 0o755);
    }
    const environment = {
      PATH: `${paths.bin}:${process.env.PATH}`,
      HOME: dir,
      GITHUB_REPOSITORY: 'aceshooting/lyra-ui',
      RUNNER_TEMP: paths.runnerTemp,
      BADGE_FLAGS: flags.join(' '),
      BADGE_SCENARIO: paths.scenario,
      BADGE_CALLS: paths.calls,
      BADGE_SLEEPS: paths.sleeps,
      BADGE_CLOCK: paths.clock,
    };
    const run = (name, extra) => {
      const step = stepText(workflow, name);
      const script = join(dir, `${name.replace(/\W+/gu, '-')}.sh`);
      writeFileSync(script, stepRun(step));
      const { status, stdout, stderr } = spawnSync('bash', [script], {
        cwd: paths.workspace,
        encoding: 'utf8',
        timeout: 120_000,
        env: { ...environment, ...stepEnv(step), ...extra },
      });
      return { status, stdout, stderr };
    };
    const wait = run(WAIT_STEP, { RUN_SHA: sha, ...waitEnv });
    const write = run(WRITE_STEP, {});
    const text = (file) => readFileSync(file, 'utf8');
    const badge = (flag) => join(badgeDirectory, `coverage-${flag}.json`);
    return {
      wait,
      write,
      raw: Object.fromEntries(flags.map((flag) => [flag, existsSync(badge(flag)) ? text(badge(flag)) : null])),
      published: readdirSync(badgeDirectory).sort(),
      calls: text(paths.calls).split('\n').filter(Boolean).map((line) => JSON.parse(line)),
      sleeps: text(paths.sleeps).split('\n').filter(Boolean).map(Number),
      elapsed: Number(text(paths.clock)) - CLOCK_START,
      tree: readdirSync(dir, { recursive: true }),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// What Codecov lists for a commit: a merged coverage upload per flag, the test-results upload that carries the lyra-ui flag but
// never merges, and the carried-forward placeholder that carries no flag.
const record = (flags, state = 'merged', extra = {}) => ({
  flags, state, state_name: state.toUpperCase(), storage_path: 'shelter/github/aceshooting::::lyra-ui/upload.txt', upload_type: 'uploaded', totals: null, ...extra,
});
const NOISE = [
  record(['lyra-ui'], 'processed', { state_name: 'UPLOADED', storage_path: 'test_results/v1/raw/github/upload.txt' }),
  record([], 'processed', { upload_type: 'carriedforward', storage_path: '' }),
];
const listing = (...records) => ({ status: 200, body: { count: records.length + NOISE.length, next: null, previous: null, results: [...records, ...NOISE] } });
const merged = (flags) => listing(...flags.map((flag) => record([flag])));
const totalsReply = (hits, lines) => ({ status: 200, body: { totals: { files: 3, lines, hits, misses: lines - hits, partials: 0, coverage: 0 }, files: [] } });
const priorReply = (message, color = 'blue') => ({ status: 200, body: { schemaVersion: 1, label: 'coverage', message, color } });
const shield = (message, color) => ({ schemaVersion: 1, label: 'CodeCov', message, color, namedLogo: 'codecov' });
const badgesOf = (run) => Object.fromEntries(Object.entries(run.raw).map(([flag, text]) => [flag, text === null ? null : JSON.parse(text)]));
const unknown = shield('unknown', 'lightgrey');

test('the docs deploy finds its artifact beyond the first API page and rejects stale or unavailable builds', needsJq, () => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-docs-head-'));
  try {
    const gh = join(dir, 'gh');
    writeFileSync(gh, `#!/bin/bash
set -euo pipefail
if [[ "$*" == *"commits/main"* ]]; then printf '%s\\n' "$MAIN_SHA"; exit; fi
paginate=false
slurp=false
query=''
formatted=false
while (( $# )); do
  case "$1" in
    --paginate) paginate=true ;;
    --slurp) slurp=true ;;
    --jq|-q|--template|-t) formatted=true; shift; query="$1" ;;
  esac
  shift
done
if [[ "$slurp" == true && "$formatted" == true ]]; then
  echo 'the --slurp option is not supported with --jq or --template' >&2
  exit 1
fi
if [[ "$paginate" == true && "$slurp" == true ]]; then
  cat "$ARTIFACT_PAGES"
else
  jq ".[0] | $query" "$ARTIFACT_PAGES"
fi
`);
    chmodSync(gh, 0o755);
    const pagesFile = join(dir, 'pages.json');
    const output = join(dir, 'output');
    const script = stepRun(stepText(read(DEPLOY_DOCS), 'Require the head of main and a Storybook build in that run'));
    const first = { artifacts: Array.from({ length: 30 }, (_, index) => ({ name: `coverage-${index}`, expired: false })) };
    for (const scenario of [
      { artifact: { name: 'storybook-static', expired: false }, main: HEAD_SHA, expected: true },
      { artifact: { name: 'storybook-static', expired: false }, main: '1'.repeat(40), expected: false },
      { artifact: { name: 'storybook-static', expired: true }, main: HEAD_SHA, expected: false },
      { artifact: { name: 'other', expired: false }, main: HEAD_SHA, expected: false },
    ]) {
      writeFileSync(pagesFile, JSON.stringify([first, { artifacts: [scenario.artifact] }]));
      writeFileSync(output, '');
      const result = spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: 'aceshooting/lyra-ui',
          RUN_ID: '123', RUN_SHA: HEAD_SHA, MAIN_SHA: scenario.main, ARTIFACT_PAGES: pagesFile, GITHUB_OUTPUT: output },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(output, 'utf8'), `current=${scenario.expected}\n`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the docs deploy publishes the coverage badges without loosening its privileged guards', () => {
  const workflow = read(DEPLOY_DOCS);
  const build = job(workflow, 'build');
  const order = ['uses: actions/download-artifact@', `name: ${WAIT_STEP}`, `name: ${WRITE_STEP}`, 'uses: actions/upload-pages-artifact@']
    .map((marker) => build.indexOf(marker));
  assert.ok(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1])), 'badges are written after the artifact download and before the Pages upload');

  // The job checks nothing out, so it cannot read codecov.yml: the two flag lists are kept equal here instead.
  const config = read('codecov.yml');
  const declared = [...config.slice(config.indexOf('\nflags:\n'), config.indexOf('\n# Separate product')).matchAll(/^ {2}([\w-]+):\n {4}paths:/gmu)].map(([, flag]) => flag);
  assert.deepEqual([...deployFlags()].sort(), [...declared].sort(), 'one badge per Codecov flag');

  // No new action, secret or checkout: the only `uses:` are the two pinned ones, and the guards at the top stay.
  assert.deepEqual([...build.matchAll(/^ {8}uses: (\S+)/gmu)].map(([, action]) => action.replace(/@[0-9a-f]{40}$/u, '@<sha>')),
    ['actions/download-artifact@<sha>', 'actions/upload-pages-artifact@<sha>']);
  assert.doesNotMatch(build, /secrets\.|actions\/checkout|persist-credentials/u);
  assert.match(build, /^ {4}permissions:\n {6}actions: read\n {6}contents: read\n/mu);

  const waiting = stepText(workflow, WAIT_STEP);
  const writing = stepText(workflow, WRITE_STEP);
  for (const step of [waiting, writing]) {
    assert.match(step, /^ {8}if: steps\.head\.outputs\.current == 'true'$/mu, 'only the head of main gets badges');
    assert.doesNotMatch(stepRun(step), /\$\{\{/u, 'event values reach the shell through env only');
  }
  assert.match(waiting, /^ {8}continue-on-error: true$/mu, 'Codecov stays informational: a failing or hanging step cannot fail the deploy');
  assert.doesNotMatch(writing, /continue-on-error/u, 'the step that writes the files is not allowed to fail silently');
  const env = stepEnv(waiting);
  assert.equal(env.RUN_SHA, '${{ github.event.workflow_run.head_sha }}');
  assert.deepEqual([env.WAIT_SECONDS, env.POLL_SECONDS, env.ABSENT_SECONDS], ['900', '30', '60'], 'waits at most 15 minutes, polling every 30 seconds');
  const timeout = Number(waiting.match(/^ {8}timeout-minutes: (\d+)$/mu)?.[1]);
  assert.ok(timeout * 60 > Number(env.WAIT_SECONDS) + deployFlags().length * 60, 'the step timeout covers the wait plus one full totals request per flag');

  const script = stepRun(waiting);
  assert.match(script, /^\[\[ "\$RUN_SHA" =~ \^\[0-9a-f\]\{40\}\$ \]\] \|\| \{ echo '::error::[^']+'; exit 1; \}$/mu, 'the SHA is exactly 40 lowercase hex characters');
  assert.ok(script.indexOf('[[ "$RUN_SHA" =~') < script.indexOf('curl'), 'the SHA is validated before any request');
  assert.equal([...script.matchAll(/curl /gu)].length, 1, 'one curl wrapper for every Codecov request');
  assert.match(script, /curl --silent --show-error --proto '=https' --max-time/u, 'Codecov is only requested over https');
  assert.match(script, /api\.codecov\.io\/api\/v2\/github\/\$\{GITHUB_REPOSITORY%%\/\*\}\/repos\/\$\{GITHUB_REPOSITORY#\*\/\}/u);

  // The JSON is built by jq from text that matched a strict pattern, with the bands below (the documented 99.74 target on top).
  const output = stepRun(writing);
  assert.match(output, /jq -nc --arg message "\$message" --arg color "\$color" '\{schemaVersion: 1, label: "CodeCov", message: \$message, color: \$color, namedLogo: "codecov"\}'/u);
  assert.match(output, /\[\[ "\$percent" =~ \^\(100\\\.00\|\[0-9\]\{1,2\}\\\.\[0-9\]\{2\}\)\$ \]\]/u);
  const bands = [...output.matchAll(/(?:if|elif) \(\( basis >= (\d+) \)\); then\n\s+color=(\w+)/gu)].map(([, floor, color]) => [Number(floor), color]);
  assert.deepEqual(bands, [[9974, 'brightgreen'], [9900, 'green'], [9800, 'yellowgreen'], [9500, 'yellow'], [9000, 'orange']]);
  assert.match(output, /else\n\s+color=red\n/u);
  for (const [floor, color] of bands) assert.ok(workflow.includes(`>= ${(floor / 100).toFixed(2)} ${color}`), `the workflow header documents the ${color} band`);
  assert.ok(read('docs/agents/ci-and-gates.md').replace(/\s+/gu, ' ').includes(
    'brightgreen from 99.74%, then green from 99, yellowgreen from 98, yellow from 95, orange from 90 and red below'), 'the contributor guide documents the same bands');
});

test('the badge steps publish each flag\'s Codecov figure truncated to two decimals, banded, as compact endpoint JSON', needsJq, () => {
  const figures = {
    'lyra-ui': [521842, 526131], // 99.1847: green
    'lyra-map': [1629, 1630], // 99.9386: 99.93 truncated, 99.94 if it were rounded
    'lyra-3d': [99740, 100000], // exactly 99.74: meets the target
    'lyra-ide': [99739, 100000], // 99.739: must not claim the 99.74 target
    'lyra-docs': [11202, 11223], // 99.8129
    'lyra-flags': [834, 834], // 100.00
    'lyra-translations': [9500, 10000], // 95.00: yellow
    'lyra-cdn': [215, 215], // 100.00
  };
  const flags = deployFlags();
  assert.deepEqual(Object.keys(figures).sort(), [...flags].sort());
  const run = runBadgeSteps({
    uploads: merged(flags),
    totals: Object.fromEntries(Object.entries(figures).map(([flag, [hits, lines]]) => [flag, totalsReply(hits, lines)])),
  });
  assert.deepEqual([run.wait.status, run.write.status], [0, 0], `${run.wait.stderr}${run.write.stderr}`);
  assert.deepEqual(badgesOf(run), {
    'lyra-ui': shield('99.18%', 'green'),
    'lyra-map': shield('99.93%', 'brightgreen'),
    'lyra-3d': shield('99.74%', 'brightgreen'),
    'lyra-ide': shield('99.73%', 'green'),
    'lyra-docs': shield('99.81%', 'brightgreen'),
    'lyra-flags': shield('100.00%', 'brightgreen'),
    'lyra-translations': shield('95.00%', 'yellow'),
    'lyra-cdn': shield('100.00%', 'brightgreen'),
  });
  assert.equal(run.raw['lyra-ui'], '{"schemaVersion":1,"label":"CodeCov","message":"99.18%","color":"green","namedLogo":"codecov"}\n');
  assert.deepEqual(run.published, flags.map((flag) => `coverage-${flag}.json`).sort(), 'exactly one file per flag, and nothing the artifact held under badges/');

  // Everything is already merged: no waiting, one poll, one totals request per flag, all over https and never through a redirect.
  assert.deepEqual([run.sleeps, run.elapsed], [[], 0]);
  const api = 'https://api.codecov.io/api/v2/github/aceshooting/repos/lyra-ui';
  assert.deepEqual(run.calls.map((call) => call.url), [
    `${api}/commits/${HEAD_SHA}/uploads/?page_size=100`,
    ...flags.map((flag) => `${api}/totals/?sha=${HEAD_SHA}&flag=${flag}`),
  ]);
  for (const call of run.calls) {
    assert.equal(call.args[call.args.indexOf('--proto') + 1], '=https');
    assert.ok(!call.args.includes('--location'));
  }
});

test('the badge step waits for a flag Codecov has not merged yet, then republishes the previous figure when it never is', needsJq, () => {
  const flags = deployFlags();
  const others = flags.filter((flag) => flag !== 'lyra-ui');
  const pending = listing(...others.map((flag) => record([flag])), record(['lyra-ui'], 'processed'));
  const ready = merged(flags);
  const figures = { 'lyra-ui': totalsReply(521842, 526131) };

  const arrives = runBadgeSteps({ uploads: [pending, pending, ready], totals: figures });
  assert.deepEqual([arrives.wait.status, arrives.write.status], [0, 0]);
  assert.deepEqual(arrives.sleeps, [30, 30], 'polls every 30 seconds');
  assert.deepEqual(arrives.calls.filter((call) => call.url.includes('/uploads/')).map((call) => call.at - CLOCK_START), [0, 30, 60]);
  assert.deepEqual(badgesOf(arrives)['lyra-ui'], shield('99.18%', 'green'));

  // Never merged: at the bound the previously deployed figure is republished, banded again (the old colour is not trusted).
  // A shorter bound keeps this fast; the outage test below runs the real 15 minutes.
  const stuck = runBadgeSteps({ uploads: [pending], totals: figures, live: { 'lyra-ui': priorReply('98.98%', 'blue') }, waitEnv: { WAIT_SECONDS: '120' } });
  assert.deepEqual([stuck.wait.status, stuck.write.status], [0, 0]);
  assert.deepEqual([stuck.sleeps, stuck.elapsed], [[30, 30, 30, 30], 120]);
  assert.match(stuck.wait.stdout, /::warning::Codecov had not merged the uploads for: lyra-ui\n/u);
  assert.equal(stuck.calls.filter((call) => call.url.includes('/totals/?')).some((call) => call.url.endsWith('flag=lyra-ui')), false, 'no totals are read for an unmerged flag');
  assert.deepEqual(badgesOf(stuck)['lyra-ui'], shield('98.98%', 'yellowgreen'));
  const prior = stuck.calls.find((call) => call.url.startsWith('https://aceshooting.github.io/'));
  assert.equal(prior.url, 'https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-ui.json');
  assert.ok(prior.args.includes('--location'), 'the github.io address redirects to the account domain');
});

test('a flag with no upload for the commit (a docs-only push) is not waited for beyond a minute', needsJq, () => {
  const flags = deployFlags();
  const withoutUi = merged(flags.filter((flag) => flag !== 'lyra-ui'));
  const totals = Object.fromEntries(flags.map((flag) => [flag, totalsReply(100, 100)]));
  const run = runBadgeSteps({ uploads: [withoutUi], totals, live: { 'lyra-ui': priorReply('99.18%') } });
  assert.deepEqual([run.wait.status, run.write.status], [0, 0]);
  assert.deepEqual([run.sleeps, run.elapsed], [[30, 30], 60]);
  const badges = badgesOf(run);
  assert.deepEqual(badges['lyra-ui'], shield('99.18%', 'green'), 'the figure of the last commit that had coverage stays');
  assert.deepEqual(badges['lyra-map'], shield('100.00%', 'brightgreen'));
  assert.equal(run.calls.some((call) => call.url.endsWith('flag=lyra-ui')), false, 'the empty answer Codecov gives for an absent flag is never read');
  assert.match(run.write.stdout, /::warning::Codecov gave no figure for lyra-ui; publishing 99.18% from the previous deploy\./u);

  // Codecov has not heard of the commit at all (HTTP 404): every flag is absent, the same minute applies.
  const unheard = runBadgeSteps({ uploads: [{ status: 404, body: { detail: 'The commit is not in our records.' } }], live: { 'lyra-ide': priorReply('100.00%') } });
  assert.deepEqual([unheard.wait.status, unheard.write.status, unheard.elapsed], [0, 0, 60]);
  assert.deepEqual(badgesOf(unheard)['lyra-ide'], shield('100.00%', 'brightgreen'));
  assert.deepEqual(badgesOf(unheard)['lyra-ui'], unknown);
});

test('a Codecov outage never fails the deploy: previous figures stay, "unknown" on grey when there are none', needsJq, () => {
  const live = { 'lyra-ui': priorReply('99.18%'), 'lyra-3d': priorReply('100.00%') };
  const expected = (run) => {
    assert.deepEqual([run.wait.status, run.write.status], [0, 0], `${run.wait.stderr}${run.write.stderr}`);
    assert.deepEqual(badgesOf(run), {
      'lyra-ui': shield('99.18%', 'green'),
      'lyra-map': unknown,
      'lyra-3d': shield('100.00%', 'brightgreen'),
      'lyra-docs': unknown,
      'lyra-flags': unknown,
      'lyra-ide': unknown,
      'lyra-translations': unknown,
      'lyra-cdn': unknown,
    });
  };
  const down = runBadgeSteps({ uploads: [{ status: 503, body: 'Service Unavailable' }], live });
  expected(down);
  assert.equal(down.elapsed, 900, 'an unreachable API is retried until the 15-minute bound');
  assert.equal(down.calls.filter((call) => call.url.includes('/totals/?')).length, 0);
  // The same end state when the transfer itself fails or the answer is not the API's JSON (faster: shorter bound).
  for (const uploads of [{ status: 0 }, { status: 200, body: '<html>maintenance</html>' }, { status: 200, body: '{"results":' }]) {
    expected(runBadgeSteps({ uploads: [uploads], live, waitEnv: { WAIT_SECONDS: '60' } }));
  }
});

test('totals that cannot be a percentage are never published as one', needsJq, () => {
  const flags = deployFlags();
  const run = runBadgeSteps({
    uploads: merged(flags),
    totals: {
      'lyra-ui': totalsReply(0, 0), // what Codecov answers for a flag without data: zero lines
      'lyra-map': totalsReply(1631, 1630), // more hits than lines
      'lyra-3d': { status: 200, body: { totals: { hits: '5044', lines: '5050' } } }, // strings
      'lyra-docs': { status: 500, body: 'Internal Server Error' },
      'lyra-flags': { status: 200, body: '<html>maintenance</html>' },
      'lyra-ide': { status: 200, body: { totals: { hits: 89.5, lines: 89 } } }, // not whole numbers
      'lyra-translations': totalsReply(133, 133),
    },
    live: { 'lyra-ui': priorReply('99.18%'), 'lyra-map': priorReply('99.93%') },
  });
  assert.deepEqual([run.wait.status, run.write.status], [0, 0], `${run.wait.stderr}${run.write.stderr}`);
  assert.deepEqual(badgesOf(run), {
    'lyra-ui': shield('99.18%', 'green'),
    'lyra-map': shield('99.93%', 'brightgreen'),
    'lyra-3d': unknown,
    'lyra-docs': unknown,
    'lyra-flags': unknown,
    'lyra-ide': unknown,
    'lyra-translations': shield('100.00%', 'brightgreen'),
    'lyra-cdn': unknown,
  });
  assert.match(run.wait.stdout, /::warning::Codecov returned no usable totals for lyra-ui \(HTTP 200\)\./u);
  assert.match(run.wait.stdout, /::warning::Codecov returned no usable totals for lyra-docs \(HTTP 500\)\./u);
  assert.doesNotMatch(Object.values(run.raw).join(''), /NaN|Infinity|null|"0(?:\.00)?%"/u, 'no figure was invented from empty or malformed totals');
});

test('a previously deployed figure is untrusted input: only a bare percentage survives, and nothing is evaluated', needsJq, () => {
  const marker = 'PWNED';
  const live = {
    'lyra-ui': priorReply(`a[$(touch ${marker})]%`), // would run in a bash arithmetic context
    'lyra-map': priorReply('100.01%'),
    'lyra-3d': priorReply('99.18% <img src=x>'),
    'lyra-docs': priorReply('-1.00%'),
    'lyra-flags': priorReply('99.1%'),
    'lyra-ide': { status: 200, body: { schemaVersion: 1, label: 'coverage', message: { nested: true }, color: `$(touch ${marker})` } },
    'lyra-translations': priorReply('100.00%', `$(touch ${marker})`),
  };
  const run = runBadgeSteps({ uploads: [{ status: 404, body: {} }], live, waitEnv: { WAIT_SECONDS: '60' } });
  assert.deepEqual([run.wait.status, run.write.status], [0, 0], `${run.wait.stderr}${run.write.stderr}`);
  assert.deepEqual(badgesOf(run), {
    'lyra-ui': unknown,
    'lyra-map': unknown,
    'lyra-3d': unknown,
    'lyra-docs': unknown,
    'lyra-flags': unknown,
    'lyra-ide': unknown,
    'lyra-translations': shield('100.00%', 'brightgreen'),
    'lyra-cdn': unknown,
  });
  assert.equal(run.tree.some((entry) => entry.endsWith(marker)), false, 'nothing from the answer was executed');
});

test('a head SHA that is not exactly 40 lowercase hex characters stops the Codecov step before any request, and the badges are still written', needsJq, () => {
  for (const sha of [HEAD_SHA.toUpperCase(), HEAD_SHA.slice(1), `${HEAD_SHA}0`, `${HEAD_SHA}\n`, `$(touch PWNED)${HEAD_SHA.slice(14)}`, '']) {
    const run = runBadgeSteps({ uploads: [merged(deployFlags())], sha, live: { 'lyra-ui': priorReply('99.18%') } });
    assert.equal(run.wait.status, 1, JSON.stringify(sha));
    assert.match(run.wait.stdout, /^::error::The CI run head SHA is not 40 lowercase hex characters\.$/mu);
    assert.deepEqual(run.calls.filter((call) => call.url.startsWith('https://api.codecov.io/')), [], 'no request is built from an unvalidated SHA');
    assert.equal(run.write.status, 0);
    assert.deepEqual(badgesOf(run)['lyra-ui'], shield('99.18%', 'green'));
    assert.deepEqual(badgesOf(run)['lyra-map'], unknown);
    assert.equal(run.tree.some((entry) => entry.endsWith('PWNED')), false);
  }
});
