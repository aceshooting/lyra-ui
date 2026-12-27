import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { fullyCoveredLines, reportCompanionCoverage, runCompanionCoverage } from './companion-coverage.mjs';
import { redirectOptions, writeInstrumentedScope } from './instrumented-build.mjs';
import { mergeV8Captures, servedOffsets } from './merged-v8.mjs';
import { libCoverage } from './v8-report.mjs';
import { withNativeCoverage } from './wtr-native.mjs';

const block = (functionName, ...ranges) => ({
  functionName, isBlockCoverage: true, ranges: ranges.map(([startOffset, endOffset, count]) => ({ startOffset, endOffset, count })),
});

async function write(file, content) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
}

/** A package with one shipped module and program; `dist/` and the instrumented build differ in the name they report. */
async function fixture(context) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'lyra-companion-coverage-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  await write(join(root, 'package.json'), {
    name: 'sample', type: 'module', exports: { '.': './dist/index.js' }, imports: { '#build': './dist/index.js' },
  });
  await write(join(root, 'dist/index.js'), 'export const build = "shipped";\n');
  return root;
}

const LINE = 'export const pick = (flag) => flag ? 1 : 2;\n';
async function instrument(root, name, text) {
  await write(join(root, `src/${name}.ts`), text);
  await write(join(root, `.test-output/src/${name}.js`), `${text}//# sourceMappingURL=${name}.js.map\n`);
  await write(join(root, `.test-output/src/${name}.js.map`), {
    version: 3, sources: [`../../src/${name}.ts`], sourcesContent: [text], names: [], mappings: 'AAAA',
  });
}

test('captures of one script are united block by block', () => {
  const text = 'if (a) { one(); } else { two(); }';
  const whole = [0, text.length, 1];
  const first = [block('', whole, [18, 33, 0])];
  const second = [block('named', whole, [7, 17, 0])];
  assert.deepEqual(mergeV8Captures([first], text)[0].ranges.map(({ count }) => count), [1, 0]);
  const [united] = mergeV8Captures([first, second], text);
  assert.equal(united.functionName, 'named');
  assert.equal(united.ranges[0].count, 2);
  assert.ok(united.ranges.every(({ count }) => count > 0), 'each block ran in one of the captures');
  const skipped = mergeV8Captures([[block('', whole), block('idle', [7, 17, 0])], [block('', whole), block('idle', [7, 17, 0])]], text);
  assert.deepEqual(skipped.map(({ ranges }) => ranges.map(({ count }) => count)), [[2], [0]]);
  const inner = mergeV8Captures([[block('', whole, [7, 30, 0])], [block('', whole, [9, 33, 0])]], text)[0];
  assert.deepEqual(inner.ranges.at(-1), { startOffset: 9, endOffset: 30, count: 0 }, 'what neither capture entered is their intersection');
  assert.throws(() => mergeV8Captures([[block('', [0, 5, 1])]], text), /differs from the measured build/u);
});

test('a class initializer stays apart from the constructor that shares its range', () => {
  const text = 'class A { x = 1; }';
  const capture = [block('', [0, text.length, 1]), block('A', [0, 18, 0]), block('<instance_members_initializer>', [0, 18, 1])];
  assert.deepEqual(mergeV8Captures([capture], text).map(({ functionName }) => functionName).sort(), ['<instance_members_initializer>', 'A']);
});

test('offsets of a served script map back over rewritten import specifiers only', () => {
  const built = "import { a } from './a.js';\nawait import('b');\nrun(a);\n";
  const served = built.replace("'./a.js'", "'/packages/x/a.js?v=1'").replace("'b'", "'/node_modules/b/index.js'");
  const back = servedOffsets(built, served);
  assert.equal(back(3), 3);
  assert.equal(back(served.indexOf('run(a)')), built.indexOf('run(a)'));
  assert.throws(() => servedOffsets(built, built.replace('run(a)', 'run(b)')), /outside an import specifier/u);
  assert.throws(() => servedOffsets("import './a.js'", "import './b"), /not closed/u);
});

test('Node processes of a coverage run load the instrumented build for every way to import the package', async (context) => {
  const root = await fixture(context);
  const build = join(root, '.test-output/src');
  await write(join(build, 'index.js'), 'export const build = "instrumented";\n');
  await write(join(root, 'test/read.mjs'), [
    "import { build as relative } from '../dist/index.js';", "import { build as named } from 'sample';", "import { build as internal } from '#build';",
    "import { sep } from 'node:path';", 'console.log(JSON.stringify([relative, named, internal, typeof sep]));', '',
  ].join('\n'));
  await writeInstrumentedScope(root, build);
  const run = (env) => JSON.parse(spawnSync(process.execPath, [join(root, 'test/read.mjs')], { env, encoding: 'utf8' }).stdout);
  const { NODE_OPTIONS: _, ...env } = process.env;
  assert.deepEqual(run(env), ['shipped', 'shipped', 'shipped', 'string']);
  assert.deepEqual(run({ ...env, NODE_OPTIONS: redirectOptions(root, build, '') }), ['instrumented', 'instrumented', 'instrumented', 'string']);
  assert.match(redirectOptions(root, build, '--no-warnings'), /^--no-warnings --import=file:/u);
});

test('the browser is served the instrumented source and dumps its own scripts only', async (context) => {
  const root = await fixture(context);
  const built = "import './dep.js';\nrun();\n";
  await write(join(root, 'packages/sample/.test-output/src/a.js'), built);
  const stopped = [];
  const served = built.replace('./dep.js', '/packages/sample/src/dep.ts');
  const page = { coverage: {
    startJSCoverage: async () => { stopped.push('started'); },
    stopJSCoverage: async () => [
      { url: 'http://localhost/packages/sample/src/a.ts', source: served, functions: [block('', [0, served.length, 1])] },
      { url: 'http://localhost/packages/sample/src/a.test.ts', source: '', functions: [] },
      { url: 'evaluated', source: '', functions: [] },
    ],
  } };
  const launcher = { createPageFn: async () => page, getPage: () => page, stopSession: async (id) => { stopped.push(id); return 'done'; } };
  const esbuild = { name: 'esbuild', transform: ({ path }) => `compiled ${path}` };
  const output = join(root, 'coverage/browser-v8');
  const config = withNativeCoverage({ files: 'x', browsers: [launcher], plugins: [esbuild] }, {
    repoRoot: root, directory: 'sample', build: '.test-output/src', output,
  });
  assert.equal(config.files, 'x');
  assert.deepEqual(config.plugins[0].serve({ path: '/packages/sample/src/a.ts' }), { body: built, type: 'js' });
  assert.equal(config.plugins[0].serve({ path: '/packages/other/src/a.ts' }), undefined);
  assert.equal(esbuild.transform({ path: '/packages/sample/src/a.ts' }), undefined, 'the instrumented text is not compiled again');
  assert.equal(esbuild.transform({ path: '/packages/sample/src/a.test.ts' }), 'compiled /packages/sample/src/a.test.ts');
  assert.equal(await launcher.createPageFn({}), page);
  assert.equal(await launcher.stopSession('one'), 'done');
  assert.deepEqual(stopped, ['started', 'one']);
  const [dump] = await readdir(output);
  const { result } = JSON.parse(await readFile(join(output, dump), 'utf8'));
  assert.deepEqual(result, [{
    url: pathToFileURL(join(root, 'packages/sample/.test-output/src/a.js')).href, functions: [block('', [0, built.length, 1])],
  }]);
});

test('a late script uses its transformed response when Chromium stops before returning its source', async (context) => {
  const root = await fixture(context);
  const file = join(root, 'packages/sample/.test-output/src/late.js');
  const built = "import './dep.js';\nrun();\n";
  await write(file, built);
  const served = built.replace('./dep.js', '/packages/sample/src/dep.ts');
  const path = '/packages/sample/src/late.ts';
  const url = `http://localhost${path}?v=1`;
  const functions = [block('', [0, served.length, 1], [served.indexOf('run'), served.length - 1, 0])];
  const entry = { url, functions };
  const page = { coverage: { stopJSCoverage: async () => [entry] } };
  const stopped = [];
  const launcher = { getPage: () => page, stopSession: async (id) => stopped.push(id) };
  const output = join(root, 'coverage/browser-v8');
  const { plugins } = withNativeCoverage({ browsers: [launcher], plugins: [] }, {
    repoRoot: root, directory: 'sample', build: '.test-output/src', output,
  });
  const plugin = plugins[0];
  assert.equal(plugin.serve({ path }).body, built);
  plugin.fileParsed?.({ path, href: url, body: served });
  plugin.fileParsed?.({ path, href: `${url}0`, body: built });
  await launcher.stopSession('late');
  const [dump] = await readdir(output);
  const { result } = JSON.parse(await readFile(join(output, dump), 'utf8'));
  assert.deepEqual(result, [{
    url: pathToFileURL(file).href,
    functions: [block('', [0, built.length, 1], [built.indexOf('run'), built.length - 1, 0])],
  }]);

  entry.url = `${url}1`;
  await assert.rejects(launcher.stopSession('missing'), /source.*late\.ts\?v=11/u);
  assert.deepEqual(await readdir(output), [dump], 'no incomplete dump is written');
  assert.deepEqual(stopped, ['late', 'missing']);
});

test('a line counts as covered only when it ran and none of its branches was skipped', () => {
  const at = (line) => ({ start: { line, column: 0 }, end: { line, column: 9 } });
  const map = libCoverage.createCoverageMap({ '/a.ts': {
    path: '/a.ts', statementMap: { 0: at(1), 1: at(2), 2: at(3) }, s: { 0: 1, 1: 1, 2: 0 }, fnMap: {}, f: {},
    branchMap: { 0: { type: 'branch', loc: at(2), locations: [at(2)] }, 1: { type: 'branch', loc: at(1), locations: [at(1)] } }, b: { 0: [0], 1: [4] },
  } });
  assert.deepEqual(fullyCoveredLines(map), { total: 3, covered: 1, pct: 1 / 3 * 100 });
});

const programs = { directories: ['bin'], include: ['bin/tool.mjs'], exclude: [] };

test('one run merges both suites, reports modules nothing loaded and gates the floor', async (context) => {
  const root = await fixture(context);
  await write(join(root, 'bin/tool.mjs'), 'export const tool = 1;\n');
  await write(join(root, 'test/a.test.mjs'), [
    "import test from 'node:test';", "import { pick } from '../dist/index.js';", "import '../bin/tool.mjs';", "test('pick', () => { pick(true); pick(false); });", '',
  ].join('\n'));
  await instrument(root, 'index', LINE);
  await instrument(root, 'idle', 'export const idle = 1;\n');
  await cp(join(root, '.test-output'), join(root, 'compiled'), { recursive: true });
  // Stands in for the package's build, compiler and browser runner; the Node suite really runs.
  const go = async (floor, { build = 0, browser = 0 } = {}) => {
    const seen = [];
    const run = (command, args, options) => {
      if (command !== 'pnpm') return spawnSync(command, args, options).status;
      seen.push(args.slice(0, 2).join(' '));
      if (args[1] === 'build') return build;
      if (args[1] === 'tsc') cpSync(join(root, 'compiled'), join(root, '.test-output'), { recursive: true });
      return args[1] === 'tsc' ? 0 : browser;
    };
    const report = async (settings) => {
      const { length } = await readFile(join(root, '.test-output/src/index.js'), 'utf8');
      await write(join(root, 'coverage/browser-v8/page.json'), { result: [
        { url: pathToFileURL(join(root, '.test-output/src/index.js')).href, functions: [block('', [0, length, 1])] },
        { url: pathToFileURL(join(tmpdir(), 'elsewhere.js')).href, functions: [] },
      ] });
      return reportCompanionCoverage({ ...settings, reporters: ['json', 'lcovonly'] });
    };
    const code = await runCompanionCoverage({ root, label: 'sample', floor, programs, nodeTests: () => [join(root, 'test/a.test.mjs')], run, report });
    return { code, seen };
  };

  const passed = await go(50);
  assert.equal(passed.code, 0);
  assert.deepEqual(passed.seen, ['run build', 'exec tsc', 'exec web-test-runner']);
  const metadata = JSON.parse(await readFile(join(root, 'coverage/coverage-metadata.json'), 'utf8'));
  assert.deepEqual(metadata.included, ['bin/tool.mjs', 'src/idle.ts', 'src/index.ts']);
  assert.deepEqual(metadata.unloaded, ['src/idle.ts']);
  assert.deepEqual([metadata.fullyCoveredLines.covered, metadata.fullyCoveredLines.total, metadata.complete], [2, 3, true]);
  assert.equal(existsSync(join(root, 'coverage/tmp')), false);
  assert.equal((await go(99)).code, 1, 'below the floor');
  assert.equal((await go(0, { browser: 1 })).code, 1, 'a failed suite makes the report diagnostic');
  const stopped = await go(0, { build: 3 });
  assert.deepEqual([stopped.code, stopped.seen.length], [3, 1], 'a failed build runs no suite');
});

test('a command that cannot start or is killed is not a success, and a missing capture is an error', async (context) => {
  const root = await fixture(context);
  await instrument(root, 'index', LINE);
  await write(join(root, 'bin/tool.mjs'), 'export const tool = 1;\n');
  await mkdir(join(root, 'coverage/node-v8'), { recursive: true });
  await assert.rejects(reportCompanionCoverage({ root, programs, floor: 0, statuses: {} }), /Missing V8 coverage: coverage\/node-v8/u);
  const path = process.env.PATH;
  process.env.PATH = join(root, 'empty');
  context.after(() => { process.env.PATH = path; });
  await assert.rejects(runCompanionCoverage({ root, label: 'sample', floor: 0, programs, nodeTests: () => [] }), { code: 'ENOENT' });
  await write(join(root, 'empty/pnpm'), `#!${process.execPath}\nprocess.kill(process.pid);\n`);
  await chmod(join(root, 'empty/pnpm'), 0o755);
  assert.equal(await runCompanionCoverage({ root, label: 'sample', floor: 0, programs, nodeTests: () => [] }), 1);
});
