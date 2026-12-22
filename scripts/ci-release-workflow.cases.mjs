import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import * as benchmarkCatalog from '../benchmarks/fixtures/catalog.mjs';
import { validateComparison, verifyMeasurement } from '../benchmarks/release-quick.mjs';
import { read, job, needsJq } from './ci-workflow-policy-fixtures.mjs';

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
      ['lyra-3d', 'build'], ['lyra-docs', 'build'], ['lyra-gen', 'build'], ['lyra-live', 'build'], ['lyra-cdn', 'build'],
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

test('checks every prepared companion archive when two budgets fail and an archive is missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-prepared-companion-sizes-'));
  try {
    const destination = join(root, 'packed companions');
    mkdirSync(destination);
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'packages/lyra-ui/scripts'), { recursive: true });
    writeFileSync(join(root, 'scripts/check-companion-package-sizes.mjs'), read('scripts/check-companion-package-sizes.mjs'));
    const expected = ['flags', 'translations', 'ide', 'map', '3d', 'docs', 'gen', 'live', 'cdn'];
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
    assert.equal(readdirSync(destination).length, 8, 'check-only mode preserves the prepared tarballs');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fails closed in --packed-dir mode when an unaccounted companion archive is present', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-unaccounted-companion-'));
  try {
    const destination = join(root, 'packed');
    mkdirSync(destination);
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'packages/lyra-ui/scripts'), { recursive: true });
    writeFileSync(join(root, 'scripts/check-companion-package-sizes.mjs'), read('scripts/check-companion-package-sizes.mjs'));
    for (const name of ['flags', 'translations', 'ide', 'map', '3d', 'docs', 'gen', 'live', 'cdn', 'unbudgeted']) {
      writeFileSync(join(destination, `aceshooting-lyra-${name}-0.0.0.tgz`), 'fixture archive');
    }
    writeFileSync(join(root, 'packages/lyra-ui/scripts/check-package-size.mjs'), 'process.exit(0);\n');
    const result = spawnSync(process.execPath, ['scripts/check-companion-package-sizes.mjs', '--packed-dir', 'packed'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unaccounted companion archive\(s\).*aceshooting-lyra-unbudgeted-0\.0\.0\.tgz/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('hosted companion packaging checks all prepared archives before recording and uploading checksums', () => {
  const steps = job(read('.github/workflows/ci.yml'), 'packed_consumer_companions');
  const command = 'node scripts/check-companion-package-sizes.mjs --packed-dir artifacts/packed-companions';
  assert.equal(steps.split('\n').filter(line => line.trim() === command).length, 1);
  const guards = ['git diff --exit-code', command, 'test "${#tarballs[@]}" -eq 9', 'sha256sum', 'name: packed-companion-tarballs'];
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
    ['ci.yml', 23],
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

test('the upgrade feed check runs only the reviewed workflow on main', () => {
  const steps = job(read('.github/workflows/release-feed-freshness.yml'), 'feed-matches-npm').split(/\n(?= {6}- )/u).slice(1);
  assert.match(steps[0], /name: Require main\n {8}run: test "\$GITHUB_REF" = 'refs\/heads\/main'/u);
});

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
