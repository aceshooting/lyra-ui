// Every entry of the pending migration profile must be announced: the ledger tells the codemod what
// changed, but people read the changelog. The profile whose `toMajor` is above the package version is
// the pending one; for each of its entries, one bullet or paragraph of a pending `@aceshooting/lyra-ui`
// changeset has to name both the tag and the changed member. Deprecated type exports (`moduleReviews`)
// keep compiling and are left out. Without a pending profile there is nothing to announce.
// Run: node scripts/check-ledger-changesets.mjs

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = '@aceshooting/lyra-ui';

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const camel = (name) => name.replace(/-([a-z0-9])/g, (_, letter) => letter.toUpperCase());

/** Ledger list -> the spellings of an entry's member, any of which announces it. */
const MEMBER_NAMES = {
  retiredEvents: (entry) => [entry.event],
  detailChanges: (entry) => [entry.event],
  detailFields: (entry) => [entry.field],
  defaults: (entry) => [entry.attribute],
  propertyChanges: (entry) => [entry.property, entry.attribute],
  renames: (entry) => [entry.from],
  reviews: (entry) => [entry.name],
  slotContent: (entry) => [entry.slot],
  // A closed subpath is announced by its module name.
  globals: (entry) => [entry.kind === 'module' ? path.posix.basename(entry.from, '.js') : entry.from],
};

function mentions(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(text);
}

/** The bullets and paragraphs of one changeset, or none when it does not release lyra-ui. */
export function changesetUnits(source) {
  const [, frontmatter, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replaceAll('\r\n', '\n')) ?? [];
  if (!frontmatter || !new RegExp(`^["']?${PACKAGE}["']?:`, 'm').test(frontmatter)) return [];
  return body.split(/\n(?=\s*[-*] )|\n\s*\n/).filter((unit) => unit.trim());
}

/** Messages for entries of the pending profile that no changeset unit names. */
export function unannouncedLedgerEntries({ ledger, version, changesets }) {
  const major = Number(version.split('.')[0]);
  const profile = ledger.profiles.find((candidate) => candidate.toMajor > major);
  if (!profile) return [];
  const units = changesets.flatMap(changesetUnits);
  const findings = new Set();
  for (const [list, memberNames] of Object.entries(MEMBER_NAMES)) {
    for (const entry of profile[list] ?? []) {
      const names = memberNames(entry).filter(Boolean);
      const spellings = [...new Set(names.flatMap((name) => [name, kebab(name), camel(name)]))];
      const announced = units.some((unit) =>
        (!entry.tag || mentions(unit, entry.tag)) && spellings.some((name) => mentions(unit, name)));
      if (!announced) findings.add(`${profile.origin} ${list}: ${[entry.tag, entry.from ?? names[0] ?? '(default slot)'].filter(Boolean).join(' ')}`);
    }
  }
  return [...findings];
}

function run() {
  const readJson = (file) => JSON.parse(readFileSync(path.join(packageDir, file), 'utf8'));
  const changesetDir = path.resolve(packageDir, '..', '..', '.changeset');
  const findings = unannouncedLedgerEntries({
    ledger: readJson('scripts/fixtures/lyra-renames.json'),
    version: readJson('package.json').version,
    changesets: readdirSync(changesetDir)
      .filter((file) => file.endsWith('.md') && file !== 'README.md')
      .map((file) => readFileSync(path.join(changesetDir, file), 'utf8')),
  });
  if (findings.length === 0) {
    console.log('Every pending migration ledger entry is named in a changeset.');
    return 0;
  }
  console.error(`${findings.length} pending migration ledger entries are named in no ${PACKAGE} changeset (tag and member in one bullet):`);
  for (const finding of findings) console.error(`- ${finding}`);
  return 1;
}

if (isMainModule(import.meta.url)) process.exitCode = run();
