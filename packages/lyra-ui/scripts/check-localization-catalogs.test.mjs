import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { LOCALIZATION_CATALOG_CHECKS, runLocalizationCatalogChecks } from './check-localization-catalogs.mjs';
import {
  isLocaleTag, obsoleteSliceFiles, registersLocaleDelta, translationSliceFiles,
} from './scaffold-translation-rules.mjs';

test('runs every localization catalog check and fails if any one fails', async () => {
  const ran = [];
  const status = await runLocalizationCatalogChecks([
    ['first', async () => { ran.push('first'); return 1; }],
    ['second', async () => { ran.push('second'); throw new Error('boom'); }],
    ['third', async () => { ran.push('third'); return 0; }],
  ]);
  assert.equal(status, 1);
  assert.deepEqual(ran, ['first', 'second', 'third'], 'a failure never hides the checks after it');
  assert.equal(await runLocalizationCatalogChecks([['only', async () => 0]]), 0);
});

test('covers exactly the four catalog gates it replaces in contract-policy', () => {
  assert.deepEqual(
    LOCALIZATION_CATALOG_CHECKS.map(([name]) => name),
    ['default-string slices', 'translation slices', 'translation catalogs', 'translation catalog sizes'],
  );
});

const script = fileURLToPath(new URL('./scaffold-translation.mjs', import.meta.url));
const scaffold = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('rejects a tag that is not one locale-shaped path segment', () => {
  for (const tag of ['de', 'zh-HK', 'es-419', 'sr-Latn-RS']) assert.equal(isLocaleTag(tag), true, tag);
  for (const tag of ['../internal', 'de/forms', 'de_DE', '-de', 'de-', '.', 'de\\x']) assert.equal(isLocaleTag(tag), false, tag);
  const result = scaffold('../internal');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /is not a locale tag/);
});

test('--force refuses a delta locale and leaves its slices untouched', () => {
  const slice = fileURLToPath(new URL('../src/translations/de-CH/shared.ts', import.meta.url));
  const before = readFileSync(slice, 'utf8');
  assert.equal(registersLocaleDelta(before), true);
  assert.equal(registersLocaleDelta("// registerLyraLocaleDelta()\nregisterLyraLocale('de', strings);"), false);
  const result = scaffold('de-CH', '--force');
  assert.equal(readFileSync(slice, 'utf8'), before);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /registerLyraLocaleDelta/);
});

test('names the slice files a reshape no longer emits, never a test', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'lyra-scaffold-translation-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const name of ['forms.ts', 'removed.ts', 'shared.ts', 'removed.test.ts', 'notes.md']) writeFileSync(join(directory, name), '');
  const existing = translationSliceFiles(directory);
  assert.deepEqual(existing, ['forms.ts', 'removed.ts', 'shared.ts']);
  assert.deepEqual(obsoleteSliceFiles(existing, ['forms', 'shared', 'charts']), ['removed.ts']);
});
