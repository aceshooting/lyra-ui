#!/usr/bin/env node
// Compares packaged .skill archives by CONTENT instead of by bytes. A deflated zip's bytes depend on
// the zlib build that wrote it (Python linked against zlib-ng and stock zlib emit different streams
// at the same level), so `git diff` on the archive fails on a machine whose zlib differs from the
// committer's even when every packaged file is identical. The archive is fresh when its sorted
// entry names and the sha256 of every decompressed entry match the committed one.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32, inflateRawSync } from 'node:zlib';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const UTF8_NAME = 0x0800;

function endOfCentralDirectory(buffer) {
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at -= 1) {
    // The record and its comment must end the file, so a signature inside the comment is not it.
    if (buffer.readUInt32LE(at) === EOCD && at + 22 + buffer.readUInt16LE(at + 20) === buffer.length) return at;
  }
  throw new Error('not a zip archive: end of central directory not found');
}

/**
 * Returns [{ name, sha256 }] sorted by name for every file entry of a zip buffer.
 *
 * Accepts only the plain archives package.sh writes and rejects everything that extraction tools
 * interpret differently, so equal digests mean equal extracted files: one disk, no ZIP64, no
 * encryption or data descriptors, unique safe names, local headers that repeat the central record,
 * contents that match their declared size and CRC-32, and no bytes that belong to no entry.
 */
export function zipEntryDigests(buffer) {
  const eocd = endOfCentralDirectory(buffer);
  const count = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  const directoryStart = buffer.readUInt32LE(eocd + 16);
  if (buffer.readUInt16LE(eocd + 4) !== 0 || buffer.readUInt16LE(eocd + 6) !== 0 || buffer.readUInt16LE(eocd + 8) !== count) {
    throw new Error('unsupported multi-disk zip archive');
  }
  if (count === 0xffff || directorySize === 0xffffffff || directoryStart === 0xffffffff) {
    throw new Error('unsupported ZIP64 archive');
  }
  if (directoryStart + directorySize !== eocd) throw new Error('corrupt zip central directory bounds');

  const entries = [];
  const names = new Set();
  let cursor = directoryStart;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > eocd || buffer.readUInt32LE(cursor) !== CENTRAL) throw new Error('corrupt zip central directory');
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const size = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const localStart = buffer.readUInt32LE(cursor + 42);
    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLength);
    cursor += 46 + nameLength + buffer.readUInt16LE(cursor + 30) + buffer.readUInt16LE(cursor + 32);
    if (cursor > eocd) throw new Error('corrupt zip central directory');

    const name = rawName.toString('utf8');
    if (names.has(name)) throw new Error(`duplicate zip entry: ${name}`);
    names.add(name);
    if (!name || /^\/|\\|\0|^[A-Za-z]:|(?:^|\/)\.{1,2}(?:\/|$)/u.test(name)) throw new Error(`unsafe zip entry name: ${JSON.stringify(name)}`);
    if ((flags & ~UTF8_NAME) !== 0) throw new Error(`unsupported zip flags 0x${flags.toString(16)} for ${name}`);
    if (method !== 0 && method !== 8) throw new Error(`unsupported zip compression method ${method} for ${name}`);

    if (localStart + 30 > directoryStart || buffer.readUInt32LE(localStart) !== LOCAL) throw new Error(`corrupt zip local header for ${name}`);
    const localNameLength = buffer.readUInt16LE(localStart + 26);
    const dataStart = localStart + 30 + localNameLength + buffer.readUInt16LE(localStart + 28);
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > directoryStart) throw new Error(`corrupt zip entry bounds for ${name}`);
    if (buffer.readUInt16LE(localStart + 6) !== flags
      || buffer.readUInt16LE(localStart + 8) !== method
      || buffer.readUInt32LE(localStart + 14) !== crc
      || buffer.readUInt32LE(localStart + 18) !== compressedSize
      || buffer.readUInt32LE(localStart + 22) !== size
      || !buffer.subarray(localStart + 30, localStart + 30 + localNameLength).equals(rawName)) {
      throw new Error(`zip local header differs from the central directory for ${name}`);
    }

    const raw = buffer.subarray(dataStart, dataEnd);
    let data = raw;
    if (method === 8) {
      const inflated = inflateRawSync(raw, { info: true, maxOutputLength: size + 1 });
      if (inflated.engine.bytesWritten !== raw.length) throw new Error(`trailing compressed data for ${name}`);
      data = inflated.buffer;
    }
    if (data.length !== size) throw new Error(`zip size mismatch for ${name}`);
    if (crc32(data) !== crc) throw new Error(`zip checksum mismatch for ${name}`);
    entries.push({ name, sha256: createHash('sha256').update(data).digest('hex'), localStart, dataEnd });
  }
  if (cursor !== eocd) throw new Error('zip central directory holds more records than it declares');

  let expectedStart = 0;
  for (const { name, localStart, dataEnd } of [...entries].sort((left, right) => left.localStart - right.localStart)) {
    if (localStart !== expectedStart) throw new Error(`zip data before ${name} belongs to no entry, or entries overlap`);
    expectedStart = dataEnd;
  }
  if (expectedStart !== directoryStart) throw new Error('zip data before the central directory belongs to no entry');

  return entries
    .map(({ name, sha256 }) => ({ name, sha256 }))
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

/** Returns human-readable differences between two archives' contents; empty when equivalent. */
export function compareSkillArchives(expected, actual) {
  const before = new Map(zipEntryDigests(expected).map((entry) => [entry.name, entry.sha256]));
  const after = new Map(zipEntryDigests(actual).map((entry) => [entry.name, entry.sha256]));
  const problems = [];
  for (const [name, digest] of before) {
    if (!after.has(name)) problems.push(`missing from the rebuilt archive: ${name}`);
    else if (after.get(name) !== digest) problems.push(`content differs: ${name}`);
  }
  for (const name of after.keys()) if (!before.has(name)) problems.push(`not in the committed archive: ${name}`);
  return problems;
}

function main(paths, ref = 'HEAD') {
  if (paths.length === 0) throw new Error('usage: check-skill-bundles.mjs <skills/x.skill>...');
  let failed = false;
  for (const path of paths) {
    const committed = execFileSync('git', ['show', `${ref}:${path}`], { maxBuffer: 1 << 28 });
    const problems = compareSkillArchives(committed, readFileSync(path));
    if (problems.length > 0) {
      failed = true;
      console.error(`${path} is stale against ${ref} (compared by content):`);
      for (const problem of problems.slice(0, 20)) console.error(`  ${problem}`);
    } else {
      console.log(`${path}: ${zipEntryDigests(committed).length} entries match ${ref} by content.`);
    }
  }
  if (failed) process.exit(1);
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2));
