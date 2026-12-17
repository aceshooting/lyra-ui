import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

export const MANAGED_PEER_RANGES = Object.freeze({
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

export const CURRENT_VERSIONS = Object.freeze({
  '@sgratzl/chartjs-chart-boxplot': '4.4.5',
  'chart.js': '4.5.1',
  'chartjs-plugin-annotation': '3.1.0',
  'chartjs-plugin-datalabels': '2.2.0',
  'chartjs-plugin-zoom': '2.2.0',
  dompurify: '3.4.14',
  katex: '0.18.6',
  mammoth: '1.12.2',
  marked: '18.0.11',
  'pdfjs-dist': '6.3.289',
});

export const CURRENT_CHART_PACKAGE_PEER_RANGES = Object.freeze({
  '@sgratzl/chartjs-chart-boxplot': '^4.1.1',
  'chartjs-plugin-annotation': '>=4.0.0',
  'chartjs-plugin-datalabels': '>=3.0.0',
  'chartjs-plugin-zoom': '>=3.2.0',
});

export const REVIEWED_CHART_PACKAGE_PEER_RANGES = Object.freeze({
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
  }),
});

const PROFILE_FLOOR_PEERS = Object.freeze({
  'chart-floor': [
    '@sgratzl/chartjs-chart-boxplot',
    'chart.js',
    'chartjs-plugin-annotation',
    'chartjs-plugin-datalabels',
    'chartjs-plugin-zoom',
  ],
  'markdown-math-floor': ['dompurify', 'katex', 'marked'],
  'docx-floor': ['dompurify', 'mammoth', 'pdfjs-dist'],
  'current-all': [],
});

export function authorityFixture() {
  return {
    schemaVersion: 1,
    packageName: '@aceshooting/lyra-ui',
    importer: 'packages/lyra-ui',
    managedPeerRanges: { ...MANAGED_PEER_RANGES },
    currentVersions: { ...CURRENT_VERSIONS },
    toolchain: {
      '@types/node': '22.20.5',
      '@types/react': '19.3.0',
      playwright: '1.63.0',
      react: '19.3.1',
      svelte: '5.58.0',
      typescript: '7.0.2',
      vite: '8.2.2',
      vue: '3.5.45',
    },
    packageManagers: {
      npm: '10.9.9',
      pnpm: '12.4.2',
    },
    profiles: Object.entries(PROFILE_FLOOR_PEERS).map(([id, floorPeers]) => ({
      id,
      floorPeers: [...floorPeers],
    })),
  };
}

export function packageManifestFixture(currentVersions = CURRENT_VERSIONS) {
  return {
    name: '@aceshooting/lyra-ui',
    peerDependencies: { ...MANAGED_PEER_RANGES },
    peerDependenciesMeta: Object.fromEntries(
      Object.keys(MANAGED_PEER_RANGES).map((name) => [name, { optional: true }]),
    ),
    devDependencies: Object.fromEntries(
      Object.entries(currentVersions).map(([name, version]) => [name, `^${version}`]),
    ),
  };
}

export function quoteYamlKey(name) {
  return name.startsWith('@') ? `'${name.replaceAll("'", "''")}'` : name;
}

export function peerLockResolution(name, version, versions) {
  return REVIEWED_CHART_PACKAGE_PEER_RANGES[name]
    ? `${version}(chart.js@${versions['chart.js']})`
    : version;
}

export function peerIntegrity(name, version) {
  return `sha512-${createHash('sha512').update(`consumer:${name}@${version}`).digest('base64')}`;
}

export function npmRegistryTarballUrl(name, version) {
  return `https://registry.npmjs.org/${name}/-/${name.slice(name.lastIndexOf('/') + 1)}-${version}.tgz`;
}

export function lockfileFixture(currentVersions = CURRENT_VERSIONS, specifiers = {}) {
  const rows = Object.entries(currentVersions).flatMap(([name, version]) => [
    `      ${quoteYamlKey(name)}:`,
    `        specifier: ${specifiers[name] ?? `^${version}`}`,
    `        version: ${version}${name.startsWith('chartjs-plugin-') || name.startsWith('@sgratzl/') ? `(chart.js@${currentVersions['chart.js']})` : ''}`,
  ]);
  const packageRows = Object.entries(currentVersions).flatMap(([name, version]) => {
    const rows = [
      `  ${quoteYamlKey(`${name}@${version}`)}:`,
      `    resolution: {integrity: sha512-${createHash('sha512').update(`${name}@${version}`).digest('base64')}}`,
    ];
    const chartPeerRange = CURRENT_CHART_PACKAGE_PEER_RANGES[name];
    if (chartPeerRange) {
      rows.push(
        '    peerDependencies:',
        `      chart.js: ${chartPeerRange.startsWith('>=') ? `'${chartPeerRange}'` : chartPeerRange}`,
      );
    }
    return rows;
  });
  const snapshotRows = Object.entries(currentVersions).flatMap(([name, version]) => {
    const context =
      name.startsWith('chartjs-plugin-') || name.startsWith('@sgratzl/')
        ? `(chart.js@${currentVersions['chart.js']})`
        : '';
    const key = `  ${quoteYamlKey(`${name}@${version}${context}`)}:`;
    return context
      ? [key, '    dependencies:', `      chart.js: ${currentVersions['chart.js']}`]
      : [`${key} {}`];
  });
  return [
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '',
    '  packages/lyra-ui:',
    '    devDependencies:',
    ...rows,
    '',
    'packages:',
    ...packageRows,
    '',
    'snapshots:',
    ...snapshotRows,
    '',
  ].join('\n');
}

export function environmentLockfileFixture() {
  return [
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '  .:',
    '    configDependencies: {}',
    '    packageManagerDependencies:',
    '      pnpm:',
    '        specifier: 12.4.2',
    '        version: 12.4.2',
    '',
    'packages:',
    '  pnpm@12.4.2:',
    `    resolution: {integrity: ${peerIntegrity('pnpm', '12.4.2')}}`,
    '',
    'snapshots:',
    '  pnpm@12.4.2: {}',
    '',
  ].join('\n');
}

export function splitLockfileFixture(workspaceLock, environmentLock = environmentLockfileFixture()) {
  return `---\n${environmentLock}\n---\n${workspaceLock}`;
}

function writeTarString(header, offset, length, value) {
  const encoded = Buffer.from(value, 'utf8');
  assert.ok(encoded.length <= length, `tar fixture field exceeds ${length} bytes: ${value}`);
  encoded.copy(header, offset);
}

function writeTarOctal(header, offset, length, value) {
  const encoded = value.toString(8).padStart(length - 1, '0');
  writeTarString(header, offset, length, `${encoded}\0`);
}

export function tarGzip(entries) {
  const chunks = [];
  for (const entry of entries) {
    const body = Buffer.from(entry.body ?? '');
    const header = Buffer.alloc(512);
    writeTarString(header, 0, 100, entry.name);
    writeTarOctal(header, 100, 8, entry.mode ?? (entry.type === '5' ? 0o755 : 0o644));
    writeTarOctal(header, 108, 8, 0);
    writeTarOctal(header, 116, 8, 0);
    writeTarOctal(header, 124, 12, entry.declaredSize ?? body.length);
    writeTarOctal(header, 136, 12, 0);
    header.fill(0x20, 148, 156);
    header[156] = (entry.type ?? '0').charCodeAt(0);
    writeTarString(header, 157, 100, entry.linkname ?? '');
    writeTarString(header, 257, 6, 'ustar\0');
    writeTarString(header, 263, 2, '00');
    writeTarString(header, 345, 155, entry.prefix ?? '');
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    writeTarString(header, 148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `);
    chunks.push(header, body);
    if (body.length % 512 !== 0) chunks.push(Buffer.alloc(512 - (body.length % 512)));
  }
  chunks.push(Buffer.alloc(1_024));
  return gzipSync(Buffer.concat(chunks), { mtime: 0 });
}

export function refreshTarChecksum(header) {
  header.fill(0x20, 148, 156);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.fill(0, 148, 156);
  writeTarString(header, 148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `);
}

export function mutateTarball(bytes, mutate) {
  const archive = gunzipSync(bytes);
  mutate(archive);
  return gzipSync(archive, { mtime: 0 });
}

export function lyraTarball({ name = '@aceshooting/lyra-ui', version = '14.0.0', extraEntries = [] } = {}) {
  return tarGzip([
    { name: 'package/', type: '5' },
    {
      name: 'package/package.json',
      body: `${JSON.stringify({ name, version })}\n`,
    },
    { name: 'package/dist/lyra.js', body: 'export {};\n' },
    ...extraEntries,
  ]);
}

export function validationFixture() {
  return {
    authority: authorityFixture(),
    packageManifest: packageManifestFixture(),
    lockfileText: lockfileFixture(),
  };
}

export async function loadChecker() {
  return import('./check-peer-compatibility.mjs');
}
