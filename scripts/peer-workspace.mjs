import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export const MAX_PEER_FILE_BYTES = 64 * 1024 * 1024;

export function preserveCleanupFailure(primaryError, cleanupError) {
  if (
    primaryError &&
    (typeof primaryError === 'object' || typeof primaryError === 'function') &&
    Object.isExtensible(primaryError)
  ) {
    const existingCleanupError = primaryError.cleanupError;
    Object.defineProperty(primaryError, 'cleanupError', {
      configurable: true,
      enumerable: false,
      value: existingCleanupError === undefined
        ? cleanupError
        : new AggregateError(
            [existingCleanupError, cleanupError],
            'Multiple bounded-cleanup operations failed.',
          ),
    });
  }
}

async function validateTemporaryWorkspace(workspace) {
  if (!isAbsolute(workspace)) throw new Error('Peer-compatibility workspace must be absolute.');
  const [canonicalTmp, canonicalWorkspace] = await Promise.all([realpath(tmpdir()), realpath(workspace)]);
  const fromTmp = relative(canonicalTmp, canonicalWorkspace);
  if (
    fromTmp.length === 0 ||
    fromTmp.startsWith('..') ||
    isAbsolute(fromTmp) ||
    fromTmp.includes(sep) ||
    !fromTmp.startsWith('lyra-peer-compatibility-')
  ) {
    throw new Error(
      `Refusing unsafe peer-compatibility workspace ${canonicalWorkspace}; expected one direct lyra-peer-compatibility-* child of ${canonicalTmp}.`,
    );
  }
  if (!(await stat(canonicalWorkspace)).isDirectory()) {
    throw new Error(`Peer-compatibility workspace is not a directory: ${canonicalWorkspace}.`);
  }
  return canonicalWorkspace;
}

export async function withTemporaryPeerWorkspace(
  operation,
  {
    createWorkspace = async () => mkdtemp(join(await realpath(tmpdir()), 'lyra-peer-compatibility-')),
    removeWorkspace = (workspace) => rm(workspace, { recursive: true, force: true }),
  } = {},
) {
  if (typeof operation !== 'function') throw new TypeError('Temporary workspace operation is required.');
  const createdWorkspace = await createWorkspace();
  let workspace;
  try {
    workspace = await validateTemporaryWorkspace(createdWorkspace);
  } catch (primaryError) {
    try {
      const canonicalTmp = await realpath(tmpdir());
      const cleanupCandidate = resolve(createdWorkspace);
      const fromTmp = relative(canonicalTmp, cleanupCandidate);
      if (
        !isAbsolute(createdWorkspace) ||
        fromTmp.length === 0 ||
        fromTmp.startsWith('..') ||
        isAbsolute(fromTmp) ||
        fromTmp.includes(sep) ||
        !fromTmp.startsWith('lyra-peer-compatibility-')
      ) {
        throw new Error(`Refusing to clean unvalidated temporary path ${JSON.stringify(createdWorkspace)}.`);
      }
      await removeWorkspace(cleanupCandidate);
    } catch (cleanupError) {
      preserveCleanupFailure(primaryError, cleanupError);
    }
    throw primaryError;
  }
  let primaryError;
  let result;
  try {
    result = await operation(workspace);
  } catch (error) {
    primaryError = error;
  }
  try {
    await removeWorkspace(workspace);
  } catch (cleanupError) {
    if (!primaryError) throw cleanupError;
    preserveCleanupFailure(primaryError, cleanupError);
  }
  if (primaryError) throw primaryError;
  return result;
}

export function fixtureTarget(root, relativePath) {
  if (
    typeof relativePath !== 'string' ||
    relativePath.length === 0 ||
    isAbsolute(relativePath) ||
    relativePath.split(/[\\/]/u).includes('..')
  ) {
    throw new Error(`Unsafe embedded consumer path ${JSON.stringify(relativePath)}.`);
  }
  const target = resolve(root, relativePath);
  const fromRoot = relative(root, target);
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) {
    throw new Error(`Embedded consumer path escaped its root: ${relativePath}.`);
  }
  return target;
}

export async function writeConsumerFiles(consumerRoot, files) {
  await mkdir(consumerRoot, { recursive: true });
  for (const [relativePath, contents] of files) {
    if (typeof contents !== 'string') {
      throw new TypeError(`Embedded consumer file ${relativePath} must contain text.`);
    }
    const target = fixtureTarget(consumerRoot, relativePath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
}

export async function readExactHandle(handle, size, label) {
  const length = Number(size);
  if (!Number.isSafeInteger(length) || length < 0 || length > MAX_PEER_FILE_BYTES) {
    throw new Error(`${label} has an unsafe compressed size.`);
  }
  const bytes = Buffer.allocUnsafe(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(bytes, offset, length - offset, offset);
    if (bytesRead === 0) throw new Error(`${label} changed or ended while being read.`);
    offset += bytesRead;
  }
  const extra = Buffer.allocUnsafe(1);
  const { bytesRead: extraBytes } = await handle.read(extra, 0, 1, length);
  if (extraBytes !== 0) throw new Error(`${label} changed or grew while being read.`);
  return bytes;
}
