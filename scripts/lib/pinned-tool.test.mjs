import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  PINNED_NPM_TOOLS,
  extractNpmArchive,
  pinnedNpmToolPath,
  runPinnedNpmTool,
} from './pinned-tool.mjs';

function tarEntry(name, body = Buffer.alloc(0), type = '0') {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write(type, 156);
  header.write('ustar\0', 257);
  header.write('00', 263);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const padding = Buffer.alloc((512 - (body.length % 512)) % 512);
  return Buffer.concat([header, body, padding]);
}

const tarGz = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const sha512 = (buffer) => `sha512-${createHash('sha512').update(buffer).digest('base64')}`;

test('every pinned npm tool has exact version, npm registry URL, SHA-512 SRI, SHA-256, and package bin', () => {
  assert.ok('npm-check-updates' in PINNED_NPM_TOOLS);
  for (const [name, pin] of Object.entries(PINNED_NPM_TOOLS)) {
    assert.match(pin.version, /^\d+\.\d+\.\d+$/u, `${name} version`);
    assert.match(pin.url, /^https:\/\/registry\.npmjs\.org\/[^/]+\/-\/[^/]+\.tgz$/u, `${name} URL`);
    assert.ok(pin.url.includes(pin.version), `${name} URL names pinned version`);
    assert.match(pin.integrity, /^sha512-[A-Za-z0-9+/]+=*$/u, `${name} SHA-512 integrity`);
    assert.match(pin.sha256, /^[0-9a-f]{64}$/u, `${name} SHA-256`);
    assert.ok(pin.bin.startsWith('package/') && !pin.bin.includes('..'), `${name} bin`);
  }
});

test('pinnedNpmToolPath verifies SHA-512 and SHA-256, unpacks once, reuses cache, and executes via Node', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pinned-npm-tool-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const archive = tarGz(
    tarEntry('package/package.json', Buffer.from('{"name":"demo","version":"1.2.3","type":"module"}\n')),
    tarEntry('package/build/helper.js', Buffer.from('export const greeting = "ok";\n')),
    tarEntry(
      'package/build/cli.js',
      Buffer.from('import { greeting } from "./helper.js"; if (process.argv[2] !== "--ok") process.exit(9); console.log(greeting);\n'),
    ),
  );
  const pins = {
    demo: {
      version: '1.2.3',
      url: 'https://registry.npmjs.org/demo/-/demo-1.2.3.tgz',
      integrity: sha512(archive),
      sha256: sha256(archive),
      bin: 'package/build/cli.js',
    },
  };
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return new Response(archive, { status: 200 });
  };
  const options = { pins, cacheDir: dir, fetchImpl };
  const first = await pinnedNpmToolPath('demo', options);
  assert.equal(first, join(dir, 'demo-1.2.3', 'package', 'build', 'cli.js'));
  assert.ok((statSync(first).mode & 0o111) !== 0);
  assert.equal(readFileSync(join(dir, 'demo-1.2.3', 'package', 'build', 'helper.js'), 'utf8'), 'export const greeting = "ok";\n');
  assert.equal(await pinnedNpmToolPath('demo', options), first);
  assert.deepEqual(calls, [pins.demo.url], 'second call reuses cached extraction');
  assert.equal(await runPinnedNpmTool('demo', ['--ok'], { options }), 0);
  assert.equal(await runPinnedNpmTool('demo', ['--bad'], { options }), 9);
});

test('pinnedNpmToolPath fails closed on integrity, sha256, symlink, or traversal violations without unpacking', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pinned-npm-tool-fail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const archive = tarGz(tarEntry('package/build/cli.js', Buffer.from('console.log(1);\n')));
  const fetchImpl = async () => new Response(archive, { status: 200 });

  await assert.rejects(
    pinnedNpmToolPath('demo', {
      pins: { demo: { version: '1.0.0', url: 'https://example.test/demo.tgz', integrity: 'sha512-AAAA', sha256: sha256(archive), bin: 'package/build/cli.js' } },
      cacheDir: dir,
      fetchImpl,
    }),
    /Integrity mismatch.*Nothing was unpacked/u,
  );
  assert.equal(existsSync(join(dir, 'demo-1.0.0')), false);

  await assert.rejects(
    pinnedNpmToolPath('demo', {
      pins: { demo: { version: '1.0.0', url: 'https://example.test/demo.tgz', integrity: sha512(archive), sha256: '0'.repeat(64), bin: 'package/build/cli.js' } },
      cacheDir: dir,
      fetchImpl,
    }),
    /Checksum mismatch.*Nothing was unpacked/u,
  );
  assert.equal(existsSync(join(dir, 'demo-1.0.0')), false);

  const traversalArchive = tarGz(
    tarEntry('package/../escape.js', Buffer.from('x')),
    tarEntry('package/build/cli.js', Buffer.from('y')),
  );
  assert.throws(() => extractNpmArchive(traversalArchive, join(dir, 'trav'), 'package/build/cli.js'), /escapes package root/u);
  assert.equal(existsSync(join(dir, 'trav')), false);

  const symlinkArchive = tarGz(
    tarEntry('package/link', Buffer.alloc(0), '2'),
    tarEntry('package/build/cli.js', Buffer.from('y')),
  );
  assert.throws(() => extractNpmArchive(symlinkArchive, join(dir, 'sym'), 'package/build/cli.js'), /Unsupported tar entry type/u);
  assert.equal(existsSync(join(dir, 'sym')), false);
});
