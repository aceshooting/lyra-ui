#!/usr/bin/env node
// Companion peer floors. lyra-ui declares its workspace companions (lyra-flags, lyra-map, lyra-3d)
// as optional peers with explicit `workspace:^x.y.z` floors, and `.changeset/config.json` sets
// `onlyUpdatePeerDependentsWhenOutOfRange`, so a companion minor that adds a subpath never raises
// that floor by itself. When lyra-ui source starts importing the new subpath, the published range
// would still admit every older companion release, and consumers on one of them fail to resolve
// the import. A `workspace:^<next>` floor cannot be written ahead of time either: pnpm only
// resolves it once the workspace companion carries that version.
//
// This gate reads every companion subpath imported by shipped lyra-ui source and resolves it
// against the `exports` map of each peer range floor, read from that floor's release tag:
//
// - `--check` (default, part of contract-policy) fails when a floor does not export an imported
//   subpath, unless the current workspace companion exports it and both the companion and lyra-ui
//   have pending changesets. That deferred raise is applied by `pnpm release:prepare`.
//   A floor may name the next major of a companion (`^3.0.0 || ^4.0.0`) while a changeset releases it.
// - `--write` (run by `scripts/release-prepare.mjs` right after `changeset version`) raises each
//   such floor to the freshly bumped companion version, then fails if anything still lacks the
//   subpath. A raise that would change the major line is never guessed; it fails for review.
//
// Release tags are required (`<directory>@<version>`); a shallow clone fails closed.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';

const defaultRepoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const UI_DIRECTORY = 'packages/lyra-ui';
const WORKSPACE = 'workspace:';
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/u;
const FLOOR = /^(\^|~|>=|=)?\s*v?(\d+\.\d+\.\d+)(?=\s|$)/u;
const SHIPPED_SOURCE = /\.(?:[cm]?ts|[cm]?js)$/u;
const NOT_SHIPPED = /\.(?:test|stories|property\.test)\.[cm]?[jt]s$|\.d\.ts$/u;

function parseVersion(version) {
  const match = VERSION.exec(version);
  if (!match) throw new Error(`Unsupported version '${version}'.`);
  return match.slice(1).map(Number);
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

/**
 * Splits a `workspace:` peer range into alternatives with their floor versions. A bare
 * `workspace:^`, `workspace:~` or `workspace:*` publishes as the current version, so its floor is
 * the current workspace version.
 */
export function rangeFloors(range, currentVersion) {
  if (!range.startsWith(WORKSPACE)) return [];
  return range.slice(WORKSPACE.length).split('||').map(raw => {
    const alternative = raw.trim();
    if (alternative === '' || alternative === '*' || alternative === '^' || alternative === '~') {
      return { alternative, operator: alternative === '*' ? '' : alternative, floor: currentVersion, implicit: true };
    }
    const match = FLOOR.exec(alternative);
    if (!match) throw new Error(`Unsupported workspace peer range alternative '${alternative}' in '${range}'.`);
    return { alternative, operator: match[1] ?? '', floor: match[2], implicit: false };
  });
}

/** Maps a bare specifier of `packageName` to its package subpath (`.` or `./x`), else undefined. */
export function specifierSubpath(specifier, packageName) {
  const bare = specifier.replace(/[?#].*$/u, '');
  if (bare === packageName) return '.';
  if (bare.startsWith(`${packageName}/`)) return `./${bare.slice(packageName.length + 1)}`;
  return undefined;
}

/** Whether a package manifest's `exports` map exposes `subpath` (exact or single-`*` pattern keys). */
export function exportsSubpath(manifest, subpath) {
  const { exports } = manifest;
  if (exports === undefined) return true;
  if (exports === null) return false;
  const keys = typeof exports === 'object' && !Array.isArray(exports) ? Object.keys(exports) : [];
  if (!keys.some(key => key.startsWith('.'))) return subpath === '.';
  if (Object.hasOwn(exports, subpath)) return exports[subpath] !== null;
  return keys.some(key => {
    const star = key.indexOf('*');
    if (star < 0 || key.indexOf('*', star + 1) >= 0) return false;
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    return subpath.length > prefix.length + suffix.length - 1 &&
      subpath.startsWith(prefix) && subpath.endsWith(suffix) && exports[key] !== null;
  });
}

/** Package names released by the pending changesets (frontmatter keys only), or only by those of one `level`. */
export function pendingChangesetPackages(root, level) {
  const directory = path.join(root, '.changeset');
  const names = new Set();
  if (!existsSync(directory)) return names;
  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.md') || file === 'README.md') continue;
    const text = readFileSync(path.join(directory, file), 'utf8');
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text)?.[1] ?? '';
    for (const line of frontmatter.split(/\r?\n/u)) {
      const match = /^\s*(["']?)(@?[^"':\s]+)\1\s*:\s*(major|minor|patch)\s*$/u.exec(line);
      if (match && (!level || match[3] === level)) names.add(match[2]);
    }
  }
  return names;
}

function workspacePackages(root) {
  const packages = new Map();
  for (const entry of readdirSync(path.join(root, 'packages'), { withFileTypes: true })) {
    const file = path.join(root, 'packages', entry.name, 'package.json');
    if (!entry.isDirectory() || !existsSync(file)) continue;
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    packages.set(manifest.name, { directory: entry.name, manifest });
  }
  return packages;
}

function sourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !SHIPPED_SOURCE.test(entry.name) || NOT_SHIPPED.test(entry.name)) continue;
    files.push(path.join(entry.parentPath, entry.name));
  }
  return files.sort();
}

/** Every literal module specifier of `source` (static, re-export, type-only and dynamic imports). */
export async function moduleSpecifiers(fileName, source) {
  const { parseSync, visitorKeys } = await import('oxc-parser');
  const { program, errors } = parseSync(fileName, source);
  if (errors.length) throw new Error(`Cannot parse ${fileName}: ${errors[0].message}`);
  const specifiers = [];
  const visit = node => {
    if ((node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration' ||
      node.type === 'ExportAllDeclaration' || node.type === 'ImportExpression') &&
      node.source?.type === 'Literal' && typeof node.source.value === 'string') {
      specifiers.push(node.source.value);
    }
    for (const key of visitorKeys[node.type] ?? []) {
      const value = node[key];
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child.type === 'string') visit(child);
      }
    }
  };
  visit(program);
  return specifiers;
}

/** Companion subpaths imported by shipped lyra-ui source: Map<package, Map<subpath, files[]>>. */
async function importedCompanionSubpaths(root, companions) {
  const sourceRoot = path.join(root, UI_DIRECTORY, 'src');
  const imported = new Map();
  for (const file of sourceFiles(sourceRoot)) {
    const source = readFileSync(file, 'utf8');
    if (!companions.some(name => source.includes(name))) continue;
    const relativeFile = path.relative(root, file).split(path.sep).join('/');
    for (const specifier of await moduleSpecifiers(file, source)) {
      for (const name of companions) {
        const subpath = specifierSubpath(specifier, name);
        if (subpath === undefined) continue;
        if (!imported.has(name)) imported.set(name, new Map());
        const files = imported.get(name);
        if (!files.has(subpath)) files.set(subpath, []);
        if (!files.get(subpath).includes(relativeFile)) files.get(subpath).push(relativeFile);
      }
    }
  }
  return imported;
}

/** Reads `packages/<directory>/package.json` at the `<directory>@<version>` release tag. */
function taggedManifest(root, directory, version) {
  const tag = `${directory}@${version}`;
  try {
    const text = execFileSync('git', ['show', `refs/tags/${tag}:packages/${directory}/package.json`], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Pure evaluation. `imported`: Map<package, Map<subpath, files[]>>; `peers`: lyra-ui
 * peerDependencies; `packages`: Map<name, { directory, manifest }>; `readFloor(directory, version)`
 * returns the manifest at that release tag or undefined; `pending`: Set of package names with
 * pending changesets; `pendingMajors`: those with a pending major. Returns `{ errors, deferred }`.
 */
export function evaluateCompanionPeerFloors({
  imported, peers, packages, readFloor, pending, uiName, pendingMajors = new Set(),
}) {
  const errors = [];
  const deferred = [];
  for (const [name, subpaths] of imported) {
    const range = peers[name];
    const companion = packages.get(name);
    if (typeof range !== 'string' || !range.startsWith(WORKSPACE) || !companion) continue;
    const current = companion.manifest.version;
    for (const floor of rangeFloors(range, current)) {
      let manifest;
      if (floor.implicit || floor.floor === current) {
        manifest = readFloor(companion.directory, floor.floor) ?? companion.manifest;
      } else if (pendingMajors.has(name) && floor.floor === `${parseVersion(current)[0] + 1}.0.0`) {
        // The release that the pending major changeset makes of the workspace companion.
        manifest = companion.manifest;
      } else if (compareVersions(floor.floor, current) > 0) {
        errors.push(`${name} peer range '${range}' names ${floor.floor}, newer than the workspace ${current}. ` +
          'Keep the released floor and add a changeset for both packages; release:prepare raises it after versioning.');
        continue;
      } else {
        manifest = readFloor(companion.directory, floor.floor);
        if (!manifest) {
          errors.push(`Release tag ${companion.directory}@${floor.floor} is missing, so the ${name} floor in '${range}' ` +
            'cannot be verified. Fetch the release tags (git fetch --tags; CI checks out with fetch-depth: 0).');
          continue;
        }
      }
      for (const [subpath, files] of subpaths) {
        if (exportsSubpath(manifest, subpath) && exportsSubpath(companion.manifest, subpath)) continue;
        const where = files.join(', ');
        if (!exportsSubpath(companion.manifest, subpath)) {
          errors.push(`${where} imports ${name}${subpath === '.' ? '' : subpath.slice(1)}, which the workspace ${name}@${current} does not export.`);
        } else if (pending.has(name) && pending.has(uiName)) {
          deferred.push({ name, subpath, floor, range });
        } else {
          errors.push(`${where} imports ${name}${subpath.slice(1)}, which ${name}@${floor.floor} (floor of peer range ` +
            `'${range}') does not export. Add a changeset releasing both ${name} and ${uiName}; ` +
            'pnpm release:prepare then raises the floor to the new companion version.');
        }
      }
    }
  }
  return { errors, deferred };
}

/** Rewrites each deferred alternative to the current companion version, keeping the major line. */
export function raisedRange(range, raises, current) {
  const raised = new Set(raises.map(({ floor }) => floor.alternative));
  const alternatives = range.slice(WORKSPACE.length).split('||').map(raw => raw.trim());
  const [currentMajor, currentMinor] = parseVersion(current);
  const next = alternatives.map(alternative => {
    if (!raised.has(alternative)) return alternative;
    const match = FLOOR.exec(alternative);
    if (!match) throw new Error(`Cannot raise '${alternative}' in '${range}' automatically.`);
    const [major, minor] = parseVersion(match[2]);
    const operator = match[1] ?? '';
    const sameLine = operator === '^'
      ? major === currentMajor && (major > 0 || (minor === currentMinor && (minor > 0 || match[2] === current)))
      : operator === '~' && major === currentMajor && minor === currentMinor;
    if (!sameLine || compareVersions(match[2], current) > 0 || alternative !== `${operator}${match[2]}`) {
      throw new Error(`Cannot raise '${alternative}' in '${range}' to ${current} without changing its release line; ` +
        'edit the peer range by hand.');
    }
    return `${operator}${current}`;
  });
  return `${WORKSPACE}${next.join(' || ')}`;
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');

function readUiManifest(root) {
  const file = path.join(root, UI_DIRECTORY, 'package.json');
  const text = readFileSync(file, 'utf8');
  return { file, text, manifest: JSON.parse(text) };
}

async function evaluate(root, pending, pendingMajors) {
  const packages = workspacePackages(root);
  const { manifest: ui } = readUiManifest(root);
  const peers = ui.peerDependencies ?? {};
  const companions = Object.keys(peers).filter(name => packages.has(name) && name !== ui.name);
  const imported = await importedCompanionSubpaths(root, companions);
  return {
    packages,
    peers,
    ui,
    ...evaluateCompanionPeerFloors({
      imported,
      peers,
      packages,
      readFloor: (directory, version) => taggedManifest(root, directory, version),
      pending,
      pendingMajors,
      uiName: ui.name,
    }),
  };
}

function changedPackageVersions(root) {
  const changed = new Set();
  for (const [name, { directory, manifest }] of workspacePackages(root)) {
    const committed = execFileSync('git', ['show', `HEAD:packages/${directory}/package.json`], {
      cwd: root, encoding: 'utf8',
    });
    if (compareVersions(manifest.version, JSON.parse(committed).version) > 0) changed.add(name);
  }
  return changed;
}

/**
 * Release-preparation step, after `changeset version`: raises every companion floor that lacks an
 * imported subpath to the bumped workspace version. Returns the rewritten ranges.
 */
export async function raiseCompanionPeerFloors(root = defaultRepoRoot, released = changedPackageVersions(root)) {
  const { packages, peers, ui, errors, deferred } = await evaluate(root, released);
  if (errors.length) throw new Error(`Companion peer floors:\n- ${errors.join('\n- ')}`);
  if (!deferred.length) return [];
  const byName = new Map();
  for (const raise of deferred) {
    if (!byName.has(raise.name)) byName.set(raise.name, []);
    byName.get(raise.name).push(raise);
  }
  const { file, text } = readUiManifest(root);
  let updated = text;
  const changes = [];
  for (const [name, raises] of byName) {
    const range = peers[name];
    const next = raisedRange(range, raises, packages.get(name).manifest.version);
    const pattern = new RegExp(
      `("peerDependencies"\\s*:\\s*\\{[^}]*?${escapeRegExp(JSON.stringify(name))}\\s*:\\s*)${escapeRegExp(JSON.stringify(range))}`,
      'u',
    );
    if (!pattern.test(updated)) throw new Error(`Cannot locate the ${name} peer range in ${UI_DIRECTORY}/package.json.`);
    updated = updated.replace(pattern, `$1${JSON.stringify(next)}`);
    changes.push({ name, from: range, to: next });
  }
  if (JSON.parse(updated).version !== ui.version) throw new Error('Peer floor rewrite changed the package version.');
  writeFileSync(file, updated);
  return changes;
}

async function main(argv) {
  const write = argv.includes('--write');
  if (argv.some(argument => argument !== '--write' && argument !== '--check')) {
    throw new Error('usage: check-companion-peer-floors.mjs [--check | --write]');
  }
  if (write) {
    const changes = await raiseCompanionPeerFloors();
    for (const { name, from, to } of changes) console.log(`Raised ${name} peer floor: ${from} -> ${to}`);
    if (!changes.length) console.log('Companion peer floors already export every imported subpath.');
    return;
  }
  const { errors, deferred } = await evaluate(
    defaultRepoRoot, pendingChangesetPackages(defaultRepoRoot), pendingChangesetPackages(defaultRepoRoot, 'major'),
  );
  for (const { name, subpath, range } of deferred) {
    console.log(`Pending: ${name}${subpath.slice(1)} needs a higher floor than '${range}'; pnpm release:prepare raises it.`);
  }
  if (errors.length) throw new Error(`Companion peer floors:\n- ${errors.join('\n- ')}`);
  console.log('Companion peer floors export every imported subpath.');
}

if (isMainModule(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
