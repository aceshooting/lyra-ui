import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { createServer } from 'node:http';
import { chmod, lstat, mkdir, open, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isRecord, stableVersion } from './peer-profiles.mjs';
import {
  MAX_PEER_FILE_BYTES,
  preserveCleanupFailure,
  fixtureTarget,
  readExactHandle,
} from './peer-workspace.mjs';

const DEFAULT_TARBALL_LIMITS = Object.freeze({
  maxArchiveBytes: 256 * 1024 * 1024,
  maxCompressedBytes: MAX_PEER_FILE_BYTES,
  maxEntries: 20_000,
  maxEntryBytes: 64 * 1024 * 1024,
  maxManifestBytes: 1024 * 1024,
});

const stagedTarballPrivate = new WeakMap();

function tarField(header, start, end, label) {
  const field = header.subarray(start, end);
  const nul = field.indexOf(0);
  if (nul >= 0 && !field.subarray(nul + 1).every((byte) => byte === 0)) {
    throw new Error(`${label}: tar field contains nonzero bytes after its NUL terminator.`);
  }
  const bytes = nul < 0 ? field : field.subarray(0, nul);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    throw new Error(`${label}: tar field is not valid UTF-8 (${error instanceof Error ? error.message : error}).`);
  }
}

function tarOctal(field, label) {
  if (field.some((byte) => byte > 0x7f)) {
    throw new Error(label + ': tar octal field uses unsupported binary encoding.');
  }
  const nul = field.indexOf(0);
  if (
    nul >= 0 &&
    !field.subarray(nul + 1).every((byte) => byte === 0 || byte === 0x20)
  ) {
    throw new Error(label + ': tar octal field contains data after its terminator.');
  }
  const value = (nul < 0 ? field : field.subarray(0, nul)).toString('ascii').trim();
  if (!/^[0-7]+$/u.test(value)) throw new Error(`${label}: malformed tar octal field.`);
  const parsed = Number.parseInt(value, 8);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`${label}: tar number is out of range.`);
  return parsed;
}

function tarOptionalOctal(field, label) {
  if (field.every((byte) => byte === 0 || byte === 0x20)) return undefined;
  return tarOctal(field, label);
}

function tarEntryPath(header) {
  const name = tarField(header, 0, 100, 'tar name');
  const prefix = tarField(header, 345, 500, 'tar prefix');
  return prefix ? `${prefix}/${name}` : name;
}

function validateTarHeaderChecksum(header, entryPath) {
  const expected = tarOctal(header.subarray(148, 156), entryPath || 'tar header');
  let actual = 0;
  for (let index = 0; index < header.length; index += 1) {
    actual += index >= 148 && index < 156 ? 0x20 : header[index];
  }
  if (actual !== expected) throw new Error(`${entryPath || 'tar header'}: tar header checksum mismatch.`);
}

function validateArchivePath(entryPath, type) {
  if (
    entryPath.includes('\\') ||
    entryPath.startsWith('/') ||
    /^[A-Za-z]:/u.test(entryPath) ||
    !entryPath.startsWith('package/')
  ) {
    throw new Error(`Unsafe tar archive path ${JSON.stringify(entryPath)}.`);
  }
  if (entryPath === 'package/') {
    if (type !== '5') throw new Error('Unsafe tar archive root must be a directory.');
    return 'package';
  }
  if ((type === '5') !== entryPath.endsWith('/')) {
    throw new Error(`Unsafe tar archive path/type mismatch ${JSON.stringify(entryPath)}.`);
  }
  const canonicalPath = type === '5' ? entryPath.slice(0, -1) : entryPath;
  if (canonicalPath !== canonicalPath.normalize('NFC')) {
    throw new Error(`Unsafe non-NFC portable tar archive path ${JSON.stringify(entryPath)}.`);
  }
  const parts = canonicalPath.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(`Unsafe tar archive path ${JSON.stringify(entryPath)}.`);
  }
  for (const part of parts) {
    if (
      /[\u0000-\u001f\u007f<>:"|?*]/u.test(part) ||
      /[. ]$/u.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(part)
    ) {
      throw new Error(`Unsafe nonportable tar archive path segment ${JSON.stringify(part)}.`);
    }
  }
  return canonicalPath.toLowerCase();
}

/** `parents` maps the key of every ancestor to the first entry below it. */
function assertNoPortableArchiveCollision(entries, parents, key, entryPath, type) {
  const existing = entries.get(key);
  if (existing) {
    throw new Error(
      `Portable tar archive path collision between ${JSON.stringify(existing.path)} and ${JSON.stringify(entryPath)}.`,
    );
  }
  const segments = key.split('/');
  for (let count = 1; count < segments.length; count += 1) {
    const ancestorKey = segments.slice(0, count).join('/');
    const ancestor = entries.get(ancestorKey);
    if (ancestor?.type === '0') {
      throw new Error(
        `Portable tar archive file/descendant collision between ${JSON.stringify(ancestor.path)} and ${JSON.stringify(entryPath)}.`,
      );
    }
    if (!parents.has(ancestorKey)) parents.set(ancestorKey, entryPath);
  }
  if (type === '0' && parents.has(key)) {
    throw new Error(
      `Portable tar archive file/descendant collision between ${JSON.stringify(entryPath)} and ${JSON.stringify(parents.get(key))}.`,
    );
  }
  entries.set(key, { path: entryPath, type });
}

function contentDigest(files) {
  const digest = createHash('sha256');
  for (const file of files) {
    digest.update(`${Buffer.byteLength(file.path)}:${file.path}:${file.size}:`);
    digest.update(file.sha256);
    digest.update('\n');
  }
  return digest.digest('hex');
}

function resolvedTarballLimits(overrides = {}) {
  if (!isRecord(overrides)) throw new TypeError('Tarball limits must be an object.');
  const unknown = Object.keys(overrides).filter((key) => !(key in DEFAULT_TARBALL_LIMITS));
  if (unknown.length > 0) throw new Error(`Unknown tarball limit ${unknown.join(', ')}.`);
  const limits = { ...DEFAULT_TARBALL_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`Tarball limit ${name} must be a positive safe integer.`);
    }
  }
  return limits;
}

export function inspectPeerTarballArchive(compressed, { expectedPackage, limits: overrides } = {}) {
  if (!Buffer.isBuffer(compressed) && !(compressed instanceof Uint8Array)) {
    throw new TypeError('Peer-compatibility tarball bytes must be a Buffer or Uint8Array.');
  }
  if (!isRecord(expectedPackage)) throw new TypeError('Expected tarball package identity is required.');
  stableVersion(expectedPackage.version, 'expected tarball package version');
  if (!['@aceshooting/lyra-ui', '@aceshooting/lyra-flags', '@aceshooting/lyra-ide', '@aceshooting/lyra-translations', '@aceshooting/lyra-map', '@aceshooting/lyra-3d', '@aceshooting/lyra-docs', '@aceshooting/lyra-gen', '@aceshooting/lyra-live', '@aceshooting/lyra-cdn'].includes(expectedPackage.name) && !(expectedPackage.name === 'xlsx' && expectedPackage.version === '0.20.3')) {
    throw new Error('Expected tarball package name must be a reviewed Lyra package or the vendored xlsx package.');
  }
  const limits = resolvedTarballLimits(overrides);
  const bytes = Buffer.from(compressed);
  if (bytes.length > limits.maxCompressedBytes) {
    throw new Error(`Peer tarball exceeds compressed size limit ${limits.maxCompressedBytes}.`);
  }
  let archive;
  try {
    archive = gunzipSync(bytes, { maxOutputLength: limits.maxArchiveBytes });
  } catch (error) {
    throw new Error(`Invalid or oversized peer tarball: ${error instanceof Error ? error.message : error}.`);
  }
  if (archive.length % 512 !== 0) {
    throw new Error('Peer tarball archive length is not aligned to a complete 512-byte block.');
  }

  let manifestBytes;
  let offset = 0;
  let entryCount = 0;
  let sawEndMarker = false;
  const archiveEntries = new Map();
  const archiveParents = new Map();
  const files = [];
  while (offset + 512 <= archive.length) {
    const header = archive.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      const secondEnd = archive.subarray(offset + 512, offset + 1_024);
      if (secondEnd.length !== 512 || !secondEnd.every((byte) => byte === 0)) {
        throw new Error('Peer tarball has only one end marker.');
      }
      if (!archive.subarray(offset + 1_024).every((byte) => byte === 0)) {
        throw new Error('Peer tarball has nonzero data after its end markers.');
      }
      sawEndMarker = true;
      break;
    }

    const entryPath = tarEntryPath(header);
    validateTarHeaderChecksum(header, entryPath);
    if (tarField(header, 257, 263, `${entryPath} magic`) !== 'ustar') {
      throw new Error(`${entryPath}: tar header must use canonical ustar magic.`);
    }
    if (tarField(header, 263, 265, `${entryPath} version`) !== '00') {
      throw new Error(`${entryPath}: tar header must use canonical ustar version 00.`);
    }
    // Portable package archives omit host ownership; validate numeric fields when present.
    tarOptionalOctal(header.subarray(108, 116), `${entryPath} uid`);
    tarOptionalOctal(header.subarray(116, 124), `${entryPath} gid`);
    tarOctal(header.subarray(136, 148), `${entryPath} mtime`);
    tarField(header, 265, 297, `${entryPath} owner name`);
    tarField(header, 297, 329, `${entryPath} group name`);
    tarOptionalOctal(header.subarray(329, 337), `${entryPath} device major`);
    tarOptionalOctal(header.subarray(337, 345), `${entryPath} device minor`);
    if (!header.subarray(500, 512).every((byte) => byte === 0)) {
      throw new Error(`${entryPath}: tar header reserved bytes must be zero.`);
    }
    const typeByte = header[156];
    const type = typeByte === 0 ? '0' : String.fromCharCode(typeByte);
    if (type !== '0' && type !== '5') {
      throw new Error(`Unsafe archive entry type ${JSON.stringify(type)} for ${entryPath}; links and special files are forbidden.`);
    }
    const linkName = tarField(header, 157, 257, `${entryPath} link name`);
    if (linkName !== '') throw new Error(`Unsafe archive link target on ${entryPath}.`);
    const portableKey = validateArchivePath(entryPath, type);
    assertNoPortableArchiveCollision(archiveEntries, archiveParents, portableKey, entryPath, type);
    entryCount += 1;
    if (entryCount > limits.maxEntries) {
      throw new Error(`Peer tarball exceeds archive entry limit ${limits.maxEntries}.`);
    }

    const mode = tarOctal(header.subarray(100, 108), `${entryPath} mode`);
    if ((mode & 0o7000) !== 0 || mode > 0o7777) {
      throw new Error(`${entryPath}: unsafe tar mode ${mode.toString(8)}.`);
    }
    const size = tarOctal(header.subarray(124, 136), entryPath);
    if (size > limits.maxEntryBytes) {
      throw new Error(`${entryPath}: archive entry exceeds size limit ${limits.maxEntryBytes}.`);
    }
    if (type === '5' && size !== 0) throw new Error(`${entryPath}: archive directory has nonzero size.`);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (dataEnd > archive.length) throw new Error(`${entryPath}: tar entry exceeds the archive boundary.`);
    const paddedEnd = dataStart + Math.ceil(size / 512) * 512;
    if (paddedEnd > archive.length) throw new Error(`${entryPath}: tar entry padding exceeds the archive boundary.`);
    if (!archive.subarray(dataEnd, paddedEnd).every((byte) => byte === 0)) {
      throw new Error(`${entryPath}: tar entry has nonzero padding bytes.`);
    }
    if (entryPath === 'package/package.json') {
      if (type !== '0') throw new Error('Tarball package.json must be a regular file.');
      if (size > limits.maxManifestBytes) {
        throw new Error(`Tarball package.json exceeds size limit ${limits.maxManifestBytes}.`);
      }
      manifestBytes = Buffer.from(archive.subarray(dataStart, dataEnd));
    }
    if (type === '0') {
      const fileBytes = archive.subarray(dataStart, dataEnd);
      files.push(
        Object.freeze({
          path: entryPath.slice('package/'.length),
          sha256: createHash('sha256').update(fileBytes).digest('hex'),
          size,
        }),
      );
    }
    offset = paddedEnd;
  }
  if (!sawEndMarker) throw new Error('Peer tarball has no complete end marker.');
  if (!manifestBytes) throw new Error('Peer tarball is missing package/package.json.');

  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
  } catch (error) {
    throw new Error(`Peer tarball package.json is invalid: ${error instanceof Error ? error.message : error}.`);
  }
  if (manifest?.name !== expectedPackage.name) {
    throw new Error(
      `Tarball package name is ${JSON.stringify(manifest?.name)}; expected ${expectedPackage.name}.`,
    );
  }
  if (manifest?.version !== expectedPackage.version) {
    throw new Error(
      `Tarball package version is ${JSON.stringify(manifest?.version)}; expected ${expectedPackage.version}.`,
    );
  }
  const packagePeerDependencies = isRecord(manifest.peerDependencies)
    ? Object.freeze(Object.fromEntries(Object.entries(manifest.peerDependencies)))
    : undefined;
  const packagePeerDependenciesMeta = isRecord(manifest.peerDependenciesMeta)
    ? Object.freeze(
        Object.fromEntries(
          Object.entries(manifest.peerDependenciesMeta).map(([name, metadata]) => [
            name,
            isRecord(metadata) ? Object.freeze({ ...metadata }) : metadata,
          ]),
        ),
      )
    : undefined;
  files.sort(({ path: left }, { path: right }) => left.localeCompare(right));
  const frozenFiles = Object.freeze(files);
  return Object.freeze({
    contentSha256: contentDigest(frozenFiles),
    entries: entryCount,
    files: frozenFiles,
    integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
    name: manifest.name,
    packagePeerDependencies,
    packagePeerDependenciesMeta,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
    version: manifest.version,
  });
}

function statIdentity(metadata) {
  return Object.freeze({
    ctimeNs: metadata.ctimeNs,
    dev: metadata.dev,
    ino: metadata.ino,
    mode: metadata.mode,
    mtimeNs: metadata.mtimeNs,
    nlink: metadata.nlink,
    size: metadata.size,
  });
}

function sameStatIdentity(left, right) {
  return Object.keys(left).every((key) => left[key] === right[key]);
}

async function readBoundRegularFile(
  path,
  label,
  {
    lstatImpl = lstat,
    openImpl = open,
  } = {},
) {
  const pathMetadata = await lstatImpl(path, { bigint: true });
  if (!pathMetadata.isFile() || pathMetadata.isSymbolicLink()) {
    throw new Error(`${label} must be one regular file, not a symbolic link or special file.`);
  }
  const pathIdentity = statIdentity(pathMetadata);
  const noFollow = fsConstants.O_NOFOLLOW ?? 0;
  const handle = await openImpl(path, fsConstants.O_RDONLY | noFollow);
  let primaryError;
  try {
    const openedMetadata = await handle.stat({ bigint: true });
    const openedIdentity = statIdentity(openedMetadata);
    if (!openedMetadata.isFile() || !sameStatIdentity(pathIdentity, openedIdentity)) {
      throw new Error(`${label} changed identity or inode before its bytes could be bound.`);
    }
    const bytes = await readExactHandle(handle, openedMetadata.size, label);
    const afterIdentity = statIdentity(await handle.stat({ bigint: true }));
    if (!sameStatIdentity(openedIdentity, afterIdentity)) {
      throw new Error(`${label} changed identity while being read.`);
    }
    return { bytes, identity: openedIdentity };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    try {
      await handle.close();
    } catch (cleanupError) {
      if (!primaryError) throw cleanupError; // oxlint-disable-line eslint/no-unsafe-finally -- no primary error is in flight on this branch
      preserveCleanupFailure(primaryError, cleanupError);
    }
  }
}

export async function assertStagedTarballIntegrity(
  staged,
  dependencies = {},
) {
  if (!isRecord(staged) || !isAbsolute(staged.path) || !/^[a-f0-9]{64}$/u.test(staged.sha256)) {
    throw new Error('Invalid staged tarball identity.');
  }
  const bound = await readBoundRegularFile(staged.path, 'Staged tarball', dependencies);
  if (bound.bytes.length !== staged.size) throw new Error('Staged tarball SHA-256 mismatch: size changed.');
  const privateState = stagedTarballPrivate.get(staged);
  if (privateState?.stagedIdentity && !sameStatIdentity(privateState.stagedIdentity, bound.identity)) {
    throw new Error('Staged tarball changed identity or inode after validation.');
  }
  const bytes = bound.bytes;
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== staged.sha256) {
    throw new Error(`Staged tarball SHA-256 mismatch: expected ${staged.sha256}, found ${actual}.`);
  }
  return staged.path;
}

export async function stagePeerTarball(
  { sourcePath, workspace, expectedPackage },
  dependencies = {},
) {
  if (!isAbsolute(workspace)) throw new Error('Tarball staging workspace must be absolute.');
  const requestedPath = resolve(sourcePath);
  const sourceMetadata = await (dependencies.lstatImpl ?? lstat)(requestedPath, { bigint: true });
  if (!sourceMetadata.isFile() || sourceMetadata.isSymbolicLink() || !requestedPath.endsWith('.tgz')) {
    throw new Error(`Peer-compatibility tarball must be one regular .tgz file: ${requestedPath}.`);
  }
  if (sourceMetadata.size > BigInt(DEFAULT_TARBALL_LIMITS.maxCompressedBytes)) {
    throw new Error(`Peer tarball exceeds compressed size limit ${DEFAULT_TARBALL_LIMITS.maxCompressedBytes}.`);
  }
  const { bytes } = await readBoundRegularFile(requestedPath, 'Peer tarball', dependencies);
  const inspected = inspectPeerTarballArchive(bytes, { expectedPackage });
  const artifactDirectory = fixtureTarget(workspace, 'validated-packages');
  await mkdir(artifactDirectory, { recursive: true, mode: 0o700 });
  const stagedPath = fixtureTarget(
    artifactDirectory,
    `aceshooting-lyra-ui-${inspected.version}-${inspected.sha256.slice(0, 16)}.tgz`,
  );
  await writeFile(stagedPath, bytes, { flag: 'wx', mode: 0o400 });
  await chmod(stagedPath, 0o400);
  const staged = Object.freeze({
    contentSha256: inspected.contentSha256,
    files: inspected.files,
    integrity: inspected.integrity,
    name: inspected.name,
    packagePeerDependencies: inspected.packagePeerDependencies,
    packagePeerDependenciesMeta: inspected.packagePeerDependenciesMeta,
    path: stagedPath,
    sha256: inspected.sha256,
    size: inspected.size,
    version: inspected.version,
  });
  const stagedMetadata = await lstat(stagedPath, { bigint: true });
  stagedTarballPrivate.set(staged, {
    bytes: Buffer.from(bytes),
    stagedIdentity: statIdentity(stagedMetadata),
  });
  await assertStagedTarballIntegrity(staged);
  return staged;
}

async function closeHttpServer(server, sockets, timeoutMs = 2_000) {
  let timer;
  const closePromise = new Promise((resolveClose, rejectClose) => {
    server.close((error) => (error ? rejectClose(error) : resolveClose()));
  });
  try {
    await Promise.race([
      closePromise,
      new Promise((_, rejectTimeout) => {
        timer = setTimeout(
          () => rejectTimeout(new Error(`Peer tarball HTTP server did not close within ${timeoutMs} ms.`)),
          timeoutMs,
        );
      }),
    ]);
  } catch (error) {
    server.closeAllConnections?.();
    for (const socket of sockets) socket.destroy();
    await Promise.race([
      closePromise.catch(() => {}),
      new Promise((resolveWait) => setTimeout(resolveWait, 100)),
    ]);
    throw error;
  } finally {
    clearTimeout(timer);
    server.closeAllConnections?.();
    for (const socket of sockets) socket.destroy();
  }
}

export async function withPeerTarballServer(staged, operation) {
  if (typeof operation !== 'function') throw new TypeError('Peer tarball server operation is required.');
  const privateState = stagedTarballPrivate.get(staged);
  if (!privateState || staged.name !== '@aceshooting/lyra-ui') {
    throw new Error('Peer tarball server requires an internally validated staged tarball.');
  }
  const bytes = Buffer.from(privateState.bytes);
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (actualSha256 !== staged.sha256 || bytes.length !== staged.size) {
    throw new Error('Peer tarball private byte identity no longer matches its staged authority.');
  }
  const routes = new Map();
  const sockets = new Set();
  const server = createServer((request, response) => {
    const route = [...routes.values()].find(({ path }) => request.url === path);
    if (!route) {
      response.writeHead(404, { connection: 'close', 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    if (request.headers.range !== undefined) {
      response.writeHead(416, { connection: 'close', 'content-type': 'text/plain; charset=utf-8' });
      response.end('Ranges are not supported');
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, {
        allow: 'GET, HEAD',
        connection: 'close',
        'content-type': 'text/plain; charset=utf-8',
      });
      response.end('Method not allowed');
      return;
    }
    response.writeHead(200, {
      'cache-control': 'no-store',
      connection: 'close',
      'content-length': String(bytes.length),
      'content-type': 'application/gzip',
      digest: `sha-256=${Buffer.from(staged.sha256, 'hex').toString('base64')}`,
      etag: `"sha256-${staged.sha256}"`,
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    response.once('finish', () => {
      route.completedGets += 1;
    });
    response.end(bytes);
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });

  await new Promise((resolveListen, rejectListen) => {
    const onError = (error) => {
      server.off('listening', onListening);
      rejectListen(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolveListen();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(0, '127.0.0.1');
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    await closeHttpServer(server, sockets);
    throw new Error('Peer tarball HTTP server did not expose a loopback TCP port.');
  }
  const transport = Object.freeze({
    assertConsumed(label) {
      const route = routes.get(label);
      if (!route || route.completedGets < 1) {
        throw new Error(`Peer tarball route ${JSON.stringify(label)} was not consumed by a completed GET.`);
      }
    },
    specifierFor(label) {
      if (typeof label !== 'string' || !/^[a-z0-9][a-z0-9./-]{0,127}$/u.test(label)) {
        throw new Error(`Unsafe peer tarball route label ${JSON.stringify(label)}.`);
      }
      let route = routes.get(label);
      if (!route) {
        route = {
          completedGets: 0,
          path: `/lyra-${randomUUID()}-${staged.sha256}.tgz`,
        };
        routes.set(label, route);
      }
      return `http://127.0.0.1:${address.port}${route.path}`;
    },
  });

  let primaryError;
  let result;
  try {
    result = await operation(transport);
  } catch (error) {
    primaryError = error;
  }
  try {
    await closeHttpServer(server, sockets);
  } catch (cleanupError) {
    if (!primaryError) throw cleanupError;
    preserveCleanupFailure(primaryError, cleanupError);
  }
  if (primaryError) throw primaryError;
  return result;
}

async function collectInstalledFiles(root, current = root, files = []) {
  const entries = await readdir(current, { withFileTypes: true });
  entries.sort(({ name: left }, { name: right }) => left.localeCompare(right));
  for (const entry of entries) {
    const target = join(current, entry.name);
    const metadata = await lstat(target, { bigint: true });
    if (metadata.isSymbolicLink()) {
      throw new Error(`Installed Lyra file inventory contains an internal symbolic link: ${target}.`);
    }
    if (metadata.isDirectory()) {
      // A published tarball never carries `node_modules`; one inside the installed root is the
      // package manager's own bookkeeping (pnpm's bin shims for the package and its peers).
      if (entry.name === 'node_modules') continue;
      await collectInstalledFiles(root, target, files);
      continue;
    }
    if (!metadata.isFile()) {
      throw new Error(`Installed Lyra file inventory contains a special file: ${target}.`);
    }
    const { bytes } = await readBoundRegularFile(target, 'Installed Lyra package file');
    files.push(
      Object.freeze({
        path: relative(root, target).replaceAll('\\', '/'),
        sha256: createHash('sha256').update(bytes).digest('hex'),
        size: bytes.length,
      }),
    );
  }
  return files;
}

/** Names the first differing entries so a remote failure is diagnosable from its log alone. */
function describeInventoryDrift(expectedFiles, actualFiles, limit = 12) {
  const expectedByPath = new Map(expectedFiles.map((file) => [file.path, file]));
  const actualByPath = new Map(actualFiles.map((file) => [file.path, file]));
  const lines = [];
  for (const [path, expected] of expectedByPath) {
    const actual = actualByPath.get(path);
    if (!actual) lines.push(`missing after install: ${path}`);
    else if (actual.sha256 !== expected.sha256 || actual.size !== expected.size) {
      lines.push(
        `content differs: ${path} (tarball ${expected.size} bytes ${expected.sha256.slice(0, 12)}, ` +
          `installed ${actual.size} bytes ${actual.sha256.slice(0, 12)})`,
      );
    }
  }
  for (const path of actualByPath.keys()) {
    if (!expectedByPath.has(path)) lines.push(`unexpected after install: ${path}`);
  }
  if (lines.length === 0) return ' (entries match; ordering differs)';
  const shown = lines.slice(0, limit).map((line) => `\n  - ${line}`).join('');
  const more = lines.length > limit ? `\n  ... ${lines.length - limit} more` : '';
  return ` ${lines.length} difference(s):${shown}${more}`;
}

export async function verifyInstalledPeerInstallation(installedRoot, staged) {
  if (!isAbsolute(installedRoot) || !Array.isArray(staged?.files)) {
    throw new Error('Installed peer verification requires an absolute root and staged file authority.');
  }
  const canonicalRoot = await realpath(installedRoot);
  const rootMetadata = await lstat(canonicalRoot);
  if (!rootMetadata.isDirectory()) throw new Error('Installed Lyra package root is not a directory.');
  const files = await collectInstalledFiles(canonicalRoot);
  files.sort(({ path: left }, { path: right }) => left.localeCompare(right));
  const expectedFiles = staged.files.map(({ path, sha256, size }) => ({ path, sha256, size }));
  const actualFiles = files.map(({ path, sha256, size }) => ({ path, sha256, size }));
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    throw new Error(
      'Installed Lyra file inventory/content digest does not match the validated tarball.' +
        describeInventoryDrift(expectedFiles, actualFiles),
    );
  }
  const actualContentSha256 = contentDigest(files);
  if (actualContentSha256 !== staged.contentSha256) {
    throw new Error(
      `Installed Lyra content digest is ${actualContentSha256}; expected ${staged.contentSha256}.`,
    );
  }
  const manifest = JSON.parse(await readFile(join(canonicalRoot, 'package.json'), 'utf8'));
  if (manifest.name !== staged.name || manifest.version !== staged.version) {
    throw new Error(
      `Installed Lyra identity is ${JSON.stringify(manifest.name)}@${JSON.stringify(manifest.version)}; ` +
        `expected ${staged.name}@${staged.version}.`,
    );
  }
}
