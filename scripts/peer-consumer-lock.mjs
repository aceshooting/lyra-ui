import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  MANAGED_PEER_NAMES,
  isRecord,
  stableVersion,
  exactRecordEntries,
  reviewedChartPackagePeerRange,
} from './peer-profiles.mjs';
import { validateCanonicalSha512Integrity, verifyPnpmConsumerTarballLock } from './peer-pnpm-lock.mjs';

function parseJsonRejectingDuplicateKeys(source, label) {
  let index = 0;
  const skipWhitespace = () => {
    while (/\s/u.test(source[index] ?? '')) index += 1;
  };
  const parseString = () => {
    if (source[index] !== '"') throw new Error(`${label} has invalid JSON at byte ${index}.`);
    const start = index;
    index += 1;
    while (index < source.length) {
      const character = source[index];
      if (character === '\\') {
        index += 2;
        continue;
      }
      if (character === '"') {
        index += 1;
        try {
          return JSON.parse(source.slice(start, index));
        } catch {
          throw new Error(`${label} has an invalid JSON string at byte ${start}.`);
        }
      }
      if (character.charCodeAt(0) < 0x20) {
        throw new Error(`${label} has an invalid control byte in a JSON string.`);
      }
      index += 1;
    }
    throw new Error(`${label} has an unterminated JSON string.`);
  };
  const parseValue = (depth) => {
    if (depth > 128) throw new Error(`${label} exceeds the maximum JSON nesting depth.`);
    skipWhitespace();
    if (source[index] === '{') {
      index += 1;
      skipWhitespace();
      const keys = new Set();
      if (source[index] === '}') {
        index += 1;
        return;
      }
      while (index < source.length) {
        const key = parseString();
        if (keys.has(key)) throw new Error(`${label} has duplicate JSON object key ${JSON.stringify(key)}.`);
        keys.add(key);
        skipWhitespace();
        if (source[index] !== ':') throw new Error(`${label} has a JSON object key without a value.`);
        index += 1;
        parseValue(depth + 1);
        skipWhitespace();
        if (source[index] === '}') {
          index += 1;
          return;
        }
        if (source[index] !== ',') throw new Error(`${label} has an invalid JSON object separator.`);
        index += 1;
        skipWhitespace();
      }
      throw new Error(`${label} has an unterminated JSON object.`);
    }
    if (source[index] === '[') {
      index += 1;
      skipWhitespace();
      if (source[index] === ']') {
        index += 1;
        return;
      }
      while (index < source.length) {
        parseValue(depth + 1);
        skipWhitespace();
        if (source[index] === ']') {
          index += 1;
          return;
        }
        if (source[index] !== ',') throw new Error(`${label} has an invalid JSON array separator.`);
        index += 1;
      }
      throw new Error(`${label} has an unterminated JSON array.`);
    }
    if (source[index] === '"') {
      parseString();
      return;
    }
    for (const literal of ['true', 'false', 'null']) {
      if (source.startsWith(literal, index)) {
        index += literal.length;
        return;
      }
    }
    const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(source.slice(index));
    if (!number) throw new Error(`${label} has an invalid JSON value at byte ${index}.`);
    index += number[0].length;
  };
  parseValue(0);
  skipWhitespace();
  if (index !== source.length) throw new Error(`${label} has trailing data after its JSON value.`);
  return JSON.parse(source);
}

function canonicalNpmRegistryTarballUrl(name, version) {
  const packageBasename = name.slice(name.lastIndexOf('/') + 1);
  return `https://registry.npmjs.org/${name}/-/${packageBasename}-${version}.tgz`;
}

function assertExactObjectKeys(value, expectedKeys, label) {
  if (!isRecord(value)) throw new Error(`${label} must be an object.`);
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${label} must contain exactly ${expected.join(', ')}; found ${actual.join(', ') || 'none'}.`,
    );
  }
}

function validateNpmProfilePeerPackage(lockPackages, name, version) {
  const packagePath = `node_modules/${name}`;
  const installed = lockPackages?.[packagePath];
  if (!isRecord(installed)) {
    throw new Error(`Consumer npm lock has no exact installed package entry for ${name}@${version}.`);
  }
  if (installed.name !== undefined && installed.name !== name) {
    throw new Error(`Consumer npm lock package ${name} has mismatched name ${JSON.stringify(installed.name)}.`);
  }
  const expectedResolved = canonicalNpmRegistryTarballUrl(name, version);
  if (installed.version !== version || installed.resolved !== expectedResolved) {
    throw new Error(
      `Consumer npm lock package ${name} must bind version ${version} to ${expectedResolved}.`,
    );
  }
  validateCanonicalSha512Integrity(
    installed.integrity,
    `Consumer npm lock package ${name}@${version}`,
  );
  const expectedChartPeer = reviewedChartPackagePeerRange(name, version);
  if (expectedChartPeer !== undefined) {
    assertExactObjectKeys(
      installed.peerDependencies,
      ['chart.js'],
      `Consumer npm lock package ${name} peerDependencies`,
    );
    if (installed.peerDependencies['chart.js'] !== expectedChartPeer) {
      throw new Error(
        `Consumer npm lock package ${name} chart.js peer range must be ${expectedChartPeer}.`,
      );
    }
  }
}

export async function verifyConsumerTarballLock(
  consumerRoot,
  packageManager,
  tarballUrl,
  staged,
  { authority, profile } = {},
) {
  if (packageManager === 'npm') {
    const lockSource = await readFile(join(consumerRoot, 'package-lock.json'), 'utf8');
    const lock = parseJsonRejectingDuplicateKeys(lockSource, 'Consumer npm package-lock');
    const root = lock?.packages?.[''];
    const installed = lock?.packages?.['node_modules/@aceshooting/lyra-ui'];
    if (
      lock?.lockfileVersion !== 3 ||
      root?.dependencies?.['@aceshooting/lyra-ui'] !== tarballUrl ||
      installed?.name !== undefined && installed.name !== '@aceshooting/lyra-ui' ||
      installed?.version !== staged.version ||
      installed?.resolved !== tarballUrl ||
      installed?.integrity !== undefined && installed.integrity !== staged.integrity
    ) {
      throw new Error(
        'Consumer npm lock does not bind the exact Lyra tarball URL/version and any recorded SHA-512 integrity.',
      );
    }
    if (isRecord(staged.packagePeerDependencies)) {
      exactRecordEntries(
        'Consumer npm Lyra peerDependencies from packed manifest',
        installed.peerDependencies,
        staged.packagePeerDependencies,
      );
    }
    if (isRecord(staged.packagePeerDependenciesMeta)) {
      assertExactObjectKeys(
        installed.peerDependenciesMeta,
        Object.keys(staged.packagePeerDependenciesMeta),
        'Consumer npm Lyra peerDependenciesMeta from packed manifest',
      );
      for (const [name, expectedMetadata] of Object.entries(staged.packagePeerDependenciesMeta)) {
        if (
          !isRecord(expectedMetadata) ||
          JSON.stringify(installed.peerDependenciesMeta[name]) !== JSON.stringify(expectedMetadata)
        ) {
          throw new Error(
            `Consumer npm Lyra peerDependenciesMeta ${name} drifted from the packed manifest.`,
          );
        }
      }
    }
    if (authority !== undefined) {
      if (!isRecord(installed.peerDependencies) || !isRecord(installed.peerDependenciesMeta)) {
        throw new Error('Consumer npm Lyra package has no peer dependency metadata.');
      }
      for (const name of MANAGED_PEER_NAMES) {
        const expectedRange = authority.managedPeerRanges?.[name];
        if (installed.peerDependencies[name] !== expectedRange) {
          throw new Error(
            `Consumer npm Lyra peerDependencies ${name} must be ${expectedRange}.`,
          );
        }
        if (installed.peerDependenciesMeta[name]?.optional !== true) {
          throw new Error(`Consumer npm Lyra peerDependenciesMeta ${name} must be optional.`);
        }
      }
    }
    if (profile !== undefined) {
      const profileVersions = profile.versions ?? {};
      assertExactObjectKeys(
        profileVersions,
        MANAGED_PEER_NAMES,
        'Consumer npm profile versions',
      );
      assertExactObjectKeys(
        root.dependencies,
        ['@aceshooting/lyra-ui', ...MANAGED_PEER_NAMES],
        'Consumer npm root dependencies',
      );
      for (const name of MANAGED_PEER_NAMES) {
        const expectedVersion = stableVersion(
          profileVersions[name],
          `consumer npm profile version for ${name}`,
        );
        if (root.dependencies[name] !== expectedVersion) {
          throw new Error(`Consumer npm lock does not bind profile peer ${name} to ${expectedVersion}.`);
        }
        validateNpmProfilePeerPackage(lock.packages, name, expectedVersion);
      }
    }
    return;
  }
  if (packageManager !== 'pnpm') throw new Error(`Unknown consumer package manager ${packageManager}.`);
  verifyPnpmConsumerTarballLock(
    await readFile(join(consumerRoot, 'pnpm-lock.yaml'), 'utf8'),
    tarballUrl,
    staged,
    { authority, profile },
  );
}
