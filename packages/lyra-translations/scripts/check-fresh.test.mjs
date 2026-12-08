import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
  const expected = tree({ 'fr.js': catalog(['close', 'genExportTitle']), 'de.js': catalog(['close']) });
  const actual = tree({ 'fr.js': catalog(['close']), 'side-effect-only.d.ts': 'export {};\n' });
  try {
    assert.deepEqual(staleCatalogs(actual, expected).sort(), ['de.js: missing from the assembled catalogs', 'fr.js: stale, missing message keys genExportTitle']);
    assert.deepEqual(staleCatalogs(expected, expected), []);
  } finally { rmSync(expected, { recursive: true, force: true }); rmSync(actual, { recursive: true, force: true }); }
});
