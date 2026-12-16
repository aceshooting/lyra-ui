import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFile, readdir, realpath, lstat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const SHEETJS_INTEGRITY = 'sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==';
const SHEETJS_LICENSE_SHA256 = '4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64';
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Verify the original development-only archive before interpreting any package data. */
export async function verifyVendoredSheetJs(root, overrides = {}) {
  const directory = root instanceof URL ? fileURLToPath(root) : root;
  const manifest = overrides.manifest ?? JSON.parse(await readFile(join(directory, 'packages/lyra-ui/package.json'), 'utf8'));
  if (manifest.devDependencies?.xlsx !== 'file:../../vendor/xlsx-0.20.3.tgz' ||
      manifest.peerDependencies?.xlsx !== '>=0.20.3 <0.21.0' ||
      manifest.peerDependenciesMeta?.xlsx?.optional !== true || manifest.dependencies?.xlsx || manifest.optionalDependencies?.xlsx) {
    throw new Error('Vendored SheetJS must retain its exact development pin and optional peer contract');
  }
  const file = join(directory, 'vendor/xlsx-0.20.3.tgz');
  let bytes = overrides.bytes;
  if (bytes === undefined) {
    const metadata = await lstat(file);
    if (!metadata.isFile() || metadata.size > 10 * 1024 * 1024) throw new Error('Invalid vendored SheetJS archive file');
    bytes = await readFile(file);
    if (bytes.length !== metadata.size) throw new Error('Vendored SheetJS archive changed while reading');
  }
  if (!Buffer.isBuffer(bytes) || bytes.length > 10 * 1024 * 1024 ||
      `sha512-${createHash('sha512').update(bytes).digest('base64')}` !== SHEETJS_INTEGRITY) {
    throw new Error('Vendored SheetJS archive integrity mismatch');
  }
  const { inspectPeerTarballArchive } = await import('./check-peer-compatibility.mjs');
  const archive = inspectPeerTarballArchive(bytes, { expectedPackage: { name: 'xlsx', version: '0.20.3' } });
  if (archive.files.find(entry => entry.path === 'LICENSE')?.sha256 !== SHEETJS_LICENSE_SHA256) {
    throw new Error('Vendored SheetJS Apache-2.0 license mismatch');
  }
  return archive;
}

/** Local tarball dependencies are omitted by pnpm's bulk advisory request. */
export function parseSheetJsAdvisories(response) {
  if (!object(response) || Object.keys(response).some(key => key !== 'xlsx') ||
      (Object.hasOwn(response, 'xlsx') && !Array.isArray(response.xlsx))) {
    throw new Error('Invalid SheetJS advisory response');
  }
  const advisories = response.xlsx ?? [];
  if (advisories.length !== 0) throw new Error('Unmitigated advisory reported for vendored SheetJS 0.20.3');
  return [];
}

/** Query the exact vendored version with a bounded request and streamed response. */
export async function auditSheetJs(fetcher = fetch) {
  const response = await fetcher('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ xlsx: ['0.20.3'] }),
  });
  if (!response.ok || !response.body) throw new Error('SheetJS advisory request failed');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) throw new Error('SheetJS advisory response exceeds byte limit');
      chunks.push(Buffer.from(value));
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    return parseSheetJsAdvisories(JSON.parse(text));
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

/** Accept only the complete pnpm audit report, including an internally consistent total. */
export function parseAudit(stdout, status) {
  if (status !== 0 && status !== 1) throw new Error('Dependency audit command failed');
  let report;
  try { report = JSON.parse(stdout); } catch { throw new Error('Dependency audit returned invalid JSON'); }
  if (!object(report) || report.error || report.message || !object(report.advisories) ||
      !object(report.metadata?.vulnerabilities)) throw new Error('Dependency audit returned an invalid report');
  const counts = report.metadata.vulnerabilities;
  const levels = ['info', 'low', 'moderate', 'high', 'critical'];
  if (Object.keys(counts).some((key) => !levels.includes(key)) ||
      levels.some((key) => !Number.isSafeInteger(counts[key]) || counts[key] < 0)) {
    throw new Error('Dependency audit returned invalid vulnerability counts');
  }
  const advisories = Object.values(report.advisories);
  if (levels.reduce((total, level) => total + counts[level], 0) !== advisories.length ||
      (status === 0) !== (advisories.length === 0)) throw new Error('Dependency audit report is inconsistent');
  for (const advisory of advisories) {
    if (!object(advisory) || typeof advisory.github_advisory_id !== 'string' ||
        typeof advisory.module_name !== 'string' || !levels.includes(advisory.severity) ||
        !Array.isArray(advisory.findings) || advisory.findings.length === 0 ||
        advisory.findings.some((finding) => !object(finding) || typeof finding.version !== 'string' ||
          !Array.isArray(finding.paths) || finding.paths.length === 0 ||
          finding.paths.some((path) => typeof path !== 'string' || !path))) {
      throw new Error('Dependency audit returned an invalid advisory');
    }
  }
  return advisories;
}

/** The complete identity keeps one advisory's independently patched versions separate. */
function mitigationIdentity(entry) {
  if (!object(entry) || ['advisory', 'package', 'version'].some((key) =>
    typeof entry[key] !== 'string' || entry[key].length === 0 || entry[key].trim() !== entry[key])) {
    throw new Error('Invalid dependency mitigation identity');
  }
  return JSON.stringify([entry.advisory, entry.package, entry.version]);
}

/** Evidence is collected independently from the installed dependency graph and reviewed patch files. */
export function validateMitigations(advisories, mitigations, evidence) {
  const byIdentity = new Map();
  for (const mitigation of mitigations) {
    const identity = mitigationIdentity(mitigation);
    if (byIdentity.has(identity)) throw new Error(`Duplicate mitigation: ${identity}`);
    byIdentity.set(identity, mitigation);
  }
  const proofsByIdentity = new Map();
  for (const proof of evidence) {
    const identity = mitigationIdentity(proof);
    if (proofsByIdentity.has(identity)) throw new Error(`Duplicate patch evidence: ${identity}`);
    if (!byIdentity.has(identity)) throw new Error(`Unexpected patch evidence: ${identity}`);
    proofsByIdentity.set(identity, proof);
  }
  for (const mitigation of mitigations) {
    const proof = proofsByIdentity.get(mitigationIdentity(mitigation));
    const label = `${mitigation.advisory} (${mitigation.package}@${mitigation.version})`;
    if (!proof || proof.registration !== mitigation.patch || proof.patchSha256 !== mitigation.patchSha256) {
      throw new Error(`Missing or changed patch: ${label}`);
    }
    if (!Array.isArray(proof.installed) || proof.installed.length === 0) {
      throw new Error(`Patched dependency is not installed: ${mitigation.package}@${mitigation.version}`);
    }
    for (const installed of proof.installed) {
      if (installed.version !== mitigation.version || Object.entries(mitigation.files).some(
        ([file, digest]) => installed.files[file] !== digest)) {
        throw new Error(`Unverified installed dependency: ${mitigation.package}@${mitigation.version}`);
      }
    }
    if (!proof.scannerCorrespondence) throw new Error(`Missing scanner patch reference: ${label}`);
  }
  for (const advisory of advisories) {
    for (const finding of advisory.findings) {
      const identity = mitigationIdentity({
        advisory: advisory.github_advisory_id, package: advisory.module_name, version: finding.version,
      });
      if (!byIdentity.has(identity)) {
        throw new Error(`Unmitigated advisory: ${advisory.github_advisory_id} (${advisory.module_name}@${finding.version})`);
      }
    }
  }
  return { unmitigated: 0, patched: advisories.length };
}

// Only top-level entries of this narrowly scoped YAML mapping are accepted; no general YAML evaluation.
export function patchRegistrations(workspace) {
  const section = workspace.match(/^patchedDependencies:\s*\n((?:[ \t]+[^\n]*\n|\n)*)/m)?.[1];
  if (!section) throw new Error('Missing patchedDependencies registration');
  return Object.fromEntries(section.split('\n').filter((line) => line.trim()).map((line) => {
    const match = line.match(/^  ['"]?([^'"\s]+)['"]?: ['"]?([^'"\s]+)['"]?\s*$/);
    if (!match) throw new Error('Unsupported patchedDependencies registration');
    return [match[1], match[2]];
  }));
}

async function installedPackages(root, names) {
  const queue = [join(root, 'node_modules')];
  for (const entry of await readdir(join(root, 'packages'), { withFileTypes: true })) {
    if (entry.isDirectory()) queue.push(join(root, 'packages', entry.name, 'node_modules'));
  }
  const seenDirectories = new Set();
  const seenPackages = new Set();
  const found = [];
  while (queue.length) {
    const directory = queue.pop();
    let canonical;
    try { canonical = await realpath(directory); } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    if (seenDirectories.has(canonical)) continue;
    seenDirectories.add(canonical);
    const entries = await readdir(canonical, { withFileTypes: true });
    const paths = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.name.startsWith('@') && entry.isDirectory()) {
        for (const scoped of await readdir(join(canonical, entry.name), { withFileTypes: true })) {
          if (!scoped.name.startsWith('.') && (scoped.isDirectory() || scoped.isSymbolicLink())) {
            paths.push(join(canonical, entry.name, scoped.name));
          }
        }
      } else if (entry.isDirectory() || entry.isSymbolicLink()) paths.push(join(canonical, entry.name));
    }
    for (const path of paths) {
      const packageRoot = await realpath(path);
      if (seenPackages.has(packageRoot)) continue;
      seenPackages.add(packageRoot);
      const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
      if (names.has(manifest.name)) found.push({ root: packageRoot, name: manifest.name, version: manifest.version });
      queue.push(join(packageRoot, 'node_modules'));
      // pnpm places a package's dependencies beside that package in its virtual-store node_modules.
      const parent = dirname(packageRoot);
      if (isInVirtualStore(parent)) {
        queue.push(manifest.name.startsWith('@') ? dirname(parent) : parent);
      }
    }
  }
  return found;
}

/** Whether a directory lies inside pnpm's virtual store. */
export function isInVirtualStore(directory, separator = sep) {
  return directory.includes(['node_modules', '.pnpm', ''].join(separator));
}

export async function collectEvidence(root, mitigations) {
  const registrations = patchRegistrations(await readFile(join(root, 'pnpm-workspace.yaml'), 'utf8'));
  const scanner = await readFile(join(root, 'osv-scanner.toml'), 'utf8');
  const packages = await installedPackages(root, new Set(mitigations.map((entry) => entry.package)));
  return Promise.all(mitigations.map(async (entry) => ({
    advisory: entry.advisory,
    package: entry.package,
    version: entry.version,
    registration: registrations[`${entry.package}@${entry.version}`],
    patchSha256: sha256(await readFile(join(root, entry.patch))),
    scannerCorrespondence: scanner.split('[[IgnoredVulns]]').some((block) =>
      block.includes(`id = "${entry.advisory}"`) && block.includes(entry.patch)),
    installed: await Promise.all(packages.filter((pkg) => pkg.name === entry.package && pkg.version === entry.version).map(async (pkg) => ({
      version: pkg.version,
      files: Object.fromEntries(await Promise.all(Object.keys(entry.files).map(async (file) =>
        [file, sha256(await readFile(join(pkg.root, file)))]))),
    }))),
  })));
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  await verifyVendoredSheetJs(root);
  await auditSheetJs();
  const mitigations = JSON.parse(await readFile(join(root, 'scripts/fixtures/dependency-security.json'), 'utf8'));
  const evidence = await collectEvidence(root, mitigations);
  const audit = spawnSync('pnpm', ['audit', '--json'], {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
  });
  if (audit.error || audit.signal) throw new Error('Dependency audit command did not complete');
  const advisories = parseAudit(audit.stdout, audit.status);
  const result = validateMitigations(advisories, mitigations, evidence);
  console.log(`Dependency security: ${result.unmitigated} unmitigated advisories; ${result.patched} verified locally patched advisories (registry reports retained).`);
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
