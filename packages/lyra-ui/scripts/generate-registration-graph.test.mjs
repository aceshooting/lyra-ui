#!/usr/bin/env node
// Standalone test for scripts/generate-registration-graph.mjs -- plain `node:assert`, not wired
// into the wtr suite (this generator reads source text and JSON, it does not render components).
// Run directly: `node scripts/generate-registration-graph.test.mjs`.
//
// Operates against the real repository inventory/source rather than a synthetic fixture, the same
// way scripts/design-tokens.test.mjs reads the real canonical tokens: the concrete cases this
// generator exists for (`lr-table.js` also registers `lr-empty`/`lr-pagination`/`lr-skeleton`/
// `lr-spinner`; a published integration-bridge specifier like `flag-peer.js` registers tags without
// being any single component's own alias; `lr-attachment-trigger` reaches its message keys through
// an indirect `{ triggerKey: '...' }`-shaped lookup table, not a literal `localize()` call) only
// exist in the real component tree, and both `check-component-dependencies.mjs`'s import-closure
// analysis and `generate-default-string-slices.mjs`'s reachability walk -- which this generator
// reuses rather than reimplementing -- are exercised against real source everywhere else they are
// tested.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkRegistrationGraph,
  deriveRegistrationGraph,
  generateRegistrationGraph,
  publishedSideEffectModules,
  renderRegistrationGraph,
} from './generate-registration-graph.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const inventory = JSON.parse(
  readFileSync(join(packageDir, 'scripts', 'fixtures', 'component-inventory.json'), 'utf8'),
);

/** The real `LyraMessageKey` string-literal union, read the same way this file reads any other
 *  real repository source -- so `localeKeys` is checked against the actual public type, not a
 *  hand-copied guess of its members. */
function realMessageKeys() {
  const source = readFileSync(join(packageDir, 'src', 'internal', 'localization-types.ts'), 'utf8');
  const start = source.indexOf('export type LyraMessageKey =');
  assert.ok(start >= 0, 'src/internal/localization-types.ts must declare LyraMessageKey');
  const end = source.indexOf('\nexport type', start + 1);
  assert.ok(end > start, 'could not find the end of the LyraMessageKey union');
  const block = source.slice(start, end);
  const keys = new Set([...block.matchAll(/\|\s*'([^']+)'/g)].map((match) => match[1]));
  assert.ok(keys.size > 100, 'sanity: LyraMessageKey should have far more than 100 members');
  return keys;
}

const { entries, integrations, findings } = await deriveRegistrationGraph(inventory, { packageDir });

assert.equal(findings.length, 0, 'the real component-dependency graph must have no findings for this to be trustworthy');

// `entries` stays exactly what a reader of the first shape expects: every row carries a `tag`.
// Integration bridges live in their own array, so no tag-less row is ever mixed in.
const perTagEntries = entries;
assert.equal(
  entries.every((entry) => typeof entry.tag === 'string'),
  true,
  'every entries row carries a tag, as it always has',
);
const bridgeEntries = integrations;
const allRows = [...entries, ...integrations];

assert.equal(perTagEntries.length, inventory.components.length, 'one per-tag entry per inventory component');
assert.deepEqual(
  perTagEntries.map((entry) => entry.tag),
  [...perTagEntries.map((entry) => entry.tag)].sort(),
  'per-tag entries must be sorted by tag',
);

// The concrete case this artifact exists for: importing lr-table's stable entry
// registers lr-table immediately and lazily registers its conditional children (empty, spinner,
// number-input, pagination, skeleton) through defineLazyChildren on first use.
const table = entries.find((entry) => entry.tag === 'lr-table');
assert.ok(table, 'lr-table must have a registration-graph entry');
assert.equal(table.entry, './components/lr-table.js');
assert.equal(table.registrationModule, 'src/components/lr-table.ts');
assert.equal(table.distModule, table.entry, 'the stable tag-shaped route is canonical after nested registration retirement');
assert.deepEqual(table.registers, ['lr-empty', 'lr-number-input', 'lr-pagination', 'lr-skeleton', 'lr-spinner', 'lr-table']);
// The conditional states, numeric editor, pager and skeleton rows load on first use.
assert.deepEqual(table.lazyRegisters, ['lr-empty', 'lr-number-input', 'lr-pagination', 'lr-skeleton', 'lr-spinner']);

const input = entries.find((entry) => entry.tag === 'lr-input');
for (const key of ['inputLabel', 'clear', 'matchMismatch']) {
  assert.ok(input.localeKeys.includes(key), `lr-input: localeKeys must include the inherited ${key}`);
}

assert.ok(entries.find(candidate => candidate.tag === 'lr-date-input')?.lazyRegisters.includes('lr-date-picker'));
for (const tag of ['lr-date-input', 'lr-date-picker']) {
  const entry = entries.find(candidate => candidate.tag === tag);
  assert.ok(entry?.lazyRegisters.includes('lr-time-input'), `${tag}: clock fields load only for a timed range`);
}
// Every entry registers at least its own tag (per-tag entries only -- a bridge entry has no own
// tag to require).
for (const entry of perTagEntries) {
  assert.ok(entry.registers.includes(entry.tag), `${entry.tag}: registers must include its own tag`);
}
for (const entry of entries) {
  const label = entry.tag ?? entry.entry;
  assert.deepEqual(
    entry.registers,
    [...entry.registers].sort(),
    `${label}: registers must be sorted`,
  );
  assert.deepEqual(entry.registers, [...new Set(entry.registers)], `${label}: registers must not repeat a tag`);
  assert.ok(Array.isArray(entry.lazyRegisters), `${label}: lazyRegisters must be an array`);
  assert.ok(entry.lazyRegisters.every((tag) => entry.registers.includes(tag)), `${label}: lazyRegisters must be a subset of registers`);
  if (entry.tag) assert.ok(!entry.lazyRegisters.includes(entry.tag), `${label}: an entry defines its own tag at import time`);
  assert.ok(Array.isArray(entry.localeKeys), `${label}: localeKeys must be an array`);
  assert.deepEqual(
    entry.localeKeys,
    [...entry.localeKeys].sort(),
    `${label}: localeKeys must be sorted`,
  );
  assert.deepEqual(entry.localeKeys, [...new Set(entry.localeKeys)], `${label}: localeKeys must not repeat a key`);
}

// Importing the item does not define the menu it renders for a submenu; the row says so.
const menuItem = entries.find((entry) => entry.tag === 'lr-menu-item');
assert.deepEqual([menuItem.registers, menuItem.unregistered], [['lr-menu-item'], ['lr-menu']]);
assert.deepEqual(table.unregistered, undefined, 'the field is present only when it names a tag');

// A component with no composed children registers exactly itself -- not the whole family.
const badge = entries.find((entry) => entry.tag === 'lr-badge');
assert.ok(badge, 'lr-badge must have a registration-graph entry');
assert.deepEqual(badge.registers, ['lr-badge']);
// Spot check 1: lr-badge never calls this.localize() at all, so its reachable set is empty --
// proving `localeKeys` is not just "everything the class file happens to import".
assert.deepEqual(badge.localeKeys, []);

// Spot check 2: lr-attachment-trigger reaches most of its own message keys through an indirect
// `ATTACHMENT_KIND_META = { files: { triggerKey: 'attachmentTriggerFiles', menuKey:
// 'attachmentMenuFiles' }, ... }` lookup table -- `this.localize(meta.triggerKey)`, never a
// literal `this.localize('attachmentTriggerFiles')` call site. A localize()-only literal scan
// would miss every one of these; generate-default-string-slices.mjs's dynamic-key fallback
// (hasDynamicLocalizeKey() + the broad literal walk in reachableCatalogKeys()) resolves them
// because the object literal holding them sits in the same reachable graph as the non-literal
// call, and this generator reuses that walk rather than a second one.
const attachmentTrigger = entries.find((entry) => entry.tag === 'lr-attachment-trigger');
assert.ok(attachmentTrigger, 'lr-attachment-trigger must have a registration-graph entry');
for (const key of [
  'attachmentAdd',
  'attachmentMenuAudio',
  'attachmentMenuCamera',
  'attachmentMenuFiles',
  'attachmentMenuImage',
  'attachmentTriggerAudio',
  'attachmentTriggerCamera',
  'attachmentTriggerFiles',
  'attachmentTriggerImage',
]) {
  assert.ok(
    attachmentTrigger.localeKeys.includes(key),
    `lr-attachment-trigger.localeKeys must include ${key} (reached only via its triggerKey/menuKey lookup table)`,
  );
}
// Negative control: a key that belongs to an unrelated family must not leak in.
assert.ok(!attachmentTrigger.localeKeys.includes('archiveViewerEmpty'));

// Every localeKeys member is a real, currently-declared LyraMessageKey -- never a stale key, a
// typo, or an incidental literal that happens to collide with something else.
const messageKeys = realMessageKeys();
for (const entry of allRows) {
  const label = entry.tag ?? entry.entry;
  for (const key of entry.localeKeys) {
    assert.ok(messageKeys.has(key), `${label}: localeKeys contains ${key}, which is not a LyraMessageKey member`);
  }
}

// Every published module with side effects below a component directory has a row, or a consumer
// would have to walk dist to learn what importing it registers. The expected list comes from the
// package map alone: every exported components/ module that `sideEffects` names.
const packageJson = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const sideEffectPatterns = packageJson.sideEffects
  .filter((path) => path.startsWith('./dist/components/'))
  .map((path) => new RegExp(`^${path.replace(/[.]/gu, '\\.').replaceAll('*', '[^/]*')}$`, 'u'));
const publishedRegistrations = Object.entries(packageJson.exports)
  // A family entry such as `./components/forms` only re-exports entries that have their own row.
  .filter(([specifier, target]) => specifier.endsWith('.js') && sideEffectPatterns.some((pattern) => pattern.test(typeof target === 'string' ? target : target?.default ?? '')))
  .map(([specifier]) => specifier);
assert.ok(publishedRegistrations.includes('./components/lr-agent-workspace-core.js'), 'sanity: the variant entry is published');
assert.deepEqual(
  allRows.map((entry) => entry.entry).sort(),
  publishedRegistrations.sort(),
  'every published registration module has a row, and nothing else has',
);
const workspaceCore = integrations.find((entry) => entry.entry === './components/lr-agent-workspace-core.js');
assert.ok(workspaceCore.registers.includes('lr-agent-workspace') && !workspaceCore.lazyRegisters.includes('lr-agent-workspace'));
// Under Node an entry can resolve to a server variant. It has to keep what the row promises.
const serverVariants = Object.entries(packageJson.exports).filter(([, target]) => typeof target?.node === 'string');
assert.ok(serverVariants.length > 0, 'sanity: server variants are published');
for (const [specifier, { node }] of serverVariants) {
  const variant = readFileSync(join(packageDir, node.replace('./dist/', 'src/').replace(/\.js$/u, '.ts')), 'utf8');
  const family = !specifier.endsWith('.js');
  assert.ok(family || allRows.some((entry) => entry.entry === specifier), `${specifier}: the server variant has no row`);
  const browserEntry = `${specifier.slice(1)}${family ? '/index.js' : ''}`;
  assert.match(variant, new RegExp(`^export \\* from '\\.\\.${browserEntry.replaceAll('.', '\\.')}';$`, 'mu'), `${node} registers what ${specifier} registers`);
}
assert.deepEqual(
  bridgeEntries.map((entry) => entry.registrationModule).sort(),
  publishedSideEffectModules(packageJson, new Map(inventory.components.map((component) => [component.registrationModule, component.tag]))),
  'no published module with side effects is missing',
);
assert.ok(bridgeEntries.length >= 30, `sanity: only ${bridgeEntries.length} integration entries`);
assert.deepEqual(
  bridgeEntries.map((entry) => entry.entry),
  [...bridgeEntries.map((entry) => entry.entry)].sort(),
  'bridge entries must be sorted by entry (they have no tag to sort by)',
);

const flagPeer = integrations.find((entry) => entry.entry === './components/media/flag/flag-peer.js');
assert.ok(flagPeer, 'flag-peer.js must have a registration-graph entry');
assert.equal(flagPeer.registrationModule, 'src/components/media/flag/flag-peer.ts');
assert.equal(flagPeer.distModule, flagPeer.entry);
assert.equal('tag' in flagPeer, false, 'an integration-bridge entry has no single owning tag');
// flag-peer.ts imports lr-flag.js -- it never calls defineElement() itself, but transitively
// registers lr-flag.
assert.deepEqual(flagPeer.registers, ['lr-flag']);
assert.deepEqual(flagPeer.lazyRegisters, []);

const archiveViewerRegister = integrations.find(
  (entry) => entry.entry === './components/viewers/archive-viewer/archive-viewer-register.js',
);
assert.ok(archiveViewerRegister, 'archive-viewer-register.js must have a registration-graph entry');
assert.equal(archiveViewerRegister.registrationModule, 'src/components/viewers/archive-viewer/archive-viewer-register.ts');
// archive-viewer-register.ts only ever reaches lr-archive-viewer through a lazy `import()`
// (triggered once a matching zip file appears), which itself eagerly imports virtual-list.js.
assert.deepEqual(archiveViewerRegister.registers, ['lr-archive-viewer', 'lr-virtual-list']);
assert.deepEqual(archiveViewerRegister.lazyRegisters, ['lr-archive-viewer', 'lr-virtual-list']);

const ebookViewerRegister = integrations.find(
  (entry) => entry.entry === './components/viewers/ebook-viewer/ebook-viewer-register.js',
);
assert.ok(ebookViewerRegister, 'ebook-viewer-register.js must have a registration-graph entry');
assert.equal(ebookViewerRegister.registrationModule, 'src/components/viewers/ebook-viewer/ebook-viewer-register.ts');
assert.deepEqual(ebookViewerRegister.registers, ['lr-ebook-viewer']);

// Every entry's distModule/entry must be a real, currently-published package.json#exports key --
// a consumer resolving either field against the tarball must never dead-end.
assert.equal(packageJson.exports['./components/data/table/table.js'], undefined);
for (const entry of allRows) {
  const label = entry.tag ?? entry.entry;
  assert.ok(packageJson.exports[entry.entry], `${label}: entry ${entry.entry} is not a published package.json#exports key`);
  assert.ok(packageJson.exports[entry.distModule], `${label}: distModule ${entry.distModule} is not a published package.json#exports key`);
}

// Rendering is deterministic and JSON-parseable, with a single trailing newline like the other
// generated root artifacts (custom-elements.json, design-tokens.json).
const rendered = renderRegistrationGraph(entries, integrations);
assert.equal(rendered, renderRegistrationGraph(entries, integrations), 'rendering must be deterministic');
assert.equal(rendered.endsWith('\n'), true);
assert.equal(rendered.indexOf('\n'), rendered.length - 1, 'the artifact is single-line, like custom-elements.json');
const parsed = JSON.parse(rendered);
// The additions (integrations, distModule, localeKeys) are all additive, so the schema version a
// reader already checks is unchanged.
assert.equal(parsed.schemaVersion, 1);
assert.deepEqual(parsed.entries, entries);
assert.deepEqual(parsed.integrations, integrations);

// generateRegistrationGraph()/checkRegistrationGraph() round-trip against a real filesystem: no
// artifact yet -> stale; write it -> fresh; re-run generation -> byte-identical (idempotent).
// The round trip uses lr-badge plus the bridge-registered tags, so each derivation takes seconds.
const roundTripTags = new Set(['lr-badge', ...[flagPeer, archiveViewerRegister, ebookViewerRegister].flatMap((integration) => integration.registers)]);
const roundTripInventory = {
  ...inventory,
  components: inventory.components.filter((component) => roundTripTags.has(component.tag)),
};
assert.ok(roundTripInventory.components.length >= 2, 'the round-trip inventory keeps lr-badge and the bridge tags');
const roundTrip = await deriveRegistrationGraph(roundTripInventory, { packageDir });
assert.deepEqual(roundTrip.findings, []);
assert.deepEqual(
  roundTrip.entries,
  entries.filter((entry) => roundTripTags.has(entry.tag)),
  'a reduced inventory derives exactly the complete graph rows for its tags',
);
const roundTripRendered = renderRegistrationGraph(roundTrip.entries, roundTrip.integrations);
// Regenerating the graph from scratch (a fresh reachability walk, not a cached value) must be
// byte-identical to the first derivation -- the whole point of this being a generated artifact
// with a CI freshness gate rather than a hand-maintained one.
const roundTripRederived = await deriveRegistrationGraph(roundTripInventory, { packageDir });
assert.equal(
  renderRegistrationGraph(roundTripRederived.entries, roundTripRederived.integrations),
  roundTripRendered,
  'a second derivation must be byte-identical',
);
const fixtureRoot = mkdtempSync(join(tmpdir(), 'lyra-registration-graph-'));
try {
  const src = join(fixtureRoot, 'src');
  const scriptsFixtures = join(fixtureRoot, 'scripts', 'fixtures');
  mkdirSync(scriptsFixtures, { recursive: true });
  symlinkSync(join(packageDir, 'src'), src, 'dir');
  writeFileSync(join(scriptsFixtures, 'component-inventory.json'), JSON.stringify(roundTripInventory));
  writeFileSync(join(fixtureRoot, 'package.json'), readFileSync(join(packageDir, 'package.json'), 'utf8'));

  const before = await checkRegistrationGraph(fixtureRoot);
  assert.equal(before.stale, true, 'no artifact on disk yet must report stale');
  assert.equal(existsSync(before.path), false);

  const generated = await generateRegistrationGraph(fixtureRoot);
  assert.deepEqual(generated.entries, roundTrip.entries);
  assert.deepEqual(generated.integrations, roundTrip.integrations);

  const after = await checkRegistrationGraph(fixtureRoot);
  assert.equal(after.stale, false, 'freshly generated artifact must report fresh');
  assert.equal(readFileSync(before.path, 'utf8'), roundTripRendered);

  await generateRegistrationGraph(fixtureRoot);
  assert.equal(readFileSync(before.path, 'utf8'), roundTripRendered, 'regeneration must be idempotent');

  const missingCanonicalPackage = structuredClone(packageJson);
  delete missingCanonicalPackage.exports[badge.entry];
  writeFileSync(join(fixtureRoot, 'package.json'), JSON.stringify(missingCanonicalPackage));
  await assert.rejects(
    deriveRegistrationGraph(roundTripInventory, { packageDir: fixtureRoot }),
    /lr-badge\.js: not a published package\.json#exports entry/,
    'a missing canonical registration must still fail closed',
  );
} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}

console.log(
  `registration graph generation tests passed (${entries.length} entries, ${integrations.length} integrations).`,
);
