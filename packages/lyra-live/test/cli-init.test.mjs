import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { peerPin } from '../bin/init.mjs';

const cli = fileURLToPath(new URL('../bin/lyra-live.mjs', import.meta.url));
const scratchRoot = fileURLToPath(new URL('../.test-output/', import.meta.url));
const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

const SERVER_FILES = ['.env.example', '.gitignore', 'README.md', 'address.mjs', 'check.mjs', 'history-store.mjs', 'index.html', 'main.js', 'package.json', 'sample-tool.mjs', 'server.mjs', 'vite.config.js'];
const BROWSER_FILES = ['.gitignore', 'README.md', 'index.html', 'main.js', 'package.json', 'style.css', 'vite.config.js'];
const SCRIPTED_FILES = ['.gitignore', 'README.md', 'demo.js', 'index.html', 'main.js', 'package.json', 'style.css', 'vite.config.js'];
const SMOKE_FILES = ['playwright.config.ts', 'tests/smoke.spec.ts'];
/** Model-id shapes of the supported providers; templates take model ids from the environment or the provider's list. */
const MODEL_ID = /\b(?:claude|gpt|o\d|gemini|mistral|magistral|codestral|llama|qwen|deepseek|phi|gemma)-[\w.-]*\d/iu;

async function scratch(run) {
  await mkdir(scratchRoot, { recursive: true });
  const base = await mkdtemp(join(scratchRoot, 'init-'));
  try { await run(base); } finally { await rm(base, { recursive: true, force: true }); }
}

async function readAll(directory, files) {
  return Object.fromEntries(await Promise.all(files.map(async name => [name, await readFile(join(directory, name), 'utf8')])));
}

test('init --mode server writes the server starter with pinned versions and no placeholders', () => scratch(async base => {
  const target = join(base, 'app');
  const result = run('init', target, '--mode', 'server');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.directory, target);
  assert.deepEqual([...report.files].sort(), SERVER_FILES);
  assert.match(report.next, /npm install/u);
  assert.deepEqual((await readdir(target)).sort(), SERVER_FILES);
  const files = await readAll(target, SERVER_FILES);
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text, /__LYRA_[A-Z_]+__/u, `${name} has no placeholder left`);
    assert.doesNotMatch(text, MODEL_ID, `${name} names no model id`);
  }
  const pkg = JSON.parse(files['package.json']);
  assert.equal(pkg.dependencies['@aceshooting/lyra-live'], `^${metadata.version}`);
  assert.match(pkg.dependencies['@aceshooting/lyra-ui'], /^\^\d+\.\d+\.\d+$/u);
  assert.match(pkg.dependencies['@aceshooting/lyra-gen'], /^\^\d+\.\d+\.\d+$/u);
  assert.match(files['index.html'], /<lr-live-chat[^>]*mode="server"[^>]*endpoint="\/api\/live"/u);
}));

test('init --mode browser writes a static BYOK page offering hosted and local presets', () => scratch(async base => {
  const target = join(base, 'browser-app');
  const result = run('init', target, '--mode', 'browser');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual((await readdir(target)).sort(), BROWSER_FILES);
  const files = await readAll(target, BROWSER_FILES);
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text, /__LYRA_[A-Z_]+__/u, `${name} has no placeholder left`);
    assert.doesNotMatch(text, MODEL_ID, `${name} names no model id`);
  }
  assert.match(files['index.html'], /<lr-live-chat[^>]*mode="browser"/u);
  for (const preset of ['anthropic', 'openai', 'mistral', 'gemini', 'ollama', 'vllm', 'custom']) assert.match(files['main.js'], new RegExp(`'${preset}'`, 'u'));
  for (const serverOnly of ['deepseek', 'kimi']) assert.doesNotMatch(files['main.js'], new RegExp(`'${serverOnly}'`, 'u'), `browser starter excludes no-CORS preset ${serverOnly}`);
  assert.match(files['README.md'], /OLLAMA_ORIGINS/u);
  assert.match(files['README.md'], /--allowed-origins/u);
  assert.match(files['README.md'], /sessionStorage/u);
  assert.doesNotMatch(files['main.js'], /server\.js|history-store/u, 'no server code in the browser starter');
  assert.match(files['main.js'], /import\('@aceshooting\/lyra-live\/live-chat\.js'\)/u, 'the element loads lazily');
  assert.doesNotMatch(files['main.js'], /^import '@aceshooting\/lyra-live/mu, 'no eager element import');
  assert.match(files['README.md'], /vite preview --host 127\.0\.0\.1 --strictPort/u);
  assert.match(files['README.md'], /Playwright/u);
}));

test('init defaults to server mode in ./lyra-live-app and refuses to overwrite', () => scratch(async base => {
  const first = spawnSync(process.execPath, [cli, 'init'], { cwd: base, encoding: 'utf8' });
  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.deepEqual((await readdir(join(base, 'lyra-live-app'))).sort(), SERVER_FILES);
  await writeFile(join(base, 'lyra-live-app', 'main.js'), 'keep');
  const second = spawnSync(process.execPath, [cli, 'init'], { cwd: base, encoding: 'utf8' });
  assert.equal(second.status, 1);
  const report = JSON.parse(second.stdout);
  assert.equal(report.ok, false);
  assert.equal(report.diagnostics[0].code, 'init.exists');
  assert.equal(await readFile(join(base, 'lyra-live-app', 'main.js'), 'utf8'), 'keep');
}));

test('a partial earlier scaffold is refused before any file is written', () => scratch(async base => {
  await writeFile(join(base, 'README.md'), 'mine');
  const result = run('init', base, '--mode', 'browser');
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).diagnostics[0].code, 'init.exists');
  assert.deepEqual(await readdir(base), ['README.md']);
}));

test('bad arguments exit 2 with usage on stderr', () => {
  for (const args of [['init', 'app', '--mode', 'desktop'], ['init', 'a', 'b'], ['init', '--mode'], ['init', '--color', 'red'], ['deploy'], [], ['check-server'],
    ['init', '--mode', 'server', '--mode', 'server'], ['init', '--smoke', '--smoke'],
    ['check-server', 'https://user:password@example.com/'], ['check-server', 'http://fake.test/?a=1'], ['check-server', 'http://fake.test/#a']]) {
    const result = run(...args);
    assert.equal(result.status, 2, `${args.join(' ')} exits 2`);
    assert.match(result.stderr, /lyra-live init \[directory\] \[--mode server\|browser\|scripted\]/u, `${args.join(' ')} prints usage`);
    assert.equal(result.stdout, '');
  }
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /lyra-live check-server <url>/u);
  assert.match(help.stdout, /1 when one fails and 3 when the\s+server wants credentials/u);
});

test('a target that cannot be written is reported as JSON without its path', () => scratch(async base => {
  await writeFile(join(base, 'file'), '');
  for (const target of [join('file', 'app'), 'x'.repeat(300)]) {
    const result = run('init', join(base, target));
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).diagnostics[0].code, 'cli.failed');
    assert.equal(result.stdout.includes(base), false);
  }
}));

test('a starter pins the declared range, else the installed version, else latest', async () => {
  const pin = (range, name = '@aceshooting/lyra-ui') => peerPin({ peerDependencies: { [name]: range } }, name);
  assert.deepEqual([await pin('^40.1.2'), await pin('~40.1.2'), await pin('40.1.2')], ['^40.1.2', '~40.1.2', '^40.1.2']);
  assert.match(await pin('workspace:^'), /^\^\d+\.\d+\.\d+$/u);
  assert.equal(await pin('workspace:^', '@aceshooting/not-installed'), 'latest');
  assert.equal(await peerPin({}, '@aceshooting/not-installed'), 'latest');
});

test('the server starter imports only public lyra-live and lyra-gen subpaths, node builtins and its own files', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
  for (const name of ['server.mjs', 'address.mjs', 'check.mjs', 'history-store.mjs', 'sample-tool.mjs']) {
    const text = await readFile(join(base, name), 'utf8');
    const specifiers = [...text.matchAll(/^import\s[^'"]*'([^']+)'/gmu)].map(match => match[1]);
    assert.ok(specifiers.length > 0, `${name} imports something`);
    for (const specifier of specifiers) {
      assert.match(specifier, /^(?:node:[a-z/_]+|\.\/[\w-]+\.mjs|@aceshooting\/lyra-(?:live|gen)\/[\w-]+\.js)$/u, `${name}: ${specifier}`);
    }
  }
  const server = await readFile(join(base, 'server.mjs'), 'utf8');
  assert.match(server, /from '@aceshooting\/lyra-live\/server\.js'/u);
  assert.match(server, /from '@aceshooting\/lyra-live\/open-data\.js'/u);
  for (const id of ['anthropic', 'openai', 'mistral', 'deepseek', 'kimi', 'gemini', 'ovh', 'ollama', 'vllm']) assert.ok(server.includes(`'${id}'`), `server.mjs configures ${id}`);
  for (const name of ['LYRA_LIVE_OLLAMA_URL', 'LYRA_LIVE_VLLM_URL', 'LYRA_LIVE_DEFAULT_PROVIDER', 'LYRA_LIVE_ANTHROPIC_VERSION']) assert.ok(server.includes(name), name);
  for (const name of ['server.mjs', 'address.mjs', 'check.mjs', 'history-store.mjs', 'sample-tool.mjs', 'main.js', 'vite.config.js']) {
    const check = spawnSync(process.execPath, ['--check', join(base, name)], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${name}: ${check.stderr}`);
  }
}));

test('.env.example documents every variable with empty or obviously fake values', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
  const env = await readFile(join(base, '.env.example'), 'utf8');
  const entries = env.split('\n').filter(line => /^[A-Z_]+=/u.test(line)).map(line => line.split('='));
  const names = entries.map(([name]) => name);
  for (const provider of ['ANTHROPIC', 'OPENAI', 'MISTRAL', 'DEEPSEEK', 'KIMI', 'GEMINI', 'OVH']) assert.ok(names.includes(`LYRA_LIVE_${provider}_API_KEY`), provider);
  for (const name of ['LYRA_LIVE_OLLAMA_URL', 'LYRA_LIVE_VLLM_URL', 'LYRA_LIVE_DEFAULT_PROVIDER', 'LYRA_LIVE_ANTHROPIC_VERSION']) assert.ok(env.includes(name), name);
  for (const [name, value = ''] of entries) {
    if (name.endsWith('_API_KEY')) assert.equal(value, '', `${name} ships empty`);
  }
  assert.doesNotMatch(env, /sk-[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10}|[A-Za-z0-9_-]{32,}/u, 'nothing key-shaped');
}));

test('the JSON-file history store is bounded, atomic and safe against hostile ids', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
  // Where an install would put this package.
  await mkdir(join(base, 'node_modules/@aceshooting'), { recursive: true });
  await symlink(fileURLToPath(new URL('../', import.meta.url)), join(base, 'node_modules/@aceshooting/lyra-live'), 'dir');
  const { jsonFileConversationStore } = await import(pathToFileURL(join(base, 'history-store.mjs')).href);
  const directory = join(base, 'history');
  const store = jsonFileConversationStore({ directory, maxConversations: 2, maxRecordsPerConversation: 2 });
  const record = (conversationId, n, mode = 'hosted') => ({
    id: `record-${conversationId}-${n}`, conversationId, createdAt: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(), mode,
    provider: 'fake', model: 'model-a', prompt: `prompt ${n}`, reply: 'ok', dashboards: [], toolCalls: [],
    usage: { input: 1, output: 1 }, usageSource: 'provider', outcome: 'ok', costUsd: 0.5,
  });
  await store.append(record('conversation-a', 1));
  await store.append(record('conversation-a', 2));
  await store.append(record('conversation-a', 3));
  assert.deepEqual((await store.read('conversation-a')).map(r => r.prompt), ['prompt 2', 'prompt 3'], 'keeps the newest records');
  await store.append(record('conversation-b', 4, 'byok'));
  await store.append(record('conversation-c', 5));
  const listed = await store.list({ limit: 10, offset: 0 });
  assert.deepEqual(listed.map(s => s.conversationId), ['conversation-c', 'conversation-b'], 'evicts the oldest conversation, newest first');
  assert.deepEqual(listed[0], {
    conversationId: 'conversation-c', createdAt: '2026-01-01T00:05:00.000Z', updatedAt: '2026-01-01T00:05:00.000Z', mode: 'hosted',
    provider: 'fake', model: 'model-a', firstPrompt: 'prompt 5', turns: 1, costUsd: 0.5,
  });
  assert.deepEqual((await store.list({ limit: 10, offset: 0, mode: 'byok' })).map(s => s.conversationId), ['conversation-b']);
  assert.deepEqual((await store.list({ limit: 1, offset: 1 })).map(s => s.conversationId), ['conversation-b']);
  assert.deepEqual(JSON.parse(await store.export('conversation-c')).map(r => r.id), ['record-conversation-c-5']);
  await store.append({ ...record('conversation-c', 6), costUsd: Number.MAX_VALUE });
  await store.append({ ...record('conversation-c', 7), costUsd: Number.MAX_VALUE });
  assert.equal('costUsd' in (await store.list({ limit: 1, offset: 0 }))[0], false, 'a sum JSON cannot hold is left out');
  if (process.platform !== 'win32') {
    assert.equal((await stat(directory)).mode & 0o777, 0o700);
    assert.equal((await stat(join(directory, 'conversation-c.json'))).mode & 0o777, 0o600);
  }
  await store.delete('conversation-c');
  assert.deepEqual(await store.read('conversation-c'), []);
  assert.deepEqual((await readdir(directory)).sort(), ['conversation-b.json'], 'no temporary files are left behind');
  await assert.rejects(store.append(record('../escape-id', 6)), /conversation id/u);
  assert.deepEqual(await store.read('../../etc'), []);
  await Promise.all([1, 2, 3, 4].map(n => store.append(record('conversation-d', 10 + n))));
  assert.equal((await store.read('conversation-d')).length, 2, 'concurrent appends are serialized');
}));

test('the package name comes from the target directory, sanitized to a valid npm name', () => scratch(async base => {
  const cases = [['My Cool_App', 'my-cool_app'], ['.Hidden--Dir', 'hidden-dir'], ['Ünï Code!', 'n-code'], ['___', 'lyra-live-app']];
  for (const mode of ['server', 'browser', 'scripted']) {
    for (const [directory, expected] of cases) {
      const target = join(base, mode, directory);
      assert.equal(run('init', target, '--mode', mode).status, 0);
      const name = JSON.parse(await readFile(join(target, 'package.json'), 'utf8')).name;
      assert.equal(name, expected, `${mode}: ${directory}`);
      assert.match(name, /^[a-z0-9][a-z0-9._~-]*$/u);
    }
  }
}));

test('every template ships a .gitignore that keeps dependencies, builds and env files out of git', () => scratch(async base => {
  for (const mode of ['server', 'browser', 'scripted']) {
    const target = join(base, mode);
    assert.equal(run('init', target, '--mode', mode).status, 0);
    const lines = (await readFile(join(target, '.gitignore'), 'utf8')).split('\n');
    for (const entry of ['node_modules', 'dist', '.env', '.env.*']) assert.ok(lines.includes(entry), `${mode} ignores ${entry}`);
  }
}));

test('--smoke writes a Playwright test with a fake provider, a key-containment check and a CSP check', () => scratch(async base => {
  const target = join(base, 'smoke-app');
  const result = run('init', target, '--mode', 'browser', '--smoke');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.deepEqual([...report.files].sort(), [...BROWSER_FILES, ...SMOKE_FILES].sort());
  assert.match(report.next, /npm test/u);
  const files = await readAll(target, [...BROWSER_FILES, ...SMOKE_FILES]);
  const pkg = JSON.parse(files['package.json']);
  assert.equal(pkg.scripts.test, 'playwright test');
  assert.match(pkg.devDependencies['@playwright/test'], /^\^\d+\.\d+\.\d+$/u);
  const spec = files['tests/smoke.spec.ts'];
  assert.match(spec, /page\.route\(/u);
  assert.match(spec, /test-key-not-real/u);
  assert.match(spec, /content security policy/iu);
  assert.doesNotMatch(spec, /\bsk-[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10}/u, 'only a fake key');
  assert.match(files['playwright.config.ts'], /vite preview --host 127\.0\.0\.1 .*--strictPort/u);
  for (const text of Object.values(files)) assert.doesNotMatch(text, /__LYRA_[A-Z_]+__|__PACKAGE_NAME__/u);
}));

test('--smoke without --mode browser or scripted is a usage error and writes nothing', () => scratch(async base => {
  const result = run('init', join(base, 'x'), '--smoke');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--smoke needs --mode browser or scripted/u);
  assert.deepEqual(await readdir(base), []);
}));

test('--local-tarballs pins the three packages to file: tarballs, newest version first', () => scratch(async base => {
  // JSON escapes a quote and a backslash; `$&` is special in a replacement string.
  const tarballs = join(base, process.platform === 'win32' ? 'tar $& balls' : 'tar "$&\\ balls');
  await mkdir(tarballs);
  for (const name of ['aceshooting-lyra-ui-38.0.0.tgz', 'aceshooting-lyra-ui-9.1.0.tgz', 'aceshooting-lyra-gen-2.3.1.tgz', 'aceshooting-lyra-live-0.1.0.tgz', 'other.tgz']) await writeFile(join(tarballs, name), '');
  for (const mode of ['server', 'browser', 'scripted']) {
    const target = join(base, `pinned-${mode}`);
    const result = run('init', target, '--mode', mode, '--local-tarballs', tarballs);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const { dependencies } = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'));
    assert.equal(dependencies['@aceshooting/lyra-ui'], `file:${join(tarballs, 'aceshooting-lyra-ui-38.0.0.tgz')}`);
    assert.equal(dependencies['@aceshooting/lyra-gen'], `file:${join(tarballs, 'aceshooting-lyra-gen-2.3.1.tgz')}`);
    assert.equal(dependencies['@aceshooting/lyra-live'], `file:${join(tarballs, 'aceshooting-lyra-live-0.1.0.tgz')}`);
  }
}));

test('--local-tarballs with a missing tarball or directory is a usage error and writes nothing', () => scratch(async base => {
  const tarballs = join(base, 'tarballs');
  await mkdir(tarballs);
  await writeFile(join(tarballs, 'aceshooting-lyra-ui-38.0.0.tgz'), '');
  const partial = run('init', join(base, 'a'), '--local-tarballs', tarballs);
  assert.equal(partial.status, 2);
  assert.match(partial.stderr, /no aceshooting-lyra-gen-/u);
  const missing = run('init', join(base, 'b'), '--local-tarballs', join(base, 'nope'));
  assert.equal(missing.status, 2);
  assert.deepEqual((await readdir(base)).sort(), ['tarballs']);
}));

test('the browser page ships a policy that covers the offered providers without inline styles or scripts', () => scratch(async base => {
  assert.equal(run('init', base, '--mode', 'browser').status, 0);
  const html = await readFile(join(base, 'index.html'), 'utf8');
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/u)?.[1] ?? '';
  const directives = Object.fromEntries(policy.split(';').map(part => part.trim().split(/\s+/u)).map(([name, ...values]) => [name, values]));
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.deepEqual(directives['style-src'], ["'self'"]);
  assert.deepEqual(directives['img-src'], ["'self'", 'data:', 'blob:']);
  assert.deepEqual(directives['worker-src'], ["'self'", 'blob:']);
  const origins = directives['connect-src'];
  assert.equal(origins[0], "'self'");
  for (const origin of ['http://localhost:11434', 'http://localhost:8000', 'https://api.anthropic.com', 'https://api.openai.com', 'https://api.mistral.ai', 'https://generativelanguage.googleapis.com', 'https://oai.endpoints.kepler.ai.cloud.ovh.net']) assert.ok(origins.includes(origin), origin);
  for (const excluded of ['https://api.deepseek.com', 'https://api.moonshot.ai']) assert.equal(origins.includes(excluded), false, `browser CSP excludes no-CORS origin ${excluded}`);
  assert.doesNotMatch(html, /<style|\sstyle=|unsafe-inline|<script(?![^>]*\ssrc=)/u);
  assert.match(await readFile(join(base, 'vite.config.js'), 'utf8'), /apply: 'serve'/u, 'the dev server drops the tag');
}));

test('init --mode scripted writes an offline choice-tree app with no key, backend or external host', () => scratch(async base => {
  const target = join(base, 'scripted-app');
  const result = run('init', target, '--mode', 'scripted');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.deepEqual([...report.files].sort(), SCRIPTED_FILES);
  assert.match(report.next, /no model, key or backend/u);
  assert.deepEqual((await readdir(target)).sort(), SCRIPTED_FILES);
  const files = await readAll(target, SCRIPTED_FILES);
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text, /__LYRA_[A-Z_]+__|__PACKAGE_NAME__/u, `${name} has no placeholder left`);
    assert.doesNotMatch(text, MODEL_ID, `${name} names no model id`);
  }
  assert.match(files['index.html'], /<lr-live-chat[^>]*mode="scripted"/u);
  assert.doesNotMatch(files['index.html'], /<style|\sstyle=|unsafe-inline|<script(?![^>]*\ssrc=)/u);
  const policy = files['index.html'].match(/http-equiv="Content-Security-Policy" content="([^"]+)"/u)?.[1] ?? '';
  const directives = Object.fromEntries(policy.split(';').map(part => part.trim().split(/\s+/u)).map(([name, ...values]) => [name, values]));
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.deepEqual(directives['style-src'], ["'self'"]);
  assert.deepEqual(directives['connect-src'], ["'self'"], 'scripted starter permits no off-origin network host');
  assert.doesNotMatch(files['main.js'], /server\.js|history-store|providers\.js|anthropic|openai/u);
  assert.match(files['main.js'], /import\('@aceshooting\/lyra-live\/live-chat\.js'\)/u);
  for (const name of ['demo.js', 'main.js', 'vite.config.js']) {
    const check = spawnSync(process.execPath, ['--check', join(target, name)], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${name}: ${check.stderr}`);
  }
}));

test('init --mode scripted --smoke adds an offline Playwright smoke test', () => scratch(async base => {
  const target = join(base, 'scripted-smoke');
  const result = run('init', target, '--mode', 'scripted', '--smoke');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.deepEqual([...report.files].sort(), [...SCRIPTED_FILES, ...SMOKE_FILES].sort());
  assert.match(report.next, /npm test/u);
  const files = await readAll(target, [...SCRIPTED_FILES, ...SMOKE_FILES]);
  const pkg = JSON.parse(files['package.json']);
  assert.equal(pkg.scripts.test, 'playwright test');
  assert.match(pkg.devDependencies['@playwright/test'], /^\^\d+\.\d+\.\d+$/u);
  const spec = files['tests/smoke.spec.ts'];
  assert.match(spec, /Show sales/u);
  assert.match(spec, /Show costs/u);
  assert.match(spec, /isOffOrigin/u);
  assert.match(spec, /url\.origin !== APP_ORIGIN/u);
  assert.match(spec, /content security policy/iu);
  assert.doesNotMatch(spec, /api\.openai\.com|FAKE_KEY/u);
  assert.match(files['playwright.config.ts'], /vite preview --host 127\.0\.0\.1 .*--strictPort/u);
  for (const text of Object.values(files)) assert.doesNotMatch(text, /__LYRA_[A-Z_]+__|__PACKAGE_NAME__/u);
}));

test('the README scripted quickstart stays compact and the scripted starter produces valid peer-free dashboards', async () => {
  const templatePath = new URL('../bin/templates/scripted/demo.js', import.meta.url);
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const section = readme.match(/## Quickstart: scripted[\s\S]*?```html\n([\s\S]*?)\n```/u)?.[1] ?? '';
  assert.ok(section.length > 0, 'README has a scripted embed snippet');
  assert.ok(section.split('\n').length <= 40, `README scripted embed stays short (<= 40 lines, got ${section.split('\n').length})`);
  assert.match(readme, /bin\/templates\/scripted\/demo\.js/u, 'README points to the full starter example');

  const { tree, step } = await import(templatePath.href);
  const { liveDashboardCatalog } = await import('@aceshooting/lyra-gen/catalog.js');
  const { validateView } = await import('@aceshooting/lyra-gen');
  const { scriptedTransport } = await import('../dist/scripted-transport.js');
  const transport = scriptedTransport({ tree, catalog: liveDashboardCatalog, step, thinkMs: 0 });
  assert.deepEqual(transport.choices().map(c => c.label), ['Show sales', 'Show costs']);

  const collectTypes = node => [node.type, ...(node.children ?? []).flatMap(collectTypes)];
  for (const choice of ['sales', 'costs']) {
    const result = step({ step: choice, history: ['start', choice] });
    assert.ok(result.reply.length > 0 && result.title.length > 0 && result.view?.root, `${choice} has reply, title and view`);
    const validation = validateView({
      version: '1',
      catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version },
      surfaceId: 'lyra-live',
      revision: 1,
      root: result.view.root,
    }, liveDashboardCatalog);
    assert.equal(validation.ok, true, `${choice} view is valid: ${JSON.stringify(validation.diagnostics)}`);
    const roles = new Set(collectTypes(result.view.root));
    for (const required of ['board', 'metric-row', 'stat', 'panel', 'chart', 'table']) {
      assert.ok(roles.has(required), `${choice} view includes ${required}`);
    }
    assert.equal(roles.has('series-chart'), false, `${choice} view uses chart without an optional peer`);
  }
  assert.equal(step({ step: 'start', history: ['start'] }).view, null);
});
