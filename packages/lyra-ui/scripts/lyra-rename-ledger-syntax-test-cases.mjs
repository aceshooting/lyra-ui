import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createRenameProfiles,
  emptyRenameLedger,
  projectRenameLedger,
  validateRenameLedgerShape,
} from './lyra-rename-ledger.mjs';
import {
  buildMigrationContract,
  migrateFiles,
  migrateText,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  contract,
  describeChanges,
  describeWarnings,
  fixture,
  fixtureDir,
  inventory,
  ledger,
  panelOf,
  readJson,
  run,
  sampleDetailFields,
  syntheticInventory,
  syntheticLedger,
  warningIdentity,
} from './lyra-rename-ledger-test-fixtures.mjs';

function fieldInventory() {
  const value = structuredClone(inventory);
  const component = (tag, event) => ({
    tag, registrationModule: `src/components/utility/${tag.slice(3)}/${tag.slice(3)}.ts`,
    rootIncluded: true, optionalPeers: [],
    surface: { attributes: [], properties: [], slots: [], events: [{ name: event }], parts: [], cssProperties: [], methods: [] },
  });
  value.components.push(component('lr-details', 'lr-toggle'), component('lr-dock-panel', 'lr-collapse-request'), component('lr-app-rail', 'lr-toggle'));
  return value;
}

const expectedReports = readJson(path.join(fixtureDir, 'expected-reports.json'));

const codesOf = (entries) => entries.map((entry) => `${entry.line} ${entry.warningCode}`);

for (const extension of ['html', 'ts', 'jsx', 'vue', 'svelte', 'css']) {
  test(`${extension}: every rewrite category, report and acknowledgement matches the reviewed snapshot`, () => {
    const input = fixture(`component.input.${extension}`);
    const result = migrateText(input, contract, { file: `component.${extension}`, origin: 'lyra-v21' });
    assert.equal(result.content, fixture(`component.expected.${extension}`));
    assert.deepEqual(describeChanges(result.changes), expectedReports[extension].changes);
    assert.deepEqual(describeWarnings(result.warnings), expectedReports[extension].warnings);
    assert.equal(result.acknowledged, expectedReports[extension].acknowledged);
    assert.ok(result.changes.every((entry) => entry.origin === 'lyra-v21'));
    assert.ok(result.warnings.every((entry) => entry.origin === 'lyra-v21' && entry.action === 'manual-review'));
    assert.ok(result.warnings.every((entry) => entry.warningCode === 'UNUSED_ACKNOWLEDGEMENT' || /lyra-migrate-reviewed: [A-Z_]+:\S+/.test(entry.message)));

    const rerun = migrateText(result.content, contract, { file: `component.${extension}`, origin: 'lyra-v21' });
    assert.equal(rerun.content, result.content, 'a second run must not change the migrated text');
    assert.deepEqual(rerun.changes, []);
    assert.deepEqual(warningIdentity(rerun.warnings), warningIdentity(result.warnings), 'reports are stable across runs');
  });
}

test('the snapshots exercise every rewrite action and every report code', () => {
  const actions = new Set();
  const codes = new Set();
  for (const report of Object.values(expectedReports)) {
    if (typeof report !== 'object') continue;
    for (const change of report.changes) actions.add(change.split(' ')[1]);
    for (const warning of report.warnings) codes.add(warning.split(' ')[1]);
  }
  assert.deepEqual([...actions].sort(), [
    'insert-default',
    'remove-attribute',
    'rewrite-attribute',
    'rewrite-css-property',
    'rewrite-event',
    'rewrite-part',
    'rewrite-property',
    'rewrite-slot',
  ]);
  assert.deepEqual([...codes].sort(), [
    'ALIASED_MEMBER_REVIEW',
    'DEPRECATED_CONTENT_REVIEW',
    'DEPRECATED_MEMBER_REVIEW',
    'DETAIL_SHAPE_REVIEW',
    'DYNAMIC_VALUE_REVIEW',
    'MAPPING_REVIEW_BLOCKED',
    'NAME_GAINED_OWNER_REVIEW',
    'POLARITY_REVIEW',
    'RENAME_CONFLICT_REVIEW',
    'RENAME_REVIEW',
    'RENAME_TARGET_SHARED_REVIEW',
    'UNUSED_ACKNOWLEDGEMENT',
  ]);
});

test('same-named members, strings and selectors of other elements never change or warn', () => {
  const input = fixture('no-false-positives.input.ts');
  const result = migrateText(input, contract, { file: 'unrelated.ts', origin: 'lyra-v21' });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('a rename never binds one name twice on an element, in any template syntax', () => {
  const cases = [
    ['lit.ts', 'html`<lr-sample-panel size="m" @lr-panel-open-change=${a} @lr-open-change=${b}></lr-sample-panel>`;\n'],
    ['view.vue', '<template><lr-sample-panel size="m" @lr-panel-open-change="a" @lr-open-change="b"></lr-sample-panel></template>\n'],
    ['view.jsx', 'const v = <lr-sample-panel size="m" onlr-panel-open-change={a} onlr-open-change={b} />;\n'],
    ['view.jsx', 'const v = <div onlr-panel-open-change={a} onlr-open-change={b} />;\n'],
    ['view.html', '<lr-sample-panel size="m" heading-text="a" heading="b"></lr-sample-panel>\n'],
  ];
  for (const [file, input] of cases) {
    const result = run(input, file);
    assert.equal(result.content, input, `${file} must stay unchanged`);
    assert.ok(result.warnings.some((entry) => entry.warningCode === 'RENAME_CONFLICT_REVIEW'), `${file}: ${codesOf(result.warnings)}`);
  }
});

test('an event moves only when the listener keeps hearing the same components', () => {
  const input = [
    '<lr-sample-panel size="m" @lr-item-click=${a} @lr-panel-close=${b}></lr-sample-panel>',
    '<lr-sample-other @lr-item-click=${c} @lr-panel-close=${d}></lr-sample-other>',
    '<section @lr-item-click=${e} @lr-panel-open-change=${f} @lr-panel-close=${g}></section>',
    '',
  ].join('\n');
  const result = run(input, 'events.ts');
  const lines = result.content.split('\n');
  // Owner-bound, and no other component dispatches lr-item-activate: moves.
  assert.equal(lines[0], '<lr-sample-panel size="m" @lr-item-activate=${a} @lr-panel-close=${b}></lr-sample-panel>');
  // lr-sample-other dispatches lr-close itself: moving b, d or g would widen the listener.
  assert.equal(lines[1], input.split('\n')[1]);
  assert.equal(lines[2], '<section @lr-item-click=${e} @lr-open-change=${f} @lr-panel-close=${g}></section>');
  assert.deepEqual(codesOf(result.warnings), [
    '1 RENAME_TARGET_SHARED_REVIEW',
    '2 RENAME_TARGET_SHARED_REVIEW',
    '3 RENAME_REVIEW',
    '3 RENAME_TARGET_SHARED_REVIEW',
  ]);
});

test('a detail change is reported on every listener that may receive it, never on another dispatcher', () => {
  const input = [
    '<lr-sample-panel (lr-close)="closed($event)"></lr-sample-panel>',
    '<lr-sample-other @lr-close=${x}></lr-sample-other>',
    '<div onlr-close={y}></div>',
    "const CLOSE = 'lr-close';",
    "document.querySelector('lr-sample-other').addEventListener('lr-close', z);",
    "document.querySelector('lr-sample-panel').addEventListener('lr-close', z);",
    '',
  ].join('\n');
  const result = run(input, 'details.ts');
  assert.equal(result.content, input, 'a detail change is never rewritten');
  assert.deepEqual(
    codesOf(result.warnings.filter((entry) => ['DETAIL_SHAPE_REVIEW', 'NAME_GAINED_OWNER_REVIEW'].includes(entry.warningCode))),
    [
      '1 DETAIL_SHAPE_REVIEW',
      '3 DETAIL_SHAPE_REVIEW',
      '3 NAME_GAINED_OWNER_REVIEW',
      '4 DETAIL_SHAPE_REVIEW',
      '4 NAME_GAINED_OWNER_REVIEW',
      '6 DETAIL_SHAPE_REVIEW',
    ],
  );
});

test('deprecated event-detail fields produce owner-aware manual guidance without changing source', () => {
  const fieldLedger = structuredClone(ledger);
  for (const profile of fieldLedger.profiles) profile.detailFields = sampleDetailFields();
  const fieldContract = buildMigrationContract(fieldInventory(), { renameLedger: fieldLedger });
  const input = [
    "document.querySelector('lr-details')!.addEventListener('lr-toggle', (event) => event.detail.open);",
    "document.querySelector('lr-dock-panel')!.addEventListener('lr-collapse-request', (event) => { if (event.detail.collapsed) return; });",
    "host.addEventListener('lr-toggle', (event) => event.detail.open);",
    'const value = event.detail.collapsed;',
    '',
  ].join('\n');
  const result = migrateText(input, fieldContract, { file: 'detail-fields.ts', origin: 'lyra-v21' });
  assert.equal(result.content, input, 'detail fields are always resolved by a person');
  const warnings = result.warnings.filter((warning) => warning.warningCode === 'DETAIL_FIELD_REVIEW');
  assert.equal(warnings.length, 4, JSON.stringify(warnings.map(({ upstreamTag, upstreamMember, target }) => [upstreamTag, upstreamMember, target])));
  assert.deepEqual(warnings.map((warning) => [warning.upstreamTag, warning.upstreamMember, warning.target]), [
    ['lr-details', 'open', 'detail.expanded'],
    ['lr-dock-panel', 'collapsed', '!detail.expanded'],
    [null, 'open', null],
    [null, 'collapsed', null],
  ]);
  assert.match(warnings[0].message, /same value as detail\.expanded/u);
  assert.match(warnings[1].message, /inverse of detail\.expanded/u);
  assert.match(warnings[2].message, /no proven Lyra tag and event/u);
  assert.match(warnings[3].message, /No field rewrite was applied/u);
});

test('detail.open gets field guidance without suppressing a host open polarity review', () => {
  const checkedContract = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(),
    compatibilityContext: checkedCompatibilityContext,
    exportDeprecations: readExportDeprecations(),
  });
  const input = [
    "document.querySelector('lr-app-rail-group')!.addEventListener('lr-toggle-request', (event) => event.detail.open);",
    "document.querySelector('lr-app-rail-group')!.addEventListener('lr-toggle', (event) => event.detail.open);",
    "const group = document.querySelector('lr-app-rail-group');",
    'group.open;',
    '',
  ].join('\n');
  const result = run(input, 'app-rail-group.ts', checkedContract);
  assert.equal(result.content, input);
  assert.deepEqual(result.warnings
    .filter(({ warningCode }) => warningCode === 'DETAIL_FIELD_REVIEW')
    .map(({ line, upstreamTag, upstreamMember, target }) => [line, upstreamTag, upstreamMember, target]), [
    [1, 'lr-app-rail-group', 'open', 'detail.expanded'],
    [2, 'lr-app-rail-group', 'open', 'detail.expanded'],
  ]);
  assert.deepEqual(result.warnings
    .filter(({ warningCode }) => warningCode === 'POLARITY_REVIEW')
    .map(({ line, upstreamTag, upstreamMember, target }) => [line, upstreamTag, upstreamMember, target]), [
    [4, 'lr-app-rail-group', 'open', 'collapsed'],
  ]);
});

test('a known detail field under an unverified owner/event pair remains an ambiguity report', () => {
  const fieldLedger = structuredClone(ledger);
  for (const profile of fieldLedger.profiles) profile.detailFields = sampleDetailFields();
  const fieldContract = buildMigrationContract(fieldInventory(), { renameLedger: fieldLedger });
  const input = "document.querySelector('lr-app-rail')!.addEventListener('lr-toggle', (event) => event.detail.open);";
  const result = migrateText(input, fieldContract, { file: 'unknown-detail-owner.ts', origin: 'lyra-v21' });
  const warning = result.warnings.find(entry => entry.warningCode === 'DETAIL_FIELD_REVIEW');
  assert.ok(warning);
  assert.equal(warning.upstreamTag, null);
  assert.equal(warning.target, null);
  assert.match(warning.message, /no proven Lyra tag and event/u);
  assert.match(warning.message, /lr-details\/lr-toggle/u);
  assert.equal(result.content, input);
});

test('field authority preserves valid multiline deprecation JSDoc notices', () => {
  const fieldLedger = structuredClone(ledger);
  const notice = '/** The inverse of `expanded`.\n   *  @deprecated Read `expanded` instead; removal not before 23.0.0. */';
  for (const profile of fieldLedger.profiles) {
    profile.detailFields = sampleDetailFields();
    profile.detailFields[1].notice = notice;
  }
  assert.deepEqual(validateRenameLedgerShape(fieldLedger), []);
  const malformed = structuredClone(fieldLedger);
  malformed.profiles[0].detailFields[1].notice = notice.replace(' */', '');
  assert.ok(validateRenameLedgerShape(malformed).some(finding => finding.includes('exact deprecation JSDoc')));
});

test('detail-field diagnostics are version-gated and the optional projection stays backward-compatible', () => {
  const fieldLedger = structuredClone(ledger);
  for (const profile of fieldLedger.profiles) profile.detailFields = [sampleDetailFields()[0]];
  const observedInventory = fieldInventory();
  const beforeObservation = buildMigrationContract(observedInventory, { renameLedger: fieldLedger, lyraVersion: '21.2.0' });
  assert.equal(beforeObservation.renameProfiles.get('lyra-v21').data.detailFields.length, 0);
  assert.equal(beforeObservation.renameProfiles.get('lyra-v21').skipped.filter((entry) => entry.list === 'detailFields').length, 1);
  const observed = buildMigrationContract(observedInventory, { renameLedger: fieldLedger, lyraVersion: '22.0.0' });
  assert.equal(observed.renameProfiles.get('lyra-v21').data.detailFields.length, 1);
  const legacy = structuredClone(projectRenameLedger(emptyRenameLedger(), inventory));
  for (const profile of legacy.profiles) delete profile.detailFields;
  assert.deepEqual(createRenameProfiles(legacy).get('lyra-v21').data.detailFields, []);
  assert.deepEqual(createRenameProfiles(legacy).get('lyra-v21').detailFieldsNamed('lr-toggle'), []);
});

test('removed detail fields use past tense only from their authorized release and never rewrite', () => {
  const fieldLedger = structuredClone(ledger);
  for (const profile of fieldLedger.profiles) {
    profile.detailFields = [sampleDetailFields()[0]];
    profile.detailFields[0].removedIn = '24.0.0';
  }
  const input = "document.querySelector('lr-details')!.addEventListener('lr-toggle', (event) => event.detail.open);\n";
  const beforeRemoval = migrateText(input, buildMigrationContract(fieldInventory(), { renameLedger: fieldLedger, lyraVersion: '23.0.0' }), { file: 'detail-fields.ts', origin: 'lyra-v21' });
  assert.equal(beforeRemoval.content, input);
  assert.equal(beforeRemoval.changes.length, 0);
  assert.match(beforeRemoval.warnings[0].message, /does not assert that the field was removed/u);
  assert.doesNotMatch(beforeRemoval.warnings[0].message, /was removed in 24/u);
  const afterRemoval = migrateText(input, buildMigrationContract(fieldInventory(), { renameLedger: fieldLedger, lyraVersion: '24.0.0' }), { file: 'detail-fields.ts', origin: 'lyra-v21' });
  assert.equal(afterRemoval.content, input);
  assert.equal(afterRemoval.changes.length, 0);
  assert.match(afterRemoval.warnings[0].message, /was removed in 24\.0\.0/u);
});

test('historical authored profiles project without a new detailFields key', () => {
  const emptyProjection = projectRenameLedger(emptyRenameLedger(), checkedInventory);
  for (const profile of emptyProjection.profiles) assert.equal(Object.hasOwn(profile, 'detailFields'), false);

  const historical = structuredClone(readRenameLedger());
  for (const profile of historical.profiles) delete profile.detailFields;
  const projected = projectRenameLedger(historical, checkedInventory, {
    exportDeprecations: readExportDeprecations(),
    compatibilityContext: checkedCompatibilityContext,
  });
  assert.equal(projected.profiles.length, historical.profiles.length);
  for (let index = 0; index < historical.profiles.length; index += 1) {
    assert.equal(Object.hasOwn(projected.profiles[index], 'detailFields'), false);
    assert.deepEqual(projected.profiles[index].detailChanges, historical.profiles[index].detailChanges.map((entry) => ({
      ...structuredClone(entry),
      since: `${historical.profiles[index].toMajor}.0.0`,
    })));
  }
});

test('event names in strings: listener calls may move, other strings are reported, tag APIs are skipped', () => {
  const input = [
    "const EVENT = 'lr-panel-open-change';",
    "document.createElement('lr-panel-open-change');",
    "customElements.get('lr-panel-open-change');",
    "el.matches('lr-panel-open-change');",
    "handlers.get('lr-panel-open-change');",
    "host.addEventListener('lr-panel-open-change', handler);",
    "host.addEventListener('lr-panel-close', handler);",
    "@HostListener('window:lr-panel-open-change') onOpen() {}",
    "@HostListener('document:lr-panel-close') onClose() {}",
    '',
  ].join('\n');
  const result = run(input, 'strings.ts');
  const lines = result.content.split('\n');
  assert.deepEqual(lines.slice(0, 5), input.split('\n').slice(0, 5), 'strings outside listener calls never change');
  assert.equal(lines[5], "host.addEventListener('lr-open-change', handler);");
  assert.equal(lines[6], "host.addEventListener('lr-panel-close', handler);");
  assert.equal(lines[7], "@HostListener('window:lr-open-change') onOpen() {}");
  assert.equal(lines[8], "@HostListener('document:lr-panel-close') onClose() {}");
  assert.deepEqual(codesOf(result.warnings), [
    '1 RENAME_REVIEW',
    '5 RENAME_REVIEW',
    '7 RENAME_TARGET_SHARED_REVIEW',
    '9 RENAME_TARGET_SHARED_REVIEW',
  ]);
});

test('an event the scanned code dispatches itself is never moved, in that file or any other', () => {
  const listener = '<lr-sample-panel size="m" @lr-panel-open-change=${a}></lr-sample-panel>\nwindow.addEventListener(\'lr-panel-open-change\', b);\n';
  const dispatch = "panel.dispatchEvent(new CustomEvent('lr-panel-open-change', { bubbles: true }));\n";
  const single = run(listener + dispatch, 'same-file.ts');
  assert.equal(single.content, listener + dispatch);
  assert.deepEqual(codesOf(single.warnings), ['1 RENAME_REVIEW', '2 RENAME_REVIEW', '3 RENAME_REVIEW']);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-renames-dispatch-'));
  try {
    const files = [path.join(scratch, 'listener.ts'), path.join(scratch, 'dispatch.test.ts')];
    fs.writeFileSync(files[0], listener);
    fs.writeFileSync(files[1], dispatch);
    const report = migrateFiles({ files, inventory, renameLedger: ledger, origin: 'lyra-v21', dryRun: true, cwd: scratch });
    assert.equal(report.filesChanged, 0, 'a dispatch in another scanned file blocks the rename everywhere');
    const alone = migrateFiles({ files: [files[0]], inventory, renameLedger: ledger, origin: 'lyra-v21', dryRun: true, cwd: scratch });
    assert.equal(alone.filesChanged, 1);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('::part() is rewritten only on a selector that names the owner, and exportparts keeps exported names', () => {
  const input = [
    '<lr-sample-panel size="m" exportparts="close__button"></lr-sample-panel>',
    '<style>',
    '  lr-sample-panel::part(close__button) { color: red; }',
    '  my-card::part(close__button) { color: red; }',
    '  .card::part(close__button) { color: red; }',
    '  ::part(close__button) { color: red; }',
    '</style>',
    '',
  ].join('\n');
  const result = run(input, 'parts.html');
  const lines = result.content.split('\n');
  assert.equal(lines[0], '<lr-sample-panel size="m" exportparts="close-button:close__button"></lr-sample-panel>');
  assert.equal(lines[2], '  lr-sample-panel::part(close-button) { color: red; }');
  assert.deepEqual(lines.slice(3, 6), input.split('\n').slice(3, 6), 'forwarded or unowned parts are reported, not renamed');
  assert.deepEqual(codesOf(result.warnings), ['4 RENAME_REVIEW', '5 RENAME_REVIEW', '6 RENAME_REVIEW']);
});

test('a custom property moves only when no nested component can lose or gain the value', () => {
  const input = [
    '<lr-sample-panel size="m" style="--lr-shared-gap: 1px; --lr-panel-bg: red"></lr-sample-panel>',
    '<style>lr-sample-panel { --lr-shared-gap: 4px; } :root { --lr-panel-bg: white; }</style>',
    "el.style.setProperty('--lr-panel-bg', 'blue');",
    '',
  ].join('\n');
  const result = run(input, 'vars.html');
  assert.equal(
    result.content,
    [
      '<lr-sample-panel size="m" style="--lr-shared-gap: 1px; --lr-sample-panel-background: red"></lr-sample-panel>',
      '<style>lr-sample-panel { --lr-shared-gap: 4px; } :root { --lr-sample-panel-background: white; }</style>',
      "el.style.setProperty('--lr-sample-panel-background', 'blue');",
      '',
    ].join('\n'),
  );
  assert.deepEqual(codesOf(result.warnings), ['1 RENAME_REVIEW', '2 RENAME_REVIEW']);
});

test('an inverted boolean is rewritten only where a static value reaches the element as an attribute', () => {
  const tag = '<lr-sample-panel size="m" arrow="false"></lr-sample-panel>';
  for (const file of ['page.html', 'page.md']) assert.match(run(`${tag}\n`, file).content, /<lr-sample-panel size="m" without-arrow>/);
  assert.match(run(`html\`${tag}\`;\n`, 'lit.ts').content, /<lr-sample-panel size="m" without-arrow>/);
  const cases = [
    ['untagged.ts', `const markup = \`${tag}\`;\n`],
    ['view.jsx', `const v = ${tag};\n`],
    ['view.tsx', 'const v = <lr-sample-panel size="m" arrow="" />;\n'],
    ['view.vue', `<template>${tag}</template>\n`],
    ['view.svelte', `${tag}\n`],
    ['view.mdx', `${tag}\n`],
  ];
  for (const [file, input] of cases) {
    const result = run(input, file);
    assert.equal(result.content, input, `${file} must not invert a string that may be assigned as a property`);
    assert.deepEqual(codesOf(result.warnings).map((entry) => entry.split(' ')[1]), ['POLARITY_REVIEW'], file);
  }
});

test('Angular bindings are renamed; opaque object bindings are reported, Lit ref() is not', () => {
  const angular = '<lr-sample-panel size="m" [attr.heading-text]="t" [headingText]="t" (lr-panel-open-change)="o()"></lr-sample-panel>\n';
  assert.equal(
    run(angular, 'panel.component.html').content,
    '<lr-sample-panel size="m" [attr.heading]="t" [heading]="t" (lr-open-change)="o()"></lr-sample-panel>\n',
  );
  const opaque = [
    ['lit.ts', 'html`<lr-sample-panel size="m" ${spread(props)}></lr-sample-panel>`;\n'],
    ['view.vue', '<template><lr-sample-panel size="m" v-on="handlers"></lr-sample-panel></template>\n'],
    ['view.svelte', '<lr-sample-panel size="m" {...rest}></lr-sample-panel>\n'],
  ];
  for (const [file, input] of opaque) assert.deepEqual(codesOf(run(input, file).warnings), ['1 DYNAMIC_VALUE_REVIEW'], file);
  assert.deepEqual(run('html`<lr-sample-panel size="m" ${ref(this.panel)}></lr-sample-panel>`;\n', 'lit.ts').warnings, []);
  assert.deepEqual(run('html`<lr-sample-panel size="m" ${ ref(this.panel) }></lr-sample-panel>`;\n', 'lit.ts').warnings, []);
  assert.deepEqual(
    codesOf(run('html`<lr-sample-panel size="m" ${spread({ heading: `${a} ${b}` })}></lr-sample-panel>`;\n', 'lit.ts').warnings),
    ['1 DYNAMIC_VALUE_REVIEW'],
  );
  // Spread syntax inside a named property value or quoted literal is not an element spread.
  assert.deepEqual(run('html`<lr-sample-panel size="m" .data=${{ ...base }} heading="use {...props}"></lr-sample-panel>`;\n', 'lit.ts').warnings, []);
});

test('nested Lit string interpolations and expressions on named attributes never trigger DYNAMIC_VALUE_REVIEW', () => {
  const copyableDeprecation = {
    tag: 'lr-commit-card',
    kind: 'property',
    name: 'copyable',
    attribute: 'copyable',
    since: '21.1.0',
    replacement: { kind: 'property', name: 'withoutCopyButton', usage: 'without-copy-button' },
    removalNotBefore: '23.0.0',
    rationale: 'Synthetic inverted boolean alias for lr-commit-card.',
  };
  const commitInventory = syntheticInventory();
  commitInventory.components.push({
    tag: 'lr-commit-card',
    registrationModule: 'src/components/agent-tools/commit-card/commit-card.ts',
    rootIncluded: true,
    optionalPeers: [],
    maturity: { status: 'stable', deprecated: null, deprecations: [copyableDeprecation] },
    surface: {
      attributes: [
        { name: 'message', property: 'message', type: 'string', reflects: false, deprecated: null, hasDefault: false },
        { name: 'copyable', property: 'copyable', type: 'boolean', reflects: false, deprecated: copyableDeprecation, hasDefault: true, default: true },
        { name: 'without-copy-button', property: 'withoutCopyButton', type: 'boolean', reflects: true, deprecated: null, hasDefault: true, default: false },
      ],
      properties: [
        { name: 'message', attribute: 'message', type: 'string', reflects: false, deprecated: null, hasDefault: false },
        { name: 'copyable', attribute: 'copyable', type: 'boolean', reflects: false, deprecated: copyableDeprecation, hasDefault: true, default: true },
        { name: 'withoutCopyButton', attribute: 'without-copy-button', type: 'boolean', reflects: true, deprecated: null, hasDefault: true, default: false },
      ],
      slots: [],
      events: [],
      parts: [],
      cssProperties: [],
      cssStates: [],
      methods: [],
    },
  });
  const commitLedger = syntheticLedger();
  commitLedger.profiles[0].renames.unshift(
    { tag: 'lr-commit-card', kind: 'attribute', from: 'copyable', to: 'without-copy-button', polarity: 'inverted' },
    { tag: 'lr-commit-card', kind: 'property', from: 'copyable', to: 'withoutCopyButton', polarity: 'inverted' },
  );
  const commitContract = buildMigrationContract(commitInventory, { renameLedger: commitLedger });
  const check = (input, file = 'card.ts') => migrateText(input, commitContract, { file, origin: 'lyra-v21' });

  const clean = [
    ['quoted-two-interpolations', 'html`<lr-commit-card message="${a}: ${b}"></lr-commit-card>`;\n'],
    ['quoted-inner-double-quotes', 'html`<lr-commit-card message="${a || "none"} ${b || "other"} ${c}"></lr-commit-card>`;\n'],
    ['quoted-inner-angle-and-braces', 'html`<lr-commit-card message="${a ? "x > y" : "{not-a-spread}"} ${b}"></lr-commit-card>`;\n'],
    ['quoted-escaped-quotes', 'html`<lr-commit-card message="\\"${a}\\" and \\"${b}\\""></lr-commit-card>`;\n'],
    ['quoted-single-nested-apostrophe', "html`<lr-commit-card message='${`don't ${a}`} ${b}'></lr-commit-card>`;\n"],
    ['attr-template-two-interpolations', 'html`<lr-commit-card message=${`${a}: ${b}`}></lr-commit-card>`;\n'],
    ['prop-template-two-interpolations', 'html`<lr-commit-card .message=${`${a}: ${b}`}></lr-commit-card>`;\n'],
    ['attr-template-prefix-two', 'html`<lr-commit-card message=${`feat: ${scope} — ${title}`}></lr-commit-card>`;\n'],
    ['prop-template-prefix-two', 'html`<lr-commit-card .message=${`feat: ${scope} — ${title}`}></lr-commit-card>`;\n'],
    ['prop-variable', 'html`<lr-commit-card .message=${msg}></lr-commit-card>`;\n'],
    ['prop-concat', "html`<lr-commit-card .message=${a + ': ' + b}></lr-commit-card>`;\n"],
    ['prop-ternary-templates', 'html`<lr-commit-card .message=${ok ? `${a} ${b}` : `${c} ${d}`}></lr-commit-card>`;\n'],
    ['prop-escaped-backticks', 'html`<lr-commit-card .message=${`\\`${a}\\` and \\${literal} ${b}`}></lr-commit-card>`;\n'],
    ['prop-nested-braces-in-call', 'html`<lr-commit-card .message=${`${fn({ k: 1 })}: ${b}`}></lr-commit-card>`;\n'],
    ['prop-object-value', 'html`<lr-commit-card .meta=${{ k: 1 }}></lr-commit-card>`;\n'],
    ['prop-comment-with-brace', 'html`<lr-commit-card .message=${/* } */ `${a} ${b}`}></lr-commit-card>`;\n'],
    ['prop-self-closing', 'html`<lr-commit-card .message=${`${a} ${b}`}/>`;\n'],
    ['jsx-template-prop', 'const view = <lr-commit-card message={`${a}: ${b}`} />;\n', 'card.tsx'],
  ];
  for (const [label, input, file = 'card.ts'] of clean) {
    for (const origin of ['lyra-v21', 'lyra-v26', null]) {
      const result = migrateText(input, commitContract, origin ? { file, origin } : { file });
      assert.deepEqual(result.warnings, [], `${label} (${origin ?? 'default'}): ${JSON.stringify(result.warnings)}`);
      assert.equal(result.content, input, `${label} (${origin ?? 'default'})`);
    }
  }

  // A slash inside an interpolated expression must not truncate parsing of following attributes.
  const withRename = check('html`<lr-commit-card .message=${`${a} / ${b}`} copyable="false"></lr-commit-card>`;\n');
  assert.equal(withRename.content, 'html`<lr-commit-card .message=${`${a} / ${b}`} without-copy-button></lr-commit-card>`;\n');
  assert.deepEqual(withRename.warnings, []);

  // Real object spreads and Lit element bindings remain flagged alongside interpolated attributes.
  const flagged = [
    ['lit-spread', 'html`<lr-commit-card .message=${`${a}: ${b}`} ${spread(props)}></lr-commit-card>`;\n', 'card.ts'],
    ['lit-spread-nested', 'html`<lr-commit-card ${spread({ copyable: true, message: `${a} ${b}` })}></lr-commit-card>`;\n', 'card.ts'],
    ['jsx-spread', 'const view = <lr-commit-card message={`${a}: ${b}`} {...props} />;\n', 'card.tsx'],
    ['vue-vbind', '<template><lr-commit-card v-bind="props"></lr-commit-card></template>\n', 'card.vue'],
  ];
  for (const [label, input, file] of flagged) {
    assert.deepEqual(codesOf(check(input, file).warnings), ['1 DYNAMIC_VALUE_REVIEW'], label);
  }
});

test('an attribute selector follows a rename only when the new attribute reflects', () => {
  const unreflected = syntheticInventory();
  for (const section of ['attributes', 'properties']) panelOf(unreflected).surface[section].find((member) => member.name === 'heading').reflects = false;
  const unreflectedContract = buildMigrationContract(unreflected, { renameLedger: ledger });
  const input = 'lr-sample-panel[heading-text] { font-weight: bold; }\n';
  assert.equal(run(input, 'a.css').content, 'lr-sample-panel[heading] { font-weight: bold; }\n');
  const result = run(input, 'a.css', unreflectedContract);
  assert.equal(result.content, input);
  assert.deepEqual(codesOf(result.warnings), ['1 RENAME_REVIEW']);
});

test('deprecated default-slot use and slot content are reported on direct children only', () => {
  const input = [
    '<lr-sample-other>',
    '  <span>unslotted</span>',
    '  <span slot="content">named</span>',
    '  <div><span>nested</span></div>',
    '</lr-sample-other>',
    '<lr-sample-panel size="m">',
    '  <lr-icon name="a"></lr-icon>',
    '  <div><lr-icon name="nested"></lr-icon></div>',
    '  <lr-icon slot="start" name="b"></lr-icon>',
    '</lr-sample-panel>',
    '',
  ].join('\n');
  const result = run(input, 'slots.html');
  assert.equal(result.content, input);
  assert.deepEqual(describeWarnings(result.warnings), [
    '2:4 DEPRECATED_MEMBER_REVIEW ',
    '4:4 DEPRECATED_MEMBER_REVIEW ',
    '7:4 DEPRECATED_CONTENT_REVIEW lr-icon',
  ]);
  const allowList = syntheticLedger();
  allowList.profiles[0].slotContent[0] = { tag: 'lr-sample-panel', slot: '', allow: ['lr-icon'], summary: 'Only icons belong in the default slot of this panel.' };
  const allowResult = run(input, 'slots.html', buildMigrationContract(inventory, { renameLedger: allowList }));
  assert.deepEqual(codesOf(allowResult.warnings).filter((entry) => entry.endsWith('CONTENT_REVIEW')), ['8 DEPRECATED_CONTENT_REVIEW']);
});

test('acknowledgements name the code, cover a whole opening tag, work in Lit templates and never go stale silently', () => {
  const input = [
    'const view = html`',
    '  <!-- lyra-migrate-reviewed: DETAIL_SHAPE_REVIEW:lr-close -->',
    '  <section',
    '    class="shell"',
    '    @lr-close=${this.onClose}',
    '  ></section>',
    '  <!-- lyra-migrate-reviewed: NAME_GAINED_OWNER_REVIEW:lr-close -->',
    '  <section @lr-close=${this.onClose}></section>',
    '  <section @lr-close=${this.onClose}></section> <!-- lyra-migrate-reviewed: RENAME_REVIEW:lr-close -->',
    '  <!-- lyra-migrate-reviewed: lr-close -->',
    '  <!-- <lr-sample-panel heading-text="x"> inside a comment -->',
    '`;',
    '',
  ].join('\n');
  const result = run(input, 'ack.ts');
  assert.equal(result.content, input, 'names inside HTML comments in a Lit template never change');
  assert.equal(result.acknowledged, 2);
  assert.deepEqual(describeWarnings(result.warnings), [
    '5:6 NAME_GAINED_OWNER_REVIEW lr-close',
    '8:13 DETAIL_SHAPE_REVIEW lr-close',
    '9:13 DETAIL_SHAPE_REVIEW lr-close',
    '9:13 NAME_GAINED_OWNER_REVIEW lr-close',
    '9:54 UNUSED_ACKNOWLEDGEMENT RENAME_REVIEW:lr-close',
    '10:8 UNUSED_ACKNOWLEDGEMENT lr-close',
  ]);
});

test('HTML comment boundaries keep following live markup and review acknowledgements visible', () => {
  const comments = [
    ['normal', '<!-- <lr-sample-panel heading-text="hidden"></lr-sample-panel> -->\n'
      + '<!-- lyra-migrate-reviewed: DETAIL_SHAPE_REVIEW:lr-close-->\n'],
    ['bang', '<!-- <lr-sample-panel heading-text="hidden"></lr-sample-panel> --!>\n'
      + '<!-- lyra-migrate-reviewed: DETAIL_SHAPE_REVIEW:lr-close--!>\n'],
  ];
  for (const file of ['comments.html', 'comments.ts']) {
    for (const [label, comment] of comments) {
      const markup = comment
        + '<section @lr-close=${this.onClose}></section>\n'
        + '<lr-sample-panel heading-text="visible"></lr-sample-panel>';
      const input = file.endsWith('.ts') ? 'const view = html`' + markup + '`;' : markup;
      const result = run(input, file);
      assert.ok(result.content.includes('heading-text="hidden"'), `${file} ${label}: comment content`);
      assert.ok(!result.content.includes('heading-text="visible"'), `${file} ${label}: live attribute`);
      assert.equal(result.acknowledged, 1, `${file} ${label}: acknowledgement`);
      assert.deepEqual(codesOf(result.warnings), ['3 NAME_GAINED_OWNER_REVIEW']);
    }
    for (const comment of ['<!-->', '<!--->']) {
      const markup = comment + '<lr-sample-panel heading-text="visible"></lr-sample-panel>';
      const input = file.endsWith('.ts') ? 'const view = html`' + markup + '`;' : markup;
      const result = run(input, file);
      assert.ok(!result.content.includes('heading-text="visible"'), `${file} ${comment}: live attribute`);
    }
  }
});

test('text quotes and multi-line attributes before a tag do not change how it migrates', () => {
  const panel = '<lr-sample-panel heading-text="visible"></lr-sample-panel>';
  for (const file of ['a.html', 'a.vue', 'a.svelte', 'a.jsx', 'a.tsx']) {
    const alone = run(panel, file);
    assert.equal(alone.changes.some((entry) => entry.action === 'insert-default'), true);
    for (const before of ['<p>24" monitor</p>', "<p>Users' settings</p>", '<div\n  class="card\n    featured">']) {
      const result = run(before + panel, file);
      assert.equal(result.content, before + alone.content, file);
      assert.equal(result.warnings.length, alone.warnings.length);
    }
  }
  const source = `const html = '<lr-sample-panel heading-text="' + text + '"></lr-sample-panel>';`;
  const split = run(source, 'a.js');
  assert.equal(split.content, source);
  assert.ok(split.warnings.some((entry) => /split across strings/.test(entry.message)));
});

test('scanning stays linear in the size of the input', () => {
  const unit = fixture('component.input.html');
  const text = unit.repeat(Math.ceil(400_000 / unit.length));
  const prose = `<p>${'Prose with lr-sample-panel, --lr-shared-gap and no braces at all. '.repeat(6000)}</p>\n`;
  const line = 'f(/[/,"<lr-sample-panel class="x"></lr-sample-panel>"/* a *//* b */);'.repeat(6000);
  for (const [file, input] of [['line.js', line], ['large.html', text], ['prose.html', prose], ['large.css', fixture('component.input.css').repeat(400)]]) {
    const started = performance.now();
    run(input, file);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 3000, `${file} (${input.length} characters) took ${Math.round(elapsed)} ms`);
  }
});
