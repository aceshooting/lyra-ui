/**
 * Upgrade the Rust packages of every tracked Cargo.toml: raise each direct dependency to the newest stable
 * release that supports the crate's `rust-version`, then refresh its Cargo.lock. Called by upgrade.sh.
 * `--check-tools` only verifies that cargo is available, before anything is changed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { trackedFiles } from './lib/tracked-files.mjs';

const INDEX = 'https://index.crates.io';
const DEPENDENCY_SECTION = /^(?:workspace\.|target\..+\.)?(?:dev-|build-)?dependencies$/u;
const DEPENDENCY_TABLE = /^(?:workspace\.|target\..+\.)?(?:dev-|build-)?dependencies\../u;
const numbers = (version) => version.split('.').map(Number);

function compare(a, b) {
  const [left, right] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if ((left[i] ?? 0) !== (right[i] ?? 0)) return (left[i] ?? 0) - (right[i] ?? 0);
  return 0;
}

/** The sparse index path of a crate: `1/a`, `2/ab`, `3/a/abc` or `ab/cd/abcd…`. */
export function indexPath(name) {
  const crate = name.toLowerCase();
  if (crate.length < 3) return `${crate.length}/${crate}`;
  return crate.length === 3 ? `3/${crate[0]}/${crate}` : `${crate.slice(0, 2)}/${crate.slice(2, 4)}/${crate}`;
}

/** The newest stable, not withdrawn release that supports `rustVersion`, or `undefined`. */
export function newestRelease(releases, rustVersion) {
  return releases
    .filter(({ vers, yanked, rust_version: needs }) => !yanked && /^\d+\.\d+\.\d+(?:\+.*)?$/u.test(vers) && !(needs && rustVersion && compare(needs, rustVersion) > 0))
    .map(({ vers }) => vers.split('+')[0])
    .sort(compare)
    .at(-1);
}

/** `requirement` raised to admit `latest`, as precise as it was written; unchanged when it already does. */
export function raiseRequirement(requirement, latest) {
  const [wanted, newest] = [numbers(requirement), numbers(latest)];
  // Cargo reads "1.2" as ^1.2: the first number that is not zero has to stay the same.
  const significant = wanted.findIndex((part) => part !== 0);
  const fixed = significant === -1 ? wanted.length : significant + 1;
  if (compare(latest, requirement) <= 0 || wanted.slice(0, fixed).every((part, i) => part === newest[i])) return requirement;
  const precision = Math.max(wanted.length, newest.findIndex((part) => part !== 0) + 1);
  return newest.slice(0, precision).join('.');
}

/** The registry dependencies of a Cargo.toml, with the place of each requirement in the source. */
export function dependencies(source) {
  const found = [];
  let offset = 0;
  let inside = false;
  for (const line of source.split('\n')) {
    const header = /^\s*\[+([^\]]+)\]+/u.exec(line)?.[1].trim();
    if (header !== undefined) {
      if (DEPENDENCY_TABLE.test(header)) throw new Error(`Write [${header}] as one line in its dependencies section, so it can be upgraded.`);
      inside = DEPENDENCY_SECTION.test(header);
    } else if (inside) {
      const entry = /^\s*([\w-]+)\s*=\s*(?:"|\{(?:.*[{,\s])?version\s*=\s*")([^"]+)"/u.exec(line);
      if (entry) {
        const start = offset + entry[0].length - 1 - entry[2].length;
        found.push({ name: /\bpackage\s*=\s*"([^"]+)"/u.exec(line)?.[1] ?? entry[1], requirement: entry[2], start });
      } else if (/^\s*[\w-]+\s*=/u.test(line) && !/\b(?:path|git|workspace)\s*=/u.test(line)) {
        throw new Error(`Cannot read the dependency: ${line.trim()}`);
      }
    }
    offset += line.length + 1;
  }
  return found;
}

/** Raise the requirements of one Cargo.toml. A requirement with an operator is a deliberate pin and stays. */
export async function upgradeManifest(source, releasesOf) {
  const rustVersion = /^rust-version\s*=\s*"([\d.]+)"/mu.exec(source)?.[1];
  const changes = [];
  let result = source;
  // From the end, so that the earlier places stay valid.
  for (const { name, requirement, start } of dependencies(source).reverse()) {
    if (!/^\d+(?:\.\d+){0,2}$/u.test(requirement)) continue;
    const latest = newestRelease(await releasesOf(name), rustVersion);
    const next = latest ? raiseRequirement(requirement, latest) : requirement;
    if (next === requirement) continue;
    result = result.slice(0, start) + next + result.slice(start + requirement.length);
    changes.unshift(`${name} ${requirement} -> ${next}`);
  }
  return { source: result, changes };
}

async function releasesFromIndex(name) {
  const response = await fetch(`${INDEX}/${indexPath(name)}`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`crates.io answered ${response.status} for ${name}`);
  return (await response.text()).split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

async function main(args) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const manifests = trackedFiles(root, ['Cargo.toml', '**/Cargo.toml']);
  if (!manifests.length) return;
  try {
    execFileSync('cargo', ['--version'], { stdio: 'ignore' });
  } catch {
    throw new Error('cargo is required to upgrade the Rust packages. Install Rust (https://rustup.rs) and run this again.');
  }
  if (args.includes('--check-tools')) return;
  for (const manifest of manifests) {
    const file = path.join(root, manifest);
    const before = readFileSync(file, 'utf8');
    const { source, changes } = await upgradeManifest(before, releasesFromIndex);
    if (source !== before) writeFileSync(file, source);
    console.log(`${manifest}: ${changes.join(', ') || 'every requirement admits the newest release'}`);
    // A member of a workspace has no lock file of its own; its workspace root is updated instead.
    if (existsSync(path.join(path.dirname(file), 'Cargo.lock'))) {
      execFileSync('cargo', ['update', '--manifest-path', file], { stdio: 'inherit' });
    }
  }
}

if (isMainModule(import.meta.url)) await main(process.argv.slice(2));
