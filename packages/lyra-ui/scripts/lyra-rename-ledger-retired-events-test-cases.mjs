import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { analyzeRetiredEventHistory } from './check-migration-coverage.mjs';
import { buildLyraRenameReference } from './build-llms.mjs';
import {
  createRenameProfiles,
  emptyRenameLedger,
  projectRenameLedger,
  validateRenameLedger,
  validateRenameLedgerShape,
} from './lyra-rename-ledger.mjs';
import { buildMigrationContract, readExportDeprecations, readRenameLedger } from './migrate-wa.mjs';
import {
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  inventory,
  ledger,
  packagedCli,
  panelOf,
  readJson,
  run,
  scriptDir,
  syntheticInventory,
  warningIdentity,
} from './lyra-rename-ledger-test-fixtures.mjs';

function retiredEventFixture() {
  const inputLedger = emptyRenameLedger();
  inputLedger.profiles[0].retiredEvents = [{
    tag: 'lr-sample-panel', event: 'lr-retired-close', replacement: 'lr-close',
    summary: 'Move the listener and any matching removal together; review nested event targets and existing canonical handlers.',
  }];
  return inputLedger;
}

test('retired events are reported without changing listener reach or unrelated surviving spellings', () => {
  const inputLedger = retiredEventFixture();
  const inputInventory = syntheticInventory();
  inputInventory.components.find((entry) => entry.tag === 'lr-sample-other').surface.events.push({ name: 'lr-retired-close', deprecated: null });
  const runContract = buildMigrationContract(inputInventory, { renameLedger: inputLedger });
  const source = [
    '<lr-sample-panel @lr-retired-close=${handler}></lr-sample-panel>',
    '<lr-sample-other @lr-retired-close=${handler}></lr-sample-other>',
    '<div @lr-retired-close=${handler}></div>',
    "document.querySelector('lr-sample-panel').addEventListener('lr-retired-close', handler);",
    "document.querySelector('lr-sample-panel').removeEventListener('lr-retired-close', handler);",
    "window.addEventListener('lr-retired-close', handler);",
    "const eventName = 'lr-retired-close';",
  ].join('\n');
  const result = run(source, 'retired.ts', runContract);
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings.filter((entry) => entry.warningCode === 'RETIRED_EVENT_REVIEW').map((entry) => entry.line), [1, 3, 4, 5, 6, 7]);
  assert.ok(result.warnings.every((entry) => entry.target === 'lr-close'));
  assert.match(result.warnings[0].message, /no longer dispatched/);
  assert.doesNotMatch(result.warnings[0].message, /keeps working until/);
  assert.equal(run(result.content, 'retired.ts', runContract).content, source);
});

test('retired event projection validates replacement surfaces, gates release timing and preserves older projections', () => {
  const inputLedger = retiredEventFixture();
  const projection = projectRenameLedger(inputLedger, inventory);
  assert.equal(projection.profiles[0].retiredEvents[0].since, '22.0.0');
  assert.equal(createRenameProfiles(projection, { lyraVersion: '21.2.0' }).get('lyra-v21').data.retiredEvents.length, 0);
  assert.equal(createRenameProfiles(projection, { lyraVersion: '22.0.0' }).get('lyra-v21').data.retiredEvents.length, 1);
  const premature = structuredClone(projection);
  premature.profiles[0].retiredEvents[0].since = '21.2.0';
  assertFinding(validateRenameLedgerShape(premature, { projected: true }), /since must match the target major release/);
  for (const profile of projection.profiles) delete profile.retiredEvents;
  // Remove the exposure names belonging only to the omitted optional list, as in an old projection.
  delete projection.profiles[0].exposure.event['lr-retired-close'];
  delete projection.profiles[0].exposure.event['lr-close'];
  assert.deepEqual(validateRenameLedgerShape(projection, { projected: true }), []);
  const invalid = retiredEventFixture();
  invalid.profiles[0].retiredEvents[0].event = 'lr-item-activate';
  assertFinding(validateRenameLedger(invalid, { inventory }), /retired event is still dispatched/);
  invalid.profiles[0].retiredEvents[0].event = 'lr-retired-close';
  invalid.profiles[0].retiredEvents[0].replacement = 'lr-missing';
  assertFinding(validateRenameLedger(invalid, { inventory }), /replacement is not a current event/);
});

test('packaged CLI reports and acknowledges retired listeners without rewriting them', () => {
  const { scratch, invoke } = packagedCli(retiredEventFixture());
  try {
    const source = path.join(scratch, 'retired.ts');
    const input = "document.querySelector('lr-sample-panel').addEventListener('lr-retired-close', handler);\n";
    fs.writeFileSync(source, input);
    const check = invoke('--origin=lyra-v21', '--check', '--lyra-version=22.0.0', source);
    assert.equal(check.status, 1, check.stderr);
    assert.match(check.stdout, /RETIRED_EVENT_REVIEW/);
    const early = invoke('--origin=lyra-v21', '--check', '--lyra-version=21.2.0', source);
    assert.equal(early.status, 0, early.stderr);
    invoke('--origin=lyra-v21', source);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    fs.writeFileSync(source, '// lyra-migrate-reviewed: RETIRED_EVENT_REVIEW:lr-retired-close\n' + input);
    assert.equal(invoke('--origin=lyra-v21', '--check', source).status, 0);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
});

test('all nine published retired aliases have policy-backed reports and replacements', () => {
  const history = readJson(path.join(scriptDir, 'fixtures', 'retired-event-history.json'));
  const current = readRenameLedger();
  assert.equal(history.sourceRelease, 'lyra-ui@21.2.0');
  assert.equal(history.deprecations.length, 9);
  assert.deepEqual(analyzeRetiredEventHistory(current, history), []);
  const omitted = structuredClone(current);
  omitted.profiles[0].retiredEvents.pop();
  assertFinding(analyzeRetiredEventHistory(omitted, history), /needs exactly one.*retiredEvents entry/);
  const premature = structuredClone(history);
  premature.deprecations[0].removalNotBefore = '23.0.0';
  assertFinding(analyzeRetiredEventHistory(current, premature), /not eligible for retirement/);
  const wrong = structuredClone(current);
  wrong.profiles[0].retiredEvents[0].replacement = 'lr-unrelated';
  assertFinding(analyzeRetiredEventHistory(wrong, history), /replacement differs from published policy/);
  const contract = buildMigrationContract(checkedInventory, { renameLedger: current, exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext });
  const templateHandlerExpression = '${handler}';
  for (const entry of current.profiles[0].retiredEvents) {
    const input = `<${entry.tag} @${entry.event}=${templateHandlerExpression}></${entry.tag}>`;
    const result = run(input, 'retired.html', contract);
    const reports = result.warnings.filter((warning) => warning.warningCode === 'RETIRED_EVENT_REVIEW');
    assert.equal(reports.length, 1, entry.tag + ' ' + entry.event);
    assert.equal(reports[0].target, entry.replacement);
    assert.ok(result.content.includes(entry.event), 'retired event review must not rewrite the listener');
  }
  const shared = run('<lr-source-card @lr-open=${handler}></lr-source-card>', 'shared.html', contract);
  assert.equal(shared.warnings.filter((entry) => entry.warningCode === 'RETIRED_EVENT_REVIEW').length, 0);
  const global = run("window.addEventListener('lr-open', handler);", 'global.ts', contract);
  assert.equal(global.content, "window.addEventListener('lr-open', handler);");
  assert.match(global.warnings.find((entry) => entry.warningCode === 'RETIRED_EVENT_REVIEW').message, /document-library and source-card/);
  const docs = buildLyraRenameReference(current, checkedInventory, { exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext }).join('\n');
  for (const entry of current.profiles[0].retiredEvents) assert.ok(docs.includes(entry.event) && docs.includes(entry.replacement));
});

test('historical context preserves projection and scanner actions after an eligible paired alias retires', async () => {
  const { assembleCompatibilityContext, policyKey } = await import('./published-compatibility.mjs');
  const original = syntheticInventory(); const candidate = structuredClone(original);
  const panel = panelOf(candidate); const policy = panel.maturity.deprecations.find(record => record.name === 'arrow');
  panel.maturity.deprecations = panel.maturity.deprecations.filter(record => record !== policy);
  panel.surface.properties = panel.surface.properties.filter(member => member.name !== 'arrow');
  panel.surface.attributes = panel.surface.attributes.filter(member => member.name !== 'arrow');
  const exposure = Object.fromEntries(['event', 'part', 'css-property'].map(kind => [kind, {}]));
  const capture = { sourceRelease: 'lyra-ui@22.0.0', sourceVersion: '22.0.0', components: original.components, mirrors: [], exposure,
    records: original.components.flatMap(component => (component.maturity?.deprecations ?? []).map(record => ({ key: policyKey(record), policy: record }))) };
  const context = assembleCompatibilityContext({ packageVersion: '23.0.0', currentInventory: candidate, captures: [capture],
    retirementIndex: [{ key: policyKey(policy), removedIn: '23.0.0', sourceRelease: capture.sourceRelease }] });
  const expected = projectRenameLedger(ledger, original);
  assert.deepEqual(validateRenameLedger(ledger, { inventory: candidate, compatibilityContext: context }), []);
  assert.deepEqual(projectRenameLedger(ledger, candidate, { compatibilityContext: context }), expected);
  const next = buildMigrationContract(candidate, { renameLedger: ledger, compatibilityContext: context });
  const input = '<lr-sample-panel arrow></lr-sample-panel><lr-sample-panel .arrow=${false}></lr-sample-panel>';
  assert.deepEqual(run(input, 'old.html', next), run(input, 'old.html'));
  assert.ok(validateRenameLedger(ledger, { inventory: candidate }).length > 0);
});

test('retired member reviews retain warning identity and use installed-version-aware removal wording', async () => {
  const { assembleCompatibilityContext, policyKey } = await import('./published-compatibility.mjs');
  const original = syntheticInventory(); const candidate = structuredClone(original);
  const panel = panelOf(candidate); const policy = panel.maturity.deprecations.find(record => record.name === 'refresh');
  panel.maturity.deprecations = panel.maturity.deprecations.filter(record => record !== policy);
  panel.surface.methods = panel.surface.methods.filter(member => member.name !== 'refresh');
  const capture = { sourceRelease: 'lyra-ui@22.0.0', sourceVersion: '22.0.0', components: original.components, mirrors: [], exposure: { event: {}, part: {}, 'css-property': {} },
    records: original.components.flatMap(component => (component.maturity?.deprecations ?? []).map(record => ({ key: policyKey(record), policy: record }))) };
  const context = assembleCompatibilityContext({ packageVersion: '23.0.0', currentInventory: candidate, captures: [capture],
    retirementIndex: [{ key: policyKey(policy), removedIn: '23.0.0', sourceRelease: capture.sourceRelease }] });
  const projection = projectRenameLedger(ledger, candidate, { compatibilityContext: context });
  const review = projection.profiles[0].reviews.find(entry => entry.name === 'refresh');
  assert.equal(review.removedIn, '23.0.0');
  assert.equal(createRenameProfiles(projection, { lyraVersion: '22.0.0' }).get('lyra-v21').data.reviews.find(entry => entry.name === 'refresh').removedIn, undefined);
  const input = "const panel = document.querySelector('lr-sample-panel'); panel.refresh();";
  const next = buildMigrationContract(candidate, { renameLedger: ledger, compatibilityContext: context, lyraVersion: '23.0.0' });
  const before = run(input, 'removed.ts'); const after = run(input, 'removed.ts', next);
  assert.deepEqual(warningIdentity(after.warnings), warningIdentity(before.warnings));
  assert.match(after.warnings.find(entry => entry.upstreamMember === 'refresh').message, /was removed in 23\.0\.0/u);
  const malformed = structuredClone(projection); malformed.profiles[0].reviews.find(entry => entry.name === 'refresh').removedIn = '22.0.0';
  assert.ok(validateRenameLedgerShape(malformed, { projected: true }).some(entry => entry.includes('removedIn')));
});

test('retired event exposure preserves global add/remove pairing and rejects a newly conflicting owner', async () => {
  const { assembleCompatibilityContext, policyKey } = await import('./published-compatibility.mjs');
  const original = syntheticInventory(); const candidate = structuredClone(original);
  const panel = panelOf(candidate); const policy = panel.maturity.deprecations.find(record => record.name === 'lr-panel-open-change');
  panel.maturity.deprecations = panel.maturity.deprecations.filter(record => record !== policy);
  panel.surface.events = panel.surface.events.filter(member => member.name !== policy.name);
  const capture = { sourceRelease: 'lyra-ui@22.0.0', sourceVersion: '22.0.0', components: original.components, mirrors: [],
    exposure: projectRenameLedger(ledger, original).profiles[0].exposure,
    records: original.components.flatMap(component => (component.maturity?.deprecations ?? []).map(record => ({ key: policyKey(record), policy: record }))) };
  const options = { packageVersion: '23.0.0', currentInventory: candidate, captures: [capture],
    retirementIndex: [{ key: policyKey(policy), removedIn: '23.0.0', sourceRelease: capture.sourceRelease }] };
  const migrate = () => run("document.addEventListener('lr-panel-open-change', handler); document.removeEventListener('lr-panel-open-change', handler);", 'global.ts',
    buildMigrationContract(candidate, { renameLedger: ledger, compatibilityContext: assembleCompatibilityContext(options) }));
  const safe = migrate();
  assert.equal(safe.changes.filter(change => change.upstreamMember === 'lr-panel-open-change').length, 2);
  candidate.components.push({ ...structuredClone(panel), tag: 'lr-later-owner', maturity: { deprecations: [] }, surface: { events: [{ name: 'lr-open-change' }] } });
  const conflict = migrate();
  assert.equal(conflict.changes.filter(change => change.upstreamMember === 'lr-panel-open-change').length, 0);
  assert.ok(conflict.warnings.length >= 2);
  assert.match(conflict.content, /addEventListener\('lr-panel-open-change'/u);
  assert.match(conflict.content, /removeEventListener\('lr-panel-open-change'/u);
});
