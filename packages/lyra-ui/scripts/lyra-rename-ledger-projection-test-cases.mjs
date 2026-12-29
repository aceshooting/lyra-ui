import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { buildLyraRenameReference } from './build-llms.mjs';
import {
  createRenameProfiles,
  emptyRenameLedger,
  emptyRenameProjection,
  projectRenameLedger,
  validateRenameLedger,
  validateRenameLedgerShape,
} from './lyra-rename-ledger.mjs';
import { buildMigrationContract, createMigrationRuntimeInventory, migrateText } from './migrate-wa.mjs';
import {
  assertFinding,
  fixture,
  inventory,
  invertedDefaultFixture,
  ledger,
  readJson,
  rename,
  run,
  scriptDir,
  syntheticInventory,
  syntheticLedger,
} from './lyra-rename-ledger-test-fixtures.mjs';

test('the projection records who exposes each old and new name, start versions and reflection', () => {
  const projection = projectRenameLedger(ledger, inventory);
  const profile = projection.profiles[0];
  assert.deepEqual(profile.exposure.event['lr-item-click'], ['lr-sample-other', 'lr-sample-panel']);
  assert.deepEqual(profile.exposure.event['lr-close'], ['lr-sample-other', 'lr-sample-panel']);
  assert.deepEqual(profile.exposure.event['lr-open-change'], ['lr-sample-panel']);
  assert.deepEqual(profile.exposure.part.body, ['lr-sample-other', 'lr-sample-panel']);
  assert.deepEqual(profile.exposure.part['panel-body'], ['lr-sample-panel']);
  assert.deepEqual(profile.exposure['css-property']['--lr-panel-bg'], ['lr-sample-panel']);
  assert.equal(rename(profile, 'attribute', 'heading-text').reflects, true);
  assert.equal(rename(profile, 'attribute', 'arrow').reflects, false);
  assert.ok(profile.renames.every((entry) => entry.since === '21.1.0'));
  assert.ok([...profile.defaults, ...profile.detailChanges, ...profile.slotContent].every((entry) => entry.since === '22.0.0'));
  assert.deepEqual(
    profile.reviews.map((entry) => [entry.name, entry.replacement, entry.removalNotBefore]),
    [
      ['lr-sample-legacy', '<lr-sample-panel>', '23.0.0'],
      ['', 'slot="content"', '23.0.0'],
      ['compact', 'size="s"', '23.0.0'],
      ['refresh', 'reload()', '23.0.0'],
      ['compact', 'size="s"', '23.0.0'],
    ],
  );
  const lookup = createRenameProfiles(projection).get('lyra-v21');
  assert.equal(lookup.isGlobal('event', 'lr-panel-open-change'), true, 'no one else dispatches either name');
  assert.equal(lookup.isGlobal('event', 'lr-panel-close'), false, 'lr-sample-other already dispatches lr-close');
  assert.deepEqual(lookup.targetKeepers('event', 'lr-panel-close', 'lr-close'), ['lr-sample-other']);
  assert.equal(lookup.isGlobal('event', 'lr-item-click'), false, 'lr-sample-other still dispatches it');
  assert.deepEqual(lookup.sourceKeepers('event', 'lr-item-click', 'lr-item-activate'), ['lr-sample-other']);
  assert.deepEqual(lookup.gainedOwners('event', 'lr-close'), ['lr-sample-panel']);
  assert.deepEqual(lookup.gainedOwners('event', 'lr-open-change'), [], 'a fresh name gains no one from anyone');
  assert.equal(lookup.isGlobal('css-property', '--lr-panel-bg'), true);
  assert.equal(lookup.isGlobal('css-property', '--lr-shared-gap'), false);
  assert.equal(lookup.isGlobal('attribute', 'arrow'), false, 'attributes are always owner-scoped');
  assert.deepEqual(validateRenameLedgerShape(emptyRenameProjection(), { projected: true }), []);
});

test('entries newer than the installed release are withheld', () => {
  const projection = projectRenameLedger(ledger, inventory);
  const total = ['renames', 'defaults', 'detailChanges', 'reviews', 'slotContent']
    .reduce((sum, list) => sum + projection.profiles[0][list].length, 0);
  assert.equal(createRenameProfiles(projection, { lyraVersion: '21.0.0' }).get('lyra-v21').skipped.length, total);
  assert.equal(createRenameProfiles(projection, { lyraVersion: '21.0.0' }).get('lyra-v21').isEmpty, true);
  const early = createRenameProfiles(projection, { lyraVersion: '21.1.0' }).get('lyra-v21');
  assert.deepEqual(early.skipped.map((entry) => entry.list).sort(), ['defaults', 'detailChanges', 'slotContent']);
  assert.equal(createRenameProfiles(projection, { lyraVersion: '22.0.0' }).get('lyra-v21').skipped.length, 0);
  assert.throws(() => createRenameProfiles(projection, { lyraVersion: 'latest' }), /Invalid Lyra version/);

  const earlyContract = buildMigrationContract(inventory, { renameLedger: ledger, lyraVersion: '21.1.0' });
  const result = run('<lr-sample-panel heading-text="x"></lr-sample-panel>\n<div @lr-close=${a}></div>\n', 'early.html', earlyContract);
  assert.equal(result.content, '<lr-sample-panel heading="x"></lr-sample-panel>\n<div @lr-close=${a}></div>\n', 'no default inserted');
  assert.ok(!result.warnings.some((entry) => entry.warningCode === 'DETAIL_SHAPE_REVIEW'), 'no detail change before 22.0.0');
});

test('an inverted rename waits for its companion default change', () => {
  const { target, renames } = invertedDefaultFixture();
  const projection = projectRenameLedger(renames, target);
  const early = createRenameProfiles(projection, { lyraVersion: '21.1.0' }).get('lyra-v21');
  assert.equal(early.renameFor('lr-sample-panel', 'attribute', 'arrow'), null);
  assert.equal(early.renameFor('lr-sample-panel', 'property', 'arrow'), null);
  const earlyContract = buildMigrationContract(target, { renameLedger: renames, lyraVersion: '21.1.0' });
  const input = '<lr-sample-panel size="m" arrow></lr-sample-panel>\n';
  assert.equal(run(input, 'early.html', earlyContract).content, input);
});

test('a preserved inverted default never changes an explicit value on a second pass', () => {
  const { target, renames } = invertedDefaultFixture();
  const runContract = buildMigrationContract(target, { renameLedger: renames, lyraVersion: '22.0.0' });
  for (const attribute of ['arrow', 'arrow="true"', 'arrow="false"', '']) {
    const input = `<lr-sample-panel size="m" ${attribute}></lr-sample-panel>\n`;
    const once = run(input, 'inverted.html', runContract);
    const twice = run(once.content, 'inverted.html', runContract);
    assert.equal(twice.content, once.content, attribute || 'absent');
    if (attribute) {
      assert.equal(once.content, input, 'keep an explicit alias until reviewed');
      assert.ok(once.warnings.some((entry) => entry.warningCode === 'POLARITY_REVIEW'));
    }
  }
});

test('inverting a boolean does not normalize a literal false that the converter treats as true', () => {
  for (const value of ['FALSE', ' false', 'false ']) {
    const input = `<lr-sample-panel size="m" arrow="${value}"></lr-sample-panel>\n`;
    const result = run(input, 'literal.html');
    assert.equal(result.content, input, value);
    assert.ok(result.warnings.some((entry) => entry.warningCode === 'POLARITY_REVIEW'));
  }
});

test('the packaged projection fails closed when tampered with', () => {
  const projection = projectRenameLedger(ledger, inventory);
  const missingExposer = structuredClone(projection);
  missingExposer.profiles[0].exposure.event['lr-item-click'] = ['lr-sample-other'];
  assert.throws(() => createRenameProfiles(missingExposer), /exposure\.event\.lr-item-click must include lr-sample-panel/);
  const missingTarget = structuredClone(projection);
  delete missingTarget.profiles[0].exposure.event['lr-close'];
  assert.throws(() => createRenameProfiles(missingTarget), /exposure\.event\.lr-close is missing/);
  const extraName = structuredClone(projection);
  extraName.profiles[0].exposure.part.base = ['lr-sample-panel'];
  assert.throws(() => createRenameProfiles(extraName), /records unreferenced name base/);
  const noReplacement = structuredClone(projection);
  delete noReplacement.profiles[0].reviews[0].replacement;
  assert.throws(() => createRenameProfiles(noReplacement), /replacement text missing/);
  const noSince = structuredClone(projection);
  delete noSince.profiles[0].renames[0].since;
  assert.throws(() => createRenameProfiles(noSince), /since must be a version/);

  const runtime = createMigrationRuntimeInventory(inventory, { renameLedger: ledger });
  assert.deepEqual(runtime.lyraRenames, projection);
  assert.equal(buildMigrationContract(runtime).renameProfiles.get('lyra-v21').data.renames.length, 12);
  const missing = structuredClone(runtime);
  delete missing.lyraRenames;
  assert.throws(() => buildMigrationContract(missing), /rename ledger must be an object/);
  assert.throws(() => buildMigrationContract(runtime, { renameLedger: ledger }), /carries its own rename projection/);
  assert.throws(
    () => createMigrationRuntimeInventory(inventory, { renameLedger: { ...ledger, profiles: [] } }),
    /profiles must be exactly lyra-v21/,
  );
});

test('an inventory built without a ledger has empty rename profiles', () => {
  const plain = buildMigrationContract(inventory);
  assert.equal(plain.renameProfiles.get('lyra-v21').isEmpty, true);
  const input = fixture('component.input.html');
  const result = migrateText(input, plain, { file: 'component.html', origin: 'lyra-v21' });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('the migration reference is generated from the ledger and its deprecation records', () => {
  const reference = buildLyraRenameReference(ledger, inventory).join('\n');
  assert.match(reference, /## Migrating from Lyra 21 to Lyra 22 \(`--origin=lyra-v21`\)/);
  // Renames ship in Lyra 21 minors, so the reference never tells a reader to wait for Lyra 22.
  assert.match(reference, /Lyra 21 minor releases and Lyra 22 rename some Lyra-only attributes/);
  assert.match(reference, /Run the CLI of the installed package after upgrading, within Lyra 21 or to Lyra 22\. It\napplies only the entries the installed release ships/);
  assert.doesNotMatch(reference, /Upgrade to Lyra 22 first/);
  assert.match(reference, /\| Component \| Kind \| Deprecated name \| New name \| Handling \|/);
  assert.match(reference, /npx --package @aceshooting\/lyra-ui lyra-ui-migrate --origin=lyra-v21 --diff src > lyra-v21\.patch/);
  assert.match(reference, /`lyra-migrate-reviewed: CODE:name`/);
  assert.match(reference, /\| `RENAME_TARGET_SHARED_REVIEW` \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| attribute \| `arrow` \| `without-arrow` \| Inverted boolean: static HTML and Lit attributes rewritten, everything else reported \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| attribute \| `heading-text` \| `heading` \| Rewritten where the component is proven \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| event \| `lr-panel-close` \| `lr-close` \| Rewritten where the reach is unchanged, otherwise reported \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| `size` \| `size="s"` \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| `lr-close` \| the detail is now an object \{ reason \} instead of the reason string\. \|/);
  assert.match(reference, /\| `<lr-sample-legacy>` \| component \| `lr-sample-legacy` \| `<lr-sample-panel>` \|/);
  assert.match(reference, /\| `<lr-sample-other>` \| slot \| \(default slot\) \| `slot="content"` \|/);
  assert.match(reference, /\| `<lr-sample-panel>` \| default \| `<lr-icon>` \| An icon in the default slot is deprecated; move it to the start slot\. \|/);
  const plainInventory = readJson(path.join(scriptDir, 'fixtures', 'migrate-wa', 'inventory.json'));
  assert.match(buildLyraRenameReference(emptyRenameLedger(), plainInventory).join('\n'), /No Lyra 21 names are scheduled to change yet\./);
});

test('property changes are optional, versioned, validated and reported without rewriting values', () => {
  const target = syntheticInventory();
  const inputLedger = syntheticLedger();
  assert.equal(validateRenameLedgerShape(inputLedger).length, 0, 'older profiles omit the new optional field');
  inputLedger.profiles[0].propertyChanges = [{
    tag: 'lr-sample-panel', property: 'heading',
    summary: 'Use string heading values; numeric JavaScript assignments need explicit conversion.',
  }];
  assert.deepEqual(validateRenameLedger(inputLedger, { inventory: target }), []);
  const projection = projectRenameLedger(inputLedger, target);
  assert.equal(projection.profiles[0].propertyChanges[0].since, '22.0.0');
  assert.equal(createRenameProfiles(projection, { lyraVersion: '21.2.0' }).get('lyra-v21').data.propertyChanges.length, 0);
  assert.equal(createRenameProfiles(projection, { lyraVersion: '22.0.0' }).get('lyra-v21').data.propertyChanges.length, 1);
  const runtime = buildMigrationContract(target, { renameLedger: inputLedger });
  const numericLevelExpression = '${numericLevel}';
  const source = `document.querySelector('lr-sample-panel').heading = numericLevel;
const panel = document.querySelector('lr-sample-panel');
panel.heading = 3;
html\`<lr-sample-panel .heading=${numericLevelExpression}></lr-sample-panel>\`;
`;
  assert.ok(source.includes('.heading=${numericLevel}>'), 'Lit property fixture keeps its expression literal');
  const result = run(source, 'property.ts', runtime);
  assert.equal(result.content, source);
  assert.equal(result.warnings.filter((entry) => entry.warningCode === 'PROPERTY_CHANGE_REVIEW').length, 3);
  const htmlOnly = run('<lr-sample-panel heading="3"></lr-sample-panel>', 'property.html', runtime);
  assert.equal(htmlOnly.warnings.filter((entry) => entry.warningCode === 'PROPERTY_CHANGE_REVIEW').length, 0);
  assert.deepEqual(run(source, 'property.ts', runtime).warnings, result.warnings);
  const reference = buildLyraRenameReference(inputLedger, target);
  assert.match(reference.join('\n'), /Semantic change.*reported, never rewritten/);
  inputLedger.profiles[0].propertyChanges[0].property = 'missingProperty';
  assertFinding(validateRenameLedger(inputLedger, { inventory: target }), /property is not on the public surface/);
});

test('a preserved default honors explicit aliases from a later deprecation cohort', () => {
  const { target, renames } = invertedDefaultFixture();
  const split = emptyRenameLedger();
  split.profiles[0].defaults = [{ tag: 'lr-sample-panel', attribute: 'without-arrow', value: true }];
  split.profiles[1].renames = renames.profiles[0].renames.filter((entry) => entry.from === 'arrow');
  const stamp = (value) => {
    if (!value || typeof value !== 'object') return;
    if (value.tag === 'lr-sample-panel' && value.name === 'arrow' && value.kind === 'property') {
      value.since = '22.0.0';
      value.removalNotBefore = '24.0.0';
    }
    for (const child of Object.values(value)) stamp(child);
  };
  stamp(target);
  const runtime = buildMigrationContract(target, { renameLedger: split, lyraVersion: '22.0.0' });
  assert.deepEqual(runtime.renameProfiles.get('lyra-v21').defaultAliasesFor('lr-sample-panel', 'without-arrow'), ['without-arrow', 'arrow']);
  for (const attribute of ['arrow', 'arrow="true"', 'arrow="false"', 'without-arrow', 'arrow without-arrow', 'arrow="false" without-arrow="false"']) {
    const source = `<lr-sample-panel ${attribute}></lr-sample-panel>`;
    assert.equal(run(source, 'explicit.html', runtime).content, source, attribute);
  }
  for (const binding of ['.arrow=${showArrow}', '?arrow=${showArrow}', '.withoutArrow=${hideArrow}']) {
    const source = `html\`<lr-sample-panel ${binding}></lr-sample-panel>\`;`;
    assert.equal(run(source, 'explicit.ts', runtime).content, source, binding);
  }
  const absent = run('<lr-sample-panel></lr-sample-panel>', 'absent.html', runtime);
  assert.match(absent.content, /<lr-sample-panel without-arrow>/);
  assert.equal(run(absent.content, 'absent.html', runtime).content, absent.content);
});
