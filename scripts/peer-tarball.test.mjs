import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  MANAGED_PEER_RANGES,
  CURRENT_VERSIONS,
  REVIEWED_CHART_PACKAGE_PEER_RANGES,
  authorityFixture,
  quoteYamlKey,
  peerLockResolution,
  peerIntegrity,
  npmRegistryTarballUrl,
  splitLockfileFixture,
  tarGzip,
  refreshTarChecksum,
  mutateTarball,
  lyraTarball,
  loadChecker,
} from './peer-test-fixtures.mjs';

test('validates tar structure and exact package identity before staging immutable bound bytes', async () => {
  const {
    assertStagedTarballIntegrity,
    inspectPeerTarballArchive,
    stagePeerTarball,
  } = await loadChecker();
  const expectedPackage = { name: '@aceshooting/lyra-ui', version: '14.0.0' };
  const safeBytes = lyraTarball();
  const inspected = inspectPeerTarballArchive(safeBytes, { expectedPackage });
  assert.equal(inspected.name, expectedPackage.name);
  assert.equal(inspected.version, expectedPackage.version);

  for (const identity of [
    { name: '@aceshooting/not-lyra-ui', version: '14.0.0' },
    { name: '@aceshooting/lyra-ui', version: '13.0.1' },
  ]) {
    assert.throws(
      () => inspectPeerTarballArchive(lyraTarball(identity), { expectedPackage }),
      /tarball package (?:name|version).*expected/iu,
    );
  }

  for (const unsafe of [
    { name: 'package/../escape.js', body: 'bad' },
    { name: '/absolute.js', body: 'bad' },
    { name: 'package/link', type: '2', linkname: '../../outside' },
    { name: 'package/hard-link', type: '1', linkname: 'package/package.json' },
    { name: 'package/device', type: '3' },
  ]) {
    assert.throws(
      () => inspectPeerTarballArchive(lyraTarball({ extraEntries: [unsafe] }), { expectedPackage }),
      /unsafe tar|archive entry type|link/iu,
      JSON.stringify(unsafe),
    );
  }
  assert.throws(
    () => inspectPeerTarballArchive(
      lyraTarball({ extraEntries: [{ name: 'package/oversized.bin', declaredSize: 129 }] }),
      { expectedPackage, limits: { maxEntryBytes: 128 } },
    ),
    /archive entry.*size limit/iu,
  );

  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-tarball-security-'));
  try {
    const sourcePath = join(root, 'supplied.tgz');
    const workspace = join(root, 'workspace');
    await mkdir(workspace);
    await writeFile(sourcePath, safeBytes);
    const staged = await stagePeerTarball({ sourcePath, workspace, expectedPackage });
    const stagedRelative = relative(workspace, staged.path);
    assert.equal(stagedRelative.startsWith('..') || isAbsolute(stagedRelative), false);
    assert.equal(staged.sha256, createHash('sha256').update(safeBytes).digest('hex'));
    await assertStagedTarballIntegrity(staged);

    await writeFile(sourcePath, lyraTarball({ name: '@aceshooting/replaced' }));
    await assertStagedTarballIntegrity(staged);
    assert.deepEqual(await readFile(staged.path), safeBytes);

    await rm(staged.path);
    await writeFile(staged.path, lyraTarball({ version: '99.0.0' }));
    await assert.rejects(
      assertStagedTarballIntegrity(staged),
      /staged tarball (?:SHA-256 mismatch|changed identity|inode)/iu,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('admits the Map companion only with its exact validated archive identity', async () => {
  const { inspectPeerTarballArchive } = await loadChecker();
  const expectedPackage = { name: '@aceshooting/lyra-map', version: '1.0.0' };
  const inspected = inspectPeerTarballArchive(lyraTarball(expectedPackage), { expectedPackage });
  assert.equal(inspected.name, expectedPackage.name);
  assert.equal(inspected.version, expectedPackage.version);
  assert.throws(
    () => inspectPeerTarballArchive(lyraTarball({ ...expectedPackage, name: '@aceshooting/other' }), { expectedPackage }),
    /Tarball package name.*expected/u,
  );
  assert.throws(
    () => inspectPeerTarballArchive(lyraTarball({ ...expectedPackage, version: '1.0.1' }), { expectedPackage }),
    /Tarball package version.*expected/u,
  );
  assert.throws(
    () => inspectPeerTarballArchive(lyraTarball({ name: '@aceshooting/other', version: '1.0.0' }),
      { expectedPackage: { name: '@aceshooting/other', version: '1.0.0' } }),
    /Expected tarball package name/u,
  );
});

test('accepts omitted portable tar ownership while rejecting malformed ownership numbers', async () => {
  const { inspectPeerTarballArchive } = await loadChecker();
  const expectedPackage = { name: '@aceshooting/lyra-ui', version: '14.0.0' };
  const tarball = lyraTarball();
  const expectedContent = inspectPeerTarballArchive(tarball, { expectedPackage }).contentSha256;
  for (const blank of [0, 0x20]) {
    const portable = mutateTarball(tarball, (archive) => {
      archive.fill(blank, 108, 124);
      refreshTarChecksum(archive.subarray(0, 512));
    });
    assert.equal(inspectPeerTarballArchive(portable, { expectedPackage }).contentSha256, expectedContent);
  }
  for (const offset of [108, 116]) {
    for (const invalid of [Buffer.from('0000008\0'), Buffer.from([0x80, 0, 0, 0, 0, 0, 0, 1]), Buffer.from('0\0hidden')]) {
      const malformed = mutateTarball(tarball, (archive) => {
        invalid.copy(archive, offset);
        refreshTarChecksum(archive.subarray(0, 512));
      });
      assert.throws(
        () => inspectPeerTarballArchive(malformed, { expectedPackage }),
        /(?:uid|gid).*tar octal/iu,
      );
    }
  }
});

test('rejects portable tar ambiguities, collisions, malformed boundaries, and header tricks', async () => {
  const { inspectPeerTarballArchive } = await loadChecker();
  const expectedPackage = { name: '@aceshooting/lyra-ui', version: '14.0.0' };
  const safeEntries = [
    { name: 'package/', type: '5' },
    { name: 'package.json', prefix: 'package', body: '{"name":"@aceshooting/lyra-ui","version":"14.0.0"}\n' },
    { name: 'long.js', prefix: 'package/dist', body: 'export {};\n' },
  ];
  assert.equal(inspectPeerTarballArchive(tarGzip(safeEntries), { expectedPackage }).entries, 3);

  const collisionCorpora = [
    [{ name: 'package/dist/a.js', body: 'a' }, { name: 'package/dist/a.js', body: 'b' }],
    [{ name: 'package/dist/A.js', body: 'a' }, { name: 'package/dist/a.js', body: 'b' }],
    [{ name: 'package/dist/caf\u00e9.js', body: 'a' }, { name: 'package/dist/cafe\u0301.js', body: 'b' }],
    [{ name: 'package/dist/file', body: 'a' }, { name: 'package/dist/file/child.js', body: 'b' }],
    [{ name: 'package/dist/file/child.js', body: 'a' }, { name: 'package/dist/file', body: 'b' }],
    [{ name: 'package/dist/deep/er/child.js', body: 'a' }, { name: 'package/dist/Deep', body: 'b' }],
    [{ name: 'package/dist/name.', body: 'a' }],
    [{ name: 'package/dist/name ', body: 'a' }],
    [{ name: 'package/CON', body: 'a' }],
    [{ name: 'package/PRN.txt', body: 'a' }],
    [{ name: 'package/dist/back\\slash.js', body: 'a' }],
    [{ name: 'package/dist/a:b.js', body: 'a' }],
    [{ name: 'package/dist/control\u0001.js', body: 'a' }],
    [{ name: 'package/dist/setuid.js', body: 'a', mode: 0o4755 }],
  ];
  for (const extraEntries of collisionCorpora) {
    assert.throws(
      () => inspectPeerTarballArchive(lyraTarball({ extraEntries }), { expectedPackage }),
      /tar|archive|unsafe|duplicate|collision|portable/iu,
      JSON.stringify(extraEntries),
    );
  }

  const malformedArchives = [
    mutateTarball(lyraTarball(), (archive) => {
      archive[257] = 'x'.charCodeAt(0);
      refreshTarChecksum(archive.subarray(0, 512));
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[263] = '9'.charCodeAt(0);
      refreshTarChecksum(archive.subarray(0, 512));
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[1] = 0;
      archive[2] = 'x'.charCodeAt(0);
      refreshTarChecksum(archive.subarray(0, 512));
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[106] = 0;
      archive[107] = '7'.charCodeAt(0);
      refreshTarChecksum(archive.subarray(0, 512));
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[500] = 1;
      refreshTarChecksum(archive.subarray(0, 512));
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[1024 + Buffer.byteLength('{"name":"@aceshooting/lyra-ui","version":"14.0.0"}\n')] = 1;
    }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[148] = archive[148] === 48 ? 49 : 48;
    }),
    gzipSync(gunzipSync(lyraTarball()).subarray(0, -512), { mtime: 0 }),
    gzipSync(Buffer.concat([gunzipSync(lyraTarball()), Buffer.alloc(1)]), { mtime: 0 }),
    mutateTarball(lyraTarball(), (archive) => {
      archive[archive.length - 1] = 1;
    }),
  ];
  for (const bytes of malformedArchives) {
    assert.throws(
      () => inspectPeerTarballArchive(bytes, { expectedPackage }),
      /tar|archive|header|padding|marker|checksum|boundary|ustar/iu,
    );
  }

  assert.throws(
    () => inspectPeerTarballArchive(
      lyraTarball({ extraEntries: [{ name: 'package/truncated.bin', body: '', declaredSize: 100 }] }),
      { expectedPackage, limits: { maxEntryBytes: 100 } },
    ),
    /boundary|padding|entry|marker/iu,
  );
});

test('binds package-manager transport to private tar bytes across path swaps and verifies installed content', async () => {
  const {
    assertStagedTarballIntegrity,
    stagePeerTarball,
    verifyInstalledPeerInstallation,
    withPeerTarballServer,
  } = await loadChecker();
  const expectedPackage = { name: '@aceshooting/lyra-ui', version: '14.0.0' };
  const safeBytes = lyraTarball();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-bound-transport-'));
  try {
    const sourcePath = join(root, 'source.tgz');
    const workspace = join(root, 'workspace');
    await mkdir(workspace);
    await writeFile(sourcePath, safeBytes);

    const staged = await stagePeerTarball({ sourcePath, workspace, expectedPackage });
    const displaced = `${staged.path}.displaced`;
    await rename(staged.path, displaced);
    await writeFile(
      sourcePath,
      lyraTarball({ extraEntries: [{ name: 'package/injected.js', body: 'export const injected = true;\n' }] }),
    );
    await symlink(sourcePath, staged.path);
    await assert.rejects(assertStagedTarballIntegrity(staged), /regular file|symbolic link/iu);

    await withPeerTarballServer(staged, async (transport) => {
      const pnpmUrl = transport.specifierFor('chart-floor/pnpm');
      assert.ok(pnpmUrl.includes(staged.sha256));
      assert.throws(
        () => transport.assertConsumed('chart-floor/pnpm'),
        /not consumed by a completed GET/iu,
      );
      const head = await fetch(pnpmUrl, { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get('content-length'), String(safeBytes.length));
      assert.equal(
        head.headers.get('digest'),
        `sha-256=${Buffer.from(staged.sha256, 'hex').toString('base64')}`,
      );
      assert.equal(head.headers.get('etag'), `"sha256-${staged.sha256}"`);
      const response = await fetch(pnpmUrl);
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), safeBytes);
      transport.assertConsumed('chart-floor/pnpm');
      assert.equal((await fetch(new URL('/unregistered.tgz', pnpmUrl))).status, 404);
      assert.equal((await fetch(`${pnpmUrl}?untrusted=1`)).status, 404);
      assert.equal((await fetch(pnpmUrl, { headers: { range: 'bytes=0-1' } })).status, 416);
      assert.equal((await fetch(pnpmUrl, { method: 'POST' })).status, 405);
    });

    const installedRoot = join(root, 'installed', '@aceshooting', 'lyra-ui');
    await mkdir(join(installedRoot, 'dist'), { recursive: true });
    await writeFile(
      join(installedRoot, 'package.json'),
      '{"name":"@aceshooting/lyra-ui","version":"14.0.0"}\n',
    );
    await writeFile(join(installedRoot, 'dist', 'lyra.js'), 'export {};\n');
    await verifyInstalledPeerInstallation(installedRoot, staged);
    // pnpm materializes bin shims for the package's own `bin` and its peers inside the installed
    // package directory (`<pkg>/node_modules/.bin/*`). That is package-manager bookkeeping, never
    // published content, so it must not fail the inventory comparison.
    const shimDirectory = join(installedRoot, 'node_modules', '.bin');
    await mkdir(shimDirectory, { recursive: true });
    await writeFile(join(shimDirectory, 'lyra-ui-migrate'), '#!/bin/sh\nexit 0\n');
    await verifyInstalledPeerInstallation(installedRoot, staged);
    await rm(join(installedRoot, 'node_modules'), { recursive: true });
    await writeFile(join(installedRoot, 'dist', 'lyra.js'), 'export const swapped = true;\n');
    await assert.rejects(
      verifyInstalledPeerInstallation(installedRoot, staged),
      /installed.*content.*digest|file inventory/iu,
    );
    await rm(join(installedRoot, 'dist', 'lyra.js'));
    await symlink(join(installedRoot, 'package.json'), join(installedRoot, 'dist', 'lyra.js'));
    await assert.rejects(
      verifyInstalledPeerInstallation(installedRoot, staged),
      /internal symbolic link/iu,
    );

    const raceSource = join(root, 'race.tgz');
    const raceBackup = join(root, 'race-original.tgz');
    await writeFile(raceSource, safeBytes);
    await assert.rejects(
      stagePeerTarball(
        { sourcePath: raceSource, workspace, expectedPackage },
        {
          openImpl: async (...args) => {
            await rename(raceSource, raceBackup);
            await writeFile(raceSource, Buffer.alloc(safeBytes.length));
            return open(...args);
          },
        },
      ),
      /changed|identity|inode/iu,
    );

    const symlinkSource = join(root, 'symlink.tgz');
    await symlink(sourcePath, symlinkSource);
    await assert.rejects(
      stagePeerTarball({ sourcePath: symlinkSource, workspace, expectedPackage }),
      /regular.*tgz|symbolic link/iu,
    );
    assert.equal((await lstat(symlinkSource)).isSymbolicLink(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('binds npm and pnpm consumer locks to the exact loopback URL and SHA-512 tar bytes', async () => {
  const {
    verifyConsumerTarballLock,
    verifyPnpmConsumerTarballLock,
  } = await loadChecker();
  const bytes = lyraTarball();
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const tarballUrl = `http://127.0.0.1:43123/lyra-00000000-0000-4000-8000-000000000000-${sha256}.tgz`;
  const staged = {
    integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
    version: '14.0.0',
  };
  const packageKey = `@aceshooting/lyra-ui@${tarballUrl}`;
  const pnpmLock = [
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '  .:',
    '    dependencies:',
    "      '@aceshooting/lyra-ui':",
    `        specifier: ${tarballUrl}`,
    `        version: ${tarballUrl}`,
    '',
    'packages:',
    `  ${quoteYamlKey(packageKey)}:`,
    `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
    `    version: ${staged.version}`,
    '',
    'snapshots:',
    `  ${quoteYamlKey(packageKey)}: {}`,
    '',
  ].join('\n');
  assert.doesNotThrow(() => verifyPnpmConsumerTarballLock(pnpmLock, tarballUrl, staged));
  for (const lockfileText of [`---\n${pnpmLock}`, splitLockfileFixture(pnpmLock)]) {
    assert.doesNotThrow(() => verifyPnpmConsumerTarballLock(lockfileText, tarballUrl, staged));
    assert.throws(
      () => verifyPnpmConsumerTarballLock(
        lockfileText.replace(staged.integrity, peerIntegrity('wrong', '1.0.0')),
        tarballUrl,
        staged,
      ),
      /integrity/iu,
    );
  }
  const profileVersions = { ...CURRENT_VERSIONS };
  const peerResolution = `${tarballUrl}${Object.entries(profileVersions)
    .map(([name, version]) => `(${name}@${peerLockResolution(name, version, profileVersions)})`)
    .join('')}`;
  const contextualSnapshotKey = `@aceshooting/lyra-ui@${peerResolution}`;
  const stagedWithManifest = {
    ...staged,
    packagePeerDependencies: {
      '@aceshooting/lyra-flags': '^2.3.0',
      ...MANAGED_PEER_RANGES,
    },
    packagePeerDependenciesMeta: Object.fromEntries(
      ['@aceshooting/lyra-flags', ...Object.keys(MANAGED_PEER_RANGES)]
        .map((name) => [name, { optional: true }]),
    ),
  };
  const peerImporterRows = Object.entries(profileVersions).flatMap(([name, version]) => [
    `      ${quoteYamlKey(name)}:`,
    `        specifier: ${version}`,
    `        version: ${peerLockResolution(name, version, profileVersions)}`,
  ]);
  const peerPackageRows = Object.entries(profileVersions).flatMap(([name, version]) => {
    const rows = [
      `  ${quoteYamlKey(`${name}@${version}`)}:`,
      `    resolution: {integrity: ${peerIntegrity(name, version)}}`,
    ];
    const chartPeerRange = REVIEWED_CHART_PACKAGE_PEER_RANGES[name]?.[version];
    if (chartPeerRange) {
      rows.push(
        '    peerDependencies:',
        `      chart.js: ${chartPeerRange.startsWith('>=') ? `'${chartPeerRange}'` : chartPeerRange}`,
      );
    }
    rows.push('');
    return rows;
  });
  const peerSnapshotRows = Object.entries(profileVersions).flatMap(([name, version]) => {
    const resolution = peerLockResolution(name, version, profileVersions);
    if (!REVIEWED_CHART_PACKAGE_PEER_RANGES[name]) {
      return [`  ${quoteYamlKey(`${name}@${resolution}`)}: {}`, ''];
    }
    return [
      `  ${quoteYamlKey(`${name}@${resolution}`)}:`,
      '    dependencies:',
      `      chart.js: ${profileVersions['chart.js']}`,
      '',
    ];
  });
  const realisticPnpmLock = [
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '  .:',
    '    dependencies:',
    "      '@aceshooting/lyra-ui':",
    `        specifier: ${tarballUrl}`,
    `        version: ${peerResolution}`,
    ...peerImporterRows,
    '',
    'packages:',
    `  ${quoteYamlKey(packageKey)}:`,
    `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
    `    version: ${staged.version}`,
    "    engines: {node: '>=20'}",
    '    hasBin: true',
    '    peerDependencies:',
    ...Object.entries(stagedWithManifest.packagePeerDependencies).map(([name, range]) =>
      `      ${quoteYamlKey(name)}: ${range.startsWith('>=') ? `'${range}'` : range}`),
    '    peerDependenciesMeta:',
    ...Object.keys(stagedWithManifest.packagePeerDependenciesMeta).flatMap((name) => [
      `      ${quoteYamlKey(name)}:`,
      '        optional: true',
    ]),
    '',
    ...peerPackageRows,
    'snapshots:',
    `  ${quoteYamlKey(contextualSnapshotKey)}:`,
    '    optionalDependencies:',
    ...Object.entries(profileVersions).map(([name, version]) =>
      `      ${quoteYamlKey(name)}: ${peerLockResolution(name, version, profileVersions)}`),
    '',
    ...peerSnapshotRows,
  ].join('\n');
  assert.doesNotThrow(() =>
    verifyPnpmConsumerTarballLock(realisticPnpmLock, tarballUrl, stagedWithManifest, {
      authority: authorityFixture(),
      profile: { versions: profileVersions },
    }),
  );
  const assertPnpmProfileMutationRejected = (mutatedLock, description) => {
    assert.notEqual(mutatedLock, realisticPnpmLock, `${description} fixture must mutate the lock`);
    assert.throws(
      () => verifyPnpmConsumerTarballLock(
        mutatedLock,
        tarballUrl,
        stagedWithManifest,
        { authority: authorityFixture(), profile: { versions: profileVersions } },
      ),
      /Consumer pnpm|snapshot|package resolution|integrity|canonical|profile peer/iu,
      description,
    );
  };
  const lyraSnapshot = `  ${quoteYamlKey(contextualSnapshotKey)}:`;
  const snapshotStart = realisticPnpmLock.indexOf(`${lyraSnapshot}\n    optionalDependencies:`);
  assert.ok(snapshotStart > 0);
  assert.throws(() => verifyPnpmConsumerTarballLock(
    `${realisticPnpmLock.slice(0, snapshotStart)}${lyraSnapshot} {}\n${realisticPnpmLock.slice(realisticPnpmLock.indexOf('\n\n', snapshotStart) + 1)}`,
    tarballUrl,
    stagedWithManifest,
    { authority: authorityFixture(), profile: { versions: profileVersions } },
  ), /records none of the profile peers/u);
  for (const [name, version] of Object.entries(profileVersions)) {
    const resolution = peerLockResolution(name, version, profileVersions);
    const importerBlock = [
      `      ${quoteYamlKey(name)}:`,
      `        specifier: ${version}`,
      `        version: ${resolution}`,
    ].join('\n');
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        importerBlock,
        importerBlock.replace(`specifier: ${version}`, 'specifier: 0.0.0'),
      ),
      `pnpm importer specifier mutation for ${name}`,
    );
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        importerBlock,
        importerBlock.replace(`version: ${resolution}`, 'version: 0.0.0'),
      ),
      `pnpm importer resolution mutation for ${name}`,
    );
    const packageHeader = `  ${quoteYamlKey(`${name}@${version}`)}:`;
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        packageHeader,
        `  ${quoteYamlKey(`${name}@${version}-missing`)}:`,
      ),
      `pnpm package omission for ${name}`,
    );
    const integrity = peerIntegrity(name, version);
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        `    resolution: {integrity: ${integrity}}`,
        `    resolution: {integrity: '${integrity}'}`,
      ),
      `pnpm quoted package integrity for ${name}`,
    );
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        `    resolution: {integrity: ${integrity}}`,
        '    resolution: {integrity: sha512-not-base64}',
      ),
      `pnpm malformed package integrity for ${name}`,
    );
    const snapshotHeader = `  ${quoteYamlKey(`${name}@${resolution}`)}:`;
    assertPnpmProfileMutationRejected(
      realisticPnpmLock.replace(
        snapshotHeader,
        `  ${quoteYamlKey(`${name}@${resolution}-missing`)}:`,
      ),
      `pnpm snapshot omission for ${name}`,
    );
    if (REVIEWED_CHART_PACKAGE_PEER_RANGES[name]) {
      const snapshotBlock = [
        snapshotHeader,
        '    dependencies:',
        `      chart.js: ${profileVersions['chart.js']}`,
      ].join('\n');
      assertPnpmProfileMutationRejected(
        realisticPnpmLock.replace(
          snapshotBlock,
          snapshotBlock.replace(`chart.js: ${profileVersions['chart.js']}`, 'chart.js: 0.0.0'),
        ),
        `pnpm chart snapshot peer-edge mutation for ${name}`,
      );
    } else {
      assertPnpmProfileMutationRejected(
        realisticPnpmLock.replace(`${snapshotHeader} {}`, `${snapshotHeader} arbitrary-scalar`),
        `pnpm non-chart snapshot scalar mutation for ${name}`,
      );
    }
  }
  assertPnpmProfileMutationRejected(
    realisticPnpmLock.replace(
      `        version: ${peerResolution}\n`,
      `        version: ${peerResolution}\n      injected-peer:\n        specifier: 1.0.0\n        version: 1.0.0\n`,
    ),
    'pnpm extra importer dependency',
  );
  assert.throws(
    () => verifyPnpmConsumerTarballLock(
      realisticPnpmLock.replace('    hasBin: true\n', '    unreviewed: true\n    hasBin: true\n'),
      tarballUrl,
      stagedWithManifest,
      { authority: authorityFixture(), profile: { versions: profileVersions } },
    ),
    /Consumer pnpm.*unexpected|package field/iu,
  );
  assert.throws(
    () => verifyPnpmConsumerTarballLock(
      pnpmLock.replace(staged.integrity, `sha512-${Buffer.alloc(64).toString('base64')}`),
      tarballUrl,
      staged,
    ),
    /exact tarball URL and SHA-512 integrity/iu,
  );
  assert.throws(
    () => verifyPnpmConsumerTarballLock(
      pnpmLock.replace(`  ${quoteYamlKey(packageKey)}: {}`, ''),
      tarballUrl,
      staged,
    ),
    /snapshots.*exact/iu,
  );
  for (const hostileLock of [
    pnpmLock.replace(
      `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
      `    resolution:\n      integrity: ${staged.integrity}\n      tarball: ${tarballUrl}`,
    ),
    pnpmLock.replace(
      `    version: ${staged.version}\n`,
      `    version: ${staged.version}\n      hidden: true\n`,
    ),
    pnpmLock.replace(
      "      '@aceshooting/lyra-ui':\n",
      "      '@aceshooting/lyra-ui': |\n",
    ),
    pnpmLock.replace(
      `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
      `    resolution: {'integrity': ${staged.integrity}, tarball: ${tarballUrl}}`,
    ),
    pnpmLock.replace(
      `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
      `    resolution: {integrity: '${staged.integrity}', tarball: ${tarballUrl}}`,
    ),
    pnpmLock.replace(
      `    resolution: {integrity: ${staged.integrity}, tarball: ${tarballUrl}}`,
      `    resolution: {integrity: ${staged.integrity}, tarball: '${tarballUrl}'}`,
    ),
  ]) {
    assert.throws(
      () => verifyPnpmConsumerTarballLock(hostileLock, tarballUrl, staged),
      /Consumer pnpm|block map|nested structure|canonical|resolution/iu,
    );
  }

  const npmRoot = await mkdtemp(join(tmpdir(), 'lyra-peer-npm-lock-'));
  try {
    const npmLock = {
      lockfileVersion: 3,
      packages: {
        '': { dependencies: { '@aceshooting/lyra-ui': tarballUrl } },
        'node_modules/@aceshooting/lyra-ui': {
          integrity: staged.integrity,
          resolved: tarballUrl,
          version: staged.version,
        },
      },
    };
    await writeFile(join(npmRoot, 'package-lock.json'), `${JSON.stringify(npmLock)}\n`);
    await verifyConsumerTarballLock(npmRoot, 'npm', tarballUrl, staged);
    const npmRealLoopbackShape = structuredClone(npmLock);
    delete npmRealLoopbackShape.packages['node_modules/@aceshooting/lyra-ui'].integrity;
    await writeFile(
      join(npmRoot, 'package-lock.json'),
      `${JSON.stringify(npmRealLoopbackShape)}\n`,
    );
    await verifyConsumerTarballLock(
      npmRoot,
      'npm',
      tarballUrl,
      staged,
    );

    const npmProfileLock = {
      lockfileVersion: 3,
      packages: {
        '': {
          dependencies: {
            '@aceshooting/lyra-ui': tarballUrl,
            ...profileVersions,
          },
        },
        'node_modules/@aceshooting/lyra-ui': {
          peerDependencies: { ...stagedWithManifest.packagePeerDependencies },
          peerDependenciesMeta: structuredClone(stagedWithManifest.packagePeerDependenciesMeta),
          resolved: tarballUrl,
          version: staged.version,
        },
        ...Object.fromEntries(
          Object.entries(profileVersions).map(([name, version]) => {
            const packageEntry = {
              integrity: peerIntegrity(name, version),
              resolved: npmRegistryTarballUrl(name, version),
              version,
            };
            const chartPeerRange = REVIEWED_CHART_PACKAGE_PEER_RANGES[name]?.[version];
            if (chartPeerRange) packageEntry.peerDependencies = { 'chart.js': chartPeerRange };
            return [`node_modules/${name}`, packageEntry];
          }),
        ),
      },
    };
    const verifyNpmProfileLock = async (lock) => {
      await writeFile(join(npmRoot, 'package-lock.json'), `${JSON.stringify(lock)}\n`);
      await verifyConsumerTarballLock(
        npmRoot,
        'npm',
        tarballUrl,
        stagedWithManifest,
        { authority: authorityFixture(), profile: { versions: profileVersions } },
      );
    };
    await verifyNpmProfileLock(npmProfileLock);
    const assertNpmProfileMutationRejected = async (mutate, description) => {
      const mutated = structuredClone(npmProfileLock);
      mutate(mutated);
      await writeFile(join(npmRoot, 'package-lock.json'), `${JSON.stringify(mutated)}\n`);
      await assert.rejects(
        verifyConsumerTarballLock(
          npmRoot,
          'npm',
          tarballUrl,
          stagedWithManifest,
          { authority: authorityFixture(), profile: { versions: profileVersions } },
        ),
        /Consumer npm|canonical SHA-512|registry\.npmjs|profile peer|peer range/iu,
        description,
      );
    };
    for (const [name, version] of Object.entries(profileVersions)) {
      await assertNpmProfileMutationRejected(
        (lock) => {
          lock.packages[''].dependencies[name] = '0.0.0';
        },
        `npm importer specifier mutation for ${name}`,
      );
      await assertNpmProfileMutationRejected(
        (lock) => {
          lock.packages[`node_modules/${name}`].resolved =
            `https://registry.npmjs.org/${name}/-/unexpected-${version}.tgz`;
        },
        `npm resolved tarball mutation for ${name}`,
      );
      await assertNpmProfileMutationRejected(
        (lock) => {
          lock.packages[`node_modules/${name}`].integrity = 'sha512-not-base64';
        },
        `npm malformed integrity mutation for ${name}`,
      );
      await assertNpmProfileMutationRejected(
        (lock) => {
          delete lock.packages[`node_modules/${name}`];
        },
        `npm package omission for ${name}`,
      );
      if (REVIEWED_CHART_PACKAGE_PEER_RANGES[name]) {
        await assertNpmProfileMutationRejected(
          (lock) => {
            lock.packages[`node_modules/${name}`].peerDependencies['chart.js'] = 'nope';
          },
          `npm chart peer metadata mutation for ${name}`,
        );
      }
    }
    await assertNpmProfileMutationRejected(
      (lock) => {
        lock.packages[''].dependencies['injected-peer'] = '1.0.0';
      },
      'npm extra importer dependency',
    );
    await assertNpmProfileMutationRejected(
      (lock) => {
        delete lock.packages['node_modules/@aceshooting/lyra-ui']
          .peerDependencies['@aceshooting/lyra-flags'];
      },
      'npm packed Lyra peer metadata omission',
    );

    npmLock.packages['node_modules/@aceshooting/lyra-ui'].integrity =
      `sha512-${Buffer.alloc(64).toString('base64')}`;
    await writeFile(join(npmRoot, 'package-lock.json'), `${JSON.stringify(npmLock)}\n`);
    await assert.rejects(
      verifyConsumerTarballLock(npmRoot, 'npm', tarballUrl, staged),
      /exact Lyra tarball URL.*version.*SHA-512 integrity/iu,
    );

    const rootPackage = `{"dependencies":{"@aceshooting/lyra-ui":${JSON.stringify(tarballUrl)}}}`;
    const installedPackage = `{"integrity":${JSON.stringify(staged.integrity)},"resolved":${JSON.stringify(tarballUrl)},"version":${JSON.stringify(staged.version)}}`;
    const duplicateLocks = [
      `{"lockfileVersion":3,"packages":{"":{"dependencies":{"@aceshooting/lyra-ui":"bad","@aceshooting/lyra-ui":${JSON.stringify(tarballUrl)}}},"node_modules/@aceshooting/lyra-ui":${installedPackage}}}`,
      `{"lockfileVersion":3,"packages":{"":${rootPackage},"node_modules/@aceshooting/lyra-ui":{"integrity":"bad","integrity":${JSON.stringify(staged.integrity)},"resolved":${JSON.stringify(tarballUrl)},"version":${JSON.stringify(staged.version)}}}}`,
      `{"lockfileVersion":3,"packages":{"":${rootPackage},"node_modules/@aceshooting/lyra-ui":{"integrity":${JSON.stringify(staged.integrity)},"resolved":"bad","resolved":${JSON.stringify(tarballUrl)},"version":${JSON.stringify(staged.version)}}}}`,
      `{"lockfileVersion":3,"packages":{"":${rootPackage},"node_modules/@aceshooting/lyra-ui":{"integrity":${JSON.stringify(staged.integrity)},"resolved":${JSON.stringify(tarballUrl)},"version":"0.0.0","version":${JSON.stringify(staged.version)}}}}`,
      `{"lockfileVersion":3,"packages":{"":${rootPackage},"node_modules/@aceshooting/lyra-ui":{"version":"0.0.0"},"node_modules/@aceshooting/lyra-ui":${installedPackage}}}`,
    ];
    for (const duplicateLock of duplicateLocks) {
      await writeFile(join(npmRoot, 'package-lock.json'), `${duplicateLock}\n`);
      await assert.rejects(
        verifyConsumerTarballLock(npmRoot, 'npm', tarballUrl, staged),
        /duplicate.*JSON.*key|duplicate.*package-lock/iu,
      );
    }
  } finally {
    await rm(npmRoot, { recursive: true, force: true });
  }
});
