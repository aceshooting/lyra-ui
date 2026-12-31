/** The server starter as scaffolded by `init`: its JSON-file store and its loopback-only `authorize`, run for real. */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageDirectory = fileURLToPath(new URL('../', import.meta.url));
const scratchRoot = join(packageDirectory, '.test-output');

/** Scaffold the server starter with this package linked the way an install would place it. */
async function scaffold(run) {
  await mkdir(scratchRoot, { recursive: true });
  const base = await mkdtemp(join(scratchRoot, 'starter-'));
  try {
    const result = spawnSync(process.execPath, [join(packageDirectory, 'bin/lyra-live.mjs'), 'init', base], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    await mkdir(join(base, 'node_modules/@aceshooting'), { recursive: true });
    await symlink(packageDirectory, join(base, 'node_modules/@aceshooting/lyra-live'), 'dir');
    await run(base);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

async function openStore(base, options = {}) {
  const { jsonFileConversationStore } = await import(pathToFileURL(join(base, 'history-store.mjs')).href);
  return jsonFileConversationStore({ directory: join(base, 'history'), ...options });
}

const record = (conversationId, createdAt = '2026-01-01T00:00:00.000Z') => ({
  id: `record-${conversationId}`, conversationId, createdAt, mode: 'hosted', provider: 'fake', model: 'model-a', prompt: `prompt of ${conversationId}`, reply: 'ok',
  dashboards: [], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider', outcome: 'ok',
});
const all = { limit: 10, offset: 0 };
const ids = summaries => summaries.map(summary => summary.conversationId);

test('the store orders and evicts by when it stored a turn, whatever createdAt claims', () => scaffold(async base => {
  const store = await openStore(base, { maxConversations: 2 });
  await store.append(record('conversation-future', '2099-01-01T00:00:00.000Z'));
  await store.append(record('conversation-b', '2026-01-02T00:00:00.000Z'));
  assert.deepEqual(ids(await store.list(all)), ['conversation-b', 'conversation-future']);
  await store.append(record('conversation-old', '1999-01-01T00:00:00.000Z'));
  assert.deepEqual(ids(await store.list(all)), ['conversation-old', 'conversation-b'], 'the record stored first is the one dropped');
  const reopened = await openStore(base, { maxConversations: 2 });
  assert.deepEqual(ids(await reopened.list(all)), ['conversation-old', 'conversation-b'], 'the order survives a restart');
}));

test('a new conversation without room is refused and not kept', () => scaffold(async base => {
  const store = await openStore(base, { maxConversations: 1 });
  // A folder with the name of a stored conversation cannot be removed like a file.
  await mkdir(join(base, 'history/conversation-stuck.json'), { recursive: true });
  await assert.rejects(store.append(record('conversation-new')));
  assert.deepEqual(await store.read('conversation-new'), []);
  await rm(join(base, 'history/conversation-stuck.json'), { recursive: true });
  await store.append(record('conversation-new'));
  await mkdir(join(base, 'history/conversation-stuck.json'));
  await store.append(record('conversation-new'));
  assert.equal((await store.read('conversation-new')).length, 2, 'a further turn needs no room');
}));

test('a refused new conversation costs no stored one, and a limit below one keeps one', () => scaffold(async base => {
  const kept = ['conversation-a', 'conversation-b', 'conversation-c'];
  const stuck = join(base, 'history/conversation-stuck.json');
  for (const stuckAt of [0, 4_000_000_000]) {
    const wide = await openStore(base);
    for (const id of kept) await wide.append(record(id));
    await mkdir(stuck, { recursive: true });
    await utimes(stuck, stuckAt, stuckAt);
    const narrow = await openStore(base, { maxConversations: 0 });
    await assert.rejects(narrow.append(record('conversation-new')), /cannot be removed/u);
    assert.deepEqual(ids(await narrow.list(all)), kept.toReversed());
    await rm(stuck, { recursive: true });
    await narrow.append(record('conversation-new'));
    assert.deepEqual(await readdir(join(base, 'history')), ['conversation-new.json']);
    await narrow.delete('conversation-new');
  }
}));

test('what a crash left of dropped conversations is deleted by its owner or before the next write', () => scaffold(async base => {
  const folder = join(base, 'history');
  const aside = name => writeFile(join(folder, `.${name}.evicted`), JSON.stringify({ owner: 'ada', records: [record(name)] }));
  await mkdir(folder);
  await aside('conversation-a');
  await aside('conversation-b');
  const store = await openStore(base);
  await store.delete('conversation-a', { owner: 'bob' });
  assert.equal((await readdir(folder)).length, 2);
  await store.delete('conversation-a', { owner: 'ada' });
  assert.deepEqual(await readdir(folder), ['.conversation-b.evicted']);
  assert.deepEqual(await store.list(all), []);
  await store.append(record('conversation-new'));
  assert.deepEqual(await readdir(folder), ['conversation-new.json']);
}));

test('the store keeps each owner\'s conversations apart and refuses to mix them', () => scaffold(async base => {
  const store = await openStore(base);
  const { LiveHistoryConflictError } = await import('../dist/history.js');
  const ada = { user: 'ada', org: 'acme' };
  await store.append(record('conversation-ada'), { owner: ada });
  await store.append(record('conversation-none'));
  assert.deepEqual(ids(await store.list(all, { owner: { ...ada } })), ['conversation-ada']);
  assert.deepEqual(ids(await store.list(all, { owner: 'bob' })), []);
  assert.deepEqual(ids(await store.list(all, { owner: null })), ['conversation-none']);
  assert.deepEqual(ids(await store.list(all)).sort(), ['conversation-ada', 'conversation-none'], 'no scope means every conversation');
  assert.equal((await store.read('conversation-ada', { owner: ada })).length, 1);
  assert.deepEqual(await store.read('conversation-ada', { owner: 'bob' }), []);
  assert.equal(await store.export('conversation-ada', { owner: 'bob' }), '[]');
  await store.delete('conversation-ada', { owner: 'bob' });
  assert.equal((await store.read('conversation-ada')).length, 1, 'another owner deletes nothing');
  await assert.rejects(store.append(record('conversation-ada'), { owner: 'bob' }), LiveHistoryConflictError);
  await assert.rejects(store.append(record('conversation-ada')), LiveHistoryConflictError);
  await store.append(record('conversation-ada'), { owner: ada });
  assert.equal((await store.read('conversation-ada', { owner: ada })).length, 2);
  await store.delete('conversation-ada', { owner: ada });
  assert.deepEqual(await store.read('conversation-ada'), []);
}));

test('a conversation keeps the mode of its first turn even when appends overlap', () => scaffold(async base => {
  const store = await openStore(base);
  const { LiveHistoryConflictError } = await import('../dist/history.js');
  for (const mode of ['hosted', 'byok']) {
    const first = { ...record(`conversation-${mode}`), mode };
    const other = { ...first, mode: mode === 'hosted' ? 'byok' : 'hosted' };
    await Promise.all([store.append(first), assert.rejects(store.append(other), LiveHistoryConflictError)]);
    await store.append(first);
    assert.deepEqual((await store.read(first.conversationId)).map(turn => turn.mode), [mode, mode]);
  }
}));

test('files written before owners existed stay readable as unowned conversations', () => scaffold(async base => {
  await mkdir(join(base, 'history'));
  await writeFile(join(base, 'history/conversation-1.json'), JSON.stringify([record('conversation-1')]));
  const store = await openStore(base);
  assert.equal((await store.read('conversation-1')).length, 1);
  assert.deepEqual(ids(await store.list(all, { owner: null })), ['conversation-1']);
  assert.deepEqual(await store.read('conversation-1', { owner: 'ada' }), []);
}));

test('the store matches object owners regardless of key order and tolerates corrupt JSON files', () => scaffold(async base => {
  const store = await openStore(base, { maxConversations: 3 });
  await store.append(record('conversation-obj'), { owner: { user: 'ada', org: 'acme' } });
  // Reversed key order still matches the same owner.
  assert.equal((await store.read('conversation-obj', { owner: { org: 'acme', user: 'ada' } })).length, 1);
  assert.deepEqual(ids(await store.list(all, { owner: { org: 'acme', user: 'ada' } })), ['conversation-obj']);
  // One corrupt JSON file must not break list() or append().
  await writeFile(join(base, 'history/corrupt-file.json'), '{not-json');
  assert.deepEqual(ids(await store.list(all, { owner: { org: 'acme', user: 'ada' } })), ['conversation-obj']);
  await store.append(record('conversation-ok2'), { owner: { org: 'acme', user: 'ada' } });
  assert.equal((await store.read('conversation-ok2', { owner: { user: 'ada', org: 'acme' } })).length, 1);
}));

/** Start the scaffolded server on a free port with one unreachable local model server. */
async function serve(base) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: base,
    env: { PATH: process.env.PATH, LYRA_LIVE_PORT: '0', LYRA_LIVE_OLLAMA_URL: 'http://127.0.0.1:9/v1', LYRA_LIVE_OLLAMA_MODELS: 'local-a', LYRA_LIVE_HISTORY_DIR: join(base, 'history') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const port = await new Promise((resolve, reject) => {
    let output = '';
    const read = chunk => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:(\d+)\//u.exec(output);
      if (match) resolve(Number(match[1]));
    };
    child.stdout.setEncoding('utf8').on('data', read);
    child.stderr.setEncoding('utf8').on('data', read);
    child.on('exit', code => reject(new Error(`server exited with ${code}: ${output}`)));
  });
  return { port, stop: () => new Promise(resolve => child.once('exit', resolve) && child.kill()) };
}

function status(port, headers) {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: '/api/live/config', headers }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    }).on('error', reject).end();
  });
}

test('the starter admits direct loopback requests only', () => scaffold(async base => {
  const { port, stop } = await serve(base);
  try {
    for (const host of [`127.0.0.1:${port}`, 'localhost:5173', 'LOCALHOST', `[::1]:${port}`]) assert.equal(await status(port, { host }), 200, host);
    for (const host of ['app.example.com', 'localhost.example.com', '127.0.0.1.example.com', '192.168.1.10:8787']) assert.equal(await status(port, { host }), 401, `Host ${host}`);
    for (const [name, value] of [['x-forwarded-for', '203.0.113.7'], ['x-forwarded-host', 'app.example.com'], ['x-forwarded-proto', 'https'], ['x-real-ip', '203.0.113.7'], ['forwarded', 'for=203.0.113.7'], ['via', '1.1 proxy']]) {
      assert.equal(await status(port, { host: `127.0.0.1:${port}`, [name]: value }), 401, name);
    }
  } finally {
    await stop();
  }
}));

test('the Vite proxy and the check follow the address in .env', () => scaffold(async base => {
  await mkdir(join(base, 'node_modules/vite'));
  await writeFile(join(base, 'node_modules/vite/package.json'), '{"name":"vite","type":"module","exports":"./index.js"}');
  await writeFile(join(base, 'node_modules/vite/index.js'), 'export const defineConfig = config => config;');
  const read = "import('./vite.config.js').then(({ default: config }) => console.log(config.server.proxy['/api/live'], process.env.LYRA_LIVE_OPENAI_API_KEY))";
  const cases = [
    ['', {}, 'http://127.0.0.1:8787'], ['LYRA_LIVE_PORT=8788', {}, 'http://127.0.0.1:8788'], ['LYRA_LIVE_PORT=8788', { LYRA_LIVE_PORT: '8789' }, 'http://127.0.0.1:8789'],
    ['LYRA_LIVE_HOST=0.0.0.0', {}, 'http://127.0.0.1:8787'], ['LYRA_LIVE_HOST=::', {}, 'http://[::1]:8787'], ['LYRA_LIVE_HOST=192.0.2.1', {}, 'http://192.0.2.1:8787'],
  ];
  for (const [text, env, origin] of cases) {
    await writeFile(join(base, '.env'), `LYRA_LIVE_OPENAI_API_KEY=test-key-not-real\n${text}\n`);
    const { stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', read], { cwd: base, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    assert.equal(stdout.trim(), `${origin} undefined`, stderr);
  }
  await writeFile(join(base, '.env'), '');
  const { port, stop } = await serve(base);
  try {
    await writeFile(join(base, '.env'), `LYRA_LIVE_PORT=${port}\n`);
    const result = spawnSync(process.execPath, ['check.mjs', '--json'], { cwd: base, env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(JSON.parse(result.stdout).url, `http://127.0.0.1:${port}/api/live`);
  } finally {
    await stop();
  }
}));

test('an export holds the records without indentation', () => scaffold(async base => {
  const store = await openStore(base);
  const turn = { ...record('conversation-a'), toolCalls: [{ name: 'n', input: [0, 0, 0], isError: false }] };
  await store.append(turn);
  assert.equal(await store.export('conversation-a'), JSON.stringify([turn]));
}));

test('unrecognized and corrupt files are refused, skipped in list and eviction, and kept byte-identical', () => scaffold(async base => {
  const folder = join(base, 'history');
  await mkdir(folder, { recursive: true });
  const cases = [
    ['foreign-object1', Buffer.from('{"id":"foreign-object1","turns":[{"user":"keep me"}],"messages":[]}')],
    ['foreign-empty01', Buffer.from('{}')],
    ['foreign-extra01', Buffer.from('{"records":[],"turns":[]}')],
    ['foreign-array01', Buffer.from('[{"id":"foreign-array01","turns":[]}]')],
    ['corrupt-json001', Buffer.from('{not valid json')],
  ];
  const store = await openStore(base, { maxConversations: 2 });
  for (const [id, bytes] of cases) {
    const file = join(folder, `${id}.json`);
    await writeFile(file, bytes);
    await assert.rejects(store.read(id), /Unrecognized conversation file/u, `${id} read`);
    await assert.rejects(store.export(id), /Unrecognized conversation file/u, `${id} export`);
    await assert.rejects(store.append(record(id)), /Unrecognized conversation file/u, `${id} append`);
    await assert.rejects(store.delete(id), /Unrecognized conversation file/u, `${id} unscoped delete`);
    await assert.rejects(store.delete(id, { owner: null }), /Unrecognized conversation file/u, `${id} scoped delete`);
    assert.deepEqual(await readFile(file), bytes, `${id} must stay byte-identical`);
  }

  // Place foreign files both older and newer than real conversations; eviction must drop only
  // the oldest real conversations to hold maxConversations=2 while keeping every foreign file intact.
  await utimes(join(folder, 'foreign-object1.json'), 1_000_000, 1_000_000);
  await utimes(join(folder, 'corrupt-json001.json'), 4_000_000_000, 4_000_000_000);
  await store.append(record('conversation-1'));
  await store.append(record('conversation-2'));
  await store.append(record('conversation-3'));

  assert.deepEqual(ids(await store.list(all)), ['conversation-3', 'conversation-2']);
  assert.deepEqual(await store.read('conversation-1'), [], 'oldest real conversation was evicted');
  for (const [id, bytes] of cases) {
    assert.deepEqual(await readFile(join(folder, `${id}.json`)), bytes, `${id} survived eviction byte-identical`);
  }
}));
