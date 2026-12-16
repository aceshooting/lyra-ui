import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stageScripts } from '../../../scripts/lib/coverage/staged-script.mjs';
import { englishDefaultsModuleSource } from '../../lyra-ui/scripts/locale-english-defaults.mjs';
import { catalogKeys, staleCatalogs } from './check-fresh.mjs';

const catalog = keys => `import{registerLyraLocale}from"@aceshooting/lyra-ui/localization.js";const strings={${keys.map(key => `${key}:"x"`).join(',')}};registerLyraLocale('fr',strings);`;
function tree(entries) {
  const root = mkdtempSync(join(tmpdir(), 'fresh-'));
  for (const [file, content] of Object.entries(entries)) { mkdirSync(join(root, file, '..'), { recursive: true }); writeFileSync(join(root, file), content); }
  return root;
}

test('catalogKeys lists the registered message keys', () => {
  assert.deepEqual([...catalogKeys(catalog(['genExportTitle', 'close']))], ['genExportTitle', 'close']);
});

test('catalogKeys strips only the leading imports, never message text that reads like one', () => {
  const source = `import"./shared.js";import{registerLyraLocale}from"@aceshooting/lyra-ui/localization.js";const strings={importFailed:"Échec de l’import",fileInputDefaultLabel:"Choisir 'import' ou \\"import\\""};registerLyraLocale('fr',strings);`;
  assert.deepEqual([...catalogKeys(source)], ['importFailed', 'fileInputDefaultLabel']);
});

test('a regional delta lists only its own keys and is not reported while it matches its fresh assembly', () => {
  const delta = `import"../zh-TW.js";import{registerLyraLocaleDelta}from"@aceshooting/lyra-ui/localization.js";const strings={drilldownRuns:"x"};registerLyraLocaleDelta('zh-HK','zh-TW',strings);`;
  assert.deepEqual([...catalogKeys(delta)], ['drilldownRuns']);
  const expected = tree({ 'zh-HK.js': delta });
  const actual = tree({ 'zh-HK.js': delta });
  try { assert.deepEqual(staleCatalogs(actual, expected), []); } finally { rmSync(expected, { recursive: true, force: true }); rmSync(actual, { recursive: true, force: true }); }
});

test('a stale dist names the locale module and the missing keys, and a missing locale is reported', () => {
  const expected = tree({ 'fr.js': catalog(['close', 'genExportTitle']), 'de.js': catalog(['close']), 'side-effect-only.d.ts': 'export {};\n' });
  const actual = tree({ 'fr.js': catalog(['close']), 'side-effect-only.d.ts': 'export {};\n' });
  try {
    assert.deepEqual(staleCatalogs(actual, expected).sort(), ['de.js: missing from the assembled catalogs', 'fr.js: stale, missing message keys genExportTitle']);
    assert.deepEqual(staleCatalogs(expected, expected), []);
  } finally { rmSync(expected, { recursive: true, force: true }); rmSync(actual, { recursive: true, force: true }); }
});

test('reports removed keys and unreadable catalogs without running the module', () => {
  const marker = join(tmpdir(), `fresh-marker-${process.pid}`);
  const hostile = `globalThis.freshCheckRan=true;process.exit(99);registerLyraLocale('fr',{[${JSON.stringify(marker)}]:1});`;
  const expected = tree({ 'fr.js': catalog(['close']), 'de.js': catalog(['close']), 'it.js': hostile });
  const actual = tree({ 'fr.js': catalog(['close', 'gone']), 'de.js': hostile, 'it.js': catalog(['close']), 'old.js': catalog(['close']) });
  try {
    assert.deepEqual(staleCatalogs(actual, expected).sort(), [
      'de.js: the assembled catalog cannot be read', 'fr.js: stale, removed message keys gone',
      'it.js: the fresh catalog cannot be read', 'old.js: no longer emitted by lyra-ui',
    ]);
    assert.equal(globalThis.freshCheckRan, undefined);
    assert.deepEqual([...catalogKeys(`${catalog(['close'])}globalThis.freshCheckRan=true;`)], ['close']);
    assert.equal(globalThis.freshCheckRan, undefined);
  } finally { rmSync(expected, { recursive: true, force: true }); rmSync(actual, { recursive: true, force: true }); }
});

const ownPackage = dirname(dirname(fileURLToPath(import.meta.url)));

test('the CLI skips without a build, then reports a missing, a current and a stale assembly', context => {
  const root = mkdtempSync(join(tmpdir(), 'fresh-cli-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const own = join(root, 'packages/lyra-translations');
  const ui = join(root, 'packages/lyra-ui');
  const [script, builder] = stageScripts({ from: ownPackage, to: own, files: ['scripts/check-fresh.mjs', 'scripts/build.mjs'] });
  stageScripts({ from: join(ownPackage, '..', 'lyra-ui'), to: ui, files: ['scripts/translations-companion.mjs', 'scripts/is-main-module.mjs'] });
  mkdirSync(join(ui, 'src/internal'), { recursive: true });
  writeFileSync(join(ui, 'src/internal/locale-english-defaults.generated.ts'), englishDefaultsModuleSource(new Map()));
  const run = file => spawnSync(process.execPath, [file], { encoding: 'utf8' });

  assert.match(run(script).stdout, /freshness check skipped/u);
  const catalogs = join(ui, 'dist/translations');
  mkdirSync(catalogs, { recursive: true });
  for (let index = 0; index < 42; index++) writeFileSync(join(catalogs, `l${index}.js`), catalog(['close']));
  const unassembled = run(script);
  assert.equal(unassembled.status, 1);
  assert.match(unassembled.stderr, /catalogs are not assembled/u);

  assert.equal(run(builder).status, 0);
  const current = run(script);
  assert.equal(current.status, 0, current.stderr);
  assert.match(current.stdout, /catalogs are current \(dist\)/u);

  for (let index = 0; index < 42; index++) writeFileSync(join(catalogs, `l${index}.js`), catalog(['close', 'added']));
  const stale = run(script);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /\(42\)[\s\S]*missing message keys added[\s\S]*\.\.\. 2 more/u);
  writeFileSync(join(own, 'dist/l0.js'), catalog(['close']));
  for (let index = 1; index < 42; index++) writeFileSync(join(own, 'dist', `l${index}.js`), catalog(['close', 'added']));
  assert.match(run(script).stderr, /\(1\)[\s\S]*l0\.js: stale, missing message keys added$/mu);
  assert.deepEqual(readdirSync(own).sort(), ['dist', 'scripts'], 'no scratch directory remains');
});
