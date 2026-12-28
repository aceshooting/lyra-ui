import {
  MANAGED_PEER_NAMES,
  isRecord,
  stableVersion,
  reviewedChartPackagePeerRange,
} from './peer-profiles.mjs';
import {
  yamlEntry,
  sectionEnd,
  directSectionEntries,
  entryEnd,
  assertCanonicalStructuralKey,
  assertCanonicalPnpmDataKey,
  assertNoSequenceNodes,
  assertScalarLeaf,
  parseStrictFlowMap,
} from './peer-lock-yaml.mjs';

const CHART_PLUGIN_PEERS = new Set([
  '@sgratzl/chartjs-chart-boxplot',
  'chartjs-plugin-annotation',
  'chartjs-plugin-datalabels',
  'chartjs-plugin-zoom',
]);
const SHA512_INTEGRITY_PATTERN = /^sha512-([A-Za-z0-9+/]+={0,2})$/u;

function lockfileLines(lockfileText) {
  if (typeof lockfileText !== 'string') throw new TypeError('pnpm lockfile fixture must be text.');
  if (Buffer.byteLength(lockfileText, 'utf8') > 64 * 1024 * 1024) {
    throw new Error('pnpm lockfile exceeds the 64 MiB parser limit.');
  }
  if (lockfileText.includes('\t')) throw new Error('pnpm lockfile must not contain tab indentation.');
  if (lockfileText.includes('\r') && !lockfileText.includes('\r\n')) {
    throw new Error('pnpm lockfile contains a noncanonical carriage return.');
  }
  const lines = lockfileText.replaceAll('\r\n', '\n').split('\n');
  if (lines.length > 2_000_000) throw new Error('pnpm lockfile exceeds the parser line limit.');
  let documentStart = 0;
  let documentHasContent = false;
  let sawDocumentMarker = false;
  let environmentEnd;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index] === '---') {
      if (documentHasContent) {
        if (environmentEnd !== undefined) {
          throw new Error('pnpm lockfile must contain at most two YAML documents.');
        }
        environmentEnd = index;
      } else if (sawDocumentMarker) {
        throw new Error('pnpm lockfile must not contain an empty YAML document.');
      }
      sawDocumentMarker = true;
      documentHasContent = false;
      documentStart = index + 1;
      lines[index] = '';
      continue;
    }
    const trimmed = lines[index].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    documentHasContent = true;
    if (trimmed.startsWith('- ')) continue;
    if (!yamlEntry(lines[index], index + 1)) {
      throw new Error(`pnpm lockfile line ${index + 1} is outside the admitted mapping grammar.`);
    }
  }
  if (sawDocumentMarker && !documentHasContent) {
    throw new Error('pnpm lockfile must not contain an empty YAML document.');
  }
  if (environmentEnd !== undefined) {
    // pnpm stores its environment graph before the workspace graph. Validate that boundary,
    // then retain only workspace records without changing their original diagnostic line numbers.
    assertEnvironmentLockDocument(lines.slice(0, environmentEnd));
    lines.fill('', 0, documentStart);
  }
  return lines;
}

function topLevelLockEntries(lines) {
  const entries = new Map();
  for (let index = 0; index < lines.length; index += 1) {
    const entry = yamlEntry(lines[index], index + 1);
    if (!entry || entry.indent !== 0) continue;
    if (entries.has(entry.key)) throw new Error(`pnpm lockfile has duplicate top-level ${entry.key}.`);
    entries.set(entry.key, { ...entry, index });
  }
  return entries;
}

function assertEnvironmentLockDocument(lines) {
  const label = 'pnpm lockfile environment document';
  const topLevel = topLevelLockEntries(lines);
  const version = topLevel.get('lockfileVersion');
  if (version?.rawValue !== "'9.0'") {
    throw new Error(`${label} must use canonical lockfileVersion 9.0.`);
  }
  for (const [name, entry] of topLevel) {
    if (!['lockfileVersion', 'importers', 'packages', 'snapshots'].includes(name)) {
      throw new Error(`${label} has unexpected section ${name}.`);
    }
    assertCanonicalStructuralKey(entry, name, label);
    const end = sectionEnd(lines, entry.index);
    if (name === 'lockfileVersion' || entry.value === '{}') {
      assertScalarLeaf(lines, entry, end, `${label} ${name}`);
    } else if (entry.value !== undefined) {
      throw new Error(`${label} ${name} must be a block map or an empty inline map.`);
    } else {
      directSectionEntries(lines, entry.index, end, 2, `${label} ${name} entry`);
    }
  }
  const importers = topLevel.get('importers');
  if (!importers || importers.value !== undefined) {
    throw new Error(`${label} must contain a block importers map.`);
  }
  const importersEnd = sectionEnd(lines, importers.index);
  const entries = directSectionEntries(lines, importers.index, importersEnd, 2, `${label} importer`);
  const importer = entries.get('.');
  if (entries.size !== 1 || !importer || importer.value !== undefined) {
    throw new Error(`${label} must contain only the root environment importer.`);
  }
  assertCanonicalPnpmDataKey(importer, '.', label);
  assertNoSequenceNodes(lines, importers.index, importersEnd, label);
  const fields = directSectionEntries(lines, importer.index, importersEnd, 4, `${label} importer field`);
  if (fields.size === 0) throw new Error(`${label} has no environment dependencies.`);
  for (const [name, field] of fields) {
    if (!['configDependencies', 'packageManagerDependencies'].includes(name)) {
      throw new Error(`${label} has unexpected importer field ${name}.`);
    }
    assertCanonicalStructuralKey(field, name, label);
    const end = entryEnd(lines, field.index, importersEnd, field.indent);
    if (field.value === '{}') {
      assertScalarLeaf(lines, field, end, `${label} ${name}`);
    } else if (field.value !== undefined) {
      throw new Error(`${label} ${name} must be a block map or an empty inline map.`);
    } else {
      directSectionEntries(lines, field.index, end, 6, `${label} ${name} dependency`);
    }
  }
}

function parseImporterDependencies(lines, importerName, importer, importerEnd) {
  assertNoSequenceNodes(lines, importer.index, importerEnd, `pnpm lockfile importer ${importerName}`);
  const importerFields = directSectionEntries(
    lines,
    importer.index,
    importerEnd,
    4,
    `field in ${importerName} importer`,
  );
  const devDependencies = importerFields.get('devDependencies');
  if (!devDependencies) {
    throw new Error(`pnpm lockfile importer ${importerName} has no devDependencies section.`);
  }
  assertCanonicalStructuralKey(
    devDependencies,
    'devDependencies',
    `pnpm lockfile importer ${importerName}`,
  );
  if (devDependencies.value !== undefined) {
    throw new Error(`pnpm lockfile importer ${importerName} devDependencies must be a block map.`);
  }

  let dependenciesEnd = importerEnd;
  for (let index = devDependencies.index + 1; index < importerEnd; index += 1) {
    const entry = yamlEntry(lines[index]);
    if (entry && entry.indent <= 4) {
      dependenciesEnd = index;
      break;
    }
  }
  const dependencyEntries = directSectionEntries(
    lines,
    devDependencies.index,
    dependenciesEnd,
    6,
    `devDependencies entry in ${importerName} importer`,
  );
  const dependencies = {};
  for (const [name, dependency] of dependencyEntries) {
    let dependencyEnd = dependenciesEnd;
    for (let index = dependency.index + 1; index < dependenciesEnd; index += 1) {
      const entry = yamlEntry(lines[index]);
      if (entry && entry.indent <= 6) {
        dependencyEnd = index;
        break;
      }
    }
    const fields = directSectionEntries(
      lines,
      dependency.index,
      dependencyEnd,
      8,
      `field for ${name} in ${importerName} devDependencies`,
    );
    if (MANAGED_PEER_NAMES.includes(name)) {
      assertCanonicalPnpmDataKey(
        dependency,
        name,
        `pnpm lockfile managed ${name} devDependencies entry`,
      );
      if (dependency.value !== undefined) {
        throw new Error(`pnpm lockfile managed ${name} devDependencies entry must be a block map.`);
      }
      const unknown = [...fields.keys()].filter((field) => field !== 'specifier' && field !== 'version');
      if (unknown.length > 0) {
        throw new Error(
          `pnpm lockfile managed ${name} devDependencies entry has unexpected field ${unknown.join(', ')}.`,
        );
      }
      for (const fieldName of ['specifier', 'version']) {
        const field = fields.get(fieldName);
        if (!field) throw new Error(`pnpm lockfile managed ${name} has no ${fieldName}.`);
        assertCanonicalStructuralKey(field, fieldName, `pnpm lockfile managed ${name}`);
        assertScalarLeaf(
          lines,
          field,
          entryEnd(lines, field.index, dependencyEnd, field.indent),
          `pnpm lockfile managed ${name} ${fieldName}`,
        );
      }
    }
    dependencies[name] = Object.fromEntries(
      ['specifier', 'version']
        .filter((field) => fields.has(field))
        .map((field) => [field, fields.get(field).value]),
    );
  }
  return dependencies;
}

function packageIntegrity(lockState, packageKey, packageName, packageVersion) {
  const packageEntry = lockState.packageEntries.get(packageKey);
  if (!packageEntry) return undefined;
  if (packageEntry.value !== undefined) {
    throw new Error(`pnpm lockfile package resolution ${packageKey} must be a block map.`);
  }
  assertCanonicalPnpmDataKey(packageEntry, packageKey, `pnpm lockfile package ${packageKey}`);
  const packageEnd = entryEnd(
    lockState.lines,
    packageEntry.index,
    lockState.packagesEnd,
    packageEntry.indent,
  );
  assertNoSequenceNodes(
    lockState.lines,
    packageEntry.index,
    packageEnd,
    `pnpm lockfile package ${packageKey}`,
  );
  const fields = directSectionEntries(
    lockState.lines,
    packageEntry.index,
    packageEnd,
    4,
    `field for package ${packageKey}`,
  );
  const resolution = fields.get('resolution');
  if (!resolution) return undefined;
  assertCanonicalStructuralKey(resolution, 'resolution', `pnpm lockfile package ${packageKey}`);
  const resolutionEnd = entryEnd(
    lockState.lines,
    resolution.index,
    packageEnd,
    resolution.indent,
  );
  assertScalarLeaf(
    lockState.lines,
    resolution,
    resolutionEnd,
    `pnpm lockfile package ${packageKey} resolution`,
  );
  const resolutionFields = parseStrictFlowMap(
    resolution.rawValue,
    `pnpm lockfile package ${packageKey} resolution`,
  );
  if (resolutionFields.size !== 1 || !resolutionFields.has('integrity')) {
    throw new Error(
      `pnpm lockfile package resolution ${packageKey} must contain exactly one direct integrity field.`,
    );
  }
  const integrity = resolutionFields.get('integrity');
  if (integrity.rawKey !== 'integrity' || integrity.rawScalar !== integrity.value) {
    throw new Error(`pnpm lockfile package ${packageKey} integrity key must be canonical.`);
  }
  const expectedChartPeer = reviewedChartPackagePeerRange(packageName, packageVersion);
  if (expectedChartPeer !== undefined) {
    const peerDependencies = fields.get('peerDependencies');
    if (!peerDependencies) {
      throw new Error(`pnpm lockfile package ${packageKey} has no direct peerDependencies map.`);
    }
    assertCanonicalStructuralKey(
      peerDependencies,
      'peerDependencies',
      `pnpm lockfile package ${packageKey}`,
    );
    if (peerDependencies.value !== undefined) {
      throw new Error(`pnpm lockfile package ${packageKey} peerDependencies must be a block map.`);
    }
    const peerDependenciesEnd = entryEnd(
      lockState.lines,
      peerDependencies.index,
      packageEnd,
      peerDependencies.indent,
    );
    const peerEntries = directSectionEntries(
      lockState.lines,
      peerDependencies.index,
      peerDependenciesEnd,
      6,
      `peerDependencies entry for package ${packageKey}`,
    );
    const chartPeer = peerEntries.get('chart.js');
    if (peerEntries.size !== 1 || chartPeer?.value !== expectedChartPeer) {
      throw new Error(
        `pnpm lockfile package ${packageKey} peerDependencies must contain exactly chart.js: ${expectedChartPeer}; found ${JSON.stringify(chartPeer?.value)}.`,
      );
    }
    if (chartPeer.rawKey !== 'chart.js') {
      throw new Error(`pnpm lockfile package ${packageKey} chart.js peer key must be canonical.`);
    }
    assertScalarLeaf(
      lockState.lines,
      chartPeer,
      entryEnd(lockState.lines, chartPeer.index, peerDependenciesEnd, chartPeer.indent),
      `pnpm lockfile package ${packageKey} chart.js peerDependencies edge`,
    );
  }
  return integrity.value;
}

function validateSnapshotPeerEdge(lockState, name, resolution, expectedChartVersion, label) {
  if (!CHART_PLUGIN_PEERS.has(name)) return;
  const snapshotKey = `${name}@${resolution}`;
  const snapshotEntry = lockState.snapshotEntries.get(snapshotKey);
  if (!snapshotEntry) return;
  if (snapshotEntry.value !== undefined) {
    throw new Error(`${label} snapshot ${snapshotKey} has no direct dependencies map.`);
  }
  assertCanonicalPnpmDataKey(snapshotEntry, snapshotKey, `${label} snapshot ${snapshotKey}`);
  const snapshotEnd = entryEnd(
    lockState.lines,
    snapshotEntry.index,
    lockState.snapshotsEnd,
    snapshotEntry.indent,
  );
  assertNoSequenceNodes(lockState.lines, snapshotEntry.index, snapshotEnd, `${label} snapshot ${snapshotKey}`);
  const fields = directSectionEntries(
    lockState.lines,
    snapshotEntry.index,
    snapshotEnd,
    4,
    `field for snapshot ${snapshotKey}`,
  );
  const dependencies = fields.get('dependencies');
  if (!dependencies) {
    throw new Error(`${label} snapshot ${snapshotKey} has no direct dependencies map.`);
  }
  assertCanonicalStructuralKey(dependencies, 'dependencies', `pnpm lockfile snapshot ${snapshotKey}`);
  if (dependencies.value !== undefined) {
    throw new Error(`${label} snapshot ${snapshotKey} dependencies must be a block map.`);
  }
  const dependenciesEnd = entryEnd(
    lockState.lines,
    dependencies.index,
    snapshotEnd,
    dependencies.indent,
  );
  const edges = directSectionEntries(
    lockState.lines,
    dependencies.index,
    dependenciesEnd,
    6,
    `dependency in snapshot ${snapshotKey}`,
  );
  const chartEdge = edges.get('chart.js');
  if (!chartEdge || chartEdge.value !== expectedChartVersion) {
    throw new Error(
      `${label} snapshot ${snapshotKey} must have direct chart.js edge ${expectedChartVersion}; found ${JSON.stringify(chartEdge?.value)}.`,
    );
  }
  if (chartEdge.rawKey !== 'chart.js') {
    throw new Error(`${label} snapshot ${snapshotKey} chart.js edge must use its canonical key.`);
  }
  assertScalarLeaf(
    lockState.lines,
    chartEdge,
    entryEnd(lockState.lines, chartEdge.index, dependenciesEnd, chartEdge.indent),
    `${label} snapshot ${snapshotKey} chart.js edge`,
  );
}

export function parsePnpmLockState(lockfileText, importerName) {
  if (typeof importerName !== 'string' || importerName.length === 0) {
    throw new TypeError('pnpm lockfile importer name must be nonempty.');
  }
  const lines = lockfileLines(lockfileText);
  const topLevel = topLevelLockEntries(lines);
  const lockfileVersion = topLevel.get('lockfileVersion');
  if (lockfileVersion?.value !== '9.0' || lockfileVersion.rawValue !== "'9.0'") {
    throw new Error('pnpm lockfile must use canonical lockfileVersion 9.0.');
  }
  assertCanonicalStructuralKey(lockfileVersion, 'lockfileVersion', 'pnpm lockfile');
  assertScalarLeaf(
    lines,
    lockfileVersion,
    entryEnd(lines, lockfileVersion.index, lines.length, lockfileVersion.indent),
    'pnpm lockfile lockfileVersion',
  );
  for (const sectionName of ['importers', 'packages', 'snapshots']) {
    if (!topLevel.has(sectionName)) throw new Error(`pnpm lockfile has no ${sectionName} section.`);
    assertCanonicalStructuralKey(topLevel.get(sectionName), sectionName, 'pnpm lockfile');
    if (topLevel.get(sectionName).value !== undefined) {
      throw new Error(`pnpm lockfile ${sectionName} must be a block map.`);
    }
  }

  const importers = topLevel.get('importers');
  const importersEnd = sectionEnd(lines, importers.index);
  const importerEntries = directSectionEntries(lines, importers.index, importersEnd, 2, 'importer');
  const importer = importerEntries.get(importerName);
  if (!importer) throw new Error(`pnpm lockfile has no ${importerName} importer.`);
  assertCanonicalPnpmDataKey(importer, importerName, `pnpm lockfile importer ${importerName}`);
  if (importer.value !== undefined) {
    throw new Error(`pnpm lockfile importer ${importerName} must be a canonical block map.`);
  }
  let importerEnd = importersEnd;
  for (let index = importer.index + 1; index < importersEnd; index += 1) {
    const entry = yamlEntry(lines[index]);
    if (entry && entry.indent <= 2) {
      importerEnd = index;
      break;
    }
  }

  const packages = topLevel.get('packages');
  const packagesEnd = sectionEnd(lines, packages.index);
  const packageEntries = directSectionEntries(lines, packages.index, packagesEnd, 2, 'package entry');
  const snapshots = topLevel.get('snapshots');
  const snapshotsEnd = sectionEnd(lines, snapshots.index);
  const snapshotEntries = directSectionEntries(lines, snapshots.index, snapshotsEnd, 2, 'snapshot entry');
  const state = {
    importer: parseImporterDependencies(lines, importerName, importer, importerEnd),
    lines,
    packageEntries,
    packagesEnd,
    snapshotEntries,
    snapshotsEnd,
    snapshots: new Set(snapshotEntries.keys()),
  };
  return Object.freeze(state);
}

export function parsePnpmLockImporter(lockfileText, importerName) {
  return parsePnpmLockState(lockfileText, importerName).importer;
}

export function expectedLockResolution(name, version, currentVersions) {
  return CHART_PLUGIN_PEERS.has(name)
    ? `${version}(chart.js@${currentVersions['chart.js']})`
    : version;
}

export function validateCanonicalSha512Integrity(value, label) {
  const match = SHA512_INTEGRITY_PATTERN.exec(String(value ?? ''));
  if (!match) {
    throw new Error(`${label} has no canonical SHA-512 integrity.`);
  }
  const digest = Buffer.from(match[1], 'base64');
  if (digest.length !== 64 || digest.toString('base64') !== match[1]) {
    throw new Error(`${label} has malformed SHA-512 integrity.`);
  }
  return value;
}

function validateSha512Integrity(value, packageKey) {
  return validateCanonicalSha512Integrity(
    value,
    `pnpm lockfile package resolution ${packageKey}`,
  );
}

export function validateLockReference(lockState, name, version, resolution, label) {
  const snapshotKey = `${name}@${resolution}`;
  const snapshotEntry = lockState.snapshotEntries.get(snapshotKey);
  if (!snapshotEntry) {
    throw new Error(`${label} snapshot ${snapshotKey} is missing.`);
  }
  assertCanonicalPnpmDataKey(
    snapshotEntry,
    snapshotKey,
    `${label} snapshot ${snapshotKey}`,
  );
  if (snapshotEntry.value !== undefined && snapshotEntry.rawValue !== '{}') {
    throw new Error(`${label} snapshot ${snapshotKey} must be a block map or exact empty map.`);
  }
  if (snapshotEntry.value === undefined) {
    const snapshotEnd = entryEnd(
      lockState.lines,
      snapshotEntry.index,
      lockState.snapshotsEnd,
      snapshotEntry.indent,
    );
    assertNoSequenceNodes(
      lockState.lines,
      snapshotEntry.index,
      snapshotEnd,
      `${label} snapshot ${snapshotKey}`,
    );
  }
  const chartContext = /\(chart\.js@((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\)$/u.exec(
    resolution,
  )?.[1];
  if (CHART_PLUGIN_PEERS.has(name) && !chartContext) {
    throw new Error(`${label} snapshot ${snapshotKey} has no exact chart.js peer context.`);
  }
  validateSnapshotPeerEdge(lockState, name, resolution, chartContext, label);
  const packageKey = `${name}@${version}`;
  if (!lockState.packageEntries.has(packageKey)) {
    throw new Error(`${label} package resolution ${packageKey} is missing.`);
  }
  validateSha512Integrity(packageIntegrity(lockState, packageKey, name, version), packageKey);
}

function requiredDirectEntry(entries, key, label) {
  const entry = entries.get(key);
  if (!entry) throw new Error(`${label} has no exact ${key} entry.`);
  return entry;
}

function expectedConsumerPnpmResolution(tarballUrl, profileVersions) {
  if (!isRecord(profileVersions)) throw new Error('Consumer pnpm profile versions must be an object.');
  const unknown = Object.keys(profileVersions).filter((name) => !MANAGED_PEER_NAMES.includes(name));
  if (unknown.length > 0) {
    throw new Error(`Consumer pnpm profile has unknown peer versions: ${unknown.join(', ')}.`);
  }
  return `${tarballUrl}${MANAGED_PEER_NAMES
    .filter((name) => Object.hasOwn(profileVersions, name))
    .map((name) => {
      const version = stableVersion(profileVersions[name], `consumer pnpm ${name} profile version`);
      return `(${name}@${expectedLockResolution(name, version, profileVersions)})`;
    })
    .join('')}`;
}

function consumerPnpmBlockScalarEntries(lines, field, boundary, indent, label) {
  assertCanonicalStructuralKey(field, field.key, label);
  if (field.value !== undefined) throw new Error(`${label} must be a block map.`);
  const fieldEnd = entryEnd(lines, field.index, boundary, field.indent);
  const entries = directSectionEntries(lines, field.index, fieldEnd, indent, `${label} entry`);
  for (const [name, entry] of entries) {
    assertCanonicalPnpmDataKey(entry, name, `${label} ${name}`);
    assertScalarLeaf(
      lines,
      entry,
      entryEnd(lines, entry.index, fieldEnd, entry.indent),
      `${label} ${name}`,
    );
    if (!entry.value) throw new Error(`${label} ${name} must be a nonempty scalar.`);
  }
  return { entries, fieldEnd };
}

function validateConsumerPnpmImporterDependency(
  lines,
  dependencyEntries,
  dependenciesEnd,
  name,
  expectedSpecifier,
  expectedVersion,
) {
  const label = `Consumer pnpm importer dependency ${name}`;
  const dependency = requiredDirectEntry(dependencyEntries, name, 'Consumer pnpm importer dependencies');
  assertCanonicalPnpmDataKey(dependency, name, label);
  if (dependency.value !== undefined) throw new Error(`${label} must be a block map.`);
  const dependencyEnd = entryEnd(
    lines,
    dependency.index,
    dependenciesEnd,
    dependency.indent,
  );
  const fields = directSectionEntries(
    lines,
    dependency.index,
    dependencyEnd,
    8,
    `${label} field`,
  );
  if (fields.size !== 2 || !fields.has('specifier') || !fields.has('version')) {
    throw new Error(`${label} must contain exactly specifier and version.`);
  }
  for (const [fieldName, expectedValue] of [
    ['specifier', expectedSpecifier],
    ['version', expectedVersion],
  ]) {
    const field = requiredDirectEntry(fields, fieldName, label);
    assertCanonicalStructuralKey(field, fieldName, label);
    assertScalarLeaf(
      lines,
      field,
      entryEnd(lines, field.index, dependencyEnd, field.indent),
      `${label} ${fieldName}`,
    );
    if (field.value !== expectedValue || field.rawValue !== expectedValue) {
      throw new Error(
        `${label} ${fieldName} is ${JSON.stringify(field.value)}; expected canonical ${expectedValue}.`,
      );
    }
  }
}

function validateConsumerPnpmPackageMetadata(
  lines,
  packageFields,
  packageEnd,
  authority,
  staged,
) {
  const allowedFields = new Set([
    'engines',
    'hasBin',
    'peerDependencies',
    'peerDependenciesMeta',
    'resolution',
    'version',
  ]);
  const unknown = [...packageFields.keys()].filter((name) => !allowedFields.has(name));
  if (unknown.length > 0) {
    throw new Error(`Consumer pnpm Lyra package has unexpected package field ${unknown.join(', ')}.`);
  }

  const engines = packageFields.get('engines');
  if (engines) {
    assertCanonicalStructuralKey(engines, 'engines', 'Consumer pnpm Lyra package');
    assertScalarLeaf(
      lines,
      engines,
      entryEnd(lines, engines.index, packageEnd, engines.indent),
      'Consumer pnpm Lyra package engines',
    );
    const engineFields = parseStrictFlowMap(engines.rawValue, 'Consumer pnpm Lyra package engines');
    if (
      engineFields.size !== 1 ||
      engineFields.get('node')?.rawKey !== 'node' ||
      !engineFields.get('node')?.value
    ) {
      throw new Error('Consumer pnpm Lyra package engines must contain exactly one nonempty node range.');
    }
  }

  const hasBin = packageFields.get('hasBin');
  if (hasBin) {
    assertCanonicalStructuralKey(hasBin, 'hasBin', 'Consumer pnpm Lyra package');
    assertScalarLeaf(
      lines,
      hasBin,
      entryEnd(lines, hasBin.index, packageEnd, hasBin.indent),
      'Consumer pnpm Lyra package hasBin',
    );
    if (hasBin.value !== 'true') throw new Error('Consumer pnpm Lyra package hasBin must be true.');
  }

  const peerDependencies = packageFields.get('peerDependencies');
  let peerEntries = new Map();
  if (peerDependencies) {
    assertCanonicalStructuralKey(peerDependencies, 'peerDependencies', 'Consumer pnpm Lyra package');
    ({ entries: peerEntries } = consumerPnpmBlockScalarEntries(
      lines,
      peerDependencies,
      packageEnd,
      6,
      'Consumer pnpm Lyra package peerDependencies',
    ));
  }

  const peerDependenciesMeta = packageFields.get('peerDependenciesMeta');
  let metaEntries = new Map();
  if (peerDependenciesMeta) {
    assertCanonicalStructuralKey(peerDependenciesMeta, 'peerDependenciesMeta', 'Consumer pnpm Lyra package');
    if (peerDependenciesMeta.value !== undefined) {
      throw new Error('Consumer pnpm Lyra package peerDependenciesMeta must be a block map.');
    }
    const metaEnd = entryEnd(lines, peerDependenciesMeta.index, packageEnd, peerDependenciesMeta.indent);
    metaEntries = directSectionEntries(
      lines,
      peerDependenciesMeta.index,
      metaEnd,
      6,
      'Consumer pnpm Lyra package peerDependenciesMeta entry',
    );
    for (const [name, meta] of metaEntries) {
      assertCanonicalPnpmDataKey(meta, name, `Consumer pnpm Lyra peer metadata ${name}`);
      if (meta.value !== undefined) {
        throw new Error(`Consumer pnpm Lyra peer metadata ${name} must be a block map.`);
      }
      const peerMetaEnd = entryEnd(lines, meta.index, metaEnd, meta.indent);
      const fields = directSectionEntries(
        lines,
        meta.index,
        peerMetaEnd,
        8,
        `Consumer pnpm Lyra peer metadata ${name} field`,
      );
      const optional = fields.get('optional');
      if (fields.size !== 1 || optional?.rawKey !== 'optional' || optional?.value !== 'true') {
        throw new Error(`Consumer pnpm Lyra peer metadata ${name} must contain exactly optional: true.`);
      }
      assertScalarLeaf(
        lines,
        optional,
        entryEnd(lines, optional.index, peerMetaEnd, optional.indent),
        `Consumer pnpm Lyra peer metadata ${name} optional`,
      );
    }
  }

  if (authority !== undefined) {
    if (!isRecord(authority?.managedPeerRanges)) {
      throw new Error('Consumer pnpm lock verification requires managed peer-range authority.');
    }
    for (const [name, expectedRange] of Object.entries(authority.managedPeerRanges)) {
      if (peerEntries.get(name)?.value !== expectedRange) {
        throw new Error(
          `Consumer pnpm Lyra package peerDependencies ${name} must be ${expectedRange}; found ${JSON.stringify(peerEntries.get(name)?.value)}.`,
        );
      }
      if (!metaEntries.has(name)) {
        throw new Error(`Consumer pnpm Lyra package peerDependenciesMeta is missing optional ${name}.`);
      }
    }
  }

  if (isRecord(staged?.packagePeerDependencies)) {
    const expectedNames = Object.keys(staged.packagePeerDependencies);
    if (peerEntries.size !== expectedNames.length) {
      throw new Error('Consumer pnpm Lyra package peerDependencies do not match the packed manifest.');
    }
    for (const name of expectedNames) {
      if (peerEntries.get(name)?.value !== staged.packagePeerDependencies[name]) {
        throw new Error(
          `Consumer pnpm Lyra package peerDependencies ${name} drifted from the packed manifest.`,
        );
      }
    }
  }
  if (isRecord(staged?.packagePeerDependenciesMeta)) {
    const expectedNames = Object.keys(staged.packagePeerDependenciesMeta);
    if (metaEntries.size !== expectedNames.length) {
      throw new Error('Consumer pnpm Lyra package peerDependenciesMeta do not match the packed manifest.');
    }
    for (const name of expectedNames) {
      const expectedMetadata = staged.packagePeerDependenciesMeta[name];
      if (!isRecord(expectedMetadata) || expectedMetadata.optional !== true) {
        throw new Error(`Packed Lyra peer metadata ${name} is not the reviewed optional shape.`);
      }
      if (!metaEntries.has(name)) {
        throw new Error(`Consumer pnpm Lyra package peer metadata ${name} is missing.`);
      }
    }
  }
}

export function verifyPnpmConsumerTarballLock(
  lockfileText,
  tarballUrl,
  staged,
  { authority, profile } = {},
) {
  const profileVersions = profile?.versions ?? {};
  const expectedResolution = expectedConsumerPnpmResolution(tarballUrl, profileVersions);
  const lines = lockfileLines(lockfileText);
  const topLevel = topLevelLockEntries(lines);
  const lockfileVersion = topLevel.get('lockfileVersion');
  if (lockfileVersion?.value !== '9.0' || lockfileVersion.rawValue !== "'9.0'") {
    throw new Error('Consumer pnpm lockfile must use lockfileVersion 9.0.');
  }
  assertCanonicalStructuralKey(lockfileVersion, 'lockfileVersion', 'Consumer pnpm lockfile');
  assertScalarLeaf(
    lines,
    lockfileVersion,
    entryEnd(lines, lockfileVersion.index, lines.length, lockfileVersion.indent),
    'Consumer pnpm lockfileVersion',
  );
  const importers = requiredDirectEntry(topLevel, 'importers', 'Consumer pnpm lockfile');
  assertCanonicalStructuralKey(importers, 'importers', 'Consumer pnpm lockfile');
  if (importers.value !== undefined) throw new Error('Consumer pnpm importers must be a block map.');
  const importersEnd = sectionEnd(lines, importers.index);
  const importerEntries = directSectionEntries(lines, importers.index, importersEnd, 2, 'consumer importer');
  const importer = requiredDirectEntry(importerEntries, '.', 'Consumer pnpm lockfile importers');
  assertCanonicalPnpmDataKey(importer, '.', 'Consumer pnpm importer');
  if (importer.value !== undefined) throw new Error('Consumer pnpm importer must be a block map.');
  const importerEnd = entryEnd(lines, importer.index, importersEnd, importer.indent);
  assertNoSequenceNodes(lines, importer.index, importerEnd, 'Consumer pnpm importer');
  const importerFields = directSectionEntries(lines, importer.index, importerEnd, 4, 'consumer importer field');
  const dependencies = requiredDirectEntry(importerFields, 'dependencies', 'Consumer pnpm importer');
  assertCanonicalStructuralKey(dependencies, 'dependencies', 'Consumer pnpm importer');
  if (dependencies.value !== undefined) throw new Error('Consumer pnpm dependencies must be a block map.');
  const dependenciesEnd = entryEnd(lines, dependencies.index, importerEnd, dependencies.indent);
  const dependencyEntries = directSectionEntries(
    lines,
    dependencies.index,
    dependenciesEnd,
    6,
    'consumer dependency',
  );
  const lyra = requiredDirectEntry(
    dependencyEntries,
    '@aceshooting/lyra-ui',
    'Consumer pnpm importer dependencies',
  );
  assertCanonicalPnpmDataKey(lyra, '@aceshooting/lyra-ui', 'Consumer pnpm Lyra dependency');
  if (lyra.value !== undefined) throw new Error('Consumer pnpm Lyra dependency must be a block map.');
  const lyraEnd = entryEnd(lines, lyra.index, dependenciesEnd, lyra.indent);
  const lyraFields = directSectionEntries(lines, lyra.index, lyraEnd, 8, 'consumer Lyra dependency field');
  if (
    lyraFields.size !== 2 ||
    !lyraFields.has('specifier') ||
    !lyraFields.has('version')
  ) {
    throw new Error('Consumer pnpm Lyra dependency must contain exactly specifier and version.');
  }
  for (const fieldName of ['specifier', 'version']) {
    const field = requiredDirectEntry(lyraFields, fieldName, 'Consumer pnpm Lyra dependency');
    assertCanonicalStructuralKey(field, fieldName, 'Consumer pnpm Lyra dependency');
    assertScalarLeaf(
      lines,
      field,
      entryEnd(lines, field.index, lyraEnd, field.indent),
      `Consumer pnpm Lyra ${fieldName}`,
    );
    const expectedValue = fieldName === 'specifier' ? tarballUrl : expectedResolution;
    if (field.value !== expectedValue || field.rawValue !== expectedValue) {
      throw new Error(`Consumer pnpm Lyra ${fieldName} is ${JSON.stringify(field.value)}; expected ${expectedValue}.`);
    }
  }

  const packageKey = `@aceshooting/lyra-ui@${tarballUrl}`;
  const packages = requiredDirectEntry(topLevel, 'packages', 'Consumer pnpm lockfile');
  assertCanonicalStructuralKey(packages, 'packages', 'Consumer pnpm lockfile');
  if (packages.value !== undefined) throw new Error('Consumer pnpm packages must be a block map.');
  const packagesEnd = sectionEnd(lines, packages.index);
  const packageEntries = directSectionEntries(lines, packages.index, packagesEnd, 2, 'consumer package');
  const packageEntry = requiredDirectEntry(packageEntries, packageKey, 'Consumer pnpm packages');
  assertCanonicalPnpmDataKey(packageEntry, packageKey, 'Consumer pnpm Lyra package');
  if (packageEntry.value !== undefined) throw new Error('Consumer pnpm Lyra package must be a block map.');
  const packageEnd = entryEnd(lines, packageEntry.index, packagesEnd, packageEntry.indent);
  assertNoSequenceNodes(lines, packageEntry.index, packageEnd, 'Consumer pnpm Lyra package');
  const packageFields = directSectionEntries(lines, packageEntry.index, packageEnd, 4, 'consumer package field');
  if (!packageFields.has('resolution') || !packageFields.has('version')) {
    throw new Error('Consumer pnpm Lyra package must contain direct resolution and version fields.');
  }
  validateConsumerPnpmPackageMetadata(lines, packageFields, packageEnd, authority, staged);
  const packageVersion = requiredDirectEntry(packageFields, 'version', 'Consumer pnpm Lyra package');
  assertCanonicalStructuralKey(packageVersion, 'version', 'Consumer pnpm Lyra package');
  assertScalarLeaf(
    lines,
    packageVersion,
    entryEnd(lines, packageVersion.index, packageEnd, packageVersion.indent),
    'Consumer pnpm Lyra package version',
  );
  if (packageVersion.value !== staged.version) {
    throw new Error('Consumer pnpm Lyra package version does not match the staged tarball.');
  }
  const resolution = requiredDirectEntry(packageFields, 'resolution', 'Consumer pnpm Lyra package');
  assertCanonicalStructuralKey(resolution, 'resolution', 'Consumer pnpm Lyra package');
  assertScalarLeaf(
    lines,
    resolution,
    entryEnd(lines, resolution.index, packageEnd, resolution.indent),
    'Consumer pnpm Lyra package resolution',
  );
  const resolutionFields = parseStrictFlowMap(
    resolution.rawValue,
    'Consumer pnpm Lyra package resolution',
  );
  if (
    resolutionFields.size !== 2 ||
    resolutionFields.get('integrity')?.rawKey !== 'integrity' ||
    resolutionFields.get('integrity')?.rawScalar !== resolutionFields.get('integrity')?.value ||
    resolutionFields.get('integrity')?.value !== staged.integrity ||
    resolutionFields.get('tarball')?.rawKey !== 'tarball' ||
    resolutionFields.get('tarball')?.rawScalar !== resolutionFields.get('tarball')?.value ||
    resolutionFields.get('tarball')?.value !== tarballUrl
  ) {
    throw new Error('Consumer pnpm Lyra resolution does not bind the exact tarball URL and SHA-512 integrity.');
  }

  const snapshots = requiredDirectEntry(topLevel, 'snapshots', 'Consumer pnpm lockfile');
  assertCanonicalStructuralKey(snapshots, 'snapshots', 'Consumer pnpm lockfile');
  if (snapshots.value !== undefined) throw new Error('Consumer pnpm snapshots must be a block map.');
  const snapshotsEnd = sectionEnd(lines, snapshots.index);
  const snapshotEntries = directSectionEntries(lines, snapshots.index, snapshotsEnd, 2, 'consumer snapshot');
  const snapshotKey = `@aceshooting/lyra-ui@${expectedResolution}`;
  const snapshot = requiredDirectEntry(snapshotEntries, snapshotKey, 'Consumer pnpm snapshots');
  assertCanonicalPnpmDataKey(snapshot, snapshotKey, 'Consumer pnpm Lyra snapshot');
  if (snapshot.value !== undefined && snapshot.rawValue !== '{}') {
    throw new Error('Consumer pnpm Lyra snapshot must be a block map or one empty inline map.');
  }
  if (snapshot.value !== undefined && Object.keys(profileVersions).length > 0) {
    throw new Error('Consumer pnpm Lyra snapshot is empty and records none of the profile peers.');
  }
  if (snapshot.value === undefined) {
    const snapshotEnd = entryEnd(lines, snapshot.index, snapshotsEnd, snapshot.indent);
    assertNoSequenceNodes(lines, snapshot.index, snapshotEnd, 'Consumer pnpm Lyra snapshot');
    const snapshotFields = directSectionEntries(
      lines,
      snapshot.index,
      snapshotEnd,
      4,
      'Consumer pnpm Lyra snapshot field',
    );
    const unknownSnapshotFields = [...snapshotFields.keys()].filter(
      (name) => name !== 'dependencies' && name !== 'optionalDependencies',
    );
    if (unknownSnapshotFields.length > 0) {
      throw new Error(
        `Consumer pnpm Lyra snapshot has unexpected field ${unknownSnapshotFields.join(', ')}.`,
      );
    }
    const optionalDependencies = snapshotFields.get('optionalDependencies');
    if (Object.keys(profileVersions).length > 0 && !optionalDependencies) {
      throw new Error('Consumer pnpm Lyra snapshot has no exact optionalDependencies profile map.');
    }
    if (optionalDependencies) {
      assertCanonicalStructuralKey(
        optionalDependencies,
        'optionalDependencies',
        'Consumer pnpm Lyra snapshot',
      );
      const { entries: optionalEntries } = consumerPnpmBlockScalarEntries(
        lines,
        optionalDependencies,
        snapshotEnd,
        6,
        'Consumer pnpm Lyra snapshot optionalDependencies',
      );
      const expectedNames = MANAGED_PEER_NAMES.filter((name) =>
        Object.hasOwn(profileVersions, name));
      if (optionalEntries.size !== expectedNames.length) {
        throw new Error('Consumer pnpm Lyra snapshot optionalDependencies do not exactly match the profile.');
      }
      for (const name of expectedNames) {
        const expectedPeerResolution = expectedLockResolution(name, profileVersions[name], profileVersions);
        if (
          optionalEntries.get(name)?.value !== expectedPeerResolution ||
          optionalEntries.get(name)?.rawValue !== expectedPeerResolution
        ) {
          throw new Error(
            `Consumer pnpm Lyra snapshot optional dependency ${name} must be ${expectedPeerResolution}.`,
          );
        }
      }
    }
  }

  if (profile !== undefined) {
    const profileNames = Object.keys(profileVersions).sort();
    const expectedProfileNames = [...MANAGED_PEER_NAMES].sort();
    if (JSON.stringify(profileNames) !== JSON.stringify(expectedProfileNames)) {
      throw new Error(
        `Consumer pnpm profile peer set must contain exactly ${expectedProfileNames.join(', ')}.`,
      );
    }
    const actualDependencyNames = [...dependencyEntries.keys()].sort();
    const expectedDependencyNames = ['@aceshooting/lyra-ui', ...MANAGED_PEER_NAMES].sort();
    if (JSON.stringify(actualDependencyNames) !== JSON.stringify(expectedDependencyNames)) {
      throw new Error(
        'Consumer pnpm importer dependencies must contain exactly Lyra and the ten authority peers.',
      );
    }
    const consumerLockState = {
      lines,
      packageEntries,
      packagesEnd,
      snapshotEntries,
      snapshotsEnd,
      snapshots: new Set(snapshotEntries.keys()),
    };
    for (const name of MANAGED_PEER_NAMES) {
      const version = stableVersion(
        profileVersions[name],
        `consumer pnpm profile version for ${name}`,
      );
      const peerResolution = expectedLockResolution(name, version, profileVersions);
      validateConsumerPnpmImporterDependency(
        lines,
        dependencyEntries,
        dependenciesEnd,
        name,
        version,
        peerResolution,
      );
      validateLockReference(
        consumerLockState,
        name,
        version,
        peerResolution,
        `Consumer pnpm profile peer ${name}`,
      );
    }
  }
}
