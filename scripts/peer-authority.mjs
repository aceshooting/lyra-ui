import { randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { lstat, open, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve, win32 as pathWin32 } from 'node:path';
import {
  MANAGED_PEER_NAMES,
  isRecord,
  stableVersion,
  compareVersions,
  versionSatisfiesManagedRange,
  validateAuthorityShape,
  resolvePeerProfiles,
  lockResolutionVersion,
} from './peer-profiles.mjs';
import { parsePnpmLockState, expectedLockResolution, validateLockReference } from './peer-pnpm-lock.mjs';
import { preserveCleanupFailure, readExactHandle } from './peer-workspace.mjs';

function validatePackagePeerManifest(authority, packageManifest) {
  if (!isRecord(packageManifest) || packageManifest.name !== authority.packageName) {
    throw new Error(`Peer compatibility package manifest must name ${authority.packageName}.`);
  }
  if (!isRecord(packageManifest.peerDependencies)) {
    throw new Error('Peer compatibility package manifest has no peerDependencies object.');
  }
  for (const name of MANAGED_PEER_NAMES) {
    const expected = authority.managedPeerRanges[name];
    const actual = packageManifest.peerDependencies[name];
    if (actual !== expected) {
      throw new Error(
        `Package manifest peer range drift for ${name}: expected ${expected}, found ${JSON.stringify(actual)}.`,
      );
    }
    if (packageManifest.peerDependenciesMeta?.[name]?.optional !== true) {
      throw new Error(`Package manifest optional-peer metadata drift for ${name}.`);
    }
  }
}

function devRangeBase(range, name) {
  if (typeof range !== 'string' || !range.startsWith('^')) {
    throw new Error(`Dev-range base mismatch for ${name}: expected one caret version, found ${JSON.stringify(range)}.`);
  }
  return stableVersion(range.slice(1), `dev-range base for ${name}`);
}

export function validatePeerCompatibilityDocuments({ authority, packageManifest, lockfileText }) {
  const profiles = resolvePeerProfiles(authority);
  validatePackagePeerManifest(authority, packageManifest);
  if (!isRecord(packageManifest.devDependencies)) {
    throw new Error('Peer compatibility package manifest has no devDependencies object.');
  }
  const lockState = parsePnpmLockState(lockfileText, authority.importer);
  const lockImporter = lockState.importer;
  for (const name of MANAGED_PEER_NAMES) {
    const current = authority.currentVersions[name];
    const devRange = packageManifest.devDependencies[name];
    const base = devRangeBase(devRange, name);
    if (base !== current) {
      throw new Error(
        `dev-range base mismatch for ${name}: current profile requires ${current}, found ${base}.`,
      );
    }
    const lockEntry = lockImporter[name];
    if (!isRecord(lockEntry)) throw new Error(`current lock mismatch for ${name}: entry is missing.`);
    if (lockEntry.specifier !== devRange) {
      throw new Error(
        `current lock specifier mismatch for ${name}: expected ${devRange}, found ${JSON.stringify(lockEntry.specifier)}.`,
      );
    }
    const locked = lockResolutionVersion(lockEntry.version, name);
    if (locked !== current) {
      throw new Error(
        `current lock mismatch for ${name}: expected ${current}, found ${locked}.`,
      );
    }
    const expectedResolution = expectedLockResolution(name, current, authority.currentVersions);
    if (lockEntry.version !== expectedResolution) {
      throw new Error(
        `current lock mismatch for ${name}: expected resolution ${expectedResolution}, found ${JSON.stringify(lockEntry.version)}.`,
      );
    }
    validateLockReference(lockState, name, current, expectedResolution, `current lock for ${name}`);
  }
  return Object.freeze({ authority, lockImporter, packageManifest, profiles });
}

export function assertNoManagedPeerRangeRewrites({
  authority,
  beforeManifest,
  afterManifest,
}) {
  validateAuthorityShape(authority);
  validatePackagePeerManifest(authority, beforeManifest);
  if (!isRecord(afterManifest?.peerDependencies)) {
    throw new Error('After-upgrade package manifest has no peerDependencies object.');
  }
  for (const name of MANAGED_PEER_NAMES) {
    const before = beforeManifest.peerDependencies[name];
    const after = afterManifest.peerDependencies[name];
    if (after !== before) {
      throw new Error(
        `authority-managed peer range rewrite for ${name}: ${before} became ${JSON.stringify(after)}. ` +
          'Dependency upgrades may update dev pins, but these reviewed peer floors are immutable.',
      );
    }
  }
}

function deriveCurrentVersions({ authority, packageManifest, lockfileText }) {
  validateAuthorityShape(authority);
  validatePackagePeerManifest(authority, packageManifest);
  const lockState = parsePnpmLockState(lockfileText, authority.importer);
  const lockImporter = lockState.importer;
  const currentVersions = {};
  for (const name of MANAGED_PEER_NAMES) {
    const devRange = packageManifest.devDependencies?.[name];
    const base = devRangeBase(devRange, name);
    if (!versionSatisfiesManagedRange(base, authority.managedPeerRanges[name], name)) {
      throw new Error(
        `Updated dev pin for ${name} (${base}) is outside managed range ${authority.managedPeerRanges[name]}.`,
      );
    }
    if (compareVersions(base, authority.currentVersions[name]) < 0) {
      throw new Error(
        `Current-version downgrade for ${name}: reviewed current ${authority.currentVersions[name]} would become ${base}.`,
      );
    }
    currentVersions[name] = base;
  }
  for (const name of MANAGED_PEER_NAMES) {
    const devRange = packageManifest.devDependencies[name];
    const base = currentVersions[name];
    const lockEntry = lockImporter[name];
    if (!isRecord(lockEntry) || lockEntry.specifier !== devRange) {
      throw new Error(`Updated lock specifier for ${name} does not match ${devRange}.`);
    }
    const locked = lockResolutionVersion(lockEntry.version, name);
    if (locked !== base) {
      throw new Error(`Updated lock version for ${name} is ${locked}; dev-range base is ${base}.`);
    }
    const expectedResolution = expectedLockResolution(name, base, currentVersions);
    if (lockEntry.version !== expectedResolution) {
      throw new Error(
        `Updated lock resolution for ${name} must be ${expectedResolution}; found ${JSON.stringify(lockEntry.version)}.`,
      );
    }
    validateLockReference(lockState, name, base, expectedResolution, `updated lock for ${name}`);
  }
  return currentVersions;
}

const ROOT_PACKAGE_MANAGER_PATTERN = /^pnpm@((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/u;

/**
 * Extracts the exact pnpm patch a root `package.json#packageManager` pins. `upgrade.sh` bumps that
 * field (via `npm-check-updates --dep packageManager`) in the same run it later calls
 * `synchronizeAuthorityCurrentVersions`/`writeSynchronizedAuthority` with, so this is the one place
 * that keeps `scripts/peer-compatibility-profiles.json`'s `packageManagers.pnpm` authority from
 * drifting behind the bump that produced it.
 */
function pnpmVersionFromRootManifest(rootManifest) {
  const match = ROOT_PACKAGE_MANAGER_PATTERN.exec(String(rootManifest?.packageManager ?? ''));
  if (!match) {
    throw new Error(
      `Root packageManager must be one exact pnpm@x.y.z pin; found ${JSON.stringify(rootManifest?.packageManager)}.`,
    );
  }
  return match[1];
}

export function synchronizeAuthorityCurrentVersions({ authority, packageManifest, lockfileText, rootManifest }) {
  const synchronized = structuredClone(authority);
  synchronized.currentVersions = deriveCurrentVersions({ authority, packageManifest, lockfileText });
  if (rootManifest !== undefined) {
    synchronized.packageManagers = {
      ...synchronized.packageManagers,
      pnpm: pnpmVersionFromRootManifest(rootManifest),
    };
  }
  // Fixture installs use these exact versions; keep them on the workspace's own dev ranges so a
  // dependency upgrade cannot leave a fixture on browser builds the CI image no longer carries.
  const toolSources = { ...rootManifest?.devDependencies, ...packageManifest?.devDependencies };
  for (const name of Object.keys(synchronized.toolchain ?? {})) {
    const base = /^[~^]?(\d+\.\d+\.\d+)$/.exec(String(toolSources[name] ?? ''))?.[1];
    if (base) synchronized.toolchain = { ...synchronized.toolchain, [name]: base };
  }
  resolvePeerProfiles(synchronized);
  return synchronized;
}

const authorityTransactionTails = new Map();

async function serializeAuthorityTransaction(targetPath, transaction) {
  const transactionKey = join(await realpath(dirname(targetPath)), basename(targetPath));
  const preceding = authorityTransactionTails.get(transactionKey) ?? Promise.resolve();
  let release;
  const current = new Promise((resolveRelease) => {
    release = resolveRelease;
  });
  authorityTransactionTails.set(transactionKey, current);
  await preceding;
  try {
    return await transaction();
  } finally {
    release();
    if (authorityTransactionTails.get(transactionKey) === current) {
      authorityTransactionTails.delete(transactionKey);
    }
  }
}

async function syncAuthorityDurabilityPath(durablePath, targetPath, openImpl) {
  let handle;
  let durableError;
  try {
    const flags = durablePath === targetPath
      ? fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0)
      : 'r';
    handle = await openImpl(durablePath, flags);
    await handle.sync();
  } catch (error) {
    if (!(process.platform === 'win32' && durablePath === dirname(targetPath) &&
      ['EINVAL', 'ENOTSUP', 'EPERM'].includes(error?.code))) {
      durableError = error;
    }
  } finally {
    try {
      await handle?.close();
    } catch (closeError) {
      if (!durableError) durableError = closeError;
      else preserveCleanupFailure(durableError, closeError);
    }
  }
  if (durableError) throw durableError;
}

function authorityParentIdentity(metadata) {
  return { dev: metadata.dev, ino: metadata.ino };
}

function sameAuthorityParentIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}

async function bindAuthorityParent(targetPath) {
  const parentPath = dirname(targetPath);
  const metadata = await lstat(parentPath, { bigint: true });
  if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
    throw new Error('Peer-compatibility authority parent must be one real directory, not a symbolic link.');
  }
  const canonicalParent = await realpath(parentPath);
  const requestedParent = resolve(parentPath);
  const samePath = process.platform === 'win32'
    ? pathWin32.normalize(canonicalParent).toLowerCase() === pathWin32.normalize(requestedParent).toLowerCase()
    : canonicalParent === requestedParent;
  if (!samePath) {
    throw new Error('Peer-compatibility authority parent path must not traverse symbolic links.');
  }
  return authorityParentIdentity(metadata);
}

async function assertAuthorityParentIdentity(targetPath, expected) {
  const metadata = await lstat(dirname(targetPath), { bigint: true });
  if (
    !metadata.isDirectory() ||
    metadata.isSymbolicLink() ||
    !sameAuthorityParentIdentity(authorityParentIdentity(metadata), expected)
  ) {
    throw new Error('Peer-compatibility authority parent changed identity during synchronization.');
  }
}

function authorityTargetIdentity(metadata) {
  return {
    ctimeNs: metadata.ctimeNs,
    dev: metadata.dev,
    ino: metadata.ino,
    mode: metadata.mode,
    mtimeNs: metadata.mtimeNs,
    nlink: metadata.nlink,
    size: metadata.size,
  };
}

function sameAuthorityTargetIdentity(left, right) {
  return Object.keys(left).every((key) => left[key] === right[key]);
}

function authorityFileCustodyIdentity(metadata) {
  return { dev: metadata.dev, ino: metadata.ino };
}

function sameAuthorityFileCustodyIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}

function authorityCommittedFileIdentity(metadata) {
  return {
    dev: metadata.dev,
    ino: metadata.ino,
    mode: metadata.mode,
    nlink: metadata.nlink,
    size: metadata.size,
  };
}

function sameAuthorityCommittedFileIdentity(left, right) {
  return Object.keys(left).every((key) => left[key] === right[key]);
}

async function assertAuthorityTargetIdentity(targetPath, expected) {
  const metadata = await lstat(targetPath, { bigint: true });
  if (
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    !sameAuthorityTargetIdentity(authorityTargetIdentity(metadata), expected)
  ) {
    throw new Error('Peer-compatibility authority changed identity during synchronization.');
  }
}

async function readBoundAuthorityText(
  path,
  label,
  {
    expectedIdentity,
    lstatImpl = lstat,
    openImpl = open,
  } = {},
) {
  const pathMetadata = await lstatImpl(path, { bigint: true });
  if (!pathMetadata.isFile() || pathMetadata.isSymbolicLink() || pathMetadata.nlink !== 1n) {
    throw new Error(`${label} must remain one regular, singly-linked file without symbolic links.`);
  }
  const pathIdentity = authorityTargetIdentity(pathMetadata);
  if (expectedIdentity && !sameAuthorityTargetIdentity(pathIdentity, expectedIdentity)) {
    throw new Error(`${label} changed identity during synchronization.`);
  }
  const handle = await openImpl(path, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  let primaryError;
  try {
    const openedMetadata = await handle.stat({ bigint: true });
    const openedIdentity = authorityTargetIdentity(openedMetadata);
    if (
      !openedMetadata.isFile() ||
      openedMetadata.nlink !== 1n ||
      !sameAuthorityTargetIdentity(pathIdentity, openedIdentity)
    ) {
      throw new Error(`${label} changed inode before its bytes could be bound.`);
    }
    const bytes = await readExactHandle(handle, openedMetadata.size, label);
    const afterReadIdentity = authorityTargetIdentity(await handle.stat({ bigint: true }));
    if (!sameAuthorityTargetIdentity(openedIdentity, afterReadIdentity)) {
      throw new Error(`${label} changed while its bytes were being read.`);
    }
    const finalPathMetadata = await lstatImpl(path, { bigint: true });
    if (
      !finalPathMetadata.isFile() ||
      finalPathMetadata.isSymbolicLink() ||
      !sameAuthorityTargetIdentity(openedIdentity, authorityTargetIdentity(finalPathMetadata))
    ) {
      throw new Error(`${label} changed path identity while its bytes were being bound.`);
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      throw new Error(`${label} is not valid UTF-8: ${error instanceof Error ? error.message : error}.`);
    }
    return { identity: openedIdentity, text };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    try {
      await handle.close();
    } catch (closeError) {
      if (primaryError) preserveCleanupFailure(primaryError, closeError);
      else throw closeError; // oxlint-disable-line eslint/no-unsafe-finally -- no primary error is in flight on this branch
    }
  }
}

export async function writeSynchronizedAuthority(
  { authority, authorityPath: targetPath, authorityText, packageManifest, lockfileText, rootManifest },
  {
    openImpl = open,
    removeImpl = rm,
    renameImpl = rename,
  } = {},
) {
  if (!isAbsolute(targetPath)) throw new Error('Peer-compatibility authority path must be absolute.');
  return serializeAuthorityTransaction(targetPath, async () => {
    const parentIdentity = await bindAuthorityParent(targetPath);
    const synchronized = synchronizeAuthorityCurrentVersions({
      authority,
      packageManifest,
      lockfileText,
      rootManifest,
    });
    validatePeerCompatibilityDocuments({ authority: synchronized, packageManifest, lockfileText });
    const output = `${JSON.stringify(synchronized, null, 2)}\n`;
    const initialLive = await readBoundAuthorityText(
      targetPath,
      'Peer-compatibility live authority',
      { openImpl },
    );
    const targetIdentity = initialLive.identity;
    await assertAuthorityParentIdentity(targetPath, parentIdentity);
    if (initialLive.text !== authorityText) {
      throw new Error('Peer-compatibility live authority changed; the supplied source is stale.');
    }

    if (output === authorityText) {
      const confirmedLive = await readBoundAuthorityText(
        targetPath,
        'Peer-compatibility no-op authority',
        { expectedIdentity: targetIdentity, openImpl },
      );
      await assertAuthorityParentIdentity(targetPath, parentIdentity);
      if (confirmedLive.text !== authorityText) {
        throw new Error('Peer-compatibility authority changed during its no-op synchronization check.');
      }
      return synchronized;
    }

    const transactionId = `${process.pid}-${randomUUID()}`;
    const temporaryPath = `${targetPath}.tmp-${transactionId}`;
    let primaryError;
    let temporaryHandle;
    let temporaryCustodyIdentity;
    let temporaryIdentity;
    let temporaryPresent = false;
    try {
      temporaryHandle = await openImpl(temporaryPath, 'wx', 0o644);
      temporaryPresent = true;
      const openedTemporaryMetadata = await temporaryHandle.stat({ bigint: true });
      if (!openedTemporaryMetadata.isFile() || openedTemporaryMetadata.nlink !== 1n) {
        throw new Error('Peer-compatibility staged authority must open as one regular, singly-linked file.');
      }
      temporaryCustodyIdentity = authorityFileCustodyIdentity(openedTemporaryMetadata);
      await temporaryHandle.writeFile(output, { encoding: 'utf8' });
      await temporaryHandle.sync();
      const temporaryMetadata = await temporaryHandle.stat({ bigint: true });
      if (!temporaryMetadata.isFile() || temporaryMetadata.nlink !== 1n) {
        throw new Error('Peer-compatibility staged authority must be one regular, singly-linked file.');
      }
      temporaryIdentity = authorityTargetIdentity(temporaryMetadata);
      await temporaryHandle.close();
      temporaryHandle = undefined;
      await assertAuthorityParentIdentity(targetPath, parentIdentity);

      const precommit = await readBoundAuthorityText(
        targetPath,
        'Peer-compatibility precommit authority',
        { expectedIdentity: targetIdentity, openImpl },
      );
      await assertAuthorityParentIdentity(targetPath, parentIdentity);
      if (precommit.text !== authorityText) {
        throw new Error(
          'Peer-compatibility authority changed before its atomic replacement could commit.',
        );
      }
      const staged = await readBoundAuthorityText(
        temporaryPath,
        'Peer-compatibility staged authority',
        { expectedIdentity: temporaryIdentity, openImpl },
      );
      if (staged.text !== output) {
        throw new Error('Peer-compatibility staged authority bytes changed before atomic replacement.');
      }
      const finalPrecommit = await readBoundAuthorityText(
        targetPath,
        'Peer-compatibility final precommit authority',
        { expectedIdentity: targetIdentity, openImpl },
      );
      if (finalPrecommit.text !== authorityText) {
        throw new Error(
          'Peer-compatibility authority changed during staged verification; atomic replacement was refused.',
        );
      }
      await assertAuthorityParentIdentity(targetPath, parentIdentity);
      await assertAuthorityTargetIdentity(targetPath, targetIdentity);
      await assertAuthorityTargetIdentity(temporaryPath, temporaryIdentity);
      await renameImpl(temporaryPath, targetPath);
      temporaryPresent = false;
      await assertAuthorityParentIdentity(targetPath, parentIdentity);
      const committed = await readBoundAuthorityText(
        targetPath,
        'Peer-compatibility committed authority',
        { openImpl },
      );
      if (
        !sameAuthorityCommittedFileIdentity(
          authorityCommittedFileIdentity(committed.identity),
          authorityCommittedFileIdentity(temporaryIdentity),
        )
      ) {
        throw new Error(
          'Peer-compatibility atomic replacement committed an unexpected staged inode; durability is uncertain.',
        );
      }
      if (committed.text !== output) {
        throw new Error('Peer-compatibility atomic replacement did not commit the staged bytes.');
      }
      await syncAuthorityDurabilityPath(targetPath, targetPath, openImpl);
      await syncAuthorityDurabilityPath(dirname(targetPath), targetPath, openImpl);
      const durable = await readBoundAuthorityText(
        targetPath,
        'Peer-compatibility durable authority',
        { expectedIdentity: committed.identity, openImpl },
      );
      await assertAuthorityParentIdentity(targetPath, parentIdentity);
      if (durable.text !== output) {
        throw new Error(
          'Peer-compatibility authority changed before its durable atomic replacement completed.',
        );
      }
      return synchronized;
    } catch (error) {
      primaryError = error;
      try {
        await temporaryHandle?.close();
      } catch (cleanupError) {
        preserveCleanupFailure(primaryError, cleanupError);
      }
      if (temporaryPresent) {
        let parentStillBound = false;
        try {
          await assertAuthorityParentIdentity(targetPath, parentIdentity);
          parentStillBound = true;
        } catch (cleanupError) {
          preserveCleanupFailure(primaryError, cleanupError);
        }
        if (parentStillBound) {
          try {
            const cleanupMetadata = await lstat(temporaryPath, { bigint: true });
            if (
              !cleanupMetadata.isFile() ||
              cleanupMetadata.isSymbolicLink() ||
              cleanupMetadata.nlink !== 1n ||
              !temporaryCustodyIdentity ||
              !sameAuthorityFileCustodyIdentity(
                authorityFileCustodyIdentity(cleanupMetadata),
                temporaryCustodyIdentity,
              )
            ) {
              throw new Error(
                'Peer-compatibility staged authority changed identity; refusing unsafe path cleanup.',
              );
            }
            await removeImpl(temporaryPath, { force: true });
            temporaryPresent = false;
            await syncAuthorityDurabilityPath(dirname(targetPath), targetPath, openImpl);
          } catch (cleanupError) {
            preserveCleanupFailure(primaryError, cleanupError);
          }
        }
      }
      throw primaryError;
    }
  });
}
