import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Session } from 'node:inspector/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import istanbulCoverage from 'istanbul-lib-coverage';

const { createCoverageMap } = istanbulCoverage;

// Resolve the converter through its consumer so this exercises the runner's actual dependency.
const require = createRequire(import.meta.url);
const runnerRequire = createRequire(require.resolve('@web/test-runner-playwright'));
const { v8ToIstanbul } = runnerRequire('@web/test-runner-coverage-v8');
const { getTestCoverage } = runnerRequire(join(dirname(runnerRequire.resolve('@web/test-runner-core')), 'coverage/getTestCoverage.js'));
const nativeConverter = createRequire(runnerRequire.resolve('@web/test-runner-coverage-v8'))('v8-to-istanbul');
const { transform } = createRequire(require.resolve('@web/dev-server-esbuild'))('esbuild');

test('source-mapped module execution survives generated helpers without covering idle callbacks', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-mapped-coverage-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const original = [
    'function decorate(_target: unknown) {}',
    '@decorate',
    'class Example {',
    '  fallback(value?: string) { return value ?? "unused fallback"; }',
    '  untouched() { return "never called"; }',
    '}',
    'globalThis.result = globalThis.optional?.("ready");',
    'globalThis.instance = new Example();',
    'globalThis.callback = () => "unused callback";',
    'if (globalThis.invoke) globalThis.instance.fallback("authored");',
    '',
  ].join('\n');
  const filename = join(directory, 'mapped-root.ts');
  await writeFile(filename, original);
  const { code } = await transform(original, {
    loader: 'ts', target: 'es2022', sourcefile: filename, sourcemap: 'inline',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
  });
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/javascript');
    response.end(code);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/mapped-root.ts`;
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const entries = [];
  for (const active of [false, true]) {
    const context = { optional: active ? value => value : undefined, invoke: !active };
    runInNewContext(code, context, { filename: url });
    const snapshot = await session.post('Profiler.takePreciseCoverage');
    entries.push(...snapshot.result.filter(entry => entry.url === url));
    assert.equal(context.result, active ? 'ready' : undefined);
  }
  await session.post('Profiler.stopPreciseCoverage');
  assert.equal(entries.length, 2);
  const before = structuredClone(entries);
  const config = { rootDir: directory, protocol: 'http:', hostname: '127.0.0.1', port,
    coverageConfig: { include: ['**/*.ts'], exclude: ['**/ignored/**'] } };
  for (const ordered of [entries, [...entries].reverse()]) {
    const coverage = createCoverageMap(await v8ToIstanbul(config, [], ordered)).fileCoverageFor(filename);
    const moduleCall = Object.entries(coverage.branchMap).filter(([, branch]) => branch.loc.start.line === 7);
    assert.equal(moduleCall.length, 1, 'the native optional-call range is retained');
    assert.deepEqual(coverage.b[moduleCall[0][0]], [1], 'the optional call executed in exactly one context');
    const fallback = Object.entries(coverage.fnMap).find(([, fn]) => fn.name === 'fallback');
    assert.equal(coverage.f[fallback[0]], 1);
    const callbackBranches = Object.entries(coverage.branchMap).filter(([, branch]) => branch.loc.start.line === 4);
    assert.deepEqual(callbackBranches.map(([id]) => coverage.b[id][0]).sort(), [0, 1],
      'the idle context cannot credit the untaken method fallback');
    for (const name of ['untouched', 'globalThis.callback']) {
      const fn = Object.entries(coverage.fnMap).find(([, fn]) => fn.name === name);
      assert.equal(coverage.f[fn[0]], 0, `${name} remains uncalled`);
    }
    assert.deepEqual(Object.keys(coverage.getLineCoverage()), Array.from({ length: 10 }, (_, index) => String(index + 1)),
      'the original source inventory is unchanged');
  }
  assert.deepEqual(entries, before, 'mapping must not mutate native evidence');
});

test('source mapping does not invent module counters when only a previously loaded callback executes', async (t) => {
  const filename = '/fixture/already-loaded.ts';
  const url = `file://${filename}`;
  const original = [
    'globalThis.topLevel = "loaded before capture";',
    'globalThis.callback = (value?: string) => {',
    '  return value ?? "untaken";',
    '};',
    '',
  ].join('\n');
  const { code } = await transform(original, { loader: 'ts', target: 'es2022', sourcefile: filename, sourcemap: 'inline' });
  const context = {};
  runInNewContext(code, context, { filename: url });
  assert.equal(context.topLevel, 'loaded before capture');
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  assert.equal(context.callback('authored'), 'authored');
  const snapshot = await session.post('Profiler.takePreciseCoverage');
  await session.post('Profiler.stopPreciseCoverage');
  const entry = snapshot.result.find(script => script.url === url);
  assert.ok(entry);
  assert.equal(entry.functions.some(fn => fn.ranges[0].startOffset === 0), false,
    'V8 omitted the module that did not execute during capture');
  const converter = nativeConverter(filename, 0, { source: code });
  await converter.load();
  converter.applyCoverage(entry.functions);
  const coverage = createCoverageMap(converter.toIstanbul()).fileCoverageFor(filename);
  assert.equal(Object.values(coverage.branchMap).some(range => range.loc.start.line === 1), false,
    'mapping must not invent a module counter absent from the snapshot');
  const branch = Object.entries(coverage.branchMap).find(([, range]) => range.loc.start.line === 3);
  assert.deepEqual(coverage.b[branch[0]], [0], 'the callback fallback remains untaken');
  const callback = Object.entries(coverage.fnMap).find(([, fn]) => fn.name === 'globalThis.callback');
  assert.equal(coverage.f[callback[0]], 1);
});

function branchSession(rows) {
  const path = '/fixture/branches.ts';
  const branchMap = {}, b = {};
  for (const [id, [start, end, count]] of rows.entries()) {
    const loc = { start: { line: 1, column: start }, end: { line: 1, column: end } };
    branchMap[id] = { type: 'branch', line: 1, loc, locations: [loc] };
    b[id] = [count];
  }
  return { testCoverage: { [path]: { path, statementMap: {}, s: {}, fnMap: {}, f: {}, branchMap, b } } };
}

function sessionBranchCounts(sessions) {
  const { coverageMap } = getTestCoverage(new Set(sessions), {});
  const coverage = coverageMap.fileCoverageFor('/fixture/branches.ts');
  return Object.fromEntries(Object.entries(coverage.branchMap).map(([id, branch]) =>
    [`${branch.loc.start.column}:${branch.loc.end.column}`, coverage.b[id][0]]));
}

for (const reverse of [false, true]) {
  test(`session coverage preserves explicit same-line counters in ${reverse ? 'child' : 'parent'}-first order`, () => {
    const rows = [[0, 80, 5], [20, 60, 2], [30, 50, 0]];
    const session = branchSession(reverse ? rows.reverse() : rows);
    const before = structuredClone(session);
    assert.deepEqual(sessionBranchCounts([session]), { '0:80': 5, '20:60': 2, '30:50': 0 });
    assert.deepEqual(session, before, 'coverage assembly must not mutate captured counters');
  });
}

for (const bounds of [[20, 60], [0, 60]]) {
  test(`missing session branches inherit the nearest enclosing range ${bounds.join(':')}`, () => {
    const first = branchSession([[0, 80, 1], [30, 50, 1]]);
    const second = branchSession([[0, 80, 3], [...bounds, 0]]);
    const expected = { '0:80': 4, '30:50': 1, [bounds.join(':')]: 1 };
    assert.deepEqual(sessionBranchCounts([first, second]), expected);
    assert.deepEqual(sessionBranchCounts([second, first]), expected, 'session order must not change the result');
  });
}

for (const callbackPresent of [false, true]) {
  test(`missing branches cannot inherit across a ${callbackPresent ? 'coarse' : 'missing'} callback boundary`, () => {
    const active = branchSession([[0, 100, 2], [20, 80, 1], [30, 50, 0], [60, 70, 1]]);
    const idle = branchSession([[0, 100, 3]]);
    for (const [session, present, calls] of [[active, true, 1], [idle, callbackPresent, 0]]) {
      if (!present) continue;
      const coverage = session.testCoverage['/fixture/branches.ts'];
      const loc = { start: { line: 1, column: 20 }, end: { line: 1, column: 80 } };
      coverage.fnMap[0] = { name: 'callback', line: 1, loc, decl: loc };
      coverage.f[0] = calls;
    }
    const before = structuredClone([active, idle]);
    const expected = { '0:100': 5, '20:80': 1, '30:50': 0, '60:70': 1 };
    assert.deepEqual(sessionBranchCounts([active, idle]), expected);
    assert.deepEqual(sessionBranchCounts([idle, active]), expected);
    assert.deepEqual([active, idle], before);
  });
}

test('Chromium coarse callback coverage preserves an unexecuted nullish arm', async () => {
  // Captured with Playwright precise coverage: both pages construct the class, but only
  // the first calls its callback. Chromium omits branches for the idle callback.
  const fixture = JSON.parse(await readFile(new URL('./fixtures/coverage-callback.json', import.meta.url), 'utf8'));
  const filename = '/fixture/callback.js';
  const sessions = await Promise.all(fixture.sessions.map(async (functions) => {
    const converter = nativeConverter(filename, 0, { source: fixture.source });
    await converter.load();
    converter.applyCoverage(functions);
    return { testCoverage: converter.toIstanbul() };
  }));
  const idle = fixture.sessions[1].find((fn) => fn.functionName === 'fallback');
  assert.equal(idle.isBlockCoverage, false);
  assert.equal(idle.ranges[0].count, 0);
  const before = structuredClone(sessions);
  for (const ordered of [sessions, [...sessions].reverse()]) {
    const coverage = getTestCoverage(ordered, {}).coverageMap.fileCoverageFor(filename);
    const callback = Object.entries(coverage.fnMap).find(([, fn]) => fn.name === 'fallback');
    assert.equal(coverage.f[callback[0]], 1, 'callback is invoked exactly once');
    const branches = Object.entries(coverage.branchMap).filter(([, branch]) =>
      branch.loc.start.line === 2 && branch.loc.start.column >= callback[1].loc.start.column);
    assert.equal(branches.length, 2, 'callback and nullish arm are both retained');
    assert.deepEqual(branches.map(([id]) => coverage.b[id][0]).sort((a, b) => a - b), [0, 1]);
    assert.equal(Object.keys(coverage.branchMap).length, 5, 'all recorded branches survive');
    assert.deepEqual(Object.keys(coverage.getLineCoverage()), ['1', '2', '3', '4', '5']);
  }
  assert.deepEqual(sessions, before);
});

test('missing callback branches still inherit execution within that callback', () => {
  const first = branchSession([[0, 100, 1], [20, 80, 1], [30, 50, 0]]);
  const second = branchSession([[0, 100, 4], [20, 80, 3]]);
  for (const [session, calls] of [[first, 1], [second, 3]]) {
    const coverage = session.testCoverage['/fixture/branches.ts'];
    const loc = { start: { line: 1, column: 20 }, end: { line: 1, column: 80 } };
    coverage.fnMap[0] = { name: 'callback', line: 1, loc, decl: loc };
    coverage.f[0] = calls;
  }
  for (const sessions of [[first, second], [second, first]]) {
    assert.deepEqual(sessionBranchCounts(sessions), { '0:100': 5, '20:80': 4, '30:50': 3 });
  }
});

test('session assembly copies one session at a time, because all together can exceed the longest string', (t) => {
  const { stringify } = JSON;
  const copied = [];
  t.mock.method(JSON, 'stringify', (value) => {
    copied.push(value);
    return stringify(value);
  });
  const coverages = ['/a.ts', '/b.ts'].map((path) => ({
    [path]: { path, statementMap: {}, s: {}, fnMap: {}, f: {}, branchMap: {}, b: {} },
  }));
  const { coverageMap } = getTestCoverage(coverages.map((testCoverage) => ({ testCoverage })), {});
  assert.deepEqual(copied, coverages);
  assert.deepEqual(coverageMap.files(), ['/a.ts', '/b.ts']);
});

test('a runner that stops with an error exits only after the terminal printed it', async (t) => {
  const { TestRunner } = runnerRequire('@web/test-runner-core');
  const order = [];
  t.mock.method(console, 'error', (message) => {
    if (message instanceof Error) setTimeout(() => order.push('printed'), 0);
  });
  await TestRunner.prototype.stop.call({
    browsers: [], config: {}, scheduler: { stop() {} }, server: { stop: async () => {} },
    emit: (name) => order.push(name),
  }, new Error('no report'));
  assert.deepEqual(order, ['printed', 'stopped']);
});

test('session assembly preserves exact V8 counters after a long source line', async (t) => {
  const filename = '/fixture/long-source-line.js';
  const url = 'https://coverage.test/long-source-line.js';
  const source = ' '.repeat(200_000) + 'function choose(flag) {\nreturn flag ? "active" : "idle"; }\nresult = choose(true);';
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const context = {};
  runInNewContext(source, context, { filename: url });
  const snapshot = await session.post('Profiler.takePreciseCoverage');
  await session.post('Profiler.stopPreciseCoverage');
  assert.equal(context.result, 'active');
  const entry = snapshot.result.find(script => script.url === url);
  assert.ok(entry, 'native V8 coverage contains the source');
  const converter = nativeConverter(filename, 0, { source });
  await converter.load();
  converter.applyCoverage(entry.functions);
  const report = converter.toIstanbul();
  const counts = coverage => Object.fromEntries(Object.entries(coverage.branchMap).map(([id, branch]) =>
    [JSON.stringify(branch.loc), coverage.b[id]]));
  const original = counts(report[filename]);
  assert.ok(Object.values(original).some(hits => hits[0] === 0), 'the untaken arm starts uncovered');
  const assembled = getTestCoverage([{ testCoverage: report }], {}).coverageMap.fileCoverageFor(filename);
  assert.deepEqual(counts(assembled), original, 'exact counters cannot inherit hits from an outer function');
});

test('missing V8 branches inherit the nearest nested range after a long source line', async (t) => {
  const filename = '/fixture/long-nested-line.js';
  const url = 'https://coverage.test/long-nested-line.js';
  const body = 'return outer ? (inner ? "active" : "idle") : "outside"; }';
  const source = ' '.repeat(200_000) + `function choose(outer, inner) {\n${body}\nresult = choose(outer, inner);`;
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const reports = [];
  for (const outer of [true, false]) {
    const context = { outer, inner: true };
    runInNewContext(source, context, { filename: url });
    const snapshot = await session.post('Profiler.takePreciseCoverage');
    assert.equal(context.result, outer ? 'active' : 'outside');
    const entry = snapshot.result.find(script => script.url === url);
    assert.ok(entry);
    const converter = nativeConverter(filename, 0, { source });
    await converter.load();
    converter.applyCoverage(entry.functions);
    reports.push({ testCoverage: converter.toIstanbul() });
  }
  await session.post('Profiler.stopPreciseCoverage');
  const first = reports[0].testCoverage[filename];
  const untaken = Object.entries(first.branchMap).find(([id, branch]) => first.b[id][0] === 0 &&
    branch.loc.start.line === 2 && body.slice(branch.loc.start.column, branch.loc.end.column).includes('"idle"'));
  assert.ok(untaken, 'native V8 records the unexecuted inner arm');
  for (const ordered of [reports, [...reports].reverse()]) {
    const assembled = getTestCoverage(ordered, {}).coverageMap.fileCoverageFor(filename);
    const id = Object.keys(assembled.branchMap).find(key =>
      JSON.stringify(assembled.branchMap[key].loc) === JSON.stringify(untaken[1].loc));
    assert.deepEqual(assembled.b[id], [0], 'an uncalled parent arm cannot donate outer-function hits');
  }
});

test('anonymous Chromium callbacks retain ownership through browser coverage conversion', async (t) => {
  const fixture = JSON.parse(await readFile(new URL('./fixtures/coverage-anonymous-callback.json', import.meta.url), 'utf8'));
  const directory = await mkdtemp(join(tmpdir(), 'lyra-anonymous-coverage-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, 'coverage-anonymous-callback.js');
  await writeFile(filename, fixture.source);
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/javascript');
    response.end(fixture.source);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  const port = server.address().port;
  const entries = fixture.sessions.map(functions => ({
    url: `http://127.0.0.1:${port}/coverage-anonymous-callback.js`, functions,
  }));
  const before = structuredClone(entries);
  const config = {
    rootDir: directory, protocol: 'http:', hostname: '127.0.0.1', port,
    coverageConfig: { include: ['**/*.js'], exclude: ['**/ignored/**'] },
  };
  const sessions = await Promise.all(entries.map(async entry => ({
    testCoverage: await v8ToIstanbul(config, [], [entry]),
  })));
  for (const ordered of [sessions, [...sessions].reverse()]) {
    const coverage = getTestCoverage(ordered, {}).coverageMap.fileCoverageFor(filename);
    const callbacks = Object.entries(coverage.branchMap).filter(([, branch]) => branch.loc.start.line === 2);
    assert.deepEqual(callbacks.map(([id]) => coverage.b[id][0]).sort((a, b) => a - b), [0, 1],
      'an idle anonymous callback cannot borrow its module execution count');
    assert.equal(Object.keys(coverage.branchMap).length, 5, 'no native branch is discarded');
    assert.deepEqual(Object.keys(coverage.getLineCoverage()), ['1', '2', '3']);
    const functions = Object.entries(coverage.fnMap);
    assert.equal(functions.length, 2, 'the module body is not reported as a function');
    const callback = functions.find(([, fn]) => fn.loc.start.line === 2);
    assert.equal(coverage.f[callback[0]], 1, 'the anonymous function is invoked exactly once');
  }
  for (const ordered of [entries, [...entries].reverse()]) {
    const converted = await v8ToIstanbul(config, [], ordered);
    const coverage = createCoverageMap(converted).fileCoverageFor(filename);
    const callbacks = Object.entries(coverage.branchMap).filter(([, branch]) => branch.loc.start.line === 2);
    assert.deepEqual(callbacks.map(([id]) => coverage.b[id][0]).sort((a, b) => a - b), [0, 1],
      'combining realms before session assembly must also preserve the unexecuted callback arm');
  }
  assert.deepEqual(entries, before, 'normalization must not mutate native coverage');
});

test('V8 coverage unions execution from independent realms sharing one source URL', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-coverage-realms-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = [
    'function choose(parent) {',
    '  if (parent) {',
    '    return "parent";',
    '  } else {',
    '    return "iframe";',
    '  }',
    '}',
    'function neverCalled() {',
    '  return "uncovered";',
    '}',
    'globalThis.result = choose(globalThis.parent);',
    'globalThis.explicit = fallback("authored");',
    'function fallback(value) { return value ?? "fallback"; }',
    '',
  ].join('\n');
  const filename = join(directory, 'realm.js');
  await writeFile(filename, source);
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/javascript');
    response.end(source);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/realm.js`;
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const parent = { parent: true };
  const iframe = { parent: false };
  // Take each realm's snapshot separately: Node can reuse a compiled Script across contexts,
  // whereas browser frames report separate entries for the same module URL.
  runInNewContext(source, parent, { filename: url });
  const parentSnapshot = await session.post('Profiler.takePreciseCoverage');
  runInNewContext(source, iframe, { filename: url });
  const iframeSnapshot = await session.post('Profiler.takePreciseCoverage');
  await session.post('Profiler.stopPreciseCoverage');
  assert.equal(parent.result, 'parent');
  assert.equal(iframe.result, 'iframe');
  assert.equal(parent.explicit, 'authored');
  assert.equal(iframe.explicit, 'authored');
  const entries = [parentSnapshot, iframeSnapshot].flatMap(({ result }) =>
    result.filter((entry) => entry.url === url));
  assert.equal(entries.length, 2, 'both realm snapshots contain the shared source');
  const config = {
    rootDir: directory,
    protocol: 'http:',
    hostname: '127.0.0.1',
    port,
    coverageConfig: { include: ['**/*.js'], exclude: ['**/ignored/**'] },
  };
  const convert = async (scripts) => createCoverageMap(await v8ToIstanbul(config, [], scripts));
  const individual = await Promise.all(entries.map((entry) => convert([entry])));
  const counts = individual.map((map) => map.fileCoverageFor(filename).getLineCoverage());
  assert.deepEqual(counts.map((lines) => [lines[3], lines[5]]).sort(), [[0, 1], [1, 0]]);

  for (const [label, scripts] of [['parent first', entries], ['iframe first', [...entries].reverse()]]) {
    await t.test(label, async () => {
      const map = await convert(scripts);
      assert.deepEqual(map.files(), [filename]);
      const coverage = map.fileCoverageFor(filename);
      const lines = coverage.getLineCoverage();
      assert.equal(lines[3], 1, 'parent-only execution survives');
      assert.equal(lines[5], 1, 'iframe-only execution survives');
      assert.equal(lines[9], 0, 'unexecuted code remains uncovered');
      assert.deepEqual(Object.keys(lines), Object.keys(counts[0]), 'source denominator is unchanged');
      const choose = Object.entries(coverage.fnMap).find(([, fn]) => fn.name === 'choose')[0];
      assert.equal(coverage.f[choose], 2, 'shared function execution counts are added');
      const assembled = getTestCoverage(new Set([{ testCoverage: map.toJSON() }]), {}).coverageMap.fileCoverageFor(filename);
      const fallbackCounts = Object.entries(assembled.branchMap)
        .filter(([, branch]) => branch.loc.start.line === 13)
        .map(([id]) => assembled.b[id][0]).sort((a, b) => a - b);
      assert.deepEqual(fallbackCounts, [0, 2], 'the unexecuted nullish arm stays uncovered after session assembly');
    });
  }
});

// An early `return;` that one session takes and another skips. V8 starts the skipped remainder
// on the whitespace after `return;`, where no mapping segment begins.
const EARLY_RETURN_SOURCE = [
  'export class Control {',
  '  press = (event: { inactive: boolean; log: string[] }): void => {',
  '    if (event.inactive) return;',
  '    event.log.push("pressed");',
  '  };',
  '}',
  'for (const inactive of (globalThis as { runs?: boolean[] }).runs ?? []) new Control().press({ inactive, log: [] });',
  '',
].join('\n');

let earlyReturnScripts = 0;
async function earlyReturnSessions(t, runs) {
  const filename = '/fixture/early-return.ts';
  const url = `file://${filename}`;
  const { code, map } = await transform(EARLY_RETURN_SOURCE, {
    loader: 'ts', format: 'esm', target: 'es2022', sourcefile: filename, sourcemap: 'external',
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
  });
  const script = code.replace(/^export /m, '');
  const session = new Session();
  session.connect();
  t.after(() => session.disconnect());
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const sessions = [];
  for (const run of runs) {
    // Every script gets its own URL: V8 keeps reporting earlier scripts of this process.
    const scriptUrl = `${url}?${++earlyReturnScripts}`;
    runInNewContext(script, { runs: run }, { filename: scriptUrl });
    const snapshot = await session.post('Profiler.takePreciseCoverage');
    const entry = snapshot.result.find(item => item.url === scriptUrl);
    assert.ok(entry);
    const converter = nativeConverter(filename, 0, { source: script, sourceMap: { sourcemap: JSON.parse(map) } });
    await converter.load();
    converter.applyCoverage(entry.functions);
    sessions.push({ testCoverage: converter.toIstanbul() });
  }
  await session.post('Profiler.stopPreciseCoverage');
  return { filename, sessions };
}

/** Merged counts of the branches inside `press` after its condition: `return;` and the rest. */
function earlyReturnCounts({ filename, sessions }) {
  const coverage = getTestCoverage(sessions, {}).coverageMap.fileCoverageFor(filename);
  const returnColumn = EARLY_RETURN_SOURCE.split('\n')[2].indexOf('return;');
  const counts = {};
  for (const [id, branch] of Object.entries(coverage.branchMap)) {
    const { start, end } = branch.loc;
    if (start.line < 3 || end.line > 5) continue;
    // The remainder starts on the early-return line, so a skipped remainder still marks it.
    const name = start.line === 3 && start.column === returnColumn && end.line === 3 ? 'return'
      : start.line === 3 && start.column > returnColumn && end.line === 4 ? 'rest' : `other ${start.line}:${start.column}`;
    counts[name] = (counts[name] ?? 0) + coverage.b[id][0];
  }
  return { counts, lines: coverage.getLineCoverage() };
}

test('an early return taken in one session and skipped in another merges as covered', async (t) => {
  const sessions = await earlyReturnSessions(t, [[true], [false]]);
  for (const ordered of [sessions.sessions, [...sessions.sessions].reverse()]) {
    const { counts, lines } = earlyReturnCounts({ ...sessions, sessions: ordered });
    assert.deepEqual(counts, { return: 1, rest: 1 }, 'both outcomes executed once');
    assert.equal(lines[3], 2);
    assert.equal(lines[4], 1);
  }
});

test('an early return that never runs stays uncovered', async (t) => {
  const { counts } = earlyReturnCounts(await earlyReturnSessions(t, [[false, false]]));
  assert.deepEqual(counts, { return: 0 });
  const taken = earlyReturnCounts(await earlyReturnSessions(t, [[true]]));
  assert.deepEqual(taken.counts, { rest: 0 }, 'the skipped remainder stays uncovered when only the return runs');
});

test('a range starting on whitespace never maps before the end of the preceding token', async () => {
  const CovSource = createRequire(createRequire(runnerRequire.resolve('@web/test-runner-coverage-v8')).resolve('v8-to-istanbul'))('./lib/source');
  const { TraceMap, originalPositionFor } = createRequire(createRequire(runnerRequire.resolve('@web/test-runner-coverage-v8')).resolve('v8-to-istanbul'))('@jridgewell/trace-mapping');
  const original = [
    'export function pick(items: number[], limit: number): number {',
    '  let total = 0;',
    '  for (const item of items) {',
    '    if (item < 0) continue;',
    '    if (total > limit) break;',
    '    if (item === 13) throw new RangeError("unlucky");',
    '    total += item;',
    '  }',
    '  if (!items.length) return -1;',
    '  return total;',
    '}',
    '',
  ].join('\n');
  const { code, map } = await transform(original, { loader: 'ts', format: 'esm', target: 'es2022', sourcefile: 'pick.ts', sourcemap: 'external' });
  const trace = new TraceMap(JSON.parse(map));
  const generated = new CovSource(code, 0);
  const originalLines = original.split('\n');
  let checked = 0;
  for (const line of generated.lines) {
    for (let offset = line.startCol + 1; offset < line.endCol; offset++) {
      if (!/\s/u.test(code[offset]) || /\s/u.test(code[offset - 1])) continue;
      // The original token that ends right before this whitespace.
      const before = originalPositionFor(trace, { line: line.line, column: offset - 1 - line.startCol });
      if (before.line === null) continue;
      const token = code.slice(line.startCol, offset).match(/[\w$]+$|[^\w$\s]+$/u)[0];
      const tokenEnd = originalLines[before.line - 1].indexOf(token, before.column) + token.length;
      const mapped = generated.offsetToOriginalRelative(trace, offset, line.endCol);
      if (!mapped.source) continue;
      checked++;
      assert.ok(mapped.startLine > before.line || (mapped.startLine === before.line && mapped.relStartCol >= tokenEnd),
        `generated ${line.line}:${offset - line.startCol} mapped to ${mapped.startLine}:${mapped.relStartCol}, before the end of ${JSON.stringify(token)} at ${before.line}:${tokenEnd}`);
    }
  }
  assert.ok(checked > 30, `checked ${checked} whitespace starts`);
});
