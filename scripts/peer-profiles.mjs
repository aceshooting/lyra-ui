export const CANONICAL_MANAGED_PEER_RANGES = Object.freeze({
  '@sgratzl/chartjs-chart-boxplot': '^4.0.0',
  'chart.js': '^4.0.1',
  'chartjs-plugin-annotation': '^3.0.0',
  'chartjs-plugin-datalabels': '^2.2.0',
  'chartjs-plugin-zoom': '^2.0.0 || ^3.0.0',
  dompurify: '^3.4.14',
  katex: '^0.18.4 || ^0.19.0',
  mammoth: '^1.12.1',
  marked: '^18.0.11',
  'pdfjs-dist': '^6.3.289',
});

const CANONICAL_PROFILE_FLOOR_PEERS = Object.freeze({
  'chart-floor': Object.freeze([
    '@sgratzl/chartjs-chart-boxplot',
    'chart.js',
    'chartjs-plugin-annotation',
    'chartjs-plugin-datalabels',
    'chartjs-plugin-zoom',
  ]),
  'markdown-math-floor': Object.freeze(['dompurify', 'katex', 'marked']),
  'docx-floor': Object.freeze(['dompurify', 'mammoth', 'pdfjs-dist']),
  'current-all': Object.freeze([]),
});

export const MANAGED_PEER_NAMES = Object.freeze(Object.keys(CANONICAL_MANAGED_PEER_RANGES));
export const PROFILE_IDS = Object.freeze(Object.keys(CANONICAL_PROFILE_FLOOR_PEERS));
const REVIEWED_CHART_PACKAGE_PEER_RANGES = Object.freeze({
  '@sgratzl/chartjs-chart-boxplot': Object.freeze({
    '4.0.0': '^4.0.1',
    '4.4.5': '^4.1.1',
  }),
  'chartjs-plugin-annotation': Object.freeze({
    '3.0.0': '>=4.0.0',
    '3.1.0': '>=4.0.0',
  }),
  'chartjs-plugin-datalabels': Object.freeze({ '2.2.0': '>=3.0.0' }),
  'chartjs-plugin-zoom': Object.freeze({
    '2.0.0': '>=3.2.0',
    '2.2.0': '>=3.2.0',
    '3.0.0': '>=3.2.0',
    '3.0.1': '>=3.2.0',
    '3.0.2': '>=3.2.0',
    '3.1.0': '>=3.2.0',
  }),
});
const STABLE_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;

export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stableVersion(value, label) {
  if (typeof value !== 'string' || !STABLE_VERSION_PATTERN.test(value)) {
    throw new TypeError(`${label} must be a stable x.y.z version; found ${JSON.stringify(value)}.`);
  }
  return value;
}

function versionParts(value, label) {
  return stableVersion(value, label).split('.').map(Number);
}

export function compareVersions(left, right) {
  const leftParts = versionParts(left, 'version');
  const rightParts = versionParts(right, 'version');
  for (let index = 0; index < leftParts.length; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index];
  }
  return 0;
}

function floorFromRange(range, name) {
  if (typeof range !== 'string') {
    throw new TypeError(`Managed peer range for ${name} must contain caret ranges.`);
  }
  const floors = range.split(' || ').map((entry) => {
    if (!entry.startsWith('^')) {
      throw new TypeError(`Managed peer range for ${name} must contain caret ranges.`);
    }
    return stableVersion(entry.slice(1), `managed peer floor for ${name}`);
  });
  return floors.sort(compareVersions)[0];
}

export function versionSatisfiesManagedRange(version, range, name) {
  floorFromRange(range, name);
  const [major, minor] = versionParts(version, `profile version for ${name}`);
  return range.split(' || ').some((entry) => {
    const floor = floorFromRange(entry, name);
    const [floorMajor, floorMinor] = versionParts(floor, `managed peer floor for ${name}`);
    if (compareVersions(version, floor) < 0) return false;
    if (floorMajor > 0) return major === floorMajor;
    if (floorMinor > 0) return major === 0 && minor === floorMinor;
    return version === floor;
  });
}

export function exactRecordEntries(label, value, expected) {
  if (!isRecord(value)) throw new TypeError(`${label} must be an object.`);
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error(
      `${label} keys drifted; expected ${expectedKeys.join(', ')}, found ${actualKeys.join(', ') || 'none'}.`,
    );
  }
  for (const name of expectedKeys) {
    if (value[name] !== expected[name]) {
      throw new Error(
        `${label} drift for ${name}: expected ${JSON.stringify(expected[name])}, found ${JSON.stringify(value[name])}.`,
      );
    }
  }
}

export function validateAuthorityShape(authority) {
  if (!isRecord(authority)) throw new TypeError('Peer compatibility authority must be an object.');
  const authorityKeys = Object.keys(authority).sort();
  const expectedAuthorityKeys = [
    'currentVersions',
    'importer',
    'managedPeerRanges',
    'packageManagers',
    'packageName',
    'profiles',
    'schemaVersion',
    'toolchain',
  ];
  if (JSON.stringify(authorityKeys) !== JSON.stringify(expectedAuthorityKeys)) {
    throw new Error('Peer compatibility authority top-level keys drifted.');
  }
  if (authority.schemaVersion !== 1) {
    throw new Error(`Peer compatibility schemaVersion must be 1; found ${JSON.stringify(authority.schemaVersion)}.`);
  }
  if (authority.packageName !== '@aceshooting/lyra-ui') {
    throw new Error(`Peer compatibility packageName must be "@aceshooting/lyra-ui".`);
  }
  if (authority.importer !== 'packages/lyra-ui') {
    throw new Error(`Peer compatibility importer must be "packages/lyra-ui".`);
  }
  exactRecordEntries(
    'managed peer range authority',
    authority.managedPeerRanges,
    CANONICAL_MANAGED_PEER_RANGES,
  );

  if (!isRecord(authority.currentVersions)) {
    throw new TypeError('Peer compatibility currentVersions must be an object.');
  }
  const currentNames = Object.keys(authority.currentVersions).sort();
  const managedNames = [...MANAGED_PEER_NAMES].sort();
  if (JSON.stringify(currentNames) !== JSON.stringify(managedNames)) {
    throw new Error(
      `Current-version peer inventory drifted; expected ${managedNames.join(', ')}, found ${currentNames.join(', ') || 'none'}.`,
    );
  }
  for (const name of MANAGED_PEER_NAMES) {
    stableVersion(authority.currentVersions[name], `current version for ${name}`);
  }

  if (!isRecord(authority.toolchain)) {
    throw new TypeError('Peer compatibility toolchain must be an object.');
  }
  const toolNames = Object.keys(authority.toolchain).sort();
  const expectedTools = ['@types/node', '@types/react', 'playwright', 'react', 'svelte', 'typescript', 'vite', 'vue'];
  if (JSON.stringify(toolNames) !== JSON.stringify(expectedTools)) {
    throw new Error(
      `Peer compatibility toolchain keys drifted; expected ${expectedTools.join(', ')}, found ${toolNames.join(', ') || 'none'}.`,
    );
  }
  for (const name of expectedTools) stableVersion(authority.toolchain[name], `${name} toolchain version`);

  if (!isRecord(authority.packageManagers)) {
    throw new TypeError('Peer compatibility packageManagers must be an object.');
  }
  const packageManagerNames = Object.keys(authority.packageManagers).sort();
  const expectedPackageManagers = ['npm', 'pnpm'];
  if (JSON.stringify(packageManagerNames) !== JSON.stringify(expectedPackageManagers)) {
    throw new Error(
      `Peer compatibility packageManagers keys drifted; expected ${expectedPackageManagers.join(', ')}, found ${packageManagerNames.join(', ') || 'none'}.`,
    );
  }
  for (const name of expectedPackageManagers) {
    stableVersion(authority.packageManagers[name], `${name} package-manager authority`);
  }

  if (!Array.isArray(authority.profiles) || authority.profiles.length !== PROFILE_IDS.length) {
    throw new Error(
      `Peer profile topology drift: expected exactly ${PROFILE_IDS.length} profiles in canonical order.`,
    );
  }
  for (let index = 0; index < PROFILE_IDS.length; index += 1) {
    const expectedId = PROFILE_IDS[index];
    const profile = authority.profiles[index];
    if (!isRecord(profile) || profile.id !== expectedId || !Array.isArray(profile.floorPeers)) {
      throw new Error(`Peer profile topology drift for ${expectedId}.`);
    }
    if (JSON.stringify(Object.keys(profile).sort()) !== JSON.stringify(['floorPeers', 'id'])) {
      throw new Error(`Peer profile topology drift for ${expectedId}: unexpected fields.`);
    }
    const expectedFloorPeers = CANONICAL_PROFILE_FLOOR_PEERS[expectedId];
    if (JSON.stringify(profile.floorPeers) !== JSON.stringify(expectedFloorPeers)) {
      throw new Error(`Peer profile topology drift for ${expectedId}: floorPeers changed.`);
    }
  }
  return authority;
}

export function resolvePeerProfiles(authority) {
  validateAuthorityShape(authority);
  return authority.profiles.map(({ id, floorPeers }) => {
    const floorPeerSet = new Set(floorPeers);
    const versions = Object.fromEntries(
      MANAGED_PEER_NAMES.map((name) => [
        name,
        floorPeerSet.has(name)
          ? floorFromRange(authority.managedPeerRanges[name], name)
          : authority.currentVersions[name],
      ]),
    );
    for (const name of MANAGED_PEER_NAMES) {
      const version = versions[name];
      const range = authority.managedPeerRanges[name];
      if (!versionSatisfiesManagedRange(version, range, name)) {
        const floor = floorFromRange(range, name);
        const relation = compareVersions(version, floor) < 0 ? 'below managed floor' : 'outside managed range';
        throw new Error(
          `profile pin ${relation}: ${id} ${name} ${version}; managed floor is ${floor}.`,
        );
      }
    }
    return Object.freeze({ id, versions: Object.freeze(versions) });
  });
}

export function reviewedChartPackagePeerRange(packageName, version) {
  const reviewedRanges = REVIEWED_CHART_PACKAGE_PEER_RANGES[packageName];
  if (!reviewedRanges) return undefined;
  const expected = reviewedRanges[version];
  if (expected === undefined) {
    throw new Error(
      `No reviewed chart.js package peer range is recorded for ${packageName}@${version}.`,
    );
  }
  return expected;
}

export function lockResolutionVersion(value, name) {
  if (typeof value !== 'string') throw new Error(`Current lock entry for ${name} has no version.`);
  const match = STABLE_VERSION_PATTERN.exec(value) ?? /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/u.exec(value);
  if (!match) throw new Error(`Current lock entry for ${name} has unsupported version ${JSON.stringify(value)}.`);
  return `${match[1]}.${match[2]}.${match[3]}`;
}
