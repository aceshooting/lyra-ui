// Runs the local browser sweep scripts against stub commands.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const { packageManager } = JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8'));

/** A checkout with the sweep scripts and a stub pnpm that runs `body` for every real command. */
function sweepFixture(t, body, { pages = 31 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-sweep-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of ['scripts/lib', 'bin', 'logs', 'packages/lyra-ui/scripts']) mkdirSync(join(root, directory), { recursive: true });
  for (const script of ['test.sh', 'test_all_browsers.sh', 'lib/lane-runner.sh']) copyFileSync(join(repositoryRoot, 'scripts', script), join(root, 'scripts', script));
  writeFileSync(join(root, 'packages/lyra-ui/scripts/local-parallelism.mjs'), `console.log(${pages});\n`);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ packageManager }));
  writeFileSync(join(root, 'bin/pnpm'), `#!/usr/bin/env bash
if [[ "$*" == --version ]]; then echo '${packageManager.replace(/^pnpm@/u, '')}'; exit; fi
printf '%s\\n' "$*" >> '${join(root, 'calls')}'
${body}
`, { mode: 0o755 });
  // Keep the visual-lane font preflight independent of host font packages.
  writeFileSync(join(root, 'bin/fc-match'), `#!/usr/bin/env bash
echo 'DejaVuSans.ttf: "DejaVu Sans" "Book"'
`, { mode: 0o755 });
  // Sizing and skip switches a contributor may have exported must not reshape the fixture's lanes.
  const inherited = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:TEST_SH_|TEST_ALL_BROWSERS_|WTR_LANE_)/u.test(name)));
  const env = {
    ...inherited, PATH: `${join(root, 'bin')}:${dirname(process.execPath)}:${process.env.PATH}`, TMPDIR: join(root, 'logs'),
    TEST_SH_SKIP_INSTALL: '1', TEST_ALL_BROWSERS_SKIP_INSTALL: '1',
  };
  return {
    root, env,
    run(script, args = [], extra = {}) {
      const result = spawnSync('bash', [join(root, 'scripts', script), ...args], { encoding: 'utf8', timeout: 30_000, env: { ...env, ...extra } });
      assert.ifError(result.error);
      return { status: result.status, output: `${result.stdout}${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, ''), calls: readFileSync(join(root, 'calls'), 'utf8') };
    },
  };
}

// Ten pages leave three coverage workers for ten shards, so some finish while others still queue.
const SHARD_DELAY = `if [[ "$*" == *'--shard '* ]]; then sleep "0.$(( \${*: -1} % 3 + 1 ))"; fi`;

test('coverage shards that finish while others still queue keep their own results', (t) => {
  const passing = sweepFixture(t, SHARD_DELAY, { pages: 10 }).run('test.sh');
  assert.equal(passing.status, 0, passing.output);
  assert.match(passing.output, /3 concurrent coverage shard\(s\)/u);
  assert.match(passing.calls, /test:coverage --merge\n[\s\S]*check:coverage-floors/u);

  for (const shard of [1, 5, 10]) {
    const failing = sweepFixture(t, `${SHARD_DELAY}\nif [[ "$*" == *'test:coverage --shard ${shard}' ]]; then exit 9; fi`, { pages: 10 }).run('test.sh');
    assert.equal(failing.status, 1, `shard ${shard}`);
    assert.match(failing.output, /FAIL\s+chromium/u);
    assert.match(failing.calls, /test:coverage --merge/u, 'the remaining reports are still merged');
    assert.doesNotMatch(failing.calls, /check:coverage-floors/u);
  }
});

test('a serial lane that fails with any exit status prints its log', (t) => {
  for (const [script, pattern, lane] of [
    ['test.sh', 'test:full-engine-shard', 'firefox'],
    ['test_all_browsers.sh', 'test:full-engine-shard', 'chromium'],
  ]) {
    for (const status of [1, 17, 127]) {
      const { status: exit, output } = sweepFixture(t, `if [[ "$*" == *'${pattern}'* ]]; then echo 'lane diagnostic'; exit ${status}; fi`).run(script, ['--serial']);
      assert.equal(exit, 1, output);
      const details = output.slice(output.indexOf('== summary =='));
      assert.match(details, new RegExp(`(?:tail of|failure details from) ${lane} log`, 'u'), `${script} exit ${status}`);
      assert.match(details, /lane diagnostic/u);
    }
  }
});

test('a failed shard lane names the log file that exists', (t) => {
  const { status, output } = sweepFixture(t, `if [[ "$*" == *test:full-engine-shard* && "$WTR_SHARD_INDEX" == 2 ]]; then exit 1; fi`, { pages: 64 })
    .run('test.sh', [], { TEST_SH_ENGINE_SHARDS: '2' });
  assert.equal(status, 1);
  const logs = [...output.matchAll(/FAIL\s+(\S+)\s+\(log: ([^)]+)\)/gu)];
  assert.deepEqual(logs.map((match) => match[1]), ['firefox:2', 'webkit:2']);
  for (const [, , log] of logs) assert.ok(existsSync(log), log);
  for (const [, log] of output.matchAll(/-- tail of \S+ log \(([^)]+)\) --/gu)) assert.ok(existsSync(log), log);
});

test('concurrent engine shards never share a port', (t) => {
  for (const [shards, pages] of [[2, 64], [41, 255]]) {
    const { root, run } = sweepFixture(t, `if [[ "$*" == *test:full-engine-shard* ]]; then echo "$WTR_PORT" >> "$(dirname "$0")/../ports"; fi`, { pages });
    const { status, output } = run('test.sh', [], { TEST_SH_ENGINE_SHARDS: String(shards) });
    assert.equal(status, 0, output);
    const ports = readFileSync(join(root, 'ports'), 'utf8').trim().split('\n');
    assert.equal(ports.length, shards * 2);
    assert.equal(new Set(ports).size, ports.length, `${shards} shards`);
  }
});

test('the workspace lane never rebuilds a package that the other lanes read', (t) => {
  const builders = readdirSync(join(repositoryRoot, 'packages')).flatMap((directory) => {
    const manifest = join(repositoryRoot, 'packages', directory, 'package.json');
    if (!existsSync(manifest)) return [];
    const { name, scripts } = JSON.parse(readFileSync(manifest, 'utf8'));
    if (name === '@aceshooting/lyra-ui' || !/pnpm build|scripts\/build\.mjs/u.test(scripts?.test ?? '')) return [];
    assert.doesNotMatch(scripts['test:built'] ?? 'pnpm build', /pnpm build|scripts\/build\.mjs/u, name);
    return [name];
  });
  assert.ok(builders.length > 0);
  const calls = sweepFixture(t, '').run('test.sh').calls.split('\n');
  const plain = calls.find((call) => call.endsWith(' -r test'));
  const built = calls.find((call) => call.endsWith(' -r run test:built'));
  assert.deepEqual(built.match(/@aceshooting\/[\w-]+/gu).sort(), [...builders].sort());
  for (const name of ['@aceshooting/lyra-ui', ...builders]) assert.ok(plain.includes(`--filter !${name}`), name);
});

for (const script of ['test.sh', 'test_all_browsers.sh']) {
  for (const serial of [false, true]) {
    test(`${script} ${serial ? '--serial ' : ''}stops every lane process when only the script is signalled`, async (t) => {
      // The stub ignores TERM itself, and its child outlives it unless the whole group is stopped.
      const fixture = sweepFixture(t, `if [[ "$*" == *test:* || "$*" == *check:component-quality* ]]; then
  trap '' TERM
  sleep 300 & echo "$!" >> "$(dirname "$0")/../children"
  echo "$$" >> "$(dirname "$0")/../children"
  while true; do sleep 1; done
fi`);
      const child = spawn('bash', [join(fixture.root, 'scripts', script), ...(serial ? ['--serial'] : [])], { env: fixture.env, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', (chunk) => { output += chunk; });
      child.stderr.on('data', (chunk) => { output += chunk; });
      const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
      const children = join(fixture.root, 'children');
      const lanes = serial ? 1 : script === 'test.sh' ? 4 : 5;
      const read = () => existsSync(children) ? readFileSync(children, 'utf8').trim().split('\n').map(Number) : [];
      const alive = () => read().filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
      try {
        const deadline = Date.now() + 10_000;
        while (read().length < lanes * 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
        assert.ok(read().length >= lanes * 2, output);
        child.kill('SIGTERM');
        const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
        const code = await exited;
        clearTimeout(timer);
        assert.equal(code, 143, output);
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.deepEqual(alive(), [], 'no lane process outlives the sweep');
      } finally {
        for (const pid of alive()) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
      }
    });
  }
}
