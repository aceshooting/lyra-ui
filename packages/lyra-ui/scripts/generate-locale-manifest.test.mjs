import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { analyzeLocaleInventory, artifactProblems, canonicalCatalogIdentities, countCoverage, renderLocaleArtifacts, renderLocaleLoaderMap } from './locale-manifest.mjs';
import { pinnedPluralCategories } from './cldr-plural-categories.mjs';
import { validateTranslationReviews } from './translation-review.mjs';
import { readTranslationReviews } from './translation-review-source.mjs';

const pinnedRuntime = { node: '22.24.0', icu: '78.3', cldr: '48.0', unicode: '17.0' };
const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('coverage counts report untranslated source keys instead of claiming fallback completeness', () => {
  assert.deepEqual(countCoverage({
    locale: 'fr',
    ownKeys: ['one', 'two'],
    sourceKeys: ['one', 'two', 'three'],
    parent: null,
  }), { translatedOwnKeyCount: 2, inheritedKeyCount: 0, missingKeyCount: 1 });
});

test('canonical catalog identities reject colliding authored aliases and unknown plural pins', () => {
  assert.equal(canonicalCatalogIdentities(['tl']).get('fil'), 'tl');
  assert.throws(() => canonicalCatalogIdentities(['tl', 'fil']), /both canonicalize to fil/u);
  assert.throws(() => pinnedPluralCategories({ locales: { en: ['one', 'other'] } }, 'zz-ZZ'), /no exact entry/u);
});

test('manifest and loader map preserve authored aliases while publishing canonical tags', async () => {
  const { manifest, loaderLocales, inventory } = await analyzeLocaleInventory({ runtime: pinnedRuntime });
  const byLocale = new Map(manifest.locales.map((entry) => [entry.locale, entry]));

  assert.equal(inventory.catalogs.size, 81);
  assert.equal(manifest.standaloneFamilies['docx-editor'].sourceKeyCount, inventory.standaloneFamilies.get('docx-editor').length);
  assert.equal(manifest.standaloneFamilies['docx-editor'].humanReviewedLocaleCount, 0);
  assert.equal(manifest.standaloneFamilies['docx-editor'].nativeSpeakerReviewedLocaleCount, 0);
  const translated = manifest.locales.filter(({ kind }) => kind === 'translated');
  assert.equal(manifest.standaloneFamilies['docx-editor'].spotCheckedLocaleCount,
    translated.filter(({ standaloneCoverage }) => standaloneCoverage['docx-editor'].aiReview === 'spot-checked').length);
  assert.equal(manifest.sourceKeyCount, inventory.coreEnglishEntries.length);
  for (const entry of manifest.locales.filter(({ kind }) => kind === 'translated')) {
    assert.equal(entry.familyImports['docx-editor'], `@aceshooting/lyra-translations/${entry.sourceLocale ?? entry.locale}/docx-editor.js`);
    const coverage = entry.standaloneCoverage['docx-editor'];
    assert.equal(coverage.missingKeyCount, 0);
    assert.equal(coverage.translatedOwnKeyCount + coverage.inheritedKeyCount, manifest.standaloneFamilies['docx-editor'].sourceKeyCount);
  }
  for (const locale of ['en-XA', 'ar-XB']) {
    assert.equal(byLocale.get(locale).aggregateImport, `@aceshooting/lyra-ui/translations/pseudo/${locale}.js`);
    assert.equal(byLocale.get(locale).kind, 'testing-only');
    assert.deepEqual(byLocale.get(locale).familyImports, {});
  }
  assert.equal(byLocale.get('fil').sourceLocale, 'tl');
  assert.equal(byLocale.get('fil').aggregateImport, '@aceshooting/lyra-translations/tl.js');
  assert.equal(byLocale.get('lah').sourceLocale, 'pnb');
  assert.equal(byLocale.get('lah').aggregateImport, '@aceshooting/lyra-translations/pnb.js');
  assert.equal(byLocale.get('lah').pluralCategories.join(','), 'one,other');
  assert.equal(manifest.runtimeFallbacks.lah.resolvedLocale, 'en-US');
  assert.equal(loaderLocales.find((entry) => entry.locale === 'fil').importPath, '../translations/tl.js');
  assert.equal(loaderLocales.find((entry) => entry.locale === 'lah').importPath, '../translations/pnb.js');
  assert.equal(loaderLocales.some((entry) => entry.locale === 'en'), false);
  assert.equal(loaderLocales.some((entry) => entry.locale === 'en-XA' || entry.locale === 'ar-XB'), false);
});

test('published locale JSON stays compact without changing metadata or loader imports', async () => {
  const { manifest, loaderLocales } = await analyzeLocaleInventory({ runtime: pinnedRuntime });
  const artifacts = renderLocaleArtifacts({ manifest, loaderLocales });
  const serialized = artifacts.get(path.join(packageDir, 'locales.json'));
  assert.deepEqual(JSON.parse(serialized), manifest);
  assert.equal(serialized.endsWith('\n'), true);
  assert.equal(serialized.split('\n').length, 2);
  assert.ok(Buffer.byteLength(serialized) < Buffer.byteLength(JSON.stringify(manifest, null, 2)));
  assert.equal(
    artifacts.get(path.join(packageDir, 'src/internal/locale-loaders.generated.ts')),
    renderLocaleLoaderMap(loaderLocales),
  );
});

test('literal loader map contains one exact import per canonical catalog', () => {
  const source = renderLocaleLoaderMap([
    { locale: 'lah', sourceLocale: 'pnb', importPath: '../translations/pnb.js' },
    { locale: 'fil', sourceLocale: 'tl', importPath: '../translations/tl.js' },
  ]);
  assert.match(source, /'fil': \(\) => import\('\.\.\/translations\/tl\.js'\)/u);
  assert.match(source, /'lah': \(\) => import\('\.\.\/translations\/pnb\.js'\)/u);
  assert.throws(
    () => renderLocaleLoaderMap([{ locale: 'fil', importPath: '../translations/../internal/localization.js' }]),
    /import path is invalid/u,
  );
});

test('generated artifact check reports missing and stale outputs', async () => {
  const { manifest, loaderLocales } = await analyzeLocaleInventory({ runtime: pinnedRuntime });
  const artifacts = renderLocaleArtifacts({ manifest, loaderLocales });
  const problems = await artifactProblems(artifacts, { read: async (file) => file.endsWith('locales.json') ? '{}' : Promise.reject(new Error('missing')) });
  assert.equal(problems.length, 3);
  assert.match(problems[0], /locales\.json is stale/u);
  assert.match(problems[1], /locale-loaders\.generated\.ts is missing/u);
  assert.match(problems[2], /locale-names\.generated\.ts is missing/u);
});

test('every real locale publishes fixed names and a default region; pseudo-locales publish none', async () => {
  const { manifest } = await analyzeLocaleInventory({ runtime: pinnedRuntime });
  const byLocale = new Map(manifest.locales.map((entry) => [entry.locale, entry]));
  assert.equal(byLocale.get('fr').nativeName, 'fran\u00e7ais');
  assert.equal(byLocale.get('fr').englishName, 'French');
  assert.equal(byLocale.get('fr').defaultRegion, 'FR');
  assert.notEqual(byLocale.get('lah').nativeName, byLocale.get('lah').englishName);
  for (const entry of manifest.locales.filter(({ kind }) => kind !== 'testing-only')) {
    assert.equal(typeof entry.nativeName, 'string', entry.locale);
    assert.equal(typeof entry.englishName, 'string', entry.locale);
  }
  assert.equal('nativeName' in byLocale.get('en-XA'), false);
});

test('review snapshots fail closed when a shipped catalog changes after review', async () => {
  const { inventory } = await analyzeLocaleInventory({ runtime: pinnedRuntime });
  const reviews = await readTranslationReviews({ packageDir });
  const upstream = JSON.parse(await readFile(path.join(packageDir, 'scripts/fixtures/upstream-tags.json'), 'utf8'));
  const changed = structuredClone(reviews);
  changed.catalogs[0].catalog.sha256 = '0'.repeat(64);
  const errors = validateTranslationReviews(changed, {
    englishEntries: inventory.coreEnglishEntries,
    catalogs: inventory.coreCatalogs,
    upstreamPins: { webawesome: upstream.webawesome, shoelace: upstream.shoelace },
    requireApproved: false,
  });
  assert.ok(errors.some((error) => error.includes('.catalog.sha256 is stale')));
});

test('delta coverage counts only actual inherited keys that are not overridden', () => {
  assert.deepEqual(countCoverage({
    locale: 'de-CH', ownKeys: ['one'], sourceKeys: ['one', 'two', 'three'],
    parent: 'de', parentKeys: ['one', 'two'],
  }), { translatedOwnKeyCount: 1, inheritedKeyCount: 1, missingKeyCount: 1 });
  assert.throws(() => countCoverage({ locale: 'de-CH', ownKeys: [], sourceKeys: ['one'], parent: 'de' }), /parent.*keys|parent.*coverage/u);
});
