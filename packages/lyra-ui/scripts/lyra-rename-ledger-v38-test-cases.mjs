// The `lyra-v38` profile. fixtures/lyra-renames/v38-engine.json proves on synthetic components that
// every kind of 39.0.0 change can be expressed; v38-major-changes.json holds the witnesses of the
// real entries. A row is { entry, syntax, input, expected?, reports }: `entry` names the ledger entry
// (`<list> <key fields>`), `expected` is omitted when nothing is rewritten, and `reports` lists every
// `CODE:member` in source order. Each entry needs at least one row that reports or rewrites, and every
// such row must produce a finding that names the entry's component and carries its guidance.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { analyzeGlobalsSurface, analyzeRenameLedger } from './check-migration-coverage.mjs';
import { buildLyraRenameReference } from './build-llms.mjs';
import {
  LYRA_RENAME_ORIGINS,
  createRenameProfiles,
  emptyRenameLedger,
  projectRenameLedger,
  validateRenameLedgerShape,
} from './lyra-rename-ledger.mjs';
import { buildMigrationContract, migrateText, parseArgs, readExportDeprecations, readRenameLedger } from './migrate-wa.mjs';
import {
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  fixtureDir,
  packagedCli,
  readJson,
  syntheticInventory,
} from './lyra-rename-ledger-test-fixtures.mjs';

const ORIGIN = 'lyra-v38';
const FILES = { html: 'a.html', lit: 'a.ts', ts: 'b.ts', react: 'a.tsx', vue: 'a.vue', css: 'a.css' };
const LISTS = ['renames', 'defaults', 'detailChanges', 'propertyChanges', 'retiredEvents', 'reviews', 'slotContent', 'moduleReviews', 'globals'];
const engine = readJson(path.join(fixtureDir, 'v38-engine.json'));
const profileOf = (ledger) => ledger.profiles.find((entry) => entry.origin === ORIGIN);

function engineInventory() {
  const inventory = syntheticInventory();
  inventory.components.push(...structuredClone(engine.components));
  return inventory;
}

function engineLedger(patch = () => {}) {
  const ledger = emptyRenameLedger();
  const profile = profileOf(ledger);
  Object.assign(profile, structuredClone(engine.profile));
  patch(profile);
  return ledger;
}

const entriesByKey = (profile) => new Map(LISTS.flatMap((list) => (profile[list] ?? []).map((entry) => [
  [list, entry.tag, entry.kind, entry.event ?? entry.property ?? entry.attribute ?? entry.from ?? entry.name ?? entry.slot, entry.module]
    .filter((part) => part !== undefined).join(' '), entry])));

/** Whether a finding comes from this entry: it names the component and gives the entry's own guidance. */
const speaksFor = (entry, { upstreamTag, upstreamMember, message, warningCode, target }) =>
  (!entry.tag || upstreamTag === entry.tag || new RegExp(`(?<![\\w-])${entry.tag}(?![\\w-])`).test(message)) &&
  // A listener of the replacement name is told which components now dispatch it, not what changed for the old one.
  (warningCode === 'NAME_GAINED_OWNER_REVIEW' ? target === entry.replacement || target === entry.to
    : entry.summary ? message.includes(entry.summary)
    : [entry.from, entry.name, entry.attribute].includes(upstreamMember) || message.includes(entry.from ?? entry.name ?? entry.attribute));

function assertRows(rows, ledger, contract) {
  const entries = entriesByKey(profileOf(ledger));
  for (const row of rows) assert.ok(entries.has(row.entry), `no ledger entry is named ${row.entry}`);
  for (const key of entries.keys()) {
    assert.ok(rows.some((row) => row.entry === key && (row.reports.length || row.expected)), `${key} needs a reporting or rewriting row in the witness fixture`);
  }
  for (const { entry, syntax, input, expected = input, reports } of rows) {
    const label = `${entry} [${syntax}] ${input}`;
    assert.ok(Object.hasOwn(FILES, syntax), `${label}: unknown syntax`);
    const migrate = (text) => migrateText(text, contract, { file: FILES[syntax], origin: ORIGIN });
    const result = migrate(input);
    assert.equal(result.content, expected, label);
    assert.deepEqual(result.warnings.map((site) => `${site.warningCode}:${site.upstreamMember}`), reports, label);
    if (reports.length || expected !== input) {
      assert.ok([...result.warnings, ...result.changes].some((site) => speaksFor(entries.get(entry), site)),
        `${label}: no finding names the component with the guidance of the entry`);
    }
    const rerun = migrate(result.content);
    assert.equal(rerun.content, expected, `${label}: a rerun is stable`);
    if (expected !== input) {
      assert.deepEqual(rerun.warnings.map((site) => `${site.warningCode}:${site.upstreamMember}`), reports, `${label}: rerun warnings stay stable`);
    }
  }
}

test('every kind of 39.0.0 change is expressed by a valid entry and migrates in every syntax', () => {
  const inventory = engineInventory();
  const ledger = engineLedger();
  assert.deepEqual(analyzeRenameLedger(ledger, inventory).errors.filter((error) => error.includes(ORIGIN)), []);
  assertRows(engine.rows, ledger, buildMigrationContract(inventory, { renameLedger: ledger }));
  assert.deepEqual([...new Set(engine.rows.map((row) => row.syntax))].sort(), Object.keys(FILES).sort());
});

test('every checked-in lyra-v38 entry has a migration witness', () => {
  const ledger = readRenameLedger();
  assertRows(readJson(path.join(fixtureDir, 'v38-major-changes.json')), ledger, buildMigrationContract(checkedInventory, {
    renameLedger: ledger, exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  }));
});

test('a chart that already sent lr-datum-activate is not reported as a new sender of it', () => {
  const contract = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const codes = (name) => migrateText(`document.addEventListener('${name}', onDatum);\n`, contract, { file: 'a.ts', origin: ORIGIN })
    .warnings.map((site) => site.warningCode);
  assert.deepEqual(codes('lr-datum-activate'), []);
  assert.notEqual(codes('lr-point-activate').length, 0);
  assert.ok(codes('lr-change-request').includes('NAME_GAINED_OWNER_REVIEW'), 'a real new sender is still reported');
});

test('the reference tells removed names from aliases and names the CLI that knows the origin', () => {
  const text = buildLyraRenameReference(readRenameLedger(), checkedInventory, {
    exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  }).join('\n');
  const section = text.slice(text.indexOf('(`--origin=lyra-v38`)'));
  assert.match(section, /Removed events, exports and keys, listed below, do not work in Lyra 39\./);
  assert.match(section, /Run the CLI of Lyra 39 after upgrading; an earlier version may not know this origin\./);
  assert.match(section, /an alias keeps working meanwhile, a removed event or export does not\./);
  assert.doesNotMatch(section, /within Lyra 38|the old name keeps working/);
});

test('an empty lyra-v38 profile passes the CLI, the validators and the reference builder', () => {
  const header = profileOf(readRenameLedger());
  assert.deepEqual([header?.fromMajor, header?.toMajor, header?.aliasRemovalMajor], [38, 39, 41]);
  assert.equal(parseArgs([`--origin=${ORIGIN}`, '--check', 'src']).origin, ORIGIN);
  const inventory = syntheticInventory();
  const empty = emptyRenameLedger();
  assert.equal(createRenameProfiles(projectRenameLedger(empty, inventory)).get(ORIGIN).isEmpty, true);
  assert.match(buildLyraRenameReference(empty, inventory).join('\n'), /--origin=lyra-v38[\s\S]*No Lyra 38 names are scheduled to change yet\./);
  const { scratch, invoke } = packagedCli(empty, inventory);
  try {
    const file = path.join(scratch, 'app.html');
    const source = '<lr-details open></lr-details>\n';
    fs.writeFileSync(file, source);
    for (const origin of LYRA_RENAME_ORIGINS) {
      const result = invoke(`--origin=${origin}`, '--check', file);
      assert.equal(result.status, 0, `${origin}: ${result.stdout}${result.stderr}`);
    }
    assert.equal(fs.readFileSync(file, 'utf8'), source);
    assert.match(invoke('--help').stdout, /^ {2}--origin=lyra-v38 /m);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a change is reported where code can notice it', () => {
  const invalid = (list, extra, pattern) => assertFinding(validateRenameLedgerShape(engineLedger((profile) => {
    Object.assign(profile[list].find((entry) => !entry.summary || list !== 'defaults'), extra);
  })), pattern);
  invalid('propertyChanges', { reads: false }, /reads may only be true/);
  invalid('propertyChanges', { reliesOn: [] }, /reliesOn must be a non-empty list/);
  invalid('propertyChanges', { reliesOn: ['shadow root'] }, /reliesOn must be a non-empty list/);
  invalid('propertyChanges', { reliesOn: ['shadowRoot'], reads: true }, /reliesOn cannot be combined with/);
  invalid('defaults', { when: 'notAnAttribute' }, /when/);
  invalid('defaults', { when: 'streaming', summary: 'A default that is only reported.' }, /cannot have a summary/);

  const { scratch, invoke } = packagedCli(readRenameLedger(), checkedInventory, readExportDeprecations(), checkedCompatibilityContext);
  try {
    const page = path.join(scratch, 'page.html');
    const source = '<lr-markdown id="answer"></lr-markdown>\n';
    fs.writeFileSync(page, source);
    invoke(`--origin=${ORIGIN}`, page);
    assert.equal(fs.readFileSync(page, 'utf8'), source, 'nothing streams');
    const other = path.join(scratch, 'other.html');
    fs.writeFileSync(other, '<lr-markdown id="b"></lr-markdown><script>document.getElementById("b").streaming = true;</script>\n');
    invoke(`--origin=${ORIGIN}`, page, other);
    assert.equal(fs.readFileSync(page, 'utf8'), source, 'the other page streams its own element');
    assert.match(fs.readFileSync(other, 'utf8'), /streaming-render="plain"/);
    const script = path.join(scratch, 'page.js');
    fs.writeFileSync(script, 'Object.assign(settings, { video: { streaming: true } });\n');
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.equal(fs.readFileSync(page, 'utf8'), source, 'a nested option is not a property of the element');
    fs.writeFileSync(script, 'Object.assign(el, { video: {}, /* state */ streaming: true });\n');
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.match(fs.readFileSync(page, 'utf8'), /streaming-render="plain"/);
    fs.writeFileSync(page, source);
    fs.writeFileSync(script, "document.getElementById('answer').streaming = true;\n");
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.match(fs.readFileSync(page, 'utf8'), /streaming-render="plain"/, 'a script in another file streams');

    // A receiver without a type can be an element of any scanned file, also when its own file has one.
    fs.writeFileSync(page, source);
    fs.writeFileSync(script, "import { html } from 'lit';\nconst core = html`<lr-markdown-core></lr-markdown-core>`;\nexport const start = (el) => { el.streaming = true; };\n");
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.match(fs.readFileSync(page, 'utf8'), /streaming-render="plain"/, 'an unnamed element streams');
    fs.writeFileSync(page, source);
    fs.writeFileSync(script, 'export function start(el: LyraStreamingText) { el.streaming = true; }\n');
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.equal(fs.readFileSync(page, 'utf8'), source, 'the type names another element');
    fs.writeFileSync(script, "const example = 'el.streaming = true';\n");
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.equal(fs.readFileSync(page, 'utf8'), source, 'a code example does not set streaming');
    fs.writeFileSync(script, 'const control = html`<button @click=${() => { el.streaming = true; }}>Start</button>`;\n');
    invoke(`--origin=${ORIGIN}`, page, script);
    assert.match(fs.readFileSync(page, 'utf8'), /streaming-render="plain"/, 'a listener inside a template streams');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

function checkProject(scratch, invoke) {
  return (files, ...flags) => {
    const directory = fs.mkdtempSync(path.join(scratch, 'case-'));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(directory, name), text);
    const reportPath = path.join(directory, 'report.json');
    const result = invoke(`--origin=${ORIGIN}`, '--check', `--report=${reportPath}`, ...flags, directory);
    const report = readJson(reportPath);
    return { ...result, ...report, notes: report.notes ?? [], sites: report.warnings.map((site) => `${path.basename(site.file)} ${site.warningCode}:${site.upstreamMember}`) };
  };
}

test('the scanned project narrows possible event senders and groups repeated warnings without merging their sites', (t) => {
  const { scratch, invoke } = packagedCli(readRenameLedger(), checkedInventory, readExportDeprecations(), checkedCompatibilityContext);
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const run = checkProject(scratch, invoke);
  const listen = "document.addEventListener('lr-change', save);\n";
  const page = '<lr-select></lr-select><!-- <lr-chip> -->';
  const files = { 'a.ts': listen, 'b.html': page, 'c.ts': '// LyraSignaturePad\n/* <lr-tree-select> */' };
  const helper = 'function mount<T extends HTMLElement>(name: string) { return document.createElement(name); }\n';
  const clean = run({ ...files, 'extra.ts': helper + "mount<HTMLElement>('app-panel');" });
  assert.equal(clean.status, 0, clean.stdout);
  for (const source of [
    '<LR-TREE-SELECT></LR-TREE-SELECT>',
    "import '@aceshooting/lyra-ui/components/lr-tree-select.js';",
    "import '@aceshooting/lyra-ui/components/forms/tree-select/tree-select.class.js';",
    "document.createElement('lr-tree-select');",
    'let tree: LyraTreeSelect;',
  ]) {
    const result = run({ ...files, 'extra.ts': source });
    assert.deepEqual(result.warnings.map(({ warningCode, upstreamTag }) => [warningCode, upstreamTag]),
      [['DETAIL_SHAPE_REVIEW', 'lr-tree-select']], source);
    assert.doesNotMatch(result.stdout, /lr-signature-pad|lr-chip/);
  }
  for (const partial of [
    { 'a.ts': listen },
    { ...files, 'extra.ts': 'document.createElement(`lr-${kind}`);' },
    { ...files, 'extra.ts': 'document.createElement(kind);' },
    { ...files, 'extra.ts': helper + 'mount(readName());' },
    { ...files, 'extra.ts': "import '@aceshooting/lyra-ui/all.js';" },
    { ...files, 'extra.ts': Buffer.from([0xff]) },
  ]) {
    const { stdout } = run(partial);
    assert.match(stdout, /lr-signature-pad:.*lr-tree-select:/);
    assert.match(stdout, /lr-chip also dispatches/);
  }
  const eventOnly = run({ 'a.ts': "const name = 'lr-input'; document.addEventListener(name, save);" });
  assert.match(eventOnly.stdout, /lr-tree-select:/);
  const scoped = run({ 'a.ts': "document.createElement(tag('input')).addEventListener('lr-change-request', save);", 'b.html': page });
  assert.match(scoped.stdout, /DETAIL_SHAPE_REVIEW: .*lr-input:/);
  const nested = run({ 'a.html': '<lr-radio-group @lr-change-request="save"><lr-radio></lr-radio></lr-radio-group>' });
  assert.match(nested.stdout, /lr-radio also dispatches/);
  const grouped = run({
    'a.ts': listen.repeat(2),
    'b.html': '<lr-dialog without-close-button></lr-dialog><lr-chip></lr-chip>',
    'c.ts': `// lyra-migrate-reviewed: NAME_GAINED_OWNER_REVIEW:lr-change\n${listen}${listen}`,
    'd.ts': "new CustomEvent('lr-request-close');",
  }, '--diff');
  assert.equal(grouped.status, 1);
  assert.match(grouped.stdout, /^--- a\//);
  assert.doesNotMatch(grouped.stdout, /warning/);
  assert.equal(grouped.summary.acknowledged, 1);
  assert.equal(grouped.summary.rewrites, 1);
  assert.equal(grouped.summary.warnings, 4);
  assert.equal(grouped.stderr.split('warning NAME_GAINED_OWNER_REVIEW:').length - 1, 1);
  assert.match(grouped.stderr, /lr-request-close is no longer dispatched by lr-dialog in Lyra 39/);
  assert.doesNotMatch(grouped.stderr, /lr-drawer/);
  for (const { file, line, column } of grouped.warnings) assert.ok(grouped.stderr.includes(`${file}:${line}:${column}`));
});

test('what one file changes in another is reported, and special cases get one note for the project', () => {
  const { scratch, invoke } = packagedCli(readRenameLedger(), checkedInventory, readExportDeprecations(), checkedCompatibilityContext);
  const run = checkProject(scratch, invoke);
  try {
    const catalog = { 'fr.ts': "export default { valueInvalid: 'Numéro incorrect.' };\n", 'i18n.ts': "import fr from './fr';\nregisterLyraLocale('fr', fr);\n" };
    assert.deepEqual(run({ ...catalog, 'page.html': '<lr-phone-input></lr-phone-input>\n' }).sites, ['fr.ts GLOBAL_REVIEW:valueInvalid']);
    assert.deepEqual(run({ ...catalog, 'page.html': '<lr-otp-input></lr-otp-input><!-- lr-phone-input -->\n' }).sites, []);

    const script = "const dialog = document.querySelector('lr-dialog');\ndialog.addEventListener('lr-show', run);\n";
    assert.deepEqual(run({ 'a.ts': script, 'b.html': '<lr-dialog><lr-tour></lr-tour></lr-dialog>\n' }).sites, ['a.ts DETAIL_SHAPE_REVIEW:lr-show']);
    assert.deepEqual(run({ 'a.ts': script, 'b.html': '<lr-dialog></lr-dialog><lr-tour></lr-tour>\n' }).sites, []);
    const created = "const dialog = document.createElement('lr-dialog');\ndialog.append(document.createElement('lr-tour'));\ndialog.addEventListener('lr-show', run);\n";
    assert.deepEqual(run({ 'a.ts': created, 'b.html': '<lr-dialog><p>Confirm</p></lr-dialog>\n' }).sites, ['a.ts DETAIL_SHAPE_REVIEW:lr-show']);

    const all = run({ 'a.ts': "import '@aceshooting/lyra-ui/all.js';", 'b.ts': "import '@aceshooting/lyra-ui/ssr/all.js';" });
    assert.equal(all.status, 0);
    assert.deepEqual(all.notes.map(({ member, files }) => [member, files]), [['all.js', 1]]);
    const behavior = run({ 'a.html': '<lr-filter-bar></lr-filter-bar><lr-log-viewer regex></lr-log-viewer>', 'b.ts': "bar.addEventListener('blur', save);" });
    assert.deepEqual(behavior.notes.map(({ tag }) => tag).sort(), ['lr-filter-bar', 'lr-log-viewer']);
    assert.deepEqual(run({ 'a.html': '<lr-filter-bar></lr-filter-bar><lr-log-viewer></lr-log-viewer><lr-input></lr-input>' }).notes, []);
    const date = (listener, script = '') => run({ 'a.vue': `<lr-known-date ${listener}></lr-known-date>\n`, 'b.ts': script }).notes.map(({ member }) => member);
    for (const listener of ['@input="save($event.detail.value)"', '(change)="save($event.detail)"', 'label="Born" v-on:input.stop="save($event.detail)"']) assert.deepEqual(date(listener), ['input'], listener);
    assert.deepEqual(date('', "function save({ detail }) {}\nfield.addEventListener('change', save);\n"), ['input']);
    for (const listener of ['@lr-input="save($event.detail.value)"', '(lr-change)="save($event.detail)"', '@input="save($event.target.value)"']) assert.deepEqual(date(listener), [], listener);
    assert.deepEqual(date('', "field.addEventListener('lr-change', ({ detail }) => save(detail));\n"), []);
    assert.deepEqual(date('', "field.addEventListener('change', save);\n"), [], 'nothing in the file reads detail');
    assert.deepEqual(date('data-detail="x" onchange="save(event)"'), ['input'], 'detail in front of the listener');
    assert.deepEqual(run({ 'a.vue': '<lr-known-date></lr-known-date><lr-input @input="save($event.detail)"></lr-input>\n' }).notes.filter(({ tag }) => tag === 'lr-known-date'), []);
    const packages = run({ 'a.ts': "import '@aceshooting/lyra-3d/graph-gl2'; import '@aceshooting/lyra-map/pmtiles.js'; import '@aceshooting/lyra-live/server'; createScopedRegistry();" });
    assert.deepEqual(packages.notes.map(({ member }) => member), ['createScopedRegistry', 'server', 'styles', 'graph-gl2']);
    assert.deepEqual(packages.sites, []);
    assert.equal(behavior.status, 0);
    const reviewed = run({ 'a.html': '<!-- lyra-migrate-reviewed: GLOBAL_REVIEW:hide-history -->\n<lr-live-chat hide-history></lr-live-chat>' });
    assert.equal(reviewed.status, 0, 'the companion review can be acknowledged');
    // An observer, a print style or a test locator cannot be told from unrelated code.
    const tree = '<lr-tree></lr-tree>\n';
    const noted = run({ 'a.html': tree, 'b.html': tree, 'c.ts': "new MutationObserver(count).observe(target, { childList: true });\n" });
    assert.deepEqual(noted.notes.map(({ tag, member, files }) => [tag, member, files]), [['lr-tree', 'data', 2]]);
    assert.match(noted.stdout, /^note lr-tree\.data, used in 2 file\(s\): More than 500 nodes mount only/m);
    assert.equal(noted.status, 0, 'a note does not fail the check');
    assert.deepEqual(run({ 'a.html': '<lr-badge></lr-badge><!-- lr-tree -->\n' }).notes, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('no pattern of the lyra-v38 run searches the whole rest of a file from every character', () => {
  const contract = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const text = [...contract.renameProfiles.get(ORIGIN).tags].map((tag) => `<${tag} onchange="save(event.detail)"></${tag}>`).join('\n');
  // Counts pattern sources, not time, so the result is the same on every machine.
  const sources = new Set();
  const { exec } = RegExp.prototype;
  // oxlint-disable-next-line eslint/no-extend-native -- records the pattern sources, restored below
  RegExp.prototype.exec = function record(value) {
    sources.add(this.source);
    return Reflect.apply(exec, this, [value]);
  };
  try {
    migrateText(text, contract, { file: 'a.html', origin: ORIGIN });
  } finally {
    RegExp.prototype.exec = exec; // oxlint-disable-line eslint/no-extend-native -- puts the original back
  }
  assert.ok([...sources].some((source) => source.includes('<lr-known-date')), 'the patterns of the notes are seen');
  const wholeFile = /\(\?<?[=!](?:\\.|[^\\()])*\[(?:\^|\\s\\S|\\S\\s|\\d\\D|\\w\\W)\][*+]/;
  assert.match('(?<=\\bdetail\\b[^]*)x', wholeFile);
  assert.deepEqual([...sources].filter((source) => wholeFile.test(source) || source.startsWith('(?:(?<=')), []);
});

test('a release validates with the profiles it was published with, and only with those', () => {
  const check = (count, historicalReleaseMajor) => {
    const ledger = emptyRenameLedger();
    ledger.profiles.length = count;
    return validateRenameLedgerShape(ledger, { historicalReleaseMajor });
  };
  for (const [major, count] of [[22, 2], [25, 2], [26, 3], [27, 4], [31, 4], [32, 5], [33, 6], [38, 6], [39, 7]]) {
    assert.deepEqual(check(count, major), [], `release ${major}`);
    assertFinding(check(count - 1, major), /profiles must be exactly/);
  }
  assertFinding(check(6, null), /lyra-v38/);
});

test('reportGained and entries without a replacement are shape-validated', () => {
  const invalid = (patch, pattern) => assertFinding(validateRenameLedgerShape(engineLedger(patch)), pattern);
  const globalByKind = (profile, kind) => profile.globals.find((entry) => entry.kind === kind);
  assert.deepEqual(validateRenameLedgerShape(engineLedger()), []);
  invalid((profile) => { profile.retiredEvents[0].reportGained = false; }, /reportGained must be true when present/);
  invalid((profile) => { Object.assign(globalByKind(profile, 'module'), { from: '@aceshooting/lyra-ui/demo/', prefix: true }); }, /a prefix entry's from and to must end with a slash/);
  invalid((profile) => { globalByKind(profile, 'retired-export').to = 'preloadDemo'; }, /retired-export entries take only/);
  invalid((profile) => { globalByKind(profile, 'retired-export').tag = 'lr-demo-grid'; }, /retired-export entries take only/);
  invalid((profile) => { globalByKind(profile, 'retired-export').module = './components/../demo.js'; }, /module must be/);
  invalid((profile) => { delete globalByKind(profile, 'retired-export').module; }, /module must be/);
  invalid((profile) => { globalByKind(profile, 'retired-export').from = 'not-a-name'; }, /from must be an identifier/);
  invalid((profile) => { globalByKind(profile, 'changed-export').to = 'OtherDetail'; }, /changed-export entries take only/);
  invalid((profile) => { globalByKind(profile, 'retired-member').module = './internal.js'; }, /module must be "\."/);
  invalid((profile) => { delete globalByKind(profile, 'attribute-selector').tag; }, /tag must be an lr-\* element name/);
  invalid((profile) => { profile.propertyChanges[1].attributes = ['stream-mode']; }, /attribute must not repeat a removed attribute/);
  invalid((profile) => { profile.globals.push({ ...globalByKind(profile, 'retired-export') }); }, /duplicate entry/);
  const twice = engineLedger((profile) => {
    const retired = globalByKind(profile, 'retired-export');
    profile.globals.splice(profile.globals.indexOf(retired) + 1, 0, { ...retired, module: './components/demo/other.js' });
  });
  assert.deepEqual(validateRenameLedgerShape(twice), [], 'one name may leave several subpaths');
  const reference = buildLyraRenameReference(engineLedger(), engineInventory()).join('\n');
  assert.match(reference, /\| retired-export \| `loadDemoEngine \(\.\/components\/demo\/demo-preload\.js\)` \| Removed \| Reported only\./);
  assert.match(reference, /\| changed-export \| `DemoCloseDetail \(package root\)` \| Changed \| Reported only\./);
  assert.match(reference, /\| retired-member \| `LyraElement\.beginDemoLoad` \| Removed \| Reported only\./);
});

test('retired names and subpaths must be gone from the package exports', () => {
  const ledger = engineLedger();
  const surface = {
    exports: {},
    packages: {},
    rootBarrel: '',
    baseElementSource: 'export class LyraElement {}',
    stringKeys: new Set(),
    exportStatus: (module, name) => (name === 'DemoCloseDetail' ? 'present' : 'absent'),
  };
  assert.deepEqual(analyzeGlobalsSurface(ledger, surface), []);
  assertFinding(analyzeGlobalsSurface(ledger, { ...surface, exportStatus: () => 'present' }), /loadDemoEngine is still exported by \.\/components\/demo\/demo-preload\.js/);
  assertFinding(analyzeGlobalsSurface(ledger, { ...surface, exportStatus: () => 'absent' }), /DemoCloseDetail is not exported by \./);
  assertFinding(analyzeGlobalsSurface(ledger, { ...surface, exportStatus: () => 'invalid' }), /cannot be inspected/);
  assertFinding(analyzeGlobalsSurface(ledger, { ...surface, baseElementSource: 'class LyraElement { beginDemoLoad() {} }' }), /beginDemoLoad is still present on LyraElement/);
  const kept = engineLedger((profile) => { profile.globals.find((entry) => entry.kind === 'retired-member').kind = 'deprecated-member'; profile.globals.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0)); });
  assertFinding(analyzeGlobalsSurface(kept, surface), /beginDemoLoad is no longer present on LyraElement/);
  assert.deepEqual(analyzeGlobalsSurface(kept, { ...surface, baseElementSource: 'class LyraElement { beginDemoLoad() {} }' }), []);
  assertFinding(analyzeGlobalsSurface(ledger, { ...surface, exports: { './components/demo/demo-loader.js': './x.js' } }), /is still exported by @aceshooting\/lyra-ui/);
});

test('an attribute selector entry needs an attribute that the component accepts and no longer writes', () => {
  const errors = (patch) => {
    const inventory = engineInventory();
    patch(inventory.components.find((entry) => entry.tag === 'lr-demo-grid').surface.attributes.find((entry) => entry.name === 'readonly'));
    return analyzeRenameLedger(engineLedger(), inventory).errors;
  };
  assertFinding(errors((attribute) => { attribute.reflects = true; }), /readonly: the component still writes the attribute/);
  assertFinding(errors((attribute) => { attribute.name = 'locked'; }), /readonly: the attribute is not on the public surface/);
});

test('an inverted boolean without its declared polarity fails the coverage gate', () => {
  const ledger = engineLedger((profile) => { for (const entry of profile.renames) delete entry.polarity; });
  assertFinding(analyzeRenameLedger(ledger, engineInventory()).errors, /declare "polarity": "inverted"/);
});

test('kept names, re-export lists, removed slots and reported defaults are validated', () => {
  const shape = (patch) => {
    const ledger = readRenameLedger();
    const profile = profileOf(ledger);
    patch({
      kept: profile.globals.find((entry) => entry.keptBy),
      slot: profile.globals.find((entry) => entry.kind === 'slot'),
      review: profile.moduleReviews.find((entry) => entry.reexportedBy),
      method: profile.propertyChanges.find((entry) => entry.method),
      reported: profile.defaults.find((entry) => entry.summary),
    });
    return ledger;
  };
  const invalid = (patch, pattern) => assertFinding(validateRenameLedgerShape(shape(patch)), pattern);
  assert.deepEqual(validateRenameLedgerShape(shape(() => {})), []);
  invalid(({ kept }) => { kept.keptBy = []; }, /keptBy is a list of package subpaths/);
  invalid(({ slot }) => { slot.keptBy = ['./events']; }, /keptBy is a list of package subpaths, on an export entry/);
  invalid(({ slot }) => { delete slot.tag; }, /tag must be an lr-\* element name/);
  invalid(({ slot }) => { slot.to = ''; }, /to must name the replacement/);
  invalid(({ review }) => { review.reexportedBy = [review.module]; }, /reexportedBy must be a sorted, unique list/);
  invalid(({ review }) => { review.reexportedBy.reverse(); }, /reexportedBy must be a sorted, unique list/);
  invalid(({ method }) => { method.method = false; }, /method may only be true/);
  invalid(({ method }) => { method.attribute = 'set-state'; }, /method may only be true/);
  invalid(({ reported }) => { reported.summary = 'short'; }, /summary must be a single-line description/);

  const review = profileOf(readRenameLedger()).moduleReviews.find((entry) => entry.name === 'GanttColumn');
  const surface = {
    exports: {}, packages: {}, rootBarrel: '', baseElementSource: '', stringKeys: new Set(),
    registrationsOf: () => ['./components/data', './components/lr-gantt.js', './components/lr-other.js'],
    exportStatus: (module) => (module === './components/lr-other.js' ? 'absent' : 'present'),
  };
  const only = (patch) => ({ profiles: [{ origin: ORIGIN, moduleReviews: [{ ...review, ...patch }], globals: [] }] });
  assert.deepEqual(analyzeGlobalsSurface(only({}), surface), []);
  assertFinding(analyzeGlobalsSurface(only({ reexportedBy: ['./components/lr-gantt.js'] }), surface), /GanttColumn: reexportedBy must be/);
  assertFinding(analyzeGlobalsSurface(only({ reexportedBy: undefined }), surface), /GanttColumn: reexportedBy must be/);
  assert.deepEqual(analyzeGlobalsSurface(only({ reexportedBy: undefined }), { ...surface, exportStatus: () => 'absent' }), [], 'a removed export has no graph left');
  const moved = { profiles: [{ origin: ORIGIN, globals: [{ kind: 'export', module: './x.js', from: 'old', to: 'current', keptBy: ['./kept.js'] }] }] };
  const status = (present) => ({ ...surface, exportStatus: (module, name) => (present.includes(`${module} ${name}`) ? 'present' : 'absent') });
  assert.deepEqual(analyzeGlobalsSurface(moved, status(['./x.js current', './kept.js old'])), []);
  assertFinding(analyzeGlobalsSurface(moved, status(['./x.js current'])), /\.\/kept\.js no longer exports old/);
  assertFinding(analyzeGlobalsSurface(moved, status(['./kept.js old'])), /current is not exported by \.\/x\.js/);
  assertFinding(analyzeGlobalsSurface(moved, status(['./x.js old', './x.js current', './kept.js old'])), /old is still exported by \.\/x\.js/);

  const reference = buildLyraRenameReference(readRenameLedger(), checkedInventory, {
    exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  }).join('\n');
  assert.match(reference, /\| slot \| `<lr-number-input> slot="hide-password-icon"` \| Use lr-input for a password field[^|]*\| Reported only\./);
  assert.match(reference, /Default changed in Lyra 39 \(reported where the attribute is absent, never inserted\)[\s\S]*`without-images`/);
  assert.match(reference, /gantt\.class\.js#GanttColumn`, `\.\/components\/data`, `\.\/components\/lr-gantt\.js`/);
});

test('inserted streaming defaults preserve the surrounding string and skip split opening tags', () => {
  const contract = buildMigrationContract(checkedInventory, {
    renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
  });
  const tag = '<lr-streaming-text-core streaming></lr-streaming-text-core>';
  const migrate = (input, file = 'app.ts') => migrateText(input, contract, { origin: ORIGIN, file });
  for (const [source, quote] of [
    [`const example = "${tag}";`, "'"],
    [`const example = '${tag}';`, '"'],
    ['const example = html`' + tag + '`;', '"'],
    ['const example = `${ok ? "' + tag + '" : ""}`;', "'"],
    ['const example = "line\\\n' + tag + '";', "'"],
  ]) {
    const changed = migrate(source);
    assert.equal(changed.content, source.replace('streaming>', `streaming streaming-render=${quote}plain${quote}>`));
    assert.deepEqual(changed.warnings, []);
    assert.deepEqual(migrate(changed.content).changes, []);
  }
  const json = migrate(JSON.stringify({ example: tag }), 'example.json');
  assert.equal(JSON.parse(json.content).example, tag.replace('streaming>', "streaming streaming-render='plain'>"));
  const search = 'if (html.includes("<lr-input ") || html.startsWith("<lr-streaming-text-core ")) return true;';
  assert.deepEqual(migrate(search).warnings, []);
  const split = 'const example = "<lr-streaming-text-core streaming " + attrs + "></lr-streaming-text-core>";';
  const result = migrate(split);
  assert.equal(result.content, split);
  assert.ok(result.warnings.some((entry) => entry.warningCode === 'DYNAMIC_VALUE_REVIEW'));
});

test('v38 imports and companion members receive advice without edits', () => {
  const options = { renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext };
  const contract = buildMigrationContract(checkedInventory, options);
  const loader = "import type { ShikiLanguageInput } from '@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js';";
  const advice = migrateText(loader, contract, { file: 'types.ts', origin: ORIGIN });
  assert.equal(advice.content, loader);
  assert.match(advice.warnings[0].message, /ShikiHighlighter and ShikiLanguageInput from the package root/);
  assert.match(advice.warnings[0].message, /ShikiLanguageInput .*components\/lr-code-block\.js/);
  const review = (file, source, expected) => {
    const result = migrateText(source, contract, { file, origin: ORIGIN });
    assert.equal(result.content, source);
    assert.deepEqual(result.warnings.map((site) => site.upstreamMember), expected, source);
  };
  review('app.vue', '<lr-live-chat :hide-history="h" hide-usage .showMetrics="yes" />', ['hide-history', 'hide-usage', 'showMetrics']);
  review('app.ts', "const chat = document.querySelector('lr-live-chat'); chat.hideHistory = chat.hideUsage = chat.showMetrics = true;", ['hideHistory', 'hideUsage', 'showMetrics']);
  review('app.html', '<lr-docx-editor read-only></lr-docx-editor><style>lr-docx-editor[read-only]{}</style>', ['read-only', 'read-only']);
  review('app.css', 'lr-recurrence-input { --lr-keypad-key-min-size: 4rem; }', ['--lr-keypad-key-min-size']);
  review('app.js', "document.querySelector('lr-docx-editor').readOnly = true;", ['readOnly']);
  review('app.js', 'document.querySelector("lr-docx-editor").readOnly = true;', ['readOnly']);
  review('app.js', "document.querySelector('lr-live-chat').setAttribute('hide-history', '');", ['hide-history']);
  review('app.css', 'lr-input { --lr-keypad-key-min-size: 4rem; }', []);
  review('app.html', '<lr-live-chat without-usage with-metrics></lr-live-chat><input read-only>', []);
  review('app.ts', "const view = document.querySelector('lr-gen-view'); view.addEventListener('lr-gen-error', onError); view.exportSnapshot();", ['lr-gen-error', 'exportSnapshot']);
  review('app.ts', "// import '@aceshooting/lyra-gen';\nfunction exportSnapshot() {}", []);
  review('app.ts', "/* import '@aceshooting/lyra-3d/graph-gl2'; */ type Gl2LabelGrid = string;", []);
  review('app.ts', "import { copyDashboardJson } from '@aceshooting/lyra-gen';", ['copyDashboardJson']);
  review('app.ts', "import type { Gl2LabelGrid } from '@aceshooting/lyra-3d/graph-gl2';", ['Gl2LabelGrid']);
  review('app.ts', "import { LYRA_SSR_SUPPORT_MATRIX } from '@aceshooting/lyra-ui/ssr.js'; LYRA_SSR_SUPPORT_MATRIX.registrations.all === 'root-included';", ['root-included']);
  review('app.ts', "const editor = document.querySelector('lr-docx-editor'); editor.readOnly = true; input.readOnly = true;", ['readOnly']);
  review('app.js', "registerLyraLocale('no', messages); createLocaleLoader({ no: load, nb: load });", ['registerLyraLocale', 'createLocaleLoader']);
  review('app.js', "registerLyraLocale('nb', messages); createLocaleLoader({ nb: load }); createLocaleLoader({ no: load });", []);
  for (const loaders of ["{ no: () => import('@aceshooting/lyra-translations/nb.js') }", "{\n  // no text for nb\n  en: load,\n}", "{ en: () => fetch('/no-cache/nb.json') }", '{ no: () => ({ nb: 1 }) }']) {
    review('app.js', `createLocaleLoader(${loaders});`, []);
  }
  for (const loaders of ["{ no: async () => { return load('no'); }, nb: async () => { return load('nb'); } }", "{ /* old */ 'no': load, async nb() { return load(); } }", '{ no, nb }']) {
    review('app.js', `createLocaleLoader(${loaders});`, ['createLocaleLoader']);
  }
  review('app.js', "// registerLyraLocale('no', messages);\n// import '@aceshooting/lyra-ui/all.js';", []);
  review('app.svelte', '<lr-table bind:selectedRowKeys={keys}></lr-table>', ['selectedRowKeys']);
  const older = buildMigrationContract(checkedInventory, { ...options, lyraVersion: '38.4.0' });
  assert.equal(migrateText('<lr-live-chat hide-history></lr-live-chat>', older, { file: 'app.html', origin: ORIGIN }).warnings.length, 0);
});
