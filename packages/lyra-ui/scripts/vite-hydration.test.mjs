import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, createBuilder } from 'vite';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
// Rollup comes with the browser test runner; pnpm links each dependency beside its dependent.
const rollupHost = ['test-runner', 'dev-server', 'dev-server-rollup']
  .reduce((directory, name) => realpathSync(join(directory, '..', name)), join(packageDir, 'node_modules/@web/-'));
const { rollup, watch } = await import(pathToFileURL(createRequire(join(rollupHost, 'package.json')).resolve('rollup')).href);

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'lyra-vite-hydration-')));
test.after(() => rmSync(scratch, { recursive: true, force: true }));

/** Three pages that share Lit; only `one` imports the hydration entry, `late` imports it after Lit. */
async function site({ linked = false } = {}) {
  const root = mkdtempSync(join(scratch, 'site-'));
  const lazy = "if (globalThis.never) import('./lazy.js');\n";
  const files = {
    'one.js': `import '@aceshooting/lyra-ui/hydration.js';\nimport './element.js';\nimport 'dependency';\n${lazy}`,
    'two.js': `import './element.js';\nimport 'dependency';\n${lazy}`,
    'late.js': `import './element.js';\nimport '@aceshooting/lyra-ui/hydration.js';\n${lazy}`,
    'directive.js': "import { live } from 'lit/directives/live.js';\nimport 'dependency';\nglobalThis.live = live;\n",
    'lazy.js': "import { html } from 'lit';\nglobalThis.lazy = html`lazy`;\n",
    'element.js': "import { LitElement } from 'lit';\ncustomElements.define('x-element', class extends LitElement {});\n",
    'node_modules/dependency/package.json': '{"name":"dependency","type":"module","main":"index.js"}',
    'node_modules/dependency/index.js': 'globalThis.dependency = [1, 2, 3];\n',
  };
  const library = join(root, linked ? 'checkout' : 'node_modules/@aceshooting/lyra-ui');
  for (const directory of [join(library, 'dist/vite'), join(library, 'node_modules/@lit-labs'), join(root, 'node_modules/dependency'), join(root, 'node_modules/@aceshooting')]) {
    mkdirSync(directory, { recursive: true });
  }
  for (const [name, source] of Object.entries(files)) writeFileSync(join(root, name), source);
  writeFileSync(join(library, 'package.json'), '{"name":"@aceshooting/lyra-ui","type":"module","exports":{"./hydration.js":"./dist/hydration.js"}}');
  cpSync(join(packageDir, 'src/hydration.ts'), join(library, 'dist/hydration.js'));
  cpSync(join(packageDir, 'src/vite/hydration.mjs'), join(library, 'dist/vite/hydration.js'));
  if (linked) symlinkSync(library, join(root, 'node_modules/@aceshooting/lyra-ui'), 'junction');
  // The links lead to the package manager's real directories, `.pnpm/<name>@<version>/node_modules/...`.
  // The application has no hydration support of its own: only the library depends on it.
  for (const [from, name] of [[root, 'lit'], [library, '@lit-labs/ssr-client']]) {
    symlinkSync(realpathSync(join(packageDir, 'node_modules', name)), join(from, 'node_modules', name), 'junction');
  }
  const { lyraHydrationPlugin } = await import(pathToFileURL(join(library, 'dist/vite/hydration.js')).href);
  const input = (...names) => Object.fromEntries(names.map((name) => [name, join(root, `${name}.js`)]));
  return { root, input, lyraHydrationPlugin };
}
const app = await site();

const chunks = (output) => output.filter((item) => item.type === 'chunk');
const chunkOf = (output, pattern) => chunks(output).find((item) => item.moduleIds.some((id) => pattern.test(id)))?.fileName;
const LIT = /\/lit-element\/lit-element\.js$/;
const DEPENDENCY = /\/dependency\/index\.js$/;

/** Starts one built page in a fresh process and returns how Lit's hydration hook was used. */
function run(output, page) {
  const directory = mkdtempSync(join(scratch, 'run-'));
  writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
  for (const item of chunks(output)) {
    mkdirSync(join(directory, item.fileName, '..'), { recursive: true });
    writeFileSync(join(directory, item.fileName), item.code);
  }
  const entry = chunks(output).find((item) => item.isEntry && item.name === page);
  const script = `
    const trace = []; let hook;
    Object.defineProperty(globalThis, 'litElementHydrateSupport', {
      get() { trace.push(hook ? 'read' : 'missing'); return hook; }, set(value) { trace.push('set'); hook = value; },
    });
    globalThis.window = globalThis; globalThis.HTMLElement = class {}; globalThis.customElements = { define() {} };
    globalThis.document = { createTreeWalker() {}, createComment() {}, createElement: () => ({}), querySelector() {}, getElementsByTagName: () => [] };
    await import(${JSON.stringify(pathToFileURL(join(directory, entry.fileName)).href)});
    console.log(JSON.stringify(trace));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
}

function assertHydrates({ output, warnings = [] }, pages = ['one', 'two']) {
  for (const page of pages) assert.deepEqual(run(output, page), ['set', 'read'], page);
  assert.deepEqual(warnings, []);
}

const viteConfig = (warnings, { site = app, input = site.input('one', 'two'), output, plugins = [site.lyraHydrationPlugin()], resolve, ...options } = {}) => ({
  root: site.root, resolve, configFile: false, logLevel: 'silent', publicDir: false, plugins,
  build: {
    write: false, minify: false, modulePreload: false, ...options,
    rolldownOptions: { input, output, onwarn: (warning) => warnings.push(warning.message), ...options.rolldownOptions },
  },
});
async function viteBuild(options) {
  const warnings = [];
  const result = await build(viteConfig(warnings, options));
  return { output: [result].flat()[0].output, results: [result].flat(), warnings };
}

const steal = (priority) => ({ codeSplitting: { groups: [{ name: 'framework', test: /node_modules\/lit-element\//, priority }] } });
const litAndVendor = (id) => (/node_modules\/(?:lit|lit-html|lit-element|@lit)\//.test(id) ? 'framework' : id.includes('node_modules') ? 'vendor' : undefined);

test('without the plugin Lit misses the hook, whatever the page imports first', async () => {
  const { output } = await viteBuild({ plugins: [] });
  assert.equal(run(output, 'one')[0], 'missing');
});

for (const [name, options, pages] of [
  ['two pages', {}],
  ['a page without hydration first', { input: app.input('two', 'one') }],
  ['Lit imported before hydration', { input: app.input('late', 'two') }, ['late', 'two']],
  ['Lit in a group of its own', { output: steal(1) }],
  ['a negative priority', { output: steal(-10) }],
  ['the highest priority', { output: steal(4294967295) }],
  ['all of node_modules in one group', { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } }],
  ['limits for every group', { output: { codeSplitting: { minSize: 1e6, maxSize: 100, groups: [{ name: 'vendor', test: /node_modules/, minSize: 0 }] } } }],
  ['a manualChunks function for Lit and the rest', { output: { manualChunks: litAndVendor } }],
  ['output below lit/', { assetsDir: 'lit' }],
]) test(`Vite: ${name}`, async () => assertHydrates(await viteBuild(options), pages));

test('Vite: development modules', async () => {
  const result = await viteBuild({ resolve: { conditions: ['development', 'browser', 'import'] } });
  for (const name of ['lit-element', 'lit-element-hydrate-support']) assert.ok(chunkOf(result.output, new RegExp(`/development/${name}\\.js$`)), name);
  assertHydrates(result);
});

test('Vite leaves the chunks and files of the application alone', async () => {
  const files = async (options) => (await viteBuild(options)).results.map(({ output }) => chunks(output).map((item) => item.name));
  for (const options of [{}, { output: { manualChunks: litAndVendor } }, { output: { inlineDynamicImports: false } },
    { input: undefined, lib: { entry: join(app.root, 'element.js'), formats: ['es', 'cjs'] } }]) {
    assert.deepEqual(await files(options), await files({ ...options, plugins: [] }));
  }
  const { output } = await viteBuild({ output: { manualChunks: litAndVendor } });
  assert.match(chunkOf(output, DEPENDENCY), /vendor/);
  assert.match(chunkOf(output, LIT), /framework/);
});

test('Vite decides per environment: the browser build hydrates, the server build is untouched', async () => {
  const warnings = [];
  const config = viteConfig(warnings);
  const environment = (consumer, ssr) => ({ consumer, resolve: { noExternal: true }, build: { ...config.build, ssr } });
  const builder = await createBuilder({ ...config, environments: { client: environment('client', false), ssr: environment('server', true), prerender: environment('client', true) } });
  const server = await builder.build(builder.environments.ssr);
  const client = await builder.build(builder.environments.client);
  assertHydrates({ ...client, warnings });
  const prerender = await builder.build(builder.environments.prerender);
  for (const { output } of [server, prerender]) assert.deepEqual(run(output, 'two'), ['missing']);
  const { output, warnings: serverWarnings } = await viteBuild({ ssr: true });
  assert.equal(chunkOf(output, /lyra-hydration/), undefined);
  assert.deepEqual(serverWarnings, []);
});

test('Vite finds the support from a linked checkout', async () => {
  assertHydrates(await viteBuild({ site: await site({ linked: true }) }));
});

test('Vite warns when Lit is external, not when another package or path only looks like Lit', async () => {
  for (const external of [['lit'], [/^lit/]]) {
    // A page that never imports hydration.js needs the warning just as much.
    for (const input of [app.input('one', 'two'), app.input('two')]) {
      const { warnings } = await viteBuild({ input, rolldownOptions: { external } });
      assert.match(warnings.join('\n'), /Lit is not in this build/);
    }
  }
  assert.deepEqual((await viteBuild({ input: app.input('directive'), rolldownOptions: { external: ['dependency', /^lit/] } })).warnings, []);
  assert.deepEqual((await viteBuild({ rolldownOptions: { external: ['dependency', /^@lit\/reactive-element/] } })).warnings, []);
});

/** The packages of the fixture export only the `import` condition, which `require.resolve` does not see. */
const resolver = {
  name: 'resolver',
  resolveId(source, importer) {
    if (/^[./]/.test(source) || source.startsWith('\0')) return null;
    const [, name, path] = /^((?:@[^/]+\/)?[^/]+)\/?(.*)$/.exec(source);
    const directory = createRequire(importer ?? join(app.root, 'one.js')).resolve.paths(source)
      .map((base) => join(base, name)).find((candidate) => existsSync(candidate));
    if (!directory) return null;
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    let target = manifest.exports?.[path ? `./${path}` : '.'] ?? `./${path || manifest.main}`;
    while (typeof target === 'object') target = target.browser ?? target.default;
    return realpathSync(join(directory, target));
  },
};
const rollupInput = (input, warnings = []) => ({
  input, plugins: [resolver, app.lyraHydrationPlugin()], onLog: (level, log) => { if (level === 'warn') warnings.push(log.message); },
});
async function rollupBuild(outputs, input = app.input('one', 'two')) {
  const warnings = [];
  const bundle = await rollup(rollupInput(input, warnings));
  try {
    return (await Promise.all(outputs.map((output) => bundle.generate({ format: 'es', ...output })))).map((result) => ({ ...result, warnings }));
  } finally {
    await bundle.close();
  }
}

for (const [name, output, names = ['one', 'two']] of [
  ['two pages', {}],
  ['a page without hydration first', {}, ['two', 'one']],
  ['a manualChunks function for Lit and the rest', { manualChunks: litAndVendor }],
  ['a manualChunks object', { manualChunks: { vendor: ['dependency', 'lit'] } }],
  ['output below lit/', { chunkFileNames: 'lit/[name]-[hash].js' }],
  ['one file per module', { preserveModules: true }],
  ['Lit imported before hydration', {}, ['late']],
]) test(`Rollup: ${name}`, async () => assertHydrates((await rollupBuild([output], app.input(...names)))[0], names));

test('Rollup accepts output.file and keeps the object form of parallel and watched outputs', async () => {
  writeFileSync(join(app.root, 'plain.js'), "import '@aceshooting/lyra-ui/hydration.js';\nimport './element.js';\n");
  assertHydrates((await rollupBuild([{ file: 'out/bundle.js' }], join(app.root, 'plain.js')))[0], ['plain']);
  const outputs = ['first', 'second'].map((name) => ({ format: 'es', dir: join(scratch, name), manualChunks: { [name]: ['dependency'] } }));
  const results = await rollupBuild(outputs);
  assert.deepEqual(results.map(({ output }) => chunkOf(output, DEPENDENCY).split('-')[0]), ['first', 'second']);
  const seen = [];
  const report = { name: 'report', generateBundle(_options, bundle) { seen.push(chunkOf(Object.values(bundle), DEPENDENCY).split('-')[0]); } };
  const config = rollupInput(app.input('one', 'two'));
  const watcher = watch({ ...config, plugins: [...config.plugins, report], output: outputs });
  try {
    await new Promise((resolve, reject) => watcher.on('event', ({ code, error }) => { if (code === 'END') resolve(); else if (code === 'ERROR') reject(error); }));
  } finally {
    await watcher.close();
  }
  assert.deepEqual(seen.sort(), ['first', 'second']);
  await assert.rejects(rollupBuild([{ manualChunks: { first: ['dependency'], second: ['dependency'] } }]), /already in the "first" chunk/);
});

test('warns when a chunk option separates the support, or a part of it, from Lit', async () => {
  const framework = /\/lit(?:-html|-element)?\//;
  for (const [manualChunks, support] of [
    [(id) => (framework.test(id) ? 'framework' : 'everything'), /one\.js/],
    [(id) => (id.includes('hydrate-lit-html') ? 'part' : framework.test(id) || id.includes('hydrate-support') ? 'framework' : undefined), /part-\S+/],
  ]) {
    const warnings = (await rollupBuild([{ manualChunks }]))[0].warnings.join('\n');
    assert.match(warnings, new RegExp(`${support.source} \\(Lit's hydration support\\) and framework-\\S+ \\(Lit\\) import each other`));
  }
});

test('the guide names the plugin and repeats no module expression', () => {
  const guide = readFileSync(join(packageDir, 'llms/shared/frameworks-and-ssr.md'), 'utf8');
  // The plugin resolves the entry to the support, which is right while the entry does nothing else.
  assert.deepEqual(readFileSync(join(packageDir, 'src/hydration.ts'), 'utf8').match(/^(?!\/\/).+$/gm), ["import '@lit-labs/ssr-client/lit-element-hydrate-support.js';"]);
  assert.match(guide, /@aceshooting\/lyra-ui\/vite\/hydration\.js/);
  assert.doesNotMatch(guide, /node_modules\[/);
});
