#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { isMainModule } from './is-main-module.mjs';
import {
  BUMP_RANK,
  applyReviewedExceptions,
  diffPublicApi,
  evaluateSemverGate,
  maxBump,
  parseChangesetText,
  parseVersion,
} from './public-api-diff-compatibility.mjs';
import { normalizedFileKey } from './public-api-diff-parser.mjs';
import { normalizePublicApi } from './public-api-diff-snapshot.mjs';
import { SLIM_MANIFEST_FILE } from './slim-manifest.mjs';

export { normalizeType } from './public-api-diff-types.mjs';
export {
  applyReviewedExceptions,
  diffPublicApi,
  evaluateSemverGate,
  minimumRequiredBump,
  parseChangesetText,
  versionBump,
} from './public-api-diff-compatibility.mjs';
export { normalizePublicApi } from './public-api-diff-snapshot.mjs';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.dirname(scriptsDir);
const repoRoot = path.resolve(packageDir, '..', '..');

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function parseNpmPackOutput(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text));
  } catch (error) {
    throw new Error(
      `npm pack did not return valid JSON: ${error instanceof Error ? error.message : error}`,
    );
  }
  // Some npm versions (observed: 12.0.2) report `npm pack --json` as an object keyed by package
  // name rather than an array of one entry -- normalize both shapes the same way
  // scripts/check-package-size.mjs's readPackedMetrics() does.
  const entries = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null
      ? Object.values(parsed)
      : [];
  if (
    entries.length !== 1 ||
    typeof entries[0]?.filename !== 'string' ||
    !entries[0].filename.endsWith('.tgz')
  ) {
    throw new Error('npm pack must produce exactly one tarball filename.');
  }
  return entries[0].filename;
}

export function validateTarEntries(entries) {
  for (const rawEntry of entries) {
    const entry = String(rawEntry).replace(/\/$/, '');
    const segments = entry.split('/');
    if (
      entry === '' ||
      entry.startsWith('/') ||
      entry.includes('\\') ||
      entry.includes('\0') ||
      segments.some((segment) => segment === '..' || segment === '.') ||
      (entry !== 'package' && !entry.startsWith('package/'))
    ) {
      throw new Error(`Refusing unsafe archive entry in published baseline: ${rawEntry}`);
    }
  }
}

export function validateTarEntryTypes(verboseEntries) {
  for (const entry of verboseEntries) {
    const type = String(entry)[0];
    if (type !== '-' && type !== 'd') {
      throw new Error(
        `Refusing link or special-file entry in published baseline: ${entry}`,
      );
    }
  }
}

/**
 * The IDE manifest also carries the companion packages' elements (module paths under
 * `lyra-docs/`, `lyra-gen/`, ...); lyra-ui's own checkout manifest lists only its `src/` modules.
 * Comparing the two unfiltered reports every companion element as a lyra-ui removal.
 */
export function ownPackageManifest(manifest) {
  return { ...manifest, modules: (manifest.modules ?? []).filter((module) => module.path?.startsWith('src/')) };
}

export function acquirePublishedBaseline(
  packageName,
  { run = execFileSync, temporaryDirectory = tmpdir() } = {},
) {
  const workingDirectory = mkdtempSync(path.join(temporaryDirectory, 'lyra-public-api-'));
  const execute = (command, args) =>
    run(command, args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  try {
    const versionValue = JSON.parse(
      execute('npm', ['view', `${packageName}@latest`, 'version', '--json']),
    );
    const version = Array.isArray(versionValue) ? versionValue.at(-1) : versionValue;
    parseVersion(version, 'published package version');
    const packOutput = execute('npm', [
      'pack',
      `${packageName}@${version}`,
      '--json',
      '--ignore-scripts',
      '--pack-destination',
      workingDirectory,
    ]);
    const filename = parseNpmPackOutput(packOutput);
    const tarball = path.join(workingDirectory, path.basename(filename));
    if (!existsSync(tarball)) throw new Error(`npm pack did not create ${tarball}.`);
    const entries = execute('tar', ['-tzf', tarball])
      .split(/\r?\n/)
      .filter(Boolean);
    validateTarEntries(entries);
    const verboseEntries = execute('tar', ['-tvzf', tarball, '--numeric-owner'])
      .split(/\r?\n/)
      .filter(Boolean);
    validateTarEntryTypes(verboseEntries);
    execute('tar', [
      '-xzf',
      tarball,
      '-C',
      workingDirectory,
      '--no-same-owner',
      '--no-same-permissions',
    ]);
    const root = path.join(workingDirectory, 'package');
    if (!existsSync(path.join(root, 'package.json'))) {
      throw new Error('Published baseline tarball does not contain package/package.json.');
    }
    // A baseline from the split onward has no full manifest of its own (later releases point
    // `customElements` at the slim discovery manifest only): take the same version's from the IDE package.
    if (packageName === '@aceshooting/lyra-ui' && !existsSync(path.join(root, 'custom-elements.json'))) {
      const ideDirectory = path.join(workingDirectory, 'ide');
      mkdirSync(ideDirectory);
      const ideTarball = path.join(ideDirectory, path.basename(parseNpmPackOutput(execute('npm', [
        'pack', `@aceshooting/lyra-ide@${version}`, '--json', '--ignore-scripts', '--pack-destination', ideDirectory,
      ]))));
      validateTarEntries(execute('tar', ['-tzf', ideTarball]).split(/\r?\n/).filter(Boolean));
      validateTarEntryTypes(execute('tar', ['-tvzf', ideTarball, '--numeric-owner']).split(/\r?\n/).filter(Boolean));
      execute('tar', ['-xzf', ideTarball, '-C', ideDirectory, '--no-same-owner', '--no-same-permissions', 'package/custom-elements.json']);
      const ideManifest = readJson(path.join(ideDirectory, 'package', 'custom-elements.json'));
      writeFileSync(path.join(root, 'custom-elements.json'), JSON.stringify(ownPackageManifest(ideManifest)));
    }
    return {
      root,
      version,
      cleanup: () => rmSync(workingDirectory, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(workingDirectory, { recursive: true, force: true });
    throw error;
  }
}

const FRAMEWORK_DECLARATION_FILES = Object.freeze({
  react: 'dist/custom-elements-jsx.d.ts',
  vue: 'dist/vue.d.ts',
  svelte: 'dist/svelte.d.ts',
});

/**
 * The manifest the gate compares. The full `custom-elements.json` wins whenever it sits at the root:
 * a checkout keeps it beside the sources, and a published baseline from 27.0.0 on gets the same
 * version's copy from @aceshooting/lyra-ide. `customElements` may name the prose-free slim discovery
 * manifest, which drops descriptions, privacy and inheritance edges; diffing it against a full one
 * reports every dropped detail as a break, so it never feeds the gate.
 */
export function publicApiManifestFile(root, packageJson) {
  const full = path.join(root, 'custom-elements.json');
  if (existsSync(full)) return full;
  const target = packageJson.customElements;
  if (typeof target !== 'string') return undefined;
  if (path.posix.basename(target.replaceAll('\\', '/')) === SLIM_MANIFEST_FILE) {
    throw new Error(
      `${packageJson.name ?? root} points customElements at the slim discovery manifest (${target}); `
        + 'place the full custom-elements.json from @aceshooting/lyra-ide at the package root to compare its API.',
    );
  }
  const manifestFile = path.join(root, target);
  if (!existsSync(manifestFile)) throw new Error(`Missing custom-elements manifest: ${manifestFile}`);
  return manifestFile;
}

function collectExportTargets(value, targets = []) {
  if (typeof value === 'string') targets.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) collectExportTargets(item, targets);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectExportTargets(item, targets);
  }
  return targets;
}

/** The build drops the declaration of a server entry that only repeats its component. For each such
 * script, the packed file it re-exports, provided that this is its only export. */
function readRuntimeForwards(root, packageJson, declarations) {
  const forwards = {};
  for (const target of collectExportTargets(packageJson.exports)) {
    if (!target.endsWith('.js')) continue;
    const file = normalizedFileKey(target);
    if (declarations.files[file.replace(/\.js$/, '.d.ts')] || !declarations.packageFiles.includes(file)) continue;
    const { program, errors } = parseSync(file, readFileSync(path.join(root, file), 'utf8'));
    const [only, ...others] = program.body.filter(({ type }) => type.startsWith('Export'));
    if (errors.length || others.length || only?.type !== 'ExportAllDeclaration' || only.exported
      || !only.source.value.startsWith('.')) continue;
    forwards[target] = `./${path.posix.join(path.posix.dirname(file), only.source.value)}`;
  }
  return forwards;
}

export function readPackageApi(root) {
  const packageJsonFile = path.join(root, 'package.json');
  if (!existsSync(packageJsonFile)) throw new Error(`Missing public API package metadata: ${packageJsonFile}`);
  const packageJson = readJson(packageJsonFile);
  const manifestFile = publicApiManifestFile(root, packageJson);
  const declarations = { files: {}, packageFiles: [] };
  const collectFiles = (directory, relativeDirectory) => {
    if (!existsSync(directory)) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      const relative = path.posix.join(relativeDirectory, entry.name);
      if (entry.isDirectory()) collectFiles(absolute, relative);
      else if (entry.isFile()) {
        declarations.packageFiles.push(relative);
        if (/\.d\.[cm]?ts$/.test(entry.name)) {
          declarations.files[relative] = readFileSync(absolute, 'utf8');
        }
      }
    }
  };
  for (const listed of packageJson.files ?? []) {
    const relative = String(listed).replace(/^\.\//, '').replaceAll('\\', '/');
    const absolute = path.join(root, relative);
    if (!existsSync(absolute)) continue;
    const entry = readdirSync(path.dirname(absolute), { withFileTypes: true })
      .find((candidate) => candidate.name === path.basename(absolute));
    if (entry?.isDirectory()) collectFiles(absolute, relative);
    else if (entry?.isFile()) {
      declarations.packageFiles.push(relative);
      if (/\.d\.[cm]?ts$/.test(relative)) declarations.files[relative] = readFileSync(absolute, 'utf8');
    }
  }
  declarations.packageFiles.sort();
  declarations.runtimeForwards = readRuntimeForwards(root, packageJson, declarations);
  for (const [name, relativeFile] of Object.entries(FRAMEWORK_DECLARATION_FILES)) {
    const file = path.join(root, relativeFile);
    if (existsSync(file)) declarations[name] = readFileSync(file, 'utf8');
  }
  const rootExport = packageJson.exports?.['.'] ?? packageJson.exports;
  const rootTypes = packageJson.types
    ?? (rootExport && typeof rootExport === 'object' && !Array.isArray(rootExport)
      ? rootExport.types
      : undefined);
  if (typeof rootTypes === 'string') {
    const namedEntry = normalizedFileKey(rootTypes);
    const namedDeclarationsFile = path.join(root, namedEntry);
    if (!existsSync(namedDeclarationsFile)) {
      throw new Error(
        `Missing built public declarations: ${namedDeclarationsFile}. Run the package build before the public API gate.`,
      );
    }
    declarations.namedEntry = namedEntry;
    declarations.named = readFileSync(namedDeclarationsFile, 'utf8');
    declarations.files[namedEntry] = declarations.named;
  }
  return {
    packageJson,
    manifest: manifestFile ? readJson(manifestFile) : { schemaVersion: '1.0.0', modules: [] },
    declarations,
  };
}

export function readChangesetBump(changesetDir, packageName) {
  if (!existsSync(changesetDir)) return 'none';
  const bumps = [];
  for (const name of readdirSync(changesetDir).sort()) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    const releases = parseChangesetText(readFileSync(path.join(changesetDir, name), 'utf8'));
    if (releases.has(packageName)) bumps.push(releases.get(packageName));
  }
  return maxBump('none', ...bumps);
}

function parseArgs(argv) {
  const options = {
    current: packageDir,
    changesets: path.join(repoRoot, '.changeset'),
    exceptions: undefined,
    json: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--json') {
      options.json = true;
      continue;
    }
    if (!['--baseline', '--current', '--changesets', '--exceptions'].includes(argument)) {
      throw new Error(`Unknown argument: ${argument}`);
    }
    const value = argv[index + 1];
    if (!value) throw new Error(`${argument} requires a path.`);
    options[argument.slice(2)] = path.resolve(value);
    index += 1;
  }
  options.exceptions ??= path.join(options.current, 'scripts', 'public-api-semver-exceptions.json');
  return options;
}

function reportResult(result, json) {
  if (json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(
    `Public API semver gate: ${result.packageName} ${result.baselineVersion} -> ${result.currentVersion}`,
  );
  console.log(`Required bump: ${result.gate.required}; declared bump: ${result.gate.declared}`);
  const counts = { major: 0, minor: 0, patch: 0, none: 0 };
  for (const change of result.changes) counts[change.bump] += 1;
  console.log(
    `Normalized changes: ${counts.major} major, ${counts.minor} minor, ` +
      `${counts.patch} reviewed patch, ${counts.none} reviewed no-release`,
  );
  const prioritized = result.changes.toSorted((left, right) => BUMP_RANK[right.bump] - BUMP_RANK[left.bump]);
  for (const change of prioritized.slice(0, 100)) {
    const reviewed = change.exception ? ` (reviewed: ${change.exception.reason})` : '';
    console.log(`  [${change.bump}] ${change.id}${reviewed}`);
  }
  if (result.changes.length > 100) console.log(`  ... ${result.changes.length - 100} more change(s)`);
  console.log(result.gate.passes ? 'Public API semver gate passed.' : 'Public API semver gate failed.');
}

export function runCli(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const currentInput = readPackageApi(options.current);
  const published = options.baseline
    ? undefined
    : acquirePublishedBaseline(currentInput.packageJson.name);
  try {
    const baselineRoot = options.baseline ?? published.root;
    const baseline = normalizePublicApi(readPackageApi(baselineRoot));
    const current = normalizePublicApi(currentInput);
    let changes = diffPublicApi(baseline, current);
    const exceptionConfig = existsSync(options.exceptions)
      ? readJson(options.exceptions)
      : { exceptions: [] };
    changes = applyReviewedExceptions(changes, exceptionConfig, { baseline, current });
    const changesetBump = readChangesetBump(options.changesets, current.packageName);
    const gate = evaluateSemverGate({
      changes,
      baselineVersion: baseline.version,
      currentVersion: current.version,
      changesetBump,
    });
    const result = {
      packageName: current.packageName,
      baselineVersion: baseline.version,
      currentVersion: current.version,
      baselineSource: options.baseline ?? `${current.packageName}@${published.version}`,
      changesetBump,
      gate,
      changes,
    };
    reportResult(result, options.json);
    return gate.passes ? 0 : 1;
  } finally {
    published?.cleanup();
  }
}

if (isMainModule(import.meta.url)) {
  try {
    process.exitCode = runCli();
  } catch (error) {
    console.error(`Public API semver gate error: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
