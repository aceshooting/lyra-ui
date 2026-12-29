import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { analyzeRetiredEventHistory } from './check-migration-coverage.mjs';
import { validateRenameLedger, validateRenameLedgerShape } from './lyra-rename-ledger.mjs';
import {
  buildMigrationContract,
  migrateText,
  parseArgs,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  PACKAGE,
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  describeWarnings,
  fixtureDir,
  globalsLedger,
  inventory,
  packageDir,
  readJson,
  scriptDir,
  syntheticLedger,
  templateListener,
} from './lyra-rename-ledger-test-fixtures.mjs';

test('the v25 profile covers every current 28.0.0 event deprecation without rewriting changed details', () => {
  const ledger = readRenameLedger();
  const profile = ledger.profiles.find((entry) => entry.origin === 'lyra-v25');
  assert.equal(profile?.fromMajor, 25);
  assert.equal(profile?.toMajor, 26);
  assert.equal(profile?.aliasRemovalMajor, 28);
  assert.equal(profile.renames.length, 13);
  assert.equal(profile.reviews.length, 15);
  assert.equal(profile.renames.some((entry) => entry.tag === 'lr-data-grid' && entry.from === 'request'), false);
  assert.equal(profile.reviews.some((entry) => entry.tag === 'lr-widget' && entry.name === 'lr-collapse-change'), true);
  assert.equal(profile.reviews.some((entry) => entry.tag === 'lr-retrieval-results' && entry.name === 'lr-select'), true);
  assert.equal(profile.renames.some((entry) => entry.tag === 'lr-retrieval-results' && entry.from === 'lr-select'), false);
  assert.equal(parseArgs(['--origin=lyra-v25', '--check', 'src']).origin, 'lyra-v25');
});

const checkedV26 = () => buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext, renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations() });
const real = (text, file) => migrateText(text, checkedV26(), { file, origin: 'lyra-v26' });

test('the v26 profile pins the removed 27.0.0 heading defaults, only where the attribute is absent', () => {
  const result = real('<lr-task-list></lr-task-list><lr-prompt-studio></lr-prompt-studio><lr-task-list heading-level="2"></lr-task-list>', 'a.html');
  assert.equal(result.content, '<lr-task-list heading-level="3"></lr-task-list><lr-prompt-studio heading-level="2"></lr-prompt-studio><lr-task-list heading-level="2"></lr-task-list>');
  assert.equal(real(result.content, 'a.html').changes.length, 0, 'idempotent');
  assert.equal(real('<lr-task-list></lr-task-list>', 'a.html').changes[0].action, 'insert-default');
});

test('the v26 profile reports the string autoCorrect property of every field that dropped it', () => {
  for (const tag of ['lr-phone-input', 'lr-date-input', 'lr-model-select', 'lr-voice-picker']) {
    const result = real(`<${tag}></${tag}><script>document.querySelector('${tag}').autoCorrect = 'off'; el.autocorrect = false;</script>`, 'a.html');
    assert.ok(result.warnings.length >= 1 && result.warnings.every((warning) => warning.warningCode === 'PROPERTY_CHANGE_REVIEW'), tag);
    assert.match(result.warnings[0].message, /autoCorrect/);
    assert.equal(result.content.includes('autoCorrect'), true, 'never rewritten');
  }
  assert.equal(real('<lr-phone-input autocorrect="off"></lr-phone-input>', 'a.html').warnings.length, 0, 'the HTML attribute spelling stays valid');
  assert.equal(real('const el = {}; el.autoCorrect = 1;', 'a.js').warnings.length, 0, 'files that never mention the component are left alone');
});

test('the v26 profile reports label, detail and eval-dataset/permission-grant/connector-manager changes', () => {
  const label = real("document.querySelector('lr-prompt-studio').label = ''; document.querySelector('lr-context-inspector').label = '';", 'a.js');
  assert.deepEqual(label.warnings.map((warning) => warning.warningCode).filter((code) => code === 'PROPERTY_CHANGE_REVIEW'), ['PROPERTY_CHANGE_REVIEW', 'PROPERTY_CHANGE_REVIEW']);
  const deny = real("<lr-tool-approval-dialog></lr-tool-approval-dialog><script>document.querySelector('lr-tool-approval-dialog').addEventListener('lr-deny-request', (event) => event.detail);</script>", 'a.html');
  assert.ok(deny.warnings.some((warning) => warning.warningCode === 'DETAIL_SHAPE_REVIEW'));
  const css = real([
    '.x { --lr-eval-dataset-search-radius: 3px; --lr-eval-dataset-search-min-height: 2rem; }',
    'lr-eval-dataset::part(search-input) { color: red; }',
    'lr-eval-dataset::part(search-clear) { color: red; }',
    'lr-eval-dataset::part(search) { color: red; }',
    'lr-permission-grant::part(decision) { color: red; }',
    'lr-connector-manager::part(action) { color: red; }',
    'lr-other::part(search-input) { color: red; }',
    '.host::part(decision) { color: red; }', // untyped, but the file names lr-permission-grant: reported
    '',
  ].join('\n'), 'a.css');
  assert.deepEqual(css.warnings.map((warning) => [warning.line, warning.warningCode]), [1, 1, 2, 3, 5, 6, 8].map((line) => [line, 'GLOBAL_REVIEW']));
  assert.equal(real('/* --lr-eval-dataset-search-radius */ .a { color: red; }', 'a.css').warnings.length, 0, 'comments are ignored');
  const acknowledged = real('/* lyra-migrate-reviewed: GLOBAL_REVIEW:search-input */\nlr-eval-dataset::part(search-input) { color: red; }', 'a.css');
  assert.deepEqual([acknowledged.warnings.length, acknowledged.acknowledged], [0, 1]);
});

test('globals of every kind and the former property name are shape- and surface-validated', () => {
  const base = globalsLedger((profile) => {
    profile.globals.push(
      { kind: 'css-property', from: '--x-old-', to: 'tokens', prefix: true, summary: 'Gone.', since: '27.0.0' },
      { kind: 'part', tag: 'lr-details', from: 'summary', to: 'Use x.', summary: 'Changed.', since: '27.0.0' },
    );
    profile.globals.sort((a, b) => (a.kind + a.from + (a.tag ?? '') < b.kind + b.from + (b.tag ?? '') ? -1 : 1));
  });
  assert.deepEqual(validateRenameLedgerShape(base), []);
  const invalid = (patch, pattern) => assertFinding(validateRenameLedgerShape(globalsLedger((profile) => {
    profile.globals.push({ kind: 'part', tag: 'lr-details', from: 'summary', to: 'Use x.', summary: 'Changed.', since: '27.0.0' },
      { kind: 'css-property', from: '--x-old-', to: 'tokens', prefix: true, summary: 'Gone.', since: '27.0.0' });
    profile.globals.sort((a, b) => (a.kind + a.from + (a.tag ?? '') < b.kind + b.from + (b.tag ?? '') ? -1 : 1));
    patch(profile.globals.find((entry) => entry.kind === 'part'), profile.globals.find((entry) => entry.kind === 'css-property'));
  })), pattern);
  invalid((part) => { delete part.tag; }, /tag must be an lr-\* element name/);
  invalid((part) => { part.to = ''; }, /to must name the replacement/);
  invalid((part) => { part.prefix = true; }, /prefix applies to custom properties only/);
  invalid((part) => { part.removed = 'yes'; }, /removed may only be true, on a part entry/);
  invalid((part, property) => { property.from = '--x-old'; }, /a prefix needs prefix: true and a name ending in a hyphen/);
  invalid((part, property) => { property.tag = 'lr-details'; }, /custom properties are not tag-owned/);
  const record = (patch) => {
    const value = syntheticLedger();
    const profile = value.profiles.find((entry) => entry.origin === 'lyra-v26');
    profile.propertyChanges = [{ tag: 'lr-details', property: 'open', summary: 'The value semantics changed.', ...patch }];
    return validateRenameLedgerShape(value);
  };
  assert.deepEqual(record({ former: 'oldOpen' }), []);
  assertFinding(record({ former: 'open' }), /former must differ from property/);
  assertFinding(record({ former: 'not-an-identifier' }), /former must be a valid property name/);
  assert.deepEqual(record({ former: ['oldOpen', 'olderOpen'], attributes: ['old-open'] }), []);
  assertFinding(record({ former: [] }), /former must be a non-empty list without duplicates/);
  assertFinding(record({ former: ['oldOpen', 'open'] }), /former must differ from property/);
  assertFinding(record({ attributes: 'old-open' }), /attributes must be a list/);
  assertFinding(record({ attributes: ['old-open', 'old-open'] }), /attributes must be a non-empty list without duplicates/);
  const inventoryFindings = (globals, propertyChanges) => {
    const value = syntheticLedger();
    const profile = value.profiles.find((entry) => entry.origin === 'lyra-v26');
    Object.assign(profile, { globals, propertyChanges });
    return validateRenameLedger(value, { inventory });
  };
  const part = (tag, from) => ({ kind: 'part', tag, from, to: 'x', summary: 'x', since: '27.0.0' });
  assertFinding(inventoryFindings([part('lr-ghost', 'a')], []), /component is not in the inventory/);
  assertFinding(inventoryFindings([part('lr-sample-panel', 'no-such-part')], []), /the part is not on the public surface/);
  assert.deepEqual(inventoryFindings([part('lr-sample-panel', 'body')], []).filter((finding) => /global part/.test(finding)), []);
  assertFinding(inventoryFindings([{ ...part('lr-sample-panel', 'body'), removed: true }], []), /the removed part is still on the public surface/);
  assert.deepEqual(inventoryFindings([{ ...part('lr-sample-panel', 'no-such-part'), removed: true }], []).filter((finding) => /global part/.test(finding)), []);
  const publishedOnly = syntheticLedger();
  Object.assign(publishedOnly.profiles.find((entry) => entry.origin === 'lyra-v26'), { globals: [part('lr-sample-panel', 'retired-part')], propertyChanges: [] });
  const context = { sourceComponents: { 'lr-sample-panel': { tag: 'lr-sample-panel', surface: { parts: [{ name: 'retired-part' }] } } } };
  assert.deepEqual(validateRenameLedger(publishedOnly, { inventory, compatibilityContext: context }).filter((finding) => /global part/.test(finding)), []);
  assertFinding(inventoryFindings([], [{ tag: 'lr-details', property: 'open', former: 'open', summary: 'x' }]), /former must differ|still on the public surface/);
  assertFinding(inventoryFindings([], [{ tag: 'lr-sample-panel', property: 'heading', attributes: ['heading'], summary: 'The value semantics changed.' }]), /a removed attribute is still on the public surface/);
});

test('the checked-in v26 profile covers the remaining 27.0.0 migration items', () => {
  const profile = readRenameLedger().profiles.find((entry) => entry.origin === 'lyra-v26');
  assert.deepEqual(profile.defaults.map((entry) => [entry.tag, entry.attribute, entry.value]),
    [['lr-prompt-studio', 'heading-level', '2'], ['lr-task-list', 'heading-level', '3']]);
  assert.deepEqual(profile.propertyChanges.filter((entry) => entry.former).map((entry) => entry.tag),
    ['lr-date-input', 'lr-model-select', 'lr-phone-input', 'lr-voice-picker']);
  assert.deepEqual(profile.detailChanges.map((entry) => `${entry.tag} ${entry.event}`), ['lr-tool-approval-dialog lr-deny-request']);
  assert.deepEqual(profile.globals.filter((entry) => ['part', 'css-property'].includes(entry.kind)).map((entry) => `${entry.kind} ${entry.tag ?? ''} ${entry.from}`.replace('  ', ' ')).sort(),
    ['css-property --lr-eval-dataset-search-', 'part lr-connector-manager action', 'part lr-eval-dataset search-clear', 'part lr-eval-dataset search-input', 'part lr-permission-grant decision']);
});

test('every retired v25 alias still produces a rewrite or an explicit migration review', () => {
  const retired = readJson(path.join(scriptDir, 'fixtures', 'compatibility-history', 'retirements-30.0.0.json'));
  const records = retired.capture.records.filter(record => record.policy.removalNotBefore === '28.0.0');
  assert.equal(records.length, 28);
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  for (const { key } of records) {
    const input = key.kind === 'slot'
      ? `<${key.tag}><span slot="${key.name}">Content</span></${key.tag}>`
      : `document.querySelector('${key.tag}').addEventListener('${key.name}', handler);`;
    const result = migrateText(input, current, { file: key.kind === 'slot' ? 'alias.html' : 'alias.ts', origin: 'lyra-v25' });
    assert.ok([...result.changes, ...result.warnings].some(site => site.upstreamMember === key.name), `${key.tag}/${key.name}`);
  }
});

test('v30 exact event aliases have explicit edit or reach-review witnesses', () => {
  const cases = readJson(path.join(fixtureDir, 'v30-exact-events.json'));
  const profile = readRenameLedger().profiles.find(entry => entry.origin === 'lyra-v25');
  assert.deepEqual(cases.map(({ tag, from, to }) => ({ tag, from, to })), profile.renames.map(({ tag, from, to }) => ({ tag, from, to })));
  assert.equal(cases.filter(item => item.warning === null).length, 4);
  const typed = fs.readFileSync(path.join(packageDir, 'type-tests/migration-v30-exact-events.ts'), 'utf8');
  assert.equal(typed.split('// Migrated exact-event fixtures.\n')[1].split('// Reviewed shared-target replacement fixtures.')[0].trim(), cases.filter(item => item.warning === null)
    .map(item => item.expected.replace("').addEventListener", "')!.addEventListener")).join('\n'));
  assert.equal(typed.split('// Reviewed shared-target replacement fixtures.\n')[1].trim(), cases.filter(item => item.warning !== null)
    .map(item => item.resolved.replace("').addEventListener", "')!.addEventListener")).join('\n'));
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  for (const item of cases) {
    const result = migrateText(item.input, current, { file: 'alias.ts', origin: 'lyra-v25' });
    assert.equal(result.content, item.expected, `${item.tag}/${item.from}`);
    if (item.warning) {
      assert.deepEqual(result.changes, [], item.tag);
      assert.ok(result.warnings.some(site => site.warningCode === item.warning && site.upstreamMember === item.from && site.target === item.to), item.tag);
      for (const warning of result.warnings) assert.doesNotMatch(warning.message, /keeps working until/);
    } else {
      assert.deepEqual(result.warnings, [], item.tag);
      assert.equal(result.changes.length, 1, item.tag);
      assert.equal(result.changes[0].target, item.to, item.tag);
    }
  }
});

test('reviewed v30 slot recipes preserve canonical-content precedence', () => {
  const cases = readJson(path.join(fixtureDir, 'v30-reviewed-slots.json'));
  assert.deepEqual(cases.map(item => item.tag), ['lr-app-rail-item', 'lr-flow-node', 'lr-widget', 'lr-tool-call-chip']);
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  for (const item of cases) {
    const result = migrateText(item.input, current, { file: 'slots.html', origin: 'lyra-v25' });
    assert.equal(result.content, item.input, item.tag);
    assert.ok(result.warnings.some(site => site.warningCode === 'DEPRECATED_MEMBER_REVIEW' && site.upstreamMember === 'icon'), item.tag);
    const resolved = migrateText(item.resolved, current, { file: 'slots.html', origin: 'lyra-v25' });
    assert.deepEqual(resolved.changes, [], item.tag);
    assert.deepEqual(resolved.warnings, [], item.tag);
  }
});

test('lyra-v31 reports every name removed in 32.0.0 and accepts the resolved, type-checked fixtures', () => {
  const cases = readJson(path.join(fixtureDir, 'v31-major-changes.json'));
  const profile = readRenameLedger().profiles.find(entry => entry.origin === 'lyra-v31');
  const direct = profile.retiredEvents.filter(entry => entry.direct);
  assert.equal(direct.length, profile.retiredEvents.length, 'every 32.0.0 removal is a direct retirement');
  for (const item of cases.filter(entry => entry.warning === 'RETIRED_EVENT_REVIEW')) {
    assert.ok(direct.some(entry => entry.tag === item.tag && entry.event === item.from && entry.replacement === item.to), `${item.tag}/${item.from}`);
  }
  const typed = fs.readFileSync(path.join(packageDir, 'type-tests/migration-v31-major-changes.ts'), 'utf8');
  assert.equal(typed.split('// Resolved Lyra 31 to Lyra 32 fixtures.\n')[1].trim(),
    cases.map(item => item.resolved.replace("').", "')!.")).join('\n'));
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  for (const item of cases) {
    const result = migrateText(item.input, current, { file: 'removed.ts', origin: 'lyra-v31' });
    assert.equal(result.content, item.input, `${item.tag}/${item.from}`);
    assert.deepEqual(result.changes, [], `${item.tag}/${item.from}`);
    const site = result.warnings.find(entry => entry.warningCode === item.warning && entry.upstreamMember === item.from);
    assert.ok(site, `${item.tag}/${item.from}: ${describeWarnings(result.warnings).join('; ')}`);
    if (item.warning === 'RETIRED_EVENT_REVIEW') assert.equal(site.target, item.to, `${item.tag}/${item.from}`);
    const resolved = migrateText(item.resolved, current, { file: 'resolved.ts', origin: 'lyra-v31' });
    assert.deepEqual(resolved.changes, [], `${item.tag}/${item.from}`);
    assert.deepEqual(describeWarnings(resolved.warnings), [], `${item.tag}/${item.from}`);
  }
  // Owner-bound template listeners of every direct retirement, including events whose owner
  // renamed them, are reported with their replacement and never rewritten.
  for (const entry of direct) {
    const input = templateListener(entry);
    const result = migrateText(input, current, { file: 'retired.html', origin: 'lyra-v31' });
    assert.equal(result.content, input, entry.tag);
    assert.ok(result.warnings.some(site => site.warningCode === 'RETIRED_EVENT_REVIEW' && site.upstreamMember === entry.event && site.target === entry.replacement), `${entry.tag}/${entry.event}`);
  }
});

test('lyra-v31 rewrites every renamed published CSS custom property, once', () => {
  const profile = readRenameLedger().profiles.find(entry => entry.origin === 'lyra-v31');
  const tokens = profile.globals.filter(entry => entry.kind === 'css-property');
  const from = new Set(tokens.map(entry => entry.from));
  for (const name of [
    '--lr-callout-border', '--lr-checkbox-invalid-border', '--lr-radio-group-invalid-border', '--lr-icon-button-bg-hover',
    '--lr-icon-button-border-active', '--lr-token-input-remove-pressed-bg', '--lr-time-range-handle-pressed-bg',
    '--lr-date-picker-preset-active-bg', '--lr-time-range-preset-active-color', '--lr-switch-invalid-border',
    '--lr-code-editor-invalid-border', '--lr-pagination-invalid-border', '--lr-select-option-selected-border',
  ]) assert.ok(from.has(name), name);
  assert.equal(tokens.length, 63);
  assert.deepEqual(tokens.filter(entry => from.has(entry.to)), [], 'no target is itself renamed, so a rerun is stable');
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  for (const entry of tokens) {
    const input = `:root { ${entry.from}: red; }\n`;
    const result = migrateText(input, current, { file: 'theme.css', origin: 'lyra-v31' });
    assert.equal(result.content, `:root { ${entry.to}: red; }\n`, entry.from);
    assert.deepEqual(result.changes.map(change => [change.action, change.target]), [['rewrite-css-property', entry.to]], entry.from);
    const rerun = migrateText(result.content, current, { file: 'theme.css', origin: 'lyra-v31' });
    assert.deepEqual(rerun.changes, [], `${entry.to} is stable`);
  }
});

test('lyra-v32 rewrites the folded label gap once and reports lr-token-input, lr-copy-button and lr-timeline property sites', () => {
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const css = 'form { --lr-form-control-label-block-gap: 6px; }\n';
  const rewritten = migrateText(css, current, { file: 'form.css', origin: 'lyra-v32' });
  assert.equal(rewritten.content, 'form { --lr-form-control-label-gap: 6px; }\n');
  assert.deepEqual(rewritten.changes.map(change => [change.action, change.target]), [['rewrite-css-property', '--lr-form-control-label-gap']]);
  assert.deepEqual(migrateText(rewritten.content, current, { file: 'form.css', origin: 'lyra-v32' }).changes, [], 'a rerun is stable');
  // Property changes report property reads and writes, never a plain attribute, which may be valid.
  for (const input of ['<lr-token-input .delimiter=${";,"}></lr-token-input>', "const el = document.querySelector('lr-token-input'); el.delimiter = ';,';"]) {
    const result = migrateText(input, current, { file: input.startsWith('<') ? 'a.ts' : 'b.ts', origin: 'lyra-v32' });
    assert.equal(result.content, input, input);
    assert.ok(result.warnings.some(site => site.upstreamMember === 'delimiter'), `${input}: ${describeWarnings(result.warnings).join('; ')}`);
  }
  for (const [input, member] of [
    ['<lr-copy-button .feedbackDuration=${1500}></lr-copy-button>', 'feedbackDuration'],
    ["const el = document.querySelector('lr-timeline'); if (el.orientation === 'vertical') {}", 'orientation'],
  ]) {
    const result = migrateText(input, current, { file: 'c.ts', origin: 'lyra-v32' });
    assert.equal(result.content, input, input);
    assert.ok(result.warnings.some(site => site.upstreamMember === member), `${input}: ${describeWarnings(result.warnings).join('; ')}`);
  }
});

test('lyra-v31 reports a styled lr-thread-list pin-glyph part', () => {
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const result = migrateText('lr-thread-list::part(pin-glyph) { color: red; }\nlr-thread-list::part(pin-icon) { color: red; }\n', current, { file: 'a.css', origin: 'lyra-v31' });
  assert.deepEqual(result.warnings.map(warning => [warning.line, warning.warningCode]), [[1, 'GLOBAL_REVIEW']]);
});

test('lyra-v31 re-binds the removed viewers-barrel subclass to the canonical class and reports other routes', () => {
  const current = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const migrate = (text) => migrateText(text, current, { file: 'viewer.ts', origin: 'lyra-v31' });
  const result = migrate([
    `import { LyraGeojsonView, LyraPdfViewer } from '${PACKAGE}/components/viewers';`,
    `import { LyraGeojsonView as Legacy } from '${PACKAGE}/components/viewers';`,
    `import { LyraGeojsonView as Root } from '${PACKAGE}';`,
    `import * as viewers from '${PACKAGE}/components/viewers';`,
    'customElements.define(\'app-geojson\', viewers.LyraGeojsonView);',
    '',
  ].join('\n'));
  assert.deepEqual(result.content.split('\n').slice(0, 3), [
    `import { LyraGeoJsonViewer as LyraGeojsonView, LyraPdfViewer } from '${PACKAGE}/components/viewers';`,
    `import { LyraGeoJsonViewer as Legacy } from '${PACKAGE}/components/viewers';`,
    `import { LyraGeojsonView as Root } from '${PACKAGE}';`,
  ]);
  assert.deepEqual(result.changes.map((change) => change.action), ['rewrite-export', 'rewrite-export']);
  assert.deepEqual(result.warnings.filter((warning) => warning.warningCode === 'GLOBAL_REVIEW').map((warning) => warning.line), [3, 5]);
  assert.equal(migrate(result.content).changes.length, 0, 'idempotent');
  const ledger = readRenameLedger();
  ledger.profiles.find((entry) => entry.origin === 'lyra-v31').globals.find((entry) => entry.kind === 'export').module = './components/viewers/index.js';
  assertFinding(validateRenameLedgerShape(ledger), /needs module "\." \(the package root\) or a \.\/components\/<family> barrel/);
});

test('direct retirements need no published policy record but never bypass one', () => {
  const history = readJson(path.join(scriptDir, 'fixtures', 'retired-event-history.json'));
  const current = readRenameLedger();
  assert.deepEqual(analyzeRetiredEventHistory(current, history), []);
  const undeclared = structuredClone(current);
  const v31 = undeclared.profiles.find(entry => entry.origin === 'lyra-v31');
  delete v31.retiredEvents[0].direct;
  assertFinding(analyzeRetiredEventHistory(undeclared, history), /has no published policy evidence/);
  const bypass = structuredClone(current);
  bypass.profiles[0].retiredEvents[0].direct = true;
  assertFinding(analyzeRetiredEventHistory(bypass, history), /has published policy evidence; it is not direct/);
  const malformed = structuredClone(current);
  malformed.profiles.find(entry => entry.origin === 'lyra-v31').retiredEvents[0].direct = false;
  assertFinding(validateRenameLedgerShape(malformed), /direct must be true when present/);
});

test('a JSX expression on a lowercase name reaches the property, in every origin and once', () => {
  const contract = checkedV26();
  const run = (origin, text, file) => migrateText(text, contract, { file, origin });
  const codes = (result) => result.warnings.map((entry) => `${entry.warningCode}:${entry.upstreamMember}`);
  const reported = [
    ['lyra-v21', 'lr-thread-list', 'size'],
    ['lyra-v26', 'lr-context-inspector', 'label'],
    ['lyra-v32', 'lr-token-input', 'delimiter'],
    ['lyra-v38', 'lr-drilldown-panel', 'path'],
    ['lyra-v38', 'lr-code-block', 'highlights'],
  ];
  for (const [origin, tag, name] of reported) {
    const jsx = run(origin, `const el = <${tag} ${name}={value} />;`, 'a.tsx');
    assert.deepEqual(codes(jsx), [`PROPERTY_CHANGE_REVIEW:${name}`], `${origin} ${tag}`);
    assert.deepEqual(codes(run(origin, `<${tag} ${name}={value} />`, 'a.svelte')), [`PROPERTY_CHANGE_REVIEW:${name}`], `${origin} ${tag} svelte`);
    for (const [text, file] of [
      [`<${tag} ${name}="x"></${tag}>`, 'a.html'],
      [`<${tag} ${name}={value}></${tag}>`, 'a.html'],
      [`html\`<${tag} ${name}=${'${value}'}></${tag}>\`;`, 'a.ts'],
    ]) assert.deepEqual(codes(run(origin, text, file)), [], `${origin} ${file} ${text}`);
  }
  const renamed = run('lyra-v21', 'const el = <lr-graph links={value} />;', 'a.tsx');
  assert.equal(renamed.content, 'const el = <lr-graph edges={value} />;');
  assert.equal(renamed.changes.length, 1);
  const twice = run('lyra-v21', 'const el = <lr-graph links={value} edges={other} />;', 'a.tsx');
  assert.equal(twice.changes.length, 0);
  assert.deepEqual(codes(twice), ['RENAME_CONFLICT_REVIEW:links']);
});

test('names in the CSS comments of a script are neither rewritten nor reported', () => {
  const live = 'lr-attachment-trigger::part(trigger-control)';
  const old = 'lr-attachment-trigger::part(trigger__control)';
  for (const [open, close] of [['css`', '`;'], ['html`<style>', '</style>`;']]) {
    const result = migrateText(`${open}/* ${old} */ ${old} { color: red; }${close}`, checkedV26(), { file: 'a.ts', origin: 'lyra-v21' });
    assert.equal(result.content, `${open}/* ${old} */ ${live} { color: red; }${close}`);
  }
});

test('all.js and ssr/all.js re-export the package root, so its retired and deprecated names are found there', () => {
  const run = (text) => migrateText(text, checkedV26(), { file: 'a.ts', origin: 'lyra-v38' });
  const codes = (text) => run(text).warnings.map((entry) => entry.warningCode);
  for (const entry of ['all.js', 'ssr/all.js']) {
    const from = `${PACKAGE}/${entry}`;
    assert.equal(run(`import { localeNativeName } from '${from}';`).content, `import { languageNativeName as localeNativeName } from '${from}';`);
    assert.deepEqual(codes(`import * as all from '${from}';\nall.localeNativeName('fr');`), ['MODULE_NAMESPACE_REVIEW', 'GLOBAL_REVIEW']);
    assert.deepEqual(codes(`import { clearSheetJsCache } from '${from}';`), ['GLOBAL_REVIEW']);
    assert.equal(run(`import type { GanttColumn } from '${from}';`).content, `import type { LyraGanttColumn as GanttColumn } from '${from}';`);
    assert.deepEqual(codes(`import type { LyraImageEditorDensity } from '${from}';`), ['DEPRECATED_MODULE_REVIEW']);
    for (const silent of [`import '${from}';`, `await import('${from}');`, `import { LyraButton } from '${from}';`]) assert.deepEqual(codes(silent), [], silent);
  }
});

test('a removed part is reported at its own place in a selector that names several parts', () => {
  const result = migrateText('lr-log-viewer::part(arrow row) { color: red; }', checkedV26(), { file: 'a.css', origin: 'lyra-v38' });
  assert.deepEqual(result.warnings.filter((warning) => warning.upstreamMember === 'row').map((warning) => [warning.line, warning.column]), [[1, 27]]);
});
