import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRenameLedger } from './check-migration-coverage.mjs';
import { buildLyraRenameReference } from './build-llms.mjs';
import {
  LYRA_RENAME_ORIGINS,
  createRenameProfiles,
  emptyRenameLedger,
  mirroredMembers,
  projectRenameLedger,
  validateRenameLedger,
} from './lyra-rename-ledger.mjs';
import {
  MIGRATION_ORIGINS,
  buildMigrationContract,
  createMigrationRuntimeInventory,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  inventory,
  invertedDefaultFixture,
  ledger,
  panelOf,
  rename,
  sampleDetailFields,
  sharedTokens,
  syntheticInventory,
  syntheticLedger,
} from './lyra-rename-ledger-test-fixtures.mjs';

function mutated(edit, options = {}) {
  const copy = syntheticLedger();
  edit(copy.profiles[0], copy);
  return validateRenameLedger(copy, { inventory, ...options });
}

test('the checked-in ledger is valid and complete against the checked-in inventory', () => {
  const checkedLedger = readRenameLedger();
  assert.deepEqual(
    validateRenameLedger(checkedLedger, { inventory: checkedInventory, exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext, requireCoverage: true, sharedTokens }),
    [],
  );
  assert.deepEqual(checkedLedger.profiles.map((profile) => profile.origin), [...LYRA_RENAME_ORIGINS]);
  assert.deepEqual(LYRA_RENAME_ORIGINS, ['lyra-v21', 'lyra-v22', 'lyra-v25', 'lyra-v26', 'lyra-v31', 'lyra-v32', 'lyra-v38']);
  assert.ok(!MIGRATION_ORIGINS.includes('lyra-v7') && MIGRATION_ORIGINS.includes('lyra-v21'));
  assert.deepEqual(validateRenameLedger(emptyRenameLedger(), { inventory: checkedInventory }), []);
});

test('the synthetic ledger covers every rename kind, review kind, default, detail change and slot content', () => {
  assert.deepEqual(validateRenameLedger(ledger, { inventory, requireCoverage: true }), []);
  const profile = ledger.profiles[0];
  assert.deepEqual(
    [...new Set(profile.renames.map((entry) => entry.kind))].sort(),
    ['attribute', 'css-property', 'event', 'part', 'property', 'slot'],
  );
  assert.deepEqual(
    [...new Set(profile.reviews.map((entry) => entry.kind))].sort(),
    ['attribute', 'component', 'method', 'property', 'slot'],
  );
  assert.ok(profile.reviews.some((entry) => entry.kind === 'slot' && entry.name === ''), 'a default-slot review');
  assert.equal(profile.defaults.length, 1);
  assert.equal(profile.detailChanges.length, 1);
  assert.equal(profile.slotContent.length, 1);
});

test('the ledger schema fails closed on malformed entries', () => {
  const cases = [
    [(profile) => { profile.renames[0].guess = true; }, /unknown key\(s\) guess/],
    [(profile) => { rename(profile, 'event', 'lr-item-click').kind = 'method'; }, /kind must be one of/],
    [(profile) => { rename(profile, 'event', 'lr-item-click').polarity = 'inverted'; }, /only attribute and property renames can invert polarity/],
    [(profile) => { rename(profile, 'attribute', 'heading-text').to = 'heading-text'; }, /from and to must differ/],
    [(profile) => { rename(profile, 'event', 'lr-item-click').to = 'item-activate'; }, /valid event name/],
    [(profile) => { rename(profile, 'slot', 'title').to = ''; }, /the default slot can be reviewed but not renamed/],
    [(profile) => { profile.renames.reverse(); }, /renames must be sorted/],
    [(profile) => { profile.renames.push(structuredClone(profile.renames.at(-1))); }, /duplicate entry/],
    [(profile) => { profile.detailChanges[0].mirror = 'other'; }, /mirror must be the event name without its lr- prefix/],
    [(profile) => { profile.detailChanges[0].summary = 'short'; }, /summary must be a single-line description/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields[1].role = 'settled'; }, /role must match whether the event is a request event/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields[0].relation = 'universal'; }, /relation must be equal or inverse/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields[1].notice = '/** inverse wording without a deprecated tag */'; }, /exact deprecation JSDoc/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields[0].observedIn = '21.2.0'; }, /earliest verified packed observation, 22.0.0/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields[0].removedIn = '23.0.0'; }, /separately authorized actual 24.0.0 retirement/],
    [(profile) => { profile.detailFields = sampleDetailFields(); profile.detailFields.reverse(); }, /detailFields must be sorted/],
    [(_profile, root) => { root.profiles[0].detailFields = sampleDetailFields(); root.profiles[1].detailFields = sampleDetailFields().slice(0, 1); }, /must preserve the same verified field exposures/],
    [(profile) => { profile.defaults[0].value = false; }, /value must be a string, a finite number, or true/],
    [(profile) => { profile.slotContent[0].allow = ['lr-sample-item']; }, /needs exactly one of report/],
    [(profile) => { profile.slotContent[0].report = ['lr-icon', 'img']; }, /must be a sorted, unique list/],
    [(profile) => { delete profile.slotContent; }, /slotContent must be an array/],
    [(profile) => { profile.aliasRemovalMajor = 24; }, /aliasRemovalMajor must be 23/],
    [(profile) => { profile.reviews[0].name = 'lr-other'; }, /a component review must name its own tag/],
    [(_profile, root) => { root.profiles.push({ ...root.profiles[0], origin: 'lyra-v22' }); }, /profiles must be exactly lyra-v21/],
    [(_profile, root) => { root.extra = true; }, /rename ledger has unknown key\(s\) extra/],
  ];
  for (const [edit, pattern] of cases) assertFinding(mutated(edit), pattern);
});

test('a rename target that is itself renamed is rejected, because a rerun would rewrite it again', () => {
  assertFinding(mutated((profile) => { rename(profile, 'attribute', 'heading-text').to = 'arrow'; }), /target arrow is itself renamed/);
});

test('every entry must match an implemented, deprecated Lyra-only alias and its policy record', () => {
  const noRecord = syntheticInventory();
  panelOf(noRecord).maturity.deprecations = panelOf(noRecord).maturity.deprecations.filter((record) => record.name !== 'lr-item-click');
  assertFinding(validateRenameLedger(ledger, { inventory: noRecord }), /no deprecation record retires lr-item-click/);

  const notDeprecated = syntheticInventory();
  panelOf(notDeprecated).surface.parts.find((part) => part.name === 'body').deprecated = null;
  assertFinding(validateRenameLedger(ledger, { inventory: notDeprecated }), /alias body is not marked deprecated/);

  const cases = [
    [(profile) => { rename(profile, 'part', 'body').to = 'base'; }, /names a different replacement than base/],
    [(profile) => { rename(profile, 'part', 'body').to = 'missing-part'; }, /canonical name missing-part is not on the public surface/],
    [(profile) => { rename(profile, 'slot', 'title').tag = 'lr-sample-unknown'; }, /component is not in the inventory/],
    [(profile) => { profile.detailChanges[0].event = 'lr-open'; }, /event is not dispatched by lr-sample-panel/],
    [(profile) => { profile.defaults[0].value = 'm'; }, /equals the current default/],
    [(profile) => { profile.defaults[0].value = true; }, /presence insertion requires a boolean attribute/],
    [(profile) => { profile.slotContent[0].slot = 'missing'; }, /the slot is not on the public surface/],
  ];
  for (const [edit, pattern] of cases) assertFinding(mutated(edit), pattern);
});

test('a record must retire the name in the alias-removal major and start no later than the target major', () => {
  const later = syntheticInventory();
  for (const record of panelOf(later).maturity.deprecations) if (record.name === 'close__button') record.removalNotBefore = '24.0.0';
  assertFinding(validateRenameLedger(ledger, { inventory: later }), /close__button: its deprecation record must set removalNotBefore to 23\.0\.0/);

  const lateStart = syntheticInventory();
  for (const record of panelOf(lateStart).maturity.deprecations) if (record.name === 'close__button') record.since = '22.1.0';
  assertFinding(validateRenameLedger(ledger, { inventory: lateStart }), /close__button: its deprecation record must start no later than 22\.0\.0/);
});

test('mirrored Web Awesome or Shoelace names and canonical design tokens never enter the ledger', () => {
  const mirrored = syntheticInventory();
  mirrored.mappings.push({
    upstream: 'webawesome',
    upstreamTag: 'wa-sample-panel',
    targetTag: 'lr-sample-panel',
    classification: 'rewritten',
    rewrites: { attributes: [{ from: 'title-text', to: 'heading-text' }], parts: [{ from: 'x', to: 'close__button' }] },
  });
  assert.equal(mirroredMembers(mirrored).get('lr-sample-panel\u0000attribute\u0000heading-text'), 'wa-sample-panel');
  const findings = validateRenameLedger(ledger, { inventory: mirrored });
  assertFinding(findings, /rename lr-sample-panel attribute heading-text: heading-text mirrors wa-sample-panel/);

  // The migration renames an upstream event prefix without a mapping rule.
  const withEvent = syntheticInventory();
  withEvent.upstreams = { webawesome: { components: [{ tag: 'wa-sample-panel', surface: { events: [{ name: 'wa-reveal' }, { name: 'toggle' }] } }] } };
  withEvent.mappings.push({ upstream: 'webawesome', upstreamTag: 'wa-sample-panel', targetTag: 'lr-sample-panel', classification: 'rewritten', rewrites: {} });
  const events = [...mirroredMembers(withEvent).keys()].map((key) => key.split('\u0000').slice(1).join(' '));
  assert.ok(events.includes('event lr-reveal') && events.includes('event toggle') && !events.includes('event wa-reveal'), JSON.stringify(events));
  withEvent.mappings.at(-1).drift = [{ code: 'missing-event', section: 'events', member: 'wa-reveal' }];
  assert.equal([...mirroredMembers(withEvent).keys()].some((key) => key.endsWith('lr-reveal')), false, 'an event Lyra deliberately lacks is not mirrored');

  // A mirrored deprecation follows its upstream, so completeness does not demand an entry for it.
  const withoutMirroredEntry = syntheticLedger();
  withoutMirroredEntry.profiles[0].renames = withoutMirroredEntry.profiles[0].renames.filter((entry) => entry.from !== 'close__button');
  const completeness = validateRenameLedger(withoutMirroredEntry, { inventory: mirrored, requireCoverage: true });
  assert.ok(!completeness.some((finding) => /close__button/.test(finding)), JSON.stringify(completeness));

  assertFinding(
    validateRenameLedger(ledger, { inventory, sharedTokens: new Set(['--lr-shared-gap']) }),
    /--lr-shared-gap is a canonical design token/,
  );
});

test('a boolean rename must keep what an absent attribute means', () => {
  // An undeclared inversion: true-defaulting arrow becomes false-defaulting without-arrow.
  assertFinding(
    mutated((profile) => { delete rename(profile, 'attribute', 'arrow').polarity; }),
    /arrow defaults to true and without-arrow to false; declare "polarity": "inverted"/,
  );
  assertFinding(
    mutated((profile) => { rename(profile, 'attribute', 'heading-text').polarity = 'inverted'; }),
    /an inverted rename must retire a boolean for a boolean/,
  );
  // A false-defaulting name inverted onto `without-*` needs the target inserted where both are
  // absent, or unmarked elements would start showing what they used to hide.
  const falseDefault = syntheticInventory();
  for (const section of ['attributes', 'properties']) panelOf(falseDefault).surface[section].find((member) => member.name === 'arrow').default = false;
  assertFinding(validateRenameLedger(ledger, { inventory: falseDefault }), /arrow defaults to false, so the inverted rename needs a defaults entry inserting without-arrow/);
  const withCompanion = syntheticLedger();
  withCompanion.profiles[0].defaults.push({ tag: 'lr-sample-panel', attribute: 'without-arrow', value: true });
  assert.deepEqual(validateRenameLedger(withCompanion, { inventory: falseDefault }), []);
});

test('completeness is required only where asked: lint, never the build or the CLI', () => {
  const removedRename = syntheticLedger();
  removedRename.profiles[0].renames = removedRename.profiles[0].renames.filter((entry) => entry.from !== 'close__button');
  assert.deepEqual(validateRenameLedger(removedRename, { inventory }), []);
  assertFinding(
    validateRenameLedger(removedRename, { inventory, requireCoverage: true }),
    /lr-sample-panel part "close__button" is removed in 23\.0\.0 but has no rename or review entry/,
  );
  // A property record with a paired attribute retires both names; covering one is not enough.
  const halfCovered = syntheticLedger();
  halfCovered.profiles[0].reviews = halfCovered.profiles[0].reviews.filter((entry) => !(entry.kind === 'attribute' && entry.name === 'compact'));
  assertFinding(validateRenameLedger(halfCovered, { inventory, requireCoverage: true }), /attribute "compact" is removed in 23\.0\.0/);
  const noDefaultSlot = syntheticLedger();
  noDefaultSlot.profiles[0].reviews = noDefaultSlot.profiles[0].reviews.filter((entry) => entry.kind !== 'slot');
  assertFinding(validateRenameLedger(noDefaultSlot, { inventory, requireCoverage: true }), /lr-sample-other slot "" is removed in 23\.0\.0/);

  // An incomplete ledger still builds the packaged projection, the contract and the docs.
  assert.doesNotThrow(() => createMigrationRuntimeInventory(inventory, { renameLedger: removedRename }));
  assert.doesNotThrow(() => buildMigrationContract(inventory, { renameLedger: emptyRenameLedger() }));
  assert.doesNotThrow(() => buildLyraRenameReference(emptyRenameLedger(), inventory));
});

test('a slot-content record is migrated by a slotContent entry that keeps its permitted content', () => {
  const withRecord = syntheticInventory();
  panelOf(withRecord).maturity.deprecations.push({
    tag: 'lr-sample-panel',
    kind: 'slot-content',
    name: '',
    permittedContent: ['lr-sample-item', 'span'],
    since: '21.1.0',
    replacement: { kind: 'slot', name: 'heading', usage: 'slot="heading"' },
    removalNotBefore: '23.0.0',
    rationale: 'Synthetic slot-content deprecation that exercises the Lyra 21 to 22 rename profile.',
  });
  // The synthetic entry reports icons instead of keeping exactly the content the record permits.
  assertFinding(
    validateRenameLedger(ledger, { inventory: withRecord }),
    /slot content lr-sample-panel "": its deprecation record permits lr-sample-item, span; allow must list exactly those elements/,
  );
  const matching = syntheticLedger();
  matching.profiles[0].slotContent[0] = {
    tag: 'lr-sample-panel',
    slot: '',
    allow: ['lr-sample-item', 'span'],
    summary: 'Only items and spans belong in the default slot of this panel.',
  };
  assert.deepEqual(validateRenameLedger(matching, { inventory: withRecord, requireCoverage: true }), []);
  const missing = syntheticLedger();
  missing.profiles[0].slotContent = [];
  assert.deepEqual(validateRenameLedger(missing, { inventory: withRecord }), [], 'completeness is a lint concern only');
  assertFinding(
    validateRenameLedger(missing, { inventory: withRecord, requireCoverage: true }),
    /lr-sample-panel slot-content "" is removed in 23\.0\.0 but has no slotContent entry/,
  );
});

test('an unreleased record passes the window, projects as unreleased, and applies only while the release is unknown', () => {
  const unreleased = syntheticInventory();
  for (const component of unreleased.components) {
    for (const record of component.maturity?.deprecations ?? []) if (record.since === '21.1.0') record.since = 'unreleased';
  }
  assert.deepEqual(validateRenameLedger(ledger, { inventory: unreleased, requireCoverage: true }), []);
  const projection = projectRenameLedger(ledger, unreleased);
  const profile = projection.profiles[0];
  assert.ok([...profile.renames, ...profile.reviews].every((entry) => entry.since === 'unreleased'));
  assert.ok([...profile.defaults, ...profile.detailChanges, ...profile.slotContent].every((entry) => entry.since === '22.0.0'));

  const unknown = createRenameProfiles(projection).get('lyra-v21');
  assert.equal(unknown.skipped.length, 0);
  assert.equal(unknown.renameFor('lr-sample-panel', 'attribute', 'heading-text')?.to, 'heading');
  // A known version cannot show whether the installed build is the unreleased one, so even a
  // later version withholds the entry rather than rewrite toward a name that may not exist.
  for (const lyraVersion of ['21.0.0', '22.0.0', '99.0.0']) {
    const known = createRenameProfiles(projection, { lyraVersion }).get('lyra-v21');
    assert.equal(known.renameFor('lr-sample-panel', 'attribute', 'heading-text'), null, lyraVersion);
    assert.equal(known.reviewFor('lr-sample-legacy', 'component', 'lr-sample-legacy'), null, lyraVersion);
    assert.equal(
      known.skipped.filter((entry) => entry.since === 'unreleased').length,
      profile.renames.length + profile.reviews.length,
      lyraVersion,
    );
  }

  // An inverted rename that needs its companion default still waits for the target major.
  const { target, renames } = invertedDefaultFixture();
  for (const record of panelOf(target).maturity.deprecations) record.since = 'unreleased';
  const inverted = projectRenameLedger(renames, target).profiles[0];
  assert.equal(rename(inverted, 'attribute', 'arrow').since, '22.0.0');
  assert.equal(rename(inverted, 'attribute', 'heading-text').since, 'unreleased');

  const tampered = structuredClone(projection);
  tampered.profiles[0].renames[0].since = 'next';
  assert.throws(() => createRenameProfiles(tampered), /since must be a version or "unreleased"/);
});

test('the migration-coverage gate adds completeness and the prefix polarity rule', () => {
  assert.deepEqual(analyzeRenameLedger(ledger, inventory).errors, []);
  assert.deepEqual(analyzeRenameLedger(ledger, inventory).summary, {
    'lyra-v21': { renames: 12, defaults: 1, detailChanges: 1, propertyChanges: 0, retiredEvents: 0, reviews: 5, slotContent: 1, moduleReviews: 0 },
    'lyra-v22': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
    'lyra-v25': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
    'lyra-v26': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
    'lyra-v31': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
    'lyra-v32': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
    'lyra-v38': { renames: 0, defaults: 0, detailChanges: 0, propertyChanges: 0, retiredEvents: 0, reviews: 0, slotContent: 0, moduleReviews: 0 },
  });
  assertFinding(analyzeRenameLedger(emptyRenameLedger(), inventory).errors, /has no rename or review entry/);
  const undeclared = syntheticLedger();
  delete rename(undeclared.profiles[0], 'attribute', 'arrow').polarity;
  assertFinding(analyzeRenameLedger(undeclared, inventory).errors, /arrow -> without-arrow inverts its meaning; declare "polarity": "inverted"/);
  const wrong = syntheticLedger();
  Object.assign(rename(wrong.profiles[0], 'attribute', 'heading-text'), { from: 'with-title', to: 'with-heading', polarity: 'inverted' });
  assertFinding(analyzeRenameLedger(wrong, inventory).errors, /declared inverted but both names carry the same polarity/);
});
