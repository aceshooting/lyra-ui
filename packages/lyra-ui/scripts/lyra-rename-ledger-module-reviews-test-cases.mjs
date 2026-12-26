import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLyraRenameReference } from './build-llms.mjs';
import {
  emptyRenameLedger,
  projectRenameLedger,
  validateRenameLedger,
  validateRenameLedgerShape,
} from './lyra-rename-ledger.mjs';
import {
  buildMigrationContract,
  createMigrationRuntimeInventory,
  migrateText,
  parseArgs,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  describeWarnings,
  inventory,
  moduleMigrationFixture,
  sharedTokens,
} from './lyra-rename-ledger-test-fixtures.mjs';

test('module reviews derive canonical guidance, cover both cohorts, and retain the whole v23 compatibility window', () => {
  const records = moduleMigrationFixture().records;
  const currentExportDeprecations = readExportDeprecations();
  const checked = readRenameLedger();
  const publishedRecords = Object.values(checkedCompatibilityContext.records).filter(entry => entry.key.scope === 'export').map(entry => entry.policy);
  assert.equal(checked.profiles[0].moduleReviews.length, publishedRecords.filter((record) => record.removalNotBefore === '23.0.0').length);
  assert.equal(checked.profiles[1].moduleReviews.length, records.filter((record) => record.removalNotBefore === '24.0.0').length);
  assert.deepEqual(validateRenameLedger(checked, { inventory: checkedInventory, exportDeprecations: currentExportDeprecations, compatibilityContext: checkedCompatibilityContext, requireCoverage: true, sharedTokens }), []);
  const projection = projectRenameLedger(checked, checkedInventory, { exportDeprecations: currentExportDeprecations, compatibilityContext: checkedCompatibilityContext });
  const canonicalRecords = [...publishedRecords, ...currentExportDeprecations];
  for (const profile of projection.profiles) {
    for (const entry of profile.moduleReviews) {
      const record = canonicalRecords.find((candidate) => candidate.kind === entry.kind && candidate.module === entry.module && candidate.name === entry.name);
      assert.equal(entry.replacement, record.replacement.usage);
      assert.equal(entry.since, record.since);
      assert.equal(entry.removalNotBefore, `${profile.aliasRemovalMajor}.0.0`);
    }
  }
  const missing = structuredClone(checked);
  missing.profiles[1].moduleReviews = missing.profiles[1].moduleReviews.filter((entry) => entry.name !== 'setLyraTheme');
  assertFinding(validateRenameLedger(missing, { inventory: checkedInventory, exportDeprecations: records, requireCoverage: true }), /setLyraTheme.*has no moduleReviews entry/);
  const staleRecords = records.filter((record) => record.name !== 'setLyraTheme');
  assertFinding(validateRenameLedger(checked, { inventory: checkedInventory, exportDeprecations: staleRecords }), /setLyraTheme.*no canonical exportDeprecations record/);
  const wrongWindow = structuredClone(records);
  wrongWindow.find((record) => record.name === 'setLyraTheme').removalNotBefore = '23.0.0';
  assertFinding(validateRenameLedger(checked, { inventory: checkedInventory, exportDeprecations: wrongWindow }), /setLyraTheme.*removalNotBefore to 24.0.0/);
  const duplicate = structuredClone(checked);
  duplicate.profiles[1].moduleReviews.push(duplicate.profiles[1].moduleReviews[0]);
  assertFinding(validateRenameLedgerShape(duplicate), /duplicate entry/);
});

test('retired rename and property checks use the exact source component pinned to each member', () => {
  const authored = readRenameLedger();
  const retired = (tag, kind, name) => checkedCompatibilityContext.records[JSON.stringify(['member', tag, kind, name])];
  const renameEntry = authored.profiles.flatMap(profile => profile.renames).find(entry => retired(entry.tag, entry.kind, entry.from)?.state === 'retired');
  const propertyEntry = authored.profiles.flatMap(profile => profile.propertyChanges ?? []).find(entry => retired(entry.tag, 'property', entry.property)?.state === 'retired');
  assert.ok(renameEntry, 'The historical ledger has no retired rename witness');
  assert.ok(propertyEntry, 'The historical ledger has no retired property witness');
  for (const [tag, kind, name] of [[renameEntry.tag, renameEntry.kind, renameEntry.from], [propertyEntry.tag, 'property', propertyEntry.property]]) {
    const record = retired(tag, kind, name);
    assert.ok(record?.sourceComponent, `Missing exact retirement-source component for ${tag}.${name}`);
    assert.ok(Object.values(record.sourceComponent.surface ?? {}).some(entries => Array.isArray(entries) && entries.some(entry => entry.name === name)), `Pinned source component lacks ${tag}.${name}`);
  }
  const contextWithStaleFallback = structuredClone(checkedCompatibilityContext);
  for (const entry of [renameEntry, propertyEntry]) {
    const component = contextWithStaleFallback.sourceComponents[entry.tag];
    if (!component) continue;
    // structuredClone preserves shared capture object identities. Replace the fallback with an
    // independent copy so this simulates stale latest-by-tag state without mutating the exact
    // per-retirement component snapshot.
    contextWithStaleFallback.sourceComponents[entry.tag] = structuredClone(component);
    const staleComponent = contextWithStaleFallback.sourceComponents[entry.tag];
    const name = entry.property ?? entry.from;
    for (const [key, members] of Object.entries(staleComponent.surface ?? {})) {
      if (Array.isArray(members)) staleComponent.surface[key] = members.filter(member => member.name !== name);
    }
  }
  assert.deepEqual(validateRenameLedger(authored, {
    inventory: checkedInventory,
    exportDeprecations: readExportDeprecations(),
    compatibilityContext: contextWithStaleFallback,
    sharedTokens,
  }), []);
});

test('module-only profiles remain active and the packaged contract withholds unreleased records for known installed versions', () => {
  const { records, renameLedger } = moduleMigrationFixture();
  const unreleased = records.map((record) => ({ ...record, since: 'unreleased' }));
  const runtime = createMigrationRuntimeInventory(inventory, { renameLedger, exportDeprecations: unreleased });
  assert.equal(buildMigrationContract(runtime).renameProfiles.get('lyra-v22').isEmpty, false);
  const known = buildMigrationContract(runtime, { lyraVersion: '23.0.0' }).renameProfiles.get('lyra-v22');
  assert.equal(known.isEmpty, true);
  assert.equal(known.skipped.length, records.length);
  const releasedRecords = records.map((record) => ({ ...record, since: '22.0.0' }));
  const releasedRuntime = createMigrationRuntimeInventory(inventory, { renameLedger, exportDeprecations: releasedRecords });
  const beforeRelease = buildMigrationContract(releasedRuntime, { lyraVersion: '21.2.0' }).renameProfiles.get('lyra-v22');
  assert.equal(beforeRelease.isEmpty, true);
  assert.equal(beforeRelease.skipped.length, records.length);
  for (const lyraVersion of ['22.0.0', '23.0.0', '23.9.0', '24.0.0']) {
    const released = buildMigrationContract(releasedRuntime, { lyraVersion }).renameProfiles.get('lyra-v22');
    assert.equal(released.data.moduleReviews.length, records.length, lyraVersion);
    assert.equal(released.skipped.length, 0, lyraVersion);
    assert.ok(released.data.moduleReviews.every((record) => record.removalNotBefore === '24.0.0'), lyraVersion);
  }
  const malformed = structuredClone(runtime);
  delete malformed.lyraRenames.profiles[1].moduleReviews;
  assert.throws(() => buildMigrationContract(malformed), /moduleReviews must be an array/);
  const unknownKind = structuredClone(runtime);
  unknownKind.lyraRenames.profiles[1].moduleReviews[0].kind = 'subpath';
  assert.throws(() => buildMigrationContract(unknownKind), /unsupported module review kind/);
  assert.equal(parseArgs(['--origin=lyra-v22', '--check', 'src']).origin, 'lyra-v22');
});

test('installed versions distinguish original, later-minor, and unreleased module notices', () => {
  const fixture = moduleMigrationFixture();
  const identity = ({ kind, module, name }) => [kind, module ?? '', name].join('\0');
  const notices = ['22.0.0', '22.1.0', 'unreleased'];
  const records = fixture.records.slice(0, notices.length).map((record, index) => ({ ...record, since: notices[index] }));
  assert.equal(records.length, notices.length);
  const keys = new Set(records.map(identity));
  const renameLedger = emptyRenameLedger();
  renameLedger.profiles[1].moduleReviews = fixture.renameLedger.profiles[1].moduleReviews.filter((entry) => keys.has(identity(entry)));
  const runtime = createMigrationRuntimeInventory(inventory, { renameLedger, exportDeprecations: records });
  for (const [lyraVersion, visibleCount] of [['21.2.0', 0], ['22.0.0', 1], ['22.1.0', 2], ['23.0.0', 2], ['24.0.0', 2]]) {
    const profile = buildMigrationContract(runtime, { lyraVersion }).renameProfiles.get('lyra-v22');
    assert.deepEqual(profile.data.moduleReviews.map(identity).sort(), records.slice(0, visibleCount).map(identity).sort(), lyraVersion);
    assert.equal(profile.skipped.length, records.length - visibleCount, lyraVersion);
  }
  const unknownVersion = buildMigrationContract(runtime).renameProfiles.get('lyra-v22');
  assert.deepEqual(unknownVersion.data.moduleReviews.map(identity).sort(), records.map(identity).sort());
  assert.equal(unknownVersion.skipped.length, 0);
});

test('root class and duplicate registration reviews preserve canonical class and tag imports', () => {
  const { records, renameLedger } = moduleMigrationFixture();
  const runContract = buildMigrationContract(inventory, { renameLedger, exportDeprecations: records });
  const source = [
    "import { LyraButton as Button, type LyraButtonEventMap } from '@aceshooting/lyra-ui';",
    "export { LyraButton } from '@aceshooting/lyra-ui';",
    "import '@aceshooting/lyra-ui/components/forms/button/button.js';",
    "import { LyraButton } from '@aceshooting/lyra-ui/components/forms/button/button.class.js';",
    "import '@aceshooting/lyra-ui/components/lr-button.js';",
    "import { LyraButton } from './application-elements.js';",
  ].join('\n');
  const result = migrateText(source, runContract, { file: 'imports.ts', origin: 'lyra-v22' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(describeWarnings(result.warnings).map((entry) => entry.replace(/^\d+:\d+ /, '')), [
    'DEPRECATED_MODULE_REVIEW LyraButton',
    'DEPRECATED_MODULE_REVIEW LyraButton',
    'DEPRECATED_MODULE_REVIEW ./components/forms/button/button.js',
  ]);
  assert.match(result.warnings[0].target, /button\.class\.js/);
  assert.match(result.warnings[2].target, /components\/lr-button\.js/);
  const record = records.find((entry) => entry.kind === 'class' && entry.name === 'LyraButton');
  assert.equal(record.since, '22.0.0');
  assert.equal(record.removalNotBefore, '24.0.0');
});

test('theme module imports, aliases, type re-exports and namespaces are reported without changing semantic calls', () => {
  const { records, renameLedger } = moduleMigrationFixture();
  const runContract = buildMigrationContract(inventory, { renameLedger, exportDeprecations: records });
  const source = [
    "import { setLyraTheme as legacy, type LyraThemeMode } from '@aceshooting/lyra-ui/theme.js';",
    "export type { LyraTheme } from '@aceshooting/lyra-ui/theme.js';",
    "import * as theme from '@aceshooting/lyra-ui/theme.js';",
    "const module = await import('@aceshooting/lyra-ui/theme.js');",
    "const legacyModule = require('@aceshooting/lyra-ui/theme.js');",
    "import '@aceshooting/lyra-ui/theme/presets.js';",
    "import '@aceshooting/lyra-ui/ssr-loader.js';",
    "legacy({ mode: 'auto', surface: '#fff', tokens: { '--lr-color-brand-fill-loud': 'red' } });",
  ].join('\n');
  const result = migrateText(source, runContract, { file: 'theme.ts', origin: 'lyra-v22' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(describeWarnings(result.warnings).map((entry) => entry.replace(/^\d+:\d+ /, '')), [
    'DEPRECATED_MODULE_REVIEW setLyraTheme',
    'DEPRECATED_MODULE_REVIEW LyraThemeMode',
    'DEPRECATED_MODULE_REVIEW LyraTheme',
    'MODULE_NAMESPACE_REVIEW @aceshooting/lyra-ui/theme.js',
    'MODULE_NAMESPACE_REVIEW @aceshooting/lyra-ui/theme.js',
    'MODULE_NAMESPACE_REVIEW @aceshooting/lyra-ui/theme.js',
    'DEPRECATED_MODULE_REVIEW ./theme/presets.js',
    'DEPRECATED_MODULE_REVIEW ./ssr-loader.js',
  ]);
  assert.ok(result.warnings.every((entry) => entry.action === 'manual-review' && entry.origin === 'lyra-v22'));
  assert.match(result.warnings[0].message, /24\.0\.0/);
  assert.deepEqual(migrateText(result.content, runContract, { file: 'theme.ts', origin: 'lyra-v22' }).warnings, result.warnings);
  const unrelated = [
    "import { setLyraTheme } from './application-theme.js';",
    "import { setLyraStyle } from '@aceshooting/lyra-ui/theme.js';",
    "const description = 'setLyraTheme lr-theme-change data-lr-theme-preset';",
    '// import { setLyraTheme } from "@aceshooting/lyra-ui/theme.js";',
    'const documentation = `import { setLyraTheme } from "@aceshooting/lyra-ui/theme.js";`;',
  ].join('\n');
  assert.deepEqual(migrateText(unrelated, runContract, { file: 'other.ts', origin: 'lyra-v22' }).warnings, []);
});

test('stylesheet imports, window events and root attributes produce located, acknowledgeable reviews', () => {
  const { records, renameLedger } = moduleMigrationFixture();
  const runContract = buildMigrationContract(inventory, { renameLedger, exportDeprecations: records });
  const scan = (source, file) => migrateText(source, runContract, { file, origin: 'lyra-v22' });
  const css = [
    '@import "@aceshooting/lyra-ui/themes/shadcn.css";',
    '@import url(@aceshooting/lyra-ui/themes/shadcn.css);',
    '[data-lr-theme-preset="shadcn"] { color: red; }',
  ].join('\n');
  assert.deepEqual(scan(css, 'theme.css').warnings.map((entry) => [entry.line, entry.upstreamMember]), [
    [1, './themes/shadcn.css'], [2, './themes/shadcn.css'], [3, 'data-lr-theme-preset'],
  ]);
  const html = '<html data-lr-theme-preset="shadcn"><link rel="stylesheet" href="@aceshooting/lyra-ui/themes/shadcn.css"></html>';
  assert.equal(scan(html, 'index.html').warnings.length, 2);
  const script = [
    "window.addEventListener('lr-theme-change', handleTheme);",
    "window.removeEventListener('lr-theme-preset-change', handlePreset);",
    "new CustomEvent('lr-theme-change', { detail: legacyDetail });",
    "document.documentElement.getAttribute('data-lr-theme-preset');",
    "document.querySelector('[data-lr-theme-preset]');",
    'document.documentElement.dataset.lrThemePreset;',
  ].join('\n');
  assert.deepEqual(scan(script, 'theme.ts').warnings.map((entry) => entry.line), [1, 2, 3, 4, 5, 6]);
  const acknowledged = '// lyra-migrate-reviewed: DEPRECATED_MODULE_REVIEW:lr-theme-change\n' + script.split('\n')[0];
  const result = scan(acknowledged, 'theme.ts');
  assert.equal(result.acknowledged, 1);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.content, acknowledged);
  const reference = buildLyraRenameReference(renameLedger, inventory, { exportDeprecations: records }).join('\n');
  assert.match(reference, /--origin=lyra-v22/);
  assert.match(reference, /Module migrations are report-only/);
  assert.match(reference, /\.\/theme\.js#setLyraTheme/);
});
