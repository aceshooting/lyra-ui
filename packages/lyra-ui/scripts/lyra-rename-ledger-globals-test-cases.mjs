import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { projectRenameLedger, validateRenameLedgerShape } from './lyra-rename-ledger.mjs';
import {
  buildMigrationContract,
  migrateText,
  migrateThemeScopes,
  readExportDeprecations,
  readRenameLedger,
} from './migrate-wa.mjs';
import {
  PACKAGE,
  assertFinding,
  checkedCompatibilityContext,
  checkedInventory,
  globalsLedger,
  inventory,
  packagedCli,
  syntheticLedger,
} from './lyra-rename-ledger-test-fixtures.mjs';

const v26 = (text, file, options = {}) => migrateText(text, buildMigrationContract(inventory, { renameLedger: globalsLedger(), lyraVersion: options.lyraVersion ?? null }), { file, origin: 'lyra-v26' });

test('a module global rewrites provable specifiers, keeps excepted prefixes, and reports computed ones', () => {
  const result = v26([
    `import '${PACKAGE}/locales/fr.js';`,
    `import '${PACKAGE}/locales/fr/forms.js';`,
    `import '${PACKAGE}/locales/keep/pseudo.js';`,
    `import data from '${PACKAGE}/data.json' with { type: 'json' };`,
    'const loaded = await import(`' + PACKAGE + '/locales/${locale}.js`);',
    `const path = '${PACKAGE}/data.json';`,
    `const unrelated = '${PACKAGE}/data.json.map';`,
    '',
  ].join('\n'), 'main.ts');
  assert.equal(result.content, [
    `import '@aceshooting/lyra-translations/fr.js';`,
    `import '@aceshooting/lyra-translations/fr/forms.js';`,
    `import '${PACKAGE}/locales/keep/pseudo.js';`,
    `import data from '@aceshooting/lyra-ide/data.json' with { type: 'json' };`,
    'const loaded = await import(`' + PACKAGE + '/locales/${locale}.js`);',
    `const path = '${PACKAGE}/data.json';`,
    `const unrelated = '${PACKAGE}/data.json.map';`,
    '',
  ].join('\n'));
  assert.deepEqual(result.changes.map((change) => change.action), ['rewrite-module', 'rewrite-module', 'rewrite-module']);
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.warningCode]), [[5, 'GLOBAL_REVIEW'], [6, 'GLOBAL_REVIEW']]);
  assert.equal(v26(result.content, 'main.ts').changes.length, 0, 'idempotent');
});

test('a module global rewrites node_modules paths and every string of a JSON file, and CSS imports', () => {
  const settings = v26(`{ "html.customData": ["./node_modules/${PACKAGE}/data.json"], "a": "${PACKAGE}/data.json" }`, '.vscode/settings.json');
  assert.equal(settings.content, '{ "html.customData": ["./node_modules/@aceshooting/lyra-ide/data.json"], "a": "@aceshooting/lyra-ide/data.json" }');
  assert.equal(v26(`@import '${PACKAGE}/locales/a.css';\n`, 'a.css').content, "@import '@aceshooting/lyra-translations/a.css';\n");
  assert.match(v26(`<link rel="x" href="${PACKAGE}/data.json">`, 'index.html').content, /href="@aceshooting\/lyra-ide\/data\.json"/);
  assert.equal(v26(`<p>See ${PACKAGE}/data.json</p>`, 'doc.html').changes.length, 0, 'prose text is not a quoted specifier');
});

test('an export global re-binds root-barrel names, preserves local aliases and reports other uses', () => {
  const result = v26([
    `import type { OldStatus, Keep } from '${PACKAGE}';`,
    `import { type OldStatus as Local, Other } from "${PACKAGE}";`,
    `export type { OldStatus } from '${PACKAGE}';`,
    `import type { OldStatus as Deep } from '${PACKAGE}/components/x/x.class.js';`,
    `import type { Alias as OldStatus } from '${PACKAGE}';`,
    `import * as lyra from '${PACKAGE}';`,
    'type A = lyra.OldStatus;',
    '',
  ].join('\n'), 'types.ts');
  assert.deepEqual(result.content.split('\n').slice(0, 5), [
    `import type { NewStatus as OldStatus, Keep } from '${PACKAGE}';`,
    `import { type NewStatus as Local, Other } from "${PACKAGE}";`,
    `export type { NewStatus as OldStatus } from '${PACKAGE}';`,
    `import type { OldStatus as Deep } from '${PACKAGE}/components/x/x.class.js';`,
    `import type { Alias as OldStatus } from '${PACKAGE}';`,
  ]);
  assert.deepEqual(result.changes.map((change) => change.action), ['rewrite-export', 'rewrite-export', 'rewrite-export']);
  assert.deepEqual(result.warnings.map((warning) => warning.line), [4, 7]);
  assert.equal(v26(result.content, 'types.ts').changes.length, 0, 'idempotent');
});

test('a locale-key global reports keys and quoted strings, and an acknowledgement silences it', () => {
  const source = [
    "registerLyraLocale('fr', { oldLabel: 'a', 'oldLabel': 'b' });",
    "const other = { oldLabelX: 1 }; const read = strings.oldLabel;",
    '// lyra-migrate-reviewed: GLOBAL_REVIEW:oldLabel',
    "registerLyraLocale('de', { oldLabel: 'c' });",
    '',
  ].join('\n');
  const result = v26(source, 'locale.ts');
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.column]), [[1, 28], [1, 44]]);
  assert.equal(result.acknowledged, 1);
  assert.equal(result.content, source, 'locale keys are never rewritten');
  assert.equal(v26("const oldLabel = { oldLabel: 1 };", 'unrelated.ts').warnings.length, 0, 'a file that never touches Lyra is left alone');
});

test('a locale-key global may name no replacement or scope itself to one component', () => {
  const scoped = (text, file) => migrateText(text, buildMigrationContract(inventory, {
    renameLedger: globalsLedger((profile) => {
      profile.globals.splice(1, 1,
        { kind: 'locale-key', from: 'goneLabel', summary: 'The visible label names it.', since: '27.0.0' },
        { kind: 'locale-key', from: 'sharedLabel', to: 'newLabel', tag: 'lr-table', summary: 'Own key.', since: '27.0.0' });
    }),
  }), { file, origin: 'lyra-v26' });
  const gone = scoped("registerLyraLocale('fr', { goneLabel: 'a' });\n", 'gone.ts');
  assert.deepEqual(gone.warnings.map((warning) => warning.warningCode), ['GLOBAL_REVIEW']);
  assert.match(gone.warnings[0].message, /goneLabel was removed; it has no replacement/);
  assert.equal(scoped("el.strings = { sharedLabel: 'a' };\n", 'other.ts').warnings.length, 0, 'a file without the tag is out of scope');
  const owned = scoped("html`<lr-table .strings=${{ sharedLabel: 'a' }}></lr-table>`;\n", 'owned.ts');
  assert.match(owned.warnings[0]?.message ?? '', /lr-table no longer reads the localization key sharedLabel; use newLabel/);
  assert.deepEqual(validateRenameLedgerShape(globalsLedger((profile) => {
    profile.globals[1] = { kind: 'locale-key', from: 'oldLabel', tag: 'lr-table', summary: 'Own key.', since: '27.0.0' };
  })), []);
  assertFinding(validateRenameLedgerShape(globalsLedger((profile) => { profile.globals[1].tag = 'button'; })), /tag must be an lr-\* element name/);
});

test('the theme-scopes rule runs through the profile, shares one implementation, and honors acknowledgements', () => {
  const lit = [
    "const t = html`<div style=\"--lr-theme-border-radius-m: 4px\"><lr-button></lr-button></div>`;",
    '<section class="lr-dark" style="--lr-theme-border-radius-m: 2px"></section>',
    '',
  ].join('\n');
  const profile = v26(lit, 'view.ts');
  const standalone = migrateThemeScopes(lit, { file: 'view.ts' });
  assert.equal(profile.content, standalone.content);
  assert.deepEqual(profile.changes.map((change) => [change.line, change.action, change.target]), [[1, 'insert-theme-scope', 'data-lr-theme-scope']]);
  assert.equal(v26("<div style={{ '--lr-theme-border-radius-m': '4px' }} />", 'view.tsx').content, "<div data-lr-theme-scope=\"\" style={{ '--lr-theme-border-radius-m': '4px' }} />");
  const css = '.card { --lr-theme-border-radius-m: 4px; }\n';
  const reported = v26(css, 'card.css');
  assert.deepEqual(reported.warnings.map((warning) => warning.warningCode), ['THEME_SCOPE_CSS_INPUT_REVIEW']);
  assert.equal(reported.content, css);
  const acknowledged = v26(`/* lyra-migrate-reviewed: THEME_SCOPE_CSS_INPUT_REVIEW:--lr-theme-border-radius-m */\n${css}`, 'card.css');
  assert.deepEqual([acknowledged.warnings.length, acknowledged.acknowledged], [0, 1]);
  assert.equal(v26(profile.content, 'view.ts').changes.length, 0, 'idempotent');
});

test('globals and rules follow the installed release and keep an empty profile empty', () => {
  const source = `import type { OldStatus } from '${PACKAGE}';\n<div style="--lr-theme-border-radius-m: 4px"></div>\n`;
  const early = v26(source, 'old.ts', { lyraVersion: '26.9.0' });
  assert.equal(early.content, source, 'a release before the target ships neither the globals nor the rule');
  const contract = buildMigrationContract(inventory, { renameLedger: globalsLedger(), lyraVersion: '26.9.0' });
  assert.equal(contract.renameProfiles.get('lyra-v26').skipped.length, 5, 'four globals and the rule are withheld');
  assert.equal(v26(source, 'new.ts', { lyraVersion: '27.0.0' }).changes.length, 2);
  const empty = buildMigrationContract(inventory, { renameLedger: syntheticLedger() });
  assert.equal(empty.renameProfiles.get('lyra-v26').isEmpty, true);
  assert.equal(migrateText(source, empty, { file: 'old.ts', origin: 'lyra-v26' }).content, source);
  const onlyRule = buildMigrationContract(inventory, { renameLedger: globalsLedger((profile) => { profile.globals = []; }) });
  assert.equal(onlyRule.renameProfiles.get('lyra-v26').isEmpty, false, 'an enabled rule is never an empty profile');
});

test('globals and rules are shape-validated in the authored ledger and its projection', () => {
  assert.deepEqual(validateRenameLedgerShape(globalsLedger()), []);
  const invalid = (patch, pattern) => assertFinding(validateRenameLedgerShape(globalsLedger(patch)), pattern);
  invalid((profile) => { profile.globals[0].kind = 'tag'; }, /kind must be one of module, export, locale-key/);
  invalid((profile) => { profile.globals[0].module = './x.js'; }, /needs module "\."/);
  invalid((profile) => { delete profile.globals[0].since; }, /since must be a version/);
  invalid((profile) => { profile.globals[0].summary = ' '; }, /summary text missing/);
  invalid((profile) => { profile.globals[0].extra = 1; }, /unknown key\(s\) extra/);
  invalid((profile) => { profile.globals[2].to = 'lodash/data.json'; }, /to must be an @aceshooting package specifier/);
  invalid((profile) => { profile.globals[3].to = '@aceshooting/lyra-translations'; }, /prefix entry's from and to must end with a slash/);
  invalid((profile) => { profile.globals[3].except = [`${PACKAGE}/other/`]; }, /except needs prefix/);
  invalid((profile) => { profile.globals[2].except = [`${PACKAGE}/data.json/`]; }, /except needs prefix/);
  invalid((profile) => { profile.globals.reverse(); }, /globals must be sorted by kind and name/);
  invalid((profile) => { profile.globals.push(structuredClone(profile.globals[0])); }, /duplicate entry/);
  invalid((profile) => { profile.rules = ['theme-scopes', 'other']; }, /unknown rule "other"/);
  invalid((profile) => { profile.rules = ['theme-scopes', 'theme-scopes']; }, /rules must be sorted and unique/);
  invalid((profile) => { profile.rules = 'theme-scopes'; }, /rules must be an array/);
  const projection = projectRenameLedger(globalsLedger(), inventory);
  const projected = projection.profiles.find((profile) => profile.origin === 'lyra-v26');
  assert.equal(projected.globals.length, 4);
  assert.deepEqual(projected.rules, ['theme-scopes']);
  assert.equal(projection.profiles.find((profile) => profile.origin === 'lyra-v21').globals, undefined, 'profiles without them project unchanged');
  assert.deepEqual(validateRenameLedgerShape(projection, { projected: true }), []);
});

test('the checked-in v26 profile carries the 27.0.0 moves and runs the theme-scopes rule', () => {
  const profile = readRenameLedger().profiles.find((entry) => entry.origin === 'lyra-v26');
  assert.deepEqual([profile.fromMajor, profile.toMajor, profile.aliasRemovalMajor], [26, 27, 29]);
  assert.deepEqual(profile.rules, ['theme-scopes']);
  const key = (entry) => `${entry.kind} ${entry.from} -> ${entry.to}`;
  const entries = profile.globals.map(key);
  for (const expected of [
    'export ToolCallStatus -> ToolStatus',
    'export ToolResultStatus -> ToolStatus',
    `module ${PACKAGE}/custom-elements.json -> @aceshooting/lyra-ide/custom-elements.json`,
    `module ${PACKAGE}/translations/ -> @aceshooting/lyra-translations/`,
    `module ${PACKAGE}/vscode-css-data.json -> @aceshooting/lyra-ide/vscode-css-data.json`,
    `module ${PACKAGE}/vscode-html-data.json -> @aceshooting/lyra-ide/vscode-html-data.json`,
    `module ${PACKAGE}/web-types.json -> @aceshooting/lyra-ide/web-types.json`,
    'locale-key videoPlaybackSpeed -> avPlayerPlaybackRate',
  ]) assert.ok(entries.includes(expected), expected);
  assert.deepEqual(profile.globals.find((entry) => entry.from.endsWith('/translations/')).except, [`${PACKAGE}/translations/pseudo/`]);
  const contract = buildMigrationContract(checkedInventory, { compatibilityContext: checkedCompatibilityContext, renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations() });
  const result = migrateText(`import type { ToolCallStatus } from '${PACKAGE}';\nimport '${PACKAGE}/translations/fr.js';\nimport '${PACKAGE}/translations/pseudo/en-XA.js';\n`, contract, { file: 'app.ts', origin: 'lyra-v26' });
  assert.equal(result.content, `import type { ToolStatus as ToolCallStatus } from '${PACKAGE}';\nimport '@aceshooting/lyra-translations/fr.js';\nimport '${PACKAGE}/translations/pseudo/en-XA.js';\n`);
});

test('the packaged CLI applies a profile rule and rewrites through --origin=lyra-v26', () => {
  const { scratch, invoke } = packagedCli(globalsLedger());
  try {
    const file = path.join(scratch, 'app.html');
    fs.writeFileSync(file, `<div style="--lr-theme-border-radius-m: 4px"></div>\n<script type="module">import '${PACKAGE}/data.json';</script>\n`);
    const check = invoke('--origin=lyra-v26', '--lyra-version=27.0.0', '--check', file);
    assert.equal(check.status, 1, check.stdout + check.stderr);
    const apply = invoke('--origin=lyra-v26', '--lyra-version=27.0.0', file);
    assert.equal(apply.status, 0, apply.stdout + apply.stderr);
    assert.equal(fs.readFileSync(file, 'utf8'),
      `<div data-lr-theme-scope style="--lr-theme-border-radius-m: 4px"></div>\n<script type="module">import '@aceshooting/lyra-ide/data.json';</script>\n`);
    const again = invoke('--origin=lyra-v26', '--lyra-version=27.0.0', '--check', file);
    assert.equal(again.status, 0, again.stdout + again.stderr);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
