import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { prepareBrowserOutputPaths, resolveBrowserOutputPaths } from './lib/browser-output.mjs';
import { runBrowserScripts } from './run-browser.mjs';

async function fixture(context) {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-browser-output-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const repositoryRoot = join(directory, 'repo');
  const packageRoot = join(repositoryRoot, 'packages/lyra-docs');
  await mkdir(packageRoot, { recursive: true });
  return { directory, repositoryRoot, packageRoot };
}

test('unset output selection preserves the existing bundle and mandatory screenshot destinations', async context => {
  const options = await fixture(context);
  const paths = await prepareBrowserOutputPaths({ ...options, environment: {} });
  assert.equal(paths.isolated, false);
  assert.equal(paths.outputDirectory, join(options.packageRoot, '.browser-output'));
  assert.equal(paths.evidenceDirectory, join(options.packageRoot, '.browser-evidence'));
});

test('independent invocations retain their own bundle, receipts and screenshots without touching default output', async context => {
  const options = await fixture(context);
  const defaultOutput = join(options.packageRoot, '.browser-output');
  await mkdir(defaultOutput);
  await writeFile(join(defaultOutput, 'sentinel'), 'default');
  const paths = await Promise.all(['firefox', 'webkit'].map(name => prepareBrowserOutputPaths({
    ...options, environment: { DOCX_BROWSER_RUN_DIR: join(options.directory, name) },
  })));
  for (const [index, path] of paths.entries()) {
    assert.equal(path.isolated, true);
    await writeFile(join(path.outputDirectory, 'browser-evidence.json'), String(index));
    await writeFile(join(path.evidenceDirectory, 'layout.png'), String(index));
  }
  await rm(paths[0].outputDirectory, { recursive: true });
  assert.equal(await readFile(join(paths[1].outputDirectory, 'browser-evidence.json'), 'utf8'), '1');
  assert.equal(await readFile(join(paths[1].evidenceDirectory, 'layout.png'), 'utf8'), '1');
  assert.equal(await readFile(join(defaultOutput, 'sentinel'), 'utf8'), 'default');
});

test('racing claims have exactly one owner and a rejected claimant cannot erase evidence', async context => {
  const options = await fixture(context);
  const environment = { DOCX_BROWSER_RUN_DIR: join(options.directory, 'shared') };
  const outcomes = await Promise.allSettled([0, 1].map(() => prepareBrowserOutputPaths({ ...options, environment })));
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
  const winner = outcomes.find(outcome => outcome.status === 'fulfilled').value;
  await writeFile(join(winner.outputDirectory, 'receipt'), 'owned');
  await assert.rejects(prepareBrowserOutputPaths({ ...options, environment }));
  assert.equal(await readFile(join(winner.outputDirectory, 'receipt'), 'utf8'), 'owned');
});

test('invalid or preexisting destinations and coverage fail before claiming a directory', async context => {
  const options = await fixture(context);
  const existing = join(options.directory, 'existing');
  const file = join(options.directory, 'file');
  const link = join(options.directory, 'link');
  await mkdir(existing); await writeFile(file, 'preserve'); await symlink(existing, link);
  for (const target of ['', 'relative', options.repositoryRoot, join(options.repositoryRoot, 'generated'), existing, file, link, join(options.directory, 'missing/child')]) {
    await assert.rejects(prepareBrowserOutputPaths({ ...options, environment: { DOCX_BROWSER_RUN_DIR: target } }), undefined, target);
  }
  const target = join(options.directory, 'coverage');
  assert.throws(() => resolveBrowserOutputPaths({ ...options, environment: { DOCX_BROWSER_RUN_DIR: target, DOCX_COVERAGE: '1' } }), /coverage/iu);
  await assert.rejects(readFile(target), { code: 'ENOENT' });
  assert.equal(await readFile(file, 'utf8'), 'preserve');
});

test('canonical parents prevent checkout aliases while prefix neighbors and owned screenshots remain valid', async context => {
  const options = await fixture(context);
  const alias = join(options.directory, 'alias');
  await symlink(options.repositoryRoot, alias);
  await assert.rejects(prepareBrowserOutputPaths({ ...options, environment: { DOCX_BROWSER_RUN_DIR: join(alias, 'child') } }), /checkout/iu);
  const root = join(options.directory, 'repo-neighbor');
  const environment = { DOCX_BROWSER_RUN_DIR: root, DOCX_SCREENSHOTS: join(root, 'evidence') };
  const paths = await prepareBrowserOutputPaths({ ...options, environment });
  assert.equal(paths.evidenceDirectory, join(root, 'evidence'));
  assert.throws(() => resolveBrowserOutputPaths({ ...options, environment: { DOCX_BROWSER_RUN_DIR: join(options.directory, 'another'), DOCX_SCREENSHOTS: join(options.directory, 'other-screenshots') } }), /DOCX_SCREENSHOTS/u);
});

test('one command claims its root once and gives each script its own directories', async context => {
  const options = await fixture(context), root = join(options.directory, 'run');
  const claim = new URL('./lib/browser-output.mjs', import.meta.url).href;
  // Each script claims its output as the real ones do.
  for (const name of ['first', 'second', 'fails', 'never']) await writeFile(join(options.packageRoot, `${name}.mjs`), `
    import { writeFile } from 'node:fs/promises';
    import { prepareBrowserOutputPaths } from '${claim}';
    const { outputDirectory } = await prepareBrowserOutputPaths(${JSON.stringify({ packageRoot: options.packageRoot, repositoryRoot: options.repositoryRoot })});
    await writeFile(outputDirectory + '/receipt', process.env.DOCX_SCREENSHOTS ?? '');
    process.exitCode = ${name === 'fails' ? 3 : 0};`);
  const environment = { ...process.env, DOCX_BROWSER_RUN_DIR: root, DOCX_SCREENSHOTS: join(root, 'evidence'), DOCX_COVERAGE: '' };
  const run = scripts => runBrowserScripts(scripts, { ...options, environment });
  assert.equal(await run(['first.mjs', 'second.mjs']), 0);
  for (const name of ['first', 'second']) assert.equal(await readFile(join(root, name, 'output/receipt'), 'utf8'), join(root, name, 'evidence'));
  await assert.rejects(run(['first.mjs']), { code: 'EEXIST' });
  environment.DOCX_BROWSER_RUN_DIR = join(options.directory, 'failing');
  environment.DOCX_SCREENSHOTS = '';
  assert.equal(await run(['fails.mjs', 'never.mjs']), 3);
  await assert.rejects(readFile(join(options.directory, 'failing/never/output/receipt')), { code: 'ENOENT' });
});

test('scripts without a requested root keep the environment they were given', async context => {
  const options = await fixture(context), environment = { DOCX_BROWSERS: 'firefox' }, seen = [];
  const spawn = (_, [script], { env }) => { seen.push([script, env]); return { status: 0, signal: null }; };
  assert.equal(await runBrowserScripts(['a.mjs', 'b.mjs'], { ...options, environment, spawn }), 0);
  assert.deepEqual(seen, [['a.mjs', environment], ['b.mjs', environment]]);
});
