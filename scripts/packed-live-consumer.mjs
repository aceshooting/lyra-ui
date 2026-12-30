import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { attwCommandArguments } from './packed-attw.mjs';
import { checkPackedGenGuideLinks, genTypedEntrypoints } from './packed-gen-consumer.mjs';
import { packedManifest } from './packed-tarball-input.mjs';

// Upgrades keep the peer-compatibility toolchain on the workspace's own pins.
const { toolchain } = JSON.parse(await readFile(new URL('./peer-compatibility-profiles.json', import.meta.url), 'utf8'));

export const REQUIRED_LIVE_FILES = Object.freeze([
  'package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'custom-elements.json',
  'bin/lyra-live.mjs', 'bin/check-server.mjs',
  'bin/templates/server/server.mjs', 'bin/templates/server/.env.example', 'bin/templates/browser/index.html',
  'bin/templates/scripted/index.html', 'bin/templates/scripted/demo.js',
  'docs/api.md', 'docs/protocol.md', 'docs/security.md',
  'protocol/chat-request.schema.json', 'protocol/event.schema.json', 'protocol/config.schema.json',
  'dist/index.js', 'dist/index.d.ts', 'dist/live-chat.js', 'dist/live-chat.d.ts',
  'dist/server.js', 'dist/server.d.ts', 'dist/protocol.js', 'dist/protocol.d.ts',
]);

/** Package and archive rules for the packed lyra-live; returns every typed entrypoint for ATTW. */
export function validatePackedLiveManifest(manifest, files, { uiVersion, genVersion }) {
  assert.equal(manifest.name, '@aceshooting/lyra-live');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.license, 'MIT');
  assert.deepEqual(manifest.publishConfig, { access: 'public' });
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const range of Object.values(manifest[section] ?? {})) assert.ok(!String(range).startsWith('workspace:'), 'lyra-live leaks a workspace range');
  }
  assert.ok([uiVersion, `^${uiVersion}`].includes(manifest.peerDependencies?.['@aceshooting/lyra-ui']), 'lyra-live must accept the packed public Lyra UI peer');
  assert.ok([genVersion, `^${genVersion}`].includes(manifest.peerDependencies?.['@aceshooting/lyra-gen']), 'lyra-live must accept the packed lyra-gen peer');
  assert.deepEqual(Object.keys(manifest.dependencies ?? {}).sort(), ['lit', 'tslib'], 'lyra-live ships no provider SDK');
  assert.deepEqual([...manifest.sideEffects].sort(), ['./dist/live-chat.js']);
  assert.equal(manifest.bin?.['lyra-live'], './bin/lyra-live.mjs');
  for (const required of REQUIRED_LIVE_FILES) assert.ok(files.includes(required), `lyra-live tarball is missing ${required}`);
  for (const file of files) {
    assert.ok(!/^(?:src|test|scripts)\/|\.(?:test|stories)\.|\.map$/u.test(file), `lyra-live tarball includes development artifact ${file}`);
    assert.ok(!/(?:^|\/)\.env$/u.test(file), `lyra-live tarball includes an environment file ${file}`);
    if (/(?:^|\/)fixtures\//u.test(file)) assert.ok(file.startsWith('protocol/fixtures/'), `lyra-live tarball includes an unreviewed fixture ${file}`);
  }
  return genTypedEntrypoints(manifest, files);
}

const LOAD = `import assert from 'node:assert/strict';
const definitions = new Map();
globalThis.customElements = { define(name, constructor) { definitions.set(name, constructor); }, get(name) { return definitions.get(name); } };
const root = await import('@aceshooting/lyra-live');
assert.equal(typeof root.runAgentTurn, 'function');
assert.equal(typeof root.createConnector, 'function');
assert.equal(definitions.size, 0, 'pure root registered a component');
const protocol = await import('@aceshooting/lyra-live/protocol.js');
assert.equal(typeof protocol.validateProtocolValue, 'function');
const { createLiveChatHandler } = await import('@aceshooting/lyra-live/server.js');
const { liveDashboardCatalog } = await import('@aceshooting/lyra-gen/catalog.js');
const connector = { provider: 'fake', async *stream() {} };
const handler = createLiveChatHandler({ providers: { fake: { connector, label: 'Fake', models: ['model-a'] } }, catalog: liveDashboardCatalog, authorize: async () => true });
const response = await handler(new Request('http://localhost/config'));
assert.equal(response.status, 200);
assert.equal((await response.json()).protocol, 'lyra-live/1');
const strings = await import('@aceshooting/lyra-live/localization.js');
assert.equal(typeof strings.LYRA_LIVE_STRINGS.liveSend, 'string');
`;

const CONSUMER = `import { runAgentTurn, type LiveMessage, type LiveTransport } from '@aceshooting/lyra-live';
import { createLiveChatHandler, type LiveHandlerOptions } from '@aceshooting/lyra-live/server.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.class.js';
declare const element: LyraLiveChatElement;
declare const transport: LiveTransport;
declare const options: LiveHandlerOptions;
const history: LiveMessage[] = [];
element.mode = 'server';
element.endpoint = '/api/live';
element.transport = transport;
element.reset();
export const handler: (request: Request) => Promise<Response> = createLiveChatHandler(options);
export const run = runAgentTurn;
export { history };
`;

/** Consumer checks run against packed dependencies in an isolated install, never workspace aliases. */
export async function verifyPackedLiveConsumer({ workspace, uiTarball, genTarball, liveTarball, run, pnpm, root }) {
  const manifest = packedManifest(liveTarball);
  const files = execFileSync('tar', ['-tzf', liveTarball], { encoding: 'utf8' }).trim().split('\n')
    .filter(file => !file.endsWith('/')).map(file => file.replace(/^package\//u, ''));
  const typed = validatePackedLiveManifest(manifest, files, { uiVersion: packedManifest(uiTarball).version, genVersion: packedManifest(genTarball).version });
  await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', liveTarball], root, 'lyra-live publint package check');
  await run(pnpm, attwCommandArguments(typed, liveTarball), root, 'lyra-live Are The Types Wrong check');
  const fixture = join(workspace, 'live-companion-consumer');
  await mkdir(fixture, { recursive: true });
  await writeFile(join(fixture, 'package.json'), JSON.stringify({
    name: 'lyra-packed-live-consumer', private: true, type: 'module',
    dependencies: {
      '@aceshooting/lyra-live': `file:${relative(fixture, liveTarball)}`,
      '@aceshooting/lyra-gen': `file:${relative(fixture, genTarball)}`,
      '@aceshooting/lyra-ui': `file:${relative(fixture, uiTarball)}`,
    },
    devDependencies: { typescript: toolchain.typescript, lit: manifest.dependencies.lit },
  }));
  await writeFile(join(fixture, 'load.mjs'), LOAD);
  await writeFile(join(fixture, 'consumer.ts'), CONSUMER);
  await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], fixture, 'lyra-live packed fixture install');
  const archive = new Set(files);
  const installed = dirname(createRequire(join(fixture, 'package.json')).resolve('@aceshooting/lyra-live/package.json'));
  for (const file of files.filter(entry => entry.endsWith('.md') && !entry.startsWith('bin/templates/'))) {
    checkPackedGenGuideLinks(file, await readFile(join(installed, file), 'utf8'), archive);
  }
  await run(process.execPath, ['load.mjs'], fixture, 'lyra-live pure root, protocol and server handler');
  await run(process.execPath, [join(installed, 'bin', 'lyra-live.mjs'), 'init', 'starter', '--mode', 'browser'], fixture, 'lyra-live init scaffold from the packed bin');
  await run(process.execPath, [join(installed, 'bin', 'lyra-live.mjs'), 'init', 'scripted-starter', '--mode', 'scripted', '--smoke'], fixture, 'lyra-live scripted init scaffold from the packed bin');
  await run(pnpm, ['--config.auto-install-peers=false', 'exec', 'tsc', '--noEmit', '--skipLibCheck', 'false', '--strict', '--target', 'ES2022', '--lib', 'ES2022,DOM,DOM.Iterable', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', 'consumer.ts'], fixture, 'lyra-live packed declaration check');
}
