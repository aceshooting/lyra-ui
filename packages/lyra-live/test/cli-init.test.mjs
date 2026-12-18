import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cli = fileURLToPath(new URL('../bin/lyra-live.mjs', import.meta.url));
const scratchRoot = fileURLToPath(new URL('../.test-output/', import.meta.url));
const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

const SERVER_FILES = ['.env.example', 'README.md', 'history-store.mjs', 'index.html', 'main.js', 'package.json', 'sample-tool.mjs', 'server.mjs', 'vite.config.js'];
const BROWSER_FILES = ['README.md', 'index.html', 'main.js', 'package.json', 'vite.config.js'];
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
  assert.match(files['README.md'], /OLLAMA_ORIGINS/u);
  assert.match(files['README.md'], /--allowed-origins/u);
  assert.match(files['README.md'], /sessionStorage/u);
  assert.doesNotMatch(files['main.js'], /server\.js|history-store/u, 'no server code in the browser starter');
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
  for (const args of [['init', 'app', '--mode', 'desktop'], ['init', 'a', 'b'], ['init', '--mode'], ['init', '--color', 'red'], ['deploy'], ['check-server']]) {
    const result = run(...args);
    assert.equal(result.status, 2, `${args.join(' ')} exits 2`);
    assert.match(result.stderr, /lyra-live init \[directory\] \[--mode server\|browser\]/u, `${args.join(' ')} prints usage`);
    assert.equal(result.stdout, '');
  }
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /lyra-live check-server <url>/u);
});

test('the server starter imports only public lyra-live and lyra-gen subpaths, node builtins and its own files', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
  for (const name of ['server.mjs', 'history-store.mjs', 'sample-tool.mjs']) {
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
  for (const id of ['anthropic', 'openai', 'mistral', 'gemini', 'ovh', 'ollama', 'vllm']) assert.ok(server.includes(`'${id}'`), `server.mjs configures ${id}`);
  for (const name of ['LYRA_LIVE_OLLAMA_URL', 'LYRA_LIVE_VLLM_URL', 'LYRA_LIVE_DEFAULT_PROVIDER', 'LYRA_LIVE_ANTHROPIC_VERSION']) assert.ok(server.includes(name), name);
  for (const name of ['server.mjs', 'history-store.mjs', 'sample-tool.mjs', 'main.js', 'vite.config.js']) {
    const check = spawnSync(process.execPath, ['--check', join(base, name)], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${name}: ${check.stderr}`);
  }
}));

test('.env.example documents every variable with empty or obviously fake values', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
  const env = await readFile(join(base, '.env.example'), 'utf8');
  const entries = env.split('\n').filter(line => /^[A-Z_]+=/u.test(line)).map(line => line.split('='));
  const names = entries.map(([name]) => name);
  for (const provider of ['ANTHROPIC', 'OPENAI', 'MISTRAL', 'GEMINI', 'OVH']) assert.ok(names.includes(`LYRA_LIVE_${provider}_API_KEY`), provider);
  for (const name of ['LYRA_LIVE_OLLAMA_URL', 'LYRA_LIVE_VLLM_URL', 'LYRA_LIVE_DEFAULT_PROVIDER', 'LYRA_LIVE_ANTHROPIC_VERSION']) assert.ok(env.includes(name), name);
  for (const [name, value = ''] of entries) {
    if (name.endsWith('_API_KEY')) assert.equal(value, '', `${name} ships empty`);
  }
  assert.doesNotMatch(env, /sk-[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10}|[A-Za-z0-9_-]{32,}/u, 'nothing key-shaped');
}));

test('the JSON-file history store is bounded, atomic and safe against hostile ids', () => scratch(async base => {
  assert.equal(run('init', base).status, 0);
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
  await store.delete('conversation-c');
  assert.deepEqual(await store.read('conversation-c'), []);
  assert.deepEqual((await readdir(directory)).sort(), ['conversation-b.json'], 'no temporary files are left behind');
  await assert.rejects(store.append(record('../escape-id', 6)), /conversation id/u);
  assert.deepEqual(await store.read('../../etc'), []);
  await Promise.all([1, 2, 3, 4].map(n => store.append(record('conversation-d', 10 + n))));
  assert.equal((await store.read('conversation-d')).length, 2, 'concurrent appends are serialized');
}));
