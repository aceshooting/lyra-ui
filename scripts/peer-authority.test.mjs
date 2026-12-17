import assert from 'node:assert/strict';
import {
  access,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import {
  CURRENT_VERSIONS,
  authorityFixture,
  packageManifestFixture,
  lockfileFixture,
  loadChecker,
} from './peer-test-fixtures.mjs';

test('validates synchronized authority completely and replaces it atomically without partial writes', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-write-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const updatedVersions = { ...CURRENT_VERSIONS, 'chart.js': '4.6.0' };
  const request = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(updatedVersions),
    packageManifest: packageManifestFixture(updatedVersions),
  };
  try {
    await writeFile(authorityPath, authorityText);

    const noOpRequest = {
      authority,
      authorityPath,
      authorityText,
      lockfileText: lockfileFixture(),
      packageManifest: packageManifestFixture(),
    };
    await writeFile(authorityPath, `${authorityText} `);
    await assert.rejects(
      writeSynchronizedAuthority(noOpRequest),
      /authority changed|live authority|stale/iu,
      'even a computed no-op must re-read its live authority before returning',
    );
    await writeFile(authorityPath, authorityText);

    await assert.rejects(
      writeSynchronizedAuthority(request, {
        renameImpl: async () => {
          throw new Error('forced rename failure');
        },
      }),
      /forced rename failure/u,
    );
    assert.equal(await readFile(authorityPath, 'utf8'), authorityText);
    assert.deepEqual(
      (await readdir(root)).filter((entry) => entry.includes('.tmp-')),
      [],
    );

    const invalidRequest = {
      ...request,
      lockfileText: request.lockfileText.replace('        version: 1.12.2\n', '        version: 1.12.1\n'),
    };
    let attemptedWrite = false;
    await assert.rejects(
      writeSynchronizedAuthority(invalidRequest, {
        writeFileImpl: async () => {
          attemptedWrite = true;
          throw new Error('must not write invalid authority');
        },
      }),
      /Updated lock version.*mammoth/iu,
    );
    assert.equal(attemptedWrite, false);
    assert.equal(await readFile(authorityPath, 'utf8'), authorityText);

    const synchronized = await writeSynchronizedAuthority(request);
    assert.equal(synchronized.currentVersions['chart.js'], '4.6.0');
    assert.equal(
      JSON.parse(await readFile(authorityPath, 'utf8')).currentVersions['chart.js'],
      '4.6.0',
    );

    await writeFile(authorityPath, authorityText);
    const durabilityEvents = [];
    const openImpl = async (path, flags, mode) => {
      if (path === dirname(authorityPath)) {
        await access(authorityPath);
      }
      const handle = await open(path, flags, mode);
      return {
        close: async () => {
          durabilityEvents.push(`close:${path}`);
          await handle.close();
        },
        read: (...args) => handle.read(...args),
        readFile: (...args) => handle.readFile(...args),
        stat: (...args) => handle.stat(...args),
        sync: async () => {
          durabilityEvents.push(`sync:${path}`);
          await handle.sync();
        },
        writeFile: (...args) => handle.writeFile(...args),
      };
    };
    await writeSynchronizedAuthority(request, {
      openImpl,
      renameImpl: async (from, to) => {
        durabilityEvents.push(`rename:${from}->${to}`);
        await rename(from, to);
      },
    });
    const temporarySync = durabilityEvents.findIndex((event) =>
      event.startsWith(`sync:${authorityPath}.tmp-`),
    );
    const durableRename = durabilityEvents.findIndex((event) => event.startsWith('rename:'));
    const directorySync = durabilityEvents.findIndex((event) => event === `sync:${dirname(authorityPath)}`);
    assert.ok(temporarySync >= 0, 'temporary authority bytes must be fsynced');
    assert.ok(durableRename > temporarySync, 'rename must follow the temporary-file fsync');
    assert.ok(directorySync > durableRename, 'parent directory must be fsynced after rename');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writes a bumped root packageManager into the on-disk pnpm authority', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-pnpm-sync-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const request = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(),
    packageManifest: packageManifestFixture(),
    rootManifest: { packageManager: 'pnpm@12.5.1' },
  };
  try {
    await writeFile(authorityPath, authorityText);
    const synchronized = await writeSynchronizedAuthority(request);
    assert.equal(synchronized.packageManagers.pnpm, '12.5.1');
    assert.equal(
      JSON.parse(await readFile(authorityPath, 'utf8')).packageManagers.pnpm,
      '12.5.1',
      'a bumped root packageManager must land in the checked-in authority file, not just the return value',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('preserves a noncooperating authority write at the commit CAS boundary', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-cas-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const concurrentText = `${authorityText}noncooperating-writer\n`;
  const updatedVersions = { ...CURRENT_VERSIONS, 'chart.js': '4.6.0' };
  const updateRequest = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(updatedVersions),
    packageManifest: packageManifestFixture(updatedVersions),
  };
  try {
    await writeFile(authorityPath, authorityText);
    let commitRaceInjected = false;
    let targetOpens = 0;
    await assert.rejects(
      writeSynchronizedAuthority(updateRequest, {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (path !== authorityPath || typeof flags !== 'number' || (targetOpens += 1) !== 2) {
            return handle;
          }
          return {
            close: (...args) => handle.close(...args),
            read: async (...args) => {
              const result = await handle.read(...args);
              if (!commitRaceInjected && result.bytesRead > 0) {
                commitRaceInjected = true;
                await writeFile(authorityPath, concurrentText);
              }
              return result;
            },
            stat: (...args) => handle.stat(...args),
          };
        },
      }),
      /authority changed|concurrent|compare-and-swap|stale/iu,
      'a competing write between the final comparison and commit must fail closed',
    );
    assert.equal(commitRaceInjected, true, 'the commit-boundary race fixture must run');
    assert.equal(
      await readFile(authorityPath, 'utf8'),
      concurrentText,
      'a failed precommit comparison must preserve the noncooperating writer bytes',
    );

    assert.deepEqual(
      (await readdir(root)).filter((entry) => entry.includes('.tmp-') || entry.includes('.backup-')),
      [],
      'failed CAS attempts must clean their private transaction artifacts',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('preserves a noncooperating authority write at the no-op CAS boundary', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-noop-cas-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const concurrentText = `${authorityText}noncooperating-writer\n`;
  const request = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(),
    packageManifest: packageManifestFixture(),
  };
  try {
    await writeFile(authorityPath, authorityText);
    let noOpRaceInjected = false;
    await assert.rejects(
      writeSynchronizedAuthority(request, {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (path !== authorityPath || typeof flags !== 'number' || noOpRaceInjected) {
            return handle;
          }
          return {
            close: async () => {
              await handle.close();
              noOpRaceInjected = true;
              await writeFile(authorityPath, concurrentText);
            },
            read: (...args) => handle.read(...args),
            stat: (...args) => handle.stat(...args),
          };
        },
      }),
      /authority changed|concurrent|compare-and-swap|stale/iu,
      'a competing write after a no-op comparison must fail closed',
    );
    assert.equal(noOpRaceInjected, true, 'the no-op boundary race fixture must run');
    assert.equal(
      await readFile(authorityPath, 'utf8'),
      concurrentText,
      'a failed no-op CAS must preserve the noncooperating writer bytes',
    );
    assert.deepEqual(
      (await readdir(root)).filter((entry) => entry.includes('.tmp-') || entry.includes('.backup-')),
      [],
      'a failed no-op CAS must clean its private transaction artifacts',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('serializes authority synchronizers across their complete no-op transaction', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-serialize-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const request = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(),
    packageManifest: packageManifestFixture(),
  };
  let releaseFirstRead;
  const firstReadRelease = new Promise((resolveRelease) => {
    releaseFirstRead = resolveRelease;
  });
  let reportFirstRead;
  const firstReadStarted = new Promise((resolveStarted) => {
    reportFirstRead = resolveStarted;
  });
  try {
    await writeFile(authorityPath, authorityText);
    let firstRead = true;
    const first = writeSynchronizedAuthority(request, {
      openImpl: async (path, flags, mode) => {
        const handle = await open(path, flags, mode);
        if (path !== authorityPath || typeof flags !== 'number' || !firstRead) return handle;
        firstRead = false;
        return {
          close: (...args) => handle.close(...args),
          read: async (...args) => {
            const result = await handle.read(...args);
            if (result.bytesRead > 0) {
              reportFirstRead();
              await firstReadRelease;
            }
            return result;
          },
          stat: (...args) => handle.stat(...args),
        };
      },
    });
    await firstReadStarted;

    let secondEnteredTransaction = false;
    const second = writeSynchronizedAuthority(request, {
      openImpl: async (path, flags, mode) => {
        if (path === authorityPath && typeof flags === 'number') {
          secondEnteredTransaction = true;
        }
        return open(path, flags, mode);
      },
    });
    await new Promise((resolveTurn) => setImmediate(resolveTurn));
    const transactionsOverlapped = secondEnteredTransaction;
    releaseFirstRead();
    await Promise.all([first, second]);
    assert.equal(
      transactionsOverlapped,
      false,
      'a second cooperative synchronizer must not read until the first no-op transaction settles',
    );
  } finally {
    releaseFirstRead?.();
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects symlink authority files and parent paths', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-symlink-'));
  const authorityPath = join(root, 'peer-compatibility-profiles.json');
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const request = {
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(),
    packageManifest: packageManifestFixture(),
  };
  try {
    await writeFile(authorityPath, authorityText);
    const realAuthorityPath = join(root, 'real-authority.json');
    const symlinkAuthorityPath = join(root, 'symlink-authority.json');
    await writeFile(realAuthorityPath, authorityText);
    await symlink(realAuthorityPath, symlinkAuthorityPath);
    await assert.rejects(
      writeSynchronizedAuthority({ ...request, authorityPath: symlinkAuthorityPath }),
      /authority.*regular|symbolic link|symlink/iu,
    );

    const realParent = join(root, 'real-parent');
    const symlinkParent = join(root, 'symlink-parent');
    await mkdir(realParent);
    await writeFile(join(realParent, 'authority.json'), authorityText);
    await symlink(realParent, symlinkParent);
    await assert.rejects(
      writeSynchronizedAuthority({
        ...request,
        authorityPath: join(symlinkParent, 'authority.json'),
      }),
      /authority.*parent|symbolic link|symlink/iu,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('binds authority and staged temp inodes and never cleans through a rebound parent', async () => {
  const { writeSynchronizedAuthority } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-authority-inodes-'));
  const authority = authorityFixture();
  const authorityText = `${JSON.stringify(authority, null, 2)}\n`;
  const updatedVersions = { ...CURRENT_VERSIONS, 'chart.js': '4.6.0' };
  const requestFor = (authorityPath) => ({
    authority,
    authorityPath,
    authorityText,
    lockfileText: lockfileFixture(updatedVersions),
    packageManifest: packageManifestFixture(updatedVersions),
  });
  try {
    const targetPath = join(root, 'authority.json');
    const targetBackup = join(root, 'authority-original.json');
    const victimPath = join(root, 'victim.json');
    await writeFile(targetPath, authorityText);
    await writeFile(victimPath, 'victim-bytes\n');
    let targetOpenSwapped = false;
    await assert.rejects(
      writeSynchronizedAuthority(
        {
          ...requestFor(targetPath),
          lockfileText: lockfileFixture(),
          packageManifest: packageManifestFixture(),
        },
        {
          openImpl: async (path, flags, mode) => {
            if (path !== targetPath || typeof flags !== 'number') return open(path, flags, mode);
            targetOpenSwapped = true;
            await rename(targetPath, targetBackup);
            await symlink(victimPath, targetPath);
            try {
              return await open(path, flags, mode);
            } finally {
              await rm(targetPath, { force: true });
              await rename(targetBackup, targetPath);
            }
          },
        },
      ),
      /authority.*regular|symbolic link|symlink|ELOOP|identity/iu,
    );
    assert.equal(targetOpenSwapped, true, 'the bound target-open swap fixture must run');
    assert.equal(await readFile(targetPath, 'utf8'), authorityText);

    let tempSwapRan = false;
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (flags !== 'wx') return handle;
          return {
            close: async () => {
              await handle.close();
              await rename(path, `${path}.original`);
              await symlink(victimPath, path);
              tempSwapRan = true;
            },
            read: (...args) => handle.read(...args),
            stat: (...args) => handle.stat(...args),
            sync: (...args) => handle.sync(...args),
            writeFile: (...args) => handle.writeFile(...args),
          };
        },
      }),
      /temporary|staged|symbolic link|symlink|identity|atomic replacement/iu,
    );
    assert.equal(tempSwapRan, true, 'the staged-temp swap fixture must run');
    assert.equal((await lstat(targetPath)).isSymbolicLink(), false);
    assert.equal(await readFile(targetPath, 'utf8'), authorityText);

    let regularTempSentinelPath;
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (flags !== 'wx') return handle;
          return {
            close: async () => {
              await handle.close();
              await rename(path, `${path}.owned-original`);
              await writeFile(path, 'attacker-regular-sentinel\n');
              regularTempSentinelPath = path;
            },
            read: (...args) => handle.read(...args),
            stat: (...args) => handle.stat(...args),
            sync: (...args) => handle.sync(...args),
            writeFile: (...args) => handle.writeFile(...args),
          };
        },
      }),
      /staged|identity|atomic replacement/iu,
    );
    assert.equal(
      await readFile(regularTempSentinelPath, 'utf8'),
      'attacker-regular-sentinel\n',
      'cleanup must not delete a regular replacement at the private temp pathname',
    );
    assert.equal(await readFile(targetPath, 'utf8'), authorityText);

    const tempArtifactsBeforePartialWrite = (await readdir(root))
      .filter((entry) => entry.startsWith('authority.json.tmp-'))
      .sort();
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (flags !== 'wx') return handle;
          return {
            close: (...args) => handle.close(...args),
            read: (...args) => handle.read(...args),
            stat: (...args) => handle.stat(...args),
            sync: (...args) => handle.sync(...args),
            writeFile: async (output, options) => {
              await handle.writeFile(String(output).slice(0, 32), options);
              throw new Error('forced partial stage write');
            },
          };
        },
      }),
      /forced partial stage write/iu,
    );
    assert.deepEqual(
      (await readdir(root)).filter((entry) => entry.startsWith('authority.json.tmp-')).sort(),
      tempArtifactsBeforePartialWrite,
      'a failed partial write must clean its owned temp inode while preserving the attacker sentinel',
    );

    const stagedReadConcurrentText = `${authorityText}staged-read-writer\n`;
    let stagedReadRaceInjected = false;
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        openImpl: async (path, flags, mode) => {
          if (
            !stagedReadRaceInjected &&
            typeof flags === 'number' &&
            path.startsWith(`${targetPath}.tmp-`)
          ) {
            stagedReadRaceInjected = true;
            await writeFile(targetPath, stagedReadConcurrentText);
          }
          return open(path, flags, mode);
        },
      }),
      /final precommit|authority changed|atomic replacement.*refused|identity/iu,
    );
    assert.equal(stagedReadRaceInjected, true, 'the staged-read target race fixture must run');
    assert.equal(
      await readFile(targetPath, 'utf8'),
      stagedReadConcurrentText,
      'a target write during staged verification must not be overwritten',
    );
    await writeFile(targetPath, authorityText);

    let lateTempPath;
    let lateTempSwapInjected = false;
    let lateTempTargetOpens = 0;
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        openImpl: async (path, flags, mode) => {
          if (flags === 'wx') lateTempPath = path;
          if (
            path === targetPath &&
            typeof flags === 'number' &&
            (lateTempTargetOpens += 1) === 3
          ) {
            await rename(lateTempPath, `${lateTempPath}.late-original`);
            await symlink(victimPath, lateTempPath);
            lateTempSwapInjected = true;
          }
          return open(path, flags, mode);
        },
      }),
      /temporary|staged|symbolic link|symlink|identity/iu,
      'a temp swap during final target verification must fail before rename',
    );
    assert.equal(lateTempSwapInjected, true, 'the final-temp identity race fixture must run');
    assert.equal((await lstat(targetPath)).isSymbolicLink(), false);
    assert.equal(await readFile(targetPath, 'utf8'), authorityText);

    await assert.rejects(
      writeSynchronizedAuthority(requestFor(targetPath), {
        renameImpl: async (from, to) => {
          const stagedBytes = await readFile(from);
          await rename(from, `${from}.captured-staged`);
          const alternatePath = `${from}.alternate`;
          await writeFile(alternatePath, stagedBytes);
          await rename(alternatePath, to);
        },
      }),
      /unexpected staged inode|durability is uncertain/iu,
      'byte-identical replacement from a different inode must not be reported as the staged commit',
    );

    const liveParent = join(root, 'live-parent');
    const displacedParent = join(root, 'displaced-parent');
    const parentTarget = join(liveParent, 'authority.json');
    await mkdir(liveParent);
    await writeFile(parentTarget, authorityText);
    let attackerSentinelPath;
    await assert.rejects(
      writeSynchronizedAuthority(requestFor(parentTarget), {
        openImpl: async (path, flags, mode) => {
          const handle = await open(path, flags, mode);
          if (flags !== 'wx') return handle;
          return {
            close: async () => {
              await handle.close();
              await rename(liveParent, displacedParent);
              await mkdir(liveParent);
              attackerSentinelPath = join(liveParent, basename(path));
              await writeFile(attackerSentinelPath, 'attacker-sentinel\n');
            },
            read: (...args) => handle.read(...args),
            stat: (...args) => handle.stat(...args),
            sync: (...args) => handle.sync(...args),
            writeFile: (...args) => handle.writeFile(...args),
          };
        },
      }),
      /parent changed identity/iu,
    );
    assert.equal(await readFile(attackerSentinelPath, 'utf8'), 'attacker-sentinel\n');
    assert.equal(await readFile(join(displacedParent, 'authority.json'), 'utf8'), authorityText);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
