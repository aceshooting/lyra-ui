import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { compareSkillArchives, zipEntryDigests } from './check-skill-bundles.mjs';

function zip(files, { level = 9, stored = false } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text);
    const body = stored ? data : deflateRawSync(data, { level });
    const nameBuffer = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuffer, body);
    centrals.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const files = [['b/two.md', 'two '.repeat(500)], ['a/one.md', 'one']];

test('archives that differ only in compression compare equal', () => {
  const fast = zip(files, { level: 1 });
  const best = zip(files, { level: 9 });
  assert.notDeepEqual(fast, best);
  assert.deepEqual(compareSkillArchives(fast, best), []);
  assert.deepEqual(compareSkillArchives(fast, zip(files, { stored: true })), []);
});

test('entry order does not matter and names come back sorted', () => {
  const reversed = zip([...files].reverse());
  assert.deepEqual(zipEntryDigests(reversed).map((entry) => entry.name), ['a/one.md', 'b/two.md']);
  assert.deepEqual(compareSkillArchives(zip(files), reversed), []);
});

test('changed, missing and extra entries are reported', () => {
  const changed = zip([['a/one.md', 'ONE'], ['b/two.md', 'two '.repeat(500)]]);
  assert.deepEqual(compareSkillArchives(zip(files), changed), ['content differs: a/one.md']);
  const fewer = zip([files[0]]);
  assert.deepEqual(compareSkillArchives(zip(files), fewer), ['missing from the rebuilt archive: a/one.md']);
  assert.deepEqual(compareSkillArchives(fewer, zip(files)), ['not in the committed archive: a/one.md']);
});

test('a non-zip buffer is rejected', () => {
  assert.throws(() => zipEntryDigests(Buffer.from('not a zip')), /not a zip archive/);
});

test('the packaged archives in the repository parse', () => {
  for (const name of ['lyra-ui', 'compose-lyra-interfaces']) {
    assert.ok(zipEntryDigests(readFileSync(new URL(`../skills/${name}.skill`, import.meta.url))).length > 0, name);
  }
});

test('archives that extraction tools could read differently are rejected', () => {
  const single = (change) => {
    const archive = zip([['a.md', 'some content']]);
    const eocd = archive.length - 22;
    change(archive, archive.readUInt32LE(eocd + 16), eocd);
    return archive;
  };
  const both = (archive, central, localAt, centralAt, value) => {
    archive.writeUInt16LE(value, localAt);
    archive.writeUInt16LE(value, central + centralAt);
  };
  const cases = [
    [zip([['a.md', 'one'], ['a.md', 'two']]), /duplicate zip entry/u],
    [zip([['../a.md', 'one']]), /unsafe zip entry name/u],
    [zip([['/a.md', 'one']]), /unsafe zip entry name/u],
    [zip([['a\\b.md', 'one']]), /unsafe zip entry name/u],
    [Buffer.concat([zip([['a.md', 'one']]), Buffer.from('trailing')]), /not a zip archive/u],
    [Buffer.concat([Buffer.from('prefix'), zip([['a.md', 'one']])]), /central directory/u],
    [single((archive) => archive.write('b.md', 30)), /local header differs/u],
    [single((archive) => archive.writeUInt32LE(0, 14)), /local header differs/u],
    [single((archive, central) => { archive.writeUInt32LE(7, 14); archive.writeUInt32LE(7, central + 16); }), /checksum mismatch/u],
    [single((archive, central) => { archive.writeUInt32LE(99, 22); archive.writeUInt32LE(99, central + 24); }), /size mismatch/u],
    [single((archive, central) => archive.writeUInt32LE(0xfffff, central + 20)), /entry bounds/u],
    [single((archive, central) => archive.writeUInt32LE(0xfffff, central + 42)), /local header/u],
    [single((archive, central) => both(archive, central, 6, 8, 0x0008)), /unsupported zip flags/u],
    [single((archive, central) => both(archive, central, 6, 8, 0x0001)), /unsupported zip flags/u],
    [single((archive, central) => both(archive, central, 8, 10, 12)), /compression method/u],
    [single((archive, central, eocd) => archive.writeUInt16LE(1, eocd + 4)), /multi-disk/u],
    [single((archive, central, eocd) => { archive.writeUInt16LE(0, eocd + 8); archive.writeUInt16LE(0, eocd + 10); }), /more records/u],
    [single((archive, central, eocd) => archive.writeUInt32LE(0xffffffff, eocd + 16)), /ZIP64/u],
  ];
  for (const [index, [archive, message]] of cases.entries()) assert.throws(() => zipEntryDigests(archive), message, `case ${index}`);
});

test('bytes that belong to no entry are rejected', () => {
  const archive = zip([['a.md', 'one']]);
  const eocd = archive.length - 22;
  const central = archive.readUInt32LE(eocd + 16);
  const padded = Buffer.concat([archive.subarray(0, central), Buffer.from('hidden'), archive.subarray(central)]);
  padded.writeUInt32LE(central + 6, padded.length - 22 + 16);
  assert.throws(() => zipEntryDigests(padded), /belongs to no entry/u);
});

test('an end-of-archive signature inside the archive comment is not the directory record', () => {
  const archive = zip([['a.md', 'one']]);
  const comment = Buffer.alloc(30, 0x20);
  comment.writeUInt32LE(0x06054b50, 2);
  const commented = Buffer.concat([archive, comment]);
  commented.writeUInt16LE(comment.length, archive.length - 2);
  assert.deepEqual(zipEntryDigests(commented).map(({ name }) => name), ['a.md']);
});

test('packaging verifies each archive in one unzip pass and catches changed source bytes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skill-pack-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  copyFileSync(new URL('../package.sh', import.meta.url), join(root, 'package.sh'));
  const llms = join(root, 'packages/lyra-ui/llms');
  for (const dir of ['shared', 'components']) mkdirSync(join(llms, dir), { recursive: true });
  for (const file of ['index', 'tokens', 'peers', 'migration', 'components/example']) {
    writeFileSync(join(llms, file + '.md'), file);
  }
  for (const name of ['lyra-ui', 'compose-lyra-interfaces']) {
    const dir = join(root, 'plugins/lyra-ui/skills', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: ' + name + '\ndescription: example\n---\n');
  }

  // Supply generated inputs directly. Use the real ZIP writer, extractor and content check.
  for (const tool of ['pnpm', 'node']) writeFileSync(join(root, tool), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(root, 'unzip'), `#!/bin/sh
echo pass >> passes
if [ "$CHANGE" = yes ]; then
  printf components/changed > plugins/lyra-ui/skills/lyra-ui/references/components/example.md
fi
PATH="$ORIGINAL_PATH" exec unzip "$@"
`, { mode: 0o755 });
  const pack = (change) => spawnSync('bash', ['package.sh'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ORIGINAL_PATH: process.env.PATH, PATH: root + ':' + process.env.PATH, CHANGE: change },
  });

  const clean = pack('no');
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(readFileSync(join(root, 'passes'), 'utf8'), 'pass\npass\n');
  const stale = pack('yes');
  assert.notEqual(stale.status, 0);
  assert.match(stale.stdout + stale.stderr, /example\.md/u);
});
